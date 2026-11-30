/* Room.js — the doors out on the island and the room under it. After the 3D-room portfolios and husam.world's doors
   (ideas, not code; the sign's structure was measured from his page): walk up to a door and a sign slides up with
   "Go in" (E or Enter); Portal.js takes you through it (the camera behind your head, the door swings, white light
   fills the screen, and the place behind it fades in).
   - every entry of site.js → world.doors is a real building in its district (Stage.HIDDEN_SPOTS), found by going near:
     the cabin (no href) leads into the room; each project has a building of its own (bake_places.py: the RF lab,
     the drone garage, mission control and the studio, Falcon Bullets, the matcher and the CS-37 ready room); the
     hangar's page is the side door on the hangar's back wall
   - the room, our Blender scene far under the island: a fixed orbit camera you can nudge with a drag or the wheel;
     the things you can use glow under the pointer and a click dives the camera into them: the computer (the CV,
     through Desk.js), the board (projects), the shelf (papers), the laptop (what I build), the trophy (honours), the
     model jet (the flight work), the poster (this island), the phone (contact); the radio plays; the clock keeps
     your time. Esc or Back goes out again, through the same door.
   - the four project doors (site.js → world.doors, `interior`) lead into rooms of their own: the lab, the garage,
     mission control and the studio (interior-<id>.glb), each straight under the cabin's room and shown like it (baked
     light drawn unlit, a fixed orbit camera around its `Focus`). Their `Thing_<key>` nodes are the things you can use:
     a click dives in and opens the project (site.js → world.interiors[id].things[key].project, from home.projects)
     or a page in the portal's frame (`page`); the `Exit` door, Esc or Back goes out the door you came in.
   Words: site.js → world.room, world.doors and world.interiors. */
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../engine/Game.js'
import { label } from './Stations.js'
import { HIDDEN_SPOTS } from './Stage.js'
import { furnish, dispose } from './HouseInteriors.js'

const ROOM = new THREE.Vector3(- 91.5, - 400, - 107)                // far under the island: never in view from it
const FOV = 30
const ROOM_VIEW = { dist: 7.5, half: 3.9 }                          // the room (4.8 x 4.2 m): nearest orbit distance, half the width to fit
const ROOM_BG = [ '#161314', '#0c0b0b' ]                            // the dark void the measured rooms float on
// the rooms behind the project doors (interior-<id>.glb, about 8 x 6 m), in this order, each STEP m under the one
// before it: the orbit cameras never look above the horizon nor steeper than about 64° down, so none shows another
const INTERIORS = [ 'lab', 'garage', 'mission', 'studio', 'bullets', 'matcher', 'cs37', 'hangar' ]
const STEP = 80
const HOUSE_KEEP = 6                                                  // houses kept built (hidden) after you leave
const CABIN = { x: HIDDEN_SPOTS.cabin[0], z: HIDDEN_SPOTS.cabin[1], yaw: HIDDEN_SPOTS.cabin[2], scale: 1.4 }   // on the town's corner
const HANGAR_DOOR = HIDDEN_SPOTS.hangarDoor || [ - 18, - 89.4, 0 ]  // the hangar page's side door, on the hangar's back wall
const DOORWAY = { scale: 1.05, yaw: Math.PI / 4 }
const YAW = Math.PI / 4                                             // every door faces the play camera's corner
const NEAR = 3.2                                                    // m from a door's front: the sign shows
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
// what you can use in the room: its nodes, the way the camera looks at it, and how much of it fills the view (m)
const THINGS = [
    { id: 'computer', nodes: [ 'Computer', 'Screen' ] },
    { id: 'board', nodes: [ 'Board', 'BoardFace' ], normal: [ 0, 0.12, 1 ], fit: 1.35 },
    { id: 'shelf', nodes: [ 'Shelf' ], normal: [ 1, 0.15, 0.3 ], fit: 2.3 },
    { id: 'laptop', nodes: [ 'Laptop' ], normal: [ 0.25, 0.6, 1 ], fit: 0.6 },
    { id: 'trophy', nodes: [ 'Trophy' ], normal: [ 1, 0.2, 0.3 ], fit: 0.45 },
    { id: 'jet', nodes: [ 'ModelJet' ], normal: [ 1, 0.3, 0.35 ], fit: 0.55 },
    { id: 'poster', nodes: [ 'Poster' ], normal: [ 0.05, 0.05, 1 ], fit: 0.62 },
    { id: 'radio', nodes: [ 'Radio' ] },
    { id: 'phone', nodes: [ 'Phone' ], normal: [ 0.75, 0.8, 0.55 ], fit: 0.85 },
]
// parts of the baked room that become things of their own: their triangles move out of the merged mesh into a new
// one (the look is unchanged). Boxes in the room's metres (glTF axes); `centre`: a triangle goes by its middle,
// otherwise all three corners must be inside. Measured on room.glb (the triangle counts are in the comments).
const CARVE = [
    { id: 'Laptop', from: 'Room', box: [ 0.25, 0.68, 0.7705, 1.02, - 1.88, - 1.48 ] },                // 1185
    { id: 'Radio', from: 'Room', box: [ - 1.64, - 1.26, 0.5005, 0.69, - 2.05, - 1.85 ] },             // 504
    { id: 'Print', from: 'Room', box: [ - 0.29, 0.05, 1.31, 1.79, - 2.0797, - 2.0695 ], centre: true },  // 388: the sunset print, its sun and hill
    { id: 'Hands', from: 'Room', box: [ - 0.24, 0, 2.08, 2.32, - 2.0558, - 2.0515 ], centre: true },     // 20: the clock's painted hands
    { id: 'Trophy', from: 'Shelf', box: [ - 2.31, - 2.16, 0.516, 0.745, - 1.64, - 1.47 ] },           // 334
    { id: 'ModelJet', from: 'Shelf', box: [ - 2.382, - 2.07, 1.099, 1.25, - 0.93, - 0.6305 ] },        // the model jet on its stand
]
const CLOCK = new THREE.Vector3(- 0.12, 2.2, - 2.0535)              // the clock's face, just in front of it
const POSTER = { at: [ - 0.12, 1.55, - 2.078 ], size: [ 0.32, 0.46 ], src: '../assets/world-hero.webp', crop: [ 0.566, 0.348 ] }
// the studio's big screen (interior-studio.glb's Face_screen, UVs 0..1): the island's render, the crop it was baked with
const SCREEN = { node: 'Face_screen', src: POSTER.src, repeat: [ 0.5, 0.5625 ], offset: [ 0.47, 0.1875 ] }
// the radio's tune: a slow pentatonic phrase (Hz, beats)
const TUNE = [ [ 392, 1 ], [ 440, 1 ], [ 523, 2 ], [ 440, 1 ], [ 392, 1 ], [ 330, 2 ], [ 294, 1 ], [ 330, 1 ], [ 392, 2 ], [ 330, 1 ], [ 294, 1 ], [ 262, 2 ] ]
const BEAT = 0.34

