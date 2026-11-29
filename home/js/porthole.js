/* draft/js/porthole.js: adds the turning layer to .porthole and gives it husam.world's stir on the 'stir' event. */
(function () {
  const D = window.D; if (!D) return;
  document.querySelectorAll('.porthole').forEach(p => {
    const view = document.createElement('span');
    view.className = 'porthole-view';
    view.setAttribute('aria-hidden', 'true');
    p.prepend(view);

    let hop = null, raf = 0;
    p.addEventListener('stir', () => {
      if (D.reduced.matches) return;
      if (hop) hop.cancel();
      hop = p.animate(
        [{ translate: '0 0' }, { translate: '0 -6px', offset: .35 }, { translate: '0 0' }],
        { duration: 900, easing: 'cubic-bezier(.25,1,.5,1)' });
      const spin = view.getAnimations().find(a => a.animationName === 'porthole-turn');
      if (!spin) return;
      cancelAnimationFrame(raf);
      const t0 = performance.now(), peak = 30, dur = 1100;
      const step = now => {
        const k = Math.min(1, (now - t0) / dur);
        spin.updatePlaybackRate(1 + (peak - 1) * Math.pow(1 - k, 3));
        if (k < 1) raf = requestAnimationFrame(step); else spin.updatePlaybackRate(1);
      };
      raf = requestAnimationFrame(step);
    });
  });
})();
