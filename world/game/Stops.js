/* Stops.js — the road's ten stops, after husam.world's (measured: .claude/shots/husam/SPEC.md §2, his index.html lines
   3318-3393, 3933-3948 and 4140-4190). Each stop (Layout.js STOPS) has a pad painted on its plaza by the kerb: a rounded
   box line with a diamond in it that breathes, and fills while you stand on it. Before each stop the road carries its
   name with an arrow to its side. Arrive on the pad (within 3.2 m of its centre, below 12 m/s, in the truck or on foot;
   kept until 5 m away) and his exit sign slides up: Enter, E or F, or its button, goes in. Going in is his: the camera
   moves 1.2 s (power2.inOut) toward the place, at 480 ms a circle of the place's colour opens from it over the screen
   with its name, and at full cover the place's room comes in (Room.js); a person's stop opens that section, the mailbox
   its letter. Leaving the room puts you back in front of its door on foot, or in the truck, if you came in it, on the
   road just before the stop, facing along the loop. The map travels to a stop the same way (`travel`). Words: site.js → world.stops and the doors'
   names (world.doors). */
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../engine/Game.js'
import { STOPS, ROAD, ROAD_W, roadAt, nearestRoad, roadY } from './Stage.js'

const NEAR = 3.2, KEEP = 5, SLOW = 12                // his: on within 3.2 m of the pad below 12 m/s, kept until 5 m away
const STICKY = 2.2, STICKY_R = 10                    // s and m: the sign stays a moment after you roll off
const PAD = [ 5.2, 3.8 ], PAD_MAIL = [ 3.4, 2.6 ]    // his pad sizes (along the road, off it)
const PAINT = 14                                     // m before the pad: the name on the road
const CREAM = '#fbf4df'
const MOVE = 1.2, WIPE_AT = 0.48, IN_AT = 1.25      // s: his camera move, the wipe's start, the place
const WAIT = 15                                      // s: the wipe holds this long for a room still loading
const p2io = t => t < 0.5 ? 2 * t * t : 1 - Math.pow(- 2 * t + 2, 2) / 2
const wait = ms => new Promise(r => setTimeout(r, ms))
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const lum = c => { const n = parseInt(c.slice(1), 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255 }

export class Stops
{
    constructor()
    {
        const g = this.game = Game.getInstance(), W = g.site.world || {}
        this.words = W.stops || {}
        const names = this.words.names || {}
        this.list = STOPS.map(st =>
        {
            const s = { ...st, visited: false, k: 0 }
            if(st.kind === 'door') s.doorObj = g.room && g.room.doors.find(d => st.door === 'room' ? d.room : d.id === st.door)
            if(st.person) s.station = g.stations && g.stations.list.find(x => x.section.id === st.person)
            s.name = (s.doorObj && s.doorObj.name) || names[st.id] || (s.station && s.station.section.title) || st.id
            s.color = (s.doorObj && s.doorObj.color) || (s.station && s.station.color) || (st.kind === 'mail' ? '#2f6fb0' : '#f2c94c')
            s.y = roadY(st.s)
            return s
        })
        this.near = null; this.shown = null; this.sticky = null; this.busy = false; this.inside = null
        if(!document.querySelector('link[data-stops]'))
        {
            const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('../stops.css', import.meta.url).href; css.dataset.stops = ''
            document.head.appendChild(css)
        }
        this.setPads()
        this.setPaint()
        this.setDom()
        this.wrap()
        g.ticker.events.on('tick', () => this.update(), 9.5)
    }

    // ---------------------------------------------------------------- the pads: one draw for all, and one for the fill under you
    padTexture(fill)
    {
        const W = 512, H = Math.round(W * PAD[1] / PAD[0]), m = W / PAD[0], c = document.createElement('canvas'); c.width = W; c.height = H
        const x = c.getContext('2d'), r = 0.6 * m, inset = 0.08 * m, line = 0.2 * m
        const box = (o, rr) => { x.beginPath(); x.roundRect(o, o, W - 2 * o, H - 2 * o, rr) }
        x.fillStyle = '#fff'; x.strokeStyle = '#fff'
        if(fill)
        {
            x.globalAlpha = 0.42; box(inset, r); x.fill(); x.globalAlpha = 0.95
            const d = 0.2 * m; x.beginPath(); x.moveTo(W / 2, H / 2 - d); x.lineTo(W / 2 + d, H / 2); x.lineTo(W / 2, H / 2 + d); x.lineTo(W / 2 - d, H / 2); x.closePath(); x.fill()
        }
        else
        {
            x.lineWidth = line; box(inset + line / 2, r - line / 2); x.stroke()
            const d = 0.6 * m, w = 0.18 * m
            x.lineWidth = w; x.beginPath(); x.moveTo(W / 2, H / 2 - d + w / 2); x.lineTo(W / 2 + d - w / 2, H / 2); x.lineTo(W / 2, H / 2 + d - w / 2); x.lineTo(W / 2 - d + w / 2, H / 2); x.closePath(); x.stroke()
        }
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
        return t
    }

    setPads()
    {
        const g = this.game, geos = []
        for(const st of this.list)
        {
            const [ w, d ] = st.kind === 'mail' ? PAD_MAIL : PAD
            geos.push(new THREE.PlaneGeometry(w, d).rotateX(- Math.PI / 2).rotateY(st.yaw).translate(st.pad[0], g.stage.height(st.pad[0], st.pad[1]) + 0.05, st.pad[1]))
        }
        const mat = (map, opacity) => { const m = new THREE.MeshBasicMaterial({ map, color: CREAM, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2 }); m.fog = false; return m }
        this.pads = new THREE.Mesh(mergeGeometries(geos), mat(this.padTexture(false), 0.8))
        this.fill = new THREE.Mesh(new THREE.PlaneGeometry(PAD[0], PAD[1]).rotateX(- Math.PI / 2), mat(this.padTexture(true), 0))
        for(const m of [ this.pads, this.fill ]) { m.userData.keepMaterial = true; m.renderOrder = 3; m.frustumCulled = m === this.fill; m.castShadow = m.receiveShadow = false; g.scene.add(m) }
        this.fill.visible = false
    }

    // ---------------------------------------------------------------- the names on the road (his road paint): one canvas, one draw
    setPaint()
    {
        const g = this.game, C = 2048, cellW = 512, cellH = 112, cols = C / cellW, rows = Math.ceil(this.list.length / cols)
        const cv = document.createElement('canvas'); cv.width = C; cv.height = rows * cellH
        cv.getContext('2d')                 // a context now (blank until the font is in): a canvas without one cannot be uploaded, which the browser warns about
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8
        const P = [], UV = []
        this.list.forEach((st, i) =>
        {
            const s = st.s - PAINT, c = roadAt(s), w = ROAD_W - 1.4, h = w * cellH / cellW, rx = - c.tz, rz = c.tx
            const corner = (a, b) => { const x = c.x + rx * a * w / 2 + c.tx * b * h / 2, z = c.z + rz * a * w / 2 + c.tz * b * h / 2; return [ x, g.stage.height(x, z) + 0.14, z ] }        // over the asphalt (Stage.setRoads: +0.08) and its paint (+0.11)
            const q = [ corner(- 1, - 1), corner(1, - 1), corner(1, 1), corner(- 1, 1) ]
            P.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3])
            const u0 = (i % cols) * cellW / C, u1 = u0 + cellW / C, v1 = 1 - Math.floor(i / cols) * cellH / cv.height, v0 = v1 - cellH / cv.height
            UV.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1)
        })
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2))
        const mat = new THREE.MeshBasicMaterial({ map: tex, color: CREAM, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2, side: THREE.DoubleSide })
        mat.fog = false
        this.paint = new THREE.Mesh(geo, mat)
        this.paint.userData.keepMaterial = true; this.paint.renderOrder = 2; this.paint.frustumCulled = false
        g.scene.add(this.paint)
        // his type is Barlow Condensed; the canvas is drawn once it is in (or after 2.5 s with the fallback)
        // Barlow Condensed is self-hosted in world/fonts/ (world.css)
        const draw = () =>
        {
            const x = cv.getContext('2d'), F = s => `700 ${s}px "Barlow Condensed", "Arial Narrow", sans-serif`
            x.clearRect(0, 0, cv.width, cv.height); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'
            this.list.forEach((st, i) =>
            {
                const cx = (i % cols) * cellW, cy = Math.floor(i / cols) * cellH, text = String(st.name).toUpperCase(), dir = st.side
                let size = 96; x.font = F(size)
                while(size > 40 && x.measureText(text).width > cellW - 150) { size -= 4; x.font = F(size) }
                const tw = x.measureText(text).width, ax = dir > 0 ? cx + cellW / 2 + tw / 2 + 52 : cx + cellW / 2 - tw / 2 - 52, ay = cy + cellH / 2 + 2
                x.fillText(text, cx + cellW / 2, cy + cellH / 2 + 4)
                x.beginPath(); x.moveTo(ax + dir * 34, ay); x.lineTo(ax - dir * 6, ay - 34); x.lineTo(ax - dir * 6, ay - 13); x.lineTo(ax - dir * 36, ay - 13)
                x.lineTo(ax - dir * 36, ay + 13); x.lineTo(ax - dir * 6, ay + 13); x.lineTo(ax - dir * 6, ay + 34); x.closePath(); x.fill()
            })
            tex.needsUpdate = true
        }
        Promise.race([ document.fonts.load('700 96px "Barlow Condensed"').catch(() => null), wait(2500) ]).then(draw)
    }

    // ---------------------------------------------------------------- the sign and the wipe
    setDom()
    {
        const hud = document.getElementById('hud')
        this.sign = document.createElement('div'); this.sign.className = 'st-exit'; this.sign.setAttribute('aria-live', 'polite')
        this.sign.innerHTML = '<div class="st-sign"><span class="st-tab"></span><span class="st-name"></span><button type="button" class="st-go"><span></span><kbd aria-hidden="true">E</kbd></button></div>'
        this.sign.querySelector('.st-go').addEventListener('click', () => { const d = this.doorNow(); if(d) this.goIn(d) })
        hud.appendChild(this.sign)
        this.wipe = document.createElement('div'); this.wipe.className = 'st-wipe'; this.wipe.setAttribute('aria-hidden', 'true')
        this.wipe.innerHTML = '<div class="st-wipe-name"></div>'
        document.body.appendChild(this.wipe)
    }

    showSign(st)
    {
        if(st === this.shown) return
        this.shown = st
        if(!st) { this.sign.classList.remove('show'); return }
        const W = this.words
        this.sign.querySelector('.st-tab').textContent = st.kind === 'mail' ? (W.last || '') : [ W.exit, st.index + 1 ].filter(v => v !== undefined && v !== '').join(' ')
        this.sign.querySelector('.st-name').textContent = st.name
        this.sign.querySelector('.st-go span').textContent = st.kind === 'mail' ? W.open : st.kind === 'person' ? W.read : W.go
        this.sign.classList.add('show')
        const s = this.game.sound; s && s.tick && s.tick()
        if(navigator.vibrate && matchMedia('(pointer: coarse)').matches) try { navigator.vibrate(18) } catch(e) {}
        // on the pad: start loading the room behind it now
        const R = this.game.room, id = st.doorObj && R && R.roomOf(st.doorObj); if(id) R.ready(id).catch(() => {})
    }

    // the circle of the place's colour from (x, y) in % of the screen
    cover(st, x, y)
    {
        const w = this.wipe
        w.classList.remove('go', 'out')
        w.style.setProperty('--c', st.color); w.style.setProperty('--ink', lum(st.color) > 0.6 ? '#151515' : '#f7f4ea')
        w.style.setProperty('--wx', x + '%'); w.style.setProperty('--wy', y + '%')
        w.firstChild.textContent = st.name
        void w.offsetWidth
        w.classList.add('go')
    }
    uncover()
    {
        const w = this.wipe
        w.classList.remove('go'); w.classList.add('out')
        clearTimeout(this.outT); this.outT = setTimeout(() => w.classList.remove('out'), 550)
    }

    // ---------------------------------------------------------------- hooks into Modes and Room
    wrap()
    {
        const g = this.game, m = g.modes, action = m.action.bind(m), refresh = m.refreshPrompt.bind(m)
        // on a pad, E (Enter, F, the touch button) goes in; the sign is the prompt
        m.action = () =>
        {
            const st = this.doorNow()
            if(st && !m.locked && !this.busy && (g.mode === 'foot' || g.mode === 'drive')) return { label: st.name, stop: st, run: () => this.goIn(st) }
            return action()
        }
        m.refreshPrompt = () => { refresh(); if(this.doorNow() && !m.locked) g.hud.prompt(null) }
        // out of a room you came into from a stop: at its door on foot, on the road before it in the truck
        const R = g.room
        if(R)
        {
            const close = R.close.bind(R)
            R.close = () => { if(this.inside && R.state === 'orbit' && !R.busy && !this.busy) return this.comeOut(); return close() }
        }
    }

    // the stop whose sign shows; the runway hangar's (walked into, HangarDoors.js) has none
    doorNow()
    {
        const walk = st => st && st.doorObj && st.doorObj.walkIn ? null : st
        if(this.near) return walk(this.near)
        const s = this.sticky
        if(s && performance.now() - s.t < STICKY * 1000 && this.dist(s.st) < STICKY_R) return walk(s.st)
        return null
    }

    dist(st) { const p = this.game.modes.activePosition(); return Math.hypot(p.x - st.pad[0], p.z - st.pad[1]) }

    // ---------------------------------------------------------------- in
    async goIn(st)
    {
        const g = this.game, R = g.room
        if(this.busy || !st || g.modes.locked) return
        st.visited = true
        if(st.kind === 'mail') { g.mailbox && g.mailbox.open(); return }
        if(st.kind === 'person') { if(st.station) g.stations.open(st.station); return }
        const d = st.doorObj; if(!d || !R) return
        const into = R.roomOf(d)
        if(into) R.ready(into).catch(() => {})
        this.busy = true
        this.showSign(null); g.hud.prompt(null)
        g.modes.lock(true)
        if(g.mode === 'drive') { const b = g.physicalVehicle.chassis.physical.body; b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true) }
        g.sound && g.sound.whoosh && g.sound.whoosh()
        const cam = g.view.camera, at = new THREE.Vector3(st.site[0], st.y + 2.5, st.site[1])
        const p = at.clone().project(cam), wx = Math.min(95, Math.max(5, (p.x * 0.5 + 0.5) * 100)), wy = Math.min(95, Math.max(5, (- p.y * 0.5 + 0.5) * 100))
        if(reduced()) { this.cover(st, wx, wy); await wait(120) }
        else
        {
            // his cinematic move: toward the place, power2.inOut over 1.2 s, the view's offset cut to 0.35
            const from = cam.position.clone(), q0 = cam.quaternion.clone(), look = g.view.focusPoint.smoothedPosition.clone()
            const to = at.clone().add(from.clone().sub(look).multiplyScalar(0.35)), q1 = new THREE.Quaternion()
            { const o = new THREE.Object3D(); o.position.copy(to); o.up.set(0, 1, 0); o.lookAt(at); q1.copy(o.quaternion) }
            const t0 = performance.now()
            const move = c => { const k = p2io(Math.min(1, (performance.now() - t0) / 1000 / MOVE)); c.position.copy(from).lerp(to, k); c.quaternion.copy(q0).slerp(q1, k) }
            g.cameraOverride = move
            await wait(WIPE_AT * 1000)
            this.cover(st, wx, wy)
            await wait((IN_AT - WIPE_AT) * 1000)
            if(g.cameraOverride === move) g.cameraOverride = null
        }
        // full cover: the place behind the stop
        let ok = !!into
        if(into) try { await Promise.race([ R.ready(into), wait(WAIT * 1000).then(() => { throw new Error('slow') }) ]) } catch(e) { ok = false }
        if(ok)
        {
            R.decor = false; R.came = d
            R.enter(into)
            if(!d.room) R.through(d)
            this.inside = st
            this.uncover()
            this.busy = false
            return
        }
        // no room: its page in the world's frame (it closes back here), or the site itself
        this.uncover(); this.busy = false
        g.modes.lock(false)
        if(d.href && d.frame && g.portal && g.portal.page) await g.portal.page(d.href, d.name).catch(() => {})
        else if(d.href) { history.replaceState(null, '', '#from-' + d.id); location.href = d.href }
    }

    // ---------------------------------------------------------------- out: the sky's colour over the screen, then the door (or the road)
    async comeOut()
    {
        const g = this.game, R = g.room, st = this.inside
        this.busy = true
        R.setHover && R.setHover(null)
        const w = this.wipe
        w.classList.remove('go', 'out'); w.style.setProperty('--c', '#a9d8ea'); w.style.setProperty('--wx', '50%'); w.style.setProperty('--wy', '50%'); w.firstChild.textContent = ''
        void w.offsetWidth; w.classList.add('go')
        g.sound && g.sound.pop && g.sound.pop(false)
        await wait(reduced() ? 60 : 760)
        R.leave()
        this.inside = null
        this.place(st, g.mode === 'drive' ? null : R.came)
        g.modes.lock(false)
        this.uncover()
        this.busy = false
    }

    // you (and the truck, if you are driving) on the road 9 m before the stop, facing along the loop, or, on foot out of a
    // room, in front of its door (`door`); the camera with you
    place(st, door = null)
    {
        const g = this.game, s = st.spawn, y = g.stage.height(s.x, s.z), f = g.view.focusPoint
        let at
        if(g.mode === 'drive') { at = new THREE.Vector3(s.x, y + 1.4, s.z); g.physicalVehicle.moveTo(at, s.yaw) }
        else if(door && door.front)
        {
            at = door.front.clone().add(new THREE.Vector3(Math.sin(door.face), 0, Math.cos(door.face)).multiplyScalar(1.2)).setY(door.front.y + 1.2)
            g.walker.setActive(true); g.walker.moveTo(at, door.face)
        }
        else { at = new THREE.Vector3(s.x, y + 1.2, s.z); g.walker.setActive(true); g.walker.moveTo(at, s.yaw) }
        f.trackedPosition.copy(at); f.smoothedPosition.copy(at); f.position && f.position.copy(at)
        g.chase && g.chase.reset(false)
        this.near = null; this.sticky = null; this.showSign(null)
        g.modes.refreshPrompt()
    }

    // the map's Drive there: the sky's colour fades in, you are put in the truck on the road before the stop, it fades out
    travel(st, fade)
    {
        const g = this.game
        if(!st || g.mode === 'fly' || g.mode === 'glide') return
        fade(() => { if(g.mode === 'foot') g.modes.enter('drive'); this.place(st) })
    }

    // the next stop along the road from where you are that you have not been to (husam's guide), else the next one
    next()
    {
        const p = this.game.modes.activePosition(), s = nearestRoad(p.x, p.z).s, L = ROAD.len
        const ahead = x => ((x.s - s) % L + L) % L
        const order = this.list.slice().sort((a, b) => ahead(a) - ahead(b))
        return order.find(x => !x.visited) || order[0]
    }

    // ---------------------------------------------------------------- tick
    update()
    {
        const g = this.game, dt = g.ticker.delta || 0, t = g.ticker.elapsed || 0
        this.pads.material.opacity = 0.7 + 0.15 * Math.sin(t * 2.4)
        const blocked = this.busy || !!this.inside || g.reveal.active || (g.mode !== 'foot' && g.mode !== 'drive') || g.modes.locked
            || (g.room && g.room.state !== 'off') || (g.portal && (g.portal.busy || g.portal.open)) || (g.map && g.map.open) || (g.desk && g.desk.state !== 'idle')
        let n = null
        if(!blocked)
        {
            const p = g.modes.activePosition(), speed = g.mode === 'drive' ? Math.abs(g.physicalVehicle.speed || 0) : g.walker.speed || 0
            let best = null, bd = Infinity
            for(const st of this.list) { const d = Math.hypot(p.x - st.pad[0], p.z - st.pad[1]); if(d < bd) { bd = d; best = st } }
            if(best && bd < (best === this.near ? KEEP : NEAR) && speed < SLOW && Math.abs(p.y - best.y) < 4) n = best
        }
        // the fill grows under you (his padK, eased at dt * 6)
        for(const st of this.list) st.k += ((st === n ? 1 : 0) - st.k) * Math.min(1, dt * 6)
        const on = n || this.list.reduce((a, b) => b.k > (a ? a.k : 0.01) ? b : a, null)
        if(on && on.k > 0.01)
        {
            const [ w, d ] = on.kind === 'mail' ? PAD_MAIL : PAD
            this.fill.visible = true
            this.fill.position.set(on.pad[0], g.stage.height(on.pad[0], on.pad[1]) + 0.06, on.pad[1]); this.fill.rotation.y = on.yaw
            this.fill.scale.set(w / PAD[0] * on.k, 1, d / PAD[1] * on.k); this.fill.material.opacity = Math.min(1, on.k * 1.2)
        }
        else this.fill.visible = false
        if(n && !n.visited)
        {
            n.visited = true
            if(this.list.every(x => x.visited)) g.achievements && g.achievements.unlock && g.achievements.unlock('explorer')
        }
        if(n !== this.near)
        {
            if(this.near && !n) this.sticky = { st: this.near, t: performance.now() }
            if(n) this.sticky = null
            this.near = n
            g.modes.refreshPrompt()
        }
        const show = blocked ? null : this.doorNow()
        if(!show && this.sticky && !this.near && this.shown) this.sticky = null
        this.showSign(show)
    }
}
