/* Stage.js — our island, built for folio-2025's engine scale (his car is 2.6 m long, the camera 15-30 m away).
   Laid out in his spirit: open ground of grass islands on sand, a square with a fountain in the middle, and each place
   (the seven project buildings, the cabin, the five people) its own clearing, joined by slab paths, with signposts where
   the paths meet. The airstrip, the start hangar, coins and knock-over props. Models: his (world/bruno/), ours from
   Blender (world/models/), and a few Kenney starter-kit pieces (CC0) from GitHub through jsDelivr at pinned commits. */
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'   // our GLBs are meshopt-compressed (tools/compress_models.mjs)
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../engine/Game.js'
import { PropSet, TreeStand, baseParts, makeBushes, makeFlowers, makeSignpost, toPalette, loadFont } from './Props.js'
import { buildGroundAsync, curve } from './Ground.js'

const KIT = {
    platformer: 'https://cdn.jsdelivr.net/gh/KenneyNL/Starter-Kit-3D-Platformer@3fa8a04b1c01ab23db43123d4ce814a34c3fc7f0/models/',
}
const MODELS = {
    character: KIT.platformer + 'character.glb',
    coin: KIT.platformer + 'coin.glb',
    // folio-2025's models (Bruno Simon, MIT), Draco and KTX2: the trees and the things that stand in his world
    birchTree: 'bruno/birchTrees/birchTreesVisual.glb',
    oakTree: 'bruno/oakTrees/oakTreesVisual.glb',
    cherryTree: 'bruno/cherryTrees/cherryTreesVisual.glb',
    benches: 'bruno/benches/benches.glb',
    fences: 'bruno/fences/fences.glb',
    lanterns: 'bruno/lanterns/lanterns.glb',
    poleLights: 'bruno/poleLights/poleLights.glb',
    bricks: 'bruno/bricks/bricks.glb',
    explosiveCrates: 'bruno/explosiveCrates/explosiveCrates.glb',
    // ours, built in Blender by tools/blender-scripts/bake_models.py (AO baked into vertex colours)
    fountain: 'models/fountain.glb',
    truck: 'models/truck.glb',
    desk: 'models/desk.glb',
    arch: 'models/arch.glb',
    jet: 'models/jet.glb',
    starthangar: 'models/starthangar.glb',
    cabin: 'models/cabin.glb',
    doorway: 'models/doorway.glb',
    chest: 'models/chest.glb',
    token: 'models/token.glb',
    'place-lab': 'models/place-lab.glb',
    'place-garage': 'models/place-garage.glb',
    'place-mission': 'models/place-mission.glb',
    'place-studio': 'models/place-studio.glb',
    'place-bullets': 'models/place-bullets.glb',
    'place-matcher': 'models/place-matcher.glb',
    'place-cs37': 'models/place-cs37.glb',
}

// every model's bytes, requested as soon as the game starts (Game.init), before the renderer and Rapier are up; the
// loader parses them in loadModels once it exists. name -> Promise<[ ArrayBuffer, its folder's URL ]>
export function prefetchModels()
{
    const out = {}
    for(const [ name, path ] of Object.entries(MODELS))
    {
        const url = new URL(path, location.href).href
        out[name] = fetch(url).then(r => r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status + ' ' + url))).then(b => [ b, url.slice(0, url.lastIndexOf('/') + 1) ])
        out[name].catch(() => {})           // loadModels falls back to the loader
    }
    return out
}

// one GLTF loader for every model: ours are meshopt-compressed; the world art in world/bruno/ is Draco with KTX2 textures
let sharedLoader = null
export function gltfLoader(renderer)
{
    if(sharedLoader) return sharedLoader
    const draco = new DRACOLoader().setDecoderPath('engine/decoders/draco/')
    const ktx2 = new KTX2Loader().setTranscoderPath('engine/decoders/basis/')
    if(renderer) ktx2.detectSupport(renderer)
    draco.preload()                                    // fetch and compile both decoders' WASM now, not at the first model
    if(renderer) ktx2.init().catch(() => {})
    sharedLoader =new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder)
    return sharedLoader
}

// leaf colours, shadow side then sun side: his World.js (birch, oak, cherry) and Bushes.js
const TREE_COLORS = { birch: [ '#ff4f2b', '#ff903f' ], oak: [ '#b4b536', '#d8cf3b' ], cherry: [ '#ff6d6d', '#ff9990' ] }
const BUSH_COLORS = [ '#b4b536', '#d8cf3b' ]

// ground colours shared by the terrain, the grass blades and the light bounce (Look.js)
export const PALETTE = { grass: '#b8b62e', grass2: '#a9a828', hill: '#b8b62e', sand: '#ffa94e', wet: '#ffa94e', teal: '#5bc2b9', deep: '#13375f', slabHigh: '#ffcf8b', slabLow: '#a87762', asphalt: '#6a6b7c', marking: '#ffe9c4' }   // his terrain gradient and slab colours (Terrain.js, Floor.js)

// the start hangar (Hangar.js, starthangar.glb) at the runway's west end: its floor centre; the jet waits at (-1, -3)
// inside it facing the open front, so it rolls straight out onto the runway
export const HANGAR = { x: - 123, y: 0.64, z: - 109 }   // y: the floor top, 4 cm over the ground (0.6) so the two never z-fight
export const START_SPOT = { x: HANGAR.x - 8.6, y: HANGAR.y + 3.6, z: HANGAR.z - 5.7 }   // you, upstairs in its office (Reveal's disc)
export const START_TRUCK = { x: HANGAR.x - 2, z: HANGAR.z + 8 }   // the truck, inside by its roll-up door
export const R_LAND = 150                 // the island's smallest radius (m): every hidden place and the town are inside it
// the coast: headlands and bays instead of a circle. The shore's radius turns with the bearing, 150 to 178 m, then the
// beach runs 28 m into the sea (terrain half-width 210)
let coastX = NaN, coastZ = NaN, coastLast = 0      // the last answer: Ground.js asks for the same point twice in a row (height, then grass)
export function coastR(x, z)
{
    if(x === coastX && z === coastZ) return coastLast
    const a = Math.atan2(z, x)
    const n = (Math.sin(2 * a + 0.7) * 0.45 + Math.sin(3 * a + 2.1) * 0.3 + Math.sin(5 * a + 4.0) * 0.2 + Math.sin(9 * a + 1.1) * 0.1) / 1.05
    coastX = x; coastZ = z; coastLast = R_LAND + 14 + 14 * Math.max(-1, Math.min(1, n))
    return coastLast
}
const TE = 210, SEG = 140                 // terrain half-extent and grid

