(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  const MAX_LOOT_BAG = 4;

  class GameEngine {
    constructor(seed) {
      this.bus = new G.EventBus();
      this.seed = seed || Date.now();
      this.rng = new G.RNG(this.seed);
      this.speed = 1;
      this.paused = false;
      this.settings = { autoSalvageWeak: true, pauseOnDrop: false };
      this.resetToStart();
    }

    on(ev, fn) { return this.bus.on(ev, fn); }
    emit(ev, payload) { this.bus.emit(ev, payload); }

    log(text, tone) {
      const entry = {
        id: ++this._logSeq,
        time: this.metrics ? this.metrics.elapsed : 0,
        floor: this.floor || 1,
        text,
        tone: tone || 'normal',
      };
      this.logs.push(entry);
      if (this.logs.length > 140) this.logs.shift();
      this.emit('LOG', entry);
    }

    resetToStart() {
      this._logSeq = 0;
      this._choiceSeq = 0;
      this.logs = [];
      this.phase = 'START'; // START | ADVANCING | COMBAT | CHOICE | BREAKTHROUGH_CHOICE | REPLACE_TECH | DEFEAT
      this.floor = 1;
      this.floorTrait = null;
      this.wave = 0;
      this.wavePlan = [];
      this.advanceTimer = 0;
      this.advanceDuration = 0.8;
      this.enemies = [];
      this.encounterKind = 'mob';
      this.lootBag = [];
      this.pendingChoices = null;
      this.pendingReplace = null;
      this.breakthroughQueued = false;
      this._justEnteredFloor = false;
      this.metrics = { elapsed: 0, kills: 0, bossesSlain: 0, totalDamage: 0, drops: 0, breakthroughs: 0, tribFails: 0 };
      this.player = {
        spiritRoot: null,
        realmIndex: 0,
        qi: 0,
        hp: 140,
        shield: 0,
        rerolls: 2,
        goldenCore: null,
        equipment: { weapon: null, armor: null, accessory: null, natal: null },
        techniques: [],
        talents: [],
        daos: [],
        gateBuffs: [],
        combat: null,
        stats: null,
      };
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    startRun(originId, seed) {
      this.rng = new G.RNG(seed !== undefined ? seed : Date.now() ^ Math.floor(Math.random() * 1e9));
      this.resetToStart();
      const orig = G.ORIGINS.find((r) => r.id === originId) || G.ORIGINS[0];
      this.player.spiritRoot = orig;
      this.player.rerolls = orig.startRerolls || 2;
      this.recalcStats(true);
      this.setupFloor(1);
      this.log(`✨ 出身【${orig.name}】，踏入问仙塔！${orig.flavor}`, 'highlight');
      this.openStarterDraft();
    }

    openStarterDraft() {
      // Offer 3 distinct-element starter techniques (at least 1 single/active + 1 AoE or Summon) so every run starts differently!
      const singlePool = G.TECHNIQUES.filter((t) => t.kind === 'active' && t.target === 'single' && (t.rarity === 'common' || t.rarity === 'uncommon'));
      const aoeOrSummonPool = G.TECHNIQUES.filter(
        (t) => (t.target === 'all' && t.rarity !== 'legendary') || (t.engine === 'summon' && t.rarity === 'rare')
      );
      const anyPool = G.TECHNIQUES.filter((t) => t.rarity === 'common' || t.rarity === 'uncommon' || t.rarity === 'rare');

      const chosen = [];
      const usedIds = new Set();
      const usedEls = new Set();
      const tryPick = (pool) => {
        const filtered = pool.filter((t) => !usedIds.has(t.id) && !usedEls.has(t.tag));
        const src = filtered.length ? filtered : pool.filter((t) => !usedIds.has(t.id));
        if (!src.length) return;
        const pick = this.rng.pick(src);
        chosen.push(pick);
        usedIds.add(pick.id);
        usedEls.add(pick.tag);
      };

      tryPick(singlePool);
      tryPick(aoeOrSummonPool);
      tryPick(anyPool);

      this.phase = 'CHOICE';
      this.pendingChoices = {
        id: ++this._choiceSeq,
        mode: 'cards',
        draftKind: 'starter',
        isStarter: true,
        columns: 3,
        picksTotal: 1,
        picksRemaining: 1,
        title: '初入仙途 · 择起手功法',
        subtitle: `出身【${this.player.spiritRoot.name}】已定，择一门起手功法开启本局流派（可按 R 刷新）！`,
        allowSkip: false,
        canReroll: true,
        options: this.rng.shuffle(chosen).map((tpl) => ({
          type: 'technique',
          data: tpl,
          isUpgrade: false,
          willReplace: false,
          nextLevel: 1,
          matchBadge:
            tpl.engine === 'summon'
              ? { text: '🗡 召唤起手', tone: 'jade' }
              : tpl.target === 'all'
              ? { text: '🌊 群体清场起手', tone: 'azure' }
              : { text: '🎯 单体爆发起手', tone: 'gold' },
        })),
      };
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    recalcStats(fullHeal) {
      const prevMax = this.player.stats ? this.player.stats.maxHp : 0;
      const stats = G.computePlayerStats(this.player, this.metrics ? this.metrics.kills : 0);
      this.player.stats = stats;
      if (fullHeal) {
        this.player.hp = stats.maxHp;
      } else if (prevMax > 0) {
        const diff = stats.maxHp - prevMax;
        if (diff > 0) this.player.hp += diff;
        this.player.hp = Math.max(1, Math.min(stats.maxHp, this.player.hp));
      } else {
        this.player.hp = stats.maxHp;
      }
      this.emit('STATS_UPDATED', stats);
    }

    setupFloor(floor) {
      this.floor = floor;
      this.wave = 0;
      this.floorTrait = floor >= 2 ? this.rng.pick(Object.keys(G.ENEMY_TRAITS)) : null;

      // Strictly 1 modal choice per floor (continuous 3-4 fights + 1 zero-popup pickup/rest -> 1 meaningful end-of-floor choice!)
      if (floor % 5 === 0) {
        // Boss floor: 2 fights -> automatic spring rest (no popup!) -> Boss -> 1 high-rarity 4-pick-1 reward
        this.wavePlan = ['mob', 'elite', 'rest', 'boss'];
      } else if (floor % 3 === 0) {
        // Elite floor: 2 mobs -> zero-popup pickup -> Elite -> 4-pick-1 Pavilion
        this.wavePlan = ['mob', 'mob', 'pickup', 'elite', 'pavilion'];
      } else if (floor % 2 === 0) {
        // Even floor: 3 fights + pickup -> curated utility (Forge / Chest / Spring / Buff)
        const endNode = this.player.hp / this.player.stats.maxHp < 0.55
          ? 'spring'
          : this.rng.pick(['buff', 'forge', 'chest', 'pavilion']);
        this.wavePlan = ['mob', 'mob', 'pickup', 'mob', endNode];
      } else {
        // Odd floor: 3 fights + pickup -> classic 3-pick-1 Buff
        this.wavePlan = ['mob', 'mob', 'pickup', 'mob', 'buff'];
      }

      this._justEnteredFloor = true;
      if (this.floorTrait) {
        const tr = G.ENEMY_TRAITS[this.floorTrait];
        this.log(`📍 第 ${floor} 层妖气特征：${tr.icon}【${tr.name}】—— ${tr.desc}`, 'muted');
      }
      this.emit('FLOOR_CHANGE', { floor, realmIndex: G.getFloorRealmIndex(floor), trait: this.floorTrait });
    }

    enterAdvancing() {
      this.phase = 'ADVANCING';
      this.enemies = [];
      this.advanceTimer = 0;
      const nextNode = this.wavePlan[this.wave];
      if (this._justEnteredFloor) {
        this._justEnteredFloor = false;
        this.advanceDuration = 1.05;
      } else if (this.breakthroughQueued) {
        this.advanceDuration = 0.7;
      } else if (nextNode === 'pickup' || nextNode === 'rest') {
        this.advanceDuration = 0.55;
      } else {
        this.advanceDuration = 0.82;
      }
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    canBreakthrough() {
      const p = this.player;
      if (p.realmIndex >= G.REALMS.length - 1) return false;
      return p.qi >= G.REALMS[p.realmIndex].qiRequired;
    }

    getOverflowBonus() {
      const p = this.player;
      const realm = G.REALMS[p.realmIndex];
      if (!realm || p.qi <= realm.qiRequired) return 0;
      return Math.min(1, (p.qi - realm.qiRequired) / realm.qiRequired);
    }

    requestBreakthrough() {
      if (!this.canBreakthrough()) return false;
      if (this.phase === 'ADVANCING') {
        this.breakthroughQueued = true;
        this.spawnTribulation();
        return true;
      }
      if (this.phase === 'COMBAT' && this.encounterKind !== 'tribulation') {
        this.breakthroughQueued = true;
        this.log('⛈ 已引动天劫！斩杀眼前敌群后即刻渡劫破境！', 'highlight');
        this.emit('STATE_CHANGE', this.getSnapshot());
        return true;
      }
      return false;
    }

    spawnTribulation() {
      this.breakthroughQueued = false;
      const targetIdx = this.player.realmIndex + 1;
      const overflow = this.getOverflowBonus();
      this.enemies = G.createTribulationEnemy(targetIdx, this.floor, overflow);
      this.encounterKind = 'tribulation';
      this.phase = 'COMBAT';
      G.Combat.initCombat(this);
      const softenPct = Math.round(overflow * 25);
      this.log(`⛈ 【${this.enemies[0].name}】降临！${softenPct > 0 ? `（道基沉淀削弱 ${softenPct}%）` : ''}`, 'highlight');
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    arriveAtCurrentNode() {
      if (this.breakthroughQueued && this.canBreakthrough()) {
        this.spawnTribulation();
        return;
      }
      const node = this.wavePlan[this.wave];
      if (!node) {
        this.setupFloor(this.floor + 1);
        this.enterAdvancing();
        return;
      }
      if (node === 'mob' || node === 'elite' || node === 'boss') this.spawnEnemy(node);
      else if (node === 'pickup') this.collectPickup();
      else if (node === 'rest') this.collectAutoRest();
      else if (node === 'buff') this.openBuffDraft();
      else if (node === 'pavilion') this.openPavilionDraft(false);
      else if (node === 'chest') this.openChestEvent();
      else if (node === 'spring') this.openSpringEvent();
      else if (node === 'forge') this.openForgeEvent();
      else this.spawnEnemy('mob');
    }

    spawnEnemy(kind) {
      this.enemies = G.createEncounter(this.rng, this.floor, kind, this.floorTrait, this.wave);
      this.encounterKind = kind;
      this.phase = 'COMBAT';
      G.Combat.initCombat(this);
      const main = this.enemies.find((e) => e.kind === kind) || this.enemies[0];
      const realmName = G.REALMS[main.realmIndex].shortName;
      const names = this.enemies.map((e) => e.name).join('、');
      if (kind === 'boss') {
        this.log(`👹 第 ${this.floor} 层镇塔大殿！${main.title}【${main.name}】率 2 名护法现身(${realmName})！`, 'danger');
      } else if (kind === 'elite') {
        this.log(`🔥 遭遇精英敌群【${names}】(${realmName})！`, 'highlight');
      } else {
        this.log(`遭遇 ${this.enemies.length} 名妖兽：${names} (${realmName})。`, 'muted');
      }
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    gainQi(baseAmount, sourceLabel) {
      const p = this.player;
      const amount = Math.max(1, Math.round(baseAmount * (1 + (p.stats.mods.qiGainPct || 0))));
      const wasReady = this.canBreakthrough();
      const prevSub = G.getSubStage(p.realmIndex, p.qi);
      p.qi += amount;
      const newSub = G.getSubStage(p.realmIndex, p.qi);
      if (newSub !== prevSub) {
        this.recalcStats(false);
        this.log(`🌟 境界精进！【${G.REALMS[p.realmIndex].shortName} · ${newSub}】`, 'highlight');
      }
      if (!wasReady && this.canBreakthrough()) {
        this.log(`✨ 修为圆满！可按 [B] 渡劫冲击【${G.REALMS[p.realmIndex + 1].name}】！`, 'highlight');
      }
      this.emit('QI_GAIN', { amount, source: sourceLabel });
      return amount;
    }

    handleDrop(enemy) {
      const p = this.player;
      const dropChance = enemy.kind === 'boss' ? 1.0 : enemy.kind === 'elite' ? 0.5 : 0.18;
      if (!this.rng.chance(dropChance)) return;
      this.metrics.drops += 1;
      const roll = this.rng.next();
      if (roll < 0.66 || enemy.kind === 'boss') {
        const realm = G.REALMS[p.realmIndex];
        const minRarity = enemy.kind === 'boss' ? 'rare' : enemy.kind === 'elite' ? 'uncommon' : 'common';
        const allowNatal = realm.natalUnlocked && (enemy.kind === 'boss' ? true : this.rng.chance(0.18));
        // Gentle bias toward player's dominant engine, NOT blind same-color!
        const eng = this.rng.chance(0.32) ? p.stats.dominantEngine : undefined;
        const item = G.generateEquipment(this.rng, this.floor, { minRarity, allowNatal, engine: eng });
        this.addItemToBagOrSalvage(item);
      } else if (roll < 0.88) {
        const heal = G.Combat.healPlayer(this, p.stats.maxHp * 0.16, false, true);
        const qi = this.gainQi(Math.round(14 * Math.pow(1.15, this.floor - 1)), '灵丹');
        this.log(`💊 拾获【聚气回春丹】：回血 ${heal}，+${qi} 修为！`, 'drop');
      } else {
        p.rerolls += 1;
        this.log(`🎲 拾获【悟道签】：刷新 +1（当前 ${p.rerolls}）！`, 'drop');
      }
    }

    addItemToBagOrSalvage(item) {
      const p = this.player;
      const rarity = G.RARITIES[item.rarity];
      const current = p.equipment[item.slot];
      if (this.settings.autoSalvageWeak && current && item.power <= current.power && item.slot !== 'natal') {
        const qi = this.gainQi(Math.round(item.qiValue * (1 + (p.stats.mods.salvageQiPct || 0))), '炼化');
        this.log(`♻ 掉落 [${rarity.name}] ${item.name}（较低），自动炼化 +${qi} 修为。`, 'muted');
        return;
      }
      if (this.lootBag.length >= MAX_LOOT_BAG) {
        const oldest = this.lootBag.shift();
        this.gainQi(oldest.qiValue, '自动炼化');
      }
      this.lootBag.push(item);
      this.log(`🎁 获得 [${rarity.name}] ${item.name}（战力 ${item.power}）！`, 'drop');
      if (this.settings.pauseOnDrop && this.phase === 'COMBAT') this.paused = true;
    }

    equipFromBag(uid) {
      const idx = this.lootBag.findIndex((i) => i.uid === uid);
      if (idx === -1) return false;
      const item = this.lootBag[idx];
      if (item.slot === 'natal' && !G.REALMS[this.player.realmIndex].natalUnlocked) return false;
      this.lootBag.splice(idx, 1);
      const prev = this.player.equipment[item.slot];
      this.player.equipment[item.slot] = item;
      if (prev) {
        this.lootBag.unshift(prev);
        if (this.lootBag.length > MAX_LOOT_BAG) this.gainQi(this.lootBag.pop().qiValue, '炼化');
      }
      this.recalcStats(false);
      this.log(`装备了 [${G.RARITIES[item.rarity].name}] ${item.name}。`, 'highlight');
      this.emit('STATE_CHANGE', this.getSnapshot());
      return true;
    }

    salvageFromBag(uid) {
      const idx = this.lootBag.findIndex((i) => i.uid === uid);
      if (idx === -1) return false;
      const item = this.lootBag.splice(idx, 1)[0];
      const qi = this.gainQi(Math.round(item.qiValue * (1 + (this.player.stats.mods.salvageQiPct || 0))), '炼化');
      this.log(`♻ 炼化 ${item.name}，+${qi} 修为。`, 'muted');
      this.emit('STATE_CHANGE', this.getSnapshot());
      return true;
    }

    onSingleEnemyKilled(e) {
      const p = this.player;
      this.metrics.kills += 1;
      const qi = e.qiReward > 0 ? this.gainQi(e.qiReward, '斩妖') : 0;
      this.emit('ENEMY_DEFEATED', { enemy: { ...e }, qi });
      if (p.stats.mods.healOnKillPct > 0) {
        const mult = e.kind === 'minion' ? 0.35 : 1.0;
        G.Combat.healPlayer(this, p.stats.maxHp * p.stats.mods.healOnKillPct * mult);
      }
    }

    onEncounterCleared() {
      const p = this.player;
      const kind = this.encounterKind;
      const dur = p.combat ? p.combat.elapsed : 0;
      this.emit('COMBAT_END', { kind, duration: dur, floor: this.floor, won: true });

      if (kind === 'tribulation') {
        this.onTribulationSuccess(this.enemies[0].targetRealmIndex);
        return;
      }

      if (kind === 'boss') {
        this.metrics.bossesSlain += 1;
        p.rerolls += 1;
      }
      this.log(`✓ 全歼本波敌群${kind === 'boss' ? '！斩魔刷新 +1' : ''}。`, 'victory');

      const dropRef = this.enemies.find((e) => e.kind === kind) || this.enemies[0];
      if (dropRef) this.handleDrop(dropRef);

      if (kind === 'boss') {
        G.Combat.healPlayer(this, p.stats.maxHp * 0.2, true, true);
        this.openPavilionDraft(true);
      } else {
        this.advanceWaveIndex();
      }
    }

    advanceWaveIndex() {
      this.wave += 1;
      if (this.wave >= this.wavePlan.length) {
        // Small 6% breather between floors (steady early game, while springs/sustain stay crucial)
        G.Combat.healPlayer(this, this.player.stats.maxHp * 0.08, true);
        this.setupFloor(this.floor + 1);
      }
      this.enterAdvancing();
    }

    onTribulationSuccess(targetRealmIndex) {
      const p = this.player;
      const prevRealm = G.REALMS[p.realmIndex];
      const nextRealm = G.REALMS[targetRealmIndex];
      const overflow = this.getOverflowBonus();
      p.qi = Math.max(0, p.qi - prevRealm.qiRequired);
      p.realmIndex = targetRealmIndex;
      this.metrics.breakthroughs += 1;

      let gradeMsg = '';
      if (nextRealm.id === 'golden_core') {
        p.goldenCore = G.evaluateGoldenCore(p.stats, overflow, this.metrics.tribFails);
        gradeMsg = ` 凝成【${p.goldenCore.name}】！`;
        this.log(`👑 金丹成色评定：【${p.goldenCore.name}】！`, 'highlight');
      }

      this.recalcStats(true);
      this.log(`⚡ 渡劫成功！踏入【${nextRealm.name}】！${gradeMsg}`, 'highlight');

      if (nextRealm.id === 'foundation' && !p.equipment.natal) {
        const natal = G.generateEquipment(this.rng, this.floor, { slot: 'natal', allowNatal: true });
        this.lootBag.unshift(natal);
        this.log(`🔮 本命法宝【${natal.name}】已入袋！`, 'drop');
      }

      const pool = this.rng.shuffle(nextRealm.breakthroughChoices || []);
      if (pool.length > 0) {
        this.phase = 'BREAKTHROUGH_CHOICE';
        this.pendingChoices = {
          id: ++this._choiceSeq,
          mode: 'cards',
          columns: 3,
          picksTotal: 1,
          picksRemaining: 1,
          title: `破境机缘 · ${nextRealm.name}`,
          subtitle: nextRealm.unlockNote + gradeMsg,
          allowSkip: false,
          canReroll: false,
          options: pool.slice(0, 3).map((dao) => ({
            type: 'dao',
            data: dao,
            matchBadge: this._computeMechanicBadge(dao.tag, dao.engine),
          })),
        };
      } else {
        this.enterAdvancing();
      }
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    onPlayerDefeated() {
      const p = this.player;
      const dur = p.combat ? p.combat.elapsed : 0;
      this.emit('COMBAT_END', { kind: this.encounterKind, duration: dur, floor: this.floor, won: false });

      if (this.encounterKind === 'tribulation') {
        const realm = G.REALMS[p.realmIndex];
        const lostQi = Math.round(realm.qiRequired * 0.35);
        p.qi = Math.max(0, p.qi - lostQi);
        p.hp = Math.max(1, Math.round(p.stats.maxHp * 0.25));
        p.shield = 0;
        this.metrics.tribFails += 1;
        this.log(`💥 渡劫失败！重伤散去 ${lostQi} 修为，暂且保命！`, 'danger');
        this.enterAdvancing();
        return;
      }

      this.phase = 'DEFEAT';
      this.paused = false;
      this.log(`☠ 陨落于问仙塔第 ${this.floor} 层……轮回再启！`, 'danger');
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    // === 2D MECHANIC-AWARE DRAFTING (NO blind same-color feeding!) ===

    _weightedPick(candidates, weightFn) {
      if (!candidates.length) return null;
      const weights = candidates.map((c) => Math.max(0.1, weightFn(c)));
      const total = weights.reduce((a, b) => a + b, 0);
      let r = this.rng.next() * total;
      for (let i = 0; i < candidates.length; i++) {
        r -= weights[i];
        if (r <= 0) return candidates[i];
      }
      return candidates[candidates.length - 1];
    }

    _computeMechanicBadge(el, eng, provides, consumes) {
      const s = this.player.stats;
      if (!s) return null;

      // 1. Check if picking this element immediately unlocks a Duo Law!
      if (el) {
        for (const law of G.DUO_LAWS) {
          if (s.activeLawSet.has(law.id)) continue;
          if (!law.pair.includes(el)) continue;
          const other = law.pair[0] === el ? law.pair[1] : law.pair[0];
          const curEl = s.elementCounts[el] || 0;
          const curOther = s.elementCounts[other] || 0;
          if (curOther >= 2 && curEl === 1) {
            return { text: `⚡ 解锁法则：${law.name}`, tone: 'purple' };
          }
        }
      }

      // 2. Check if picking this completes an Engine Resonance (2/4)
      if (eng && (s.engineCounts[eng] === 1 || s.engineCounts[eng] === 3)) {
        const next = s.engineCounts[eng] + 1;
        return { text: `✨ 激活引擎：${G.ENGINES[eng].name}(${next}/4)`, tone: next === 4 ? 'gold' : 'jade' };
      }

      // 3. Generator <-> Spender loop detection!
      const resNames = { intent: '剑意', burn: '灼烧', frost: '寒霜', poison: '剧毒', shock: '感电', shield: '护盾' };
      if (consumes && s.provides.has(consumes)) {
        return { text: `💥 可消耗/引爆你的${resNames[consumes] || consumes}`, tone: 'gold' };
      }
      if (provides && s.consumes.has(provides)) {
        return { text: `🔋 补足你的${resNames[provides] || provides}产源`, tone: 'azure' };
      }

      // 4. Counter for current floor's enemy trait!
      if (this.floorTrait) {
        const tr = G.ENEMY_TRAITS[this.floorTrait];
        if (tr.counter.includes(el) || tr.counter.includes(eng)) {
          return { text: `${tr.icon} 克制本层：${tr.name}`, tone: 'jade' };
        }
      }

      return null;
    }

    collectAutoRest() {
      const p = this.player;
      const heal = G.Combat.healPlayer(this, p.stats.maxHp * 0.28, false, true);
      const pk = { icon: '💧', name: '战前灵泉', text: `自动调息回血 +${heal}`, color: '#6bd49b' };
      this.log(`💧 踏过战前灵泉，自动调息回复 ${heal} 气血，迎战镇塔妖王！`, 'victory');
      this.emit('PICKUP_COLLECTED', pk);
      this.advanceWaveIndex();
    }

    collectPickup() {
      const p = this.player;
      const pk = this.rng.pick(G.ROAD_PICKUPS);
      if (pk.effect) p.gateBuffs.push({ name: pk.name, headline: pk.text, effect: pk.effect });
      this.recalcStats(false);
      if (pk.action) this._executeAction(pk.action);
      this.recalcStats(false);
      this.log(`🔮 吸收【${pk.name}】：${pk.text}`, 'drop');
      this.emit('PICKUP_COLLECTED', pk);
      this.advanceWaveIndex();
    }

    openBuffDraft() {
      const p = this.player;
      const options = [];
      const usedKeys = new Set();
      const patterns = [
        ['talent', 'talent', 'technique'],
        ['talent', 'technique', 'equipment'],
        ['technique', 'talent', 'talent'],
        ['talent', 'talent', 'talent'],
      ];
      for (const cat of this.rng.pick(patterns)) {
        const opt = this._buildCardOption(cat, false, usedKeys);
        if (opt) options.push(opt);
      }

      this.phase = 'CHOICE';
      this.pendingChoices = {
        id: ++this._choiceSeq,
        mode: 'cards',
        draftKind: 'buff',
        columns: 3,
        picksTotal: 1,
        picksRemaining: 1,
        title: '道韵赐福 · 三选一',
        subtitle: this.floorTrait
          ? `本层特征：${G.ENEMY_TRAITS[this.floorTrait].icon}${G.ENEMY_TRAITS[this.floorTrait].name} — 针对性构筑更易通关！`
          : '搭配不同属性与引擎，激活【双系法则】！',
        allowSkip: true,
        canReroll: true,
        skipQi: Math.round(20 * Math.pow(1.16, this.floor - 1)),
        options,
      };
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    openPavilionDraft(isBoss) {
      const usedKeys = new Set();
      const options = [];

      const techOpt = this._buildCardOption('technique', isBoss, usedKeys);
      if (techOpt) options.push(techOpt);

      const talOpt = this._buildCardOption('talent', isBoss, usedKeys);
      if (talOpt) options.push(talOpt);

      const boon = this.rng.pick(G.RISK_BOONS);
      options.push({
        type: 'boon',
        data: boon,
        matchBadge: boon.isRisk ? { text: '⚠ 高风险增幅', tone: 'purple' } : { text: '✦ 强力增幅', tone: 'gold' },
      });

      const eqOpt = this._buildCardOption('equipment', isBoss, usedKeys);
      if (eqOpt) options.push(eqOpt);

      const picks = 1;
      this.phase = 'CHOICE';
      this.pendingChoices = {
        id: ++this._choiceSeq,
        mode: 'cards',
        draftKind: isBoss ? 'boss' : 'pavilion',
        columns: 4,
        picksTotal: picks,
        picksRemaining: picks,
        title: isBoss ? `斩魔重赏 · 第 ${this.floor} 层通关（四选一）` : '🏛 四象机缘阁 · 四选一',
        subtitle: isBoss
          ? '妖王伏诛！回复 20% 气血，刷新 +1 —— 请择一高品重赏！'
          : '功法、天赋引擎、道韵增幅、法宝四象齐聚，每层仅此一次抉择。',
        allowSkip: !isBoss,
        canReroll: true,
        skipQi: Math.round(30 * Math.pow(1.16, this.floor - 1)),
        options,
      };
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    _buildCardOption(category, isBoss, usedKeys) {
      const p = this.player;
      const s = p.stats;

      if (category === 'technique') {
        const candidates = G.TECHNIQUES.filter((tpl) => {
          if (usedKeys.has('tech_' + tpl.id)) return false;
          const owned = p.techniques.find((t) => t.id === tpl.id);
          return !owned || owned.level < tpl.maxLevel;
        });
        if (candidates.length > 0) {
          const picked = this._weightedPick(candidates, (tpl) => {
            let w = 1.0;
            const owned = p.techniques.find((t) => t.id === tpl.id);
            if (owned) w += 0.9; // Moderate upgrade bias, NOT overwhelming
            if (tpl.consumes && s.provides.has(tpl.consumes)) w += 0.9; // Encourage combo loops!
            if (tpl.provides && s.consumes.has(tpl.provides)) w += 0.8;
            if (tpl.rarity === 'legendary') w *= isBoss ? 1.2 : 0.45;
            return w;
          });
          usedKeys.add('tech_' + picked.id);
          const owned = p.techniques.find((t) => t.id === picked.id);
          const willReplace = !owned && p.techniques.length >= s.techSlots;
          return {
            type: 'technique',
            data: picked,
            isUpgrade: Boolean(owned),
            willReplace,
            nextLevel: owned ? owned.level + 1 : 1,
            matchBadge: owned
              ? { text: `⬆ 进阶 Lv.${owned.level + 1}`, tone: 'gold' }
              : this._computeMechanicBadge(picked.tag, picked.engine, picked.provides, picked.consumes),
          };
        }
        category = 'talent';
      }

      if (category === 'talent') {
        const ownedIds = new Set(p.talents.map((t) => t.id));
        const candidates = G.TALENTS.filter((t) => !ownedIds.has(t.id) && !usedKeys.has('tal_' + t.id));
        if (candidates.length > 0) {
          const picked = this._weightedPick(candidates, (t) => {
            let w = 1.0;
            if (t.engine === s.dominantEngine) w += 0.45; // Mild engine bias only
            if (t.consumes && s.provides.has(t.consumes)) w += 0.95;
            if (t.provides && s.consumes.has(t.provides)) w += 0.85;
            if (t.kind === 'curse') w *= this.floor >= 2 ? 0.55 : 0.15;
            if (t.rarity === 'legendary') w *= isBoss ? 1.2 : 0.65;
            return w;
          });
          usedKeys.add('tal_' + picked.id);
          return {
            type: 'talent',
            data: picked,
            matchBadge:
              picked.kind === 'curse'
                ? { text: '😈 心魔规则卡', tone: 'purple' }
                : this._computeMechanicBadge(picked.tag, picked.engine, picked.provides, picked.consumes),
          };
        }
        category = 'equipment';
      }

      const realm = G.REALMS[p.realmIndex];
      const item = G.generateEquipment(this.rng, this.floor + (isBoss ? 1 : 0), {
        minRarity: isBoss ? 'rare' : 'uncommon',
        allowNatal: realm.natalUnlocked && (isBoss ? this.rng.chance(0.42) : this.rng.chance(0.18)),
        engine: this.rng.chance(0.32) ? s.dominantEngine : undefined,
      });
      return {
        type: 'equipment',
        data: item,
        matchBadge: this._computeMechanicBadge(item.tag, item.engine),
      };
    }

    openChestEvent() {
      const realm = G.REALMS[this.player.realmIndex];
      const gear1 = G.generateEquipment(this.rng, this.floor, { minRarity: 'uncommon', allowNatal: realm.natalUnlocked && this.rng.chance(0.22) });
      const gear2 = G.generateEquipment(this.rng, this.floor, { minRarity: 'rare', allowNatal: realm.natalUnlocked && this.rng.chance(0.2) });
      const qiBonus = Math.round(34 * Math.pow(1.16, this.floor - 1));
      this.phase = 'CHOICE';
      this.pendingChoices = {
        id: ++this._choiceSeq,
        mode: 'cards',
        columns: 3,
        picksTotal: 1,
        picksRemaining: 1,
        title: '🎁 聚宝灵匣 · 路遇奇珍',
        subtitle: '择一件法宝补齐属性/引擎，或取走修为与刷新签。',
        allowSkip: false,
        canReroll: false,
        options: [
          { type: 'equipment', data: gear1, matchBadge: this._computeMechanicBadge(gear1.tag, gear1.engine) },
          { type: 'equipment', data: gear2, matchBadge: this._computeMechanicBadge(gear2.tag, gear2.engine) },
          {
            type: 'event_action',
            data: { name: '灵石与悟道签', icon: '🎲', rarity: 'rare', desc: `立刻获得 +${qiBonus} 修为，并 +1 次【悟道刷新】！`, action: { flatQi: qiBonus, rerolls: 1 } },
          },
        ],
      };
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    openSpringEvent() {
      const qiBonus = Math.round(42 * Math.pow(1.16, this.floor - 1));
      this.phase = 'CHOICE';
      this.pendingChoices = {
        id: ++this._choiceSeq,
        mode: 'cards',
        columns: 3,
        picksTotal: 1,
        picksRemaining: 1,
        title: '💧 仙山灵泉 · 驻足调息',
        subtitle: '跨层不再自动回血，灵泉是宝贵的续航节点！',
        allowSkip: false,
        canReroll: false,
        options: [
          { type: 'event_action', data: { name: '痛饮灵泉', icon: '💧', rarity: 'uncommon', desc: '回复 55% 最大气血，并永久 +8% 最大气血。', effect: { maxHpPct: 0.08 }, action: { healPct: 0.55 } } },
          { type: 'event_action', data: { name: '静坐吐纳', icon: '🌟', rarity: 'rare', desc: `获得 +${qiBonus} 修为并回复 18% 气血。`, action: { flatQi: qiBonus, healPct: 0.18 } } },
          { type: 'event_action', data: { name: '观泉悟道', icon: '🎲', rarity: 'epic', desc: '获得 +2 次【悟道刷新】并回复 20% 气血。', action: { rerolls: 2, healPct: 0.2 } } },
        ],
      };
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    openForgeEvent() {
      const p = this.player;
      const upgradable = p.techniques.filter((t) => t.level < G.TECH_MAP[t.id].maxLevel);
      const equipped = Object.values(p.equipment).filter(Boolean);
      const options = [];
      if (upgradable.length > 0) {
        const pick = this.rng.pick(upgradable);
        const tpl = G.TECH_MAP[pick.id];
        options.push({
          type: 'event_action',
          data: { name: `淬炼《${tpl.name}》`, icon: '📖', rarity: 'epic', desc: `将《${tpl.name}》提升至 Lv.${pick.level + 1}！`, action: { upgradeTechId: pick.id } },
          matchBadge: { text: `⬆ Lv.${pick.level} → Lv.${pick.level + 1}`, tone: 'gold' },
        });
      }
      if (equipped.length > 0) {
        const target = this.rng.pick(equipped);
        options.push({
          type: 'event_action',
          data: { name: `重铸【${target.name}】`, icon: '🔨', rarity: 'rare', desc: '强化此法宝基础属性 +35% 并升华品阶！', action: { empowerSlot: target.slot } },
          matchBadge: { text: '⬆ 装备升华', tone: 'azure' },
        });
      }
      options.push({
        type: 'event_action',
        data: { name: '锻造高品法宝', icon: '⚔', rarity: 'epic', desc: '打造 1 件玄品以上法宝！', action: { grantGear: { minRarity: 'rare' } } },
      });
      this.phase = 'CHOICE';
      this.pendingChoices = {
        id: ++this._choiceSeq,
        mode: 'cards',
        columns: options.length,
        picksTotal: 1,
        picksRemaining: 1,
        title: '🔨 古仙炼器炉 · 精进战力',
        subtitle: '强化已有功法或法宝，应对高层铁甲与狂暴。',
        allowSkip: false,
        canReroll: false,
        options,
      };
      this.emit('STATE_CHANGE', this.getSnapshot());
    }

    rerollChoices() {
      if (this.phase !== 'CHOICE' || !this.pendingChoices || !this.pendingChoices.canReroll) return false;
      if (this.player.rerolls <= 0) return false;
      const pc = this.pendingChoices;
      if (pc.picksTotal && pc.picksRemaining < pc.picksTotal) return false;
      this.player.rerolls -= 1;
      this.log(`🎲 使用【悟道刷新】（剩余 ${this.player.rerolls}）。`, 'muted');
      if (pc.draftKind === 'starter') this.openStarterDraft();
      else if (pc.draftKind === 'pavilion') this.openPavilionDraft(false);
      else if (pc.draftKind === 'boss') this.openPavilionDraft(true);
      else this.openBuffDraft();
      return true;
    }

    _executeAction(action) {
      if (!action) return;
      const p = this.player;
      if (action.hpCostPct) p.hp = Math.max(1, p.hp - Math.round(p.hp * action.hpCostPct));
      if (action.healPct) G.Combat.healPlayer(this, p.stats.maxHp * action.healPct, true, true);
      if (action.rerolls) p.rerolls += action.rerolls;
      if (action.flatQi) this.gainQi(action.flatQi, '奇遇');
      if (action.qiMult) this.gainQi(Math.round(28 * Math.pow(1.16, this.floor - 1) * action.qiMult), '灵机');
      if (action.upgradeRandomTech) {
        const list = p.techniques.filter((t) => t.level < G.TECH_MAP[t.id].maxLevel);
        if (list.length > 0) this.rng.pick(list).level += 1;
      }
      if (action.upgradeTechId) {
        const t = p.techniques.find((x) => x.id === action.upgradeTechId);
        if (t && t.level < G.TECH_MAP[t.id].maxLevel) t.level += 1;
      }
      if (action.empowerSlot && p.equipment[action.empowerSlot]) {
        const item = p.equipment[action.empowerSlot];
        if (item.stats.atk) item.stats.atk = Math.round(item.stats.atk * 1.35);
        if (item.stats.maxHp) item.stats.maxHp = Math.round(item.stats.maxHp * 1.35);
        if (item.stats.def) item.stats.def = Math.round(item.stats.def * 1.35);
        const rIdx = G.RARITY_ORDER.indexOf(item.rarity);
        if (rIdx >= 0 && rIdx < G.RARITY_ORDER.length - 1) item.rarity = G.RARITY_ORDER[rIdx + 1];
        if (!item.name.endsWith('+')) item.name += '+';
        item.power = G.calcItemPower(item.stats);
      }
      if (action.grantGear) {
        const realm = G.REALMS[p.realmIndex];
        const item = G.generateEquipment(this.rng, this.floor, {
          minRarity: action.grantGear.minRarity || 'rare',
          allowNatal: realm.natalUnlocked && this.rng.chance(0.25),
        });
        const prev = p.equipment[item.slot];
        if (!prev || item.power > prev.power) {
          p.equipment[item.slot] = item;
          if (prev) this.gainQi(prev.qiValue, '替换炼化');
          this.log(`🎁 锻造并装备 [${G.RARITIES[item.rarity].name}] ${item.name}！`, 'highlight');
        } else {
          this.addItemToBagOrSalvage(item);
        }
      }
    }

    selectChoice(index) {
      if ((this.phase !== 'CHOICE' && this.phase !== 'BREAKTHROUGH_CHOICE') || !this.pendingChoices) return false;
      const p = this.player;
      const wasBreakthrough = this.phase === 'BREAKTHROUGH_CHOICE';
      const pc = this.pendingChoices;

      if (index === -1 && pc.allowSkip) {
        const qi = this.gainQi(pc.skipQi, '炼化机缘');
        this.log(`♻ 舍弃机缘，吐纳 +${qi} 修为。`, 'muted');
        this.pendingChoices = null;
        this.advanceWaveIndex();
        return true;
      }

      const opt = pc.options[index];
      if (!opt || opt.picked) return false;

      if (opt.type === 'technique') {
        const existing = p.techniques.find((t) => t.id === opt.data.id);
        if (existing) {
          existing.level = Math.min(opt.data.maxLevel, existing.level + 1);
          this.log(`📖 《${opt.data.name}》精进至 Lv.${existing.level}！`, opt.data.tag);
        } else if (p.techniques.length >= p.stats.techSlots) {
          // Open replacement modal so player can swap any old technique!
          this.pendingReplace = {
            newTech: opt.data,
            choiceIndex: index,
            wasBreakthrough,
            returnPhase: this.phase,
          };
          this.phase = 'REPLACE_TECH';
          this._choiceSeq++;
          this.emit('STATE_CHANGE', this.getSnapshot());
          return true;
        } else {
          p.techniques.push({ id: opt.data.id, level: 1, cdTimer: 0, cdMax: opt.data.cooldown || 0 });
          this.log(`📖 领悟新功法《${opt.data.name}》！`, opt.data.tag);
        }
        this.recalcStats(false);
      } else if (opt.type === 'talent') {
        p.talents.push(opt.data);
        if (opt.data.onPick) this._executeAction(opt.data.onPick);
        this.recalcStats(false);
        this.log(`🌟 领悟【${opt.data.name}】！`, opt.data.tag);
      } else if (opt.type === 'dao') {
        p.daos.push(opt.data);
        this.recalcStats(true);
        this.log(`👑 凝练大道【${opt.data.name}】！`, 'highlight');
      } else if (opt.type === 'equipment') {
        const item = opt.data;
        const prev = p.equipment[item.slot];
        p.equipment[item.slot] = item;
        if (prev) {
          const qi = this.gainQi(prev.qiValue, '替换炼化');
          this.log(`🛡 换上 [${G.RARITIES[item.rarity].name}] ${item.name}（旧件 +${qi} 修为）。`, 'highlight');
        } else {
          this.log(`🛡 装备 [${G.RARITIES[item.rarity].name}] ${item.name}！`, 'highlight');
        }
        this.recalcStats(false);
      } else if (opt.type === 'boon' || opt.type === 'event_action') {
        if (opt.data.effect) p.gateBuffs.push({ name: opt.data.name, headline: opt.data.headline || opt.data.name, effect: opt.data.effect });
        this.recalcStats(false);
        if (opt.data.action) this._executeAction(opt.data.action);
        this.recalcStats(false);
        this.log(`✦ 选择【${opt.data.name}】！`, 'highlight');
      }

      opt.picked = true;
      return this._finishChoiceStep(wasBreakthrough);
    }

    confirmReplaceTech(slotIndex) {
      if (this.phase !== 'REPLACE_TECH' || !this.pendingReplace) return false;
      const pr = this.pendingReplace;
      const p = this.player;
      if (slotIndex === -1) {
        // Cancel back to choice modal
        this.phase = pr.returnPhase;
        this.pendingReplace = null;
        this._choiceSeq++;
        this.emit('STATE_CHANGE', this.getSnapshot());
        return true;
      }
      const old = p.techniques[slotIndex];
      if (!old) return false;
      const oldTpl = G.TECH_MAP[old.id];
      const refundQi = this.gainQi(Math.round((25 + old.level * 18) * Math.pow(1.12, this.floor - 1)), '散功炼化');
      p.techniques[slotIndex] = { id: pr.newTech.id, level: 1, cdTimer: 0, cdMax: pr.newTech.cooldown || 0 };
      this.recalcStats(false);
      this.log(`🔄 以《${pr.newTech.name}》替换《${oldTpl.name}》Lv.${old.level}（散功回收 +${refundQi} 修为）！`, pr.newTech.tag);

      if (this.pendingChoices && this.pendingChoices.options[pr.choiceIndex]) {
        this.pendingChoices.options[pr.choiceIndex].picked = true;
      }
      this.phase = pr.returnPhase;
      this.pendingReplace = null;
      return this._finishChoiceStep(pr.wasBreakthrough);
    }

    _finishChoiceStep(wasBreakthrough) {
      const pc = this.pendingChoices;
      const remaining = (pc && pc.picksRemaining ? pc.picksRemaining : 1) - 1;
      if (pc && remaining > 0) {
        pc.picksRemaining = remaining;
        pc.canReroll = false;
        pc.id = ++this._choiceSeq;
        pc.subtitle = `已收入 1 项，还可以再选 ${remaining} 项！`;
        this.emit('STATE_CHANGE', this.getSnapshot());
        return true;
      }
      const isStarter = Boolean(pc && pc.isStarter);
      this.pendingChoices = null;
      if (wasBreakthrough || isStarter) this.enterAdvancing();
      else this.advanceWaveIndex();
      return true;
    }

    setSpeed(speed) { this.speed = speed; this.emit('STATE_CHANGE', this.getSnapshot()); }
    togglePause() { if (this.phase === 'START' || this.phase === 'DEFEAT') return; this.paused = !this.paused; this.emit('STATE_CHANGE', this.getSnapshot()); }
    toggleSetting(key) { if (key in this.settings) { this.settings[key] = !this.settings[key]; this.emit('STATE_CHANGE', this.getSnapshot()); } }

    tick(rawDt) {
      if (this.paused) return;
      if (this.phase !== 'ADVANCING' && this.phase !== 'COMBAT') return;

      const dt = Math.min(0.1, rawDt) * this.speed;
      this.metrics.elapsed += dt;

      if (this.phase === 'ADVANCING') {
        this.advanceTimer += dt;
        if (this.advanceTimer >= this.advanceDuration) this.arriveAtCurrentNode();
      } else if (this.phase === 'COMBAT') {
        const subSteps = this.speed >= 4 ? 4 : this.speed >= 2 ? 2 : 1;
        const stepDt = dt / subSteps;
        for (let i = 0; i < subSteps; i++) {
          if (this.phase !== 'COMBAT') break;
          G.Combat.stepCombat(this, stepDt);
          if (G.Combat.aliveEnemies(this).length === 0) { this.onEncounterCleared(); break; }
          if (this.player.hp <= 0) { this.onPlayerDefeated(); break; }
        }
      }
      this.emit('TICK', this.getSnapshot());
    }

    getSnapshot() {
      return {
        phase: this.phase,
        floor: this.floor,
        floorTrait: this.floorTrait,
        wave: this.wave,
        wavePlan: this.wavePlan,
        nextNode: this.wavePlan[this.wave] || null,
        advanceProgress: this.advanceDuration > 0 ? Math.min(1, this.advanceTimer / this.advanceDuration) : 0,
        speed: this.speed,
        paused: this.paused,
        settings: { ...this.settings },
        player: this.player,
        enemies: this.enemies,
        encounterKind: this.encounterKind,
        lootBag: this.lootBag,
        pendingChoices: this.pendingChoices,
        pendingReplace: this.pendingReplace,
        choiceSeq: this._choiceSeq,
        breakthroughReady: this.canBreakthrough(),
        breakthroughQueued: this.breakthroughQueued,
        overflowBonus: this.getOverflowBonus(),
        metrics: { ...this.metrics },
      };
    }
  }

  G.GameEngine = GameEngine;
})(typeof globalThis !== 'undefined' ? globalThis : window);
