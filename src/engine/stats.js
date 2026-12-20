(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  function addBag(target, source) {
    if (!source) return;
    for (const key in source) {
      const val = source[key];
      if (typeof val === 'number') {
        target[key] = (target[key] || 0) + val;
      } else if (val !== undefined && val !== null) {
        target[key] = val;
      }
    }
  }

  function computePlayerStats(player, kills) {
    const realm = G.REALMS[player.realmIndex] || G.REALMS[0];
    const subIdx = G.SUB_STAGES.indexOf(G.getSubStage(player.realmIndex, player.qi));
    const subMult = 1 + Math.max(0, subIdx) * 0.04;

    // 1. Collect 2D counts: Elements (Axis A) & Engines (Axis B)
    const elementCounts = { sword: 0, flame: 0, ice: 0, thunder: 0, poison: 0, blood: 0 };
    const engineCounts = { combo: 0, crit: 0, cast: 0, detonate: 0, shield: 0, summon: 0 };
    const provides = new Set();
    const consumes = new Set();

    const inc = (el, eng, prov, cons) => {
      if (el && elementCounts[el] !== undefined) elementCounts[el] += 1;
      if (eng && engineCounts[eng] !== undefined) engineCounts[eng] += 1;
      if (prov) provides.add(prov);
      if (cons) consumes.add(cons);
    };

    for (const slot in player.equipment) {
      const item = player.equipment[slot];
      if (item) inc(item.tag, item.engine);
    }
    for (const techState of player.techniques) {
      const tpl = G.TECH_MAP[techState.id];
      if (tpl) inc(tpl.tag, tpl.engine, tpl.provides, tpl.consumes);
    }
    for (const tal of player.talents) {
      inc(tal.tag, tal.engine, tal.provides, tal.consumes);
    }
    for (const dao of player.daos) {
      inc(dao.tag, dao.engine);
    }

    // 2. Active Duo Laws (requires >= 2 of EACH element — a real, meaningful build milestone!)
    const activeLaws = [];
    const activeLawSet = new Set();
    for (const law of G.DUO_LAWS) {
      const [a, b] = law.pair;
      if (elementCounts[a] >= 2 && elementCounts[b] >= 2) {
        activeLaws.push(law);
        activeLawSet.add(law.id);
      }
    }

    // 3. Engine Resonance Tiers (2 / 4)
    const engineTiers = {};
    for (const k in engineCounts) {
      engineTiers[k] = engineCounts[k] >= 4 ? 2 : engineCounts[k] >= 2 ? 1 : 0;
    }

    // 4. Accumulate raw modifiers
    const bag = {
      atk: 0,
      maxHp: 0,
      def: 0,
      atkPct: 0,
      maxHpPct: 0,
      defPct: 0,
      atkSpeedPct: 0,
      critRate: 0.08,
      critDmg: 1.5,
      cdr: 0,
      lifesteal: 0,
      dodge: 0.04,
      dmgReduce: 0,
      thornsPct: 0,
      regenPct: 0,
      allDmgPct: 0,
      skillDmgPct: 0,
      burnDmgPct: 0,
      poisonDmgPct: 0,
      detonateDmgPct: 0,
      executeBonus: 0,
      executeCrit: 0,
      qiGainPct: 0,
      salvageQiPct: 0,
      healBonusPct: 0,
      healOnKillPct: 0,
      startShieldPct: 0,
      shieldGainPct: 0,
      startSwordIntent: 0,
      swordIntentCap: 6,
      hitBurn: 0,
      hitBurnChance: 0,
      hitFrost: 0,
      hitFrostChance: 0,
      hitPoison: 0,
      hitPoisonChance: 0,
      hitShockChance: 0,
      critSwordIntentChance: 0,
      critApplyWound: 0,
      shockCritBonus: 0,
      poisonShredPerStack: 0,
      poisonSpreadChance: 0,
      castShieldPct: 0,
      castHealPct: 0,
      castThunderBonus: 0,
      castApplyFlameFrost: 0,
      castHpCostPct: 0,
      burnAutoDetonate: 0,
      shieldAtkPct: 0,
      shieldBurnPct: 0,
      shieldBlastPct: 0,
      hitBackBurn: 0,
      nascentMode: null,
      extraBasicHits: 0,
      basicDmgMult: 1.0,
      critSpawnSword: 0,
      critSpawnThunder: 0,
      doubleCastChance: 0,
      intentSpendHeal: 0,
      intentSpendCdr: 0,
      shatterShieldPct: 0,
      // AoE / Cleave / Chain / Contagion modifiers
      cleavePct: 0,
      critSplashPct: 0,
      chainLightningPct: 0,
      deathSpread: 0,
      frostNovaAoe: 0,
      summonSplashPct: 0,
      // Origin & Curse rules
      omniElementDmg: 0,
      noShieldToPower: 0,
      disableDodge: 0,
      disableSummons: 0,
      techSlotCap: 0,
      // Summons
      maxSummonsBonus: 0,
      summonDmgPct: 0,
      summonSpeedPct: 0,
      summonCanCrit: 0,
      summonApplyPoison: 0,
      summonDmgReducePer: 0,
      summonHealOnHit: 0,
      baseSummonSwords: 0,
      summonSwordCount: 0,
      summonSwordMult: 0.48,
      summonCrowCount: 0,
      summonCrowMult: 0.5,
      summonGolemCount: 0,
      summonGolemMult: 0.55,
      summonGolemShield: 0,
      summonSpriteCount: 0,
      summonSpriteMult: 0.48,
      summonBeetleCount: 0,
      summonBeetleMult: 0.38,
    };

    if (player.spiritRoot) addBag(bag, player.spiritRoot.stats);
    for (const slot in player.equipment) {
      if (player.equipment[slot]) addBag(bag, player.equipment[slot].stats);
    }
    for (const techState of player.techniques) {
      const tpl = G.TECH_MAP[techState.id];
      if (tpl && tpl.kind === 'passive' && tpl.passive) {
        const eff = tpl.passive(techState.level);
        // For summon mults, keep max instead of summing
        for (const k in eff) {
          if (k.endsWith('Mult')) bag[k] = Math.max(bag[k] || 0, eff[k]);
          else addBag(bag, { [k]: eff[k] });
        }
      }
    }
    for (const tal of player.talents) addBag(bag, tal.effect);
    for (const dao of player.daos) addBag(bag, dao.effect);
    if (player.gateBuffs) {
      for (const gb of player.gateBuffs) addBag(bag, gb.effect);
    }
    if (player.goldenCore && player.goldenCore.bonus) {
      addBag(bag, player.goldenCore.bonus);
    }

    // Origin: 五行杂灵根 (rewards mixing diverse elements!)
    const distinctElements = Object.values(elementCounts).filter((c) => c > 0).length;
    if (bag.omniElementDmg > 0) {
      bag.allDmgPct += distinctElements * bag.omniElementDmg;
    }

    // 5. Apply Engine Resonance bonuses (tightened so build matters without trivializing late floors)
    if (engineTiers.combo >= 1) {
      bag.atkSpeedPct += 0.1;
      bag.combo4thHit = 0.65;
    }
    if (engineTiers.combo >= 2) {
      bag.extraBasicHits += 1;
      bag.basicDmgMult -= 0.25;
      bag.atkSpeedPct += 0.08;
    }
    if (engineTiers.crit >= 1) {
      bag.critRate += 0.07;
      bag.critDmg += 0.18;
    }
    if (engineTiers.crit >= 2) {
      bag.critRate += 0.07;
      bag.critHpPctDmg = 0.015;
    }
    if (engineTiers.cast >= 1) {
      bag.cdr += 0.09;
      bag.skillDmgPct += 0.12;
    }
    if (engineTiers.cast >= 2) {
      bag.doubleCastChance += 0.16;
    }
    if (engineTiers.detonate >= 1) {
      bag.burnDmgPct += 0.18;
      bag.poisonDmgPct += 0.18;
      bag.detonateDmgPct += 0.18;
    }
    if (engineTiers.detonate >= 2) {
      bag.detonatePayoffHeal = 0.03;
      bag.detonatePayoffCdr = 0.35;
    }
    if (engineTiers.shield >= 1) {
      bag.startShieldPct += 0.1;
      bag.shieldGainPct += 0.15;
    }
    if (engineTiers.shield >= 2) {
      bag.shieldThornsDef = 1.25;
      bag.shieldAllDmgPct = 0.14;
    }
    if (engineTiers.summon >= 1) {
      bag.summonDmgPct += 0.2;
      bag.summonSpeedPct += 0.14;
    }
    if (engineTiers.summon >= 2) {
      bag.maxSummonsBonus += 2;
      bag.summonHealOnHit += 0.006;
    }

    // Build list of active summon blueprints (capped by maxSummons)
    const maxSummons = bag.disableSummons ? 0 : Math.max(0, (realm.maxSummons || 3) + bag.maxSummonsBonus);
    const summonBlueprints = [];
    const pushSum = (count, bp) => {
      for (let i = 0; i < count && summonBlueprints.length < maxSummons; i++) {
        summonBlueprints.push(bp);
      }
    };
    pushSum(bag.baseSummonSwords + bag.summonSwordCount, { id: 'sword', name: '青锋飞剑', icon: '🗡', color: '#d8e6f2', cd: 1.45, mult: bag.summonSwordMult, element: 'sword' });
    pushSum(bag.summonCrowCount, { id: 'crow', name: '赤炎火鸦', icon: '🦅', color: '#ff9666', cd: 1.9, mult: bag.summonCrowMult, element: 'flame', addBurn: 1, isAoe: true });
    pushSum(bag.summonGolemCount, { id: 'golem', name: '玄冰傀儡', icon: '⛄', color: '#7ce3ff', cd: 2.15, mult: bag.summonGolemMult, element: 'ice', addFrost: 1, shieldPct: bag.summonGolemShield });
    pushSum(bag.summonSpriteCount, { id: 'sprite', name: '紫霄雷灵', icon: '🔮', color: '#b8a4ff', cd: 1.9, mult: bag.summonSpriteMult, element: 'thunder', addShock: 1 });
    pushSum(bag.summonBeetleCount, { id: 'beetle', name: '噬魂毒蛊', icon: '🪲', color: '#7be09b', cd: 1.55, mult: bag.summonBeetleMult, element: 'poison', addPoison: 1 });

    if (bag.summonDmgReducePer > 0) {
      bag.dmgReduce += Math.min(0.28, summonBlueprints.length * bag.summonDmgReducePer);
    }

    // 6. Final clamped stats
    const maxHp = Math.max(55, Math.round((realm.baseHp * subMult + bag.maxHp) * Math.max(0.45, 1 + bag.maxHpPct)));
    const atk = Math.max(6, Math.round((realm.baseAtk * subMult + bag.atk) * Math.max(0.5, 1 + bag.atkPct)));
    const def = Math.max(0, Math.round((realm.baseDef * subMult + bag.def) * Math.max(0.35, 1 + bag.defPct)));
    const atkSpeed = Math.min(4.8, Math.max(0.4, 0.95 * (1 + bag.atkSpeedPct)));
    const critRate = Math.min(0.95, Math.max(0, bag.critRate));
    const cdr = Math.min(0.6, Math.max(0, bag.cdr));
    const dodge = bag.disableDodge ? 0 : Math.min(0.48, Math.max(0, bag.dodge));
    const dmgReduce = Math.min(0.52, Math.max(0, bag.dmgReduce));
    const lifesteal = Math.min(0.3, Math.max(0, bag.lifesteal));
    const techSlots = bag.techSlotCap > 0 ? Math.min(realm.techSlots, bag.techSlotCap) : realm.techSlots;

    // Dominant engine (for subtle UI/draft hints)
    let dominantEngine = 'combo';
    let bestEng = -1;
    for (const k in engineCounts) {
      if (engineCounts[k] > bestEng) {
        bestEng = engineCounts[k];
        dominantEngine = k;
      }
    }

    return {
      maxHp,
      atk,
      def,
      atkSpeed,
      critRate,
      critDmg: bag.critDmg,
      cdr,
      lifesteal,
      dodge,
      dmgReduce,
      techSlots,
      maxSummons,
      summonBlueprints,
      elementCounts,
      tagCounts: elementCounts, // alias
      engineCounts,
      engineTiers,
      dominantEngine,
      distinctElements,
      activeLaws,
      activeLawSet,
      provides,
      consumes,
      mods: bag,
    };
  }

  function calcPower(stats) {
    const m = stats.mods;
    const hitMult = (1 + (m.extraBasicHits || 0)) * Math.max(0.5, m.basicDmgMult || 1);
    const sumDps = stats.summonBlueprints.reduce((a, bp) => a + (stats.atk * bp.mult * (1 + m.summonDmgPct)) / bp.cd, 0);
    return Math.round(
      (stats.atk * stats.atkSpeed * hitMult + sumDps) * (1 + stats.critRate * (stats.critDmg - 1)) * (1 + (m.allDmgPct || 0)) * 8 +
        stats.maxHp * 0.65 +
        stats.def * 7 +
        stats.cdr * 180 +
        stats.activeLaws.length * 140
    );
  }

  G.computePlayerStats = computePlayerStats;
  G.calcPower = calcPower;
})(typeof globalThis !== 'undefined' ? globalThis : window);
