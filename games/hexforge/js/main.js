/* HEXFORGE — boot. */
(function (root) {
  'use strict';
  const GF = root.GF;

  function fatal(err) {
    console.error(err);
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#080b10;color:#dfeaf2;' +
      'font:14px/1.6 system-ui,sans-serif;padding:32px;display:flex;align-items:center;justify-content:center;text-align:center';
    box.innerHTML = '<div><h1 style="color:#ffb35c;letter-spacing:.12em">HEXFORGE FAILED TO START</h1>' +
      '<p style="color:#8fa3b3;max-width:560px">Something broke before the first turn. ' +
      'Try a hard refresh. Your save is still on this device.</p>' +
      '<pre style="max-width:90vw;overflow:auto;color:#6fe3c4;font-size:12px">' +
      String(err && err.message || err).replace(/</g, '&lt;') + '</pre></div>';
    document.body.appendChild(box);
  }

  function boot() {
    try {
      GF.App.init();
    } catch (err) {
      fatal(err);
      return;
    }

    function loop(now) {
      try {
        GF.Render.frame(now || Date.now());
      } catch (err) {
        console.error(err);
      }
      root.requestAnimationFrame(loop);
    }
    root.requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
