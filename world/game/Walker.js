/* Walker.js — the person you play on foot: a Kenney character (CC0) on a Rapier kinematic character controller.
   Ours, in the style of the engine: runs on the same ticker (deltaScaled), reads the same Inputs actions, and hands
   the camera its position the way folio-2025's Player does for the car. Footsteps sound by what is underfoot (grass,
   paved, floor boards, sand), read from the grass mask Grass.js bakes; the ground leaves read `velocity`. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { Inputs } from '../engine/Inputs/Inputs.js'
import { Spring } from './Juice.js'
import { R_LAND, HANGAR, coastR } from './Stage.js'
import { Face, INK } from './Face.js'

// what each event does to the face (Face.js) and how often its line may come (site.js world.robot[kind])
const REACT = {
    ouch:  { face: 'ouch',  hold: 2.4, urgent: true, cooldown: 4 },     // an explosion right by you
    boom:  { face: 'shock', hold: 1.8, cooldown: 10 },                  // one a little further off
    crash: { face: 'dizzy', hold: 3.2, urgent: true, cooldown: 3 },     // the jet hit something with you aboard
    splash:{ face: 'wet',   hold: 3.2, urgent: true, cooldown: 3 },     // the jet went into the sea
    bail:  { face: 'shock', hold: 2.2, urgent: true, cooldown: 4 },
    glide: { face: 'happy', hold: 2.4, cooldown: 8 },                   // the glider down on land
    wet:   { face: 'wet',   hold: 3,   cooldown: 8 },                   // the glider down in the sea
    coin:  { face: 'happy', hold: 1.2, cooldown: 25, chance: 0.5 },
    fall:  { face: 'ouch',  hold: 1.6, cooldown: 14 },                  // a hard landing on foot
    fast:  { face: 'grin',  hold: 3,   cooldown: 30 },                  // the truck flat out
    door:  { face: 'happy', hold: 2,   cooldown: 20 },                  // going in at a door
    treasure: { face: 'grin', hold: 3.5, urgent: true, cooldown: 5 },   // the pirate chest
    zap:   { face: 'dizzy', hold: 3,   urgent: true, cooldown: 3 },     // struck by lightning (Weather.strike)
    lap:   { face: 'grin',  hold: 3,   urgent: true, cooldown: 5 },
    fastLap: { face: 'grin', hold: 3.5, urgent: true, cooldown: 5 },
    call:  { face: 'happy', hold: 1.8, cooldown: 10 },                  // J: the jet is on its way (JetTaxi.js)
    rope:  { face: 'grin',  hold: 2.6, urgent: true, cooldown: 5 },     // hanging from the jet's rope
    letgo: { face: 'shock', hold: 2,   urgent: true, cooldown: 4 },     // letting go of it in the air
    dropoff: { face: 'happy', hold: 2.4, cooldown: 8 },                 // set down beside a place
    wreck: { face: 'grin',  hold: 3,   urgent: true, cooldown: 5 },     // the called truck pulls up after hitting things (TruckCall.js)
}

export class Walker
{
    constructor()
    {
        this.game = Game.getInstance()
        this.position = this.game.respawns.getDefault().position.clone().add(new THREE.Vector3(- 4, 0, 2))
        this.velocityY = 0
        this.yaw = 0
        this.speed = 0
        this.velocity = new THREE.Vector3()        // m/s, from the last move (Foliage.js GroundLeaves pushes leaves with it)
        this.vel = new THREE.Vector2(); this._want = new THREE.Vector2()   // the walking velocity on the ground (x, z), per scaled second
        this.travel = null                          // the heading the keys ask for, while they do
        this.grounded = false
        this.active = true
        this.squash = new Spring(260, 13)        // + stretches tall, - squashes flat
        this.lean = new Spring(120, 16)
        this.stepPhase = 0
        this.airTime = 0
        this.target = null                        // click-to-go: { point, done }
        this.kindAt = {}; this.lastLine = {}; this.fastT = 0     // react(): when each kind last spoke, its last line

        this.frame = { key: '', theta: 0 }          // the camera azimuth the held keys are read against (readMove)
        this.jumpAt = - 99                          // when Space was last pressed (ticker seconds): a tap between two frames still counts
        this.groundedAt = - 99                      // when the feet were last on something (a jump just after walking off an edge still counts)
        this.stepOff = 0                            // the model's lag behind a step up, so steps and kerbs read as a lift, not a pop

        this.setBody()
        this.setModel()
        this.game.inputs.addActions([ { name: 'jump', categories: [ 'wandering' ], keys: [ 'Keyboard.Space', 'Gamepad.triangle' ] } ])
        this.game.inputs.events.on('jump', (action) => { if(action.active) this.jumpAt = this.game.ticker.elapsed })
        this.game.ticker.events.on('tick', () => this.update(), 2.5)
    }

    setBody()
    {
        const R = this.game.RAPIER, world = this.game.physics.world
        this.half = 0.45; this.radius = 0.35
        this.body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(this.position.x, this.position.y, this.position.z))
        this.collider = world.createCollider(R.ColliderDesc.capsule(this.half, this.radius).setCollisionGroups(this.game.physics.categories.object), this.body)
        this.controller = world.createCharacterController(0.05)
        this.controller.enableAutostep(0.45, 0.2, true)
        this.controller.enableSnapToGround(0.4)
        this.controller.setMaxSlopeClimbAngle(50 * Math.PI / 180)
        this.controller.setApplyImpulsesToDynamicBodies(true)
        this.controller.setCharacterMass(1.5)
    }

    // the robot's screen face (Face.js): a framed plane on the front of the torso box, unlit so it reads from the
    // 15-30 m camera, kept out of look.convert()
    setFace(model)
    {
        const torso = model.getObjectByName('torso'); if(!torso) return
        this.screen = new Face(256)
        torso.geometry.computeBoundingBox()
        const b = torso.geometry.boundingBox, w = (b.max.x - b.min.x) * 0.74
        const face = new THREE.Mesh(new THREE.PlaneGeometry(w, w), new THREE.MeshBasicMaterial({ map: this.screen.texture }))
        face.position.set((b.min.x + b.max.x) / 2, b.max.y - w / 2 - (b.max.y - b.min.y) * 0.08, b.max.z + 0.01)
        face.userData.keepMaterial = true
        torso.add(face)
        this.face = face
    }

    // something happened: the face changes for a moment and, unless it spoke a moment ago, the robot says a line from
    // site.js world.robot[kind] in its own bubble (never the same line twice in a row). Lines are rate-limited: one
    // every 6 s at most and each kind once per `cooldown`; the urgent ones (hits, crashes) only wait 1.5 s.
    react(kind, at)
    {
        const R = REACT[kind]; if(!R) return
        const g = this.game, now = performance.now() / 1000
        this.screen && this.screen.set(R.face, R.hold || 2.2)
        if(at && g.stations && g.stations.note) g.stations.note(kind, at)
        const lines = (((g.site || {}).world || {}).robot || {})[kind]
        if(!lines || !lines.length || (R.chance && Math.random() > R.chance)) return
        const since = now - (this.saidAt || - 99)
        if(since < (R.urgent ? 1.5 : 6) || now - (this.kindAt[kind] || - 99) < (R.cooldown || 12)) return
        if(g.hud.bubbleBusy && g.hud.bubbleBusy() && !R.urgent) return          // a person is talking
        let i = Math.floor(Math.random() * lines.length)
        if(lines.length > 1 && (i === this.lastLine[kind] || lines[i] === this.lastText)) i = (i + 1 + Math.floor(Math.random() * (lines.length - 1))) % lines.length
        this.lastLine[kind] = i; this.lastText = lines[i]; this.saidAt = now; this.kindAt[kind] = now
        this.lookT = Math.max(this.lookT || 0, R.hold || 2.2)                                       // turn the face to the camera
        g.hud.me(lines[i], INK, 0.72)
        this.screen && this.screen.talk(lines[i].length * 0.026 + 0.1)
    }

    // events that no other module reports: a fast truck run, going in at a door; and the robot's bubble follows it
    watch(dt)
    {
        const g = this.game, v = g.physicalVehicle
        if(g.mode === 'drive' && v && v.speed > 15) { if((this.fastT += dt) > 1.2) { this.fastT = - 20; this.react('fast') } }
        else if(this.fastT > 0) this.fastT = 0
        else if(this.fastT < 0) this.fastT = Math.min(0, this.fastT + dt)
        const busy = !!(g.portal && g.portal.busy)
        if(busy && !this.portalBusy && g.mode === 'foot') this.react('door')
        this.portalBusy = busy
        if(this.screen) this.screen.update(g.ticker.delta)
        // the robot's bubble, over whatever it is in
        if(g.hud.meOn && g.hud.meOn())
        {
            const p = (g.modes ? g.modes.activePosition() : this.position).clone(); p.y += g.mode === 'foot' ? 1.25 : g.mode === 'fly' ? 3 : 2.4
            const cam = g.view.camera; cam.matrixWorldInverse.copy(cam.matrixWorld).invert()
            p.project(cam)
            g.hud.meAt(p.z < 1 ? (p.x + 1) / 2 : null, (1 - p.y) / 2)
        }
    }

    setModel()
    {
        this.group = new THREE.Group()
        this.game.scene.add(this.group)
        this.body3 = new THREE.Group()                // squash, stretch and lean happen on this inner group
        this.group.add(this.body3)
        const src = this.game.stage.models.character
        if(!src)
        {
            const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.9, 4, 8), new THREE.MeshLambertMaterial({ color: '#f2c94c' }))
            m.position.y = 0.8; this.body3.add(m); return
        }
        const model = src.scene.clone(true)
        const box = new THREE.Box3().setFromObject(model), s = box.getSize(new THREE.Vector3()), k = 1.45 / s.y
        model.scale.setScalar(k); model.position.y = - box.min.y * k
        model.traverse(c => { if(c.isMesh) { c.castShadow = true; c.receiveShadow = true; c.userData.noSnow = true } })
        this.body3.add(model)
        this.setFace(model)
        this.mixer = new THREE.AnimationMixer(model)
        const clips = src.animations || [], find = (re) => clips.find(c => re.test(c.name))
        this.clips = { idle: find(/idle/i), walk: find(/walk/i), run: find(/sprint|run/i) || find(/walk/i), jump: find(/jump/i), fall: find(/fall/i) || find(/jump/i) }
        this.actions = {}
        for(const [ key, clip ] of Object.entries(this.clips)) if(clip) this.actions[key] = this.mixer.clipAction(clip)
        this.play('idle')
        this.clipNames = clips.map(c => c.name)
    }

    play(name)
    {
        if(!this.actions || this.current === name) return
        const next = this.actions[name] || this.actions.idle; if(!next) return
        const prev = this.current && this.actions[this.current]
        next.reset().setEffectiveWeight(1).fadeIn(0.15).play()
        if(prev && prev !== next) prev.fadeOut(0.15)
        this.current = name
    }

    // what the feet are on: 'floor' (standing on something above the terrain: a hangar storey, a step), 'grass',
    // 'sand' (the beach) or 'paved' (roads, the plaza, the runway, house floors: no grass in Grass.js's mask)
    surface()
    {
        const f = this.feet(), st = this.game.stage, h = st.height(f.x, f.z)
        if(f.y - 0.1 - h > 0.35) return 'floor'
        const hx = f.x - HANGAR.x, hz = f.z - HANGAR.z
        if(hx > - 11.5 && hx < 13.5 && hz > - 12.5 && hz < 12.5) return 'paved'          // the start hangar's concrete floor and apron (Hangar.js)
        const map = this.game.grass && this.game.grass.map, img = map && map.image
        let grass
        if(img && img.data)
        {
            const TE = 210, n = img.width                                       // TE must match Grass.js and Stage.js
            const i = Math.floor((f.x + TE) / (2 * TE) * n), j = Math.floor((f.z + TE) / (2 * TE) * n)
            if(i < 0 || j < 0 || i >= n || j >= n) return 'sand'
            grass = THREE.DataUtils.fromHalfFloat(img.data[(i + j * n) * 4 + 1]) > 0.05
        }
        else grass = !st.nearRoad(f.x, f.z, 4.8)
        return grass ? 'grass' : h < 0.2 || (h < 0.9 && Math.hypot(f.x, f.z) > coastR(f.x, f.z) - 6) ? 'sand' : 'paved'     // Grass.js's sand test
    }

    feet() { return new THREE.Vector3(this.position.x, this.position.y - this.half - this.radius + 0.1, this.position.z) }

    // put the walker somewhere (getting out of a vehicle, respawning)
    moveTo(position, yaw = this.yaw)
    {
        this.position.copy(position)
        this.body.setTranslation(position, true)
        this.body.setNextKinematicTranslation(position)
        this.yaw = yaw; this.velocityY = 0; this.speed = 0; this.moved = 0; this.velocity.set(0, 0, 0); this.vel.set(0, 0); this.travel = null
        this.grounded = false; this.airTime = 0; this.stepOff = 0; this.target = null; this.jumpAt = - 99
        this.look = 0; this.still = 0; if(this.body3) this.body3.rotation.y = 0
        this.group.position.set(position.x, position.y - this.half - this.radius, position.z)
        this.group.rotation.set(0, yaw + Math.PI / 2, 0)
    }

    // moveTo for a jump across the map (respawn, a fall off the world): the camera cuts there instead of gliding
    // through everything in between, and starts behind you
    teleport(position, yaw = this.yaw)
    {
        this.moveTo(position, yaw)
        const g = this.game, f = g.view.focusPoint
        if(g.mode === 'foot') { f.trackedPosition.copy(position); f.smoothedPosition.copy(position); f.position && f.position.copy(position) }
        g.chase && g.chase.reset()
    }

    // a spot near `from` where the capsule fits (getting out of the truck beside a wall): the first clear one of
    // `candidates`, else `from` raised a little
    clearSpot(candidates, from)
    {
        const w = this.game.physics.world, R = this.game.RAPIER
        const shape = new R.Capsule(this.half, this.radius), rot = { x: 0, y: 0, z: 0, w: 1 }
        const solid = c => c !== this.collider && !c.isSensor()
        for(const p of candidates)
        {
            const hit = w.intersectionWithShape({ x: p.x, y: p.y, z: p.z }, rot, shape, undefined, undefined, undefined, undefined, solid)
            if(!hit) return p
        }
        return from.clone().setY(from.y + 1.6)
    }

    // walk on your own towards a point (a click on a person, the truck or the jet), then run `done`
    goTo(point, done)
    {
        this.target = { point: point.clone(), done, t: 0 }
    }

    setActive(active)
    {
        this.active = active
        this.group.visible = active
        this.collider.setEnabled(active)
    }

    // movement direction from keys, gamepad or the touch nipple, relative to the camera
    readMove()
    {
        const a = this.game.inputs.actions, move = new THREE.Vector2()
        if(a.get('forward').active) move.y += 1
        if(a.get('backward').active) move.y -= 1
        if(a.get('right').active) move.x += 1
        if(a.get('left').active) move.x -= 1
        const pad = this.game.inputs.gamepad.joysticks.left
        if(pad.active) move.set(pad.safeX, - pad.safeY)
        let mag = Math.min(1, move.length())
        // The keys are read against the camera as it was when you pressed them. The chase camera swings round behind
        // you while you move (Chase.js); read against the live camera, A or D alone (or S, or W with A) walked a
        // circle, because every bit of swing turned "right" a bit further round. A new key, a new stick direction or
        // your own drag of the camera takes the camera as it is now.
        const live = this.game.view.spherical.theta, ch = this.game.chase
        const key = mag > 0.05 ? (pad.active ? 'p' + Math.round(Math.atan2(move.y, move.x) / (Math.PI / 8)) : move.x + ',' + move.y) : ''
        if(key !== this.frame.key || !key || !(ch && ch.on) || ch.free > 0) { this.frame.key = key; this.frame.theta = live }
        const theta = this.frame.theta
        let dir = null
        if(mag > 0.05) { move.normalize(); const fx = - Math.sin(theta), fz = - Math.cos(theta), rx = Math.cos(theta), rz = - Math.sin(theta); dir = new THREE.Vector2(fx * move.y + rx * move.x, fz * move.y + rz * move.x) }
        const nipple = this.game.inputs.nipple
        if(this.game.inputs.mode === Inputs.MODE_TOUCH && nipple.active && nipple.progress > 0)
        {
            // the nipple's targetAngle is already a world direction: atan2(dz, dx) from the walker to the touch
            dir = new THREE.Vector2(Math.cos(nipple.targetAngle), Math.sin(nipple.targetAngle)); mag = Math.min(1, nipple.progress * 1.4)
        }
        return { dir, mag }
    }

    // The sea and the ponds: you wade in up to the waist and no further. Without this the robot walked on along the
    // seabed under the water until the terrain ended and it fell off the world. Along the shore you slide instead of
    // stopping; walking back to shallower water is always allowed. Only on the ground (a pier or a deck is not checked)
    wade(desired)
    {
        const g = this.game, st = g.stage, water = g.water
        if(!water || !st || !st.height) return
        const p = this.position, wl = water.surfaceElevation, MAX = 0.9
        if(p.y - this.half - this.radius - st.height(p.x, p.z) > 0.5) return
        if(Math.hypot(desired.x, desired.z) < 1e-5) return
        const d0 = wl - st.height(p.x, p.z)
        const ok = (x, z, band = 0) =>
        {
            const l = Math.hypot(x, z), k = (l + this.radius) / l               // look one body radius past the step
            const d = wl - st.height(p.x + x * k, p.z + z * k)
            return d <= MAX + band || d <= d0 - 0.002
        }
        if(ok(desired.x, desired.z)) return
        // keep only the part of the step along the shore: drop what heads down the seabed's slope
        const e = 0.5, gx = st.height(p.x + e, p.z) - st.height(p.x - e, p.z), gz = st.height(p.x, p.z + e) - st.height(p.x, p.z - e), gl = Math.hypot(gx, gz)
        if(gl > 1e-4)
        {
            const nx = - gx / gl, nz = - gz / gl, into = desired.x * nx + desired.z * nz, l0 = Math.hypot(desired.x, desired.z)
            if(into > 0) { desired.x -= into * nx; desired.z -= into * nz }
            // past the limit already (a curving shore): lean a little toward the beach while sliding, so it never creeps deeper
            if(d0 > MAX) { desired.x -= nx * l0 * 0.3; desired.z -= nz * l0 * 0.3 }
            if(Math.hypot(desired.x, desired.z) > 1e-5 && ok(desired.x, desired.z, Math.max(0, d0 - MAX) + 0.03)) return
        }
        desired.x = 0; desired.z = 0
    }

    update()
    {
        this.watch(this.game.ticker.delta)
        if(!this.active) { this.velocity.set(0, 0, 0); if(this.mixer) this.mixer.update(this.game.ticker.delta); return }
        const dt = this.game.ticker.deltaScaled, a = this.game.inputs.actions, locked = this.game.modes && this.game.modes.locked
        let { dir, mag } = locked ? { dir: null, mag: 0 } : this.readMove()
        if(dir) this.target = null                                     // any key or stick cancels click-to-go
        if(this.target && !locked)
        {
            const t = this.target, dx = t.point.x - this.position.x, dz = t.point.z - this.position.z, l = Math.hypot(dx, dz)
            t.t += dt
            // walking into something on the way (a railing, a wall): give up after a second without progress rather
            // than marching on the spot until the 12 s timeout
            if(t.best === undefined || l < t.best - 0.3) { t.best = l; t.stall = 0 } else t.stall = (t.stall || 0) + this.game.ticker.delta
            if(l < 2.6 || t.t > 12 || t.stall > 1) { this.target = null; if(l < 4) t.done && t.done() }
            else { dir = new THREE.Vector2(dx / l, dz / l); mag = 1 }
        }
        const run = !locked && a.get('boost').active
        const target = dir ? (run ? 5.2 : 2.6) * mag : 0
        // You move the way you pressed, at once; the body turns to that way on its own. Moving along the body's facing
        // made every start and turn an arc from wherever the body pointed (and the camera follows that heading).
        const vel = this.vel
        if(dir) vel.lerp(this._want.set(dir.x * target, dir.y * target), Math.min(1, dt * 9))
        else vel.multiplyScalar(1 - Math.min(1, dt * 9))
        this.speed = vel.length()
        this.travel = dir ? Math.atan2(- dir.y, dir.x) : null           // the heading you asked for (Chase.js follows it)
        // a body turned to the camera (standing still) becomes the facing the moment you move, so it turns once, the
        // short way, to where you go, instead of walking off with its face to the camera while the offset fades
        if(dir && this.look) { this.yaw = Math.atan2(Math.sin(this.yaw + this.look), Math.cos(this.yaw + this.look)); this.look = 0; this.body3.rotation.y = 0 }
        if(dir) { let d = this.travel - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 12) }
        // standing still for a moment, the robot turns its face to the camera
        this.still = dir ? 0 : (this.still || 0) + dt
        if(this.still > 1.2 && this.active && !this.game.chaseOn)
        {
            const c = this.game.view.camera.position, want = Math.atan2(- (c.z - this.position.z), c.x - this.position.x)
            let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.yaw += d * Math.min(1, dt * 3)
        }

        // gravity + jump
        // A press is caught by its event, so a quick tap between two frames still jumps; it is kept for 0.15 s, so a
        // press just before landing jumps on landing; and for 0.12 s after walking off an edge you can still jump
        const j = this.game.juice, snd = this.game.sound, now = this.game.ticker.elapsed
        if(this.grounded) this.groundedAt = now
        if(!locked && now - this.jumpAt < 0.15 && now - this.groundedAt < 0.12 && this.velocityY <= 0)
        {
            this.velocityY = 5.2; this.grounded = false; this.jumpAt = - 99; this.groundedAt = - 99
            this.squash.kick(7); snd && snd.jump(); j && j.dust(this.feet(), 4, { size: 0.35, up: 0.4 })
        }
        this.velocityY = Math.max(this.velocityY - 9.81 * dt, - 30)

        const fx = Math.cos(this.yaw), fz = - Math.sin(this.yaw)
        // On the ground only a token push down (Rapier snaps to the ground only when the move points down): the old
        // 0.5-0.8 m/s push was slid along any slope or the road's camber, and walking across one drifted 3-8° downhill
        const glued = this.grounded && this.velocityY <= 0
        const desired = { x: vel.x * dt, y: glued ? - 0.002 : this.velocityY * dt, z: vel.y * dt }
        this.wade(desired)
        this.controller.computeColliderMovement(this.collider, desired)
        const m = this.controller.computedMovement()
        const p = this.body.translation()
        const next = { x: p.x + m.x, y: p.y + m.y, z: p.z + m.z }
        this.body.setNextKinematicTranslation(next)
        if(dt > 0) this.velocity.set(m.x / dt, m.y / dt, m.z / dt)
        // how fast the feet really go (walking into a wall or the sea's edge: no walking on the spot)
        const moved = dt > 0 ? Math.min(this.speed, Math.hypot(m.x, m.z) / dt) : 0
        this.moved = (this.moved || 0) + (moved - (this.moved || 0)) * Math.min(1, this.game.ticker.delta * 12)
        if(this.velocityY > 0 && desired.y > 0.001 && m.y < desired.y * 0.5) this.velocityY = 0       // head against a ceiling: fall now, don't hang there
        // a step up (a stair, a kerb, a prop) lifts the capsule in one frame; the model follows over a few frames.
        // Slopes rise less than the 50° climb limit per metre walked, so they never lag
        const rise = m.y - Math.hypot(m.x, m.z) * 1.2
        if(this.grounded && rise > 0.04) this.stepOff = Math.max(- 0.5, this.stepOff - m.y)
        const wasGrounded = this.grounded, fall = this.velocityY
        this.grounded = this.controller.computedGrounded()
        if(!this.grounded) this.airTime += dt
        if(this.grounded && !wasGrounded && this.airTime > 0.18)
        {
            const k = Math.min(1, Math.max(0, (- fall - 2) / 10))
            this.squash.kick(- 3 - k * 6); snd && snd.land(k)
            j && (j.ring(this.feet(), 8 + Math.round(k * 10), '#e9dfc6', 2.5 + k * 3), k > 0.5 && j.shake(k * 0.25))
            if(k > 0.55) this.react('fall')
        }
        if(this.grounded) this.airTime = 0
        if(this.grounded && this.velocityY < 0) this.velocityY = - 0.5
        // bumping into trees and houses makes them wobble
        if(j && this.speed > 1.2) for(let i = 0; i < this.controller.numComputedCollisions(); i++)
        {
            const c = this.controller.computedCollision(i), w = c && c.collider && j.byCollider.get(c.collider.handle)
            if(w) j.bump(w, this.position, this.speed * 1.1)
        }

        // fell off the world: back to the start, the camera with you
        if(next.y < - 6) { const M = this.game.modes; this.teleport(M ? M.home() : this.game.respawns.getDefault().position.clone(), M && this.game.hangar ? this.game.hangar.startYaw() : this.yaw); return }

        const rdt = this.game.ticker.delta
        this.stepOff *= Math.max(0, 1 - rdt * 14)
        if(!this.grounded) this.stepOff = Math.max(this.stepOff, - 0.05)
        this.position.set(next.x, next.y, next.z)
        this.group.position.set(next.x, next.y - this.half - this.radius + this.stepOff, next.z)
        this.group.rotation.set(0, this.yaw + Math.PI / 2, 0)          // all three: the glider's bank and pitch must not stay on

        // squash and stretch (volume kept roughly constant) and a lean into the run
        const sq = Math.max(- 0.35, Math.min(0.3, this.squash.update(rdt) * 0.6))
        this.body3.scale.set(1 - sq * 0.5, 1 + sq, 1 - sq * 0.5)
        this.lean.target = Math.min(0.22, this.speed * 0.03) + (target - this.speed) * 0.02
        this.body3.rotation.x = this.lean.update(rdt)
        // the face looks at you: standing still for a while, or when something just happened, the body (not the yaw,
        // so the chase camera stays put) turns to the camera, and turns back as soon as you move
        this.lookT = Math.max(0, (this.lookT || 0) - rdt)
        const look = !dir && this.speed < 0.3 && !locked && this.grounded && (this.still > 3 || this.lookT > 0)
        let off = 0
        if(look) { const c = this.game.view.camera.position; off = Math.atan2(- (c.z - next.z), c.x - next.x) - this.yaw; off = Math.atan2(Math.sin(off), Math.cos(off)) }
        let dl = off - (this.look || 0); dl = Math.atan2(Math.sin(dl), Math.cos(dl))
        this.look = (this.look || 0) + dl * Math.min(1, rdt * (look ? 5 : 12))
        this.body3.rotation.y = this.look

        // footsteps: a puff and a tap twice per stride
        const v = this.moved
        if(this.grounded && v > 0.6)
        {
            this.stepPhase += rdt * (v > 3.6 ? 3.2 : 2.2) * Math.max(0.7, v / (v > 3.6 ? 5.2 : 2.6))
            if(this.stepPhase >= 1)
            {
                this.stepPhase -= 1
                snd && snd.step(v > 3.6, this.surface(), v)
                if(j && v > 3.6) j.dust(this.feet(), 2, { size: 0.3, up: 0.3, spread: 0.4, life: 0.5 })
            }
        }

        // animation
        if(!this.grounded && this.velocityY > 0.5) this.play('jump')
        else if(!this.grounded && this.velocityY < - 3) this.play('fall')
        else if(v > 3.6) this.play('run')
        else if(v > 0.3) this.play('walk')
        else this.play('idle')
        if(this.mixer) this.mixer.update(this.game.ticker.delta * (this.current === 'walk' || this.current === 'run' ? Math.max(0.6, v / (this.current === 'run' ? 5.2 : 2.6)) : 1))

        // camera + touch joystick follow the walker
        if(this.game.mode === 'foot')
        {
            this.game.view.focusPoint.trackedPosition.copy(this.position); this.game.view.focusPoint.trackedPosition.y += this.stepOff
            this.game.inputs.nipple.setCoordinates(this.position.x, this.position.y - 0.8, this.position.z, Math.atan2(fz, fx))
        }
    }
}
