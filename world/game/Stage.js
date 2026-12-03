/* Stage.js — our island, built for folio-2025's engine scale (his car is 2.6 m long, the camera 15-30 m away).
   Laid out after husam.world: one slab road loops the island past ten stops in order, each place on a plaza beside it
   (Layout.js has the plan, Stops.js the pads and the way in), with Bruno's ground of grass islands on sand, gentle hills
   and the land between left for exploring. The airstrip, the start hangar and knock-over props (the island's tokens are Tokens.js). Models: his (world/bruno/), ours from
   Blender (world/models/), and a few Kenney starter-kit pieces (CC0) from GitHub through jsDelivr at pinned commits. */
import * as THREE from 'three/webgpu'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'   // our GLBs are meshopt-compressed (tools/compress_models.mjs)
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../engine/Game.js'
import { PropSet, TreeStand, baseParts, makeBushes, makeFlowers, makeSignpost, toPalette, loadFont, crisp } from './Props.js'
import { buildGroundAsync, curve } from './Ground.js'

const KIT = {
    platformer: 'https://cdn.jsdelivr.net/gh/KenneyNL/Starter-Kit-3D-Platformer@3fa8a04b1c01ab23db43123d4ce814a34c3fc7f0/models/',
}
const MODELS = {
    character: KIT.platformer + 'character.glb',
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
    vehicle: 'bruno/vehicle/vehicle.glb',          // his car (static/vehicle/default-compressed.glb), shown by CarVisual
    desk: 'models/desk.glb',
    arch: 'models/arch.glb',
    jet: 'models/jet.glb',
    starthangar: 'models/starthangar.glb',
    letters: 'models/letters.glb',                 // the name's letters, Archivo Black (Letters.js); the block font is the fallback
    garage: 'models/garage.glb',                   // the runway hangar at the road's first stop, walked through (HangarDoors.js)
    cabin: 'models/cabin.glb',
    doorway: 'models/doorway.glb',
    chest: 'models/chest.glb',
    token: 'models/token.glb',
    tokencube: 'models/tokencube.glb',              // the island's collectible (Tokens.js)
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
    // every 'palette' map is nearest from the moment it is parsed, before anything can build a shader with it: a map
    // switched later (a model crisped after another one's compile) left a shader with a sampler and a layout without
    // one ("Async render pipeline creation failed (renderPipeline_palette_…)")
    sharedLoader.register(() => ({ name: 'crispPalette', afterRoot: async result =>
    {
        for(const scene of result.scenes || [ result.scene ]) scene && scene.traverse(o => { if(o.isMesh) for(const m of [].concat(o.material)) if(m && m.name === 'palette') crisp(m) })
    } }))
    return sharedLoader
}

// leaf colours, shadow side then sun side: his World.js (birch, oak, cherry) and Bushes.js
const TREE_COLORS = { birch: [ '#ff4f2b', '#ff903f' ], oak: [ '#b4b536', '#d8cf3b' ], cherry: [ '#ff6d6d', '#ff9990' ] }
const BUSH_COLORS = [ '#b4b536', '#d8cf3b' ]

// ground colours shared by the terrain, the grass blades and the light bounce (Look.js)
// his palette models: their maps go to nearest filtering the moment they load (Props.crisp; CarVisual and baseParts did it
// later). three samples a nearest-only texture without a sampler, so a shader built before the switch and one built after
// disagreed on the bindings ("binding type doesn't match" at the palette pipeline, now and then, depending on timing)
const CRISP = new Set([ 'vehicle', 'benches', 'fences', 'lanterns', 'poleLights', 'bricks', 'explosiveCrates' ])

export const PALETTE = { grass: '#b8b62e', grass2: '#a9a828', hill: '#b8b62e', sand: '#ffa94e', wet: '#ffa94e', teal: '#5bc2b9', deep: '#13375f', slabHigh: '#ffcf8b', slabLow: '#a87762', asphalt: '#6a6b7c', road: '#4f5062', marking: '#ffe9c4' }   // his terrain gradient and slab colours (Terrain.js, Floor.js)

// the plan (the road loop, its stops, every place's spot) and the terrain are in Layout.js, with no imports so node can
// check them; everything the other modules read from here is re-exported
import { HANGAR, START_SPOT, START_TRUCK, START_DOOR, R_LAND, coastR, TE, SEG, rng, vnoise, ROAD, ROAD_W, roadAt, nearestRoad, roadY,
    STOPS, STOP, OLD_HANGAR, HIDDEN_SPOTS, STATION_SPOTS, PLAZA, MAILBOX_SPOT, front, FLAT, PADS, AREAS, SIDE, HILL, grassMask, height, terrainSource } from './Layout.js'
