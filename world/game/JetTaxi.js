/* JetTaxi.js — the jet as a taxi (owner, 1 Dec):
   - L while flying near a place (Places.js list): the jet flies itself to a clear flat spot beside it and comes
     straight down on its gear, you step out facing the place, and the empty jet lifts off, flies back, sets down in
     front of the start hangar and backs in.
   - J (or the Jet button) on foot or in the truck: the jet rolls out of the start hangar, takes off down the runway,
     comes to you, hovers and pays out a rope. E grabs it and you hang under the jet while you fly it as usual; E lets
     go (the glider opens when you are high), C climbs in, L near a place lowers you beside it.
   While this flies the jet, Jet.update leaves its own flight model alone (jet.auto). Words: site.js world.jet. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { HANGAR } from './Stage.js'

const UP = new THREE.Vector3(0, 1, 0)
const ROPE = 12            // m of rope under the belly
const BELLY = 1.45         // m: the rope's anchor over the jet's wheels
const HAND = 1.2           // m from the hands to the feet (Glider's FEET)
const REACH = 1.5          // m: the handle waits this far over the ground
const CRUISE = 46          // m/s on the way
const HOVER = 16           // m over a landing spot before it comes straight down
const SEE = 95             // m: a place this close shows the L prompt
const WAIT = 45            // s the rope waits for you before the jet goes home
const PARK = { x: HANGAR.x - 1, z: HANGAR.z - 3 }      // Jet.park()
const HOME = { x: HANGAR.x + 19, z: HANGAR.z - 3 }     // it sets down here on the runway, then backs into the hangar
const SKIP = new Set([ 'jet', 'truck', 'blimp' ])
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export class JetTaxi
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        this.jet = g.jet
        this.steps = []
        this.vh = new THREE.Vector2()          // the jet's horizontal velocity while this flies it (x, z)
        this.vy = 0
        this.cruising = true                   // flying on its heading (true) or sliding in a hover (false)
        this.rope = { len: 0, want: 0, hand: new THREE.Vector3(), v: new THREE.Vector3(), anchor: new THREE.Vector3(), prev: new THREE.Vector3() }
        this.carrying = false
        this.feet = new THREE.Vector3()
        this.T = new THREE.Vector3(); this.tmp = new THREE.Vector3(); this.tmp2 = new THREE.Vector3()
        this.qa = new THREE.Quaternion(); this.qb = new THREE.Quaternion()
        this.tick = 0
        this.drive = (dt) => this.step(dt)
        this.setRope()
        this.setDom()
        this.jet.onCrash = () => this.reset()
        addEventListener('keydown', (e) => this.key(e))
        g.ticker.events.on('tick', () => this.update(), 2.7)          // after the jet (2.6) has moved
    }

    words() { return ((this.game.site || {}).world || {}).jet || {} }

    setRope()
    {
        const mat = new THREE.MeshLambertMaterial({ color: '#e8b04a' })
        this.cord = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 6).translate(0, 0.5, 0), mat)
        this.handle = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 16), mat)
        this.cord.castShadow = true; this.cord.frustumCulled = false
        this.ropeGroup = new THREE.Group()
        this.ropeGroup.add(this.cord, this.handle)
        this.ropeGroup.visible = false
        this.game.scene.add(this.ropeGroup)
        this.game.look && this.game.look.convert && this.game.look.convert(this.ropeGroup)
    }

    setDom()
    {
        const css = document.createElement('style')
        css.textContent = `.jt-keys{position:absolute;left:50%;bottom:84px;transform:translateX(-50%);display:flex;gap:8px}
.jt-keys[hidden]{display:none}
.jt-keys .h-prompt{position:static;transform:none;height:40px;font-size:14px}
.jt-keys .h-prompt:hover{transform:scale(1.05)}
.jt-keys .h-prompt:active{transform:scale(.95)}
@media (max-width:560px){.jt-keys{bottom:166px}}`
        document.head.appendChild(css)
        const hud = document.getElementById('hud') || document.body
        this.keysEl = document.createElement('div')
        this.keysEl.className = 'jt-keys'; this.keysEl.hidden = true
        this.keysEl.addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if(b) this.press(b.dataset.k) })
        hud.appendChild(this.keysEl)
        this.keysSig = ''
        // the call button, beside the map's
        const W = this.words(), map = document.getElementById('h-map')
        if(W.call && map)
        {
            const b = this.callEl = document.createElement('button')
            b.type = 'button'; b.className = 'h-btn h-mapbtn'; b.title = W.callTitle || ''
            b.innerHTML = `<kbd>J</kbd>${esc(W.call)}`
            b.addEventListener('click', () => this.call())
            map.parentNode.insertBefore(b, map)
        }
    }

    key(e)
    {
        if(e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
        const t = e.target && e.target.tagName
        if(t === 'INPUT' || t === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return
        if(e.code === 'KeyJ') this.call()
        else if(e.code === 'KeyL') this.press('L')
        else if(e.code === 'KeyC') this.press('C')
    }

    press(k)
    {
        const g = this.game, j = this.jet
        if(g.modes && g.modes.locked) return
        if(k === 'L')
        {
            if(j.auto && this.job === 'land' && j.state.pilot && !j.state.ground) { this.cancel(); return }
            if(this.near && g.mode === 'fly' && j.state.pilot && !j.auto) this.landAt(this.near)
        }
        if(k === 'C' && this.carrying && this.climbT == null) this.climbIn()
    }

    // ---------------------------------------------------------------- jobs

    run(list, job)
    {
        this.steps = list
        this.job = job
        this.dropped = false
        this.jet.auto = list.length ? this.drive : null
    }

    // you got in while it stood on the ground: not during a landing beside a place until you are out
    canBoard() { return this.job !== 'land' || this.dropped }

    // one step a frame: a step returns true when it is done (a step may also start a new job)
    step(dt)
    {
        const list = this.steps
        if(!list.length) { this.jet.auto = null; return }
        if(list[0](dt) && list === this.steps) list.shift()
        if(!this.steps.length) { this.jet.auto = null; this.job = null }
    }

    // its flight so far, as this flies it
    take()
    {
        const s = this.jet.state, h = s.v * Math.cos(s.pitch)
        this.vh.set(Math.cos(s.yaw) * h, - Math.sin(s.yaw) * h)
        this.vy = s.ground ? 0 : Math.sin(s.pitch) * s.v
        this.cruising = h > 15
    }

    reset()
    {
        const wasCarrying = this.carrying
        this.steps = []; this.job = null; this.jet.auto = null
        this.carrying = false; this.jet.carry = null; this.climbT = null; this.hoverAt = null
        this.rope.len = 0; this.rope.want = 0; this.ropeGroup.visible = false
        if(wasCarrying) this.game.walker.group.quaternion.identity()
    }

    isHome()
    {
        const j = this.jet, p = j.position
        return j.state.ground && !j.auto && Math.abs(p.x - PARK.x) < 2 && Math.abs(p.z - PARK.z) < 2
    }

    // J: the jet comes from the runway and drops a rope
    call()
    {
        const g = this.game, j = this.jet, W = this.words()
        if(!(g.mode === 'foot' || g.mode === 'drive') || (g.modes && g.modes.locked)) return
        if((g.room && g.room.state && g.room.state !== 'off') || (g.reveal && g.reveal.active) || (g.portal && g.portal.busy)) return
        if(j.state.pilot || this.carrying) return
        if(this.job === 'call') { if(W.calling) g.hud.toast(W.calling); return }
        const me = g.modes.activePosition()
        const d = Math.hypot(j.position.x - me.x, j.position.z - me.z)
        // it is right there on the ground: show it instead
        if(j.state.ground && !j.auto && (d < 40 || (g.hangar && g.hangar.where(me).inside)))
        {
            g.summon && g.summon.show({ position: j.position }, d)
            if(W.near) g.hud.toast(W.near)
            return
        }
        const steps = []
        if(!j.auto && !this.isHome())
        {
            // left somewhere else: it is put back in the hangar while nobody watches, so it always comes from the runway
            const f = g.view.focusPoint.position
            if(j.position.distanceTo(f) > 80) j.park()
        }
        if(this.isHome()) { this.vh.set(0, 0); this.vy = 0; steps.push(this.roll(), this.climb()) }
        else if(j.state.ground) { this.vh.set(0, 0); this.vy = 0; steps.push(this.ascend(14)) }
        this.hoverAt = null
        steps.push(this.goTo((o) => this.ropePoint(o), null, 3), this.hold())
        this.run(steps, 'call')
        g.sound && g.sound.call && g.sound.call()
        g.walker && g.walker.react('call')
        if(W.calling) g.hud.toast(W.calling)
    }

    // L: down beside a place (with you in the cockpit), or you lowered beside it on the rope
    landAt(place)
    {
        const g = this.game, j = this.jet, P = place.at(new THREE.Vector3())
        this.take()
        if(this.carrying)
        {
            const R = place.spot ? place.spot() : null
            if(!R) return
            const gy = g.stage.height(R.x, R.z), face = Math.atan2(- (P.z - R.z), P.x - R.x)
            this.run([
                this.goTo((o) => o.set(R.x, gy + HAND + ROPE - BELLY + 5, R.z), null, 2),
                this.descend(() => R, null, () => this.feet.y - Math.max(g.stage.height(this.feet.x, this.feet.z), j.sea())),
                this.once(() => this.letGo(true, face)),
            ], 'lower')
            return
        }
        const spot = this.findSpot(P)
        if(!spot) { const w = this.words().noRoom; if(w) g.hud.toast(w); return }
        this.run([
            this.goTo((o) => o.set(spot.x, spot.y + HOVER, spot.z), spot.yaw, 1.5),
            this.descend(() => spot, spot.yaw, () => j.position.y - spot.y),
            this.pause(0.5),
            this.once(() => this.dropOff(spot, P)),
            this.pause(1.4),
            this.ascend(16),
            ...this.homeSteps(),
        ], 'land')
        g.sound && g.sound.gear(true)
    }

    // L again during the approach: the controls come back
    cancel()
    {
        const s = this.jet.state
        this.run([], null)
        Object.assign(s, { v: Math.max(24, this.vh.length()), pitch: Math.max(0.05, s.pitch), bank: 0, thr: 0.6 })
    }

    homeSteps()
    {
        const j = this.jet, gy = () => j.groundAt(HOME.x, HOME.z)
        return [
            this.goTo((o) => o.set(HOME.x, gy() + HOVER, HOME.z), 0, 1.5),
            this.descend(() => this.tmp2.set(HOME.x, gy(), HOME.z), 0, () => j.position.y - gy()),
            this.back(),
        ]
    }

    goHome()
    {
        this.rope.want = 0
        this.run([ ...(this.jet.state.ground ? [ this.ascend(14) ] : []), ...this.homeSteps() ], 'home')
    }

    // ---------------------------------------------------------------- steps

    once(fn) { return () => { fn(); return true } }

    pause(sec)
    {
        let t = 0
        return (dt) =>
        {
            const j = this.jet
            if(!j.state.ground) this.move(dt, this.T.copy(j.position), null)
            return (t += dt) >= sec
        }
    }

    // out of the start hangar along the runway
    roll()
    {
        return (dt) =>
        {
            const j = this.jet, s = j.state, p = j.position
            s.ground = true; s.yaw = 0; s.pitch = 0; s.bank = 0; j.gearDown = true
            const sp = Math.min(30, this.vh.x + 8 * dt); this.vh.set(sp, 0)
            s.v = sp; s.thr = 0.9
            p.x += sp * dt; p.z += (PARK.z - p.z) * Math.min(1, dt * 4); p.y = j.groundAt(p.x, p.z)
            if(p.x < HANGAR.x + 13) return false               // the hangar's open front
            s.ground = false; this.vy = 1; this.cruising = true
            return true
        }
    }

    // a steep climb over the name on the runway
    climb()
    {
        return (dt) =>
        {
            const j = this.jet, s = j.state, p = j.position
            j.gearDown = false; s.yaw = 0; s.bank = 0
            const sp = Math.min(34, this.vh.x + 9 * dt); this.vh.set(sp, 0)
            this.vy += (13 - this.vy) * Math.min(1, dt * 4)
            p.x += sp * dt; p.y += this.vy * dt
            s.pitch += (0.42 - s.pitch) * Math.min(1, dt * 4); s.v = sp; s.thr = 1
            return p.y - j.groundAt(p.x, p.z) > 18
        }
    }

    // fly to a point (a function filling a vector) and stop in a hover there, turned to `yaw` when given
    goTo(point, yaw, near = 1.5)
    {
        return (dt) =>
        {
            const j = this.jet, T = point(this.T), dh = this.move(dt, T, yaw)
            j.gearDown = !this.cruising && this.vh.length() < 12
            if(this.job === 'call' && !this.cruising && dh < 30) this.rope.want = ROPE
            if(this.cruising || dh > near || Math.abs(T.y - j.position.y) > 1.5 || this.vh.length() > 1.5) return false
            return yaw == null || Math.abs(wrap(yaw - j.state.yaw)) < 0.06
        }
    }

    // straight down over a spot until `gap()` (what is left to go) reaches 0
    descend(spot, yaw, gap)
    {
        let puff = 0
        return (dt) =>
        {
            const j = this.jet, s = j.state, p = j.position, S = spot()
            this.move(dt, this.T.set(S.x, p.y, S.z), yaw, true)
            const left = gap()
            const want = - clamp(left * 0.7, 1.8, 6)
            this.vy += clamp(want - this.vy, - 5 * dt, 5 * dt)
            p.y += this.vy * dt
            j.gearDown = true
            this.downwash(dt, (puff -= dt) < 0 && (puff = 0.25))
            if(left > 0.02) return false
            if(this.job === 'lower') return true
            // touchdown
            p.y = j.groundAt(p.x, p.z); this.vy = 0; this.vh.set(0, 0)
            Object.assign(s, { ground: true, v: 0, pitch: 0, bank: 0, thr: 0 })
            const g = this.game, at = p.clone()
            g.juice.ring(at, 16, '#d9cba4', 6); g.juice.dust(at, 12, { color: '#d9cba4', spread: 3, up: 2, size: 1.1, life: 1 })
            if(s.pilot) { g.juice.shake(0.2); g.sound.land(0.4) }
            else g.sound.play && g.sound.play('land-2', { volume: 0.35, rate: 0.85, at, fade: 140 })
            return true
        }
    }

    // straight up off the ground or out of a hover, `h` metres
    ascend(h)
    {
        return (dt) =>
        {
            const j = this.jet, s = j.state, p = j.position
            s.ground = false
            this.vh.multiplyScalar(Math.max(0, 1 - dt * 2))
            this.vy += (7 - this.vy) * Math.min(1, dt * 2)
            p.x += this.vh.x * dt; p.z += this.vh.y * dt; p.y += this.vy * dt
            s.pitch += (0.06 - s.pitch) * Math.min(1, dt * 3); s.bank *= 0.9; s.v = this.vh.length(); s.thr = 0.8
            const agl = p.y - Math.max(j.groundAt(p.x, p.z), j.sea())
            j.gearDown = agl < 4
            this.downwash(dt, Math.random() < dt * 3)
            if(agl < h) return false
            this.cruising = false
            return true
        }
    }

    // back into the start hangar from the runway, then parked
    back()
    {
        return (dt) =>
        {
            const j = this.jet, s = j.state, p = j.position
            s.ground = true; j.gearDown = true
            s.yaw += wrap(0 - s.yaw) * Math.min(1, dt * 3)
            p.x -= 3.2 * dt; p.z += (PARK.z - p.z) * Math.min(1, dt * 3); p.y = j.groundAt(p.x, p.z)
            s.v = 3.2; s.thr = 0.15
            if(p.x > PARK.x) return false
            j.park()
            return true
        }
    }

    // the rope waits over you; it follows you if you walk or drive off, and gives up after WAIT seconds
    hold()
    {
        let t = 0
        return (dt) =>
        {
            const j = this.jet
            this.move(dt, this.ropePoint(this.T), null)
            j.gearDown = true
            this.rope.want = ROPE
            if(Math.random() < dt * 2.5) this.downwash(dt, true)
            if((t += dt) > WAIT) this.goHome()
            return false
        }
    }

    // after you grab the rope: up and away, then the controls are yours
    lift()
    {
        let t = 0
        return (dt) =>
        {
            const j = this.jet, s = j.state, p = j.position
            t += dt
            const sp = Math.min(24, this.vh.length() + 11 * dt)              // 24 m/s by the hand-over, so there is no jerk
            const head = Math.atan2(- this.vh.y, this.vh.x), yaw = this.vh.length() > 3 ? head : s.yaw
            s.yaw += wrap(yaw - s.yaw) * Math.min(1, dt * 2)
            this.vh.set(Math.cos(s.yaw) * sp, - Math.sin(s.yaw) * sp)
            this.vy += (6 - this.vy) * Math.min(1, dt * 2)
            p.x += this.vh.x * dt; p.z += this.vh.y * dt; p.y += this.vy * dt
            s.pitch += (0.15 - s.pitch) * Math.min(1, dt * 2); s.bank *= 0.9; s.v = sp; s.thr = 0.7
            j.gearDown = false
            return t > 2.2
        }
    }

    handOver()
    {
        return () =>
        {
            const s = this.jet.state
            Object.assign(s, { ground: false, v: Math.max(24, this.vh.length()), pitch: 0.12, bank: 0, thr: 0.6 })
            this.jet.gearDown = false
            return true
        }
    }

    // ---------------------------------------------------------------- the flight

    // a safe height on the way: over the ground ahead and clear of the course's rock
    cruiseHeight()
    {
        const g = this.game, j = this.jet, p = j.position, l = this.vh.length() || 1
        const fx = this.vh.x / l, fz = this.vh.y / l
        let top = j.groundAt(p.x, p.z)
        for(const d of [ 30, 60, 90 ]) top = Math.max(top, g.stage.height(p.x + fx * d, p.z + fz * d))
        let y = top + 26
        if(g.course && g.course.distance)
            for(let k = 0; k < 4; k++)
            {
                let close = false
                for(const d of [ 0, 40, 80 ]) if(g.course.distance(this.tmp.set(p.x + fx * d, y, p.z + fz * d)) < 14) close = true
                if(!close) break
                y += 25
            }
        return Math.min(y, 170)
    }

    // the kinematic flight: on a heading while fast (turning with a bank), a hover slide when slow and close; returns
    // the horizontal distance left. `flat`: leave the height alone (descend does it)
    move(dt, T, yawWant, flat = false)
    {
        const j = this.jet, s = j.state, p = j.position
        const dx = T.x - p.x, dz = T.z - p.z, dh = Math.hypot(dx, dz)
        let sp = this.vh.length(), brake = 0
        if(this.cruising)
        {
            const err = wrap(Math.atan2(- dz, dx) - s.yaw)
            const rate = clamp(err * 1.5, - 0.95, 0.95)
            s.yaw += rate * dt
            let want = Math.min(CRUISE, Math.sqrt(2 * 8 * Math.max(0, dh - 4)))
            if(Math.abs(err) > 0.6) want = dh > 60 ? Math.max(want, 20) : 0     // far and turning: keep flying speed; close: stop and hover
            const was = sp
            sp += clamp(want - sp, - 12 * dt, 9 * dt)                               // the nozzles brake hard
            brake = Math.max(0, (was - sp) / Math.max(dt, 1e-4) / 12)
            this.vh.set(Math.cos(s.yaw), - Math.sin(s.yaw)).multiplyScalar(sp)
            s.bank += (clamp(- rate * sp / 14, - 0.9, 0.9) - s.bank) * Math.min(1, dt * 3)
            if(sp < 15 && dh < 60) this.cruising = false
        }
        else
        {
            const want = Math.min(16, Math.sqrt(2 * 4 * Math.max(0, dh - 0.2)))
            const wx = dh > 1e-3 ? dx / dh * want : 0, wz = dh > 1e-3 ? dz / dh * want : 0
            const ex = wx - this.vh.x, ez = wz - this.vh.y, el = Math.hypot(ex, ez), m = el > 1e-6 ? Math.min(1, 8 * dt / el) : 0
            this.vh.x += ex * m; this.vh.y += ez * m
            sp = this.vh.length()
            const head = yawWant != null ? yawWant : dh > 8 ? Math.atan2(- dz, dx) : s.yaw
            s.yaw += clamp(wrap(head - s.yaw) * 1.5, - 0.8, 0.8) * dt
            const lateral = this.vh.x * Math.sin(s.yaw) + this.vh.y * Math.cos(s.yaw)     // along the right wing
            s.bank += (clamp(lateral * 0.03, - 0.2, 0.2) - s.bank) * Math.min(1, dt * 3)
            brake = clamp(- (this.vh.x * Math.cos(s.yaw) - this.vh.y * Math.sin(s.yaw)) * 0.02, 0, 0.15)
            if(dh > 80) this.cruising = true
        }
        if(!flat)
        {
            let y = T.y
            if(dh > 70) y = Math.max(y, this.cruiseHeight())
            y = Math.max(y, j.groundAt(p.x, p.z) + 8, j.sea() + 8)
            const vyWant = clamp((y - p.y) * 0.8, - 6, 9)
            this.vy += clamp(vyWant - this.vy, - 6 * dt, 6 * dt)
            p.y += this.vy * dt
        }
        p.x += this.vh.x * dt; p.z += this.vh.y * dt
        const pitch = Math.atan2(this.vy, Math.max(sp, 10)) * 0.7 + (this.cruising ? 0 : 0.06) + brake * 0.2
        s.pitch += (clamp(pitch, - 0.4, 0.45) - s.pitch) * Math.min(1, dt * 3)
        s.v = sp; s.thr = this.cruising ? 0.55 : 0.35
        return dh
    }

    // dust (or spray) blown out from under a low jet
    downwash(dt, now)
    {
        if(!now) return
        const g = this.game, j = this.jet, p = j.position, gy = g.stage.height(p.x, p.z), sea = j.sea(), floor = Math.max(gy, sea)
        if(p.y - floor > 16) return
        const wet = gy < sea
        g.juice.dust(this.tmp.set(p.x, floor, p.z), 2, { color: wet ? '#e6f4fb' : '#e9dfc6', spread: 4, up: 0.8, size: 0.45, life: 0.6 })
    }

    // where the jet hovers so its rope hangs 1.5 m from you, on the side it came from
    ropePoint(o)
    {
        const g = this.game, j = this.jet, me = g.modes.activePosition()
        if(this.cruising || !this.hoverAt || Math.hypot(me.x - this.hoverAt.x, me.z - this.hoverAt.z) > 9)
        {
            const dx = j.position.x - me.x, dz = j.position.z - me.z, l = Math.hypot(dx, dz) || 1
            this.hoverAt = (this.hoverAt || new THREE.Vector3()).set(me.x + dx / l * 1.5, 0, me.z + dz / l * 1.5)
        }
        const gy = Math.max(j.groundAt(this.hoverAt.x, this.hoverAt.z), j.sea())
        return o.set(this.hoverAt.x, gy + REACH + ROPE - BELLY, this.hoverAt.z)
    }

    // a clear, flat spot 14-33 m from a place, its right side (the cockpit door) toward the place
    findSpot(P)
    {
        const g = this.game, j = this.jet, st = g.stage, R = g.RAPIER, world = g.physics.world
        // start looking on the side the jet will have stopped at: its braking distance along its heading
        const stop = Math.min(90, j.state.v * j.state.v / 24), ax = j.position.x + j.forward.x * stop, az = j.position.z + j.forward.z * stop
        const base = Math.atan2(az - P.z, ax - P.x)
        const shape = new R.Cuboid(6.5, 1.6, 5.4), q = this.qa
        const solid = (c) => { try { return !c.isSensor() && c.shapeType() !== R.ShapeType.HeightField } catch(e) { return !c.isSensor() } }
        for(const r of [ 14, 18, 22, 27, 33 ])
            for(const k of [ 0, 1, - 1, 2, - 2, 3, - 3, 4, - 4, 5, - 5, 6 ])
            {
                const a = base + k * Math.PI / 6, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r
                const ux = (P.x - x) / r, uz = (P.z - z) / r, yaw = Math.atan2(ux, uz)
                const h = j.groundAt(x, z)
                if(h < j.sea() + 0.6) continue                                        // no sand at the water's edge
                const hx = x - HANGAR.x, hz = z - HANGAR.z
                if(hx > - 16 && hx < 18 && Math.abs(hz) < 17) continue
                // flat under the whole jet (12 m long, 9.6 m span)
                const fx = Math.cos(yaw), fz = - Math.sin(yaw), rx = Math.sin(yaw), rz = Math.cos(yaw)
                let flat = true
                for(const [ f, sd ] of [ [ 6, 5 ], [ 6, - 5 ], [ - 6, 5 ], [ - 6, - 5 ], [ 0, 0 ] ])
                    if(Math.abs(j.groundAt(x + fx * f + rx * sd, z + fz * f + rz * sd) - h) > 0.7) { flat = false; break }
                if(!flat) continue
                if((st.houses || []).some(o => Math.hypot(o.x - x, o.z - z) < (o.r || 4) + 7)) continue
                if(g.stations && g.stations.list.some(o => Math.hypot(o.x - x, o.z - z) < 9)) continue
                if(g.room && g.room.doors && g.room.doors.some(d => d.top && Math.hypot(d.top.x - x, d.top.z - z) < 10)) continue
                if(g.course && g.course.distance && g.course.distance(this.tmp.set(x, h + 3, z)) < 7) continue
                q.setFromAxisAngle(UP, yaw)
                const hit = world.intersectionWithShape({ x, y: h + 2.4, z }, { x: q.x, y: q.y, z: q.z, w: q.w }, shape, undefined, undefined, undefined, j.body, solid)
                if(hit) continue
                return { x, y: h, z, yaw }
            }
        return null
    }

    // out beside the place, facing it
    dropOff(spot, P)
    {
        const g = this.game, j = this.jet, wk = g.walker
        if(!j.state.pilot || g.mode !== 'fly') return
        const dx = P.x - spot.x, dz = P.z - spot.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l
        // past the nose (or the tail), so the camera behind you, looking at the place, does not look through the jet
        const fx = Math.cos(spot.yaw), fz = - Math.sin(spot.yaw)
        const at = (k, f = 0) => { const x = spot.x + ux * k + fx * f, z = spot.z + uz * k + fz * f; return new THREE.Vector3(x, g.stage.height(x, z) + wk.half + wk.radius + 0.1, z) }
        const stand = wk.clearSpot([ at(6, 9), at(6, - 9.5), at(8, 9), at(8, - 9.5), at(7.5), at(9), at(11) ], at(7.5))
        const yaw = Math.atan2(- (P.z - stand.z), P.x - stand.x)
        j.exit()
        this.dropped = true
        g.cameraOverride = null; g.modes.far(false)
        g.mode = 'foot'
        wk.setActive(true)
        wk.teleport(stand, yaw)
        wk.react('dropoff')
        g.modes.refreshPrompt()
    }

    // ---------------------------------------------------------------- the rope

    waiting() { return this.job === 'call' && !this.carrying && this.rope.len > ROPE * 0.9 && this.steps.length === 1 }

    // E under the handle (or beside it in the truck)
    grabAction(fromTruck = false)
    {
        if(!this.waiting()) return null
        const g = this.game, h = this.rope.hand, me = fromTruck ? g.physicalVehicle.position : g.walker.feet()
        if(Math.hypot(h.x - me.x, h.z - me.z) > (fromTruck ? 5 : 5) || Math.abs(h.y - me.y) > 3) return null
        return { label: this.words().grab, rope: true, run: () => this.grab() }
    }

    grab()
    {
        const g = this.game, j = this.jet, wk = g.walker
        if(!this.waiting()) return
        if(g.mode === 'drive') g.modes.leave('drive')
        // the hands take the rope where you stand; the rope then swings you in under the jet
        this.rope.hand.copy(wk.feet()).y += HAND - 0.1; this.rope.v.set(0, 0, 0)
        this.carrying = true; this.grabT = 0; this.climbT = null
        j.carry = this.feet
        wk.setActive(false); wk.group.visible = true; wk.play('jump')
        g.mode = 'fly'
        j.state.pilot = true; j.chase.init = false; j.fx.fov = 46
        g.cameraOverride = (cam) => j.camera(cam)
        g.modes.far(true)
        g.sound.rope && g.sound.rope('grab')
        wk.react('rope')
        this.run([ this.lift(), this.handOver() ], 'carry')
        g.modes.refreshPrompt()
    }

    // E on the rope: high up the glider opens; low down you drop. `face`: the heading to stand at (lowered at a place)
    letGo(foot = false, face = null)
    {
        const g = this.game, j = this.jet, wk = g.walker
        if(!this.carrying) return
        const feet = this.feet.clone(), gy = g.stage.height(feet.x, feet.z), sea = j.sea(), wet = gy < sea - 0.1
        const yaw = face != null ? face : j.state.yaw
        this.carrying = false; j.carry = null; this.climbT = null
        j.exit()
        wk.group.quaternion.identity()
        g.sound.rope && g.sound.rope('go')
        if(!foot && (feet.y - Math.max(gy, sea) > 8 || wet) && g.glider)
            g.glider.start(feet.clone().add(new THREE.Vector3(0, 2.75, 0)), j.state.yaw, 'drop')
        else
        {
            g.cameraOverride = null; g.modes.far(false)
            g.mode = 'foot'
            wk.setActive(true)
            wk.teleport(new THREE.Vector3(feet.x, Math.max(feet.y, gy) + wk.half + wk.radius + 0.05, feet.z), yaw)
            g.modes.refreshPrompt()
        }
        wk.react(foot ? 'dropoff' : 'letgo')
        this.take()
        this.goHome()
    }

    // C on the rope: up the rope and into the cockpit
    climbIn()
    {
        if(!this.carrying || this.climbT != null) return
        this.climbT = 0
        this.game.sound.rope && this.game.sound.rope('in')
    }

    updateRope(dt)
    {
        const g = this.game, r = this.rope, j = this.jet
        if(this.climbT != null)
        {
            this.climbT += dt
            r.len = Math.max(0.6, r.len - 10 * dt)
            if(r.len <= 0.6)
            {
                this.carrying = false; j.carry = null; this.climbT = null; r.len = 0; r.want = 0
                g.walker.group.quaternion.identity(); g.walker.group.visible = false
                g.modes.refreshPrompt()
            }
        }
        else r.len += clamp(r.want - r.len, - 8 * dt, 6 * dt)
        const A = r.anchor.copy(UP).applyQuaternion(j.group.quaternion).multiplyScalar(BELLY).add(j.position)
        const on = r.len > 0.3
        if(on && !this.ropeGroup.visible) g.sound.rope && g.sound.rope('drop')
        this.ropeGroup.visible = on
        if(!on || dt <= 0 || dt > 0.2) { r.hand.copy(A).y -= Math.max(0, r.len); r.v.set(0, 0, 0); r.prev.copy(A); if(!on) return }
        // a pendulum: the handle (or you) under the anchor, pulled by gravity and the air, never farther than the rope
        // (position based: each substep moves the hand, keeps it on the rope, and takes its velocity from where it went)
        const va = this.tmp.copy(A).sub(r.prev).divideScalar(Math.max(dt, 1e-4))
        const k = this.carrying ? (j.auto ? 0.9 : 0.07) : 1.6, n = 3, h = dt / n, d = this.tmp2
        const Ai = this.Ai || (this.Ai = new THREE.Vector3()), was = this.was || (this.was = new THREE.Vector3())
        for(let i = 0; i < n; i++)
        {
            Ai.copy(r.prev).lerp(A, (i + 1) / n)
            was.copy(r.hand)
            r.v.y -= 9.81 * h
            r.v.multiplyScalar(1 - k * h)                                              // the air
            r.v.addScaledVector(d.copy(r.v).sub(va), - Math.min(1, 1.2 * h))         // the arms damp the swing
            r.hand.addScaledVector(r.v, h)
            d.copy(r.hand).sub(Ai)
            const L = d.length()
            if(L > r.len || d.y > - 0.3 * L)
            {
                d.multiplyScalar(1 / Math.max(L, 1e-4))
                if(d.y > - 0.3) { d.y = - 0.3; d.normalize() }                      // never swung up level with the jet
                r.hand.copy(Ai).addScaledVector(d, Math.min(L, r.len))
            }
            r.v.copy(r.hand).sub(was).divideScalar(h)
        }
        r.prev.copy(A)
        // never under the ground or the sea: the handle rests on it; you touch down and let go
        const gy = Math.max(g.stage.height(r.hand.x, r.hand.z), j.sea()), floor = gy + (this.carrying ? HAND : 0.1)
        if(r.hand.y < floor)
        {
            if(this.carrying && this.grabT > 2 && !j.auto && this.climbT == null) { this.feet.copy(r.hand).y = gy; this.letGo(true); return }
            r.hand.y = floor; if(r.v.y < 0) r.v.y = 0; r.v.x *= 0.9; r.v.z *= 0.9
        }
        // the cord and the handle
        d.copy(r.hand).sub(A)
        const len = Math.max(d.length(), 0.01)
        this.cord.position.copy(A)
        this.cord.quaternion.setFromUnitVectors(UP, d.multiplyScalar(1 / len))
        this.cord.scale.set(1, len, 1)
        this.handle.position.copy(r.hand)
        this.handle.quaternion.copy(this.cord.quaternion)
        this.handle.visible = !this.carrying
        // you, hanging by the hands
        if(this.carrying)
        {
            this.grabT += dt
            const up = d.copy(A).sub(r.hand).normalize(), w = g.walker.group
            this.feet.copy(r.hand).addScaledVector(up, - HAND)
            w.visible = true
            w.position.copy(this.feet)
            this.qa.setFromUnitVectors(UP, up); this.qb.setFromAxisAngle(UP, j.state.yaw + Math.PI / 2)
            w.quaternion.copy(this.qa).multiply(this.qb)
        }
    }

    // ---------------------------------------------------------------- the prompts

    // the place the L prompt offers: the nearest within SEE metres, ahead of the jet rather than behind
    placeNear()
    {
        const g = this.game, j = this.jet, list = g.places && g.places.list
        if(!list) return null
        const p = j.carry || j.position, f = j.forward
        let best = null, bs = Infinity
        for(const pl of list)
        {
            if(SKIP.has(pl.id) || pl.spot === null || (g.places.known && !g.places.known(pl))) continue
            const a = pl.at(this.tmp), dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz)
            if(d > SEE) continue
            const ahead = (dx * f.x + dz * f.z) / Math.max(Math.hypot(f.x, f.z), 1e-3)
            const score = d - Math.max(- 30, Math.min(40, ahead)) * 0.5
            if(score < bs) { bs = score; best = pl }
        }
        return best
    }

    updateUi()
    {
        const g = this.game, j = this.jet, W = this.words(), keys = []
        const flying = g.mode === 'fly' && j.state.pilot && !j.state.ground && !(g.modes && g.modes.locked)
        if(flying && !j.auto && this.tick % 6 === 0) this.near = this.placeNear()
        if(!flying || j.auto) this.near = null
        if(this.near && W.land) keys.push([ 'L', [ W.land, this.near.name ].filter(Boolean).join(' · ') ])
        if(flying && this.carrying && this.climbT == null && W.climbIn) keys.push([ 'C', W.climbIn ])
        const sig = keys.map(k => k.join(':')).join('|')
        if(sig !== this.keysSig)
        {
            this.keysSig = sig
            this.keysEl.innerHTML = keys.map(([ k, t ]) => `<button type="button" class="h-prompt" data-k="${k}"><kbd>${k}</kbd>${esc(t)}</button>`).join('')
            this.keysEl.hidden = !keys.length
            if(keys.length) g.sound && g.sound.tick && g.sound.tick()
        }
        if(this.callEl)
        {
            const show = (g.mode === 'foot' || g.mode === 'drive') && !(g.room && g.room.state && g.room.state !== 'off') && !(g.reveal && g.reveal.active)
            if(show !== this.callShown) { this.callShown = show; this.callEl.style.display = show ? '' : 'none' }
        }
    }

    update()
    {
        const g = this.game, dt = g.ticker.deltaScaled * 0.5          // the jet's time: the engine runs at 2x
        this.tick++
        this.updateRope(dt)
        this.updateUi()
    }
}
