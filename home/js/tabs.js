(function () {
  var TABS = ['fly', 'cv', 'projects', 'contact'];
  var ALIAS = { '': 'fly', fly: 'fly', hero: 'fly', places: 'fly', cv: 'cv', projects: 'projects', contact: 'contact' };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var current = null;

  function panes() { return Array.prototype.slice.call(document.querySelectorAll('[data-tab]')); }

  function resolve() {
    var id = '';
    try { id = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { id = location.hash.replace(/^#/, ''); }
    if (Object.prototype.hasOwnProperty.call(ALIAS, id)) return { tab: ALIAS[id], target: null };
    var el = id && document.getElementById(id);
    var pane = el && el.closest('[data-tab]');
    if (pane) return { tab: pane.getAttribute('data-tab'), target: el };
    return { tab: 'fly', target: null };
  }

  function route() {
    var r = resolve();
    var changed = r.tab !== current;
    current = r.tab;
    document.documentElement.dataset.tab = r.tab;
    panes().forEach(function (p) {
      var show = p.getAttribute('data-tab') === r.tab;
      p.hidden = !show;
      p.classList.remove('tab-in');
      if (show && changed && !reduce) { void p.offsetWidth; p.classList.add('tab-in'); }
    });
    if (r.target) {
      var h = document.getElementById('top');
      var off = (h ? h.offsetHeight : 0) + 16;
      var y = r.target.getBoundingClientRect().top + window.scrollY - off;
      window.scrollTo(0, Math.max(0, y));
    } else if (changed) {
      window.scrollTo(0, 0);
    }
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    if (changed) document.dispatchEvent(new CustomEvent('tabchange', { detail: { tab: r.tab } }));
  }

  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
})();
