/* Headless balance / crash harness. Run: node tools/sim.js [runs] */
'use strict';
require('../js/core.js');
require('../js/data.js');
require('../js/engine.js');
const GF = globalThis.GF;

function rngFor(seed) { return new GF.RNG(seed); }

function bestAbilityTarget(b, u) {
  const targets = GF.abilityTargets(b, u);
  if (!targets.length) return null;
  const ab = GF.ABILITIES[u.ability];
  const list = targets.map(id => GF.unitByUid(b, id)).filter(Boolean);
  if (ab.id === 'mend') {
    list.sort((a, c) => (a.hp / a.maxHp) - (c.hp / c.maxHp));
    return list[0].uid;
  }
  if (ab.id === 'aegis') return u.uid;
  list.sort((a, c) => GF.previewDamage(b, u, a, ab) - GF.previewDamage(b, u, c, ab));
  return list[list.length - 1].uid;
}

function autoPlayer(b, rng) {
  const u = GF.currentUnit(b);
  if (!u || u.side !== 'player' || b.status !== 'active') return;

  const abilityTarget = bestAbilityTarget(b, u);
  if (abilityTarget) {
    const ab = GF.ABILITIES[u.ability];
    const t = GF.unitByUid(b, abilityTarget);
    const worth = ab.id === 'mend'
      ? (t && t.hp < t.maxHp - 3)
      : true;
    if (worth) {
      const res = GF.useAbility(b, u.uid, abilityTarget);
      if (res.ok) { GF.endTurn(b); return; }
    }
  }

  const enemies = GF.aliveUnits(b, 'enemy');
  const inRange = enemies.filter(e => GF.inRange(b, u, e, u.range));
  if (inRange.length) {
    inRange.sort((a, c) => (a.hp + a.shield) - (c.hp + c.shield));
    GF.attack(b, u.uid, inRange[0].uid);
    GF.endTurn(b);
    return;
  }

  const reach = GF.reachable(b, u);
  let best = { q: u.q, r: u.r, d: 999, cost: 0 };
  for (const k in reach) {
    const p = reach[k];
    let d = 999;
    enemies.forEach(e => { d = Math.min(d, GF.hex.distance(p, e)); });
    if (d < best.d || (d === best.d && p.cost > best.cost)) {
      best = { q: p.q, r: p.r, d, cost: p.cost };
    }
  }
  if (best.q !== u.q || best.r !== u.r) {
    GF.moveUnit(b, u.uid, best.q, best.r);
    const after = enemies.filter(e => GF.inRange(b, u, e, u.range));
    if (after.length) {
      after.sort((a, c) => (a.hp + a.shield) - (c.hp + c.shield));
      GF.attack(b, u.uid, after[0].uid);
    }
  }
  GF.endTurn(b);
}

function pickReward(run, rng) {
  const ids = run.rewardOptions || [];
  if (!ids.length) return;
  GF.takeReward(run, ids[rng.int(ids.length)]);
}

function simulateRun(seed, squad, meta, opts) {
  opts = opts || {};
  const rng = rngFor(seed ^ 0xabcdef);
  const run = GF.createRun({ seed, squad, save: meta || {}, mods: opts.mods || [] });
  GF.startBattle(run);
  let guard = 0;
  while (run.phase !== 'over' && guard++ < 400) {
    const b = run.battle;
    if (!b) throw new Error('no battle');
    if (b.status === 'active') {
      const u = GF.currentUnit(b);
      if (!u) throw new Error('no current unit');
      if (u.side === 'player') autoPlayer(b, rng);
      else GF.runEnemyTurn(b);
      if (opts.roundGuard && guard > opts.roundGuard) break;
    } else {
      GF.finishBattle(run);
      if (run.phase === 'reward') {
        pickReward(run, rng);
        GF.startBattle(run);
      }
    }
    if (opts.roundTripAt === guard) {
      const copy = GF.hydrateRun(JSON.parse(JSON.stringify(run)));
      if (!copy.battle || copy.battle.units.length !== run.battle.units.length) {
        throw new Error('round trip lost battle state');
      }
    }
  }
  if (guard >= 400) run.stalled = true;
  return run;
}

function main() {
  const total = parseInt(process.argv[2] || '300', 10);
  const squads = [
    ['vanguard', 'ranger', 'tinker'],
    ['vanguard', 'warden', 'shade'],
    ['ranger', 'tinker', 'shade'],
    ['warden', 'ranger', 'shade'],
    ['vanguard', 'ranger', 'tinker', 'shade']
  ];
  const meta = {
    unlockedClasses: ['vanguard', 'ranger', 'tinker', 'warden', 'shade'],
    perks: { vitality: 1, might: 1, logistics: 1 },
    camp: ['training', 'arsenal', 'infirmary'],
    forge: ['slot4']
  };
  const stats = { runs: 0, wins: 0, stalls: 0, crashes: 0, battleReached: {}, cores: 0, score: 0, turns: 0 };
  const battleClears = [0, 0, 0, 0, 0, 0, 0];

  for (let i = 0; i < total; i++) {
    const squad = squads[i % squads.length];
    const useMeta = i % 2 === 1 ? meta : null;
    const mods = i >= 7 ? [GF.MODIFIERS[i % GF.MODIFIERS.length].id] : [];
    try {
      const run = simulateRun(1000 + i * 7717, squad, useMeta, {
        mods: mods,
        roundTripAt: 5 + (i % 7)
      });
      stats.runs++;
      stats.cores += run.coresEarned;
      stats.score += run.score;
      if (run.won) stats.wins++;
      if (run.stalled) stats.stalls++;
      for (let b = 1; b <= run.battlesCleared; b++) battleClears[b]++;
      if (!stats.battleReached[run.battleIndex]) stats.battleReached[run.battleIndex] = 0;
      stats.battleReached[run.battleIndex]++;
    } catch (err) {
      stats.crashes++;
      console.error('CRASH seed', 1000 + i * 7717, squad, err && err.stack || err);
      if (stats.crashes > 3) break;
    }
  }
  console.log('runs', stats.runs, 'winRate', (stats.wins / stats.runs * 100).toFixed(1) + '%',
    'stalls', stats.stalls, 'crashes', stats.crashes);
  console.log('avgCores', (stats.cores / stats.runs).toFixed(1),
    'avgScore', (stats.score / stats.runs).toFixed(0));
  console.log('battle clears', battleClears.slice(1));
  console.log('ended at battle', stats.battleReached);

  // Daily modifier sanity for a year of dates
  const start = new Date(2026, 0, 1, 12);
  for (let d = 0; d < 365; d++) {
    const dt = new Date(start);
    dt.setDate(dt.getDate() + d);
    const date = GF.dateString(dt);
    const mod = GF.dailyModifier(date);
    if (!mod || !mod.id) throw new Error('bad daily modifier ' + date);
  }
  console.log('daily modifiers OK for 365 days');
}

main();
