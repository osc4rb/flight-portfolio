/* draft/js/cv.js: renders #cv from D.S.home.sections. */
(function () {
  const D = window.D, host = D && D.mount('cv');
  if (!host) return;
  const H = D.S.home || {}, visit = H.visit || {};
  const link = (href, inner) => {
    const ext = /^https?:/i.test(href);
    return `<a class="tl-lead" href="${D.esc(href)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${inner}</a>`;
  };
  const secRoom = s => {
    if (s.room) return s.room;
    const c = {};
    (s.items || []).forEach(i => { if (i.room) c[i.room] = (c[i.room] || 0) + 1; });
    return Object.keys(c).sort((a, b) => c[b] - c[a])[0] || '';
  };
  const row = (it, sec) => {
    const lead = it.lead ? (it.href ? link(it.href, D.esc(it.lead)) : `<b class="tl-lead">${D.esc(it.lead)}</b>`) : '';
    const room = it.room && it.room !== secRoom(sec) ? it.room : '';
    const go = room && visit[room] ? `<a class="tl-visit" href="${D.esc(D.world(room))}">${D.esc(visit[room])} →</a>` : '';
    return `<li class="tl-row"><span class="tl-dot" aria-hidden="true"></span>` +
      `<span class="tl-when">${D.esc(it.when || '')}</span>` +
      `<div class="tl-body"><p>${lead}${lead && it.text ? ' ' : ''}${D.esc(it.text || '')}</p>${go}</div></li>`;
  };
  const head = s => {
    const r = secRoom(s);
    return `<div class="cv-sh"><h3>${D.esc(s.title)}</h3>` +
      (r && visit[r] ? `<a class="cv-visit" href="${D.esc(D.world(r))}">${D.esc(visit[r])} <span class="arr">→</span></a>` : '') + '</div>';
  };
  const sec = s => `<div class="cv-sec" id="${D.esc(s.id)}">${head(s)}<ol class="tl">` +
    (s.items || []).map(it => it.sub ? `<li class="tl-sub">${D.esc(it.sub)}</li>` : row(it, s)).join('') + `</ol></div>`;
  host.innerHTML = D.label((D.W.cv || {}).title) + '<div id="cv-tools"></div>' +
    (H.sections || []).map(sec).join('') + `<p class="cv-empty" hidden>${D.esc(H.empty)}</p>`;
})();
