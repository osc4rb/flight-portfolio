/* home/case.js: draws a project page. <html data-page="adsb"> names the page; its words are home.cases.adsb in site.js, its
   title and tag the home.projects item with the same `page`. */
(function () {
  const S = window.FLIGHT_SITE || {}, H = S.home || {}, W = H.caseWords || {}, tabs = H.tabs || {};
  const id = document.documentElement.dataset.page;
  const list = (H.projects || []).filter(p => p.page && (H.cases || {})[p.page]);
  const at = list.findIndex(p => p.page === id);
  if (at < 0) { location.replace('../index.html#projects'); return; }
  const p = list[at], c = H.cases[id], next = list[(at + 1) % list.length];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const tgt = h => /^https?:/i.test(h) ? ' target="_blank" rel="noopener noreferrer"' : '';
  const ul = a => `<ul>${a.map(t => `<li>${esc(t)}</li>`).join('')}</ul>`;
  const part = (title, body) => body ? `<h2>${esc(title)}</h2>${body}` : '';
  const figure = f => {
    if (!f) return '';
    const rows = f.rows || f.table && (((S.world || {}).sites || {})[f.table] || {}).findings;
    const body = rows ? `<table>${rows.map(r => `<tr><th scope="row">${esc(r.check)}</th><td>${esc(r.text)}</td></tr>`).join('')}</table>`
      : `<img src="${esc(f.img)}" width="${f.w}" height="${f.h}" alt="${esc(f.alt)}" decoding="async">`;
    return `<figure>${body}<figcaption>${esc(f.caption)}</figcaption></figure>`;
  };
  document.querySelector('.me').textContent = S.name || '';
  document.querySelector('.tabs').innerHTML = [ 'cv', 'projects', 'contact' ].map(k =>
    `<a href="../index.html#${k}"${k === 'projects' ? ' class="on"' : ''}>${esc(tabs[k])}</a>`).join('');
  document.querySelector('.case').innerHTML = `<a class="up" href="../index.html#projects">← ${esc(W.back)}</a>` +
    `<h1>${esc(p.title)}</h1><p class="tag">${esc(p.tag)}${p.chips ? ' · ' + p.chips.map(esc).join(' · ') : ''}</p>` +
    part(W.problem, `<p>${esc(c.problem)}</p>`) + part(W.did, ul(c.did)) +
    part(W.result, c.result && `<p>${esc(c.result)}</p>`) + figure(c.figure) +
    part(W.limits, ul(c.limits)) +
    (c.links.length ? `<p class="out">${c.links.map(([ t, h ]) => `<a href="${esc(h)}"${tgt(h)}>${esc(t)}</a>`).join('')}</p>` : '') +
    `<p class="next">${esc(W.next)} <a href="${esc(next.page)}.html">${esc(next.title)}</a></p>`;
})();
