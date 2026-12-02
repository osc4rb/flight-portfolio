/* Letters.js — the name from site.js in big block letters on the grass by the airstrip, each a Rapier body you can
   knock over with the truck, the jet or on foot. After folio-2025's LandingArea letters; the 5×7 block font and the
   code are ours. Each letter is lighter than the truck, so it goes over instead of stopping it, and a hit from the
   truck or the jet (which is not a Rapier body) wakes it and throws it along the vehicle's velocity, as his car's
   bumps do. Knocking one flat unlocks an achievement.
   The name stands across the runway in the takeoff run, the first name stacked on the last, in orange, facing the
   camera's corner. It stands where a takeoff from the start hangar is still on its wheels: the jet waits at x −124,
   rolls out of the hangar at full throttle and lifts off near x −88, so at x −92 it meets the name at about 25 m/s on
   the ground (or a few metres up with the afterburner). Every pass through it is a blast (Explosions.blast): a big
   fireball where the jet hits, smaller ones along the wall, the letters thrown hard, a shake, a double boom and a
   moment of bullet time. The jet does not crash. Once the letters have lain still for a while with nobody near, they
   stand up again for the next takeoff.
   The letters (1 Dec, owner: "more thick ... kind of how bruno has his") are world/models/letters.glb, built by
   tools/blender-scripts/bake_models.py letters() after his BRUNO SIMON measured in folio-2025's areas.glb: a heavy
   grotesque (Archivo Black, SIL OFL, tools/fonts) extruded flat, 0.32 of the cap deep, one cuboid collider a letter. The 5x7 block font is the fallback when
   that model is missing. */
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../engine/Game.js'

const FONT = {
    A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
    C: '01111 10000 10000 10000 10000 10000 01111', D: '11110 10001 10001 10001 10001 10001 11110',
    E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
    G: '01111 10000 10000 10011 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
    I: '11111 00100 00100 00100 00100 00100 11111', J: '00111 00010 00010 00010 00010 10010 01100',
    K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
    M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001',
    O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
    Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
    S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
    U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
    W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
    Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
}
const PX = 0.42, DEPTH = 0.7, GAP = 0.5, SPACE = 1.6     // the block font (fallback)
const KERN = 0.3, MASS = 1.2               // the model's letters: his gap (0.1 of the cap); about the block letters' weight, under the truck's 2.5
const WALL = { x: - 92, z: - 112 }        // on the runway, 20 m out of the start hangar's open front (Stage HANGAR)
const BOX = { along: 7.5, side: 5.6, up: 3.4 }   // the jet's reach from its body's centre (its colliders, plus a letter's half size)
const COLOR = '#e5373b'              // the name in red (owner, 28 Nov night; was orange)
const BACK = 25                            // s after the last hit before the letters stand up again

export class Letters
{
    constructor()
    {
        this.game = Game.getInstance()
        this.list = []
        const lines = String(this.game.site.name || '').toUpperCase().split(/\s+/).filter(Boolean)
        const mat = new THREE.MeshLambertMaterial({ color: COLOR })
        const model = this.game.stage.models && this.game.stage.models.letters
        const glyphs = {}
        if(model) model.scene.traverse(o => { if(o.isMesh && /^[A-Z]$/.test(o.name)) { o.geometry.computeBoundingBox(); glyphs[o.name] = o.geometry } })
        if(Object.keys(glyphs).length) this.build(lines, glyphs, mat)
        else
        {
            // the last line on the ground, each line above it standing on it; read from the hangar side, so along +z
            lines.forEach((line, i) =>
            {
                const chars = [ ...line ].filter(ch => FONT[ch]), w = chars.length * 5 * PX + (chars.length - 1) * GAP
                this.span = Math.max(this.span || 0, w / 2)
                const level = lines.length - 1 - i
                let along = w / 2 - 2.5 * PX
                for(const ch of chars) { this.add(FONT[ch].split(' '), WALL.z - along, level, mat); along -= 5 * PX + GAP }
            })
        }
        this.lastHit = - 1e9
        this.game.ticker.events.on('tick', () => this.update(), 10)
    }

