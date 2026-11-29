/* draft/js/cv.js: renders #cv from D.S.home.sections. */
(function () {
  const D = window.D, host = D && D.mount('cv');
  if (!host) return;
  const H = D.S.home || {}, visit = H.visit || {};
  const link = (href, inner) => {
    const ext = /^https?:/i.test(href);
    return `<a class="tl-lead" href="${D.esc(href)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${inner}</a>`;
  };
  const row = (it, sec) => {
    const lead = it.lead ? (it.href ? link(it.href, D.esc(it.lead)) : `<b class="tl-lead">${D.esc(it.lead)}</b>`) : '';
    const room = it.room || sec.room;
    const go = room && visit[room] ? `<a class="tl-visit" href="${D.esc(D.world(room))}">${D.esc(visit[room])} →</a>` : '';
    return `<li class="tl-row"><span class="tl-dot" aria-hidden="true"></span>` +
      `<span class="tl-when">${D.esc(it.when || '')}</span>` +
      `<div class="tl-body"><p>${lead}${lead && it.text ? ' ' : ''}${D.esc(it.text || '')}</p>${go}</div></li>`;
  };
  const sec = s => `<div class="cv-sec" id="${D.esc(s.id)}"><h3>${D.esc(s.title)}</h3><ol class="tl">` +
    (s.items || []).map(it => it.sub ? `<li class="tl-sub">${D.esc(it.sub)}</li>` : row(it, s)).join('') + `</ol></div>`;
  host.innerHTML = D.label((D.W.cv || {}).title) + '<div id="cv-tools"></div>' +
    (H.sections || []).map(sec).join('') + `<p class="cv-empty" hidden>${D.esc(H.empty)}</p>`;
})();
