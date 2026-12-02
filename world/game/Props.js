/* Props.js — folio-2025's models in our world (Bruno Simon, MIT): world/bruno/*.glb, Draco and KTX2, one 'palette' material.
   His files hold many placed copies of one thing; his InstancedGroup takes the first copy as the base and draws every other
   one as an instance of it. We do the same at our own spots:
   - PropSet: benches, fences, bricks, pole lights, lanterns: one InstancedMesh per part, one Rapier body per copy
     (light dynamic bodies that knock over, as in his Benches/Fences/Bricks, or fixed ones like his PoleLights)
   - TreeStand: his Trees.js. A tree is a body mesh plus a few leaf clumps (his Foliage, see Foliage.js)
   - bushes and flowers: his Bushes (one clump each) and Flowers (a dome of tiny cards)
   Materials stay glTF standard ones here; Look.convert() swaps them for his MeshDefaultMaterial (the palette image is the
   colour). Glass parts ('emissive…') get a night-lit material instead. */
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { color, mix } from 'three/tsl'
import { Game } from '../engine/Game.js'
import { cloudGeometry, leafFacing, leafSizes, leafLod } from './Foliage.js'

const mulberry = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const UP = new THREE.Vector3(0, 1, 0)
const CELL = 60        // metres: trees and bushes are drawn in squares this size, so those out of view are skipped

// his palette is read with nearest filtering and no mipmaps, or the neighbouring swatches bleed into each other
export function crisp(material)
{
    const map = material && material.map
    if(map) { map.minFilter = THREE.NearestFilter; map.magFilter = THREE.NearestFilter; map.generateMipmaps = false }
}

// the first copy of a model, as parts: geometry, material, and the part's matrix relative to that copy's own origin.
// Meshes without the palette (or an emissive material) are his collider boxes: left out
export function baseParts(gltf)
{
    const root = gltf.scene.children[0], parts = [], box = new THREE.Box3(), b = new THREE.Box3()
    gltf.scene.updateMatrixWorld(true)
    const inverse = root.matrixWorld.clone().invert()
    root.traverse(o =>
    {
        const m = o.isMesh && o.material
        if(!m) return
        const glow = /^emissive/.test(m.name)
        if(!m.map && !glow) return
        crisp(m)
        const matrix = inverse.clone().multiply(o.matrixWorld)
        o.geometry.computeBoundingBox()
        box.union(b.copy(o.geometry.boundingBox).applyMatrix4(matrix))
        parts.push({ name: o.name, geometry: o.geometry, material: m, matrix, glow })
    })
    return { parts, box }
}

// a lit glass for lamps: pale by day, a bright lamp at night (Look's nightUniform), bright enough for the bloom
export function glassMaterial(game)
{
    const m = new THREE.MeshBasicNodeMaterial({ toneMapped: false }); m.fog = false
    m.colorNode = mix(color('#f3d9a6').mul(0.75), color('#ffb35c').mul(4.5), game.look.nightUniform)
    return m
}

// ---------------------------------------------------------------- PropSet
// spots: [ { x, z, yaw, up } ] (up: metres above the ground, for a stack). Options: scale; mass; fixed (a fixed body, never moves); threshold (contact force that reports
// a hit); hit(force, position); glass (material for the emissive parts); collider(halfExtents) -> halfExtents;
// lift (extra metres up); shrink (collider size against the model's box)
export class PropSet
{
    constructor(gltf, spots, { scale = 1, mass = 0.1, fixed = false, threshold = 10, hit = null, glass = null, collider = null, shrink = 0.92, lift = 0.02, friction = 0.7 } = {})
    {
        const g = this.game = Game.getInstance()
        const { parts, box } = baseParts(gltf)
        this.parts = parts; this.scale = scale; this.fixed = fixed; this.list = []
        this.size = box.getSize(new THREE.Vector3()).multiplyScalar(scale)
        const centre = box.getCenter(new THREE.Vector3()).multiplyScalar(scale)
        const half = [ this.size.x / 2 * shrink, this.size.y / 2 * shrink, this.size.z / 2 * shrink ]
        const halves = collider ? collider(half) : half

        this.meshes = parts.map(p =>
        {
            const mesh = new THREE.InstancedMesh(p.geometry, p.glow ? (glass || glassMaterial(g)) : p.material, spots.length)
            mesh.frustumCulled = false
            mesh.castShadow = mesh.receiveShadow = !p.glow
            if(p.glow) mesh.userData.keepMaterial = true
            mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage)
            g.scene.add(mesh)
            if(g.look && !p.glow) g.look.convert(mesh)            // built after the world was converted
            return mesh
        })

