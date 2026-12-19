(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  function initCombat(game) {
    const p = game.player;
    const s = p.stats;
    const mods = s.mods;

    const summons = s.summonBlueprints.map((bp, idx) => ({
      ...bp,
      index: idx,
      timer: bp.cd * (0.45 + (idx % 3) * 0.2),
    }));

    p.combat = {
      elapsed: 0,
      enrageStacks: 0,
      attackTimer: 0.45,
      dotTimer: 0,
      nascentTimer: 3.0,
      swordIntent: Math.min(mods.swordIntentCap, mods.startSwordIntent || 0),
      basicCounter: 0,
      comboCount: 0,
      burnAppliedCounter: 0,
      lawCd: 0,
      shieldPowerBonus: 0, // For 天煞孤星 (converts shield into bonus ATK for the fight)
      summons,
      statuses: { burn: 0, burnTimer: 0, poison: 0, poisonTimer: 0 },
    };

    p.shield = 0;
    if (mods.startShieldPct > 0) {
      addShield(game, 'player', s.maxHp * mods.startShieldPct, true);
    }

    // Active skills start mostly uncharged (15%) so early mobs aren't 1-second burst down!
    for (const tech of p.techniques) {
      const tpl = G.TECH_MAP[tech.id];
      if (tpl && tpl.kind === 'active') {
        tech.cdMax = Math.max(0.85, tpl.cooldown * (1 - s.cdr));
        tech.cdTimer = tech.cdMax * 0.85;
      }
    }
  }

  function hasLaw(p, id) {
    return p.stats.activeLawSet && p.stats.activeLawSet.has(id);
  }

  function effectivePlayerAtk(p) {
    let atk = p.stats.atk;
    if (p.shield > 0 && p.stats.mods.shieldAtkPct > 0) {
      atk *= 1 + p.stats.mods.shieldAtkPct;
    }
    if (p.combat && p.combat.shieldPowerBonus > 0) {
      atk *= 1 + Math.min(0.65, p.combat.shieldPowerBonus);
    }
    return atk;
  }

  function addShield(game, target, amount, isStart) {
    let val = Math.round(amount);
    if (val <= 0) return;
    if (target === 'player') {
      const p = game.player;
      val = Math.round(val * (1 + (p.stats.mods.shieldGainPct || 0)));
      // Origin: 天煞孤星 converts shield into bonus damage for the fight
      if (p.stats.mods.noShieldToPower) {
        if (p.combat) p.combat.shieldPowerBonus += (val / p.stats.maxHp) * 0.85;
        game.emit('SHIELD', { target: 'player', amount: val });
        return;
      }
      p.shield += val;
      game.emit('SHIELD', { target, amount: val });
      const blast = p.stats.mods.shieldBlastPct;
      if (blast > 0 && game.enemy && game.enemy.hp > 0 && !isStart) {
        dealDamageToEnemy(game, Math.round(val * blast), { label: '护盾震爆', isSkill: true, isProc: true, color: '#78d5f5' });
        game.emit('COMBO_TRIGGER', { name: '🛡💥 护盾震爆', color: '#78d5f5' });
      }
    } else if (game.enemy) {
      game.enemy.shield += val;
      game.emit('SHIELD', { target, amount: val });
    }
  }

  function healPlayer(game, amount, silent, isExternal) {
    const p = game.player;
    const mult = isExternal ? 1 + (p.stats.mods.healBonusPct || 0) : 1;
    const val = Math.round(Math.min(amount * mult, p.stats.maxHp - p.hp));
    if (val <= 0) return 0;
    p.hp += val;
    if (!silent) game.emit('HEAL', { target: 'player', amount: val });
    return val;
  }

  function reduceAllCds(p, sec) {
    if (sec <= 0) return;
    for (const tech of p.techniques) {
      if (tech.cdTimer > 0) tech.cdTimer = Math.max(0.05, tech.cdTimer - sec);
    }
  }

  function checkElementalLaws(game) {
    const p = game.player;
    const e = game.enemy;
    if (!e || e.hp <= 0 || p.combat.lawCd > 0) return;
    const st = e.statuses;

    // 霜火骤变: Burn + Frost -> Melt crit burst
    if (hasLaw(p, 'law_melt') && st.burn > 0 && st.frost > 0) {
      p.combat.lawCd = 0.8;
      const dmg = Math.round(effectivePlayerAtk(p) * 1.5);
      dealDamageToEnemy(game, dmg, { label: '霜火融化', isSkill: true, isProc: true, forceCrit: true, armorPen: 0.5, color: '#ffb480' });
      game.emit('COMBO_TRIGGER', { name: '🔥❄ 霜火骤变!', color: '#ffb480' });
      return;
    }

    // 雷火超载: Burn + Shock -> Overload explosion (2.5x vs shields!)
    if (hasLaw(p, 'law_overload') && st.burn > 0 && st.shock > 0) {
      p.combat.lawCd = 0.8;
      const dmg = Math.round(effectivePlayerAtk(p) * 1.35);
      dealDamageToEnemy(game, dmg, { label: '雷火超载', isSkill: true, isProc: true, shieldBreakMult: 2.5, color: '#ffc46b' });
      game.emit('COMBO_TRIGGER', { name: '⚡🔥 雷火超载!', color: '#ffc46b' });
    }
  }

  function applyBurn(game, stacks, noLaw) {
    const e = game.enemy;
    const p = game.player;
    if (!e || e.hp <= 0 || stacks <= 0) return;
    e.statuses.burn = Math.min(20, e.statuses.burn + stacks);
    e.statuses.burnTimer = 4.2;
    p.combat.burnAppliedCounter += stacks;
    if (p.stats.mods.burnAutoDetonate > 0) {
      while (p.combat.burnAppliedCounter >= p.stats.mods.burnAutoDetonate && e.hp > 0) {
        p.combat.burnAppliedCounter -= p.stats.mods.burnAutoDetonate;
        dealDamageToEnemy(game, Math.round(effectivePlayerAtk(p) * 1.4), { label: '炎丹引爆', isSkill: true, isProc: true, noCrit: true, color: '#ff9666' });
      }
    }
    if (!noLaw) checkElementalLaws(game);
  }

  function applyFrost(game, stacks, noLaw) {
    const e = game.enemy;
    const p = game.player;
    if (!e || e.hp <= 0 || stacks <= 0) return;
    const freezeNeed = hasLaw(p, 'law_superconduct') ? 6 : 8;
    e.statuses.frost = Math.min(12, e.statuses.frost + stacks);
    e.statuses.frostTimer = 4.5;
    if (e.statuses.frost >= freezeNeed && e.statuses.freezeTimer <= 0) {
      e.statuses.freezeTimer = 1.25;
      e.statuses.frost = Math.max(0, e.statuses.frost - Math.floor(freezeNeed / 2));
      game.emit('COMBO_TRIGGER', { name: '❄ 寒冰冻结!', color: '#7ce3ff' });
      game.log(`❄ ${e.name} 被寒霜冻结 1.25 秒！`, 'drop');
      if (p.stats.mods.shatterShieldPct > 0) {
        addShield(game, 'player', p.stats.maxHp * p.stats.mods.shatterShieldPct);
        e.attackTimer += 0.5;
      }
    }
    if (!noLaw) checkElementalLaws(game);
  }

  function applyPoison(game, stacks) {
    const e = game.enemy;
    const p = game.player;
    if (!e || e.hp <= 0 || stacks <= 0) return;
    e.statuses.poison = Math.min(28, e.statuses.poison + stacks);
    e.statuses.poisonTimer = hasLaw(p, 'law_frost_poison') && e.statuses.frost > 0 ? 7.0 : 5.0;
  }

  function applyShock(game, stacks, noLaw) {
    const e = game.enemy;
    if (!e || e.hp <= 0 || stacks <= 0) return;
    e.statuses.shock = Math.min(6, e.statuses.shock + stacks);
    e.statuses.shockTimer = 4.5;
    if (!noLaw) checkElementalLaws(game);
  }

  function applyWound(game, dur) {
    const e = game.enemy;
    if (!e || e.hp <= 0) return;
    e.statuses.wound = 1;
    e.statuses.woundTimer = Math.max(e.statuses.woundTimer, dur || 6.0);
  }

  function triggerDetonatePayoff(game) {
    const p = game.player;
    const m = p.stats.mods;
    if (m.detonatePayoffHeal > 0) healPlayer(game, p.stats.maxHp * m.detonatePayoffHeal, true);
    if (m.detonatePayoffCdr > 0) reduceAllCds(p, m.detonatePayoffCdr);
  }

  function detonateBurn(game, times) {
    const e = game.enemy;
    const p = game.player;
    if (!e || e.hp <= 0 || e.statuses.burn <= 0 || times <= 0) return;
    const shieldBonus = p.shield > 0 ? p.stats.mods.shieldBurnPct || 0 : 0;
    const perStack = effectivePlayerAtk(p) * 0.25 * (1 + p.stats.mods.burnDmgPct + shieldBonus);
    const total = Math.round(perStack * e.statuses.burn * times * (1 + (p.stats.mods.detonateDmgPct || 0)));
    const stacks = e.statuses.burn;
    e.statuses.burn = Math.floor(e.statuses.burn / 2); // Consume half stacks for real generator/spender loop
    dealDamageToEnemy(game, total, { label: '烈焰引爆', isSkill: true, isProc: true, noCrit: true, color: '#ff6f47' });
    game.log(`🔥 【引爆】引燃 ${stacks} 层灼烧造成 ${total} 点伤害！`, 'flame');
    triggerDetonatePayoff(game);

    if (hasLaw(p, 'law_toxic_burn') && e.hp > 0 && e.statuses.poison > 0) {
      dealDamageToEnemy(game, Math.round(effectivePlayerAtk(p) * 0.95), { label: '毒爆燃瘴', isSkill: true, isProc: true, noCrit: true, color: '#a3f08d' });
      applyBurn(game, 1, true);
      applyPoison(game, 1);
      game.emit('COMBO_TRIGGER', { name: '🔥☠ 毒爆燃瘴!', color: '#a3f08d' });
    }
  }

  function dealDamageToEnemy(game, rawDmg, opts) {
    const p = game.player;
    const e = game.enemy;
    if (!e || e.hp <= 0) return 0;
    const o = opts || {};
    const s = p.stats;
    const mods = s.mods;

    // Enemy swift trait dodge (only dodges player basic attacks, NOT skills/summons/DoTs)
    if (o.isBasic && e.dodge > 0 && e.statuses.freezeTimer <= 0 && game.rng.chance(e.dodge)) {
      game.emit('DAMAGE', { target: 'enemy', amount: 0, dodged: true, color: '#7ce3ff' });
      return 0;
    }

    let dmg = rawDmg;

    if (!o.isDot && p.combat.swordIntent > 0) {
      dmg *= 1 + p.combat.swordIntent * 0.06;
    }
    if (o.isSkill) dmg *= 1 + (mods.skillDmgPct || 0);
    if (o.isDetonate) dmg *= 1 + (mods.detonateDmgPct || 0);
    if (p.shield > 0 && mods.shieldAllDmgPct > 0) dmg *= 1 + mods.shieldAllDmgPct;
    dmg *= 1 + (mods.allDmgPct || 0);

    if (hasLaw(p, 'law_thunder_blood') && e.statuses.wound > 0 && (o.isSkill || e.statuses.shock > 0)) {
      dmg *= 1.25;
    }
    if (mods.executeBonus > 0 && e.hp / e.maxHp <= 0.4) {
      dmg *= 1 + mods.executeBonus;
    }

    const sup = G.getSuppression(p.realmIndex, e.realmIndex);
    dmg *= sup.dmgMult;

    if (e.statuses.shock > 0) {
      const shockPer = hasLaw(p, 'law_superconduct') && e.statuses.frost > 0 ? 0.24 : 0.12;
      dmg *= 1 + Math.min(0.85, e.statuses.shock * shockPer);
    }

    // Defense mitigation
    if (!o.isDot) {
      const shred = Math.min(0.5, e.statuses.poison * (mods.poisonShredPerStack || 0));
      const pen = o.armorPen || 0;
      const effDef = e.def * (1 - shred) * (1 - pen);
      dmg *= 100 / (100 + effDef * 4.2);
    }

    // Crit
    let isCrit = false;
    const canCrit = !o.noCrit && !o.isDot && (!o.isSummon || mods.summonCanCrit > 0);
    if (canCrit) {
      let crit = s.critRate;
      if (e.statuses.shock > 0) crit += mods.shockCritBonus || 0;
      if (mods.executeCrit > 0 && e.hp / e.maxHp <= 0.4) crit += mods.executeCrit;
      if (hasLaw(p, 'law_blood_sword')) {
        const missing = Math.max(0, 1 - p.hp / s.maxHp);
        crit += Math.floor(missing * 10) * 0.05;
      }
      if (o.forceCrit || game.rng.chance(Math.min(1, crit))) {
        isCrit = true;
        dmg *= s.critDmg;
        if (mods.critHpPctDmg > 0) dmg += e.hp * mods.critHpPctDmg;
      }
    }

    dmg *= 0.94 + game.rng.next() * 0.12;
    let finalDmg = Math.max(1, Math.round(dmg));

    let remain = finalDmg;
    if (e.shield > 0) {
      const shieldMult = o.shieldBreakMult || 1;
      const shieldDmg = Math.round(remain * shieldMult);
      const absorbed = Math.min(e.shield, shieldDmg);
      e.shield -= absorbed;
      remain = Math.max(0, remain - Math.round(absorbed / shieldMult));
    }
    e.hp = Math.max(0, e.hp - remain);
    game.metrics.totalDamage += finalDmg;
    p.combat.comboCount += 1;

    // Lifesteal
    let ls = s.lifesteal;
    if (hasLaw(p, 'law_thunder_blood') && e.statuses.wound > 0) ls += 0.05;
    if (!o.noLifesteal && ls > 0) healPlayer(game, finalDmg * ls, true);

    game.emit('DAMAGE', {
      target: 'enemy',
      amount: finalDmg,
      isCrit,
      isDot: Boolean(o.isDot),
      label: o.label || '',
      color: o.color || (isCrit ? '#ffd166' : '#f4f0e8'),
    });

    // Enemy thorns trait: flat reflect per direct non-DoT hit (countered by shield/lifesteal/DoT)
    if (!o.isDot && !o.isSummon && !o.isProc && e.traits && e.traits.includes('thorns') && e.hp > 0 && p.hp > 0) {
      const thornDmg = Math.max(1, Math.round(e.atk * 0.15));
      dealDamageToPlayer(game, thornDmg, '荆棘反伤', { isDot: true, noThorns: true });
    }

    // Crit triggers
    if (isCrit && !o.isProc && e.hp > 0) {
      if (o.onCrit) o.onCrit();
      if (mods.critSwordIntentChance > 0 && game.rng.chance(mods.critSwordIntentChance)) {
        p.combat.swordIntent = Math.min(mods.swordIntentCap, p.combat.swordIntent + 1);
      }
      if (mods.critApplyWound > 0) applyWound(game, 6.0);
      if (hasLaw(p, 'law_venom_blade')) applyPoison(game, 1);
      if (mods.critSpawnSword > 0) {
        dealDamageToEnemy(game, effectivePlayerAtk(p) * mods.critSpawnSword, { label: '御剑追击', isProc: true, color: '#d8e6f2' });
      }
      if (mods.critSpawnThunder > 0 && game.rng.chance(0.55) && e.hp > 0) {
        dealDamageToEnemy(game, effectivePlayerAtk(p) * mods.critSpawnThunder, { label: '剑引天雷', isSkill: true, isProc: true, color: '#b8a4ff' });
        applyShock(game, 1);
        game.emit('COMBO_TRIGGER', { name: '⚔⚡ 剑引九霄', color: '#b8a4ff' });
      }
    }

    return finalDmg;
  }

  function dealDamageToPlayer(game, rawDmg, label, opts) {
    const p = game.player;
    const e = game.enemy;
    const o = opts || {};
    const s = p.stats;
    const mods = s.mods;

    if (!o.isDot && s.dodge > 0 && game.rng.chance(s.dodge)) {
      game.emit('DAMAGE', { target: 'player', amount: 0, dodged: true, color: '#8ee3ef' });
      game.emit('DODGE', { target: 'player' });
      return 0;
    }

    let dmg = rawDmg;
    if (!o.isDot && p.combat.enrageStacks > 0) dmg *= 1 + p.combat.enrageStacks * 0.16;
    if (!o.isDot && hasLaw(p, 'law_frost_poison') && e && e.statuses.poison > 0) dmg *= 0.88;
    if (e && !o.noThorns) {
      const sup = G.getSuppression(p.realmIndex, e.realmIndex);
      dmg *= sup.takenMult;
    }
    if (!o.isDot) dmg *= 100 / (100 + s.def * 4.5);
    dmg *= 1 - s.dmgReduce;
    dmg *= 0.94 + game.rng.next() * 0.12;
    const finalDmg = Math.max(1, Math.round(dmg));

    let remain = finalDmg;
    if (p.shield > 0) {
      const absorbed = Math.min(p.shield, remain);
      p.shield -= absorbed;
      remain -= absorbed;
    }
    p.hp = Math.max(0, p.hp - remain);

    game.emit('DAMAGE', { target: 'player', amount: finalDmg, isDot: Boolean(o.isDot), label: label || '', color: '#ff6b6b' });

    if (!o.isDot && !o.noThorns && e && e.hp > 0) {
      if (mods.hitBackBurn > 0) applyBurn(game, mods.hitBackBurn);
      let thorns = 0;
      if (mods.thornsPct > 0) thorns += finalDmg * mods.thornsPct;
      if (mods.shieldThornsDef > 0) thorns += s.def * mods.shieldThornsDef;
      if (thorns >= 1) {
        dealDamageToEnemy(game, Math.round(thorns), { label: '反震', isProc: true, noCrit: true, noLifesteal: true, color: '#f0c975' });
      }
    }
    return finalDmg;
  }

  function performBasicAttack(game) {
    const p = game.player;
    const e = game.enemy;
    const mods = p.stats.mods;
    let hits = 1 + (mods.extraBasicHits || 0);
    p.combat.basicCounter += 1;
    if (mods.combo4thHit > 0 && p.combat.basicCounter % 4 === 0) hits += 1;
    const hitScale = Math.max(0.45, mods.basicDmgMult || 1.0);
    const atk = effectivePlayerAtk(p) * hitScale;
    game.emit('BASIC_ATTACK', { actor: 'player', hits, tag: p.techniques[0] ? G.TECH_MAP[p.techniques[0].id].tag : 'sword' });

    for (let i = 0; i < hits; i++) {
      if (!e || e.hp <= 0 || p.hp <= 0) break;
      const dealt = dealDamageToEnemy(game, atk, { label: '普攻', isBasic: true });
      if (dealt <= 0 || e.hp <= 0) continue;
      if (mods.hitBurn > 0) applyBurn(game, mods.hitBurn);
      if (mods.hitBurnChance > 0 && game.rng.chance(mods.hitBurnChance)) applyBurn(game, 1);
      if (mods.hitFrost > 0) applyFrost(game, mods.hitFrost);
      if (mods.hitFrostChance > 0 && game.rng.chance(mods.hitFrostChance)) applyFrost(game, 1);
      if (mods.hitPoison > 0) applyPoison(game, mods.hitPoison);
      if (mods.hitPoisonChance > 0 && game.rng.chance(mods.hitPoisonChance)) applyPoison(game, 1);
      if (mods.hitShockChance > 0 && game.rng.chance(mods.hitShockChance)) applyShock(game, 1);
    }
  }

  function castTechnique(game, techState, isEcho) {
    const p = game.player;
    const e = game.enemy;
    const tpl = G.TECH_MAP[techState.id];
    if (!tpl || !tpl.cast || !e || e.hp <= 0) return;
    const c = tpl.cast;
    const lv = techState.level;
    const mods = p.stats.mods;
    const atk = effectivePlayerAtk(p);

    // HP cost (from skill or cursed 燃命施法)
    const hpCost = (c.hpCostPct || 0) + (mods.castHpCostPct || 0);
    if (!isEcho && hpCost > 0) {
      p.hp = Math.max(1, p.hp - Math.round(p.hp * hpCost));
    }

    if (c.shieldPctBase) addShield(game, 'player', p.stats.maxHp * (c.shieldPctBase + (lv - 1) * (c.shieldPctPerLv || 0)));
    if (c.healPctBase) healPlayer(game, p.stats.maxHp * (c.healPctBase + (lv - 1) * (c.healPctPerLv || 0)));

    // Consume Sword Intent (Spender!)
    let spentIntent = 0;
    if (c.consumeSwordIntent && p.combat.swordIntent > 0) {
      spentIntent = p.combat.swordIntent;
      p.combat.swordIntent = 0;
      if (mods.intentSpendHeal > 0) healPlayer(game, p.stats.maxHp * mods.intentSpendHeal * spentIntent, true);
      if (mods.intentSpendCdr > 0) reduceAllCds(p, mods.intentSpendCdr * spentIntent);
      triggerDetonatePayoff(game);
    }

    // Consume Frost (Shatter Spender!)
    let spentFrost = 0;
    let wasFrozen = e.statuses.freezeTimer > 0;
    if (c.consumeFrost && e.statuses.frost > 0) {
      spentFrost = e.statuses.frost;
      e.statuses.frost = 0;
      e.statuses.freezeTimer = 0;
      if (mods.shatterShieldPct > 0) {
        addShield(game, 'player', p.stats.maxHp * mods.shatterShieldPct);
        e.attackTimer += 0.5;
      }
      triggerDetonatePayoff(game);
    }

    const hits = c.hitsFn ? c.hitsFn(lv) : c.hits || 1;
    const mult = (c.dmgBase || 0) + (lv - 1) * (c.dmgPerLv || 0);
    const wasShocked = e.statuses.shock > 0;
    let total = 0;

    for (let i = 0; i < hits; i++) {
      if (e.hp <= 0) break;
      let raw = atk * mult;
      if (spentIntent > 0) raw += atk * spentIntent * (c.intentSpendBase + (lv - 1) * (c.intentSpendPerLv || 0));
      if (spentFrost > 0) raw += atk * spentFrost * (c.frostSpendBase + (lv - 1) * (c.frostSpendPerLv || 0));
      if (wasFrozen && c.consumeFrost) raw *= 1.85;
      if (c.hpScaleDmg) raw += p.stats.maxHp * c.hpScaleDmg;
      if (c.swordIntentBonusPerStack) raw *= 1 + p.combat.swordIntent * c.swordIntentBonusPerStack;
      if (c.poisonExecBase) raw += atk * e.statuses.poison * (c.poisonExecBase + (lv - 1) * (c.poisonExecPerLv || 0));
      total += dealDamageToEnemy(game, raw, {
        label: tpl.name,
        isSkill: true,
        isDetonate: Boolean(c.consumeSwordIntent || c.consumeFrost || c.poisonExecBase),
        shieldBreakMult: c.shieldBreakMult || 1,
        forceCrit: Boolean(c.forceCrit || (c.critIfShocked && wasShocked)),
        onCrit: c.critHealPct ? () => healPlayer(game, p.stats.maxHp * c.critHealPct) : null,
        color: G.ELEMENTS[tpl.tag] ? G.ELEMENTS[tpl.tag].color : '#ffe08a',
      });
    }

    if (e.hp > 0) {
      const si = typeof c.addSwordIntent === 'function' ? c.addSwordIntent(lv) : c.addSwordIntent || 0;
      if (si > 0) p.combat.swordIntent = Math.min(mods.swordIntentCap, p.combat.swordIntent + si);
      const burn = c.addBurnFn ? c.addBurnFn(lv) : c.addBurn || 0;
      if (burn > 0) applyBurn(game, burn);
      const frost = c.addFrostFn ? c.addFrostFn(lv) : c.addFrost || 0;
      if (frost > 0) applyFrost(game, frost);
      const poison = c.addPoisonFn ? c.addPoisonFn(lv) : c.addPoison || 0;
      if (poison > 0) applyPoison(game, poison);
      const shock = c.addShockFn ? c.addShockFn(lv) : c.addShock || 0;
      if (shock > 0) applyShock(game, shock);
      if (c.addWound) applyWound(game, 6.0);
      const det = c.detonateBurnFn ? c.detonateBurnFn(lv) : c.detonateBurn || 0;
      if (det > 0) detonateBurn(game, det);
      if (mods.castApplyFlameFrost > 0) {
        applyBurn(game, 1);
        applyFrost(game, 1);
      }
    }

    if (mods.castShieldPct > 0) addShield(game, 'player', p.stats.maxHp * mods.castShieldPct);
    if (mods.castHealPct > 0) healPlayer(game, p.stats.maxHp * mods.castHealPct, true);
    if (mods.castThunderBonus > 0 && e.hp > 0) {
      dealDamageToEnemy(game, atk * mods.castThunderBonus, { label: '连锁天雷', isSkill: true, isProc: true, color: '#b8a4ff' });
      applyShock(game, 1);
    }

    game.emit('SKILL_CAST', { actor: 'player', tech: tpl, totalDamage: total, isEcho: Boolean(isEcho) });
    if (total > 0) {
      const extra = spentIntent > 0 ? `(耗${spentIntent}剑意)` : spentFrost > 0 ? `(碎${spentFrost}霜)` : '';
      game.log(`${tpl.icon} ${isEcho ? '【连发】' : ''}《${tpl.name}》${extra} 造成 ${total} 点伤害！`, tpl.tag);
    }

    if (!isEcho && mods.doubleCastChance > 0 && e.hp > 0 && game.rng.chance(mods.doubleCastChance)) {
      game.emit('COMBO_TRIGGER', { name: '✨ 法术连发!', color: '#be8cff' });
      castTechnique(game, techState, true);
    }
  }

  function stepSummons(game, dt) {
    const p = game.player;
    const e = game.enemy;
    const mods = p.stats.mods;
    if (!e || e.hp <= 0 || !p.combat.summons.length) return;
    const spd = 1 + (mods.summonSpeedPct || 0);
    const dmgMult = 1 + (mods.summonDmgPct || 0);
    const atk = effectivePlayerAtk(p);

    for (const sum of p.combat.summons) {
      if (e.hp <= 0) break;
      sum.timer -= dt * spd;
      if (sum.timer <= 0) {
        sum.timer += sum.cd;
        game.emit('SUMMON_ATTACK', { index: sum.index, icon: sum.icon, color: sum.color, id: sum.id });
        dealDamageToEnemy(game, atk * sum.mult * dmgMult, {
          label: sum.name,
          isSummon: true,
          color: sum.color,
        });
        if (mods.summonHealOnHit > 0) healPlayer(game, p.stats.maxHp * mods.summonHealOnHit, true);
        if (e.hp > 0) {
          if (sum.addBurn) applyBurn(game, sum.addBurn);
          if (sum.addFrost) applyFrost(game, sum.addFrost);
          if (sum.addShock) applyShock(game, sum.addShock);
          if (sum.addPoison) applyPoison(game, sum.addPoison);
          if (sum.shieldPct) addShield(game, 'player', p.stats.maxHp * sum.shieldPct);
          if (mods.summonApplyPoison > 0 && game.rng.chance(mods.summonApplyPoison)) {
            applyPoison(game, 1);
            applyWound(game, 5.0);
          }
        }
      }
    }
  }

  function triggerNascentSoul(game) {
    const p = game.player;
    const e = game.enemy;
    const mode = p.stats.mods.nascentMode;
    if (!mode || !e || e.hp <= 0) return;
    const atk = effectivePlayerAtk(p);
    if (mode === 'sword_rain') {
      for (let i = 0; i < 3 && e.hp > 0; i++) {
        dealDamageToEnemy(game, atk * 1.1, { label: '元婴飞剑', isSkill: true, isProc: true, color: '#c996ff' });
      }
      game.emit('COMBO_TRIGGER', { name: '✨ 万剑回响', color: '#c996ff' });
    } else if (mode === 'calamity') {
      applyBurn(game, 3, true);
      applyFrost(game, 3, true);
      applyShock(game, 2, true);
      applyPoison(game, 2);
      checkElementalLaws(game);
      game.emit('COMBO_TRIGGER', { name: '✨ 四象劫池', color: '#ff9666' });
    } else if (mode === 'lotus') {
      healPlayer(game, p.stats.maxHp * 0.1);
      addShield(game, 'player', p.stats.maxHp * 0.22);
      dealDamageToEnemy(game, Math.max(atk, p.stats.def * 3.5), { label: '金莲震击', isSkill: true, isProc: true, color: '#f0c975' });
      game.emit('COMBO_TRIGGER', { name: '✨ 金莲庇护', color: '#f0c975' });
    }
  }

  function tickDots(game) {
    const p = game.player;
    const e = game.enemy;
    const mods = p.stats.mods;
    const atk = effectivePlayerAtk(p);

    if (mods.regenPct > 0 && p.hp < p.stats.maxHp) healPlayer(game, p.stats.maxHp * mods.regenPct, true);

    // Enemy regen trait (reduced 60% by Wound!)
    if (e.traits && e.traits.includes('regen') && e.hp > 0 && e.hp < e.maxHp) {
      const rate = e.statuses.wound > 0 ? 0.007 : 0.018;
      const heal = Math.max(1, Math.round(e.maxHp * rate));
      e.hp = Math.min(e.maxHp, e.hp + heal);
      game.emit('HEAL', { target: 'enemy', amount: heal });
    }

    // Enemy burn
    if (e.statuses.burn > 0) {
      const shieldBonus = p.shield > 0 ? mods.shieldBurnPct || 0 : 0;
      const dmg = Math.round(atk * 0.2 * e.statuses.burn * (1 + mods.burnDmgPct + shieldBonus));
      dealDamageToEnemy(game, dmg, { label: '灼烧', isDot: true, noCrit: true, noLifesteal: true, color: '#ff9666' });
      e.statuses.burnTimer -= 1.0;
      if (e.statuses.burnTimer <= 0) {
        e.statuses.burn = Math.max(0, Math.floor(e.statuses.burn / 2));
        e.statuses.burnTimer = e.statuses.burn > 0 ? 3.0 : 0;
      }
    }

    // Enemy poison
    if (e.hp > 0 && e.statuses.poison > 0) {
      const intentBonus = hasLaw(p, 'law_venom_blade') ? p.combat.swordIntent * 0.1 : 0;
      const dmg = Math.round(atk * 0.17 * e.statuses.poison * (1 + mods.poisonDmgPct + intentBonus));
      dealDamageToEnemy(game, dmg, { label: '剧毒', isDot: true, noCrit: true, noLifesteal: true, color: '#7be09b' });
      if (hasLaw(p, 'law_toxic_burn') && e.hp > 0 && e.statuses.burn > 0) {
        dealDamageToEnemy(game, Math.round(atk * 0.55), { label: '毒爆燃瘴', isDot: true, isProc: true, noCrit: true, color: '#a3f08d' });
      }
      if (mods.poisonSpreadChance > 0 && e.hp > 0 && game.rng.chance(mods.poisonSpreadChance)) applyPoison(game, 1);
      e.statuses.poisonTimer -= 1.0;
      if (e.statuses.poisonTimer <= 0) {
        e.statuses.poison = Math.max(0, e.statuses.poison - 2);
        e.statuses.poisonTimer = e.statuses.poison > 0 ? 3.0 : 0;
      }
    }

    // Decay timers
    if (e.statuses.frost > 0) {
      e.statuses.frostTimer -= 1.0;
      if (e.statuses.frostTimer <= 0) {
        e.statuses.frost = Math.max(0, e.statuses.frost - 2);
        e.statuses.frostTimer = e.statuses.frost > 0 ? 3.0 : 0;
      }
    }
    if (e.statuses.shock > 0) {
      e.statuses.shockTimer -= 1.0;
      if (e.statuses.shockTimer <= 0) e.statuses.shock = 0;
    }
    if (e.statuses.wound > 0) {
      e.statuses.woundTimer -= 1.0;
      if (e.statuses.woundTimer <= 0) e.statuses.wound = 0;
    }

    // Player DoTs
    if (p.combat.statuses.burn > 0) {
      dealDamageToPlayer(game, Math.round(e.atk * 0.12 * p.combat.statuses.burn), '灼烧', { isDot: true });
      p.combat.statuses.burnTimer -= 1.0;
      if (p.combat.statuses.burnTimer <= 0) p.combat.statuses.burn = 0;
    }
    if (p.hp > 0 && p.combat.statuses.poison > 0) {
      dealDamageToPlayer(game, Math.round(e.atk * 0.1 * p.combat.statuses.poison), '剧毒', { isDot: true });
      p.combat.statuses.poisonTimer -= 1.0;
      if (p.combat.statuses.poisonTimer <= 0) p.combat.statuses.poison = 0;
    }
  }

  function stepCombat(game, dt) {
    const p = game.player;
    const e = game.enemy;
    if (!e || p.hp <= 0 || e.hp <= 0) return;

    const s = p.stats;
    p.combat.elapsed += dt;
    if (p.combat.lawCd > 0) p.combat.lawCd -= dt;

    // Enrage after 28s
    if (p.combat.elapsed >= 28) {
      const targetStacks = 1 + Math.floor((p.combat.elapsed - 28) / 3);
      if (targetStacks > p.combat.enrageStacks) {
        p.combat.enrageStacks = targetStacks;
        if (targetStacks === 1) game.log(`💢 ${e.name} 陷入【妖气狂暴】，攻击力飙升！`, 'danger');
      }
    }

    // Blood sword law bonus speed
    let spdMult = 1;
    if (hasLaw(p, 'law_blood_sword')) {
      const missing = Math.max(0, 1 - p.hp / s.maxHp);
      spdMult += Math.floor(missing * 10) * 0.06;
    }
    const pInterval = 1 / (s.atkSpeed * spdMult);
    p.combat.attackInterval = pInterval;
    p.combat.attackTimer -= dt;
    if (p.combat.attackTimer <= 0) {
      p.combat.attackTimer += pInterval;
      performBasicAttack(game);
      if (e.hp <= 0 || p.hp <= 0) return;
    }

    // Active techniques
    for (const tech of p.techniques) {
      const tpl = G.TECH_MAP[tech.id];
      if (!tpl || tpl.kind !== 'active') continue;
      tech.cdMax = Math.max(0.85, tpl.cooldown * (1 - s.cdr));
      tech.cdTimer -= dt;
      if (tech.cdTimer <= 0) {
        tech.cdTimer += tech.cdMax;
        castTechnique(game, tech, false);
        if (e.hp <= 0 || p.hp <= 0) return;
      }
    }

    // Independent Summons!
    stepSummons(game, dt);
    if (e.hp <= 0 || p.hp <= 0) return;

    // Nascent soul
    if (s.mods.nascentMode) {
      p.combat.nascentTimer -= dt;
      if (p.combat.nascentTimer <= 0) {
        p.combat.nascentTimer += 5.0;
        triggerNascentSoul(game);
        if (e.hp <= 0) return;
      }
    }

    // DoTs & regen
    p.combat.dotTimer += dt;
    if (p.combat.dotTimer >= 1.0) {
      p.combat.dotTimer -= 1.0;
      tickDots(game);
      if (e.hp <= 0 || p.hp <= 0) return;
    }

    // Enemy freeze & frost slow
    if (e.statuses.freezeTimer > 0) {
      e.statuses.freezeTimer = Math.max(0, e.statuses.freezeTimer - dt);
      return;
    }
    const frostSlow = Math.min(0.4, e.statuses.frost * 0.05);
    const eDt = dt * (1 - frostSlow);

    // Enemy ward trait periodic shield
    if (e.traits && e.traits.includes('ward')) {
      e.wardTimer -= eDt;
      if (e.wardTimer <= 0) {
        e.wardTimer += 6.5;
        addShield(game, 'enemy', e.maxHp * 0.16);
      }
    }

    if (e.skill) {
      e.skill.timer -= eDt;
      if (e.skill.timer <= 0) {
        e.skill.timer += e.skill.cd;
        if (e.skill.shieldPct) addShield(game, 'enemy', e.maxHp * e.skill.shieldPct);
        game.emit('ENEMY_SKILL', { actor: 'enemy', name: e.skill.name, kind: e.kind });
        const dealt = dealDamageToPlayer(game, e.atk * e.skill.mult, `【${e.skill.name}】`);
        if (e.skill.burn) {
          p.combat.statuses.burn = Math.min(5, p.combat.statuses.burn + e.skill.burn);
          p.combat.statuses.burnTimer = 4.0;
        }
        if (e.skill.poison) {
          p.combat.statuses.poison = Math.min(5, p.combat.statuses.poison + e.skill.poison);
          p.combat.statuses.poisonTimer = 4.0;
        }
        if (dealt > 0) game.log(`⚠ ${e.name} 施展【${e.skill.name}】，造成 ${dealt} 点伤害！`, 'danger');
        if (p.hp <= 0 || e.hp <= 0) return;
      }
    }

    const eInterval = 1 / e.atkSpeed;
    e.attackInterval = eInterval;
    e.attackTimer -= eDt;
    if (e.attackTimer <= 0) {
      e.attackTimer += eInterval;
      game.emit('BASIC_ATTACK', { actor: 'enemy', hits: 1 });
      const dealt = dealDamageToPlayer(game, e.atk, '攻击');
      if (dealt > 0 && e.onHit && game.rng.chance(0.4)) {
        if (e.onHit === 'burn') {
          p.combat.statuses.burn = Math.min(4, p.combat.statuses.burn + 1);
          p.combat.statuses.burnTimer = 3.5;
        } else if (e.onHit === 'poison') {
          p.combat.statuses.poison = Math.min(4, p.combat.statuses.poison + 1);
          p.combat.statuses.poisonTimer = 3.5;
        }
      }
    }
  }

  G.Combat = {
    initCombat,
    stepCombat,
    healPlayer,
    addShield,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