    // the model's letters: each its own body with one cuboid, the face toward -x, reading along +z; the last line on
    // the ground and each line above standing on the tallest letter of the line under it
    build(lines, glyphs, mat)
    {
        const H = this.game.stage.height, size = new THREE.Vector3()
        let base = 0.05
        for(let i = lines.length - 1; i >= 0; i--)
        {
            const chars = [ ...lines[i] ].filter(ch => glyphs[ch])
            const dims = chars.map(ch => glyphs[ch].boundingBox.getSize(new THREE.Vector3()))
            const w = dims.reduce((a, d) => a + d.x, 0) + (chars.length - 1) * KERN
            this.span = Math.max(this.span || 0, w / 2)
            let z = WALL.z - w / 2, top = 0
            chars.forEach((ch, k) =>
            {
                size.copy(dims[k]); top = Math.max(top, size.y)
                const cz = z + size.x / 2, cx = WALL.x, y = H(cx, cz) + base + size.y / 2
                z += size.x + KERN
                const mesh = new THREE.Mesh(glyphs[ch], mat); mesh.rotation.y = - Math.PI / 2
                mesh.castShadow = mesh.receiveShadow = true; mesh.userData.softUp = 0.5
                const group = new THREE.Group(); group.add(mesh)
                const colliders = [ { shape: 'cuboid', parameters: [ size.z / 2, size.y / 2, size.x / 2 ], position: { x: 0, y: 0, z: 0 }, mass: MASS } ]
                const o = this.game.objects.add({ model: group }, { type: 'dynamic', position: { x: cx, y, z: cz }, friction: 0.7, restitution: 0.05, sleeping: true, colliders })
                this.list.push({ o, mesh, fallen: false, cool: 0 })
            })
            base += top + 0.03
        }
    }

    add(rows, cz, level, mat)
    {
        const H = this.game.stage.height, cx = WALL.x, y = H(cx, cz) + 3.5 * PX + 0.05 + level * (7 * PX + 0.02)
        const boxes = [], colliders = []
        rows.forEach((row, r) =>
        {
            const ry = (3 - r) * PX
            // runs of filled cells in a row become one box and one collider
            for(let c = 0; c < 5; c++)
            {
                if(row[c] !== '1') continue
                let e = c; while(e + 1 < 5 && row[e + 1] === '1') e++
                const w = (e - c + 1) * PX, rx = ((c + e) / 2 - 2) * PX
                // turned a quarter the other way (owner, 28 Nov night): the face looks toward −x, at the jet rolling out of the hangar, and it reads along +z
                boxes.push(new THREE.BoxGeometry(w, PX, DEPTH).translate(rx, ry, 0).rotateY(- Math.PI / 2))
                colliders.push({ shape: 'cuboid', parameters: [ DEPTH / 2, PX / 2, w / 2 ], position: { x: 0, y: ry, z: rx }, mass: 0.07 * (e - c + 1) })
                c = e
            }
        })
        const mesh = new THREE.Mesh(mergeGeometries(boxes), mat); mesh.castShadow = mesh.receiveShadow = true; mesh.userData.softUp = 0.5
        const group = new THREE.Group(); group.add(mesh)
        const o = this.game.objects.add({ model: group }, { type: 'dynamic', position: { x: cx, y, z: cz }, friction: 0.7, restitution: 0.05, sleeping: true, colliders })
        this.list.push({ o, mesh, fallen: false, cool: 0 })
    }

