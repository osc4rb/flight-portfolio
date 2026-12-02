/* home/front.js: the front page. All words come from site.js (window.FLIGHT_SITE).
   The Fly in tab is the world's opening as it really renders (assets/front-*.webp, captured from world/?debug=1):
   the grid first, then the start disc opens outward from its centre with the same back.out ease as the world's
   Reveal, then "Click to start". A click closes the disc again and hands over to the world, whose own loader
   starts on the same grid. The other tabs open as a panel over the same scene.
   ?plain=1 (the desk's screen inside the world) shows the CV alone. */
(function () {
  const S = window.FLIGHT_SITE || {};
  const H = S.home || {}, C = S.contact || {}, I = (S.world || {}).intro || {};
  const doc = document.documentElement;
  const plain = doc.classList.contains('plain');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const touch = matchMedia('(pointer: coarse)').matches;
  const $ = (s, r) => (r || document).querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
  const ext = h => /^https?:/i.test(h || '');
  const tgt = h => ext(h) ? ' target="_blank" rel="noopener noreferrer"' : '';
  const world = go => 'world/index.html' + (go ? '?go=' + encodeURIComponent(go) : '');
  const START = 'world/index.html?start=1';
  const TABS = ['fly', 'cv', 'projects', 'contact'];
  const tabs = H.tabs || {};

  /* ------------------------------------------------------------ toast */
  let toastEl, toastT;
  const toast = msg => {
    if (!toastEl) { toastEl = document.createElement('div'); toastEl.className = 'toast'; toastEl.setAttribute('role', 'status'); document.body.append(toastEl); }
    toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 1800);
  };
  const copy = async text => {
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
    toast(H.copied || '');
  };

  /* ------------------------------------------------------------ header: name + folder tabs */
  const top = $('#top');
  if (top && !plain) {
    top.innerHTML = `<a class="me" href="#fly">${esc(S.name)}</a>` +
      `<nav class="tabs" aria-label="${esc(S.name)}">${TABS.map(k => `<a class="tab" href="#${k}" data-tab-link="${k}"><span>${esc(tabs[k] || k)}</span></a>`).join('')}</nav>`;
  }

  /* ------------------------------------------------------------ Fly in: name, lede, the start label */
  const fly = $('#pane-fly');
  if (fly && !plain) {
    const ig = (C.links || []).find(l => /instagram\.com/.test(l.href || ''));
    const handle = ig ? '@' + (ig.href.split('instagram.com/')[1] || '').split(/[/?#]/)[0] : '';
    $('.who', fly).innerHTML = `<h1>${esc(S.name)}</h1>` +
      (handle.length > 1 ? `<a class="handle" href="${esc(ig.href)}"${tgt(ig.href)}>${esc(handle)}</a>` : '') +
      `<p class="lede">${md(H.lede)}</p>`;
    const startWord = touch ? (I.tap || I.start) : I.start;
    const enter = $('.enter', fly);
    enter.setAttribute('aria-label', startWord || '');
    $('.label', fly).innerHTML =
      '<svg class="arrow" viewBox="0 0 64 34" aria-hidden="true"><path d="M60 8 C44 2 24 6 8 24 M8 24 L10 12 M8 24 L20 21"/></svg>' +
      `<span class="word">${esc(startWord)}</span>` +
      `<button type="button" class="sound" aria-label="${esc(I.sound || '')}" aria-pressed="true"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z"/><path class="w" d="M16.5 8.5a5 5 0 0 1 0 7"/><path class="x" d="M16 9l5 6M21 9l-5 6"/></svg></button>`;
    // the world reads the same key (world/game/Sound.js), so the choice made here carries in
    const KEY = 'world-sound', snd = $('.sound', fly);
    const muted = () => { try { return localStorage.getItem(KEY) === 'off'; } catch (e) { return false; } };
    const paint = () => { snd.classList.toggle('off', muted()); snd.setAttribute('aria-pressed', String(!muted())); };
    paint();
    snd.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); try { localStorage.setItem(KEY, muted() ? 'on' : 'off'); } catch (er) {} paint(); });
  }

  /* ------------------------------------------------------------ CV */
  const cv = $('#pane-cv');
  if (cv) {
    const visit = H.visit || {};
    const roomOf = s => {
      if (s.room) return s.room;
      const n = {};
      (s.items || []).forEach(i => { if (i.room) n[i.room] = (n[i.room] || 0) + 1; });
      return Object.keys(n).sort((a, b) => n[b] - n[a])[0] || '';
    };
    const go = (room, cls) => !plain && room && visit[room] ? `<a class="${cls}" href="${esc(world(room))}">${esc(visit[room])} <span aria-hidden="true">→</span></a>` : '';
    const row = (it, sec) => {
      const lead = it.lead ? (it.href ? `<a class="lead" href="${esc(it.href)}"${tgt(it.href)}>${esc(it.lead)}</a>` : `<b class="lead">${esc(it.lead)}</b>`) : '';
      const own = it.room && it.room !== roomOf(sec) ? it.room : '';
      return `<li class="row"><span class="when">${esc(it.when || '')}</span><div class="body"><p>${lead}${lead && it.text ? ' ' : ''}${esc(it.text || '')}</p>${go(own, 'visit')}</div></li>`;
    };
    const sec = s => `<section class="cv-sec" id="${esc(s.id)}" aria-labelledby="h-${esc(s.id)}"><div class="sec-head"><h3 id="h-${esc(s.id)}">${esc(s.title)}</h3>${go(roomOf(s), 'visit')}</div><ol class="rows">` +
      (s.items || []).map(it => it.sub ? `<li class="sub">${esc(it.sub)}</li>` : row(it, s)).join('') + '</ol></section>';
    cv.innerHTML = `<div class="sheet-head"><h2>${esc(tabs.cv)}</h2><div class="tools">` +
        `<input class="filter" type="search" autocomplete="off" spellcheck="false" placeholder="${esc(H.filter)}" aria-label="${esc(H.filter)}">` +
        `<button class="button" type="button" data-act="copy">${esc(C.copyLabel)}</button>` +
        `<button class="button" type="button" data-act="pdf">${esc(H.pdf)}</button></div></div>` +
      (H.sections || []).map(sec).join('') + `<p class="empty" hidden>${esc(H.empty)}</p>`;
    const input = $('.filter', cv);
    let t = 0;
    const apply = () => {
      const q = input.value.trim().toLowerCase();
      let any = false;
      cv.querySelectorAll('.cv-sec').forEach(s => {
        let hits = 0;
        s.querySelectorAll('li.row').forEach(li => { const ok = !q || li.textContent.toLowerCase().includes(q); li.hidden = !ok; if (ok) hits++; });
        let sub = null, seen = 0;
        const endGroup = () => { if (sub) sub.hidden = !!q && !seen; };
        s.querySelectorAll('li.sub, li.row').forEach(li => {
          if (li.classList.contains('sub')) { endGroup(); sub = li; seen = 0; }
          else if (!li.hidden) seen++;
        });
        endGroup();
        s.hidden = !!q && !hits;
        if (hits || !q) any = true;
      });
      $('.empty', cv).hidden = any || !q;
    };
    input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(apply, 80); });
    input.addEventListener('keydown', e => { if (e.key === 'Escape' && input.value) { input.value = ''; apply(); } });
    cv.addEventListener('click', e => {
      const b = e.target.closest('button[data-act]');
      if (!b) return;
      if (b.dataset.act === 'copy') copy(C.email); else window.print();
    });
  }
  if (plain) { if (cv) cv.hidden = false; return; }

  /* ------------------------------------------------------------ Projects */
  const pj = $('#pane-projects');
  if (pj) {
    const Wd = S.world || {}, ints = Wd.interiors || {}, visit = H.visit || {};
    const roomOf = title => {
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
      const title = href ? `<a href="${esc(href)}"${tgt(href)}>${esc(p.title)} <span aria-hidden="true">→</span></a>` : esc(p.title);
      const room = roomOf(p.title);
      return `<li class="pj"><p class="tag">${esc(p.tag)}</p><h3>${title}</h3><p class="text">${esc(p.text)}</p>` +
        (p.chips && p.chips.length ? `<p class="chips">${p.chips.map(esc).join(' · ')}</p>` : '') +
        (room && visit[room] ? `<a class="visit" href="${esc(world(room))}">${esc(visit[room])} <span aria-hidden="true">→</span></a>` : '') + '</li>';
    };
    pj.innerHTML = `<div class="sheet-head"><h2>${esc(tabs.projects)}</h2></div><ul class="pj-list">${(H.projects || []).map(item).join('')}</ul>`;
  }

  /* ------------------------------------------------------------ Contact */
  const ct = $('#pane-contact');
  if (ct) {
    const links = (C.links || []).filter(l => l.href && !/^mailto:/i.test(l.href));
    ct.innerHTML = `<div class="sheet-head"><h2>${esc(tabs.contact)}</h2></div>` +
      `<p class="mail"><a href="mailto:${esc(C.email)}">${esc(C.email)}</a></p>` +
      `<p><button class="button" type="button" data-act="copy">${esc(C.copyLabel)}</button></p>` +
      (links.length ? `<ul class="links">${links.map(l => `<li><a href="${esc(l.href)}"${tgt(l.href)}>${esc(l.label)} <span aria-hidden="true">→</span></a></li>`).join('')}</ul>` : '');
    ct.addEventListener('click', e => { if (e.target.closest('button[data-act="copy"]')) copy(C.email); });
  }
  const foot = $('#foot');
  if (foot) foot.innerHTML = (C.footer || []).map(t => `<p>${esc(t)}</p>`).join('');

  /* ------------------------------------------------------------ the opening: the disc opens on the grid */
  // the disc as the camera saw it, in fractions of the frame (measured by projecting the disc's edge through the
  // capture camera): the ground ellipse's centre and radii. Above it, the cut runs straight up, as the world's
  // reveal is a cylinder.
  const DISC = {
    land: { x: .5995, y: .6382, rx: .2156, ry: .2114 },
    port: { x: .5, y: .5841, rx: .4105, ry: .1391 },
  };
  const frame = $('.frame');
  const disc = $('.disc', frame);
  const portrait = matchMedia('(orientation: portrait)');
  const clip = k => {
    if (k === null) { disc.style.clipPath = ''; return; }
    const d = portrait.matches ? DISC.port : DISC.land, pts = [], n = 36;
    const rx = d.rx * k * 100, ry = d.ry * k * 100, cx = d.x * 100, cy = d.y * 100;
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI; pts.push(`${(cx + rx * Math.cos(a)).toFixed(2)}% ${(cy + ry * Math.sin(a)).toFixed(2)}%`); }
    pts.push(`${(cx - rx).toFixed(2)}% -2%`, `${(cx + rx).toFixed(2)}% -2%`);
    disc.style.clipPath = `polygon(${pts.join(',')})`;
  };
  const backOut = t => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
  const powIn = t => t * t * t;
  let anim = 0;
  const tween = (from, to, ms, ease, done) => {
    cancelAnimationFrame(anim);
    const t0 = performance.now();
    const step = now => {
      const t = Math.min(1, (now - t0) / ms);
      clip(from + (to - from) * ease(t));
      if (t < 1) anim = requestAnimationFrame(step); else if (done) done();
    };
    anim = requestAnimationFrame(step);
  };
  // loaded and decoded, so the first frame of the opening is not a blank one (decode can stall in a background tab)
  const ready = img => (img.complete && img.naturalWidth ? Promise.resolve() :
    new Promise(r => { img.addEventListener('load', r, { once: true }); img.addEventListener('error', r, { once: true }); }))
    .then(() => Promise.race([img.decode ? img.decode().catch(() => {}) : 0, new Promise(r => setTimeout(r, 600))]));
  const grid = $('.grid', frame);
  let opened = false;
  const open = (animate) => {
    if (opened) return;
    opened = true;
    if (!animate || reduced.matches) { clip(null); doc.classList.add('open', 'label-on'); return; }
    clip(0);
    Promise.all([ready(grid), ready(disc)]).then(() => {
      doc.classList.add('open');
      tween(0, 1.12, 2000, backOut, () => clip(null));
      setTimeout(() => doc.classList.add('label-on'), 1000);
    });
  };

  /* ------------------------------------------------------------ into the world: the disc closes, then the world loads */
  const enter = $('.enter');
  enter.addEventListener('click', e => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (reduced.matches) { location.href = START; return; }
    doc.classList.add('leaving');
    let gone = false;
    const go = () => { if (!gone) { gone = true; location.href = START; } };
    tween(1.12, 0, 700, powIn, go);
    setTimeout(go, 900);              // frames can be throttled; the world still opens on time
  });
  // back from the world (bfcache): the disc is open again
  addEventListener('pageshow', e => { if (e.persisted) { cancelAnimationFrame(anim); doc.classList.remove('leaving'); clip(null); } });

  /* ------------------------------------------------------------ the world, fetched ahead (world/preload.json) */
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
  ['pointerenter', 'focus', 'touchstart'].forEach(ev => enter.addEventListener(ev, () => warm(2), { once: true, passive: true }));
  addEventListener('load', () => {
    const c = navigator.connection;
    if (!c || (!c.saveData && (!c.effectiveType || c.effectiveType === '4g'))) setTimeout(() => warm(1), 3000);
  }, { once: true });

  /* ------------------------------------------------------------ tabs (hash routes; #research etc. open the CV there) */
  const ALIAS = { '': 'fly', fly: 'fly', hero: 'fly', places: 'fly', cv: 'cv', projects: 'projects', contact: 'contact' };
  let current = null;
  const resolve = () => {
    let id = '';
    try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { id = location.hash.slice(1); }
    if (Object.prototype.hasOwnProperty.call(ALIAS, id)) return { tab: ALIAS[id], target: null };
    const el = id && document.getElementById(id), pane = el && el.closest('[data-tab]');
    return pane ? { tab: pane.dataset.tab, target: el } : { tab: 'fly', target: null };
  };
  const route = () => {
    const r = resolve(), changed = r.tab !== current, first = current === null;
    current = r.tab;
    doc.dataset.tab = r.tab;
    document.querySelectorAll('main [data-tab]').forEach(p => { p.hidden = p.dataset.tab !== r.tab; });
    document.querySelectorAll('[data-tab-link]').forEach(a => {
      const on = a.dataset.tabLink === r.tab;
      a.classList.toggle('on', on);
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    if (r.tab === 'fly') open(first);
    else open(false);
    if (r.target) r.target.scrollIntoView();
    else if (changed) scrollTo(0, 0);
  };
  addEventListener('hashchange', route);
  route();
})();
