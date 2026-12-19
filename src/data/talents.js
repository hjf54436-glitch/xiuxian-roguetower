(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  // 2D Talents: tag (Element) x engine (Playstyle), plus Cursed/Rule-changing Heart-Demon cards!
  const TALENTS = [
    // === COMBO ENGINE ===
    { id: 'tal_swift', name: '拔剑如风', tag: 'sword', engine: 'combo', rarity: 'uncommon', desc: '攻速 +18%，更容易触发普攻特效与连击引擎。', effect: { atkSpeedPct: 0.18 } },
    { id: 'tal_double_strike', name: '分光化影', tag: 'sword', engine: 'combo', rarity: 'epic', kind: 'trigger', desc: '普攻额外 +1 段斩击，但普攻单段伤害调整为 72%（大幅放大附伤与叠层）。', effect: { extraBasicHits: 1, basicDmgMult: -0.28 } },
    { id: 'tal_ember_touch', name: '余烬缠身', tag: 'flame', engine: 'combo', rarity: 'rare', kind: 'trigger', provides: 'burn', desc: '每次普攻有 38% 概率附加 1 层【灼烧】。', effect: { hitBurnChance: 0.38 } },
    { id: 'tal_frost_touch', name: '寒锋淬刃', tag: 'ice', engine: 'combo', rarity: 'rare', kind: 'trigger', provides: 'frost', desc: '每次普攻有 35% 概率附加 1 层【寒霜】。', effect: { hitFrostChance: 0.35 } },
    { id: 'tal_venom_touch', name: '见血封喉', tag: 'poison', engine: 'combo', rarity: 'rare', kind: 'trigger', provides: 'poison', desc: '剧毒伤害 +30%，每次普攻有 35% 概率附加 1 层【剧毒】。', effect: { poisonDmgPct: 0.3, hitPoisonChance: 0.35 } },
    { id: 'tal_shock_touch', name: '雷劫加身', tag: 'thunder', engine: 'combo', rarity: 'rare', kind: 'trigger', provides: 'shock', desc: '对感电目标暴击率 +16%，普攻有 24% 概率附加【感电】。', effect: { shockCritBonus: 0.16, hitShockChance: 0.24 } },

    // === CRIT ENGINE ===
    { id: 'tal_keen', name: '锋芒毕露', tag: 'sword', engine: 'crit', rarity: 'uncommon', desc: '暴击率 +11%，暴击伤害 +26%。', effect: { critRate: 0.11, critDmg: 0.26 } },
    { id: 'tal_crit_sword', name: '暴击御剑', tag: 'sword', engine: 'crit', rarity: 'epic', kind: 'trigger', desc: '每次暴击时，自动唤出 1 道飞剑追击（60% 攻击伤害，吃剑意）。', effect: { critSpawnSword: 0.6 } },
    { id: 'tal_crit_thunder', name: '剑引九霄', tag: 'thunder', engine: 'crit', rarity: 'epic', kind: 'trigger', provides: 'shock', desc: '每次暴击有 55% 概率劈落一道天雷（78% 攻击伤害并挂 1 层感电）。', effect: { critSpawnThunder: 0.78 } },
    { id: 'tal_crit_intent', name: '剑意通明', tag: 'sword', engine: 'crit', rarity: 'rare', kind: 'trigger', provides: 'intent', desc: '每战开局 +2 层剑意；暴击时有 55% 概率 +1 层剑意。', effect: { startSwordIntent: 2, critSwordIntentChance: 0.55 } },
    { id: 'tal_blood_crit', name: '嗜血斩杀', tag: 'blood', engine: 'crit', rarity: 'rare', desc: '对生命低于 40% 的敌人暴击率 +20%、伤害 +25%。', effect: { executeBonus: 0.25, executeCrit: 0.2 } },

    // === CAST ENGINE ===
    { id: 'tal_static', name: '蓄电灵脉', tag: 'thunder', engine: 'cast', rarity: 'uncommon', desc: '冷却缩减 +12%，技能伤害 +16%。', effect: { cdr: 0.12, skillDmgPct: 0.16 } },
    { id: 'tal_double_cast', name: '一念双法', tag: 'thunder', engine: 'cast', rarity: 'legendary', kind: 'trigger', desc: '释放任意主动功法时，有 28% 概率立即【法术连发】一次！', effect: { doubleCastChance: 0.28 } },
    { id: 'tal_cast_shield', name: '天雷淬体', tag: 'ice', engine: 'cast', rarity: 'epic', kind: 'trigger', provides: 'shield', desc: '每释放 1 次主动功法，获得 10% 最大气血护盾并回复 3% 气血。', effect: { castShieldPct: 0.1, castHealPct: 0.03 } },
    { id: 'tal_cast_spark', name: '余韵激荡', tag: 'flame', engine: 'cast', rarity: 'rare', kind: 'trigger', desc: '释放主动功法时，给敌人附加 1 层灼烧与 1 层寒霜。', effect: { castApplyFlameFrost: 1 } },

    // === DETONATE ENGINE (Generator -> Spender Payoffs!) ===
    { id: 'tal_oil_fire', name: '火上浇油', tag: 'flame', engine: 'detonate', rarity: 'uncommon', desc: '灼烧伤害 +38%，引爆伤害 +18%。', effect: { burnDmgPct: 0.38, detonateDmgPct: 0.18 } },
    { id: 'tal_corrode', name: '蚀甲消融', tag: 'poison', engine: 'detonate', rarity: 'rare', kind: 'trigger', desc: '剧毒每层降低目标 6% 防御（上限 50%，强力克制铁甲怪）。', effect: { poisonShredPerStack: 0.06 } },
    { id: 'tal_intent_reflow', name: '剑意回流', tag: 'sword', engine: 'detonate', rarity: 'epic', kind: 'trigger', consumes: 'intent', desc: '【收益】每消耗 1 层剑意，回复 2.5% 气血并缩短所有技能 0.2s 冷却！', effect: { intentSpendHeal: 0.025, intentSpendCdr: 0.2 } },
    { id: 'tal_shatter_wave', name: '碎冰震荡', tag: 'ice', engine: 'detonate', rarity: 'epic', kind: 'trigger', consumes: 'frost', desc: '【收益】每次碎冰或冻结敌人时，获得 12% 护盾并延长敌人 0.5s 攻击间隔！', effect: { shatterShieldPct: 0.12 } },
    { id: 'tal_plague_bloom', name: '万毒滋生', tag: 'poison', engine: 'detonate', rarity: 'epic', kind: 'trigger', desc: '剧毒每次结算时，有 40% 概率自我增殖 1 层。', effect: { poisonSpreadChance: 0.4 } },

    // === SHIELD ENGINE ===
    { id: 'tal_vitality', name: '气血如龙', tag: 'blood', engine: 'shield', rarity: 'uncommon', desc: '最大气血 +22%，每秒回复 1.2% 气血。', effect: { maxHpPct: 0.22, regenPct: 0.012 } },
    { id: 'tal_vampiric', name: '嗜血战意', tag: 'blood', engine: 'shield', rarity: 'rare', desc: '生命偷取 +9%，攻击 +8%（克制荆棘怪）。', effect: { lifesteal: 0.09, atkPct: 0.08 } },
    { id: 'tal_shield_blast', name: '罡气震爆', tag: 'thunder', engine: 'shield', rarity: 'epic', kind: 'trigger', consumes: 'shield', desc: '【收益】每次获得护盾时，对敌人造成护盾值 55% 的震爆伤害！', effect: { shieldBlastPct: 0.55 } },
    { id: 'tal_flame_aegis', name: '熔岩护体', tag: 'flame', engine: 'shield', rarity: 'rare', kind: 'trigger', provides: 'burn', desc: '受击时给敌人施加 2 层灼烧；有护盾时灼烧伤害 +40%。', effect: { hitBackBurn: 2, shieldBurnPct: 0.4 } },
    { id: 'tal_bastion', name: '不动明王', tag: 'ice', engine: 'shield', rarity: 'rare', desc: '防御 +6，减伤 +9%，每战开局护盾 +14%。', effect: { def: 6, dmgReduce: 0.09, startShieldPct: 0.14 } },

    // === SUMMON ENGINE ===
    { id: 'tal_extra_sword', name: '心剑分神', tag: 'sword', engine: 'summon', rarity: 'rare', provides: 'summon', desc: '【召唤】额外常驻 1 枚悬浮【青锋飞剑】，召唤伤害 +15%。', effect: { baseSummonSwords: 1, summonDmgPct: 0.15 } },
    { id: 'tal_summon_frenzy', name: '万灵狂潮', tag: 'thunder', engine: 'summon', rarity: 'epic', kind: 'trigger', desc: '召唤物攻速 +35%，召唤物伤害 +25%。', effect: { summonSpeedPct: 0.35, summonDmgPct: 0.25 } },
    { id: 'tal_summon_venom', name: '淬毒灵器', tag: 'poison', engine: 'summon', rarity: 'rare', kind: 'trigger', desc: '所有召唤物攻击时有 40% 概率附加 1 层【剧毒】与【重伤】。', effect: { summonApplyPoison: 0.4 } },
    { id: 'tal_summon_crit', name: '人器合一', tag: 'sword', engine: 'summon', rarity: 'epic', kind: 'trigger', desc: '所有召唤物均可继承你的暴击率与暴击伤害！', effect: { summonCanCrit: 1 } },
    { id: 'tal_summon_cap', name: '千机御灵', tag: 'ice', engine: 'summon', rarity: 'rare', desc: '召唤物上限 +2，每有 1 个召唤物为你提供 +4% 减伤。', effect: { maxSummonsBonus: 2, summonDmgReducePer: 0.04 } },

    // === HEART-DEMON / CURSED RULE-CHANGERS (心魔代价卡!) ===
    {
      id: 'curse_two_arts',
      name: '😈 二法归一',
      tag: 'thunder',
      engine: 'cast',
      rarity: 'legendary',
      kind: 'curse',
      desc: '【心魔代价】最多只能装备 2 门功法，但冷却缩减 +40%、技能伤害 +45%！（已多出的功法仍保留，但无法再学新功法）',
      effect: { techSlotCap: 2, cdr: 0.4, skillDmgPct: 0.45 },
    },
    {
      id: 'curse_blood_cast',
      name: '😈 燃命施法',
      tag: 'blood',
      engine: 'cast',
      rarity: 'epic',
      kind: 'curse',
      desc: '【心魔代价】每次释放主动功法扣除 4% 当前气血，但所有技能伤害 +58%！',
      effect: { castHpCostPct: 0.04, skillDmgPct: 0.58 },
    },
    {
      id: 'curse_no_dodge',
      name: '😈 破釜沉舟',
      tag: 'sword',
      engine: 'crit',
      rarity: 'epic',
      kind: 'curse',
      desc: '【心魔代价】无法闪避（闪避率归零），但暴击率 +26%、暴击伤害 +50%！',
      effect: { disableDodge: 1, critRate: 0.26, critDmg: 0.5 },
    },
    {
      id: 'curse_solo',
      name: '😈 唯我独尊',
      tag: 'flame',
      engine: 'combo',
      rarity: 'epic',
      kind: 'curse',
      desc: '【心魔代价】召唤物上限归零（无法召唤），但自身攻击 +42%、攻速 +20%！',
      effect: { disableSummons: 1, atkPct: 0.42, atkSpeedPct: 0.2 },
    },
  ];

  const TALENT_MAP = {};
  TALENTS.forEach((t) => (TALENT_MAP[t.id] = t));

  G.TALENTS = TALENTS;
  G.TALENT_MAP = TALENT_MAP;
})(typeof globalThis !== 'undefined' ? globalThis : window);