// small deterministic noise
function hash(x, y) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 }
function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v }
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

// flat zones: town, runway, stations (x, z, half-width, half-depth)
const FLAT = [
    { x: 0, z: 0, w: 62, d: 62 },
    { x: 0, z: -112, w: 118, d: 16 },
]
// open parkland in his spirit: a square in the middle, and each place its own clearing with room round it, joined by
// slab paths (planRoads). The five people stand at the paths' far ends, out toward the coast
export const STATION_SPOTS = [ [ 0, 96 ], [ - 100, 24 ], [ 100, 22 ], [ - 96, - 42 ], [ 84, - 62 ] ]
// the places: [ x, z, yaw ], the door facing along (sin yaw, cos yaw)
// - the cadet software on four clearings round the square, each door turned toward the square, but never more than
//   50° from the play camera's corner, so the door is in view as you walk up
// - the flight work on the airfield's apron, its doors toward the apron road and the square
// - the cabin (my room) past the studio, on the high ground
const CORNER = Math.PI / 4
const facing = (x, z) => { const a = Math.atan2(- x, - z), d = Math.atan2(Math.sin(a - CORNER), Math.cos(a - CORNER)); return [ x, z, CORNER + Math.max(- 0.87, Math.min(0.87, d)) ] }
export const APRON = { z: - 80, x0: - 62, x1: 72 }          // the apron road along the airfield, north of the places
export const HIDDEN_SPOTS = {
    cabin: facing(- 60, 66),
    doors: {
        bullets: facing(- 46, - 30), cs37: facing(46, - 32), matcher: facing(46, 40), studio: facing(- 44, 38),
        garage: [ - 50, - 87, 0 ], lab: [ 18, - 87, 0 ], mission: [ 58, - 87, 0 ],
    },
}
export const PLAZA = { x: 0, z: 0, r: 16 }
FLAT.push({ x: 5, z: - 86, w: 74, d: 14 })                  // the apron and the slope up to the square
// a point `out` m in front of a spot's door
export const front = ([ x, z, yaw ], out) => [ x + Math.sin(yaw) * out, z + Math.cos(yaw) * out ]
// every area's centre and the radius kept clear of trees (setTrees) and coins
export const AREAS = () => [ { x: PLAZA.x, z: PLAZA.z, r: 26 }, ...[ HIDDEN_SPOTS.cabin, ...Object.values(HIDDEN_SPOTS.doors) ].map(([ x, z ]) => ({ x, z, r: 15 })),
    ...STATION_SPOTS.map(([ x, z ]) => ({ x, z, r: 12 })) ]

// his ground: grass in islands on sand (0 sand, 1 grass), and sand round every area, so each place stands in its own
// clearing. Ground.js paints it, Grass.js grows blades only where it is high, the trees stand on it (setTrees)
let AREA_LIST = null
export function grassMask(x, z)
{
    AREA_LIST = AREA_LIST || AREAS()
    let k = smooth(0.36, 0.52, vnoise(x * 0.035 + 11, z * 0.035 - 4) * 0.75 + vnoise(x * 0.12 + 2, z * 0.12 + 9) * 0.25)
    for(const c of AREA_LIST)          // the box test first: Ground.js asks this a million times at load
    {
        const dx = x - c.x, dz = z - c.z, R = c.r + 8
        if(dx >= R || dx <= - R || dz >= R || dz <= - R) continue
        const d = Math.hypot(dx, dz); if(d < R) k *= smooth(c.r * 0.7, R, d)
    }
    return k
}

// the hills before any levelling
function rise(x, z)
{
    const r = Math.hypot(x, z)
    return (vnoise(x * 0.025, z * 0.025) - 0.5) * 9 + (vnoise(x * 0.07 + 9, z * 0.07) - 0.5) * 2.5 + 2.2
        + smooth(90, 140, r) * smooth(0, 1, vnoise(x * 0.012 + 40, z * 0.012)) * 9     // hills near the edge
}
// each place stands on a small level pad at the ground's own height there (before any pad)
const PAD_SPOTS = [ HIDDEN_SPOTS.cabin, ...Object.values(HIDDEN_SPOTS.doors), ...STATION_SPOTS ]
export let PADS = []
PADS = PAD_SPOTS.map(([ x, z ]) => ({ x, z, w: 11, d: 11, y: height(x, z), round: true }))      // round, so no square terrace shows

