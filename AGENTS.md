# Neon Drift — agent context

A top-down neon arena shooter: vanilla JS, Canvas 2D, no dependencies, no build
step. The arena is a torus, the soundtrack is synthesised at runtime, all art is
drawn procedurally. The repo also hosts **Hexforge**, a turn-based tactical
roguelike, at `/games/hexforge/` — live at
https://neon-drift-delta-livid.vercel.app/

## Hard constraints

- **No build step, no dependencies.** Plain `<script>` tags with a global
  `window.ND` namespace in order `core` → `icons` → `music` → `entities` → `main`
  (Hexforge has its own order in `games/hexforge/index.html`). No bundler,
  framework, or module imports. Hexforge's engine is DOM-free and deterministic,
  because the daily seed derives from the local date: no `Math.random()` or
  `Date.now()` in battle rules; the RNG state stays a rehydratable number.
- **The arena is a torus; all its spatial rules are toroidal.** Use `ND.distT`
  (not `ND.dist`) for gameplay distance; `ND.wrapX/Y`, `ND.wrap` and `ND.delta`
  live in `js/core.js` (README "Arena"). Enemies, aiming, pickups, the black hole
  and the camera take the short route, and seam-adjacent objects draw on both
  screen edges. Verify movement, collision, targeting and culling across a seam.
- **CSP in `vercel.json` is strict:** `script-src 'self'`, `connect-src 'none'`,
  `object-src`/`base-uri` `'none'`, `frame-ancestors 'none'`. No inline scripts or
  handlers, no CDN, no fetch/XHR; inline `<style>` is allowed, external CSS is not.
- **`localStorage` is untrusted input.** `neondrift.board.v1`, `neondrift.name.v1`
  and `neondrift.meta.v1` (plus `hexforge.save.v1`) are hand-editable: strip names
  of control chars/markup, coerce numbers to finite capped ints, drop unknown
  keys, write the cleaned value back (README "High scores").
- **Renderer rules:** no `shadowBlur` in the hot path (additive pre-rendered glow
  sprite or wide translucent stroke), bullets batched by colour, static backdrop
  pre-rendered, adaptive tiers (2x desktop / 1.5x touch / 1x low, drop below
  ~45 FPS), 900-particle cap, and `prefers-reduced-motion` skips the launch
  shockwave. Re-measure with the README's stress scene, not "feels smoother".
  `SHIP` (`0.65`, `js/entities.js`) scales player, enemies, boss, hitboxes and
  thruster offsets — changing it moves everything at once.

## Commands

No `package.json` and no npm scripts — everything runs from static files:

```sh
python -m http.server 8123          # then http://localhost:8123/
cd games/hexforge && node tools/sim.js 400   # headless balance/crash harness
npx vercel deploy [--prod]          # preview / production
```

**Gate:** no test runner. Done = clean browser smoke (no console errors, touched
system plays through), recorded numbers for visual/perf work, and for Hexforge
`node tools/sim.js 400` showing `crashes 0` and no stalls.

## Layout

```
index.html          screens: title, level up, pause, game over
css/style.css       CRT scanlines, neon buttons, upgrade cards, build panel
js/core.js          canvas + view, torus helpers, input, particles, WebAudio synth
js/entities.js      player, enemy types, pickups, upgrades, specials, meta
js/main.js          loop, wave director, camera, HUD, state machine, save data
js/music.js · js/icons.js   synthwave engine · inline SVG upgrade icons
games/hexforge/     self-contained sub-app (own README, css, js, tools/sim.js)
```

## Verification

- **No automated runner.** Do not claim a change is verified because it "loads".
  Open the game, play the touched system, watch the console — desktop, plus the
  coarse-pointer path for control changes (twin-stick, auto-target, `touch-action`).
- Render/perf changes need the README's stress scene (64 enemies, 150 bullets,
  400 particles) measured as sustained frame time at 912×670 @1.25x, 1920×1080
  @1x and 390×844 @2x; quote before → after.
- Balance is measured by driving the real loop with a kiting bot and sampling
  state (README "Balance testing"), not by eyeballing a run.
- Toroidal changes: fly off the right edge; verify the wrap, seam drawing, camera.
- Hexforge: `tools/sim.js` prints `winRate`/`stalls`/`crashes` and checks the
  daily modifier table, but does not exit non-zero — read it. Target ≈50% wins.

## Git and deploy

Small, focused commits; a feature and the README section describing it land
together. Do not commit, push, stage, or discard anything without explicit
approval in the current session.

`.vercel/project.json` links this repo to the `neon-drift` Vercel project, and the
workspace rule is that **a push is a release** for Vercel-connected repos (branch
`master`). `vercel.json` sets `max-age=0, must-revalidate` on `/js/`, `/css/` and
`/games/hexforge/`; a new asset directory does not inherit that block.

Unverified: the README's FPS figures were not re-measured here, and the Vercel
git-integration toggle is not visible from the repo, so "push deploys" rests on
the workspace rule rather than a setting read here.
