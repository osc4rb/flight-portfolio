/* words.js */
/* draft/words.js: labels the draft needs that site.js does not have yet. Content (lede, sections, projects,
   contact) comes from site.js. */
window.DRAFT_WORDS = {
  nav: { fly: "Fly in", cv: "CV", projects: "Projects", contact: "Contact", menu: "Menu" },
  hero: { eyebrow: "" },
  doors: { world: "Fly in", cv: "CV" },
  places: {
    title: "Places",
    names: { room: "Room", lab: "RF lab", garage: "Garage", mission: "Mission control", studio: "Studio" },
    go: "Go",
  },
  projects: { title: "Projects", open: "Open" },
  cv: { title: "CV" },
  contact: { title: "Contact", open: "Open", close: "Close" },
  toast: { copied: "Email copied" },
};
;
/* core.js */
/* draft/js/core.js: shared helpers every part uses. Owned by the main chat; parts read it, never edit it.
   window.D = {
     S, W                 site data (site.js) and draft labels (words.js)
     esc(s)               HTML-escape
     md(s)                escape, then **x** → <b>x</b>
     mount(id)            the element with that id (the part renders into it)
     label(title, id)     the shared section label: <div class="label"><h2 id>title</h2><span class="hair"></span></div>
     fine, reduced        media queries: fine pointer with hover; prefers-reduced-motion
     world(go)            link into the 3D world, optionally ?go=<room id>
     copy(text)           clipboard, then D.toast(W.toast.copied)
     toast(msg)           set by js/toast.js; a no-op until then
   } */
