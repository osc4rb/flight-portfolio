/* HangarDoors.js — the runway hangar at the road's first stop (garage.glb, placed by Stage.setTown), a room you walk or
   drive through without leaving the island. Each end has a pair of sliding leaves: they slide shut when nobody is near
   and apart as you come up to that end, and stay apart while you are inside. Inside, either side of the aisle, stand the
   side work's poster easels and the proposal's lectern (site.js → world.hangar.things): E, or a click, opens its card
   (Hud.panel, the card the five people open). While you are inside, the chase camera keeps under the arch (Chase.js).

   garage.glb keeps each part as its own node until Game.js merges the buildings, so the leaves and their hazard stripes
   (door, door001, stripe…) are moved here into four groups whose names keep them out of that merge. Its own metres, glTF
   axes (y up, the front toward -z, the back toward the runway at +z): the leaves stand at x ±6 on the lines z ±6.25,
   slid open; each thing is 'Thing_<key>' with its picture surface 'Screen_<key>' (tools/blender-scripts/bake_models.py
   garage()). */
import * as THREE from 'three/webgpu'
import { texture, uniform } from 'three/tsl'

const LEAF = /^(door|stripe)\d*$/      // the parts that slide
const SHELL = /^(roof|gable|rib)\d*$/  // the parts that shade the inside
const LINE = 6.25                       // the door lines, at z -LINE (front) and +LINE (back)
const SHUT = 4.12                       // each leaf slides this far in to meet the other in the middle
const OPEN_AT = 12                      // m from an end: its doors slide apart (16 in the truck)
const SPEED = 0.9                       // of the full travel per second
const ARCH = { r: 8, k: 0.72, n: 10 }   // the arched shell: y = k * sqrt(r² - x²), as n flat pieces for the colliders
// each end's fixed walls either side of the doorway, under the gable and in its plane: from x ±JAMB.x out to the arch, up
// to the gable's foot. The shut leaves (out to x ±3.73) overlap them; the open ones slide in front of them
const JAMB = { x: 3.6, top: 4.9, z: 6, depth: 0.25 }
const INSIDE = { x: 7.9, z: LINE, y: 6.5 }
const USE_AT = { foot: 2.6, drive: 4.5 } // m from a thing's front: E uses it
const V = new THREE.Vector3()                // scratch, every frame
// the spare spots: a thing in site.js with no stand in the model gets, in order, a copy of the stand `from`, turned to
// the other side of the aisle (turn: half a turn round the hangar's centre) and moved dz metres along it (model z):
// the model's 'ncrc' easel in its own place (VIBRNET), then the lectern between the right-hand stands, between the left-hand
// stands, and at the front right by the workbench (the side projects)
const SPARE = [ { from: 'ncrc', dz: 0 }, { from: 'echo', dz: 1.5 }, { from: 'echo', turn: true, dz: - 1.7 }, { from: 'echo', dz: - 2.7 } ]
const HALF_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI)
const NIGHT_GLOW = 0.55                 // the pictures' own light at full night, added to the moonlit colour
const POSTER = [ 1024, 756 ], COVER = [ 512, 716 ]   // canvas sizes, in the proportions of the surfaces (1.22 x 0.90, 0.30 x 0.42 m)

