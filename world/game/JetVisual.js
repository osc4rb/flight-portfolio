/* JetVisual.js — the jet's moving parts, after Bruno Simon's World/VisualVehicle.js (folio-2025, MIT), which does the
   same for his car. Our model (tools/blender-scripts/bake_models.py jet()) keeps every part that moves as its own node,
   pivoted on its hinge; its glTF extras give the hinge axis (`hinge`, in the model's space), how far it turns (`swing`),
   a strut's axis (`slide`) and a wheel's radius (`radius`). The rest pose is the gear down with its doors open, the
   canopy shut, the surfaces neutral and the nozzle closed. Each frame, from the jet's state:
   - stick: the ailerons, the all-moving stabilators (they roll too, as tailerons) and the rudders; on the ground the
     rudders and the nose wheel steer with A/D. When JetTaxi.js flies the jet they follow its bank and pitch
   - gear: Jet.js decides (gearDown); the doors open, then the legs swing down; going up the legs fold first and the
     doors shut behind them. In the air the struts hang out; a touchdown squashes them on a spring. The wheels spin with
     the ground speed and run down after take-off
   - flaps down with the gear, the airbrake on the spine opens while you brake, the nozzle petals open with the
     throttle, and the afterburner core glows from idle orange to his boost pink (his energy cells' colours)
   - the canopy is open while the jet stands empty and shuts a moment after you climb in; the boarding ladder hangs
     on the sill while it is open; the robot pilot, with the walker's own screen face (Face.js), sits in while you fly
   His look: the paint is his gradient material (a warm white, his redGradient) times the baked AO; the screens and the
   afterburner core are his emissive gradients; the lamps are JetLights.js's. The moving parts keep their own meshes:
   Batch.mergeStatic (Game.js) merges only meshes with the default onBeforeRender. */
import * as THREE from 'three/webgpu'
import { uniform, color, uv, mix, float, vertexColor, normalView, positionViewDirection } from 'three/tsl'
import { Game } from '../engine/Game.js'
import { MeshDefaultMaterial } from '../engine/Materials/MeshDefaultMaterial.js'
import { Spring } from './Juice.js'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const ease = (v, to, k) => v + (to - v) * Math.min(1, k)
const toward = (v, to, step) => v < to ? Math.min(to, v + step) : Math.max(to, v - step)
const keep = function() {}                                  // see the header: keeps a moving mesh out of mergeStatic

// his createGradient: a lit MeshDefaultMaterial mixed along v (the model's v runs from the top, 0, to the bottom, 1), times
// our baked AO
function paint(top, bottom)
{
    const m = new MeshDefaultMaterial({ colorNode: mix(color(top), color(bottom), uv().y).mul(vertexColor().rgb) })
    m.isMeshDefault = true
    m.emissive = new THREE.Color(0, 0, 0); m.emissiveIntensity = 0
    m.userData.ownGlow = true
    return m
}

// his createEmissiveGradient: colour A in the middle of the part's uv to B at its edge; `level` scales it each frame
function glow(a, b, intensity)
{
    const level = uniform(1), m = new THREE.MeshBasicNodeMaterial()
    m.colorNode = mix(color(a), color(b), uv().sub(0.5).length().mul(2).clamp(0, 1)).mul(intensity).mul(level)
    m.userData.level = level
    return m
}

// the canopy: a faint blue tint you see the pilot through, whitening and thickening toward the edges (fresnel)
function glass()
{
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
    const f = float(1).sub(normalView.dot(positionViewDirection).abs()).pow(2)
    m.colorNode = mix(color('#35506a'), color('#eaf6ff'), f)
    m.opacityNode = mix(float(0.14), float(0.75), f)
    return m
}

export class JetVisual
{
    constructor(jet)
    {
        this.game = Game.getInstance()
        this.jet = jet
        const parts = this.parts = {}
        jet.model.traverse(o => { if(o.name && !parts[o.name]) parts[o.name] = o })
        this.active = !!(parts.gearNose && parts.wheelNose)            // planes.js fallback: Jet.js's own gear stays
        if(!this.active) return

        this.setParts()
        if(!this.legs.length) { this.active = false; return }      // a model without its hinge extras: Jet.js's own gear stays
        this.setMaterials()
        this.setFlame()

        // the model has its own gear: Jet.js's three code legs go (its gear group stays, empty, for setGear)
        for(const c of [ ...jet.gear.children ]) c.removeFromParent()

        this.gearK = jet.gearK != null ? jet.gearK : 1        // 0 stowed .. 1 down; doors and legs are sequenced on it
        this.canopyK = 1; this.ladderK = 1; this.airbrakeK = 0; this.petalK = 0; this.flapK = 0
        this.ctl = { pitch: 0, roll: 0, steer: 0 }
        this.last = { bank: 0, pitch: 0 }
        this.spin = { nose: 0, main: 0, rate: 0 }
        this.ext = 0                                           // strut extension in the air (m)
        this.squash = new Spring(260, 12)
        this.pilotT = 0
        this.wasGround = true
        this.game.ticker.events.on('tick', () => this.update(), 2.7)
    }

