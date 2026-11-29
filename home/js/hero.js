/* draft/js/hero.js: renders the hero into #hero (contract in BRIEF.md). */
(function () {
  const D = window.D, el = D && D.mount('hero');
  if (!el) return;
  const S = D.S || {}, links = ((S.contact || {}).links || []), ig = links.find(l => /instagram.com/.test(l.href || '')),
    handle = ig ? '@' + (ig.href.split('instagram.com/')[1] || '').split(/[/?#]/)[0] : '', hw = (D.W || {}).hero || {}, lede = (S.home || {}).lede || '';
  el.innerHTML =
    '<div class="hero-media"><img class="hero-img" data-hero-img src="assets/world-hero.webp" srcset="assets/world-hero-800.webp 800w, assets/world-hero-1200.webp 1200w, assets/world-hero-1600.webp 1600w, assets/world-hero.webp 2200w" sizes="100vw" alt="" fetchpriority="high" decoding="async"></div>' +
    '<div class="hero-scrim" aria-hidden="true"></div>' +
    '<div class="wrap hero-inner"><div class="hero-text" data-hero-text>' +
      (hw.eyebrow ? '<p class="eyebrow" data-enter>' + D.esc(hw.eyebrow) + '</p>' : '') +
      '<h1 data-enter>' + D.esc(S.name || '') + '</h1>' +
      (ig && handle.length > 1 ? '<a class="hero-social" data-enter href="' + D.esc(ig.href) + '" target="_blank" rel="noopener" aria-label="' + D.esc(ig.label) + '">' + D.esc(handle) + '</a>' : '') +
      '<p class="role" data-enter>' + D.md(lede) + '</p>' +
      '<div id="doors" data-enter></div>' +
    '</div></div>';
})();
