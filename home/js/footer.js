(function () {
  const D = window.D, el = D && D.mount('foot');
  if (!el) return;
  const c = D.S.contact || {};
  const lines = (c.footer || []).map(t => `<p>${D.esc(t)}</p>`).join('');
  const links = (c.links || []).filter(l => l.href).map(l => {
    const mail = /^mailto:/i.test(l.href);
    const text = mail ? c.email : l.label;
    const ext = /^https?:/i.test(l.href) ? ' target="_blank" rel="noopener"' : '';
    return `<a href="${D.esc(l.href)}"${ext}>${D.esc(text)}</a>`;
  }).join('');
  el.setAttribute('data-enter', '');
  el.innerHTML = `<div class="wrap-width"><div>${lines}</div><nav class="foot-links">${links}</nav></div>`;
})();