    // every node with a hinge: its axis, its rest pose and how far it swings; its meshes are kept out of mergeStatic.
    // The extras are read from the loaded model: his Object3D.copy (engine/threejs-override.js) leaves userData out of
    // the clone Jet.js uses
    setParts()
    {
        this.h = {}
        const extras = {}, src = this.game.stage.models.jet
        if(src) src.scene.traverse(o => { if(o.name && !extras[o.name]) extras[o.name] = o.userData })
        for(const o of Object.values(this.parts))
        {
            const d = extras[o.name] || {}
            if(!d.hinge && !d.slide) continue
            this.h[o.name] = {
                o, axis: new THREE.Vector3().fromArray(d.hinge || [ 1, 0, 0 ]).normalize(), swing: d.swing || 0,
                slide: d.slide ? new THREE.Vector3().fromArray(d.slide).normalize() : null, radius: d.radius || 0.35,
                base: o.quaternion.clone(), pos: o.position.clone(),
            }
            o.traverse(c => { if(c.isMesh) c.onBeforeRender = keep })
        }
        this.list = (re) => Object.values(this.h).filter(p => re.test(p.o.name))
        this.legs = this.list(/^gear/)
        this.doors = this.list(/^door/)
        this.petals = this.list(/^petal/)
        this.oleos = this.list(/^oleo/)
        this.wheels = this.list(/^wheel/)
        this.q = new THREE.Quaternion()
    }

    // a part turned by angle about its hinge, from its rest pose
    turn(p, angle)
    {
        if(typeof p === 'string') p = this.h[p]
        if(!p) return
        p.o.quaternion.copy(p.base).multiply(this.q.setFromAxisAngle(p.axis, angle))
    }

    setMaterials()
    {
        const white = paint('#fff4e6', '#b4a598'), red = paint('#ff3a3a', '#721551')      // his whiteGradient (warmed) and redGradient
        this.screen = glow('#b8fff2', '#2fbfa8', 1.6)
        this.burner = glow('#fff1c8', '#ff3e00', 2.4)
        // the afterburner core goes from his orange to his boost pink and purple (emissivePurpleRadialGradient)
        this.boost = uniform(0)
        const core = mix(color('#fff1c8'), color('#ff3e00'), uv().sub(0.5).length().mul(2).clamp(0, 1))
        const pink = mix(color('#ffd6f4'), color('#7a3cff'), uv().sub(0.5).length().mul(2).clamp(0, 1))
        this.burner.colorNode = mix(core, pink, this.boost).mul(2.4).mul(this.burner.userData.level)
        const g = glass()
        const swap = { paintWhite: white, paintRed: red, glass: g, screen: this.screen, burner: this.burner }
        this.jet.model.traverse(c =>
        {
            if(!c.isMesh || !c.material) return
            const m = swap[c.material.name]
            if(m) { c.material = m; c.userData.keepMaterial = true }
            if(m === g || m === this.screen || m === this.burner) c.castShadow = false
            if(c.material.name === 'face') this.faceMesh = c
        })
    }

    // Jet.js's flame comes out of the nozzle (its cones were sized for the old airframe: a little narrower here)
    setFlame()
    {
        const j = this.jet, b = this.parts.burner
        if(!b || !j.flame) return
        j.group.updateMatrixWorld(true)
        const p = j.group.worldToLocal(b.getWorldPosition(new THREE.Vector3()))
        j.flame.position.set(p.x - 0.4, p.y, p.z)
        for(const c of j.flame.children) c.scale.set(1, 0.72, 0.72)
    }

