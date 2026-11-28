/* Room.js — the doors out on the island and the room under it. After the 3D-room portfolios and husam.world's doors
   (ideas, not code; the sign's structure was measured from his page): walk up to a door and a sign slides up with
   "Go in" (E or Enter); Portal.js takes you through it (the camera behind your head, the door swings, white light
   fills the screen, and the place behind it fades in).
   - every entry of site.js → world.doors is a real object somewhere on the island, found by exploring:
     the cabin (no href) leads into the room; each project has a building of its own (bake_places.py: the RF lab,
     the drone garage, mission control, the studio); the other sites get a free-standing doorway in their colour;
     the hangar's page is the side door on the hangar's back wall
   - the room, our Blender scene far under the island: a fixed orbit camera you can nudge with a drag or the wheel;
     the things you can use glow under the pointer and a click dives the camera into them: the computer (the CV,
     through Desk.js), the board (projects), the shelf (papers), the laptop (what I build), the trophy (honours), the
     model jet (the flight work), the poster (this island), the phone (contact); the radio plays; the clock keeps
     your time. Esc or Back goes out again, through the same door.
   Words: site.js → world.room and world.doors. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { label } from './Stations.js'
import { HIDDEN_SPOTS } from './Stage.js'

const ROOM = new THREE.Vector3(- 91.5, - 400, - 107)                // far under the island: never in view from it
const FOV = 30
const CABIN = { x: HIDDEN_SPOTS.cabin[0], z: HIDDEN_SPOTS.cabin[1], yaw: Math.PI / 4, scale: 1.4 }   // out in the hills, found by exploring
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
    studio:  { model: 'place-studio', door: - 1.55, face: 2.2, top: 5.9, body: [ 5.3, 4.1, 4.7 ], centre: [ 0, 2.05, 0 ] },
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
// the radio's tune: a slow pentatonic phrase (Hz, beats)
const TUNE = [ [ 392, 1 ], [ 440, 1 ], [ 523, 2 ], [ 440, 1 ], [ 392, 1 ], [ 330, 2 ], [ 294, 1 ], [ 330, 1 ], [ 392, 2 ], [ 330, 1 ], [ 294, 1 ], [ 262, 2 ] ]
const BEAT = 0.34

const Y = new THREE.Vector3(0, 1, 0), SPIN = new THREE.Quaternion()   // scratch for the places' animations, reused every frame
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(- 2 * t + 2, 3) / 2
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export class Room
{
    constructor()
    {
        const g = this.game = Game.getInstance(), W = g.site.world || {}
        this.words = W.room || {}
        this.state = 'off'                  // off | orbit | dive | panel | back | desk
        this.doors = []
        this.things = []
        this.anim = []                      // the places' small animations
        this.drag = { x: 0, y: 0, tx: 0, ty: 0, zoom: 1, tz: 1 }
        this.center = ROOM.clone().add(new THREE.Vector3(0, 1.05, 0))
        this.sunDir = new THREE.Vector3(0.45, 0.88, - 0.1).normalize()  // Look.js: the room's one daylight (chosen in the pane: lights both walls and the floor)
        this.cam = cam => this.camera(cam)
        this.setDoors(W.doors || [])
        this.setRoom()
        this.setUi()
        this.setPointer()
        g.ticker.events.on('tick', () => this.update(), 998)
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

    // site.js order: the cabin (no href), then each door with an href takes the next of Stage.HIDDEN_SPOTS.doors,
    // except the hangar's, which is on the hangar
    setDoors(list)
    {
        let spot = 0
        for(const d of list)
        {
            if(!d.href) { this.setCabin(d); continue }
            if(d.id === 'hangar') { this.setDoorway(d, HANGAR_DOOR[0], HANGAR_DOOR[1], HANGAR_DOOR[2]); continue }
            const p = HIDDEN_SPOTS.doors[spot++]; if(!p) continue
            if(!(PLACES[d.id] && this.setPlace(d, p[0], p[1]))) this.setDoorway(d, p[0], p[1], DOORWAY.yaw)
        }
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
    setPlace(d, x, z)
    {
        const P = PLACES[d.id], obj = this.put(P.model, x, z, YAW, 1); if(!obj) return false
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
        // what moves: the dish tracks, the props spin, the sock sways, the beacon blinks, the hologram turns
        obj.traverse(c =>
        {
            const n = c.name || ''
            if(n === 'Dish') this.anim.push({ obj: c, kind: 'dish', q: c.quaternion.clone() })
            else if(/^Prop/.test(n)) this.anim.push({ obj: c, kind: 'prop', y: c.rotation.y, k: this.anim.length % 2 ? 1 : - 1 })
            else if(n === 'Sock') this.anim.push({ obj: c, kind: 'sock', y: c.rotation.y })
            else if(n === 'GlowBeacon' && c.isMesh) this.anim.push({ obj: c, kind: 'beacon', col: c.material.color.clone() })
            else if(n === 'GlowHolo' || n === 'GlowHoloRing') this.anim.push({ obj: c, kind: n === 'GlowHolo' ? 'holo' : 'ring', y: c.position.y, q: c.quaternion.clone() })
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
            const tag = L[T.id] ? label(L[T.id], '#f2c94c') : null
            if(tag) { tag.scale.multiplyScalar(0.3); tag.position.set((box.min.x + box.max.x) / 2, box.max.y + 0.28, (box.min.z + box.max.z) / 2); tag.visible = false; g.scene.add(tag) }
            this.things.push({ ...T, meshes, box, tag, glow: [], amount: 0 })
        }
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
        for(const t of this.things)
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
        this.back = document.createElement('button'); this.back.type = 'button'; this.back.className = 'h-btn h-roomback'; this.back.hidden = true
        this.back.innerHTML = `${esc(this.words.back)} <kbd>Esc</kbd>`; this.back.title = this.words.backTitle || ''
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
        this.sign(null); g.hud.prompt(null)
        const leave = () => { this.through(d); history.replaceState(null, '', '#from-' + d.id); location.href = d.href }
        const o = { id: d.id, name: d.name, door: d.anchor || d.obj, front: d.front.clone(), color: d.color || '#f2c94c' }
        if(d.room) o.inside = async () => this.enter()
        else { o.url = d.href; o.frame = !!d.frame; if(!d.frame) o.navigate = leave }
        if(!P) { if(d.room) { g.modes.lock(true); this.enter() } else leave(); return }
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
    arrive()
    {
        const m = location.hash.match(/^#from-([\w-]+)/), d = m && this.doors.find(x => x.id === m[1]); if(!d) return
        const g = this.game, spot = d.front.clone().add(new THREE.Vector3(Math.sin(d.face), 0, Math.cos(d.face)).multiplyScalar(1.6)).setY(d.front.y + 1.2)
        g.walker.moveTo(spot, d.face)
        const f = g.view.focusPoint; f.trackedPosition.copy(spot); f.smoothedPosition.copy(spot); f.position && f.position.copy(spot)
        const p = g.places && g.places.list.find(q => q.find && q.at && q.name === d.label); if(p && !p.found) g.places.discover(p)
        setTimeout(() => g.hud.toast(((g.site.world || {}).returned) || ''), 300)
        history.replaceState(null, '', location.pathname + location.search)
    }

    // ---------------------------------------------------------------- in and out
    // at full white: the room's camera, light and background take over
    enter()
    {
        const g = this.game, v = g.view
        this.state = 'orbit'
        this.fov = v.camera.fov
        this.drag.x = this.drag.tx = 0; this.drag.y = this.drag.ty = 0; this.drag.tz = 1
        this.drag.zoom = 0.78                    // the room shows close in and settles back while the white fades (Portal.js)
        g.walker.setActive(false)
        g.modes.lock(true)
        g.cameraOverride = this.cam
        this.sunAt = ROOM
        this.bg = [ new THREE.Color('#161314'), new THREE.Color('#0c0b0b') ]   // the dark void the measured rooms float on
        this.hud.classList.add('in-room')
        this.back.hidden = false
        g.achievements && g.achievements.unlock('room')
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
    }

    // without Portal.js: straight out to the cabin's door
    out()
    {
        const g = this.game, d = this.doors.find(x => x.room); if(!d) return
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
        if(this.state !== 'orbit' || !this.pointer || !this.room) { this.setHover(null); return }
        const r = this.game.canvasElement.getBoundingClientRect()
        this.ndc.set((this.pointer.clientX - r.left) / r.width * 2 - 1, - (this.pointer.clientY - r.top) / r.height * 2 + 1)
        this.ray.setFromCamera(this.ndc, this.game.view.camera)
        const hits = this.ray.intersectObject(this.room, true)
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
        if(t && t.tag) t.tag.visible = true
        this.game.canvasElement.style.cursor = t ? 'pointer' : ''
        if(t) this.game.sound && this.game.sound.tick()
    }

    use(t)
    {
        const g = this.game
        this.setHover(null)
        if(t.id === 'computer')
        {
            if(!this.screen) return
            this.state = 'desk'; this.back.hidden = true
            g.desk.use({ screen: this.screen, scale: 0.5, backLabel: this.words.screenBack, back: () => { this.state = 'orbit'; g.cameraOverride = this.cam; this.back.hidden = false } })
            return
        }
        if(t.id === 'radio') { this.music(!this.radio.on); return }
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

    // the panel for a thing, from site.js
    panel(t)
    {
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
    orbitPose()
    {
        const g = this.game, asp = g.viewport.width / g.viewport.height, tan = Math.tan(FOV * Math.PI / 360), D = this.drag
        const dist = Math.max(7.5, 3.9 / (tan * asp)) * D.zoom              // the room is 4.8 x 4.2 m
        const th = Math.PI / 4 + D.x, ph = 0.46 + D.y
        const pos = this.center.clone().add(new THREE.Vector3(Math.sin(th) * Math.cos(ph), Math.sin(ph), Math.cos(th) * Math.cos(ph)).multiplyScalar(dist))
        return { pos, quat: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, this.center, new THREE.Vector3(0, 1, 0))) }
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
        let p
        if(this.state === 'dive' || this.state === 'back')
        {
            const k = ease(Math.min(1, this.t)), a = this.state === 'dive' ? this.from : this.to, b = this.state === 'dive' ? this.to : this.orbitPose()
            p = { pos: a.pos.clone().lerp(b.pos, k), quat: a.quat.clone().slerp(b.quat, k) }
        }
        else if(this.state === 'panel') p = this.to
        else p = this.orbitPose()
        cam.position.copy(p.pos); cam.quaternion.copy(p.quat)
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
            else if(a.kind === 'holo') { o.position.y = a.y + Math.sin(time * 1.6) * 0.08; o.rotation.y = time * 0.8 }
            else if(a.kind === 'ring') { o.position.y = a.y + Math.sin(time * 1.6) * 0.08; o.quaternion.copy(SPIN.setFromAxisAngle(Y, - time * 0.5)).multiply(a.q) }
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
        if(this.state !== 'desk' && !this.busy && g.cameraOverride !== this.cam) g.cameraOverride = this.cam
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
        const D = this.drag, k = Math.min(1, dt * 6)
        D.x += (D.tx - D.x) * k; D.y += (D.ty - D.y) * k; D.zoom += (D.tz - D.zoom) * k
        if(this.state === 'dive' || this.state === 'back')
        {
            this.t += dt / 1.1
            if(this.t >= 1)
            {
                if(this.state === 'dive') { this.state = 'panel'; this.panel(this.current) }
                else { this.state = 'orbit'; this.back.hidden = false; this.pick() }
            }
        }
        for(const t of this.things)
        {
            const want = t === this.hover || (t.id === 'radio' && this.radio && this.radio.on) ? 1 : 0
            if(t.amount === want && !want) continue
            t.amount += (want - t.amount) * Math.min(1, dt * 10)
            if(Math.abs(t.amount - want) < 0.005) t.amount = want
            const pulse = t.amount * (0.3 + Math.sin(time * 6) * 0.08)
            for(const { m, base } of t.glow)
            {
                if(m.emissive) { m.emissive.setRGB(1, 0.85, 0.45); m.emissiveIntensity = pulse }
                else if(base) m.color.setRGB(base.r * (1 + pulse * 1.4), base.g * (1 + pulse * 1.1), base.b * (1 + pulse * 0.6))   // unlit: brighten the baked colours
            }
            if(t.tag) t.tag.position.y = t.box.max.y + 0.28 + Math.sin(time * 2) * 0.03
        }
    }
}
