/* draft/js/projects.js: renders #projects. */
(function () {
  const D = window.D, el = D.mount('projects');
  if (!el) return;
  const list = (D.S.home || {}).projects || [];
  const W = D.S.world || {}, ints = W.interiors || {}, doors = W.doors || [], vis = (D.S.home || {}).visit || {};
  // the room that holds this project: one with a record entry for it wins, else the first listing it
  const roomOf = title => {
    let first = '';
    for (const id of Object.keys(ints)) {
      const things = Object.values(ints[id].things || {}).filter(t => t.project === title);
      if (!things.length) continue;
      if (things.some(t => t.record)) return id;
      first = first || id;
    }
    return first;
  };
  const visitLabel = id => {
    if (vis[id]) return vis[id];
    const d = doors.find(x => x.id === id);
    return 'Visit ' + (d ? d.name : id); // pattern "Visit " + door name is hard-coded here
  };
  const card = p => {
    const ext = /^https?:/i.test(p.href || '');
    const href = p.href ? (ext ? p.href : p.href.replace(/^\/+/, '')) : (p.tag === 'This site' ? D.world() : '');
    const t = D.esc(p.title);
    const title = href
      ? `<a class="pj-link" href="${D.esc(href)}"${ext ? ' target="_blank" rel="noopener"' : ''}>${t}</a><span class="arw" aria-hidden="true"> →</span>`
      : t;
    const chips = p.chips && p.chips.length ? `<p class="pj-chips">${p.chips.map(D.esc).join(' · ')}</p>` : '';
    const room = roomOf(p.title);
    const visit = room ? `<a class="pj-visit" href="${D.esc(D.world(room))}">${D.esc(visitLabel(room))} →</a>` : '';
    return `<article class="card pj" data-reveal data-tilt><span class="pj-tag">${D.esc(p.tag)}</span><h3 class="pj-title">${title}</h3><p class="pj-text">${D.esc(p.text)}</p>${chips}${visit}</article>`;
  };
  el.innerHTML = D.label((D.W.projects || {}).title, 'projects-title') + `<div class="pj-grid">${list.map(card).join('')}</div>`;
})();
