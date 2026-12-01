/* Stage.js — our island, built for folio-2025's engine scale (his car is 2.6 m long, the camera 15-30 m away).
   A small, dense world: a town ring road, five résumé stations, an airstrip, coins and knock-over crates.
   Models: Kenney starter kits (CC0), loaded from GitHub through jsDelivr at pinned commits. Everything else is code. */
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'   // our GLBs are meshopt-compressed (tools/compress_models.mjs)
import { Game } from '../engine/Game.js'
import { PropSet, TreeStand, baseParts, makeBushes, makeFlowers } from './Props.js'
import { buildGround, curve } from './Ground.js'

const KIT = {
    racing: 'https://cdn.jsdelivr.net/gh/KenneyNL/Starter-Kit-Racing@2f2e5f2646dda89cb21d4e8539bab60c6e955dc8/models/',
    city: 'https://cdn.jsdelivr.net/gh/KenneyNL/Starter-Kit-City-Builder@4535092b740b378b700efd9df9e27a631815b84a/models/',
    platformer: 'https://cdn.jsdelivr.net/gh/KenneyNL/Starter-Kit-3D-Platformer@3fa8a04b1c01ab23db43123d4ce814a34c3fc7f0/models/',
    // KayKit City Builder Bits 1.0 by Kay Lousberg (CC0)
    kaykit: 'https://cdn.jsdelivr.net/gh/KayKit-Game-Assets/KayKit-City-Builder-Bits-1.0@63976910ca04d16f0fc531b9c614244be8128713/addons/kaykit_city_builder_bits/Assets/gltf/',
}
const MODELS = {
    truckRed: KIT.racing + 'vehicle-truck-red.glb',
    truckGreen: KIT.racing + 'vehicle-truck-green.glb',
    character: KIT.platformer + 'character.glb',
    coin: KIT.platformer + 'coin.glb',
    flag: KIT.platformer + 'flag.glb',
    cloud: KIT.platformer + 'cloud.glb',
    houseA: KIT.kaykit + 'building_A_withoutBase.gltf',
    houseB: KIT.kaykit + 'building_B_withoutBase.gltf',
    houseC: KIT.kaykit + 'building_C_withoutBase.gltf',
    houseD: KIT.kaykit + 'building_D_withoutBase.gltf',
    houseE: KIT.kaykit + 'building_E_withoutBase.gltf',
    houseF: KIT.kaykit + 'building_F_withoutBase.gltf',
    houseG: KIT.kaykit + 'building_G_withoutBase.gltf',
    houseH: KIT.kaykit + 'building_H_withoutBase.gltf',
    carA: KIT.kaykit + 'car_sedan.gltf',
    carB: KIT.kaykit + 'car_taxi.gltf',
    carC: KIT.kaykit + 'car_hatchback.gltf',
    carD: KIT.kaykit + 'car_stationwagon.gltf',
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
    garage: 'models/garage.glb',
    room: 'models/room.glb',
    starthangar: 'models/starthangar.glb',
    cabin: 'models/cabin.glb',
    doorway: 'models/doorway.glb',
    'place-lab': 'models/place-lab.glb',
    'place-garage': 'models/place-garage.glb',
    'place-mission': 'models/place-mission.glb',
    'place-studio': 'models/place-studio.glb',
    'place-bullets': 'models/place-bullets.glb',
    'place-matcher': 'models/place-matcher.glb',
    'place-cs37': 'models/place-cs37.glb',
    'interior-lab': 'models/interior-lab.glb',
    'interior-garage': 'models/interior-garage.glb',
    'interior-mission': 'models/interior-mission.glb',
    'interior-studio': 'models/interior-studio.glb',
    'interior-bullets': 'models/interior-bullets.glb',
    'interior-matcher': 'models/interior-matcher.glb',
    'interior-cs37': 'models/interior-cs37.glb',
    'interior-hangar': 'models/interior-hangar.glb',
}

// one GLTF loader for every model: ours are meshopt-compressed; the world art in world/bruno/ is Draco with KTX2 textures
let sharedLoader = null
export function gltfLoader(renderer)
{
    if(sharedLoader) return sharedLoader
    const draco = new DRACOLoader().setDecoderPath('engine/decoders/draco/')
    const ktx2 = new KTX2Loader().setTranscoderPath('engine/decoders/basis/')
    if(renderer) ktx2.detectSupport(renderer)
    sharedLoader = new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder)
    return sharedLoader
}

