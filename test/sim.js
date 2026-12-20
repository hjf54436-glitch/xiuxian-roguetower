const fs = require('fs');
const path = require('path');
const vm = require('vm');

const rootDir = path.resolve(__dirname, '..');
const files = [
  'src/data/tags.js',
  'src/data/realms.js',
  'src/data/techniques.js',
  'src/data/talents.js',
  'src/data/events.js',
  'src/data/equipment.js',
  'src/data/enemies.js',
  'src/engine/eventBus.js',
  'src/engine/rng.js',
  'src/engine/stats.js',
  'src/engine/combat.js',
  'src/engine/game.js',
];

for (const rel of files) {
  const code = fs.readFileSync(path.join(rootDir, rel), 'utf8');
  vm.runInThisContext(code, { filename: rel });
}

const G = globalThis.Xianxia;

function assert(cond, msg) {
  if (!cond) throw new Error('ASSERTION FAILED: ' + msg);
}

function simulateRun(originId, seed, mode = 'smart', maxSimSeconds = 1200) {
  const game = new G.GameEngine(seed);
  game.startRun(originId, seed);
  game.setSpeed(1);
  const botRng = new G.RNG(seed + 999);

  const ttk = { mob: [], elite: [], boss: [] };
  game.on('COMBAT_END', (ev) => {
    if (ev.won && ttk[ev.kind]) ttk[ev.kind].push(ev.duration);
  });

  const dt = 0.05;
  let steps = 0;
  const maxSteps = Math.ceil(maxSimSeconds / dt);

  while (game.phase !== 'DEFEAT' && steps < maxSteps) {
    steps++;
    const p = game.player;

    for (const item of game.lootBag.slice()) {
      const cur = p.equipment[item.slot];
      const locked = item.slot === 'natal' && !G.REALMS[p.realmIndex].natalUnlocked;
      if (!locked && (!cur || item.power > cur.power)) {
        game.equipFromBag(item.uid);
      } else {
        game.salvageFromBag(item.uid);
      }
    }

    if (game.canBreakthrough() && !game.breakthroughQueued) {
      const hpRatio = p.hp / p.stats.maxHp;
      if (mode === 'smart') {
        if (hpRatio >= 0.55 || game.getOverflowBonus() >= 0.4) game.requestBreakthrough();
      } else {
        if (hpRatio >= 0.3 && botRng.chance(0.06)) game.requestBreakthrough();
      }
    }

    if (game.phase === 'REPLACE_TECH') {
      if (mode === 'random') {
        game.confirmReplaceTech(Math.floor(botRng.next() * p.techniques.length));
      } else {
        // Replace lowest-level non-summon technique
        let worst = 0;
        let worstLv = 99;
        p.techniques.forEach((t, i) => {
          if (t.level < worstLv) { worstLv = t.level; worst = i; }
        });
        game.confirmReplaceTech(worst);
      }
    } else if (game.phase === 'CHOICE' || game.phase === 'BREAKTHROUGH_CHOICE') {
      const pc = game.pendingChoices;
      const available = pc.options.map((o, i) => ({ o, i })).filter((x) => !x.o.picked);
      if (mode === 'random') {
        const pick = available[Math.floor(botRng.next() * available.length)];
        game.selectChoice(pick.i);
      } else {
        if (pc.canReroll && p.rerolls >= 2 && !available.some((x) => x.o.matchBadge)) {
          game.rerollChoices();
          continue;
        }
        let bestIdx = available[0].i;
        let bestScore = -1e9;
        available.forEach(({ o: opt, i }) => {
          let score = 0;
          if (opt.matchBadge) {
            if (opt.matchBadge.text.includes('法则')) score += 48;
            else if (opt.matchBadge.text.includes('引擎')) score += 36;
            else if (opt.matchBadge.text.includes('消耗') || opt.matchBadge.text.includes('引爆') || opt.matchBadge.text.includes('产源')) score += 34;
            else score += 22;
          }
          if (opt.type === 'talent') {
            if (opt.data.kind === 'curse') {
              if (opt.data.effect.disableSummons && p.stats.summonBlueprints.length > 0) score -= 80;
              else if (opt.data.effect.castHpCostPct && p.hp / p.stats.maxHp < 0.65) score -= 50;
              else if (opt.data.effect.techSlotCap && p.techniques.length > 2) score -= 30;
              else score += 24;
            } else {
              score += opt.data.kind === 'trigger' ? 22 : 14;
              if (opt.data.isAoe) score += 24;
              if (opt.data.engine === p.stats.dominantEngine) score += 16;
            }
          } else if (opt.type === 'technique') {
            score += opt.isUpgrade ? 28 : 18;
            if (opt.data.target === 'all') score += 22;
            if (opt.willReplace) score -= 18;
            if (opt.data.engine === p.stats.dominantEngine) score += 15;
          } else if (opt.type === 'equipment') {
            const cur = p.equipment[opt.data.slot];
            score += cur ? (opt.data.power - cur.power) * 0.35 : 40;
            if (opt.data.engine === p.stats.dominantEngine) score += 14;
          } else if (opt.type === 'boon' || opt.type === 'event_action') {
            score += 18;
            if (opt.data.action && opt.data.action.upgradeTechId) score += 30;
            if (opt.data.action && opt.data.action.empowerSlot) score += 24;
            if (opt.data.action && opt.data.action.hpCostPct && p.hp / p.stats.maxHp < 0.65) score -= 55;
            if (opt.data.action && opt.data.action.healPct && p.hp / p.stats.maxHp < 0.72) score += 48;
            if (opt.data.effect && opt.data.effect.maxHpPct < 0 && p.hp / p.stats.maxHp < 0.75) score -= 35;
          } else if (opt.type === 'dao') {
            score += 45 + (opt.data.engine === p.stats.dominantEngine ? 20 : 0);
          }
          if (score > bestScore) { bestScore = score; bestIdx = i; }
        });
        game.selectChoice(bestIdx);
      }
    } else {
      game.tick(dt);
    }

    assert(Number.isFinite(p.hp) && p.hp >= 0, `Invalid HP: ${p.hp}`);
    assert(Number.isFinite(p.qi) && p.qi >= 0, `Invalid Qi: ${p.qi}`);
    assert(Number.isFinite(p.stats.atk) && p.stats.atk > 0, `Invalid ATK: ${p.stats.atk}`);
    assert(Number.isFinite(p.stats.maxHp) && p.stats.maxHp > 0, `Invalid MaxHP: ${p.stats.maxHp}`);
  }

  const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  return {
    floor: game.floor,
    realmIdx: game.player.realmIndex,
    bt: game.metrics.breakthroughs,
    laws: game.player.stats.activeLaws.length,
    summons: game.player.stats.summonBlueprints.length,
    mobTtk: mean(ttk.mob),
    eliteTtk: mean(ttk.elite),
    bossTtk: mean(ttk.boss),
    reachedF5: game.floor >= 5 ? 1 : 0,
  };
}