export function height(x, z)
{
    const r = Math.hypot(x, z)
    let h = rise(x, z)
    let flat = 0
    for(const f of FLAT) flat = Math.max(flat, 1 - smooth(0.75, 1.25, Math.max(Math.abs(x - f.x) / f.w, Math.abs(z - f.z) / f.d)))
    // the airfield: flat from the runway north past the start disc, the letters and the hangar (fading 26–40 m out),
    // and south of it one low beach down to the sea, so no ridge stands across the strip
    const dz = z + 112, rwX = 1 - smooth(112, 124, Math.abs(x))
    flat = Math.max(flat, rwX * (dz > 0 ? 1 - smooth(26, 40, dz) : 1))
    // the start hangar's ground, out past the runway's west end on a spit of land, wide enough on the north side for
    // the truck's driveway from its roll-up door
    const west = smooth(- 96, - 104, x) * (1 - smooth(140, 150, - x)) * (1 - smooth(18, 26, Math.abs(z + 109)))
    flat = Math.max(flat, west)
    h = h * (1 - flat) + 0.6 * flat
    if(r > R_LAND)                     // coastR is never under R_LAND, so inside it the beach term is 0
    {
        const rc = coastR(x, z), coast = smooth(rc, rc + 28, r) * (1 - rwX * (1 - smooth(10, 16, Math.abs(dz)))) * (1 - west)   // beach down into the sea; not under the runway's ends
        h = h * (1 - coast) - 4 * coast
    }
    for(const f of PADS) { const ex = Math.max(f.w, f.d) * 1.3; if(x - f.x >= ex || f.x - x >= ex || z - f.z >= ex || f.z - z >= ex) continue; const k = 1 - smooth(0.6, 1.25, f.round ? Math.hypot(x - f.x, z - f.z) / f.w : Math.max(Math.abs(x - f.x) / f.w, Math.abs(z - f.z) / f.d)); if(k > 0) h += (f.y - h) * k }
    return h
}

// height, coastR and grassMask with everything they read, as source text: Ground.js runs them in workers to make the
// ground map off the main thread. If they come to read anything not listed here, the worker fails and Ground.js makes
// the map on the main thread instead
export function terrainSource()
{
    AREA_LIST = AREA_LIST || AREAS()
    const json = JSON.stringify
    return `const R_LAND = ${R_LAND}, FLAT = ${json(FLAT)}, PADS = ${json(PADS)}, smooth = ${smooth}
        let AREA_LIST = ${json(AREA_LIST)}, coastX = NaN, coastZ = NaN, coastLast = 0
        ${hash}
        ${vnoise}
        ${rise}
        ${coastR}
        ${height}
        ${grassMask}`
}

export class Stage
{
    constructor()
    {
        this.game = Game.getInstance()
        this.models = {}
        this.animated = []
        this.coins = []
        this.signposts = []                    // Game.js merges each into a few draws
        this.occluders = []                    // houses that fade when they hide the player from the camera
        this.houses = []                       // big placed models that squash when the truck hits them (Juice)
        this.height = height
        this.grassMask = grassMask

        const respawn = (name, x, z, rotation = 0, lift = 1.6) => ({ name, position: new THREE.Vector3(x, height(x, z) + lift, z), rotation })
        // the first is the truck's start: inside the start hangar, nose toward its roll-up door (Hangar.js)
        const list = [ respawn('start', START_TRUCK.x, START_TRUCK.z, - Math.PI / 2, 1.0), respawn('town', 8, 14, 0), respawn('runway', - 70, - 112, 0) ]   // runway: past the name (Letters.js, x -92)
        this.respawns = {
            items: list,
            getDefault: () => list[0],
            getByName: (name) => list.find(r => r.name === name) || list[0],
            getClosest: (position) => list.reduce((best, r) => r.position.distanceTo(position) < best.position.distanceTo(position) ? r : best, list[0]),
        }
    }

    async build(progress)
    {
        const mark = (name) => performance.mark('w:stage.' + name)
        // the ring now draws every frame, and a slice per frame would stretch what is left of the ground over many of
        // them: once the ring's first frame is up, the rest is made in one go
        if(this.groundPace) requestAnimationFrame(() => { this.groundPace.budget = Infinity })
        const font = loadFont()                                 // the signs' type, while the models load
        const models = this.loadModels(progress)                 // the models download (and Draco/KTX2 decode in workers) while the ground is made
        this.setLights()
        this.setTerrain()
        mark('terrain')
        this.setWater()
        this.setRoads()
        this.setRunway()
        await models
        mark('models')
        await font
        mark('font')
        this.setTown()
        mark('town')
        this.setTrees()
        mark('trees')
        this.setProps()
        this.setCoins()
        this.setSigns()
        mark('rest')
        await this.groundReady
        mark('ground')
        this.game.ticker.events.on('tick', () => this.update(), 8)
    }

    // ---------------------------------------------------------------- light, sky, fog
    setLights()
    {
        const scene = this.game.scene
        scene.background = new THREE.Color('#9fd2ec')
        scene.fog = new THREE.Fog('#bfe0ef', 70, 190)
        this.hemi = new THREE.HemisphereLight('#e8f4ff', '#7a8c5a', 1.6)
        scene.add(this.hemi)
        this.sun = new THREE.DirectionalLight('#fff3dc', 2.6)
        this.sun.castShadow = true
        this.sun.shadow.mapSize.set(2048, 2048)
        const c = this.sun.shadow.camera; c.left = - 40; c.right = 40; c.top = 40; c.bottom = - 40; c.near = 1; c.far = 160
        this.sun.shadow.bias = - 0.0005
        this.sunOffset = new THREE.Vector3(30, 60, 20)
        scene.add(this.sun, this.sun.target)
    }

    // ---------------------------------------------------------------- terrain: one mesh + one Rapier heightfield on the same grid
    // the ground's data map, made in slices: Game.init starts it while the GPU and Rapier start up (the main thread is
    // idle then), and build() waits for it before it returns (Grass and Look read it after)
    startGround()
    {
        if(!this.roads) this.planRoads()
        this.groundPace = { budget: 24 }
        this.groundReady = buildGroundAsync({ roads: this.roads, discs: this.discs, height, coastR, TE, grassMask, terrain: terrainSource() }, this.groundPace).then(g => { this.ground = g })
        return this.groundReady
    }

