/* Map.js — the island from above, after folio-2025's Map.js (Bruno Simon, MIT) and husam.world's atlas: M or the Map
   button opens it. The island is drawn once from our own terrain function, roads, runway, houses and the lap's gates,
   turned 45° so "up" on the map is "up" on your screen (the camera looks from the +x +z corner). Every place found is a
   named pin and a numbered slab in the paper panel (the doors as "Door N"); a hidden place not found yet is only a faint
   circle and a dimmed slab. A pin or a slab's Go takes you there: a wipe, then you stand beside it. Hovering or focusing
   a pin lights its slab and the other way round; arrows move between the Go buttons.
   The words are in site.js → world.map; the places come from Places.js; the style is in world/map.css.
   `canvas`, `drawn`, `toMap` and `draw()` are read by Minimap.js. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { PALETTE, R_LAND, coastR } from './Stage.js'

const E = 185                   // m: half the width the map covers
const N = 512                   // px: the drawing's size before CSS scales it
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const hex = c => [ 1, 3, 5 ].map(i => parseInt(c.slice(i, i + 2), 16))
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
const lum = c => { const [ r, g, b ] = hex(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255 }

export class IslandMap
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        this.words = (g.site.world || {}).map || {}
        this.open = false
        this.drawn = false

        const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = new URL('../map.css', import.meta.url).href
        document.head.appendChild(link)

        this.el = document.createElement('div'); this.el.className = 'atlas'; this.el.hidden = true
        this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-modal', 'true'); this.el.setAttribute('aria-labelledby', 'h-maptitle')
        this.el.innerHTML = `<div class="a-stage"><div class="a-box"><canvas width="${N}" height="${N}"></canvas><div class="a-pins"></div><i class="a-you" title="${esc(this.words.you)}"></i></div></div>
            <aside class="a-panel"><header><h2 id="h-maptitle">${esc(this.words.title)}</h2><p class="a-hint"></p>
            <button type="button" class="a-x" data-close aria-label="${esc(this.words.close)}">×</button></header><ol class="a-list"></ol></aside>`
        document.getElementById('hud').appendChild(this.el)
        this.canvas = this.el.querySelector('canvas')
        this.pins = this.el.querySelector('.a-pins')
        this.you = this.el.querySelector('.a-you')
        this.hint = this.el.querySelector('.a-hint')
        this.list = this.el.querySelector('.a-list')
        addEventListener('resize', () => { if(this.open) this.spread() })
        this.el.addEventListener('click', e => { if(e.target.closest('[data-close]') || e.target.classList.contains('a-stage')) this.close() })
        // Enter and E close modals everywhere else (Modes.js); here they must reach the focused Go button first
        this.el.addEventListener('keydown', e =>
        {
            if(e.code === 'Enter' || e.code === 'KeyE') e.stopPropagation()
            if(e.code === 'ArrowDown' || e.code === 'ArrowUp')
            {
                const rows = [ ...this.list.querySelectorAll('.a-go:not(:disabled)') ]
                if(!rows.length) return
                const i = rows.indexOf(document.activeElement), n = rows.length
                rows[i < 0 ? 0 : (i + (e.code === 'ArrowDown' ? 1 : n - 1)) % n].focus()
                e.preventDefault()
            }
        })

        g.inputs.addActions([ { name: 'map', categories: [ 'wandering', 'modal' ], keys: [ 'Keyboard.KeyM' ] } ])
        g.inputs.events.on('map', (action) => { if(action.active) this.open ? this.close() : this.show() })
        g.ticker.events.on('tick', () => this.update(), 14)
        this.prepare()
    }

    // world (x, z) → 0..1 on the map, turned so the camera's forward (−x −z) points up
    toMap(x, z) { return { u: ((x - z) / Math.SQRT2 / E + 1) / 2, v: ((x + z) / Math.SQRT2 / E + 1) / 2 } }

    show()
    {
        const g = this.game
        if(this.open || g.reveal.active || g.desk.state !== 'idle' || !g.hud.$('h-panel').hidden || (g.room && g.room.state !== 'off')) return
        if(!this.drawn) { this.draw(); this.drawn = true }
        this.setPins()
        this.open = true
        this.el.hidden = false
        this.spread()
        this.el.classList.remove('in'); void this.el.offsetWidth; this.el.classList.add('in')
        if(g.mode !== 'fly' && g.mode !== 'glide') g.modes.lock(true)   // in the air the jet and the glider keep their controls
        g.sound && g.sound.pop(true)
        this.update()
        const x = this.list.querySelector('.a-go:not(:disabled)') || this.el.querySelector('.a-x'); x && x.focus({ preventScroll: true })
    }

    close()
    {
        if(!this.open) return
        this.open = false
        this.el.hidden = true
        if(this.game.modes.locked) this.game.modes.lock(false)
        this.game.sound && this.game.sound.pop(false)
        this.game.canvasElement.focus && this.game.canvasElement.focus()
    }

    // a pin and its slab light together
    hot(key, on)
    {
        for(const n of this.el.querySelectorAll('[data-key]')) if(n.dataset.key === key) n.classList.toggle('hot', on)
    }

    bind(node, key)
    {
        node.dataset.key = key
        node.addEventListener('pointerenter', () => this.hot(key, true)); node.addEventListener('pointerleave', () => this.hot(key, false))
        node.addEventListener('focusin', () => this.hot(key, true)); node.addEventListener('focusout', () => this.hot(key, false))
    }

    setPins()
    {
        const g = this.game, fly = g.mode === 'fly' || g.mode === 'glide', W = this.words
        this.hint.textContent = g.mode === 'fly' ? W.flying : W.hint
        this.pins.innerHTML = ''; this.list.innerHTML = ''
        const doors = (g.room && g.room.doors) || []
        const doorOf = p => doors.find(d => p.id === 'room' ? d.room : p.id === 'door-' + d.id)
        const rows = [], placed = []
        for(const p of g.places.list)
        {
            const door = doorOf(p), at = p.at(), known = !p.find || p.found, key = p.id + (p.station ? '-' + p.name : '')
            let m
            if(known) m = this.toMap(at.x, at.z)
            else { const j = g.minimap ? g.minimap.jitter(p) : { x: 0, z: 0 }; m = this.toMap(at.x + j.x, at.z + j.z) }   // the same offset as on the minimap
            if(known)                                                 // pins that would stack step down a row
            {
                let guard = 0
                while(guard++ < 6 && placed.some(q => Math.abs(q.u - m.u) < 0.16 && Math.abs(q.v - m.v) < 0.04)) m = { u: m.u, v: m.v + 0.042 }
                placed.push(m)
            }
            const left = (m.u * 100).toFixed(2) + '%', top = (m.v * 100).toFixed(2) + '%'
            if(known)
            {
                const b = document.createElement('button'); b.type = 'button'; b.className = 'a-pin' + ((p.side === 'left' || m.u > 0.68) && m.u > 0.3 ? ' left' : '')   // near the right edge, the name goes left
                b.style.left = left; b.style.top = top; b.style.setProperty('--c', p.color); b.style.zIndex = Math.round(m.v * 1000)
                b.innerHTML = `<i></i><span>${esc(p.name)}</span>`
                b.tabIndex = - 1                                      // the keyboard walks the slabs
                b.disabled = fly || !p.spot
                b.addEventListener('click', () => this.go(p))
                this.bind(b, key)
                this.pins.appendChild(b)
            }
            else
            {
                const o = document.createElement('i'); o.className = 'a-area'
                o.style.left = left; o.style.top = top; o.style.setProperty('--r', (28 / (2 * E) * 100).toFixed(2) + '%')
                o.dataset.key = key
                this.pins.appendChild(o)
            }
            if(known && !p.spot) continue                             // the blimp has a pin but nowhere to stand
            rows.push({ p, key, known, door })
        }

        // the places first, then the numbered doors in site.js order
        rows.sort((a, b) => (a.door ? 1 : 0) - (b.door ? 1 : 0))
        for(const { p, key, known, door } of rows)
        {
            const li = document.createElement('li'); li.className = 'a-slab' + (known ? '' : ' dim')
            li.style.setProperty('--c', p.color); li.style.setProperty('--t', lum(p.color) > 0.62 ? '#1e1b16' : '#fff')
            li.innerHTML = `<span class="a-tab">${esc(door ? door.tab : '')}</span><span class="a-name">${esc(known ? (door && door.name) || p.name : '?')}</span>`
                + `<button type="button" class="a-go"${known && !fly ? '' : ' disabled'}>${esc(W.go || 'Go')}</button>`
            li.querySelector('.a-go').addEventListener('click', () => this.go(p))
            this.bind(li, key)
            this.list.appendChild(li)
        }
    }

    // Name labels that would overlap flip to the other side of their pin, then step up or down with a leader line to the
    // pin (which never moves). Measured in pixels, so it runs again when the window changes size.
    spread()
    {
        const pins = [ ...this.pins.querySelectorAll('.a-pin') ], S = 26
        for(const b of pins) { b.classList.remove('off'); b.style.removeProperty('--lw'); b.style.removeProperty('--la'); b.style.removeProperty('--dy'); if(b.dataset.dir) b.classList.toggle('left', b.dataset.dir === 'L'); else b.dataset.dir = b.classList.contains('left') ? 'L' : 'R' }
        const hit = (a, r) => a.l < r.r && r.l < a.r && a.t < r.b && r.t < a.b
        const items = pins.map(b =>
        {
            const r = b.getBoundingClientRect(), isL = b.dataset.dir === 'L', ax = isL ? r.right - 13 : r.left + 13, ay = (r.top + r.bottom) / 2
            return { b, isL, ax, ay, w: r.width, h: r.height, lw: b.querySelector('span').getBoundingClientRect().width + 20 }
        })
        if(!items.length || !items[0].w) return
        const placed = items.map(i => ({ l: i.ax - 9, r: i.ax + 9, t: i.ay - 9, b: i.ay + 9, own: i }))
        const box = (i, left, dy) =>
        {
            const h = i.h, t = i.ay + dy - h / 2
            if(!dy) return left ? { l: i.ax + 13 - i.w, r: i.ax + 13, t, b: t + h } : { l: i.ax - 13, r: i.ax - 13 + i.w, t, b: t + h }
            return left ? { l: i.ax - 14 - i.lw, r: i.ax - 14, t, b: t + h } : { l: i.ax + 14, r: i.ax + 14 + i.lw, t, b: t + h }
        }
        const labels = new Map()
        const clear = (i, rect) => !placed.some(p => p.own !== i && hit(p, rect)) && ![ ...labels ].some(([ o, q ]) => o !== i && hit(q, rect))
        for(const i of items.slice().sort((a, b) => a.ay - b.ay || a.ax - b.ax))
        {
            let pick = null
            search: for(const dy of [ 0, S, - S, 2 * S, - 2 * S, 3 * S, - 3 * S ])
                for(const left of [ i.isL, ! i.isL ])
                {
                    const rect = box(i, left, dy)
                    if(!clear(i, rect)) continue
                    pick = { left, dy, rect }; break search
                }
            if(!pick) pick = { left: i.isL, dy: 0, rect: box(i, i.isL, 0) }
            labels.set(i, pick.rect)
            const b = i.b
            b.classList.toggle('left', pick.left)
            if(pick.dy)
            {
                const dx = pick.left ? - 14 : 14
                b.classList.add('off'); b.style.setProperty('--dy', pick.dy + 'px')
                b.style.setProperty('--lw', Math.hypot(dx, pick.dy).toFixed(1) + 'px'); b.style.setProperty('--la', Math.atan2(pick.dy, dx) + 'rad')
            }
        }
    }

    // travel: close the map, cover the screen, get out of the truck if you are in it, stand beside the place
    go(p)
    {
        const g = this.game
        if(g.mode === 'fly' || g.mode === 'glide' || !p.spot || (p.find && !p.found)) return
        this.close()
        this.fade(() =>
        {
            if(g.mode === 'drive') g.modes.leave('drive')
            const spot = p.spot()
            g.walker.moveTo(spot, Math.PI * 0.75)
            const f = g.view.focusPoint
            f.trackedPosition.copy(spot); f.smoothedPosition.copy(spot)
            g.modes.refreshPrompt()
        })
    }

    // travel, as husam.world measured: the sky's colour fades in over .35 s, you move at 380 ms, then it fades out
    fade(callback)
    {
        let f = document.querySelector('.h-fade')
        if(!f) { f = document.createElement('div'); f.className = 'h-fade'; document.getElementById('hud').appendChild(f) }
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
        f.classList.add('on')
        setTimeout(() => { callback(); setTimeout(() => f.classList.remove('on'), 20) }, reduce ? 60 : 380)
    }

    update()
    {
        if(!this.open) return
        const g = this.game, p = g.places.here(), m = this.toMap(p.x, p.z)   // the glider's position while you glide
        this.you.style.left = (m.u * 100).toFixed(2) + '%'
        this.you.style.top = (m.v * 100).toFixed(2) + '%'
        // which way you face: every mode turns +x by its yaw, so forward is (cos, −sin); then into map terms
        const yaw = g.mode === 'fly' ? g.jet.state.yaw : g.mode === 'glide' ? g.glider.s.yaw : g.mode === 'drive' ? g.physicalVehicle.yRotation : g.walker.yaw
        const fx = Math.cos(yaw), fz = - Math.sin(yaw)
        this.you.style.setProperty('--a', Math.atan2(fx + fz, fx - fz) + 'rad')
    }

    // ---------------------------------------------------------------- the drawing
    // The terrain pass is the costly part (about 0.3 s), so it runs in slices of a few ms while the world loads;
    // draw() (Minimap.js calls it first, the map's show() too) finishes whatever is left and adds the overlay once.
    prepare()
    {
        const g = this.game
        this.job = { j: 0, hh: new Float32Array(N * N), q: Math.max(1, Math.round(1.5 / (Math.SQRT2 * 2 * E / N))), k: 0, img: null, done: false, lines: false }
        const tick = () => { if(this.job.done) return; this.step(5); if(!this.job.done) setTimeout(tick, 12) }
        setTimeout(tick, 400)
    }

    world(i, j) { const u = ((i + 0.5) / N * 2 - 1) * E, w = ((j + 0.5) / N * 2 - 1) * E; return [ (u + w) / Math.SQRT2, (w - u) / Math.SQRT2 ] }

    // the height pass in rows for `ms` milliseconds; once every row is in, the colouring pass
    step(ms)
    {
        const J = this.job, H = this.game.stage.height, t = performance.now()
        while(J.j < N && performance.now() - t < ms)
        {
            for(let i = 0; i < N; i++) { const [ x, z ] = this.world(i, J.j); J.hh[J.j * N + i] = H(x, z) }
            J.j++
        }
        if(J.j < N) return
        if(!J.img) J.img = this.canvas.getContext('2d').createImageData(N, N)
        const img = J.img, d = img.data, hh = J.hh, q = J.q
        const sea = hex('#4f9fc4'), deep = hex('#2f6f98'), shore = hex('#8fd0e4'), sand = hex(PALETTE.sand), grass = hex(PALETTE.grass), hill = hex(PALETTE.hill)
        const at = (i, j) => hh[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))]
        for(; J.k < N && performance.now() - t < ms; J.k++) for(let j = J.k, i = 0; i < N; i++)
        {
            const [ x, z ] = this.world(i, j), h = hh[j * N + i]
            let col
            if(h < - 0.4) col = mix(shore, mix(sea, deep, Math.min(1, (Math.hypot(x, z) - coastR(x, z) - 20) / 40)), Math.min(1, (- 0.4 - h) / 1.5))
            else if(h < 0.45) col = sand
            else col = mix(grass, hill, Math.min(1, Math.max(0, (h - 3) / 6)))
            if(h >= - 0.4)
            {
                // hill shading, lit from the top left of the map: world +x is pixel (+1, +1), world +z is (-1, +1)
                const sx = at(i + q, j + q) - at(i - q, j - q), sz = at(i - q, j + q) - at(i + q, j - q)
                const lit = Math.max(0.72, Math.min(1.18, 1 - (sx + sz) * 0.09))
                col = col.map(v => v * lit)
            }
            const o = (j * N + i) * 4; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255
        }
        if(J.k < N) return
        this.canvas.getContext('2d').putImageData(img, 0, 0)
        J.done = true
    }

    draw()
    {
        if(!this.job) this.prepare()
        const J = this.job
        if(J.lines) return
        if(!J.done) this.step(1e9)
        J.lines = true
        const g = this.game, c = this.canvas.getContext('2d')

        const P = (x, z) => { const m = this.toMap(x, z); return [ m.u * N, m.v * N ] }
        const s = N / (2 * E), k = N / 360                         // px per metre; drawing scale against the 360 px the sizes were set for
        const line = (pts, w, style) => { c.beginPath(); pts.forEach(([ x, z ], i) => c[i ? 'lineTo' : 'moveTo'](...P(x, z))); c.lineWidth = w * s; c.strokeStyle = style; c.lineCap = c.lineJoin = 'round'; c.stroke() }

        for(const r of g.stage.roads || []) line(r.points, r.width, '#d9c8a6')
        const rw = g.stage.runway
        line([ [ rw.x0, rw.z ], [ rw.x1, rw.z ] ], 18, '#4c4f55')
        c.setLineDash([ 6 * s, 6 * s ]); line([ [ rw.x0 + 8, rw.z ], [ rw.x1 - 8, rw.z ] ], 0.8, '#f3eede'); c.setLineDash([])

        // every building as its own footprint, turned as it stands: the fountain and the old hangar, then each door's
        // building (Room.js), roof in the door's colour
        const foot = (obj, fill) =>
        {
            const yaw = obj.rotation.y; obj.rotation.y = 0; obj.updateMatrixWorld(true)
            const b = new THREE.Box3().setFromObject(obj); obj.rotation.y = yaw; obj.updateMatrixWorld(true)
            const o = obj.position, cs = Math.cos(yaw), sn = Math.sin(yaw)
            const pts = [ [ b.min.x, b.min.z ], [ b.max.x, b.min.z ], [ b.max.x, b.max.z ], [ b.min.x, b.max.z ] ].map(([ x, z ]) => { const dx = x - o.x, dz = z - o.z; return P(o.x + dx * cs + dz * sn, o.z - dx * sn + dz * cs) })
            const poly = (dx, dy) => { c.beginPath(); pts.forEach(([ x, y ], i) => c[i ? 'lineTo' : 'moveTo'](x + dx, y + dy)); c.closePath() }
            c.fillStyle = 'rgba(70,52,40,.28)'; poly(k, 2 * k); c.fill()
            c.fillStyle = fill; poly(0, 0); c.fill()
        }
        for(const h of g.stage.houses) foot(h.obj, '#efe6d6')
        for(const d of (g.room && g.room.doors) || []) if(d.obj && d.obj.parent) foot(d.obj, d.color || '#efe6d6')

        // the lap: a dotted line through the gates, back to the start
        const gates = (g.course && g.course.gates) || []
        if(gates.length)
        {
            c.setLineDash([ 2 * k, 5 * k ])
            line([ ...gates.map(q => [ q.c.x, q.c.z ]), [ gates[0].c.x, gates[0].c.z ] ], 1.2, 'rgba(242,201,76,.95)')
            c.setLineDash([])
            for(const q of gates) { const [ x, y ] = P(q.c.x, q.c.z); c.beginPath(); c.arc(x, y, 3 * k, 0, Math.PI * 2); c.strokeStyle = '#f2c94c'; c.lineWidth = 2 * k; c.stroke() }
        }
    }
}
