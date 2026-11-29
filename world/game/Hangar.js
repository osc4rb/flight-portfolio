/* Hangar.js — where you start: a two-storey hangar at the runway's west end (our Blender model, starthangar.glb).
   You wake in the office upstairs, open its door (E), take the stairs down past the truck and the computer, and the
   jet faces the open front with the runway straight ahead. The truck leaves by its own roll-up door in the near wall,
   which rolls up when you drive up to it from either side.
   While you are inside, the roof goes and the near wall thins to a few dots (and the office's front walls while you
   are upstairs), so the camera at its fixed corner sees everything. The fade is a screen-door dither over the whole
   part, not the small hole round you that the houses use (Look.holeNode), because the whole floor should show.
   The colliders are boxes from the same numbers the model was built to (model-local metres: +x the open front, +z
   toward the camera, floor top at y 0; tools/blender-scripts/bake_models.py → starthangar). */
import * as THREE from 'three/webgpu'
import { uniform, step, fract, sin, dot, vec2, screenCoordinate } from 'three/tsl'
import { Game } from '../engine/Game.js'
import { MeshDefaultMaterial } from '../engine/Materials/MeshDefaultMaterial.js'
import { HANGAR } from './Stage.js'

const DOOR = { hinge: [ - 9.5, 3.6, - 4 ], width: 1 }       // the office door, opening toward the mezzanine (+z)
const NEAR = 1.8                                             // m from the door's middle: E opens it
const TRUCK_DOOR = { x0: - 4, x1: 0, top: 3.6, z: 11.92 }    // the roll-up opening in the near wall
const ROLL = 1.3                                             // s to roll up or down
// the parts that fade, when (any of: inside, upstairs, under the mezzanine), and how far (0 hides it)
// Owner, 28 Nov night: less see-through. The camera now sits low and behind you inside the walls, so the walls and the
// mezzanine stay solid; the roof goes only while the jet rolls out under the chase camera, and the office's front walls
// thin while you are up in the office (the camera cannot fit inside it).
const FADES = [ [ 'Roof', [ 'fly' ], 0 ], [ 'WallNear', [ 'inside' ], 1 ], [ 'TruckDoor', [ 'inside' ], 1 ],
    [ 'OfficeFront', [ 'upstairs' ], 0.15 ], [ 'Mezzanine', [ 'under' ], 1 ] ]
const HIDE_FAR = false
const KEEP_R = 45                                            // m: outside this from the hangar, the world is hidden while you are inside

