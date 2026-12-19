(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  // Axis A: 6 Elements (Flavor & Status Effects — NO boring flat same-color 2/4 synergy!)
  const ELEMENTS = {
    sword: { id: 'sword', name: '剑', fullName: '剑道', icon: '⚔', color: '#d8e6f2', bg: 'rgba(180, 210, 235, 0.14)', status: '剑意' },
    flame: { id: 'flame', name: '火', fullName: '离火', icon: '🔥', color: '#ff9666', bg: 'rgba(255, 120, 70, 0.16)', status: '灼烧' },
    ice: { id: 'ice', name: '冰', fullName: '寒冰', icon: '❄', color: '#7ce3ff', bg: 'rgba(100, 215, 255, 0.15)', status: '寒霜' },
    thunder: { id: 'thunder', name: '雷', fullName: '天雷', icon: '⚡', color: '#b8a4ff', bg: 'rgba(160, 130, 255, 0.16)', status: '感电' },
    poison: { id: 'poison', name: '毒', fullName: '幽毒', icon: '☠', color: '#7be09b', bg: 'rgba(90, 200, 130, 0.15)', status: '剧毒' },
    blood: { id: 'blood', name: '血', fullName: '血煞', icon: '🩸', color: '#ff7b8a', bg: 'rgba(240, 85, 105, 0.16)', status: '重伤' },
  };

  // Axis B: 6 Core Engines (Playstyle Mechanics — the REAL build identity!)
  const ENGINES = {
    combo: {
      id: 'combo',
      name: '连击',
      icon: '💨',
      color: '#67b7ff',
      desc: '高频普攻与多段触发',
      tiers: [
        { count: 2, label: '疾影连环', desc: '攻速 +14%，每第 4 次普攻追加 1 段 70% 伤害' },
        { count: 4, label: '无影狂澜', desc: '普攻额外 +1 段（总伤系数 ×0.78），攻速 +12%' },
      ],
    },
    crit: {
      id: 'crit',
      name: '暴击',
      icon: '✦',
      color: '#ffd166',
      desc: '高暴伤与暴击衍生',
      tiers: [
        { count: 2, label: '破绽洞察', desc: '暴击率 +10%，暴击伤害 +25%' },
        { count: 4, label: '必杀之境', desc: '暴击率 +10%，暴击时额外造成目标 2% 当前生命伤害' },
      ],
    },
    cast: {
      id: 'cast',
      name: '施法',
      icon: '📖',
      color: '#be8cff',
      desc: '冷却缩减与法术连发',
      tiers: [
        { count: 2, label: '灵脉通畅', desc: '冷却缩减 +12%，技能伤害 +15%' },
        { count: 4, label: '言出法随', desc: '释放主动功法有 22% 概率立即【法术连发】' },
      ],
    },
    detonate: {
      id: 'detonate',
      name: '引爆',
      icon: '💥',
      color: '#ff9666',
      desc: '叠层产源与消耗爆发',
      tiers: [
        { count: 2, label: '蓄势待发', desc: '所有持续伤害 +25%，消耗/引爆类技能伤害 +25%' },
        { count: 4, label: '寂灭引燃', desc: '每次消耗/引爆异常或剑意时，回复 4% 气血并缩短所有技能 0.4s 冷却' },
      ],
    },
    shield: {
      id: 'shield',
      name: '护盾',
      icon: '🛡',
      color: '#f0c975',
      desc: '叠盾、反震与续航',
      tiers: [
        { count: 2, label: '玄甲护心', desc: '每战开局获得 14% 最大气血护盾，获得护盾量 +20%' },
        { count: 4, label: '不动如山', desc: '受击反伤自身防御×1.5，有护盾时全伤害 +18%' },
      ],
    },
    summon: {
      id: 'summon',
      name: '召唤',
      icon: '🗡',
      color: '#7ae5b2',
      desc: '悬浮飞剑与灵傀协同',
      tiers: [
        { count: 2, label: '御物有灵', desc: '召唤物伤害 +30%，召唤物攻速 +18%' },
        { count: 4, label: '万灵归心', desc: '召唤物数量上限 +2，每次召唤物攻击为你回复 0.8% 气血' },
      ],
    },
  };

  // 8 Cross-Element Duo Laws (Automatically unlocked when you carry both elements' sources >= 1 each AND total >= 3, OR via dedicated Duo card!)
  // Even better: automatically awaken once you have >= 2 pieces of each? No, >= 1 of each + >= 3 total of the pair feels awesome & encourages mixing without forcing 4+4!
  const DUO_LAWS = [
    {
      id: 'law_melt',
      name: '霜火骤变',
      pair: ['flame', 'ice'],
      icon: '🔥❄',
      color: '#ffb480',
      desc: '对同时拥有灼烧与寒霜的目标触发任一异常时，引发【融化】暴击（150% 攻击伤害并无视部分防御）。',
    },
    {
      id: 'law_overload',
      name: '雷火超载',
      pair: ['flame', 'thunder'],
      icon: '⚡🔥',
      color: '#ffc46b',
      desc: '灼烧与感电并存时触发【超载】爆炸（135% 攻击伤害，并对护盾造成 2.5 倍伤害）。',
    },
    {
      id: 'law_superconduct',
      name: '超导冻结',
      pair: ['ice', 'thunder'],
      icon: '❄⚡',
      color: '#9ee8ff',
      desc: '寒霜与感电并存时，感电易伤额外 +12%，且冻结所需寒霜层数从 8 降至 6。',
    },
    {
      id: 'law_toxic_burn',
      name: '毒爆燃瘴',
      pair: ['flame', 'poison'],
      icon: '🔥☠',
      color: '#a3f08d',
      desc: '引爆灼烧或剧毒结算时，若目标同时中毒与灼烧，额外造成 95% 攻击伤害并互相 +1 层。',
    },
    {
      id: 'law_venom_blade',
      name: '腐心飞剑',
      pair: ['sword', 'poison'],
      icon: '⚔☠',
      color: '#96e8b8',
      desc: '每有 1 层剑意，剧毒伤害 +10%；普攻或飞剑暴击必附 1 层剧毒。',
    },
    {
      id: 'law_blood_sword',
      name: '血煞剑尊',
      pair: ['sword', 'blood'],
      icon: '⚔🩸',
      color: '#ff8a98',
      desc: '你每损失 10% 气血，暴击率 +5%、攻速 +6%（低血量极致狂暴）。',
    },
    {
      id: 'law_frost_poison',
      name: '寒毒蚀骨',
      pair: ['ice', 'poison'],
      icon: '❄☠',
      color: '#7ef0d6',
      desc: '寒霜使目标剧毒持续时间延长，且剧毒额外降低目标 12% 攻击力。',
    },
    {
      id: 'law_thunder_blood',
      name: '劫雷嗜血',
      pair: ['thunder', 'blood'],
      icon: '⚡🩸',
      color: '#d996ff',
      desc: '释放主动功法或触发感电时，对重伤目标伤害 +25%，并获得 5% 生命偷取。',
    },
  ];

  // Rule-changing Origins (NOT locking you into a single element!)
  const ORIGINS = [
    {
      id: 'orig_omni',
      name: '五行杂灵根',
      icon: '☯',
      color: '#ebc168',
      flavor: '「世人笑我灵根驳杂，却不知万法归宗！」',
      bonusDesc: '每拥有 1 种不同属性的功法/法宝/天赋，全伤害 +10%（强烈鼓励混搭双系法则）。',
      starterTech: 'tech_qingyun_sword',
      stats: { omniElementDmg: 0.1 },
    },
    {
      id: 'orig_sword_bone',
      name: '剑骨天生',
      icon: '🗡',
      color: '#7ce3ff',
      flavor: '「胎中带剑，一念御空，群剑随行。」',
      bonusDesc: '天生自带 1 枚悬浮【本命飞剑】协同攻击，但初始最大气血 -6%。',
      starterTech: 'tech_qingyun_sword',
      stats: { maxHpPct: -0.06, baseSummonSwords: 1 },
    },
    {
      id: 'orig_lone_star',
      name: '天煞孤星',
      icon: '🩸',
      color: '#ff7b8a',
      flavor: '「不求龟甲护身，唯以杀伐续命！」',
      bonusDesc: '无法获得护盾，但本应获得的护盾量转化为等额临时伤害增幅，且天生吸血 +10%、攻击 +12%。',
      starterTech: 'tech_blood_slash',
      stats: { noShieldToPower: 1, lifesteal: 0.1, atkPct: 0.12 },
    },
    {
      id: 'orig_alchemist',
      name: '炼丹奇才',
      icon: '🏺',
      color: '#6bd49b',
      flavor: '「资质不够，丹药与机缘来凑！」',
      bonusDesc: '开局自带 4 次【悟道刷新】，灵泉/灵丹回复 +45%，每击杀 1 敌回复 5% 气血，炼化修为 +50%。',
      starterTech: 'tech_lihuo_palm',
      stats: { healBonusPct: 0.45, healOnKillPct: 0.05, salvageQiPct: 0.5 },
      startRerolls: 4,
    },
    {
      id: 'orig_frost_mind',
      name: '太上忘情体',
      icon: '❄',
      color: '#be8cff',
      flavor: '「心如止水，施法如流，冰封千里。」',
      bonusDesc: '冷却缩减 +14%，每场战斗开局获得 12% 护盾，但初始普攻攻速 -10%。',
      starterTech: 'tech_frost_finger',
      stats: { cdr: 0.14, startShieldPct: 0.12, atkSpeedPct: -0.1 },
    },
  ];

  // Enemy Traits (Counter mechanics so blind single-stat stacking gets checked!)
  const ENEMY_TRAITS = {
    iron: { id: 'iron', name: '铁甲', icon: '🛡', color: '#a8b5c2', desc: '防御极高，畏惧剧毒破甲、灼烧与高爆发。', counter: ['poison', 'flame', 'detonate'] },
    ward: { id: 'ward', name: '灵盾', icon: '🔮', color: '#78d5f5', desc: '周期性获得护盾，畏惧破盾技与雷火超载。', counter: ['thunder', 'detonate', 'sword'] },
    thorns: { id: 'thorns', name: '荆棘', icon: '🌵', color: '#f0c975', desc: '受击时按次数反伤，畏惧护盾、吸血与持续伤害。', counter: ['shield', 'blood', 'poison', 'flame'] },
    swift: { id: 'swift', name: '迅捷', icon: '💨', color: '#7ce3ff', desc: '高闪避与攻速，畏惧寒霜减速、技能与多段连击。', counter: ['ice', 'cast', 'combo'] },
    regen: { id: 'regen', name: '再生', icon: '💚', color: '#6bd49b', desc: '每秒缓慢回血，畏惧重伤与高爆发压死。', counter: ['blood', 'crit', 'detonate'] },
  };

  // Backward-compatible aliases
  G.ELEMENTS = ELEMENTS;
  G.ELEMENT_LIST = Object.values(ELEMENTS);
  G.TAGS = ELEMENTS;
  G.TAG_LIST = G.ELEMENT_LIST;
  G.ENGINES = ENGINES;
  G.ENGINE_LIST = Object.values(ENGINES);
  G.DUO_LAWS = DUO_LAWS;
  G.DUO_LAW_MAP = {};
  DUO_LAWS.forEach((l) => (G.DUO_LAW_MAP[l.id] = l));
  G.ORIGINS = ORIGINS;
  G.SPIRIT_ROOTS = ORIGINS;
  G.ENEMY_TRAITS = ENEMY_TRAITS;
})(typeof globalThis !== 'undefined' ? globalThis : window);