// the parts the truck and the walker meet: [ size, centre ] in the model's metres. Both ends are open between the leaves
const PARTS = [
    [ [ 3.1, 3.1, 4.3 ], [ 9.6, 1.55, - 3.6 ] ],         // the office annex
    [ [ 9.0, 1.4, 0.5 ], [ 0, 5.3, - 6.05 ] ],           // the gables and headers over the doors (the camera stays under them)
    [ [ 9.0, 1.4, 0.5 ], [ 0, 5.3, 6.05 ] ],
    [ [ 3.8, 4.8, 0.36 ], [ - 6.0, 2.5, - LINE ] ],      // the leaves, slid open
    [ [ 3.8, 4.8, 0.36 ], [ 6.0, 2.5, - LINE ] ],
    [ [ 3.8, 4.8, 0.36 ], [ - 6.0, 2.5, LINE ] ],
    [ [ 3.8, 4.8, 0.36 ], [ 6.0, 2.5, LINE ] ],
    [ [ 4.3, JAMB.top, 0.3 ], [ - 5.75, JAMB.top / 2, - JAMB.z ] ],   // the walls either side of each doorway (JAMB)
    [ [ 4.3, JAMB.top, 0.3 ], [ 5.75, JAMB.top / 2, - JAMB.z ] ],
    [ [ 4.3, JAMB.top, 0.3 ], [ - 5.75, JAMB.top / 2, JAMB.z ] ],
    [ [ 4.3, JAMB.top, 0.3 ], [ 5.75, JAMB.top / 2, JAMB.z ] ],
    [ [ 0.9, 2.2, 1.4 ], [ - 5.35, 1.1, - 1.6 ] ],       // the easels and the lectern
    [ [ 0.9, 2.2, 1.4 ], [ - 5.35, 1.1, 1.4 ] ],
    [ [ 0.9, 2.2, 1.4 ], [ 5.35, 1.1, 1.4 ] ],
    [ [ 0.7, 1.3, 0.8 ], [ 5.0, 0.65, - 1.6 ] ],
    [ [ 0.7, 1.3, 0.8 ], [ 5.0, 0.65, - 0.1 ] ],         // the spare stands (SPARE): the three lecterns
    [ [ 0.7, 1.3, 0.8 ], [ - 5.0, 0.65, - 0.1 ] ],
    [ [ 0.7, 1.3, 0.8 ], [ 5.0, 0.65, - 4.3 ] ],
    [ [ 0.8, 0.9, 2.2 ], [ 6.2, 0.65, - 4.3 ] ],         // the workbench and the crates by the back
    [ [ 1.2, 1.2, 1.2 ], [ - 5.5, 0.8, 4.5 ] ],
    [ [ 1.0, 1.0, 1.0 ], [ - 4.2, 0.7, 4.6 ] ],
    [ [ 0.9, 0.9, 0.9 ], [ - 5.4, 0.65, 3.2 ] ],
    [ [ 1.4, 1.4, 1.4 ], [ 5.0, 0.9, 4.2 ] ],
    [ [ 0.8, 0.8, 0.8 ], [ 5.6, 0.6, 2.6 ] ],
]

// the shell's colliders: the arch as flat pieces, each a 0.4 m slab along the hangar, its inner face on the arch
function archPieces()
{
    const out = [], { r, k, n } = ARCH, at = a => [ r * Math.cos(a), k * r * Math.sin(a) ]
    for(let i = 0; i < n; i++)
    {
        const [ x0, y0 ] = at(Math.PI * i / n), [ x1, y1 ] = at(Math.PI * (i + 1) / n)
        const len = Math.hypot(x1 - x0, y1 - y0), turn = Math.atan2(y1 - y0, x1 - x0)
        const nx = - Math.sin(turn), ny = Math.cos(turn), s = Math.sign(nx * (x0 + x1) + ny * (y0 + y1)) || 1   // outward
        out.push({ size: [ len + 0.2, 0.4, 2 * LINE + 0.3 ], centre: [ (x0 + x1) / 2 + nx * s * 0.2, (y0 + y1) / 2 + ny * s * 0.2, 0 ], turn })
    }
    return out
}

export function hangarWalls(game, obj)
{
    obj.updateMatrixWorld(true)
    const k = obj.scale.x, add = (size, centre, q) =>
        game.objects.add(null, { type: 'fixed', friction: 0.5, colliders: [ { shape: 'cuboid', parameters: size.map(v => v / 2 * k), position: obj.localToWorld(new THREE.Vector3(...centre)), quaternion: q } ] })
    for(const [ size, centre ] of PARTS) add(size, centre, obj.quaternion.clone())
    for(const p of archPieces()) add(p.size, p.centre, obj.quaternion.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), p.turn)))
}

