/* Course.js — the flight race: sea rock round the island (peaks, three arches, a ridge with a lit tunnel) and one timed
   lap of fourteen rings round the whole island and through its middle: the east airfield, an arch and the tunnel, the
   saddle between the two tallest summits, in over the north shore, the pond, the high ground, the truck circuit, the road
   by the cabin, the tall arch and the needles, the south-west beach and low past the start hangar, home along the runway.
   The jet never stops, so a ring counts a little past its edge and the next ring draws the nose in (Jet.js aim).
   Our flight take on folio-2025's CircuitArea (checkpoints in order, a timer, a best time kept on this device), built
   from code: no models. Rock is collision-checked with simple distance functions, so the jet crashes on it and a
   close pass gives a whoosh. During a lap only: boost rings (a burst of speed) and balloons (+2 s and a bump); a gate
   flown past is +5 s. Outside a lap only the start ring and its gantry are drawn. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { rng } from './Stage.js'
import { Leaderboard, MAX } from './Leaderboard.js'
import { batch } from './Batch.js'
import { Trails } from './Tracks.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const BEST = 'world-race-best', TOP = 'world-race-top'     // this lap's own times (1 Dec); the first lap kept 'world-course-*'
const PENALTY = { hit: 2, miss: 5 }                       // s: a balloon, a gate flown past
const SURGE = { dv: 16, time: 1.2 }                       // a boost ring: m/s added, s it lasts (Jet.surge)
const HIT = 5.2                                           // m: a balloon (1.7 m) and the jet's half-span
const FAST = 30                                           // s: the 'fast' goal (site.js: under 30 s), penalties included; the 14-ring lap (1.4 km) is about 25 s clean
const PRO = 20, RECORD = 17                               // s: 'lapPro' and 'lapRecord'. A simulated perfect lap (both turn rates at full, every boost ring,
                                                          // each gate taken at its edge, no rock) is 15.5 s; through the gate centres it is 17.7 s
const WHITE = new THREE.Color('#ffffff'), YELLOW = new THREE.Color('#ffd34d'), DIM = new THREE.Color('#7d8790')
const BALLOON = [ '#e8453c', '#f2c94c', '#ff8a2a', '#f2f0e5' ]
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3()
export const PODIUM = { x: 80, z: - 99.5 }                       // clear of the start gantry's posts
const ROCK = { base: '#c39a6b', dark: '#93735a', moss: '#74b84a', snow: '#fbf8f0' }
const SHAPE = 0.85                                         // peak profile: radius = r * (1 - u)^SHAPE, rounder below 1

// 3D value noise, 0..1
function h3(x, y, z) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1440662683) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 }
function noise3(x, y, z)
{
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = t => t * t * (3 - 2 * t)
    const u = f(x - xi), v = f(y - yi), w = f(z - zi), L = (a, b, t) => a + (b - a) * t
    const c = (i, j, k) => h3(xi + i, yi + j, zi + k)
    return L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w)
}
const fbm = (x, y, z) => noise3(x, y, z) * 0.65 + noise3(x * 2.3 + 7, y * 2.3, z * 2.3) * 0.35

// rock colour by height and a little noise: moss at the foot, snow on tall summits
function paint(geo, snowLine)
{
    const pos = geo.attributes.position, col = new Float32Array(pos.count * 3), c = new THREE.Color(), base = new THREE.Color(ROCK.base), dark = new THREE.Color(ROCK.dark), moss = new THREE.Color(ROCK.moss), snow = new THREE.Color(ROCK.snow)
    const seen = new Map()                                  // a corner shared by several faces is worked out once
    for(let i = 0; i < pos.count; i++)
    {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), key = x + ',' + y + ',' + z, done = seen.get(key)
        if(done !== undefined) { col.copyWithin(i * 3, done * 3, done * 3 + 3); continue }
        seen.set(key, i)
        const n = noise3(x * 0.08, y * 0.08, z * 0.08)
        c.copy(base).lerp(dark, n * 0.8)
        if(y < 5 + n * 4) c.lerp(moss, 0.75)
        if(y > snowLine + n * 10) c.copy(snow)
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3))
}

// a peak: an icosphere pulled into a rough cone; the lower half drops below the sea as a skirt
function peakGeometry(r, h, seed)
{
    const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, seen = new Map()
    for(let i = 0; i < p.count; i++)
    {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), key = x + ',' + y + ',' + z, done = seen.get(key)
        if(done !== undefined) { p.setXYZ(i, p.getX(done), p.getY(done), p.getZ(done)); continue }    // a shared corner: worked out once
        seen.set(key, i)
        const u = Math.max(0, y), a = Math.hypot(x, z) || 1
        const n = fbm(x * 1.8 + seed, y * 1.8, z * 1.8 + seed) - 0.5
        const rad = r * Math.pow(1 - u, SHAPE) * (1 + n * 0.55)
        p.setXYZ(i, x / a * rad, y < 0 ? - 8 : h * u * (1 + n * 0.3), z / a * rad)
    }
    g.computeVertexNormals()
    paint(g, Math.max(58, h * 0.74))
    return g
}

// a standing arch: half a torus with rough rock, thicker legs, sunk a little into the sea
function archGeometry(R, tube, seed)
{
    let g = new THREE.TorusGeometry(R, tube, 12, 56, Math.PI + 0.6); g.rotateZ(- 0.3)
    const p = g.attributes.position, v = new THREE.Vector3(), c = new THREE.Vector3()
    for(let i = 0; i < p.count; i++)
    {
        v.fromBufferAttribute(p, i)
        const th = Math.atan2(v.y, v.x); c.set(Math.cos(th) * R, Math.sin(th) * R, 0)
        const out = v.clone().sub(c), n = fbm(v.x * 0.12 + seed, v.y * 0.12, v.z * 0.12) - 0.5
        v.copy(c).addScaledVector(out, 1 + legs(v.y, R) + n * 0.6)
        p.setXYZ(i, v.x, v.y, v.z)
    }
    if(g.index) g = g.toNonIndexed()
    g.computeVertexNormals()
    paint(g, 999)
    return g
}
const legs = (y, R) => 0.7 * Math.max(0, 1 - y / (R * 0.55))

// a ridge with a round tunnel through it: an extruded hill profile with a hole, roughened outside the bore
const TUN = { W: 62, H: 46, L: 72, hc: 15, hr: 13.5 }
const profile = x => TUN.H * (1 - Math.pow(Math.min(1, Math.abs(x) / TUN.W), 1.7))
function tunnelGeometry(seed)
{
    const s = new THREE.Shape()
    s.moveTo(- TUN.W, - 8)
    for(let i = 0; i <= 40; i++) { const x = - TUN.W + 2 * TUN.W * i / 40; s.lineTo(x, Math.max(0, profile(x))) }
    s.lineTo(TUN.W, - 8); s.lineTo(- TUN.W, - 8)
    const hole = new THREE.Path(); hole.absarc(0, TUN.hc, TUN.hr, 0, Math.PI * 2, true); s.holes.push(hole)
    let g = new THREE.ExtrudeGeometry(s, { depth: TUN.L, steps: 10, bevelEnabled: false, curveSegments: 28 })
    g.translate(0, 0, - TUN.L / 2)
    const p = g.attributes.position
    for(let i = 0; i < p.count; i++)
    {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), bore = Math.hypot(x, y - TUN.hc)
        if(bore < TUN.hr + 0.5 || y < - 1) continue
        const n = fbm(x * 0.07 + seed, y * 0.07, z * 0.07) - 0.5, k = Math.min(1, (bore - TUN.hr) / 8)
        p.setXYZ(i, x + n * 7 * k, y + n * 9 * k, z + (Math.abs(z) > TUN.L / 2 - 0.1 ? n * 3 * k : 0))
    }
    if(g.index) g = g.toNonIndexed()
    g.computeVertexNormals()
    paint(g, 999)
    return g
}

export class Course
{
    constructor()
    {
        this.game = Game.getInstance()
        this.group = new THREE.Group(); this.group.name = 'course'
        this.game.scene.add(this.group)
        this.rock = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })      // the bore's faces wind inward
        this.obstacles = []
        this.gates = []
        this.next = 0
        this.running = false
        this.best = Number(localStorage.getItem(BEST)) || 0
        this.setScenery()
        this.setLap()
        this.setPeaks()
        this.setMarker()
        this.setStart()
        this.setRace()
        batch(this.group, [ this.rock, this.dark ])           // the rock and the start's dark posts: one draw call each
        this.game.ticker.events.on('tick', () => this.update(), 9)
        // C: back to the last gate during a lap (R is Modes.js's respawn, which calls restart() during a lap)
        this.game.inputs.addActions([ { name: 'checkpoint', categories: [ 'wandering', 'racing' ], keys: [ 'Keyboard.KeyC' ] } ])
        this.game.inputs.events.on('checkpoint', (action) => { if(action.active && !this.placing && this.canKey()) this.checkpoint() })
    }

    mesh(geo, x, y, z, yaw = 0)
    {
        const m = new THREE.Mesh(geo, this.rock); m.position.set(x, y, z); m.rotation.y = yaw
        m.castShadow = true; m.receiveShadow = true; m.userData.softUp = 0.55
        this.group.add(m); m.updateMatrixWorld()
        return m
    }

    addPeak(x, z, r, h, seed, y = 0)
    {
        this.mesh(peakGeometry(r, h, seed), x, y, z, seed)
        this.obstacles.push({ kind: 'peak', x, y, z, r, h })
    }

    // ---------------------------------------------------------------- the sea rock: arches, the tunnel ridge and the stacks,
    // laid out round the island as the first lap had them (angles in degrees). The rock stays where it was; the lap below
    // flies through some of it.
    setScenery()
    {
        const at = (a, r) => [ Math.cos(a * Math.PI / 180) * r, Math.sin(a * Math.PI / 180) * r ]
        const list = this.scene = [
            { k: 'ring', x: 60, z: - 112, y: 15, r: 10 },          // 0 the start and finish, over the runway
            { k: 'arch', a: - 14, d: 222, R: 34, tube: 7 },         // 1
            { k: 'tunnel', a: 22, d: 238 },                         // 2
            { k: 'ring', a: 54, d: 226, y: 46, r: 11, flank: 38 },  // 3 the saddle between the two tallest summits
            { k: 'arch', a: 88, d: 234, R: 28, tube: 6 },           // 4 a low sea arch
            { k: 'ring', a: 122, d: 214, y: 11, r: 10, flank: 26 }, // 5 two stacks over the water
            { k: 'arch', a: 158, d: 236, R: 46, tube: 8 },          // 6 the tall one
            { k: 'ring', a: 194, d: 226, y: 26, r: 10, needles: true }, // 7 the needles
            { k: 'ring', a: 228, d: 206, y: 36, r: 11 },            // 8
        ]
        for(const g of list) if(g.a !== undefined) [ g.x, g.z ] = at(g.a, g.d)
        list.forEach((g, i) =>
        {
            const a = list[(i + list.length - 1) % list.length], b = list[(i + 1) % list.length]
            g.t = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize()
            g.yaw = Math.atan2(g.t.x, g.t.z)
        })
        this.scenePath = list.map(g => [ g.x, g.z ])

        const R = rng(42)
        this.arches = []
        for(const g of list)
        {
            const side = new THREE.Vector3(g.t.z, 0, - g.t.x)
            if(g.k === 'arch')
            {
                g.tube = g.R * 0.2                                                             // the Blender arch's proportions
                const src = this.game.stage.models.arch, seed = R() * 50
                if(src)
                {
                    // our Blender arch (unit radius, AO and rock colours baked in), scaled to R; collision uses the same shape
                    const m = src.scene.clone(true); m.scale.setScalar(g.R); m.position.set(g.x, - 1, g.z); m.rotation.y = g.yaw
                    m.traverse(c => { if(c.isMesh) { c.castShadow = c.receiveShadow = true; c.userData.softUp = 0.55 } })
                    this.group.add(m)
                }
                else this.mesh(archGeometry(g.R, g.tube, seed), g.x, - 1, g.z, g.yaw)
                const frame = new THREE.Object3D(); frame.position.set(g.x, - 1, g.z); frame.rotation.y = g.yaw; frame.updateMatrixWorld()
                const o = { kind: 'arch', R: g.R, tube: g.tube, inv: frame.matrixWorld.clone().invert(), z: 0 }
                this.obstacles.push(o); this.arches.push(o)
                for(const s of [ - 1, 1 ]) this.addPeak(g.x + side.x * s * g.R, g.z + side.z * s * g.R, g.tube * 2.6, g.tube * 2.2, R() * 50)  // rock at each foot
                const a = g.R - g.tube; g.y = a / 2 + 1.5; g.r = a / 2 * 0.86
            }
            if(g.k === 'tunnel')
            {
                const m = this.mesh(tunnelGeometry(R() * 50), g.x, 0, g.z, g.yaw)
                this.obstacles.push({ kind: 'tunnel', inv: m.matrixWorld.clone().invert() })
                this.addPeak(g.x, g.z, 26, 38, R() * 50, 38)                                         // a summit on the ridge, its skirt clear of the bore
                this.tunnelLights(m)
                // the gate sits at the far mouth: you see it through the bore, and the next ring (46 m up) only takes over
                // once you are out, so nobody pulls up into the roof
                g.x += g.t.x * (TUN.L / 2 + 3); g.z += g.t.z * (TUN.L / 2 + 3); g.y = TUN.hc; g.r = TUN.hr - 2.5
            }
            if(g.flank) for(const s of [ - 1, 1 ]) this.addPeak(g.x + side.x * s * g.flank, g.z + side.z * s * g.flank, g.flank * 0.62, g.y * 1.9 + 20, R() * 50)
            if(g.needles) for(const [ s, f ] of [ [ - 1, 24 ], [ 1, 22 ], [ 1, - 30 ] ]) this.addPeak(g.x + side.x * s * f + g.t.x * f * 0.6, g.z + side.z * s * f + g.t.z * f * 0.6, 13, 55 + R() * 25, R() * 50)
        }
    }

    tunnelLights(m)
    {
        const mat = new THREE.MeshBasicMaterial({ color: '#ffd34d' }), geo = new THREE.BoxGeometry(0.5, 0.25, 1.6)
        const lights = new THREE.InstancedMesh(geo, mat, 2 * 9), d = new THREE.Object3D()
        let i = 0
        for(let k = 0; k < 9; k++) for(const s of [ - 1, 1 ])
        {
            const ang = - Math.PI / 2 + s * 0.95
            d.position.set(Math.cos(ang) * (TUN.hr - 0.2), TUN.hc + Math.sin(ang) * (TUN.hr - 0.2), - TUN.L / 2 + 4 + k * (TUN.L - 8) / 8)
            d.rotation.set(0, 0, ang + Math.PI / 2); d.updateMatrix(); lights.setMatrixAt(i++, d.matrix)
        }
        lights.userData.keepMaterial = true
        m.add(lights)
    }

    // ---------------------------------------------------------------- the lap (2 Dec): round the whole island and through its
    // middle, a ring every 60-150 m (see the header). The climb to a ring 120 m up over the two summits is gone: the saddle
    // between them is flown at 46 m. n: the way you fly through (a feature keeps its rock's axis);
    // via: points the line bends through before the gate (the filler peaks keep clear of them)
    setLap()
    {
        const S = this.scene, H = this.game.stage.height
        const over = (x, z, agl) => Math.max(H(x, z), 0) + agl
        const v = (x, z) => new THREE.Vector3(x, 0, z).normalize()
        const feat = (g, more) => ({ k: g.k, x: g.x, y: g.y, z: g.z, r: g.r, n: g.t.clone(), ...more })
        const list = [
            feat(S[0], { r: 12 }),                                                             // start and finish
            { k: 'ring', x: 128, z: - 96, y: over(128, - 96, 16), r: 15 },                    // the east end of the airfield
            feat(S[1]),                                                                        // the first arch
            feat(S[2]),                                                                        // the tunnel
            feat(S[3], { r: 13 }),                                                             // the saddle between the two tallest summits
            { k: 'ring', x: 46, z: 120, y: over(46, 120, 15), r: 15 },                         // in over the north shore, by the studio
            { k: 'ring', x: 52, z: 34, y: over(52, 34, 11), r: 15 },                           // low over the pond
            { k: 'ring', x: 10, z: - 2, y: over(10, - 2, 13), r: 18 },                         // the high ground's south-east flank, the middle of the island (wider: it comes 55 m after the pond's turn)
            { k: 'ring', x: - 55, z: 5, y: over(- 55, 5, 15), r: 15 },                         // over the truck circuit
            { k: 'ring', x: - 100, z: 60, y: over(- 100, 60, 13), r: 15 },                     // the road by the cabin
            feat(S[6], { via: [ [ - 188, 132 ] ] }),                                           // the tall arch
            feat(S[7], { r: 12, via: [ [ - 258, 45 ], [ - 256, 5 ] ] }),                       // the needles (the line swings out west from the arch)
            { k: 'ring', x: - 158, z: - 108, y: over(- 158, - 108, 12), r: 15 },               // the south-west beach
            { k: 'ring', x: - 112, z: - 133, y: over(- 112, - 133, 10), r: 13 },               // low past the start hangar
        ]
        list.forEach((g, i) =>
        {
            if(g.n) return
            const a = list[(i + list.length - 1) % list.length], b = list[(i + 1) % list.length]
            g.n = v(g.x - a.x, g.z - a.z).add(v(b.x - g.x, b.z - g.z)).normalize()               // halfway between the way in and the way out
        })
        for(const g of list)
        {
            g.yaw = Math.atan2(g.n.x, g.n.z)
            this.gates.push({ ...g, c: new THREE.Vector3(g.x, g.y, g.z) })
        }
        // the line the filler peaks keep clear of: the lap with its bends
        this.lapPath = []
        for(const g of list) { for(const p of g.via || []) this.lapPath.push(p); this.lapPath.push([ g.x, g.z ]) }
        this.lapLength = this.gates.reduce((s, g, i) => s + g.c.distanceTo(this.gates[(i + 1) % this.gates.length].c), 0)
    }

    // filler peaks all round, kept clear of the flying lines (the first lap's ring and this lap)
    setPeaks()
    {
        const R = rng(7), lines = [ this.scenePath, this.lapPath ], segDist = (x, z) =>
        {
            let best = 1e9
            for(const path of lines) for(let i = 0; i < path.length; i++)
            {
                const [ ax, az ] = path[i], [ bx, bz ] = path[(i + 1) % path.length]
                const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
                best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
            }
            return best
        }
        let tries = 0, made = 0
        while(made < 30 && tries++ < 800)
        {
            const a = R() * Math.PI * 2, d = 192 + R() * 125, x = Math.cos(a) * d, z = Math.sin(a) * d, r = 16 + R() * 24
            if(segDist(x, z) < r + 24 || d - r * 0.4 < 186) continue
            if(this.obstacles.some(o => o.kind === 'peak' && Math.hypot(o.x - x, o.z - z) < (o.r + r) * 0.8)) continue
            this.addPeak(x, z, r, r * (1 + R() * 1.1) + 12, R() * 50); made++
        }
    }

    // signed clearance from rock (m): negative means inside it. Called every frame in flight: no allocations
    distance(p)
    {
        let best = 1e9
        const q = V1
        for(const o of this.obstacles)
        {
            let d
            if(o.kind === 'peak')
            {
                const dx = p.x - o.x, dz = p.z - o.z, dh = Math.hypot(dx, dz)
                if(dh > o.r * 1.4 + 20) continue
                const y = p.y - o.y
                if(y < 0 && o.y > 0) continue                                                  // a summit's ridge answers below it
                const top = dh >= o.r ? 0 : o.h * (1 - Math.pow(dh / o.r, 1 / SHAPE))
                d = dh >= o.r ? Math.hypot(dh - o.r, Math.max(0, y - 0)) : y - top * 0.9
            }
            else if(o.kind === 'seg')                                                          // gantry posts and bar
            {
                const ab = q.copy(o.b).sub(o.a), t = Math.max(0, Math.min(1, V2.copy(p).sub(o.a).dot(ab) / ab.lengthSq()))
                d = p.distanceTo(V2.copy(o.a).addScaledVector(ab, t)) - o.r
            }
            else if(o.kind === 'arch')
            {
                q.copy(p).applyMatrix4(o.inv)
                if(q.y < - 1) continue
                d = Math.hypot(Math.hypot(q.x, q.y) - o.R, q.z) - o.tube * (1 + legs(q.y, o.R)) * 0.97
            }
            else
            {
                q.copy(p).applyMatrix4(o.inv)
                const slab = Math.abs(q.z) - TUN.L / 2, above = q.y - profile(q.x)
                if(slab > 0 || above > 0 || Math.abs(q.x) > TUN.W) d = Math.max(slab, above, Math.abs(q.x) - TUN.W)
                else d = (TUN.hr - 1.2) - Math.hypot(q.x, q.y - TUN.hc)
            }
            if(d < best) best = d
        }
        return best
    }

    // ---------------------------------------------------------------- the start, after his CircuitArea: a light gantry over the
    // start gate, a podium with a board of the fastest laps, and banners along the runway
    setStart()
    {
        const g = this.gates[0], side = new THREE.Vector3(g.n.z, 0, - g.n.x), H = this.game.stage.height, ob = this.game.objects
        const dark = this.dark = new THREE.MeshLambertMaterial({ color: '#2d2c2b' }), top = g.y + g.r + 2.5, half = g.r + 3
        const ends = [ - 1, 1 ].map(s => new THREE.Vector3(g.x + side.x * s * half, top, g.z + side.z * s * half))
        for(const e of ends)
        {
            const y0 = H(e.x, e.z), m = new THREE.Mesh(new THREE.BoxGeometry(0.8, top - y0, 0.8), dark)
            m.position.set(e.x, (top + y0) / 2, e.z); m.castShadow = true; this.group.add(m)
            this.obstacles.push({ kind: 'seg', a: new THREE.Vector3(e.x, y0, e.z), b: e.clone(), r: 0.9 })
            ob.add(null, { type: 'fixed', colliders: [ { shape: 'cuboid', parameters: [ 0.4, (top - y0) / 2, 0.4 ], position: { x: e.x, y: (top + y0) / 2, z: e.z } } ] })
        }
        const bar = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.8, 0.8, 0.8), dark); bar.position.set(g.x, top, g.z); bar.rotation.y = g.yaw; bar.castShadow = true; this.group.add(bar)
        this.obstacles.push({ kind: 'seg', a: ends[0], b: ends[1], r: 0.9 })
        this.lamps = [ - 3, 0, 3 ].map(k =>
        {
            const l = new THREE.Mesh(new THREE.SphereGeometry(0.9, 16, 10), new THREE.MeshBasicMaterial({ color: '#3a2523' }))
            l.position.set(g.x + side.x * k, top - 1.3, g.z + side.z * k); l.userData.keepMaterial = true; this.group.add(l)
            return l
        })
        this.lit = 0; this.greenUntil = 0

        // podium and the fastest-laps board, on the grass beside the start
        const steps = [ [ - 2.2, 1.0, '#cfd2d6' ], [ 0, 1.6, '#f2c94c' ], [ 2.2, 0.7, '#c9895a' ] ]
        for(const [ dx, h, color ] of steps)
        {
            const x = PODIUM.x + dx, z = PODIUM.z, y0 = H(x, z), m = new THREE.Mesh(new THREE.BoxGeometry(2.1, h, 2.1), new THREE.MeshLambertMaterial({ color }))
            m.position.set(x, y0 + h / 2, z); m.castShadow = m.receiveShadow = true; this.group.add(m)
            ob.add(null, { type: 'fixed', colliders: [ { shape: 'cuboid', parameters: [ 1.05, h / 2, 1.05 ], position: { x, y: y0 + h / 2, z } } ] })
        }
        this.top = JSON.parse(localStorage.getItem(TOP) || '[]').filter(Number.isFinite)
        if(!this.top.length && this.best) this.top = [ this.best ]
        this.boardCanvas = document.createElement('canvas'); this.boardCanvas.width = 1024; this.boardCanvas.height = 576
        this.boardTex = new THREE.CanvasTexture(this.boardCanvas); this.boardTex.colorSpace = THREE.SRGBColorSpace
        this.leaderboard = new Leaderboard()                     // shared times when a project is set; this device's otherwise
        this.rows = this.top.map(time => ({ name: '', time }))
        this.drawBoard()
        this.refreshBoard()
        const bx = PODIUM.x + 12, bz = - 99, by = H(bx, bz)
        const board = new THREE.Mesh(new THREE.PlaneGeometry(8, 4.5), new THREE.MeshBasicMaterial({ map: this.boardTex })); board.position.set(bx, by + 5.6, bz + 0.13); board.userData.keepMaterial = true; this.group.add(board)
        const frame = new THREE.Mesh(new THREE.BoxGeometry(8.4, 4.9, 0.2), dark); frame.position.set(bx, by + 5.6, bz); frame.castShadow = true; this.group.add(frame)
        for(const s of [ - 1, 1 ]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 0.3), dark); leg.position.set(bx + s * 3.4, by + 1.7, bz); this.group.add(leg) }
        ob.add(null, { type: 'fixed', colliders: [ { shape: 'cuboid', parameters: [ 4.2, 4, 0.2 ], position: { x: bx, y: by + 4, z: bz } } ] })

        // banners: chequered and yellow flags on poles down both edges of the runway
        const flag = (draw) => { const c = document.createElement('canvas'); c.width = 64; c.height = 160; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide }) }
        const chequer = flag(x => { for(let i = 0; i < 4; i++) for(let j = 0; j < 10; j++) { x.fillStyle = (i + j) % 2 ? '#1d1c1b' : '#f2f0e5'; x.fillRect(i * 16, j * 16, 16, 16) } })
        const yellow = flag(x => { x.fillStyle = '#f2c94c'; x.fillRect(0, 0, 64, 160); x.fillStyle = '#1d1c1b'; x.fillRect(0, 128, 64, 12) })
        this.flags = []
        for(let x = 0; x <= 108; x += 12) for(const z of [ - 101.5, - 122.5 ])
        {
            const y0 = H(x, z), pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 6.2, 6), dark); pole.position.set(x, y0 + 3.1, z); this.group.add(pole)
            const f = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 3).translate(0.6, 0, 0), (x / 12 + (z < - 110 ? 1 : 0)) % 2 ? yellow : chequer); f.position.set(x + 0.08, y0 + 4.5, z); f.castShadow = true; this.group.add(f)
            this.flags.push(f)
            ob.add(null, { type: 'fixed', colliders: [ { shape: 'cuboid', parameters: [ 0.12, 3.1, 0.12 ], position: { x, y: y0 + 3.1, z } } ] })
        }
    }

    // the board on the podium: everyone's five fastest laps when the shared board is on, this device's three otherwise
    drawBoard()
    {
        const R = (this.game.site.world || {}).race || {}
        const x = this.boardCanvas.getContext('2d'), W = 1024, H = 576, shared = this.leaderboard && this.leaderboard.on, n = shared ? 5 : 3
        x.fillStyle = '#100f0f'; x.fillRect(0, 0, W, H)
        x.fillStyle = '#f2c94c'; x.fillRect(64, 56, 90, 10)
        x.fillStyle = '#cecdc3'; x.font = '600 54px system-ui, sans-serif'; x.fillText(R.board || '', 64, 128)
        const step = shared ? 76 : 100, y0 = shared ? 218 : 250
        for(let k = 0; k < n; k++)
        {
            const y = y0 + k * step, r = this.rows[k]
            x.fillStyle = '#878580'; x.font = '40px ui-monospace, Consolas, monospace'; x.fillText(String(k + 1), 64, y)
            x.fillStyle = k === 0 ? '#f2c94c' : '#cecdc3'; x.font = '600 52px ui-monospace, Consolas, monospace'
            x.fillText(r ? r.time.toFixed(1) + ' s' : '—', 130, y)
            if(r && r.name) { x.fillStyle = '#cecdc3'; x.font = '500 44px system-ui, sans-serif'; x.fillText(r.name.slice(0, 16), 400, y, 560) }
        }
        this.boardTex.needsUpdate = true
    }

    async refreshBoard()
    {
        const rows = await this.leaderboard.top(10)
        if(rows) { this.rows = rows; this.drawBoard(); if(this.result) this.fillResult() }
    }

    lapDone(t)
    {
        this.ceremonyArmed = true                                                          // land and stop for the podium
        this.lastLap = t; this.posted = false
        this.top = [ ...this.top, t ].sort((a, b) => a - b).slice(0, 3)
        localStorage.setItem(TOP, JSON.stringify(this.top.map(v => +v.toFixed(2))))
        if(!this.leaderboard.on) this.rows = this.top.map(time => ({ name: '', time }))
        this.drawBoard()
        const a = this.game.achievements; if(a) { a.unlock('lap'); if(t < FAST) a.unlock('fast'); if(t < PRO) a.unlock('lapPro'); if(t < RECORD) a.unlock('lapRecord') }
        this.game.walker && this.game.walker.react(t < FAST ? 'fastLap' : 'lap')
    }

    // ---------------------------------------------------------------- the result on the podium: your lap, a name, the board
    showResult()
    {
        if(!this.lastLap) return
        const R = (this.game.site.world || {}).race || {}, esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
        const el = this.result = document.createElement('div'); el.className = 'h-result'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', R.board || '')
        const shared = this.leaderboard.on
        el.innerHTML = '<div class="r-card"><header><span class="r-k">' + esc(R.yourLap) + '</span><b class="r-t">' + this.lastLap.toFixed(1) + ' s</b>'
            + '<button type="button" class="h-x" data-close aria-label="' + esc(R.close) + '">×</button></header>'
            + (shared ? '<form class="r-form"><input maxlength="' + MAX + '" autocomplete="nickname" spellcheck="false" placeholder="' + esc(R.name) + '" aria-label="' + esc(R.name) + '"><button type="submit" class="r-post">' + esc(R.post) + '</button><p class="r-err" role="alert" hidden></p></form>' : '')
            + (this.lastLap < RECORD ? this.recordMail(this.lastLap) : '')
            + '<ol class="r-list"></ol></div>'
        document.getElementById('hud').appendChild(el)
        const input = el.querySelector('input'), form = el.querySelector('form')
        el.addEventListener('click', e => { if(e.target.closest('[data-close]')) this.closeResult() })
        if(input)
        {
            input.value = this.leaderboard.name
            // keys typed here are for the name only: none reach the world (M, N, E, Enter, Esc)
            input.addEventListener('keydown', e => { e.stopPropagation(); if(e.key === 'Escape') this.closeResult() })
            input.addEventListener('keyup', e => e.stopPropagation())
            // a name the board would refuse (Leaderboard.js nameProblem) says why and is not sent
            const err = form.querySelector('.r-err')
            input.addEventListener('input', () => { err.hidden = true })
            form.addEventListener('submit', async e =>
            {
                e.preventDefault()
                if(this.posted || !input.value.trim()) return
                const why = this.leaderboard.problem(input.value)
                if(why) { err.textContent = (R.names || {})[why] || ''; err.hidden = false; return }
                const btn = form.querySelector('button'); btn.disabled = true
                const ok = await this.leaderboard.post(input.value, this.lastLap)
                if(ok) { this.posted = true; btn.textContent = R.posted || ''; input.disabled = true; this.refreshBoard() }
                else btn.disabled = false
            })
            setTimeout(() => input.focus({ preventScroll: true }), 50)
        }
        this.fillResult()
        if(shared) this.refreshBoard()
    }

    // a lap under RECORD: a prefilled email to Oscar (site.js world.record). The visitor adds a name and sends it themselves.
    recordMail(t)
    {
        const M = (this.game.site.world || {}).record || {}; if(!M.href) return ''
        const body = (M.body || '').replace('{time}', t.toFixed(2)).replace('{date}', new Date().toISOString().slice(0, 10))
        const href = M.href + '?subject=' + encodeURIComponent(M.subject || '') + '&body=' + encodeURIComponent(body)
        return '<a class="r-mail" href="' + href.replace(/"/g, '&quot;') + '">' + String(M.text || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c])) + '</a>'
    }

    fillResult()
    {
        const list = this.result && this.result.querySelector('.r-list'); if(!list) return
        const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
        const me = this.leaderboard.name, mine = r => this.posted && r.name === me && Math.abs(r.time - this.lastLap) < 0.01
        list.innerHTML = this.rows.slice(0, 10).map((r, k) => '<li' + (mine(r) ? ' class="me"' : '') + '><span>' + (k + 1) + '</span><b>' + r.time.toFixed(1) + ' s</b><i>' + esc(r.name) + '</i></li>').join('')
    }

    closeResult()
    {
        if(!this.result) return
        this.result.remove(); this.result = null
        if(!this.game.modes.ceremony) this.game.modes.lock(false)
        this.game.canvasElement.focus && this.game.canvasElement.focus()
    }

    // the podium ceremony, after his circuit's end: land and stop after a lap, and the pilot stands on the top step
    // while the camera circles and confetti flies; then you are back on foot beside the podium
    ceremony()
    {
        const g = this.game, H = g.stage.height
        this.ceremonyArmed = false
        g.hud.wipe(() =>
        {
            g.modes.leave('fly', true)
            const x = PODIUM.x, z = PODIUM.z, top = H(x, z) + 1.6, c = new THREE.Vector3(x, top + 1, z)
            g.walker.moveTo(new THREE.Vector3(x, top + 1.1, z), Math.PI / 2)
            g.modes.lock(true); g.modes.ceremony = true
            g.achievements && g.achievements.unlock('podium')
            g.sound.applause()
            this.showResult()
            let t = 0
            g.cameraOverride = cam =>
            {
                t += g.ticker.delta
                const a = Math.PI / 2 + Math.sin(t * 0.5) * 0.6                               // swing on the open grass side
                cam.position.set(c.x + Math.cos(a) * 9, c.y + 4.5, c.z + Math.sin(a) * 9); cam.lookAt(c)
            }
            const bursts = setInterval(() => { g.juice.confetti(c.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 2, (Math.random() - 0.5) * 2)), 30); g.juice.sparkle(c.clone(), 10, '#ffd34d') }, 500)
            setTimeout(() =>
            {
                clearInterval(bursts)
                g.hud.wipe(() =>
                {
                    g.cameraOverride = null; g.modes.ceremony = false; if(!this.result) g.modes.lock(false)
                    g.walker.moveTo(new THREE.Vector3(x, H(x, z + 3.5) + 1.2, z + 3.5), - Math.PI / 2)
                })
            }, 4800)
        })
    }

    // ---------------------------------------------------------------- what only a race shows: the gates after the start,
    // boost rings and balloons, one InstancedMesh each in a group that is hidden (so neither drawn nor updated) outside a lap
    setRace()
    {
        const G = this.gates, n = G.length, H = this.game.stage.height
        this.dummy = new THREE.Object3D()
        this.prev = new THREE.Vector3(1e5, 0, 0)
        this.lit = 0; this.green = false; this.greenUntil = 0; this.count = 0; this.pen = 0; this.lastPen = 0
        this.hudState = { gate: 0, n, time: 0, best: 0, pen: 0, flash: false, count: 0, start: '' }
        this.archSeen = new Set()

        // the start ring stays, with its gantry
        const g0 = G[0]
        this.startMat = new THREE.MeshBasicMaterial({ color: '#ffd34d', transparent: true, opacity: 0.95, depthWrite: false })
        this.startRing = new THREE.Mesh(new THREE.TorusGeometry(g0.r, 0.55, 8, 56), this.startMat)
        this.startRing.position.copy(g0.c); this.startRing.rotation.y = g0.yaw; this.startRing.userData.keepMaterial = true
        this.group.add(this.startRing)

        this.race = new THREE.Group(); this.race.name = 'race'; this.race.visible = false
        this.game.scene.add(this.race)
        const inst = (geo, mat, count) =>
        {
            const m = new THREE.InstancedMesh(geo, mat, count); m.frustumCulled = false
            for(let i = 0; i < count; i++) m.setColorAt(i, WHITE)
            this.race.add(m)
            return m
        }

        // the gates after the start: a unit ring scaled to each gate
        this.gateMesh = inst(new THREE.TorusGeometry(1, 0.05, 8, 64), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.92, depthWrite: false }), n - 1)
        this.gateMesh.userData.keepMaterial = true

        // boost rings on the line a lap is flown on (measured from test laps), each facing the next gate so the burst lands
        // on a line you can hold (only on the longer legs: at boost speed the jet turns too wide for the arches and the tunnel).
        // His boost pink, a ring with eight blades that spin: [ x, y, z, nx, nz ]
        const v = (a, b, f, dy = 0) => new THREE.Vector3().lerpVectors(G[a].c, G[b].c, f).add(new THREE.Vector3(0, dy, 0))
        const toward = (c, b) => [ c.x, c.y, c.z, G[b].c.x - c.x, G[b].c.z - c.z ]
        this.boosts = [
            toward(v(1, 2, 0.42), 2),            // the east airfield, toward the first arch
            [ - 262, 25, 15, 0.52, - 0.85 ],     // out of the tall arch, toward the needles
            [ - 30, 13, - 133, 1, 0.05 ],        // the runway home
        ].map(([ x, y, z, nx, nz ]) => ({ c: new THREE.Vector3(x, y, z), n: new THREE.Vector3(nx, 0, nz).normalize() }))
            .map(b => ({ ...b, r: 7, yaw: Math.atan2(b.n.x, b.n.z) }))
        const parts = [ new THREE.TorusGeometry(1, 0.07, 6, 40) ]
        for(let k = 0; k < 8; k++) parts.push(new THREE.BoxGeometry(0.16, 0.5, 0.08).translate(0, 0.78, 0).rotateZ(k * Math.PI / 4))
        const boostGeo = mergeGeometries(parts.map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }))
        this.boostMesh = inst(boostGeo, new THREE.MeshBasicMaterial({ color: '#ff2eb4', transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }), this.boosts.length)
        this.boostMesh.userData.keepMaterial = true
        this.boostUsed = new Uint8Array(this.boosts.length)

        // balloons on strings either side of the line into four gates: a wide line hits one, the clean line does not. The
        // clean line leaves a ring along its axis and comes into the next along that one's (Jet.js aim), so they sit off
        // that curve (a cubic through both axes), not off the straight chord
        this.balloons = []
        const P = [ new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3() ]
        for(const [ a, b ] of [ [ 5, 6 ], [ 7, 8 ], [ 8, 9 ], [ 11, 12 ] ])      // not the pond turn (too tight) nor the last leg (its boost ring fires you along the south side)
        {
            const L = G[a].c.distanceTo(G[b].c) / 3
            P[0].copy(G[a].c); P[1].copy(G[a].c).addScaledVector(G[a].n, L); P[2].copy(G[b].c).addScaledVector(G[b].n, - L); P[3].copy(G[b].c)
            const at = t => P[0].clone().multiplyScalar((1 - t) ** 3).addScaledVector(P[1], 3 * (1 - t) ** 2 * t).addScaledVector(P[2], 3 * (1 - t) * t * t).addScaledVector(P[3], t ** 3)
            for(const [ f, lat, dy ] of [ [ 0.55, - 14, 1 ], [ 0.55, 14, - 1 ], [ 0.78, - 22, 2 ], [ 0.78, 22, - 2 ] ])
            {
                const u = at(f + 0.01).sub(at(f - 0.01)).setY(0).normalize(), side = new THREE.Vector3(u.z, 0, - u.x)
                const c = at(f).add(new THREE.Vector3(0, dy, 0)).addScaledVector(side, lat)
                c.y = Math.max(c.y, Math.max(H(c.x, c.z), 0) + 8)
                this.balloons.push({ c, color: BALLOON[this.balloons.length % BALLOON.length] })
            }
        }
        const ball = new THREE.SphereGeometry(1, 14, 10).scale(1, 1.18, 1), knot = new THREE.ConeGeometry(0.18, 0.3, 6).translate(0, - 1.28, 0), string = new THREE.CylinderGeometry(0.025, 0.025, 4.6, 3).translate(0, - 3.6, 0)
        const tint = (g, c) => { const col = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for(let i = 0; i < a.length; i += 3) { a[i] = col.r; a[i + 1] = col.g; a[i + 2] = col.b } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g }
        this.balloonMesh = inst(mergeGeometries([ tint(ball, '#ffffff'), tint(knot, '#ffffff'), tint(string, '#3b3a38') ]), new THREE.MeshLambertMaterial({ vertexColors: true }), this.balloons.length)
        this.balloons.forEach((b, i) => this.balloonMesh.setColorAt(i, new THREE.Color(b.color)))
        this.balloonUp = new Uint8Array(this.balloons.length)

        this.paintGates()
        this.placeBoosts(0)
        this.placeBalloons(0)
        this.warmWhenIdle()
    }

    // the race group is hidden until a lap starts, so the opening compile skips it: compile it (and the boost trails) once
    // the browser is idle on foot, the way Jet.js warms its flame
    warmWhenIdle()
    {
        const g = this.game, idle = window.requestIdleCallback ? (f) => window.requestIdleCallback(f, { timeout: 4000 }) : (f) => setTimeout(f, 1500)
        const tryWarm = () =>
        {
            const r = g.rendering && g.rendering.renderer, reveal = g.reveal
            if(!r || !r.compileAsync || g.mode !== 'foot' || (reveal && reveal.active)) { setTimeout(() => idle(tryWarm), 2500); return }
            this.setTrails()
            const show = [ this.race, ...this.trailItems.map(t => t.mesh) ]
            const cam = g.view.camera.clone(); cam.layers.enableAll()
            show.forEach(o => { o.visible = true })
            let p
            try { p = r.compileAsync(g.scene, cam) } catch(e) { p = null }
            show.forEach(o => { o.visible = false })
            if(p && p.catch) p.catch(() => {})
        }
        setTimeout(() => idle(tryWarm), 4000)
    }

    // his boost trails (the car's pink), from the jet's wingtips while a boost ring's burst lasts
    setTrails()
    {
        if(this.trails) return
        const lights = this.game.jet && this.game.jet.lights
        this.trails = new Trails({ head: '#fff6cf', tail: '#ff2eb4', strength: 5, radius: 0.09 })
        this.trailRefs = lights && lights.trailRefs ? lights.trailRefs.map(t => t.ref) : []
        this.trailItems = this.trailRefs.map(() => this.trails.create())
    }

    gateMatrix(i, k)
    {
        const d = this.dummy, g = this.gates[i]
        d.position.copy(g.c); d.rotation.set(0, g.yaw, 0); d.scale.setScalar(Math.max(1e-4, g.r * k)); d.updateMatrix()
        this.gateMesh.setMatrixAt(i - 1, d.matrix)
    }

    // the next gate yellow, the one after white, the rest dim; passed gates go
    paintGates()
    {
        const G = this.gates, n = G.length, m = this.gateMesh, after = (this.next + 1) % n
        for(let i = 1; i < n; i++)
        {
            const passed = this.running && (this.next === 0 || i < this.next)
            m.setColorAt(i - 1, i === this.next ? YELLOW : i === after ? WHITE : DIM)
            this.gateMatrix(i, passed ? 0 : 1)
        }
        m.instanceColor.needsUpdate = true; m.instanceMatrix.needsUpdate = true
        const lead = !this.running || this.next === 0
        this.startMat.color.copy(lead ? YELLOW : WHITE); this.startMat.opacity = lead || after === 0 ? 0.95 : 0.35
    }

    placeBoosts(t)
    {
        const d = this.dummy, m = this.boostMesh
        this.boosts.forEach((b, i) =>
        {
            d.position.copy(b.c); d.rotation.set(0, b.yaw, t * 2.4 + i); d.scale.setScalar(this.boostUsed[i] ? 1e-4 : b.r * (1 + Math.sin(t * 5 + i) * 0.05)); d.updateMatrix()
            m.setMatrixAt(i, d.matrix)
        })
        m.instanceMatrix.needsUpdate = true
    }

    placeBalloons(t)
    {
        const d = this.dummy, m = this.balloonMesh
        this.balloons.forEach((b, i) =>
        {
            d.position.copy(b.c); d.position.y += Math.sin(t * 1.6 + i * 1.3) * 0.35
            d.rotation.set(Math.sin(t * 1.1 + i) * 0.06, 0, Math.cos(t * 0.9 + i) * 0.06); d.scale.setScalar(this.balloonUp[i] ? 1.7 : 1e-4); d.updateMatrix()
            m.setMatrixAt(i, d.matrix)
        })
        m.instanceMatrix.needsUpdate = true
    }

    // the words (site.js → world.race)
    words() { return (this.game.site.world || {}).race || {} }

    // ---------------------------------------------------------------- HUD marker for the next gate
    setMarker()
    {
        this.mark = document.createElement('div'); this.mark.className = 'h-mark'; this.mark.hidden = true
        document.getElementById('hud').appendChild(this.mark)
    }

    placeMarker(c)
    {
        const cam = this.game.view.camera, v = V3.copy(c).project(cam), behind = v.z > 1
        let x = v.x, y = v.y
        if(behind) { x = - x; y = - y }
        const off = behind || Math.abs(x) > 0.92 || Math.abs(y) > 0.9
        if(off) { const k = 0.9 / Math.max(Math.abs(x), Math.abs(y), 1e-3); x *= k; y *= k }
        this.mark.classList.toggle('edge', off)
        this.mark.style.left = ((x + 1) / 2 * 100).toFixed(2) + '%'
        this.mark.style.top = ((1 - y) / 2 * 100).toFixed(2) + '%'
        this.mark.style.setProperty('--a', Math.atan2(- y, x) + 'rad')
    }

    // ---------------------------------------------------------------- race
    // through a gate between two positions: 1 through the ring (or just outside it: the jet never stops, so a near miss counts),
    // 0 past it (its plane crossed within four radii), -1 neither
    cross(gate, a, b)
    {
        const sa = V1.copy(a).sub(gate.c).dot(gate.n), sb = V1.copy(b).sub(gate.c).dot(gate.n)
        if(!(sa < 0 && sb >= 0)) return - 1
        const d = V1.copy(a).lerp(b, sa / (sa - sb)).distanceTo(gate.c)
        return d < gate.r * 1.4 + 5 ? 1 : d < gate.r * 4 ? 0 : - 1
    }

    setLamps(lit, green)
    {
        if(lit === this.lit && green === this.green) return
        if(lit > this.lit) this.game.sound.beep(false)
        this.lit = lit; this.green = green
        this.lamps.forEach((l, i) => l.material.color.set(green ? '#3ddc6a' : i < lit ? '#ff3b30' : '#3a2523'))
    }

    start(now)
    {
        const g = this.game
        this.running = true; this.t0 = now; this.pen = 0; this.next = 1; this.greenUntil = now + 2500; this.count = 0
        this.balloonUp.fill(1); this.boostUsed.fill(0); this.surgeEnd = 0
        this.race.visible = true
        this.setTrails()
        this.paintGates()
        g.sound.beep(true); g.juice.sparkle(this.gates[0].c.clone(), 22, '#ffd34d'); g.juice.shake(0.1)
        g.hud.toast(this.words().started)
        if(g.jet) g.jet.racing = true                                                       // the gear stays up through a lap
    }

    // the lap is over (finished, or you left the jet): everything the race showed goes
    stop()
    {
        this.lastPen = this.pen
        this.running = false; this.next = 0; this.pen = 0; this.count = 0
        this.race.visible = false
        if(this.trailItems) for(const t of this.trailItems) t.alpha = 0
        if(this.game.jet) { this.game.jet.racing = false; this.game.jet.aim = null }
        this.game.hud.race(null)
        this.paintGates()
    }

    // R during a lap (Oscar, 2026-12-03): the lap stops and the jet is back 150 m before the start at speed; through the
    // start the lap begins again
    restart()
    {
        const g0 = this.gates[0]
        this.stop()
        this.place(V3.copy(g0.c).addScaledVector(g0.n, - 150), g0.n)
        this.game.hud.toast(this.words().restarted)
    }

    // C during a lap: back just past the last gate passed, facing the next one; the clock keeps running
    checkpoint()
    {
        const n = this.gates.length, a = this.gates[(this.next + n - 1) % n], b = this.gates[this.next]
        this.place(V3.copy(a.c).addScaledVector(a.n, 6), V2.subVectors(b.c, a.c).normalize())
    }

    place(p, dir)
    {
        const g = this.game, j = g.jet, at = p.clone(), d = dir.clone()                       // copies: V2 and V3 change every frame
        this.placing = true
        g.hud.wipe(() =>
        {
            this.placing = false
            if(g.mode !== 'fly' || j.crashing) return
            j.placeAir(at, d)
            this.prev.copy(j.position)                                                     // no gate crossed on the way there
            g.sound.whoosh()
        })
    }

    // R and C act only while a lap runs (R also during the start's countdown), you fly the jet yourself and nothing else holds it
    canKey(r = false)
    {
        const g = this.game, j = g.jet
        return (this.running || (r && this.count > 0)) && g.mode === 'fly' && j && j.state.pilot && !j.crashing && !j.carry && !j.auto && !(g.modes && g.modes.locked)
    }

    finish(now)
    {
        const g = this.game, R = this.words(), t = (now - this.t0) / 1000 + this.pen, record = !this.best || t < this.best
        if(record) { this.best = t; localStorage.setItem(BEST, t.toFixed(2)) }
        this.stop()
        this.greenUntil = now + 2500
        this.lapDone(t)
        g.sound.finish(); g.juice.confetti(this.gates[0].c.clone(), 60)
        g.hud.toast(`${R.lap} ${t.toFixed(1)} s${this.lastPen ? ` (+${this.lastPen} s)` : ''} · ${record ? R.newBest : `${R.best} ${this.best.toFixed(1)} s`}`, record)
    }

    pass(i, now)
    {
        const g = this.game, gate = this.gates[i]
        g.juice.sparkle(gate.c.clone(), 22, i === 0 ? '#ffd34d' : '#ffffff'); g.juice.shake(0.1)
        if(gate.k === 'tunnel' && g.achievements) g.achievements.unlock('tunnel')
        if(i === 0) { this.finish(now); return }
        g.sound.ring(i / this.gates.length)
        this.next = (i + 1) % this.gates.length
        this.paintGates()
    }

    // flown past a gate: five seconds on, and on to the next one
    miss(i, now)
    {
        this.penalty(PENALTY.miss)
        this.game.hud.toast(this.words().missed)
        if(i === 0) { this.finish(now); return }
        this.next = (i + 1) % this.gates.length
        this.paintGates()
    }

    penalty(s)
    {
        this.pen += s; this.hudState.flash = true
        this.game.sound.hit(1)
    }

    // the balloons: the jet's path this frame against each one still up
    hitBalloons(a, b)
    {
        const ab = V2.subVectors(b, a), L = ab.lengthSq() || 1, g = this.game
        for(let i = 0; i < this.balloons.length; i++)
        {
            if(!this.balloonUp[i]) continue
            const c = this.balloons[i].c, t = Math.max(0, Math.min(1, V1.subVectors(c, a).dot(ab) / L))
            if(V1.copy(a).addScaledVector(ab, t).distanceToSquared(c) > HIT * HIT) continue
            this.balloonUp[i] = 0
            g.juice.confetti(c.clone(), 26); g.juice.sparkle(c.clone(), 12, this.balloons[i].color)
            g.juice.shake(0.35); g.view.roll && g.view.roll.kick(1.2)
            g.jet.state.v *= 0.85                                                           // the bump
            this.penalty(PENALTY.hit)
        }
    }

    hitBoosts(a, b)
    {
        const g = this.game
        for(let i = 0; i < this.boosts.length; i++)
        {
            if(this.boostUsed[i]) continue
            const B = this.boosts[i], d = this.cross(B, a, b)
            if(d !== 1) continue
            this.boostUsed[i] = 1
            g.jet.surge && g.jet.surge(SURGE.dv, SURGE.time)
            this.surgeEnd = performance.now() + SURGE.time * 1000
            g.sound.whoosh(); g.juice.sparkle(B.c.clone(), 20, '#ff2eb4'); g.juice.shake(0.15)
        }
    }

    // a pass through any of the three sea arches, lap or not (the 'arches' goal)
    archPasses(a, b)
    {
        if(this.archSeen.size >= this.arches.length) return
        this.arches.forEach((o, i) =>
        {
            const z = V1.copy(b).applyMatrix4(o.inv).z, x = V1.x, y = V1.y, was = o.z
            o.z = z
            if(was * z < 0 && y > 0 && Math.hypot(x, y) < o.R - o.tube)
            {
                this.archSeen.add(i)
                if(this.archSeen.size >= this.arches.length && this.game.achievements) this.game.achievements.unlock('arches')
            }
        })
    }

    update()
    {
        const g = this.game, t = g.ticker.elapsed
        for(let i = 0; i < this.flags.length; i++) this.flags[i].rotation.y = Math.sin(t * 3.1 + i * 0.7) * 0.25
        if(g.mode !== 'fly' || !g.jet)
        {
            if(this.running) this.stop()
            if(this.count) { this.count = 0; g.hud.race(null) }
            if(!this.mark.hidden) this.mark.hidden = true
            this.setLamps(0, false)
            return
        }
        const j = g.jet, p = j.position, flying = !j.state.ground, now = performance.now()
        if(this.ceremonyArmed && j.state.ground && j.state.v < 3 && !g.modes.locked) this.ceremony()
        const jump = this.prev.distanceToSquared(p) > 40 * 40                                  // parked or respawned: no crossing
        const moving = flying && !jump
        if(moving) this.archPasses(this.prev, p)
        if(this.running) this.raceTick(p, now, moving, t)
        else this.waitTick(p, now, flying, moving)
        this.prev.copy(p)
    }

    // flying, no lap yet: the lamps count down as you close on the start; through it, the lap starts
    waitTick(p, now, flying, moving)
    {
        const g = this.game, g0 = this.gates[0], green = now < this.greenUntil
        let lit = 0
        if(!green && flying && V1.copy(p).sub(g0.c).dot(g0.n) < 0)
        {
            const d = p.distanceTo(g0.c)
            lit = d < 90 ? 3 : d < 170 ? 2 : d < 260 ? 1 : 0
        }
        this.setLamps(lit, green)
        if(moving && this.cross(g0, this.prev, p) === 1) { this.start(now); return }
        if(this.mark.hidden === flying) this.mark.hidden = !flying
        if(flying) this.placeMarker(g0.c)
        const count = lit ? 4 - lit : 0
        if(count !== this.count)
        {
            this.count = count
            const h = this.hudState; h.keys = false; h.count = count; h.start = this.words().start || ''; h.best = this.best; h.pen = 0; h.flash = false
            g.hud.race(count ? h : null)
        }
    }

    raceTick(p, now, moving, t)
    {
        const g = this.game, j = g.jet
        this.setLamps(0, now < this.greenUntil)
        if(moving)
        {
            const r = this.cross(this.gates[this.next], this.prev, p)
            if(r === 1) this.pass(this.next, now)
            else if(r === 0) this.miss(this.next, now)
            if(!this.running) return                                                       // that was the finish
            this.hitBalloons(this.prev, p)
            this.hitBoosts(this.prev, p)
        }
        // the next gate breathes, the boost rings spin, the balloons bob
        if(this.next) { this.gateMatrix(this.next, 1 + Math.sin(t * 6) * 0.04); this.gateMesh.instanceMatrix.needsUpdate = true }
        this.placeBoosts(t)
        this.placeBalloons(t)
        // the boost trails from the wingtips
        const on = now < this.surgeEnd && !j.state.ground ? 1 : 0
        if(this.trailItems) this.trailItems.forEach((it, k) => { this.trailRefs[k].getWorldPosition(it.position); it.alpha = on })
        if(this.mark.hidden === !j.state.ground) this.mark.hidden = j.state.ground
        if(!j.state.ground) this.placeMarker(this.gates[this.next].c)
        j.aim = this.gates[this.next].c; j.aimN = this.gates[this.next].n                    // Jet.js steers gently toward it
        const h = this.hudState
        h.count = 0; h.keys = true; h.gate = this.next; h.time = (now - this.t0) / 1000 + this.pen; h.best = this.best; h.pen = this.pen
        g.hud.race(h)
        h.flash = false
    }
}