(function () {
  const S = window.FLIGHT_SITE || {}, W = window.DRAFT_WORDS || {};
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const D = window.D = {
    S, W, esc,
    md: s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'),
    mount: id => document.getElementById(id),
    label: (title, id) => `<div class="label"><h2${id ? ` id="${esc(id)}"` : ''}>${esc(title)}</h2><span class="hair" aria-hidden="true"></span></div>`,
    fine: matchMedia('(hover: hover) and (pointer: fine)'),
    reduced: matchMedia('(prefers-reduced-motion: reduce)'),
    world: go => 'world/index.html' + (go ? '?go=' + encodeURIComponent(go) : ''),
    toast: () => {},
    copy: async text => {
      try { await navigator.clipboard.writeText(text) }
      catch (e) { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove() }
      D.toast((W.toast || {}).copied || '')
    },
  };
})();
;
/* toast.js */
(function () {
  var D = window.D;
  if (!D) return;
  var el, timer, hideTimer;
  var pop = typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype;
  function make() {
    el = document.createElement('div');
    el.className = 'toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    if (pop) el.setAttribute('popover', 'manual');
    document.body.appendChild(el);
  }
  make();
  D.toast = function (msg) {
    if (!msg) return;
    clearTimeout(timer);
    clearTimeout(hideTimer);
    el.classList.remove('show');
    if (pop) {
      try { el.hidePopover(); } catch (e) {}
      try { el.showPopover(); } catch (e) {} // re-shown last, so it sits above an open dialog
    }
    void el.offsetWidth; // restart the bar
    el.textContent = msg;
    el.classList.add('show');
    timer = setTimeout(function () {
      el.classList.remove('show');
      if (pop) hideTimer = setTimeout(function () { try { el.hidePopover(); } catch (e) {} }, 300);
    }, 4000);
  };
})();
;
/* header.js */
/* draft/js/header.js: the sticky header (renders into #top). */
(function () {
  const D = window.D, top = D.mount('top');
  if (!top) return;
  const W = D.W.nav || {};
  const links = ['fly', 'cv', 'projects', 'contact'];
  const a = k => `<a href="#${k}" data-sec="${k}">${D.esc(W[k])}</a>`;
  top.innerHTML =
    `<div class="hd-bar wrap">` +
      `<a class="hd-logo" href="#fly">${D.esc(D.S.name)}</a>` +
      `<nav class="hd-nav" aria-label="${D.esc(D.S.name)}"><span class="hd-pill" aria-hidden="true"></span>${links.map(a).join('')}</nav>` +
      `<button class="hd-btn" type="button" aria-expanded="false" aria-controls="hd-menu" aria-label="${D.esc(W.menu || D.S.name)}"><i></i><i></i><i></i></button>` +
    `</div>` +
    `<div class="hd-menu" id="hd-menu" hidden>${links.map(a).join('')}</div>` +
    `<span class="progress" aria-hidden="true"></span>`;

  const nav = top.querySelector('.hd-nav'), pill = nav.querySelector('.hd-pill');
  const btn = top.querySelector('.hd-btn'), menu = top.querySelector('.hd-menu');

  // scrolled state

  // active pill
  let active = null;
  const place = () => {
    const el = active && nav.querySelector(`a[data-sec="${active}"]`);
    nav.querySelectorAll('a').forEach(x => x.classList.toggle('on', x === el));
    if (!el || !el.offsetWidth) { pill.classList.remove('show'); return }
    pill.style.width = el.offsetWidth + 'px';
    pill.style.transform = `translateX(${el.offsetLeft}px)`;
    pill.classList.add('show');
  };
  const update = () => { active = document.documentElement.dataset.tab || null; place(); };
  const onScroll = () => top.classList.toggle('scrolled', scrollY > 8);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();
  document.addEventListener('tabchange', update);
  addEventListener('resize', update);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(update);
  update();

  // menu
  const setMenu = open => {
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', open);
    top.classList.toggle('open', open);
  };
  btn.addEventListener('click', () => setMenu(menu.hidden));
  menu.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false) });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { setMenu(false); btn.focus() } });
  matchMedia('(min-width: 1024px)').addEventListener('change', e => { if (e.matches) setMenu(false) });
})();
;
/* hero.js */
/* hero.js: renders the hero into #hero. */
(function () {
  const D = window.D, el = D && D.mount('hero');
  if (!el) return;
  const S = D.S || {}, links = ((S.contact || {}).links || []), ig = links.find(l => /instagram\.com/.test(l.href || '')),
    handle = ig ? '@' + (ig.href.split('instagram.com/')[1] || '').split(/[/?#]/)[0] : '', hw = (D.W || {}).hero || {}, lede = (S.home || {}).lede || '';
  el.innerHTML =
    '<div class="hero-media"><img class="hero-img" data-hero-img src="assets/world-hero.webp" alt="" fetchpriority="high" decoding="async"></div>' +
    '<div class="hero-scrim" aria-hidden="true"></div>' +
    '<div class="wrap hero-inner"><div class="hero-text" data-hero-text>' +
      (hw.eyebrow ? '<p class="eyebrow" data-enter>' + D.esc(hw.eyebrow) + '</p>' : '') +
      '<h1 data-enter>' + D.esc(S.name || '') + '</h1>' +
      (ig && handle.length > 1 ? '<a class="hero-social" data-enter href="' + D.esc(ig.href) + '" target="_blank" rel="noopener" aria-label="' + D.esc(ig.label) + '">' + D.esc(handle) + '</a>' : '') +
      '<p class="role" data-enter>' + D.md(lede) + '</p>' +
      '<div id="doors" data-enter></div>' +
    '</div></div>';
})();
;
/* doors.js */
/* doors: renders the two doors into #doors; stirs the porthole when the world door is entered or focused. */
(function () {
  const D = window.D, W = D.W.doors || {}, host = D.mount('doors');
  if (!host) return;
  host.innerHTML =
    `<a class="door door-world" data-tilt href="${D.esc(D.world())}"><span class="porthole" data-porthole></span><span>${D.esc(W.world)}</span><span class="arw" aria-hidden="true">→</span></a>` +
    `<a class="door door-cv" href="#cv"><span>${D.esc(W.cv)}</span><span class="arw" aria-hidden="true">→</span></a>`;
  const door = host.querySelector('.door-world'), port = door.querySelector('.porthole');
  const stir = () => port.dispatchEvent(new CustomEvent('stir'));
  door.addEventListener('pointerenter', stir);
  door.addEventListener('focus', () => { if (door.matches(':focus-visible')) stir(); });
})();
;
/* porthole.js */
/* draft/js/porthole.js: adds the turning layer to .porthole and gives it husam.world's stir on the 'stir' event. */
(function () {
  const D = window.D; if (!D) return;
  document.querySelectorAll('.porthole').forEach(p => {
    const view = document.createElement('span');
    view.className = 'porthole-view';
    view.setAttribute('aria-hidden', 'true');
    p.prepend(view);

    let hop = null, raf = 0;
    p.addEventListener('stir', () => {
      if (D.reduced.matches) return;
      if (hop) hop.cancel();
      hop = p.animate(
        [{ translate: '0 0' }, { translate: '0 -6px', offset: .35 }, { translate: '0 0' }],
        { duration: 900, easing: 'cubic-bezier(.25,1,.5,1)' });
      const spin = view.getAnimations().find(a => a.animationName === 'porthole-turn');
      if (!spin) return;
      cancelAnimationFrame(raf);
      const t0 = performance.now(), peak = 30, dur = 1100;
      const step = now => {
        const k = Math.min(1, (now - t0) / dur);
        spin.updatePlaybackRate(1 + (peak - 1) * Math.pow(1 - k, 3));
        if (k < 1) raf = requestAnimationFrame(step); else spin.updatePlaybackRate(1);
      };
      raf = requestAnimationFrame(step);
    });
  });
})();
;
/* places.js */
(function () {
  const D = window.D, el = D.mount('places');
  if (!el) return;
  const { S, W, esc } = D, P = W.places || {};
  const sections = (S.home && S.home.sections) || [];
  const cards = Object.keys((S.home && S.home.visit) || {}).map(id => {
    const leads = [];
    sections.forEach(sec => (sec.items || []).forEach(it => {
      if (it.lead && (it.room || sec.room) === id) leads.push(it.lead);
    }));
    return { id, leads: leads.slice(0, 3) };
  }).filter(c => c.leads.length);
  el.innerHTML = D.label(P.title, 'places-title') + '<div class="places-grid">' + cards.map(c =>
    `<a class="card" data-reveal data-tilt href="${esc(D.world(c.id))}"><h3>${esc((P.names || {})[c.id] || c.id)}</h3>` +
    `<ul>${c.leads.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` +
    `<span class="go">${esc(P.go)} <span class="arw" aria-hidden="true">→</span></span></a>`).join('') + '</div>';
})();
;
/* projects.js */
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
;
/* cv.js */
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
;
/* letter.js */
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
;
/* footer.js */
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
;
/* tabs.js */
(function () {
  var TABS = ['fly', 'cv', 'projects', 'contact'];
  var ALIAS = { '': 'fly', fly: 'fly', hero: 'fly', places: 'fly', cv: 'cv', projects: 'projects', contact: 'contact' };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var current = null;

  function panes() { return Array.prototype.slice.call(document.querySelectorAll('[data-tab]')); }

  function resolve() {
    var id = '';
    try { id = decodeURIComponent(location.hash.replace(/^#/, '')); } catch (e) { id = location.hash.replace(/^#/, ''); }
    if (Object.prototype.hasOwnProperty.call(ALIAS, id)) return { tab: ALIAS[id], target: null };
    var el = id && document.getElementById(id);
    var pane = el && el.closest('[data-tab]');
    if (pane) return { tab: pane.getAttribute('data-tab'), target: el };
    return { tab: 'fly', target: null };
  }

  function route() {
    var r = resolve();
    var changed = r.tab !== current;
    current = r.tab;
    document.documentElement.dataset.tab = r.tab;
    panes().forEach(function (p) {
      var show = p.getAttribute('data-tab') === r.tab;
      p.hidden = !show;
      p.classList.remove('tab-in');
      if (show && changed && !reduce) { void p.offsetWidth; p.classList.add('tab-in'); }
    });
    if (r.target) {
      var h = document.getElementById('top');
      var off = (h ? h.offsetHeight : 0) + 16;
      var y = r.target.getBoundingClientRect().top + window.scrollY - off;
      window.scrollTo(0, Math.max(0, y));
    } else if (changed) {
      window.scrollTo(0, 0);
    }
    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('resize'));
    if (changed) document.dispatchEvent(new CustomEvent('tabchange', { detail: { tab: r.tab } }));
  }

  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  route();
})();
;
/* entrance.js */
/* entrance: CSS does the motion; this sets the measured delays (h1 and role 0, #doors .07s, #foot .18s if it is in
   the first viewport), skips on reduced motion / history return, and removes the animation when done. */
(function () {
  var root = document.documentElement;
  var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
  var back = !!nav && nav.type === 'back_forward';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (back || reduced) {
    root.classList.add('enter-skip');
  } else {
    var max = 0;
    document.querySelectorAll('[data-enter]').forEach(function (el) {
      var d = 0;
      if (el.id === 'doors') d = 0.07;
      else if (el.id === 'foot') {
        if (el.getBoundingClientRect().top >= window.innerHeight) { el.removeAttribute('data-enter'); return; }
        d = 0.18;
      }
      el.style.setProperty('--enter-delay', d + 's');
      if (d > max) max = d;
    });
    setTimeout(function () { root.classList.add('enter-done'); }, (max + 0.8) * 1000 + 100);
  }

  window.addEventListener('pageshow', function (e) {
    if (e.persisted) root.classList.add('enter-skip');
  });
})();
;
/* progress.js */
(function () {
  'use strict';
  if (window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()')) return;
  var bar = document.querySelector('#top .progress');
  if (!bar) return;
  var ticking = false;
  function update() {
    ticking = false;
    var el = document.documentElement;
    var max = el.scrollHeight - el.clientHeight;
    var p = max > 0 ? Math.min(1, Math.max(0, (window.scrollY || el.scrollTop) / max)) : 0;
    bar.style.transform = 'scaleX(' + p + ')';
  }
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  update();
})();
;
/* drift.js */
(function () {
  'use strict';
  if (window.CSS && CSS.supports && CSS.supports('animation-timeline: scroll()')) return;
  var rm = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (rm.matches) return;
  var wide = window.matchMedia('(min-width: 640px)');
  var img = document.querySelector('[data-hero-img]');
  var txt = document.querySelector('[data-hero-text]');
  if (!img && !txt) return;
  var ticking = false;
  var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };

  function apply() {
    ticking = false;
    var y = window.scrollY, vh = window.innerHeight;
    if (img) {
      var p = clamp(y / (0.9 * vh));
      img.style.transform = 'translateY(' + (6 * p) + '%) scale(' + (1 + 0.14 * p) + ')';
    }
    if (txt) {
      if (wide.matches) {
        var q = clamp(y / (0.55 * vh));
        txt.style.opacity = String(1 - q);
        txt.style.transform = 'translateY(' + (-36 * q) + 'px)';
      } else {
        txt.style.opacity = '';
        txt.style.transform = '';
      }
    }
  }
  function onScroll() {
    if (!ticking) { ticking = true; requestAnimationFrame(apply); }
  }
  function stop() {
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
    if (img) img.style.transform = '';
    if (txt) { txt.style.opacity = ''; txt.style.transform = ''; }
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  if (rm.addEventListener) rm.addEventListener('change', function (e) {
    if (e.matches) stop(); else { window.addEventListener('scroll', onScroll, { passive: true }); window.addEventListener('resize', onScroll, { passive: true }); apply(); }
  });
  apply();
})();
;
/* cvtools.js */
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
;
/* cvdot.js */
(function () {
  var dots = document.querySelectorAll('.tl-row .tl-dot');
  if (!dots.length) return;
  function light(d) { d.classList.add('on'); }
  if (!('IntersectionObserver' in window)) { dots.forEach(light); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      var d = e.target.querySelector('.tl-dot');
      if (d) light(d);
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -15% 0px', threshold: 0.1 });
  dots.forEach(function (d) { io.observe(d.closest('.tl-row')); });
})();
;
/* reveal.js */
(function () {
  var els = Array.prototype.slice.call(document.querySelectorAll('[data-reveal]'));
  if (!els.length) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(el) { el.classList.add('is-visible'); }
  if (reduce || !('IntersectionObserver' in window)) { els.forEach(show); return; }

  function reveal(batch) {
    batch.forEach(function (el, i) {
      var d = Math.min(i * 70, 350);
      if (d) el.style.transitionDelay = d + 'ms';
      show(el);
      setTimeout(function () { el.style.transitionDelay = ''; }, 1100);
    });
  }

  var io = new IntersectionObserver(function (entries) {
    var batch = entries.filter(function (e) { return e.isIntersecting; })
      .map(function (e) { return e.target; });
    batch.sort(function (a, b) {
      return a.compareDocumentPosition(b) & 4 ? -1 : 1;
    });
    batch.forEach(function (el) { io.unobserve(el); });
    reveal(batch);
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

  els.forEach(function (el) { io.observe(el); });
})();
;
/* tilt.js */
/* draft/js/tilt.js: pointer tilt and glare for [data-tilt]. */
(function () {
  const D = window.D;
  if (!D) return;
  const MAX = 9, LIFT = -3;
  const ready = el => !el.hasAttribute('data-reveal') || el.classList.contains('is-visible');
  const bind = el => {
    if (el.__tilt) return;
    el.__tilt = true;
    let raf = 0, px = 0, py = 0, on = false;
    const frame = () => {
      raf = 0;
      if (!on) return;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const x = Math.min(1, Math.max(0, (px - r.left) / r.width));
      const y = Math.min(1, Math.max(0, (py - r.top) / r.height));
      el.style.setProperty('--gx', (px - r.left) + 'px');
      el.style.setProperty('--gy', (py - r.top) + 'px');
      el.style.transform = 'perspective(900px) rotateX(' + ((0.5 - y) * MAX).toFixed(2) + 'deg) rotateY(' + ((x - 0.5) * MAX).toFixed(2) + 'deg) translateY(' + LIFT + 'px)';
    };
    const leave = () => {
      on = false;
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      el.classList.remove('is-tilting');
      el.style.transform = '';
    };
    el.addEventListener('pointermove', e => {
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      if (!D.fine.matches || D.reduced.matches || !ready(el)) { if (on) leave(); return; }
      px = e.clientX; py = e.clientY;
      if (!on) { on = true; el.classList.add('is-tilting'); }
      if (!raf) raf = requestAnimationFrame(frame);
    });
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointercancel', leave);
  };
  const scan = () => document.querySelectorAll('[data-tilt]').forEach(bind);
  scan();
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
})();
;
/* mobile.js */

;
/* print.js */

;
/* prefetch.js */
/* prefetch: warms the browser cache for the 3D world once the visitor shows intent to enter it. */
(function () {
  let done = false;
  const CDN = 'https://cdn.jsdelivr.net/';
  const T = CDN + 'npm/three@0.187.0/';
  const KR = CDN + 'gh/KenneyNL/Starter-Kit-Racing@2f2e5f2646dda89cb21d4e8539bab60c6e955dc8/models/';
  const KP = CDN + 'gh/KenneyNL/Starter-Kit-3D-Platformer@3fa8a04b1c01ab23db43123d4ce814a34c3fc7f0/models/';
  const MODULES = [
    T + 'build/three.webgpu.js',
    T + 'build/three.core.js',
    T + 'build/three.tsl.js',
    CDN + 'npm/@dimforge/rapier3d-compat@0.19.3/rapier.mjs',
    CDN + 'npm/gsap@3.15.1/+esm',
    CDN + 'npm/camera-controls@3.1.2/+esm',
    'world/engine/Game.js',
    'world/engine/Rendering.js',
    'world/engine/View.js',
    'world/engine/Physics/Physics.js',
    'world/engine/Player.js',
    'world/game/Stage.js'
  ];
  const FILES = [
    'world/index.html',
    'world/world.css?v=c4',
    'world/explore.css',
    'world/portal.css?v=c4',
    'world/models/jet.glb',
    'world/models/truck.glb',
    'world/models/desk.glb',
    'world/models/starthangar.glb',
    'world/textures/grass.jpg',
    'world/textures/sand.jpg',
    'world/textures/rock.jpg',
    'world/textures/asphalt.jpg',
    KR + 'vehicle-truck-red.glb',
    KR + 'Textures/colormap.png',
    KP + 'character.glb',
    KP + 'Textures/colormap.png'
  ];
  const add = (rel, href, extra) => {
    const l = document.createElement('link');
    l.rel = rel; l.href = href;
    if (extra) Object.keys(extra).forEach(k => l.setAttribute(k, extra[k]));
    document.head.appendChild(l);
  };
  const ok = () => !(navigator.connection && navigator.connection.saveData);
  let warm = false;
  const stage1 = () => {
    if (warm || !ok()) return;
    warm = true;
    add('preconnect', CDN, { crossorigin: '' });
    MODULES.forEach(u => add('modulepreload', u));
  };
  const run = () => {
    if (done || !ok()) return;
    done = true;
    stage1();
    FILES.forEach(u => add('prefetch', u));
  };
  const watch = el => {
    el.addEventListener('pointerenter', run, { once: true });
    el.addEventListener('focus', run, { once: true });
    el.addEventListener('touchstart', run, { once: true, passive: true });
  };
  const links = () => document.querySelectorAll('.door-world, a[href*="world/index.html"]');
  const bind = () => links().forEach(watch);
  bind();
  // doors and cards are rendered by other scripts; bind late arrivals by delegation as well
  const near = e => e.target && e.target.closest && e.target.closest('.door-world, a[href*="world/index.html"]');
  document.addEventListener('pointerover', e => { if (near(e)) run(); }, { passive: true });
  document.addEventListener('focusin', e => { if (near(e)) run(); });
  document.addEventListener('touchstart', e => { if (near(e)) run(); }, { passive: true });
  const c = navigator.connection;
  if (!c || (!c.saveData && (!c.effectiveType || c.effectiveType === '4g'))) {
    const idle = () => setTimeout(stage1, 3000);
    if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
  }
})();
;
