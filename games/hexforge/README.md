# HEXFORGE

A turn-based tactical roguelike with a persistent camp. Six battles, one boss, a
daily seeded expedition, and a base you keep building between runs.

**Play:** <https://neon-drift-delta-livid.vercel.app/games/hexforge/> — or open
`games/hexforge/index.html` directly (no build step, no server needed).

---

## Why this shape

The brief was "turn-based, maybe sandbox, and people should want to stay".

- **Turn-based tactics** gives every decision weight: move once, act once, and
  the field answers back.
- **The camp is the sandbox layer.** Six plots, eight buildings, permanent
  bonuses. You choose a camp identity instead of following one upgrade tree.
- **Retention is built into the loop**, not bolted on:
  - a **daily seed** with one shared modifier and a streak that pays embers;
  - **cores** from every run feeding class/perk unlocks;
  - **autosave after every turn**, so a run survives closing the tab;
  - a **local leaderboard** and one-click result sharing.

---

## Play

Open `index.html` in a modern browser. Or:

```sh
python -m http.server 8123
# http://localhost:8123/games/hexforge/
```

No dependencies, no bundler, no network calls. Progress lives in
`localStorage` under `hexforge.save.v1`.

---

## The run

Six battles, fixed ladder, seeded maps:

| # | Encounter | Notes |
| --- | --- | --- |
| 1 | Skirmish | two crawlers |
| 2 | Pack | three crawlers |
| 3 | Elite | brute + crawler |
| 4 | Crossfire | two spitters + two crawlers |
| 5 | Hunt | two stalkers + spitter + crawler |
| 6 | Ember Warden | boss + crawlers |

Clear a battle, choose **one relic** (or skip for cores), continue. Lose the
whole squad and the run ends; cores already earned are kept.

Before each battle the squad recovers **18% max HP** (plus camp/relic bonuses).
A unit that fell returns at **30% max HP**.

### Turns

Turn order is speed, highest first. On a unit's turn:

1. **Move** once, up to its movement value.
2. **Attack** or use its **ability** once.
3. The turn ends automatically after acting, or press **End Turn**.

Speed ties go to the player, then by unit id — deterministic, which matters for
the daily seed.

### Terrain

| Tile | Effect |
| --- | --- |
| Cover | incoming damage −2 |
| Rubble | costs 2 movement |
| Crystal | blocks movement and line of sight |
| Vent | 2 damage at end of turn |

### Classes

| Class | HP | Armor | Move | Range | Damage | Ability |
| --- | --- | --- | --- | --- | --- | --- |
| Vanguard | 16 | 2 | 4 | 1 | 5 | **Shield Bash** — 3 dmg + stun |
| Ranger | 11 | 1 | 4 | 5 | 4 | **Piercing Shot** — 5 dmg, ignores armor/cover |
| Tinker | 10 | 1 | 3 | 3 | 3 | **Field Mend** — heal 5 + cleanse |
| Warden | 14 | 3 | 3 | 2 | 4 | **Aegis** — 5 shield to nearby allies |
| Shade | 9 | 0 | 5 | 2 | 6 | **Shadowstep** — blink and strike for 6 |

Vanguard, Ranger, and Tinker are unlocked from the start. Warden and Shade are
Forge unlocks.

### Enemies

Crawler (fast melee), Spitter (ranged), Stalker (very fast melee), Brute (armored
meat wall), and the **Ember Warden** boss, which shockwaves clustered squads.

---

## Camp and Forge

**Embers** come from daily runs and pay for buildings. **Cores** come from every
run and pay for classes, a fourth squad slot, and permanent perks.

### Buildings (6 plots, pick any 6 of 8)

| Building | Cost | Bonus |
| --- | --- | --- |
| Training Yard | 18 | +2 max HP |
| Arsenal | 24 | +1 damage |
| Watchtower | 26 | +1 range to ranged units |
| Infirmary | 22 | +15% post-battle heal |
| Ember Shrine | 30 | +15% cores |
| War Room | 34 | start runs with a random relic |
| Workshop | 28 | ability cooldowns −1 |
| Barracks | 32 | +1 move |

