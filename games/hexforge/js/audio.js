/* HEXFORGE — tiny WebAudio synth. No assets, created on first gesture. */
(function (root) {
  'use strict';
  const GF = (root.GF = root.GF || {});

  const Audio = GF.Audio = {
    ctx: null,
    master: null,
    muted: false,
    unlocked: false
  };

  Audio.init = function (muted) {
    Audio.muted = !!muted;
  };

  Audio.unlock = function () {
    if (Audio.unlocked) return;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return;
    try {
      Audio.ctx = new AC();
      Audio.master = Audio.ctx.createGain();
      Audio.master.gain.value = Audio.muted ? 0 : 0.055;
      Audio.master.connect(Audio.ctx.destination);
      Audio.unlocked = true;
    } catch (e) { /* audio is optional */ }
  };

  Audio.setMuted = function (muted) {
    Audio.muted = !!muted;
    if (Audio.master && Audio.ctx) {
      Audio.master.gain.setTargetAtTime(Audio.muted ? 0 : 0.055, Audio.ctx.currentTime, 0.01);
    }
  };

  function tone(freq, freq2, dur, type, delay, gain) {
    if (!Audio.ctx || Audio.muted) return;
    const ctx = Audio.ctx;
    const t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, freq), t0);
    if (freq2 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq2), t0 + dur);
    const peak = (gain == null ? 1 : gain);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(Audio.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, delay, gain, filterFreq) {
    if (!Audio.ctx || Audio.muted) return;
    const ctx = Audio.ctx;
    const t0 = ctx.currentTime + (delay || 0);
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filterFreq || 1200;
    const g = ctx.createGain();
    g.gain.value = gain == null ? 0.5 : gain;
    src.connect(f);
    f.connect(g);
    g.connect(Audio.master);
    src.start(t0);
  }

  Audio.play = function (name) {
    if (!Audio.unlocked || Audio.muted) return;
    switch (name) {
      case 'click': tone(340, 260, 0.05, 'square', 0, 0.35); break;
      case 'select': tone(420, 520, 0.06, 'triangle', 0, 0.3); break;
      case 'move': tone(200, 260, 0.07, 'sine', 0, 0.35); break;
      case 'hit': tone(160, 80, 0.13, 'sawtooth', 0, 0.5); noise(0.09, 0, 0.35, 900); break;
      case 'hurt': tone(120, 60, 0.17, 'square', 0, 0.4); noise(0.1, 0, 0.3, 600); break;
      case 'kill': tone(140, 40, 0.3, 'sawtooth', 0, 0.45); noise(0.22, 0, 0.4, 700); break;
      case 'heal': tone(440, 660, 0.18, 'sine', 0, 0.4); tone(660, 880, 0.18, 'sine', 0.06, 0.25); break;
      case 'shield': tone(300, 520, 0.16, 'triangle', 0, 0.4); break;
      case 'ability': tone(300, 620, 0.16, 'square', 0, 0.3); tone(620, 900, 0.12, 'sine', 0.05, 0.25); break;
      case 'error': tone(150, 110, 0.1, 'square', 0, 0.3); break;
      case 'reward': tone(523, 523, 0.1, 'triangle', 0, 0.35); tone(784, 784, 0.16, 'triangle', 0.09, 0.35); break;
      case 'win':
        [392, 523, 659, 784].forEach(function (f, i) { tone(f, f, 0.26, 'triangle', i * 0.12, 0.4); });
        break;
      case 'lose':
        [330, 262, 208, 156].forEach(function (f, i) { tone(f, f * 0.9, 0.32, 'sawtooth', i * 0.15, 0.28); });
        break;
      default: tone(320, 320, 0.05, 'sine', 0, 0.2);
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