for (const mode of ['random', 'smart']) {
  console.log(`\n=== Mode: ${mode.toUpperCase()} BOT ===`);
  const summary = {};
  for (const orig of G.ORIGINS) {
    const runs = [];
    for (let i = 0; i < 12; i++) {
      runs.push(simulateRun(orig.id, 3000 + i * 197 + orig.id.length * 23, mode));
    }
    const avg = (fn) => (runs.reduce((a, r) => a + fn(r), 0) / runs.length).toFixed(1);
    const f5Rate = Math.round((runs.reduce((a, r) => a + r.reachedF5, 0) / runs.length) * 100);
    const bossRuns = runs.filter((r) => r.bossTtk > 0);
    const eliteRuns = runs.filter((r) => r.eliteTtk > 0);
    summary[orig.name] = {
      avgFloor: avg((r) => r.floor),
      maxFloor: Math.max(...runs.map((r) => r.floor)),
      'F5%': `${f5Rate}%`,
      avgLaws: avg((r) => r.laws),
      avgSum: avg((r) => r.summons),
      mobTTK: avg((r) => r.mobTtk) + 's',
      eliteTTK: (eliteRuns.length ? (eliteRuns.reduce((a, r) => a + r.eliteTtk, 0) / eliteRuns.length).toFixed(1) : '-') + 's',
      bossTTK: (bossRuns.length ? (bossRuns.reduce((a, r) => a + r.bossTtk, 0) / bossRuns.length).toFixed(1) : '-') + 's',
    };
  }
  console.table(summary);
}
console.log('\nAll 120 headless runs passed with zero invariant violations!');
