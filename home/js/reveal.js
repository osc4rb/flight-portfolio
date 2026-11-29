(function () {
  var els = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
  if (!els.length) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(el) { el.classList.add('is-visible'); }
  if (reduce || !('IntersectionObserver' in window)) { els.forEach(show); return; }

  function reveal(batch) {
    batch.forEach(function (el, i) {
      var d = Math.min(i * 70, 350);
      if (d) el.style.transitionDelay = d + 'ms';
      show(el);
      setTimeout(function () { el.style.transitionDelay = ''; }, 1100);
    });
  }

  var io = new IntersectionObserver(function (entries) {
    var batch = entries.filter(function (e) { return e.isIntersecting; })
      .map(function (e) { return e.target; });
    batch.sort(function (a, b) {
      return a.compareDocumentPosition(b) & 4 ? -1 : 1;
    });
    batch.forEach(function (el) { io.unobserve(el); });
    reveal(batch);
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

  els.forEach(function (el) { io.observe(el); });
})();