export class HangarDoors
{
    // room: Room.js; d: the hangar's site.js door entry; obj: the placed hangar
    constructor(room, d, obj)
    {
        this.room = room; this.game = room.game; this.obj = obj
        const anchor = new THREE.Group(); anchor.name = 'hangar-doors'
        obj.add(anchor)
        this.pairs = this.cut(anchor)
        this.jambs()
        // the shell (arch, gables, ribs) stops casting the sun's shadow while you are inside, so the inside is lit like the
        // start hangar's (Hangar.js hides its roof), and like painted metal, without the walls' stone photograph; 'Roof…' keeps each part out of Game.js's merge so it can be switched
        this.shell = []
        obj.traverse(c => { if(!c.isMesh) return; if(SHELL.test(c.name)) { c.name = 'Roof_' + c.name; this.shell.push(c) } if(/^(Roof_|floor)/.test(c.name)) c.userData.noDetail = true })
        this.lit = false
        obj.updateMatrixWorld(true)
        const g = this.game
        d.obj = anchor
        d.walkIn = true                                   // no portal: you walk in (Room.near and Room.go leave it alone)
        d.front = obj.localToWorld(new THREE.Vector3(0, 0, - LINE - 1.8))
        d.front.y = g.stage.height(d.front.x, d.front.z)
        d.top = obj.localToWorld(new THREE.Vector3(0, 6.4, - LINE))
        d.face = obj.rotation.y + Math.PI                 // out of the front
        d.lift = 0.6
        this.door = d
        this.inside = false
        const occ = (g.stage.occluders || []).find(o => o.obj === obj); if(occ) occ.skip = () => this.inside   // no see-through hole while you are in it
        for(const p of this.pairs) this.set(p, 0)
        this.setThings()
        g.ticker.events.on('tick', () => this.update(), 999)
    }

    // the leaves: a group for each end and side, each holding one door and its stripes
    cut(anchor)
    {
        const parts = []; this.obj.traverse(c => { if(c.isMesh && LEAF.test(c.name)) parts.push(c) })
        if(!parts.length) return []
        return [ - 1, 1 ].map(end =>
        {
            const leaves = [ - 1, 1 ].map(side =>
            {
                const g = new THREE.Group()
                g.name = 'DoorLeaf' + (end < 0 ? 'F' : 'B') + (side < 0 ? 'L' : 'R')    // Door…: Game.js LIVE_PARTS keeps them out of the merge
                g.dir = side
                anchor.add(g)
                for(const m of parts) if(Math.sign(m.position.x) === side && Math.sign(m.position.z) === end) { m.removeFromParent(); g.add(m) }   // the parts sit at the model's root
                return g
            })
            return { end, leaves, open: 0, centre: this.obj.localToWorld(new THREE.Vector3(0, 0, end * LINE)) }
        })
    }

