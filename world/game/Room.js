/* Room.js — the doors out on the island and the rooms behind them. Walk up to a door and a sign slides up with
   "Go in" (E or Enter); Portal.js takes you through it (the camera behind your head, the door swings, white light
   fills the screen, and the place behind it fades in).
   - every entry of site.js → world.doors is a real building in its district (Stage.HIDDEN_SPOTS), found by going near:
     the cabin (no href) leads into Oscar's room; each project has a building of its own (bake_places.py); the
     hangar's page is the side door on the hangar's back wall; every town house has a door into a lived-in room
   - the rooms (RoomKit.js), each loaded the first time it is wanted (in the background after the opening, or at the
     door: the white light holds until it is in), far under the island, with a fixed orbit camera you nudge with a
     drag or the wheel:
     - Oscar's room: Bruno Simon's My Room in 3D, its day and night bakes following the island's clock. The PC (the CV,
       through Desk.js), the TV (Projects), the bookshelf (Papers), the guitar (his "Neon" cover, or one strummed chord
       until the recording is there; the neon sign over it lights) and the game pad (Contact)
     - the computer room: Henry Heffernan's desk; the hangar's computer comes here and the camera goes into the
       monitor, where the CV page is live
     - the project rooms (rooms/<id>/, tools/blender-scripts/interior_<id>.py): their `Thing_<key>` nodes open the
       project (site.js → world.interiors[id].things[key]) or its page; the `Exit` door, Esc or Back go out again;
       the studio's piano opens a card of the pieces Oscar is learning (site.js → world.music.piano), and its keys move
       with the one playing (rooms/music/, SOURCES.md)
   - what you can use shows itself: a small diamond marker over each thing (after Bruno's interactive points), the
     pointer cursor, and the thing brightening under the pointer with its one-word name beside the marker
   Words: site.js → world.room, world.doors, world.houses and world.interiors. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { HIDDEN_SPOTS } from './Stage.js'
import { myRoom, cvRoom, bakedRoom, neonSign, pianoKeys } from './RoomKit.js'

const ROOM = new THREE.Vector3(- 91.5, - 400, - 107)                // far under the island: never in view from it
const FOV = 30
const ROOM_VIEW = { dist: 7.5, half: 3.9 }                          // a 4.8 x 4.2 m room: nearest orbit distance, half the width to fit
const ROOM_BG = [ '#161314', '#0c0b0b' ]                            // the dark void the measured rooms float on
// the rooms, each STEP m under the one before it: the orbit cameras never look above the horizon nor steeper than
// about 64° down, so none shows another
const INTERIORS = [ 'lab', 'garage', 'mission', 'studio', 'bullets', 'matcher', 'cs37', 'hangar' ]
const STEP = 80
const CV_DEPTH = INTERIORS.length + 1                               // the computer room: under the last project room
const HOUSE_ROOMS = [ 'matcher', 'bullets', 'studio', 'cs37', 'garage', 'lab', 'mission', 'hangar' ]   // a town house: one of the rooms, without its project things
const CABIN = { x: HIDDEN_SPOTS.cabin[0], z: HIDDEN_SPOTS.cabin[1], yaw: HIDDEN_SPOTS.cabin[2], scale: 1.4 }   // on the town's corner
const HANGAR_DOOR = HIDDEN_SPOTS.hangarDoor || [ - 18, - 89.4, 0 ]  // the hangar page's side door, on the hangar's back wall
const DOORWAY = { scale: 1.05, yaw: Math.PI / 4 }
const YAW = Math.PI / 4                                             // every door faces the play camera's corner
const NEAR = 3.2                                                    // m from a door's front: the sign shows
const WAIT = 15                                                     // s the white light holds at a door for a room still loading
// each project's own building (bake_places.py), in its model's metres, glTF axes (+z out of the door):
// door: the doorway's middle across (x) · face: the front wall (z) · top: where the name floats · body/centre: the
// collider · parts: smaller colliders [ size, centre ]
const PLACES = {
    lab:     { model: 'place-lab', door: - 1.3, face: 2.0, top: 4.4, body: [ 5.3, 3.4, 4.3 ], centre: [ 0, 1.7, 0 ],
               parts: [ [ [ 0.8, 7.6, 0.8 ], [ 3.5, 3.8, - 1.0 ] ], [ [ 0.6, 1.1, 0.45 ], [ 3.4, 0.55, - 0.1 ] ] ] },
    garage:  { model: 'place-garage', door: - 1.75, face: 2.3, top: 4.6, body: [ 6.2, 3.95, 4.8 ], centre: [ 0, 1.98, 0 ],
               parts: [ [ [ 0.2, 3.4, 0.2 ], [ - 3.8, 1.7, 2.9 ] ] ] },
    mission: { model: 'place-mission', door: - 1.9, face: 2.2, top: 4.9, body: [ 6.3, 3.4, 4.7 ], centre: [ 0, 1.7, 0 ] },
    studio:  { model: 'place-studio', door: - 1.55, face: 2.2, top: 4.9, body: [ 5.3, 4.1, 4.7 ], centre: [ 0, 2.05, 0 ] },
    bullets: { model: 'place-bullets', door: - 1.6, face: 2.2, top: 4.0, body: [ 5.9, 3.55, 4.7 ], centre: [ 0, 1.78, 0 ],
               parts: [ [ [ 0.2, 5.4, 0.2 ], [ 3.5, 2.7, 2.7 ] ], [ [ 0.5, 1.1, 0.45 ], [ - 0.35, 0.55, 2.75 ] ] ] },
    matcher: { model: 'place-matcher', door: 0, face: 1.7, top: 4.35, body: [ 2.0, 3.0, 3.4 ], centre: [ 0, 1.5, 0 ],
               parts: [ [ [ 2.9, 4.05, 4.5 ], [ - 2.3, 2.0, 0 ] ], [ [ 2.9, 4.05, 4.5 ], [ 2.3, 2.0, 0 ] ], [ [ 1.3, 0.5, 0.45 ], [ - 2.3, 0.25, 3.2 ] ], [ [ 1.3, 0.5, 0.45 ], [ 2.3, 0.25, 3.2 ] ] ] },
    cs37:    { model: 'place-cs37', door: 0, face: 2.4, top: 6.5, body: [ 6.9, 6.0, 5.1 ], centre: [ 0, 3.0, 0 ],
               parts: [ [ [ 0.2, 7.2, 0.2 ], [ 4.2, 3.6, 3.0 ] ], [ [ 0.14, 2.4, 0.14 ], [ - 1.15, 1.4, 3.78 ] ], [ [ 0.14, 2.4, 0.14 ], [ 1.15, 1.4, 3.78 ] ] ] },
}
// Oscar's room (My Room in 3D, measured in our metres: his room turned and scaled by RoomKit.MYROOM, the floor at 0):
// what you can use, the box (or boxes) its part of the baked mesh is cut out by [ x0, x1, y0, y1, z0, z1 ], the way the
// camera looks at it and how much of it fills the view (m). Five only: the CV, the projects, the papers, the
// guitar and the contact; the laptop, the plush row, the speaker and the window stay as they are
const MY_THINGS = [
    { id: 'board', box: [ - 0.1, 1.76, 0.6, 1.7, - 1.97, - 1.72 ], normal: [ 0, 0.08, 1 ], fit: 1.95 },
    { id: 'shelf', box: [ - 2.3, - 1.62, 0.72, 2.17, 0.95, 2.12 ], normal: [ 1, 0.12, 0 ], fit: 1.6 },
    // the acoustic guitar leaning on the shelf (the headphones on the desk beside its neck stay put)
    { id: 'guitar', music: 'guitar', boxes: [ [ - 1.68, - 1.1, 0.0, 0.72, 0.98, 1.66 ], [ - 1.68, - 1.1, 0.7, 1.45, 1.1, 1.5 ] ], foot: [ - 1.45, 0.0, 1.3 ] },
    { id: 'phone', box: [ 0.58, 0.94, 0.38, 0.54, 0, 0.32 ], normal: [ 0.4, 1, 0.5 ], fit: 0.6 },
]
const MY_VIEW = { center: [ - 0.2, 1.1, - 0.15 ] }
// the pictures in Oscar's room, our own (rooms/screens/): the TV shows the world's Projects page, the window looks out on the island
const MY_PICTURES = [ { thing: 'board', key: 'site-projects', at: [ 0.825, 1.15, - 1.762 ], size: [ 1.6, 0.93 ] },
                      { thing: 'window', key: 'town', at: [ - 0.83, 1.45, - 2.31 ], size: [ 1.2, 1.6 ] } ]
// the neon sign over the desk's end by the guitar, on the wall (x = -2.18), facing into the room
const SIGN = { at: [ - 2.17, 2.24, 0.24 ], lit: 9 }                // lit: how long (s) one strum keeps it on
// the project rooms' things that open the same as another thing in the room: no marker, they stay part of the room
const QUIET = { bullets: [ 'board' ], matcher: [ 'phone' ], cs37: [ 'board' ], mission: [ 'board' ] }
// the studio's piano (Thing_piano + PianoKeys): how the camera looks at the keyboard
const PIANO = { normal: [ 1, 0.62, 0.42 ], fit: 1.25 }
// the computer room (Henry's desk): the orbit's centre over the desk, and how far the camera stands
const CV_VIEW = { center: [ 0.05, - 0.12, 0.1 ], dist: 4.9, half: 1.75 }
const KEY_COLORS = [ '#af55cf', '#dbd85d', '#e86b24', '#b81b54' ]  // the Loupedeck's keys (his LoupedeckButtons.js)

const Y = new THREE.Vector3(0, 1, 0), SPIN = new THREE.Quaternion()   // scratch for the places' animations, reused every frame
const M4 = new THREE.Matrix4(), DIR = new THREE.Vector3(), ORBIT = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }   // scratch for the room's camera, every frame
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(- 2 * t + 2, 3) / 2
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

export class Room
{
    constructor()
    {
        const g = this.game = Game.getInstance(), W = g.site.world || {}
        this.words = W.room || {}
        this.world = W
        this.state = 'off'                  // off | orbit | dive | panel | page | back | desk
        this.doors = []
        this.things = []                    // the things of the room you are in
        this.spaces = {}                    // the rooms built so far, by id: room (Oscar's), cv, and the project rooms
        this.loading = {}                   // their loads in flight
        this.space = null                   // the one you are in
        this.anim = []                      // the places' small animations
        this.drag = { x: 0, y: 0, tx: 0, ty: 0, zoom: 1, tz: 1 }
        this.center = ROOM.clone().add(new THREE.Vector3(0, 1.05, 0))
        this.sunDir = new THREE.Vector3(0.45, 0.88, - 0.1).normalize()  // Look.js: the rooms' one daylight (the rooms are unlit; their shadows are baked)
        this.cam = cam => this.camera(cam)
        this.setDoors(W.doors || [])
        this.setHouseDoors(W.houses)
        this.setUi()
        this.setPointer()
        g.ticker.events.on('tick', () => this.update(), 998)
        if(g.reveal && g.reveal.then) g.reveal.then(() => this.warm())
    }

    // ---------------------------------------------------------------- loading: each room the first time it is wanted
    // in the background after the opening (nearest door first, in idle time, never while you fly or drive), or at a
    // door, where the white light holds until it is in
    ready(id)
    {
        if(this.spaces[id]) return Promise.resolve(this.spaces[id])
        if(!this.loading[id]) this.loading[id] = this.build(id).then(S => { this.spaces[id] = S; return S })
            .catch(e => { console.warn('room failed', id, e); delete this.loading[id]; throw e })
        return this.loading[id]
    }

    async build(id)
    {
        const g = this.game, r = g.rendering.renderer
        if(id === 'room') return this.buildMine(await myRoom(r))
        if(id === 'cv') return this.buildCv(await cvRoom(r))
        return this.buildInterior(id, await bakedRoom(r, id))
    }

    warm()
    {
        const g = this.game, r = g.rendering && g.rendering.renderer
        const idle = f => window.requestIdleCallback ? requestIdleCallback(f, { timeout: 2500 }) : setTimeout(f, 400)
        const busy = () => this.state !== 'off' || this.busy || g.mode === 'fly' || g.mode === 'glide' || g.mode === 'drive' || (g.portal && (g.portal.busy || g.portal.open))
        const near = () =>
        {
            const p = g.walker.position, todo = []
            for(const d of this.doors)
            {
                const id = d.room ? 'room' : d.houseIndex !== undefined ? HOUSE_ROOMS[d.houseIndex % HOUSE_ROOMS.length] : d.interior
                if(id && !this.spaces[id] && !this.loading[id]) todo.push([ d.front.distanceToSquared(p), id ])
            }
            if(!this.spaces.cv && !this.loading.cv && g.desk) todo.push([ g.desk.position.distanceToSquared(p), 'cv' ])
            return todo.sort((a, b) => a[0] - b[0]).map(t => t[1])[0]
        }
        const step = async () =>
        {
            if(busy()) return setTimeout(() => idle(step), 1500)
            const id = near(); if(!id) return
            try
            {
                const S = await this.ready(id)
                // compile its shaders now, so going in does not hitch
                if(r && r.compileAsync && !busy()) { const was = S.obj.visible; S.obj.visible = true; try { await r.compileAsync(S.obj, g.view.camera, g.scene) } catch(e) {} if(this.space !== S) S.obj.visible = was }
            }
            catch(e) {}
            setTimeout(() => idle(step), 600)
        }
        setTimeout(() => idle(step), 2500)
    }

    // a room's group, placed far under the island and hidden until you are in it
    place(obj, depth)
    {
        obj.position.copy(ROOM).add(new THREE.Vector3(0, - STEP * depth, 0))
        obj.visible = false
        this.game.scene.add(obj)
        obj.updateMatrixWorld(true)
        return obj
    }

    makeSpace(id, obj, center, view, color, extra = {})
    {
        const tint = new THREE.Color(color)
        return { id, obj, center, things: [], anim: [], view, color, title: '',
            bg: [ new THREE.Color(ROOM_BG[0]).lerp(tint, 0.035), new THREE.Color(ROOM_BG[1]) ], markers: [], ...extra }
    }

    // a thing: its meshes (they brighten under the pointer), its box, and how the camera dives at it
    thing(S, def, meshes, eye)
    {
        const box = new THREE.Box3(); meshes.forEach(m => box.expandByObject(m)); if(box.isEmpty()) return null
        const t = { lift: 0.12, glow: [], amount: 0, tint: S.color, ...def, meshes, box }
        if(!t.normal || !t.fit) Object.assign(t, this.facing(meshes[0], box, eye), def.normal ? { normal: def.normal } : {}, def.fit ? { fit: def.fit } : {})
        // each thing its own copy of its materials, to brighten
        for(const m of meshes) m.traverse(c =>
        {
            if(!c.isMesh || !c.material) return
            if(c.material.userData.glow) { t.glow.push({ u: c.material.userData.glow }); return }
            c.material = c.material.clone(); t.glow.push({ m: c.material, base: c.material.color ? c.material.color.clone() : null })
        })
        S.things.push(t)
        return t
    }

    eye(S) { return this.orbitDir(0, 0).multiplyScalar(S.view.dist).add(S.center) }

    // Modes.start calls this once the island's materials are converted; the rooms set theirs up as they are built
    start() {}

    // ---------------------------------------------------------------- Oscar's room: My Room in 3D
    buildMine(K)
    {
        const L = this.words.labels || {}
        const obj = this.place(K.group, 0)
        const center = obj.localToWorld(new THREE.Vector3(...MY_VIEW.center))
        const S = this.makeSpace('room', obj, center, { dist: 6.4, half: 3.2 }, '#f2c94c', { mine: K, cabin: true })   // framed about as close as his page frames it
        S.bg = [ new THREE.Color('#0d0c0f'), new THREE.Color('#030303') ]       // his page's near-black (Renderer.js clears to #010101)
        const baked = obj.getObjectByName('Baked')
        // the pictures: the TV and the window
        const pictures = {}
        for(const P of MY_PICTURES)
        {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(...P.size), new THREE.MeshBasicMaterial({ toneMapped: false, color: '#ffffff' }))
            m.material.fog = false; m.position.set(...P.at); m.userData.keepMaterial = true; m.name = 'Picture_' + P.thing
            new THREE.TextureLoader().load('rooms/screens/' + P.key + '.webp', t =>
            {
                t.colorSpace = THREE.SRGBColorSpace
                // cropped to the picture's own shape (the window is tall, the render is wide)
                const q = P.size[0] / P.size[1], a = t.image.width / t.image.height
                if(a > q) { t.repeat.set(q / a, 1); t.offset.set((1 - q / a) / 2, 0) } else { t.repeat.set(1, a / q); t.offset.set(0, (1 - a / q) / 2) }
                m.material.map = t; m.material.needsUpdate = true
            })
            obj.add(m); pictures[P.thing] = m
        }
        S.window = pictures.window
        obj.updateMatrixWorld(true)
        const eye = this.eye(S), M = this.world.music || {}, ML = M.labels || {}
        for(const T of MY_THINGS)
        {
            if(T.music && !this.world.music) continue
            const parts = baked ? (T.boxes || [ T.box ]).map(b => this.carve(baked, obj, b, K.baked())).filter(Boolean) : []
            const meshes = [ ...parts, T.screen === 'pc' && K.pcScreen, T.screen === 'mac' && K.macScreen, pictures[T.id] ].filter(Boolean)
            if(!meshes.length) continue
            const t = this.thing(S, { id: T.id, music: T.music, text: (T.music ? ML[T.id] : L[T.id]) || '', normal: T.normal, fit: T.fit, tint: T.music ? '#ff4fa3' : '#f2c94c' }, meshes, eye)
            // the guitar sways about its foot when it is strummed
            if(t && T.foot)
            {
                const foot = new THREE.Group(); foot.position.set(...T.foot); obj.add(foot); obj.updateMatrixWorld(true)
                for(const m of parts) foot.attach(m)
                S.guitar = { foot, kick: 0 }
            }
        }
        // the neon sign, off until the guitar is played
        if(this.world.music)
        {
            const sign = neonSign(M.sign || 'Neon')
            sign.group.position.set(...SIGN.at); sign.group.rotation.y = Math.PI / 2
            obj.add(sign.group); sign.set(0)
            S.sign = { ...sign, k: 0, want: 0, until: 0, flicker: 0 }
        }
        // the PC: a face the CV page can be laid on (Desk.use), built from his screen's quad
        if(K.pcScreen) S.pc = this.face(K.pcScreen, center)
        return S
    }

    // move the triangles of `src` inside box B (in `root`'s space) into a mesh of their own, drawn with `material` (the
    // same look, a material of its own so it can brighten alone)
    carve(src, root, B, material)
    {
        const geo = src.geometry, P = geo.attributes.position, UV = geo.attributes.uv, I = geo.index && geo.index.array; if(!I) return null
        root.updateMatrixWorld(true)
        const to = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(src.matrixWorld)
        const [ x0, x1, y0, y1, z0, z1 ] = B, v = new THREE.Vector3(), n = P.count
        const hit = new Uint8Array(n), wp = new Float32Array(n * 3)
        for(let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(to); wp[i * 3] = v.x; wp[i * 3 + 1] = v.y; wp[i * 3 + 2] = v.z; hit[i] = v.x >= x0 && v.x <= x1 && v.y >= y0 && v.y <= y1 && v.z >= z0 && v.z <= z1 }
        const keep = [], take = []
        for(let t = 0; t < I.length; t += 3) (hit[I[t]] && hit[I[t + 1]] && hit[I[t + 2]] ? take : keep).push(I[t], I[t + 1], I[t + 2])
        if(!take.length) return null
        geo.setIndex(keep); geo.computeBoundingBox(); geo.computeBoundingSphere()
        const map = new Map(), pos = [], uvs = [], idx = []
        for(const i of take)
        {
            let j = map.get(i)
            if(j === undefined) { j = map.size; map.set(i, j); pos.push(wp[i * 3], wp[i * 3 + 1], wp[i * 3 + 2]); if(UV) uvs.push(UV.getX(i), UV.getY(i)) }
            idx.push(j)
        }
        const g2 = new THREE.BufferGeometry()
        g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        if(UV) g2.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
        g2.setIndex(idx); g2.computeBoundingBox(); g2.computeBoundingSphere()
        const m = new THREE.Mesh(g2, material || src.material)
        m.userData.keepMaterial = true; m.castShadow = m.receiveShadow = false
        root.add(m)
        return m
    }

    // a screen quad as a face Desk.use can fly into: centred on it, +z out of it toward `inside`, +y up
    face(mesh, inside)
    {
        mesh.geometry.computeBoundingBox()
        const b = mesh.geometry.boundingBox, s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3())
        mesh.updateMatrixWorld(true)
        const axes = [ new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1) ]
        const w = axes.map((a, i) => a.clone().transformDirection(mesh.matrixWorld).multiplyScalar([ s.x, s.y, s.z ][i] * mesh.matrixWorld.getMaxScaleOnAxis()))
        const lens = w.map(x => x.length()), flatI = lens.indexOf(Math.min(...lens))
        const others = [ 0, 1, 2 ].filter(i => i !== flatI)
        const upI = others.sort((a, b) => Math.abs(w[b].clone().normalize().y) - Math.abs(w[a].clone().normalize().y))[0], rightI = others.find(i => i !== upI)
        const pos = c.clone().applyMatrix4(mesh.matrixWorld)
        const up = w[upI].clone().normalize(); if(up.y < 0) up.negate()
        let normal = w[flatI].clone().normalize(); if(normal.dot(inside.clone().sub(pos)) < 0) normal.negate()
        const right = new THREE.Vector3().crossVectors(up, normal).normalize()
        up.crossVectors(normal, right).normalize()
        const f = new THREE.Object3D()
        f.position.copy(pos); f.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal))
        f.updateMatrixWorld(true)
        return { obj: f, w: lens[rightI], h: lens[upI] }
    }

    // ---------------------------------------------------------------- the computer room: Henry's desk
    buildCv(K)
    {
        const L = this.words.labels || {}
        const obj = this.place(K.group, CV_DEPTH)
        const center = obj.localToWorld(new THREE.Vector3(...CV_VIEW.center))
        const S = this.makeSpace('cv', obj, center, { dist: CV_VIEW.dist, half: CV_VIEW.half }, '#f2c94c', { kit: K })
        this.thing(S, { id: 'computer', text: L.computer || '', tint: '#f2c94c' }, [ K.screen ], this.eye(S))
        S.screen = { obj: K.screen, w: K.screenSize.w, h: K.screenSize.h }
        return S
    }

    // ---------------------------------------------------------------- the project rooms
    // rooms/<id>/room.glb: 'Thing_<key>' for each thing, 'Exit' (the way out), 'Focus' (the orbit's centre),
    // 'Screen_<key>' pictures (a picture pinned on a thing's board counts as that thing)
    buildInterior(id, scene)
    {
        const W = this.world, L = this.words.labels || {}
        const I = (W.interiors || {})[id] || {}, T = I.things || {}
        const door = (W.doors || []).find(d => d.interior === id) || (W.doors || []).find(d => d.id === id) || {}
        const color = door.color || '#f2c94c'
        const obj = new THREE.Group(); obj.name = 'room-' + id; obj.add(scene)
        this.place(obj, INTERIORS.indexOf(id) + 1)
        const all = new THREE.Box3().setFromObject(scene), size = all.getSize(new THREE.Vector3())
        const focus = obj.getObjectByName('Focus')
        const center = focus ? focus.getWorldPosition(new THREE.Vector3()) : all.getCenter(new THREE.Vector3())
        const s = Math.max(1, (size.x + size.z) / 9)
        const S = this.makeSpace(id, obj, center, { dist: ROOM_VIEW.dist * s, half: ROOM_VIEW.half * s }, color, { title: I.title || door.name || '' })
        const eye = this.eye(S)
        const screens = []; obj.traverse(c => { if(/^Screen_/.test(c.name) && c.isMesh) screens.push(c) })
        const quiet = QUIET[id] || []
        for(const key of Object.keys(T))
        {
            const node = obj.getObjectByName('Thing_' + key); if(!node || quiet.includes(key)) continue
            const box = new THREE.Box3().setFromObject(node).expandByScalar(0.06)
            const pinned = screens.filter(c => box.containsPoint(new THREE.Box3().setFromObject(c).getCenter(new THREE.Vector3())))
            const t = this.thing(S, { id: key, def: T[key] || {}, text: (T[key] || {}).label || '', tint: color }, [ node, ...pinned ], eye)
            if(t) t.mark = this.anchor([ node, ...pinned ])
        }
        // the piano (the studio): its keys dip as the piece plays
        const piano = obj.getObjectByName('Thing_piano'), keys = obj.getObjectByName('PianoKeys'), M = this.world.music
        if(piano && keys && keys.isMesh && M && (M.piano || []).length)
        {
            S.keys = pianoKeys(keys, scene.userData.atlas)
            const t = this.thing(S, { id: 'piano', piano: true, text: (M.labels || {}).piano || '', tint: color, ...PIANO }, [ piano, keys ], eye)
            if(t) t.mark = this.anchor([ piano ])
        }
        const exit = obj.getObjectByName('Exit')
        if(exit) this.thing(S, { id: 'exit', exit: true, text: I.exit || L.exit || '', tint: color }, [ exit ], eye)
        return S
    }

    // where a project room's marker floats: over the middle of the thing's surface (area-weighted, so a cable or a
    // tripod leg running off to one side does not pull it away from the thing), just above its top
    anchor(meshes)
    {
        const pts = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3()
        for(const m of meshes) m.traverse(o =>
        {
            if(!o.isMesh) return
            const P = o.geometry.attributes.position, I = o.geometry.index; if(!P) return
            o.updateMatrixWorld(true)
            const n = I ? I.count : P.count, at = k => I ? I.getX(k) : k
            for(let k = 0; k + 2 < n; k += 3)
            {
                a.fromBufferAttribute(P, at(k)).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, at(k + 1)).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, at(k + 2)).applyMatrix4(o.matrixWorld)
                const w = e1.subVectors(b, a).cross(e2.subVectors(c, a)).length()
                if(w > 0) pts.push([ (a.x + b.x + c.x) / 3, Math.max(a.y, b.y, c.y), (a.z + b.z + c.z) / 3, w ])
            }
        })
        if(pts.length < 4) return null
        const total = pts.reduce((s, p) => s + p[3], 0)
        const q = (i, f) => { const s = pts.slice().sort((p, r) => p[i] - r[i]); let acc = 0; for(const p of s) { acc += p[3]; if(acc >= f * total) return p[i] } return s[s.length - 1][i] }
        return new THREE.Vector3(q(0, 0.5), q(1, 0.97), q(2, 0.5))
    }

    // how the camera dives at a thing: straight at the face of something flat on a wall, from above the camera's side
    // for anything else
    facing(node, box, eye)
    {
        const c = box.getCenter(new THREE.Vector3()), d = box.getSize(new THREE.Vector3())
        const to = eye.clone().sub(c)
        let normal, fit
        if(d.z < d.x * 0.35) { normal = [ 0, 0.12, Math.sign(to.z) || 1 ]; fit = Math.max(d.x, d.y) * 1.05 }
        else if(d.x < d.z * 0.35) { normal = [ Math.sign(to.x) || 1, 0.12, 0 ]; fit = Math.max(d.z, d.y) * 1.05 }
        else { to.y = 0; to.normalize(); normal = [ to.x, 0.6, to.z ]; fit = Math.max(d.x, d.y, d.z) * 0.9 }
        return { normal, fit: Math.max(0.3, fit) }
    }

    // ---------------------------------------------------------------- the doors on the island
    put(name, x, z, yaw, scale)
    {
        const g = this.game, src = g.stage.models[name]; if(!src) return null
        const obj = src.scene.clone(true)
        obj.scale.setScalar(scale); obj.rotation.y = yaw
        obj.position.set(x, g.stage.height(x, z), z)
        obj.traverse(c => { if(c.isMesh) { c.castShadow = c.receiveShadow = true } })
        g.scene.add(obj)
        obj.updateMatrixWorld(true)
        return obj
    }

    // a box collider turned with the model (Stage.place uses the world box, too big for a turned house)
    collide(obj, size, centre)
    {
        const c = obj.localToWorld(new THREE.Vector3(...centre))
        this.game.objects.add(null, { type: 'fixed', friction: 0.5, colliders: [ { shape: 'cuboid', parameters: size.map(v => v / 2 * obj.scale.x), position: c, quaternion: obj.quaternion.clone() } ] })
    }

    // d: the site.js entry; obj: the model; at: the doorway's middle at the front wall, in the model's own metres
    door(d, obj, at, out, topY)
    {
        d.obj = obj
        d.front = obj.localToWorld(new THREE.Vector3(at[0], 0, at[1] + out))
        d.front.y = this.game.stage.height(d.front.x, d.front.z)
        d.top = obj.localToWorld(new THREE.Vector3(at[0], topY, at[1]))
        d.face = obj.rotation.y
        this.doors.push(d)
    }

    // the cabin (no href), the hangar's side door, and every other door at its own spot in Stage.HIDDEN_SPOTS.doors
    setDoors(list)
    {
        for(const d of list)
        {
            if(!d.href) { this.setCabin(d); continue }
            if(d.id === 'hangar') { this.setDoorway(d, HANGAR_DOOR[0], HANGAR_DOOR[1], HANGAR_DOOR[2]); continue }
            const p = HIDDEN_SPOTS.doors[d.id]; if(!p) continue
            if(!(PLACES[d.id] && this.setPlace(d, p[0], p[1], p[2]))) this.setDoorway(d, p[0], p[1], p[2])
        }
    }

    // every town house gets a doorway on its front wall into one of the four rooms' models, without their project things:
    // a lived-in room with only the way out (the words are site.js → world.houses)
    setHouseDoors(H)
    {
        if(!H) return
        const g = this.game
        const P = new THREE.Vector3()
        // the ring houses and the five people's houses; the old runway hangar has no door (a house's room behind a hangar
        // door read as a mistake)
        const S = g.stage, n = S.ringCount, k = S.hangarIndex
        const list = [ ...S.houses.slice(0, n).map((h, i) => [ h, i, false ]), ...S.houses.slice(k + 1, k + 6).map((h, i) => [ h, k + 1 + i, false ]) ]
        list.forEach(([ h, i, back ]) =>
        {
            if(!h) return
            const o = h.obj, yaw = o.rotation.y
            o.rotation.y = 0; o.updateMatrixWorld(true)
            const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3())
            o.rotation.y = yaw; o.updateMatrixWorld(true)
            const dx = c.x - o.position.x, dz = (back ? box.min.z : box.max.z) - o.position.z, cs = Math.cos(yaw), sn = Math.sin(yaw)       // the wall's middle, turned about the house's own origin
            const wall = P.set(o.position.x + dx * cs + dz * sn, 0, o.position.z - dx * sn + dz * cs).clone(), face = yaw + (back ? Math.PI : 0)
            wall.x += Math.sin(face) * 0.12; wall.z += Math.cos(face) * 0.12
            this.setDoorway({ id: 'house-' + i, tab: H.tab, name: H.name, go: H.go, color: H.color, interior: 'house-' + i, houseIndex: i, decor: true }, wall.x, wall.z, face)
        })
    }

    setCabin(d)
    {
        const obj = this.put('cabin', CABIN.x, CABIN.z, CABIN.yaw, CABIN.scale); if(!obj) return
        this.collide(obj, [ 5.2, 4.4, 4.3 ], [ 0, 2.2, 0 ])
        // the doorway behind the leaf: dark (the cabin's door is set on its frame, so an open door shows the frame)
        const leaf = obj.getObjectByName('Door')
        if(leaf)
        {
            const dark = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 2.03), new THREE.MeshBasicMaterial({ color: '#141210' }))
            dark.name = 'dark'; dark.position.set(leaf.position.x, leaf.position.y, 2.165)
            leaf.parent.add(dark); obj.updateMatrixWorld(true)
        }
        this.door({ ...d, room: true }, obj, [ 0, 2.18 ], 1.12, 4.0)
    }

    setDoorway(d, x, z, yaw)
    {
        const obj = this.put('doorway', x, z, yaw, DOORWAY.scale); if(!obj) return
        this.tint(obj, d.color || '#3d5a73')
        this.collide(obj, [ 0.2, 2.9, 0.24 ], [ - 0.68, 1.45, 0 ])
        this.collide(obj, [ 0.2, 2.9, 0.24 ], [ 0.68, 1.45, 0 ])
        this.door({ ...d, lift: 0.5 }, obj, [ 0, 0 ], 1.4, 2.9)
    }

    // a project's building: its door leaf in the door's colour, the doorway dark until the light comes, the lit parts
    // drawn unlit (bright enough for the bloom), and its small animations
    setPlace(d, x, z, yaw = YAW)
    {
        const P = PLACES[d.id], obj = this.put(P.model, x, z, yaw, 1); if(!obj) return false
        this.tint(obj, d.color || '#3d5a73')
        const inside = obj.getObjectByName('Inside'); if(inside) inside.name = 'dark'      // Portal.js hides it while the light pours out
        // the door's own anchor on the doorway's axis: Portal.js aims from it to the front, so the walk, the camera and
        // the light line up with the door and not with the middle of the building
        const leaf = obj.getObjectByName('Panel'), anchor = new THREE.Group()
        if(leaf)
        {
            anchor.name = 'Doorway'; anchor.position.set(P.door, 0, 0); leaf.parent.add(anchor); obj.updateMatrixWorld(true)
            const knob = leaf.getObjectByName('knob')
            anchor.attach(leaf); if(inside) anchor.attach(inside)
            if(knob) anchor.attach(knob)                                  // beside the leaf: Portal.js hinges on the side away from it
        }
        obj.traverse(c =>
        {
            if(!c.isMesh || !/^Glow/.test(c.name)) return
            const col = c.material.color ? c.material.color.clone().multiplyScalar(/Glass/.test(c.name) ? 0.9 : 1.5) : new THREE.Color(2, 2, 2)
            // one material per colour (the beacon blinks, so it keeps its own): the building's lit parts merge into one draw
            const key = c.name === 'GlowBeacon' ? null : col.toArray().map(v => v.toFixed(4)).join()
            const glow = this.glowMats || (this.glowMats = new Map())
            if(key && !glow.has(key)) glow.set(key, new THREE.MeshBasicMaterial({ color: col, toneMapped: false }))
            c.material = key ? glow.get(key) : new THREE.MeshBasicMaterial({ color: col, toneMapped: false }); c.userData.keepMaterial = true; c.castShadow = false
        })
        this.collide(obj, P.body, P.centre)
        for(const [ size, centre ] of P.parts || []) this.collide(obj, size, centre)
        this.door({ ...d, lift: 0.6, anchor: leaf ? anchor : null }, obj, [ P.door, P.face ], 1.5, P.top)
        // what moves: the dish tracks, the props spin, the sock sways, the beacon blinks
        obj.traverse(c =>
        {
            const n = c.name || ''
            if(n === 'Dish') this.anim.push({ obj: c, kind: 'dish', q: c.quaternion.clone() })
            else if(/^Prop/.test(n)) this.anim.push({ obj: c, kind: 'prop', y: c.rotation.y, k: this.anim.length % 2 ? 1 : - 1 })
            else if(n === 'Sock') this.anim.push({ obj: c, kind: 'sock', y: c.rotation.y })
            else if(n === 'GlowBeacon' && c.isMesh) this.anim.push({ obj: c, kind: 'beacon', col: c.material.color.clone() })
        })
        this.anim.forEach(a => { a.home = obj })
        return true
    }

    // the leaf (and only the leaf) in the door's colour; the knob stays brass
    tint(obj, color)
    {
        const leaf = obj.getObjectByName('Panel'); if(!leaf) return
        const paint = m => { if(m.isMesh && m.name !== 'knob' && m.material) { m.material = m.material.clone(); m.material.color.set(color) } }
        if(leaf.isMesh) paint(leaf); else leaf.children.forEach(paint)
    }

    // ---------------------------------------------------------------- the sign, the markers and the back button
    setUi()
    {
        const hud = this.hud = document.getElementById('hud')
        if(!document.querySelector('link[data-rooms]'))
        {
            const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'rooms/rooms.css'; css.dataset.rooms = ''
            document.head.appendChild(css)
        }
        this.exit = document.createElement('div'); this.exit.className = 'r-exit'; this.exit.setAttribute('aria-live', 'polite')
        this.exit.innerHTML = `<div class="r-sign"><div class="r-tab"></div><div class="r-name"></div><button type="button" class="r-go"><span></span> <kbd aria-hidden="true">E</kbd></button></div>`
        this.exit.querySelector('.r-go').addEventListener('click', () => this.signed && this.go(this.signed))
        hud.appendChild(this.exit)
        // one marker per thing you can use: a small diamond over it, its name sliding out beside it under the pointer
        this.marks = document.createElement('div'); this.marks.className = 'r-marks'
        hud.appendChild(this.marks)
        this.back = document.createElement('button'); this.back.type = 'button'; this.back.className = 'h-btn h-roomback'; this.back.hidden = true
        const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
        this.back.innerHTML = `${esc(this.words.back)} <kbd>E</kbd>`; this.back.title = this.words.backTitle || ''
        this.back.addEventListener('click', () => this.close())
        hud.appendChild(this.back)
        this.setPicker(esc)
    }

    // the piano's pieces (site.js → world.music.piano): a small card docked beside the piano; a piece plays from its
    // start, the one playing shows its progress, Stop ends it. Nothing plays until a piece is picked.
    setPicker(esc)
    {
        const M = this.world.music; if(!M || !(M.piano || []).length) return
        const el = this.picker = document.createElement('div'); el.className = 'r-music'; el.hidden = true
        el.innerHTML = `<div class="h-card r-mcard"><header><h2>${esc(M.title)}</h2><button type="button" class="h-x" data-close aria-label="${esc(M.close)}">×</button></header>`
            + `<ol>${M.piano.map((p, i) => `<li><button type="button" data-i="${i}"><b>${esc(p.title)}</b><span>${esc(p.by)}</span><i></i></button></li>`).join('')}</ol>`
            + `<footer><button type="button" class="h-btn r-stop" disabled>${esc(M.stop)}</button></footer></div>`
        el.addEventListener('click', e =>
        {
            const b = e.target.closest('button'); if(!b) { if(e.target === el) this.closePicker(); return }
            if(b.hasAttribute('data-close')) this.closePicker()
            else if(b.classList.contains('r-stop')) this.stopMusic()
            else if(b.dataset.i !== undefined) this.playPiece(+b.dataset.i)
        })
        addEventListener('keydown', e =>
        {
            if(this.picker.hidden || this.state !== 'panel') return
            if(e.key === 'Escape' || (e.code === 'KeyE' && !/INPUT|TEXTAREA/.test((e.target || {}).tagName))) { e.preventDefault(); this.closePicker() }
        })
        this.hud.appendChild(el)
    }

    showPicker()
    {
        if(!this.picker) { this.state = 'back'; this.t = 0; return }
        this.picker.style.setProperty('--c', (this.space && this.space.color) || '#ff4fd8')
        this.picker.hidden = false; this.picker.classList.remove('in'); void this.picker.offsetWidth; this.picker.classList.add('in')
        this.markPlaying()
        this.game.sound && this.game.sound.pop(true)
        // a piece whose recording is not in rooms/music/ yet is left out of the list (asked once)
        if(!this.checked)
        {
            this.checked = true
            const items = this.picker.querySelectorAll('li')
            ;((this.world.music || {}).piano || []).forEach((p, i) =>
            {
                fetch(p.file, { method: 'HEAD' }).then(r => { items[i].hidden = !(r.ok && !/text\/html/.test(r.headers.get('content-type') || '')) }).catch(() => {})
            })
        }
    }

    closePicker()
    {
        if(!this.picker || this.picker.hidden) return
        this.picker.hidden = true
        this.panelClosed()                       // the camera comes back out; the piece keeps playing
    }

    markPlaying()
    {
        if(!this.picker) return
        const P = this.player, i = P && P.kind === 'piano' ? P.index : - 1
        this.picker.querySelectorAll('li').forEach((li, k) => li.classList.toggle('on', k === i))
        this.picker.querySelector('.r-stop').disabled = i < 0
    }

    // ---------------------------------------------------------------- music: the guitar and the piano
    // through the world's sound (Sound.js `out`), so N mutes it too; a file is fetched only when it is first wanted
    audio(url)
    {
        const s = this.game.sound; if(!s || !s.ctx) return Promise.reject(new Error('no sound'))
        const cache = this.tracks || (this.tracks = new Map())
        if(!cache.has(url)) cache.set(url, fetch(url).then(r => { if(!r.ok) throw new Error(r.status); return r.arrayBuffer() }).then(b => s.ctx.decodeAudioData(b))
            .catch(e => { cache.delete(url); throw e }))
        return cache.get(url)
    }

    // play a decoded buffer into the world's output; the one before it fades out
    playBuffer(buf, info, volume = 0.9)
    {
        const s = this.game.sound, c = s.ctx
        this.stopMusic(true)
        const src = c.createBufferSource(), g = c.createGain()
        src.buffer = buf; g.gain.value = volume
        src.connect(g).connect(s.out)
        const at = c.currentTime + 0.03
        src.start(at)
        const P = this.player = { ...info, src, gain: g, at, length: buf.duration }
        src.onended = () => { if(this.player === P) { this.player = null; this.markPlaying(); this.release(P.kind) } }
        return P
    }

    stopMusic(quick)
    {
        const P = this.player; if(!P) return
        this.player = null
        const c = this.game.sound && this.game.sound.ctx
        try { if(c) { P.gain.gain.setTargetAtTime(0, c.currentTime, quick ? 0.03 : 0.12); P.src.stop(c.currentTime + (quick ? 0.15 : 0.5)) } else P.src.stop() } catch(e) {}
        P.src.onended = null
        this.markPlaying(); this.release(P.kind)
    }

    // a piece ended: every key up again; Oscar's recording ended: the sign goes out soon after
    release(kind)
    {
        const K = this.space && this.space.keys; if(K) K.held = null
        const S = this.space && this.space.sign; if(S && S.want && kind === 'neon') S.until = (this.game.ticker.elapsed || 0) + 1.2
    }

    // the guitar: Oscar's own recording when the file is there (a second click stops it), else one strummed chord;
    // either way the sign flickers on
    async guitar(t)
    {
        const M = this.world.music || {}, S = this.space, now = this.game.ticker.elapsed
        if(this.player && this.player.kind === 'neon') { this.stopMusic(); return }
        if(this.video) { this.closeVideo(); return }
        if(S && S.sign) { if(!S.sign.want) S.sign.flicker = 0.7; S.sign.want = 1; S.sign.until = now + SIGN.lit }
        if(S && S.guitar) S.guitar.kick = 1
        if(this.neonFile === undefined && M.neon)
            this.neonFile = await fetch(M.neon, { method: 'HEAD' }).then(r => r.ok && !/text\/html/.test(r.headers.get('content-type') || '')).catch(() => false)
        try
        {
            if(this.neonFile) { const buf = await this.audio(M.neon); if(this.space === S) { this.playBuffer(buf, { kind: 'neon' }); if(S.sign) S.sign.until = Infinity } }
            else if(M.neonVideo) { this.openVideo(M, S); if(S.sign) S.sign.until = Infinity }
            else if(M.strum) { const buf = await this.audio(M.strum); if(this.space === S) this.playBuffer(buf, { kind: 'strum' }, 0.8) }
        }
        catch(e) {}
    }

    // the official live video as the guitar's fallback: nothing loads from YouTube until the click; closing removes the iframe
    openVideo(M, S)
    {
        if(this.video) return
        const q = `start=${M.neonStart || 0}` + (M.neonEnd ? `&end=${M.neonEnd}` : '') + '&autoplay=1&rel=0&modestbranding=1&playsinline=1'
        const el = this.video = document.createElement('div'); el.className = 'r-video'
        el.innerHTML = `<div class="h-card r-vcard"><header><h2>${(M.labels && M.labels.guitar) || M.sign || ''}</h2><button type="button" class="h-x" data-close aria-label="${M.close || ''}">×</button></header>`
            + `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(M.neonVideo)}?${q}" title="${(M.labels && M.labels.guitar) || ''}" allow="autoplay; encrypted-media" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`
        el.addEventListener('click', e => { if(e.target.closest('[data-close]') || e.target === el) this.closeVideo() })
        this.videoKey = e => { if(e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.closeVideo() } }
        addEventListener('keydown', this.videoKey, true)
        this.hud.appendChild(el)
    }

    closeVideo()
    {
        const el = this.video; if(!el) return
        this.video = null
        removeEventListener('keydown', this.videoKey, true)
        el.remove()
        const S = this.space && this.space.sign
        if(S && S.want) S.until = (this.game.ticker.elapsed || 0) + 1.2
    }

    // a piece on the piano: the recording and its key motion (both fetched on the first pick)
    async playPiece(i)
    {
        const M = this.world.music || {}, p = (M.piano || [])[i], S = this.space; if(!p || !S || !S.keys) return
        const li = this.picker.querySelectorAll('li')[i]; li && li.classList.add('wait')
        try
        {
            const notes = this.notes || (this.notes = new Map())
            if(p.keys && !notes.has(p.keys)) notes.set(p.keys, fetch(p.keys).then(r => r.json()).then(j => j.notes || []).catch(() => []))
            const [ buf, list ] = await Promise.all([ this.audio(p.file), p.keys ? notes.get(p.keys) : [] ])
            if(this.space !== S) return
            const P = this.playBuffer(buf, { kind: 'piano', index: i })
            P.notes = list; P.next = 0; S.keys.held = []
            this.markPlaying()
        }
        catch(e) { console.warn('piece', e) }
        finally { li && li.classList.remove('wait') }
    }

    // each frame: the keys follow the notes under the playhead, the progress bar, the sign, the guitar's sway
    updateMusic(dt, time)
    {
        const S = this.space || {}, P = this.player, c = this.game.sound && this.game.sound.ctx
        const K = S.keys
        if(K)
        {
            const want = this._want || (this._want = new Float32Array(88)); want.fill(0)
            if(P && P.kind === 'piano' && c && P.notes)
            {
                const ms = (c.currentTime - P.at) * 1000, N = P.notes, held = K.held || (K.held = [])
                while(P.next < N.length && N[P.next] <= ms) { held.push(N[P.next], N[P.next + 1], N[P.next + 2]); P.next += 3 }
                for(let j = held.length - 3; j >= 0; j -= 3) if(held[j] + held[j + 2] < ms) held.splice(j, 3)
                for(let j = 0; j < held.length; j += 3) want[held[j + 1]] = 1
                const bar = this.picker && this.picker.querySelector('li.on i'); if(bar) bar.style.transform = `scaleX(${Math.min(1, ms / 1000 / P.length).toFixed(4)})`
            }
            const a = K.press, kd = Math.min(1, dt * 40), ku = Math.min(1, dt * 14)
            for(let k = 0; k < 88; k++) a[k] += (want[k] - a[k]) * (want[k] > a[k] ? kd : ku)
            K.update()
        }
        const G = S.sign
        if(G)
        {
            if(G.want && time > G.until) G.want = 0
            let k = G.k + ((G.want ? 1 : 0) - G.k) * Math.min(1, dt * (G.want ? 9 : 2.5))
            G.k = k
            if(G.flicker > 0) { G.flicker -= dt; if(Math.sin(time * 61) > 0.2 && G.flicker > 0.25) k *= 0.25 }
            G.set(k)
        }
        const U = S.guitar
        if(U && U.kick > 0.001)
        {
            U.kick *= Math.exp(- dt * 3.2)
            U.foot.rotation.x = Math.sin(time * 19) * 0.012 * U.kick
            U.foot.rotation.z = Math.sin(time * 15 + 1) * 0.008 * U.kick
        }
    }

    // the markers of the room you are in, made once per room
    setMarks(S)
    {
        this.marks.textContent = ''
        for(const t of this.things)
        {
            if(!t.el)
            {
                const el = t.el = document.createElement('button'); el.type = 'button'; el.className = 'r-mark'
                el.innerHTML = '<i></i><span></span>'; el.querySelector('span').textContent = t.text || ''
                el.style.setProperty('--tint', t.tint || '#f2c94c')
                el.addEventListener('click', () => { if(this.state === 'orbit') this.use(t) })
                el.addEventListener('pointerenter', () => { if(this.state === 'orbit') this.setHover(t) })
                el.addEventListener('pointerleave', () => { if(this.hover === t && !this.overCanvas) this.setHover(null) })
            }
            this.marks.appendChild(t.el)
        }
    }

    // the door you stand at, if any
    near(p)
    {
        for(const d of this.doors) if(Math.hypot(p.x - d.front.x, p.z - d.front.z) < NEAR) return d
        return null
    }

    sign(d)
    {
        if(d === this.signed) return
        this.signed = d
        if(!d) { this.exit.classList.remove('show'); return }
        this.exit.querySelector('.r-tab').textContent = d.tab || ''
        this.exit.querySelector('.r-name').textContent = d.name || ''
        this.exit.querySelector('.r-go span').textContent = d.go || ''
        this.exit.classList.add('show')
        this.game.sound && this.game.sound.tick()
        // standing at a door: start loading its room now
        const id = this.roomOf(d); if(id) this.ready(id).catch(() => {})
    }

    // the room a door leads into (null: it opens a page)
    roomOf(d)
    {
        if(!d) return null
        if(d.room) return 'room'
        if(d.houseIndex !== undefined) return HOUSE_ROOMS[d.houseIndex % HOUSE_ROOMS.length]
        return d.interior && INTERIORS.includes(d.interior) ? d.interior : null
    }

    // through a door (Portal.js): the room comes in at full white (the white holds while it loads); a page opens in
    // the world's frame; a site that refuses framing is navigated to, leaving #from-<door> on this address so Back
    // lands you at that door
    go(d)
    {
        const g = this.game, P = g.portal
        // on foot only: a door clicked from the truck (Juice runs it from any distance) would pull the camera to it
        if(!d || g.mode !== 'foot' || this.state !== 'off' || this.busy || (P && (P.busy || P.open))) return
        this.sign(null); g.hud.prompt(null)
        const leave = () => { this.through(d); history.replaceState(null, '', '#from-' + d.id); location.href = d.href }
        const o = { id: d.id, name: d.name, door: d.anchor || d.obj, front: d.front.clone(), color: d.color || '#f2c94c' }
        const into = this.roomOf(d)
        const page = () => { if(d.href && d.frame && P) return P.showFrame(d.href, d.name || d.id) }
        if(into) o.inside = async () =>
        {
            let ok = true
            try { await Promise.race([ this.ready(into), new Promise((_, no) => setTimeout(() => no(new Error('slow')), WAIT * 1000)) ]) } catch(e) { ok = false }
            if(ok) { this.enter(into); if(!d.room) this.through(d) }
            else if(d.href && d.frame) await page()                      // the room would not load: its page, as before
        }
        else { o.url = d.href; o.frame = !!d.frame; if(!d.frame) o.navigate = leave }
        this.decor = d.houseIndex !== undefined                           // a house: the room without its project things
        this.came = d                                                     // the door you go back out of (not this.door: a method)
        if(!P) { if(into) { g.modes.lock(true); this.ready(into).then(() => this.enter(into)).catch(() => g.modes.lock(false)) } else leave(); return }
        this.busy = true
        Promise.resolve(P.enter(o)).then(() => { if(P.open && P.target && P.target.id === d.id) this.through(d) })
            .catch(e => console.error('door', e)).finally(() => { this.busy = false })
    }

    // a project's door opened (its page is showing): the quest step that asks for one is done
    through(d)
    {
        const q = this.game.quests
        if(PLACES[d.id] && q && q.mark) q.mark('door')
    }

    // the hangar's computer (Desk.js): a white flash into the computer room, then the camera into the monitor
    async computer()
    {
        const g = this.game, P = g.portal
        if(this.state !== 'off' || this.busy || !P || P.busy || P.open) return false
        this.busy = true
        g.modes.lock(true); g.hud.prompt(null)
        let ok = true
        await P.flash(async () =>
        {
            try { await Promise.race([ this.ready('cv'), new Promise((_, no) => setTimeout(() => no(new Error('slow')), WAIT * 1000)) ]) } catch(e) { ok = false; return }
            this.decor = false; this.came = null
            this.enter('cv')
            this.drag.zoom = this.drag.tz = 1
            this.camera(g.view.camera)                                  // the room's view at once: the glide into the monitor starts from it
        })
        this.busy = false
        if(!ok) { g.modes.lock(false); return false }
        this.useComputer()
        return true
    }

    // the CV page on a screen: the room's computer (Henry's monitor, or the PC in Oscar's room)
    useComputer()
    {
        const g = this.game, S = this.space || {}, f = S.screen ? { obj: S.screen.obj, w: S.screen.w, h: S.screen.h } : S.pc
        if(!f) return
        this.state = 'desk'; this.back.hidden = true; this.setHover(null); this.marks.classList.remove('on')
        g.desk.use({ screen: f.obj, w: f.w, h: f.h, backLabel: this.words.screenBack, back: () => { this.state = 'orbit'; g.cameraOverride = this.cam; this.back.hidden = false; this.marks.classList.add('on') } })
    }

    // arriving from a door's page (#from-<id>): no opening, you stand at that door, and a toast says so
    // ?go=<door id> (a "Visit the garage" link on the home page): stand at that door and go in through the white light
    visit()
    {
        const m = location.search.match(/[?&]go=([\w-]+)/), d = m && this.doors.find(x => x.id === m[1]); if(!d) return false
        const g = this.game, spot = d.front.clone().add(new THREE.Vector3(Math.sin(d.face), 0, Math.cos(d.face)).multiplyScalar(1.6)).setY(d.front.y + 1.2)
        g.walker.moveTo(spot, d.face + Math.PI)
        const f = g.view.focusPoint; f.trackedPosition.copy(spot); f.smoothedPosition.copy(spot); f.position && f.position.copy(spot)
        history.replaceState(null, '', location.pathname)
        const id = this.roomOf(d); if(id) this.ready(id).catch(() => {})
        const tryGo = (n = 0) => { if(this.state !== 'off' || this.busy) return; if(n > 40 || !(g.mode === 'foot')) return; if(g.portal && (g.portal.busy || g.portal.open)) return setTimeout(() => tryGo(n + 1), 150); this.go(d) }
        setTimeout(() => tryGo(), 700)
        return true
    }

    arrive()
    {
        if(this.visit()) return
        const m = location.hash.match(/^#from-([\w-]+)/), d = m && this.doors.find(x => x.id === m[1]); if(!d) return
        const g = this.game, spot = d.front.clone().add(new THREE.Vector3(Math.sin(d.face), 0, Math.cos(d.face)).multiplyScalar(1.6)).setY(d.front.y + 1.2)
        g.walker.moveTo(spot, d.face)
        const f = g.view.focusPoint; f.trackedPosition.copy(spot); f.smoothedPosition.copy(spot); f.position && f.position.copy(spot)
        const p = g.places && g.places.list.find(q => q.find && q.at && q.name === d.label); if(p && !p.found) g.places.discover(p)
        setTimeout(() => g.hud.toast(((g.site.world || {}).returned) || ''), 300)
        history.replaceState(null, '', location.pathname + location.search)
    }

    // ---------------------------------------------------------------- in and out
    // at full white: the room's camera and background take over
    enter(id = 'room')
    {
        const g = this.game, v = g.view
        const S = this.spaces[id]; if(!S) return
        if(this.space && this.space !== S) this.space.obj.visible = false
        this.space = S; this.things = this.decor ? S.things.filter(t => t.exit) : S.things; this.center.copy(S.center)
        S.obj.visible = true
        this.hover = null
        this.state = 'orbit'
        this.fov = v.camera.fov
        this.drag.x = this.drag.tx = 0; this.drag.y = this.drag.ty = 0; this.drag.tz = 1
        this.drag.zoom = 0.78                    // the room shows close in and settles back while the white fades (Portal.js)
        g.walker.setActive(false)
        g.modes.lock(true)
        g.cameraOverride = this.cam
        this.sunAt = S.obj.position
        this.bg = S.bg.map(c => c.clone())       // the dark void the rooms float on
        this.hud.classList.add('in-room')
        this.back.hidden = false
        this.setMarks(S); this.marks.classList.add('on')
        if(S.id === 'room') g.achievements && g.achievements.unlock('room')
    }

    close()
    {
        const g = this.game, P = g.portal
        if(this.state !== 'orbit' || this.busy || (P && P.busy)) return
        this.setHover(null)
        this.back.hidden = true
        if(this.space && this.space.id === 'cv' && P)
        {
            // the computer room: a white flash back to the hangar's computer, where you stood
            this.busy = true
            P.flash(async () => { this.leave(); g.walker.setActive(true); g.modes.lock(false) }).finally(() => { this.busy = false })
            return
        }
        if(!P || !P.target) { this.leave(); this.out(); return }
        this.busy = true
        Promise.resolve(P.exit({ outside: () => this.leave() })).catch(e => console.error('door', e)).finally(() => { this.busy = false; if(this.state !== 'off') { this.leave(); this.out() } })
    }

    // at full white on the way out: the island's camera and background again (Portal.js puts you at the door)
    leave()
    {
        const g = this.game, v = g.view
        this.state = 'off'
        if(g.cameraOverride === this.cam) g.cameraOverride = null
        g.chase && g.chase.reset()           // outside again: the chase starts behind you (or on the clear side of the door) at its own distance
        for(const c of [ v.camera, v.defaultCamera ]) { c.fov = this.fov || c.fov; c.updateProjectionMatrix() }
        this.sunAt = null; this.bg = null
        this.hud.classList.remove('in-room')
        this.back.hidden = true
        this.marks.classList.remove('on')
        this.stopMusic(true)
        this.closeVideo()
        if(this.picker) this.picker.hidden = true
        const S = this.space
        // nothing left glowing (the tick stops once you are out): back to the baked colours
        if(S) for(const t of S.things) { t.amount = 0; this.glow(t, 0) }
        if(S && S.sign) { S.sign.want = S.sign.k = 0; S.sign.set(0) }
        if(S && S.keys) { S.keys.press.fill(0); S.keys.update() }
        if(S) S.obj.visible = false
        this.space = null
    }

    // without Portal.js: straight out to the door you came in
    out()
    {
        const g = this.game, d = this.came || this.doors.find(x => x.room); if(!d) return
        g.walker.setActive(true)
        g.walker.moveTo(d.front.clone().add(new THREE.Vector3(Math.sin(d.face), 0, Math.cos(d.face)).multiplyScalar(1.2)).setY(d.front.y + 1.2), d.face)
        g.modes.lock(false)
    }

    // ---------------------------------------------------------------- pointer: drag to look, hover to brighten, click to dive
    setPointer()
    {
        this.ray = new THREE.Raycaster(); this.ndc = new THREE.Vector2()
        const cv = this.game.canvasElement
        cv.addEventListener('pointerdown', e =>
        {
            if(this.state !== 'orbit') return
            this.down = { x: e.clientX, y: e.clientY, tx: this.drag.tx, ty: this.drag.ty, t: performance.now(), moved: false }
        })
        cv.addEventListener('pointerenter', () => { this.overCanvas = true })
        cv.addEventListener('pointerleave', () => { this.overCanvas = false })
        addEventListener('pointermove', e =>
        {
            if(this.state !== 'orbit') return
            const d = this.down
            if(d)
            {
                const mx = e.clientX - d.x, my = e.clientY - d.y
                if(Math.hypot(mx, my) > 6) d.moved = true
                this.drag.tx = clamp(d.tx - mx / innerWidth * 1.4, - 0.5, 0.5)
                this.drag.ty = clamp(d.ty + my / innerHeight * 0.9, - 0.25, 0.4)
            }
            if(e.target !== cv) return                                   // over a marker or the HUD: they handle it
            this.pointer = e
            this.pick()
        })
        addEventListener('pointerup', e =>
        {
            const d = this.down; this.down = null
            if(!d || this.state !== 'orbit' || d.moved || performance.now() - d.t > 500 || e.target !== cv) return
            this.pointer = e; this.pick()
            if(this.hover) this.use(this.hover)
        })
        cv.addEventListener('wheel', e => { if(this.state === 'orbit') this.drag.tz = clamp(this.drag.tz * (1 + Math.sign(e.deltaY) * 0.08), 0.72, 1.15) }, { passive: true })
    }

    pick()
    {
        const S = this.space
        if(this.state !== 'orbit' || !this.pointer || !S) { this.setHover(null); return }
        const r = this.game.canvasElement.getBoundingClientRect()
        this.ndc.set((this.pointer.clientX - r.left) / r.width * 2 - 1, - (this.pointer.clientY - r.top) / r.height * 2 + 1)
        this.ray.setFromCamera(this.ndc, this.game.view.camera)
        const h = this.ray.intersectObject(S.obj, true).find(x => x.object.visible && !(x.object.material && x.object.material.transparent && x.object.material.depthWrite === false))
        // the nearest surface decides: a wall in front hides what is behind it
        const best = h ? this.things.find(t => t.meshes.some(m => m === h.object || m.getObjectById(h.object.id))) : null
        this.setHover(best || null)
    }

    setHover(t)
    {
        if(t === this.hover) return
        if(this.hover && this.hover.el) this.hover.el.classList.remove('hot')
        this.hover = t
        if(t && t.el) t.el.classList.add('hot')
        this.game.canvasElement.style.cursor = t ? 'pointer' : ''
        if(t) this.game.sound && this.game.sound.tick()
    }

    use(t)
    {
        const g = this.game, S = this.space || {}
        this.setHover(null)
        if(t.exit) { this.close(); return }
        if(t.id === 'computer' && (S.pc || S.screen)) { this.useComputer(); return }
        if(t.music === 'guitar') { this.guitar(t); return }
        if(S.id !== 'room' && !t.piano && !this.action(t)) return
        this.current = t
        this.from = this.orbitPose(); this.to = this.pose(t)
        this.state = 'dive'; this.t = 0; this.back.hidden = true; this.marks.classList.remove('on')
        g.sound && g.sound.whoosh()
    }

    // a thing's site: a project room's thing from its `page`, Oscar's room's from site.js → world.room.pages
    pageOf(t)
    {
        if(!t) return null
        if(t.def && t.def.page) return t.def.page
        return this.space && this.space.id === 'room' ? ((this.words.pages || {})[t.id] || null) : null
    }

    // a thing: 'page' (it has a site), else 'project' (its home.projects entry is there), else nothing to do
    action(t)
    {
        if(this.pageOf(t)) return 'page'
        const d = t && t.def; if(!d) return null
        return d.project && this.project(d.project) ? 'project' : null
    }

    project(title) { return ((this.game.site.home || {}).projects || []).find(p => p.title === title) || null }

    // a project room's project: its tag, its text, its chips, the CV items listed in `record`, and its link
    projectPanel(t)
    {
        const g = this.game, H = g.site.home || {}, d = t.def || {}, p = this.project(d.project); if(!p) return false
        const items = []
        if(p.tag) items.push({ sub: p.tag })
        items.push({ lead: '', text: p.text || '' })
        if(p.chips && p.chips.length) items.push({ sub: p.chips.join(' · ') })
        const all = (H.sections || []).flatMap(s => s.items || [])
        for(const lead of [].concat(d.record || []))
        {
            const it = all.find(i => i.lead === lead); if(!it) continue
            const h = it.href || '', rel = h && !/^(https?:|mailto:)/.test(h)
            // CV links are relative to the site root: one into the world itself is dropped, the rest climb out of world/
            items.push(rel ? { ...it, href: /^world\//.test(h) ? '' : '../' + h } : it)
        }
        if(p.href && !/^world\//.test(p.href))      // the island's own link would open the world inside itself
        {
            const out = /^https?:/.test(p.href)
            items.push({ lead: p.href.replace(/^https?:\/\//, '').replace(/\/$/, ''), href: out ? p.href : '../' + p.href })
        }
        g.hud.panel({ id: 'projects', title: p.title, plain: true, items }, (this.space && this.space.color) || '#f2c94c', this.words.panelBack)
        return true
    }

    // a page, in the portal's frame; the camera comes back out when it closes
    page(t)
    {
        const url = this.pageOf(t)
        this.back.hidden = true
        Promise.resolve(url ? this.openPage(url, (this.space && this.space.title) || (t.def || {}).label || t.text || '') : null)
            .catch(e => console.error('room page', e))
            .finally(() =>
            {
                if(this.state !== 'page') return
                this.state = 'back'; this.t = 0
                this.game.modes.lock(true)
                this.game.canvasElement.focus && this.game.canvasElement.focus()
            })
    }

    // the page in Portal.js's frame (white in, the page; Esc or its back button closes only the page, white out);
    // resolves once it has closed. The back button says room.back while you are in a room.
    openPage(url, title)
    {
        const P = this.game.portal
        if(P && P.page) return P.page(url, title, this.words.back)              // the door's target, or a stand-in when there is none
        window.open(url, '_blank', 'noopener')
        return Promise.resolve()
    }

    // the panel for a thing in Oscar's room (when it has no page), from site.js
    panel(t)
    {
        if(this.space && this.space.id !== 'room') return this.projectPanel(t)
        const g = this.game, S = g.site, H = S.home || {}, L = this.words.labels || {}, back = this.words.panelBack
        const project = p => ({ when: p.tag, lead: p.title + '.', text: p.text, href: p.href ? (/^https?:/.test(p.href) ? p.href : '../' + p.href) : '' })
        const show = (id, title, items, plain) => g.hud.panel({ id, title, plain, items }, '#f2c94c', back)
        if(t.id === 'board') { show('projects', L.board, (H.projects || []).map(project), true); return true }
        if(t.id === 'shelf')
        {
            const want = this.words.papers || [], all = (H.sections || []).flatMap(s => s.items || [])
            show('research', L.shelf, want.map(w => all.find(i => i.lead === w)).filter(Boolean)); return true
        }
        if(t.id === 'phone')
        {
            const C = S.contact || {}, items = []
            if(C.email) items.push({ lead: C.email, href: 'mailto:' + C.email })
            for(const l of C.links || []) if(l.href && !/^mailto:/.test(l.href)) items.push({ lead: l.label, href: l.href })
            show('contact', L.phone, items, true); return true
        }
        return false
    }

    // Hud.closePanel calls this while in the room: the camera comes back out
    panelClosed()
    {
        if(this.state !== 'panel') return
        this.state = 'back'; this.t = 0
        this.game.modes.lock(true)
        this.game.sound && this.game.sound.pop(false)
    }

    // ---------------------------------------------------------------- camera
    // from the orbit's centre toward the camera: the play camera's corner (+x, +z), nudged by the drag
    orbitDir(dx, dy, out = new THREE.Vector3())
    {
        const th = Math.PI / 4 + dx, ph = 0.46 + dy
        return out.set(Math.sin(th) * Math.cos(ph), Math.sin(ph), Math.cos(th) * Math.cos(ph))
    }

    // out: a pose to fill (the camera passes its scratch every frame); a new one otherwise
    orbitPose(out = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() })
    {
        const g = this.game, asp = g.viewport.width / g.viewport.height, tan = Math.tan(FOV * Math.PI / 360), D = this.drag
        const V = (this.space && this.space.view) || ROOM_VIEW
        const dist = Math.max(V.dist, V.half / (tan * asp)) * D.zoom
        out.pos.copy(this.center).add(this.orbitDir(D.x, D.y, DIR).multiplyScalar(dist))
        out.quat.setFromRotationMatrix(M4.lookAt(out.pos, this.center, Y))
        return out
    }

    pose(t)
    {
        const g = this.game, asp = g.viewport.width / g.viewport.height, tan = Math.tan(FOV * Math.PI / 360)
        const c = t.box.getCenter(new THREE.Vector3()), n = new THREE.Vector3(...t.normal).normalize()
        // wide screens: the panel docks right (world.css) and the thing sits in the middle of the left half;
        // narrow ones: the panel is centred and the thing sits in the top third, above it
        const wide = innerWidth >= 900
        const dist = (wide ? Math.max(t.fit, t.fit * 1.2 / (asp * 0.5)) : Math.max(t.fit, t.fit * 1.2 / asp)) / (2 * tan) * 1.15
        const pos = c.clone().addScaledVector(n, dist), aim = c.clone()
        if(wide) aim.addScaledVector(new THREE.Vector3().subVectors(c, pos).normalize().cross(new THREE.Vector3(0, 1, 0)).normalize(), dist * tan * asp * 0.48)
        else aim.y -= dist * tan * 0.62
        return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, aim, new THREE.Vector3(0, 1, 0))) }
    }

    camera(cam)
    {
        if(this.state === 'dive' || this.state === 'back')
        {
            const k = ease(Math.min(1, this.t)), a = this.state === 'dive' ? this.from : this.to, b = this.state === 'dive' ? this.to : this.orbitPose(ORBIT)
            cam.position.copy(a.pos).lerp(b.pos, k); cam.quaternion.copy(a.quat).slerp(b.quat, k)
        }
        else
        {
            const p = this.state === 'panel' || this.state === 'page' ? this.to : this.orbitPose(ORBIT)
            cam.position.copy(p.pos); cam.quaternion.copy(p.quat)
        }
        const v = this.game.view
        for(const c of [ v.camera, v.defaultCamera ]) if(Math.abs(c.fov - FOV) > 0.01) { c.fov = FOV; c.updateProjectionMatrix() }
    }

    // ---------------------------------------------------------------- tick
    // the places out on the island: only when you are near one
    updatePlaces(time)
    {
        if(!this.anim.length || this.state !== 'off') return
        const me = this.game.modes ? this.game.modes.activePosition() : null
        for(const a of this.anim)
        {
            if(me && Math.hypot(a.home.position.x - me.x, a.home.position.z - me.z) > 140) continue
            const o = a.obj
            if(a.kind === 'dish') o.quaternion.copy(SPIN.setFromAxisAngle(Y, Math.sin(time * 0.12) * 0.7)).multiply(a.q)
            else if(a.kind === 'prop') o.rotation.y = a.y + time * 9 * a.k
            else if(a.kind === 'sock') o.rotation.y = a.y + Math.sin(time * 0.7) * 0.3 + Math.sin(time * 2.3) * 0.06
            else if(a.kind === 'beacon') o.material.color.copy(a.col).multiplyScalar(time % 1.6 < 0.18 ? 2.2 : 0.25)
        }
    }

    // Oscar's room, his small touches: the day and night bakes follow the island's clock, the chair sways, the steam
    // rises, the speaker's lights run (faster with the tune), the Loupedeck's keys flicker
    updateMine(S, dt, time)
    {
        const K = S.mine, g = this.game, C = g.dayCycles
        const pr = C ? C.progress : 0.75
        const night = K.uniforms.night.value = smooth(0.55, 0.68, pr) * (1 - smooth(0.86, 0.97, pr))
        // the view from the window is a daylight render: darker at night
        if(S.window) S.window.material.color.setScalar(1 - night * 0.6)
        if(K.chair) K.chair.rotation.y = Math.sin(time * 0.5) * 0.5
        K.steam.userData.time.value = time
        const speed = this.player ? 6 : 2
        K.leds.forEach((o, i) => { o.material.opacity = Math.sin(time * speed - i * 0.5) * 0.5 + 0.5 })
        if(time > (this.keysAt || 0))
        {
            this.keysAt = time + 0.8 + Math.random() * 0.8
            for(const o of K.keys) { o.userData.to = Math.random() < 0.5 ? 1 : 0; o.material.color.set(KEY_COLORS[Math.floor(Math.random() * KEY_COLORS.length)]) }
        }
        for(const o of K.keys) o.material.opacity += ((o.userData.to || 0) - o.material.opacity) * Math.min(1, dt * 4)
    }

    // a thing brightened by k (0: its baked look)
    glow(t, k)
    {
        for(const G of t.glow)
        {
            if(G.u) G.u.value = k
            else if(G.base) G.m.color.setRGB(G.base.r * (1 + k * 0.55), G.base.g * (1 + k * 0.5), G.base.b * (1 + k * 0.4))
        }
    }

    update()
    {
        const g = this.game, dt = g.ticker.delta, time = g.ticker.elapsed
        this.updatePlaces(time)
        if(this.state === 'off') return
        // something took the camera while the room is open (not the computer): it is the room's again
        if(this.state !== 'desk' && this.state !== 'page' && !this.busy && g.cameraOverride !== this.cam) g.cameraOverride = this.cam
        const S = this.space || {}
        if(S.mine) this.updateMine(S, dt, time)
        if(S.kit) S.kit.steam.userData.time.value = time
        this.updateMusic(dt, time)
        const D = this.drag, k = Math.min(1, dt * 6)
        D.x += (D.tx - D.x) * k; D.y += (D.ty - D.y) * k; D.zoom += (D.tz - D.zoom) * k
        if(this.state === 'dive' || this.state === 'back')
        {
            this.t += dt / 1.1
            if(this.t >= 1)
            {
                if(this.state === 'dive')
                {
                    const t = this.current
                    if(t.piano) { this.state = 'panel'; this.showPicker() }
                    else if(S.id === 'room' && t.id === 'phone' && this.game.mailbox) { this.state = 'back'; this.t = 0; this.game.mailbox.open() }
                    else if(this.action(t) === 'page') { this.state = 'page'; this.page(t) }
                    else { this.state = 'panel'; if(this.panel(t) === false) { this.state = 'back'; this.t = 0 } }
                }
                else { this.state = 'orbit'; this.back.hidden = false; this.marks.classList.add('on'); this.pick() }
            }
        }
        // under the pointer (or the tune playing): the thing brightens, softly pulsing
        for(const t of this.things)
        {
            const want = t === this.hover ? 1 : 0
            if(t.amount === want && !want) continue
            t.amount += (want - t.amount) * Math.min(1, dt * 10)
            if(Math.abs(t.amount - want) < 0.005) t.amount = want
            this.glow(t, t.amount * (0.75 + Math.sin(time * 5) * 0.25))
        }
        // the markers over their things, on screen
        if(this.state === 'orbit')
        {
            const v = this._tv = this._tv || new THREE.Vector3(), cam = this.game.view.camera, W = innerWidth, H = innerHeight
            for(const t of this.things)
            {
                if(!t.el) continue
                if(t.mark) v.copy(t.mark).setY(t.mark.y + (t.lift || 0.12)).project(cam)
                else v.set((t.box.min.x + t.box.max.x) / 2, t.box.max.y + (t.lift || 0.12), (t.box.min.z + t.box.max.z) / 2).project(cam)
                const x = clamp((v.x + 1) / 2 * W, 24, W - 24), y = clamp((1 - v.y) / 2 * H, 24, H - 24)
                t.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
            }
        }
    }
}
