/* draft/js/hero.js: renders the hero into #hero (contract in BRIEF.md). */
(function () {
  const D = window.D, el = D && D.mount('hero');
  if (!el) return;
  const S = D.S || {}, hw = (D.W || {}).hero || {}, lede = (S.home || {}).lede || '';
  el.innerHTML =
    '<div class="hero-media"><img class="hero-img" data-hero-img src="assets/world-hero.webp" alt="" fetchpriority="high" decoding="async"></div>' +
    '<div class="hero-scrim" aria-hidden="true"></div>' +
    '<div class="wrap hero-inner"><div class="hero-text" data-hero-text>' +
      (hw.eyebrow ? '<p class="eyebrow" data-enter>' + D.esc(hw.eyebrow) + '</p>' : '') +
      '<h1 data-enter>' + D.esc(S.name || '') + '</h1>' +
      '<p class="role" data-enter>' + D.md(lede) + '</p>' +
      '<div id="doors" data-enter></div>' +
    '</div></div>';
})();
