/* entrance: CSS does the motion; this sets the measured delays (h1 and role 0, #doors .07s, #foot .18s if it is in
   the first viewport), skips on reduced motion / history return, and removes the animation when done. */
(function () {
  var root = document.documentElement;
  var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  var back = !!nav && nav.type === 'back_forward';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (back || reduced) {
    root.classList.add('enter-skip');
  } else {
    var max = 0;
    document.querySelectorAll('[data-enter]').forEach(function (el) {
      var d = 0;
      if (el.id === 'doors') d = 0.07;
      else if (el.id === 'foot') {
        if (el.getBoundingClientRect().top >= window.innerHeight) { el.removeAttribute('data-enter'); return; }
        d = 0.18;
      }
      el.style.setProperty('--enter-delay', d + 's');
      if (d > max) max = d;
    });
    setTimeout(function () { root.classList.add('enter-done'); }, (max + 0.8) * 1000 + 100);
  }

  window.addEventListener('pageshow', function (e) {
    if (e.persisted) root.classList.add('enter-skip');
  });
})();