        this.m = new THREE.Matrix4(); this.pm = new THREE.Matrix4(); this.s = new THREE.Vector3(scale, scale, scale)
        const ground = g.stage.height
        spots.forEach((s, i) =>
        {
            const y = ground(s.x, s.z) - box.min.y * scale + lift + (s.up || 0)
            const rotation = new THREE.Quaternion().setFromAxisAngle(UP, s.yaw || 0)
            const visual = new THREE.Object3D(); visual.position.set(s.x, y, s.z); visual.quaternion.copy(rotation)
            const item = { i, visual, home: new THREE.Vector3(s.x, y, s.z), object: null }
            const colliders = [ { shape: 'cuboid', parameters: halves, position: { x: centre.x, y: centre.y, z: centre.z }, category: 'object' } ]
            if(fixed) item.object = g.objects.add(null, { type: 'fixed', friction, position: { x: s.x, y, z: s.z }, rotation, colliders, onCollision: hit || undefined })
            else item.object = g.objects.add(
                { model: visual, parent: null, updateMaterials: false, castShadow: false, receiveShadow: false },
                { type: 'dynamic', position: { x: s.x, y, z: s.z }, rotation, friction, mass, sleeping: true, colliders, waterGravityMultiplier: - 1, contactThreshold: threshold, onCollision: hit || undefined }
            )
            this.list.push(item)
            this.write(item)
        })
        for(const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true
        if(!fixed) g.ticker.events.on('tick', () => this.update(), 4.5)       // right after Objects (4) copies the bodies
    }

    write(item)
    {
        this.m.compose(item.visual.position, item.visual.quaternion, this.s)
        this.parts.forEach((p, k) => this.meshes[k].setMatrixAt(item.i, this.pm.copy(this.m).multiply(p.matrix)))
    }

    update()
    {
        let dirty = false
        for(const item of this.list)
        {
            const body = item.object.physical.body
            if((!body.isSleeping() && body.isEnabled()) || item.object.needsUpdate) { this.write(item); dirty = true }
        }
        if(dirty) for(const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true
    }
}

// ---------------------------------------------------------------- trees (his Trees.js)
// A species file holds one tree's body mesh and a few 'treeLeaves' nodes: each is a clump's position and size.
// TreeStand draws every tree of a species as an instance of its body, and every clump as an instance of the leaf cloud.
// Juice wobbles a tree by calling trunk.setMatrixAt(i, m) and crown.setMatrixAt(i, m) with the tree's tilted matrix
// and flags instanceMatrix.needsUpdate: trunk and crown are small stand-ins that pass that on to the right instances.
export class TreeStand
{
    constructor(toward, species, items)
    {
        const g = this.game = Game.getInstance(), R = mulberry(77)
        this.groups = []; this.at = new Map()
        // each species is cut into CELL-metre squares, one pair of meshes per square, so three can skip the squares
        // outside the view (the whole island's leaves were drawn every frame: about 900k triangles)
        const cells = new Map()
        for(const t of items) { const k = t.sp + '|' + Math.floor(t.x / CELL) + '|' + Math.floor(t.z / CELL); if(!cells.has(k)) cells.set(k, []); cells.get(k).push(t) }
        for(const [ key, list ] of cells)
        {
            const name = key.split('|')[0]; if(!species[name]) continue
            const { gltf, colors } = species[name]
            let body = null; const clusters = []
            gltf.scene.updateMatrixWorld(true)
            gltf.scene.traverse(o =>
            {
                if(!o.isMesh) return
                if(o.name.startsWith('treeBody')) body = o
                else if(o.name.startsWith('treeLeaves')) clusters.push({ pos: o.position.clone(), scale: o.scale.x })
            })
            if(!body) continue
            crisp(body.material)
            const K = clusters.length, n = list.length
            const bodies = new THREE.InstancedMesh(body.geometry, body.material, n)
            const mat = new THREE.MeshLambertMaterial({ color: '#4f9a4a' }); mat.userData.foliage = true
            const leaves = new THREE.InstancedMesh(cloudGeometry(), mat, n * K)
            leaves.userData.foliageColors = colors
            const group = { bodies, leaves, clusters, K, sizes: leafSizes(leaves), dirty: { bodies: [ Infinity, - 1 ], leaves: [ Infinity, - 1 ] } }
            const c = new THREE.Color()
            list.forEach((t, slot) =>
            {
                this.at.set(t.i, { group, slot })
                c.setRGB(1, 1, 1).offsetHSL((R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.14)
                for(let k = 0; k < K; k++) leaves.setColorAt(slot * K + k, c)
            })
            for(const mesh of [ bodies, leaves ])
            {
                mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage)     // static: three's WebGPU backend resends a DynamicDrawUsage buffer on every draw; ours are flagged when they move
                mesh.castShadow = true; mesh.receiveShadow = true
                g.scene.add(mesh)
            }
            this.groups.push(group)
        }
        // only the species whose trees moved are sent again, and only the instances that moved (a wobble used to resend
        // every species' matrices, ~430 KB a frame)
        const flag = pick => ({ set needsUpdate(v)
        {
            if(!v) return
            for(const grp of this.groups)
            {
                const d = grp.dirty[pick]; if(d[0] > d[1]) continue
                const a = grp[pick].instanceMatrix
                a.clearUpdateRanges(); a.addUpdateRange(d[0] * 16, (d[1] - d[0] + 1) * 16); a.needsUpdate = true
                d[0] = Infinity; d[1] = - 1
            }
        }, groups: this.groups })
        this.trunk = { setMatrixAt: (i, m) => this.setBody(i, m), instanceMatrix: flag('bodies') }
        this.crown = { setMatrixAt: (i, m) => this.setLeaves(i, m), instanceMatrix: flag('leaves') }

        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
        for(const t of items) { m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(UP, t.rot), s.setScalar(t.s)); this.setBody(t.i, m); this.setLeaves(t.i, m) }
        for(const grp of this.groups)
        {
            grp.bodies.instanceMatrix.needsUpdate = true; grp.leaves.instanceMatrix.needsUpdate = true; grp.dirty.bodies = [ Infinity, - 1 ]; grp.dirty.leaves = [ Infinity, - 1 ]
            for(const mesh of [ grp.bodies, grp.leaves ]) { mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 4 }     // room for a wobble or a blast
            leafLod(grp.leaves)
        }
    }

