/* home/front.js: the front page (v7). All words come from site.js (window.FLIGHT_SITE).
   The first screen: the name, one line, the way into the world (a porthole holding a real render of the world's start)
   and the CV; the contact line at its foot. Below: the CV, the projects beside it, and the contact.
   Pressing the porthole button grows a circle of the world's background out of the porthole and opens
   world/index.html?start=1, so the world starts without a second click (world/game/Reveal.js).
   Hash routes: #cv, #projects, #contact and every CV section id (#research...) land on that part of the page.
   ?plain=1 (the computer inside the world) shows the CV alone. */
(function () {
  const S = window.FLIGHT_SITE || {};
  const H = S.home || {}, C = S.contact || {};
  const doc = document.documentElement;
  const plain = doc.classList.contains('plain');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ext = h => /^https?:/i.test(h || '');
  const tgt = h => ext(h) ? ' target="_blank" rel="noopener noreferrer"' : '';
  const world = go => 'world/index.html' + (go ? '?go=' + encodeURIComponent(go) : '');
  const START = 'world/index.html?start=1';
  const tabs = H.tabs || {};
  const links = (C.links || []).filter(l => l.href && !/^mailto:/i.test(l.href));
  const short = l => { const n = H.linkNames || {}; const k = Object.keys(n).find(d => (l.href || '').includes(d)); return k ? n[k] : l.label; };

  /* copy the email; the button says so for a moment */
  const copy = async btn => {
    const mail = window.FLIGHT_MAIL ? window.FLIGHT_MAIL(C.email) : C.email;
    try { await navigator.clipboard.writeText(mail); }
    catch (e) { const t = document.createElement('textarea'); t.value = mail; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.append(t); t.select(); try { document.execCommand('copy'); } catch (er) {} t.remove(); }
    if (!btn) return;
    const was = btn.dataset.label || (btn.dataset.label = btn.textContent);
    btn.textContent = H.copied || was;
    clearTimeout(btn._t); btn._t = setTimeout(() => { btn.textContent = was; }, 1600);
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    if (b.dataset.act === 'copy') copy(b);
    else if (b.dataset.act === 'pdf') window.print();
    else if (b.dataset.act === 'clear') { const i = $('.find input'); if (i) { i.value = ''; i.dispatchEvent(new Event('input')); i.focus(); } }
  });

  /* ------------------------------------------------------------ the CV */
  const cv = $('#cv');
  const visit = H.visit || {};
  const go = (room, cls) => !plain && room && visit[room] ? `<a class="${cls}" href="${esc(world(room))}">${esc(visit[room])}</a>` : '';
  const roomOf = s => {
    if (s.room) return s.room;
    const n = {};
    (s.items || []).forEach(i => { if (i.room) n[i.room] = (n[i.room] || 0) + 1; });
    const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0];
    return top && n[top] * 2 > (s.items || []).filter(i => !i.sub).length ? top : '';      // only a room most of the section's rows share
  };
  const row = (it, sec) => {
    const href = plain && /^world\//.test(it.href || '') ? '' : it.href;      // the computer inside the world does not open the world again
    const lead = it.lead ? (href ? `<a class="lead" href="${esc(href)}"${tgt(href)}>${esc(it.lead)}</a>` : `<b>${esc(it.lead)}</b>`) : '';
    return `<li><span class="when">${esc(it.when || '')}</span><div>${lead}${lead && it.text ? ' ' : ''}${esc(it.text || '')}</div></li>`;
  };
  const sections = (H.education ? [ H.education ] : []).concat(H.sections || []);
  // education: the school, then one line each (major, minor, ...)
  const edu = s => `<div class="edu"><span class="when">${esc(s.when || '')}</span><div><p class="edu-school"><b>${esc(s.school)}</b><span>${esc(s.place || '')}</span></p>${s.note ? `<p class="edu-note">${esc(s.note)}</p>` : ''}` +
    `<dl>${(s.lines || []).map(([ k, v ]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div></div>`;
  const sec = s => `<section class="cv-sec" id="${esc(s.id)}" aria-labelledby="h-${esc(s.id)}"><div class="sh"><h3 id="h-${esc(s.id)}"><a href="#${esc(s.id)}">${esc(s.title)}</a></h3>${go(roomOf(s), 'more')}</div>` +
    (s.lines ? edu(s) : '<ul class="rows">' + (s.items || []).map(it => it.sub ? `<li class="sub">${esc(it.sub)}</li>` : row(it, s)).join('') + '</ul>') + '</section>';
  cv.innerHTML = `<h2 class="blk">${esc(tabs.cv)}</h2>` +
    `<nav class="index" aria-label="${esc(tabs.cv)}">${sections.map(s => `<a href="#${esc(s.id)}">${esc(s.title)}</a>`).join(' &middot; ')}</nav>` +
    `<form class="find" role="search" onsubmit="return false"><label>${esc(H.filter)} <input type="search" autocomplete="off" spellcheck="false" placeholder="${esc(H.filterHint || '')}"></label>` +
    `<span class="act"><button class="tbtn" type="button" data-act="copy">${esc(H.copyEmail)}</button><button class="tbtn" type="button" data-act="pdf">${esc(H.pdf)}</button></span></form>` +
    `<p class="none" hidden>${esc(H.empty)} <button class="tbtn" type="button" data-act="clear">${esc(H.clear)}</button></p>` +
    sections.map(sec).join('');

  /* ------------------------------------------------------------ the projects, beside the CV */
  const pj = $('#projects');
  if (!plain) {
    const ints = (S.world || {}).interiors || {};
    const roomFor = title => {
      let first = '';
      for (const id of Object.keys(ints)) {
        const things = Object.values(ints[id].things || {}).filter(x => x.project === title);
        if (!things.length) continue;
        if (things.some(x => x.record)) return id;
        first = first || id;
      }
      return first;
    };
    const item = p => {
      const href = p.href ? (ext(p.href) ? p.href : p.href.replace(/^\/+/, '')) : '';
      const page = p.page && (H.cases || {})[p.page] ? 'projects/' + p.page + '.html' : '';      // its project page, else the live thing
      const main = page || href;
      const title = main ? `<a href="${esc(main)}"${tgt(main)}>${esc(p.title)}</a>` : esc(p.title);
      const room = roomFor(p.title);
      return `<li><span class="tag">${esc(p.tag)}</span><h3>${title}</h3><p class="text">${esc(p.text)}</p>` +
        (p.chips && p.chips.length ? `<p class="chips">${p.chips.map(esc).join(' · ')}</p>` : '') +
        (page ? `<a class="visit" href="${esc(page)}" aria-label="${esc((H.caseWords || {}).more + ': ' + p.title)}">${esc((H.caseWords || {}).more)}</a>` : '') +
        (page && ext(href) ? `<a class="visit" href="${esc(href)}"${tgt(href)} aria-label="${esc((H.caseWords || {}).open + ': ' + p.title)}">${esc((H.caseWords || {}).open)}</a>` : '') +
        (room && visit[room] ? `<a class="visit" href="${esc(world(room))}">${esc(visit[room])}</a>` : '') + '</li>';
    };
    pj.innerHTML = `<h2 class="blk">${esc(tabs.projects)}</h2><ul class="pj-list">${(H.projects || []).map(item).join('')}</ul>`;
  }

  /* ------------------------------------------------------------ the filter (CV rows and projects) */
  const input = $('.find input', cv);
  let ft = 0;
  const apply = () => {
    const q = input.value.trim().toLowerCase();
    let any = false;
    cv.querySelectorAll('.cv-sec').forEach(s => {
      let hits = 0, sub = null, seen = 0;
      const endGroup = () => { if (sub) sub.hidden = !!q && !seen; };
      s.querySelectorAll('.rows>li').forEach(li => {
        if (li.classList.contains('sub')) { endGroup(); sub = li; seen = 0; return; }
        const ok = !q || li.textContent.toLowerCase().includes(q);
        li.hidden = !ok; if (ok) { hits++; seen++; }
      });
      endGroup();
      s.hidden = !!q && !hits;
      if (hits) any = true;
    });
    let pjHits = 0;
    pj.querySelectorAll('.pj-list>li').forEach(li => { const ok = !q || li.textContent.toLowerCase().includes(q); li.hidden = !ok; if (ok) pjHits++; if (ok && q) any = true; });
    pj.hidden = !!q && !pjHits;
    $('.none', cv).hidden = any || !q;
  };
  input.addEventListener('input', () => { clearTimeout(ft); ft = setTimeout(apply, 80); });
  input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { input.value = ''; apply(); } });

  const landOnHash = () => {
    let id = '';
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { id = location.hash.slice(1); }
    const el = id && !/^(fly|hero|places|top)$/.test(id) && document.getElementById(id);
    if (el) el.scrollIntoView({ block: 'start' });
    return !!el;
  };
  if (plain) { landOnHash(); return; }

  /* ------------------------------------------------------------ the first screen and the bar */
  $('.me').textContent = S.name || '';
  $('.tabs').innerHTML = ['cv', 'projects', 'contact'].map(k => `<a href="#${k}" data-spy="${k}">${esc(tabs[k] || k)}</a>`).join('');
  $('.h-name').textContent = S.name || '';
  $('.h-line').innerHTML = esc(H.line || '') + (H.study ? `<span class="h-study">${esc(H.study)}</span>` : '');
  $('.h-world .h-word').textContent = H.enter || '';
  $('.h-cv .h-word').textContent = H.read || '';
  $('.h-foot').innerHTML = (C.email ? `<a href="mailto:${esc(C.email)}">${esc(C.email)}</a>` : '') +
    links.map(l => `<a href="${esc(l.href)}"${tgt(l.href)}>${esc(short(l))}</a>`).join('');

  /* ------------------------------------------------------------ the contact, at the end */
  $('#contact').innerHTML = `<h2 class="blk">${esc(tabs.contact)}</h2>` +
    `<p class="mail"><a href="mailto:${esc(C.email)}">${esc(C.email)}</a><button class="tbtn" type="button" data-act="copy">${esc(H.copy)}</button></p>` +
    (C.schoolEmail ? `<p class="mail"><a href="mailto:${esc(C.schoolEmail)}">${esc(C.schoolEmail)}</a></p>` : '') +
    (links.length ? `<p class="links">${links.map(l => `<a href="${esc(l.href)}"${tgt(l.href)}>${esc(short(l))}</a>`).join('')}</p>` : '') +
    (C.footer || []).map(t => `<p class="fine">${esc(t)}</p>`).join('');

  /* ------------------------------------------------------------ landing: a hash goes straight to its part, no entrance */
  const deep = landOnHash();
  doc.classList.add(deep ? 'deep' : 'ready');
  requestAnimationFrame(() => doc.classList.add('smooth'));

  /* the bar: tinted once the page moves, the small name once the big one has gone, the tab you are in */
  const bar = $('#bar'), big = $('.h-name'), side = () => pj.offsetLeft > cv.offsetLeft + 100;
  const spies = [...document.querySelectorAll('[data-spy]')];
  let tick = 0, pick = '';      /* side by side, CV and Projects share the screen: the one under the pointer, clicked or tabbed into */
  const choose = k => () => { pick = k; onScroll(); };
  spies.forEach(a => a.addEventListener('click', () => { pick = a.dataset.spy; requestAnimationFrame(onScroll); }));
  ['pointerenter', 'pointerdown', 'focusin'].forEach(e => { pj.addEventListener(e, choose('projects')); cv.addEventListener(e, choose('cv')); });
  const onScroll = () => {
    tick = 0;
    doc.classList.toggle('scrolled', scrollY > 8);
    doc.classList.toggle('past', big.getBoundingClientRect().bottom < bar.offsetHeight);
    const y = bar.offsetHeight + 24, nearEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    let on = '';
    ['cv', 'projects', 'contact'].forEach(k => {
      if (k === 'projects' && side()) return;
      if (document.getElementById(k).getBoundingClientRect().top <= y) on = k;
    });
    if (on === 'cv' && side() && pick === 'projects') on = 'projects';
    if (nearEnd) on = 'contact';
    spies.forEach(a => { const is = a.dataset.spy === on; a.classList.toggle('on', is); if (is) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  };
  addEventListener('scroll', () => { if (!tick) tick = requestAnimationFrame(onScroll); }, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();

  /* ------------------------------------------------------------ into the world: the porthole opens to fill the screen */
  const door = $('.h-world'), port = $('.h-port', door), wipe = $('.h-wipe');
  door.addEventListener('pointerenter', () => {
    if (reduced.matches) return;
    door.classList.remove('rock'); void door.offsetWidth; door.classList.add('rock');
  });
  door.addEventListener('animationend', () => door.classList.remove('rock'));
  let gone = false;
  const leave = () => { if (!gone) { gone = true; location.href = START; } };
  door.addEventListener('click', e => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    gone = false;
    const r = port.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 2, D = Math.ceil(R * 2), s0 = r.width / D;
    Object.assign(wipe.style, { width: D + 'px', height: D + 'px', left: (x - D / 2) + 'px', top: (y - D / 2) + 'px', visibility: 'visible' });
    const a = wipe.animate ? wipe.animate(
      reduced.matches ? [{ opacity: 0 }, { opacity: 1 }] : [{ transform: `scale(${s0})` }, { transform: 'scale(1)' }],
      { duration: reduced.matches ? 200 : 620, easing: reduced.matches ? 'ease' : 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' }) : null;
    if (a) a.onfinish = leave;
    setTimeout(leave, a ? 800 : 0);          // frames can be throttled; the world still opens on time
  });
  // back from the world (bfcache): the page is as it was
  addEventListener('pageshow', e => {
    if (!e.persisted) return;
    gone = true;
    wipe.style.visibility = 'hidden';
    if (wipe.getAnimations) wipe.getAnimations().forEach(a => a.cancel());
  });

  /* ------------------------------------------------------------ the world, fetched ahead once someone points at it (world/preload.json) */
  let warmed = 0;
  const add = (rel, href) => { const l = document.createElement('link'); l.rel = rel; l.href = href; if (rel === 'modulepreload' && ext(href)) l.crossOrigin = ''; document.head.append(l); };
  const okNet = () => !(navigator.connection && navigator.connection.saveData);
  const warm = level => {
    if (warmed >= level || !okNet()) return;
    const was = warmed; warmed = level;
    fetch('world/preload.json').then(r => r.json()).then(P => {
      if (was < 1) (P.cdn || []).filter(u => !/\/$/.test(u)).forEach(u => add('modulepreload', u));
      if (level >= 2) {
        (P.modules || []).forEach(u => add('modulepreload', u));
        (P.assets || []).filter(u => /starthangar|jet\.glb|truck|desk/.test(u)).forEach(u => add('prefetch', u));
      }
    }).catch(() => {});
  };
  ['pointerenter', 'focus', 'touchstart'].forEach(ev => door.addEventListener(ev, () => warm(2), { once: true, passive: true }));
  addEventListener('load', () => {
    const c = navigator.connection;
    if (!c || (!c.saveData && (!c.effectiveType || c.effectiveType === '4g'))) setTimeout(() => warm(1), 3000);
  }, { once: true });
})();
