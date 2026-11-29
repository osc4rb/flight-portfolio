/* Places.js — wayfinding, after folio-2025's interactive points and map pins (Bruno Simon, MIT; ideas, not code).
   Every place you can use (the computer, the jet, the truck, the race, the mailbox, the blimp, the name, the five
   people, the cabin and every door) shows far out as a small round marker in its colour, the size of a map pin
   whatever the distance. As you come closer it opens into the place's one-word label (the label's dark cap and dot
   are the marker, so the marker unrolls into it); the name's marker just fades as its letters come into view. A hidden place you have not found shows only a '?' marker, and
   only when you are fairly near; once found, the '?' shrinks away and the label pops out with Bruno's reveal
   (elastic.out(1.3, 0.8) over 1.5 s; his hide is power2.in over 0.6 s). How far ahead you see depends on how fast
   you move: on foot 60 m, in the truck 120 m, gliding 220 m, flying 320 m. The markers draw over hills and walls,
   fade where they would cover you, and hide while a panel, the map, the room or a door is open.
   An arrow at the screen's edge points to the place the current quest needs (site.js → world.quests[i].at).
   Map.js and Minimap.js read `list` for their pins and travel spots.
   The names are in site.js → world.places; the people use their section titles from `home`, the name the site's. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { label, marker } from './Stations.js'
import { PODIUM } from './Course.js'

const NEAR = { foot: 12, drive: 16, glide: 40, fly: 40 }      // m: closer than this, the quest arrow hides
const FAR  = { foot: 60, drive: 120, glide: 220, fly: 320 }  // m: a marker fades in this close
const GROW = { foot: 30, drive: 55, glide: 110, fly: 160 }   // m: it starts opening into the label
const SHOW = { foot: 14, drive: 22, glide: 60, fly: 80 }     // m: the label is fully open
const HINT = { foot: 45, drive: 70, glide: 100, fly: 120 }   // m: a hidden place not found yet shows its '?' this close
const FIND = { foot: 16, drive: 20, glide: 26, fly: 34 }     // m: this close to a hidden place, you have found it
// in the truck and the glider a marker ahead but off screen waits at the screen's edge, on the line toward it (the
// truck's camera shows about 40 m, so most of what is coming up is past the top edge); dots and '?' only, not labels
const PIN = { drive: true, glide: true }, EDGE_X = 0.94, EDGE_Y = 0.88
const AVATAR = { foot: 1.1, drive: 2.4, glide: 3.5, fly: 7 }  // m: about how big you are on screen, kept clear of markers
const DOT_PX = 16, OPEN_PX = 22, Q_PX = 18, MIN_PX = 22      // px: the marker far out, as it opens, the '?', a label at least
const POP = 1.5, HIDE = 0.6                                  // s: Bruno's reveal and hide
const KEY = 'oscar-world-found'                              // the places found, kept on this device only

const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v
const smooth = (a, b, v) => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k) }
// gsap's elastic.out(1.3, 0.8)
const P3 = 0.8 / (2 * Math.PI) * Math.asin(1 / 1.3)
const elastic = k => k >= 1 ? 1 : k <= 0 ? 0 : 1.3 * Math.pow(2, - 10 * k) * Math.sin((k - P3) * 2 * Math.PI / 0.8) + 1

// scratch vectors: update() allocates nothing
const A = new THREE.Vector3(), C = new THREE.Vector3(), F = new THREE.Vector3(), S = new THREE.Vector3(), W = new THREE.Vector3(), T = new THREE.Vector3()

export class Places
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        const P = (g.site.world || {}).places || {}, H = g.stage.height
        const v = (x, y, z) => new THREE.Vector3(x, y, z)
        this.list = []
        const add = (id, name, o) => { if(name) this.list.push({ id, name, ...o }) }

        // at(out): the point under the label (writes into out, or a new vector) · lift: how high the label floats
        // aim(out): where the quest arrow points · spot(): where you stand after travelling there, or null
        add('computer', P.computer, { color: '#f2c94c', lift: 4.6, at: (o = v()) => o.copy(g.desk.position),
            spot: () => g.desk.front.add(v(0, 1.2, 1.6)) })
        add('jet', P.jet, { color: '#5fb3cf', lift: 6, side: 'left', at: (o = v()) => o.copy(g.jet.position), hideIn: 'fly',
            spot: () => g.jet.door.add(v(2.5, 1.2, 3.6)) })
        add('truck', P.truck, { color: '#ef8a6f', lift: 3.6, at: (o = v()) => o.copy(g.physicalVehicle.position), hideIn: 'drive',
            spot: () => { const p = g.physicalVehicle.position; return p.clone().add(v(0, 0, 3).applyQuaternion(g.physicalVehicle.quaternion)).setY(p.y + 1) } })
        add('circuit', P.circuit, { color: '#9fe0b7', lift: 7.5, at: (o = v()) => o.set(PODIUM.x, H(PODIUM.x, PODIUM.z), PODIUM.z),
            aim: (o = v()) => o.copy(g.course.gates[0].c), spot: () => v(PODIUM.x, H(PODIUM.x, PODIUM.z + 6) + 1.2, PODIUM.z + 6) })
        this.addName(add, P.name || g.site.name)
        if(g.room) for(const d of g.room.doors)
            add(d.room ? 'room' : 'door-' + d.id, d.label, { color: d.color || '#f2c94c', lift: d.lift || 1.2, at: (o = v()) => o.copy(d.top),
                find: true, spot: () => d.front.clone().add(v(Math.sin(d.face), 0, Math.cos(d.face)).multiplyScalar(1.5)).setY(d.front.y + 1.2) })
        if(g.mailbox) add('mailbox', P.mailbox, { color: '#2f6fb0', lift: 2.4, at: (o = v()) => o.copy(g.mailbox.position),
            spot: () => g.mailbox.position.clone().add(v(1.6, 1.2, 1.6)) })
        add('blimp', P.blimp, { color: '#b9a6ff', lift: - 4, side: 'left', at: (o = v()) => o.copy(g.sky.blimp.position), spot: null })
        for(const st of g.stations.list)
        {
            const front = v(Math.sin(st.face), 0, Math.cos(st.face)).multiplyScalar(4.5)
            this.list.push({ id: 'person', station: st, name: st.section.title, color: st.color, tag: st.tag, lift: 6.2,
                at: (o = v()) => o.set(st.x, H(st.x, st.z), st.z), spot: () => v(st.x + front.x, H(st.x + front.x, st.z + front.z) + 1.2, st.z + front.z) })
        }

        // the hidden places: found once you come close, remembered on this device
        let saved = []; try { saved = JSON.parse(localStorage.getItem(KEY) || '[]') } catch(e) {}
        for(const p of this.list) if(p.find) p.found = saved.includes(p.id)

        for(const p of this.list) this.dress(p)

        this.near = { place: null, d: Infinity }
        this.arrow = document.createElement('div'); this.arrow.className = 'h-mark h-qmark'; this.arrow.hidden = true
        document.getElementById('hud').appendChild(this.arrow)
        // 10: after View (7) places the camera and Stations (9) springs the people's labels, before the render (998).
        // (Events.js runs integer orders first and fractional ones after the render, so 9.5 would draw a frame late.)
        g.ticker.events.on('tick', () => this.update(), 10)
    }

    // the name in orange blocks on the runway (Letters.js): its marker sits over the middle of the wall
    addName(add, name)
    {
        const g = this.game, L = g.letters && g.letters.list
        if(!name || !L || !L.length) return
        const c = new THREE.Vector3()
        let top = - Infinity
        for(const l of L) { const q = l.o.physical.initialState.position; c.x += q.x; c.z += q.z; top = Math.max(top, q.y) }
        c.x /= L.length; c.z /= L.length; c.y = g.stage.height(c.x, c.z)
        add('name', name, { color: '#ff7b1c', lift: top - c.y + 4, bare: true, at: (o = new THREE.Vector3()) => o.copy(c),
            spot: () => new THREE.Vector3(c.x + 9, c.y + 1.2, c.z) })
    }

    // a label, a marker and (for the hidden places) a '?' per place; all drawn over the world, without fog
    dress(p)
    {
        const g = this.game
        const sprite = (map) =>
        {
            const m = new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false, opacity: 0 })
            m.fog = false; m.toneMapped = false
            const s = new THREE.Sprite(m); s.renderOrder = 10; s.visible = false; g.scene.add(s)
            return s
        }
        if(!p.tag) { p.tag = label(p.name, p.color); g.scene.add(p.tag) }
        const tm = p.tag.material; tm.depthTest = false; tm.fog = false; tm.toneMapped = false; tm.transparent = true; tm.opacity = 0; tm.needsUpdate = true
        p.tag.visible = false
        p.base = { x: p.tag.scale.x, y: p.tag.scale.y }
        p.cap = 0.5 * p.base.y / p.base.x                           // where the label's round cap sits, as a fraction of its width
        p.dot = sprite(marker(p.color))
        if(p.find) p.q = sprite(marker(p.color, true))
        p.mk = { dot: 0, lab: 0, q: 0, k: 0, occ: 1, pop: POP }
    }

    // a place added later by another module: { id, name, color, lift, at(out), spot(), find? } (ids are unique)
    addPlace(p)
    {
        if(!p || !p.name || this.get(p.id)) return null
        if(p.find) { let saved = []; try { saved = JSON.parse(localStorage.getItem(KEY) || '[]') } catch(e) {} p.found = saved.includes(p.id) }
        this.list.push(p)
        this.dress(p)
        return p
    }

    get(id) { return this.list.find(p => p.id === id) }

    // where you are: Modes.activePosition() leaves the walker behind while you glide
    here() { const g = this.game; return g.mode === 'glide' && g.glider ? g.glider.position : g.modes.activePosition() }

    known(p) { return !p.find || p.found }

    // the nearest hidden place not found yet, and how far it is (for the minimap's cue); the same object each call
    nearestHidden()
    {
        const me = this.here(), n = this.near
        n.place = null; n.d = Infinity
        for(const p of this.list) if(p.find && !p.found) { const a = p.at(T), k = Math.hypot(a.x - me.x, a.z - me.z); if(k < n.d) { n.d = k; n.place = p } }
        return n.place ? n : null
    }

    discover(p)
    {
        const g = this.game
        p.found = true
        if(p.mk) p.mk.pop = 0
        try { localStorage.setItem(KEY, JSON.stringify(this.list.filter(q => q.find && q.found).map(q => q.id))) } catch(e) {}
        const at = p.at()
        g.hud.toast(p.name, true)
        g.juice && g.juice.ring(at.clone().setY(g.stage.height(at.x, at.z) + 0.2), 22, p.color, 6)
        if(g.sound) { g.sound.tone({ type: 'triangle', f0: 660, f1: 990, d: 0.22, peak: 0.16 }); g.sound.tone({ type: 'triangle', f0: 990, d: 0.35, peak: 0.12, delay: 0.12 }) }
        g.minimap && g.minimap.found(p)
        if(this.list.every(q => !q.find || q.found)) g.achievements && g.achievements.unlock && g.achievements.unlock('explorer')
    }

    // the place the current quest is about (for "people", the nearest one not met yet)
    target()
    {
        const q = this.game.quests, step = q && q.list && q.list[q.step]
        if(!step || !step.at) return null
        if(step.at !== 'people') { const p = this.get(step.at); return p && this.known(p) ? p : null }   // a hidden place is yours to find
        const me = this.here()
        let best = null, d = Infinity
        for(const p of this.list) if(p.station && !p.station.seen) { const k = p.at(T).distanceTo(me); if(k < d) { d = k; best = p } }
        return best
    }

    busy()
    {
        const g = this.game
        return g.reveal.active || (g.mailbox && g.mailbox.isOpen) || g.desk.state !== 'idle' || (g.room && (g.room.state !== 'off' || g.room.busy))
            || !g.hud.$('h-panel').hidden || (g.map && g.map.open) || (g.modes && g.modes.locked) || (g.hangar && g.hangar.inside) || (g.portal && (g.portal.busy || g.portal.open))
    }

    // the point a place's label floats over, bobbing a little (the people's as Stations.js had it)
    top(p, o, t)
    {
        const r = p.at(o); if(r !== o) o.copy(r)              // a place added later may return a new vector
        const lift = p.lift || 0
        if(p.station) o.y += lift + Math.sin(t * 1.6 + p.station.x) * 0.12
        else o.y += lift + Math.sin(t * 2 + lift) * 0.15
        return o
    }

    offScreen(a, cam)
    {
        S.copy(a).project(cam)
        return S.z >= 1 || Math.abs(S.x) > EDGE_X || Math.abs(S.y) > EDGE_Y
    }

    hide(p)
    {
        const s = p.mk
        s.dot = s.lab = s.q = 0
        p.tag.visible = p.dot.visible = false
        if(p.q) p.q.visible = false
    }

    update()
    {
        const g = this.game, t = g.ticker.elapsed || 0, dt = Math.min(g.ticker.delta || 0.016, 0.1)
        const cam = g.view.camera, me = this.here(), mode = FAR[g.mode] ? g.mode : 'foot'
        const busy = this.busy(), off = g.mode === 'off' || busy
        cam.getWorldPosition(C); cam.getWorldDirection(F)
        const vw = (g.viewport && g.viewport.width) || innerWidth, vh = (g.viewport && g.viewport.height) || innerHeight
        const tanH = Math.tan(cam.fov * Math.PI / 360), maxD = cam.far * 0.85
        const e = Math.min(1, dt * 7)
        // the next thing to use: the nearest known place in range. When it is off screen, in front or behind, its marker
        // waits at the screen's edge on the line toward it, in every mode
        const zn = T.copy(C).addScaledVector(F, 15).project(cam).z
        let pin = null, pd = Infinity
        if(!off) for(const p of this.list)
        {
            if(p.hideIn === g.mode || p.bare || !this.known(p)) continue
            this.top(p, A, t)
            const k = Math.hypot(A.x - me.x, A.z - me.z)
            if(k < pd && k < FAR[mode]) { pd = k; pin = p }
        }

        // where you are on screen, so the markers can step aside
        W.copy(me); W.y += 1
        const wd = Math.max(0.5, W.distanceTo(C)), wr = AVATAR[mode] * vh / (2 * wd * tanH)
        W.project(cam)
        const wOn = W.z < 1, wx = W.x * vw / 2, wy = W.y * vh / 2

        for(const p of this.list)
        {
            if(off || p.hideIn === g.mode) { this.hide(p); continue }
            const s = p.mk
            this.top(p, A, t)
            const d = Math.hypot(A.x - me.x, A.z - me.z)
            let tDot = 0, tLab = 0, tQ = 0, tK = 0
            if(this.known(p))
            {
                const k = smooth(0, 1, (GROW[mode] - d) / (GROW[mode] - SHOW[mode]))
                tK = k
                tDot = clamp01((FAR[mode] - d) / (FAR[mode] * 0.15)) * (1 - smooth(0, 0.5, k))
                tLab = p.bare ? 0 : smooth(0.15, 0.7, k)             // the name's letters are their own label: its dot just fades
            }
            else tQ = clamp01((HINT[mode] - d) / (HINT[mode] * 0.2))
            const pinned = p === pin && this.offScreen(A, cam)
            if(pinned) { tDot = clamp01((FAR[mode] - d) / (FAR[mode] * 0.15)); tLab = 0; tK = 0 }
            if(s.pop === 0 && this.known(p)) s.k = tK                // just found: the label pops at its size, it does not grow too
            s.dot += (tDot - s.dot) * e; s.lab += (tLab - s.lab) * e; s.q += (tQ - s.q) * e; s.k += (tK - s.k) * e
            if(s.pop < POP) s.pop = Math.min(POP, s.pop + dt)
            const qShrink = s.pop < HIDE ? 1 - (s.pop / HIDE) ** 2 : (this.known(p) ? 0 : 1)
            if(s.dot < 0.004 && s.lab < 0.004 && (s.q < 0.004 || qShrink <= 0)) { this.hide(p); continue }

            // past the camera's far plane, pull the point in along the same line: it keeps its place on screen
            let dc = A.distanceTo(C), z = (A.x - C.x) * F.x + (A.y - C.y) * F.y + (A.z - C.z) * F.z
            if(dc > maxD) { const r = maxD / dc; A.sub(C).multiplyScalar(r).add(C); dc = maxD; z *= r }
            if((PIN[mode] && s.lab < 0.3) || pinned)
            {
                S.copy(A).project(cam)
                const ax = Math.abs(S.x), ay = Math.abs(S.y)
                if(pinned)
                {
                    // on the edge on the line toward it (flipped when it is behind the camera), sized as if 15 m away
                    if(S.z >= 1) { S.x = - S.x; S.y = - S.y } S.z = zn
                    if(Math.abs(S.x) + Math.abs(S.y) < 0.02) S.y = - 1
                    const m = Math.max(Math.abs(S.x) / EDGE_X, Math.abs(S.y) / EDGE_Y, 1e-3)
                    S.x /= m; S.y /= m; A.copy(S.unproject(cam))
                    dc = A.distanceTo(C); z = 15
                }
                else if(S.z < 1 && (ax > EDGE_X || ay > EDGE_Y))
                {
                    const r = Math.min(ax > 0 ? EDGE_X / ax : 1e9, ay > 0 ? EDGE_Y / ay : 1e9)
                    S.x *= r; S.y *= r; A.copy(S.unproject(cam))      // same depth, so the same size on screen
                    dc = A.distanceTo(C)
                }
            }
            const ppm = vh / (2 * Math.max(z, 0.5) * tanH)           // screen px per metre at that depth (a sprite's size goes by depth)
            const close = clamp01((dc - 3) / 5)                      // the camera passing through it

            // label size: from the marker's size to its own size in the world (never smaller than MIN_PX)
            const spring = p.station ? p.tag.scale.y / p.base.y : 1  // Stations.js kicks the people's labels when you walk up
            const ratio = p.base.x / p.base.y
            const full = Math.max(p.base.y * ppm, MIN_PX), pop = s.pop < POP ? elastic(s.pop / POP) : 1
            const hpx = (DOT_PX + (full - DOT_PX) * s.k) * pop * spring
            const cx = p.cap + (0.5 - p.cap) * s.k                   // anchored at its cap while it opens, centred when open
            const dpx = DOT_PX + (OPEN_PX - DOT_PX) * s.k

            // step aside: fade where it would cover you
            let occ = 1
            if(wOn)
            {
                S.copy(A).project(cam)
                if(S.z < 1)
                {
                    const sx = S.x * vw / 2, sy = S.y * vh / 2, big = s.lab > 0.3
                    const hw = big ? hpx * ratio : dpx, left = big ? cx * hw : dpx / 2, hh = (big ? hpx : dpx) / 2
                    if(wx + wr > sx - left && wx - wr < sx - left + hw && Math.abs(wy - sy) < hh + wr) occ = 0.18
                }
            }
            s.occ += (occ - s.occ) * e
            const k = s.occ * close

            const tag = p.tag
            tag.material.opacity = s.lab * k
            tag.visible = tag.material.opacity > 0.004
            if(tag.visible) { tag.position.copy(A); tag.scale.set(hpx / ppm * ratio, hpx / ppm, 1); tag.center.set(cx, 0.5) }

            const dot = p.dot
            dot.material.opacity = s.dot * k
            dot.visible = dot.material.opacity > 0.004
            if(dot.visible) { dot.position.copy(A); dot.scale.set(dpx / ppm, dpx / ppm, 1) }

            if(p.q)
            {
                const q = p.q, qk = Math.max(0, qShrink)
                q.material.opacity = s.q * k * (qk > 0 ? 1 : 0)
                q.visible = q.material.opacity > 0.004
                if(q.visible) { q.position.copy(A); q.scale.set(Q_PX * qk / ppm, Q_PX * qk / ppm, 1) }
            }
        }

        // finding: close enough to a hidden place (not while the opening or a panel holds you)
        if(!g.reveal.active && g.mode !== 'off')
        {
            const n = this.nearestHidden()
            if(n && n.d < (FIND[g.mode] || 16)) this.discover(n.place)
        }

        const aim = busy || (g.course && g.course.running) ? null : this.target()
        if(!aim) { this.arrow.hidden = true; return }
        const at = aim.aim ? aim.aim(T) : this.top(aim, T, t)
        if(at.distanceTo(me) < (NEAR[g.mode] || 12)) { this.arrow.hidden = true; return }
        this.arrow.hidden = false
        this.arrow.style.setProperty('--c', aim.color)
        const v = at.project(cam), behind = v.z > 1
        let x = v.x, y = v.y
        if(behind) { x = - x; y = - y }
        const edge = behind || Math.abs(x) > 0.92 || Math.abs(y) > 0.86
        if(edge) { const k = 0.88 / Math.max(Math.abs(x), Math.abs(y), 1e-3); x *= k; y *= k }
        this.arrow.classList.toggle('edge', edge)
        this.arrow.style.left = ((x + 1) / 2 * 100).toFixed(2) + '%'
        this.arrow.style.top = ((1 - y) / 2 * 100).toFixed(2) + '%'
        this.arrow.style.setProperty('--a', Math.atan2(- y, x) + 'rad')
    }
}
