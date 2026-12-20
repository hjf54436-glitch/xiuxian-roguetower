(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  // Tighter, well-tuned numbers + dedicated AoE / Cleave / Chain / Contagion talents!
  const TALENTS = [
    // === COMBO ENGINE ===
    { id: 'tal_swift', name: '拔剑如风', tag: 'sword', engine: 'combo', rarity: 'uncommon', desc: '攻速 +12%，更容易触发普攻特效。', effect: { atkSpeedPct: 0.12 } },
    { id: 'tal_cleave', name: '横扫千军', tag: 'sword', engine: 'combo', rarity: 'rare', kind: 'trigger', isAoe: true, desc: '【群战核心】普攻对其他所有敌人造成 42% 溅射伤害！', effect: { cleavePct: 0.42 } },
    { id: 'tal_double_strike', name: '分光化影', tag: 'sword', engine: 'combo', rarity: 'epic', kind: 'trigger', desc: '普攻额外 +1 段斩击，但普攻单段伤害调整为 68%。', effect: { extraBasicHits: 1, basicDmgMult: -0.32 } },
    { id: 'tal_ember_touch', name: '余烬缠身', tag: 'flame', engine: 'combo', rarity: 'rare', kind: 'trigger', provides: 'burn', desc: '每次普攻有 32% 概率附加 1 层【灼烧】。', effect: { hitBurnChance: 0.32 } },
    { id: 'tal_frost_touch', name: '寒锋淬刃', tag: 'ice', engine: 'combo', rarity: 'rare', kind: 'trigger', provides: 'frost', desc: '每次普攻有 30% 概率附加 1 层【寒霜】。', effect: { hitFrostChance: 0.3 } },
    { id: 'tal_venom_touch', name: '见血封喉', tag: 'poison', engine: 'combo', rarity: 'rare', kind: 'trigger', provides: 'poison', desc: '剧毒伤害 +20%，普攻有 30% 概率附加 1 层【剧毒】。', effect: { poisonDmgPct: 0.2, hitPoisonChance: 0.3 } },
    { id: 'tal_shock_touch', name: '雷劫加身', tag: 'thunder', engine: 'combo', rarity: 'rare', kind: 'trigger', provides: 'shock', desc: '对感电目标暴击率 +12%，普攻有 20% 概率附加【感电】。', effect: { shockCritBonus: 0.12, hitShockChance: 0.2 } },

    // === CRIT ENGINE ===
    { id: 'tal_keen', name: '锋芒毕露', tag: 'sword', engine: 'crit', rarity: 'uncommon', desc: '暴击率 +7%，暴击伤害 +18%。', effect: { critRate: 0.07, critDmg: 0.18 } },
    { id: 'tal_crit_splash', name: '血海溅射', tag: 'blood', engine: 'crit', rarity: 'rare', kind: 'trigger', isAoe: true, desc: '【群战核心】暴击时对全体其余敌人造成 32% 溅射伤害！', effect: { critSplashPct: 0.32 } },
    { id: 'tal_crit_sword', name: '暴击御剑', tag: 'sword', engine: 'crit', rarity: 'epic', kind: 'trigger', desc: '每次暴击唤出 1 道飞剑追击（50% 攻击伤害，吃剑意）。', effect: { critSpawnSword: 0.5 } },
    { id: 'tal_crit_thunder', name: '剑引九霄', tag: 'thunder', engine: 'crit', rarity: 'epic', kind: 'trigger', provides: 'shock', desc: '暴击有 45% 概率劈落天雷（65% 攻击伤害并挂 1 层感电）。', effect: { critSpawnThunder: 0.65 } },
    { id: 'tal_crit_intent', name: '剑意通明', tag: 'sword', engine: 'crit', rarity: 'rare', kind: 'trigger', provides: 'intent', desc: '每战开局 +2 层剑意；暴击有 45% 概率 +1 层剑意。', effect: { startSwordIntent: 2, critSwordIntentChance: 0.45 } },
    { id: 'tal_blood_crit', name: '嗜血斩杀', tag: 'blood', engine: 'crit', rarity: 'rare', desc: '对生命低于 40% 的敌人暴击率 +14%、伤害 +18%。', effect: { executeBonus: 0.18, executeCrit: 0.14 } },

    // === CAST ENGINE ===
    { id: 'tal_static', name: '蓄电灵脉', tag: 'thunder', engine: 'cast', rarity: 'uncommon', desc: '冷却缩减 +8%，技能伤害 +11%。', effect: { cdr: 0.08, skillDmgPct: 0.11 } },
    { id: 'tal_chain_lightning', name: '连锁闪电', tag: 'thunder', engine: 'cast', rarity: 'rare', kind: 'trigger', isAoe: true, desc: '【群战核心】单体主动功法命中后，弹射 1 名其他敌人造成 48% 伤害并挂感电！', effect: { chainLightningPct: 0.48 } },
    { id: 'tal_double_cast', name: '一念双法', tag: 'thunder', engine: 'cast', rarity: 'legendary', kind: 'trigger', desc: '释放主动功法有 20% 概率立即【法术连发】一次！', effect: { doubleCastChance: 0.2 } },
    { id: 'tal_cast_shield', name: '天雷淬体', tag: 'ice', engine: 'cast', rarity: 'epic', kind: 'trigger', provides: 'shield', desc: '每释放 1 次主动功法，获得 7% 最大气血护盾并回复 2% 气血。', effect: { castShieldPct: 0.07, castHealPct: 0.02 } },
    { id: 'tal_cast_spark', name: '余韵激荡', tag: 'flame', engine: 'cast', rarity: 'rare', kind: 'trigger', desc: '释放主动功法时，给主目标附 1 层灼烧与 1 层寒霜。', effect: { castApplyFlameFrost: 1 } },

    // === DETONATE ENGINE ===
    { id: 'tal_oil_fire', name: '火上浇油', tag: 'flame', engine: 'detonate', rarity: 'uncommon', desc: '灼烧伤害 +24%，引爆伤害 +14%。', effect: { burnDmgPct: 0.24, detonateDmgPct: 0.14 } },
    { id: 'tal_plague_spread', name: '瘟疫蔓延', tag: 'poison', engine: 'detonate', rarity: 'epic', kind: 'trigger', isAoe: true, desc: '【群战核心】任一敌人死亡时，将其身上的全部【剧毒与灼烧】传染给其余所有敌人！', effect: { deathSpread: 1 } },
    { id: 'tal_frost_nova_proc', name: '寒冰爆破', tag: 'ice', engine: 'detonate', rarity: 'epic', kind: 'trigger', isAoe: true, consumes: 'frost', desc: '【群战核心】冻结或碎冰时，向全体其余敌人爆出 55% 冰伤并附 2 层寒霜！', effect: { frostNovaAoe: 0.55 } },
    { id: 'tal_corrode', name: '蚀甲消融', tag: 'poison', engine: 'detonate', rarity: 'rare', kind: 'trigger', desc: '剧毒每层降低目标 5% 防御（上限 45%，克制铁甲）。', effect: { poisonShredPerStack: 0.05 } },
    { id: 'tal_intent_reflow', name: '剑意回流', tag: 'sword', engine: 'detonate', rarity: 'epic', kind: 'trigger', consumes: 'intent', desc: '每消耗 1 层剑意，回复 2% 气血并缩短所有技能 0.18s 冷却！', effect: { intentSpendHeal: 0.02, intentSpendCdr: 0.18 } },
    { id: 'tal_shatter_wave', name: '碎冰震荡', tag: 'ice', engine: 'detonate', rarity: 'rare', kind: 'trigger', consumes: 'frost', desc: '每次碎冰或冻结敌人时，获得 9% 护盾并延长敌人 0.4s 攻击间隔！', effect: { shatterShieldPct: 0.09 } },
    { id: 'tal_plague_bloom', name: '万毒滋生', tag: 'poison', engine: 'detonate', rarity: 'epic', kind: 'trigger', desc: '剧毒结算时有 32% 概率自我增殖 1 层。', effect: { poisonSpreadChance: 0.32 } },

    // === SHIELD ENGINE ===
    { id: 'tal_vitality', name: '气血如龙', tag: 'blood', engine: 'shield', rarity: 'uncommon', desc: '最大气血 +15%，每秒回复 0.8% 气血。', effect: { maxHpPct: 0.15, regenPct: 0.008 } },
    { id: 'tal_vampiric', name: '嗜血战意', tag: 'blood', engine: 'shield', rarity: 'rare', desc: '生命偷取 +5%，攻击 +6%。', effect: { lifesteal: 0.05, atkPct: 0.06 } },
    { id: 'tal_shield_blast', name: '罡气震爆', tag: 'thunder', engine: 'shield', rarity: 'epic', kind: 'trigger', isAoe: true, consumes: 'shield', desc: '【群战收益】获得护盾时向全体敌人震爆护盾值 40% 的伤害！', effect: { shieldBlastPct: 0.4 } },
    { id: 'tal_flame_aegis', name: '熔岩护体', tag: 'flame', engine: 'shield', rarity: 'rare', kind: 'trigger', provides: 'burn', desc: '受击反挂攻击者 2 层灼烧；有护盾时灼烧伤害 +28%。', effect: { hitBackBurn: 2, shieldBurnPct: 0.28 } },
    { id: 'tal_bastion', name: '不动明王', tag: 'ice', engine: 'shield', rarity: 'rare', desc: '防御 +4，减伤 +6%，每战开局护盾 +10%。', effect: { def: 4, dmgReduce: 0.06, startShieldPct: 0.1 } },

    // === SUMMON ENGINE ===
    { id: 'tal_extra_sword', name: '心剑分神', tag: 'sword', engine: 'summon', rarity: 'rare', provides: 'summon', desc: '【召唤】额外常驻 1 枚悬浮飞剑，召唤伤害 +10%。', effect: { baseSummonSwords: 1, summonDmgPct: 0.1 } },
    { id: 'tal_summon_splash', name: '群灵齐鸣', tag: 'flame', engine: 'summon', rarity: 'epic', kind: 'trigger', isAoe: true, desc: '【群战核心】所有召唤物攻击对其他敌人造成 38% 范围溅射！', effect: { summonSplashPct: 0.38 } },
    { id: 'tal_summon_frenzy', name: '万灵狂潮', tag: 'thunder', engine: 'summon', rarity: 'epic', kind: 'trigger', desc: '召唤物攻速 +24%，召唤物伤害 +18%。', effect: { summonSpeedPct: 0.24, summonDmgPct: 0.18 } },
    { id: 'tal_summon_venom', name: '淬毒灵器', tag: 'poison', engine: 'summon', rarity: 'rare', kind: 'trigger', desc: '召唤物攻击有 35% 概率附 1 层【剧毒】与【重伤】。', effect: { summonApplyPoison: 0.35 } },
    { id: 'tal_summon_crit', name: '人器合一', tag: 'sword', engine: 'summon', rarity: 'epic', kind: 'trigger', desc: '所有召唤物继承你的暴击率与暴击伤害！', effect: { summonCanCrit: 1 } },
    { id: 'tal_summon_cap', name: '千机御灵', tag: 'ice', engine: 'summon', rarity: 'rare', desc: '召唤物上限 +2，每个召唤物提供 +3% 减伤。', effect: { maxSummonsBonus: 2, summonDmgReducePer: 0.03 } },

    // === HEART-DEMON / CURSED RULE-CHANGERS ===
    {
      id: 'curse_two_arts',
      name: '😈 二法归一',
      tag: 'thunder',
      engine: 'cast',
      rarity: 'legendary',
      kind: 'curse',
      desc: '【心魔代价】功法槽上限锁为 2，但冷却缩减 +32%、技能伤害 +35%！',
      effect: { techSlotCap: 2, cdr: 0.32, skillDmgPct: 0.35 },
    },
    {
      id: 'curse_blood_cast',
      name: '😈 燃命施法',
      tag: 'blood',
      engine: 'cast',
      rarity: 'epic',
      kind: 'curse',
      desc: '【心魔代价】每次释放主动功法扣 5% 当前血，技能伤害 +45%！',
      effect: { castHpCostPct: 0.05, skillDmgPct: 0.45 },
    },
    {
      id: 'curse_no_dodge',
      name: '😈 破釜沉舟',
      tag: 'sword',
      engine: 'crit',
      rarity: 'epic',
      kind: 'curse',
      desc: '【心魔代价】无法闪避，但暴击率 +20%、暴击伤害 +38%！',
      effect: { disableDodge: 1, critRate: 0.2, critDmg: 0.38 },
    },
    {
      id: 'curse_solo',
      name: '😈 唯我独尊',
      tag: 'flame',
      engine: 'combo',
      rarity: 'epic',
      kind: 'curse',
      desc: '【心魔代价】无法召唤，但自身攻击 +30%、攻速 +16%！',
      effect: { disableSummons: 1, atkPct: 0.3, atkSpeedPct: 0.16 },
    },
  ];

  const TALENT_MAP = {};
  TALENTS.forEach((t) => (TALENT_MAP[t.id] = t));

  G.TALENTS = TALENTS;
  G.TALENT_MAP = TALENT_MAP;
})(typeof globalThis !== 'undefined' ? globalThis : window);