Demolish a building to refund half its cost and free the plot.

### Forge

- Warden — 55 cores
- Shade — 75 cores
- 4th squad slot — 140 cores
- Vitality III — +2 max HP per rank (30/55/85)
- Might III — +1 damage per rank (35/65/100)
- Plating II — +1 armor per rank (45/80)
- Agility II — +1 move per rank (40/75)
- Logistics II — +1 reward reroll per rank (40/70)

### Relics

One-run upgrades, no duplicates: damage, armor, move, max HP, range, cooldowns,
kill-healing, cover bonuses, ability damage, bonus cores, rerolls, a Guardian
Angel revive, and a Glass Cannon trade-off. Rewards are weighted by rarity
(common/rare/epic) and can be rerolled with Tactician/Logistics.

---

## Daily expedition

- Seed and modifier are derived from the local date, so every player gets the
  same field.
- **Clearing at least one battle** counts the daily. Abandoning before that pays
  nothing and does not touch the streak.
- First completion each day pays:
  `3 + battles cleared + min(streak, 5) × 2 + 6 for a win` embers.
- Retries the same day are allowed but only the first completion pays embers.
- If a daily is left suspended past midnight, it continues as an unranked run:
  cores still count, but no streak/ember credit.

Modifiers include Ember Rain, Thin Air, Frenzy, Swarm, Glass, Bounty, Ashen Fog,
and Bloodlust.

---

## Controls

| Input | Action |
| --- | --- |
| Click / tap | move, attack, target an ability |
| `Space` / `Enter` | end turn |
| `A` | open/cancel ability targeting |
| `Esc` | pause / cancel targeting |
| `M` | mute |
| Right-click | cancel ability targeting |

Touch uses the same board: tap a cyan tile to move, tap a ringed enemy to attack,
tap **Ability** then a highlighted unit to cast. The run auto-pauses when the tab
is hidden.

---

## Files

```
games/hexforge/
  index.html            screens + HUD
  css/style.css         responsive ember UI
  js/core.js            RNG (serializable), hex math, storage, dates
  js/data.js            classes, enemies, relics, buildings, forge, encounters
  js/engine.js          map gen, battle rules, enemy AI, run state, rewards
  js/render.js          canvas battlefield, effects, ambient menu art
  js/audio.js           tiny WebAudio synth (no assets)
  js/ui.js              menus, camp, HUD, input, autosave, daily/leaderboard
  js/main.js            boot + render loop
  tools/sim.js          headless balance/crash harness
```

The engine is DOM-free and deterministic. `tools/sim.js` plays hundreds of full
runs with an auto-player, checks crashes/stalls, verifies save round-trips, and
confirms the daily modifier table:

```sh
cd games/hexforge
node tools/sim.js 400
```

Current tuning target: roughly a 50% win rate for a simple auto-player, which
leaves room for a human to do better without making the daily trivial.

---

## Save data

`localStorage["hexforge.save.v1"]` holds cores, embers, unlocks, squad, perks,
camp, daily state, leaderboard, stats, and a suspended run. Deleting that key
resets the game. The suspended run is plain JSON, so it is safe across reloads;
the RNG state is a number and rehydrates to the same stream.

---

## Good next steps

1. **Global daily leaderboard** — one Vercel function + KV/Upstash table keyed by
   `date`, with the seed and modifier server-verified. This is the biggest
   retention multiplier.
2. **More encounter variety** — procedural mixes per seed, plus a second boss.
3. **Deployment phase** — choose starting tiles before battle.
4. **Meta goals** — achievements, class mastery, a codex of relics/enemies.
5. **Endless ascent** after the Warden, for players who finish the run.
6. **Music** and a few more SFX layers; the audio hook already exists.
