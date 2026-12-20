(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  function aliveEnemies(game) {
    return (game.enemies || []).filter((e) => e.hp > 0);
  }

  function primaryEnemy(game) {
    const alive = aliveEnemies(game);
    return alive.length > 0 ? alive[0] : null;
  }

  function otherAliveEnemies(game, exclude) {
    return (game.enemies || []).filter((e) => e.hp > 0 && e !== exclude);
  }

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
      shieldPowerBonus: 0,
      summons,
      statuses: { burn: 0, burnTimer: 0, poison: 0, poisonTimer: 0 },
    };

    p.shield = 0;
    if (mods.startShieldPct > 0) {
      addShield(game, 'player', s.maxHp * mods.startShieldPct, null, true);
    }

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
    if (p.shield > 0 && p.stats.mods.shieldAtkPct > 0) atk *= 1 + p.stats.mods.shieldAtkPct;
    if (p.combat && p.combat.shieldPowerBonus > 0) atk *= 1 + Math.min(0.55, p.combat.shieldPowerBonus);
    return atk;
  }

  function addShield(game, target, amount, enemyObj, isStart) {
    let val = Math.round(amount);
    if (val <= 0) return;
    if (target === 'player') {
      const p = game.player;
      val = Math.round(val * (1 + (p.stats.mods.shieldGainPct || 0)));
      if (p.stats.mods.noShieldToPower) {
        if (p.combat) p.combat.shieldPowerBonus += (val / p.stats.maxHp) * 0.7;
        game.emit('SHIELD', { target: 'player', amount: val });
        return;
      }
      p.shield += val;
      game.emit('SHIELD', { target: 'player', amount: val });
      const blast = p.stats.mods.shieldBlastPct;
      if (blast > 0 && !isStart) {
        const list = aliveEnemies(game);
        if (list.length > 0) {
          for (const e of list) {
            dealDamageToEnemy(game, e, Math.round(val * blast), { label: '护盾震爆', isSkill: true, isProc: true, color: '#78d5f5' });
          }
          game.emit('COMBO_TRIGGER', { name: '🛡💥 全体护盾震爆', color: '#78d5f5' });
        }
      }
    } else if (enemyObj) {
      enemyObj.shield += val;
      game.emit('SHIELD', { target: 'enemy', enemyUid: enemyObj.uid, amount: val });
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

  function checkEnemyDeaths(game) {
    const p = game.player;
    for (const e of game.enemies) {
      if (e.hp <= 0 && !e.deadHandled) {
        e.deadHandled = true;
        // 瘟疫蔓延: spread Poison & Burn to all remaining enemies!
        if (p.stats.mods.deathSpread > 0 && (e.statuses.poison > 0 || e.statuses.burn > 0)) {
          const rest = aliveEnemies(game);
          if (rest.length > 0) {
            for (const other of rest) {
              if (e.statuses.poison > 0) applyPoison(game, other, e.statuses.poison);
              if (e.statuses.burn > 0) applyBurn(game, other, e.statuses.burn, true);
            }
            game.emit('COMBO_TRIGGER', { name: '☠🔥 瘟疫蔓延!', color: '#7be09b' });
            game.log(`☠ 【瘟疫蔓延】${e.name} 的剧毒/灼烧传染给剩余敌人！`, 'poison');
          }
        }
        game.onSingleEnemyKilled(e);
      }
    }
  }

  function checkElementalLaws(game, target) {
    const p = game.player;
    if (!target || target.hp <= 0 || p.combat.lawCd > 0) return;
    const st = target.statuses;

    // 霜火骤变: strong single-target Melt crit
    if (hasLaw(p, 'law_melt') && st.burn > 0 && st.frost > 0) {
      p.combat.lawCd = 0.85;
      dealDamageToEnemy(game, target, Math.round(effectivePlayerAtk(p) * 1.45), {
        label: '霜火融化', isSkill: true, isProc: true, forceCrit: true, armorPen: 0.5, color: '#ffb480',
      });
      game.emit('COMBO_TRIGGER', { name: '🔥❄ 霜火骤变!', color: '#ffb480' });
      return;
    }

    // 雷火超载: full-field AoE explosion + 2.5x shield break!
    if (hasLaw(p, 'law_overload') && st.burn > 0 && st.shock > 0) {
      p.combat.lawCd = 0.85;
      const dmg = Math.round(effectivePlayerAtk(p) * 1.1);
      for (const e of aliveEnemies(game)) {
        dealDamageToEnemy(game, e, dmg, { label: '雷火超载', isSkill: true, isProc: true, shieldBreakMult: 2.5, color: '#ffc46b' });
      }
      game.emit('COMBO_TRIGGER', { name: '⚡🔥 雷火超载 (AOE)!', color: '#ffc46b' });
    }
  }

  function applyBurn(game, target, stacks, noLaw) {
    const p = game.player;
    if (!target || target.hp <= 0 || stacks <= 0) return;
    target.statuses.burn = Math.min(20, target.statuses.burn + stacks);
    target.statuses.burnTimer = 4.2;
    p.combat.burnAppliedCounter += stacks;
    if (p.stats.mods.burnAutoDetonate > 0) {
      while (p.combat.burnAppliedCounter >= p.stats.mods.burnAutoDetonate && target.hp > 0) {
        p.combat.burnAppliedCounter -= p.stats.mods.burnAutoDetonate;
        dealDamageToEnemy(game, target, Math.round(effectivePlayerAtk(p) * 1.25), { label: '炎丹引爆', isSkill: true, isProc: true, noCrit: true, color: '#ff9666' });
      }
    }
    if (!noLaw) checkElementalLaws(game, target);
  }

  function applyFrost(game, target, stacks, noLaw) {
    const p = game.player;
    if (!target || target.hp <= 0 || stacks <= 0) return;
    const freezeNeed = hasLaw(p, 'law_superconduct') ? 6 : 8;
    target.statuses.frost = Math.min(12, target.statuses.frost + stacks);
    target.statuses.frostTimer = 4.5;
    if (target.statuses.frost >= freezeNeed && target.statuses.freezeTimer <= 0) {
      target.statuses.freezeTimer = 1.25;
      target.statuses.frost = Math.max(0, target.statuses.frost - Math.floor(freezeNeed / 2));
      game.emit('COMBO_TRIGGER', { name: '❄ 寒冰冻结!', color: '#7ce3ff' });
      if (p.stats.mods.shatterShieldPct > 0) {
        addShield(game, 'player', p.stats.maxHp * p.stats.mods.shatterShieldPct);
        target.attackTimer += 0.4;
      }
      triggerFrostNovaAoe(game, target);
    }
    if (!noLaw) checkElementalLaws(game, target);
  }

  function triggerFrostNovaAoe(game, sourceEnemy) {
    const p = game.player;
    const mult = p.stats.mods.frostNovaAoe;
    if (!mult) return;
    const others = otherAliveEnemies(game, sourceEnemy);
    if (!others.length) return;
    const dmg = Math.round(effectivePlayerAtk(p) * mult);
    for (const o of others) {
      dealDamageToEnemy(game, o, dmg, { label: '寒冰爆破', isSkill: true, isProc: true, color: '#7ce3ff' });
      applyFrost(game, o, 2, true);
    }
    game.emit('COMBO_TRIGGER', { name: '❄💥 寒冰爆破!', color: '#7ce3ff' });
  }

  function applyPoison(game, target, stacks) {
    const p = game.player;
    if (!target || target.hp <= 0 || stacks <= 0) return;
    target.statuses.poison = Math.min(28, target.statuses.poison + stacks);
    target.statuses.poisonTimer = hasLaw(p, 'law_frost_poison') && target.statuses.frost > 0 ? 7.0 : 5.0;
  }

  function applyShock(game, target, stacks, noLaw) {
    if (!target || target.hp <= 0 || stacks <= 0) return;
    target.statuses.shock = Math.min(6, target.statuses.shock + stacks);
    target.statuses.shockTimer = 4.5;
    if (!noLaw) checkElementalLaws(game, target);
  }

  function applyWound(target, dur) {
    if (!target || target.hp <= 0) return;
    target.statuses.wound = 1;
    target.statuses.woundTimer = Math.max(target.statuses.woundTimer, dur || 6.0);
  }

  function triggerDetonatePayoff(game) {
    const p = game.player;
    const m = p.stats.mods;
    if (m.detonatePayoffHeal > 0) healPlayer(game, p.stats.maxHp * m.detonatePayoffHeal, true);
    if (m.detonatePayoffCdr > 0) reduceAllCds(p, m.detonatePayoffCdr);
  }

  function detonateBurn(game, target, times) {
    const p = game.player;
    if (!target || target.hp <= 0 || target.statuses.burn <= 0 || times <= 0) return;
    const shieldBonus = p.shield > 0 ? p.stats.mods.shieldBurnPct || 0 : 0;
    const perStack = effectivePlayerAtk(p) * 0.24 * (1 + p.stats.mods.burnDmgPct + shieldBonus);
    const total = Math.round(perStack * target.statuses.burn * times * (1 + (p.stats.mods.detonateDmgPct || 0)));
    target.statuses.burn = Math.floor(target.statuses.burn / 2);
    dealDamageToEnemy(game, target, total, { label: '烈焰引爆', isSkill: true, isProc: true, noCrit: true, color: '#ff6f47' });
    triggerDetonatePayoff(game);

    if (hasLaw(p, 'law_toxic_burn') && target.statuses.poison > 0) {
      const splash = Math.round(effectivePlayerAtk(p) * 0.75);
      for (const e of aliveEnemies(game)) {
        dealDamageToEnemy(game, e, splash, { label: '毒爆燃瘴', isSkill: true, isProc: true, noCrit: true, color: '#a3f08d' });
        applyBurn(game, e, 1, true);
        applyPoison(game, e, 1);
      }
      game.emit('COMBO_TRIGGER', { name: '🔥☠ 毒爆燃瘴 (AOE)!', color: '#a3f08d' });
    }
  }

  function dealDamageToEnemy(game, target, rawDmg, opts) {
    const p = game.player;
    if (!target || target.hp <= 0) return 0;
    const o = opts || {};
    const s = p.stats;
    const mods = s.mods;

    if (o.isBasic && target.dodge > 0 && target.statuses.freezeTimer <= 0 && game.rng.chance(target.dodge)) {
      game.emit('DAMAGE', { target: 'enemy', enemyUid: target.uid, amount: 0, dodged: true, color: '#7ce3ff' });
      return 0;
    }

    let dmg = rawDmg;
    if (!o.isDot && p.combat.swordIntent > 0) dmg *= 1 + p.combat.swordIntent * 0.06;
    if (o.isSkill) dmg *= 1 + (mods.skillDmgPct || 0);
    if (o.isDetonate) dmg *= 1 + (mods.detonateDmgPct || 0);
    if (p.shield > 0 && mods.shieldAllDmgPct > 0) dmg *= 1 + mods.shieldAllDmgPct;
    dmg *= 1 + (mods.allDmgPct || 0);

    if (hasLaw(p, 'law_thunder_blood') && target.statuses.wound > 0 && (o.isSkill || target.statuses.shock > 0)) dmg *= 1.25;
    if (mods.executeBonus > 0 && target.hp / target.maxHp <= 0.4) dmg *= 1 + mods.executeBonus;

    const sup = G.getSuppression(p.realmIndex, target.realmIndex);
    dmg *= sup.dmgMult;

    if (target.statuses.shock > 0) {
      const shockPer = hasLaw(p, 'law_superconduct') && target.statuses.frost > 0 ? 0.24 : 0.12;
      dmg *= 1 + Math.min(0.85, target.statuses.shock * shockPer);
    }

    if (!o.isDot) {
      const shred = Math.min(0.45, target.statuses.poison * (mods.poisonShredPerStack || 0));
      const pen = o.armorPen || 0;
      const effDef = target.def * (1 - shred) * (1 - pen);
      dmg *= 100 / (100 + effDef * 4.2);
    }

    let isCrit = false;
    const canCrit = !o.noCrit && !o.isDot && (!o.isSummon || mods.summonCanCrit > 0);
    if (canCrit) {
      let crit = s.critRate;
      if (target.statuses.shock > 0) crit += mods.shockCritBonus || 0;
      if (mods.executeCrit > 0 && target.hp / target.maxHp <= 0.4) crit += mods.executeCrit;
      if (hasLaw(p, 'law_blood_sword')) {
        const missing = Math.max(0, 1 - p.hp / s.maxHp);
        crit += Math.floor(missing * 10) * 0.05;
      }
      if (o.forceCrit || game.rng.chance(Math.min(1, crit))) {
        isCrit = true;
        dmg *= s.critDmg;
        if (mods.critHpPctDmg > 0) dmg += target.hp * mods.critHpPctDmg;
      }
    }

    dmg *= 0.94 + game.rng.next() * 0.12;
    const finalDmg = Math.max(1, Math.round(dmg));

    let remain = finalDmg;
    if (target.shield > 0) {
      const shieldMult = o.shieldBreakMult || 1;
      const shieldDmg = Math.round(remain * shieldMult);
      const absorbed = Math.min(target.shield, shieldDmg);
      target.shield -= absorbed;
      remain = Math.max(0, remain - Math.round(absorbed / shieldMult));
    }
    target.hp = Math.max(0, target.hp - remain);
    game.metrics.totalDamage += finalDmg;
    p.combat.comboCount += 1;

    let ls = s.lifesteal;
    if (hasLaw(p, 'law_thunder_blood') && target.statuses.wound > 0) ls += 0.05;
    if (!o.noLifesteal && ls > 0) healPlayer(game, finalDmg * ls, true);

    game.emit('DAMAGE', {
      target: 'enemy',
      enemyUid: target.uid,
      amount: finalDmg,
      isCrit,
      isDot: Boolean(o.isDot),
      label: o.label || '',
      color: o.color || (isCrit ? '#ffd166' : '#f4f0e8'),
    });

    if (!o.isDot && !o.isSummon && !o.isProc && target.traits && target.traits.includes('thorns') && target.hp > 0 && p.hp > 0) {
      dealDamageToPlayer(game, Math.max(1, Math.round(target.atk * 0.15)), '荆棘反伤', target, { isDot: true, noThorns: true });
    }

    if (isCrit && !o.isProc) {
      if (o.onCrit) o.onCrit();
      if (mods.critSwordIntentChance > 0 && game.rng.chance(mods.critSwordIntentChance)) {
        p.combat.swordIntent = Math.min(mods.swordIntentCap, p.combat.swordIntent + 1);
      }
      if (target.hp > 0) {
        if (mods.critApplyWound > 0) applyWound(target, 6.0);
        if (hasLaw(p, 'law_venom_blade')) applyPoison(game, target, 1);
        if (mods.critSpawnSword > 0) {
          dealDamageToEnemy(game, target, effectivePlayerAtk(p) * mods.critSpawnSword, { label: '御剑追击', isProc: true, color: '#d8e6f2' });
        }
        if (mods.critSpawnThunder > 0 && game.rng.chance(0.45) && target.hp > 0) {
          dealDamageToEnemy(game, target, effectivePlayerAtk(p) * mods.critSpawnThunder, { label: '剑引天雷', isSkill: true, isProc: true, color: '#b8a4ff' });
          applyShock(game, target, 1);
        }
      }
      // 血海溅射: crit splashes to all other enemies!
      if (mods.critSplashPct > 0) {
        for (const other of otherAliveEnemies(game, target)) {
          dealDamageToEnemy(game, other, Math.round(finalDmg * mods.critSplashPct), { label: '血海溅射', isProc: true, noCrit: true, color: '#ff7b8a' });
        }
      }
    }

    checkEnemyDeaths(game);
    return finalDmg;
  }

  function dealDamageToPlayer(game, rawDmg, label, attacker, opts) {
    const p = game.player;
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
    if (!o.isDot && hasLaw(p, 'law_frost_poison') && attacker && attacker.statuses.poison > 0) dmg *= 0.88;
    if (attacker && !o.noThorns) {
      dmg *= G.getSuppression(p.realmIndex, attacker.realmIndex).takenMult;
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

    if (!o.isDot && !o.noThorns && attacker && attacker.hp > 0) {
      if (mods.hitBackBurn > 0) applyBurn(game, attacker, mods.hitBackBurn);
      let thorns = 0;
      if (mods.thornsPct > 0) thorns += finalDmg * mods.thornsPct;
      if (mods.shieldThornsDef > 0) thorns += s.def * mods.shieldThornsDef;
      if (thorns >= 1) {
        dealDamageToEnemy(game, attacker, Math.round(thorns), { label: '反震', isProc: true, noCrit: true, noLifesteal: true, color: '#f0c975' });
      }
    }
    return finalDmg;
  }

  function performBasicAttack(game) {
    const p = game.player;
    const mods = p.stats.mods;
    const target = primaryEnemy(game);
    if (!target) return;

    let hits = 1 + (mods.extraBasicHits || 0);
    p.combat.basicCounter += 1;
    if (mods.combo4thHit > 0 && p.combat.basicCounter % 4 === 0) hits += 1;
    const hitScale = Math.max(0.45, mods.basicDmgMult || 1.0);
    const atk = effectivePlayerAtk(p) * hitScale;
    const tag = p.techniques[0] ? G.TECH_MAP[p.techniques[0].id].tag : 'sword';
    game.emit('BASIC_ATTACK', { actor: 'player', hits, tag, enemyUid: target.uid, isCleave: mods.cleavePct > 0 });

    for (let i = 0; i < hits; i++) {
      const curTarget = primaryEnemy(game);
      if (!curTarget || p.hp <= 0) break;
      const dealt = dealDamageToEnemy(game, curTarget, atk, { label: '普攻', isBasic: true });
      if (dealt <= 0) continue;

      if (curTarget.hp > 0) {
        if (mods.hitBurn > 0) applyBurn(game, curTarget, mods.hitBurn);
        if (mods.hitBurnChance > 0 && game.rng.chance(mods.hitBurnChance)) applyBurn(game, curTarget, 1);
        if (mods.hitFrost > 0) applyFrost(game, curTarget, mods.hitFrost);
        if (mods.hitFrostChance > 0 && game.rng.chance(mods.hitFrostChance)) applyFrost(game, curTarget, 1);
        if (mods.hitPoison > 0) applyPoison(game, curTarget, mods.hitPoison);
        if (mods.hitPoisonChance > 0 && game.rng.chance(mods.hitPoisonChance)) applyPoison(game, curTarget, 1);
        if (mods.hitShockChance > 0 && game.rng.chance(mods.hitShockChance)) applyShock(game, curTarget, 1);
      }

      // 横扫千军: Cleave to all other enemies!
      if (mods.cleavePct > 0) {
        for (const other of otherAliveEnemies(game, curTarget)) {
          dealDamageToEnemy(game, other, atk * mods.cleavePct, { label: '横扫溅射', isProc: true, noCrit: true, color: '#d8e6f2' });
        }
      }
    }
  }

  function castTechnique(game, techState, isEcho) {
    const p = game.player;
    const alive = aliveEnemies(game);
    if (!alive.length) return;
    const tpl = G.TECH_MAP[techState.id];
    if (!tpl || !tpl.cast) return;
    const c = tpl.cast;
    const lv = techState.level;
    const mods = p.stats.mods;
    const atk = effectivePlayerAtk(p);

    const hpCost = (c.hpCostPct || 0) + (mods.castHpCostPct || 0);
    if (!isEcho && hpCost > 0) p.hp = Math.max(1, p.hp - Math.round(p.hp * hpCost));

    if (c.shieldPctBase) addShield(game, 'player', p.stats.maxHp * (c.shieldPctBase + (lv - 1) * (c.shieldPctPerLv || 0)));
    if (c.healPctBase) healPlayer(game, p.stats.maxHp * (c.healPctBase + (lv - 1) * (c.healPctPerLv || 0)));

    let spentIntent = 0;
    if (c.consumeSwordIntent && p.combat.swordIntent > 0) {
      spentIntent = p.combat.swordIntent;
      p.combat.swordIntent = 0;
      if (mods.intentSpendHeal > 0) healPlayer(game, p.stats.maxHp * mods.intentSpendHeal * spentIntent, true);
      if (mods.intentSpendCdr > 0) reduceAllCds(p, mods.intentSpendCdr * spentIntent);
      triggerDetonatePayoff(game);
    }

    const focus = primaryEnemy(game);
    let spentFrost = 0;
    let wasFrozen = false;
    if (c.consumeFrost && focus && focus.statuses.frost > 0) {
      spentFrost = focus.statuses.frost;
      wasFrozen = focus.statuses.freezeTimer > 0;
      focus.statuses.frost = 0;
      focus.statuses.freezeTimer = 0;
      if (mods.shatterShieldPct > 0) {
        addShield(game, 'player', p.stats.maxHp * mods.shatterShieldPct);
        focus.attackTimer += 0.4;
      }
      triggerDetonatePayoff(game);
      triggerFrostNovaAoe(game, focus);
    }

    const hits = c.hitsFn ? c.hitsFn(lv) : c.hits || 1;
    const mult = (c.dmgBase || 0) + (lv - 1) * (c.dmgPerLv || 0);
    const targetMode = c.target || 'single';
    let total = 0;
    let mainHitUid = focus ? focus.uid : null;

    const applyHitTo = (t) => {
      if (!t || t.hp <= 0) return;
      const wasShocked = t.statuses.shock > 0;
      let raw = atk * mult;
      if (spentIntent > 0) raw += atk * spentIntent * (c.intentSpendBase + (lv - 1) * (c.intentSpendPerLv || 0));
      if (spentFrost > 0) raw += atk * spentFrost * (c.frostSpendBase + (lv - 1) * (c.frostSpendPerLv || 0));
      if (wasFrozen && c.consumeFrost) raw *= 1.85;
      if (c.hpScaleDmg) raw += p.stats.maxHp * c.hpScaleDmg;
      if (c.swordIntentBonusPerStack) raw *= 1 + p.combat.swordIntent * c.swordIntentBonusPerStack;
      if (c.poisonExecBase) raw += atk * t.statuses.poison * (c.poisonExecBase + (lv - 1) * (c.poisonExecPerLv || 0));
      total += dealDamageToEnemy(game, t, raw, {
        label: tpl.name,
        isSkill: true,
        isDetonate: Boolean(c.consumeSwordIntent || c.consumeFrost || c.poisonExecBase),
        shieldBreakMult: c.shieldBreakMult || 1,
        forceCrit: Boolean(c.forceCrit || (c.critIfShocked && wasShocked)),
        onCrit: c.critHealPct ? () => healPlayer(game, p.stats.maxHp * c.critHealPct) : null,
        color: G.ELEMENTS[tpl.tag] ? G.ELEMENTS[tpl.tag].color : '#ffe08a',
      });

      if (t.hp > 0) {
        const burn = c.addBurnFn ? c.addBurnFn(lv) : c.addBurn || 0;
        if (burn > 0) applyBurn(game, t, burn);
        const frost = c.addFrostFn ? c.addFrostFn(lv) : c.addFrost || 0;
        if (frost > 0) applyFrost(game, t, frost);
        const poison = c.addPoisonFn ? c.addPoisonFn(lv) : c.addPoison || 0;
        if (poison > 0) applyPoison(game, t, poison);
        const shock = c.addShockFn ? c.addShockFn(lv) : c.addShock || 0;
        if (shock > 0) applyShock(game, t, shock);
        if (c.addWound) applyWound(t, 6.0);
        const det = c.detonateBurnFn ? c.detonateBurnFn(lv) : c.detonateBurn || 0;
        if (det > 0) detonateBurn(game, t, det);
      }
    };

    for (let i = 0; i < hits; i++) {
      const curAlive = aliveEnemies(game);
      if (!curAlive.length) break;
      if (targetMode === 'all') {
        for (const e of curAlive) {
          applyHitTo(e);
          if (c.addSwordIntentPerTarget) {
            p.combat.swordIntent = Math.min(mods.swordIntentCap, p.combat.swordIntent + c.addSwordIntentPerTarget);
          }
        }
      } else if (targetMode === 'random') {
        const rnd = game.rng.pick(curAlive);
        applyHitTo(rnd);
      } else {
        const t = curAlive[0];
        mainHitUid = t.uid;
        applyHitTo(t);
      }
    }

    const si = typeof c.addSwordIntent === 'function' ? c.addSwordIntent(lv) : c.addSwordIntent || 0;
    if (si > 0) p.combat.swordIntent = Math.min(mods.swordIntentCap, p.combat.swordIntent + si);

    // 连锁闪电: Single-target skill bounces to another alive enemy!
    if (targetMode === 'single' && mods.chainLightningPct > 0 && total > 0) {
      const others = otherAliveEnemies(game, focus);
      if (others.length > 0) {
        const bounced = game.rng.pick(others);
        dealDamageToEnemy(game, bounced, Math.round(total * mods.chainLightningPct), { label: '连锁闪电', isSkill: true, isProc: true, color: '#b8a4ff' });
        applyShock(game, bounced, 1);
      }
    }

    if (mods.castApplyFlameFrost > 0) {
      const t = primaryEnemy(game);
      if (t) { applyBurn(game, t, 1); applyFrost(game, t, 1); }
    }
    if (mods.castShieldPct > 0) addShield(game, 'player', p.stats.maxHp * mods.castShieldPct);
    if (mods.castHealPct > 0) healPlayer(game, p.stats.maxHp * mods.castHealPct, true);
    if (mods.castThunderBonus > 0) {
      const cur = aliveEnemies(game);
      if (cur.length > 0) {
        const t = game.rng.pick(cur);
        dealDamageToEnemy(game, t, atk * mods.castThunderBonus, { label: '连锁天雷', isSkill: true, isProc: true, color: '#b8a4ff' });
        applyShock(game, t, 1);
      }
    }

    game.emit('SKILL_CAST', {
      actor: 'player',
      tech: tpl,
      totalDamage: total,
      isEcho: Boolean(isEcho),
      isAoe: targetMode === 'all' || targetMode === 'random',
      enemyUid: mainHitUid,
    });
    if (total > 0) {
      const tagLabel = targetMode === 'all' ? '【全体】' : targetMode === 'random' ? '【弹射】' : '';
      game.log(`${tpl.icon} ${isEcho ? '【连发】' : ''}${tagLabel}《${tpl.name}》共造成 ${total} 点伤害！`, tpl.tag);
    }

    if (!isEcho && mods.doubleCastChance > 0 && aliveEnemies(game).length > 0 && game.rng.chance(mods.doubleCastChance)) {
      game.emit('COMBO_TRIGGER', { name: '✨ 法术连发!', color: '#be8cff' });
      castTechnique(game, techState, true);
    }
  }

  function stepSummons(game, dt) {
    const p = game.player;
    const mods = p.stats.mods;
    if (!p.combat.summons.length) return;
    const spd = 1 + (mods.summonSpeedPct || 0);
    const dmgMult = 1 + (mods.summonDmgPct || 0);
    const atk = effectivePlayerAtk(p);

    for (const sum of p.combat.summons) {
      const curAlive = aliveEnemies(game);
      if (!curAlive.length) break;
      sum.timer -= dt * spd;
      if (sum.timer <= 0) {
        sum.timer += sum.cd;
        const t = curAlive[0];
        game.emit('SUMMON_ATTACK', { index: sum.index, icon: sum.icon, color: sum.color, id: sum.id, enemyUid: t.uid, isAoe: Boolean(sum.isAoe) });

        if (sum.isAoe) {
          for (const e of curAlive) {
            dealDamageToEnemy(game, e, atk * sum.mult * dmgMult, { label: sum.name, isSummon: true, color: sum.color });
            if (e.hp > 0 && sum.addBurn) applyBurn(game, e, sum.addBurn);
          }
        } else {
          dealDamageToEnemy(game, t, atk * sum.mult * dmgMult, { label: sum.name, isSummon: true, color: sum.color });
          if (t.hp > 0) {
            if (sum.addBurn) applyBurn(game, t, sum.addBurn);
            if (sum.addFrost) applyFrost(game, t, sum.addFrost);
            if (sum.addShock) applyShock(game, t, sum.addShock);
            if (sum.addPoison) applyPoison(game, t, sum.addPoison);
          }
          if (mods.summonSplashPct > 0) {
            for (const other of otherAliveEnemies(game, t)) {
              dealDamageToEnemy(game, other, atk * sum.mult * dmgMult * mods.summonSplashPct, { label: '群灵溅射', isSummon: true, isProc: true, color: sum.color });
            }
          }
        }

        if (sum.shieldPct) addShield(game, 'player', p.stats.maxHp * sum.shieldPct);
        if (mods.summonHealOnHit > 0) healPlayer(game, p.stats.maxHp * mods.summonHealOnHit, true);
        if (t.hp > 0 && mods.summonApplyPoison > 0 && game.rng.chance(mods.summonApplyPoison)) {
          applyPoison(game, t, 1);
          applyWound(t, 5.0);
        }
      }
    }
  }

  function triggerNascentSoul(game) {
    const p = game.player;
    const mode = p.stats.mods.nascentMode;
    const cur = aliveEnemies(game);
    if (!mode || !cur.length) return;
    const atk = effectivePlayerAtk(p);
    if (mode === 'sword_rain') {
      for (const e of cur) {
        dealDamageToEnemy(game, e, atk * 1.4, { label: '元婴飞剑', isSkill: true, isProc: true, color: '#c996ff' });
      }
      game.emit('COMBO_TRIGGER', { name: '✨ 万剑回响 (AOE)', color: '#c996ff' });
    } else if (mode === 'calamity') {
      for (const e of cur) {
        applyBurn(game, e, 2, true);
        applyFrost(game, e, 2, true);
        applyShock(game, e, 1, true);
        applyPoison(game, e, 2);
        checkElementalLaws(game, e);
      }
      game.emit('COMBO_TRIGGER', { name: '✨ 四象劫池 (AOE)', color: '#ff9666' });
    } else if (mode === 'lotus') {
      healPlayer(game, p.stats.maxHp * 0.1);
      addShield(game, 'player', p.stats.maxHp * 0.2);
      for (const e of cur) {
        dealDamageToEnemy(game, e, Math.max(atk * 0.8, p.stats.def * 3), { label: '金莲震击', isSkill: true, isProc: true, color: '#f0c975' });
      }
      game.emit('COMBO_TRIGGER', { name: '✨ 金莲庇护', color: '#f0c975' });
    }
  }

  function tickDots(game) {
    const p = game.player;
    const mods = p.stats.mods;
    const atk = effectivePlayerAtk(p);

    if (mods.regenPct > 0 && p.hp < p.stats.maxHp) healPlayer(game, p.stats.maxHp * mods.regenPct, true);

    for (const e of aliveEnemies(game)) {
      if (e.traits && e.traits.includes('regen') && e.hp > 0 && e.hp < e.maxHp) {
        const rate = e.statuses.wound > 0 ? 0.007 : 0.018;
        const heal = Math.max(1, Math.round(e.maxHp * rate));
        e.hp = Math.min(e.maxHp, e.hp + heal);
        game.emit('HEAL', { target: 'enemy', enemyUid: e.uid, amount: heal });
      }

      if (e.statuses.burn > 0 && e.hp > 0) {
        const shieldBonus = p.shield > 0 ? mods.shieldBurnPct || 0 : 0;
        const dmg = Math.round(atk * 0.19 * e.statuses.burn * (1 + mods.burnDmgPct + shieldBonus));
        dealDamageToEnemy(game, e, dmg, { label: '灼烧', isDot: true, noCrit: true, noLifesteal: true, color: '#ff9666' });
        e.statuses.burnTimer -= 1.0;
        if (e.statuses.burnTimer <= 0) {
          e.statuses.burn = Math.max(0, Math.floor(e.statuses.burn / 2));
          e.statuses.burnTimer = e.statuses.burn > 0 ? 3.0 : 0;
        }
      }

      if (e.hp > 0 && e.statuses.poison > 0) {
        const intentBonus = hasLaw(p, 'law_venom_blade') ? p.combat.swordIntent * 0.08 : 0;
        const dmg = Math.round(atk * 0.16 * e.statuses.poison * (1 + mods.poisonDmgPct + intentBonus));
        dealDamageToEnemy(game, e, dmg, { label: '剧毒', isDot: true, noCrit: true, noLifesteal: true, color: '#7be09b' });
        if (mods.poisonSpreadChance > 0 && e.hp > 0 && game.rng.chance(mods.poisonSpreadChance)) applyPoison(game, e, 1);
        e.statuses.poisonTimer -= 1.0;
        if (e.statuses.poisonTimer <= 0) {
          e.statuses.poison = Math.max(0, e.statuses.poison - 2);
          e.statuses.poisonTimer = e.statuses.poison > 0 ? 3.0 : 0;
        }
      }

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
    }

    const refEnemy = primaryEnemy(game);
    const refAtk = refEnemy ? refEnemy.atk : 10;
    if (p.combat.statuses.burn > 0) {
      dealDamageToPlayer(game, Math.round(refAtk * 0.12 * p.combat.statuses.burn), '灼烧', refEnemy, { isDot: true });
      p.combat.statuses.burnTimer -= 1.0;
      if (p.combat.statuses.burnTimer <= 0) p.combat.statuses.burn = 0;
    }
    if (p.hp > 0 && p.combat.statuses.poison > 0) {
      dealDamageToPlayer(game, Math.round(refAtk * 0.1 * p.combat.statuses.poison), '剧毒', refEnemy, { isDot: true });
      p.combat.statuses.poisonTimer -= 1.0;
      if (p.combat.statuses.poisonTimer <= 0) p.combat.statuses.poison = 0;
    }
  }

  function stepCombat(game, dt) {
    const p = game.player;
    if (p.hp <= 0 || aliveEnemies(game).length === 0) return;

    const s = p.stats;
    p.combat.elapsed += dt;
    if (p.combat.lawCd > 0) p.combat.lawCd -= dt;

    if (p.combat.elapsed >= 28) {
      const targetStacks = 1 + Math.floor((p.combat.elapsed - 28) / 3);
      if (targetStacks > p.combat.enrageStacks) {
        p.combat.enrageStacks = targetStacks;
        if (targetStacks === 1) game.log(`💢 敌群陷入【妖气狂暴】，攻击力持续飙升！`, 'danger');
      }
    }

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
      if (aliveEnemies(game).length === 0 || p.hp <= 0) return;
    }

    for (const tech of p.techniques) {
      const tpl = G.TECH_MAP[tech.id];
      if (!tpl || tpl.kind !== 'active') continue;
      tech.cdMax = Math.max(0.85, tpl.cooldown * (1 - s.cdr));
      tech.cdTimer -= dt;
      if (tech.cdTimer <= 0) {
        tech.cdTimer += tech.cdMax;
        castTechnique(game, tech, false);
        if (aliveEnemies(game).length === 0 || p.hp <= 0) return;
      }
    }

    stepSummons(game, dt);
    if (aliveEnemies(game).length === 0 || p.hp <= 0) return;

    if (s.mods.nascentMode) {
      p.combat.nascentTimer -= dt;
      if (p.combat.nascentTimer <= 0) {
        p.combat.nascentTimer += 5.0;
        triggerNascentSoul(game);
        if (aliveEnemies(game).length === 0) return;
      }
    }

    p.combat.dotTimer += dt;
    if (p.combat.dotTimer >= 1.0) {
      p.combat.dotTimer -= 1.0;
      tickDots(game);
      if (aliveEnemies(game).length === 0 || p.hp <= 0) return;
    }

    // Step EVERY alive enemy independently!
    for (const e of aliveEnemies(game)) {
      if (p.hp <= 0) break;
      if (e.statuses.freezeTimer > 0) {
        e.statuses.freezeTimer = Math.max(0, e.statuses.freezeTimer - dt);
        continue;
      }
      const frostSlow = Math.min(0.4, e.statuses.frost * 0.05);
      const eDt = dt * (1 - frostSlow);

      if (e.traits && e.traits.includes('ward')) {
        e.wardTimer -= eDt;
        if (e.wardTimer <= 0) {
          e.wardTimer += 6.5;
          addShield(game, 'enemy', e.maxHp * 0.15, e);
        }
      }

      if (e.skill) {
        e.skill.timer -= eDt;
        if (e.skill.timer <= 0) {
          e.skill.timer += e.skill.cd;
          if (e.skill.shieldPct) addShield(game, 'enemy', e.maxHp * e.skill.shieldPct, e);
          game.emit('ENEMY_SKILL', { actor: 'enemy', enemyUid: e.uid, name: e.skill.name, kind: e.kind });
          const dealt = dealDamageToPlayer(game, e.atk * e.skill.mult, `【${e.skill.name}】`, e);
          if (e.skill.burn) {
            p.combat.statuses.burn = Math.min(5, p.combat.statuses.burn + e.skill.burn);
            p.combat.statuses.burnTimer = 4.0;
          }
          if (e.skill.poison) {
            p.combat.statuses.poison = Math.min(5, p.combat.statuses.poison + e.skill.poison);
            p.combat.statuses.poisonTimer = 4.0;
          }
          if (dealt > 0) game.log(`⚠ ${e.name} 施展【${e.skill.name}】，造成 ${dealt} 点伤害！`, 'danger');
          if (p.hp <= 0) return;
        }
      }

      const eInterval = 1 / e.atkSpeed;
      e.attackInterval = eInterval;
      e.attackTimer -= eDt;
      if (e.attackTimer <= 0) {
        e.attackTimer += eInterval;
        game.emit('BASIC_ATTACK', { actor: 'enemy', enemyUid: e.uid, hits: 1 });
        const dealt = dealDamageToPlayer(game, e.atk, '攻击', e);
        if (dealt > 0 && e.onHit && game.rng.chance(0.35)) {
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
  }

  G.Combat = {
    initCombat,
    stepCombat,
    healPlayer,
    addShield,
    aliveEnemies,
    primaryEnemy,
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
