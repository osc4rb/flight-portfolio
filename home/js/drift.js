(function () {
  'use strict';
  if (window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()')) return;
  var rm = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (rm.matches) return;
  var wide = window.matchMedia('(min-width: 640px)');
  var img = document.querySelector('[data-hero-img]');
  var txt = document.querySelector('[data-hero-text]');
  if (!img && !txt) return;
  var ticking = false;
  var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };

  function apply() {
    ticking = false;
    var y = window.scrollY, vh = window.innerHeight;
    if (img) {
      var p = clamp(y / (0.9 * vh));
      img.style.transform = 'translateY(' + (6 * p) + '%) scale(' + (1 + 0.14 * p) + ')';
    }
    if (txt) {
      if (wide.matches) {
        var q = clamp(y / (0.55 * vh));
        txt.style.opacity = String(1 - q);
        txt.style.transform = 'translateY(' + (-36 * q) + 'px)';
      } else {
        txt.style.opacity = '';
        txt.style.transform = '';
      }
    }
  }
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(apply); }
  }
  function stop() {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    if (img) img.style.transform = '';
    if (txt) { txt.style.opacity = ''; txt.style.transform = ''; }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  if (rm.addEventListener) rm.addEventListener('change', function (e) {
    if (e.matches) stop(); else { window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onScroll, { passive: true }); apply(); }
  });
  apply();
})();
