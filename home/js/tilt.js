/* draft/js/tilt.js: pointer tilt and glare for [data-tilt]. */
(function () {
  const D = window.D;
  if (!D) return;
  const MAX = 9, LIFT = -3;
  const ready = el => !el.hasAttribute('data-reveal') || el.classList.contains('is-visible');
  const bind = el => {
    if (el.__tilt) return;
    el.__tilt = true;
    let raf = 0, px = 0, py = 0, on = false;
    const frame = () => {
      raf = 0;
      if (!on) return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = Math.min(1, Math.max(0, (px - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (py - r.top) / r.height));
      el.style.setProperty('--gx', (px - r.left) + 'px');
      el.style.setProperty('--gy', (py - r.top) + 'px');
      el.style.transform = 'perspective(900px) rotateX(' + ((0.5 - y) * MAX).toFixed(2) + 'deg) rotateY(' + ((x - 0.5) * MAX).toFixed(2) + 'deg) translateY(' + LIFT + 'px)';
    };
    const leave = () => {
      on = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      el.classList.remove('is-tilting');
      el.style.transform = '';
    };
    el.addEventListener('pointermove', e => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      if (!D.fine.matches || D.reduced.matches || !ready(el)) { if (on) leave(); return; }
      px = e.clientX; py = e.clientY;
      if (!on) { on = true; el.classList.add('is-tilting'); }
      if (!raf) raf = requestAnimationFrame(frame);
    });
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointercancel', leave);
  };
  const scan = () => document.querySelectorAll('[data-tilt]').forEach(bind);
  scan();
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
})();
