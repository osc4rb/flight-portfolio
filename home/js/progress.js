(function () {
  'use strict';
  if (window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()')) return;
  var bar = document.querySelector('#top .progress');
  if (!bar) return;
  var ticking = false;
  function update() {
    ticking = false;
    var el = document.documentElement;
    var max = el.scrollHeight - el.clientHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, (window.scrollY || el.scrollTop) / max)) : 0;
    bar.style.transform = 'scaleX(' + p + ')';
  }
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
})();
