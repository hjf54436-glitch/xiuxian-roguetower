(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  // Zero-popup instant pickups (subtle flavor boosts so player doesn't snowball for free)
  const ROAD_PICKUPS = [
    { id: 'pk_atk', icon: '⚔', name: '锋锐灵粹', text: '攻击 +2%', color: '#f0c975', effect: { atkPct: 0.02 } },
    { id: 'pk_spd', icon: '💨', name: '疾风灵粹', text: '攻速 +3%', color: '#67b7ff', effect: { atkSpeedPct: 0.03 } },
    { id: 'pk_hp', icon: '❤', name: '气血灵粹', text: '最大气血 +4%', color: '#6bd49b', effect: { maxHpPct: 0.04 } },
    { id: 'pk_crit', icon: '✦', name: '破军灵粹', text: '暴击率 +2%', color: '#ffd166', effect: { critRate: 0.02 } },
    { id: 'pk_cdr', icon: '⚡', name: '灵脉微尘', text: '冷却缩减 +2%', color: '#be8cff', effect: { cdr: 0.02 } },
    { id: 'pk_sum', icon: '🗡', name: '御灵微光', text: '召唤伤害 +5%', color: '#7ae5b2', effect: { summonDmgPct: 0.05 } },
    { id: 'pk_qi', icon: '🌟', name: '聚灵露珠', text: '修为小进', color: '#7ae5b2', action: { qiMult: 0.6 } },
    { id: 'pk_heal', icon: '💧', name: '清心甘露', text: '回复 10% 气血', color: '#6bd49b', action: { healPct: 0.1 } },
    { id: 'pk_reroll', icon: '🎲', name: '天机残签', text: '悟道刷新 +1', color: '#67b7ff', action: { rerolls: 1 } },
  ];

  // Tighter, meaningful multiplier / risk-reward boons
  const RISK_BOONS = [
    {
      id: 'boon_berserk',
      name: '燃血狂怒',
      icon: '⚔',
      rarity: 'epic',
      headline: '攻击 +16% / 气血 -15%',
      desc: '高风险输出增幅，适合护盾流或高爆发流。',
      effect: { atkPct: 0.16, maxHpPct: -0.15 },
      isRisk: true,
    },
    {
      id: 'boon_gale',
      name: '御风破妄',
      icon: '💨',
      rarity: 'rare',
      headline: '攻速 +15% / 防御 -22%',
      desc: '加速连击与特效触发，但更怕群怪集火与荆棘。',
      effect: { atkSpeedPct: 0.15, defPct: -0.22 },
      isRisk: true,
    },
    {
      id: 'boon_blood_gear',
      name: '血祭铸宝',
      icon: '🩸',
      rarity: 'epic',
      headline: '扣 30% 血换高品法宝',
      desc: '消耗当前 30% 气血，立刻获得 1 件地品/天品法宝！',
      action: { hpCostPct: 0.3, grantGear: { minRarity: 'epic' } },
      isRisk: true,
    },
    {
      id: 'boon_power_surge',
      name: '战意灌顶',
      icon: '🔥',
      rarity: 'rare',
      headline: '全伤害 +8% · 暴击 +3%',
      desc: '稳健的泛用战力增幅，无副作用。',
      effect: { allDmgPct: 0.08, critRate: 0.03 },
      isRisk: false,
    },
    {
      id: 'boon_enlighten',
      name: '顿悟灵光',
      icon: '📖',
      rarity: 'epic',
      headline: '随机功法 +1 级 · 刷新 +1',
      desc: '立刻提升 1 门未满级功法并获赠 +1 次【悟道刷新】。',
      action: { upgradeRandomTech: 1, rerolls: 1 },
      isRisk: false,
    },
    {
      id: 'boon_summon_slot',
      name: '万剑灵匣',
      icon: '🗡',
      rarity: 'epic',
      headline: '召唤上限 +1 · +1 飞剑',
      desc: '额外唤出 1 枚永久悬浮飞剑协同攻击！',
      effect: { maxSummonsBonus: 1, baseSummonSwords: 1 },
      isRisk: false,
    },
    {
      id: 'boon_crit_star',
      name: '破军星辉',
      icon: '✦',
      rarity: 'rare',
      headline: '暴击 +7% · 暴伤 +16%',
      desc: '拉高暴击收益。',
      effect: { critRate: 0.07, critDmg: 0.16 },
      isRisk: false,
    },
    {
      id: 'boon_cdr_star',
      name: '太虚道韵',
      icon: '⚡',
      rarity: 'rare',
      headline: '冷却缩减 +7% · 技伤 +11%',
      desc: '主动功法释放更频繁，伤害更高。',
      effect: { cdr: 0.07, skillDmgPct: 0.11 },
      isRisk: false,
    },
    {
      id: 'boon_detonate',
      name: '灾厄共鸣',
      icon: '💥',
      rarity: 'rare',
      headline: '异常与引爆伤害 +18%',
      desc: '灼烧、剧毒与所有消耗/引爆技能伤害提升。',
      effect: { burnDmgPct: 0.18, poisonDmgPct: 0.18, detonateDmgPct: 0.18 },
      isRisk: false,
    },
    {
      id: 'boon_aegis',
      name: '玄武重盾',
      icon: '🛡',
      rarity: 'rare',
      headline: '气血 +11% · 开局盾 +10%',
      desc: '提升群战生存能力，附带 +2% 生命偷取。',
      effect: { maxHpPct: 0.11, startShieldPct: 0.1, lifesteal: 0.02 },
      isRisk: false,
    },
    {
      id: 'boon_qi_surge',
      name: '聚灵阵眼',
      icon: '🌟',
      rarity: 'rare',
      headline: '大量修为 · 加速破境',
      desc: '立刻吸纳大量灵气，提前渡劫打破境界压制！',
      action: { qiMult: 1.45 },
      isRisk: false,
    },
  ];

  const NODE_META = {
    mob: { icon: '🐺', label: '妖兽', color: '#c9d1d9' },
    elite: { icon: '🔥', label: '精英', color: '#f5a65b' },
    boss: { icon: '👹', label: '镇塔王', color: '#e86868' },
    pickup: { icon: '🔮', label: '灵粹', color: '#7ae5b2' },
    buff: { icon: '✨', label: '赐福', color: '#ebc168' },
    pavilion: { icon: '🏛', label: '四象阁', color: '#be8cff' },
    chest: { icon: '🎁', label: '宝箱', color: '#67b7ff' },
    spring: { icon: '💧', label: '灵泉', color: '#6bd49b' },
    rest: { icon: '💧', label: '灵泉调息', color: '#6bd49b' },
    forge: { icon: '🔨', label: '炼器', color: '#ff9666' },
  };

  G.ROAD_PICKUPS = ROAD_PICKUPS;
  G.RISK_BOONS = RISK_BOONS;
  G.NODE_META = NODE_META;
})(typeof globalThis !== 'undefined' ? globalThis : window);
