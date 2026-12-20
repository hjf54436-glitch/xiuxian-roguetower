(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  function fmtTime(sec) {
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function tagBadgeHtml(tagId) {
    const t = G.ELEMENTS[tagId];
    if (!t) return '';
    return `<span class="tag-pill" style="color:${t.color};background:${t.bg}">${t.icon}${t.name}</span>`;
  }

  function engBadgeHtml(engId) {
    const e = G.ENGINES[engId];
    if (!e) return '';
    return `<span class="eng-pill" style="color:${e.color}">${e.icon}${e.name}</span>`;
  }

  function targetBadgeHtml(target, isAoe) {
    if (target === 'all' || isAoe) return `<span class="target-pill target-all">🌊群体</span>`;
    if (target === 'random') return `<span class="target-pill target-random">⚡弹射</span>`;
    if (target === 'single') return `<span class="target-pill target-single">🎯单体</span>`;
    return '';
  }

  function itemStatsSummary(item) {
    const parts = [];
    if (item.stats.atk) parts.push(`攻击 +${item.stats.atk}`);
    if (item.stats.maxHp) parts.push(`气血 +${item.stats.maxHp}`);
    if (item.stats.def) parts.push(`防御 +${item.stats.def}`);
    if (item.affixTexts && item.affixTexts.length) parts.push(...item.affixTexts);
    return parts.join(' · ');
  }

  class TextRenderer {
    constructor(engine) {
      this.engine = engine;
      this.$ = (id) => document.getElementById(id);
      this._lastModalKey = null;
      this._lastLogId = 0;
      this._scrollY = 0;
      this._lastAdvanceProg = 0;
      this._renderedEncounterKey = '';
      this._bindEvents();
      this._bindControls();
      this.renderFull(engine.getSnapshot());
    }

    _bindEvents() {
      this.engine.on('STATE_CHANGE', (snap) => this.renderFull(snap));
      this.engine.on('TICK', (snap) => this.renderTick(snap));
      this.engine.on('LOG', (entry) => this.appendLog(entry));
      this.engine.on('DAMAGE', (ev) => this.spawnFloat(ev));
      this.engine.on('HEAL', (ev) => this.spawnFloat({ target: ev.target, text: `+${ev.amount}`, color: '#6bd49b' }));
      this.engine.on('SHIELD', (ev) => this.spawnFloat({ target: ev.target, text: `🛡+${ev.amount}`, color: '#78d5f5' }));
      this.engine.on('COMBO_TRIGGER', (ev) => {
        this.spawnComboToast(ev);
        this.shakeArena('sm');
      });
      this.engine.on('PICKUP_COLLECTED', (pk) => {
        this.spawnComboToast({ name: `${pk.icon} ${pk.name} · ${pk.text}`, color: pk.color });
        this.spawnVfxEl(`<div class="vfx-shield-wave" style="border-color:${pk.color};box-shadow:0 0 18px ${pk.color}"></div>`, 460);
      });
      this.engine.on('BASIC_ATTACK', (ev) => this.playBasicAttack(ev));
      this.engine.on('SKILL_CAST', (ev) => this.playSkillVfx(ev));
      this.engine.on('SUMMON_ATTACK', (ev) => this.playSummonAttack(ev));
      this.engine.on('ENEMY_SKILL', (ev) => this.playEnemySkillVfx(ev));
      this.engine.on('DODGE', (ev) => this.triggerAnim(this.$('sprite-player'), 'dodge-step', 300));
      this.engine.on('ENEMY_DEFEATED', (ev) => this.playEnemyDeath(ev));
      this.engine.on('FLOOR_CHANGE', (ev) => this.playFloorBanner(ev));
    }

    _bindControls() {
      document.querySelectorAll('[data-speed]').forEach((btn) => {
        btn.addEventListener('click', () => this.engine.setSpeed(Number(btn.dataset.speed)));
      });
      this.$('btn-pause').addEventListener('click', () => this.engine.togglePause());
      this.$('btn-auto-salvage').addEventListener('click', () => this.engine.toggleSetting('autoSalvageWeak'));
      this.$('btn-pause-drop').addEventListener('click', () => this.engine.toggleSetting('pauseOnDrop'));
      this.$('btn-restart').addEventListener('click', () => {
        this.$('combat-log').innerHTML = '';
        this._lastLogId = 0;
        this.engine.resetToStart();
      });
      this.$('btn-breakthrough').addEventListener('click', () => this.engine.requestBreakthrough());
      const mBt = this.$('btn-mobile-bt');
      if (mBt) mBt.addEventListener('click', () => this.engine.requestBreakthrough());

      // Mobile bottom tab switcher
      const tabs = this.$('mobile-tabs');
      if (tabs) {
        tabs.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-tab]');
          if (!btn) return;
          const tab = btn.dataset.tab;
          this.$('app').dataset.mobileTab = tab;
          tabs.querySelectorAll('.mobile-tab').forEach((b) => b.classList.toggle('active', b === btn));
        });
      }

      // Keyboard shortcuts
      window.addEventListener('keydown', (e) => {
        const snap = this.engine.getSnapshot();
        if (e.code === 'Space') {
          if (snap.phase === 'COMBAT' || snap.phase === 'ADVANCING') {
            e.preventDefault();
            this.engine.togglePause();
          }
        } else if (e.key === 'b' || e.key === 'B') {
          this.engine.requestBreakthrough();
        } else if (snap.phase === 'CHOICE' || snap.phase === 'BREAKTHROUGH_CHOICE') {
          if (e.key === '1' || e.key === '2' || e.key === '3' || e.key === '4') {
            this.engine.selectChoice(Number(e.key) - 1);
          }
          if ((e.key === 'r' || e.key === 'R') && snap.phase === 'CHOICE') {
            this.engine.rerollChoices();
          }
        }
      });

      // Delegated clicks for loot bag
      this.$('loot-list').addEventListener('click', (e) => {
        const eqBtn = e.target.closest('[data-equip]');
        if (eqBtn) this.engine.equipFromBag(eqBtn.dataset.equip);
        const salBtn = e.target.closest('[data-salvage]');
        if (salBtn) this.engine.salvageFromBag(salBtn.dataset.salvage);
      });
    }

    appendLog(entry) {
      if (entry.id <= this._lastLogId) return;
      this._lastLogId = entry.id;
      const box = this.$('combat-log');
      const div = document.createElement('div');
      div.className = `log-line tone-${entry.tone}`;
      div.innerHTML = `<span class="log-time mono">[${fmtTime(entry.time)}]</span>${entry.text}`;
      box.appendChild(div);
      while (box.children.length > 130) box.removeChild(box.firstChild);
      box.scrollTop = box.scrollHeight;
    }

    _getEnemyX(uid) {
      const list = this.engine.enemies || [];
      const idx = list.findIndex((e) => e.uid === uid);
      if (idx === -1 || list.length <= 1) return 50;
      if (list.length === 2) return idx === 0 ? 34 : 66;
      return idx === 0 ? 22 : idx === 1 ? 50 : 78;
    }

    spawnFloat(ev) {
      let layer, sprite;
      if (ev.target === 'player') {
        layer = this.$('float-player');
        sprite = this.$('sprite-player');
      } else {
        const uid = ev.enemyUid || (this.engine.enemies && this.engine.enemies[0] && this.engine.enemies[0].uid);
        layer = document.getElementById(`float-${uid}`);
        sprite = document.getElementById(`sprite-${uid}`);
      }
      if (!layer) return;
      const el = document.createElement('div');
      el.className = 'float-num' + (ev.isCrit ? ' crit' : '');
      const jitter = (Math.random() - 0.5) * 32;
      el.style.left = `calc(50% + ${jitter}px)`;
      el.style.top = ev.isDot ? '44%' : '22%';
      el.style.color = ev.color || '#fff';
      if (ev.text) el.textContent = ev.text;
      else if (ev.dodged) el.textContent = '闪避';
      else el.textContent = `${ev.isCrit ? '暴击 ' : ''}-${ev.amount}`;
      layer.appendChild(el);
      setTimeout(() => el.remove(), 750);

      if (!ev.text && !ev.dodged && !ev.isDot && sprite) {
        const cls = ev.target === 'player' ? 'hit-recoil-down' : 'hit-recoil-up';
        this.triggerAnim(sprite, cls, 200);
        const y = ev.target === 'player' ? 74 : 28;
        const x = ev.target === 'player' ? 50 : this._getEnemyX(ev.enemyUid);
        this.spawnVfxEl(`<div class="vfx-spark" style="left:${x + (Math.random() - 0.5) * 6}%;top:${y + (Math.random() - 0.5) * 6}%;--col:${ev.isCrit ? '#ffd166' : '#fff'}"></div>`, 240);
        if (ev.isCrit) this.shakeArena('sm');
      }
    }

    triggerAnim(el, cls, ms) {
      if (!el) return;
      el.classList.remove(cls);
      void el.offsetWidth;
      el.classList.add(cls);
      clearTimeout(el._animTimer);
      el._animTimer = setTimeout(() => el.classList.remove(cls), ms);
    }

    shakeArena(size) {
      const stage = this.$('arena-stage');
      if (!stage) return;
      const cls = size === 'lg' ? 'shake-lg' : 'shake-sm';
      this.triggerAnim(stage, cls, size === 'lg' ? 300 : 200);
    }

    spawnVfxEl(html, ms) {
      const layer = this.$('vfx-layer');
      if (!layer) return;
      const wrap = document.createElement('div');
      wrap.innerHTML = html.trim();
      const node = wrap.firstChild;
      if (!node) return;
      layer.appendChild(node);
      setTimeout(() => node.remove(), ms);
    }

    playBasicAttack(ev) {
      if (ev.actor === 'player') {
        this.triggerAnim(this.$('sprite-player'), 'lunge-up', 220);
        const col = G.ELEMENTS[ev.tag] ? G.ELEMENTS[ev.tag].color : '#ffd166';
        const x = this._getEnemyX(ev.enemyUid);
        if (ev.isCleave) {
          this.spawnVfxEl(`<div class="vfx-aoe-wave" style="--col:${col};height:16px"></div>`, 280);
        } else {
          this.spawnVfxEl(`<div class="vfx-slash" style="left:${x}%;--ang:-24deg;background:linear-gradient(90deg,transparent,#fff,${col},transparent);box-shadow:0 0 12px ${col}"></div>`, 260);
        }
        if (ev.hits >= 2) {
          setTimeout(() => {
            this.spawnVfxEl(`<div class="vfx-slash" style="left:${x}%;--ang:24deg;background:linear-gradient(90deg,transparent,#fff,${col},transparent);box-shadow:0 0 12px ${col}"></div>`, 260);
          }, 90);
        }
      } else {
        const sp = document.getElementById(`sprite-${ev.enemyUid}`);
        if (sp) this.triggerAnim(sp, 'lunge-down', 240);
      }
    }

    playSkillVfx(ev) {
      const tpl = ev.tech;
      if (!tpl) return;
      const tag = tpl.tag || 'sword';
      const col = G.ELEMENTS[tag] ? G.ELEMENTS[tag].color : '#ebc168';
      const x = ev.isAoe ? 50 : this._getEnemyX(ev.enemyUid);
      this.triggerAnim(this.$('sprite-player'), 'lunge-up', 260);
      this.triggerAnim(this.$('sprite-player'), 'cast-glow', 340);
      this.spawnVfxEl(`<div class="vfx-callout" style="top:58%;color:${col}">《${tpl.name}》${ev.isEcho ? '·连发' : ''}</div>`, 760);

      if (ev.isAoe) {
        this.spawnVfxEl(`<div class="vfx-aoe-wave" style="--col:${col}"></div>`, 380);
      }

      if (tag === 'sword') {
        const angles = ev.isAoe ? [-40, 0, 40] : [-34, 30];
        angles.forEach((ang, i) => {
          setTimeout(() => {
            const sx = ev.isAoe ? 26 + i * 24 : x;
            this.spawnVfxEl(`<div class="vfx-slash" style="left:${sx}%;--ang:${ang}deg;width:130px;height:18px"></div>`, 300);
          }, i * 60);
        });
        this.shakeArena('sm');
      } else if (tag === 'flame') {
        this.spawnVfxEl(`<div class="vfx-projectile" style="left:${x}%;--from:68%;--to:28%;--col:#ff8547;width:18px;height:28px"></div>`, 200);
        setTimeout(() => {
          if (ev.isAoe) {
            [24, 50, 76].forEach((px) => this.spawnVfxEl(`<div class="vfx-flame-nova" style="left:${px}%;width:100px;height:100px"></div>`, 420));
          } else {
            this.spawnVfxEl(`<div class="vfx-flame-nova" style="left:${x}%"></div>`, 420);
          }
          this.shakeArena('lg');
        }, 110);
      } else if (tag === 'thunder') {
        this.spawnVfxEl(`<div class="vfx-flash"></div>`, 240);
        const bolts = ev.isAoe ? [24, 50, 76] : [x];
        bolts.forEach((bx, i) => {
          setTimeout(() => {
            this.spawnVfxEl(`
              <svg class="vfx-lightning" style="left:${bx}%" viewBox="0 0 60 180" preserveAspectRatio="none">
                <polyline points="32,0 16,58 36,64 12,126 30,130 22,180" fill="none" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>
                <polyline points="32,0 16,58 36,64 12,126 30,130 22,180" fill="none" stroke="#b8a4ff" stroke-width="10" stroke-opacity="0.55" stroke-linejoin="round"/>
              </svg>`, 340);
          }, i * 70);
        });
        this.shakeArena('lg');
      } else if (tag === 'poison') {
        this.spawnVfxEl(`<div class="vfx-projectile" style="left:${x}%;--from:68%;--to:28%;--col:#7be09b;width:14px;height:24px"></div>`, 190);
        setTimeout(() => {
          if (ev.isAoe) {
            [26, 50, 74].forEach((px) => this.spawnVfxEl(`<div class="vfx-poison" style="left:${px}%;width:105px"></div>`, 540));
          } else {
            this.spawnVfxEl(`<div class="vfx-poison" style="left:${x}%"></div>`, 540);
          }
        }, 100);
      } else if (tag === 'ice') {
        this.spawnVfxEl(`<div class="vfx-projectile" style="left:${x}%;--from:68%;--to:28%;--col:#7ce3ff;width:16px;height:26px"></div>`, 190);
        setTimeout(() => {
          if (ev.isAoe) {
            [24, 50, 76].forEach((px) => this.spawnVfxEl(`<div class="vfx-ice-nova" style="left:${px}%;width:105px;height:105px"></div>`, 420));
          } else {
            this.spawnVfxEl(`<div class="vfx-ice-nova" style="left:${x}%"></div>`, 420);
          }
          this.shakeArena('sm');
        }, 100);
      } else if (tag === 'blood') {
        this.spawnVfxEl(`<div class="vfx-slash" style="left:${x}%;--ang:-30deg;width:140px;height:20px;background:linear-gradient(90deg,transparent,#fff,#ff5c72,transparent);box-shadow:0 0 18px #ff5c72"></div>`, 290);
        this.spawnVfxEl(`<div class="vfx-shield-wave" style="border-color:#ff5c72;box-shadow:0 0 16px #ff5c72"></div>`, 420);
        this.shakeArena('sm');
      } else {
        this.spawnVfxEl(`<div class="vfx-shield-wave"></div>`, 460);
        this.shakeArena('sm');
      }
    }

    playSummonAttack(ev) {
      const el = document.querySelector(`.summon-unit[data-sidx="${ev.index}"]`);
      if (el) this.triggerAnim(el, 'attacking', 250);
      const tx = ev.isAoe ? 50 : this._getEnemyX(ev.enemyUid);
      this.spawnVfxEl(`<div class="vfx-projectile" style="left:${tx}%;--from:70%;--to:28%;--col:${ev.color};width:8px;height:16px"></div>`, 180);
    }

    playEnemySkillVfx(ev) {
      const sp = document.getElementById(`sprite-${ev.enemyUid}`);
      if (sp) {
        this.triggerAnim(sp, 'lunge-down', 280);
        this.triggerAnim(sp, 'cast-glow', 340);
      }
      const x = this._getEnemyX(ev.enemyUid);
      this.spawnVfxEl(`<div class="vfx-callout" style="left:${x}%;top:38%;color:#ff7b7b">【${ev.name}】</div>`, 760);
      this.spawnVfxEl(`<div class="vfx-projectile" style="left:${x}%;--from:32%;--to:74%;--col:#ff6b6b;width:16px;height:26px"></div>`, 200);
      setTimeout(() => this.shakeArena(ev.kind === 'boss' || ev.kind === 'tribulation' ? 'lg' : 'sm'), 120);
    }

    playEnemyDeath(ev) {
      const e = ev.enemy;
      const icon = e ? e.icon : '💀';
      const x = e ? this._getEnemyX(e.uid) : 50;
      this.spawnVfxEl(`<div class="vfx-death-ghost" style="left:${x}%">${icon}</div>`, 500);
      for (let i = 0; i < 3; i++) {
        setTimeout(() => {
          const arc = (i % 2 === 0 ? 1 : -1) * (24 + Math.random() * 40);
          this.spawnVfxEl(`<div class="vfx-qi-orb" style="left:${x}%;--arc:${arc}px"></div>`, 600);
        }, i * 55);
      }
    }

    playFloorBanner(ev) {
      const el = this.$('floor-banner-overlay');
      if (!el) return;
      const realm = G.REALMS[ev.realmIndex] || G.REALMS[0];
      const tr = ev.trait && G.ENEMY_TRAITS[ev.trait] ? ` · ${G.ENEMY_TRAITS[ev.trait].icon}${G.ENEMY_TRAITS[ev.trait].name}` : '';
      el.textContent = `—— 第 ${ev.floor} 层 · ${realm.shortName}域${tr} ——`;
      el.classList.remove('hidden');
      clearTimeout(this._floorBannerTimer);
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
      this._floorBannerTimer = setTimeout(() => el.classList.add('hidden'), 1280);
    }

    spawnComboToast(ev) {
      const layer = this.$('combo-toast-layer');
      if (!layer) return;
      const el = document.createElement('div');
      el.className = 'combo-toast';
      el.style.color = ev.color || '#ebc168';
      el.textContent = ev.name;
      layer.appendChild(el);
      setTimeout(() => el.remove(), 980);
    }

    renderControls(snap) {
      document.querySelectorAll('[data-speed]').forEach((btn) => {
        btn.classList.toggle('btn-active', Number(btn.dataset.speed) === snap.speed);
      });
      this.$('btn-pause').textContent = snap.paused ? '继续' : '暂停';
      this.$('btn-pause').classList.toggle('btn-active', snap.paused);
      this.$('btn-auto-salvage').textContent = `自动炼化：${snap.settings.autoSalvageWeak ? '开' : '关'}`;
      this.$('btn-auto-salvage').classList.toggle('on', snap.settings.autoSalvageWeak);
      this.$('btn-pause-drop').textContent = `掉落暂停：${snap.settings.pauseOnDrop ? '开' : '关'}`;
      this.$('btn-pause-drop').classList.toggle('on', snap.settings.pauseOnDrop);
    }

    renderFull(snap) {
      this.renderControls(snap);
      this.renderLeft(snap);
      this.renderCenterHeader(snap);
      this.renderStageStatic(snap);
      this.renderRight(snap);
      this.renderModal(snap);
      this.renderTick(snap);
    }

    renderLeft(snap) {
      const p = snap.player;
      const s = p.stats;
      const realm = G.REALMS[p.realmIndex];
      const sub = G.getSubStage(p.realmIndex, p.qi);

      const realmEl = this.$('realm-name');
      realmEl.textContent = `${realm.shortName} · ${sub}`;
      realmEl.style.color = realm.color;

      const rootEl = this.$('root-badge');
      if (p.spiritRoot) {
        rootEl.textContent = `${p.spiritRoot.icon} ${p.spiritRoot.name}`;
      } else {
        rootEl.textContent = '未择出身';
      }
      if (p.goldenCore) {
        rootEl.innerHTML = `${p.spiritRoot.icon} ${p.spiritRoot.name} <span style="color:${p.goldenCore.color}">· ${p.goldenCore.name.slice(0, 2)}</span>`;
      }

      this.$('player-power').textContent = `战力 ${s ? G.calcPower(s) : 0}`;

      // Breakthrough button (desktop + mobile quick bar)
      const btBtn = this.$('btn-breakthrough');
      const mBt = this.$('btn-mobile-bt');
      const ovHint = this.$('overflow-hint');
      const mRealm = this.$('mobile-realm-text');
      if (mRealm) {
        mRealm.textContent = `${realm.shortName}·${sub}`;
        mRealm.style.color = realm.color;
      }
      if (snap.breakthroughReady && snap.phase !== 'START' && snap.phase !== 'DEFEAT') {
        const nextR = G.REALMS[p.realmIndex + 1];
        btBtn.classList.remove('hidden');
        btBtn.classList.toggle('queued', snap.breakthroughQueued);
        btBtn.textContent = snap.breakthroughQueued
          ? `⛈ 战后即刻渡劫 · ${nextR.name}`
          : `⛈ 渡劫突破 → ${nextR.name} [B]`;
        if (mBt) {
          mBt.classList.remove('hidden');
          mBt.textContent = snap.breakthroughQueued ? '⛈ 待渡劫' : '⛈ 渡劫';
        }
        const soften = Math.round(snap.overflowBonus * 25);
        if (soften > 0) {
          ovHint.classList.remove('hidden');
          ovHint.textContent = `道基沉淀：天劫威力已削弱 ${soften}%`;
        } else {
          ovHint.classList.add('hidden');
        }
      } else {
        btBtn.classList.add('hidden');
        if (mBt) mBt.classList.add('hidden');
        ovHint.classList.add('hidden');
      }

      if (!s) return;

      // Stats grid
      this.$('stats-grid').innerHTML = `
        <div class="stat-cell"><span>攻击</span><span class="mono">${s.atk}</span></div>
        <div class="stat-cell"><span>气血</span><span class="mono">${s.maxHp}</span></div>
        <div class="stat-cell"><span>防御</span><span class="mono">${s.def}</span></div>
        <div class="stat-cell"><span>攻速</span><span class="mono">${s.atkSpeed.toFixed(2)}/s</span></div>
        <div class="stat-cell"><span>暴击</span><span class="mono">${Math.round(s.critRate * 100)}%</span></div>
        <div class="stat-cell"><span>暴伤</span><span class="mono">${Math.round(s.critDmg * 100)}%</span></div>
        <div class="stat-cell"><span>冷却缩减</span><span class="mono">${Math.round(s.cdr * 100)}%</span></div>
        <div class="stat-cell"><span>召唤物</span><span class="mono">${s.summonBlueprints.length} / ${s.maxSummons}</span></div>
      `;

      // Engine Resonance (Axis B)
      this.$('synergy-list').innerHTML = G.ENGINE_LIST.map((e) => {
        const cnt = s.engineCounts[e.id] || 0;
        const tier = s.engineTiers[e.id] || 0;
        const tip = `${e.desc}\n` + e.tiers.map((x) => `(${x.count}) ${x.label}：${x.desc}`).join('\n');
        return `<span class="syn-chip ${tier ? 'active-' + tier : ''}" title="${tip}">${e.icon} ${e.name} ${cnt}/4</span>`;
      }).join('');

      // Duo Laws (Cross-Element)
      const lawsCount = this.$('laws-count-text');
      if (lawsCount) lawsCount.textContent = `${s.activeLaws.length} / ${G.DUO_LAWS.length}`;
      const lawsList = this.$('laws-list');
      if (lawsList) {
        lawsList.innerHTML = G.DUO_LAWS.map((law) => {
          const unlocked = s.activeLawSet.has(law.id);
          const [a, b] = law.pair;
          const ea = G.ELEMENTS[a];
          const eb = G.ELEMENTS[b];
          const tip = `${law.icon} ${law.name}（需 ${ea.name}≥2 且 ${eb.name}≥2）\n${law.desc}`;
          return `<span class="law-chip ${unlocked ? 'unlocked' : ''}" style="--lcol:${law.color}" title="${tip}">${law.icon} ${law.name}</span>`;
        }).join('');
      }

      // Equipment
      const slotOrder = ['weapon', 'armor', 'accessory', 'natal'];
      this.$('equipment-list').innerHTML = slotOrder.map((slotId) => {
        const meta = G.SLOTS[slotId];
        const locked = slotId === 'natal' && !realm.natalUnlocked;
        if (locked) {
          return `<div class="equip-slot locked"><div class="equip-top"><span class="equip-name">${meta.icon} ${meta.name}</span><span class="equip-slot-label">筑基期解锁</span></div></div>`;
        }
        const item = p.equipment[slotId];
        if (!item) {
          return `<div class="equip-slot"><div class="equip-top"><span class="equip-name muted">${meta.icon} 空</span><span class="equip-slot-label">${meta.name}</span></div></div>`;
        }
        const rar = G.RARITIES[item.rarity];
        return `
          <div class="equip-slot" style="border-left-color:${rar.color}">
            <div class="equip-top">
              <span class="equip-name" style="color:${rar.color}">${tagBadgeHtml(item.tag)}${engBadgeHtml(item.engine)}${item.name}</span>
              <span class="equip-slot-label mono">战力 ${item.power}</span>
            </div>
            <div class="equip-stats">${itemStatsSummary(item)}</div>
          </div>
        `;
      }).join('');
    }

    renderCenterHeader(snap) {
      this.$('floor-title').textContent = `第 ${snap.floor} 层`;
      const fRealmIdx = G.getFloorRealmIndex(snap.floor);
      const fRealm = G.REALMS[fRealmIdx];
      const fTrait = snap.floorTrait ? G.ENEMY_TRAITS[snap.floorTrait] : null;
      this.$('floor-realm').textContent = fTrait ? `${fRealm.shortName}域 · ${fTrait.icon}${fTrait.name}` : `${fRealm.shortName}域`;
      this.$('meta-kills').textContent = `斩妖 ${snap.metrics.kills}`;
      this.$('meta-rerolls').textContent = `🎲 ${snap.player.rerolls}`;

      // Realm theme on persistent arena
      const stage = this.$('arena-stage');
      if (stage) {
        stage.className = stage.className.replace(/theme-\d/g, '').trim() + ` theme-${fRealmIdx}`;
      }

      // Compact wave dots inside header
      this.$('wave-nodes').innerHTML = snap.wavePlan.map((kind, i) => {
        const meta = G.NODE_META[kind] || G.NODE_META.mob;
        let cls = 'wave-node';
        if (i < snap.wave) cls += ' done';
        else if (i === snap.wave && (snap.phase === 'COMBAT' || snap.phase === 'ADVANCING' || snap.phase === 'CHOICE')) cls += ' current';
        if (kind === 'boss') cls += ' boss';
        const sym = i < snap.wave ? '✓' : meta.icon;
        return `<div class="${cls}" title="${meta.label}">${sym}</div>`;
      }).join('');
    }

    renderSummons(blueprints) {
      const layer = this.$('summon-layer');
      if (!layer) return;
      const list = blueprints || [];
      if (list.length === 0) {
        layer.innerHTML = '';
        return;
      }
      // Position summons symmetrically flaking left/right around the player on the vertical tower stage
      const coords = [
        [24, 52], [76, 52],
        [14, 34], [86, 34],
        [32, 22], [68, 22],
        [8, 62], [92, 62],
      ];
      layer.innerHTML = list.map((bp, i) => {
        const [x, y] = coords[i % coords.length];
        const delay = (i * 0.27).toFixed(2);
        return `<div class="summon-unit" data-sidx="${i}" style="left:${x}%;top:${y}%;--scol:${bp.color};animation-delay:${delay}s" title="${bp.name}">${bp.icon}</div>`;
      }).join('');
    }

    renderStageStatic(snap) {
      const rigP = this.$('rig-player');
      const form = this.$('enemy-formation');
      const prop = this.$('incoming-prop');
      const pill = this.$('stage-status-pill');
      const supEl = this.$('suppression-badge');
      const p = snap.player;

      this.$('player-icon').textContent = p.spiritRoot ? p.spiritRoot.icon : '🧘';
      if (p.stats) {
        this.$('player-hp-bar').style.width = Math.max(0, (p.hp / p.stats.maxHp) * 100) + '%';
        this.$('player-shield-bar').style.width = Math.min(100, (p.shield / p.stats.maxHp) * 100) + '%';
        this.$('player-hp-text').textContent = `${p.hp}/${p.stats.maxHp}`;
        this.renderSummons(p.stats.summonBlueprints);
      }

      if (snap.phase === 'ADVANCING') {
        rigP.classList.add('is-walking');
        rigP.classList.remove('is-idle');
        form.classList.add('hidden');
        this._renderedEncounterKey = '';
        supEl.classList.add('hidden');
        this.$('combo-counter').classList.add('hidden');
        this.$('enrage-badge').classList.add('hidden');
        const nextMeta = G.NODE_META[snap.nextNode] || G.NODE_META.mob;
        pill.textContent = snap.breakthroughQueued
          ? '⛈ 劫云汇聚中…'
          : `登塔向上 → ${nextMeta.icon} ${nextMeta.label}`;
        prop.classList.remove('hidden');
        this.$('prop-icon').textContent = snap.breakthroughQueued ? '⛈' : nextMeta.icon;
        this.$('prop-label').textContent = snap.breakthroughQueued ? '天劫降临' : nextMeta.label;
      } else if (snap.phase === 'COMBAT' && snap.enemies && snap.enemies.length > 0) {
        rigP.classList.remove('is-walking');
        rigP.classList.add('is-idle');
        prop.classList.add('hidden');
        form.classList.remove('hidden');

        const encKey = snap.enemies.map((e) => e.uid).join('_');
        if (this._renderedEncounterKey !== encKey) {
          this._renderedEncounterKey = encKey;
          form.className = `enemy-formation pack-${snap.enemies.length}`;
          form.innerHTML = snap.enemies.map((e) => {
            const trHtml = (e.traits || []).map((tid) => {
              const tr = G.ENEMY_TRAITS[tid];
              return tr ? `<span class="trait-pill" style="color:${tr.color}" title="${tr.desc}">${tr.icon}${tr.name}</span>` : '';
            }).join('');
            const kCls = e.kind === 'boss' ? ' is-boss' : e.kind === 'tribulation' ? ' is-trib' : e.kind === 'elite' ? ' is-elite' : '';
            return `
              <div class="fighter-rig rig-enemy is-idle${kCls}" id="rig-${e.uid}">
                <div class="trait-row">${trHtml}</div>
                <div class="overhead-hud">
                  <div class="overhead-name">
                    <span>${e.name}</span>
                    <span id="hp-text-${e.uid}" class="mono">${e.hp}/${e.maxHp}</span>
                  </div>
                  <div class="bar-track bar-oh">
                    <div id="hp-bar-${e.uid}" class="bar-fill bar-enemy-hp" style="width:100%"></div>
                    <div id="sh-bar-${e.uid}" class="bar-fill bar-shield" style="width:0%"></div>
                  </div>
                  <div class="bar-track bar-atb-oh">
                    <div id="atb-${e.uid}" class="bar-fill bar-enemy-atb"></div>
                  </div>
                  <div id="sk-${e.uid}" class="enemy-skill-hint hidden"></div>
                  <div id="st-${e.uid}" class="status-row status-center"></div>
                </div>
                <div class="sprite-body enemy-sprite" id="sprite-${e.uid}">
                  <div class="sprite-aura"></div>
                  <div class="sprite-ring"></div>
                  <span class="sprite-glyph">${e.icon}</span>
                </div>
                <div class="ground-shadow"></div>
                <div class="float-layer" id="float-${e.uid}"></div>
              </div>
            `;
          }).join('');
        }

        const lead = snap.enemies.find((e) => e.kind === snap.encounterKind) || snap.enemies[0];
        const eRealm = G.REALMS[lead.realmIndex];
        pill.textContent = lead.kind === 'tribulation'
          ? `⛈ 渡劫 · ${G.REALMS[lead.targetRealmIndex].name}`
          : `${eRealm.shortName} · ${snap.enemies.length > 1 ? `敌群 ×${snap.enemies.length}` : lead.title}`;

        const sup = G.getSuppression(p.realmIndex, lead.realmIndex);
        supEl.classList.remove('hidden');
        supEl.textContent = sup.label;
        supEl.className = `suppression-badge ${sup.type}`;
      } else {
        rigP.classList.remove('is-walking');
        rigP.classList.add('is-idle');
        prop.classList.add('hidden');
        if (snap.phase === 'START') {
          form.classList.add('hidden');
          pill.textContent = '择出身入塔';
        }
      }
    }

    renderRight(snap) {
      const p = snap.player;
      const realm = G.REALMS[p.realmIndex];
      const maxSlots = p.stats ? p.stats.techSlots : realm.techSlots;
      this.$('tech-slots-text').textContent = `${p.techniques.length} / ${maxSlots}`;

      if (p.techniques.length === 0) {
        this.$('tech-list').innerHTML = `<div class="empty-hint">尚未修习功法</div>`;
      } else {
        this.$('tech-list').innerHTML = p.techniques.map((t, idx) => {
          const tpl = G.TECH_MAP[t.id];
          const rar = G.RARITIES[tpl.rarity] || G.RARITIES.common;
          return `
            <div class="tech-card" style="border-left-color:${rar.color}">
              <div class="tech-top">
                <span class="tech-name">${tagBadgeHtml(tpl.tag)}${engBadgeHtml(tpl.engine)}${targetBadgeHtml(tpl.target)}${tpl.name}</span>
                <span class="tech-lv mono">Lv.${t.level} ${tpl.kind === 'passive' ? '被动' : ''}</span>
              </div>
              <div class="tech-desc">${tpl.desc(t.level)}</div>
              ${tpl.kind === 'active' ? `<div class="bar-track bar-xs"><div class="bar-fill bar-atb" id="tech-cd-${idx}"></div></div>` : ''}
            </div>
          `;
        }).join('');
      }

      const allPassives = [
        ...p.daos.map((d) => ({ ...d, isDao: true })),
        ...p.talents.map((t) => ({ ...t, isDao: false })),
        ...(p.gateBuffs || []).map((g) => ({ name: g.name, desc: g.headline, isGate: true })),
      ];
      this.$('talent-count-text').textContent = String(allPassives.length);
      if (allPassives.length === 0) {
        this.$('talent-list').innerHTML = `<div class="empty-hint">穿过前方赐福门即可获得增益</div>`;
      } else {
        this.$('talent-list').innerHTML = allPassives.map((item) => `
          <div class="talent-item ${item.isDao ? 'dao-item' : item.isGate ? 'gate-item' : ''}">
            ${item.tag ? tagBadgeHtml(item.tag) : ''}${item.engine ? engBadgeHtml(item.engine) : ''}<span class="talent-name">${item.isDao ? '👑 ' : item.isGate ? '✦ ' : ''}${item.name}</span>
            <span class="muted">${item.desc}</span>
          </div>
        `).join('');
      }

      // Loot bag
      this.$('loot-count-text').textContent = `${snap.lootBag.length} / 4`;
      const lootDot = this.$('mobile-loot-dot');
      if (lootDot) lootDot.classList.toggle('hidden', snap.lootBag.length === 0);
      if (snap.lootBag.length === 0) {
        this.$('loot-list').innerHTML = `<div class="empty-hint">击杀妖兽有概率掉落法宝</div>`;
      } else {
        this.$('loot-list').innerHTML = snap.lootBag.map((item) => {
          const rar = G.RARITIES[item.rarity];
          const cur = p.equipment[item.slot];
          const diff = item.power - (cur ? cur.power : 0);
          const diffHtml = diff >= 0
            ? `<span class="delta-up">+${diff} ▲</span>`
            : `<span class="delta-down">${diff} ▼</span>`;
          const qiVal = Math.round(item.qiValue * (1 + ((p.stats && p.stats.mods.salvageQiPct) || 0)));
          return `
            <div class="loot-card" style="border-left-color:${rar.color}">
              <div class="equip-top">
                <span class="equip-name" style="color:${rar.color}">${tagBadgeHtml(item.tag)}${engBadgeHtml(item.engine)}[${rar.name}] ${item.name}</span>
                <span class="equip-slot-label mono">${diffHtml}</span>
              </div>
              <div class="equip-stats">${G.SLOTS[item.slot].name} · ${itemStatsSummary(item)}</div>
              <div class="loot-actions">
                <button class="btn btn-xs btn-primary" data-equip="${item.uid}">装备</button>
                <button class="btn btn-xs" data-salvage="${item.uid}">炼化 (+${qiVal}修为)</button>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    renderTick(snap) {
      const p = snap.player;
      const realm = G.REALMS[p.realmIndex];
      this.$('meta-time').textContent = fmtTime(snap.metrics.elapsed);

      // Qi bar (desktop + mobile)
      const isMax = p.realmIndex >= G.REALMS.length - 1;
      const qiPct = isMax ? 100 : Math.min(100, (p.qi / realm.qiRequired) * 100);
      this.$('qi-bar').style.width = qiPct + '%';
      this.$('qi-text').textContent = isMax ? '已达巅峰' : `${p.qi} / ${realm.qiRequired}`;
      const mQiBar = this.$('mobile-qi-bar');
      const mQiNum = this.$('mobile-qi-num');
      if (mQiBar) mQiBar.style.width = qiPct + '%';
      if (mQiNum) mQiNum.textContent = isMax ? '巅峰' : `${p.qi}/${realm.qiRequired}`;

      // Vertical parallax scroll (stairs & walls scroll DOWN as hero climbs UP)
      if (snap.phase === 'ADVANCING') {
        const delta = snap.advanceProgress >= this._lastAdvanceProg
          ? snap.advanceProgress - this._lastAdvanceProg
          : snap.advanceProgress;
        this._lastAdvanceProg = snap.advanceProgress;
        this._scrollY += delta * 240;
        const tiles = this.$('arena-tiles');
        const pillars = this.$('arena-pillars');
        const wl = this.$('wall-left');
        const wr = this.$('wall-right');
        if (tiles) tiles.style.backgroundPositionY = `${this._scrollY}px`;
        if (pillars) pillars.style.backgroundPositionY = `${this._scrollY * 0.65}px`;
        if (wl) wl.style.backgroundPositionY = `${this._scrollY * 0.85}px`;
        if (wr) wr.style.backgroundPositionY = `${this._scrollY * 0.85}px`;

        const prop = this.$('incoming-prop');
        if (prop) {
          const targetY = snap.nextNode === 'pickup' || snap.nextNode === 'rest' ? 72 : 28;
          const y = -12 + (targetY - -12) * snap.advanceProgress;
          prop.style.top = `${y}%`;
        }
        return;
      }
      this._lastAdvanceProg = 0;

      if (snap.phase !== 'COMBAT' || !snap.enemies || !snap.enemies.length || !p.stats) return;
      const s = p.stats;

      // Combo counter & enrage badge
      const cc = this.$('combo-counter');
      if (p.combat && p.combat.comboCount >= 2) {
        cc.classList.remove('hidden');
        this.$('combo-num').textContent = `×${p.combat.comboCount}`;
      } else {
        cc.classList.add('hidden');
      }
      const enrageEl = this.$('enrage-badge');
      if (p.combat && p.combat.enrageStacks > 0) {
        enrageEl.classList.remove('hidden');
        enrageEl.textContent = `💢 狂暴 +${p.combat.enrageStacks * 16}%`;
      } else {
        enrageEl.classList.add('hidden');
      }

      // Player HP / Shield / ATB
      this.$('player-hp-bar').style.width = Math.max(0, (p.hp / s.maxHp) * 100) + '%';
      this.$('player-shield-bar').style.width = Math.min(100, (p.shield / s.maxHp) * 100) + '%';
      this.$('player-hp-text').textContent = `${p.hp}/${s.maxHp}${p.shield > 0 ? `+${p.shield}` : ''}`;

      if (p.combat && p.combat.attackInterval) {
        const atb = Math.max(0, Math.min(100, (1 - p.combat.attackTimer / p.combat.attackInterval) * 100));
        this.$('player-atk-bar').style.width = atb + '%';
      }

      // Update EVERY enemy unit in formation
      for (const e of snap.enemies) {
        const rig = document.getElementById(`rig-${e.uid}`);
        if (!rig) continue;
        rig.classList.toggle('is-dead', e.hp <= 0);
        const hpBar = document.getElementById(`hp-bar-${e.uid}`);
        const shBar = document.getElementById(`sh-bar-${e.uid}`);
        const hpTxt = document.getElementById(`hp-text-${e.uid}`);
        const atbEl = document.getElementById(`atb-${e.uid}`);
        const skEl = document.getElementById(`sk-${e.uid}`);
        const stEl = document.getElementById(`st-${e.uid}`);
        const spEl = document.getElementById(`sprite-${e.uid}`);
        if (hpBar) hpBar.style.width = Math.max(0, (e.hp / e.maxHp) * 100) + '%';
        if (shBar) shBar.style.width = Math.min(100, (e.shield / e.maxHp) * 100) + '%';
        if (hpTxt) hpTxt.textContent = `${e.hp}/${e.maxHp}${e.shield > 0 ? `+${e.shield}` : ''}`;
        if (atbEl && e.attackInterval) {
          const eatb = Math.max(0, Math.min(100, (1 - e.attackTimer / e.attackInterval) * 100));
          atbEl.style.width = eatb + '%';
        }
        if (skEl) {
          if (e.skill && e.hp > 0) {
            skEl.classList.remove('hidden');
            skEl.textContent = `${e.skill.name} ${Math.max(0, e.skill.timer).toFixed(1)}s`;
          } else {
            skEl.classList.add('hidden');
          }
        }
        if (stEl) {
          const eSt = [];
          if (e.statuses.freezeTimer > 0) eSt.push(`<span class="status-pill status-frozen">❄冻</span>`);
          if (e.statuses.burn > 0) eSt.push(`<span class="status-pill status-burn">🔥${e.statuses.burn}</span>`);
          if (e.statuses.frost > 0) eSt.push(`<span class="status-pill status-frost">❄${e.statuses.frost}</span>`);
          if (e.statuses.poison > 0) eSt.push(`<span class="status-pill status-poison">☠${e.statuses.poison}</span>`);
          if (e.statuses.shock > 0) eSt.push(`<span class="status-pill status-shock">⚡${e.statuses.shock}</span>`);
          if (e.statuses.wound > 0) eSt.push(`<span class="status-pill status-wound">🩸</span>`);
          stEl.innerHTML = eSt.join('');
        }
        if (spEl) spEl.classList.toggle('is-frozen', e.statuses.freezeTimer > 0);
      }

      // Player status pills
      const pSt = [];
      if (p.combat && p.combat.swordIntent > 0) pSt.push(`<span class="status-pill status-intent">⚔ 剑意×${p.combat.swordIntent}</span>`);
      if (p.combat && p.combat.statuses.burn > 0) pSt.push(`<span class="status-pill status-burn">🔥 灼烧×${p.combat.statuses.burn}</span>`);
      if (p.combat && p.combat.statuses.poison > 0) pSt.push(`<span class="status-pill status-poison">☠ 剧毒×${p.combat.statuses.poison}</span>`);
      this.$('player-statuses').innerHTML = pSt.join('');

      // Tech CD bars
      p.techniques.forEach((t, idx) => {
        const bar = this.$(`tech-cd-${idx}`);
        if (bar && t.cdMax > 0) {
          const pct = Math.max(0, Math.min(100, (1 - t.cdTimer / t.cdMax) * 100));
          bar.style.width = pct + '%';
        }
      });
    }

    renderModal(snap) {
      const overlay = this.$('modal-overlay');
      const box = this.$('modal-content');
      const key = snap.phase + '_' + snap.choiceSeq + '_' + (snap.pendingChoices ? snap.pendingChoices.id : '') + '_' + snap.floor;

      if (snap.phase === 'ADVANCING' || snap.phase === 'COMBAT') {
        overlay.classList.add('hidden');
        this._lastModalKey = null;
        return;
      }

      if (this._lastModalKey === key) return;
      this._lastModalKey = key;
      overlay.classList.remove('hidden');

      if (snap.phase === 'START') {
        box.classList.add('wide');
        box.innerHTML = `
          <h2 class="modal-title">问仙塔 · 择出身入道</h2>
          <p class="modal-sub">出身不再锁死属性！自由混搭 6 大属性 × 6 大引擎，激活【双系法则】、驾驭悬浮召唤物，破境登塔！</p>
          <div class="choice-grid roots-grid">
            ${G.ORIGINS.map((r) => `
              <button class="choice-card" style="border-top-color:${r.color}" data-root="${r.id}">
                <div class="choice-type"><span>规则型出身</span><span>${r.icon}</span></div>
                <div class="choice-name" style="color:${r.color}">${r.name}</div>
                <div class="muted" style="font-size:11px">${r.flavor}</div>
                <div class="choice-desc">${r.bonusDesc}</div>
              </button>
            `).join('')}
          </div>
        `;
        box.querySelectorAll('[data-root]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.$('combat-log').innerHTML = '';
            this._lastLogId = 0;
            this.engine.startRun(btn.dataset.root);
          });
        });
        return;
      }

      if (snap.phase === 'REPLACE_TECH' && snap.pendingReplace) {
        const nt = snap.pendingReplace.newTech;
        box.classList.remove('wide');
        box.innerHTML = `
          <h2 class="modal-title">功法槽位已满 · 选择替换</h2>
          <p class="modal-sub">欲习得新功法 ${tagBadgeHtml(nt.tag)}${engBadgeHtml(nt.engine)}<b>《${nt.name}》</b>，请选择 1 门旧功法散功替换（回收大量修为）：</p>
          <div class="choice-grid">
            ${snap.player.techniques.map((t, idx) => {
              const tpl = G.TECH_MAP[t.id];
              const rar = G.RARITIES[tpl.rarity] || G.RARITIES.common;
              return `
                <button class="choice-card" style="border-top-color:${rar.color}" data-replace="${idx}">
                  <div class="choice-type"><span>替换此功法</span><span>Lv.${t.level}</span></div>
                  <div class="choice-name">${tpl.icon} ${tpl.name}</div>
                  <div>${tagBadgeHtml(tpl.tag)}${engBadgeHtml(tpl.engine)}</div>
                  <div class="choice-desc">${tpl.desc(t.level)}</div>
                </button>
              `;
            }).join('')}
          </div>
          <div class="modal-footer">
            <button class="btn" id="btn-cancel-replace">返回重选</button>
          </div>
        `;
        box.querySelectorAll('[data-replace]').forEach((btn) => {
          btn.addEventListener('click', () => this.engine.confirmReplaceTech(Number(btn.dataset.replace)));
        });
        box.querySelector('#btn-cancel-replace').addEventListener('click', () => this.engine.confirmReplaceTech(-1));
        return;
      }

      if ((snap.phase === 'CHOICE' || snap.phase === 'BREAKTHROUGH_CHOICE') && snap.pendingChoices) {
        const pc = snap.pendingChoices;
        const canReroll = pc.canReroll && snap.player.rerolls > 0;
        const isFour = (pc.columns || pc.options.length) >= 4;
        box.classList.toggle('wide', isFour);
        box.innerHTML = `
          <h2 class="modal-title">${pc.title}</h2>
          <p class="modal-sub">${pc.subtitle}</p>
          <div class="choice-grid ${isFour ? 'cols-4' : ''}">
            ${pc.options.map((opt, idx) => this._choiceCardHtml(opt, idx)).join('')}
          </div>
          <div class="modal-footer">
            ${pc.canReroll ? `<button class="btn" id="btn-reroll" ${canReroll ? '' : 'disabled'}>🎲 悟道刷新 (${snap.player.rerolls}) [R]</button>` : ''}
            ${pc.allowSkip ? `<button class="btn btn-ghost" id="btn-skip-choice">放弃并吐纳炼化 (+${pc.skipQi} 修为)</button>` : ''}
          </div>
        `;
        box.querySelectorAll('[data-choice]').forEach((btn) => {
          btn.addEventListener('click', () => this.engine.selectChoice(Number(btn.dataset.choice)));
        });
        const rr = box.querySelector('#btn-reroll');
        if (rr) rr.addEventListener('click', () => this.engine.rerollChoices());
        const skip = box.querySelector('#btn-skip-choice');
        if (skip) skip.addEventListener('click', () => this.engine.selectChoice(-1));
        return;
      }
      box.classList.remove('wide');

      if (snap.phase === 'DEFEAT') {
        const realm = G.REALMS[snap.player.realmIndex];
        box.innerHTML = `
          <h2 class="modal-title" style="color:var(--crimson)">道消身陨 · 轮回再启</h2>
          <p class="modal-sub">虽止步于第 ${snap.floor} 层，然求道之心不灭。</p>
          <div class="summary-grid">
            <div class="summary-item"><div class="summary-val">第 ${snap.floor} 层</div><div class="summary-label">最高抵达</div></div>
            <div class="summary-item"><div class="summary-val" style="color:${realm.color}">${realm.name}</div><div class="summary-label">最终境界</div></div>
            <div class="summary-item"><div class="summary-val">${snap.metrics.kills}</div><div class="summary-label">斩妖总数</div></div>
            <div class="summary-item"><div class="summary-val">${snap.metrics.bossesSlain}</div><div class="summary-label">镇压妖王</div></div>
            <div class="summary-item"><div class="summary-val">${snap.metrics.breakthroughs}</div><div class="summary-label">破境次数</div></div>
            <div class="summary-item"><div class="summary-val">${fmtTime(snap.metrics.elapsed)}</div><div class="summary-label">历练耗时</div></div>
          </div>
          <div class="modal-footer">
            <button class="btn btn-primary" id="btn-retry">再入仙途</button>
          </div>
        `;
        box.querySelector('#btn-retry').addEventListener('click', () => {
          this.$('combat-log').innerHTML = '';
          this._lastLogId = 0;
          this.engine.resetToStart();
        });
      }
    }

    _choiceCardHtml(opt, idx) {
      const badge = opt.matchBadge
        ? `<div class="match-badge match-${opt.matchBadge.tone}">${opt.matchBadge.text}</div>`
        : '';
      const pickedCls = opt.picked ? ' picked' : '';
      const keyLabel = opt.picked ? '✓ 已收入囊中' : `按 [${idx + 1}] 选择`;

      if (opt.type === 'boon') {
        const d = opt.data;
        const rar = G.RARITIES[d.rarity] || G.RARITIES.rare;
        return `
          <button class="choice-card${pickedCls}" style="border-top-color:${rar.color}" data-choice="${idx}" ${opt.picked ? 'disabled' : ''}>
            ${badge}
            <div class="choice-type"><span>${d.isRisk ? '风险增幅' : '道韵增幅'}</span><span style="color:${rar.color}">${rar.name}</span></div>
            <div class="choice-name">${d.icon} ${d.name}</div>
            <div class="boon-headline">${d.headline}</div>
            <div class="choice-desc">${d.desc}</div>
            <div class="choice-key">${keyLabel}</div>
          </button>
        `;
      }

      if (opt.type === 'event_action') {
        const d = opt.data;
        const rar = G.RARITIES[d.rarity] || G.RARITIES.rare;
        return `
          <button class="choice-card${pickedCls}" style="border-top-color:${rar.color}" data-choice="${idx}" ${opt.picked ? 'disabled' : ''}>
            ${badge}
            <div class="choice-type"><span>路遇奇遇</span><span style="color:${rar.color}">${rar.name}</span></div>
            <div class="choice-name">${d.icon} ${d.name}</div>
            <div class="choice-desc">${d.desc}</div>
            <div class="choice-key">${keyLabel}</div>
          </button>
        `;
      }

      if (opt.type === 'technique') {
        const tpl = opt.data;
        const rar = G.RARITIES[tpl.rarity] || G.RARITIES.common;
        return `
          <button class="choice-card${pickedCls}" style="border-top-color:${rar.color}" data-choice="${idx}" ${opt.picked ? 'disabled' : ''}>
            ${badge}
            <div class="choice-type">
              <span>${opt.isUpgrade ? `功法精进 → Lv.${opt.nextLevel}` : '新功法 · ' + (tpl.kind === 'active' ? '主动' : '被动')}</span>
              <span style="color:${rar.color}">${rar.name}</span>
            </div>
            <div class="choice-name">${tpl.icon} ${tpl.name}</div>
            <div>${tagBadgeHtml(tpl.tag)}${engBadgeHtml(tpl.engine)}${targetBadgeHtml(tpl.target)}</div>
            <div class="choice-desc">${tpl.desc(opt.nextLevel)}</div>
            ${opt.willReplace ? `<div class="replace-note">🔄 槽位已满，点击可替换旧功法</div>` : ''}
            <div class="choice-key">${keyLabel}</div>
          </button>
        `;
      }
      if (opt.type === 'talent' || opt.type === 'dao') {
        const d = opt.data;
        const rar = G.RARITIES[d.rarity] || G.RARITIES.rare;
        const label = opt.type === 'dao' ? '👑 破境大道' : d.kind === 'curse' ? '😈 心魔规则' : d.kind === 'trigger' ? '✦ 触发机制' : '天赋增益';
        return `
          <button class="choice-card${pickedCls}" style="border-top-color:${rar.color}" data-choice="${idx}" ${opt.picked ? 'disabled' : ''}>
            ${badge}
            <div class="choice-type">
              <span>${label}</span>
              <span style="color:${rar.color}">${rar.name}</span>
            </div>
            <div class="choice-name">${d.name}</div>
            <div>${tagBadgeHtml(d.tag)}${engBadgeHtml(d.engine)}${targetBadgeHtml(null, d.isAoe)}</div>
            <div class="choice-desc">${d.desc}</div>
            <div class="choice-key">${keyLabel}</div>
          </button>
        `;
      }
      const item = opt.data;
      const rar = G.RARITIES[item.rarity];
      const cur = this.engine.player.equipment[item.slot];
      const diff = item.power - (cur ? cur.power : 0);
      return `
        <button class="choice-card${pickedCls}" style="border-top-color:${rar.color}" data-choice="${idx}" ${opt.picked ? 'disabled' : ''}>
          ${badge}
          <div class="choice-type">
            <span>${G.SLOTS[item.slot].name} · 战力 ${item.power} (${diff >= 0 ? '+' + diff : diff})</span>
            <span style="color:${rar.color}">${rar.name}</span>
          </div>
          <div class="choice-name" style="color:${rar.color}">${item.icon} ${item.name}</div>
          <div>${tagBadgeHtml(item.tag)}${engBadgeHtml(item.engine)}</div>
          <div class="choice-desc">${itemStatsSummary(item)}${cur ? `<br><span class="muted">将替换并炼化：${cur.name}</span>` : ''}</div>
          <div class="choice-key">${keyLabel}</div>
        </button>
      `;
    }
  }

  G.TextRenderer = TextRenderer;
})(typeof globalThis !== 'undefined' ? globalThis : window);