    setBody(i, m)
    {
        const a = this.at.get(i); if(!a) return
        a.group.bodies.setMatrixAt(a.slot, m)
        const d = a.group.dirty.bodies; d[0] = Math.min(d[0], a.slot); d[1] = Math.max(d[1], a.slot)
    }

    setLeaves(i, m)
    {
        const a = this.at.get(i); if(!a) return
        const { group, slot } = a, size = m.getMaxScaleOnAxis(), q = this._q || (this._q = new THREE.Quaternion())
        this._p = this._p || new THREE.Vector3(); this._m = this._m || new THREE.Matrix4(); this._s = this._s || new THREE.Vector3()
        for(let k = 0; k < group.K; k++)
        {
            const c = group.clusters[k]
            this._p.copy(c.pos).applyMatrix4(m)
            this._m.compose(this._p, q, this._s.setScalar(size * c.scale))      // centre and size only: the shader turns it to the camera
            group.leaves.setMatrixAt(slot * group.K + k, this._m)
            group.sizes.array[slot * group.K + k] = size * c.scale
        }
        const d = group.dirty.leaves; d[0] = Math.min(d[0], slot * group.K); d[1] = Math.max(d[1], slot * group.K + group.K - 1)
    }
}

// ---------------------------------------------------------------- bushes (his Bushes.js: one leaf clump each)
// spots: [ [ x, y, z, size ] ] with y the ground there
export function makeBushes(toward, spots, colors, { chunk = false, culled = false } = {})
{
    if(chunk)
    {
        // one mesh per CELL-metre square, so the squares outside the view are skipped (see TreeStand)
        const cells = new Map(), group = new THREE.Group()
        for(const sp of spots) { const k = Math.floor(sp[0] / CELL) + '|' + Math.floor(sp[2] / CELL); if(!cells.has(k)) cells.set(k, []); cells.get(k).push(sp) }
        for(const list of cells.values()) group.add(makeBushes(toward, list, colors, { culled: true }))
        Game.getInstance().scene.add(group)
        return group
    }
    const g = Game.getInstance(), R = mulberry(23)
    const mat = new THREE.MeshLambertMaterial({ color: '#4f9a4a' }); mat.userData.foliage = true
    const mesh = new THREE.InstancedMesh(cloudGeometry(), mat, spots.length)
    mesh.userData.foliageColors = colors
    const sizes = leafSizes(mesh)
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color()
    spots.forEach(([ x, y, z, size ], i) =>
    {
        m.compose(p.set(x, y + 0.45 * size, z), leafFacing(), s.setScalar(size)); R()
        mesh.setMatrixAt(i, m); sizes.array[i] = size; mesh.setColorAt(i, c.setRGB(1, 1, 1).offsetHSL((R() - 0.5) * 0.06, 0, (R() - 0.5) * 0.12))
    })
    mesh.castShadow = true; mesh.receiveShadow = true
    if(culled) { mesh.computeBoundingSphere(); mesh.boundingSphere.radius += 2; leafLod(mesh) }
    else { mesh.frustumCulled = false; g.scene.add(mesh) }
    return mesh
}

