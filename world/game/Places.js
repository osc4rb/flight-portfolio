/* Places.js — the island's places as data, and the quest arrow. Every place you can go to (the computer, the jet, the
   truck, the race, the mailbox, the blimp, the name, the five people, the cabin and every door) is in `list`: where it
   is, its colour, and where you stand after travelling there. Map.js and Minimap.js draw `list` as pins; the markers
   in the world are folio-2025's interactive points (InteractivePoints.js, made here). Every door stands on one of the
   road's stops (Stops.js), so none is hidden now; `find` stays for places added later that should be.
   An arrow at the screen's edge points to the place the current quest needs (site.js → world.quests[i].at), or, with
   no place in the quest, to the next stop along the road you have not been to (husam.world's guide).
   The names are in site.js → world.places; the people use their section titles from `home`, the name the site's. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { InteractivePoints } from './InteractivePoints.js'
import { PODIUM } from './Course.js'
import { TRACK } from './Layout.js'

const NEAR = { foot: 12, drive: 16, glide: 40, fly: 40 }      // m: closer than this, the quest arrow hides
const FIND = { foot: 16, drive: 20, glide: 26, fly: 34 }     // m: this close to a door's place, you have found it
const KEY = 'oscar-world-found'                              // the places found, kept on this device only

// scratch vectors: update() allocates nothing
const T = new THREE.Vector3()

export class Places
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        const P = (g.site.world || {}).places || {}, H = g.stage.height
        const v = (x, y, z) => new THREE.Vector3(x, y, z)
        this.list = []
        const add = (id, name, o) => { if(name) this.list.push({ id, name, ...o }) }

        // at(out): the place's point (writes into out, or a new vector) · lift: the quest arrow's aim above it
        // aim(out): where the quest arrow points · spot(): where you stand after travelling there, or null
        add('computer', P.computer, { color: '#f2c94c', lift: 4.6, at: (o = v()) => o.copy(g.desk.position),
            spot: () => g.desk.front.add(v(0, 1.2, 1.6)) })
        add('jet', P.jet, { color: '#5fb3cf', lift: 6, side: 'left', at: (o = v()) => o.copy(g.jet.position), hideIn: 'fly',
            spot: () => g.jet.door.add(v(2.5, 1.2, 3.6)) })
        add('truck', P.truck, { color: '#ef8a6f', lift: 3.6, at: (o = v()) => o.copy(g.physicalVehicle.position), hideIn: 'drive',
            spot: () => { const p = g.physicalVehicle.position; return p.clone().add(v(0, 0, 3).applyQuaternion(g.physicalVehicle.quaternion)).setY(p.y + 1) } })
        add('circuit', P.circuit, { color: '#9fe0b7', lift: 7.5, at: (o = v()) => o.set(PODIUM.x, H(PODIUM.x, PODIUM.z), PODIUM.z),
            aim: (o = v()) => o.copy(g.course.gates[0].c), spot: () => v(PODIUM.x, H(PODIUM.x, PODIUM.z + 6) + 1.2, PODIUM.z + 6) })
        add('track', P.track, { color: '#32ffc1', lift: 5, at: (o = v()) => o.set(TRACK.x + 3.2, H(TRACK.x + 3.2, TRACK.z - 3.8), TRACK.z - 3.8),
            spot: () => v(TRACK.x + 2, H(TRACK.x + 2, TRACK.z + 5) + 1.2, TRACK.z + 5) })
        this.addName(add, P.name || g.site.name)
        // every door stands on one of the road's stops (Layout.js): none is hidden, the road passes them all
        if(g.room) for(const d of g.room.doors)
            add(d.room ? 'room' : 'door-' + d.id, d.label, { color: d.color || '#f2c94c', lift: d.lift || 1.2, at: (o = v()) => o.copy(d.top), door: d,
                spot: () => d.front.clone().add(v(Math.sin(d.face), 0, Math.cos(d.face)).multiplyScalar(1.5)).setY(d.front.y + 1.2) })
        if(g.mailbox) add('mailbox', P.mailbox, { color: '#2f6fb0', lift: 2.4, at: (o = v()) => o.copy(g.mailbox.position),
            spot: () => g.mailbox.position.clone().add(v(1.6, 1.2, 1.6)) })
        add('blimp', P.blimp, { color: '#b9a6ff', lift: - 4, side: 'left', at: (o = v()) => o.copy(g.sky.blimp.position), spot: null })
        for(const st of g.stations.list)
        {
            const front = v(Math.sin(st.face), 0, Math.cos(st.face)).multiplyScalar(4.5)
            this.list.push({ id: 'person', station: st, name: st.section.title, color: st.color, lift: 6.2,
                at: (o = v()) => o.set(st.x, H(st.x, st.z), st.z), spot: () => v(st.x + front.x, H(st.x + front.x, st.z + front.z) + 1.2, st.z + front.z) })
        }

        // the hidden places: found once you come close, remembered on this device
        let saved = []; try { saved = JSON.parse(localStorage.getItem(KEY) || '[]') } catch(e) {}
        for(const p of this.list) if(p.find) p.found = saved.includes(p.id)

        this.near = { place: null, d: Infinity }
        this.arrow = document.createElement('div'); this.arrow.className = 'h-mark h-qmark'; this.arrow.hidden = true
        document.getElementById('hud').appendChild(this.arrow)
        g.points = new InteractivePoints()                    // his markers on everything you can use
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

    // a place added later by another module: { id, name, color, lift, at(out), spot(), find? } (ids are unique)
    addPlace(p)
    {
        if(!p || !p.name || this.get(p.id)) return null
        if(p.find) { let saved = []; try { saved = JSON.parse(localStorage.getItem(KEY) || '[]') } catch(e) {} p.found = saved.includes(p.id) }
        this.list.push(p)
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
        try { localStorage.setItem(KEY, JSON.stringify(this.list.filter(q => q.find && q.found).map(q => q.id))) } catch(e) {}
        const at = p.at()
        g.hud.toast(p.name, true)
        g.juice && g.juice.ring(at.clone().setY(g.stage.height(at.x, at.z) + 0.2), 22, p.color, 6)
        g.sound && g.sound.found()
        g.minimap && g.minimap.found(p)
        if(this.list.every(q => !q.find || q.found)) g.achievements && g.achievements.unlock && g.achievements.unlock('explorer')
    }

    // the place the current quest is about (for "people", the nearest one not met yet)
    target()
    {
        const q = this.game.quests, step = q && q.list && q.list[q.step]
        if(!step || !step.at) return this.nextStop()
        if(step.at !== 'people') { const p = this.get(step.at); return p && this.known(p) ? p : null }   // a hidden place is yours to find
        const me = this.here()
        let best = null, d = Infinity
        for(const p of this.list) if(p.station && !p.station.seen) { const k = p.at(T).distanceTo(me); if(k < d) { d = k; best = p } }
        return best
    }

    // husam.world's guide: the next stop along the road you have not been to, as a place (its door, its person, the mailbox)
    nextStop()
    {
        const S = this.game.stops, st = S && S.next(); if(!st) return null
        if(!this.stopPlaces) this.stopPlaces = new Map()
        if(!this.stopPlaces.has(st.id))
        {
            const H = this.game.stage.height, v = new THREE.Vector3(st.site[0], H(st.site[0], st.site[1]), st.site[1])
            this.stopPlaces.set(st.id, { id: 'stop-' + st.id, name: st.name, color: st.color, lift: 4, at: (o = new THREE.Vector3()) => o.copy(v) })
        }
        return this.stopPlaces.get(st.id)
    }

    // inHangar: the start hangar counts as busy for the quest arrow, not for the markers (its door, the jet, the truck, the desk)
    busy(inHangar = true)
    {
        const g = this.game
        return g.reveal.active || (g.mailbox && g.mailbox.isOpen) || g.desk.state !== 'idle' || (g.room && (g.room.state !== 'off' || g.room.busy))
            || !g.hud.$('h-panel').hidden || (g.map && g.map.open) || (g.modes && g.modes.locked) || (inHangar && g.hangar && g.hangar.inside) || (g.portal && (g.portal.busy || g.portal.open))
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

    update()
    {
        const g = this.game, t = g.ticker.elapsed || 0, cam = g.view.camera, me = this.here(), busy = this.busy()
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
        if(edge) { const k = 0.88 / Math.max(Math.abs(x), Math.abs(y), 1e-3); x *= k; y = Math.max(y * k, - 0.66) }   // clear of the E prompt at the bottom
        this.arrow.classList.toggle('edge', edge)
        this.arrow.style.left = ((x + 1) / 2 * 100).toFixed(2) + '%'
        this.arrow.style.top = ((1 - y) / 2 * 100).toFixed(2) + '%'
        this.arrow.style.setProperty('--a', Math.atan2(- y, x) + 'rad')
    }
}