export class Hangar
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        this.origin = new THREE.Vector3(HANGAR.x, HANGAR.y, HANGAR.z)
        this.fades = []
        this.doorOpen = 0; this.doorWant = 0
        this.roll = 0; this.rollWant = 0
        this.setModel()
        this.setColliders()
        // 8: after View (7), before the render (998). A fractional order would run after the render (Events.js runs
        // integer orders first), so the fades and doors would show a frame late
        g.ticker.events.on('tick', () => this.update(), 8)
    }

    // model-local to world
    at(x, y, z) { return new THREE.Vector3(x, y, z).add(this.origin) }
    local(p) { return new THREE.Vector3(p.x - this.origin.x, p.y - this.origin.y, p.z - this.origin.z) }

    setModel()
    {
        const g = this.game, src = g.stage.models.starthangar; if(!src) return
        const obj = this.obj = src.scene.clone(true)
        obj.position.copy(this.origin)
        obj.traverse(c => { if(c.isMesh) { c.castShadow = c.receiveShadow = true } })
        // the lamps' warm insides, drawn unlit so they read as lit
        const lamps = obj.getObjectByName('Lamps')
        if(lamps) lamps.traverse(c => { if(c.isMesh) { c.material = new THREE.MeshBasicMaterial({ color: '#ffe2a8' }); c.userData.keepMaterial = true; c.castShadow = false } })
        for(const [ name, when, low ] of FADES)
        {
            const node = obj.getObjectByName(name); if(!node) continue
            this.fades.push({ node, when, low, fade: 1, cast: true, opacity: uniform(1) })
        }
        this.door = obj.getObjectByName('OfficeDoor')
        this.truckDoor = obj.getObjectByName('TruckDoor')
        g.scene.add(obj)
        obj.updateMatrixWorld(true)
        const roof = obj.getObjectByName('Roof'); if(roof) { const b = new THREE.Box3().setFromObject(roof); this.roofY = b.min.y > this.origin.y + 5 ? b.min.y : this.origin.y + 9 }       // the ceiling the camera stays under
    }

    // after Look has converted the scene: each fading part gets a copy of its material whose alpha is a screen-door
    // dither of its own opacity (Look's 'fade' materials only open a hole round the player). Modes.start calls it, after
    // look.convert() and before Game compiles the shaders, so the copies are compiled behind the loader too; update()
    // calls it if that did not happen. The fades start at what they should be, so the roof is never seen going.
    prepare()
    {
        if(this.fadeReady || !this.fades.length) return
        this.fadeReady = this.setFadeMaterials()
        if(!this.fadeReady) return
        const g = this.game, w = this.where(g.modes ? g.modes.activePosition() : g.walker.position)
        for(const f of this.fades) this.setFade(f, this.wanted(f, w))
        // the shader compile skips hidden objects: a part faded to nothing (the roof) stays visible, fully dithered
        // away, until Game has compiled (compileMs is set then), so its material is ready the first time it shows
        if(g.compileMs === undefined) { this.hideLater = true; for(const f of this.fades) f.node.visible = true }
    }

    setFadeMaterials()
    {
        const g = this.game
        if(!g.look) return false
        let found = false
        this.obj.traverse(c => { if(c.isMesh && c.material && c.material.isMeshDefault) found = true })
        if(!found) return false                                     // not converted yet
        const rand = fract(sin(dot(screenCoordinate.xy.floor(), vec2(12.9898, 78.233))).mul(43758.5453))
        for(const f of this.fades)
        {
            const made = new Map()
            f.node.traverse(c =>
            {
                if(!c.isMesh || c.userData.keepMaterial) return
                const m = c.material
                if(!m || !m.isMeshDefault) return
                if(!made.has(m))
                {
                    const out = new MeshDefaultMaterial({ colorNode: m._colorNode, alphaNode: step(rand, f.opacity), side: m.side, hasLightBounce: m.hasLightBounce, hasWater: m.hasWater })
                    out.isMeshDefault = true; out.userData.ownGlow = true
                    made.set(m, out)
                }
                c.material = made.get(m)
            })
            if(g.reveal && g.reveal.active) g.reveal.mask(f.node)      // cut by the opening's disc like everything else
        }
        return true
    }

    box(list, x0, x1, y0, y1, z0, z1, quaternion)
    {
        const c = this.at((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
        list.push({ shape: 'cuboid', parameters: [ (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2 ], position: { x: c.x, y: c.y, z: c.z }, ...(quaternion ? { quaternion } : {}) })
    }

    setColliders()
    {
        const C = [], b = (...a) => this.box(C, ...a)
        b(- 11, 13, - 0.3, 0, - 12, 12)                         // floor and apron
        b(- 11.2, - 11, 0, 8, - 12.2, 12.2)                     // back wall
        b(- 11, 11, 0, 8, - 12.2, - 12)                         // far side wall
        b(- 11, - 4, 0, 8, 12, 12.2)                            // near side wall, either side of the truck door
        b(0, 11, 0, 8, 12, 12.2)
        b(- 4, 0, 3.6, 8, 12, 12.2)                             // above the truck door
        b(3, 11, 0, 7.7, - 12.6, - 12.22)                       // the front door leaves, slid open along the outside
        b(3, 11, 0, 7.7, 12.28, 12.6)
        b(- 11, - 6, 3.35, 3.6, - 12, 12)                       // the mezzanine deck
        for(const z of [ - 11.85, - 8, - 4, 0, 4, 8, 11.85 ]) b(- 6.2, - 6, 0, 3.05, z - 0.1, z + 0.1)   // its posts
        b(- 6.06, - 5.98, 3.6, 4.65, - 4, 4)                    // its railing, either side of the stair head
        b(- 6.06, - 5.98, 3.6, 4.65, 5.6, 12)
        b(- 6.06, - 5.94, 3.6, 6.2, - 12, - 4)                  // the office: its front wall
        b(- 11, - 9.5, 3.6, 6.2, - 4.06, - 3.94)                // its side wall, either side of the door
        b(- 8.5, - 6, 3.6, 6.2, - 4.06, - 3.94)
        b(- 9.5, - 8.5, 5.7, 6.2, - 4.06, - 3.94)               // above the door
        // the stairs: one ramp from the deck's edge (x −6, y 3.6) down to the floor (x 1.2, y 0), z 4..5.6
        const a = Math.atan2(3.6, 7.2), len = Math.hypot(7.2, 3.6), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), - a)
        const mid = this.at(- 2.4, 1.8, 4.8).add(new THREE.Vector3(Math.sin(a), - Math.cos(a), 0).multiplyScalar(0.1))
        C.push({ shape: 'cuboid', parameters: [ len / 2, 0.1, 0.8 ], position: { x: mid.x, y: mid.y, z: mid.z }, quaternion: q })
        for(const z of [ 4.04, 5.56 ])                          // its handrails
        {
            const m = this.at(- 2.4, 1.8 + 0.5, z)
            C.push({ shape: 'cuboid', parameters: [ len / 2, 0.5, 0.04 ], position: { x: m.x, y: m.y, z: m.z }, quaternion: q })
        }
        // the computer's platform, its two steps (three rises with the deck) and its railing
        b(5, 9.5, 0, 0.6, 6, 11.5)
        b(4.7, 5, 0, 0.4, 8.7, 10.7)
        b(4.4, 4.7, 0, 0.2, 8.7, 10.7)
        b(9.36, 9.48, 0.6, 1.46, 6, 11.48)
        b(5, 9.48, 0.6, 1.46, 11.36, 11.48)
        // the workshop: bench, chest, drums, tyres, cart, racks, compressor, crates; upstairs lockers, cooler, crates
        b(- 4, 1, 0, 0.92, - 11.5, - 10.5); b(1.6, 2.6, 0, 1.13, - 11.62, - 10.93); b(3.1, 4.45, 0, 0.88, - 11.6, - 9.9)
        b(6.4, 7.9, 0, 0.7, - 11.95, - 10.85); b(8.1, 10.1, 0, 1, - 11.45, - 10.25)
        b(- 10.95, - 10.25, 0, 3, - 11.8, - 6.6); b(- 10.95, - 10.35, 0, 2.4, - 3.25, 0.85); b(- 10.55, - 9.85, 0, 1.2, 8.7, 10.1)
        b(- 5.9, - 5.2, 0, 1.2, 4.1, 4.9); b(8.1, 9.1, 0, 1, 3.1, 3.8)
        b(- 10.9, - 10.45, 3.6, 5.4, 8, 11); b(- 10.83, - 10.47, 3.6, 4.7, - 3.53, - 3.17); b(- 10.85, - 10.05, 3.6, 4.8, 0.95, 2.85)
        // the office: desk, filing cabinet, bookshelf
        b(- 7.05, - 6.25, 3.6, 4.35, - 9.35, - 7.65); b(- 10.87, - 10.33, 3.6, 4.93, - 11.88, - 11.28); b(- 10.9, - 10.56, 3.6, 4.52, - 8.7, - 7)
        this.game.objects.add(null, { type: 'fixed', friction: 0.6, colliders: C })
        // the office door while it is shut, and the roll-up while it is down
        const d = []; this.box(d, - 9.5, - 8.5, 3.6, 5.7, - 4.05, - 3.95)
        this.doorBody = this.game.objects.add(null, { type: 'fixed', colliders: d })
        const t = []; this.box(t, TRUCK_DOOR.x0, TRUCK_DOOR.x1, 0, TRUCK_DOOR.top, TRUCK_DOOR.z - 0.07, TRUCK_DOOR.z + 0.07)
        this.truckBody = this.game.objects.add(null, { type: 'fixed', colliders: t })
    }

    enable(object, on)
    {
        const c = object && object.physical && object.physical.colliders
        if(c) for(const k of c) k.setEnabled(on)
    }

    // where you start: in the office, facing the door
    start() { return this.at(- 8.6, 3.6 + 1.2, - 5.7) }
    startYaw() { return - Math.PI / 2 }                            // facing +z, toward the door (the walker's yaw turns +x)

    doorPoint() { return this.at(DOOR.hinge[0] + DOOR.width / 2, DOOR.hinge[1], DOOR.hinge[2]) }
    nearDoor(p) { const d = this.doorPoint(); return !this.doorWant && Math.hypot(p.x - d.x, p.z - d.z) < NEAR && Math.abs(p.y - d.y - 1.2) < 1.5 }

    openDoor()
    {
        if(this.doorWant) return
        this.doorWant = 1
        this.enable(this.doorBody, false)
        const g = this.game
        g.sound && g.sound.ok && g.sound.tone({ type: 'square', f0: 180, f1: 120, d: 0.12, peak: 0.05 })
        g.juice && g.juice.shake(0.05)
        g.modes && g.modes.refreshPrompt()
    }

    // inside the footprint (model-local), upstairs on the mezzanine, or on the floor under it
    where(p)
    {
        const l = this.local(p)
        const inside = l.x > - 11.5 && l.x < 11.5 && l.z > - 12.5 && l.z < 12.5 && l.y < 9
        return { inside, fly: inside && (this.game.mode === 'fly' || (this.game.reveal && this.game.reveal.active)), upstairs: inside && l.y > 3 && l.x < - 5.5, under: inside && l.y < 3 && l.x < - 5.6 }
    }

    wanted(f, w) { return f.when.some(k => w[k]) ? f.low : 1 }

    setFade(f, value)
    {
        f.fade = value
        f.opacity.value = value
        f.node.visible = value > 0.02
        const cast = value > 0.5
        if(cast !== f.cast) { f.cast = cast; f.node.traverse(c => { if(c.isMesh && !c.userData.keepMaterial) c.castShadow = cast }) }
    }

    // the roll-up goes up while you drive the truck near it, from inside or out, and stays up while the truck is in
    // the doorway; it is solid only while it is mostly down
    updateTruckDoor(dt)
    {
        const g = this.game, v = g.physicalVehicle, p = v && v.position
        let want = 0
        if(p)
        {
            const l = this.local(p), dx = l.x - (TRUCK_DOOR.x0 + TRUCK_DOOR.x1) / 2, dz = l.z - TRUCK_DOOR.z
            const near = Math.hypot(dx, dz) < 9 && Math.abs(l.y) < 6
            const doorway = Math.abs(dx) < 3 && Math.abs(dz) < 3.2 && Math.abs(l.y) < 6
            want = (g.mode === 'drive' && near) || doorway ? 1 : 0
        }
        // on foot it opens for the person the same way, and never closes on someone walking through
        if(g.mode === 'foot' && g.walker)
        {
            const l = this.local(g.walker.position), dx = l.x - (TRUCK_DOOR.x0 + TRUCK_DOOR.x1) / 2, dz = l.z - TRUCK_DOOR.z
            if(Math.hypot(dx, dz) < 9 && Math.abs(l.y) < 6) want = 1
            if(Math.abs(dx) < 2.6 && Math.abs(dz) < 0.9 && l.y < 4) want = Math.max(want, this.rollWant)
        }
        if(want !== this.rollWant)
        {
            this.rollWant = want
            if(g.sound && g.sound.ok) { g.sound.burst({ type: 'bandpass', f0: 520, f1: 300, q: 1.6, a: 0.05, d: ROLL, peak: 0.05, rate: 0.6 }); g.sound.tone({ type: 'square', f0: 70, f1: 60, d: 0.08, peak: 0.03, delay: ROLL }) }
        }
        if(this.roll !== want)
        {
            this.roll = Math.min(1, Math.max(0, this.roll + Math.sign(want - this.roll) * dt / ROLL))
            const k = this.roll < 0.5 ? 2 * this.roll * this.roll : 1 - Math.pow(- 2 * this.roll + 2, 2) / 2
            if(this.truckDoor) this.truckDoor.scale.y = Math.max(0.04, 1 - 0.96 * k)
        }
        const solid = this.roll < 0.6
        if(solid !== this.truckSolid) { this.truckSolid = solid; this.enable(this.truckBody, solid) }
    }

    // inside, the view holds only the hangar: everything farther than KEEP_R from it is hidden, and shown again on the way out
    hideWorld(on)
    {
        const g = this.game, P = new THREE.Vector3()
        this.inside = on
        // The walls, roof and mezzanine are solid, so the walls hide what is behind them by themselves, and the open front
        // (the runway ahead) and the truck door show the outside. Nothing is hidden by distance any more (owner, 28 Nov night).
        if(on && !HIDE_FAR) return
        if(on)
        {
            this.hidden = []
            for(const c of g.scene.children)
            {
                if(!c.visible || c === this.obj || c.isLight || c.isCamera || c.isSprite || c.userData.keepInside) continue
                if(c.getWorldPosition(P).distanceTo(this.origin) > KEEP_R) { c.visible = false; this.hidden.push(c) }
            }
        }
        else { for(const c of this.hidden || []) c.visible = true; this.hidden = [] }
    }

    update()
    {
        const g = this.game, dt = Math.min(0.1, g.ticker.delta || 0.016)
        if(!this.fadeReady) this.prepare()
        if(this.hideLater && g.compileMs !== undefined) { this.hideLater = false; for(const f of this.fades) f.node.visible = f.fade > 0.02 }
        // the door swings open with a little overshoot
        if(this.door && this.doorOpen !== this.doorWant)
        {
            this.doorV = ((this.doorV || 0) + (this.doorWant - this.doorOpen) * 90 * dt) * Math.exp(- 9 * dt)
            this.doorOpen += this.doorV * dt
            if(Math.abs(this.doorWant - this.doorOpen) < 0.002 && Math.abs(this.doorV) < 0.01) { this.doorOpen = this.doorWant; this.doorV = 0 }
            this.door.rotation.y = - this.doorOpen * Math.PI * 0.55       // swings out onto the mezzanine
        }
        this.updateTruckDoor(dt)
        // fade what stands between the camera and you while you are inside
        const w = this.where(g.modes ? g.modes.activePosition() : g.walker.position)
        if(w.inside !== !!this.inside) this.hideWorld(w.inside)
        else if(this.inside && (this.tick = (this.tick || 0) + 1) % 20 === 0)
        {
            // something that was far when the world was hidden (the truck, the jet) has come inside: show it
            const P = this.tmp = this.tmp || new THREE.Vector3()
            this.hidden = (this.hidden || []).filter(c => c.getWorldPosition(P).distanceTo(this.origin) > KEEP_R || (c.visible = true, false))
        }
        for(const f of this.fades)
        {
            const want = this.wanted(f, w)
            if(f.fade === want) continue
            this.setFade(f, Math.abs(f.fade - want) < 0.005 ? want : f.fade + (want - f.fade) * Math.min(1, dt * 7))
        }
    }
}
