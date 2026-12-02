/* CarVisual.js — Bruno Simon's own car (folio-2025 static/vehicle/default.glb, MIT, copied to world/bruno/vehicle/vehicle.glb)
   on his PhysicsVehicle chassis (forward = +x), after his World/VisualVehicle.js:
   - the chassis follows the physics; four copies of his wheel container ride the physics wheels, with his easing (25/s),
     his suspension struts (scale = |wheel y| - 0.5), his steering smoothing (16/s), and wheels that lock while braking
   - his paint (redGradient: #ff3a3a to #721551 along the model's v) and his emissive radial gradients for the lamps
   - blinkers blink 0.8 s on, 0.8 s off while you steer; the stop lights and the orange back lights light when you brake,
     the back lights turn white when you reverse
   - boost: his energy cells drop in and the energy core turns purple (his boostAnimation), and two trails from the back
     corners (his Trails, at his -1.28, 0.1, ±0.55)
   - every wheel leaves a track (his Track(0.5, 'r'))
   Ours on top: night headlight beams and a pool of light (Look's nightUniform), running tail lights at night, and the
   landing juice: his spring squeak (Player.js), and on a real drop the body squashes, pitches and rolls on springs (the
   wheels stay on the ground), his camera roll kick, a dust ring, a shake and a leaf blast (Foliage.js).
   Cars.js may swap the body for a parked car's: its wheels use the older { node } form (updateLegacyWheels). */
import * as THREE from 'three/webgpu'
import { uniform, color, uv, float, vec4, mix, luminance, Fn, normalView, positionViewDirection } from 'three/tsl'
import { Game } from '../engine/Game.js'
import { MeshDefaultMaterial } from '../engine/Materials/MeshDefaultMaterial.js'
import { Spring } from './Juice.js'
import { Track, Trails } from './Tracks.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'

const REST = 0.513          // PhysicsVehicle's suspension length at rest
const remapClamp = (v, a, b, c, d) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return c + (d - c) * t }

// his createEmissiveGradient (Materials.js): colour A at the middle of the part's uv to B at the edge, normalised by
// luminance, times an intensity; `level` scales it each frame (bloom picks up anything over 1)
function emissiveGradient(a, b, intensity, normalize = true)
{
    const level = uniform(1), m = new THREE.MeshBasicNodeMaterial({ transparent: true })
    let mixed = mix(color(a), color(b), uv().sub(0.5).length().mul(2))
    if(normalize) mixed = mixed.div(luminance(mixed))
    const game = Game.getInstance()
    m.outputNode = Fn(() =>
    {
        const out = vec4(mixed.mul(intensity).mul(level), 1).toVar()
        if(game.reveal && game.reveal.position2Uniform) out.rgb.assign(MeshDefaultMaterial.revealDiscardNodeBuilder(game, out))
        return out
    })()
    m.fog = false
    m.userData.level = level
    return m
}

// his createGradient: a lit MeshDefaultMaterial, mixed along v
function gradient(a, b)
{
    const m = new MeshDefaultMaterial({ colorNode: mix(color(a), color(b), uv().y) })
    m.isMeshDefault = true
    m.emissive = new THREE.Color(0, 0, 0); m.emissiveIntensity = 0
    m.userData.ownGlow = true
    return m
}

export class CarVisual
{
    constructor()
    {
        this.game = Game.getInstance()
        this.group = new THREE.Group()           // the chassis pose
        this.tilt = new THREE.Group()            // the body tilts on this; the wheels, beams, pool and trails stay on the chassis
        this.wheelGroup = new THREE.Group()
        this.wheels = []
        this.spin = 0
        this.steer = 0
        this.squash = new Spring(200, 10)
        this.pitch = new Spring(160, 9)          // landing kick: nose down (rad about the chassis z)
        this.roll = new Spring(140, 8)           // ... and a roll toward the side it was sliding (rad about x)
        this.dustT = 0
        this.blink = { t: 0, on: false }
        this.boostMix = 0
        this.night = uniform(0)
        this.game.scene.add(this.group)
        this.group.add(this.tilt, this.wheelGroup)

        const src = this.game.stage.models.vehicle
        if(src) this.setModel(src.scene.clone(true))
        else this.setFallback()
        this.setBeams()
        this.setTracks()
        this.setTrails()

        this.game.ticker.events.on('tick', () => this.update(), 6.5)
    }

