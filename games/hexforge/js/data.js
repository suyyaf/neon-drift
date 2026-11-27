/* HEXFORGE — all tunable content: classes, enemies, relics, buildings, forge. */
(function (root) {
  'use strict';
  const GF = (root.GF = root.GF || {});

  GF.TERRAIN = {
    plain: { id: 0, name: 'PLAIN', move: 1, block: false, cover: false },
    rubble: { id: 1, name: 'RUBBLE', move: 2, block: false, cover: false },
    cover: { id: 2, name: 'COVER', move: 1, block: false, cover: true },
    crystal: { id: 3, name: 'CRYSTAL', move: 0, block: true, cover: false },
    vent: { id: 4, name: 'VENT', move: 1, block: false, cover: false }
  };

  GF.CLASSES = {
    vanguard: {
      id: 'vanguard', name: 'VANGUARD', tag: 'VAN', glyph: 'V',
      hp: 16, armor: 2, move: 4, range: 1, dmg: 5, speed: 8,
      ability: 'bash', color: '#ffb35c',
      blurb: 'Holds the line. Heavy armor and a shield that stops a charge dead.'
    },
    ranger: {
      id: 'ranger', name: 'RANGER', tag: 'RNG', glyph: 'R',
      hp: 11, armor: 1, move: 4, range: 5, dmg: 4, speed: 10,
      ability: 'pierce', color: '#6fe3c4',
      blurb: 'Long-range precision. Fragile if anything closes the gap.'
    },
    tinker: {
      id: 'tinker', name: 'TINKER', tag: 'TNK', glyph: 'T',
      hp: 10, armor: 1, move: 3, range: 3, dmg: 3, speed: 9,
      ability: 'mend', color: '#8fb8ff',
      blurb: 'Keeps the squad breathing. Repairs wounds and burns out hazards.'
    },
    warden: {
      id: 'warden', name: 'WARDEN', tag: 'WRD', glyph: 'W',
      hp: 14, armor: 3, move: 3, range: 2, dmg: 4, speed: 7,
      ability: 'aegis', color: '#c6a6ff', unlock: 55,
      blurb: 'A walking wall. Grants shields to everyone nearby.'
    },
    shade: {
      id: 'shade', name: 'SHADE', tag: 'SHD', glyph: 'S',
      hp: 9, armor: 0, move: 5, range: 2, dmg: 6, speed: 12,
      ability: 'shadowstep', color: '#ff8fb1', unlock: 75,
      blurb: 'Blinks past the front line and gutted casters before they fire.'
    }
  };

  GF.ABILITIES = {
    bash: {
      id: 'bash', name: 'SHIELD BASH', target: 'enemy', cd: 3, range: 1, dmg: 3,
      stun: 1, desc: 'Deal 3 damage and stun the target for one turn.'
    },
    pierce: {
      id: 'pierce', name: 'PIERCING SHOT', target: 'enemy', cd: 3, range: 6, dmg: 5,
      ignoreArmor: true, ignoreCover: true,
      desc: '5 damage that ignores armor and cover.'
    },
    mend: {
      id: 'mend', name: 'FIELD MEND', target: 'ally', cd: 3, range: 3, heal: 5,
      cleanse: true, desc: 'Heal an ally 5 HP and clear burn.'
    },
    aegis: {
      id: 'aegis', name: 'AEGIS', target: 'self', cd: 4, shield: 5, radius: 3,
      desc: 'Grant 5 shield to every ally within 3 tiles.'
    },
    shadowstep: {
      id: 'shadowstep', name: 'SHADOWSTEP', target: 'enemy', cd: 3, range: 5, dmg: 6,
      ignoreArmor: true, teleport: true,
      desc: 'Blink beside a foe and strike for 6, ignoring armor.'
    }
  };

  GF.ENEMIES = {
    crawler: {
      id: 'crawler', name: 'CRAWLER', tag: 'CRW', glyph: 'c',
      hp: 7, armor: 0, move: 4, range: 1, dmg: 3, speed: 9,
      color: '#ff6b6b', cost: 1
    },
    spitter: {
      id: 'spitter', name: 'SPITTER', tag: 'SPT', glyph: 's',
      hp: 6, armor: 0, move: 3, range: 4, dmg: 3, speed: 8,
      color: '#f2c14e', cost: 1.2
    },
    stalker: {
      id: 'stalker', name: 'STALKER', tag: 'STK', glyph: 'k',
      hp: 9, armor: 1, move: 5, range: 1, dmg: 4, speed: 13,
      color: '#ff8f5c', cost: 1.6
    },
    brute: {
      id: 'brute', name: 'BRUTE', tag: 'BRT', glyph: 'B',
      hp: 18, armor: 2, move: 3, range: 1, dmg: 6, speed: 5,
      color: '#d95d8a', cost: 2.6, elite: true
    },
    boss: {
      id: 'boss', name: 'EMBER WARDEN', tag: 'WRD', glyph: 'W',
      hp: 40, armor: 2, move: 3, range: 3, dmg: 6, speed: 6,
      color: '#ff5c5c', cost: 0, boss: true, ability: 'shockwave'
    }
  };

  /* Fixed encounter ladder. Battle 3 is the mid-run elite, battle 6 the boss. */
  GF.ENCOUNTERS = [
    { enemies: ['crawler', 'crawler'], label: 'SKIRMISH' },
    { enemies: ['crawler', 'crawler', 'crawler'], label: 'PACK' },
    { enemies: ['crawler', 'brute'], label: 'ELITE' },
    { enemies: ['spitter', 'spitter', 'crawler', 'crawler'], label: 'CROSSFIRE' },
    { enemies: ['stalker', 'stalker', 'spitter', 'crawler'], label: 'HUNT' },
    { enemies: ['boss', 'crawler', 'crawler'], label: 'EMBER WARDEN' }
  ];

  /* Relics live for one run. `apply` mutates run units; flags are read by the
     engine when relevant. No duplicates are offered in a run. */
  GF.RELICS = [
    {
      id: 'whetstone', name: 'WHETSTONE', rarity: 'common',
      desc: '+1 damage for every squad member.',
      apply: function (run) { run.units.forEach(function (u) { u.dmg += 1; }); }
    },
    {
      id: 'plate', name: 'REINFORCED PLATE', rarity: 'common',
      desc: '+1 armor for every squad member.',
      apply: function (run) { run.units.forEach(function (u) { u.armor += 1; }); }
    },
    {
      id: 'boots', name: 'SWIFT BOOTS', rarity: 'common',
      desc: '+1 move for every squad member.',
      apply: function (run) { run.units.forEach(function (u) { u.move += 1; }); }
    },
    {
      id: 'heart', name: 'EMBER HEART', rarity: 'common',
      desc: '+3 max HP for every squad member.',
      apply: function (run) {
        run.units.forEach(function (u) { u.maxHp += 3; u.hp += 3; });
      }
    },
    {
      id: 'medic', name: 'FIELD KIT', rarity: 'common',
      desc: 'Squad recovers +20% more HP after each battle.',
      apply: function (run) { run.postHealBonus += 0.2; }
    },
    {
      id: 'shard', name: 'CRYSTAL SHARD', rarity: 'rare',
      desc: '+1 range for every ranged unit.',
      apply: function (run) {
        run.units.forEach(function (u) { if (u.range > 1) u.range += 1; });
      }
    },
    {
      id: 'swift', name: 'RALLY DRUM', rarity: 'rare',
      desc: '+1 speed for every squad member.',
      apply: function (run) { run.units.forEach(function (u) { u.speed += 1; }); }
    },
    {
      id: 'overclock', name: 'OVERCLOCKED CORE', rarity: 'rare',
      desc: 'Ability cooldowns are 1 turn shorter.',
      apply: function (run) {
        run.cdReduction += 1;
        run.units.forEach(function (u) { u.abilityCdMax = Math.max(1, u.abilityCdMax - 1); });
      }
    },
    {
      id: 'executioner', name: 'EXECUTIONER', rarity: 'rare',
      desc: '+3 damage against enemies below half HP.',
      apply: function () { }
    },
    {
      id: 'vampiric', name: 'VAMPIRIC EDGE', rarity: 'rare',
      desc: 'Squad members heal 2 HP whenever they kill.',
      apply: function () { }
    },
    {
      id: 'bulwark', name: 'BULWARK', rarity: 'rare',
      desc: 'Cover reduces incoming damage by 2 more.',
      apply: function () { }
    },
    {
      id: 'rally', name: 'IRON BANNER', rarity: 'rare',
      desc: 'Every squad member starts each battle with 3 shield.',
      apply: function () { }
    },
    {
      id: 'bounty', name: 'BOUNTY LEDGER', rarity: 'rare',
      desc: '+50% cores from this run.',
      apply: function (run) { run.coreMult += 0.5; }
    },
    {
      id: 'lodestone', name: 'EMBER LODESTONE', rarity: 'common',
      desc: '+3 cores after every battle.',
      apply: function () { }
    },
    {
      id: 'tactician', name: 'TACTICIAN', rarity: 'rare',
      desc: '+1 reward reroll. Use it to redraw upgrade cards.',
      apply: function (run) { run.rerolls += 1; }
    },
    {
      id: 'focus', name: 'FOCUS CRYSTAL', rarity: 'epic',
      desc: 'Abilities deal +2 damage.',
      apply: function () { }
    },
    {
      id: 'glasscannon', name: 'GLASS CANNON', rarity: 'epic',
      desc: '+3 damage, but -2 max HP for every squad member.',
      apply: function (run) {
        run.units.forEach(function (u) {
          u.dmg += 3;
          u.maxHp = Math.max(3, u.maxHp - 2);
          u.hp = Math.min(u.hp, u.maxHp);
        });
      }
    },
    {
      id: 'guardian', name: 'GUARDIAN ANGEL', rarity: 'epic',
      desc: 'The first squad member to fall each battle returns with 5 HP.',
      apply: function () { }
    }
  ];

  GF.RELIC_BY_ID = {};
  GF.RELICS.forEach(function (r) { GF.RELIC_BY_ID[r.id] = r; });

  GF.SPECIAL_REWARDS = {
    rest: { id: 'rest', name: 'FIELD REST', rarity: 'common', desc: 'Heal the whole squad 6 HP, right now.', special: true },
    cache: { id: 'cache', name: 'EMBER CACHE', rarity: 'common', desc: 'Gain 12 cores immediately.', special: true }
  };

  GF.BUILDINGS = [
    {
      id: 'training', name: 'TRAINING YARD', cost: 18, icon: '▲',
      desc: '+2 max HP for every squad member.',
      apply: function (run) { run.units.forEach(function (u) { u.maxHp += 2; u.hp += 2; }); }
    },
    {
      id: 'arsenal', name: 'ARSENAL', cost: 24, icon: '◆',
      desc: '+1 damage for every squad member.',
      apply: function (run) { run.units.forEach(function (u) { u.dmg += 1; }); }
    },
    {
      id: 'watchtower', name: 'WATCHTOWER', cost: 26, icon: '◈',
      desc: '+1 range for every ranged unit.',
      apply: function (run) { run.units.forEach(function (u) { if (u.range > 1) u.range += 1; }); }
    },
    {
      id: 'infirmary', name: 'INFIRMARY', cost: 22, icon: '✚',
      desc: '+15% HP recovered after each battle.',
      apply: function (run) { run.postHealBonus += 0.15; }
    },
    {
      id: 'shrine', name: 'EMBER SHRINE', cost: 30, icon: '✦',
      desc: '+15% cores earned from runs.',
      apply: function (run) { run.coreMult += 0.15; }
    },
    {
      id: 'warroom', name: 'WAR ROOM', cost: 34, icon: '▣',
      desc: 'Start every run with a random relic.',
      apply: function (run) { run.startRelic = true; }
    },
    {
      id: 'workshop', name: 'WORKSHOP', cost: 28, icon: '⚙',
      desc: 'Ability cooldowns are 1 turn shorter.',
      apply: function (run) {
        run.cdReduction += 1;
        run.units.forEach(function (u) { u.abilityCdMax = Math.max(1, u.abilityCdMax - 1); });
      }
    },
    {
      id: 'barracks', name: 'BARRACKS', cost: 32, icon: '▮',
      desc: '+1 move for every squad member.',
      apply: function (run) { run.units.forEach(function (u) { u.move += 1; }); }
    }
  ];

  GF.BUILDING_BY_ID = {};
  GF.BUILDINGS.forEach(function (b) { GF.BUILDING_BY_ID[b.id] = b; });

  GF.FORGE = [
    { id: 'warden', kind: 'class', cls: 'warden', name: 'WARDEN', cost: 55, desc: 'Unlock a shield-bearing front-liner.' },
    { id: 'shade', kind: 'class', cls: 'shade', name: 'SHADE', cost: 75, desc: 'Unlock a teleporting assassin.' },
    { id: 'slot4', kind: 'slot', name: '4TH SQUAD SLOT', cost: 140, desc: 'Deploy four units instead of three.' },
    { id: 'vitality', kind: 'perk', name: 'VITALITY', costs: [30, 55, 85], desc: '+2 max HP per rank.' },
    { id: 'might', kind: 'perk', name: 'MIGHT', costs: [35, 65, 100], desc: '+1 damage per rank.' },
    { id: 'plating', kind: 'perk', name: 'PLATING', costs: [45, 80], desc: '+1 armor per rank.' },
    { id: 'agility', kind: 'perk', name: 'AGILITY', costs: [40, 75], desc: '+1 move per rank.' },
    { id: 'logistics', kind: 'perk', name: 'LOGISTICS', costs: [40, 70], desc: '+1 reward reroll per rank.' }
  ];

  GF.FORGE_BY_ID = {};
  GF.FORGE.forEach(function (f) { GF.FORGE_BY_ID[f.id] = f; });

  GF.MODIFIERS = [
    { id: 'ember_rain', name: 'EMBER RAIN', desc: 'Vents deal +2 damage to anyone standing in them.' },
    { id: 'thin_air', name: 'THIN AIR', desc: 'All ranged attacks lose 1 range.' },
    { id: 'frenzy', name: 'FRENZY', desc: 'Enemies gain +1 damage and +1 speed.' },
    { id: 'swarm', name: 'SWARM', desc: '+1 crawler in every battle. Cores +25%.' },
    { id: 'glass', name: 'GLASS', desc: 'Every attack deals +1 damage.' },
    { id: 'bounty', name: 'BOUNTY', desc: 'Cores from this run are increased by 50%.' },
    { id: 'ashfog', name: 'ASHEN FOG', desc: 'Cover reduces incoming damage by 2 more.' },
    { id: 'bloodlust', name: 'BLOODLUST', desc: 'Every unit heals 1 HP when it kills.' }
  ];

  GF.MODIFIER_BY_ID = {};
  GF.MODIFIERS.forEach(function (m) { GF.MODIFIER_BY_ID[m.id] = m; });

  GF.DAILY_EMBERS = { base: 3, perClear: 1, perStreak: 2, maxStreak: 5, winBonus: 6 };

  if (typeof module !== 'undefined' && module.exports) module.exports = GF;
})(typeof globalThis !== 'undefined' ? globalThis : this);