// ---------------------------------------------------------------- flowers (his Flowers.js)
// A set is eight tiny cards in a low dome; a cluster is 3 to 10 sets scattered round a spot. spots: [ [ x, y, z ] ]
export function makeFlowers(spots, tints = [ '#ffffff', '#ffffff', '#fff1b8', '#ffc4d4', '#cfd8ff' ])
{
    const g = Game.getInstance(), R = mulberry(61), planes = []
    for(let i = 0; i < 8; i++)
    {
        const plane = new THREE.PlaneGeometry(0.08, 0.08)
        const direction = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1, Math.PI * 0.2 * R(), Math.PI * 2 * R()))
        const position = direction.clone().setLength(1 + (R() - 0.5) * 0.5); position.y -= 0.75
        const matrix = new THREE.Matrix4().lookAt(direction, new THREE.Vector3(), UP)
        matrix.setPosition(position); matrix.scale(new THREE.Vector3().setScalar(1 + (R() - 0.5)))
        plane.applyMatrix4(matrix); planes.push(plane)
    }
    const geometry = mergeGeometries(planes); geometry.deleteAttribute('uv')
    const matrices = [], colors = []
    for(const [ x, y, z ] of spots)
    {
        const n = 3 + Math.floor(R() * 8), tint = new THREE.Color(tints[Math.floor(R() * tints.length)])
        for(let j = 0; j < n; j++)
        {
            const o = new THREE.Object3D()
            o.rotation.y = Math.PI * 2 * R()
            const px = x + (R() - 0.5) * 3, pz = z + (R() - 0.5) * 3
            o.position.set(px, g.stage.height(px, pz), pz)
            o.scale.setScalar((0.6 + R() * 0.4) * 1.8)
            o.updateMatrix(); matrices.push(o.matrix); colors.push(tint)
        }
    }
    const mat = new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide })
    const mesh = new THREE.InstancedMesh(geometry, mat, matrices.length)
    matrices.forEach((mx, i) => { mesh.setMatrixAt(i, mx); mesh.setColorAt(i, colors[i]) })
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true
    g.scene.add(mesh)
    return mesh
}

// ---------------------------------------------------------------- his palette (world/bruno/palette.png, one swatch per column)
// our own Blender buildings carry plain material colours; each is moved to the nearest swatch (in Lab), so they share
// his world's colours. Lit parts ('Glow…') and the door leaf ('Panel', tinted per door by Room.js) keep theirs.
export const PALETTE_SWATCHES = [ '#7c7691', '#ebd1a3', '#574e37', '#3dbbe7', '#c8c2c1', '#4a413c', '#575a5e', '#eec3af', '#e4a90c', '#91ad78', '#e49a78', '#988165',
    '#abae2b', '#a49876', '#b36d45', '#e56202', '#ec3f1c', '#fde6e1', '#f8a658', '#c30e3a', '#c366ef', '#ed719f', '#1e0603', '#fff2e8' ]
function lab(hex)
{
    const c = new THREE.Color(hex), f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116      // THREE.Color holds linear values
    const x = f((c.r * 0.4124 + c.g * 0.3576 + c.b * 0.1805) / 0.95047), y = f(c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722), z = f((c.r * 0.0193 + c.g * 0.1192 + c.b * 0.9505) / 1.08883)
    return [ 116 * y - 16, 500 * (x - y), 200 * (y - z) ]
}
const SWATCH_LAB = PALETTE_SWATCHES.map(h => [ h, lab(h) ])
export function nearestSwatch(color)
{
    const l = lab(color)
    let best = null, d = Infinity
    for(const [ h, s ] of SWATCH_LAB) { const k = (l[0] - s[0]) ** 2 * 0.6 + (l[1] - s[1]) ** 2 + (l[2] - s[2]) ** 2; if(k < d) { d = k; best = h } }
    return best
}
export function toPalette(root)
{
    const done = new Set()
    root.traverse(o =>
    {
        if(!o.isMesh || /^Glow/.test(o.name)) return
        let keep = false
        for(let p = o; p; p = p.parent) if(p.name === 'Panel') keep = true
        if(keep) return
        for(const m of Array.isArray(o.material) ? o.material : [ o.material ])
        {
            if(!m || !m.color || done.has(m.uuid)) continue
            done.add(m.uuid)
            m.color.set(nearestSwatch(m.color))
        }
    })
}

