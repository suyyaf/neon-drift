/* HEXFORGE — deterministic battle + run engine. No DOM, no timers. */
(function (root) {
  'use strict';
  const GF = (root.GF = root.GF || {});
  const H = GF.hex;
  const TERR = [
    GF.TERRAIN.plain, GF.TERRAIN.rubble, GF.TERRAIN.cover,
    GF.TERRAIN.crystal, GF.TERRAIN.vent
  ];
  const BOSS_ABILITY = { name: 'SHOCKWAVE', cd: 3, radius: 3, dmg: 5 };

  GF.BOSS_ABILITY = BOSS_ABILITY;

  function terr(b, q, r) {
    const id = b.map.tiles[H.key(q, r)];
    return id === undefined ? null : TERR[id];
  }

  function hasMod(b, id) { return b.mods && b.mods.indexOf(id) !== -1; }
  function hasRelic(b, id) { return b.relics && b.relics.indexOf(id) !== -1; }
  function hasModId(mods, id) { return mods && mods.indexOf(id) !== -1; }

  GF.hasMod = hasMod;
  GF.hasRelic = hasRelic;

  function log(b, text, kind) {
    b.events.push({ text: text, kind: kind || 'info', t: Date.now() });
    if (b.events.length > 80) b.events.shift();
    if (b.events.length > 40) b.events.splice(0, b.events.length - 40);
  }

  function fx(b, type, q, r, extra) {
    const e = { type: type, q: q, r: r, t: Date.now() };
    if (extra) for (const k in extra) e[k] = extra[k];
    b.fx.push(e);
    if (b.fx.length > 40) b.fx.splice(0, b.fx.length - 40);
  }

  function unitAt(b, q, r) {
    for (let i = 0; i < b.units.length; i++) {
      const u = b.units[i];
      if (u.alive && u.q === q && u.r === r) return u;
    }
    return null;
  }

  GF.unitAt = unitAt;

  function unitByUid(b, uid) {
    for (let i = 0; i < b.units.length; i++) if (b.units[i].uid === uid) return b.units[i];
    return null;
  }

  GF.unitByUid = unitByUid;

  function aliveUnits(b, side) {
    return b.units.filter(function (u) { return u.alive && (!side || u.side === side); });
  }

  GF.aliveUnits = aliveUnits;

  function currentUnit(b) {
    if (!b || !b.order || !b.order.length) return null;
    return unitByUid(b, b.order[b.turn]);
  }

  GF.currentUnit = currentUnit;

  function unitKeyOf(u) { return H.key(u.q, u.r); }

  function occupied(b, q, r, ignore) {
    const u = unitAt(b, q, r);
    return !!(u && u !== ignore);
  }

  /* ---------------- map ---------------- */

  function buildTiles(radius) {
    const tiles = {};
    for (let q = -radius; q <= radius; q++) {
      for (let r = Math.max(-radius, -q - radius); r <= Math.min(radius, -q + radius); r++) {
        tiles[H.key(q, r)] = GF.TERRAIN.plain.id;
      }
    }
    return tiles;
  }

  function allTiles(tiles) {
    return Object.keys(tiles).map(function (k) { return H.parse(k); });
  }

  function connected(tiles, radius) {
    const start = H.key(0, 0);
    if (tiles[start] === undefined || tiles[start] === GF.TERRAIN.crystal.id) {
      const any = Object.keys(tiles).filter(function (k) { return tiles[k] !== GF.TERRAIN.crystal.id; })[0];
      if (!any) return false;
      return connectedFrom(tiles, any);
    }
    return connectedFrom(tiles, start);
  }

  function connectedFrom(tiles, startKey) {
    const seen = {};
    const queue = [startKey];
    seen[startKey] = true;
    while (queue.length) {
      const k = queue.shift();
      const p = H.parse(k);
      const ns = H.neighbors(p.q, p.r);
      for (let i = 0; i < ns.length; i++) {
        const nk = H.key(ns[i].q, ns[i].r);
        if (tiles[nk] === undefined || tiles[nk] === GF.TERRAIN.crystal.id) continue;
        if (seen[nk]) continue;
        seen[nk] = true;
        queue.push(nk);
      }
    }
    for (const k in tiles) {
      if (tiles[k] !== GF.TERRAIN.crystal.id && !seen[k]) return false;
    }
    return true;
  }

  GF.buildMap = function (radius, rng) {
    for (let attempt = 0; attempt < 24; attempt++) {
      const tiles = buildTiles(radius);
      const list = allTiles(tiles);
      const inner = list.filter(function (p) {
        // keep the two spawn bands clean so units are never boxed in
        return Math.abs(p.r) < radius - 1;
      });
      const shuffled = rng.shuffle(inner);
      const crystalCount = Math.max(2, Math.round(list.length * 0.05));
      const rubbleCount = Math.round(list.length * 0.09);
      const coverCount = Math.round(list.length * 0.07);
      const ventCount = Math.round(list.length * 0.05);
      let idx = 0;
      for (let i = 0; i < crystalCount && idx < shuffled.length; i++, idx++) {
        tiles[H.key(shuffled[idx].q, shuffled[idx].r)] = GF.TERRAIN.crystal.id;
      }
      for (let i = 0; i < rubbleCount && idx < shuffled.length; i++, idx++) {
        tiles[H.key(shuffled[idx].q, shuffled[idx].r)] = GF.TERRAIN.rubble.id;
      }
      for (let i = 0; i < coverCount && idx < shuffled.length; i++, idx++) {
        tiles[H.key(shuffled[idx].q, shuffled[idx].r)] = GF.TERRAIN.cover.id;
      }
      for (let i = 0; i < ventCount && idx < shuffled.length; i++, idx++) {
        tiles[H.key(shuffled[idx].q, shuffled[idx].r)] = GF.TERRAIN.vent.id;
      }
      const map = { radius: radius, tiles: tiles };
      if (connected(tiles, radius)) return map;
    }
    return { radius: radius, tiles: buildTiles(radius) };
  };

  function spreadIndices(len, count) {
    const out = [];
    if (count >= len) {
      for (let i = 0; i < len; i++) out.push(i);
      return out;
    }
    for (let i = 0; i < count; i++) {
      let idx = Math.round((i + 0.5) * len / count - 0.5);
      idx = GF.clamp(idx, 0, len - 1);
      while (out.indexOf(idx) !== -1) idx = (idx + 1) % len;
      out.push(idx);
    }
    out.sort(function (a, b) { return a - b; });
    return out;
  }

  function spawnTiles(map, side, count, radius) {
    const out = [];
    const rows = side === 'player'
      ? [radius, radius - 1, radius - 2, radius - 3]
      : [-radius, -radius + 1, -radius + 2, -radius + 3];
    for (let ri = 0; ri < rows.length && out.length < count; ri++) {
      const r = rows[ri];
      const row = [];
      for (let q = -radius; q <= radius; q++) {
        const k = H.key(q, r);
        if (map.tiles[k] === undefined) continue;
        if (map.tiles[k] === GF.TERRAIN.crystal.id) continue;
        row.push({ q: q, r: r });
      }
      row.sort(function (a, b) { return a.q - b.q; });
      const need = count - out.length;
      const idxs = spreadIndices(row.length, Math.min(need, row.length));
      idxs.forEach(function (i) {
        const p = row[i];
        if (!p) return;
        const dup = out.some(function (o) { return o.q === p.q && o.r === p.r; });
        if (!dup) out.push(p);
      });
      for (let i = 0; i < row.length && out.length < count; i++) {
        const p = row[i];
        const dup = out.some(function (o) { return o.q === p.q && o.r === p.r; });
        if (!dup) out.push(p);
      }
    }
    return out.slice(0, count);
  }

  GF.spawnTiles = spawnTiles;

  /* ---------------- units ---------------- */

  function heroUnit(clsId, index, save) {
    const c = GF.CLASSES[clsId] || GF.CLASSES.vanguard;
    const ab = GF.ABILITIES[c.ability];
    return {
      uid: 'p' + (index + 1),
      side: 'player',
      cls: c.id,
      name: c.name,
      tag: c.tag,
      glyph: c.glyph,
      color: c.color,
      hp: c.hp,
      maxHp: c.hp,
      armor: c.armor,
      move: c.move,
      range: c.range,
      dmg: c.dmg,
      speed: c.speed,
      ability: c.ability,
      abilityCd: 0,
      abilityCdMax: ab ? ab.cd : 2,
      shield: 0,
      statuses: {},
      q: 0,
      r: 0,
      alive: true,
      moved: false,
      acted: false
    };
  }

  function applyPerksToUnit(u, perks) {
    perks = perks || {};
    u.maxHp += (perks.vitality || 0) * 2;
    u.hp += (perks.vitality || 0) * 2;
    u.dmg += (perks.might || 0);
    u.armor += (perks.plating || 0);
    u.move += (perks.agility || 0);
  }

  function applyBuildingsToUnits(run, save) {
    const camp = (save && save.camp) || [];
    camp.forEach(function (id) {
      if (!id) return;
      const b = GF.BUILDING_BY_ID[id];
      if (b) b.apply(run);
    });
  }

  GF.maxSquad = function (save) {
    return 3 + ((save && save.forge && save.forge.indexOf('slot4') !== -1) ? 1 : 0);
  };

  GF.heroStats = function (clsId, save) {
    const u = heroUnit(clsId, 0, save);
    applyPerksToUnit(u, (save && save.perks) || {});
    const temp = {
      units: [u], coreMult: 1, postHealBonus: 0, cdReduction: 0,
      startRelic: false, rerolls: 0
    };
    applyBuildingsToUnits(temp, save);
    if (temp.cdReduction) u.abilityCdMax = Math.max(1, u.abilityCdMax - temp.cdReduction);
    return u;
  };

  /* ---------------- run ---------------- */

  GF.dailyModifier = function (dateStr) {
    const rng = new GF.RNG(GF.dailySeed(dateStr));
    return rng.pick(GF.MODIFIERS);
  };

  GF.createRun = function (opts) {
    opts = opts || {};
    const save = opts.save || {};
    const mods = opts.mods || [];
    const run = {
      seed: (opts.seed >>> 0) || 1,
      daily: !!opts.daily,
      dailyDate: opts.dailyDate || null,
      mods: mods.slice(),
      units: [],
      relics: [],
      rerolls: (save.perks && save.perks.logistics) || 0,
      postHealBonus: 0,
      coreMult: 1,
      cdReduction: 0,
      startRelic: false,
      battleIndex: 1,
      maxBattles: GF.MAX_BATTLES,
      kills: 0,
      battlesCleared: 0,
      coresEarned: 0,
      score: 0,
      phase: 'battle',
      won: false,
      battle: null,
      rewardOptions: [],
      rewardRolls: 0,
      createdAt: Date.now(),
      finishedAt: null
    };

    let squad = (opts.squad && opts.squad.length) ? opts.squad.slice() : ['vanguard', 'ranger', 'tinker'];
    const unlocked = save.unlockedClasses || ['vanguard', 'ranger', 'tinker'];
    squad = squad.filter(function (id, i) { return unlocked.indexOf(id) !== -1 && squad.indexOf(id) === i; });
    if (!squad.length) squad = ['vanguard'];
    const maxSlots = GF.maxSquad(save);
    if (squad.length > maxSlots) squad = squad.slice(0, maxSlots);
    run.squad = squad;

    squad.forEach(function (cls, i) {
      const u = heroUnit(cls, i, save);
      applyPerksToUnit(u, save.perks || {});
      run.units.push(u);
    });

    applyBuildingsToUnits(run, save);

    if (run.startRelic) {
      const rng = new GF.RNG((run.seed ^ 0x9e3779b9) >>> 0);
      const relic = rng.pick(GF.RELICS);
      if (relic) {
        relic.apply(run);
        run.relics.push(relic.id);
      }
    }

    if (hasModId(mods, 'bounty')) run.coreMult += 0.5;
    if (hasModId(mods, 'swarm')) run.coreMult += 0.25;

    run.score = GF.scoreRun(run);
    return run;
  };

  GF.hydrateRun = function (run) {
    if (!run) return run;
    run.rng = GF.hydrateRng(run.rng);
    if (!run.mods) run.mods = [];
    if (!run.relics) run.relics = [];
    if (run.postHealBonus === undefined) run.postHealBonus = 0;
    if (run.coreMult === undefined) run.coreMult = 1;
    if (run.cdReduction === undefined) run.cdReduction = 0;
    if (run.rerolls === undefined) run.rerolls = 0;
    if (!run.rewardOptions) run.rewardOptions = [];
    if (run.battle) {
      const b = run.battle;
      b.rng = GF.hydrateRng(b.rng);
      if (!b.events) b.events = [];
      if (!b.fx) b.fx = [];
      else b.fx = [];
      b.finalized = !!b.finalized;
      if (!b.relics) b.relics = [];
      if (!b.mods) b.mods = [];
    }
    return run;
  };

  GF.scoreRun = function (run) {
    return run.battlesCleared * 150 + run.kills * 15 + (run.won ? 500 : 0);
  };

  function earnCores(run, base) {
    const amount = Math.max(0, Math.round(base * run.coreMult));
    run.coresEarned += amount;
    return amount;
  }

  GF.earnCores = earnCores;

  /* ---------------- battle creation ---------------- */

  GF.createBattle = function (run) {
    const index = GF.clamp(run.battleIndex, 1, run.maxBattles);
    const encounter = GF.ENCOUNTERS[index - 1] || GF.ENCOUNTERS[0];
    const radius = index >= run.maxBattles ? 5 : 4;
    const rng = new GF.RNG((run.seed + index * 7919 + 17) >>> 0);
    const map = GF.buildMap(radius, rng);

    const b = {
      index: index,
      radius: radius,
      round: 1,
      turn: 0,
      phase: 'player',
      status: 'active',
      map: map,
      units: [],
      order: [],
      kills: 0,
      events: [],
      fx: [],
      relics: run.relics.slice(),
      mods: run.mods.slice(),
      rng: new GF.RNG((run.seed + index * 104729) >>> 0),
      guardianUsed: false,
      finalized: false,
      label: encounter.label
    };

    const pSpawns = spawnTiles(map, 'player', run.units.length, radius);
    run.units.forEach(function (ru, i) {
      const u = GF.clone(ru);
      u.q = pSpawns[i] ? pSpawns[i].q : 0;
      u.r = pSpawns[i] ? pSpawns[i].r : 0;
      u.alive = true;
      u.shield = 0;
      u.statuses = {};
      u.moved = false;
      u.acted = false;
      u.abilityCd = 0;
      b.units.push(u);
    });

    const enemyIds = encounter.enemies.slice();
    if (hasMod(b, 'swarm')) enemyIds.push('crawler');
    const eSpawns = spawnTiles(map, 'enemy', enemyIds.length, radius);
    enemyIds.forEach(function (id, i) {
      const def = GF.ENEMIES[id];
      if (!def) return;
      const e = {
        uid: 'e' + (i + 1),
        side: 'enemy',
        cls: def.id,
        name: def.name,
        tag: def.tag,
        glyph: def.glyph,
        color: def.color,
        hp: def.hp,
        maxHp: def.hp,
        armor: def.armor,
        move: def.move,
        range: def.range,
        dmg: def.dmg,
        speed: def.speed,
        boss: !!def.boss,
        ability: def.ability || null,
        abilityCd: def.boss ? 2 : 0,
        abilityCdMax: 3,
        shield: 0,
        statuses: {},
        q: eSpawns[i] ? eSpawns[i].q : 0,
        r: eSpawns[i] ? eSpawns[i].r : 0,
        alive: true,
        moved: false,
        acted: false
      };
      if (hasMod(b, 'frenzy')) {
        e.dmg += 1;
        e.speed += 1;
      }
      b.units.push(e);
    });

    if (hasMod(b, 'thin_air')) {
      b.units.forEach(function (u) { if (u.range > 1) u.range = Math.max(1, u.range - 1); });
    }
    if (hasRelic(b, 'rally')) {
      b.units.forEach(function (u) { if (u.side === 'player') u.shield = 3; });
    }

    b.order = computeOrder(b);
    b.turn = 0;
    beginTurn(b);
    log(b, 'Battle ' + index + ' of ' + run.maxBattles + ' — ' + encounter.label, 'system');
    return b;
  };

  function computeOrder(b) {
    return b.units
      .filter(function (u) { return u.alive; })
      .sort(function (a, c) {
        if (c.speed !== a.speed) return c.speed - a.speed;
        if (a.side !== c.side) return a.side === 'player' ? -1 : 1;
        return a.uid < c.uid ? -1 : 1;
      })
      .map(function (u) { return u.uid; });
  }

  function beginTurn(b) {
    const u = currentUnit(b);
    if (!u) return;
    u.moved = false;
    u.acted = false;
    u.abilityCd = Math.max(0, (u.abilityCd || 0) - 1);
    b.phase = u.side === 'player' ? 'player' : 'enemy';
    if (u.statuses.stun > 0) {
      log(b, u.name + ' is stunned and loses the turn.', 'warn');
    }
  }

  /* ---------------- damage / heal / death ---------------- */

  GF.previewDamage = function (b, attacker, target, ability) {
    if (!attacker || !target) return 0;
    let dmg = (ability && ability.dmg != null) ? ability.dmg : attacker.dmg;
    if (ability && attacker.side === 'player' && hasRelic(b, 'focus')) dmg += 2;
    if (attacker.side === 'player' && hasRelic(b, 'executioner') &&
        target.hp <= target.maxHp / 2 && (!ability || ability.dmg != null)) dmg += 3;
    if (!(ability && ability.ignoreArmor)) dmg -= target.armor;
    const t = terr(b, target.q, target.r);
    if (t && t.cover && !(ability && ability.ignoreCover)) {
      let red = 2;
      if (hasRelic(b, 'bulwark')) red += 2;
      if (hasMod(b, 'ashfog')) red += 2;
      dmg -= red;
    }
    if (target.statuses.mark > 0) dmg += 2;
    if (hasMod(b, 'glass')) dmg += 1;
    if (attacker.statuses.weaken > 0) dmg -= 2;
    return Math.max(1, dmg);
  };

  function heal(b, target, amount) {
    if (!target.alive) return 0;
    const before = target.hp;
    target.hp = Math.min(target.maxHp, target.hp + amount);
    const gained = target.hp - before;
    if (gained > 0) {
      fx(b, 'heal', target.q, target.r, { amount: gained });
      log(b, target.name + ' recovers ' + gained + ' HP.', 'good');
    }
    return gained;
  }

  function hurt(b, target, amount, source, opts) {
    opts = opts || {};
    if (!target.alive || b.status !== 'active') return 0;
    let remaining = Math.max(0, amount);
    let blocked = 0;
    if (target.shield > 0) {
      blocked = Math.min(target.shield, remaining);
      target.shield -= blocked;
      remaining -= blocked;
    }
    if (remaining > 0) target.hp -= remaining;
    fx(b, 'dmg', target.q, target.r, {
      amount: remaining,
      blocked: blocked,
      kill: target.hp <= 0,
      side: target.side
    });

    if (target.hp <= 0) {
      if (target.side === 'player' && hasRelic(b, 'guardian') && !b.guardianUsed) {
        b.guardianUsed = true;
        target.hp = 5;
        fx(b, 'shield', target.q, target.r, { amount: 5 });
        log(b, 'Guardian Angel pulls ' + target.name + ' back with 5 HP!', 'epic');
      } else {
        kill(b, target, source);
      }
    }
    return remaining;
  }

  function kill(b, target, source) {
    target.alive = false;
    target.hp = 0;
    fx(b, 'death', target.q, target.r, { side: target.side });
    log(b, target.name + ' is destroyed.', target.side === 'enemy' ? 'good' : 'bad');

    if (target.side === 'enemy' && source && source.side === 'player') {
      b.kills += 1;
      if (hasRelic(b, 'vampiric') && source.alive) heal(b, source, 2);
    }
    if (hasMod(b, 'bloodlust') && source && source.alive) heal(b, source, 1);
    checkEnd(b);
  }

  function checkEnd(b) {
    if (b.status !== 'active') return;
    if (!aliveUnits(b, 'enemy').length) {
      b.status = 'won';
      b.phase = 'over';
      log(b, 'All hostiles down. Field secured.', 'good');
    } else if (!aliveUnits(b, 'player').length) {
      b.status = 'lost';
      b.phase = 'over';
      log(b, 'The squad has fallen.', 'bad');
    }
  }

  GF.checkEnd = checkEnd;

  /* ---------------- targeting ---------------- */

  function hasLOS(b, a, target) {
    if (a.q === target.q && a.r === target.r) return true;
    const line = H.line(a, target);
    for (let i = 1; i < line.length - 1; i++) {
      const k = H.key(line[i].q, line[i].r);
      const id = b.map.tiles[k];
      if (id === GF.TERRAIN.crystal.id) return false;
    }
    return true;
  }

  GF.hasLOS = hasLOS;

  function inRange(b, a, target, range) {
    return H.distance(a, target) <= range && hasLOS(b, a, target);
  }

  GF.inRange = inRange;

  GF.reachable = function (b, u) {
    const startKey = unitKeyOf(u);
    const reach = {};
    reach[startKey] = { cost: 0, parent: null, q: u.q, r: u.r };
    const open = [{ q: u.q, r: u.r, cost: 0 }];
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].cost < open[bi].cost) bi = i;
      const cur = open.splice(bi, 1)[0];
      const ck = H.key(cur.q, cur.r);
      if (!reach[ck] || cur.cost > reach[ck].cost) continue;
      const ns = H.neighbors(cur.q, cur.r);
      for (let i = 0; i < ns.length; i++) {
        const nq = ns[i].q, nr = ns[i].r;
        const nk = H.key(nq, nr);
        const t = terr(b, nq, nr);
        if (!t || t.block) continue;
        if (occupied(b, nq, nr, u)) continue;
        const nc = cur.cost + t.move;
        if (nc > u.move) continue;
        if (!reach[nk] || nc < reach[nk].cost) {
          reach[nk] = { cost: nc, parent: ck, q: nq, r: nr };
          open.push({ q: nq, r: nr, cost: nc });
        }
      }
    }
    return reach;
  };

  GF.moveKeys = function (b, u) {
    if (!b || b.status !== 'active' || !u || u.moved || u.acted || u.statuses.stun > 0) return {};
    const r = GF.reachable(b, u);
    const out = {};
    for (const k in r) {
      if (k !== unitKeyOf(u)) out[k] = r[k];
    }
    return out;
  };

  function freeAdjacentTo(b, target) {
    const ns = H.neighbors(target.q, target.r);
    for (let i = 0; i < ns.length; i++) {
      const t = terr(b, ns[i].q, ns[i].r);
      if (!t || t.block) continue;
      if (!occupied(b, ns[i].q, ns[i].r)) return ns[i];
    }
    return null;
  }

  /* ---------------- player actions ---------------- */

  GF.moveUnit = function (b, uid, q, r) {
    const u = unitByUid(b, uid);
    if (!b || b.status !== 'active') return { ok: false, error: 'Battle is over.' };
    if (!u || u.side !== 'player' || currentUnit(b) !== u) return { ok: false, error: 'Not this unit\'s turn.' };
    if (u.moved) return { ok: false, error: 'Already moved this turn.' };
    if (u.acted) return { ok: false, error: 'Already acted this turn.' };
    if (u.statuses.stun > 0) return { ok: false, error: 'Stunned.' };
    const reach = GF.moveKeys(b, u);
    if (!reach[H.key(q, r)]) return { ok: false, error: 'Cannot reach that tile.' };
    const from = { q: u.q, r: u.r };
    u.q = q;
    u.r = r;
    u.moved = true;
    fx(b, 'move', q, r, { fromQ: from.q, fromR: from.r });
    log(b, u.name + ' moves.', 'info');
    return { ok: true };
  };

  GF.attack = function (b, uid, targetUid) {
    const u = unitByUid(b, uid);
    const target = unitByUid(b, targetUid);
    if (!b || b.status !== 'active') return { ok: false, error: 'Battle is over.' };
    if (!u || currentUnit(b) !== u || u.side !== 'player') return { ok: false, error: 'Not this unit\'s turn.' };
    if (u.acted) return { ok: false, error: 'Already acted this turn.' };
    if (u.statuses.stun > 0) return { ok: false, error: 'Stunned.' };
    if (!target || !target.alive || target.side === u.side) return { ok: false, error: 'Invalid target.' };
    if (!inRange(b, u, target, u.range)) return { ok: false, error: 'Target out of range or line of sight.' };

    const dmg = GF.previewDamage(b, u, target, null);
    log(b, u.name + ' hits ' + target.name + ' for ' + dmg + '.', 'info');
    hurt(b, target, dmg, u);
    u.acted = true;
    return { ok: true, dmg: dmg };
  };

  function cleanse(target) {
    if (target.statuses) target.statuses.burn = 0;
  }

  GF.abilityTargets = function (b, u) {
    const ab = GF.ABILITIES[u.ability];
    if (!ab || u.abilityCd > 0 || u.acted || u.statuses.stun > 0) return [];
    if (ab.target === 'self') return [u.uid];
    const out = [];
    b.units.forEach(function (t) {
      if (!t.alive) return;
      if (ab.target === 'ally') {
        if (t.side !== u.side) return;
        if (!inRange(b, u, t, ab.range)) return;
        out.push(t.uid);
      } else {
        if (t.side === u.side) return;
        if (!inRange(b, u, t, ab.range)) return;
        if (ab.teleport && !freeAdjacentTo(b, t)) return;
        out.push(t.uid);
      }
    });
    return out;
  };

  GF.useAbility = function (b, uid, targetUid) {
    const u = unitByUid(b, uid);
    if (!b || b.status !== 'active') return { ok: false, error: 'Battle is over.' };
    if (!u || currentUnit(b) !== u || u.side !== 'player') return { ok: false, error: 'Not this unit\'s turn.' };
    if (u.acted) return { ok: false, error: 'Already acted this turn.' };
    if (u.statuses.stun > 0) return { ok: false, error: 'Stunned.' };
    const ab = GF.ABILITIES[u.ability];
    if (!ab) return { ok: false, error: 'No ability.' };
    if (u.abilityCd > 0) return { ok: false, error: 'Ability on cooldown.' };
    if (GF.abilityTargets(b, u).indexOf(targetUid) === -1) return { ok: false, error: 'Invalid ability target.' };

    const target = unitByUid(b, targetUid);
    let didSomething = false;

    if (ab.id === 'bash') {
      const dmg = GF.previewDamage(b, u, target, ab);
      log(b, u.name + ' bashes ' + target.name + ' for ' + dmg + '.', 'info');
      target.statuses.stun = Math.max(target.statuses.stun || 0, 1);
      hurt(b, target, dmg, u);
      fx(b, 'stun', target.q, target.r, {});
      didSomething = true;
    } else if (ab.id === 'pierce' || ab.id === 'shadowstep') {
      if (ab.teleport) {
        const spot = freeAdjacentTo(b, target);
        if (spot) {
          const old = { q: u.q, r: u.r };
          u.q = spot.q;
          u.r = spot.r;
          fx(b, 'blink', spot.q, spot.r, { fromQ: old.q, fromR: old.r });
          log(b, u.name + ' blinks beside ' + target.name + '.', 'info');
        }
      }
      const dmg = GF.previewDamage(b, u, target, ab);
      log(b, u.name + ' uses ' + ab.name + ' on ' + target.name + ' for ' + dmg + '.', 'info');
      hurt(b, target, dmg, u);
      didSomething = true;
    } else if (ab.id === 'mend') {
      heal(b, target, ab.heal);
      if (ab.cleanse) cleanse(target);
      log(b, u.name + ' mends ' + target.name + '.', 'good');
      didSomething = true;
    } else if (ab.id === 'aegis') {
      const allies = b.units.filter(function (t) {
        return t.alive && t.side === 'player' && H.distance(u, t) <= ab.radius;
      });
      allies.forEach(function (t) {
        t.shield += ab.shield;
        fx(b, 'shield', t.q, t.r, { amount: ab.shield });
      });
      log(b, u.name + ' grants ' + ab.shield + ' shield to ' + allies.length + ' allies.', 'good');
      didSomething = true;
    }

    if (!didSomething) return { ok: false, error: 'Nothing happened.' };
    u.acted = true;
    u.abilityCd = u.abilityCdMax;
    return { ok: true };
  };

  GF.endTurn = function (b) {
    if (!b || b.status !== 'active') return;
    const u = currentUnit(b);
    if (u && u.alive) {
      const t = terr(b, u.q, u.r);
      if (t && t.id === GF.TERRAIN.vent.id) {
        const ventDmg = 2 + (hasMod(b, 'ember_rain') ? 2 : 0);
        log(b, u.name + ' is scorched by a vent for ' + ventDmg + '.', 'warn');
        hurt(b, u, ventDmg, null);
      }
      if (u.alive && u.statuses.burn > 0) {
        const burnDmg = 2;
        u.statuses.burn -= 1;
        log(b, u.name + ' burns for ' + burnDmg + '.', 'warn');
        hurt(b, u, burnDmg, null);
      }
      if (u.alive) {
        ['mark', 'weaken', 'empower'].forEach(function (s) {
          if (u.statuses[s] > 0) u.statuses[s] -= 1;
        });
        if (u.statuses.stun > 0) u.statuses.stun -= 1;
      }
    }
    if (b.status !== 'active') return;
    advance(b);
  };

  function advance(b) {
    if (!b.order.length) return;
    let guard = 0;
    do {
      b.turn += 1;
      if (b.turn >= b.order.length) {
        b.turn = 0;
        b.round += 1;
        b.order = computeOrder(b);
        if (!b.order.length) return;
      }
      guard += 1;
    } while (guard < 80 && (!currentUnit(b) || !currentUnit(b).alive));
    beginTurn(b);
  }

  /* ---------------- enemy AI ---------------- */

  function targetScore(b, u, t) {
    const dmg = GF.previewDamage(b, u, t);
    let score = dmg * 3 - t.hp;
    if (dmg >= t.hp + (t.shield || 0)) score += 60;
    if (t.cls === 'tinker') score += 10;
    if (t.cls === 'ranger') score += 7;
    if (t.cls === 'shade') score += 6;
    return score;
  }

  function bestTargetAt(b, u, q, r) {
    let best = null, bestScore = -Infinity;
    const players = aliveUnits(b, 'player');
    for (let i = 0; i < players.length; i++) {
      const t = players[i];
      if (H.distance({ q: q, r: r }, t) > u.range) continue;
      if (!hasLOS(b, { q: q, r: r }, t)) continue;
      const sc = targetScore(b, u, t);
      if (sc > bestScore) { bestScore = sc; best = t; }
    }
    return best;
  }

  function nearestPlayerDist(b, q, r) {
    const players = aliveUnits(b, 'player');
    let best = 999;
    players.forEach(function (p) {
      const d = H.distance({ q: q, r: r }, p);
      if (d < best) best = d;
    });
    return best;
  }

  function placeUnit(b, u, q, r) {
    const from = { q: u.q, r: u.r };
    u.q = q;
    u.r = r;
    u.moved = true;
    fx(b, 'move', q, r, { fromQ: from.q, fromR: from.r });
    log(b, u.name + ' advances.', 'info');
  }

  GF.runEnemyTurn = function (b) {
    const u = currentUnit(b);
    if (!b || b.status !== 'active' || !u || u.side !== 'enemy') return;
    if (u.statuses.stun > 0) {
      GF.endTurn(b);
      return;
    }

    // Boss shockwave: hit the whole clustered squad.
    if (u.boss && u.abilityCd <= 0) {
      const inBlast = aliveUnits(b, 'player').filter(function (t) {
        return H.distance(u, t) <= BOSS_ABILITY.radius;
      });
      if (inBlast.length >= 2) {
        log(b, u.name + ' unleashes SHOCKWAVE.', 'warn');
        fx(b, 'shock', u.q, u.r, { radius: BOSS_ABILITY.radius });
        inBlast.forEach(function (t) {
          const dmg = GF.previewDamage(b, u, t, { dmg: BOSS_ABILITY.dmg, ignoreCover: true });
          hurt(b, t, dmg, u);
        });
        u.abilityCd = BOSS_ABILITY.cd;
        u.acted = true;
        GF.endTurn(b);
        return;
      }
    }

    let target = bestTargetAt(b, u, u.q, u.r);
    if (!target) {
      const reach = GF.reachable(b, u);
      let best = { q: u.q, r: u.r, score: -Infinity };
      for (const k in reach) {
        const p = reach[k];
        const t = bestTargetAt(b, u, p.q, p.r);
        let score;
        if (t) {
          score = 200 + targetScore(b, u, t) - p.cost * 0.5;
        } else {
          score = -nearestPlayerDist(b, p.q, p.r) * 18 - p.cost * 0.5;
        }
        const tr = terr(b, p.q, p.r);
        if (tr && tr.cover) score += 8;
        if (tr && tr.id === GF.TERRAIN.vent.id) score -= 25;
        if (score > best.score) best = { q: p.q, r: p.r, score: score };
      }
      if (best.q !== u.q || best.r !== u.r) placeUnit(b, u, best.q, best.r);
      target = bestTargetAt(b, u, u.q, u.r);
    }

    if (target && u.alive && b.status === 'active') {
      const dmg = GF.previewDamage(b, u, target, null);
      log(b, u.name + ' strikes ' + target.name + ' for ' + dmg + '.', 'bad');
      hurt(b, target, dmg, u);
      u.acted = true;
    }
    GF.endTurn(b);
  };

  /* ---------------- rewards / run progression ---------------- */

  function weightedPick(rng, pool) {
    let total = 0;
    const weights = pool.map(function (r) {
      const w = r.rarity === 'epic' ? 2 : r.rarity === 'rare' ? 4 : 8;
      total += w;
      return w;
    });
    let roll = rng.next() * total;
    for (let i = 0; i < pool.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  GF.rollRewards = function (run, n) {
    n = n || 3;
    const rollNo = run.rewardRolls || 0;
    run.rewardRolls = rollNo + 1;
    const rng = new GF.RNG((run.seed + run.battleIndex * 104729 + run.battlesCleared * 31 + run.relics.length * 7 + rollNo * 7717) >>> 0);
    let pool = GF.RELICS.filter(function (r) { return run.relics.indexOf(r.id) === -1; });
    const out = [];
    while (out.length < n && pool.length) {
      const chosen = weightedPick(rng, pool);
      out.push(chosen.id);
      pool = pool.filter(function (r) { return r.id !== chosen.id; });
    }
    const specials = ['rest', 'cache'];
    while (out.length < n) {
      const id = specials[out.length % specials.length];
      if (out.indexOf(id) === -1) out.push(id);
      else out.push('rest');
    }
    run.rewardOptions = out;
    return out;
  };

  GF.rerollRewards = function (run) {
    if (run.rerolls <= 0) return false;
    run.rerolls -= 1;
    GF.rollRewards(run, 3);
    return true;
  };

  GF.takeReward = function (run, id) {
    const special = GF.SPECIAL_REWARDS[id];
    if (special) {
      if (id === 'rest') {
        run.units.forEach(function (u) {
          if (u.hp > 0) u.hp = Math.min(u.maxHp, u.hp + 6);
        });
      } else if (id === 'cache') {
        earnCores(run, 12);
      }
    } else {
      const relic = GF.RELIC_BY_ID[id];
      if (relic && run.relics.indexOf(id) === -1) {
        relic.apply(run);
        run.relics.push(id);
      }
    }
    run.rewardOptions = [];
    run.phase = 'battle';
    return run;
  };

  GF.startBattle = function (run) {
    run.phase = 'battle';
    run.battle = GF.createBattle(run);
    return run.battle;
  };

  GF.finishBattle = function (run) {
    const b = run.battle;
    if (!b || b.finalized) return run;
    b.finalized = true;
    const won = b.status === 'won';

    b.units.forEach(function (bu) {
      if (bu.side !== 'player') return;
      const ru = run.units.filter(function (x) { return x.uid === bu.uid; })[0];
      if (!ru) return;
      if (bu.alive) {
        ru.hp = Math.max(1, Math.min(ru.maxHp, bu.hp));
      } else {
        ru.hp = 0;
      }
    });

    if (!won) {
      run.won = false;
      run.phase = 'over';
      run.score = GF.scoreRun(run);
      run.finishedAt = Date.now();
      return run;
    }

    run.battlesCleared += 1;
    run.kills += b.kills;
    let coreReward = 6 + b.index * 2;
    if (b.index === 3) coreReward += 10;
    if (b.index === run.maxBattles) coreReward += 25;
    if (hasRelic(b, 'lodestone')) coreReward += 3;
    earnCores(run, coreReward);

    const healPct = GF.clamp(0.18 + run.postHealBonus, 0, 0.8);
    run.units.forEach(function (u) {
      if (u.hp > 0) {
        u.hp = Math.min(u.maxHp, u.hp + Math.max(1, Math.ceil(u.maxHp * healPct)));
      } else {
        u.hp = Math.max(1, Math.round(u.maxHp * 0.3));
      }
    });

    if (b.index >= run.maxBattles) {
      run.won = true;
      run.phase = 'over';
      earnCores(run, 20);
      run.score = GF.scoreRun(run);
      run.finishedAt = Date.now();
      return run;
    }

    run.battleIndex += 1;
    run.phase = 'reward';
    GF.rollRewards(run, 3);
    run.score = GF.scoreRun(run);
    return run;
  };

  GF.abandonRun = function (run) {
    run.phase = 'over';
    run.won = false;
    run.score = GF.scoreRun(run);
    run.finishedAt = Date.now();
    return run;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = GF;
})(typeof globalThis !== 'undefined' ? globalThis : this);
