(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  const SUB_STAGES = ['初期', '中期', '后期', '圆满'];

  const REALMS = [
    {
      index: 0,
      id: 'qi_condensation',
      name: '炼气期',
      shortName: '炼气',
      color: '#a8d5ba',
      qiRequired: 280,
      baseHp: 140,
      baseAtk: 14,
      baseDef: 3,
      techSlots: 3,
      maxSummons: 3,
      natalUnlocked: false,
      unlockNote: '初入仙途，可修习 3 门功法，最多驾驭 3 个召唤物。',
      breakthroughChoices: [],
    },
    {
      index: 1,
      id: 'foundation',
      name: '筑基期',
      shortName: '筑基',
      color: '#6ec5e9',
      qiRequired: 960,
      baseHp: 300,
      baseAtk: 28,
      baseDef: 7,
      techSlots: 4,
      maxSummons: 4,
      natalUnlocked: true,
      unlockNote: '解锁【本命法宝】槽位，功法槽 +1，召唤上限 +1，凝练【大道筑基】！',
      tribulation: {
        name: '三九小天劫 · 心魔幻影',
        hpMult: 1.0,
        atkMult: 1.0,
        desc: '引天地灵气铸就道基，斩破凡尘心魔。',
      },
      breakthroughChoices: [
        {
          id: 'dao_combo_base',
          name: '疾影道基',
          tag: 'sword',
          engine: 'combo',
          rarity: 'epic',
          desc: '攻速 +18%，暴击 +10%，每战开局获得 3 层剑意。',
          effect: { atkSpeedPct: 0.18, critRate: 0.1, startSwordIntent: 3 },
        },
        {
          id: 'dao_detonate_base',
          name: '焚冰道基',
          tag: 'flame',
          engine: 'detonate',
          rarity: 'epic',
          desc: '所有异常伤害 +35%，消耗/引爆伤害 +30%。',
          effect: { burnDmgPct: 0.35, poisonDmgPct: 0.35, detonateDmgPct: 0.3 },
        },
        {
          id: 'dao_cast_base',
          name: '太虚道基',
          tag: 'thunder',
          engine: 'cast',
          rarity: 'epic',
          desc: '冷却缩减 +16%，技能伤害 +24%。',
          effect: { cdr: 0.16, skillDmgPct: 0.24 },
        },
        {
          id: 'dao_summon_base',
          name: '御灵道基',
          tag: 'ice',
          engine: 'summon',
          rarity: 'epic',
          desc: '召唤物上限 +1，召唤物伤害 +35%，额外获赠 1 枚悬浮飞剑。',
          effect: { maxSummonsBonus: 1, summonDmgPct: 0.35, baseSummonSwords: 1 },
        },
        {
          id: 'dao_blood_base',
          name: '玄黄道基',
          tag: 'blood',
          engine: 'shield',
          rarity: 'epic',
          desc: '最大气血 +32%，每战开局护盾 +18%，每击败 1 敌回复 8% 气血。',
          effect: { maxHpPct: 0.32, startShieldPct: 0.18, healOnKillPct: 0.08 },
        },
      ],
    },
    {
      index: 2,
      id: 'golden_core',
      name: '金丹期',
      shortName: '金丹',
      color: '#f2c14e',
      qiRequired: 2800,
      baseHp: 620,
      baseAtk: 56,
      baseDef: 14,
      techSlots: 5,
      maxSummons: 5,
      natalUnlocked: true,
      unlockNote: '凝结金丹！功法槽 +1，召唤上限 +1，将根据构筑深度评定【金丹成色】！',
      tribulation: {
        name: '六九玄雷劫 · 劫云化身',
        hpMult: 1.05,
        atkMult: 1.05,
        desc: '丹成九转，天雷洗礼，非大毅力者不可渡。',
      },
      breakthroughChoices: [
        {
          id: 'core_sword',
          name: '九转青莲剑丹',
          tag: 'sword',
          engine: 'crit',
          rarity: 'legendary',
          desc: '暴击时必追加 1 道飞剑（70% 攻击伤害并 +1 层剑意）。',
          effect: { critSpawnSword: 0.7, critSwordIntentChance: 0.6 },
        },
        {
          id: 'core_flame',
          name: '霜火太极炎丹',
          tag: 'flame',
          engine: 'detonate',
          rarity: 'legendary',
          desc: '每施加 5 层灼烧或寒霜，自动引爆一次（140% 攻击伤害）。',
          effect: { burnAutoDetonate: 5, detonateDmgPct: 0.35 },
        },
        {
          id: 'core_thunder',
          name: '太乙紫霄雷丹',
          tag: 'thunder',
          engine: 'cast',
          rarity: 'legendary',
          desc: '释放任意主动功法时，额外劈落 1 道连锁天雷（100% 攻击并挂感电）。',
          effect: { castThunderBonus: 1.0, cdr: 0.1 },
        },
        {
          id: 'core_summon',
          name: '万灵御魂金丹',
          tag: 'poison',
          engine: 'summon',
          rarity: 'legendary',
          desc: '召唤物攻速 +35%，且所有召唤物均可触发暴击！',
          effect: { summonSpeedPct: 0.35, summonCanCrit: 1 },
        },
        {
          id: 'core_blood',
          name: '不灭血煞龙丹',
          tag: 'blood',
          engine: 'shield',
          rarity: 'legendary',
          desc: '每秒回复 2% 气血，有护盾时攻击 +28%（无盾时吸血 +10%）。',
          effect: { regenPct: 0.02, shieldAtkPct: 0.28 },
        },
      ],
    },
    {
      index: 3,
      id: 'nascent_soul',
      name: '元婴期',
      shortName: '元婴',
      color: '#c996ff',
      qiRequired: 7800,
      baseHp: 1280,
      baseAtk: 112,
      baseDef: 26,
      techSlots: 5,
      maxSummons: 6,
      natalUnlocked: true,
      unlockNote: '碎丹成婴！【元婴法相】每 5 秒共鸣一次，召唤上限 +1！',
      tribulation: {
        name: '九九寂灭劫 · 域外天魔',
        hpMult: 1.1,
        atkMult: 1.1,
        desc: '碎丹化婴之刻，天魔觊觎灵台。',
      },
      breakthroughChoices: [
        {
          id: 'soul_echo',
          name: '剑仙元婴 · 万剑回响',
          tag: 'sword',
          engine: 'summon',
          rarity: 'legendary',
          desc: '每 5 秒唤出 3 道元婴飞剑（各 110% 攻击，吃暴击与剑意）。',
          effect: { nascentMode: 'sword_rain' },
        },
        {
          id: 'soul_calamity',
          name: '灾劫元婴 · 四象劫池',
          tag: 'flame',
          engine: 'detonate',
          rarity: 'legendary',
          desc: '每 5 秒施加 3 层灼烧、3 层寒霜、2 层感电与 2 层剧毒。',
          effect: { nascentMode: 'calamity' },
        },
        {
          id: 'soul_guard',
          name: '圣佛元婴 · 金莲庇护',
          tag: 'blood',
          engine: 'shield',
          rarity: 'legendary',
          desc: '每 5 秒回复 10% 气血并获得 22% 最大气血护盾，震伤敌人 180% 防御。',
          effect: { nascentMode: 'lotus' },
        },
      ],
    },
    {
      index: 4,
      id: 'soul_formation',
      name: '化神期',
      shortName: '化神',
      color: '#ff8a8a',
      qiRequired: 20000,
      baseHp: 2600,
      baseAtk: 220,
      baseDef: 48,
      techSlots: 6,
      maxSummons: 7,
      natalUnlocked: true,
      unlockNote: '元神出窍，功法槽 +1，展开【神识领域】！',
      tribulation: {
        name: '太古问道劫 · 古仙残魂',
        hpMult: 1.15,
        atkMult: 1.15,
        desc: '以一缕古仙意志试炼你的大道真意。',
      },
      breakthroughChoices: [
        {
          id: 'domain_slaughter',
          name: '杀伐剑域',
          tag: 'sword',
          engine: 'crit',
          rarity: 'legendary',
          desc: '全伤害 +38%，攻速 +22%，剑意上限 +8。',
          effect: { allDmgPct: 0.38, atkSpeedPct: 0.22, swordIntentCap: 8 },
        },
        {
          id: 'domain_annihilation',
          name: '寂灭法则域',
          tag: 'thunder',
          engine: 'cast',
          rarity: 'legendary',
          desc: '所有技能与异常伤害 +50%，冷却缩减 +14%。',
          effect: { skillDmgPct: 0.5, burnDmgPct: 0.5, poisonDmgPct: 0.5, cdr: 0.14 },
        },
        {
          id: 'domain_immortal',
          name: '长生万灵域',
          tag: 'ice',
          engine: 'summon',
          rarity: 'legendary',
          desc: '最大气血 +45%，减伤 +16%，召唤物伤害 +55%。',
          effect: { maxHpPct: 0.45, dmgReduce: 0.16, summonDmgPct: 0.55 },
        },
      ],
    },
    {
      index: 5,
      id: 'mahayana',
      name: '大乘期',
      shortName: '大乘',
      color: '#ffe8a3',
      qiRequired: 999999,
      baseHp: 5200,
      baseAtk: 440,
      baseDef: 90,
      techSlots: 6,
      maxSummons: 8,
      natalUnlocked: true,
      unlockNote: '已登凡界之巅！全属性跃升，向无尽仙塔冲锋！',
      tribulation: {
        name: '飞升灭世劫 · 天道执法者',
        hpMult: 1.25,
        atkMult: 1.2,
        desc: '踏破此劫，俯瞰凡尘万古。',
      },
      breakthroughChoices: [
        {
          id: 'ascend_omni',
          name: '混元大罗道果',
          tag: 'sword',
          engine: 'crit',
          rarity: 'legendary',
          desc: '全伤害 +45%，最大气血 +45%，暴击 +18%，冷却缩减 +14%。',
          effect: { allDmgPct: 0.45, maxHpPct: 0.45, critRate: 0.18, cdr: 0.14 },
        },
      ],
    },
  ];

  // Golden Core grading based on build depth & diversity (rewards true combo building!)
  function evaluateGoldenCore(stats, overflowBonus, tribFails) {
    let score = 0;
    const distinctEls = Object.values(stats.elementCounts).filter((c) => c > 0).length;
    const activeEng = Object.values(stats.engineTiers).filter((t) => t > 0).length;
    const highEng = Object.values(stats.engineTiers).filter((t) => t >= 2).length;
    score += Math.min(25, distinctEls * 6);
    score += activeEng * 12 + highEng * 15;
    score += stats.activeLaws.length * 18;
    score += Math.round((overflowBonus || 0) * 20);
    score -= (tribFails || 0) * 15;

    if (score >= 78) return { name: '九转无瑕金丹', color: '#ffe07d', bonus: { allDmgPct: 0.28, maxHpPct: 0.28, critRate: 0.1 } };
    if (score >= 58) return { name: '一品龙虎金丹', color: '#f2c14e', bonus: { allDmgPct: 0.2, maxHpPct: 0.2, critRate: 0.06 } };
    if (score >= 38) return { name: '上品无垢金丹', color: '#c48aff', bonus: { allDmgPct: 0.13, maxHpPct: 0.13 } };
    if (score >= 22) return { name: '中品玄元金丹', color: '#6ec5e9', bonus: { allDmgPct: 0.07, maxHpPct: 0.07 } };
    return { name: '下品瑕斑金丹', color: '#a8b5c2', bonus: { allDmgPct: 0.02, maxHpPct: 0.02 } };
  }

  const SUPPRESSION = {
    perRealmDmgBonus: 0.16,
    perRealmDmgTakenReduce: 0.12,
    perRealmDmgPenalty: 0.16,
    perRealmDmgTakenIncrease: 0.16,
    maxGap: 3,
  };

  function getSubStage(realmIndex, qi) {
    const realm = REALMS[realmIndex];
    if (!realm || realmIndex >= REALMS.length - 1) return '圆满';
    const ratio = qi / realm.qiRequired;
    if (ratio >= 1) return SUB_STAGES[3];
    if (ratio >= 0.66) return SUB_STAGES[2];
    if (ratio >= 0.33) return SUB_STAGES[1];
    return SUB_STAGES[0];
  }

  function getSuppression(attackerRealm, defenderRealm) {
    const gap = Math.max(-SUPPRESSION.maxGap, Math.min(SUPPRESSION.maxGap, attackerRealm - defenderRealm));
    if (gap > 0) {
      return {
        gap,
        dmgMult: 1 + gap * SUPPRESSION.perRealmDmgBonus,
        takenMult: Math.max(0.5, 1 - gap * SUPPRESSION.perRealmDmgTakenReduce),
        label: `压制 +${Math.round(gap * SUPPRESSION.perRealmDmgBonus * 100)}%`,
        type: 'advantage',
      };
    }
    if (gap < 0) {
      const abs = -gap;
      return {
        gap,
        dmgMult: Math.max(0.45, 1 - abs * SUPPRESSION.perRealmDmgPenalty),
        takenMult: 1 + abs * SUPPRESSION.perRealmDmgTakenIncrease,
        label: `受压 -${Math.round(abs * SUPPRESSION.perRealmDmgPenalty * 100)}%`,
        type: 'disadvantage',
      };
    }
    return { gap: 0, dmgMult: 1, takenMult: 1, label: '同境', type: 'neutral' };
  }

  G.REALMS = REALMS;
  G.SUB_STAGES = SUB_STAGES;
  G.evaluateGoldenCore = evaluateGoldenCore;
  G.getSubStage = getSubStage;
  G.getSuppression = getSuppression;
})(typeof globalThis !== 'undefined' ? globalThis : window);
