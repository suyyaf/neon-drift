/* HEXFORGE — core helpers: RNG, hex math, storage, dates. */
(function (root) {
  'use strict';
  const GF = (root.GF = root.GF || {});

  GF.VERSION = '1.0.0';
  GF.SAVE_KEY = 'hexforge.save.v1';
  GF.MAX_BATTLES = 6;

  GF.clamp = function (v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; };
  GF.lerp = function (a, b, t) { return a + (b - a) * t; };
  GF.pad2 = function (n) { return n < 10 ? '0' + n : '' + n; };

  GF.today = function () {
    const d = new Date();
    return d.getFullYear() + '-' + GF.pad2(d.getMonth() + 1) + '-' + GF.pad2(d.getDate());
  };

  GF.parseDate = function (s) {
    const p = String(s || '').split('-').map(Number);
    return new Date(p[0] || 1970, (p[1] || 1) - 1, p[2] || 1, 12, 0, 0);
  };

  GF.dateString = function (d) {
    return d.getFullYear() + '-' + GF.pad2(d.getMonth() + 1) + '-' + GF.pad2(d.getDate());
  };

  GF.addDays = function (dateStr, n) {
    const d = GF.parseDate(dateStr);
    d.setDate(d.getDate() + n);
    return GF.dateString(d);
  };

  GF.daysBetween = function (a, b) {
    return Math.round((GF.parseDate(b) - GF.parseDate(a)) / 86400000);
  };

  /* FNV-1a 32-bit */
  GF.hash = function (str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  };

  GF.dailySeed = function (dateStr) { return GF.hash('hexforge::' + dateStr); };

  /* Serializable mulberry32. The numeric state lives in `.s`, so a run that is
     saved mid-battle rehydrates to exactly the same stream. */
  function RNG(seed) { this.s = (seed >>> 0) || 1; }
  RNG.prototype.next = function () {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  RNG.prototype.int = function (n) { return Math.floor(this.next() * n); };
  RNG.prototype.range = function (a, b) { return a + this.int(b - a + 1); };
  RNG.prototype.chance = function (p) { return this.next() < p; };
  RNG.prototype.pick = function (arr) { return arr[this.int(arr.length)]; };
  RNG.prototype.shuffle = function (arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  };
  GF.RNG = RNG;

  GF.hydrateRng = function (obj) {
    const r = new RNG(1);
    if (obj && typeof obj.s === 'number') r.s = obj.s >>> 0;
    return r;
  };

  GF.rng = function (seed) { return new RNG(seed); };

  /* ---------------- hex grid (pointy top, axial coords) ---------------- */

  const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

  const hex = GF.hex = {
    DIRS: DIRS,
    key: function (q, r) { return q + ',' + r; },
    parse: function (k) {
      const p = k.split(',');
      return { q: +p[0], r: +p[1] };
    },
    neighbors: function (q, r) {
      const out = [];
      for (let i = 0; i < 6; i++) out.push({ q: q + DIRS[i][0], r: r + DIRS[i][1] });
      return out;
    },
    distance: function (a, b) {
      const dq = a.q - b.q, dr = a.r - b.r;
      return (Math.abs(dq) + Math.abs(dq + dr) + Math.abs(dr)) / 2;
    },
    toPixel: function (q, r, size) {
      return { x: size * Math.sqrt(3) * (q + r / 2), y: size * 1.5 * r };
    },
    corners: function (size) {
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 180 * (60 * i + 30);
        pts.push({ x: Math.cos(a) * size, y: Math.sin(a) * size });
      }
      return pts;
    },
    fromPixel: function (x, y, size) {
      const q = (Math.sqrt(3) / 3 * x - y / 3) / size;
      const r = (2 / 3 * y) / size;
      return hex.round(q, r);
    },
    round: function (q, r) {
      let x = q, z = r, y = -x - z;
      let rx = Math.round(x), ry = Math.round(y), rz = Math.round(z);
      const dx = Math.abs(rx - x), dy = Math.abs(ry - y), dz = Math.abs(rz - z);
      if (dx > dy && dx > dz) rx = -ry - rz;
      else if (dy > dz) ry = -rx - rz;
      else rz = -rx - ry;
      return { q: rx, r: rz };
    },
    line: function (a, b) {
      const d = hex.distance(a, b);
      if (d === 0) return [{ q: a.q, r: a.r }];
      const out = [];
      for (let i = 0; i <= d; i++) {
        const t = d === 0 ? 0 : i / d;
        const q = GF.lerp(a.q, b.q, t) + 1e-6;
        const r = GF.lerp(a.r, b.r, t) + 1e-6;
        out.push(hex.round(q, r));
      }
      return out;
    },
    range: function (center, n) {
      const out = [];
      for (let q = -n; q <= n; q++) {
        for (let r = Math.max(-n, -q - n); r <= Math.min(n, -q + n); r++) {
          out.push({ q: center.q + q, r: center.r + r });
        }
      }
      return out;
    }
  };

  /* ---------------- storage ---------------- */

  GF.loadSave = function () {
    try {
      const raw = root.localStorage && root.localStorage.getItem(GF.SAVE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  };

  GF.writeSave = function (save) {
    try {
      root.localStorage.setItem(GF.SAVE_KEY, JSON.stringify(save));
      return true;
    } catch (e) { return false; }
  };

  GF.clearSave = function () {
    try { root.localStorage.removeItem(GF.SAVE_KEY); } catch (e) { /* ignore */ }
  };

  /* ---------------- misc ---------------- */

  GF.clone = function (obj) { return JSON.parse(JSON.stringify(obj)); };

  GF.roman = function (n) {
    return ['', 'I', 'II', 'III', 'IV', 'V'][n] || String(n);
  };

  GF.ordinal = function (n) {
    const s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };

  GF.sum = function (arr, fn) {
    let t = 0;
    for (let i = 0; i < arr.length; i++) t += fn ? fn(arr[i], i) : arr[i];
    return t;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = GF;
})(typeof globalThis !== 'undefined' ? globalThis : this);