    // a hit: wake the letter and throw it along the hitter's velocity, a little up, with some spin
    hit(l, velocity, k)
    {
        const body = l.o.physical.body, m = body.mass(), v = velocity.length()
        if(v < 2 || l.cool > 0) return
        l.cool = 0.4
        const push = velocity.clone().setY(0).normalize().multiplyScalar(Math.min(v, 30) * k * m)
        push.y = Math.min(v, 30) * k * 0.35 * m
        body.wakeUp()
        body.applyImpulse(push, true)
        const spin = Math.max(1, k * 2)
        body.applyTorqueImpulse({ x: (Math.random() - 0.5) * m * 2 * spin, y: (Math.random() - 0.5) * m * spin, z: - Math.sign(velocity.x || 1) * m * 2.5 * spin }, true)
        const g = this.game
        this.lastHit = performance.now()
        g.sound && g.sound.clonk(Math.min(1, v / 20))
        g.juice && g.juice.dust(new THREE.Vector3().copy(body.translation()), 4, { spread: 1, up: 1.5, size: 0.6 })
    }

    update()
    {
        const g = this.game, dt = g.ticker.delta
        const truck = g.mode === 'drive' ? g.physicalVehicle : null
        const jet = g.mode === 'fly' && g.jet ? g.jet : null
        const tv = new THREE.Vector3(), jv = new THREE.Vector3(), p = new THREE.Vector3(), rel = new THREE.Vector3()
        if(truck) { const lv = truck.chassis.physical.body.linvel(); tv.set(lv.x, lv.y, lv.z) }
        let jc = null, side = null
        if(jet)
        {
            jv.copy(jet.forward).multiplyScalar(jet.state.v)
            jc = jet.position.clone().addScaledVector(jet.up, jet.gearH + 0.8)              // the body's centre (Jet.setBody)
            side = new THREE.Vector3().crossVectors(jet.forward, jet.up).normalize()
        }
        const touched = []
        for(const l of this.list)
        {
            if(l.cool > 0) l.cool -= dt
            p.copy(l.o.physical.body.translation())
            if(truck && truck.position.distanceTo(p) < 2.8) this.hit(l, tv, 0.5)
            if(jc)
            {
                rel.copy(p).sub(jc)
                if(Math.abs(rel.dot(jet.forward)) < BOX.along && Math.abs(rel.dot(side)) < BOX.side && Math.abs(rel.dot(jet.up)) < BOX.up) touched.push(l)
            }
        }
        if(touched.length)
        {
            // the jet bursts through: a blast where it meets the name, every pass (the blast throws the rest)
            if(jet.state.v > 6 && !jet.landing && performance.now() - (this.boomAt || 0) > 2500)   // a landing roll-out never blows up the name
            {
                this.boomAt = performance.now()
                const H = g.stage.height, ground = H(WALL.x, WALL.z), span = this.span || 9
                const at = new THREE.Vector3(WALL.x, Math.max(ground + 2.8, jc.y), Math.min(WALL.z + span, Math.max(WALL.z - span, jc.z)))
                if(g.explosions && g.explosions.blast) g.explosions.blast(at, jet.forward, { ground })
                else if(g.explosions) g.explosions.fireball(at, 6, 12)
                g.achievements && g.achievements.unlock('letters')
            }
            for(const l of touched) this.hit(l, jv, 0.8)
        }
        if(++this.tick % 20) return
        // stand the name up again once it has lain still a while and nobody is near; sooner (5 s) while the jet waits in
        // the start hangar, so every takeoff has the name to burst through
        const j = g.jet, waiting = j && j.state.ground && j.state.v < 1 && j.position.x < WALL.x - 25
        if(this.list.some(l => l.fallen) && performance.now() - this.lastHit > (waiting ? 5 : BACK) * 1000)
        {
            const me = g.modes ? g.modes.activePosition() : null
            if(!me || Math.hypot(me.x - WALL.x, me.z - WALL.z) > 30)
            {
                for(const l of this.list) { g.objects.resetObject(l.o); l.fallen = false }
                this.lastHit = performance.now()
            }
        }
        const a = this.game.achievements
        for(const l of this.list)
        {
            const body = l.o.physical && l.o.physical.body; if(!body || l.fallen) continue
            const q = body.rotation(), upY = 1 - 2 * (q.x * q.x + q.z * q.z)                    // the letter's up axis, y part
            if(upY < 0.5) { l.fallen = true; a && a.unlock('letters') }
        }
    }
}
Letters.prototype.tick = 0
