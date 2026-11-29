/* draft/js/cvtools.js: fills #cv-tools (filter, Copy email, Save as PDF) and filters the rendered CV rows. */
(function () {
  const D = window.D;
  const box = D && D.mount('cv-tools');
  if (!box) return;
  const home = D.S.home || {}, contact = D.S.contact || {};
  box.innerHTML =
    `<input class="cv-filter" type="search" autocomplete="off" spellcheck="false" placeholder="${D.esc(home.filter)}" aria-label="${D.esc(home.filter)}">` +
    `<button class="cv-pill" type="button" data-act="copy">${D.esc(contact.copyLabel)}</button>` +
    `<button class="cv-pill" type="button" data-act="pdf">${D.esc(home.pdf)}</button>`;

  const input = box.querySelector('.cv-filter');
  const cv = D.mount('cv') || document;
  let timer = 0;

  function apply() {
    const q = input.value.trim().toLowerCase();
    const secs = cv.querySelectorAll('.cv-sec');
    let any = false;
    secs.forEach(sec => {
      let hits = 0;
      sec.querySelectorAll('li.tl-row').forEach(li => {
        const ok = !q || li.textContent.toLowerCase().includes(q);
        li.hidden = !ok;
        if (ok) hits++;
      });
      sec.querySelectorAll('li.tl-sub').forEach(li => { li.hidden = !!q && !hits; });
      sec.hidden = !!q && !hits;
      if (hits || !q) any = true;
    });
    const empty = cv.querySelector('.cv-empty');
    if (empty) empty.hidden = any || !q;
  }

  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(apply, 80); });
  input.addEventListener('keydown', e => {
    if (e.key === 'Escape' && input.value) { input.value = ''; clearTimeout(timer); apply(); }
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    if (b.dataset.act === 'copy') D.copy(contact.email);
    else window.print();
  });
})();
