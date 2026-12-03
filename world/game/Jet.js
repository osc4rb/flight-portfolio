/* Jet.js — the jet you can climb into at the airstrip. The airframe comes from our own planes.js (F-35A / F-47
   concept, built in code); the flight model is arcade, sized for this small world. Forward = +x like the car.
   W pulls up, S pushes down, A/D bank and turn, Shift afterburner, B / Ctrl brake or throttle back. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { JetLights } from './JetLights.js'
import { HANGAR } from './Stage.js'

const UP = new THREE.Vector3(0, 1, 0)
const NAME_X = - 92                        // the name standing across the runway (Letters.js WALL.x): a westbound roll-out stops short of it
// Landing (owner, 1 Dec; widened 2 Dec: "landing without pressing the land button is very difficult"): the gear is the
// cue. It comes down once you are low and levelled out inside these limits and goes back up when you leave them or climb
// away. A touchdown inside the same limits lands (on the runway, grass, sand, or the sea as a splashdown) even if the gear
// is still swinging down; outside them it is a crash. One set of numbers serves both, so the cue never lies.
//   sink: descent rate (m/s), bank: |roll| (rad, 0.6 = 34 deg), pitch: the nose no lower than this (rad, -0.2 = 11 deg
//   down), low: height over the ground or the sea (m), fast: faster than this (m/s) it stays up (a belly pass),
//   climb: climbing faster than this (m/s) it goes up, steep: ground steeper than this (rise over run) is no place to land
const LAND = { sink: 14, bank: 0.8, pitch: - 0.35, low: 40, fast: 95, climb: 3, steep: 0.35 }
const SLACK = 1.15                         // the gear goes back up only once a limit is passed by 15%, so it does not flicker

export class Jet
{
    constructor()
    {
        this.game = Game.getInstance()
        this.stage = this.game.stage
        this.group = new THREE.Group()
        this.game.scene.add(this.group)
        this.position = new THREE.Vector3()
        this.forward = new THREE.Vector3(1, 0, 0)
        this.up = new THREE.Vector3(0, 1, 0)
        this.state = { yaw: 0, pitch: 0, bank: 0, v: 0, thr: 0, ground: true, pilot: false }
        this.chase = { pos: new THREE.Vector3(), look: new THREE.Vector3(), init: false }

        this.setModel()
        this.setFx()
        this.setBody()
        this.park()
        this.lights = new JetLights(this)          // his vehicle lights, trails, tracks and dust, fitted to the jet
        this.game.ticker.events.on('tick', () => this.update(), 2.6)
        this.warmWhenIdle()
    }

    // The flame, the speed lines and the glider are hidden until first used, so the opening compile (which walks the
    // visible objects only) skips them and the first frame in the jet, and the first bail-out, stalled on their
    // shaders. Once the opening is over and the browser is idle, show them for one compile call and hide them again.
    warmWhenIdle()
    {
        const g = this.game, idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 1500)
        const tryWarm = () =>
        {
            const r = g.rendering && g.rendering.renderer, reveal = g.reveal
            if(!r || !r.compileAsync || g.mode !== 'foot' || (reveal && reveal.active)) { setTimeout(() => idle(tryWarm), 2000); return }
            const hidden = [ this.flame, this.lines, g.glider && g.glider.group ].filter(o => o && !o.visible)
            const cam = g.view.camera.clone(); cam.layers.enableAll()
            hidden.forEach(o => { o.visible = true })
            let p
            try { p = r.compileAsync(g.scene, cam) } catch(e) { p = null }
            hidden.forEach(o => { o.visible = false })      // the traversal has already run; nothing is drawn in between
            if(p && p.catch) p.catch(() => {})
        }
        setTimeout(() => idle(tryWarm), 3000)
    }

    setModel()
    {
        const planes = (window.FlightParts || {}).planes || {}, def = planes[(this.game.site.aircraft || 'f35')] || planes[Object.keys(planes)[0]]
        // our Blender jet (tools/blender-scripts/bake_models.py) is already in these metres, nose toward -z, on the
        // same envelope as the planes.js airframe; planes.js stays as the fallback
        const own = this.game.stage.models.jet
        let airframe
        if(own) airframe = own.scene.clone(true)
        else if(def) airframe = def.build(THREE).group
        else { airframe = new THREE.Mesh(new THREE.ConeGeometry(1, 12, 6).rotateX(- Math.PI / 2), new THREE.MeshLambertMaterial({ color: '#8a9097' })) }
        if(!own)
        {
            const box = new THREE.Box3().setFromObject(airframe), size = box.getSize(new THREE.Vector3()), k = 12 / Math.max(size.z, 1)
            airframe.scale.setScalar(k)
            airframe.position.set(- (box.min.x + box.max.x) / 2 * k, - box.min.y * k, - (box.min.z + box.max.z) / 2 * k)
        }
        const holder = new THREE.Group(); holder.rotation.y = - Math.PI / 2; holder.add(airframe)   // model nose -z -> +x
        airframe.traverse(c => { if(c.isMesh) { c.castShadow = true } })
        this.model = new THREE.Group(); this.model.add(holder)
        this.gearH = 1.6
        this.model.position.y = this.gearH
        // landing gear: three simple legs
        const leg = new THREE.MeshLambertMaterial({ color: '#c9ccd0' }), tyre = new THREE.MeshLambertMaterial({ color: '#202226' })
        this.gear = new THREE.Group()
        for(const [ x, z ] of [ [ 3.4, 0 ], [ - 1.2, - 1.5 ], [ - 1.2, 1.5 ] ])
        {
            const s = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, this.gearH - 0.35, 6), leg); s.position.set(x, (this.gearH - 0.35) / 2 + 0.35, z)
            const w = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.25, 12).rotateX(Math.PI / 2), tyre); w.position.set(x, 0.35, z)
            this.gear.add(s, w)
        }
        this.group.add(this.model, this.gear)
        this.gearDown = true; this.gearK = 1     // the gear: down (the landing cue) and its animation, 0 stowed to 1 down
        this.length = 12
    }

    // speed lines, the afterburner flame and the FOV kick (folio-2025's car has its own boost streaks; these are ours)
    setFx()
    {
        const add = THREE.AdditiveBlending
        this.flame = new THREE.Group()
        for(const [ r, len, color, op ] of [ [ 0.62, 5, '#ff8a2a', 0.55 ], [ 0.34, 3.4, '#cfe6ff', 0.8 ] ])
        {
            const cone = new THREE.Mesh(new THREE.ConeGeometry(r, len, 14, 1, true).translate(0, len / 2, 0).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: add, depthWrite: false }))
            cone.userData.keepMaterial = true; this.flame.add(cone)
        }
        this.flame.position.set(- 6.1, this.gearH + 0.85, 0); this.flame.visible = false
        this.group.add(this.flame)

        this.lines = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.045, 0.045).translate(- 0.5, 0, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }), 70)
        this.lines.userData.keepMaterial = true; this.lines.frustumCulled = false; this.lines.visible = false
        this.game.scene.add(this.lines)
        this.linePos = Array.from({ length: 70 }, () => new THREE.Vector3(1e5, 0, 0))
        this.fx = { fov: 25, boost: 0, wasBoost: false }
    }

    updateFx(boost)
    {
        const s = this.state, dt = this.game.ticker.delta, fx = this.fx, flying = s.pilot && !s.ground
        fx.boost += ((boost ? 1 : 0) - fx.boost) * Math.min(1, dt * (boost ? 6 : 2.5))
        if(flying && boost && !fx.wasBoost) { this.game.sound.boost(); this.game.juice.shake(0.12); this.game.view.roll.kick(0.6) }
        fx.wasBoost = flying && boost

        // flame: a lick at idle, long on afterburner
        const len = (s.pilot || this.auto) && !(this.stallT > 0) ? 0.25 + s.thr * 0.5 + fx.boost * 1.3 : 0
        this.flame.visible = len > 0.05
        this.flame.scale.set(len * (0.9 + Math.random() * 0.2), 1 + fx.boost * 0.25, 1 + fx.boost * 0.25)

        // speed lines: fixed in the world ahead of the camera, so the jet's own speed streams them past
        const k = flying ? Math.min(1, Math.max(0, (s.v - 30) / 40)) * 0.45 + fx.boost * 0.35 : 0
        this.lines.visible = k > 0.01
        if(!this.lines.visible) return
        this.lines.material.opacity = k
        const cam = this.chase.pos, f = this.forward, side = new THREE.Vector3().crossVectors(f, UP).normalize(), up = new THREE.Vector3().crossVectors(side, f), d = new THREE.Object3D()
        const len2 = 2 + s.v * 0.08 + fx.boost * 5
        this.linePos.forEach((p, i) =>
        {
            const rel = p.clone().sub(cam), ahead = rel.dot(f)
            if(ahead < - 2 || ahead > 130 || rel.lengthSq() > 160 * 160)
            {
                const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 14
                p.copy(cam).addScaledVector(f, 50 + Math.random() * 80).addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r)
            }
            d.position.copy(p); d.quaternion.copy(this.group.quaternion); d.scale.set(len2, 1, 1); d.updateMatrix()
            this.lines.setMatrixAt(i, d.matrix)
        })
        this.lines.instanceMatrix.needsUpdate = true
    }

    setBody()
    {
        const R = this.game.RAPIER, world = this.game.physics.world
        this.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased())
        world.createCollider(R.ColliderDesc.cuboid(6, 1.2, 1.6).setTranslation(0, this.gearH + 0.8, 0), this.body)
        world.createCollider(R.ColliderDesc.cuboid(1.8, 0.3, 4.8).setTranslation(- 1, this.gearH + 0.8, 0), this.body)
    }

    park()
    {
        // inside the start hangar on its lead-in line, nose at the stop bar, facing the runway (runway.z = HANGAR.z - 3)
        const x = HANGAR.x - 1, z = HANGAR.z - 3
        Object.assign(this.state, { yaw: 0, pitch: 0, bank: 0, v: 0, thr: 0, ground: true })
        this.rollout = false; this.landing = false; this.floating = false; this.gearDown = true; this.setGear(1)
        this.model.position.y = this.gearH
        this.position.set(x, this.groundAt(x, z), z)
        this.applyPose(true)
    }

    // what the wheels roll on: the start hangar's floor and apron (4 cm over the ground, Stage HANGAR.y), else the ground
    groundAt(x, z)
    {
        const hx = x - HANGAR.x, hz = z - HANGAR.z
        return hx > - 11 && hx < 13 && Math.abs(hz) < 12 ? HANGAR.y : this.stage.height(x, z)
    }

    // the words it shows (site.js world.jet); a missing one shows nothing
    say(key, gold) { const t = (((this.game.site || {}).world || {}).jet || {})[key]; if(t) this.game.hud.toast(t, gold) }

    applyPose(teleport = false)
    {
        const s = this.state
        this.group.position.copy(this.position)
        this.group.quaternion.setFromEuler(new THREE.Euler(s.bank, s.yaw, s.pitch, 'YZX'))
        this.forward.set(1, 0, 0).applyQuaternion(this.group.quaternion)
        this.up.set(0, 1, 0).applyQuaternion(this.group.quaternion)
        const q = this.group.quaternion, p = this.position
        if(teleport) { this.body.setTranslation(p, true); this.body.setRotation(q, true) }
        else { this.body.setNextKinematicTranslation(p); this.body.setNextKinematicRotation(q) }
    }

    // where the pilot climbs out, and where the walker needs to stand to get in
    get door() { return this.position.clone().add(new THREE.Vector3(0, 0, 3.2).applyAxisAngle(UP, this.state.yaw)) }

    // a boost ring (Course.js): dv m/s at once and the afterburner's look and sound for t s
    surge(dv, t) { const s = this.state; if(s.ground || !s.pilot) return; s.v = Math.min(115, s.v + dv); this.surgeT = t }

    // put in the air at p, heading along dir at v m/s, gear up, the camera cut behind it (Course.js: R and C during a lap)
    placeAir(p, dir, v = 55)
    {
        const s = this.state, flat = Math.hypot(dir.x, dir.z) || 1
        Object.assign(s, { yaw: Math.atan2(- dir.z, dir.x), pitch: Math.max(- 0.2, Math.min(0.2, Math.atan2(dir.y, flat))), bank: 0, v, thr: 1, ground: false })
        this.rollout = false; this.landing = false; this.floating = false; this.gearDown = false; this.setGear(0)
        this.stallT = 0; this.surgeT = 0
        this.position.copy(p)
        this.position.y = Math.max(p.y, this.groundAt(p.x, p.z) + 12, this.sea() + 12)
        this.chase.init = false
        this.applyPose(true)
    }

    enter() { this.state.pilot = true; this.state.thr = Math.max(this.state.thr, 0.25); this.chase.init = false; this.fx.fov = 46; this.say('enter') }
    exit()
    {
        this.state.pilot = false; this.state.thr = 0; this.setFov(25); this.lines.visible = false; this.flame.visible = false
        if(this.floating && this.state.ground) this.swim()
    }

    // out of the jet afloat: the way the glider's sea landing goes, a splash and a wipe to the nearest beach, facing
    // inland; the jet is back in the start hangar
    swim()
    {
        const g = this.game, p = this.position.clone()
        g.walker && g.walker.react && g.walker.react('wet')
        g.juice.ring(new THREE.Vector3(p.x, this.sea(), p.z), 14, '#e6f4fb', 4)
        const a = Math.atan2(p.z, p.x)
        let rr = Math.min(Math.hypot(p.x, p.z), 145)
        while(rr > 20 && this.stage.height(Math.cos(a) * rr, Math.sin(a) * rr) < 0.4) rr -= 4
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr
        g.hud.wipe(() =>
        {
            const wk = g.walker, gy = this.stage.height(x, z)
            if(g.mode === 'foot' && wk) wk.moveTo(new THREE.Vector3(x, gy + wk.half + wk.radius + 0.1, z), Math.atan2(z, - x))
            this.park()
        })
    }

    sea() { return this.game.water ? this.game.water.surfaceElevation : - 0.4 }

    // rise over run of the ground at (x, z), over 4 m; the runway and the hangar floor are flat
    slope(x, z)
    {
        const h = (a, b) => this.stage.height(a, b)
        if(this.onRunway(x, z) || this.groundAt(x, z) !== h(x, z)) return 0
        return Math.max(Math.abs(h(x + 2, z) - h(x - 2, z)), Math.abs(h(x, z + 2) - h(x, z - 2))) / 4
    }

    onRunway(x, z) { const rw = this.stage.runway; return Math.abs(z - rw.z) < 9 && x > rw.x0 && x < rw.x1 }

    // the landing cue (LAND above): down when low and levelled out, up when a limit is passed or you climb away
    updateGear(dt)
    {
        const s = this.state, p = this.position
        let want = true
        if(!s.ground)
        {
            const gy = this.groundAt(p.x, p.z), wet = gy < this.sea(), agl = p.y - Math.max(gy, this.sea())
            want = agl < LAND.low * (this.gearDown ? SLACK : 1) && this.canLand(this.gearDown ? SLACK : 1, wet)
        }
        else if(this.floating) want = false
        if(want !== this.gearDown)
        {
            this.gearDown = want
            const snd = this.game.sound
            if(snd && snd.ok && s.pilot) snd.gear(want)
        }
        this.setGear(this.gearK + ((want ? 1 : 0) - this.gearK) * Math.min(1, dt * (want ? 5 : 9)))
    }

    // inside the LAND limits (k widens them), height aside: the gear cue and the touchdown both ask this
    canLand(k, wet)
    {
        const s = this.state, p = this.position, sink = - Math.sin(s.pitch) * s.v
        return s.pilot && !this.racing && s.v < LAND.fast * k && sink < LAND.sink * k && - sink < LAND.climb * k
            && Math.abs(s.bank) < LAND.bank * k && s.pitch > LAND.pitch * k && (wet || this.slope(p.x, p.z) < LAND.steep * k)
    }

    // the legs fold up into the body (at gearH) as k goes to 0
    setGear(k)
    {
        this.gearK = k
        this.gear.visible = k > 0.02
        this.gear.scale.y = Math.max(0.02, k); this.gear.position.y = this.gearH * (1 - k)
    }

    input()
    {
        const a = this.game.inputs.actions, pad = this.game.inputs.gamepad.joysticks.left, n = this.game.inputs.nipple
        let pitch = (a.get('forward').active ? 1 : 0) - (a.get('backward').active ? 1 : 0)
        let roll = (a.get('right').active ? 1 : 0) - (a.get('left').active ? 1 : 0)
        if(pad.active) { pitch = - pad.safeY; roll = pad.safeX }
        if(n.active && n.progress > 0) { const ang = n.smallestAngle; roll = Math.max(- 1, Math.min(1, - ang * 1.2)); pitch = n.forward ? n.progress : - n.progress }
        return { pitch, roll, boost: a.get('boost').active, brake: a.get('brake').active }
    }

    update()
    {
        const s = this.state, dt = this.game.ticker.deltaScaled * 0.5      // the engine runs at 2x; flight feels better at 1x
        // JetTaxi.js flying it (a landing beside a place, a call, the way home): it sets the pose, the speed and the gear
        if(this.auto)
        {
            // climbing in on the ground (a stop beside a place, or backing into the hangar): the controls are yours again
            if(s.pilot && s.ground && !this.carry && this.game.taxi && this.game.taxi.canBoard()) this.game.taxi.run([], null)
            else
            {
                this.auto(dt)
                this.setGear(this.gearK + ((this.gearDown ? 1 : 0) - this.gearK) * Math.min(1, dt * 4))
                this.updateFx(false)
                this.landing = true
                this.applyPose()
                if(s.pilot) this.game.view.focusPoint.trackedPosition.copy(this.position)
                return
            }
        }
        // struck by lightning (Weather.strike): no power and no controls for a moment, then it boots back up
        if(this.stallT > 0) { this.stallT -= dt * 2; s.thr = 0; if(this.stallT <= 0) { s.thr = this.stallThr; this.game.sound.boot() } }
        const inp = s.pilot && !(this.game.modes && this.game.modes.locked) && !(this.stallT > 0) ? this.input() : { pitch: 0, roll: 0, boost: false, brake: !s.ground ? false : true }

        // throttle: up while W on the ground or flying, back with brake; afterburner on Shift
        if(s.pilot) s.thr = Math.min(1, Math.max(0, s.thr + ((inp.brake ? - 0.8 : 0) + (s.ground && inp.pitch > 0 ? 0.6 : 0) + (!s.ground ? (this.gearDown && !inp.boost ? (s.thr > 0.55 ? - 0.25 : 0) : 0.15) : 0)) * dt))     // gear down: back to approach power
        const thrust = (s.thr * 11 + (inp.boost && s.pilot ? 12 : 0)) * (s.pilot ? 1 : 0)

        if(s.ground)
        {
            // after a touchdown the throttle is cut and the wheel brakes stop the jet on what is left of the strip (east:
            // before its end, where the ground rises; west: before the name); W throttles up again for a touch-and-go
            if(this.rollout && (inp.pitch > 0 || s.v < 0.5)) this.rollout = false
            let brake = inp.brake ? 14 : (s.thr < 0.05 ? 2 : 0.4)
            if(this.rollout) brake = Math.max(brake, this.onRunway(this.position.x, this.position.z) ? this.rolloutBrake() : 6)
            // off the strip the grass, the sand and the sea hold you back instead of wrecking you
            const px = this.position.x, pz = this.position.z, under = this.groundAt(px, pz), wet = under < this.sea() - 0.05
            const rough = !wet && !this.onRunway(px, pz) && under === this.stage.height(px, pz)
            // afloat the engine only idles you along (no jet boat out to sea); on the grass it takes the afterburner to lift off
            if(wet) brake += 5 + 0.03 * s.v * s.v
            else if(rough) brake += 6 + 0.006 * s.v * s.v
            s.v = Math.max(0, s.v + ((wet ? thrust * 0.3 : thrust) - 0.002 * s.v * s.v - (s.v > 0.1 ? brake : 0)) * dt)
            s.yaw -= inp.roll * 0.6 * Math.min(1, s.v / 4) * dt
            s.bank *= 0.8
            s.pitch = s.v > 24 && inp.pitch > 0 ? Math.min(0.2, s.pitch + 0.5 * dt) : Math.max(0, s.pitch - 0.6 * dt)
            this.position.x += Math.cos(s.yaw) * s.v * dt; this.position.z -= Math.sin(s.yaw) * s.v * dt
            // inside the start hangar the jet keeps to its bay: its wings (4.8 m) clear of the stairs (z +4), the truck
            // and the far wall (z -12), and no farther back than where it is parked (the mezzanine's posts stand behind
            // its tail)
            const hx = this.position.x - HANGAR.x, hz = this.position.z - HANGAR.z
            if(hx > - 12 && hx < 11.5 && Math.abs(hz) < 12.5)
            {
                const want = Math.min(- 1, Math.max(- 7, hz))
                if(want !== hz) this.position.z += (want - hz) * Math.min(1, dt * 6)
                if(hx < - 1.2) { this.position.x = HANGAR.x - 1.2; s.v = 0 }
            }
            const gy = this.groundAt(this.position.x, this.position.z), sea = this.sea()
            this.floating = gy < sea - 0.05
            // afloat the body sits in the water with the gear stowed and bobs; on land the wheels follow the ground
            this.position.y = this.floating ? sea - this.gearH * 0.7 + Math.sin(performance.now() * 0.0025) * 0.06 : gy
            const j = this.game.juice, roughNow = !this.floating && !this.onRunway(this.position.x, this.position.z) && gy === this.stage.height(this.position.x, this.position.z)
            if(s.pilot && s.v > 8) j.shake(Math.min(roughNow ? 0.03 : 0.012, s.v * (roughNow ? 0.001 : 0.0004)))       // runway rumble, rougher off it
            this.puff = (this.puff || 0) - dt
            if(s.v > 4 && this.puff < 0 && (roughNow || this.floating))
            {
                this.puff = 0.12
                const back = this.position.clone().addScaledVector(this.forward, - 4).setY(this.floating ? sea : gy)
                if(this.floating) j.dust(back, 4, { color: '#e6f4fb', spread: 1.6, up: 2 + s.v * 0.08, size: 0.7, life: 0.8 })
                else j.dust(back, 3, { color: '#d9cba4', spread: 1.2, up: 1.2, size: 0.8, life: 0.9 })
            }
            this.model.position.y = this.gearH + (roughNow && s.v > 6 ? Math.sin(performance.now() * 0.03) * Math.min(0.06, s.v * 0.003) : 0)   // bumps off the strip
            if(s.v > 26 && s.pitch > 0.12) { s.ground = false; this.floating = false; this.position.y = Math.max(gy, sea) + 0.4; this.game.sound.whoosh(); this.game.achievements && this.game.achievements.unlock('takeoff'); this.say('up') }
            // rolling into a hillside is still flying into terrain
            else if(s.v > 8 && !this.floating && this.slope(this.position.x, this.position.z) > 0.6) this.crash('crashed')
        }
        else
        {
            // bank up to 77° and get there quickly; the turn follows the bank, capped so it stays flyable
            // in a lap the next ring draws the nose in when it is roughly ahead (Course.js sets aim): the jet never stops,
            // so a line that is nearly right is finished for you; steer away and it lets go
            let aimRoll = 0
            const A = this.aim
            if(A && s.pilot)
            {
                // toward a point back along the ring's axis while far off, so the line comes in square (the arches, the tunnel)
                const N = this.aimN, along = N ? (A.x - this.position.x) * N.x + (A.z - this.position.z) * N.z : 0, lead = Math.max(0, Math.min(70, along * 0.45))
                const dx = A.x - (N ? N.x * lead : 0) - this.position.x, dy = A.y - this.position.y, dz = A.z - (N ? N.z * lead : 0) - this.position.z, flat = Math.hypot(dx, dz)
                let dyaw = Math.atan2(- dz, dx) - s.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw))
                const dpitch = Math.atan2(dy, flat) - s.pitch, off = Math.hypot(dyaw, dpitch * 0.7), d = Math.hypot(flat, dy)
                const k = d > 14 && d < 320 ? Math.min(1, Math.max(0, (0.75 - off) / 0.25)) : 0      // full within 29 deg, none past 43
                if(k > 0)
                {
                    aimRoll = - Math.max(- 0.8, Math.min(0.8, dyaw * 2.4)) * k
                    s.yaw += Math.max(- 0.45, Math.min(0.45, dyaw * 1.6)) * k * dt
                    s.pitch += Math.max(- 0.5, Math.min(0.5, dpitch * 1.8)) * k * dt
                }
            }
            const wantBank = Math.max(- 1.35, Math.min(1.35, inp.roll * 1.35 + aimRoll))
            s.bank += (wantBank - s.bank) * Math.min(1, dt * 6)
            s.pitch = Math.max(- 1.1, Math.min(1.1, s.pitch + inp.pitch * 1.2 * dt))
            // gentle self-levelling; low down with the nose below a shallow glide it comes up to that glide (-0.06) more
            // quickly, so a tap of S and letting go is a steady approach and not a dive
            if(Math.abs(inp.pitch) < 0.05)
            {
                const low = this.position.y - Math.max(this.groundAt(this.position.x, this.position.z), this.sea()) < LAND.low
                const agl = this.position.y - Math.max(this.groundAt(this.position.x, this.position.z), this.sea())
                // the approach: gear down and nose below level, it holds 3.5 m/s down and flares to 1.2 m/s for the last 3 m,
                // so letting go on final puts it on the runway instead of floating the whole strip a few metres up
                if(this.gearDown && agl < LAND.low && s.pitch < - 0.02)
                {
                    const want = - Math.asin(Math.min(0.3, (agl > 3 ? 3.5 : 1.2) / Math.max(s.v, 18)))
                    s.pitch += (want - s.pitch) * Math.min(1, dt * 2)
                }
                else if(low && s.pitch < - 0.06) s.pitch += (- 0.06 - s.pitch) * Math.min(1, dt * 1.5)
                else s.pitch -= s.pitch * 0.4 * dt
            }
            s.yaw -= Math.max(- 1.1, Math.min(1.1, 9.81 * Math.tan(s.bank) / Math.max(s.v, 18) * 2.2)) * dt
            if(s.v < 17) s.pitch -= (17 - s.v) * 0.05 * dt                                     // stall: nose drops
            if(!s.pilot) s.pitch = Math.max(- 0.7, s.pitch - 0.5 * dt)                          // nobody aboard: it noses over and comes down
            // a boost ring (Course.js → surge) lifts the cap to 115 m/s for a moment; after it the speed eases back to 90
            const surging = (this.surgeT = Math.max(0, (this.surgeT || 0) - dt)) > 0
            s.v = Math.min(surging ? 115 : Math.max(90, s.v - 25 * dt), Math.max(10, s.v + (thrust + (surging ? 16 : 0) - (0.0035 + 0.004 * this.gearK * Math.min(1, Math.max(0, - s.pitch * 20))) * s.v * s.v - 9.81 * Math.sin(s.pitch)) * dt))     // the lowered gear's drag slows a descending approach to about 35 m/s
            const cp = Math.cos(s.pitch)
            this.position.x += Math.cos(s.yaw) * cp * s.v * dt; this.position.z -= Math.sin(s.yaw) * cp * s.v * dt; this.position.y += Math.sin(s.pitch) * s.v * dt
            // stay over the area: turn back gently
            const r = Math.hypot(this.position.x, this.position.z)
            if(r > 330) { const back = Math.atan2(this.position.z, - this.position.x); let d = back - s.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); s.yaw += Math.sign(d) * 0.5 * dt; s.bank += (Math.sign(d) * - 0.6 - s.bank) * dt }
            if(this.position.y > 220) s.pitch = Math.min(s.pitch, 0)
            // touchdown: with the gear down it lands (LAND above), with it up it is a crash
            const sea = this.sea(), gy = this.groundAt(this.position.x, this.position.z), wet = gy < sea, agl = this.position.y - Math.max(gy, sea)
            this.updateGear(dt)
            if(agl <= 0)
            {
                const sink = - Math.sin(s.pitch) * s.v, p = this.position, j = this.game.juice
                this.touch = { x: p.x, z: p.z, v: s.v, sink, pitch: s.pitch, bank: s.bank, gear: this.gearDown, wet, pilot: s.pilot }
                const ok = this.canLand(SLACK, wet)
                if(ok && (!this.gearDown || this.gearK < 1)) { this.gearDown = true; this.setGear(1) }   // a late cue: the legs snap down
                if(!ok) this.crash(wet ? 'splash' : 'crashed')
                else if(wet)
                {
                    // a splashdown: it skims, throws spray and settles afloat; E gets you out (swim()), or bail to the glider
                    s.ground = true; s.pitch = 0; s.bank = 0; s.thr = 0; this.rollout = true; this.floating = true
                    p.y = sea - this.gearH * 0.7
                    j.shake(0.25 + sink * 0.03); this.game.sound.land(0.5); j.ring(new THREE.Vector3(p.x, sea, p.z), 24, '#e6f4fb', 8)
                    j.dust(new THREE.Vector3(p.x, sea, p.z), 18, { color: '#e6f4fb', spread: 3, up: 5, size: 1.1, life: 1.1 })
                    this.game.achievements && this.game.achievements.unlock('splash')
                }
                else
                {
                    const rough = !this.onRunway(p.x, p.z) && gy === this.stage.height(p.x, p.z)
                    s.ground = true; s.pitch = 0; s.bank = 0; s.thr = 0; this.rollout = true; p.y = gy
                    j.shake((rough ? 0.35 : 0.2) + sink * 0.05); this.game.sound.land(rough ? 0.8 : 0.6)
                    j.ring(p.clone(), 18, rough ? '#d9cba4' : '#d9d6cf', 7)
                    if(rough) j.dust(p.clone(), 14, { color: '#d9cba4', spread: 3, up: 3, size: 1.2, life: 1.2 })
                    this.say('down', true); this.game.achievements && this.game.achievements.unlock('land')
                }
            }
            // rock: the course's peaks, arches and tunnel
            const course = this.game.course, clear = course ? course.distance(this.position) : 1e9
            if(clear < 0) this.crash('rock')
            else if(clear < 6 && s.v > 25 && performance.now() - (this.nearT || 0) > 700) { this.nearT = performance.now(); this.game.sound.whoosh(); this.game.juice.shake(0.08); this.game.achievements && this.game.achievements.unlock('near') }
        }

        if(s.pilot && inp.boost && !s.ground) this.game.juice.shake(0.006)                                   // afterburner buzz
        this.updateFx(s.pilot && (inp.boost || (!s.ground && this.surgeT > 0)))
        if(s.ground) this.updateGear(dt)
        // landing: descending low along the strip on final, or rolling out after a touchdown (Letters.js reads it so a
        // landing over or into the name does not set off the takeoff blast)
        const rw = this.stage.runway, p = this.position
        this.landing = this.rollout || (!s.ground && s.pitch < - 0.01 && p.y - rw.y < 16 && Math.abs(p.z - rw.z) < 16 && p.x > rw.x0 - 60 && p.x < rw.x1 + 60 && Math.abs(Math.sin(s.yaw)) < 0.5)
        this.applyPose()

        if(s.pilot) this.game.view.focusPoint.trackedPosition.copy(this.position)
    }

    // roll-out braking (m/s²): enough to stop 8 m short of the strip's east end or 12 m short of the name, 4 to 24
    rolloutBrake()
    {
        const s = this.state, rw = this.stage.runway, x = this.position.x, dir = Math.cos(s.yaw)
        if(Math.abs(dir) < 0.2) return 6
        const stop = dir > 0 ? rw.x1 - 8 : (x > NAME_X ? NAME_X + 12 : rw.x0 - 2)
        const room = Math.max(6, (stop - x) / dir)
        return Math.min(24, Math.max(4, s.v * s.v / (2 * room) + 0.5))
    }

    // lightning (Weather.strike): the engine and the lights cut out for `sec` seconds
    stall(sec) { this.stallT = sec; this.stallThr = Math.max(this.state.thr, 0.4) }

    crash(reason)
    {
        // reason: respawn | ejected | runway | crashed | splash | rock; its words are site.js world.jet.crash[reason]
        const s = this.state
        if(this.crashing) return
        this.crashing = true
        reason = String(reason).toLowerCase()
        if(this.onCrash) this.onCrash(reason)                                // JetTaxi lets go of the jet and the rope
        if(s.pilot)
        {
            const W = ((this.game.site || {}).world || {}).jet || {}, why = (W.crash || {})[reason]
            const text = [ why, W.back ].filter(Boolean).join('. ')
            if(text) this.game.hud.toast(text)
        }
        if(reason !== 'respawn')
        {
            const j = this.game.juice, p = this.position.clone()
            j.shake(0.9)
            if(reason !== 'splash' && this.game.explosions) this.game.explosions.fireball(p.clone().setY(Math.max(p.y, this.stage.height(p.x, p.z) + 1)), 7, 9)
            else this.game.sound.boom()
            j.ring(p, 24, reason === 'splash' ? '#e6f4fb' : '#9a948a', 9); j.dust(p, 14, { color: '#6d6a66', spread: 3, up: 4, size: 1.4, life: 1.4 }); j.sparkle(p, 24, '#ff9a3c')
        }
        this.game.view.roll.kick(3)
        if(s.pilot && reason !== 'respawn' && reason !== 'ejected' && this.game.walker) this.game.walker.react(reason === 'splash' ? 'splash' : 'crash', this.position.clone())
        const wasPilot = s.pilot
        s.v = 0; s.thr = 0
        // nobody aboard (it flew on after a bail-out): the fireball, then the jet is back in the start hangar
        if(!wasPilot && reason !== 'respawn')
        {
            setTimeout(() => { this.park(); this.crashing = false }, 1200)
            return
        }
        // a crash with you aboard (Oscar, 2026-12-03): the fireball, then you start over on foot by the jet in the start
        // hangar, where the world began; no glider and no truck brought to you (a bail-out still glides)
        const home = () => this.game.hud.wipe(() =>
        {
            this.park()
            if(wasPilot) this.game.modes.leave('fly', true)
            this.crashing = false
        })
        if(reason === 'respawn') home(); else setTimeout(home, 1100)
    }

    // chase camera while flying (folio-2025's View calls game.cameraOverride when it is set)
    camera(cam)
    {
        const s = this.state, fx = this.fx, dt = this.game.ticker.delta
        // FOV opens with speed and kicks on the afterburner; the camera hangs back a little more when fast
        const fovWant = 46 + Math.min(1, Math.max(0, (s.v - 25) / 55)) * 10 + fx.boost * 12
        fx.fov += (fovWant - fx.fov) * Math.min(1, dt * (fovWant > fx.fov ? 5 : 2))
        this.setFov(fx.fov)
        // hanging on the rope (JetTaxi), the camera stands farther back and higher and looks down toward you
        const carry = this.carry
        const back = 17 + Math.min(1, s.v / 80) * 4 + fx.boost * 2 + (carry ? 14 : 0)
        const want = this.position.clone().addScaledVector(this.forward, - back).addScaledVector(UP, carry ? 5 : 4.6)
        let ahead = 30
        // rolling out of the start hangar there is no room 17 m behind the jet (the back wall is 10 m behind where it
        // waits): the camera stays inside, over the mezzanine's walkway in front of the back wall and clear of the
        // office, higher and looking closer, and eases into the normal chase once it is past the mezzanine's edge
        // (x -6). The roof is hidden while the jet is inside (Hangar.js).
        const hx = this.position.x - HANGAR.x, hz = this.position.z - HANGAR.z
        if(s.ground && hx > - 12 && hx < 11.5 + back && Math.abs(hz) < 12.5)
        {
            const cx = want.x - HANGAR.x
            if(cx < - 6)
            {
                const raise = Math.min(1, (- 6 - cx) / 4)
                want.x = HANGAR.x + Math.max(- 10.4, cx)
                want.z = HANGAR.z + Math.min(11.4, Math.max(- 3.5, want.z - HANGAR.z))
                want.y += raise * 3
                ahead -= raise * 18
            }
        }
        const look = this.position.clone().addScaledVector(this.forward, ahead)
        if(carry) look.lerp(carry, 0.7)
        const k = this.chase.init ? Math.min(1, dt * 8) : 1
        this.chase.pos.lerp(want, k); this.chase.look.lerp(look, k); this.chase.init = true
        // never under the runway, the ground or the sea (rolling out of the hangar the camera eased down through the strip)
        const cp = this.chase.pos, floor = Math.max(this.groundAt(cp.x, cp.z), this.sea()) + 1.2
        if(cp.y < floor) cp.y = floor
        cam.position.copy(cp)
        cam.up.copy(UP).lerp(this.up, 0.35).normalize()
        cam.lookAt(this.chase.look)
        cam.up.copy(UP)
    }

    setFov(fov)
    {
        const v = this.game.view
        for(const c of [ v.camera, v.defaultCamera ]) if(Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix() }
    }
}
