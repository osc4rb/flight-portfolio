(function () {
  var dots = document.querySelectorAll('.tl-row .tl-dot');
  if (!dots.length) return;
  function light(d) { d.classList.add('on'); }
  if (!('IntersectionObserver' in window)) { dots.forEach(light); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var d = e.target.querySelector('.tl-dot');
      if (d) light(d);
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -15% 0px', threshold: 0.1 });
  dots.forEach(function (d) { io.observe(d.closest('.tl-row')); });
})();