// ---------------------------------------------------------------- his label font (Amatic SC, the interactive points' and the signs' type)
let fontLoad = null
export function loadFont(timeout = 2500)
{
    if(fontLoad) return fontLoad
    if(!document.querySelector('link[data-amatic]'))
    {
        const l = document.createElement('link'); l.rel = 'stylesheet'; l.dataset.amatic = ''
        l.href = 'https://fonts.googleapis.com/css2?family=Amatic+SC:wght@700&display=block'
        document.head.appendChild(l)
    }
    fontLoad = Promise.race([ document.fonts.load('700 64px "Amatic SC"').catch(() => null), new Promise(r => setTimeout(r, timeout)) ])
    return fontLoad
}
export const FONT = '"Amatic SC", system-ui, sans-serif'

// ---------------------------------------------------------------- signposts
// A post with plank arrows, one per place, each pointing toward its place, its one-word name in his label type.
// boards: [ { text, yaw } ] with yaw the direction the arrow points (world: x = cos, z = -sin). Colours from his palette.
const SIGN = { post: '#574e37', plank: '#ebd1a3', edge: '#988165', ink: '#4a413c', h: 0.46, top: 2.7, gap: 0.56 }
export function makeSignpost(x, z, boards)
{
    const g = Game.getInstance(), y = g.stage.height(x, z)
    const group = new THREE.Group(); group.position.set(x, y, z)
    const wood = new THREE.MeshLambertMaterial({ color: SIGN.post }), edge = new THREE.MeshLambertMaterial({ color: SIGN.edge })
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, SIGN.top + 0.35, 0.18), wood)
    post.position.y = (SIGN.top + 0.35) / 2; group.add(post)
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.1, 0.26), edge); cap.position.y = SIGN.top + 0.4; group.add(cap)
    // every board's text on one canvas, a row each, so all the faces share one material (Game.js merges them into one draw)
    const H = 96, font = `700 78px ${FONT}`, c = document.createElement('canvas'), ctx = c.getContext('2d')
    ctx.font = font
    const widths = boards.map(b => Math.ceil(ctx.measureText(b.text).width) + 56), W = Math.max(...widths)
    c.width = W; c.height = H * boards.length
    boards.forEach((b, i) =>
    {
        ctx.fillStyle = SIGN.plank; ctx.fillRect(0, i * H, W, H)                    // the whole row: nothing dark bleeds in at a distance
        ctx.font = font; ctx.fillStyle = SIGN.ink; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(b.text, widths[i] / 2, i * H + H / 2 + 4)
    })
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
    const face = new THREE.MeshLambertMaterial({ map: tex })
    boards.forEach((b, i) =>
    {
        // its length follows its text's width
        const w = widths[i], len = SIGN.h * w / H, tip = SIGN.h * 0.5
        // the plank: a box with a pointed end, from the post outward along +x
        const shape = new THREE.Shape()
        shape.moveTo(0, - SIGN.h / 2); shape.lineTo(len, - SIGN.h / 2); shape.lineTo(len + tip, 0); shape.lineTo(len, SIGN.h / 2); shape.lineTo(0, SIGN.h / 2); shape.closePath()
        const plank = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false }).translate(0, 0, - 0.035), edge)
        const arm = new THREE.Group(); arm.rotation.y = b.yaw; arm.position.y = SIGN.top - i * SIGN.gap
        plank.position.x = 0.1; arm.add(plank)
        // this board's row of the canvas (flipY: v runs bottom-up)
        const geo = new THREE.PlaneGeometry(len, SIGN.h * 0.9), uv = geo.attributes.uv, n = boards.length
        for(let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * w / W, (n - 1 - i + uv.getY(k)) / n)
        for(const side of [ 1, - 1 ])
        {
            const p = new THREE.Mesh(geo, face)
            p.position.set(0.1 + len / 2, 0, side * 0.037); if(side < 0) p.rotation.y = Math.PI
            arm.add(p)
        }
        group.add(arm)
    })
    group.traverse(o => { if(o.isMesh) { o.castShadow = true; o.receiveShadow = true } })
    g.scene.add(group)
    g.objects.add(null, { type: 'fixed', colliders: [ { shape: 'cuboid', parameters: [ 0.12, SIGN.top / 2 + 0.2, 0.12 ], position: { x, y: y + SIGN.top / 2 + 0.2, z } } ] })
    if(g.look) g.look.convert(group)
    return group
}