    // the pilot's face is the walker's own (Face.js); its uv is laid across the plate as the walker's is
    setFace()
    {
        const w = this.game.walker, m = this.faceMesh
        if(!m || !w || !w.screen || !w.screen.texture) return false
        const geo = m.geometry, pos = geo.attributes.position
        geo.computeBoundingBox()
        const b = geo.boundingBox, uvs = new Float32Array(pos.count * 2)
        for(let i = 0; i < pos.count; i++)
        {
            uvs[i * 2] = (b.max.x - pos.getX(i)) / (b.max.x - b.min.x)          // seen from the front (it faces -z)
            uvs[i * 2 + 1] = (pos.getY(i) - b.min.y) / (b.max.y - b.min.y)
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
        m.material = new THREE.MeshBasicMaterial({ map: w.screen.texture })
        m.userData.keepMaterial = true; m.castShadow = false
        return true
    }

    update()
    {
        const g = this.game, j = this.jet, s = j.state
        const dt = Math.min(0.1, g.ticker.delta), dtj = g.ticker.deltaScaled * 0.5          // dtj: the jet's own clock (Jet.update)
        if(!this.faceSet) this.faceSet = this.setFace()
        const ground = s.ground && !j.floating, engine = s.pilot || !!j.auto

        // the stick: your input, or (JetTaxi flying) what the jet's bank and pitch are doing
        const manual = s.pilot && !j.auto && !(g.modes && g.modes.locked)
        const inp = manual ? j.input() : null
        const rate = (v, w) => clamp((v - w) / Math.max(dtj, 1e-3), - 1, 1)
        const roll = inp ? inp.roll : (ground ? 0 : rate(s.bank, this.last.bank) * 0.8)
        const pitch = inp ? inp.pitch : (ground ? 0 : rate(s.pitch, this.last.pitch) * 1.5)
        this.last.bank = s.bank; this.last.pitch = s.pitch
        const c = this.ctl
        c.roll = ease(c.roll, roll, dt * 9); c.pitch = ease(c.pitch, pitch, dt * 9)
        c.steer = ease(c.steer, ground && inp ? inp.roll : 0, dt * 7)
        this.turn('aileronL', c.roll * 0.42); this.turn('aileronR', - c.roll * 0.42)
        this.turn('stabL', - c.pitch * 0.3 + c.roll * 0.12); this.turn('stabR', - c.pitch * 0.3 - c.roll * 0.12)
        const rudder = ground ? c.steer * 0.4 : c.roll * 0.15
        this.turn('rudderL', rudder); this.turn('rudderR', rudder)

        // the gear: snapped down while it rolls, else down or up over 1.6 s
        if(ground && j.gearDown) this.gearK = 1
        else this.gearK = toward(this.gearK, j.gearDown ? 1 : 0, dt / 1.6)
        const legK = smooth(0.22, 1, this.gearK), doorK = smooth(0, 0.3, this.gearK)
        for(const p of this.legs) this.turn(p, p.swing * (1 - legK))
        for(const p of this.doors) this.turn(p, p.swing * (1 - doorK))

        // struts: out in the air, squashed by a touchdown; the nose wheel steers on the ground
        if(ground && !this.wasGround) this.squash.kick(1.6 + Math.min(2, Math.abs(j.touch ? j.touch.sink : 0) * 0.4))
        this.wasGround = ground
        this.ext = ease(this.ext, ground ? 0 : 0.1, dt * 6)
        const comp = clamp(this.squash.update(dt) * 0.6, - 0.05, 0.12)
        for(const p of this.oleos)
        {
            p.o.position.copy(p.pos).addScaledVector(p.slide, comp - this.ext)
            this.turn(p, /Nose/.test(p.o.name) ? - c.steer * 0.5 : 0)
        }

        // wheels: rolling with the ground speed, then running down in the air
        if(ground) this.spin.rate = s.v
        else this.spin.rate *= Math.exp(- 1.5 * dt)
        this.spin.dist = (this.spin.dist || 0) + this.spin.rate * dtj
        for(const p of this.wheels) this.turn(p, - this.spin.dist / p.radius)

        // flaps with the gear (clean on the ground once the jet stands empty), the airbrake on the brake
        this.flapK = ease(this.flapK, engine ? legK * (s.v < 70 ? 1 : 0) : 0, dt * 2)
        this.turn('flapL', this.flapK * 0.6); this.turn('flapR', this.flapK * 0.6)
        const braking = (inp && inp.brake && s.v > 3) || (j.rollout && s.v > 3)
        this.airbrakeK = ease(this.airbrakeK, braking ? 1 : 0, dt * 4)
        this.turn('airbrake', smooth(0, 1, this.airbrakeK) * (this.h.airbrake ? this.h.airbrake.swing : 1))

        // the nozzle opens with the throttle; the afterburner core glows
        const boost = j.fx ? j.fx.boost : 0
        this.petalK = ease(this.petalK, engine ? 0.15 + s.thr * 0.55 + boost * 0.3 : 0, dt * 3)
        for(const p of this.petals) this.turn(p, p.swing * this.petalK)
        this.burner.userData.level.value = engine ? 0.45 + s.thr * 0.9 + boost * 2.2 : 0.04
        this.boost.value = boost
        this.screen.userData.level.value = s.pilot ? 1 : 0.1

        // the canopy: open while it stands empty, shut a moment after you climb in; the ladder hangs while it is open
        this.pilotT = s.pilot ? this.pilotT + dt : 0
        const open = ground && s.v < 3 && (!s.pilot || this.pilotT < 0.7)
        this.canopyK = toward(this.canopyK, open ? 1 : 0, dt / 0.9)
        if(this.h.canopy) this.turn('canopy', smooth(0, 1, this.canopyK) * this.h.canopy.swing)
        const ladder = open && !s.pilot && s.v < 0.5 && this.canopyK > 0.6
        this.ladderK = toward(this.ladderK, ladder ? 1 : 0, dt / 0.5)
        const L = this.h.ladder
        if(L) { L.o.visible = this.ladderK > 0.01; this.turn(L, L.swing * (1 - smooth(0, 1, this.ladderK))) }

        // the pilot looks into the turn
        const P = this.h.pilot
        if(P) { P.o.visible = s.pilot; this.turn(P, - c.roll * 0.3) }
    }
}
