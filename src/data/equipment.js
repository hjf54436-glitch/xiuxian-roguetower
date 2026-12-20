(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  const RARITIES = {
    common: { id: 'common', name: '凡品', color: '#b4bcc4', mult: 1.0, affixes: 0, qiValue: 18, weight: 40 },
    uncommon: { id: 'uncommon', name: '灵品', color: '#6ad991', mult: 1.28, affixes: 1, qiValue: 32, weight: 32 },
    rare: { id: 'rare', name: '玄品', color: '#5cb3ff', mult: 1.62, affixes: 1, qiValue: 58, weight: 18 },
    epic: { id: 'epic', name: '地品', color: '#c48aff', mult: 2.08, affixes: 2, qiValue: 98, weight: 8 },
    legendary: { id: 'legendary', name: '天品', color: '#f5c451', mult: 2.7, affixes: 2, qiValue: 170, weight: 2 },
  };
  const RARITY_ORDER = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

  const SLOTS = {
    weapon: { id: 'weapon', name: '法器', icon: '🗡' },
    armor: { id: 'armor', name: '道袍', icon: '🥋' },
    accessory: { id: 'accessory', name: '玉佩', icon: '📿' },
    natal: { id: 'natal', name: '本命法宝', icon: '🔮' },
  };

  const PREFIXES = {
    sword: ['青锋', '流云', '太阿', '霜刃', '紫电', '无双'],
    flame: ['赤炎', '离火', '焚天', '朱雀', '熔金', '炽阳'],
    ice: ['玄冰', '太阴', '凝霜', '寒月', '碎雪', '冰魄'],
    thunder: ['紫霄', '惊雷', '玄霆', '奔雷', '九霄', '雷鸣'],
    poison: ['幽冥', '碧落', '玄蛇', '腐骨', '万毒', '寒瘴'],
    blood: ['血煞', '修罗', '赤血', '猩红', '饮血', '魔骨'],
  };

  const NOUNS = {
    weapon: ['剑', '灵刃', '长枪', '飞刀', '玉尺', '拂尘'],
    armor: ['道袍', '法衣', '玄甲', '战袍', '霓裳', '金缕衣'],
    accessory: ['玉佩', '灵符', '手串', '护心镜', '道印', '灵珠'],
  };

  const AFFIX_POOL = [
    { key: 'critRate', label: '暴击率', min: 0.03, max: 0.06, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'critDmg', label: '暴击伤害', min: 0.08, max: 0.18, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'atkSpeedPct', label: '攻速', min: 0.04, max: 0.09, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'cdr', label: '冷却缩减', min: 0.03, max: 0.08, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'lifesteal', label: '生命偷取', min: 0.02, max: 0.04, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'dodge', label: '闪避', min: 0.02, max: 0.05, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'atkPct', label: '攻击', min: 0.04, max: 0.09, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'maxHpPct', label: '气血', min: 0.05, max: 0.11, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'burnDmgPct', label: '灼烧伤害', min: 0.1, max: 0.2, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'poisonDmgPct', label: '剧毒伤害', min: 0.1, max: 0.2, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'detonateDmgPct', label: '引爆伤害', min: 0.1, max: 0.18, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'summonDmgPct', label: '召唤伤害', min: 0.1, max: 0.2, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'skillDmgPct', label: '技能伤害', min: 0.07, max: 0.14, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'cleavePct', label: '普攻溅射', min: 0.12, max: 0.22, fmt: (v) => `+${Math.round(v * 100)}%` },
    { key: 'qiGainPct', label: '修为获取', min: 0.08, max: 0.16, fmt: (v) => `+${Math.round(v * 100)}%` },
  ];

  const NATAL_ARTIFACTS = [
    {
      templateId: 'natal_zhuxian',
      name: '诛仙剑匣',
      tag: 'sword',
      engine: 'summon',
      rarity: 'legendary',
      icon: '🗡',
      uniqueDesc: '额外常驻 +2 枚悬浮飞剑，暴击伤害 +35%！',
      uniqueEffect: { baseSummonSwords: 2, maxSummonsBonus: 1, critDmg: 0.35 },
    },
    {
      templateId: 'natal_fire_lotus',
      name: '红莲业火灯',
      tag: 'flame',
      engine: 'detonate',
      rarity: 'epic',
      icon: '🏮',
      uniqueDesc: '普攻必附 1 层灼烧，灼烧与引爆伤害 +35%。',
      uniqueEffect: { hitBurn: 1, burnDmgPct: 0.35, detonateDmgPct: 0.35 },
    },
    {
      templateId: 'natal_ice_mirror',
      name: '太阴寒冰镜',
      tag: 'ice',
      engine: 'shield',
      rarity: 'epic',
      icon: '🪞',
      uniqueDesc: '每战开局获得 25% 护盾；普攻必附 1 层寒霜。',
      uniqueEffect: { startShieldPct: 0.25, hitFrost: 1 },
    },
    {
      templateId: 'natal_thunder_drum',
      name: '昊天震雷鼓',
      tag: 'thunder',
      engine: 'cast',
      rarity: 'epic',
      icon: '🥁',
      uniqueDesc: '冷却缩减 +16%，技能伤害 +30%。',
      uniqueEffect: { cdr: 0.16, skillDmgPct: 0.3 },
    },
    {
      templateId: 'natal_jade_gourd',
      name: '万毒炼魂葫芦',
      tag: 'poison',
      engine: 'detonate',
      rarity: 'epic',
      icon: '🏺',
      uniqueDesc: '普攻必附 1 层剧毒，每击杀 1 敌回复 10% 气血。',
      uniqueEffect: { hitPoison: 1, healOnKillPct: 0.1 },
    },
    {
      templateId: 'natal_blood_seal',
      name: '血海修罗印',
      tag: 'blood',
      engine: 'crit',
      rarity: 'legendary',
      icon: '🩸',
      uniqueDesc: '生命偷取 +10%，暴击率 +14%，暴击必附重伤。',
      uniqueEffect: { lifesteal: 0.1, critRate: 0.14, critApplyWound: 1 },
    },
  ];

  let nextItemUid = 1;

  function rollRarity(rng, floor, minRarity) {
    const luck = Math.min(28, floor * 1.4);
    const weights = [
      Math.max(8, RARITIES.common.weight - luck * 1.1),
      RARITIES.uncommon.weight + luck * 0.1,
      RARITIES.rare.weight + luck * 0.45,
      RARITIES.epic.weight + luck * 0.35,
      RARITIES.legendary.weight + luck * 0.2,
    ];
    const minIdx = minRarity ? Math.max(0, RARITY_ORDER.indexOf(minRarity)) : 0;
    for (let i = 0; i < minIdx; i++) weights[i] = 0;
    const total = weights.reduce((a, b) => a + b, 0);
    let r = rng.next() * total;
    for (let i = 0; i < RARITY_ORDER.length; i++) {
      r -= weights[i];
      if (r <= 0) return RARITY_ORDER[i];
    }
    return RARITY_ORDER[minIdx];
  }

  function generateEquipment(rng, floor, opts) {
    const options = opts || {};
    const allowNatal = Boolean(options.allowNatal);
    const slotPool = allowNatal ? ['weapon', 'armor', 'accessory', 'natal'] : ['weapon', 'armor', 'accessory'];
    const slot = options.slot || rng.pick(slotPool);
    const scale = Math.pow(1.12, floor - 1);

    if (slot === 'natal') {
      const tpl = rng.pick(NATAL_ARTIFACTS);
      const rarity = RARITIES[tpl.rarity];
      const stats = {
        atk: Math.round(9 * scale * rarity.mult * (0.9 + rng.next() * 0.2)),
        maxHp: Math.round(55 * scale * rarity.mult * (0.9 + rng.next() * 0.2)),
        def: Math.round(3 * scale * rarity.mult * 0.6),
        ...tpl.uniqueEffect,
      };
      return {
        uid: 'eq_' + nextItemUid++,
        name: tpl.name,
        slot: 'natal',
        rarity: tpl.rarity,
        tag: tpl.tag,
        engine: tpl.engine,
        icon: tpl.icon,
        floor,
        stats,
        affixTexts: [tpl.uniqueDesc],
        power: calcItemPower(stats),
        qiValue: Math.round(rarity.qiValue * (1 + floor * 0.1)),
      };
    }

    const rarityId = options.rarity || rollRarity(rng, floor, options.minRarity);
    const rarity = RARITIES[rarityId];
    const tag = options.tag || rng.pick(Object.keys(PREFIXES));
    const engine = options.engine || rng.pick(Object.keys(G.ENGINES));
    const name = rng.pick(PREFIXES[tag]) + rng.pick(NOUNS[slot]);
    const variance = 0.88 + rng.next() * 0.24;

    const stats = {};
    if (slot === 'weapon') {
      stats.atk = Math.max(3, Math.round(7.0 * scale * rarity.mult * variance));
    } else if (slot === 'armor') {
      stats.maxHp = Math.max(20, Math.round(48 * scale * rarity.mult * variance));
      stats.def = Math.max(1, Math.round(2.4 * scale * rarity.mult * variance));
    } else {
      stats.atk = Math.max(2, Math.round(3.4 * scale * rarity.mult * variance));
      stats.maxHp = Math.max(12, Math.round(26 * scale * rarity.mult * variance));
    }

    const affixTexts = [];
    const pool = AFFIX_POOL.slice();
    const rarityIdx = RARITY_ORDER.indexOf(rarityId);
    for (let i = 0; i < rarity.affixes && pool.length > 0; i++) {
      const idx = Math.floor(rng.next() * pool.length);
      const af = pool.splice(idx, 1)[0];
      const val = af.min + (af.max - af.min) * (0.35 + 0.65 * rng.next()) * (1 + rarityIdx * 0.12);
      const rounded = Math.round(val * 100) / 100;
      stats[af.key] = (stats[af.key] || 0) + rounded;
      affixTexts.push(`${af.label} ${af.fmt(rounded)}`);
    }

    return {
      uid: 'eq_' + nextItemUid++,
      name,
      slot,
      rarity: rarityId,
      tag,
      engine,
      icon: SLOTS[slot].icon,
      floor,
      stats,
      affixTexts,
      power: calcItemPower(stats),
      qiValue: Math.round(rarity.qiValue * (1 + floor * 0.1)),
    };
  }

  function calcItemPower(stats) {
    let p = 0;
    p += (stats.atk || 0) * 6;
    p += (stats.maxHp || 0) * 0.85;
    p += (stats.def || 0) * 9;
    p += (stats.critRate || 0) * 260;
    p += (stats.critDmg || 0) * 110;
    p += (stats.atkSpeedPct || 0) * 240;
    p += (stats.cdr || 0) * 240;
    p += (stats.lifesteal || 0) * 300;
    p += (stats.dodge || 0) * 250;
    p += (stats.atkPct || 0) * 280;
    p += (stats.maxHpPct || 0) * 220;
    p += (stats.burnDmgPct || 0) * 120;
    p += (stats.poisonDmgPct || 0) * 120;
    p += (stats.detonateDmgPct || 0) * 140;
    p += (stats.summonDmgPct || 0) * 150;
    p += (stats.skillDmgPct || 0) * 170;
    p += (stats.startShieldPct || 0) * 220;
    p += (stats.baseSummonSwords || 0) * 110;
    p += (stats.hitBurn || 0) * 90;
    p += (stats.hitFrost || 0) * 90;
    p += (stats.hitPoison || 0) * 90;
    return Math.round(p);
  }

  G.RARITIES = RARITIES;
  G.RARITY_ORDER = RARITY_ORDER;
  G.SLOTS = SLOTS;
  G.NATAL_ARTIFACTS = NATAL_ARTIFACTS;
  G.rollRarity = rollRarity;
  G.generateEquipment = generateEquipment;
  G.calcItemPower = calcItemPower;
})(typeof globalThis !== 'undefined' ? globalThis : window);
