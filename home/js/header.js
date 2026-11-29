/* draft/js/header.js: the sticky header (renders into #top). */
(function () {
  const D = window.D, top = D.mount('top');
  if (!top) return;
  const W = D.W.nav || {};
  const links = ['fly', 'cv', 'projects', 'contact'];
  const a = k => `<a href="#${k}" data-sec="${k}">${D.esc(W[k])}</a>`;
  top.innerHTML =
    `<div class="hd-bar wrap">` +
      `<a class="hd-logo" href="#fly">${D.esc(D.S.name)}</a>` +
      `<nav class="hd-nav" aria-label="${D.esc(D.S.name)}"><span class="hd-pill" aria-hidden="true"></span>${links.map(a).join('')}</nav>` +
      `<button class="hd-btn" type="button" aria-expanded="false" aria-controls="hd-menu" aria-label="${D.esc(W.menu || D.S.name)}"><i></i><i></i><i></i></button>` +
    `</div>` +
    `<div class="hd-menu" id="hd-menu" hidden>${links.map(a).join('')}</div>` +
    `<span class="progress" aria-hidden="true"></span>`;

  const nav = top.querySelector('.hd-nav'), pill = nav.querySelector('.hd-pill');
  const btn = top.querySelector('.hd-btn'), menu = top.querySelector('.hd-menu');

  // scrolled state

  // active pill
  let active = null;
  const place = () => {
    const el = active && nav.querySelector(`a[data-sec="${active}"]`);
    nav.querySelectorAll('a').forEach(x => x.classList.toggle('on', x === el));
    if (!el || !el.offsetWidth) { pill.classList.remove('show'); return }
    pill.style.width = el.offsetWidth + 'px';
    pill.style.transform = `translateX(${el.offsetLeft}px)`;
    pill.classList.add('show');
  };
  const update = () => { active = document.documentElement.dataset.tab || null; place(); };
  const onScroll = () => top.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  document.addEventListener('tabchange', update);
  addEventListener('resize', update);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(update);
  update();

  // menu
  const setMenu = open => {
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', open);
    top.classList.toggle('open', open);
  };
  btn.addEventListener('click', () => setMenu(menu.hidden));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false) });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); btn.focus() } });
  matchMedia('(min-width: 1024px)').addEventListener('change', e => { if (e.matches) setMenu(false) });
})();
