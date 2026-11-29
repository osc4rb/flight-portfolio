/* draft/js/letter.js: the contact section and the letter dialog (husam.world's "special delivery", measured). */
(function () {
  const D = window.D, S = D.S, W = D.W, c = S.contact || {}, cw = W.contact || {};
  const root = D.mount('contact');
  if (!root) return;

  const links = (c.links || []).filter(l => l.href && !/^mailto:/i.test(l.href));
  root.innerHTML = `
    ${D.label(cw.title, 'contact-title')}
    <a class="mail-link" href="mailto:${D.esc(c.email)}">${D.esc(c.email)}</a>
    ${links.length ? `<ul class="mail-links">${links.map(l => `<li><a href="${D.esc(l.href)}" target="_blank" rel="noopener">${D.esc(l.label)} <span class="arw" aria-hidden="true">→</span></a></li>`).join('')}</ul>` : ''}
    <div class="mail-row"><button type="button" class="pill" data-letter-open aria-haspopup="dialog">${D.esc(cw.open)}</button></div>
    <dialog class="letter" aria-label="${D.esc(S.name)}">
      <div class="airmail"><div class="paper">
        <img class="stamp" data-src="${D.esc(String(S.avatar).replace(/size=\d+/, "size=112"))}" alt="${D.esc(S.avatarAlt)}" width="56" height="56">
        <p class="l-name">${D.esc(S.name)}</p>
        <div class="l-mail"><a href="mailto:${D.esc(c.email)}">${D.esc(c.email)}</a>
          <button type="button" class="l-copy">${D.esc(c.copyLabel)}</button></div>
        ${links.length ? `<ul class="l-links">${links.map(l => `<li><a href="${D.esc(l.href)}" target="_blank" rel="noopener">${D.esc(l.label)}</a></li>`).join('')}</ul>` : ''}
        <button type="button" class="l-close">${D.esc(cw.close)}</button>
      </div></div>
    </dialog>`;

  const dlg = root.querySelector('dialog.letter'), opener = root.querySelector('[data-letter-open]');
  let closing = false;

  const open = () => {
    if (dlg.open) return;
    closing = false; dlg.classList.remove('closing');
    const im = dlg.querySelector(".stamp"); if (!im.src) im.src = im.dataset.src;
    dlg.showModal();
    dlg.querySelector('.l-close').focus();
  };
  const finish = () => { dlg.classList.remove('closing'); dlg.close(); closing = false; opener.focus(); };
  const close = () => {
    if (!dlg.open || closing) return;
    if (D.reduced.matches) return finish();
    closing = true; dlg.classList.add('closing');
    setTimeout(finish, 300);
  };

  opener.addEventListener('click', open);
  dlg.querySelector('.l-close').addEventListener('click', close);
  dlg.querySelector('.l-copy').addEventListener('click', () => D.copy(c.email));
  dlg.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dlg.addEventListener('click', e => { if (e.target === dlg) close(); });
})();
