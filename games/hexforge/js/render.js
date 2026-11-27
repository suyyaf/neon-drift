/* HEXFORGE — canvas renderer. Ambient menu art + the hex battlefield. */
(function (root) {
  'use strict';
  const GF = (root.GF = root.GF || {});
  const H = GF.hex;

  const Render = GF.Render = {
    canvas: null,
    ctx: null,
    battle: null,
    hover: null,
    size: 0,
    ox: 0,
    oy: 0,
    radius: 4,
    boardTop: 0,
    boardBottom: 0,
    embers: [],
    motes: [],
    reduced: false,
    dpr: 1,
    lastShake: 0
  };

  const TILE_FILL = {
    0: '#0e1720',
    1: '#151b22',
    2: '#102219',
    3: '#1c1530',
    4: '#241310'
  };
  const TILE_STROKE = {
    0: 'rgba(96,132,156,0.22)',
    1: 'rgba(112,104,92,0.30)',
    2: 'rgba(111,227,196,0.34)',
    3: 'rgba(198,166,255,0.42)',
    4: 'rgba(255,107,107,0.40)'
  };

  Render.init = function (canvas) {
    Render.canvas = canvas;
    Render.ctx = canvas.getContext('2d');
    Render.reduced = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    Render.resize();
    Render.buildMotes();
    root.addEventListener('resize', function () { Render.resize(); });
    if (root.matchMedia) {
      const mq = root.matchMedia('(prefers-reduced-motion: reduce)');
      if (mq.addEventListener) mq.addEventListener('change', function (e) { Render.reduced = e.matches; });
    }
  };

  Render.buildMotes = function () {
    Render.motes = [];
    for (let i = 0; i < 56; i++) {
      Render.motes.push({
        x: Math.random(), y: Math.random(),
        r: 0.5 + Math.random() * 1.8,
        sp: 0.006 + Math.random() * 0.022,
        drift: (Math.random() - 0.5) * 0.01,
        a: 0.12 + Math.random() * 0.4,
        hue: Math.random() < 0.2 ? 'cyan' : 'amber'
      });
    }
  };

  Render.resize = function () {
    if (!Render.canvas) return;
    Render.dpr = Math.min(2, root.devicePixelRatio || 1);
    const w = root.innerWidth, h = root.innerHeight;
    Render.canvas.width = Math.round(w * Render.dpr);
    Render.canvas.height = Math.round(h * Render.dpr);
    Render.canvas.style.width = w + 'px';
    Render.canvas.style.height = h + 'px';
    Render.vw = w;
    Render.vh = h;
    if (Render.battle) Render.layout();
  };

  Render.setBattle = function (b) {
    Render.battle = b;
    Render.hover = null;
    if (b) Render.layout();
  };

  Render.boardBounds = function () {
    const turnbar = document.getElementById('turnbar');
    const panel = document.getElementById('unitpanel');
    const topbar = document.getElementById('topbar');
    let top = 12, bottom = Render.vh - 16;
    if (topbar && !topbar.classList.contains('hidden')) {
      top = topbar.getBoundingClientRect().bottom + 6;
    }
    if (turnbar && !turnbar.classList.contains('hidden')) {
      top = turnbar.getBoundingClientRect().bottom + 6;
    }
    if (panel && !panel.classList.contains('hidden')) {
      bottom = panel.getBoundingClientRect().top - 10;
    }
    return { top: top, bottom: bottom };
  };

  Render.layout = function () {
    const b = Render.battle;
    if (!b) return;
    const bounds = Render.boardBounds();
    Render.boardTop = bounds.top;
    Render.boardBottom = bounds.bottom;
    const w = Render.vw - 28;
    const h = Math.max(120, bounds.bottom - bounds.top);
    const R = b.radius;
    const sizeW = w / (Math.sqrt(3) * (2 * R + 1) + 0.9);
    const sizeH = h / (3 * R + 2 + 0.9);
    Render.size = Math.max(15, Math.min(58, Math.min(sizeW, sizeH)));
    Render.radius = R;
    Render.ox = Render.vw / 2;
    Render.oy = bounds.top + h / 2;
  };

  Render.toScreen = function (q, r) {
    const p = H.toPixel(q, r, Render.size);
    return { x: Render.ox + p.x, y: Render.oy + p.y };
  };

  Render.pick = function (clientX, clientY) {
    const b = Render.battle;
    if (!b || !Render.size) return null;
    const x = clientX - Render.ox;
    const y = clientY - Render.oy;
    const h = H.fromPixel(x, y, Render.size);
    if (b.map.tiles[H.key(h.q, h.r)] === undefined) return null;
    return h;
  };

  function pathHex(ctx, cx, cy, size) {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = Math.PI / 180 * (60 * i + 30);
      const x = cx + Math.cos(a) * size;
      const y = cy + Math.sin(a) * size;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  }

  Render.frame = function (now) {
    if (!Render.ctx) return;
    const ctx = Render.ctx;
    ctx.setTransform(Render.dpr, 0, 0, Render.dpr, 0, 0);
    drawAmbient(ctx, now);

    const b = Render.battle;
    if (!b) {
      drawMenuArt(ctx, now);
      return;
    }
    Render.layout();

    ctx.save();
    // subtle screen shake from recent hits
    if (!Render.reduced) {
      let shake = 0;
      for (let i = b.fx.length - 1; i >= 0; i--) {
        const e = b.fx[i];
        if (e.type === 'dmg' || e.type === 'shock') {
          const age = Date.now() - e.t;
          if (age < 320) shake = Math.max(shake, (1 - age / 320) * (e.type === 'shock' ? 7 : 3));
        }
      }
      if (shake > 0.1) {
        ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      }
    }

    drawBoardGlow(ctx, b, now);
    drawTiles(ctx, b, now);
    drawHighlights(ctx, b, now);
    drawFxGround(ctx, b, now);
    drawUnits(ctx, b, now);
    drawAim(ctx, b, now);
    drawFxAir(ctx, b, now);
    drawHover(ctx, b, now);
    ctx.restore();
  };

  /* ---------------- ambient ---------------- */

  function drawAmbient(ctx, now) {
    const w = Render.vw, h = Render.vh;
    const g = ctx.createRadialGradient(w * 0.5, h * 0.35, 40, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
    g.addColorStop(0, '#0d1520');
    g.addColorStop(0.55, '#080d14');
    g.addColorStop(1, '#05080c');
    ctx.fillStyle = g;
    ctx.fillRect(-20, -20, w + 40, h + 40);

    const t = Render.reduced ? 0 : now / 1000;
    for (let i = 0; i < Render.motes.length; i++) {
      const m = Render.motes[i];
      const x = (m.x + t * m.drift * 0.12) % 1;
      const y = (m.y - t * m.sp) % 1;
      const px = (x < 0 ? x + 1 : x) * w;
      const py = (y < 0 ? y + 1 : y) * h;
      const pulse = 0.65 + 0.35 * Math.sin(t * 1.4 + i);
      ctx.beginPath();
      ctx.arc(px, py, m.r, 0, Math.PI * 2);
      ctx.fillStyle = m.hue === 'cyan'
        ? 'rgba(111,227,196,' + (m.a * pulse * 0.55) + ')'
        : 'rgba(255,179,92,' + (m.a * pulse) + ')';
      ctx.fill();
    }
  }

  function drawMenuArt(ctx, now) {
    const t = Render.reduced ? 0 : now / 1000;
    const w = Render.vw, h = Render.vh;
    const cx = w * 0.74, cy = h * 0.42;
    const size = Math.min(w, h) * 0.22;
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.strokeStyle = '#ffb35c';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      const s = size * (1 + i * 0.65);
      const rot = t * (0.035 + i * 0.02) * (i % 2 ? -1 : 1);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 180 * (60 * k + 30);
        const x = Math.cos(a) * s, y = Math.sin(a) * s;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // a few slow drifting sparks
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const x = (cx + Math.sin(t * 0.25 + i * 1.7) * size * 1.7);
      const y = (cy - ((t * 24 + i * 37) % (h * 0.8)) + h * 0.35);
      ctx.globalAlpha = 0.18 + 0.22 * (0.5 + 0.5 * Math.sin(t * 2 + i));
      ctx.fillStyle = i % 4 === 0 ? '#6fe3c4' : '#ffb35c';
      ctx.fillRect(x, y, 2, 2);
    }
    ctx.restore();
  }

  /* ---------------- battlefield ---------------- */

  function drawBoardGlow(ctx, b, now) {
    const R = b.radius;
    const glowR = Render.size * Math.sqrt(3) * (2 * R + 1) * 0.5;
    const g = ctx.createRadialGradient(Render.ox, Render.oy, 10, Render.ox, Render.oy, glowR);
    g.addColorStop(0, 'rgba(255,179,92,0.055)');
    g.addColorStop(0.6, 'rgba(111,227,196,0.02)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(Render.ox - glowR, Render.oy - glowR, glowR * 2, glowR * 2);
  }

  function drawTiles(ctx, b, now) {
    const size = Render.size;
    const t = Render.reduced ? 0 : now / 1000;
    const keys = Object.keys(b.map.tiles);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const p = H.parse(k);
      const type = b.map.tiles[k];
      const s = Render.toScreen(p.q, p.r);
      const inset = size * 0.955;
      pathHex(ctx, s.x, s.y, inset);
      ctx.fillStyle = TILE_FILL[type] || TILE_FILL[0];
      ctx.fill();
      ctx.lineWidth = type === 3 ? 1.8 : 1;
      ctx.strokeStyle = TILE_STROKE[type] || TILE_STROKE[0];
      ctx.stroke();

      if (type === 2) {
        // cover: two stacked plates
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.strokeStyle = '#6fe3c4';
        ctx.lineWidth = 2;
        const off = size * 0.22;
        ctx.beginPath();
        ctx.moveTo(s.x - off, s.y + size * 0.12);
        ctx.lineTo(s.x, s.y - size * 0.16);
        ctx.lineTo(s.x + off, s.y + size * 0.12);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(s.x - off, s.y + size * 0.38);
        ctx.lineTo(s.x, s.y + size * 0.10);
        ctx.lineTo(s.x + off, s.y + size * 0.38);
        ctx.stroke();
        ctx.restore();
      } else if (type === 3) {
        // crystal shards
        ctx.save();
        ctx.globalAlpha = 0.75;
        ctx.fillStyle = 'rgba(198,166,255,0.30)';
        ctx.strokeStyle = 'rgba(216,196,255,0.8)';
        ctx.lineWidth = 1.2;
        for (let j = 0; j < 3; j++) {
          const a = -Math.PI / 2 + j * 2.1;
          const px = s.x + Math.cos(a) * size * 0.22;
          const py = s.y + Math.sin(a) * size * 0.2;
          ctx.beginPath();
          ctx.moveTo(px, py - size * 0.34);
          ctx.lineTo(px + size * 0.13, py + size * 0.09);
          ctx.lineTo(px - size * 0.13, py + size * 0.09);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      } else if (type === 4) {
        const pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + p.q);
        ctx.save();
        const g = ctx.createRadialGradient(s.x, s.y, 1, s.x, s.y, size * 0.75);
        g.addColorStop(0, 'rgba(255,107,107,' + (0.30 + pulse * 0.18) + ')');
        g.addColorStop(1, 'rgba(255,107,107,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(s.x, s.y, size * 0.75, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,140,110,' + (0.5 + pulse * 0.3) + ')';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(s.x, s.y, size * 0.28 + pulse * size * 0.06, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (type === 1) {
        // rubble specks
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = '#6c7885';
        for (let j = 0; j < 4; j++) {
          const a = j * 1.7 + p.q;
          ctx.beginPath();
          ctx.arc(s.x + Math.cos(a) * size * (0.18 + j * 0.05), s.y + Math.sin(a) * size * 0.2,
            0.8 + (j % 2) * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }

  function drawHighlights(ctx, b, now) {
    const u = GF.currentUnit(b);
    if (!u || u.side !== 'player' || b.status !== 'active') return;
    const t = Render.reduced ? 0 : now / 1000;
    const pulse = 0.5 + 0.5 * Math.sin(t * 3.2);

    const pending = Render.pendingAbility || null;
    if (!pending) {
      const moves = GF.moveKeys(b, u);
      for (const k in moves) {
        const p = H.parse(k);
        const s = Render.toScreen(p.q, p.r);
        pathHex(ctx, s.x, s.y, Render.size * 0.92);
        ctx.fillStyle = 'rgba(111,227,196,' + (0.10 + pulse * 0.05) + ')';
        ctx.fill();
        ctx.strokeStyle = 'rgba(111,227,196,' + (0.42 + pulse * 0.22) + ')';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    let targets = [];
    if (pending) {
      targets = GF.abilityTargets(b, u);
    } else {
      GF.aliveUnits(b, 'enemy').forEach(function (e) {
        if (GF.inRange(b, u, e, u.range)) targets.push(e.uid);
      });
    }
    targets.forEach(function (id) {
      const target = GF.unitByUid(b, id);
      if (!target) return;
      const s = Render.toScreen(target.q, target.r);
      ctx.save();
      ctx.globalAlpha = 0.55 + pulse * 0.35;
      ctx.strokeStyle = pending ? '#ffd88a' : '#ff6b6b';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(s.x, s.y, Render.size * 0.66, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });
  }

  function drawUnits(ctx, b, now) {
    const size = Render.size;
    const active = GF.currentUnit(b);
    const t = Render.reduced ? 0 : now / 1000;
    const order = b.units.slice().sort(function (a, c) { return a.r - c.r; });
    order.forEach(function (u) {
      if (!u.alive) return;
      const s = Render.toScreen(u.q, u.r);
      const isActive = active === u;
      const bob = isActive && !Render.reduced ? Math.sin(t * 4) * 1.4 : 0;
      const cy = s.y + bob;

      // shadow
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + size * 0.42, size * 0.46, size * 0.20, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // active glow
      if (isActive) {
        const g = ctx.createRadialGradient(s.x, cy, size * 0.2, s.x, cy, size * 1.05);
        g.addColorStop(0, u.side === 'player' ? 'rgba(255,179,92,0.28)' : 'rgba(255,107,107,0.26)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(s.x, cy, size * 1.05, 0, Math.PI * 2);
        ctx.fill();
      }

      // token
      const rad = size * 0.52;
      ctx.beginPath();
      ctx.arc(s.x, cy, rad, 0, Math.PI * 2);
      ctx.fillStyle = u.side === 'player' ? '#0e1722' : '#1a1014';
      ctx.fill();
      ctx.lineWidth = 2.2;
      ctx.strokeStyle = u.color;
      ctx.stroke();

      if (u.shield > 0) {
        ctx.beginPath();
        ctx.arc(s.x, cy, rad + 3.2, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(143,184,255,' + (0.6 + 0.25 * Math.sin(t * 5)) + ')';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // glyph
      ctx.fillStyle = u.color;
      ctx.font = '700 ' + Math.round(size * 0.44) + 'px system-ui, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(u.glyph, s.x, cy + 1);

      // hp bar
      const bw = size * 1.05, bh = Math.max(3, size * 0.075);
      const bx = s.x - bw / 2, by = cy - rad - bh - 6;
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      const ratio = GF.clamp(u.hp / u.maxHp, 0, 1);
      ctx.fillStyle = ratio > 0.5 ? '#6fe3c4' : ratio > 0.25 ? '#ffb35c' : '#ff6b6b';
      ctx.fillRect(bx, by, bw * ratio, bh);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1;
      ctx.strokeRect(bx - 0.5, by - 0.5, bw + 1, bh + 1);

      // status pips
      let px = s.x - size * 0.24;
      const statuses = u.statuses || {};
      const pip = function (color) {
        ctx.beginPath();
        ctx.arc(px, cy + rad + 6, Math.max(1.6, size * 0.045), 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        px += size * 0.16;
      };
      if (statuses.stun > 0) pip('#ffd166');
      if (statuses.burn > 0) pip('#ff8c5a');
      if (statuses.mark > 0) pip('#c6a6ff');
      if (statuses.weaken > 0) pip('#8ba3b8');

      // active chevron
      if (isActive) {
        const yOff = rad + 16 + (Render.reduced ? 0 : Math.sin(t * 5) * 2);
        ctx.beginPath();
        ctx.moveTo(s.x - size * 0.12, cy - yOff);
        ctx.lineTo(s.x + size * 0.12, cy - yOff);
        ctx.lineTo(s.x, cy - yOff + size * 0.16);
        ctx.closePath();
        ctx.fillStyle = u.side === 'player' ? '#ffb35c' : '#ff6b6b';
        ctx.fill();
      }
    });
  }

  function drawAim(ctx, b, now) {
    const u = GF.currentUnit(b);
    if (!u || u.side !== 'player' || b.status !== 'active') return;
    let target = null;
    if (Render.hover) {
      target = GF.unitAt(b, Render.hover.q, Render.hover.r);
      if (target && target.side === u.side) target = null;
    }
    if (!target) return;
    const from = Render.toScreen(u.q, u.r);
    const to = Render.toScreen(target.q, target.r);
    const canHit = GF.inRange(b, u, target, u.range);
    ctx.save();
    ctx.setLineDash([5, 6]);
    ctx.lineDashOffset = Render.reduced ? 0 : -now / 55;
    ctx.strokeStyle = canHit ? 'rgba(255,107,107,0.65)' : 'rgba(140,160,180,0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    ctx.restore();
  }

  function drawHover(ctx, b, now) {
    if (!Render.hover) return;
    const s = Render.toScreen(Render.hover.q, Render.hover.r);
    pathHex(ctx, s.x, s.y, Render.size * 0.94);
    ctx.strokeStyle = 'rgba(255,216,138,0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  /* ---------------- effects ---------------- */

  function drawFxGround(ctx, b, now) {
    const t = Render.reduced ? 0 : now;
    b.fx.forEach(function (e) {
      const age = Date.now() - e.t;
      if (age < 0 || age > 1000) return;
      const s = Render.toScreen(e.q, e.r);
      if (e.type === 'shock') {
        const p = age / 700;
        const rr = Render.size * (0.4 + p * (e.radius || 3));
        ctx.beginPath();
        ctx.arc(s.x, s.y, rr, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,107,107,' + (0.7 * (1 - p)) + ')';
        ctx.lineWidth = 3 + (1 - p) * 5;
        ctx.stroke();
      } else if (e.type === 'death') {
        const p = age / 750;
        ctx.save();
        ctx.globalAlpha = 1 - p;
        ctx.strokeStyle = e.side === 'player' ? '#ffb35c' : '#ff6b6b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, Render.size * (0.3 + p * 0.7), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'blink' || e.type === 'move') {
        const p = age / 500;
        if (p > 1) return;
        ctx.save();
        ctx.globalAlpha = 0.5 * (1 - p);
        ctx.strokeStyle = e.type === 'blink' ? '#ff8fb1' : '#6fe3c4';
        ctx.lineWidth = 2;
        const from = Render.toScreen(e.fromQ, e.fromR);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(s.x, s.y);
        ctx.stroke();
        ctx.restore();
      } else if (e.type === 'shield') {
        const p = age / 800;
        ctx.save();
        ctx.globalAlpha = 0.7 * (1 - p);
        ctx.strokeStyle = '#8fb8ff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, Render.size * (0.5 + p * 0.5), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    });
  }

  function drawFxAir(ctx, b, now) {
    const t = Date.now();
    b.fx.forEach(function (e) {
      const age = t - e.t;
      if (age < 0 || age > 950) return;
      const p = age / 950;
      const s = Render.toScreen(e.q, e.r);
      ctx.save();
      ctx.globalAlpha = 1 - p * p;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (e.type === 'dmg') {
        const txt = e.blocked > 0 && e.amount === 0 ? 'BLOCK' : '-' + e.amount;
        ctx.font = '800 ' + Math.round(Render.size * 0.4) + 'px system-ui, sans-serif';
        ctx.fillStyle = e.side === 'player' ? '#ff8a8a' : '#ffd166';
        ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        ctx.lineWidth = 3;
        ctx.strokeText(txt, s.x, s.y - Render.size * 0.55 - p * 26);
        ctx.fillText(txt, s.x, s.y - Render.size * 0.55 - p * 26);
      } else if (e.type === 'heal') {
        ctx.font = '800 ' + Math.round(Render.size * 0.36) + 'px system-ui, sans-serif';
        ctx.fillStyle = '#6fe3c4';
        ctx.strokeStyle = 'rgba(0,0,0,0.8)';
        ctx.lineWidth = 3;
        ctx.strokeText('+' + e.amount, s.x, s.y - Render.size * 0.5 - p * 24);
        ctx.fillText('+' + e.amount, s.x, s.y - Render.size * 0.5 - p * 24);
      } else if (e.type === 'stun') {
        ctx.fillStyle = '#ffd166';
        ctx.font = '700 ' + Math.round(Render.size * 0.34) + 'px system-ui, sans-serif';
        ctx.fillText('STUN', s.x, s.y - Render.size * 0.72 - p * 14);
      }
      ctx.restore();
    });
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
