/* Lanterns.js — standing lanterns you can knock over, after folio-2025's World/Lanterns.js (Bruno Simon, MIT). His are
   light dynamic Rapier bodies: one 0.7 x 1 x 0.7 m cuboid, mass 0.1, friction 0.7, asleep until touched, floating
   up in water (waterGravityMultiplier -1), a metal hit sound on contacts over a force of 10, drawn as one instanced
   group. Ours: his lantern model (lantern.glb), its glass glows at
   night (Look's nightUniform, bright enough for the bloom), and a lantern that was knocked over stands back at its
   spot 40 s after it last moved once you are 30 m away. They flank the doors, stand by the résumé people and ring the
   plaza. His pole lights (poleLights.glb) stand round the plaza and along the paths out of it: fixed bodies, lit at night. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { PropSet, baseParts, glassMaterial } from './Props.js'
import { PLAZA, STOPS } from './Stage.js'

const HALF = { x: 0.35, y: 0.5, z: 0.35 }     // his collider: 0.7 x 1 x 0.7
const BACK = 40                               // s still before it stands up again
const AWAY = 30                               // m: only when you are this far

export class Lanterns
{
    constructor()
    {
        this.game = Game.getInstance()
        this.list = []
        this.setPoleLights()
        const spots = this.spots()
        if(!spots.length || !this.game.stage.models.lanterns) return
        this.setMeshes(spots.length)
        spots.forEach((s, i) => this.add(s, i))
        this.m = new THREE.Matrix4(); this.pm = new THREE.Matrix4(); this.s = new THREE.Vector3(1, 1, 1)
        this.list.forEach((l, i) => this.write(l, i))
        this.game.ticker.events.on('tick', () => this.update(), 4.5)       // right after Objects (4) copies the bodies
    }

    // where they stand: either side of every door on the ground, beside each résumé person, and round the plaza
    spots()
    {
        const g = this.game, st = g.stage, out = []
        const free = (x, z) => out.every(o => Math.hypot(o.x - x, o.z - z) > 1.2)
        for(const d of (g.room && g.room.doors) || [])
        {
            if(!d.front || !d.obj) continue
            const o = d.obj.position
            if(Math.abs(o.y - st.height(o.x, o.z)) > 0.3) continue                     // a door up on a floor or underground
            const face = d.face || 0, fx = Math.sin(face), fz = Math.cos(face), sx = Math.cos(face), sz = - Math.sin(face)
            const side = d.room ? 1.7 : 1.3
            for(const k of [ - 1, 1 ])
            {
                const x = d.front.x - fx * 0.8 + sx * side * k, z = d.front.z - fz * 0.8 + sz * side * k
                if(free(x, z)) out.push({ x, z, yaw: face })
            }
        }
        for(const s of (g.stations && g.stations.list) || [])
        {
            // toward the square and to one side, the side away from the lamp (x + 3.2, z + 3.2)
            const fx = - Math.sin(s.face), fz = - Math.cos(s.face), sx = fz, sz = - fx      // behind them (away from the road and its pad), to one side
            const pick = [ 1, - 1 ].map(k => ({ x: s.x + fx * 2.6 + sx * 2.6 * k, z: s.z + fz * 2.6 + sz * 2.6 * k }))
                .sort((a, b) => Math.min(Math.hypot(b.x - s.x - 4, b.z - s.z - 1), Math.hypot(b.x - s.x - 3.2, b.z - s.z - 3.2)) - Math.min(Math.hypot(a.x - s.x - 4, a.z - s.z - 1), Math.hypot(a.x - s.x - 3.2, a.z - s.z - 3.2)))[0]
            if(free(pick.x, pick.z)) out.push({ ...pick, yaw: Math.atan2(fx, fz) })
        }
        // between the plaza's benches (Stage.setStreet puts them at k / 6 turns + 0.26 rad, 13.5 m out)
        for(let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.26 + Math.PI / 6, x = PLAZA.x + Math.cos(a) * 12, z = PLAZA.z + Math.sin(a) * 12; if(!st.nearRoad(x, z, 6)) out.push({ x, z, yaw: - a }) }
        return out
    }

    // his PoleLights: tall fixed lamps round the plaza and along the ring road's outer edge, lit at night
    setPoleLights()
    {
        const g = this.game, st = g.stage, gltf = st.models.poleLights; if(!gltf) return
        const out = []
        const free = (x, z) => out.every(o => Math.hypot(o.x - x, o.z - z) > 14) && !st.nearRoad(x, z, 2.2)
        for(let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + 0.2, x = PLAZA.x + Math.cos(a) * 17, z = PLAZA.z + Math.sin(a) * 17; if(!st.nearRoad(x, z, 4)) out.push({ x, z, yaw: - a }) }
        // along the paths out of the square (Stage.planRoads), every 22 m on alternate sides, inside the town's ground
        for(const r of st.roads || [])
        {
            let run = 11, side = 1
            for(let i = 1; i < r.points.length; i++)
            {
                const [ ax, az ] = r.points[i - 1], [ bx, bz ] = r.points[i], l = Math.hypot(bx - ax, bz - az) || 1
                run += l
                if(run < 22) continue
                run = 0; side = - side
                const nx = - (bz - az) / l, nz = (bx - ax) / l, o = r.width / 2 + 1.1, x = bx + nx * o * side, z = bz + nz * o * side
                if(Math.hypot(x - PLAZA.x, z - PLAZA.z) < 24 || STOPS.some(s => Math.hypot(x - s.road[0], z - s.road[1]) < 15) || !free(x, z)) continue     // the whole loop, clear of the stops
                out.push({ x, z, yaw: Math.atan2(nx * side, nz * side) })
            }
        }
        this.poles = new PropSet(gltf, out, { fixed: true, glass: glassMaterial(g), collider: h => [ 0.2, h[1], 0.2 ] })
    }

    setMeshes(n)
    {
        // his lantern.glb: a frame in the palette material and a light (emissive) part; each part's matrix is kept
        const { parts, box } = baseParts(this.game.stage.models.lanterns)
        this.parts = parts
        this.drop = new THREE.Matrix4().makeTranslation(0, - HALF.y - box.min.y, 0)          // its feet on the body's floor
        const frame = parts.find(p => !p.glow), light = parts.find(p => p.glow)
        this.frames = new THREE.InstancedMesh(frame.geometry, frame.material, n)
        this.frames.castShadow = true; this.frames.receiveShadow = true
        this.frames.frustumCulled = false
        this.frames.instanceMatrix.setUsage(THREE.StaticDrawUsage)

        // the glass: warm by day, a bright lamp at night
        this.glass = new THREE.InstancedMesh(light.geometry, glassMaterial(this.game), n)
        this.glass.userData.keepMaterial = true
        this.glass.frustumCulled = false
        this.glass.instanceMatrix.setUsage(THREE.StaticDrawUsage)
        this.frame = frame; this.light = light

        this.game.scene.add(this.frames, this.glass)
        this.game.look.convert(this.frames)                    // made after look.convert(): convert it here
    }

    add(s, i)
    {
        const g = this.game, y = g.stage.height(s.x, s.z) + HALF.y + 0.02
        const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw || 0)
        const visual = new THREE.Object3D()                    // Objects copies the body into this; we copy it into the instances
        visual.position.set(s.x, y, s.z); visual.quaternion.copy(rotation)
        const lantern = { i, visual, home: new THREE.Vector3(s.x, y, s.z), still: 0 }
        lantern.object = g.objects.add(
            { model: visual, parent: null, updateMaterials: false, castShadow: false, receiveShadow: false },
            {
                type: 'dynamic',
                position: { x: s.x, y, z: s.z },
                rotation,
                friction: 0.7,
                mass: 0.1,
                sleeping: true,
                colliders: [ { shape: 'cuboid', parameters: [ HALF.x, HALF.y, HALF.z ], category: 'object' } ],
                waterGravityMultiplier: - 1,
                contactThreshold: 10,
                onCollision: (force, position) => this.hit(force, position),
            }
        )
        this.list.push(lantern)
    }

    // his hitMetal group: volume x remapClamp(force, 5, 20, 0, 1)^2, fading out over 20 m from you
    hit(force, position)
    {
        const g = this.game, snd = g.sound; if(!snd) return
        const me = g.modes ? g.modes.activePosition() : g.walker.position
        const far = position ? Math.hypot(position.x - me.x, position.z - me.z) : 0
        const f = Math.min(1, Math.max(0, (force - 5) / 15)), k = f * f * Math.max(0, 1 - far / 20)
        if(k > 0.02) snd.metal(k)
    }

    write(l, i)
    {
        this.m.compose(l.visual.position, l.visual.quaternion, this.s).multiply(this.drop)
        this.frames.setMatrixAt(i, this.pm.copy(this.m).multiply(this.frame.matrix)); this.glass.setMatrixAt(i, this.pm.copy(this.m).multiply(this.light.matrix))
    }

    update()
    {
        const g = this.game, dt = g.ticker.delta
        const me = g.modes ? g.modes.activePosition() : g.walker.position
        let dirty = false
        for(const l of this.list)
        {
            const body = l.object.physical.body
            const awake = !body.isSleeping() && body.isEnabled()
            if(awake || l.object.needsUpdate) { this.write(l, l.i); dirty = true }
            // knocked over or carried off: back at its spot after a while, unseen
            const moved = l.visual.position.distanceTo(l.home) > 0.6 || this.s.set(0, 1, 0).applyQuaternion(l.visual.quaternion).y < 0.9
            this.s.set(1, 1, 1)
            l.still = awake ? 0 : l.still + dt
            if(moved && l.still > BACK && Math.hypot(me.x - l.home.x, me.z - l.home.z) > AWAY && !l.object.reseting)
            {
                l.still = 0
                g.objects.resetObject(l.object)
                g.ticker.wait(1, () => { l.visual.position.copy(l.home); l.visual.quaternion.copy(l.object.physical.initialState.rotation); this.write(l, l.i); this.frames.instanceMatrix.needsUpdate = this.glass.instanceMatrix.needsUpdate = true })
            }
        }
        if(dirty) { this.frames.instanceMatrix.needsUpdate = true; this.glass.instanceMatrix.needsUpdate = true }
    }
}
