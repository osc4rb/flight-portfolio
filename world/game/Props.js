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
import { cloudGeometry, leafFacing } from './Foliage.js'

const mulberry = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 }
const UP = new THREE.Vector3(0, 1, 0)

// his palette is read with nearest filtering and no mipmaps, or the neighbouring swatches bleed into each other
function crisp(material)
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
            mesh.instanceMatrix.setUsage(fixed ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage)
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
        for(const name in species)
        {
            const list = items.filter(t => t.sp === name); if(!list.length) continue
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
            const group = { bodies, leaves, clusters, K, quats: [] }
            const c = new THREE.Color()
            list.forEach((t, slot) =>
            {
                this.at.set(t.i, { group, slot })
                c.setRGB(1, 1, 1).offsetHSL((R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.14)
                for(let k = 0; k < K; k++) { group.quats.push(leafFacing(toward, R() * Math.PI * 2)); leaves.setColorAt(slot * K + k, c) }
            })
            for(const mesh of [ bodies, leaves ])
            {
                mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false
                mesh.castShadow = true; mesh.receiveShadow = true
                g.scene.add(mesh)
            }
            this.groups.push(group)
        }
        const flag = pick => ({ set needsUpdate(v) { if(v) for(const grp of this.groups) grp[pick].instanceMatrix.needsUpdate = true }, groups: this.groups })
        this.trunk = { setMatrixAt: (i, m) => this.setBody(i, m), instanceMatrix: flag('bodies') }
        this.crown = { setMatrixAt: (i, m) => this.setLeaves(i, m), instanceMatrix: flag('leaves') }

        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3()
        for(const t of items) { m.compose(p.set(t.x, t.y, t.z), q.setFromAxisAngle(UP, t.rot), s.setScalar(t.s)); this.setBody(t.i, m); this.setLeaves(t.i, m) }
        for(const grp of this.groups) { grp.bodies.instanceMatrix.needsUpdate = true; grp.leaves.instanceMatrix.needsUpdate = true }
    }

    setBody(i, m)
    {
        const a = this.at.get(i); if(a) a.group.bodies.setMatrixAt(a.slot, m)
    }

    setLeaves(i, m)
    {
        const a = this.at.get(i); if(!a) return
        const { group, slot } = a, size = m.getMaxScaleOnAxis()
        this._p = this._p || new THREE.Vector3(); this._m = this._m || new THREE.Matrix4(); this._s = this._s || new THREE.Vector3()
        for(let k = 0; k < group.K; k++)
        {
            const c = group.clusters[k]
            this._p.copy(c.pos).applyMatrix4(m)
            this._m.compose(this._p, group.quats[slot * group.K + k], this._s.setScalar(size * c.scale))
            group.leaves.setMatrixAt(slot * group.K + k, this._m)
        }
    }
}

// ---------------------------------------------------------------- bushes (his Bushes.js: one leaf clump each)
// spots: [ [ x, y, z, size ] ] with y the ground there
export function makeBushes(toward, spots, colors)
{
    const g = Game.getInstance(), R = mulberry(23)
    const mat = new THREE.MeshLambertMaterial({ color: '#4f9a4a' }); mat.userData.foliage = true
    const mesh = new THREE.InstancedMesh(cloudGeometry(), mat, spots.length)
    mesh.userData.foliageColors = colors
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color()
    spots.forEach(([ x, y, z, size ], i) =>
    {
        m.compose(p.set(x, y + 0.45 * size, z), leafFacing(toward, R() * Math.PI * 2), s.setScalar(size))
        mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.setRGB(1, 1, 1).offsetHSL((R() - 0.5) * 0.06, 0, (R() - 0.5) * 0.12))
    })
    mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true
    g.scene.add(mesh)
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