    // the walls either side of each doorway (JAMB), in the gable's material; 'gable…' makes them part of the shell below
    jambs()
    {
        const gable = this.obj.getObjectByName('gable'); if(!gable) return
        const { r, k } = ARCH, n = 16, foot = Math.sqrt(r * r - (JAMB.top / k) ** 2)
        for(const side of [ - 1, 1 ])
        {
            const s = new THREE.Shape()
            s.moveTo(side * JAMB.x, 0); s.lineTo(side * r, 0)
            for(let i = 1; i <= n; i++) { const x = r + (foot - r) * i / n; s.lineTo(side * x, k * Math.sqrt(r * r - x * x)) }
            s.lineTo(side * JAMB.x, JAMB.top)
            const geo = new THREE.ExtrudeGeometry(s, { depth: JAMB.depth, bevelEnabled: false, curveSegments: 1 })
            geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 4).fill(1), 4))
            for(const end of [ - 1, 1 ])
            {
                const m = new THREE.Mesh(end > 0 ? geo : geo.clone(), gable.material)
                m.name = 'gable9' + (end < 0 ? 0 : 1) + (side < 0 ? 0 : 1)     // gable9…: a name SHELL takes
                m.position.z = end * JAMB.z - JAMB.depth / 2
                m.castShadow = m.receiveShadow = true
                this.obj.add(m)
            }
        }
    }

    // 0 shut, 1 slid apart
    set(pair, v)
    {
        pair.open = v
        const e = v * v * (3 - 2 * v)
        for(const m of pair.leaves) m.position.x = - m.dir * SHUT * (1 - e)
    }

    // ---------------------------------------------------------------- the things inside (site.js → world.hangar.things)
    setThings()
    {
        const W = ((this.game.site.world || {}).hangar || {}).things || {}, o = this.obj
        this.things = []
        this.night = uniform(0)
        let spare = 0
        for(const key of Object.keys(W)) if(!o.getObjectByName('Thing_' + key) && spare < SPARE.length) this.copyStand(key, SPARE[spare++])
        const bare = []; o.traverse(c => { const m = /^(?:Thing|Screen)_([a-z]+)$/.exec(c.name); if(m && !W[m[1]]) bare.push(c) })
        for(const c of bare) c.removeFromParent()          // a stand in the model with no words in site.js
        for(const key of Object.keys(W))
        {
            const node = o.getObjectByName('Thing_' + key), screen = o.getObjectByName('Screen_' + key); if(!node || !screen) continue
            const def = W[key], local = screen.position.clone()
            const toward = new THREE.Vector3(- Math.sign(local.x), 0, 0)        // across the aisle, in the model's axes
            const spot = o.localToWorld(local.clone().setY(0).addScaledVector(toward, 1.5))
            spot.y = this.game.stage.height(spot.x, spot.z) + 1.2
            const mark = o.localToWorld(new THREE.Vector3(local.x, 2.55, local.z))
            const t = { key, def, label: def.label, node, screen, spot, mark }
            this.paint(t)
            node.attach(screen)                           // one target for the pointer: the stand and its picture
            node.traverse(c => { c.userData.noDetail = true })   // no rock grain from the walls (Look.convert) on the poster and its stand
            this.things.push(t)
        }
    }

    // a copy of a SPARE spot's stand and its picture surface for key: turned across the aisle, then moved dz along it
    copyStand(key, { from, turn, dz })
    {
        const o = this.obj
        for(const kind of [ 'Thing_', 'Screen_' ])
        {
            const src = o.getObjectByName(kind + from); if(!src) return
            const c = src.clone(); c.name = kind + key
            if(turn) { c.position.x *= - 1; c.position.z *= - 1; c.quaternion.premultiply(HALF_TURN) }
            c.position.z += dz
            c.traverse(m => { if(m !== c && m.name) m.name += '_' + key })   // no second part under the original's names
            src.parent.add(c)
        }
    }

    // the picture on a thing: a poster's title and conference, or the proposal's cover (words: world.hangar.things[key])
    paint(t)
    {
        const lines = t.def.poster || t.def.cover || []; if(!lines.length) return
        const cover = !t.def.poster, [ w, h ] = cover ? COVER : POSTER
        const c = document.createElement('canvas'); c.width = w; c.height = h
        const x = c.getContext('2d'), sans = '-apple-system, "Segoe UI", "Helvetica Neue", Arial, sans-serif'
        const wrap = (text, font, size, maxW, top, lh, color, align = 'left', left = 0) =>
        {
            x.font = `${font} ${size}px ${sans}`; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'top'
            const words = String(text).split(' '); let line = '', y = top
            for(const word of words)
            {
                const next = line ? line + ' ' + word : word
                if(x.measureText(next).width > maxW && line) { x.fillText(line, left, y); line = word; y += lh } else line = next
            }
            if(line) { x.fillText(line, left, y); y += lh }
            return y
        }
        if(cover)
        {
            x.fillStyle = '#1f2b3d'; x.fillRect(0, 0, w, h)
            x.fillStyle = '#f2c230'; x.fillRect(0, h * 0.62, w, 6)
            let y = wrap(lines[0], '700', 64, w - 80, h * 0.2, 70, '#f4f1ea', 'center', w / 2)
            for(const l of lines.slice(1)) y = wrap(l, '500', 32, w - 80, y + 18, 38, '#b9c4d4', 'center', w / 2)
        }
        else
        {
            // after Oscar's WRHC poster template (assessingslate, 48 x 36 in): white sheet, a navy band (Office dark 2,
            // #1F497D) over the top 17.8 % with the title in white Arial Black and the venue line under it, then
            // rounded boxes, navy on the left (white text) and light grey #E3E3E3 on the right, headed in Montserrat
            // Extra Bold; the measures are the template's own fractions of the sheet
            const NAVY = '#1F497D', GREY = '#E3E3E3', head = 'Montserrat, "Arial Black", Arial, sans-serif'
            const H = (((this.game.site.world || {}).hangar || {}).heads) || []
            const box = (x0, y0, x1, y1, fill) =>
            {
                const r = 0.012 * w; x.fillStyle = fill; x.beginPath()
                x.roundRect ? x.roundRect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h, r) : x.rect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h)
                x.fill()
            }
            const heading = (text, x0, y0, color) => { x.font = `800 30px ${head}`; x.fillStyle = color; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText(text || '', x0 * w + 16, y0 * h + 14) }
            x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h)
            x.fillStyle = NAVY; x.fillRect(0, 0, w, 0.178 * h)
            x.font = `900 44px "Arial Black", Arial, sans-serif`
            const title = lines[0], tw = 0.84 * w
            const tl = x.measureText(title).width, size = tl > tw * 2 ? 28 : tl > tw ? 36 : 44   // the band holds two title lines and the venue
            let y = wrap(title, '900', size, tw, 0.022 * h, size + 4, '#ffffff', 'center', w / 2)
            for(const l of lines.slice(1)) y = wrap(l, '400', 20, tw, y + 4, 24, '#ffffff', 'center', w / 2)
            box(0.016, 0.213, 0.30, 0.978, NAVY)
            heading(H[0], 0.016, 0.213, '#ffffff')
            wrap(t.def.lead || '', '700', 30, 0.284 * w - 32, 0.213 * h + 62, 38, '#ffffff', 'left', 0.016 * w + 16)
            box(0.316, 0.213, 0.984, 0.978, GREY)
            heading(H[1], 0.316, 0.213, '#000000')
            wrap(t.def.text || '', '400', 29, 0.668 * w - 32, 0.213 * h + 62, 38, '#000000', 'left', 0.316 * w + 16)
        }
        const tex = new THREE.CanvasTexture(c)
        tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 4
        const old = t.screen.material
        const m = new THREE.MeshStandardMaterial({ map: tex, color: '#ffffff', vertexColors: !!(old && old.vertexColors), roughness: 0.9 })
        m.userData.fade = true                            // dithers with the rest of the building (Stage.place, Look)
        t.screen.material = m
        // at night the picture glows a little (this.night follows Look's nightUniform: Look is made after the room), so it
        // reads in the dark; a copy laid over it, added on top, leaves the material itself to Look and to Juice's hover glow
        const gm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
        gm.fog = false
        gm.colorNode = texture(tex).rgb.mul(this.night.mul(NIGHT_GLOW))
        const glow = new THREE.Mesh(t.screen.geometry, gm)
        glow.name = 'ScreenGlow_' + t.key; glow.userData.keepMaterial = true; glow.userData.noSnow = true
        glow.castShadow = glow.receiveShadow = false; glow.raycast = () => {}
        t.screen.add(glow)
    }

    // the thing E would use from p: inside, at its front (in the truck, a little farther)
    near(p, far = USE_AT.foot)
    {
        if(!this.inside) return null
        let best = null, bd = far
        for(const t of this.things) { const d = Math.hypot(p.x - t.spot.x, p.z - t.spot.z); if(d < bd) { bd = d; best = t } }
        return best
    }

    use(t)
    {
        const g = this.game, d = t.def
        g.hud.panel({ id: d.section === undefined ? 'research' : d.section, title: d.title || d.label, plain: !d.when, items: [ { when: d.when, lead: d.lead, text: d.text } ] }, this.door.color || '#f2c230')
    }

    // p (world) within the hangar's footprint
    covers(p)
    {
        const L = this.obj.worldToLocal(V.copy(p))
        return Math.abs(L.x) < INSIDE.x && Math.abs(L.z) < INSIDE.z + 0.2 && L.y < INSIDE.y + 1
    }

    // the arch's height over the camera, less a margin (Chase.js keeps the camera under it while you are inside)
    ceiling(p)
    {
        const L = this.obj.worldToLocal(p.clone()), x = Math.min(Math.abs(L.x), ARCH.r - 0.6)
        return this.obj.position.y + Math.max(1.8, ARCH.k * Math.sqrt(ARCH.r * ARCH.r - x * x) - 0.5) * this.obj.scale.y
    }

    update()
    {
        const g = this.game, r = this.room
        if(!g.modes || (r.state && r.state !== 'off')) return
        if(g.look) this.night.value = g.look.nightUniform.value
        const p = g.modes.activePosition(), air = g.mode === 'fly' || g.mode === 'glide'
        const L = this.obj.worldToLocal(p.clone())
        this.inside = !air && Math.abs(L.x) < INSIDE.x && Math.abs(L.z) < INSIDE.z && L.y < INSIDE.y && L.y > - 2
        if(this.inside !== this.lit)
        {
            this.lit = this.inside
            for(const m of this.shell) m.castShadow = !this.lit
            g.shadows && g.shadows.dirty()
        }
        const far = g.mode === 'drive' ? 16 : OPEN_AT
        for(const pair of this.pairs)
        {
            const want = !air && (this.inside || Math.hypot(p.x - pair.centre.x, p.z - pair.centre.z) < far) ? 1 : 0
            if(want !== pair.open) this.set(pair, Math.min(1, Math.max(0, pair.open + Math.sign(want - pair.open) * SPEED * g.ticker.delta)))
        }
    }
}
