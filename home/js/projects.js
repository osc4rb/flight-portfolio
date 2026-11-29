/* draft/js/projects.js: renders #projects. */
(function () {
  const D = window.D, el = D.mount('projects');
  if (!el) return;
  const list = (D.S.home || {}).projects || [];
  const card = p => {
    const ext = /^https?:/i.test(p.href || '');
    const href = p.href ? (ext ? p.href : p.href.replace(/^\/+/, '')) : (p.tag === 'This site' ? D.world() : '');
    const t = D.esc(p.title);
    const title = href
      ? `<a class="pj-link" href="${D.esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a><span class="arw" aria-hidden="true"> →</span>`
      : t;
    const chips = p.chips && p.chips.length ? `<p class="pj-chips">${p.chips.map(D.esc).join(' · ')}</p>` : '';
    return `<article class="card pj" data-reveal data-tilt><span class="pj-tag">${D.esc(p.tag)}</span><h3 class="pj-title">${title}</h3><p class="pj-text">${D.esc(p.text)}</p>${chips}</article>`;
  };
  el.innerHTML = D.label((D.W.projects || {}).title, 'projects-title') + `<div class="pj-grid">${list.map(card).join('')}</div>`;
})();
