(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  const MOBS = [
    { id: 'mob_wolf', name: '赤尾妖狼', icon: '🐺', atkSpeed: 0.78, hpMult: 0.94, atkMult: 1.06 },
    { id: 'mob_boar', name: '铁甲山猪', icon: '🐗', atkSpeed: 0.58, hpMult: 1.24, atkMult: 0.92 },
    { id: 'mob_snake', name: '碧鳞毒蟒', icon: '🐍', atkSpeed: 0.72, hpMult: 0.9, atkMult: 1.0, onHit: 'poison' },
    { id: 'mob_fox', name: '幽火灵狐', icon: '🦊', atkSpeed: 0.74, hpMult: 0.88, atkMult: 1.08, onHit: 'burn' },
    { id: 'mob_skeleton', name: '古墓剑傀', icon: '💀', atkSpeed: 0.8, hpMult: 1.0, atkMult: 1.1 },
    { id: 'mob_golem', name: '青石傀儡', icon: '🗿', atkSpeed: 0.5, hpMult: 1.35, atkMult: 0.95 },
    { id: 'mob_crow', name: '雷羽妖鸦', icon: '🦅', atkSpeed: 0.86, hpMult: 0.82, atkMult: 1.06 },
    { id: 'mob_spider', name: '鬼面魔蛛', icon: '🕷', atkSpeed: 0.75, hpMult: 0.96, atkMult: 1.02, onHit: 'poison' },
  ];

  const ELITES = [
    { id: 'elite_ape', name: '通臂巨猿', icon: '🦍', atkSpeed: 0.68, hpMult: 1.85, atkMult: 1.3, skill: { name: '裂地重拳', cd: 5.0, mult: 1.65 } },
    { id: 'elite_tiger', name: '烈焰吊睛虎', icon: '🐯', atkSpeed: 0.82, hpMult: 1.72, atkMult: 1.35, onHit: 'burn', skill: { name: '虎啸焚风', cd: 4.8, mult: 1.55, burn: 2 } },
    { id: 'elite_knight', name: '煞气剑修', icon: '🥷', atkSpeed: 0.88, hpMult: 1.68, atkMult: 1.38, skill: { name: '断魂斩', cd: 4.5, mult: 1.75 } },
    { id: 'elite_turtle', name: '玄水霸下', icon: '🐢', atkSpeed: 0.52, hpMult: 2.15, atkMult: 1.18, skill: { name: '玄甲护身', cd: 5.6, mult: 1.2, shieldPct: 0.16 } },
  ];

  const BOSSES = [
    {
      floor: 5,
      id: 'boss_bull',
      name: '大力黑风牛魔',
      title: '五层镇塔妖王',
      icon: '🐂',
      atkSpeed: 0.68,
      hpMult: 3.1,
      atkMult: 1.48,
      skill: { name: '撼山冲撞', cd: 4.8, mult: 1.85, shieldPct: 0.1 },
      intro: '「区区炼气蝼蚁，也敢闯我黑风界？」',
    },
    {
      floor: 10,
      id: 'boss_dragon',
      name: '赤炎蛟龙',
      title: '十层熔岩古蛟',
      icon: '🐉',
      atkSpeed: 0.78,
      hpMult: 3.4,
      atkMult: 1.58,
      onHit: 'burn',
      skill: { name: '焚天龙息', cd: 4.5, mult: 1.9, burn: 3 },
      intro: '「待本座将你炼作丹丸，以补真元！」',
    },
    {
      floor: 15,
      id: 'boss_demon',
      name: '紫霄雷魔尊',
      title: '十五层劫雷魔主',
      icon: '👹',
      atkSpeed: 0.84,
      hpMult: 3.7,
      atkMult: 1.66,
      skill: { name: '天雷灭世', cd: 4.2, mult: 2.1 },
      intro: '「凡人窃道，当受九霄雷刑！」',
    },
    {
      floor: 20,
      id: 'boss_phoenix',
      name: '幽冥毒凰',
      title: '二十层冥狱神禽',
      icon: '🦚',
      atkSpeed: 0.88,
      hpMult: 4.0,
      atkMult: 1.72,
      onHit: 'poison',
      skill: { name: '百毒焚羽', cd: 4.0, mult: 1.95, poison: 3, burn: 2 },
      intro: '「沾染一缕冥羽，元婴亦将溃散！」',
    },
    {
      floor: 25,
      id: 'boss_immortal',
      name: '太虚守塔剑尊',
      title: '二十五层古仙投影',
      icon: '👑',
      atkSpeed: 0.92,
      hpMult: 4.4,
      atkMult: 1.82,
      skill: { name: '一剑开天门', cd: 3.9, mult: 2.3, shieldPct: 0.12 },
      intro: '「千年以来，你是第一个走到此处的求道者。」',
    },
  ];

  let nextEnemyUid = 1;

  function getFloorRealmIndex(floor) {
    if (floor <= 5) return 0;
    if (floor <= 10) return 1;
    if (floor <= 15) return 2;
    if (floor <= 20) return 3;
    if (floor <= 25) return 4;
    return 5;
  }

  function rollTraits(rng, floor, kind, floorTrait) {
    if (floor <= 1) return [];
    const pool = Object.keys(G.ENEMY_TRAITS);
    const list = [];
    let count = 0;
    if (kind === 'boss') count = floor >= 15 ? 2 : 1;
    else if (kind === 'elite') count = floor >= 12 ? 2 : 1;
    else if (kind === 'minion') count = floor >= 10 && rng.chance(0.35) ? 1 : 0;
    else if (floor >= 3 && rng.chance(0.45)) count = 1;

    if (count > 0 && floorTrait && rng.chance(0.65)) list.push(floorTrait);
    while (list.length < count) {
      const t = rng.pick(pool);
      if (!list.includes(t)) list.push(t);
    }
    return list;
  }

  function createSingleEnemy(rng, floor, kind, floorTrait, packOpts) {
    const o = packOpts || {};
    const realmIndex = getFloorRealmIndex(floor);
    const early = Math.min(4, floor - 1);
    const late = Math.max(0, floor - 5);
    const hpScale = Math.pow(1.18, early) * Math.pow(1.37, late);
    const atkScale = Math.pow(1.12, early) * Math.pow(1.35, late);
    const baseHp = 94 * hpScale;
    const baseAtk = 3.5 * atkScale;
    const baseDef = Math.floor(1 + early * 1.1 + late * 2.2 * Math.pow(1.08, late));

    let tpl;
    if (kind === 'boss') {
      tpl = BOSSES.find((b) => b.floor === floor) || BOSSES[(Math.floor(floor / 5) - 1) % BOSSES.length];
    } else if (kind === 'elite') {
      tpl = rng.pick(ELITES);
    } else {
      tpl = rng.pick(MOBS);
    }

    const traits = rollTraits(rng, floor, kind, floorTrait);
    const kindHpBoost = kind === 'boss' ? 2.15 : kind === 'elite' ? 1.4 : 1.0;
    let maxHp = Math.round(baseHp * tpl.hpMult * kindHpBoost * (o.hpMult || 1) * (0.94 + rng.next() * 0.12));
    let atk = Math.round(baseAtk * tpl.atkMult * (o.atkMult || 1) * (0.94 + rng.next() * 0.12));
    let def = Math.round(baseDef * (kind === 'boss' ? 1.55 : kind === 'elite' ? 1.25 : 1));
    let atkSpeed = tpl.atkSpeed;
    let dodge = 0;

    if (traits.includes('iron')) {
      def = Math.round(def * 2.05 + 8);
      maxHp = Math.round(maxHp * 0.92);
    }
    if (traits.includes('swift')) {
      atkSpeed *= 1.22;
      dodge = 0.2;
      maxHp = Math.round(maxHp * 0.88);
    }

    const qiBase = 17 * Math.pow(1.15, floor - 1);
    const qiReward = Math.max(4, Math.round(qiBase * (o.qiMult !== undefined ? o.qiMult : kind === 'boss' ? 2.4 : kind === 'elite' ? 1.45 : 1)));

    return {
      uid: 'en_' + nextEnemyUid++,
      id: tpl.id,
      name: o.namePrefix ? o.namePrefix + tpl.name : tpl.name,
      title: tpl.title || (kind === 'elite' ? '精英妖物' : kind === 'minion' ? '护卫妖兵' : '塔中妖兽'),
      icon: tpl.icon,
      kind, // 'mob' | 'minion' | 'elite' | 'boss' | 'tribulation'
      traits,
      floor,
      realmIndex,
      maxHp: Math.max(20, maxHp),
      hp: Math.max(20, maxHp),
      shield: traits.includes('ward') ? Math.round(maxHp * 0.16) : 0,
      atk: Math.max(2, atk),
      def,
      atkSpeed,
      dodge,
      onHit: tpl.onHit || null,
      skill: tpl.skill ? { ...tpl.skill, timer: tpl.skill.cd * 0.8 } : null,
      intro: tpl.intro || null,
      qiReward,
      attackTimer: 0.55 + (o.stagger || 0),
      wardTimer: 6.5,
      statuses: {
        burn: 0, burnTimer: 0,
        poison: 0, poisonTimer: 0,
        shock: 0, shockTimer: 0,
        frost: 0, frostTimer: 0,
        freezeTimer: 0,
        wound: 0, woundTimer: 0,
      },
    };
  }

  // Returns an array of 1~3 enemies so AoE vs Single-Target builds have real strategic distinction!
  function createEncounter(rng, floor, kind, floorTrait, waveIndex) {
    if (kind === 'boss') {
      const boss = createSingleEnemy(rng, floor, 'boss', floorTrait, { stagger: 0.2 });
      const guardHp = floor >= 10 ? 0.42 : 0.35;
      const guardAtk = 0.34;
      const left = createSingleEnemy(rng, floor, 'minion', floorTrait, { hpMult: guardHp, atkMult: guardAtk, qiMult: 0.25, stagger: 0.45, namePrefix: '护法' });
      const right = createSingleEnemy(rng, floor, 'minion', floorTrait, { hpMult: guardHp, atkMult: guardAtk, qiMult: 0.25, stagger: 0.85, namePrefix: '护法' });
      return [left, boss, right];
    }

    if (kind === 'elite') {
      const elite = createSingleEnemy(rng, floor, 'elite', floorTrait, { stagger: 0.25 });
      const addCount = floor >= 6 ? 2 : 1;
      const pack = [];
      if (addCount === 1) {
        const m1 = createSingleEnemy(rng, floor, 'minion', floorTrait, { hpMult: 0.4, atkMult: 0.38, qiMult: 0.25, stagger: 0.6 });
        pack.push(elite, m1);
      } else {
        const m1 = createSingleEnemy(rng, floor, 'minion', floorTrait, { hpMult: 0.36, atkMult: 0.32, qiMult: 0.2, stagger: 0.45 });
        const m2 = createSingleEnemy(rng, floor, 'minion', floorTrait, { hpMult: 0.36, atkMult: 0.32, qiMult: 0.2, stagger: 0.85 });
        pack.push(m1, elite, m2);
      }
      return pack;
    }

    // Normal mob wave: Floor 1 Wave 0 is 1 solo mob; thereafter 2~3 mobs!
    let count = 2;
    if (floor === 1 && waveIndex === 0) count = 1;
    else if (floor === 1) count = 2;
    else count = rng.chance(0.48) ? 3 : 2;

    const hpMult = count === 3 ? 0.52 : count === 2 ? 0.68 : 1.0;
    const atkMult = count === 3 ? 0.4 : count === 2 ? 0.56 : 1.0;
    const qiMult = count === 3 ? 0.38 : count === 2 ? 0.55 : 1.0;

    const pack = [];
    for (let i = 0; i < count; i++) {
      pack.push(createSingleEnemy(rng, floor, 'mob', floorTrait, { hpMult, atkMult, qiMult, stagger: i * 0.32 }));
    }
    return pack;
  }

  function createTribulationEnemy(targetRealmIndex, floor, overflowBonus) {
    const realm = G.REALMS[targetRealmIndex];
    const trib = realm.tribulation || { name: '无名天劫', hpMult: 1, atkMult: 1, desc: '天道试炼。' };
    const soften = Math.max(0.75, 1 - overflowBonus * 0.25);
    const refFloor = Math.max(floor, targetRealmIndex * 5);
    const early = Math.min(4, refFloor - 1);
    const late = Math.max(0, refFloor - 5);
    const hpScale = Math.pow(1.18, early) * Math.pow(1.35, late);
    const atkScale = Math.pow(1.12, early) * Math.pow(1.33, late);
    const maxHp = Math.round(94 * hpScale * 2.35 * trib.hpMult * soften);
    const atk = Math.round(3.5 * atkScale * 1.24 * trib.atkMult * soften);
    const def = Math.round((2 + early * 1.2 + late * 2.1 * Math.pow(1.09, late)) * 1.15 * soften);

    // Tribulation is a pure 1v1 Single-Target test!
    return [
      {
        uid: 'en_' + nextEnemyUid++,
        id: 'trib_' + targetRealmIndex,
        name: trib.name,
        title: `渡劫 · ${realm.name}`,
        icon: '⛈',
        kind: 'tribulation',
        traits: targetRealmIndex >= 2 ? ['ward'] : [],
        targetRealmIndex,
        floor,
        realmIndex: targetRealmIndex - 1,
        maxHp,
        hp: maxHp,
        shield: targetRealmIndex >= 2 ? Math.round(maxHp * 0.14) : 0,
        atk,
        def,
        atkSpeed: 0.72,
        dodge: 0,
        onHit: null,
        skill: { name: '劫雷降世', cd: 4.8, mult: 1.72, timer: 3.4 },
        intro: `「${trib.desc}」`,
        qiReward: 0,
        attackTimer: 0.75,
        wardTimer: 7.0,
        statuses: {
          burn: 0, burnTimer: 0,
          poison: 0, poisonTimer: 0,
          shock: 0, shockTimer: 0,
          frost: 0, frostTimer: 0,
          freezeTimer: 0,
          wound: 0, woundTimer: 0,
        },
      },
    ];
  }

  G.getFloorRealmIndex = getFloorRealmIndex;
  G.createEncounter = createEncounter;
  G.createTribulationEnemy = createTribulationEnemy;
})(typeof globalThis !== 'undefined' ? globalThis : window);