    setTerrain()
    {
        // the data map (Ground.js): paths, grass and water depth, read by Look.js; the mesh carries no vertex colours
        if(!this.groundReady) this.startGround()
        const geo = new THREE.PlaneGeometry(TE * 2, TE * 2, SEG, SEG); geo.rotateX(- Math.PI / 2)
        const pos = geo.attributes.position
        for(let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)))
        geo.computeVertexNormals()
        const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: '#ffffff' }))
        mesh.receiveShadow = true; mesh.userData.ground = true; mesh.userData.terrain = true          // Look.js paints it from the data map

        this.game.scene.add(mesh)

        const N = SEG, hts = new Float32Array((N + 1) * (N + 1))
        for(let j = 0; j <= N; j++) for(let i = 0; i <= N; i++) hts[i + j * (N + 1)] = height(- TE + 2 * TE * j / N, - TE + 2 * TE * i / N)
        this.game.objects.add(null, { type: 'fixed', friction: 0.6, category: 'floor', colliders: [ { shape: 'heightfield', parameters: [ N, N, hts, { x: TE * 2, y: 1, z: TE * 2 } ], category: 'floor' } ] })
    }

    setWater()
    {
        const water = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshLambertMaterial({ color: '#2f9fd0', transparent: true, opacity: 0.85 }))
        water.rotation.x = - Math.PI / 2; water.position.y = - 0.4
        this.water = water
        this.game.scene.add(water)
    }

    // ---------------------------------------------------------------- roads: slab paths, painted into the ground's data map (Ground.js)
    // a road is { points, width }: Map.js draws it, nearRoad() and Grass.js keep clear of it, and the terrain shows it as slabs
    ribbon(points, width)
    {
        const xs = points.map(p => p[0]), zs = points.map(p => p[1])
        const road = { points, width, box: [ Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs) ] };
        (this.roads = this.roads || []).push(road)
        return road
    }
    path(ax, az, bx, bz, step = 2) { const n = Math.max(2, Math.ceil(Math.hypot(bx - ax, bz - az) / step)); return Array.from({ length: n + 1 }, (_, i) => [ ax + (bx - ax) * i / n, az + (bz - az) * i / n ]) }
    // a line from a to b bent sideways by up to `amp` m in between (never at the ends), as a smooth curve
    wander(a, b, amp, seed, n = 5)
    {
        const R = rng(seed), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = - dz / l, nz = dx / l
        const pts = [ a ]
        let side = R() < 0.5 ? - 1 : 1
        for(let i = 1; i < n; i++) { const t = i / n, o = amp * Math.sin(Math.PI * t) * side * (0.5 + R() * 0.5); side = - side; pts.push([ a[0] + dx * t + nx * o, a[1] + dz * t + nz * o ]) }
        pts.push(b)
        return curve(pts, 2.5)
    }
    // the town's ring: a square of half-side h with rounded corners
    roundedRing(h, r, step = 2.5)
    {
        const out = [], c = h - r, corners = [ [ c, c, 0 ], [ - c, c, 0.5 ], [ - c, - c, 1 ], [ c, - c, 1.5 ] ]    // each: the arc's centre and its start angle (× π)
        corners.forEach(([ cx, cz, a0 ]) =>
        {
            const n = Math.max(3, Math.ceil(Math.PI / 2 * r / step))
            for(let i = 0; i <= n; i++) { const a = (a0 + 0.5 * i / n) * Math.PI; out.push([ cx + Math.cos(a) * r, cz + Math.sin(a) * r ]) }
        })
        out.push(out[0].slice())
        return out
    }

    // every area joins the square: the start hangar's driveway past the mailbox to the apron, the avenue up to the
    // square, a path out of the square to each of the four places, on from each place to a person, the cabin past the
    // studio, the flight doors off the apron, the podium at the course's start. Each place and person stands on a slab
    // forecourt (discs), like his areas. Coordinates: HANGAR, STATION_SPOTS, HIDDEN_SPOTS, APRON and PLAZA above; the
    // mailbox (Mailbox.js) and the podium (Course.js) are noted where used
    planRoads()
    {
        this.roads = []
        this.discs = [ { x: PLAZA.x, z: PLAZA.z, r: PLAZA.r } ]
        const add = (pts, w) => this.ribbon(pts, w)
        const D = HIDDEN_SPOTS.doors, F = k => front(D[k], 6.5)
        const onSquare = ([ x, z ]) => { const l = Math.hypot(x, z); return [ x / l * (PLAZA.r - 2), z / l * (PLAZA.r - 2) ] }
        const person = ([ x, z ]) => { const f = Math.atan2(- x, - z); return [ x + Math.sin(f) * 5.5, z + Math.cos(f) * 5.5 ] }
        const P = STATION_SPOTS.map(person)
        // out of the square to the four places, and on from each to a person
        const four = [ [ 'bullets', 3 ], [ 'cs37', 4 ], [ 'matcher', 2 ], [ 'studio', 1 ] ]
        four.forEach(([ k, i ], n) =>
        {
            add(this.wander(onSquare(F(k)), F(k), 4, 31 + n), 4)
            add(this.wander(F(k), P[i], 5, 41 + n), 3)
        })
        add(this.wander(onSquare(P[0]), P[0], 5, 11), 4)                 // the square to the person in the south
        const cabin = front(HIDDEN_SPOTS.cabin, 6.5)
        add(this.wander(F('studio'), cabin, 3, 21), 3)                    // the cabin past the studio
        // the airfield: the apron road in front of the flight doors, the avenue up to the square
        add(this.wander([ APRON.x0 + 6, APRON.z ], [ APRON.x1, APRON.z ], 2.5, 17, 8), 5.5)
        add(this.wander([ 0, APRON.z ], [ 0, - PLAZA.r + 2 ], 3, 18), 4)
        add(this.path(0, APRON.z, 0, - 98), 4)                            // on to the runway's edge
        for(const k of [ 'garage', 'lab', 'mission' ]) { const [ x, z ] = D[k]; add(this.path(x, z + 4, x, APRON.z), 3.5) }
        const hd = HIDDEN_SPOTS.hangarDoor || [ - 18, - 89.4, 0 ]; add(this.path(hd[0], hd[1] + 3, hd[0], APRON.z), 3.5)    // the hangar page's side door
        add(this.wander(P[3], [ APRON.x0 + 8, APRON.z ], 3, 19), 3.5)       // the person in the north-west to the apron's west end
        add(this.wander(P[4], [ APRON.x1 - 4, APRON.z ], 3, 22), 3.5)       // the person in the north-east to its east end
        // from the start hangar's roll-up door past the mailbox (-88, -95) to the apron's west end
        const door = [ HANGAR.x - 2, HANGAR.z + 12.6 ]
        add(curve([ door, [ door[0] - 0.5, door[1] + 4 ], [ door[0] + 5, door[1] + 7.5 ], [ door[0] + 16, door[1] + 7 ], [ - 100, - 91.5 ], [ - 88, - 92.5 ], [ - 76, - 91 ], [ - 66, - 87 ], [ APRON.x0 + 7, APRON.z - 1 ] ], 2.5), 4.5)
        // the course's start: the podium (Course.js PODIUM) stands at (80, -99.5)
        add(this.wander([ APRON.x1, APRON.z ], [ 80, - 96 ], 2, 20, 3), 3.5)
        // forecourts
        for(const k of Object.keys(D)) { const [ x, z ] = front(D[k], k === 'garage' || k === 'lab' || k === 'mission' ? 5 : 4.5); this.discs.push({ x, z, r: 5 }) }
        this.discs.push({ x: cabin[0], z: cabin[1], r: 4.5 })
        STATION_SPOTS.forEach(([ x, z ]) => this.discs.push({ x, z, r: 6 }))
    }

    setRoads()
    {
        // the paths are painted in setTerrain; the plaza disc is part of the same map. Nothing else to build.
        if(!this.roads) this.planRoads()
    }

    setRunway()
    {
        const z = - 112, y = height(0, z)
        const strip = new THREE.Mesh(new THREE.BoxGeometry(220, 0.1, 18), new THREE.MeshLambertMaterial({ color: PALETTE.asphalt }))
        strip.position.set(0, y + 0.03, z); strip.receiveShadow = true; strip.userData.ground = true; strip.userData.asphalt = true; this.game.scene.add(strip)
        const mark = new THREE.MeshLambertMaterial({ color: PALETTE.marking })
        const marks = []                                                  // the centre line and the threshold bars: one mesh, one draw
        for(let x = - 96; x <= 96; x += 12) marks.push(new THREE.BoxGeometry(6, 0.12, 0.6).translate(x, y + 0.05, z))
        for(const s of [ - 1, 1 ]) for(let k = 0; k < 6; k++) marks.push(new THREE.BoxGeometry(5, 0.12, 0.9).translate(s * 104, y + 0.05, z - 6.5 + k * 2.6))
        this.game.scene.add(new THREE.Mesh(mergeGeometries(marks), mark))
        this.runway = { x0: - 110, x1: 110, z, y }
        // the start hangar's apron (in starthangar.glb) meets the strip's west end, so the jet rolls straight out; the
        // truck's driveway from the roll-up door is the first path in planRoads()
    }

    // ---------------------------------------------------------------- Kenney models
    async loadModels(progress)
    {
        const loader = gltfLoader(this.game.rendering.renderer), names = Object.keys(MODELS), fetched = this.game.modelFetch || {}
        let done = 0
        // the bytes were requested when the game started (prefetchModels); parse them here, or load them if that failed
        const get = (name) => fetched[name] ? fetched[name].then(([ buffer, base ]) => loader.parseAsync(buffer, base)) : loader.loadAsync(MODELS[name])
        await Promise.all(names.map(name => get(name).catch(() => loader.loadAsync(MODELS[name])).then(g => { this.models[name] = g }).catch(e => { console.warn('model failed', name, e) }).finally(() => progress(++done / names.length))))
        // our Blender buildings in his palette's colours (Props.toPalette); every copy shares these materials
        for(const name of [ 'cabin', 'fountain', 'starthangar', 'doorway', ...names.filter(n => /^place-/.test(n)) ]) if(this.models[name]) toPalette(this.models[name].scene)
    }

    // a placed copy of a model, scaled so its footprint (or height) matches `size`, sitting on the ground
    place(name, x, z, { size = 6, by = 'width', rotation = 0, collide = true, y = null } = {})
    {
        const src = this.models[name]; if(!src) return null
        const obj = src.scene.clone(true)
        const box = new THREE.Box3().setFromObject(obj), s = box.getSize(new THREE.Vector3())
        const k = size / (by === 'height' ? s.y : Math.max(s.x, s.z))
        obj.scale.setScalar(k); obj.rotation.y = rotation
        const gy = y === null ? height(x, z) : y
        obj.position.set(x, gy - box.min.y * k, z)
        obj.traverse(c => { if(c.isMesh) { c.castShadow = true; c.receiveShadow = true } })
        this.game.scene.add(obj)
        if(collide && size >= 8)
        {
            obj.traverse(c => { if(c.isMesh) { c.material = c.material.clone(); c.material.userData.fade = true } })      // Look dithers it
            const sphere = new THREE.Box3().setFromObject(obj).getBoundingSphere(new THREE.Sphere())
            this.occluders.push({ obj, sphere, fade: 1 })
            this.houses.push({ obj, x, z, r: Math.min(sphere.radius * 0.7, size * 0.6) })
        }
        if(collide)
        {
            obj.updateMatrixWorld(true)
            const wb = new THREE.Box3().setFromObject(obj), ws = wb.getSize(new THREE.Vector3()), wc = wb.getCenter(new THREE.Vector3())
            this.game.objects.add(null, { type: 'fixed', friction: 0.5, colliders: [ { shape: 'cuboid', parameters: [ ws.x / 2 * 0.92, ws.y / 2, ws.z / 2 * 0.92 ], position: wc } ] })
        }
        if(this.game.look) this.game.look.convert(obj)          // placed after the world was converted (stations)
        return obj
    }

    // the square: the fountain in the middle, then the old runway hangar. No filler houses: every building on the
    // island is a place you can go into (Room.js puts them at HIDDEN_SPOTS)
    setTown()
    {
        this.ringCount = 0                                                                         // Room.setHouseDoors: no town houses
        this.place('fountain', PLAZA.x, PLAZA.z, { size: 9 })
        this.setStreet()
        this.hangarIndex = this.houses.length                                                      // the old runway hangar
        this.place('garage', - 22, - 96.5, { size: 19.4, rotation: 0 })                           // our hangar with its annex, at 1:1, doors at the runway's edge
    }

    // ---------------------------------------------------------------- his benches and fences, bushes and flowers, round the square and the places
    setStreet()
    {
        const R = rng(8)
        const M = this.models, toward = this.cameraDirection()
        // benches round the square, facing the fountain (his Benches: light bodies you can knock over); the places have their own
        const seats = []
        for(let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.26; seats.push({ x: Math.cos(a) * 13.5, z: Math.sin(a) * 13.5, yaw: Math.atan2(- Math.cos(a), - Math.sin(a)) }) }
        const spots = [ HIDDEN_SPOTS.cabin, ...Object.values(HIDDEN_SPOTS.doors) ]
        if(M.benches) this.benches = new PropSet(M.benches, seats)
        // a paddock fence beside the hangar (his Fences), and a short run behind each person
        if(M.fences)
        {
            const run = []
            for(let k = 0; k < 8; k++) run.push({ x: 40 + k * 2.16, z: - 98, yaw: 0 })
            for(let k = 0; k < 3; k++) run.push({ x: 56.2, z: - 95.9 + k * 2.16, yaw: Math.PI / 2 })
            for(const [ x, z ] of STATION_SPOTS)
            {
                const f = Math.atan2(- x, - z), bx = x - Math.sin(f) * 4.2, bz = z - Math.cos(f) * 4.2, sx = Math.cos(f), sz = - Math.sin(f)
                for(let k = - 2; k <= 2; k++) run.push({ x: bx + sx * k * 2.16, z: bz + sz * k * 2.16, yaw: f })
            }
            this.fences = new PropSet(M.fences, run)
        }
        // bushes: a pair flanking each door and a pair at the back corners, a ring round the square
        const bush = []
        for(const sp of spots)
        {
            const [ x, z, yaw ] = sp, fx = Math.sin(yaw), fz = Math.cos(yaw), sx = fz, sz = - fx
            for(const side of [ - 1, 1 ]) bush.push([ x + fx * 4.4 + sx * side * (4.6 + R()), z + fz * 4.4 + sz * side * (4.6 + R()), 0.8 + R() * 0.5 ])
            for(const side of [ - 1, 1 ]) bush.push([ x - fx * 3 + sx * side * (5.5 + R()), z - fz * 3 + sz * side * (5.5 + R()), 1 + R() * 0.5 ])
        }
        for(let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, x = Math.cos(a) * 17.5, z = Math.sin(a) * 17.5; if(!this.nearRoad(x, z, 2)) bush.push([ x, z, 0.9 + R() * 0.4 ]) }
        // clumps along the paths, as his line his roads: every 9 m or so, on one side or the other, clear of the areas
        const areas = AREAS()
        for(const r of this.roads)
        {
            let run = 0
            for(let i = 1; i < r.points.length; i++)
            {
                const [ ax, az ] = r.points[i - 1], [ bx, bz ] = r.points[i], l = Math.hypot(bx - ax, bz - az) || 1
                run += l
                if(run < 7 + R() * 6) continue
                run = 0
                if(R() < 0.35) continue
                const side = R() < 0.5 ? - 1 : 1, o = r.width / 2 + 1.6 + R() * 1.2, x = bx - (bz - az) / l * o * side, z = bz + (bx - ax) / l * o * side
                if(Math.hypot(x, z) > 140 || areas.some(c => Math.hypot(x - c.x, z - c.z) < c.r * 0.6) || this.nearRoad(x, z, 4.6) || height(x, z) < 0.4) continue
                if(Math.abs(z + 112) < 14 || (z < - 74 && x < - 96)) continue                            // not on the runway or the start hangar's ground
                bush.push([ x, z, 0.7 + R() * 0.6 ])
            }
        }
        this.bushes = makeBushes(toward, bush.map(([ x, z, k ]) => [ x, height(x, z), z, k ]), BUSH_COLORS)
        // flowers (his Flowers): a cluster beside every other bush and a ring outside the square's
        const beds = bush.filter((_, i) => i % 2 === 0).map(([ x, z ]) => [ x + 1.6, 0, z + 1.2 ])
        for(let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; beds.push([ Math.cos(a) * 20.5, 0, Math.sin(a) * 20.5 ]) }
        this.flowers = makeFlowers(beds)
    }

    // ---------------------------------------------------------------- signposts where the paths meet
    // each board points at a place and carries its one-word name: door labels (site.js world.doors), the people's section
    // titles (home.sections), world.places, and world.signs for the square and any shorter name
    setSigns()
    {
        const S = this.game.site, W = S.world || {}, short = W.signs || {}, secs = (S.home && S.home.sections) || []
        const doors = {}; for(const d of W.doors || []) doors[d.id] = d.label
        const at = { square: [ PLAZA.x, PLAZA.z ], room: HIDDEN_SPOTS.cabin, hangar: HIDDEN_SPOTS.hangarDoor || [ - 18, - 89.4 ], circuit: [ 80, - 99.5 ], mailbox: [ - 88, - 95 ] }   // the podium: Course.js PODIUM; the mailbox: Mailbox.js
        for(const [ k, v ] of Object.entries(HIDDEN_SPOTS.doors)) at[k] = v
        secs.slice(0, STATION_SPOTS.length).forEach((s, i) => { at[s.id] = STATION_SPOTS[i] })
        const name = id => short[id] || doors[id] || (secs.find(s => s.id === id) || {}).title || (W.places || {})[id]
        const sign = (x, z, ids) =>
        {
            const boards = ids.filter(id => at[id] && name(id)).map(id => ({ text: name(id), yaw: Math.atan2(- (at[id][1] - z), at[id][0] - x) }))
            if(boards.length) this.signposts.push(makeSignpost(x, z, boards))
        }
        const D = HIDDEN_SPOTS.doors, beside = (sp, out, side) => { const [ fx, fz ] = front(sp, out); return [ fx - Math.cos(sp[2]) * side, fz + Math.sin(sp[2]) * side ] }
        const id = i => (secs[i] || {}).id
        sign(- 93, - 87.5, [ 'square', 'garage', 'hangar', 'circuit' ])                  // out of the start hangar, by the mailbox
        sign(- 4.5, - 74, [ 'square', 'lab', 'mission', 'garage', 'circuit' ])            // the apron's middle
        sign(- 4, - PLAZA.r - 1.5, [ 'bullets', 'cs37', 'matcher', 'studio', id(0) ])      // arriving on the square
        sign(...beside(D.bullets, 6, 6), [ id(3), 'square' ])
        sign(...beside(D.cs37, 6, 6), [ id(4), 'square' ])
        sign(...beside(D.matcher, 6, 6), [ id(2), 'square' ])
        sign(...beside(D.studio, 6, 6), [ id(1), 'room', 'square' ])
    }

    // ---------------------------------------------------------------- folio-2025's trees (birch, oak, cherry), instanced
    setTrees()
    {
        // groves on the grass islands like his (grassMask), a few strays on the sand; never on a path,
        // in an area's clearing, on the airfield or on the beach
        const R = rng(9), spots = [], areas = AREAS(), keep = FLAT.slice(1)
        const ok = (x, z, road = 6) => !(spots.some(([ sx, sz ]) => Math.hypot(sx - x, sz - z) < 3.2)
            || keep.some(f => Math.abs(x - f.x) < f.w + 4 && Math.abs(z - f.z) < f.d + 4) || PADS.some(f => Math.hypot(x - f.x, z - f.z) < f.w + 2)
            || areas.some(c => Math.hypot(x - c.x, z - c.z) < c.r) || this.nearRoad(x, z, road) || height(x, z) < 1.2)
        // a grove behind every place and person, so each stands in a clearing with its back to the trees, open to its path
        const behind = [ ...[ HIDDEN_SPOTS.cabin, ...Object.values(HIDDEN_SPOTS.doors).slice(0, 4) ].map(([ x, z, yaw ]) => [ x, z, yaw, 16 ]),
            ...STATION_SPOTS.map(([ x, z ]) => [ x, z, Math.atan2(- x, - z), 13 ]) ]
        for(const [ x, z, yaw, r0 ] of behind) for(let n = 0; n < 40; n++)
        {
            const a = yaw + Math.PI + (R() - 0.5) * 2.6, r = r0 + R() * 9, tx = x + Math.sin(a) * r, tz = z + Math.cos(a) * r
            if(ok(tx, tz, 5)) spots.push([ tx, tz ])
        }
        for(let n = 0; n < 4000 && spots.length < 760; n++)
        {
            const a = R() * Math.PI * 2, r = 18 + Math.sqrt(R()) * (R_LAND - 20), x = Math.cos(a) * r, z = Math.sin(a) * r
            if(grassMask(x, z) < 0.6 && R() > 0.04) continue                                // on the grass islands, a few strays on the sand
            if(ok(x, z)) spots.push([ x, z ])
        }
        // his mix: mostly oak, patches of birch, cherry near the areas
        const P = rng(19), M = this.models, items = [], list = []
        spots.forEach(([ x, z ], i) =>
        {
            const near = areas.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 14)
            let sp = vnoise(x * 0.05 + 5, z * 0.05) > 0.62 ? 'birch' : 'oak'
            if(near && P() < 0.35) sp = 'cherry'
            const s = 0.65 + P() * 0.45, rot = P() * Math.PI * 2, y = height(x, z) - 0.05
            items.push({ i, sp, x, y, z, s, rot })
            const o = this.game.objects.add(null, { type: 'fixed', colliders: [ { shape: 'cylinder', parameters: [ 2.5 * s, 0.25 * s ], position: { x, y: y + 2.5 * s, z } } ] })
            list.push({ i, x, y, z, s, rot, r: 0.5 * s, collider: o.physical && o.physical.colliders[0] && o.physical.colliders[0].handle })
        })
        const species = {}
        for(const [ name, key ] of [ [ 'birch', 'birchTree' ], [ 'oak', 'oakTree' ], [ 'cherry', 'cherryTree' ] ]) if(M[key]) species[name] = { gltf: M[key], colors: TREE_COLORS[name] }
        this.stand = new TreeStand(this.cameraDirection(), species, items)
        // undergrowth: a bush at the foot of about half the trees, as his groves have
        const under = []
        for(const [ x, z ] of spots)
        {
            if(P() < 0.5) continue
            const a = P() * Math.PI * 2, r = 2.2 + P() * 2, bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r
            if(this.nearRoad(bx, bz, 4.6) || areas.some(c => Math.hypot(bx - c.x, bz - c.z) < c.r * 0.8) || height(bx, bz) < 0.8) continue
            under.push([ bx, height(bx, bz), bz, 0.7 + P() * 0.7 ])
        }
        if(under.length) this.undergrowth = makeBushes(this.cameraDirection(), under, BUSH_COLORS)
        this.trees = { trunk: this.stand.trunk, crown: this.stand.crown, list }       // Juice wobbles the trees through these
    }
    // the fixed camera's direction from its angles alone: the offset also holds a radius that is NaN while the
    // viewport has no size (a hidden tab at load), which made every leaf card NaN
    cameraDirection() { const s = this.game.view.spherical; return new THREE.Vector3().setFromSphericalCoords(1, s.phi, s.theta) }

    // is (x, z) within m of a road's edge-ish: the old test was a margin on the centre line, so the margin counts from 3.5 m
    nearRoad(x, z, m)
    {
        for(const r of this.roads || [])
        {
            const lim = r.width / 2 + m - 3.5, b = r.box
            if(x < b[0] - lim || x > b[2] + lim || z < b[1] - lim || z > b[3] + lim) continue
            const P = r.points
            for(let i = 0; i < P.length - 1; i++)
            {
                const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, l2 = dx * dx + dz * dz || 1
                const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2))
                if(Math.hypot(x - ax - dx * t, z - az - dz * t) < lim) return true
            }
        }
        return Math.hypot(x, z) < 16 + m - 3.5
    }

    // ---------------------------------------------------------------- things to knock over
    setProps()
    {
        const bricks = this.models.bricks; if(!bricks) return
        // his Bricks: light bodies, stacked in walls that narrow upward; each lies with its long side along x
        const probe = baseParts(bricks).box.getSize(new THREE.Vector3()), long = Math.max(probe.x, probe.z), yaw = probe.z > probe.x ? Math.PI / 2 : 0
        const spots = []
        const stack = (cx, cz, rows) =>
        {
            for(let r = 0; r < rows; r++) for(let i = 0; i < rows - r; i++)
                spots.push({ x: cx + (i - (rows - r - 1) / 2) * (long + 0.06), z: cz, yaw, up: r * (probe.y + 0.02) })
        }
        stack(20, 8, 4); stack(- 20, - 6, 3); stack(30, - 100, 5); stack(-60, -104, 4)
        this.bricks = new PropSet(bricks, spots, { mass: 0.4, threshold: 3, hit: this.brickHit() })
    }

    // a brick clonks only on a real knock: a spike well above its last contact force (a resting stack reports its
    // weight every frame), at most a few times a second
    brickHit()
    {
        let last = 0, at = 0
        return (force, p) =>
        {
            const g = this.game, now = performance.now(), spike = force > 12 && force > last * 1.8
            last = last * 0.8 + force * 0.2
            if(!spike || now - at < 220) return
            at = now
            g.sound && g.sound.clonk(Math.min(1, force / 60))
            if(force > 30 && g.juice) g.juice.dust(new THREE.Vector3(p.x, p.y - 0.3, p.z), 3, { size: 0.35 })
        }
    }

    setCoins()
    {
        const coin = this.models.coin; if(!coin) return
        const R = rng(21), spots = [ [ 0, 18 ], [ 20, 0 ], [ - 20, 0 ], [ 0, - 20 ] ]
        const areas = AREAS()
        while(spots.length < 24) { const a = R() * Math.PI * 2, r = 20 + R() * 110, x = Math.cos(a) * r, z = Math.sin(a) * r; if(height(x, z) > 0.8 && !this.nearRoad(x, z, 3) && !areas.some(c => Math.hypot(x - c.x, z - c.z) < c.r * 0.7)) spots.push([ x, z ]) }
        spots.forEach(([ x, z ]) =>
        {
            const obj = this.place('coin', x, z, { size: 1.3, by: 'height', collide: false, y: height(x, z) + 0.9 })
            if(obj) this.coins.push({ obj, x, z, y: obj.position.y, taken: false })
        })
        // drawn as one instanced mesh: each coin's object stays as the handle that is moved, spun and hidden
        let part = null
        if(this.coins.length) this.coins[0].obj.traverse(o => { if(o.isMesh && !part) part = o })
        if(!part) return
        const first = this.coins[0].obj; first.updateMatrixWorld(true)
        this.coinLocal = new THREE.Matrix4().copy(first.matrixWorld).invert().multiply(part.matrixWorld)
        const mesh = this.coinMesh = new THREE.InstancedMesh(part.geometry, part.material, this.coins.length)
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage)
        mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.name = 'coins'
        for(const c of this.coins) c.obj.removeFromParent()
        this.game.scene.add(mesh)
        this.syncCoins()
    }

    syncCoins()
    {
        const mesh = this.coinMesh; if(!mesh) return
        const m = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0)
        this.coins.forEach((c, i) => { if(!c.obj.visible) { mesh.setMatrixAt(i, zero); return } c.obj.updateMatrix(); mesh.setMatrixAt(i, m.multiplyMatrices(c.obj.matrix, this.coinLocal)) })
        mesh.instanceMatrix.needsUpdate = true
    }

    update()
    {
        const t = this.game.ticker.elapsed, dt = this.game.ticker.delta, f = this.game.view.focusPoint.smoothedPosition
        const sf = (this.game.room && this.game.room.sunAt) || f          // in the room the shadows follow the room
        if(!this.game.shadows) { this.sun.position.copy(sf).add(this.sunOffset); this.sun.target.position.copy(sf) }   // Shadows.js aims the sun once it runs
        this.water.position.x = f.x; this.water.position.z = f.z
        for(const c of this.coins) if(!c.taken) { c.obj.rotation.y = t * 2.2; c.obj.position.y = c.y + Math.sin(t * 2 + c.x) * 0.15 }
        this.syncCoins()
        for(const a of this.animated) { a.obj.position.x += a.drift * dt; if(a.obj.position.x > 220) a.obj.position.x = - 220 }

        // fade houses standing between the camera and the player (the chase camera sits behind you, so anything can come between)
        const cam = this.game.view.camera.position, seg = new THREE.Line3(cam, f), on = new THREE.Vector3()
        for(const o of this.occluders)
        {
            seg.closestPointToPoint(o.sphere.center, true, on)
            const hide = (on.distanceTo(o.sphere.center) < o.sphere.radius * 1.0 || cam.distanceTo(o.sphere.center) < o.sphere.radius * 1.25) && o.sphere.center.distanceTo(f) > 3     // on the camera's line, or the camera is up against it
            const want = hide ? 0.18 : 1
            if(Math.abs(o.fade - want) < 0.01) continue
            o.fade += (want - o.fade) * Math.min(1, dt * 8)
            o.obj.traverse(c => { if(c.isMesh) c.material.opacity = o.fade })
        }
    }
}
