/* Treasure.js — a pirate chest hidden in a ring of Bruno's bushes, off the paths. Walking or driving into the bushes
   rustles them; close to the chest E opens the lid with a creak, a gold doubloon (skull and crossbones) pops out
   spinning with sparkles, hangs in the air for a moment, then flies into the robot. The robot answers with a pirate line
   (Walker.react 'treasure', site.js world.robot.treasure) and the 'treasure' achievement unlocks. The chest stays open;
   a visitor who already found it (the achievement is stored) finds it open.
   Models: world/models/chest.glb (nodes Body and Lid, the Lid's origin is its hinge) and token.glb, built in Blender by
   tools/blender-scripts/bake_models.py. The bushes are Props.makeBushes, his leaf clumps. Words: site.js world.places.chest
   (the point's label), world.prompts.chest (E) and world.robot.treasure. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { makeBushes } from './Props.js'

export const CHEST = { x: 87, z: 50 }                       // off the roads and the places, found by looking
const NEAR = 3.3                                            // m from the chest: E opens it
const OPEN_ANGLE = 1.95                                     // rad the lid turns back
const BUSH_COLORS = [ '#b4b536', '#d8cf3b' ]                // as Stage.js
// the bushes round it, in the chest's frame (x to its right, z toward the camera corner): [ x, z, size ]
const RING = [ [ - 0.1, - 1.15, 1.1 ], [ - 1.55, 0.05, 0.9 ], [ 1.55, 0.15, 0.9 ], [ - 0.95, 1.3, 0.6 ], [ 0.95, 1.35, 0.55 ] ]

export class Treasure
{
    constructor()
    {
        const g = this.game = Game.getInstance(), M = g.stage.models
        this.words = (g.site.world || {})
        this.opened = false
        this.last = 0
        this.lid = 0                                        // current lid angle, 0 closed
        this.lidTo = 0
        this.token = null
        this.hint = 3
        const y = g.stage.height(CHEST.x, CHEST.z)
        this.position = new THREE.Vector3(CHEST.x, y, CHEST.z)
        this.yaw = Math.PI / 4                              // the front faces the camera corner
        this.setChest(M.chest, y)
        this.setBushes(y)
        g.ticker.events.on('tick', () => this.update(), 9.7)
        if(g.achievements && g.achievements.done && g.achievements.done.has('treasure')) { this.opened = true; this.lid = this.lidTo = OPEN_ANGLE; this.applyLid() }
    }

    setChest(src, y)
    {
        const g = this.game
        const group = this.group = new THREE.Group()
        group.position.copy(this.position); group.rotation.y = this.yaw
        if(src)
        {
            const model = src.scene.clone(true)
            model.traverse(c => { if(c.isMesh) { c.castShadow = true; c.receiveShadow = true } })
            this.lidNode = model.getObjectByName('Lid')
            group.add(model)
        }
        g.scene.add(group)
        g.objects.add(null, { type: 'fixed', friction: 0.5, colliders: [ { shape: 'cuboid', parameters: [ 0.46, 0.18, 0.29 ], position: { x: this.position.x, y: y + 0.18, z: this.position.z }, rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw) } ] })
    }

    // his bush clumps in a ring round the chest; each keeps its own matrix so a rustle can be played over it
    setBushes(y)
    {
        const g = this.game, c = Math.cos(this.yaw), s = Math.sin(this.yaw)
        // the chest's frame: its front (local +z) points to (sin yaw, cos yaw) in the world, its right (local +x) to (cos yaw, - sin yaw)
        const spots = RING.map(([ x, z, k ]) =>
        {
            const wx = this.position.x + x * c + z * s, wz = this.position.z - x * s + z * c
            return [ wx, g.stage.height(wx, wz), wz, k ]
        })
        this.bushes = makeBushes(g.stage.cameraDirection(), spots, BUSH_COLORS)
        this.bushes.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        this.bush = spots.map(([ x, , z, k ], i) =>
        {
            const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3()
            this.bushes.getMatrixAt(i, m); m.decompose(p, q, sc)
            return { x, z, r: 0.95 * k + 0.35, p, q, s: sc, amp: 0, t: 0, from: 0 }
        })
    }

    near(p) { return Math.hypot(p.x - this.position.x, p.z - this.position.z) < NEAR }

    applyLid() { if(this.lidNode) this.lidNode.rotation.x = - this.lid }

    open()
    {
        const g = this.game, now = performance.now()
        if(this.opened || now - this.last < 1500) return
        this.last = now; this.opened = true
        this.lidTo = OPEN_ANGLE
        this.creak()
        this.popIn = 0.5                                    // s until the doubloon leaves the chest
        g.achievements && g.achievements.unlock && g.achievements.unlock('treasure')
    }

    // the lid's hinge: a rising wooden groan, then a low thump when it stops
    creak()
    {
        const s = this.game.sound; if(!s) return
        s.tone({ type: 'sawtooth', f0: 95, f1: 230, a: 0.02, d: 0.55, peak: 0.045 })
        s.tone({ type: 'square', f0: 160, f1: 310, a: 0.05, d: 0.45, peak: 0.02, delay: 0.08 })
        s.tone({ type: 'sine', f0: 120, f1: 50, d: 0.18, peak: 0.12, delay: 0.55 })
    }

    // the doubloon leaves the chest: up and spinning with sparkles, then it hangs a moment and flies to the robot
    pop()
    {
        const g = this.game, src = g.stage.models.token
        const from = this.position.clone(); from.y += 0.6
        g.juice && g.juice.sparkle(from, 26)
        g.juice && g.juice.sparkle(from, 14, '#ffffff')
        g.sound && g.sound.chime()
        g.walker && g.walker.react('treasure')
        let obj = null
        if(src)
        {
            obj = src.scene.clone(true)
            obj.traverse(c => { if(c.isMesh) { c.castShadow = true } })
            g.scene.add(obj)
            g.look && g.look.convert(obj)
            obj.position.copy(from)
        }
        this.token = { obj, t: 0, from, spin: Math.random() * 6 }
    }

    update()
    {
        const g = this.game, dt = Math.min(g.ticker.delta || 0.016, 0.1)
        if(!g.modes) return
        if(!this.wrapped) this.wrap()
        const me = g.modes.activePosition()
        // the lid
        if(this.lid !== this.lidTo)
        {
            this.lid += (this.lidTo - this.lid) * Math.min(1, dt * 5)
            if(Math.abs(this.lidTo - this.lid) < 0.004) this.lid = this.lidTo
            this.applyLid()
        }
        // a glint of gold through the leaves while you are on the same side of the island
        if(!this.opened && Math.hypot(me.x - this.position.x, me.z - this.position.z) < 40 && (this.hint -= dt) < 0)
        {
            this.hint = 4 + Math.random() * 3
            g.juice && g.juice.sparkle(this.position.clone().add(new THREE.Vector3(0, 0.9, 0)), 3)
        }
        if(this.popIn > 0 && (this.popIn -= dt) <= 0) this.pop()
        this.rustle(dt, me)
        this.fly(dt)
    }

    // bushes shake when something moves through them: the robot on foot, the truck, the jet low over them
    rustle(dt, me)
    {
        const g = this.game, v = g.physicalVehicle && g.physicalVehicle.position
        const moves = [ [ g.walker.position, g.mode === 'foot' ? g.walker.speed : 0 ], [ v, g.physicalVehicle ? g.physicalVehicle.speed || 0 : 0 ] ]
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3()
        let dirty = false
        for(const b of this.bush)
        {
            for(const [ p, speed ] of moves)
                if(p && speed > 0.8 && b.t <= 0.12 && Math.hypot(p.x - b.x, p.z - b.z) < b.r)
                {
                    b.amp = Math.min(1, 0.45 + speed * 0.06); b.t = 0.6
                    if(g.juice) g.juice.leaves(new THREE.Vector3(b.x, b.p.y + 0.8, b.z), 3 + Math.round(b.amp * 4))
                    g.sound && g.sound.gate && g.sound.gate('bush', 350) && g.sound.burst && g.sound.burst({ type: 'bandpass', f0: 2400, f1: 900, q: 0.9, d: 0.12, peak: 0.05 })
                    this.shaken = true
                }
            if(b.t <= 0 && b.amp === 0) continue
            b.t = Math.max(0, b.t - dt)
            const k = b.t / 0.6, w = Math.sin((0.6 - b.t) * 34) * k * k * b.amp
            if(b.t === 0) b.amp = 0
            e.set(w * 0.09, 0, w * 0.07); q.setFromEuler(e); q.premultiply(b.q)
            const sq = 1 + w * 0.06
            this.bushes.setMatrixAt(this.bush.indexOf(b), m.compose(b.p, q, s.copy(b.s).multiplyScalar(sq)))
            dirty = true
        }
        if(dirty) this.bushes.instanceMatrix.needsUpdate = true
    }

    // the token: pops up, spins, hangs, then flies to the robot
    fly(dt)
    {
        const T = this.token; if(!T) return
        const g = this.game, o = T.obj
        T.t += dt
        const RISE = 0.8, HANG = 2.2, FLY = 0.55
        const to = g.modes.activePosition().clone(); to.y += g.mode === 'foot' ? 1.3 : 2
        let y = T.from.y, x = T.from.x, z = T.from.z, scale = 1, spin = 10
        if(T.t < RISE)
        {
            const k = T.t / RISE
            y += Math.sin(k * Math.PI / 2) * 1.5; scale = 0.4 + 0.6 * Math.min(1, k * 2)
            if(Math.random() < 0.5 && g.juice) g.juice.sparkle(new THREE.Vector3(x, y, z), 1)
        }
        else if(T.t < RISE + HANG)
        {
            y += 1.5 + Math.sin((T.t - RISE) * 3) * 0.08; spin = 5
            if(Math.random() < 0.08 && g.juice) g.juice.sparkle(new THREE.Vector3(x, y, z), 2)
        }
        else if(T.t < RISE + HANG + FLY)
        {
            const k = (T.t - RISE - HANG) / FLY, e = k * k * (3 - 2 * k)
            x += (to.x - x) * e; z += (to.z - z) * e; y = y + 1.5 + (to.y - y - 1.5) * e; scale = 1 - 0.5 * e; spin = 14
        }
        else
        {
            if(o) g.scene.remove(o)
            g.juice && g.juice.sparkle(to, 30)
            g.sound && g.sound.pop && g.sound.pop(true)
            this.token = null
            return
        }
        T.spin += dt * spin
        if(o) { o.position.set(x, y, z); o.rotation.set(0, T.spin, 0.12); o.scale.setScalar(scale) }
    }

    // E: on foot, close to the chest. Wrapped over Modes.action the way Cars.js does, so the prompt and
    // InteractivePoints see it first (a flag on the action tells InteractivePoints which point is open)
    wrap()
    {
        const g = this.game, m = g.modes, orig = m.action.bind(m)
        this.wrapped = true
        m.action = () =>
        {
            if(!this.opened && !m.locked && g.mode === 'foot' && this.near(g.walker.position))
                return { label: (this.words.prompts || {}).chest, chest: true, run: () => this.open() }
            return orig()
        }
    }
}
