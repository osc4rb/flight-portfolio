/* TruckCall.js — the truck drives itself to you (owner, 1 Dec: like the jet's call, "it'll drive up to you if there's
   not one marked nearby ... from somewhere outside your viewing range").
   Builds on Summon.js: its T key (and the Truck button beside the Jet button) come here through `summon.press`, wrapped
   at runtime; `summon.show` is the ping (the yellow marker and the edge arrow).
   - On foot, with the truck (or a car) within NEAR metres and in sight: only the ping.
   - The truck within NEAR but out of sight: it drives over from where it stands.
   - Otherwise it is put on the road (Layout's ROAD) 60-150 m away by road, where the camera cannot see it, facing you,
     and drives the road on its own PhysicsVehicle, keeping right: the inputs are set right after Player.updatePrePhysics
     reads the keys (wrapped at runtime). The last metres it leaves the road, pulls up beside you and stops with its
     blinker on toward you; Modes' truck point then shows E to get in.
   - Once it is on its way it keeps coming whatever the camera sees (owner, 3 Dec: "auto track to you and get there to
     you even if it might run into something"). Far from you it follows the road; within 16 m of the stop, or once the
     road no longer brings it closer, it drives straight at you. No progress for 3 s: it backs off for a moment,
     turning, and tries again; on its roof it is set back on its wheels where it lies. Only after five failed tries
     is it moved, and only to a place on the road out of sight. Stuck within 6.5 m of you, it parks where it is.
   - You inside the start hangar: it comes round to the roll-up door, lines up, waits for it to roll up and drives in
     (via()); stuck twice outside, it is set on the apron in line with the door, which the hangar's walls hide.
   - A hard hit on the way, or getting stuck, makes the robot say a line when it pulls up (Walker.react('wreck'),
     site.js world.robot.wreck).
   - Parked, it holds still until you get in (his brake alone lets it creep down a slope).
   - Cancelled when you get into anything, fly, glide or go into a room. Not while flying or in a room.
   The engine is Sound.js's truck loop (Sound.update asks `engine()`); the face line is Walker.react('call').
   Words: site.js world.truck { call, callTitle, calling }. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { ROAD, roadAt, nearestRoad } from './Stage.js'

const NEAR = 25            // m: a vehicle this close is pinged, not fetched
const KEEP = 2             // m right of the centre line on the road
const CRUISE = 8           // engine units (his speed: m per scaled second; the engine runs at 2x): about 16 m/s
const SIDE = 3.2           // m from you to the truck's centre when it pulls up
const STUCK = 3            // s without progress
const BLINK = 0.8          // s on, s off (CarVisual's)
const BACK = 1.3           // s backing off when stuck
const HIT = 16             // collision force (Physics' per-mass force) that counts as a hit while moving: a house at 5 units is 20, rolling on the ground under 5
const HOLD = 4             // the parked brake (Player's foot-mode brake is 1: on a slope the truck creeps off; see hold())
const V = new THREE.Vector3()
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const wrapS = s => ((s % ROAD.len) + ROAD.len) % ROAD.len
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export class TruckCall
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        this.v = g.physicalVehicle
        this.job = null                 // 'drive' (on its way), 'parked' (beside you, blinking)
        this.blink = { t: 0, on: false, side: null, until: 0 }
        this.a = new THREE.Vector2()    // the approach direction, frozen when it leaves the road
        this.meAt = new THREE.Vector3(1e9, 0, 1e9)
        this.stop = new THREE.Vector3()
        this.parkAt = new THREE.Vector3()
        // hits on the way (the chassis' own callback plays the sound; this only counts them)
        const ph = this.v.chassis.physical, onHit = ph.onCollision
        ph.onCollision = (force, position) =>
        {
            if(this.job === 'drive' && force > HIT && (this.v.xzSpeed || 0) > 2 && performance.now() - (this.hitAt || 0) > 700) { this.bumps++; this.hitAt = performance.now() }
            if(onHit) onHit(force, position)
        }
        // T and the button: Summon's press now calls the truck instead of putting it beside you
        if(g.summon) { this.summonPress = g.summon.press.bind(g.summon); g.summon.press = () => this.call() }
        // the autopilot's inputs, after Player has read the keys (it zeroes them and brakes the truck while you walk)
        const P = g.player, pre = P.updatePrePhysics.bind(P)
        P.updatePrePhysics = () => { pre(); if(this.job === 'drive') this.drive(); else if(g.mode === 'foot' && this.job !== 'drive') this.hold() }   // parked by the call or by you: pinned either way
        g.ticker.events.on('tick', () => this.update(), 6.5)          // after CarVisual (6.5): the blinkers
        this.setButton()
    }

    words() { return ((this.game.site || {}).world || {}).truck || {} }

    setButton()
    {
        const W = this.words(), g = this.game, map = document.getElementById('h-map')
        if(!W.call || !map) return
        const b = this.callEl = document.createElement('button')
        b.type = 'button'; b.className = 'h-btn h-mapbtn h-truckbtn'; b.title = W.callTitle || ''
        b.innerHTML = `<kbd>T</kbd>${esc(W.call)}`
        b.addEventListener('click', () => this.call())
        const jet = g.taxi && g.taxi.callEl
        if(jet) jet.after(b); else map.parentNode.appendChild(b)
    }

    // ---------------------------------------------------------------- the call

    blocked()
    {
        const g = this.game
        return g.mode !== 'foot' || (g.modes && g.modes.locked) || (g.room && g.room.state && g.room.state !== 'off') ||
            (g.reveal && g.reveal.active) || (g.portal && g.portal.busy) || (g.glider && g.glider.active)
    }

    // a point the camera can see (with a margin round the screen's edges)
    seen(x, y, z)
    {
        const cam = this.game.view.camera
        V.set(x, y, z).project(cam)
        return V.z < 1 && Math.abs(V.x) < 1.2 && Math.abs(V.y) < 1.2
    }
    seenTruck(x, y, z, tx = 1, tz = 0)
    {
        return this.seen(x, y + 1, z) || this.seen(x + tx * 3, y + 1, z + tz * 3) || this.seen(x - tx * 3, y + 1, z - tz * 3) || this.seen(x, y + 3, z)
    }

    // landed: true after a glider landing (Glider.land), where the truck is called without the ping or the robot's call line
    call(landed = false)
    {
        const g = this.game, W = this.words(), v = this.v
        if(this.blocked()) return
        const me = g.walker.position
        const dT = Math.hypot(v.position.x - me.x, v.position.z - me.z)
        if(this.job === 'drive')
        {
            if(!landed) g.summon && g.summon.show({ position: v.position }, dT)
            return
        }
        // a vehicle already close: in sight, it is pinged; the truck out of sight drives over from where it stands
        let best = null, bd = Infinity
        for(const o of g.summon ? g.summon.vehicles() : [ { position: v.position, truck: true } ])
        {
            const d = Math.hypot(o.position.x - me.x, o.position.z - me.z)
            if(d < bd) { bd = d; best = o }
        }
        if(best && bd < NEAR && (!best.truck || this.seenTruck(best.position.x, best.position.y, best.position.z) || bd < 8))
        {
            if(!landed) g.summon && g.summon.show(best, bd)
            return
        }
        if(dT < NEAR && !v.upsideDown.active) this.start('in')
        else
        {
            const spot = this.pick(nearestRoad(me.x, me.z).s, [ 70, 90, 110, 130, 60, 150 ])
            if(!spot) { if(this.summonPress) this.summonPress(); return }
            this.place(spot)
            this.start('road')
        }
        if(W.calling) g.hud.toast(W.calling)
        if(landed) return
        g.walker && g.walker.react('call')
        g.sound && g.sound.pop && g.sound.pop(true)
    }

    // a place on the road `d` metres before you (either way round), out of the camera's sight: { x, y, z, yaw, dir }
    pick(sMe, list, dirs = [ 1, - 1 ])
    {
        const g = this.game, me = g.walker.position
        for(const d of list)
            for(const dir of dirs)
            {
                const c = roadAt(sMe - dir * d), tx = c.tx * dir, tz = c.tz * dir
                const x = c.x - tz * KEEP, z = c.z + tx * KEEP, y = g.stage.height(x, z)
                if(Math.hypot(x - me.x, z - me.z) < 35) continue                     // the road doubles back close by
                if(this.seenTruck(x, y, z, tx, tz)) continue
                return { x, y, z, yaw: Math.atan2(- tz, tx), dir }
            }
        return null
    }

    place(spot)
    {
        this.v.moveTo(new THREE.Vector3(spot.x, spot.y + 1.4, spot.z), spot.yaw)
        this.dir = spot.dir
    }

    start(phase)
    {
        this.job = 'drive'
        this.phase = phase
        this.best = Infinity; this.stuckT = 0; this.tries = 0; this.overT = 0
        this.bumps = 0; this.backT = 0
        this.meAt.set(1e9, 0, 1e9)
        if(this.dir == null || phase === 'in') this.dir = 1
        if(phase === 'in') this.freeze(this.game.walker.position)
        this.blink.until = 0
    }

    cancel()
    {
        this.job = null
        this.blink.until = 0
    }

    // ---------------------------------------------------------------- the autopilot

    // where it stops: beside you on the side it comes from, its centre a little past you
    freeze(me)
    {
        const g = this.game, p = this.v.position
        let ax = me.x - p.x, az = me.z - p.z, l = Math.hypot(ax, az) || 1
        ax /= l; az /= l
        this.a.set(ax, az)
        this.meAt.copy(me)
        const free = (x, z) => !g.summon || g.summon.free(x, z) !== null
        // level ground first: a parked truck creeps down a slope (its brake is his)
        const st = g.stage, level = (x, z) => { const h = st.height(x, z); return [ [ 2, 0 ], [ - 2, 0 ], [ 0, 2 ], [ 0, - 2 ] ].every(([ dx, dz ]) => Math.abs(st.height(x + dx, z + dz) - h) < 0.2) }
        // the side of the approach the truck is already on (right of it: (-az, ax))
        const side = ((p.x - me.x) * - az + (p.z - me.z) * ax) >= 0 ? 1 : - 1
        const spots = [ side, - side ].map(k => [ me.x - az * SIDE * k + ax * 0.8, me.z + ax * SIDE * k + az * 0.8 ]).filter(([ x, z ]) => free(x, z))
        const at = spots.find(([ x, z ]) => level(x, z)) || spots[0]
        if(at) { this.stop.set(at[0], 0, at[1]); return }
        this.stop.set(me.x - ax * 3.6, 0, me.z - az * 3.6)                        // nowhere beside you: it stops short
    }

    drive()
    {
        const g = this.game, v = this.v, P = g.player, dt = Math.min(0.1, g.ticker.delta || 0.016)
        if(this.blocked()) { this.cancel(); return }
        const me = g.walker.position, p = v.position, F = v.forward
        const yaw = Math.atan2(- F.z, F.x), sp = v.xzSpeed || 0
        const sMe = nearestRoad(me.x, me.z)
        const nr = nearestRoad(p.x, p.z)
        let left = wrapS((sMe.s - nr.s) * this.dir)
        if(left > ROAD.len / 2 + 40) { this.dir = - this.dir; left = ROAD.len - left }           // you went round the other way
        if(Math.hypot(me.x - this.meAt.x, me.z - this.meAt.z) > 4) this.freeze(me)
        const S = this.stop, dStop = Math.hypot(S.x - p.x, S.z - p.z), dMe = Math.hypot(me.x - p.x, me.z - p.z)
        if(this.phase === 'road' && (left < 10 || dStop < 16)) { this.phase = 'in'; this.freeze(me) }
        else if(this.phase === 'in' && dStop > 45 && left > 25 && nr.d < 20) this.phase = 'road'          // you walked off along the road

        // where to steer, and how fast (by way of the start hangar's roll-up door when you are inside it)
        const w = this.phase === 'in' ? this.via(p, me) : null
        const wKey = w ? w.k : ''
        if(wKey !== this.wKey) { this.wKey = wKey; this.best = Infinity; this.stuckT = 0 }
        let tx, tz, want = CRUISE
        if(this.phase === 'road')
        {
            const look = clamp(5 + sp * 0.9, 6, 16), c = roadAt(nr.s + this.dir * look), c2 = roadAt(nr.s + this.dir * (look + 18))
            const ux = c.tx * this.dir, uz = c.tz * this.dir
            tx = c.x - uz * KEEP; tz = c.z + ux * KEEP
            const bend = Math.abs(wrap(Math.atan2(c2.tz, c2.tx) - Math.atan2(c.tz, c.tx)))   // the road's turn ahead
            want = CRUISE * clamp(1 - bend * 1.6, 0.45, 1)
            want = Math.min(want, 2 + Math.max(0, left + dStop * 0.5 - 6) * 0.3)
        }
        else if(w)
        {
            tx = w.x; tz = w.z
            want = w.wait ? 0 : w.k === 'door' ? 2.2 : Math.min(4, 1.2 + Math.hypot(w.x - p.x, w.z - p.z) * 0.3)
        }
        else
        {
            tx = S.x; tz = S.z
            want = Math.min(dStop > 25 ? 7 : 5.5, Math.max(0, dStop - 0.8) * 0.4 + (dStop > 1.5 ? 0.7 : 0.3))
        }
        const err = wrap(Math.atan2(- (tz - p.z), tx - p.x) - yaw)
        if(this.phase === 'in' && Math.abs(err) > 1.4) want = Math.min(want, 2)              // turning round: slowly
        P.steering = clamp(err * 2.2, - 1, 1)
        P.braking = sp > want + 0.8 ? clamp((sp - want) / 3, 0.2, 1) : 0
        P.accelerating = sp < want ? clamp((want - sp) * 0.6 + 0.35, 0, 1) : 0
        P.boosting = want > 5.5 && sp < want ? clamp((want - 5) / 30, 0, 0.12) : 0

        // there: beside you (or as close as it got), stopped
        if((dStop < 1.2 || dMe < SIDE + 0.4) && sp < 1.2)
        {
            P.accelerating = 0; P.braking = 1; P.steering = 0; P.boosting = 0
            if(sp < 0.5) this.park()
            return
        }

        // backing off after getting stuck, turning so the nose swings toward where it is going
        if(this.backT > 0)
        {
            this.backT -= dt
            P.accelerating = - 0.85; P.braking = 0; P.boosting = 0; P.steering = this.backSteer
            if(this.backT <= 0) { this.best = Infinity; this.stuckT = 0 }
            return
        }

        // no progress for 3 s: back off and try again; on its roof: back on its wheels where it lies
        const rem = (this.phase === 'road' ? left : 0) + (!w ? dStop : w.k === 'door' || w.k === 'line' ? this.toDoor(p) : Math.hypot(w.x - p.x, w.z - p.z))
        if(rem < this.best - 1) { this.best = rem; this.stuckT = 0 }
        else this.stuckT += dt
        this.overT = v.upsideDown && v.upsideDown.active ? this.overT + dt : 0
        if(this.overT > 1.5)
        {
            this.overT = 0; this.bumps++
            v.moveTo(V.set(p.x, g.stage.height(p.x, p.z) + 1.6, p.z), yaw)
            g.juice && g.juice.dust(V.set(p.x, p.y, p.z), 10, { size: 0.6, spread: 1.4 })
            return
        }
        if(this.stuckT > STUCK)
        {
            if(dMe < 6.5 && !w) { this.stuckT = STUCK - 0.3; P.accelerating = 0; P.braking = 1; if(sp < 0.5) this.park(); return }   // as close as it gets
            this.stuck(err, sMe.s, rem)
        }
    }

    // you inside the start hangar, the truck outside: round its walls to the roll-up door in the near wall (+z), lined
    // up with it, then through once it is up (it rolls up as the truck comes to it: Hangar.updateTruckDoor). Hangar-local metres.
    via(p, me)
    {
        const h = this.game.hangar
        if(!h || !h.local || !h.where(me).inside) return null
        const l = h.local(p), o = h.origin
        if(l.x > - 11.5 && l.x < 11.5 && l.z > - 12.5 && l.z < 11.5) return null            // in already
        const at = (x, z, k) => ({ x: o.x + x, z: o.z + z, k, wait: k === 'door' && (h.roll || 0) < 0.65 && l.z < 14.8 })   // the door senses the truck from 15.1 m
        if(l.z > 11.5)
        {
            // the near side: onto the door's line from well out (the farther off it, the farther out it joins), then in
            const dx = Math.abs(l.x + 2)
            if(this.wKey === 'door' ? dx < 2.5 : dx < 0.8 || (dx < 2 && l.z < 18)) return at(- 2, Math.max(4, l.z - 6), 'door')
            return at(- 2, Math.min(32, l.z - 6 + 1.8 * dx), 'line')
        }
        const sx = l.x < - 2 ? - 16 : 16
        if(Math.abs(l.x) > 12.5) return at(sx, 18, 'side')                                // beside it: to the near corner
        return at(sx, - 16, 'back')                                                       // behind it: to the far corner
    }

    // along the approach to the roll-up door: how far off its line plus how far out
    toDoor(p) { const l = this.game.hangar.local(p); return Math.abs(l.x + 2) * 1.5 + l.z }

    stuck(err, sMe, rem)
    {
        this.stuckT = 0; this.bumps++
        this.tries++
        if(this.phase === 'road' && this.tries >= 2) this.phase = 'in'           // the road is not getting it there: straight at you
        // you inside the start hangar: its walls hide the outside, so the truck is set on the apron, lined up with the door
        if(this.wKey && this.tries >= 2)
        {
            const o = this.game.hangar.origin, x = o.x - 2, z = o.z + 19
            this.v.moveTo(V.set(x, this.game.stage.height(x, z) + 1.4, z), Math.PI / 2)
            this.tries = 0; this.best = Infinity
            return
        }
        if(this.tries >= 5 && this.unstick(sMe, rem)) return
        this.backT = BACK
        this.backSteer = Math.abs(err) > 0.25 ? - Math.sign(err) : (this.tries % 2 ? 1 : - 1)
    }

    // the last resort: a place on the road closer to you that the camera cannot see (never a jump in plain sight)
    unstick(sMe, left)
    {
        const list = [ left * 0.6, left * 0.45, 45, 35 ].filter(d => d >= 30 && d < left + 1)
        const spot = list.length ? this.pick(sMe, list, [ this.dir, - this.dir ]) : null
        if(!spot) return false
        this.place(spot); this.phase = 'road'; this.tries = 0; this.best = Infinity
        return true
    }

    // parked: a harder brake, and pinned where it stopped so it does not slide down a slope (a real knock, faster than 1,
    // still moves it, and it is pinned again where it comes to rest)
    hold()
    {
        const v = this.v, b = v.chassis.physical.body
        this.game.player.braking = HOLD
        const t = b.translation(), A = this.parkAt
        if((v.xzSpeed || 0) > (this.job ? 1 : 0.4) || (v.upsideDown && v.upsideDown.active) || Math.hypot(t.x - A.x, t.z - A.z) > 0.6) { A.set(t.x, t.y, t.z); return }
        const l = b.linvel()
        b.setTranslation({ x: A.x, y: Math.min(t.y, A.y + 0.05), z: A.z }, false)
        b.setLinvel({ x: 0, y: Math.min(0, l.y), z: 0 }, false)
    }

    park()
    {
        const g = this.game, v = this.v, me = g.walker.position, F = v.forward
        this.job = 'parked'
        const t = v.chassis.physical.body.translation(); this.parkAt.set(t.x, t.y, t.z)
        // the blinker on your side: right of the truck is (-F.z, F.x)
        this.blink.side = ((me.x - v.position.x) * - F.z + (me.z - v.position.z) * F.x) >= 0 ? 'right' : 'left'
        this.blink.until = performance.now() + 9000; this.blink.t = 0; this.blink.on = true
        g.modes && g.modes.refreshPrompt()
        if(this.bumps) g.walker && g.walker.react('wreck')                         // it hit things or got stuck on the way
    }

    // ---------------------------------------------------------------- the engine, the blinkers, the button

    // Sound.update: the truck's engine while it comes, by its distance from the camera's focus
    engine(focus)
    {
        if(!this.job || !focus) return null
        const g = this.game, P = g.player, d = this.v.position.distanceTo(focus)
        const k = Math.pow(clamp(1 - (d - 8) / 110, 0, 1), 1.5)
        if(this.job === 'parked') return performance.now() < this.blink.until ? { vol: 0.05 * k, rate: 0.6 } : null
        const acc = Math.abs(P.accelerating || 0) * 0.5
        return { vol: k * Math.max(0.05, acc * 0.8), rate: 0.6 + acc + Math.min(0.3, (this.v.xzSpeed || 0) * 0.03) }
    }

    update()
    {
        const g = this.game, dt = Math.min(0.1, g.ticker.delta || 0.016), parts = g.carVisual && g.carVisual.parts
        if(this.job === 'parked' && g.mode !== 'foot') this.cancel()
        if(this.job && parts && g.mode === 'foot' && (this.job === 'drive' || performance.now() < this.blink.until))
        {
            const B = this.blink
            if(this.job === 'drive') { const s = g.player.steering; B.side = Math.abs(s) > 0.3 ? (s > 0 ? 'left' : 'right') : null }
            if((B.t += dt) >= BLINK) { B.t = 0; B.on = !B.on }
            if(parts.blinkerLeft) parts.blinkerLeft.visible = B.on && B.side === 'left'
            if(parts.blinkerRight) parts.blinkerRight.visible = B.on && B.side === 'right'
            this.lit = true
        }
        else if(this.lit && parts)
        {
            this.lit = false
            if(g.mode !== 'drive') { if(parts.blinkerLeft) parts.blinkerLeft.visible = false; if(parts.blinkerRight) parts.blinkerRight.visible = false }
        }
        if(this.callEl)
        {
            const show = g.mode === 'foot' && !(g.room && g.room.state && g.room.state !== 'off') && !(g.reveal && g.reveal.active)
            if(show !== this.shown) { this.shown = show; this.callEl.style.display = show ? '' : 'none' }
        }
    }
}