    setFallback()
    {
        const holder = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.8, 1.7), new THREE.MeshLambertMaterial({ color: '#ff3a3a' }))
        holder.add(body); this.tilt.add(holder)
        this.holder = holder; this.model = holder; this.parts = {}; this.ownWheels = this.wheels = []
        const dummy = emissiveGradient('#ffffff', '#ffffff', 1, false)
        this.lamps = { head: dummy, stop: dummy, back: dummy, reverse: dummy, blinker: dummy }
        this.headBox = new THREE.Box3(new THREE.Vector3(1.2, - 0.1, - 0.7), new THREE.Vector3(1.3, 0.1, 0.7))
    }

    setModel(scene)
    {
        // his parts, by name (VisualVehicle.setParts)
        const parts = {}, names = [ 'bodyPainted', 'chassis', 'blinkerLeft', 'blinkerRight', 'stopLights', 'backLights', 'headlights', 'wheelContainer', 'cell1', 'cell2', 'cell3', 'energy', 'common' ]
        scene.traverse(c =>
        {
            for(const n of names) if(new RegExp('^' + n, 'i').test(c.name) && !parts[n]) parts[n] = c
            if(c.isMesh) { c.castShadow = true; c.receiveShadow = true }
            const map = c.isMesh && c.material && c.material.map
            if(map) { map.minFilter = THREE.NearestFilter; map.magFilter = THREE.NearestFilter; map.generateMipmaps = false }   // his palette: nearest, or the swatches bleed
        })
        this.parts = parts

        // materials: the paint, the lamps (one material each, so a level never reaches another), the energy core
        const red = gradient('#ff3a3a', '#721551')
        this.lamps = {
            head: emissiveGradient('#ff8641', '#ff3e00', 1.7),
            blinker: emissiveGradient('#ff8641', '#ff3e00', 1.7),
            stop: emissiveGradient('#ff5a4a', '#ff0000', 1.7),
            back: emissiveGradient('#ff8641', '#ff3e00', 1.7),
            reverse: emissiveGradient('#ffffff', '#666666', 2.2, false),
        }
        const lampOn = (o, m) => { if(!o) return; o.traverse(c => { if(c.isMesh) { c.material = m; c.userData.keepMaterial = true; c.castShadow = false } }) }
        lampOn(parts.headlights, this.lamps.head)
        lampOn(parts.blinkerLeft, this.lamps.blinker); lampOn(parts.blinkerRight, this.lamps.blinker)
        lampOn(parts.stopLights, this.lamps.stop)
        lampOn(parts.backLights, this.lamps.back)
        for(const k of [ 'blinkerLeft', 'blinkerRight', 'stopLights', 'backLights' ]) if(parts[k]) parts[k].visible = false
        if(parts.bodyPainted) { parts.bodyPainted.material = red; parts.bodyPainted.userData.keepMaterial = true }
        // his boost animation: the energy core mixes from its dark grey to his emissivePurpleRadialGradient
        this.boostUniform = uniform(0)
        if(parts.energy)
        {
            const base = new MeshDefaultMaterial({ colorNode: color('#2b2620') })
            const glow = mix(color('#454bbc'), color('#ff2eb4'), uv().sub(0.5).length().mul(2)), glowN = glow.div(luminance(glow)).mul(1.7)
            base.outputNode = mix(base.outputNode, vec4(glowN, 1), this.boostUniform)
            base.isMeshDefault = true; base.emissive = new THREE.Color(0, 0, 0); base.userData.ownGlow = true
            parts.energy.material = base; parts.energy.userData.keepMaterial = true
        }
        scene.traverse(c => { if(c.isMesh && /^emissivePurple/.test(c.material.name)) { c.material = emissiveGradient('#454bbc', '#ff2eb4', 1.7); c.userData.keepMaterial = true; c.castShadow = false } })

        // the body: his chassis node at the origin (the physics chassis centre). Game.js merges this.model's still meshes
        // into one draw per material, so the cells (they move on boost) hang off the tilt group beside it, same transform
        const holder = new THREE.Group(), chassis = parts.chassis
        chassis.position.set(0, 0, 0); chassis.rotation.set(0, 0, 0)
        this.cells = [ parts.cell1, parts.cell2, parts.cell3 ].filter(Boolean)
        const cellGroup = new THREE.Group()
        for(const c of this.cells) cellGroup.add(c)
        holder.add(chassis)
        this.tilt.add(holder, cellGroup)
        this.holder = holder
        this.model = holder
        this.cellGroup = cellGroup
        this.group.updateMatrixWorld(true)
        this.headBox = new THREE.Box3().setFromObject(parts.headlights || chassis)

        // the wheels (setWheels): four copies of his container, the left ones (+z here) turned round
        const items = this.game.physicalVehicle.wheels.items, src = parts.wheelContainer
        src.parent && src.parent.remove(src)
        this.ownWheels = this.wheels = items.map((it, i) =>
        {
            const container = src.clone(true)
            const w = { container, physical: i, front: it.basePosition.x > 0, flip: it.basePosition.z > 0 }
            container.traverse(c => { if(/^wheelSuspension/.test(c.name)) w.suspension = c; if(/^wheelCylinder/.test(c.name)) w.cylinder = c })
            w.cylinder.position.set(0, 0, 0)
            container.position.set(it.basePosition.x, - REST, it.basePosition.z)
            if(w.flip) container.rotation.y = Math.PI
            this.wheelGroup.add(container)
            return w
        })
    }

    // a still copy for Cars.js (the truck parked while you drive another car)
    parkedCopy()
    {
        const g = new THREE.Group()
        // the wheels are skinned (Game.js, Batch.mergeSkinned): SkeletonUtils gives the copy its own bones, so it stays still
        g.add(this.holder.clone(true), this.cellGroup ? this.cellGroup.clone(true) : new THREE.Group(), cloneSkinned(this.wheelGroup))
        return g
    }

    // two soft cones from the headlights and a pool of light on the ground ahead: additive, by night only
    setBeams()
    {
        const opacity = this.beamOpacity = uniform(0)
        const beam = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
        const along = uv().y                                         // 1 at the lamp, 0 at the far end
        const edge = normalView.dot(positionViewDirection).abs().pow(1.6)
        beam.colorNode = color('#ffe2b0')
        beam.opacityNode = along.pow(2.2).mul(edge).mul(opacity).mul(0.2)
        const length = 10, cone = new THREE.ConeGeometry(2.0, length, 24, 1, true)
        cone.translate(0, - length / 2, 0)                           // apex at the origin, opening along -y
        cone.rotateZ(Math.PI / 2)                                    // ... now along +x
        this.beams = []
        const b = this.headBox, x = b.max.x, y = (b.min.y + b.max.y) / 2, z = Math.max(0.3, (b.max.z - b.min.z) / 2 * 0.75)
        for(const s of [ - 1, 1 ])
        {
            const m = new THREE.Mesh(cone, beam)
            m.position.set(x + 0.05, y, s * z)
            m.rotation.z = - 0.12                                    // a little down toward the road
            m.renderOrder = 2; m.frustumCulled = false; m.castShadow = false
            m.userData.keepMaterial = true; m.userData.noReveal = true
            this.group.add(m); this.beams.push(m)
        }
        const pool = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
        const d = uv().sub(0.5).mul(2)
        pool.colorNode = color('#ffdca0')
        pool.opacityNode = float(1).sub(d.length()).clamp(0, 1).pow(1.5).mul(opacity).mul(0.32)
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), pool)
        plane.rotation.x = - Math.PI / 2
        plane.position.set(6.2, - REST - 0.38, 0)
        plane.renderOrder = 2; plane.castShadow = false; plane.userData.keepMaterial = true; plane.userData.noReveal = true
        this.group.add(plane); this.pool = plane
    }

    setTracks()
    {
        const tracks = this.game.tracks
        this.tracks = tracks && tracks.add ? this.game.physicalVehicle.wheels.items.map(() => tracks.add(new Track(0.5, 'r'))) : []
    }

    // his boost trails, from the two back corners
    setTrails()
    {
        this.trails = new Trails({ head: '#fff6cf', tail: '#ff2eb4', strength: 5, radius: 0.09 })
        this.trailRefs = [ - 0.55, 0.55 ].map(z => { const o = new THREE.Object3D(); o.position.set(- 1.28, 0.1, z); this.group.add(o); return { ref: o, item: this.trails.create() } })
    }

    update()
    {
        const g = this.game, v = g.physicalVehicle, p = g.player, dt = g.ticker.delta, dts = g.ticker.deltaScaled
        this.group.position.copy(v.position)
        this.group.quaternion.copy(v.quaternion)

        // landing squash, and dust from the back wheels when it digs in
        const j = g.juice
        if(v.wheels && v.wheels.justTouchedCount > 1) g.sound && g.sound.springs(v.wheels.justTouchedCount)   // his Player.js
        if(v.wheels && v.wheels.justTouchedCount >= 2 && this.wasAir > 0.25)
        {
            const k = Math.min(1, this.wasAir / 1.2)
            this.squash.kick(- 3 - k * 6)
            this.pitch.kick(- (0.5 + k * 1.3))
            const side = new THREE.Vector3(0, 0, 1).applyQuaternion(v.quaternion), lat = v.velocity && dts > 0 ? v.velocity.dot(side) / dts : 0
            this.roll.kick(Math.max(- 1, Math.min(1, lat / 5)) * (0.4 + k * 1.1))
            const ground = v.position.clone().setY(v.position.y - 0.9)
            if(j) { j.ring(ground, 10 + Math.round(k * 10), '#e9dfc6', 4 + k * 3); j.shake(0.1 + k * 0.35) }
            if(k > 0.25 && g.view.roll) g.view.roll.kick(k * 0.5)
            const leaves = g.ambience && g.ambience.leaves; if(leaves) leaves.explode(ground, 2.5 + k * 3, 6 + k * 10)
            g.sound && g.sound.land(k)
        }
        this.wasAir = v.wheels && v.wheels.inContactCount === 0 ? (this.wasAir || 0) + dt : 0
        const sq = Math.max(- 0.18, Math.min(0.15, this.squash.update(dt) * 0.25))
        if(this.holder) this.holder.scale.set(1 + sq * 0.4, 1 + sq, 1 + sq * 0.4)
        if(this.cellGroup) this.cellGroup.scale.copy(this.holder.scale)
        this.tilt.rotation.set(Math.max(- 0.12, Math.min(0.12, this.roll.update(dt))), 0, Math.max(- 0.15, Math.min(0.1, this.pitch.update(dt))))
        const driving = g.mode === 'drive'
        if(j && driving && v.wheels && v.wheels.inContactCount >= 2)
        {
            const fast = (v.speed || 0) > 6, boost = p.boosting > 0.5, brake = p.braking > 0.5 && (v.speed || 0) > 3
            this.dustT -= dt
            if((fast || boost || brake) && this.dustT <= 0)
            {
                this.dustT = boost ? 0.035 : 0.07
                const back = new THREE.Vector3(- 1.2, - 0.85, (Math.random() > 0.5 ? 1 : - 1) * 0.75).applyQuaternion(v.quaternion).add(v.position)
                j.dust(back, 1, { size: 0.45 + (boost ? 0.25 : 0), up: 0.6, spread: 0.3, life: 0.8 })
            }
        }

        // wheels: his steering smoothing, spin (locked while braking without throttle), his suspension easing and struts
        const locked = p.braking > 0.5 && Math.abs(p.accelerating) < 0.1
        if(!locked) this.spin += (v.goingForward ? 1 : - 1) * v.speed * dts / 0.42
        this.steer += (p.steering * v.steeringAmplitude - this.steer) * Math.min(1, dts * 16)
        this.wheelGroup.visible = this.wheels === this.ownWheels
        if(this.wheels !== this.ownWheels) this.updateLegacyWheels()
        else this.wheels.forEach(w =>
        {
            const pw = v.wheels.items[w.physical]
            const len = pw && pw.suspensionLength != null ? pw.suspensionLength : REST
            const y = Math.min(pw.basePosition.y - len, - 0.5)
            w.container.position.y += (y - w.container.position.y) * Math.min(1, 25 * dts)
            if(w.suspension) w.suspension.scale.y = Math.max(0.001, Math.abs(w.container.position.y) - 0.5)
            w.cylinder.rotation.z = w.flip ? this.spin : - this.spin
            w.container.rotation.y = (w.flip ? Math.PI : 0) + (w.front ? this.steer : 0)
        })
        const contact = new THREE.Vector3()
        this.tracks.forEach((t, i) =>
        {
            const pw = v.wheels.items[i]
            if(pw && pw.inContact && pw.contactPoint) contact.copy(pw.contactPoint)
            else contact.copy(v.position)
            t.update(contact, !!(pw && pw.inContact))
        })
        if(g.tracks && g.tracks.focusPoint) { const f = g.modes ? g.modes.activePosition() : v.position; g.tracks.focusPoint.set(f.x, f.z); g.tracks.focusHeight = f.y }

        // lights (his: stop and back lights on the brake, the back lights white in reverse; ours: tail lights by night)
        const look = g.look, night = look ? look.nightUniform.value : 0
        this.night.value = night
        const L = this.lamps, P = this.parts, braking = p.braking > 0.5, reversing = !braking && p.accelerating < - 0.1
        L.head.userData.level.value = 1 + night * 1.6
        if(P.stopLights) P.stopLights.visible = braking || night > 0.05
        L.stop.userData.level.value = braking ? 1 : 0.35 + night * 0.25
        if(P.backLights)
        {
            P.backLights.visible = braking || reversing
            const want = reversing ? L.reverse : L.back
            P.backLights.traverse(c => { if(c.isMesh && c.material !== want) c.material = want })
        }
        // blinkers: his 0.8 s on and off while a turn is held, finishing the last on before they stop
        const turning = driving && Math.abs(p.steering) > 0.3
        if(turning && !this.blink.running) { this.blink.running = true; this.blink.on = true; this.blink.t = 0 }
        if(this.blink.running)
        {
            this.blink.t += dt
            if(this.blink.t >= 0.8) { this.blink.t = 0; this.blink.on = !this.blink.on; if(!turning && !this.blink.on) this.blink.running = false }
        }
        if(turning) this.blink.side = p.steering > 0 ? 'left' : 'right'
        if(P.blinkerLeft) P.blinkerLeft.visible = this.blink.running && this.blink.on && this.blink.side === 'left'
        if(P.blinkerRight) P.blinkerRight.visible = this.blink.running && this.blink.on && this.blink.side === 'right'
        this.beamOpacity.value = night
        const lit = night > 0.01; if(this.pool.visible !== lit) { this.pool.visible = lit; for(const b of this.beams) b.visible = lit }   // by day they add nothing: not drawn

        // boost: his cells and energy core (boostAnimation: 1.2/s, eased out by a power of 7)
        this.boostMix = Math.max(0, Math.min(1, this.boostMix + (driving && p.boosting > 0.5 ? 1 : - 1) * dts * 1.2))
        this.boostUniform.value = 1 - Math.pow(1 - this.boostMix, 7)
        const [ c1, c2, c3 ] = this.cells || []
        if(c1) c1.position.y = remapClamp(this.boostMix, 0, 0.6, 0.2, 0)
        if(c3) c3.position.y = remapClamp(this.boostMix, 0.2, 0.8, 0.2, 0)
        if(c2) c2.position.y = remapClamp(this.boostMix, 0.4, 1, 0.2, 0)

        // boost trails
        const boosting = driving && v.goingForward && p.boosting > 0.5 && p.accelerating > 0
        for(const t of this.trailRefs) { t.ref.getWorldPosition(t.item.position); t.item.alpha = boosting ? 1 : 0 }
    }

    // a swapped-in car's wheels (Cars.js): { node, base, baseY, lift, physical, front, axle, cx, cz }
    updateLegacyWheels()
    {
        const g = this.game, v = g.physicalVehicle
        const qs = new THREE.Quaternion(), qy = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
        for(const w of this.wheels)
        {
            const pw = v.wheels.items[w.physical]
            const len = pw && pw.inContact && pw.suspensionLength != null ? pw.suspensionLength : 0.88
            const lift = Math.max(- 0.36, Math.min(0.3, REST - len))
            w.lift += (lift - w.lift) * Math.min(1, 25 * g.ticker.deltaScaled)
            w.node.position.y = w.baseY + w.lift - (w.cx * Math.sin(this.tilt.rotation.z) - w.cz * Math.sin(this.tilt.rotation.x))
            qs.setFromAxisAngle(w.axle, - this.spin)
            qy.setFromAxisAngle(up, w.front ? this.steer : 0)
            w.node.quaternion.copy(w.base).premultiply(qs).premultiply(qy)
        }
    }
}