import { hangarWalls } from './HangarDoors.js'
export { HANGAR, START_SPOT, START_TRUCK, START_DOOR, R_LAND, coastR, rng, ROAD, ROAD_W, roadAt, nearestRoad, roadY, STOPS, STOP, OLD_HANGAR,
    HIDDEN_SPOTS, STATION_SPOTS, PLAZA, MAILBOX_SPOT, front, PADS, AREAS, SIDE, HILL, grassMask, height, terrainSource }

export class Stage
{
    constructor()
    {
        this.game = Game.getInstance()
        this.models = {}
        this.animated = []
        this.signposts = []                    // Game.js merges each into a few draws
        this.occluders = []                    // houses that fade when they hide the player from the camera
        this.houses = []                       // big placed models that squash when the truck hits them (Juice)
        this.height = height
        this.grassMask = grassMask

        const respawn = (name, x, z, rotation = 0, lift = 1.6) => ({ name, position: new THREE.Vector3(x, height(x, z) + lift, z), rotation })
        // the first is the truck's start: inside the start hangar, nose toward its roll-up door (Hangar.js)
        // then each stop's spot on the road 9 m before its pad, facing along the loop (Stops.js, the map), and the runway
        const list = [ respawn('start', START_TRUCK.x, START_TRUCK.z, - Math.PI / 2, 1.0), ...STOPS.map(st => respawn(st.id, st.spawn.x, st.spawn.z, st.spawn.yaw)),
            respawn('runway', - 70, - 112, 0) ]   // runway: past the name (Letters.js, x -92)
        // R in the truck, as husam.world's "Back on the road": the nearest point of the road, facing along the loop
        const road = (position) =>
        {
            const n = nearestRoad(position.x, position.z), c = roadAt(n.s)
            return { name: 'road', position: new THREE.Vector3(c.x, height(c.x, c.z) + 1.6, c.z), rotation: Math.atan2(- c.tz, c.tx) }
        }
        this.respawns = {
            items: list,
            getDefault: () => list[0],
            getByName: (name) => list.find(r => r.name === name) || list[0],
            getClosest: (position) => road(position),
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
        this.groundReady = buildGroundAsync({ roads: this.roads, discs: this.discs, rects: this.rects, height, coastR, TE, grassMask, terrain: terrainSource() }, this.groundPace).then(g => { this.ground = g })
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
    // husam.world's road: one loop of slabs past every stop (Layout.js ROAD), each stop's plaza a slab beside it (a short
    // ribbon as wide as the plaza is deep, round-ended like his rounded slabs), the square's disc round the fountain, and
    // the start hangar's apron from its roll-up door to the road's corner. Map.js draws them, the ground shows them as slabs
    planRoads()
    {
        this.roads = []
        this.discs = [ { x: PLAZA.x, z: PLAZA.z, r: PLAZA.r } ]
        this.loop = this.ribbon([ ...ROAD.points, ROAD.points[0] ], ROAD_W + 1)            // under the asphalt (setRoads), a slab shoulder either side
        this.rects = []
        const edge = ROAD_W / 2 + 0.8
        for(const st of STOPS)
        {
            // his plazas: a rounded slab beside the road, from under its edge out past the place; the square's runs to the fountain's disc
            const o0 = ROAD_W / 2 - 0.5, o1 = st.id === 'square' ? edge + 10 : edge + st.depth, w = st.id === 'square' ? 18 : st.w, c = st.off(0, (o0 + o1) / 2)
            this.rects.push({ x: c[0], z: c[1], w, d: o1 - o0, a: Math.atan2(st.t[1], st.t[0]), r: 3 })
        }
        const door = [ START_DOOR.x, START_DOOR.z + 1 ], n = nearestRoad(door[0], door[1]), c = roadAt(n.s + 4)
        this.ribbon(curve([ door, [ door[0], door[1] + 6 ], [ (door[0] + c.x) / 2 + 1, (door[1] + c.z) / 2 + 2 ], [ c.x, c.z ] ], 2), 7.5)
        this.discs.push({ x: door[0] + 1, z: door[1] + 2, r: 7 })
    }

    // husam.world's road on Bruno's ground: dark asphalt laid on the levelled ground (Look gives it the runway's asphalt
    // grain and the tyre tracks), and one mesh of paint: red and white kerbs along both edges on the bends, a cream edge
    // line on the straights, a yellow dashed centre line; none of it across a stop's mouth, the start's apron or a name
    setRoads()
    {
        if(!this.roads) this.planRoads()
        const P = ROAD.points, n = P.length, S = ROAD.S, half = ROAD_W / 2
        const T = P.map((p, i) => { const a = P[(i - 1 + n) % n], b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [ (b[0] - a[0]) / l, (b[1] - a[1]) / l ] })
        const across = (i, o) => { const [ x, z ] = P[i % n], [ tx, tz ] = T[i % n], px = x - tz * o, pz = z + tx * o; return [ px, pz ] }
        // the surface: three points across at each point along
        const pos = [], idx = []
        for(let i = 0; i < n; i++) for(const o of [ - half - 0.3, 0, half + 0.3 ]) { const [ x, z ] = across(i, o); pos.push(x, height(x, z) + 0.08, z) }
        for(let i = 0; i < n; i++) { const a = i * 3, b = (i + 1) % n * 3; for(let k = 0; k < 2; k++) idx.push(a + k, a + k + 1, b + k, a + k + 1, b + k + 1, b + k) }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals()
        const road = this.roadMesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: PALETTE.road }))
        road.receiveShadow = true; road.userData.ground = true; road.userData.asphalt = true
        this.game.scene.add(road)
        // where the paint stops: a stop's mouth (its side only), the start's apron, the names on the road (the centre line)
        const radius = P.map((b, i) => { const a = P[(i - 3 + n) % n], c = P[(i + 3) % n], A = Math.hypot(b[0] - a[0], b[1] - a[1]), B = Math.hypot(c[0] - b[0], c[1] - b[1]), C = Math.hypot(c[0] - a[0], c[1] - a[1]), ar = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2; return ar > 1e-6 ? A * B * C / (4 * ar) : 1e9 })
        const door = nearestRoad(START_DOOR.x, START_DOOR.z)
        const gap = (s, side) => STOPS.some(st => st.side === side && Math.abs(((s - st.s) % ROAD.len + ROAD.len * 1.5) % ROAD.len - ROAD.len / 2) < st.w / 2 + 1) || (side === door.side && Math.abs(((s - door.s) % ROAD.len + ROAD.len * 1.5) % ROAD.len - ROAD.len / 2) < 9)
        const named = s => STOPS.some(st => Math.abs(((s - st.s + 14) % ROAD.len + ROAD.len * 1.5) % ROAD.len - ROAD.len / 2) < 3)
        const C = c => new THREE.Color(c), RED = C('#d9533f'), WHITE = C('#f3eede'), LINE = C(PALETTE.marking), YELLOW = C('#f2c94c')
        const mp = [], mc = []
        const quad = (i, o0, o1, col) =>
        {
            const q = [ across(i, o0), across(i, o1), across(i + 1, o1), across(i + 1, o0) ].map(([ x, z ]) => [ x, height(x, z) + 0.11, z ])
            for(const k of [ 0, 1, 2, 0, 2, 3 ]) { mp.push(...q[k]); mc.push(col.r, col.g, col.b) }
        }
        for(let i = 0; i < n; i++)
        {
            const s = S[i], bend = Math.min(radius[i], radius[(i + 1) % n]) < 48
            for(const side of [ - 1, 1 ])
            {
                if(gap(s, side) || gap(S[i + 1], side)) continue
                if(bend) quad(i, side > 0 ? half - 0.8 : - half, side > 0 ? half : - half + 0.8, i % 2 ? RED : WHITE)
                else quad(i, side > 0 ? half - 0.62 : - half + 0.42, side > 0 ? half - 0.42 : - half + 0.62, LINE)
            }
            if(i % 2 === 0 && !named(s)) quad(i, - 0.11, 0.11, YELLOW)
        }
        // two-sided: the paint shows whichever way a quad is wound
        const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(mp, 3)); mg.setAttribute('color', new THREE.Float32BufferAttribute(mc, 3)); mg.computeVertexNormals()
        const paint = this.roadPaint = new THREE.Mesh(mg, new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: - 1, polygonOffsetUnits: - 1, side: THREE.DoubleSide }))
        paint.receiveShadow = true; paint.userData.ground = true
        this.game.scene.add(paint)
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
        await Promise.all(names.map(name => get(name).catch(() => loader.loadAsync(MODELS[name])).then(g => { this.models[name] = g; if(CRISP.has(name)) g.scene.traverse(o => o.isMesh && crisp(o.material)) }).catch(e => { console.warn('model failed', name, e) }).finally(() => progress(++done / names.length))))
        // our Blender buildings in his palette's colours (Props.toPalette); every copy shares these materials
        for(const name of [ 'cabin', 'fountain', 'starthangar', 'garage', 'doorway', ...names.filter(n => /^place-/.test(n)) ]) if(this.models[name]) toPalette(this.models[name].scene)
    }

    // a placed copy of a model, scaled so its footprint (or height) matches `size`, sitting on the ground
    place(name, x, z, { size = 6, by = 'width', rotation = 0, collide = true, y = null, round = false, block = true } = {})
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
        if(collide && block)
        {
            obj.updateMatrixWorld(true)
            const wb = new THREE.Box3().setFromObject(obj), ws = wb.getSize(new THREE.Vector3()), wc = wb.getCenter(new THREE.Vector3())
            // a round model (the fountain) gets a cylinder: its box stood out past the basin as an invisible corner the truck hit
            const shape = round ? { shape: 'cylinder', parameters: [ ws.y / 2, Math.max(ws.x, ws.z) / 2 * 0.92 ] } : { shape: 'cuboid', parameters: [ ws.x / 2 * 0.92, ws.y / 2, ws.z / 2 * 0.92 ] }
            this.game.objects.add(null, { type: 'fixed', friction: 0.5, colliders: [ { ...shape, position: wc } ] })
        }
        if(this.game.look) this.game.look.convert(obj)          // placed after the world was converted (stations)
        return obj
    }

    // the square: the fountain on its stop's plaza, then the old runway hangar at the first stop. No filler houses: every
    // building on the island is a place you can go into (Room.js puts them at HIDDEN_SPOTS)
    setTown()
    {
        this.ringCount = 0                                                                         // Room.setHouseDoors: no town houses
        this.place('fountain', PLAZA.x, PLAZA.z, { size: 9, round: true })
        this.setStreet()
        this.hangarIndex = this.houses.length                                                      // the old runway hangar
        const hangar = this.place('garage', OLD_HANGAR.x, OLD_HANGAR.z, { size: 19.4, rotation: OLD_HANGAR.yaw, block: false })   // our hangar with its annex, at 1:1, open toward the pad
        if(hangar) hangarWalls(this.game, hangar)                                                  // walls only: you walk in between the doors
    }

    // ---------------------------------------------------------------- his benches and fences, bushes and flowers, round the square and the places
    setStreet()
    {
        const R = rng(8)
        const M = this.models, toward = this.cameraDirection()
        // benches round the fountain, facing it (his Benches: light bodies you can knock over)
        const seats = []
        for(let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.26; seats.push({ x: PLAZA.x + Math.cos(a) * 9.5, z: PLAZA.z + Math.sin(a) * 9.5, yaw: Math.atan2(- Math.cos(a), - Math.sin(a)) }) }
        const spots = [ HIDDEN_SPOTS.cabin, ...Object.values(HIDDEN_SPOTS.doors) ]
        if(M.benches) this.benches = new PropSet(M.benches, seats)
        // his Fences out in the land between: a paddock in the west meadow and a run along the pond's far side
        if(M.fences)
        {
            const run = [], [ mx, mz ] = SIDE.meadow, [ px, pz ] = SIDE.pond
            for(let k = 0; k < 7; k++) run.push({ x: mx - 7 + k * 2.16, z: mz - 6, yaw: 0 })
            for(let k = 0; k < 5; k++) run.push({ x: mx - 7.6, z: mz - 5.4 + k * 2.16, yaw: Math.PI / 2 })
            for(let k = 0; k < 6; k++) { const a = - 2.4 + k * 0.19; run.push({ x: px + Math.cos(a) * 18, z: pz + Math.sin(a) * 18, yaw: - a }) }
            this.fences = new PropSet(M.fences, run)
        }
        // bushes: a pair flanking each door and a pair at its back corners, a ring round the square
        const bush = []
        for(const sp of spots)
        {
            const [ x, z, yaw ] = sp, fx = Math.sin(yaw), fz = Math.cos(yaw), sx = fz, sz = - fx
            for(const side of [ - 1, 1 ]) bush.push([ x + fx * 4.4 + sx * side * (4.6 + R()), z + fz * 4.4 + sz * side * (4.6 + R()), 0.8 + R() * 0.5 ])
            for(const side of [ - 1, 1 ]) bush.push([ x - fx * 3 + sx * side * (5.5 + R()), z - fz * 3 + sz * side * (5.5 + R()), 1 + R() * 0.5 ])
        }
        for(let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, x = PLAZA.x + Math.cos(a) * 17.5, z = PLAZA.z + Math.sin(a) * 17.5; if(!this.nearRoad(x, z, 4)) bush.push([ x, z, 0.9 + R() * 0.4 ]) }
        // clumps along the road, as his line his roads: every 9 m or so, on one side or the other, clear of the plazas
        const areas = AREAS()
        for(const r of this.roads)
        {
            if(r !== this.loop) continue
            let run = 0
            for(let i = 1; i < r.points.length; i++)
            {
                const [ ax, az ] = r.points[i - 1], [ bx, bz ] = r.points[i], l = Math.hypot(bx - ax, bz - az) || 1
                run += l
                if(run < 7 + R() * 6) continue
                run = 0
                if(R() < 0.35) continue
                const side = R() < 0.5 ? - 1 : 1, o = r.width / 2 + 1.6 + R() * 1.2, x = bx - (bz - az) / l * o * side, z = bz + (bx - ax) / l * o * side
                if(areas.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 2) || this.nearRoad(x, z, 4.6) || height(x, z) < 0.4) continue
                if(Math.abs(z + 112) < 14 || (z < - 80 && x < - 96)) continue                            // not on the runway or the start hangar's ground
                bush.push([ x, z, 0.7 + R() * 0.6 ])
            }
        }
        this.bushes = makeBushes(toward, bush.map(([ x, z, k ]) => [ x, height(x, z), z, k ]), BUSH_COLORS, { chunk: true })
        // flowers (his Flowers): a cluster beside every other bush and a ring outside the square's
        const beds = bush.filter((_, i) => i % 2 === 0).map(([ x, z ]) => [ x + 1.6, 0, z + 1.2 ])
        for(let k = 0; k < 8; k++) { const a = (k + 0.5) / 8 * Math.PI * 2, x = PLAZA.x + Math.cos(a) * 20.5, z = PLAZA.z + Math.sin(a) * 20.5; if(!this.nearRoad(x, z, 3)) beds.push([ x, 0, z ]) }
        this.flowers = makeFlowers(beds)
    }

    // ---------------------------------------------------------------- one signpost, where the start hangar's apron meets the road
    // (the road itself names every stop: Stops.js paints the names on it). Its boards point at the first stop, the race
    // and the mailbox
    setSigns()
    {
        const S = this.game.site, W = S.world || {}, short = W.signs || {}
        const doors = {}; for(const d of W.doors || []) doors[d.id] = d.label
        const at = { hangar: HIDDEN_SPOTS.hangarDoor, circuit: [ 80, - 99.5 ], mailbox: [ MAILBOX_SPOT.x, MAILBOX_SPOT.z ] }   // the podium: Course.js PODIUM
        const name = id => short[id] || doors[id] || (W.places || {})[id]
        const sign = (x, z, ids) =>
        {
            const boards = ids.filter(id => at[id] && name(id)).map(id => ({ text: name(id), yaw: Math.atan2(- (at[id][1] - z), at[id][0] - x) }))
            if(boards.length) this.signposts.push(makeSignpost(x, z, boards))
        }
        sign(START_DOOR.x + 7.5, START_DOOR.z + 9, [ 'hangar', 'circuit', 'mailbox' ])
    }

    // ---------------------------------------------------------------- folio-2025's trees (birch, oak, cherry), instanced
    setTrees()
    {
        // groves on the grass islands like his (grassMask), a few strays on the sand, woods out on the east headland;
        // never on the road, on a plaza, on the airfield, on the hilltop or on the beach
        const R = rng(9), spots = [], areas = AREAS()
        const airfield = (x, z) => (z < - 58 && Math.abs(x) < 126) || (x < - 96 && z < - 78)
        // the way into each stop stays open: nothing on its side of the road from 40 m before it to past its plaza, so the
        // place shows as you come up the road (husam.world's plazas are in the open)
        const approach = (x, z) => STOPS.some(st => { const dx = x - st.road[0], dz = z - st.road[1], a = dx * st.t[0] + dz * st.t[1], o = (dx * st.r[0] + dz * st.r[1]) * st.side; return a > - 40 && a < st.w / 2 + 6 && o > 2 && o < st.depth + 10 })
        this.approach = approach
        const ok = (x, z, road = 8.5) => !(spots.some(([ sx, sz ]) => Math.hypot(sx - x, sz - z) < 3.2) || airfield(x, z) || approach(x, z)
            || areas.some(c => Math.hypot(x - c.x, z - c.z) < c.r + 1) || this.nearRoad(x, z, road) || height(x, z) < 1.2)
        // a grove behind every place, so each stands in a clearing with its back to the trees, open to the road
        const behind = [ HIDDEN_SPOTS.cabin, ...Object.values(HIDDEN_SPOTS.doors) ].map(([ x, z, yaw ]) => [ x, z, yaw, 9 ])
        for(const [ x, z, yaw, r0 ] of behind) for(let n = 0; n < 30; n++)
        {
            const a = yaw + Math.PI + (R() - 0.5) * 2.4, r = r0 + R() * 10, tx = x + Math.sin(a) * r, tz = z + Math.cos(a) * r
            if(ok(tx, tz, 5)) spots.push([ tx, tz ])
        }
        // the woods on the east headland
        const [ wx, wz ] = SIDE.woods
        for(let n = 0; n < 400 && spots.length < 200; n++) { const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 22, x = wx + Math.cos(a) * r * 0.8, z = wz + Math.sin(a) * r * 1.6; if(ok(x, z)) spots.push([ x, z ]) }
        for(let n = 0; n < 4000 && spots.length < 700; n++)
        {
            const a = R() * Math.PI * 2, r = 12 + Math.sqrt(R()) * (R_LAND - 6), x = Math.cos(a) * r, z = Math.sin(a) * r
            if(Math.hypot(x - HILL.x, z - HILL.z) < 9) continue                                // the hilltop stays open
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
            if(this.nearRoad(bx, bz, 4.6) || areas.some(c => Math.hypot(bx - c.x, bz - c.z) < c.r * 0.8) || approach(bx, bz) || height(bx, bz) < 0.8) continue
            under.push([ bx, height(bx, bz), bz, 0.7 + P() * 0.7 ])
        }
        if(under.length) this.undergrowth = makeBushes(this.cameraDirection(), under, BUSH_COLORS, { chunk: true })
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
        return Math.hypot(x - PLAZA.x, z - PLAZA.z) < PLAZA.r + m - 3.5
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
        stack(- 38, - 55, 4); stack(134, 8, 3); stack(- 20, 110, 5); stack(- 107, 22, 4)        // on the verges, where the road runs past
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

    update()
    {
        const dt = this.game.ticker.delta, f = this.game.view.focusPoint.smoothedPosition
        const sf = (this.game.room && this.game.room.sunAt) || f          // in the room the shadows follow the room
        if(!this.game.shadows) { this.sun.position.copy(sf).add(this.sunOffset); this.sun.target.position.copy(sf) }   // Shadows.js aims the sun once it runs
        this.water.position.x = f.x; this.water.position.z = f.z
        for(const a of this.animated) { a.obj.position.x += a.drift * dt; if(a.obj.position.x > 220) a.obj.position.x = - 220 }

        // fade houses standing between the camera and the player (the chase camera sits behind you, so anything can come between)
        const cam = this.game.view.camera.position, seg = new THREE.Line3(cam, f), on = new THREE.Vector3()
        for(const o of this.occluders)
        {
            seg.closestPointToPoint(o.sphere.center, true, on)
            const hide = (on.distanceTo(o.sphere.center) < o.sphere.radius * 1.0 || cam.distanceTo(o.sphere.center) < o.sphere.radius * 1.25) && o.sphere.center.distanceTo(f) > 3     // on the camera's line, or the camera is up against it
            const want = hide && !(o.skip && o.skip()) ? 0.18 : 1       // skip: a building you are inside (HangarDoors.js)
            if(Math.abs(o.fade - want) < 0.01) continue
            o.fade += (want - o.fade) * Math.min(1, dt * 8)
            o.obj.traverse(c => { if(c.isMesh) c.material.opacity = o.fade })
        }
    }
}