const Y = new THREE.Vector3(0, 1, 0), SPIN = new THREE.Quaternion()   // scratch for the places' animations, reused every frame
const M4 = new THREE.Matrix4(), DIR = new THREE.Vector3(), ORBIT = { pos: new THREE.Vector3(), quat: new THREE.Quaternion() }   // scratch for the room's camera, every frame
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(- 2 * t + 2, 3) / 2
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export class Room
{
    constructor()
    {
        const g = this.game = Game.getInstance(), W = g.site.world || {}
        this.words = W.room || {}
        this.state = 'off'                  // off | orbit | dive | panel | page | back | desk
        this.doors = []
        this.things = []                    // the things of the room you are in (the cabin's until you go in)
        this.spaces = {}                    // room (the cabin's) and the interiors, by id
        this.space = null                   // the one you are in
        this.anim = []                      // the places' small animations
        this.drag = { x: 0, y: 0, tx: 0, ty: 0, zoom: 1, tz: 1 }
        this.center = ROOM.clone().add(new THREE.Vector3(0, 1.05, 0))
        this.sunDir = new THREE.Vector3(0.45, 0.88, - 0.1).normalize()  // Look.js: the room's one daylight (chosen in the pane: lights both walls and the floor)
        this.cam = cam => this.camera(cam)
        this.setDoors(W.doors || [])
        this.setRoom()
        INTERIORS.forEach((id, i) => this.setInterior(id, i, W))
        this.setHouseDoors(W.houses)
        this.setUi()
        this.setPointer()
        g.ticker.events.on('tick', () => this.update(), 998)
        this.houseLru = []                  // built houses, newest last: kept hidden, the oldest beyond HOUSE_KEEP is disposed
        if(g.reveal && g.reveal.then) g.reveal.then(() => this.warm())
    }

    // ---------------------------------------------------------------- warm-up: compile every room's shaders in idle time
    // (a room's materials compile the first time it renders: a hitch of 50 to 180 ms per frame on the way in),
    // and build the houses nearest the player ahead of time
    warm()
    {
        const g = this.game, r = g.rendering && g.rendering.renderer
        if(!r || !r.compileAsync) return
        const queue = [ ...INTERIORS.map(id => this.spaces[id]), this.spaces.room ].filter(Boolean)
        const idle = f => window.requestIdleCallback ? requestIdleCallback(f, { timeout: 2500 }) : setTimeout(f, 400)
        const busy = () => this.state !== 'off' || this.busy || g.mode === 'fly' || g.mode === 'glide' || g.mode === 'drive' || (g.portal && (g.portal.busy || g.portal.open))
        const compile = async S =>
        {
            const was = S.obj.visible; S.obj.visible = true
            try { await r.compileAsync(S.obj, g.view.camera, g.scene) } catch(e) {}
            if(!(this.space === S && this.state !== 'off')) S.obj.visible = was
        }
        const step = async () =>
        {
            if(busy()) return idle(() => setTimeout(step, 600))
            const S = queue.shift()
            if(S) { await compile(S); return idle(() => setTimeout(step, 250)) }
            const p = g.walker.position                                  // then the three houses nearest to you
            const near = this.doors.filter(d => d.houseIndex !== undefined && !this.spaces[d.interior]).sort((a, b) => a.front.distanceToSquared(p) - b.front.distanceToSquared(p)).slice(0, 3)
            for(const d of near)
            {
                if(busy()) break
                this.buildHouse(d.interior, d)
                const H = this.spaces[d.interior]; H.obj.visible = false
                await compile(H); H.obj.visible = false
                await new Promise(res => idle(res))
            }
        }
        idle(() => setTimeout(step, 500))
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
        // the ring houses, the old runway hangar (its door faces the runway, -z) and the five people's houses
        const S = g.stage, n = S.ringCount, k = S.hangarIndex
        const list = [ ...S.houses.slice(0, n).map((h, i) => [ h, i, false ]), [ S.houses[k], k, true ], ...S.houses.slice(k + 1, k + 6).map((h, i) => [ h, k + 1 + i, false ]) ]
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
            c.material = new THREE.MeshBasicMaterial({ color: col, toneMapped: false }); c.userData.keepMaterial = true; c.castShadow = false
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

    // ---------------------------------------------------------------- the room
    setRoom()
    {
        const g = this.game, src = g.stage.models.room; if(!src) return
        const room = this.room = src.scene.clone(true)
        room.position.copy(ROOM)
        // the light is baked into the vertex colours (bake_models.py): unlit, no shadows, no fog, no tone mapping
        room.traverse(c =>
        {
            if(!c.isMesh) return
            c.material = new THREE.MeshBasicMaterial({ vertexColors: !!c.geometry.attributes.color, toneMapped: false }); c.material.fog = false
            c.userData.keepMaterial = true; c.castShadow = c.receiveShadow = false
        })
        g.scene.add(room)
        room.updateMatrixWorld(true)
        const carved = {}
        for(const C of CARVE) { const s = room.getObjectByName(C.from); const m = s && this.carve(s, C); if(m) carved[C.id] = m }
        this.setClock(room, carved.Hands)
        this.setPoster(room, carved.Print)
        this.radio = { obj: carved.Radio, on: false, next: 0, step: 0, pulse: 0 }
        room.updateMatrixWorld(true)

        // the computer's screen shows the same drawing of the résumé as the desk's; the live page is laid on it on use
        this.screen = room.getObjectByName('Screen')
        if(this.screen)
        {
            const pic = g.desk.picture(); pic.flipY = false
            this.screen.material = new THREE.MeshBasicMaterial({ map: pic }); this.screen.userData.keepMaterial = true; this.screen.castShadow = false
        }
        const face = room.getObjectByName('BoardFace')
        if(face) { const t = this.board(); t.flipY = false; face.material = new THREE.MeshBasicMaterial({ map: t, vertexColors: !!face.geometry.attributes.color, toneMapped: false }); face.material.fog = false; face.castShadow = false }
        this.chair = room.getObjectByName('Chair'); this.chairYaw = this.chair ? this.chair.rotation.y : 0
        this.setSteam(room.getObjectByName('Steam'))

        const L = this.words.labels || {}
        for(const T of THINGS)
        {
            const meshes = T.nodes.map(n => room.getObjectByName(n)).filter(Boolean)
            if(!meshes.length) continue
            const box = new THREE.Box3(); meshes.forEach(m => box.expandByObject(m))
            this.things.push({ ...T, meshes, box, tag: null, text: L[T.id] || '', tint: '#f2c94c', lift: 0.28, glow: [], amount: 0 })
        }
        this.spaces.room = { id: 'room', cabin: true, obj: room, center: this.center.clone(), things: this.things, view: ROOM_VIEW, bg: ROOM_BG.map(c => new THREE.Color(c)), anim: [] }
    }

    // ---------------------------------------------------------------- the rooms behind the project doors
    // interior-<id>.glb, built in metres around its origin (floor top at 0, open toward +z and +x like the room):
    // 'Thing_<key>' for each thing you can use, 'Exit' (the way out), 'Focus' (the orbit's centre, about 1 m up)
    setInterior(id, i, W)
    {
        const g = this.game, src = g.stage.models['interior-' + id]; if(!src) return
        const I = (W.interiors || {})[id] || {}, T = I.things || {}, L = this.words.labels || {}
        const door = (W.doors || []).find(d => d.interior === id) || (W.doors || []).find(d => d.id === id) || {}
        const color = door.color || '#f2c94c'
        const obj = src.scene.clone(true)
        obj.name = 'interior-' + id
        obj.position.copy(ROOM).add(new THREE.Vector3(0, - STEP * (i + 1), 0))
        // the light is baked into the vertex colours, as in the room: unlit, no shadows, no fog, no tone mapping
        obj.traverse(c => { if(c.isMesh) this.unlit(c) })
        const face = obj.getObjectByName(SCREEN.node)
        if(face && face.isMesh && face.geometry.attributes.uv)
        {
            const tex = new THREE.TextureLoader().load(SCREEN.src); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false
            tex.repeat.set(...SCREEN.repeat); tex.offset.set(...SCREEN.offset)
            face.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }); face.material.fog = false
        }
        obj.visible = false                                               // only while you are in it
        g.scene.add(obj)
        obj.updateMatrixWorld(true)
        const keep = new Set()                                            // nodes the room still needs by name: things, the way out, what moves
        const hold = n => n && n.traverse(c => keep.add(c))
        for(const key of Object.keys(T)) hold(obj.getObjectByName('Thing_' + key))
        hold(obj.getObjectByName('Exit')); hold(obj.getObjectByName('Focus')); hold(face)

        const all = new THREE.Box3().setFromObject(obj), size = all.getSize(new THREE.Vector3())
        const focus = obj.getObjectByName('Focus')
        const center = focus ? focus.getWorldPosition(new THREE.Vector3()) : all.getCenter(new THREE.Vector3()).setY(obj.position.y + 1)
        const s = Math.max(1, (size.x + size.z) / 9)                       // the room is 4.8 + 4.2 m across
        const tint = new THREE.Color(color)
        const S = this.spaces[id] = {
            id, obj, center, title: I.title || door.name || '', color, things: [], anim: [],
            view: { dist: ROOM_VIEW.dist * s, half: ROOM_VIEW.half * s },
            bg: [ new THREE.Color(ROOM_BG[0]).lerp(tint, 0.035),new THREE.Color(ROOM_BG[1]) ],
        }
        const eye = this.orbitDir(0, 0).multiplyScalar(S.view.dist).add(center)   // where the camera starts
        const add = (thing, node, text) =>
        {
            const box = new THREE.Box3().setFromObject(node); if(box.isEmpty()) return
            S.things.push({ ...thing, meshes: [ node ], box, tag: null, text: text || '', tint: color, lift: 0.28 * s, glow: [], amount: 0, ...this.facing(node, box, eye) })
        }
        for(const key of Object.keys(T))
        {
            const node = obj.getObjectByName('Thing_' + key), def = T[key] || {}
            if(node) add({ id: key, def }, node, def.label)
        }
        const exit = obj.getObjectByName('Exit')
        if(exit) add({ id: 'exit', exit: true }, exit, I.exit || L.exit)
        // what moves: props spin, anything named Spin* turns slowly, Blink* blinks
        obj.traverse(c =>
        {
            const n = c.name || ''
            if(/^Prop/.test(n)) S.anim.push({ obj: c, kind: 'prop', y: c.rotation.y, k: S.anim.length % 2 ? 1 : - 1 })
            else if(/^Spin/.test(n)) S.anim.push({ obj: c, kind: 'spin', y: c.rotation.y })
            else if(/^Blink/.test(n) && c.isMesh && c.material && c.material.color) S.anim.push({ obj: c, kind: 'blink', col: c.material.color.clone() })
        })
        for(const a of S.anim) hold(a.obj)
        this.merge(obj, keep)
    }

    // an interior's mesh drawn like the room: its baked vertex colours (or its colour, texture or glow) unlit
    // static meshes of one look (same vertex colours, map, colour, opacity, side) become one mesh: far fewer draw calls
    merge(obj, keep)
    {
        obj.updateMatrixWorld(true)
        const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert(), groups = new Map()
        obj.traverse(c =>
        {
            const m = c.material
            if(!c.isMesh || c.isSkinnedMesh || c.isInstancedMesh || keep.has(c) || !c.visible || !m || Array.isArray(m) || !m.isMeshBasicMaterial || !c.geometry.attributes.position) return
            for(let p = c.parent; p; p = p.parent) if(!p.visible || /Glow|Glass|Screen|Blink|Spin|Prop|Thing_|Exit/.test(p.name)) return
            if(/Glow|Glass|Screen|Blink|Spin|Prop|Thing_|Exit/.test(c.name)) return
            const key = [ !!c.geometry.attributes.color, !!c.geometry.attributes.uv, m.map ? m.map.uuid : 0, m.color.getHex(), m.transparent, m.opacity, m.side, c.renderOrder ].join('|')
            if(!groups.has(key)) groups.set(key, [])
            groups.get(key).push(c)
        })
        for(const list of groups.values())
        {
            if(list.length < 2) continue
            const names = Object.keys(list[0].geometry.attributes).filter(n => list.every(m => m.geometry.attributes[n]))
            const geos = list.map(m =>
            {
                const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
                for(const n of Object.keys(g.attributes)) if(!names.includes(n)) g.deleteAttribute(n)
                g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld))
                return g
            })
            const merged = mergeGeometries(geos); geos.forEach(g => g.dispose())
            if(!merged) continue
            const mesh = new THREE.Mesh(merged, list[0].material)
            mesh.renderOrder = list[0].renderOrder; mesh.frustumCulled = false
            for(const m of list) { m.removeFromParent(); m.geometry.dispose() }
            obj.add(mesh)
        }
        obj.updateMatrixWorld(true)
    }

    unlit(c)
    {
        const one = o =>
        {
            o = o || {}
            const vc = !!c.geometry.attributes.color, glow = /Glow/.test(c.name) || /Glow/.test((c.parent && c.parent.name) || '')
            const m = new THREE.MeshBasicMaterial({ vertexColors: vc, map: o.map || null, toneMapped: false, transparent: !!o.transparent, opacity: o.opacity === undefined ? 1 : o.opacity, side: o.side === undefined ? THREE.FrontSide : o.side })
            if(!vc && o.color) m.color.copy(o.color)
            const e = o.emissive, lit = e && e.r + e.g + e.b > 0.01
            if(lit && !o.map) m.color.copy(e).multiplyScalar(Math.max(1, o.emissiveIntensity || 1))
            if(glow || lit) m.color.multiplyScalar(/Glass/.test(c.name) ? 0.9 : 1.5)           // bright enough for the bloom
            m.fog = false
            return m
        }
        c.material = Array.isArray(c.material) ? c.material.map(one) : one(c.material)
        c.userData.keepMaterial = true; c.castShadow = c.receiveShadow = false
    }

    // how the camera dives at a thing: straight at the face of something flat on a wall, from above the camera's side
    // for anything else. glTF extras (Blender custom properties) `normal` [x, y, z] and `fit` (m) override it.
    facing(node, box, eye)
    {
        const u = node.userData || {}, c = box.getCenter(new THREE.Vector3()), d = box.getSize(new THREE.Vector3())
        const to = eye.clone().sub(c)
        let normal, fit
        if(d.z < d.x * 0.35) { normal = [ 0, 0.12, Math.sign(to.z) || 1 ]; fit = Math.max(d.x, d.y) * 1.05 }
        else if(d.x < d.z * 0.35) { normal = [ Math.sign(to.x) || 1, 0.12, 0 ]; fit = Math.max(d.z, d.y) * 1.05 }
        else { to.y = 0; to.normalize(); normal = [ to.x, 0.6, to.z ]; fit = Math.max(d.x, d.y, d.z) * 0.9 }
        if(Array.isArray(u.normal) && u.normal.length === 3) normal = u.normal.map(Number)
        if(Number(u.fit) > 0) fit = Number(u.fit)
        return { normal, fit: Math.max(0.3, fit) }
    }

    // move the triangles of `src` inside C.box (room metres) into a mesh of their own, named C.id, with its origin at
    // the bottom middle of what moved (so it can bob or turn)
    carve(src, C)
    {
        const geo = src.geometry, P = geo.attributes.position, I = geo.index && geo.index.array; if(!I) return null
        src.updateMatrix()
        const [ x0, x1, y0, y1, z0, z1 ] = C.box, v = new THREE.Vector3(), n = P.count
        const wp = new Float32Array(n * 3), inside = (x, y, z) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && z >= z0 && z <= z1, hit = new Uint8Array(n)
        for(let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(src.matrix); wp[i * 3] = v.x; wp[i * 3 + 1] = v.y; wp[i * 3 + 2] = v.z; hit[i] = inside(v.x, v.y, v.z) }
        const keep = [], take = []
        for(let t = 0; t < I.length; t += 3)
        {
            const a = I[t], b = I[t + 1], c = I[t + 2]
            const yes = C.centre ? inside((wp[a * 3] + wp[b * 3] + wp[c * 3]) / 3, (wp[a * 3 + 1] + wp[b * 3 + 1] + wp[c * 3 + 1]) / 3, (wp[a * 3 + 2] + wp[b * 3 + 2] + wp[c * 3 + 2]) / 3) : hit[a] && hit[b] && hit[c]
            if(yes) take.push(a, b, c); else keep.push(a, b, c)
        }
        if(!take.length) return null
        geo.setIndex(keep); geo.computeBoundingBox(); geo.computeBoundingSphere()
        const map = new Map(), pos = [], col = [], idx = [], A = geo.attributes.color, box = new THREE.Box3()
        for(const i of take)
        {
            let j = map.get(i)
            if(j === undefined)
            {
                j = map.size; map.set(i, j)
                pos.push(wp[i * 3], wp[i * 3 + 1], wp[i * 3 + 2]); box.expandByPoint(v.set(wp[i * 3], wp[i * 3 + 1], wp[i * 3 + 2]))
                if(A) for(let k = 0; k < A.itemSize; k++) col.push(A.getComponent(i, k))
            }
            idx.push(j)
        }
        const pivot = new THREE.Vector3((box.min.x + box.max.x) / 2, box.min.y, (box.min.z + box.max.z) / 2)
        for(let k = 0; k < pos.length; k += 3) { pos[k] -= pivot.x; pos[k + 1] -= pivot.y; pos[k + 2] -= pivot.z }
        const g2 = new THREE.BufferGeometry()
        g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        if(A) g2.setAttribute('color', new THREE.Float32BufferAttribute(col, A.itemSize))
        g2.setIndex(idx)
        const m = new THREE.Mesh(g2, src.material.clone())
        m.name = C.id; m.position.copy(pivot); m.userData.keepMaterial = true; m.castShadow = m.receiveShadow = false
        src.parent.add(m)
        return m
    }

    // the clock keeps the visitor's own time: the painted hands go, two hands of our own turn
    setClock(room, painted)
    {
        let color = new THREE.Color(0.012, 0.012, 0.016)
        if(painted)
        {
            const c = painted.geometry.attributes.color
            if(c) { let r = 0, g = 0, b = 0; for(let i = 0; i < c.count; i++) { r += c.getX(i); g += c.getY(i); b += c.getZ(i) } color = new THREE.Color(r / c.count, g / c.count, b / c.count) }
            painted.removeFromParent(); painted.geometry.dispose()
        }
        const mat = new THREE.MeshBasicMaterial({ color, toneMapped: false }); mat.fog = false
        const hand = (w, len, z) => { const geo = new THREE.BoxGeometry(w, len, 0.003); geo.translate(0, len / 2 - 0.012, 0); const m = new THREE.Mesh(geo, mat); m.position.copy(CLOCK); m.position.z += z; m.userData.keepMaterial = true; room.add(m); return m }
        this.clock = { hour: hand(0.012, 0.07, 0), minute: hand(0.008, 0.098, 0.0016), shown: - 1 }
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.004, 12), mat); cap.rotation.x = Math.PI / 2; cap.position.copy(CLOCK); cap.position.z += 0.003; cap.userData.keepMaterial = true; room.add(cap)
    }

    // the poster: a render of this island (assets/world-hero.webp, the opening disc) where the sunset print was
    setPoster(room, print)
    {
        if(print) { print.removeFromParent(); print.geometry.dispose() }
        const tex = new THREE.TextureLoader().load(POSTER.src); tex.colorSpace = THREE.SRGBColorSpace
        tex.repeat.set(POSTER.crop[1], 1); tex.offset.set(POSTER.crop[0], 0)
        const mat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(0.62, 0.58, 0.62), toneMapped: false }); mat.fog = false
        const m = new THREE.Mesh(new THREE.PlaneGeometry(...POSTER.size), mat)
        m.name = 'Poster'; m.position.set(...POSTER.at); m.userData.keepMaterial = true
        room.add(m)
    }

    // steam over the mug: a few soft puffs rising and fading in turn
    setSteam(at)
    {
        if(!at) return
        const mat = () => { const m = new THREE.SpriteMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }); m.fog = false; return m }
        this.steam = []
        for(let i = 0; i < 5; i++)
        {
            const s = new THREE.Sprite(mat()); s.userData.keepMaterial = true; s.userData.noReveal = true
            s.position.copy(at.getWorldPosition(new THREE.Vector3()))
            this.game.scene.add(s)
            this.steam.push({ s, base: s.position.clone(), phase: i / 5 })
        }
    }

    // the corkboard: one card per project from site.js → home.projects, pinned in a grid
    board()
    {
        const P = ((this.game.site.home || {}).projects || []).slice(0, 9), c = document.createElement('canvas'), W = 1536, H = 1024
        c.width = W; c.height = H
        const x = c.getContext('2d')
        x.fillStyle = '#c49a6c'; x.fillRect(0, 0, W, H)
        for(let i = 0; i < 2600; i++) { x.fillStyle = i % 3 ? 'rgba(90,55,25,.18)' : 'rgba(255,235,200,.16)'; const r = 1 + (i * 7 % 4); x.fillRect((i * 997) % W, (i * 389 + i * i) % H, r, r) }
        const paper = [ '#f6f1e4', '#fbe7a1', '#d9ecf2', '#f6f1e4', '#e4f1dc', '#f9dcd2', '#f6f1e4', '#fbe7a1', '#d9ecf2' ]
        const pins = [ '#c8443b', '#3d5a73', '#f2c94c', '#5b8c5a' ]
        const cw = 440, ch = 270, gx = (W - 3 * cw) / 4, gy = (H - 3 * ch) / 4
        P.forEach((p, i) =>
        {
            const col = i % 3, row = Math.floor(i / 3), cx = gx + col * (cw + gx) + cw / 2, cy = gy + row * (ch + gy) + ch / 2
            x.save(); x.translate(cx, cy); x.rotate(((i * 37) % 7 - 3) * 0.012)
            x.fillStyle = 'rgba(40,20,5,.28)'; x.fillRect(- cw / 2 + 6, - ch / 2 + 8, cw, ch)
            x.fillStyle = paper[i]; x.fillRect(- cw / 2, - ch / 2, cw, ch)
            x.fillStyle = '#6b655c'; x.font = '600 24px system-ui, sans-serif'; x.fillText(String(p.tag || '').toUpperCase().slice(0, 30), - cw / 2 + 28, - ch / 2 + 68)
            x.fillStyle = '#1d1c1b'; x.font = '700 40px system-ui, sans-serif'
            let line = '', y = - ch / 2 + 124
            for(const w of String(p.title || '').split(' '))
            {
                if(x.measureText(line + w).width > cw - 56 && line) { x.fillText(line.trim(), - cw / 2 + 28, y); y += 46; line = '' }
                line += w + ' '
            }
            x.fillText(line.trim(), - cw / 2 + 28, y)
            x.fillStyle = pins[i % pins.length]; x.beginPath(); x.arc(0, - ch / 2 + 20, 13, 0, Math.PI * 2); x.fill()
            x.fillStyle = 'rgba(255,255,255,.45)'; x.beginPath(); x.arc(- 4, - ch / 2 + 16, 4, 0, Math.PI * 2); x.fill()
            x.restore()
        })
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
        return t
    }

    // called by Modes.start, after Look converted the materials: each thing gets its own copy to glow with
    start()
    {
        for(const S of Object.values(this.spaces)) for(const t of S.things)
            for(const m of t.meshes) m.traverse(c => { if(c.isMesh && c.material && (c.material.emissive || c.material.isMeshBasicMaterial)) { c.material = c.material.clone(); t.glow.push({ m: c.material, base: c.material.color ? c.material.color.clone() : null }) } })
    }

    // ---------------------------------------------------------------- the sign and the back button
    setUi()
    {
        const hud = this.hud = document.getElementById('hud')
        this.exit = document.createElement('div'); this.exit.className = 'r-exit'; this.exit.setAttribute('aria-live', 'polite')
        this.exit.innerHTML = `<div class="r-sign"><div class="r-tab"></div><div class="r-name"></div><button type="button" class="r-go"><span></span> <kbd aria-hidden="true">E</kbd></button></div>`
        this.exit.querySelector('.r-go').addEventListener('click', () => this.signed && this.go(this.signed))
        hud.appendChild(this.exit)
        // the hover tag: page text over the canvas, so it is always readable and never hidden behind the room's walls
        this.tagEl = document.createElement('div'); this.tagEl.className = 'r-tag'; this.tagEl.innerHTML = '<i></i><span></span>'; this.tagEl.hidden = true
        hud.appendChild(this.tagEl)
        this.back = document.createElement('button'); this.back.type = 'button'; this.back.className = 'h-btn h-roomback'; this.back.hidden = true
        this.back.innerHTML = `${esc(this.words.back)} <kbd>E</kbd>`; this.back.title = this.words.backTitle || ''
        this.back.addEventListener('click', () => this.close())
        hud.appendChild(this.back)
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
    }

    // through a door (Portal.js): the room comes in at full white; a page opens in the world's frame; a site that
    // refuses framing is navigated to, leaving #from-<door> on this address so Back lands you at that door
    go(d)
    {
        const g = this.game, P = g.portal
        // on foot only: a door clicked from the truck (Juice runs it from any distance) would pull the camera to it
        if(!d || g.mode !== 'foot' || this.state !== 'off' || this.busy || (P && (P.busy || P.open))) return
        if(d.room && !this.spaces.room) return                            // room.glb did not load: the cabin's door stays shut
        this.sign(null); g.hud.prompt(null)
        const leave = () => { this.through(d); history.replaceState(null, '', '#from-' + d.id); location.href = d.href }
        const o = { id: d.id, name: d.name, door: d.anchor || d.obj, front: d.front.clone(), color: d.color || '#f2c94c' }
        // a project door with a room of its own goes into it; without its model it opens its page (href) as before
        const into = d.room ? 'room' : d.houseIndex !== undefined ? d.interior : (d.interior && this.spaces[d.interior] ? d.interior : null)
        if(into) o.inside = async () => { this.enter(into); if(!d.room) this.through(d) }
        else { o.url = d.href; o.frame = !!d.frame; if(!d.frame) o.navigate = leave }
        this.decor = !!d.decor                                            // a house: the room without its project things
        this.came = d                                                     // the door you go back out of (not this.door: a method)
        if(!P) { if(into) { g.modes.lock(true); o.inside() } else leave(); return }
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

    // arriving from a door's page (#from-<id>): no opening, you stand at that door, and a toast says so
    // ?go=<door id> (a "Visit the garage" link on the home page): stand at that door and go in through the white light
    visit()
    {
        const m = location.search.match(/[?&]go=([\w-]+)/), d = m && this.doors.find(x => x.id === m[1]); if(!d) return false
        const g = this.game, spot = d.front.clone().add(new THREE.Vector3(Math.sin(d.face), 0, Math.cos(d.face)).multiplyScalar(1.6)).setY(d.front.y + 1.2)
        g.walker.moveTo(spot, d.face + Math.PI)
        const f = g.view.focusPoint; f.trackedPosition.copy(spot); f.smoothedPosition.copy(spot); f.position && f.position.copy(spot)
        history.replaceState(null, '', location.pathname)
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
    // at full white: the room's camera, light and background take over (id: 'room', the cabin's, or an interior)
    enter(id = 'room')
    {
        const g = this.game, v = g.view
        if(/^house-/.test(id) && !this.spaces[id]) this.buildHouse(id)
        else if(this.houseLru.includes(id)) this.houseLru.push(...this.houseLru.splice(this.houseLru.indexOf(id), 1))   // used: newest
        const S = this.spaces[id] || this.spaces.room; if(!S) return
        if(this.space && this.space !== S && !this.space.cabin) this.space.obj.visible = false
        this.space = S; this.things = this.decor ? S.things.filter(t => t.id === 'exit') : S.things; this.center.copy(S.center)
        S.obj.visible = true
        for(const t of S.things) { if(t.tag) t.tag.visible = false }
        this.hover = null
        this.state = 'orbit'
        this.fov = v.camera.fov
        this.drag.x = this.drag.tx = 0; this.drag.y = this.drag.ty = 0; this.drag.tz = 1
        this.drag.zoom = 0.78                    // the room shows close in and settles back while the white fades (Portal.js)
        g.walker.setActive(false)
        g.modes.lock(true)
        g.cameraOverride = this.cam
        this.sunAt = S.obj.position
        this.bg = S.bg.map(c => c.clone())       // the dark void the measured rooms float on
        this.hud.classList.add('in-room')
        this.back.hidden = false
        if(S.cabin) g.achievements && g.achievements.unlock('room')
    }

    // a house's own room, built when you go in (HouseInteriors.js) and thrown away when you leave
    buildHouse(id, door)
    {
        const g = this.game, W = this.words, L = W.labels || {}, d = door || this.came || {}
        const obj = new THREE.Group(); obj.name = 'interior-' + id
        obj.position.copy(ROOM).add(new THREE.Vector3(0, - STEP * (INTERIORS.length + 1), 0))
        g.scene.add(obj)
        const r = furnish(obj, d.houseIndex || 0)
        obj.updateMatrixWorld(true)
        const s = (r.size.w + r.size.d + 0.3) / 9, color = d.color || '#f2c94c'
        const center = r.focus.getWorldPosition(new THREE.Vector3())
        const S = this.spaces[id] = { id, obj, center, title: d.name || '', color, things: [], anim: [], house: true,
            view: { dist: ROOM_VIEW.dist * s, half: ROOM_VIEW.half * s }, bg: [ new THREE.Color(ROOM_BG[0]).lerp(new THREE.Color(color), 0.035), new THREE.Color(ROOM_BG[1]) ] }
        r.exit.material = r.exit.material.clone(); r.glow.push({ m: r.exit.material, base: r.exit.material.color.clone() })
        const box = new THREE.Box3().setFromObject(r.exit), eye = this.orbitDir(0, 0).multiplyScalar(S.view.dist).add(center)
        S.things.push({ id: 'exit', exit: true, meshes: [ r.exit ], box, tag: null, text: L.exit, tint: color, lift: 0.28 * s, glow: r.glow, amount: 0, ...this.facing(r.exit, box, eye) })
        this.houseLru.push(id)
        while(this.houseLru.length > HOUSE_KEEP)
        {
            const old = this.houseLru.shift(), O = this.spaces[old]
            if(O === this.space) { this.houseLru.push(old); break }
            if(O) { dispose(O.obj); O.obj.parent.remove(O.obj); delete this.spaces[old] }
        }
    }

    close()
    {
        const g = this.game, P = g.portal
        if(this.state !== 'orbit' || this.busy || (P && P.busy)) return
        this.setHover(null)
        this.back.hidden = true
        if(!P || !P.target) { this.leave(); this.out(); return }
        this.busy = true
        Promise.resolve(P.exit({ outside: () => this.leave() })).catch(e => console.error('door', e)).finally(() => { this.busy = false; if(this.state !== 'off') { this.leave(); this.out() } })
    }

    // at full white on the way out: the island's camera, light and background again (Portal.js puts you at the door)
    leave()
    {
        const g = this.game, v = g.view
        this.state = 'off'
        if(g.cameraOverride === this.cam) g.cameraOverride = null
        for(const c of [ v.camera, v.defaultCamera ]) { c.fov = this.fov || c.fov; c.updateProjectionMatrix() }
        this.sunAt = null; this.bg = null
        this.hud.classList.remove('in-room')
        this.back.hidden = true
        this.music(false)
        const S = this.space
        // nothing left glowing (the tick stops once you are out): back to the baked colours
        if(S) for(const t of S.things)
        {
            if(t.tag) t.tag.visible = false
            t.amount = 0
            for(const { m, base } of t.glow) { if(m.emissive) m.emissiveIntensity = 0; else if(base) m.color.copy(base) }
        }
        if(S && !S.cabin) S.obj.visible = false                           // houses stay built (HOUSE_KEEP)
    }

    // without Portal.js: straight out to the door you came in
    out()
    {
        const g = this.game, d = this.came || this.doors.find(x => x.room); if(!d) return
        g.walker.setActive(true)
        g.walker.moveTo(d.front.clone().add(new THREE.Vector3(Math.sin(d.face), 0, Math.cos(d.face)).multiplyScalar(1.2)).setY(d.front.y + 1.2), d.face)
        g.modes.lock(false)
    }

    // ---------------------------------------------------------------- pointer: drag to look, hover to glow, click to dive
    setPointer()
    {
        this.ray = new THREE.Raycaster(); this.ndc = new THREE.Vector2()
        const cv = this.game.canvasElement
        cv.addEventListener('pointerdown', e =>
        {
            if(this.state !== 'orbit') return
            this.down = { x: e.clientX, y: e.clientY, tx: this.drag.tx, ty: this.drag.ty, t: performance.now(), moved: false }
        })
        addEventListener('pointermove', e =>
        {
            if(this.state !== 'orbit') return
            this.pointer = e
            const d = this.down
            if(d)
            {
                const mx = e.clientX - d.x, my = e.clientY - d.y
                if(Math.hypot(mx, my) > 6) d.moved = true
                this.drag.tx = clamp(d.tx - mx / innerWidth * 1.4, - 0.5, 0.5)
                this.drag.ty = clamp(d.ty + my / innerHeight * 0.9, - 0.25, 0.4)
            }
            this.pick()
        })
        addEventListener('pointerup', e =>
        {
            const d = this.down; this.down = null
            if(!d || this.state !== 'orbit' || d.moved || performance.now() - d.t > 500) return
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
        const hits = this.ray.intersectObject(S.obj, true)
        let best = null
        for(const h of hits)
        {
            best = this.things.find(t => t.meshes.some(m => m === h.object || m.getObjectById(h.object.id)))
            break                                       // the nearest surface decides: a wall in front hides what is behind it
        }
        this.setHover(best || null)
    }

    setHover(t)
    {
        if(t === this.hover) return
        if(this.hover && this.hover.tag) this.hover.tag.visible = false
        this.hover = t
        if(t && t.text) { this.tagEl.querySelector('span').textContent = t.text; this.tagEl.firstChild.style.background = t.tint || '#f2c94c'; this.tagEl.hidden = false } else this.tagEl.hidden = true
        this.game.canvasElement.style.cursor = t ? 'pointer' : ''
        if(t) this.game.sound && this.game.sound.tick()
    }

    use(t)
    {
        const g = this.game, S = this.space || {}
        this.setHover(null)
        if(t.exit) { this.close(); return }
        if(!S.cabin && !this.action(t)) return
        if(S.cabin && t.id === 'computer')
        {
            if(!this.screen) return
            this.state = 'desk'; this.back.hidden = true
            g.desk.use({ screen: this.screen, scale: 0.5, backLabel: this.words.screenBack, back: () => { this.state = 'orbit'; g.cameraOverride = this.cam; this.back.hidden = false } })
            return
        }
        if(S.cabin && t.id === 'radio') { this.music(!this.radio.on); return }
        this.current = t
        this.from = this.orbitPose(); this.to = this.pose(t)
        this.state = 'dive'; this.t = 0; this.back.hidden = true
        g.sound && g.sound.whoosh()
    }

    // the radio: a soft tune on and off, the radio bobbing to it
    music(on)
    {
        const R = this.radio; if(!R || R.on === on) return
        R.on = on; R.step = 0; R.next = 0
        this.game.sound && this.game.sound.tick()
    }

    // a thing's site: an interior's thing from its `page`, the cabin's from site.js → world.room.pages
    pageOf(t)
    {
        if(!t) return null
        if(t.def && t.def.page) return t.def.page
        return this.space && this.space.cabin ? ((this.words.pages || {})[t.id] || null) : null
    }

    // a thing: 'page' (it has a site), else 'project' (its home.projects entry is there), else nothing to do
    action(t)
    {
        if(this.pageOf(t)) return 'page'
        const d = t && t.def; if(!d) return null
        return d.project && this.project(d.project) ? 'project' : null
    }

    project(title) { return ((this.game.site.home || {}).projects || []).find(p => p.title === title) || null }

    // an interior's project: its tag, its text, its chips, the CV items listed in `record`, and its link
    projectPanel(t)
    {
        const g = this.game, H = g.site.home || {}, d = t.def || {}, p = this.project(d.project); if(!p) return false
        const items = []
        if(p.tag) items.push({ sub: p.tag })
        items.push({ lead: '', text: p.text || '' })
        if(p.chips && p.chips.length) items.push({ sub: p.chips.join(' · ') })
        const all = (H.sections || []).flatMap(s => s.items || [])
        for(const lead of [].concat(d.record || [])) { const it = all.find(i => i.lead === lead); if(it) items.push(it) }
        if(p.href)
        {
            const out = /^https?:/.test(p.href)
            items.push({ lead: p.href.replace(/^https?:\/\//, '').replace(/\/$/, ''), href: out ? p.href : '../' + p.href })
        }
        g.hud.panel({ id: 'projects', title: p.title, plain: true, items }, (this.space && this.space.color) || '#f2c94c', this.words.panelBack)
        return true
    }

    // an interior's page, in the portal's frame; the camera comes back out when it closes
    page(t)
    {
        const url = this.pageOf(t)
        this.back.hidden = true
        Promise.resolve(url ? this.openPage(url, (this.space && this.space.title) || (t.def || {}).label || '') : null)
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

    // the panel for a thing, from site.js
    panel(t)
    {
        if(this.space && !this.space.cabin) return this.projectPanel(t)
        const g = this.game, S = g.site, H = S.home || {}, L = this.words.labels || {}, back = this.words.panelBack, W = S.world || {}
        const project = p => ({ when: p.tag, lead: p.title + '.', text: p.text, href: p.href ? (/^https?:/.test(p.href) ? p.href : '../' + p.href) : '' })
        const section = id => (H.sections || []).find(s => s.id === id) || {}
        const show = (id, title, items, plain) => g.hud.panel({ id, title, plain, items }, '#f2c94c', back)
        if(t.id === 'board') show('projects', L.board, (H.projects || []).map(project), true)
        if(t.id === 'shelf')
        {
            const want = this.words.papers || [], all = (H.sections || []).flatMap(s => s.items || [])
            show('research', L.shelf, want.map(w => all.find(i => i.lead === w)).filter(Boolean))
        }
        if(t.id === 'laptop') { const s = section('building'); show('building', L.laptop || s.title, s.items || []) }
        if(t.id === 'trophy') { const s = section('honors'); show('honors', L.trophy || s.title, s.items || []) }
        if(t.id === 'jet')
        {
            const want = (W.hangar || {}).projects || []
            show('projects', L.jet, want.map(w => (H.projects || []).find(p => p.title === w)).filter(Boolean).map(project), true)
        }
        if(t.id === 'poster')
        {
            const want = this.words.poster || ''
            show('projects', L.poster, (H.projects || []).filter(p => p.title === want).map(project), true)
        }
        if(t.id === 'phone')
        {
            const C = S.contact || {}, items = []
            if(C.email) items.push({ lead: C.email, href: 'mailto:' + C.email })
            for(const l of C.links || []) if(l.href && !/^mailto:/.test(l.href)) items.push({ lead: l.label, href: l.href })
            show('contact', L.phone, items, true)
        }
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
        const dist = Math.max(V.dist, V.half / (tan * asp)) * D.zoom         // the room is 4.8 x 4.2 m; the interiors scale it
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

    // the clock, set from the visitor's own clock once a second
    updateClock()
    {
        const C = this.clock; if(!C) return
        const now = new Date(), s = now.getSeconds(); if(s === C.shown) return
        C.shown = s
        const m = now.getMinutes() + s / 60, h = now.getHours() % 12 + m / 60
        C.minute.rotation.z = - m / 60 * Math.PI * 2
        C.hour.rotation.z = - h / 12 * Math.PI * 2
    }

    // the radio's tune, a note at a time, and the radio bobbing to it
    updateRadio(dt)
    {
        const R = this.radio; if(!R || !R.obj) return
        const s = this.game.sound, now = this.game.ticker.elapsed
        if(R.on && now >= R.next)
        {
            const [ f, beats ] = TUNE[R.step % TUNE.length]
            if(s)
            {
                s.tone({ type: 'triangle', f0: f, a: 0.01, d: BEAT * beats * 0.9, peak: 0.06 })
                s.tone({ type: 'sine', f0: f / 2, a: 0.02, d: BEAT * beats * 0.8, peak: 0.04 })
                if(R.step % 4 === 0) s.tone({ type: 'sine', f0: f * 2, a: 0.005, d: 0.25, peak: 0.015, delay: BEAT * 0.5 })
            }
            R.next = now + BEAT * beats; R.step++; R.pulse = 1
        }
        R.pulse = Math.max(0, R.pulse - dt * 4)
        const k = R.on ? R.pulse : 0
        R.obj.scale.set(1 - k * 0.025, 1 + k * 0.05, 1 - k * 0.025)
    }

    update()
    {
        const g = this.game, dt = g.ticker.delta, time = g.ticker.elapsed
        this.updatePlaces(time)
        if(this.state === 'off') return
        // something took the camera while the room is open (not the computer): it is the room's again
        if(this.state !== 'desk' && this.state !== 'page' && !this.busy && g.cameraOverride !== this.cam) g.cameraOverride = this.cam
        const S = this.space || {}
        if(S.cabin)
        {
            this.updateClock()
            this.updateRadio(dt)
            // his small touches: the chair sways, the steam rises
            if(this.chair) this.chair.rotation.y = this.chairYaw + Math.sin(time * 0.5) * 0.5
            if(this.steam) for(const p of this.steam)
            {
                const k = (time * 0.35 + p.phase) % 1
                p.s.position.set(p.base.x + Math.sin(time * 1.7 + p.phase * 9) * 0.03 * k, p.base.y + k * 0.32, p.base.z)
                p.s.scale.setScalar(0.05 + k * 0.09); p.s.material.opacity = Math.sin(k * Math.PI) * 0.32
            }
        }
        for(const a of S.anim || [])
        {
            const o = a.obj
            if(a.kind === 'prop') o.rotation.y = a.y + time * 9 * a.k
            else if(a.kind === 'spin') o.rotation.y = a.y + time * 0.4
            else if(a.kind === 'blink') o.material.color.copy(a.col).multiplyScalar(time % 1.6 < 0.18 ? 2.2 : 0.25)
        }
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
                    if(S.cabin && t.id === 'phone' && this.game.mailbox) { this.state = 'back'; this.t = 0; this.game.mailbox.open() }
                    else if(this.action(t) === 'page') { this.state = 'page'; this.page(t) }
                    else { this.state = 'panel'; if(this.panel(t) === false) { this.state = 'back'; this.t = 0 } }
                }
                else { this.state = 'orbit'; this.back.hidden = false; this.pick() }
            }
        }
        for(const t of this.things)
        {
            const want = t === this.hover || (S.cabin && t.id === 'radio' && this.radio && this.radio.on) ? 1 : 0
            if(t.amount === want && !want) continue
            t.amount += (want - t.amount) * Math.min(1, dt * 10)
            if(Math.abs(t.amount - want) < 0.005) t.amount = want
            const pulse = t.amount * (0.3 + Math.sin(time * 6) * 0.08)
            for(const { m, base } of t.glow)
            {
                if(m.emissive) { m.emissive.setRGB(1, 0.85, 0.45); m.emissiveIntensity = pulse }
                else if(base) m.color.setRGB(base.r * (1 + pulse * 1.4), base.g * (1 + pulse * 1.1), base.b * (1 + pulse * 0.6))   // unlit: brighten the baked colours
            }
        }
        // the hover tag follows its thing's top on screen, kept inside the view
        const el = this.tagEl, h = this.hover
        if(el && !el.hidden)
        {
            if(!h || this.state !== 'orbit') el.hidden = true
            else
            {
                const v = this._tv = this._tv || new THREE.Vector3()
                v.set((h.box.min.x + h.box.max.x) / 2, h.box.max.y + (h.lift || 0.28) + Math.sin(time * 2) * 0.03, (h.box.min.z + h.box.max.z) / 2).project(this.game.view.camera)
                const W = innerWidth, H = innerHeight, x = Math.min(W - 70, Math.max(70, (v.x + 1) / 2 * W)), y = Math.min(H - 40, Math.max(40, (1 - v.y) / 2 * H))
                el.style.transform = `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) translate(-50%, -100%)`
            }
        }
    }
}