// leaf colours, shadow side then sun side (his Foliage colorA, colorB). His trees are autumn orange, yellow and pink; ours stand
// on green grass, so birch and oak are summer greens and the cherry keeps his pink
const TREE_COLORS = { birch: [ '#7fb336', '#e4ec62' ], oak: [ '#4a8f38', '#b4e060' ], cherry: [ '#ff6d6d', '#ff9990' ] }
const BUSH_COLORS = [ '#4a8f36', '#b4d44a' ]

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
export function coastR(x, z)
{
    const a = Math.atan2(z, x)
    const n = (Math.sin(2 * a + 0.7) * 0.45 + Math.sin(3 * a + 2.1) * 0.3 + Math.sin(5 * a + 4.0) * 0.2 + Math.sin(9 * a + 1.1) * 0.1) / 1.05
    return R_LAND + 14 + 14 * Math.max(-1, Math.min(1, n))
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
export const STATION_SPOTS = [ [ 0, 92 ], [ -96, 34 ], [ 96, 30 ], [ -70, -80 ], [ 82, -60 ] ]   // the fourth stands 35 m from the start disc
STATION_SPOTS.forEach(([ x, z ]) => FLAT.push({ x, z, w: 13, d: 13 }))
// the places, in districts (Room.js): [ x, z, yaw ], the door facing along (sin yaw, cos yaw)
// - the cadet software round the plaza, one on each of the ring's four inner corners, its door toward the fountain
// - the flight work on the airfield's apron, its doors toward the apron road and the town
// - the cabin (my room) on the town's north-west corner, facing the plaza
const towardPlaza = (x, z) => [ x, z, Math.atan2(- x, - z) ]
export const TOWN_CORNERS = [ [ - 28, - 28 ], [ 28, - 28 ], [ 28, 28 ], [ - 28, 28 ] ]
export const APRON = { z: - 80, x0: - 62, x1: 72 }          // the apron road along the airfield, north of the places
export const HIDDEN_SPOTS = {
    cabin: towardPlaza(- 55, 55),
    doors: {
        bullets: towardPlaza(- 28, - 28), cs37: towardPlaza(28, - 28), matcher: towardPlaza(28, 28), studio: towardPlaza(- 28, 28),
        garage: [ - 50, - 87, 0 ], lab: [ 44, - 87, 0 ], mission: [ 62, - 87, 0 ],
    },
}
FLAT.push({ x: 5, z: - 86, w: 74, d: 14 })                  // the apron and the slope up to the town

// the hills before any levelling
function rise(x, z)
{
    const r = Math.hypot(x, z)
    return (vnoise(x * 0.025, z * 0.025) - 0.5) * 9 + (vnoise(x * 0.07 + 9, z * 0.07) - 0.5) * 2.5 + 2.2
        + smooth(90, 140, r) * smooth(0, 1, vnoise(x * 0.012 + 40, z * 0.012)) * 9     // hills near the edge
}
// each place stands on a small level pad at the ground's own height there (before any pad)
const PAD_SPOTS = [ HIDDEN_SPOTS.cabin, ...Object.values(HIDDEN_SPOTS.doors) ]
export let PADS = []
PADS = PAD_SPOTS.map(([ x, z ]) => ({ x, z, w: 8.5, d: 8.5, y: height(x, z) }))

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
    const rc = coastR(x, z), coast = smooth(rc, rc + 28, r) * (1 - rwX * (1 - smooth(10, 16, Math.abs(dz)))) * (1 - west)   // beach down into the sea; not under the runway's ends
    h = h * (1 - coast) - 4 * coast
    for(const f of PADS) { const k = 1 - smooth(0.75, 1.25, Math.max(Math.abs(x - f.x) / f.w, Math.abs(z - f.z) / f.d)); if(k > 0) h += (f.y - h) * k }
    return h
}

