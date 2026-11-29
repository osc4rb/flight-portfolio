/* The way back, shared by every page in world/sites/. A fixed orb at the bottom left inside a shadow root.
   Island: framed pages post { type: 'portal-close' } to the parent (world/game/Portal.js listens for it);
   standalone pages go to ../index.html#from-<id>. */
(() => {
  if (window.__orb) return
  window.__orb = true

  const ORDER = ['lab', 'garage', 'mission', 'studio', 'matcher', 'hangar']
  const HOME = '#f2c94c'
  const q = new URLSearchParams(location.search)
  const framed = window.parent !== window || q.get('framed') === '1'
  const here = (location.pathname.split('/').pop() || '').replace(/\.html$/, '')
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const site = window.FLIGHT_SITE
  const doors = (site && site.world && site.world.doors) || []
  const places = ORDER.map(id => {
    const d = doors.find(x => x.id === id)
    return { id, name: d ? d.name : id, color: (d && d.color) || HOME }
  })

  // font: Geist Mono subset to the characters used here, renamed so it never clashes with the page's own
  const FAMILY = 'orb-mono'
  const text = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 -.é'
  fetch('https://fonts.googleapis.com/css2?family=Geist+Mono:wght@500&display=swap&text=' + encodeURIComponent(text))
    .then(r => r.ok ? r.text() : '')
    .then(css => {
      if (!css) return
      const s = document.createElement('style')
      s.textContent = css.replace(/font-family:\s*['"]?Geist Mono['"]?/g, 'font-family:' + FAMILY)
      document.head.appendChild(s)
    }).catch(() => {})

  const host = document.createElement('div')
  host.id = 'orb-host'
  host.style.cssText = 'all:initial;position:fixed;left:0;bottom:0;width:0;height:0;z-index:2147483646'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `
<style>
  :host { all: initial }
  *, *::before, *::after { box-sizing: border-box }
  .wrap { position: fixed; left: 16px; bottom: 16px; font: 500 13px/1.2 ${FAMILY}, ui-monospace, Consolas, monospace; color: #cecdc3 }
  .orb { all: unset; display: block; width: 56px; height: 56px; border-radius: 50%; cursor: pointer; position: relative;
    box-shadow: 0 6px 18px rgba(0,0,0,.45); transition: transform 420ms cubic-bezier(.34,1.56,.64,1), box-shadow 420ms }
  .orb:hover, .orb:focus-visible { transform: translateY(-4px) scale(1.06); box-shadow: 0 12px 24px rgba(0,0,0,.5) }
  .orb:focus-visible { outline: 2px solid ${HOME}; outline-offset: 3px }
  canvas { display: block; width: 56px; height: 56px; border-radius: 50% }
  .panel { position: absolute; left: 0; bottom: 68px; width: 216px; padding: 6px; background: #100f0f; border: 1px solid #343331;
    border-radius: 12px; box-shadow: 0 18px 38px -12px rgba(0,0,0,.6); opacity: 0; transform: translateY(8px) scale(.97);
    transform-origin: 0 100%; pointer-events: none; transition: opacity 180ms, transform 220ms }
  .wrap.open .panel { opacity: 1; transform: none; pointer-events: auto }
  .row { all: unset; display: flex; align-items: center; gap: 10px; width: 100%; padding: 9px 10px; border-radius: 8px; cursor: pointer;
    color: #cecdc3; font: inherit; box-sizing: border-box }
  .row:hover, .row:focus-visible { background: #1c1b1a }
  .row:focus-visible { outline: 1px solid #575653 }
  .row[aria-current] { color: #878580 }
  .dot { width: 9px; height: 9px; border-radius: 50%; flex: none; background: var(--c) }
  .home { background: ${HOME}; color: #100f0f; font-weight: 500; margin-bottom: 4px }
  .home:hover, .home:focus-visible { background: #f5d36c }
  .home .dot { background: #100f0f }
  .sep { height: 1px; background: #343331; margin: 4px 6px }
  .wipe { position: fixed; inset: 0; pointer-events: none; display: none; z-index: 1 }
  @media (prefers-reduced-motion: reduce) { .orb, .panel { transition: none } }
</style>
<div class="wrap">
  <div class="panel" role="menu" aria-label="Places"></div>
  <button class="orb" aria-haspopup="menu" aria-expanded="false" aria-label="Places"><canvas width="112" height="112"></canvas></button>
</div>
<div class="wipe"></div>`

  const wrap = root.querySelector('.wrap'), orb = root.querySelector('.orb'), panel = root.querySelector('.panel')
  const wipeEl = root.querySelector('.wipe')

  // face: a sphere with two colour bands (island yellow over sea blue), lit from the top left
  {
    const c = root.querySelector('canvas'), g = c.getContext('2d'), S = 112, R = S / 2
    g.save(); g.beginPath(); g.arc(R, R, R, 0, Math.PI * 2); g.clip()
    g.fillStyle = '#5fb3cf'; g.fillRect(0, 0, S, S)
    g.fillStyle = HOME; g.fillRect(0, 0, S, S * 0.56)
    const sh = g.createRadialGradient(S * 0.35, S * 0.3, S * 0.05, R, R, R)
    sh.addColorStop(0, 'rgba(255,255,255,.35)'); sh.addColorStop(0.55, 'rgba(255,255,255,0)'); sh.addColorStop(1, 'rgba(0,0,0,.4)')
    g.fillStyle = sh; g.fillRect(0, 0, S, S)
    g.restore()
  }

  const mk = (cls, label, color) => {
    const b = document.createElement('button')
    b.className = 'row ' + cls; b.setAttribute('role', 'menuitem')
    if (color) { const d = document.createElement('span'); d.className = 'dot'; d.style.setProperty('--c', color); b.appendChild(d) }
    b.appendChild(document.createTextNode(label))
    panel.appendChild(b)
    return b
  }
  const sep = () => { const s = document.createElement('div'); s.className = 'sep'; panel.appendChild(s) }

  const urlFor = id => id + '.html' + (framed ? '?framed=1' : '')

  mk('home', 'Island').onclick = () => toIsland()
  for (const p of places) {
    const b = mk('', p.name, p.color)
    if (p.id === here) b.setAttribute('aria-current', 'page')
    b.onclick = () => p.id === here ? close() : leave(p.color, () => { location.href = urlFor(p.id) })
  }
  sep()
  mk('', 'Résumé', '#878580').onclick = () => leave('#100f0f', () => {
    const u = '../../index.html#cv'
    if (framed) { try { window.top.location.href = new URL(u, location.href).href; return } catch (e) {} }
    location.href = u
  })

  const items = () => [...panel.querySelectorAll('.row')]
  const open = () => { wrap.classList.add('open'); orb.setAttribute('aria-expanded', 'true'); items()[0].focus() }
  const close = (refocus = true) => {
    wrap.classList.remove('open'); orb.setAttribute('aria-expanded', 'false')
    if (refocus && root.activeElement && panel.contains(root.activeElement)) orb.focus()
  }
  orb.onclick = () => wrap.classList.contains('open') ? close() : open()

  addEventListener('keydown', e => {
    const isOpen = wrap.classList.contains('open')
    if (e.key === 'Escape' && isOpen) { close(); e.stopPropagation(); return }
    if (!isOpen || !(e.key === 'ArrowUp' || e.key === 'ArrowDown')) return
    const l = items(), i = l.indexOf(root.activeElement)
    const n = e.key === 'ArrowDown' ? (i + 1) % l.length : (i - 1 + l.length) % l.length
    l[n].focus(); e.preventDefault()
  }, true)
  addEventListener('pointerdown', e => { if (e.target !== host) close(false) }, true)

  // the circle wipe from the orb in the destination's colour, then navigate at 560 ms
  function leave(color, go) {
    close(false)
    if (reduce) { go(); return }
    const r = orb.getBoundingClientRect()
    const x = r.left + r.width / 2, y = r.top + r.height / 2
    wipeEl.style.cssText = 'display:block;background:' + color
    wipeEl.animate(
      [{ clipPath: `circle(0px at ${x}px ${y}px)` }, { clipPath: `circle(${Math.hypot(innerWidth, innerHeight) + 40}px at ${x}px ${y}px)` }],
      { duration: 600, easing: 'cubic-bezier(.7,0,.2,1)', fill: 'forwards' })
    setTimeout(go, 560)
  }

  function toIsland() {
    if (framed && window.parent !== window) { close(false); window.parent.postMessage({ type: 'portal-close' }, '*'); return }
    leave(HOME, () => { location.href = '../index.html#from-' + (here || 'site') })
  }

  // back from the bfcache: the wipe must not stay over the page
  addEventListener('pageshow', e => { if (e.persisted) { wipeEl.getAnimations().forEach(a => a.cancel()); wipeEl.style.display = 'none'; close(false) } })

  const mount = () => { if (!host.isConnected) document.body.appendChild(host) }
  document.body ? mount() : addEventListener('DOMContentLoaded', mount)
})()

/* the world's frame (world/game/Portal.js) lifts its white cover as soon as a page of ours says it has loaded */
if (window.parent !== window) addEventListener('load', () => { try { window.parent.postMessage({ type: 'portal-ready' }, '*') } catch (e) {} })
