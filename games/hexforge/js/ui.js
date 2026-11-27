/* HEXFORGE — screens, input, and the run loop that ties engine to renderer. */
(function (root) {
  'use strict';
  const GF = (root.GF = root.GF || {});
  const Render = GF.Render;

  const $ = function (id) { return document.getElementById(id); };
  const App = GF.App = {
    save: null,
    run: null,
    screen: 'menu',
    busy: false,
    paused: false,
    pendingAbility: null,
    timer: null,
    toastTimer: null,
    finishing: false,
    resultRun: null,
    helpReturn: 'menu',
    confirmReturn: 'menu',
    campTab: 'squad',
    buildSlot: -1,
    boardMode: 'all',
    hover: null,
    started: false
  };

  let confirmCallback = null;

  /* ---------------- persistence ---------------- */

  function defaultSave() {
    return {
      version: 1,
      name: '',
      cores: 0,
      embers: 0,
      unlockedClasses: ['vanguard', 'ranger', 'tinker'],
      squad: ['vanguard', 'ranger', 'tinker'],
      perks: {},
      forge: [],
      camp: [null, null, null, null, null, null],
      daily: { date: '', attempts: 0, best: 0, streak: 0, lastCompleted: '', completed: false },
      leaderboard: [],
      stats: { runs: 0, wins: 0, kills: 0, bestScore: 0, bestBattle: 0 },
      settings: { muted: false },
      helpSeen: false,
      run: null
    };
  }

  function mergeSave(raw) {
    const d = defaultSave();
    if (!raw || typeof raw !== 'object') return d;
    const s = Object.assign({}, d, raw);
    s.stats = Object.assign({}, d.stats, raw.stats || {});
    s.settings = Object.assign({}, d.settings, raw.settings || {});
    s.daily = Object.assign({}, d.daily, raw.daily || {});
    s.perks = Object.assign({}, raw.perks || {});
    s.unlockedClasses = (raw.unlockedClasses && raw.unlockedClasses.length) ? raw.unlockedClasses.slice() : d.unlockedClasses.slice();
    ['vanguard', 'ranger', 'tinker'].forEach(function (id) {
      if (s.unlockedClasses.indexOf(id) === -1) s.unlockedClasses.push(id);
    });
    s.forge = Array.isArray(raw.forge) ? raw.forge.slice() : [];
    s.camp = (Array.isArray(raw.camp) ? raw.camp : d.camp).slice(0, 6);
    while (s.camp.length < 6) s.camp.push(null);
    s.leaderboard = Array.isArray(raw.leaderboard) ? raw.leaderboard.slice(0, 25) : [];

    const maxSlots = GF.maxSquad(s);
    let squad = Array.isArray(raw.squad) ? raw.squad : d.squad.slice();
    squad = squad.filter(function (id, i) {
      return s.unlockedClasses.indexOf(id) !== -1 && squad.indexOf(id) === i;
    }).slice(0, maxSlots);
    if (!squad.length) {
      squad = d.squad.filter(function (id) { return s.unlockedClasses.indexOf(id) !== -1; }).slice(0, maxSlots);
    }
    s.squad = squad;
    return s;
  }

  function writeSave() {
    GF.writeSave(App.save);
  }

  function saveGame() {
    if (App.run && App.run.phase !== 'over') App.save.run = App.run;
    else App.save.run = null;
    writeSave();
  }

  function ensureDaily() {
    const today = GF.today();
    let d = App.save.daily || defaultSave().daily;
    if (d.date !== today) {
      let streak = d.streak || 0;
      if (!d.lastCompleted || d.lastCompleted !== GF.addDays(today, -1)) streak = 0;
      d = {
        date: today,
        attempts: 0,
        best: 0,
        streak: streak,
        lastCompleted: d.lastCompleted || '',
        completed: false
      };
    }
    if (!d.date) d.date = today;
    if (d.best === undefined) d.best = 0;
    if (d.attempts === undefined) d.attempts = 0;
    if (d.streak === undefined) d.streak = 0;
    if (d.completed === undefined) d.completed = false;
    App.save.daily = d;
    return d;
  }

  /* ---------------- small helpers ---------------- */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function fmt(n) {
    return Math.round(n || 0).toLocaleString('en-US');
  }

  function pct(n) { return Math.round(n * 100) + '%'; }

  const SCREENS = ['menu', 'camp', 'help', 'leaderboard', 'reward', 'result', 'runmenu', 'confirm'];

  function showScreen(name) {
    SCREENS.forEach(function (id) {
      const node = $(id);
      if (node) node.classList.toggle('hidden', id !== name);
    });
    App.screen = name;
    document.body.classList.toggle('overlay-open', !!name);
  }

  function setHUD(on) {
    ['topbar', 'turnbar', 'unitpanel'].forEach(function (id) {
      const node = $(id);
      if (node) node.classList.toggle('hidden', !on);
    });
    if (!on && $('inspect')) $('inspect').classList.add('hidden');
  }

  function toast(msg, kind) {
    const t = $('toast');
    if (!t) return;
    t.textContent = msg;
    t.className = 'toast show' + (kind ? ' ' + kind : '');
    clearTimeout(App.toastTimer);
    App.toastTimer = setTimeout(function () { t.className = 'toast'; }, 2200);
  }

  function soundButtons() {
    const muted = !!App.save.settings.muted;
    document.querySelectorAll('.sound-toggle').forEach(function (b) {
      b.classList.toggle('muted', muted);
      b.setAttribute('aria-pressed', muted ? 'true' : 'false');
      b.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
    });
    const top = $('btnMuteTop');
    if (top) {
      top.textContent = muted ? '×' : '♪';
      top.title = muted ? 'Sound off (M)' : 'Sound on (M)';
    }
  }

  function toggleMute() {
    App.save.settings.muted = !App.save.settings.muted;
    GF.Audio.setMuted(App.save.settings.muted);
    soundButtons();
    writeSave();
    toast(App.save.settings.muted ? 'Sound muted.' : 'Sound on.');
  }

  /* ---------------- boot ---------------- */

  App.init = function () {
    App.save = mergeSave(GF.loadSave());
    ensureDaily();
    GF.Audio.init(App.save.settings.muted);
    GF.Render.init($('game'));
    bindEvents();
    soundButtons();
    renderMenu();
    showScreen('menu');
    setHUD(false);
    GF.Render.setBattle(null);
    writeSave();
    if (!App.save.helpSeen) {
      App.helpReturn = 'menu';
      openHelp(true);
    }
  };

  function bindEvents() {
    document.addEventListener('pointerdown', function () { GF.Audio.unlock(); }, { once: true });
    document.addEventListener('keydown', function () { GF.Audio.unlock(); }, { once: true });

    $('btnNewRun').addEventListener('click', function () { startNewRun(false); });
    $('btnContinue').addEventListener('click', continueRun);
    $('btnCamp').addEventListener('click', openCamp);
    $('btnHelp').addEventListener('click', function () { App.helpReturn = 'menu'; openHelp(); });
    $('btnBoard').addEventListener('click', openLeaderboard);
    $('btnMuteTop').addEventListener('click', toggleMute);
    $('btnMenu').addEventListener('click', pauseGame);

    $('btnCampClose').addEventListener('click', function () { App.buildSlot = -1; returnToMenu(); });
    $('campTabs').addEventListener('click', function (e) {
      const b = e.target.closest('[data-tab]');
      if (!b) return;
      App.campTab = b.getAttribute('data-tab');
      App.buildSlot = -1;
      renderCamp();
    });
    $('tabSquad').addEventListener('click', onSquadClick);
    $('tabForge').addEventListener('click', onForgeClick);
    $('tabBuild').addEventListener('click', onBuildClick);
    $('btnDeploy').addEventListener('click', deployFromCamp);

    $('btnAbility').addEventListener('click', toggleAbility);
    $('btnEnd').addEventListener('click', function () { doEndTurn(); });

    $('btnReroll').addEventListener('click', rerollRewards);
    $('btnSkipReward').addEventListener('click', skipReward);

    $('btnResume').addEventListener('click', resumeGame);
    $('btnPauseHelp').addEventListener('click', function () { App.helpReturn = 'runmenu'; openHelp(); });
    $('btnSaveQuit').addEventListener('click', saveAndQuit);
    $('btnAbandon').addEventListener('click', function () {
      confirmDialog('ABANDON THIS RUN?', 'Your squad will be recorded as a retreat. Cores already earned are kept.', 'ABANDON', function () {
        if (!App.run) return;
        const run = App.run;
        run.abandoned = true;
        GF.abandonRun(run);
        App.run = null;
        concludeRun(run);
      }, true);
    });
    $('btnPauseSound').addEventListener('click', toggleMute);

    $('confirmYes').addEventListener('click', function () {
      const cb = confirmCallback;
      confirmCallback = null;
      showScreen(App.confirmReturn || 'menu');
      if (cb) cb();
    });
    $('confirmNo').addEventListener('click', function () {
      confirmCallback = null;
      showScreen(App.confirmReturn || 'menu');
    });

    $('game').addEventListener('pointermove', onPointerMove);
    $('game').addEventListener('pointerleave', function () {
      Render.hover = null;
      if ($('inspect')) $('inspect').classList.add('hidden');
    });
    $('game').addEventListener('click', onBoardClick);
    $('game').addEventListener('contextmenu', function (e) {
      if (App.screen === null && App.pendingAbility) {
        e.preventDefault();
        cancelAbility();
      }
    });

    $('helpPanel').addEventListener('click', function (e) {
      const close = e.target.closest('[data-close]');
      if (!close) return;
      App.save.helpSeen = true;
      writeSave();
      showScreen(App.helpReturn || 'menu');
      if (App.helpReturn === null) {
        // returning to the battlefield: HUD is already visible underneath
      }
    });

    $('leaderPanel').addEventListener('click', function (e) {
      const close = e.target.closest('[data-close]');
      if (close) { showScreen('menu'); renderMenu(); return; }
      const tab = e.target.closest('[data-mode]');
      if (tab) {
        App.boardMode = tab.getAttribute('data-mode');
        renderBoard();
      }
    });

    $('resultPanel').addEventListener('click', onResultClick);
    $('resultPanel').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target && e.target.id === 'nameInput') {
        e.preventDefault();
        saveScore();
      }
    });

    $('rewardCards').addEventListener('click', function (e) {
      const card = e.target.closest('[data-relic]');
      if (!card) return;
      takeRelic(card.getAttribute('data-relic'));
    });

    $('dailyCard').addEventListener('click', function (e) {
      if (e.target.closest('#btnDailyRun')) startNewRun(true);
    });

    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && App.screen === null && App.run && App.run.phase === 'battle' && !App.paused) {
        pauseGame();
      }
    });
  }

  /* ---------------- menu ---------------- */

  function renderMenu() {
    const d = ensureDaily();
    const mod = GF.dailyModifier(GF.today());
    const streak = d.streak || 0;
    const best = d.best || 0;
    const completed = !!d.completed;

    $('dailyCard').innerHTML =
      '<div class="daily-head">' +
        '<span class="daily-kicker">DAILY EXPEDITION</span>' +
        '<span class="streak ' + (streak ? '' : 'zero') + '">' + (streak ? '◆ ' + streak + ' DAY STREAK' : 'NO STREAK YET') + '</span>' +
      '</div>' +
      '<div class="daily-mod"><b>' + esc(mod.name) + '</b><p>' + esc(mod.desc) + '</p></div>' +
      '<div class="daily-foot">' +
        '<span class="daily-best">' + (completed ? 'TODAY CLEARED · BEST ' + fmt(best) : (d.attempts ? 'ATTEMPTS ' + d.attempts + ' · BEST ' + fmt(best) : 'ONE SEED. ONE FIELD.')) + '</span>' +
        '<button id="btnDailyRun" class="menu-btn daily small" type="button">' + (completed ? 'RUN IT AGAIN' : 'RUN TODAY\'S SEED') + '</button>' +
      '</div>';

    const run = App.save.run;
    const cont = $('btnContinue');
    if (run) {
      cont.classList.remove('hidden');
      cont.innerHTML = 'CONTINUE — BATTLE ' + (run.battleIndex || 1) + '/' + (run.maxBattles || GF.MAX_BATTLES) +
        '<small>' + fmt(run.score || 0) + ' pts · ' + (run.daily ? 'DAILY' : 'EXPEDITION') + '</small>';
    } else {
      cont.classList.add('hidden');
    }

    const st = App.save.stats || {};
    const winRate = st.runs ? Math.round((st.wins / st.runs) * 100) : 0;
    $('menuStats').innerHTML =
      '<div class="ms"><b>' + fmt(App.save.cores) + '</b><span>CORES</span></div>' +
      '<div class="ms"><b>' + fmt(App.save.embers) + '</b><span>EMBERS</span></div>' +
      '<div class="ms"><b>' + fmt(st.bestScore || 0) + '</b><span>BEST SCORE</span></div>' +
      '<div class="ms"><b>' + fmt(st.runs || 0) + '</b><span>RUNS</span></div>' +
      '<div class="ms"><b>' + winRate + '%</b><span>WIN RATE</span></div>';
  }

  function startNewRun(daily) {
    if (App.save.run && App.save.run.phase !== 'over') {
      confirmDialog('OVERWRITE ACTIVE RUN?', 'You have a suspended expedition. Starting over erases it.', 'START NEW', function () {
        actuallyStart(daily);
      });
      return;
    }
    actuallyStart(daily);
  }

  function actuallyStart(daily) {
    const today = GF.today();
    ensureDaily();
    const seed = daily
      ? GF.dailySeed(today)
      : ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    const mod = daily ? GF.dailyModifier(today) : null;
    const run = GF.createRun({
      seed: seed,
      daily: !!daily,
      dailyDate: daily ? today : null,
      mods: mod ? [mod.id] : [],
      squad: App.save.squad,
      save: App.save
    });
    App.run = run;
    GF.startBattle(run);
    saveGame();
    GF.Audio.play('click');
    enterBattle();
  }

  function continueRun() {
    if (!App.save.run) return;
    App.run = GF.hydrateRun(App.save.run);
    if (App.run.phase === 'over') {
      App.save.run = null;
      writeSave();
      renderMenu();
      return;
    }
    if (App.run.daily && App.run.dailyDate !== GF.today() && !App.run.dailyExpired) {
      App.run.dailyExpired = true;
      toast('This daily expired at midnight. It continues as an unranked run.');
      saveGame();
    }
    if (App.run.phase === 'reward') {
      showReward();
      return;
    }
    if (!App.run.battle) GF.startBattle(App.run);
    enterBattle();
  }

  function returnToMenu() {
    App.paused = false;
    clearTimeout(App.timer);
    GF.Render.setBattle(null);
    setHUD(false);
    renderMenu();
    showScreen('menu');
  }

  /* ---------------- camp ---------------- */

  function openCamp() {
    App.run = App.run && App.run.phase !== 'over' ? App.run : null;
    clearTimeout(App.timer);
    App.paused = true;
    App.buildSlot = -1;
    App.campTab = App.campTab || 'squad';
    GF.Render.setBattle(null);
    setHUD(false);
    renderCamp();
    showScreen('camp');
  }

  function walletHTML() {
    return '<span class="cur core">◈ <b>' + fmt(App.save.cores) + '</b> cores</span>' +
      '<span class="cur ember">✦ <b>' + fmt(App.save.embers) + '</b> embers</span>';
  }

  function renderCamp() {
    const wallet = $('camp').querySelector('.wallet');
    if (wallet) wallet.innerHTML = walletHTML();
    const tabs = $('campTabs').querySelectorAll('.tab');
    tabs.forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-tab') === App.campTab); });
    ['squad', 'forge', 'build'].forEach(function (tab) {
      const pane = $('tab' + tab.charAt(0).toUpperCase() + tab.slice(1));
      if (pane) pane.classList.toggle('hidden', tab !== App.campTab);
    });

    if (App.campTab === 'squad') renderSquad();
    else if (App.campTab === 'forge') renderForge();
    else renderBuild();

    const maxSlots = GF.maxSquad(App.save);
    $('squadSummary').innerHTML = '<b>' + App.save.squad.length + ' / ' + maxSlots + '</b> slots filled' +
      '<span>·</span>' + App.save.unlockedClasses.length + ' classes unlocked' +
      (App.save.squad.length < maxSlots ? '<span class="warn">· add another unit</span>' : '');
    const deploy = $('btnDeploy');
    deploy.disabled = App.save.squad.length === 0;
    deploy.classList.toggle('disabled', deploy.disabled);
  }

  function renderSquad() {
    const maxSlots = GF.maxSquad(App.save);
    const pane = $('tabSquad');
    let html = '<div class="section-note">Pick up to ' + maxSlots + ' classes. Every class is unique. Click a card to add or remove it.</div><div class="classgrid">';
    Object.keys(GF.CLASSES).forEach(function (id) {
      const c = GF.CLASSES[id];
      const unlocked = App.save.unlockedClasses.indexOf(id) !== -1;
      const idx = App.save.squad.indexOf(id);
      const selected = idx !== -1;
      const s = GF.heroStats(id, App.save);
      html += '<button type="button" class="classcard ' + (selected ? 'selected' : '') + (unlocked ? '' : ' locked') + '" data-cls="' + id + '"' + (unlocked ? '' : ' aria-disabled="true"') + '>' +
        '<span class="cc-glyph" style="--c:' + c.color + '">' + c.glyph + '</span>' +
        '<span class="cc-body">' +
          '<span class="cc-name">' + c.name + (selected ? ' <em>SLOT ' + (idx + 1) + '</em>' : '') + '</span>' +
          '<span class="cc-stats">HP ' + s.maxHp + ' · ARM ' + s.armor + ' · MOV ' + s.move + ' · DMG ' + s.dmg + ' · RNG ' + s.range + '</span>' +
          '<span class="cc-desc">' + c.blurb + '</span>' +
        '</span>' +
        '<span class="cc-tag">' + (unlocked ? (selected ? 'READY' : 'ADD') : 'LOCKED') + '</span>' +
      '</button>';
    });
    html += '</div>';
    pane.innerHTML = html;
  }

  function onSquadClick(e) {
    const card = e.target.closest('[data-cls]');
    if (!card) return;
    const id = card.getAttribute('data-cls');
    if (App.save.unlockedClasses.indexOf(id) === -1) {
      toast('Unlock ' + GF.CLASSES[id].name + ' in the FORGE tab.', 'warn');
      App.campTab = 'forge';
      renderCamp();
      return;
    }
    const idx = App.save.squad.indexOf(id);
    if (idx !== -1) {
      if (App.save.squad.length <= 1) { toast('Keep at least one unit in the squad.', 'warn'); return; }
      App.save.squad.splice(idx, 1);
      GF.Audio.play('click');
    } else {
      if (App.save.squad.length >= GF.maxSquad(App.save)) {
        toast('All squad slots are full. Unlock a fourth slot in the FORGE.', 'warn');
        return;
      }
      App.save.squad.push(id);
      GF.Audio.play('select');
    }
    writeSave();
    renderCamp();
  }

  function forgeOwned(id) {
    if (id === 'warden' || id === 'shade') return App.save.unlockedClasses.indexOf(id) !== -1;
    if (id === 'slot4') return App.save.forge.indexOf('slot4') !== -1;
    return (App.save.perks[id] || 0) > 0;
  }

  function renderForge() {
    const pane = $('tabForge');
    let html = '<div class="section-note">Cores are earned in every run. Unlocks and permanent perks apply to all future expeditions.</div>';

    html += '<h3 class="group-title">UNLOCKS</h3><div class="forgegrid">';
    GF.FORGE.filter(function (f) { return f.kind === 'class' || f.kind === 'slot'; }).forEach(function (f) {
      const owned = forgeOwned(f.id);
      html += '<div class="forgecard ' + (owned ? 'owned' : '') + '">' +
        '<div class="fc-head"><b>' + f.name + '</b><span class="cost">◈ ' + f.cost + '</span></div>' +
        '<p>' + f.desc + '</p>' +
        (owned
          ? '<div class="ownedmark">UNLOCKED</div>'
          : '<button type="button" class="buy" data-forge="' + f.id + '"' + (App.save.cores < f.cost ? ' disabled' : '') + '>UNLOCK</button>') +
      '</div>';
    });
    html += '</div>';

    html += '<h3 class="group-title">PERMANENT PERKS</h3><div class="forgegrid">';
    GF.FORGE.filter(function (f) { return f.kind === 'perk'; }).forEach(function (f) {
      const rank = App.save.perks[f.id] || 0;
      const max = f.costs.length;
      const maxed = rank >= max;
      const cost = maxed ? 0 : f.costs[rank];
      let pips = '';
      for (let i = 0; i < max; i++) pips += '<i class="' + (i < rank ? 'on' : '') + '"></i>';
      html += '<div class="forgecard ' + (maxed ? 'owned' : '') + '">' +
        '<div class="fc-head"><b>' + f.name + '</b><span class="cost">' + (maxed ? 'MAX' : '◈ ' + cost) + '</span></div>' +
        '<p>' + f.desc + '</p>' +
        '<div class="pips">' + pips + '</div>' +
        (maxed
          ? '<div class="ownedmark">RANK ' + rank + ' / ' + max + '</div>'
          : '<button type="button" class="buy" data-perk="' + f.id + '"' + (App.save.cores < cost ? ' disabled' : '') + '>UPGRADE · RANK ' + (rank + 1) + '</button>') +
      '</div>';
    });
    html += '</div>';
    pane.innerHTML = html;
  }

  function onForgeClick(e) {
    const classBtn = e.target.closest('[data-forge]');
    if (classBtn) { buyForge(classBtn.getAttribute('data-forge')); return; }
    const perkBtn = e.target.closest('[data-perk]');
    if (perkBtn) { buyPerk(perkBtn.getAttribute('data-perk')); }
  }

  function buyForge(id) {
    const f = GF.FORGE_BY_ID[id];
    if (!f || forgeOwned(id)) return;
    if (App.save.cores < f.cost) { toast('Not enough cores.', 'warn'); GF.Audio.play('error'); return; }
    App.save.cores -= f.cost;
    if (f.kind === 'class') {
      App.save.unlockedClasses.push(f.cls);
      App.save.forge.push(f.id);
      const added = App.save.squad.length < GF.maxSquad(App.save);
      if (added) App.save.squad.push(f.cls);
      toast(GF.CLASSES[f.cls].name + ' unlocked' + (added ? ' and added to the squad.' : ' — swap it in from the SQUAD tab.'), 'good');
    } else if (f.kind === 'slot') {
      App.save.forge.push('slot4');
      toast('Fourth squad slot unlocked.', 'good');
    }
    GF.Audio.play('reward');
    writeSave();
    renderCamp();
  }

  function buyPerk(id) {
    const f = GF.FORGE_BY_ID[id];
    if (!f) return;
    const rank = App.save.perks[id] || 0;
    if (rank >= f.costs.length) return;
    const cost = f.costs[rank];
    if (App.save.cores < cost) { toast('Not enough cores.', 'warn'); GF.Audio.play('error'); return; }
    App.save.cores -= cost;
    App.save.perks[id] = rank + 1;
    toast(f.name + ' upgraded to rank ' + (rank + 1) + '.', 'good');
    GF.Audio.play('reward');
    writeSave();
    renderCamp();
  }

  function renderBuild() {
    const pane = $('tabBuild');
    const built = App.save.camp.filter(Boolean);
    let html = '<div class="section-note">Buildings are permanent and work every run. You have six plots — choose a camp that fits how you play.</div><div class="plots">';
    for (let i = 0; i < 6; i++) {
      const id = App.save.camp[i];
      const b = id ? GF.BUILDING_BY_ID[id] : null;
      html += '<button type="button" class="plot ' + (b ? 'built' : 'empty') + (App.buildSlot === i ? ' choosing' : '') + '" data-plot="' + i + '">' +
        (b
          ? '<span class="plot-icon">' + b.icon + '</span><span class="plot-name">' + b.name + '</span><span class="plot-desc">' + b.desc + '</span><span class="plot-cost">CLICK TO DEMOLISH · +' + Math.floor(b.cost / 2) + ' ✦</span>'
          : '<span class="plot-icon">+</span><span class="plot-name">EMPTY PLOT</span><span class="plot-desc">' + (App.buildSlot === i ? 'Pick a building below.' : 'Click to build here.') + '</span>') +
      '</button>';
    }
    html += '</div>';

    if (App.buildSlot >= 0) {
      html += '<h3 class="group-title">BUILD ON PLOT ' + (App.buildSlot + 1) + '</h3><div class="forgegrid buildgrid">';
      GF.BUILDINGS.forEach(function (b) {
        const already = built.indexOf(b.id) !== -1;
        html += '<div class="forgecard ' + (already ? 'owned' : '') + '">' +
          '<div class="fc-head"><b>' + b.icon + ' ' + b.name + '</b><span class="cost">✦ ' + b.cost + '</span></div>' +
          '<p>' + b.desc + '</p>' +
          (already
            ? '<div class="ownedmark">ALREADY BUILT</div>'
            : '<button type="button" class="buy" data-build="' + b.id + '"' + (App.save.embers < b.cost ? ' disabled' : '') + '>BUILD</button>') +
        '</div>';
      });
      html += '</div>';
    } else {
      html += '<div class="build-hint">Click an empty plot to choose a building. Demolishing refunds half its ember cost.</div>';
    }
    pane.innerHTML = html;
  }

  function onBuildClick(e) {
    const plot = e.target.closest('[data-plot]');
    if (plot) {
      const i = parseInt(plot.getAttribute('data-plot'), 10);
      const id = App.save.camp[i];
      if (id) {
        const b = GF.BUILDING_BY_ID[id];
        confirmDialog('DEMOLISH ' + b.name + '?', 'You get ' + Math.floor(b.cost / 2) + ' embers back. The plot becomes empty.', 'DEMOLISH', function () {
          App.save.camp[i] = null;
          App.save.embers += Math.floor(b.cost / 2);
          GF.Audio.play('click');
          writeSave();
          renderCamp();
        }, true);
      } else {
        App.buildSlot = i;
        renderBuild();
      }
      return;
    }
    const build = e.target.closest('[data-build]');
    if (build) buildSlot(build.getAttribute('data-build'));
  }

  function buildSlot(id) {
    const b = GF.BUILDING_BY_ID[id];
    if (!b || App.buildSlot < 0) return;
    if (App.save.camp.indexOf(id) !== -1) { toast('You already built that.', 'warn'); return; }
    if (App.save.embers < b.cost) { toast('Not enough embers. Clear a daily expedition.', 'warn'); GF.Audio.play('error'); return; }
    App.save.embers -= b.cost;
    App.save.camp[App.buildSlot] = id;
    App.buildSlot = -1;
    toast(b.name + ' built. Its bonus applies to every run.', 'good');
    GF.Audio.play('reward');
    writeSave();
    renderCamp();
  }

  function deployFromCamp() {
    if (!App.save.squad.length) { toast('Add at least one unit first.', 'warn'); return; }
    if (App.save.run && App.save.run.phase !== 'over') {
      confirmDialog('REPLACE SUSPENDED RUN?', 'You have a run saved mid-battle. Deploying now erases it.', 'DEPLOY ANYWAY', function () {
        App.save.run = null;
        startNewRun(false);
      });
      return;
    }
    startNewRun(false);
  }

  /* ---------------- help & leaderboard ---------------- */

  function openHelp(firstTime) {
    const pane = $('helpPanel');
    pane.innerHTML =
      '<header class="panel-head">' +
        '<div><div class="eyebrow">' + (firstTime ? 'WELCOME TO THE CAMP' : 'FIELD MANUAL') + '</div><h2>HOW TO PLAY</h2></div>' +
        '<button type="button" class="iconbtn" data-close="1">✕</button>' +
      '</header>' +
      '<div class="help-grid">' +
        '<section class="help-card"><h3>THE EXPEDITION</h3>' +
          '<p>Six battles. Clear the field, pick one upgrade, and push on. The <b>Ember Warden</b> waits at battle six.</p>' +
          '<p>If the whole squad falls, the run ends — but the <b>cores</b> you earned are permanent.</p></section>' +
        '<section class="help-card"><h3>TURNS</h3>' +
          '<p>Every unit acts once per round, in speed order. On your turn: <b>move once</b>, then <b>attack or use an ability</b>.</p>' +
          '<p>Click a cyan tile to move. Click a red-ringed enemy to attack. Press <kbd>SPACE</kbd> to end the turn.</p></section>' +
        '<section class="help-card"><h3>TERRAIN</h3>' +
          '<div class="terrlist">' +
            '<div><i class="sw sw-cover"></i><b>COVER</b> reduces incoming damage by 2 while you stand on it.</div>' +
            '<div><i class="sw sw-rubble"></i><b>RUBBLE</b> costs 2 movement points.</div>' +
            '<div><i class="sw sw-vent"></i><b>VENT</b> burns anyone standing on it at end of turn.</div>' +
            '<div><i class="sw sw-crystal"></i><b>CRYSTAL</b> blocks movement and line of sight.</div>' +
          '</div></section>' +
        '<section class="help-card"><h3>WHY COME BACK</h3>' +
          '<p><b>Daily expedition:</b> one shared seed, one shared modifier, and a streak that pays embers.</p>' +
          '<p><b>Camp:</b> spend embers on permanent buildings. <b>Forge:</b> spend cores on classes and perks.</p>' +
          '<p>Your run autosaves after every turn. Close the tab and continue later.</p></section>' +
        '<section class="help-card wide-card"><h3>CONTROLS</h3>' +
          '<div class="keyrow"><kbd>CLICK / TAP</kbd> move · attack · target</div>' +
          '<div class="keyrow"><kbd>SPACE</kbd> end turn &nbsp; <kbd>A</kbd> ability &nbsp; <kbd>ESC</kbd> pause / cancel &nbsp; <kbd>M</kbd> mute</div></section>' +
      '</div>' +
      '<div class="panel-foot"><button type="button" class="menu-btn primary" data-close="1">' + (firstTime ? 'GOT IT — TO THE CAMP' : 'BACK') + '</button></div>';
    showScreen('help');
  }

  function openLeaderboard() {
    App.boardMode = 'all';
    renderBoard();
    showScreen('leaderboard');
  }

  function renderBoard() {
    const all = (App.save.leaderboard || []).slice();
    const list = all.filter(function (e) { return App.boardMode === 'all' || e.mode === 'DAILY'; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, 15);
    let rows = '';
    if (!list.length) {
      rows = '<div class="empty">No scores yet. Finish a run and plant your callsign.</div>';
    } else {
      list.forEach(function (e, i) {
        rows += '<div class="lrow ' + (i === 0 ? 'top' : '') + '">' +
          '<span class="lrank">' + (i + 1) + '</span>' +
          '<span class="lname">' + esc(e.name) + '</span>' +
          '<span class="lmeta">' + (e.mode === 'DAILY' ? 'DAILY' : 'EXPEDITION') + ' · ' + esc(e.date || '') + '</span>' +
          '<span class="lscore">' + fmt(e.score) + '</span>' +
        '</div>';
      });
    }
    $('leaderPanel').innerHTML =
      '<header class="panel-head"><div><div class="eyebrow">HALL OF EMBERS</div><h2>LEADERBOARD</h2></div>' +
      '<button type="button" class="iconbtn" data-close="1">✕</button></header>' +
      '<div class="boardtabs">' +
        '<button type="button" class="tab ' + (App.boardMode === 'all' ? 'active' : '') + '" data-mode="all">ALL RUNS</button>' +
        '<button type="button" class="tab ' + (App.boardMode === 'daily' ? 'active' : '') + '" data-mode="daily">DAILY ONLY</button>' +
      '</div><div class="lboard">' + rows + '</div>' +
      '<div class="panel-foot"><span class="muted">Top 15 on this device. Daily scores are comparable — everyone gets the same seed.</span></div>';
  }

  /* ---------------- battle flow ---------------- */

  function enterBattle() {
    if (!App.run) return;
    if (App.run.phase === 'reward') { showReward(); return; }
    if (!App.run.battle) GF.startBattle(App.run);
    App.paused = false;
    App.busy = false;
    App.pendingAbility = null;
    App.finishing = false;
    Render.pendingAbility = null;
    showScreen(null);
    setHUD(true);
    GF.Render.setBattle(App.run.battle);
    renderBattleUI();
    step();
  }

  function step() {
    const run = App.run;
    if (!run || run.phase !== 'battle' || App.paused) return;
    const b = run.battle;
    if (!b) return;
    renderBattleUI();

    if (b.status !== 'active') {
      App.busy = true;
      clearTimeout(App.timer);
      App.timer = setTimeout(function () { finishBattle(); }, 800);
      return;
    }

    const u = GF.currentUnit(b);
    if (!u) return;
    if (u.side === 'enemy') {
      App.busy = true;
      clearTimeout(App.timer);
      App.timer = setTimeout(function () {
        if (App.paused) return;
        try {
          GF.runEnemyTurn(b);
        } catch (err) {
          console.error(err);
          try { GF.endTurn(b); } catch (e2) { /* ignore */ }
        }
        App.busy = false;
        saveGame();
        renderBattleUI();
        clearTimeout(App.timer);
        App.timer = setTimeout(step, 260);
      }, 520);
    } else {
      App.busy = false;
      renderBattleUI();
    }
  }

  function finishBattle() {
    if (App.finishing) return;
    App.finishing = true;
    const run = App.run;
    if (!run) { App.finishing = false; return; }
    GF.finishBattle(run);
    if (run.phase === 'reward') {
      saveGame();
      showReward();
    } else {
      App.run = null;
      concludeRun(run);
    }
    App.finishing = false;
  }

  function afterPlayerAction() {
    saveGame();
    renderBattleUI();
    App.busy = true;
    clearTimeout(App.timer);
    App.timer = setTimeout(function () {
      if (App.paused) { App.busy = false; return; }
      const b = App.run && App.run.battle;
      if (!b) { App.busy = false; return; }
      if (b.status === 'active') GF.endTurn(b);
      App.busy = false;
      saveGame();
      step();
    }, 430);
  }

  function doEndTurn() {
    const run = App.run;
    if (!run || !run.battle || App.busy || App.paused) return;
    const b = run.battle;
    if (b.status !== 'active') return;
    const u = GF.currentUnit(b);
    if (!u || u.side !== 'player') return;
    cancelAbility();
    GF.endTurn(b);
    App.busy = false;
    saveGame();
    renderBattleUI();
    step();
  }

  function toggleAbility() {
    const run = App.run;
    if (!run || !run.battle || App.busy || App.paused) return;
    const b = run.battle;
    const u = GF.currentUnit(b);
    if (!u || u.side !== 'player' || b.status !== 'active') return;
    if (App.pendingAbility) { cancelAbility(); return; }
    const ab = GF.ABILITIES[u.ability];
    if (!ab) return;
    if (u.acted) { toast('Already acted this turn.', 'warn'); return; }
    if (u.abilityCd > 0) { toast(ab.name + ' recharges in ' + u.abilityCd + ' turn' + (u.abilityCd === 1 ? '' : 's') + '.', 'warn'); return; }
    if (u.statuses.stun > 0) { toast('Stunned.', 'warn'); return; }
    if (ab.target === 'self') {
      const res = GF.useAbility(b, u.uid, u.uid);
      if (res.ok) {
        GF.Audio.play('ability');
        afterPlayerAction();
      } else {
        toast(res.error || 'Cannot use that.', 'warn');
      }
      return;
    }
    App.pendingAbility = ab;
    Render.pendingAbility = ab;
    GF.Audio.play('select');
    renderBattleUI();
    toast('Choose a highlighted target. ESC / right-click cancels.');
  }

  function cancelAbility() {
    App.pendingAbility = null;
    Render.pendingAbility = null;
    renderBattleUI();
  }

  function onBoardClick(e) {
    if (App.screen !== null || App.busy || App.paused) return;
    const run = App.run;
    if (!run || !run.battle || run.phase !== 'battle') return;
    const b = run.battle;
    if (b.status !== 'active') return;
    const u = GF.currentUnit(b);
    if (!u || u.side !== 'player') return;
    const h = GF.Render.pick(e.clientX, e.clientY);
    if (!h) return;
    const clicked = GF.unitAt(b, h.q, h.r);

    if (App.pendingAbility) {
      if (clicked && GF.abilityTargets(b, u).indexOf(clicked.uid) !== -1) {
        const abName = App.pendingAbility.name;
        const res = GF.useAbility(b, u.uid, clicked.uid);
        if (res.ok) {
          App.pendingAbility = null;
          Render.pendingAbility = null;
          GF.Audio.play('ability');
          toast(abName + ' — ' + clicked.name + '.', 'good');
          afterPlayerAction();
        } else {
          toast(res.error || 'Cannot use that.', 'warn');
          GF.Audio.play('error');
        }
      } else {
        toast('That is not a valid target.', 'warn');
        GF.Audio.play('error');
      }
      return;
    }

    if (clicked && clicked.side === 'enemy') {
      if (GF.inRange(b, u, clicked, u.range)) {
        const res = GF.attack(b, u.uid, clicked.uid);
        if (res.ok) {
          GF.Audio.play(res.dmg >= clicked.hp + (clicked.shield || 0) ? 'kill' : 'hit');
          afterPlayerAction();
        } else {
          toast(res.error || 'Cannot attack.', 'warn');
          GF.Audio.play('error');
        }
      } else {
        toast(clicked.name + ' is out of range. Move closer.', 'warn');
        GF.Audio.play('error');
      }
      return;
    }

    if (clicked && clicked.side === 'player') {
      toast(clicked.name + ' — HP ' + clicked.hp + '/' + clicked.maxHp + ' · ARM ' + clicked.armor + ' · DMG ' + clicked.dmg);
      return;
    }

    const key = GF.hex.key(h.q, h.r);
    if (GF.moveKeys(b, u)[key]) {
      const res = GF.moveUnit(b, u.uid, h.q, h.r);
      if (res.ok) {
        GF.Audio.play('move');
        saveGame();
        renderBattleUI();
        const after = GF.aliveUnits(b, 'enemy').filter(function (en) { return GF.inRange(b, u, en, u.range); });
        if (after.length) toast('In range. Click an enemy to attack.');
      } else {
        toast(res.error || 'Cannot move there.', 'warn');
      }
    }
  }

  function onPointerMove(e) {
    if (App.screen !== null || !App.run || !App.run.battle) return;
    if (e.pointerType === 'touch') return;
    const b = App.run.battle;
    const h = GF.Render.pick(e.clientX, e.clientY);
    Render.hover = h;
    const box = $('inspect');
    if (!h) { box.classList.add('hidden'); return; }
    const u = GF.unitAt(b, h.q, h.r);
    const active = GF.currentUnit(b);
    let html = '';
    if (u) {
      const dmgLine = [];
      if (active && active.side === 'player' && u.side === 'enemy') {
        if (App.pendingAbility) {
          const d = GF.previewDamage(b, active, u, App.pendingAbility);
          dmgLine.push('<span class="pre">' + (d >= u.hp + (u.shield || 0) ? 'LETHAL · ' : '') + d + ' dmg</span>');
        } else {
          const d = GF.previewDamage(b, active, u, null);
          if (GF.inRange(b, active, u, active.range)) {
            dmgLine.push('<span class="pre">' + (d >= u.hp + (u.shield || 0) ? 'LETHAL · ' : '') + d + ' dmg</span>');
          }
        }
      }
      html = '<div class="ins-name" style="color:' + u.color + '">' + u.name + ' <em>' + (u.side === 'player' ? 'SQUAD' : 'HOSTILE') + '</em></div>' +
        '<div class="ins-stats">HP ' + u.hp + '/' + u.maxHp + (u.shield ? ' (+' + u.shield + ' shield)' : '') +
        ' · ARM ' + u.armor + ' · MOV ' + u.move + ' · RNG ' + u.range + ' · DMG ' + u.dmg + '</div>' +
        (u.statuses && (u.statuses.stun || u.statuses.burn || u.statuses.mark)
          ? '<div class="ins-status">' + (u.statuses.stun ? 'STUNNED ' : '') + (u.statuses.burn ? 'BURNING ' : '') + (u.statuses.mark ? 'MARKED ' : '') + '</div>' : '') +
        (dmgLine.length ? '<div class="ins-dmg">' + dmgLine.join(' ') + '</div>' : '');
    } else {
      const t = b.map.tiles[GF.hex.key(h.q, h.r)];
      const ter = t !== undefined ? [
        GF.TERRAIN.plain, GF.TERRAIN.rubble, GF.TERRAIN.cover, GF.TERRAIN.crystal, GF.TERRAIN.vent
      ][t] : null;
      if (ter && ter.id !== 0) {
        let desc = '';
        if (ter.id === 1) desc = 'Costs 2 movement to enter.';
        if (ter.id === 2) desc = 'Incoming damage reduced by 2.';
        if (ter.id === 3) desc = 'Blocks movement and line of sight.';
        if (ter.id === 4) desc = 'Deals 2 damage at end of turn.';
        html = '<div class="ins-name">' + ter.name + '</div><div class="ins-stats">' + desc + '</div>';
      } else {
        box.classList.add('hidden');
        return;
      }
    }
    box.innerHTML = html;
    box.classList.remove('hidden');
    const pad = 14;
    let x = e.clientX + 18;
    let y = e.clientY + 16;
    if (x + 280 > root.innerWidth - pad) x = e.clientX - 292;
    if (y + 110 > root.innerHeight - pad) y = e.clientY - 116;
    box.style.left = Math.max(pad, x) + 'px';
    box.style.top = Math.max(pad, y) + 'px';
  }

  function renderBattleUI() {
    const run = App.run;
    if (!run || !run.battle) return;
    const b = run.battle;

    const mode = $('modeBadge');
    if (run.daily) {
      const mod = run.mods && run.mods[0] ? GF.MODIFIER_BY_ID[run.mods[0]] : null;
      mode.textContent = run.dailyExpired ? 'DAILY · EXPIRED' : 'DAILY' + (mod ? ' · ' + mod.name : '');
      mode.title = run.dailyExpired ? 'This daily expired at midnight. No streak credit.' : (mod ? mod.desc : '');
      mode.className = 'badge daily';
    } else {
      mode.textContent = 'EXPEDITION';
      mode.title = 'Clear all six battles.';
      mode.className = 'badge';
    }

    $('roundLabel').textContent = 'ROUND ' + b.round;

    let pips = '';
    for (let i = 1; i <= run.maxBattles; i++) {
      const cls = 'pip' + (i < run.battleIndex ? ' done' : '') + (i === run.battleIndex ? ' now' : '') + (i === run.maxBattles ? ' boss' : '');
      pips += '<span class="' + cls + '" title="Battle ' + i + (i === run.maxBattles ? ' — boss' : '') + '"></span>';
    }
    $('battlePips').innerHTML = pips;

    const strip = $('turnstrip');
    let chips = '';
    b.order.forEach(function (uid) {
      const u = GF.unitByUid(b, uid);
      if (!u || !u.alive) return;
      const active = GF.currentUnit(b) === u;
      const ratio = GF.clamp(u.hp / u.maxHp, 0, 1);
      chips += '<div class="uchip ' + u.side + (active ? ' active' : '') + '" title="' + esc(u.name) + ' — ' + u.hp + '/' + u.maxHp + ' HP">' +
        '<span class="uc-glyph" style="--c:' + u.color + '">' + u.glyph + '</span>' +
        '<span class="uc-body"><b>' + u.tag + '</b><i class="uc-hp"><i style="width:' + (ratio * 100) + '%"></i></i></span>' +
        (u.boss ? '<span class="uc-boss">◆</span>' : '') +
      '</div>';
    });
    strip.innerHTML = chips;

    renderUnitPanel(b);
    renderLog(b);
  }

  function renderUnitPanel(b) {
    const u = GF.currentUnit(b);
    const activePlayer = u && u.side === 'player' && b.status === 'active';
    const nameEl = $('uName'), tagEl = $('uTag'), statsEl = $('uStats'), statusEl = $('uStatus');
    if (!u) {
      nameEl.textContent = '—';
      tagEl.textContent = '';
      statsEl.textContent = '';
      statusEl.innerHTML = '';
      $('btnAbility').disabled = true;
      $('btnEnd').disabled = true;
      return;
    }
    nameEl.textContent = u.name;
    nameEl.style.color = u.color;
    tagEl.textContent = u.side === 'player' ? 'SQUAD' : 'HOSTILE';
    tagEl.className = 'utag ' + u.side + (u.boss ? ' bosstag' : '');
    statsEl.innerHTML =
      '<span>HP <b>' + u.hp + '/' + u.maxHp + '</b></span>' +
      '<span>ARM <b>' + u.armor + '</b></span>' +
      '<span>MOV <b>' + u.move + '</b></span>' +
      '<span>RNG <b>' + u.range + '</b></span>' +
      '<span>DMG <b>' + u.dmg + '</b></span>' +
      (u.shield ? '<span class="shield">SHIELD <b>' + u.shield + '</b></span>' : '');

    const st = [];
    if (u.statuses.stun > 0) st.push('<span class="st stun">STUNNED</span>');
    if (u.statuses.burn > 0) st.push('<span class="st burn">BURNING ' + u.statuses.burn + '</span>');
    if (u.statuses.mark > 0) st.push('<span class="st mark">MARKED</span>');
    if (!u.moved && activePlayer) st.push('<span class="st move">CAN MOVE</span>');
    if (!u.acted && activePlayer && u.moved) st.push('<span class="st act">CAN ACT</span>');
    if (activePlayer && u.acted) st.push('<span class="st done">TURN SPENT</span>');
    if (u.side === 'enemy') st.push('<span class="st enemy">ENEMY TURN</span>');
    statusEl.innerHTML = st.join('');

    const ab = GF.ABILITIES[u.ability];
    const btnAb = $('btnAbility');
    const abName = $('abilityName');
    const abMeta = $('abilityMeta');
    if (ab && activePlayer) {
      if (App.pendingAbility) {
        abName.textContent = 'CANCEL TARGETING';
        abMeta.textContent = ab.name;
        btnAb.classList.add('targeting');
      } else {
        abName.textContent = ab.name;
        let meta = ab.desc;
        if (u.abilityCd > 0) meta = 'RECHARGING · ' + u.abilityCd + ' turn' + (u.abilityCd === 1 ? '' : 's');
        else if (u.acted) meta = 'ALREADY ACTED';
        else if (u.statuses.stun > 0) meta = 'STUNNED';
        abMeta.textContent = meta;
        btnAb.classList.remove('targeting');
      }
      btnAb.disabled = u.abilityCd > 0 || u.acted || u.statuses.stun > 0 || App.busy;
    } else {
      abName.textContent = u.side === 'enemy' ? 'ENEMY TURN' : 'NO ABILITY';
      abMeta.textContent = u.side === 'enemy' ? 'The field moves without you.' : '';
      btnAb.classList.remove('targeting');
      btnAb.disabled = true;
    }

    const endBtn = $('btnEnd');
    if (activePlayer) {
      endBtn.disabled = App.busy;
      endBtn.innerHTML = u.statuses.stun > 0 ? 'STUNNED · END TURN <kbd>SPACE</kbd>' : 'END TURN <kbd>SPACE</kbd>';
    } else {
      endBtn.disabled = true;
      endBtn.innerHTML = 'END TURN';
    }
  }

  function renderLog(b) {
    const box = $('battlelog');
    const events = (b.events || []).slice(-7).reverse();
    box.innerHTML = events.map(function (e) {
      return '<div class="logline k-' + e.kind + '">' + esc(e.text) + '</div>';
    }).join('');
  }

  /* ---------------- rewards ---------------- */

  function showReward() {
    const run = App.run;
    if (!run || run.phase !== 'reward') return;
    clearTimeout(App.timer);
    setHUD(false);
    GF.Render.setBattle(run.battle || null);
    const box = $('rewardCards');
    const opts = run.rewardOptions || [];
    box.innerHTML = opts.map(function (id) {
      const relic = GF.RELIC_BY_ID[id];
      const special = GF.SPECIAL_REWARDS[id];
      const r = relic || special;
      if (!r) return '';
      const rarity = r.rarity || 'common';
      return '<button type="button" class="relic-card ' + rarity + '" data-relic="' + id + '">' +
        '<span class="rc-rarity">' + (special ? 'SUPPLY' : rarity) + '</span>' +
        '<span class="rc-name">' + r.name + '</span>' +
        '<span class="rc-desc">' + r.desc + '</span>' +
        '<span class="rc-take">TAKE</span>' +
      '</button>';
    }).join('');
    $('rerollCount').textContent = run.rerolls || 0;
    $('btnReroll').disabled = !(run.rerolls > 0);
    const owned = (run.relics || []).map(function (id) {
      const r = GF.RELIC_BY_ID[id];
      return r ? r.name : id;
    });
    $('rewardRelics').innerHTML = owned.length
      ? '<span>CARRIED:</span> ' + owned.join(' · ')
      : '<span>CARRIED:</span> nothing yet — this is your first upgrade.';
    GF.Audio.play('reward');
    showScreen('reward');
  }

  function takeRelic(id) {
    const run = App.run;
    if (!run || run.phase !== 'reward') return;
    GF.takeReward(run, id);
    GF.startBattle(run);
    saveGame();
    showScreen(null);
    enterBattle();
  }

  function rerollRewards() {
    const run = App.run;
    if (!run) return;
    if (!GF.rerollRewards(run)) {
      toast('No rerolls left. Earn one with the TACTICIAN relic.', 'warn');
      return;
    }
    GF.Audio.play('select');
    saveGame();
    showReward();
  }

  function skipReward() {
    const run = App.run;
    if (!run || run.phase !== 'reward') return;
    GF.earnCores(run, 8);
    run.rewardOptions = [];
    run.phase = 'battle';
    GF.startBattle(run);
    saveGame();
    showScreen(null);
    enterBattle();
    toast('Skipped the relic. +8 cores banked (before bonuses).');
  }

  /* ---------------- results ---------------- */

  function awardRun(run) {
    if (run.rewarded) return;
    run.rewarded = true;
    App.save.cores += Math.max(0, run.coresEarned || 0);
    const st = App.save.stats;
    st.runs = (st.runs || 0) + 1;
    if (run.won) st.wins = (st.wins || 0) + 1;
    st.kills = (st.kills || 0) + (run.kills || 0);
    st.bestScore = Math.max(st.bestScore || 0, run.score || 0);
    st.bestBattle = Math.max(st.bestBattle || 0, run.battlesCleared || 0);

    if (run.daily) {
      if (run.dailyDate !== GF.today()) {
        run.dailyExpired = true;
      } else {
        const d = ensureDaily();
        d.attempts = (d.attempts || 0) + 1;
        const valid = (run.battlesCleared || 0) > 0 || run.won;
        if (valid) {
          d.best = Math.max(d.best || 0, run.score || 0);
          run.dailyStreak = d.streak || 0;
          if (!d.completed) {
            const yesterday = GF.addDays(GF.today(), -1);
            d.completed = true;
            d.streak = (d.lastCompleted === yesterday) ? (d.streak || 0) + 1 : 1;
            d.lastCompleted = GF.today();
            const embers = GF.DAILY_EMBERS.base +
              Math.min(run.battlesCleared || 0, GF.MAX_BATTLES) * GF.DAILY_EMBERS.perClear +
              Math.min(d.streak, GF.DAILY_EMBERS.maxStreak) * GF.DAILY_EMBERS.perStreak +
              (run.won ? GF.DAILY_EMBERS.winBonus : 0);
            App.save.embers += embers;
            run.dailyEmbers = embers;
            run.dailyStreak = d.streak;
          }
        } else {
          run.dailyInvalid = true;
        }
      }
    }
    App.save.run = null;
    writeSave();
  }

  function concludeRun(run) {
    awardRun(run);
    App.resultRun = run;
    GF.Render.setBattle(null);
    setHUD(false);
    renderResult(run);
    showScreen('result');
    GF.Audio.play(run.won ? 'win' : 'lose');
  }

  function renderResult(run) {
    const title = run.abandoned ? 'RETREAT' : (run.won ? 'VICTORY' : 'SQUAD LOST');
    const eyebrow = (run.daily ? 'DAILY EXPEDITION' : 'EXPEDITION') + (run.abandoned ? ' ENDED' : run.won ? ' COMPLETE' : ' ENDED');
    const mod = run.mods && run.mods[0] ? GF.MODIFIER_BY_ID[run.mods[0]] : null;
    let dailyLine = '';
    if (run.daily) {
      if (run.dailyExpired) {
        dailyLine = '<div class="daily-result warnline">This daily expired at midnight. Cleared battles still paid cores, but no streak or embers were awarded.</div>';
      } else if (run.dailyInvalid) {
        dailyLine = '<div class="daily-result warnline">Daily not counted — clear at least one battle to extend your streak and earn embers.</div>';
      } else if (run.dailyEmbers) {
        dailyLine = '<div class="daily-result"><b>+' + run.dailyEmbers + ' embers</b> · ' + (run.dailyStreak || 0) + ' day streak — come back tomorrow to keep it alive.</div>';
      } else {
        dailyLine = '<div class="daily-result">Retry recorded. Only the first daily completion each day pays embers — the streak advances tomorrow.</div>';
      }
    }
    const board = (App.save.leaderboard || []).slice()
      .sort(function (a, b) { return b.score - a.score; }).slice(0, 5);
    const boardRows = board.length
      ? board.map(function (e, i) {
        return '<div class="lrow ' + (i === 0 ? 'top' : '') + '"><span class="lrank">' + (i + 1) + '</span><span class="lname">' + esc(e.name) + '</span><span class="lmeta">' + (e.mode === 'DAILY' ? 'DAILY' : 'EXPEDITION') + '</span><span class="lscore">' + fmt(e.score) + '</span></div>';
      }).join('')
      : '<div class="empty">Your callsign could be first.</div>';

    $('resultPanel').innerHTML =
      '<div class="eyebrow">' + eyebrow + '</div>' +
      '<h1 class="result-title ' + (run.won ? 'win' : 'lose') + '">' + title + '</h1>' +
      '<p class="sub">' + (run.won
        ? 'The Ember Warden falls. The camp gets one more story.'
        : run.abandoned
          ? 'The squad pulls back. The camp keeps the cores.'
          : 'The field keeps its embers. The camp keeps your cores.') + '</p>' +
      '<div class="statgrid">' +
        '<div><b>' + fmt(run.score) + '</b><span>SCORE</span></div>' +
        '<div><b>' + (run.battlesCleared || 0) + '/' + (run.maxBattles || GF.MAX_BATTLES) + '</b><span>BATTLES</span></div>' +
        '<div><b>' + (run.kills || 0) + '</b><span>KILLS</span></div>' +
        '<div class="cores"><b>+' + fmt(run.coresEarned) + '</b><span>CORES</span></div>' +
      '</div>' +
      (mod ? '<div class="result-mod"><b>' + mod.name + '</b> — ' + mod.desc + '</div>' : '') +
      dailyLine +
      '<div class="name-entry">' +
        '<label for="nameInput">CALLSIGN</label>' +
        '<input id="nameInput" maxlength="12" autocomplete="off" spellcheck="false" placeholder="PILOT" value="' + esc(App.save.name || '') + '">' +
        '<button type="button" id="btnSaveScore" class="menu-btn small primary">SAVE SCORE</button>' +
        '<button type="button" id="btnCopyResult" class="menu-btn small ghost">COPY RESULT</button>' +
      '</div>' +
      '<div class="result-board"><div class="board-head">TOP RUNS</div>' + boardRows + '</div>' +
      '<div class="row result-actions">' +
        '<button type="button" id="btnRetry" class="menu-btn primary">RUN IT BACK</button>' +
        '<button type="button" id="btnResultCamp" class="menu-btn">CAMP</button>' +
        '<button type="button" id="btnResultMenu" class="menu-btn ghost">MAIN MENU</button>' +
      '</div>';
  }

  function onResultClick(e) {
    if (e.target.closest('#btnSaveScore')) { saveScore(); return; }
    if (e.target.closest('#btnCopyResult')) { copyResult(); return; }
    if (e.target.closest('#btnRetry')) {
      const daily = App.resultRun && App.resultRun.daily;
      App.resultRun = null;
      startNewRun(!!daily);
      return;
    }
    if (e.target.closest('#btnResultCamp')) {
      App.resultRun = null;
      openCamp();
      return;
    }
    if (e.target.closest('#btnResultMenu')) {
      App.resultRun = null;
      App.run = null;
      returnToMenu();
    }
  }

  function saveScore() {
    const run = App.resultRun;
    const input = $('nameInput');
    if (!run || !input) return;
    let name = (input.value || App.save.name || 'PILOT').toUpperCase().replace(/[^A-Z0-9 _-]/g, '').trim().slice(0, 12);
    if (!name) name = 'PILOT';
    App.save.name = name;
    App.save.leaderboard.push({
      name: name,
      score: run.score,
      mode: run.daily ? 'DAILY' : 'EXPEDITION',
      date: GF.today(),
      battles: run.battlesCleared || 0,
      kills: run.kills || 0,
      win: !!run.won
    });
    App.save.leaderboard.sort(function (a, b) { return b.score - a.score; });
    App.save.leaderboard = App.save.leaderboard.slice(0, 25);
    writeSave();
    GF.Audio.play('reward');
    const btn = $('btnSaveScore');
    if (btn) { btn.disabled = true; btn.textContent = 'SAVED'; }
    toast('Callsign ' + name + ' etched into the board.', 'good');
    renderResult(run);
    const input2 = $('nameInput');
    if (input2) input2.value = name;
    const btn2 = $('btnSaveScore');
    if (btn2) { btn2.disabled = true; btn2.textContent = 'SAVED'; }
  }

  function copyResult() {
    const run = App.resultRun;
    if (!run) return;
    const outcome = run.abandoned ? 'RETREAT' : (run.won ? 'VICTORY' : 'DEFEAT');
    const input = $('nameInput');
    let nm = App.save.name || '';
    if (input) {
      nm = (input.value || App.save.name || '').toUpperCase().replace(/[^A-Z0-9 _-]/g, '').trim().slice(0, 12);
    }
    const text = 'HEXFORGE — ' + outcome + ' — ' + fmt(run.score) + ' pts · ' +
      (run.battlesCleared || 0) + '/' + (run.maxBattles || GF.MAX_BATTLES) + ' battles · ' +
      (run.kills || 0) + ' kills' +
      (run.daily ? ' · DAILY ' + (GF.MODIFIER_BY_ID[run.mods[0]] ? GF.MODIFIER_BY_ID[run.mods[0]].name : '') : '') +
      (nm ? ' · ' + nm : '');
    const done = function () { toast('Result copied. Go make someone jealous.', 'good'); };
    const fallback = function () {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        done();
      } catch (e) {
        toast('Copy failed — your browser blocked the clipboard.', 'warn');
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
    GF.Audio.play('click');
  }

  /* ---------------- pause ---------------- */

  function pauseGame() {
    if (!App.run || App.run.phase !== 'battle' || App.screen !== null) return;
    clearTimeout(App.timer);
    App.paused = true;
    App.busy = false;
    App.pendingAbility = null;
    Render.pendingAbility = null;
    const info = $('pauseInfo');
    if (info) {
      info.innerHTML = 'Battle ' + (App.run.battleIndex || 1) + ' of ' + (App.run.maxBattles || GF.MAX_BATTLES) +
        ' · Round ' + (App.run.battle ? App.run.battle.round : 1) +
        ' · ' + fmt(App.run.score || 0) + ' pts' +
        (App.run.daily ? ' · DAILY' : '');
    }
    renderBattleUI();
    showScreen('runmenu');
  }

  function resumeGame() {
    if (!App.run) { returnToMenu(); return; }
    App.paused = false;
    showScreen(null);
    setHUD(true);
    GF.Render.setBattle(App.run.battle || null);
    if (App.run.phase === 'reward') { showReward(); return; }
    step();
  }

  function saveAndQuit() {
    clearTimeout(App.timer);
    App.paused = true;
    saveGame();
    App.run = null;
    returnToMenu();
    toast('Expedition saved. Continue from the main menu.');
  }

  /* ---------------- confirm ---------------- */

  function confirmDialog(title, body, yesLabel, cb, danger) {
    App.confirmReturn = App.screen || 'menu';
    confirmCallback = cb;
    $('confirmTitle').textContent = title;
    $('confirmBody').textContent = body;
    $('confirmYes').textContent = yesLabel || 'CONFIRM';
    $('confirmYes').className = 'menu-btn ' + (danger ? 'danger' : 'primary');
    showScreen('confirm');
  }

  /* ---------------- keyboard ---------------- */

  function onKey(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    const k = e.key;

    if (App.screen === 'help') {
      if (k === 'Escape') {
        e.preventDefault();
        App.save.helpSeen = true; writeSave();
        showScreen(App.helpReturn || 'menu');
      }
      return;
    }
    if (App.screen === 'camp') {
      if (k === 'Escape') { e.preventDefault(); App.buildSlot = -1; returnToMenu(); }
      return;
    }
    if (App.screen === 'leaderboard') {
      if (k === 'Escape') { e.preventDefault(); showScreen('menu'); }
      return;
    }
    if (App.screen === 'result') {
      if (k === 'Escape') { e.preventDefault(); App.run = null; returnToMenu(); }
      return;
    }
    if (App.screen === 'runmenu') {
      if (k === 'Escape') { e.preventDefault(); resumeGame(); }
      return;
    }
    if (App.screen === 'confirm') {
      if (k === 'Escape') { e.preventDefault(); confirmCallback = null; showScreen(App.confirmReturn || 'menu'); }
      return;
    }
    if (App.screen === 'reward') return;

    if (App.screen === null && App.run && App.run.phase === 'battle') {
      if (k === ' ' || k === 'Enter') { e.preventDefault(); doEndTurn(); }
      else if (k === 'Escape') {
        e.preventDefault();
        if (App.pendingAbility) cancelAbility(); else pauseGame();
      } else if (k === 'a' || k === 'A') { e.preventDefault(); toggleAbility(); }
      else if (k === 'm' || k === 'M') { toggleMute(); }
    }
  }

  /* expose a couple of internals for debugging / future hooks */
  App.startNewRun = startNewRun;
  App.renderMenu = renderMenu;
  App.showScreen = showScreen;
  App.refresh = step;
})(typeof globalThis !== 'undefined' ? globalThis : this);