export class Stage
{
    constructor()
    {
        this.game = Game.getInstance()
        this.models = {}
        this.animated = []
        this.coins = []
        this.occluders = []                    // houses that fade when they hide the player from the camera
        this.houses = []                       // big placed models that squash when the truck hits them (Juice)
        this.height = height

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
        this.setLights()
        this.setTerrain()
        this.setWater()
        this.setRoads()
        this.setRunway()
        await this.loadModels(progress)
        this.setTown()
        this.setTrees()
        this.setProps()
        this.setCoins()
        this.setClouds()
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
    setTerrain()
    {
        // the data map (Ground.js): paths, grass and water depth, read by Look.js; the mesh carries no vertex colours
        if(!this.roads) this.planRoads()
        this.ground = buildGround({ roads: this.roads, discs: [ { x: 0, z: 0, r: 16 } ], height, coastR, TE })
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

    // every place joins the town: the start hangar and its driveway, the mailbox, the plaza, the five people, the cabin,
    // the doorways on the apron, the podium at the course's start. Coordinates come from HANGAR, STATION_SPOTS,
    // HIDDEN_SPOTS and APRON above; the mailbox (Mailbox.js) and the podium (Course.js) are noted where used
    planRoads()
    {
        this.roads = []
        const add = (pts, w) => this.ribbon(pts, w)
        // the ring and the plaza's four avenues, then the diagonal walks to the doors that face the fountain
        add(this.roundedRing(40, 9), 7)
        add(this.path(0, 16, 0, 40), 4); add(this.path(0, - 16, 0, - 40), 4); add(this.path(16, 0, 40, 0), 4); add(this.path(- 16, 0, - 40, 0), 4)
        TOWN_CORNERS.forEach(([ cx, cz ]) => add(this.path(Math.sign(cx) * 11, Math.sign(cz) * 11, cx - Math.sign(cx) * 5, cz - Math.sign(cz) * 5), 3.5))
        // out to the five people (STATION_SPOTS), each ending at its front door, which faces the town
        const stationDoor = ([ x, z ]) => { const f = Math.atan2(- x, - z); return [ x + Math.sin(f) * 5, z + Math.cos(f) * 5 ] }
        const S = STATION_SPOTS.map(stationDoor)
        add(this.wander([ 0, 40 ], S[0], 4, 11), 5)                       // south of the plaza
        add(this.wander([ - 40, 30 ], S[1], 4, 12), 5)
        add(this.wander([ 40, 28 ], S[2], 4, 13), 5)
        add(this.wander([ - 37.4, - 37.4 ], S[3], 3, 14), 5)
        add(this.wander([ 37.4, - 37.4 ], S[4], 3, 15), 5)
        // the cabin (HIDDEN_SPOTS.cabin) faces the plaza: its door to the ring's north-west corner
        const [ cbx, cbz, cby ] = HIDDEN_SPOTS.cabin
        add(this.wander([ cbx + Math.sin(cby) * 6, cbz + Math.cos(cby) * 6 ], [ - 38.5, 38.5 ], 2, 16, 3), 3.5)
        // the airfield: the apron road in front of the flight doorways, the avenue down to it, a link from the west spoke
        const apron = this.wander([ APRON.x0 + 6, APRON.z ], [ APRON.x1, APRON.z ], 2.5, 17, 8)
        add(apron, 6)
        add(this.wander([ 0, - 40 ], [ 0, APRON.z + 1 ], 3, 18), 4)
        add(this.path(0, APRON.z, 0, - 98), 4)                            // on to the runway's edge
        add(this.wander(S[3], [ APRON.x0 + 8, APRON.z ], 1.5, 19, 2), 3.5)
        for(const k of [ 'garage', 'lab', 'mission' ]) { const [ x, z ] = HIDDEN_SPOTS.doors[k]; add(this.path(x, z + 2, x, APRON.z), 3.5) }
        const hd = HIDDEN_SPOTS.hangarDoor || [ - 18, - 89.4, 0 ]; add(this.path(hd[0], hd[1] + 3, hd[0], APRON.z), 3.5)    // the hangar page's side door
        // from the start hangar's roll-up door past the mailbox (-88, -95) to the apron's west end
        const door = [ HANGAR.x - 2, HANGAR.z + 12.6 ]
        add(curve([ door, [ door[0] - 0.5, door[1] + 4 ], [ door[0] + 5, door[1] + 7.5 ], [ door[0] + 16, door[1] + 7 ], [ - 100, - 91.5 ], [ - 88, - 92.5 ], [ - 76, - 91 ], [ - 66, - 87 ], [ APRON.x0 + 7, APRON.z - 1 ] ], 2.5), 4.5)
        // the course's start: the podium (Course.js PODIUM) stands at (80, -99.5)
        add(this.wander([ APRON.x1, APRON.z ], [ 80, - 96 ], 2, 20, 3), 3.5)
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
        for(let x = - 96; x <= 96; x += 12) { const d = new THREE.Mesh(new THREE.BoxGeometry(6, 0.12, 0.6), mark); d.position.set(x, y + 0.05, z); this.game.scene.add(d) }
        for(const s of [ - 1, 1 ]) for(let k = 0; k < 6; k++) { const d = new THREE.Mesh(new THREE.BoxGeometry(5, 0.12, 0.9), mark); d.position.set(s * 104, y + 0.05, z - 6.5 + k * 2.6); this.game.scene.add(d) }
        this.runway = { x0: - 110, x1: 110, z, y }
        // the start hangar's apron (in starthangar.glb) meets the strip's west end, so the jet rolls straight out; the
        // truck's driveway from the roll-up door is the first path in planRoads()
    }

    // ---------------------------------------------------------------- Kenney models
    async loadModels(progress)
    {
        const loader = gltfLoader(this.game.rendering.renderer), names = Object.keys(MODELS)
        let done = 0
        await Promise.all(names.map(name => loader.loadAsync(MODELS[name]).then(g => { this.models[name] = g }).catch(e => { console.warn('model failed', name, e) }).finally(() => progress(++done / names.length))))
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

    setTown()
    {
        const houses = [ 'houseA', 'houseB', 'houseC', 'houseD', 'houseE', 'houseF', 'houseG', 'houseH' ], R = rng(4)
        // houses facing the ring road, inside and outside the block
        const spots = []
        for(let t = - 28; t <= 28; t += 14)
        {
            spots.push([ t, - 52, 0 ], [ t, 52, Math.PI ], [ - 52, t, Math.PI / 2 ], [ 52, t, - Math.PI / 2 ])
            if(Math.abs(t) > 10) spots.push([ t, - 28, Math.PI ], [ t, 28, 0 ], [ - 28, t, - Math.PI / 2 ], [ 28, t, Math.PI / 2 ])
        }
        for(const [ x, z, r ] of spots)
        {
            if(Math.hypot(x, z - 40) < 9 || Math.hypot(x + 40, z - 30) < 9 || Math.hypot(x - 40, z - 28) < 9 || Math.abs(x) < 6 && z < 0) continue
            if(TOWN_CORNERS.some(([ cx, cz ]) => Math.abs(x - cx) < 1 && Math.abs(z - cz) < 1)) continue      // the four places' lots (Room.js)
            this.place(houses[Math.floor(R() * houses.length)], x, z, { size: 8 + R() * 2.5, by: 'height', rotation: r })      // KayKit blocks: scale by height
        }
        this.ringCount = this.houses.length                                                        // Room.setHouseDoors: the ring houses come first
        this.place('fountain', 0, 0, { size: 9 })
        this.setStreet(spots)
        this.hangarIndex = this.houses.length                                                      // the old runway hangar, then the five people's houses
        this.place('garage', - 22, - 96.5, { size: 19.4, rotation: 0 })                           // our hangar with its annex, at 1:1, doors at the runway's edge
    }

    // ---------------------------------------------------------------- street life (folio-2025's benches and fences; the parked cars are KayKit's), bushes and flowers
    setStreet(houseSpots)
    {
        const R = rng(8)
        const M = this.models, toward = this.cameraDirection()
        // benches around the plaza, facing the fountain (his Benches: light bodies you can knock over)
        const seats = []
        for(let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.26; seats.push({ x: Math.cos(a) * 13.5, z: Math.sin(a) * 13.5, yaw: Math.atan2(- Math.cos(a), - Math.sin(a)) }) }
        if(M.benches) this.benches = new PropSet(M.benches, seats)
        // parked cars along the outside of the ring road (drivable: Cars.js)
        const cars = [ 'carA', 'carB', 'carC', 'carD' ], parked = [ [ - 20, 46.5, 0 ], [ 14, 46.5, 0 ], [ 46.5, - 16, Math.PI / 2 ], [ - 46.5, 8, Math.PI / 2 ], [ 24, - 46.5, 0 ], [ - 8, - 46.5, Math.PI ] ]
        parked.forEach(([ x, z, r ], i) => this.place(cars[i % cars.length], x, z, { size: 4.2, rotation: r }))
        // a paddock fence beside the hangar, where the tents stood (his Fences)
        if(M.fences)
        {
            const run = []
            for(let k = 0; k < 8; k++) run.push({ x: 40 + k * 2.16, z: - 98, yaw: 0 })
            for(let k = 0; k < 3; k++) run.push({ x: 56.2, z: - 95.9 + k * 2.16, yaw: Math.PI / 2 })
            this.fences = new PropSet(M.fences, run)
        }
        // bushes: two in front of most houses, a ring round the plaza
        const spots = []
        for(const [ x, z, r ] of houseSpots)
        {
            if(R() < 0.25 || TOWN_CORNERS.some(([ cx, cz ]) => Math.abs(x - cx) < 1 && Math.abs(z - cz) < 1)) continue
            const fx = Math.sin(r), fz = Math.cos(r), sx = fz, sz = - fx
            for(const side of [ - 1, 1 ]) spots.push([ x + fx * 5.2 + sx * side * (3 + R()), z + fz * 5.2 + sz * side * (3 + R()), 0.8 + R() * 0.5 ])
        }
        for(let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; spots.push([ Math.cos(a) * 17.5, Math.sin(a) * 17.5, 0.9 + R() * 0.4 ]) }
        this.bushes = makeBushes(toward, spots.map(([ x, z, k ]) => [ x, height(x, z), z, k ]), BUSH_COLORS)
        // flowers (his Flowers): a cluster beside some bushes and a ring outside the plaza's
        const beds = spots.filter((_, i) => i % 3 === 0).map(([ x, z ]) => [ x + 1.6, 0, z + 1.2 ])
        for(let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2; beds.push([ Math.cos(a) * 20.5, 0, Math.sin(a) * 20.5 ]) }
        this.flowers = makeFlowers(beds)
    }

    // ---------------------------------------------------------------- folio-2025's trees (birch, oak, cherry), instanced
    setTrees()
    {
        const R = rng(9), spots = []
        for(let n = 0; n < 900 && spots.length < 260; n++)
        {
            const a = R() * Math.PI * 2, r = 30 + Math.sqrt(R()) * (R_LAND - 34), x = Math.cos(a) * r, z = Math.sin(a) * r
            if([ ...FLAT, ...PADS ].some(f => Math.abs(x - f.x) < f.w + 4 && Math.abs(z - f.z) < f.d + 4)) continue
            if(this.nearRoad(x, z, 7) || height(x, z) < 1.2) continue
            spots.push([ x, z, 0.8 + R() * 0.7 ])
        }
        // three species at our spots: cherry near the plaza and the roads, patches of birch and oak elsewhere
        const P = rng(19), M = this.models, items = [], list = []
        spots.forEach(([ x, z ], i) =>
        {
            const near = Math.hypot(x, z) < 62 || this.nearRoad(x, z, 16)
            let sp = vnoise(x * 0.045 + 5, z * 0.045) > 0.52 ? 'birch' : 'oak'
            if(near && P() < 0.6) sp = 'cherry'
            const s = 0.55 + P() * 0.4, rot = P() * Math.PI * 2, y = height(x, z) - 0.05
            items.push({ i, sp, x, y, z, s, rot })
            const o = this.game.objects.add(null, { type: 'fixed', colliders: [ { shape: 'cylinder', parameters: [ 2.5 * s, 0.25 * s ], position: { x, y: y + 2.5 * s, z } } ] })
            list.push({ i, x, y, z, s, rot, r: 0.5 * s, collider: o.physical && o.physical.colliders[0] && o.physical.colliders[0].handle })
        })
        const species = {}
        for(const [ name, key ] of [ [ 'birch', 'birchTree' ], [ 'oak', 'oakTree' ], [ 'cherry', 'cherryTree' ] ]) if(M[key]) species[name] = { gltf: M[key], colors: TREE_COLORS[name] }
        this.stand = new TreeStand(this.cameraDirection(), species, items)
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
        stack(12, - 12, 4); stack(- 14, 16, 3); stack(30, - 100, 5); stack(-60, -104, 4)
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
        while(spots.length < 24) { const a = R() * Math.PI * 2, r = 20 + R() * 110, x = Math.cos(a) * r, z = Math.sin(a) * r; if(height(x, z) > 0.8 && !this.nearRoad(x, z, 3)) spots.push([ x, z ]) }
        spots.forEach(([ x, z ]) =>
        {
            const obj = this.place('coin', x, z, { size: 1.3, by: 'height', collide: false, y: height(x, z) + 0.9 })
            if(obj) this.coins.push({ obj, x, z, y: obj.position.y, taken: false })
        })
    }

    setClouds()
    {
        const R = rng(31)
        for(let i = 0; i < 14; i++) { const a = R() * 6.28, r = 40 + R() * 140; const c = this.place('cloud', Math.cos(a) * r, Math.sin(a) * r, { size: 14 + R() * 12, collide: false, y: 34 + R() * 16 }); if(c) { c.traverse(o => { o.castShadow = false }); this.animated.push({ obj: c, drift: 0.6 + R() }) } }   // no cloud shadows: they read as dark slabs
    }

    update()
    {
        const t = this.game.ticker.elapsed, dt = this.game.ticker.delta, f = this.game.view.focusPoint.smoothedPosition
        const sf = (this.game.room && this.game.room.sunAt) || f          // in the room the shadows follow the room
        this.sun.position.copy(sf).add(this.sunOffset); this.sun.target.position.copy(sf)
        this.water.position.x = f.x; this.water.position.z = f.z
        for(const c of this.coins) if(!c.taken) { c.obj.rotation.y = t * 2.2; c.obj.position.y = c.y + Math.sin(t * 2 + c.x) * 0.15 }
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
