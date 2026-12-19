(function (root) {
  const G = (root.Xianxia = root.Xianxia || {});

  const MOBS = [
    { id: 'mob_wolf', name: '赤尾妖狼', icon: '🐺', atkSpeed: 0.78, hpMult: 0.95, atkMult: 1.05, trait: '迅捷' },
    { id: 'mob_boar', name: '铁甲山猪', icon: '🐗', atkSpeed: 0.58, hpMult: 1.22, atkMult: 0.92, trait: '厚甲' },
    { id: 'mob_snake', name: '碧鳞毒蟒', icon: '🐍', atkSpeed: 0.72, hpMult: 0.9, atkMult: 1.0, onHit: 'poison', trait: '淬毒' },
    { id: 'mob_fox', name: '幽火灵狐', icon: '🦊', atkSpeed: 0.74, hpMult: 0.88, atkMult: 1.08, onHit: 'burn', trait: '狐火' },
    { id: 'mob_skeleton', name: '古墓剑傀', icon: '💀', atkSpeed: 0.8, hpMult: 1.0, atkMult: 1.1, trait: '剑气' },
    { id: 'mob_golem', name: '青石傀儡', icon: '🗿', atkSpeed: 0.5, hpMult: 1.35, atkMult: 0.95, trait: '坚石' },
    { id: 'mob_crow', name: '雷羽妖鸦', icon: '🦅', atkSpeed: 0.86, hpMult: 0.82, atkMult: 1.06, trait: '疾风' },
    { id: 'mob_spider', name: '鬼面魔蛛', icon: '🕷', atkSpeed: 0.75, hpMult: 0.96, atkMult: 1.02, onHit: 'poison', trait: '织毒' },
  ];

  const ELITES = [
    { id: 'elite_ape', name: '通臂巨猿', icon: '🦍', atkSpeed: 0.68, hpMult: 1.85, atkMult: 1.32, skill: { name: '裂地重拳', cd: 4.8, mult: 1.65 } },
    { id: 'elite_tiger', name: '烈焰吊睛虎', icon: '🐯', atkSpeed: 0.82, hpMult: 1.7, atkMult: 1.38, onHit: 'burn', skill: { name: '虎啸焚风', cd: 4.5, mult: 1.55, burn: 2 } },
    { id: 'elite_knight', name: '煞气剑修', icon: '🥷', atkSpeed: 0.88, hpMult: 1.65, atkMult: 1.42, skill: { name: '断魂斩', cd: 4.2, mult: 1.75 } },
    { id: 'elite_turtle', name: '玄水霸下', icon: '🐢', atkSpeed: 0.52, hpMult: 2.15, atkMult: 1.2, skill: { name: '玄甲护身', cd: 5.5, mult: 1.2, shieldPct: 0.16 } },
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
      atkMult: 1.52,
      skill: { name: '撼山冲撞', cd: 4.6, mult: 1.9, shieldPct: 0.1 },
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
      atkMult: 1.62,
      onHit: 'burn',
      skill: { name: '焚天龙息', cd: 4.2, mult: 1.95, burn: 3 },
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
      atkMult: 1.7,
      skill: { name: '天雷灭世', cd: 4.0, mult: 2.15 },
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
      atkMult: 1.75,
      onHit: 'poison',
      skill: { name: '百毒焚羽', cd: 3.9, mult: 2.0, poison: 3, burn: 2 },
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
      atkMult: 1.85,
      skill: { name: '一剑开天门', cd: 3.8, mult: 2.35, shieldPct: 0.12 },
      intro: '「千年以来，你是第一个走到此处的求道者。」',
    },
  ];

  // Expected enemy realm index for a given floor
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
    else if (floor >= 3 && rng.chance(0.45)) count = 1;

    if (count > 0 && floorTrait && rng.chance(0.65)) {
      list.push(floorTrait);
    }
    while (list.length < count) {
      const t = rng.pick(pool);
      if (!list.includes(t)) list.push(t);
    }
    return list;
  }

  function createEnemy(rng, floor, kind, floorTrait) {
    const realmIndex = getFloorRealmIndex(floor);
    // Steady, readable early TTK (4-6s mobs, 10-14s elites, 18-24s bosses);
    // steeper mid-to-late ramp from Floor 6+ so an actual combo build is required!
    const early = Math.min(4, floor - 1);
    const late = Math.max(0, floor - 5);
    const hpScale = Math.pow(1.24, early) * Math.pow(1.48, late);
    const atkScale = Math.pow(1.16, early) * Math.pow(1.44, late);
    const baseHp = 130 * hpScale;
    const baseAtk = 5.6 * atkScale;
    const baseDef = Math.floor(2 + early * 1.4 + late * 3.0 * Math.pow(1.1, late));

    let tpl;
    if (kind === 'boss') {
      tpl = BOSSES.find((b) => b.floor === floor) || BOSSES[(Math.floor(floor / 5) - 1) % BOSSES.length];
    } else if (kind === 'elite') {
      tpl = rng.pick(ELITES);
    } else {
      tpl = rng.pick(MOBS);
    }

    const traits = rollTraits(rng, floor, kind, floorTrait);
    const kindHpBoost = kind === 'boss' ? 2.35 : kind === 'elite' ? 1.55 : 1.0;
    let maxHp = Math.round(baseHp * tpl.hpMult * kindHpBoost * (0.94 + rng.next() * 0.12));
    let atk = Math.round(baseAtk * tpl.atkMult * (0.94 + rng.next() * 0.12));
    let def = Math.round(baseDef * (kind === 'boss' ? 1.55 : kind === 'elite' ? 1.25 : 1));
    let atkSpeed = tpl.atkSpeed;
    let dodge = 0;

    if (traits.includes('iron')) {
      def = Math.round(def * 2.1 + 8);
      maxHp = Math.round(maxHp * 0.92);
    }
    if (traits.includes('swift')) {
      atkSpeed *= 1.25;
      dodge = 0.22;
      maxHp = Math.round(maxHp * 0.88);
    }

    const qiReward = Math.round(14 * Math.pow(1.15, floor - 1) * (kind === 'boss' ? 2.8 : kind === 'elite' ? 1.6 : 1));

    return {
      id: tpl.id,
      name: tpl.name,
      title: tpl.title || (kind === 'elite' ? '精英妖物' : '塔中妖兽'),
      icon: tpl.icon,
      kind, // 'mob' | 'elite' | 'boss' | 'tribulation'
      traits,
      floor,
      realmIndex,
      maxHp,
      hp: maxHp,
      shield: traits.includes('ward') ? Math.round(maxHp * 0.18) : 0,
      atk,
      def,
      atkSpeed,
      dodge,
      onHit: tpl.onHit || null,
      skill: tpl.skill ? { ...tpl.skill, timer: tpl.skill.cd * 0.8 } : null,
      intro: tpl.intro || null,
      qiReward,
      attackTimer: 0.65,
      wardTimer: 6.5,
      statuses: {
        burn: 0, burnTimer: 0,
        poison: 0, poisonTimer: 0,
        shock: 0, shockTimer: 0,
        frost: 0, frostTimer: 0,
        freezeTimer: 0,
        wound: 0, woundTimer: 0,
      },
      visual: { spriteId: tpl.id },
    };
  }

  function createTribulationEnemy(targetRealmIndex, floor, overflowBonus) {
    const realm = G.REALMS[targetRealmIndex];
    const trib = realm.tribulation || { name: '无名天劫', hpMult: 1, atkMult: 1, desc: '天道试炼。' };
    const soften = Math.max(0.75, 1 - overflowBonus * 0.25);
    const refFloor = Math.max(floor, targetRealmIndex * 5);
    const early = Math.min(4, refFloor - 1);
    const late = Math.max(0, refFloor - 5);
    const hpScale = Math.pow(1.24, early) * Math.pow(1.46, late);
    const atkScale = Math.pow(1.16, early) * Math.pow(1.42, late);
    const maxHp = Math.round(130 * hpScale * 2.5 * trib.hpMult * soften);
    const atk = Math.round(5.6 * atkScale * 1.25 * trib.atkMult * soften);
    const def = Math.round((2 + early * 1.2 + late * 2.1 * Math.pow(1.09, late)) * 1.15 * soften);

    return {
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
      skill: { name: '劫雷降世', cd: 4.8, mult: 1.7, timer: 3.4 },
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
      visual: { spriteId: 'enemy_tribulation' },
    };
  }

  G.getFloorRealmIndex = getFloorRealmIndex;
  G.createEnemy = createEnemy;
  G.createTribulationEnemy = createTribulationEnemy;
})(typeof globalThis !== 'undefined' ? globalThis : window);
