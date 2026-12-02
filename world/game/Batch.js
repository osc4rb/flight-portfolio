/* Batch.js — merges static meshes that share a material into one mesh, so they cost one draw call (and one in the
   shadow pass) instead of one each. Only direct children of `group` with no children of their own are merged. */
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../engine/Game.js'

export function batch(group, materials)
{
    for(const material of materials)
    {
        const list = group.children.filter(m => m.isMesh && !m.isInstancedMesh && m.material === material && !m.children.length)
        if(list.length < 2) continue
        const names = Object.keys(list[0].geometry.attributes).filter(n => list.every(m => m.geometry.attributes[n]))
        const geos = list.map(m =>
        {
            m.updateMatrixWorld()
            let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
            for(const n of Object.keys(g.attributes)) if(!names.includes(n)) g.deleteAttribute(n)
            g.applyMatrix4(m.matrixWorld)                    // the group sits at the origin, so world = group space
            return g
        })
        const merged = mergeGeometries(geos)
        if(!merged) continue
        const first = list[0], mesh = new THREE.Mesh(merged, material)
        mesh.castShadow = list.some(m => m.castShadow); mesh.receiveShadow = list.some(m => m.receiveShadow)
        Object.assign(mesh.userData, first.userData)
        for(const m of list) { group.remove(m); m.geometry.dispose() }
        geos.forEach(g => g.dispose())
        group.add(mesh)
    }
}

/* mergeStatic: the same for a whole placed model (a building of 20 to 120 parts). Every mesh under `root` that shares a
   material, its shadow flags and its vertex layout with others becomes one mesh in root's own space, so a building costs
   one draw per material, in the view and in the shadow pass, and fewer objects to walk each frame. Parts whose material is
   a plain colour (Look tags it `userData.bake`) have that colour written into their vertices and share one material per
   model (Look.bakedMaterial), so most of a model becomes a single draw. Left alone: anything whose name (or an
   ancestor's, below root) matches `live` (doors, lamps, screens, moving parts), instanced and skinned meshes, meshes with
   children, mirrored meshes and multi-material ones. Run it after Look has converted the materials and before anything
   copies a material per mesh (Juice.addTarget). The source geometries are shared with other copies of the model, so
   they are not disposed. */
const BAKED = 'baked'
function bakeGeometry(geo, b)
{
    const out = new THREE.BufferGeometry(), n = geo.attributes.position.count
    const f32 = (a) => { const o = new Float32Array(n * 3); for(let i = 0; i < n; i++) { o[i * 3] = a.getX(i); o[i * 3 + 1] = a.getY(i); o[i * 3 + 2] = a.getZ(i) } return new THREE.BufferAttribute(o, 3) }
    out.setAttribute('position', f32(geo.attributes.position))
    out.setAttribute('normal', f32(geo.attributes.normal))
    const col = new Float32Array(n * 3), src = b.vc ? geo.attributes.color : null, c = b.color
    for(let i = 0; i < n; i++) { col[i * 3] = c.r * (src ? src.getX(i) : 1); col[i * 3 + 1] = c.g * (src ? src.getY(i) : 1); col[i * 3 + 2] = c.b * (src ? src.getZ(i) : 1) }
    out.setAttribute('color', new THREE.BufferAttribute(col, 3))
    if(geo.index) out.setIndex(Array.from(geo.index.array))
    return out
}
export function mergeStatic(root, live, { bake = true } = {})
{
    root.updateMatrixWorld(true)
    const look = Game.getInstance().look
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), groups = new Map(), m = new THREE.Matrix4()
    const noop = THREE.Object3D.prototype.onBeforeRender
    const walk = (o, isLive) =>
    {
        for(const c of o.children)
        {
            const l = isLive || (live && live.test(c.name || ''))
            if(!l && c.isMesh && !c.isInstancedMesh && !c.isSkinnedMesh && !c.children.length && c.visible && !Array.isArray(c.material)
                && c.geometry && c.geometry.attributes.position && !Object.keys(c.geometry.morphAttributes).length && c.onBeforeRender === noop)
            {
                m.multiplyMatrices(inv, c.matrixWorld)
                if(m.determinant() <= 0) continue
                const geo = c.geometry, b = bake && look && c.material.userData.bake && geo.attributes.normal ? c.material.userData.bake : null
                const material = b ? look.bakedMaterial(root, b) : c.material
                const layout = b ? BAKED + !!geo.index : Object.keys(geo.attributes).sort().map(n => { const a = geo.attributes[n]; return n + a.itemSize + a.array.constructor.name + a.normalized }).join()
                const key = [ material.uuid, c.castShadow, c.receiveShadow, c.renderOrder, c.layers.mask, c.frustumCulled, b ? BAKED : layout, JSON.stringify(c.userData) ].join('|')
                if(!groups.has(key)) groups.set(key, [])
                groups.get(key).push({ c, m: m.clone(), b, material })
            }
            if(c.children.length) walk(c, l)
        }
    }
    walk(root, false)
    let merged = 0
    for(const list of groups.values())
    {
        if(list.length < 2) continue
        const indexed = list.every(({ c }) => c.geometry.index)
        const geos = list.map(({ c, m, b }) =>
        {
            let g = b ? bakeGeometry(c.geometry, b) : c.geometry.clone()
            if(!indexed && g.index) { const t = g.toNonIndexed(); g.dispose(); g = t }
            g.morphAttributes = {}; g.applyMatrix4(m); return g
        })
        const geometry = mergeGeometries(geos)
        geos.forEach(g => g.dispose())
        if(!geometry) continue
        const first = list[0].c, mesh = new THREE.Mesh(geometry, list[0].material)
        mesh.name = 'merged'
        mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.renderOrder = first.renderOrder
        mesh.layers.mask = first.layers.mask; mesh.frustumCulled = first.frustumCulled
        Object.assign(mesh.userData, first.userData)
        for(const { c } of list) c.removeFromParent()
        root.add(mesh)
        merged += list.length - 1
    }
    return merged
}

/* instance: copies of one part (same geometry and material) that each move on their own, such as the explosive crates,
   drawn as one InstancedMesh. Each copy stays where it was as an invisible handle that physics moves; before every frame
   (Game.js, tick 997) its world matrix is copied into its instance, or a zero scale while it is out of the scene. */
export function instance(scene, meshes)
{
    const groups = new Map()
    for(const m of meshes)
    {
        const key = [ m.geometry.uuid, m.material.uuid, m.castShadow, m.receiveShadow ].join()
        if(!groups.has(key)) groups.set(key, [])
        groups.get(key).push(m)
    }
    const out = []
    for(const list of groups.values())
    {
        if(list.length < 2) continue
        const first = list[0], mesh = new THREE.InstancedMesh(first.geometry, first.material, list.length)
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage)
        mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow; mesh.frustumCulled = false; mesh.name = 'instanced'
        for(const m of list) m.visible = false
        scene.add(mesh)
        const zero = new THREE.Matrix4().makeScale(0, 0, 0), a = mesh.instanceMatrix.array
        const sync = () =>
        {
            let changed = false
            list.forEach((m, i) =>
            {
                let o = m.parent, on = true
                while(o && o !== scene) { if(!o.visible) { on = false; break } o = o.parent }
                if(on && o === scene) m.updateWorldMatrix(true, false)
                const e = (on && o === scene ? m.matrixWorld : zero).elements
                for(let k = 0; k < 16; k++) if(a[i * 16 + k] !== e[k]) { a.set(e, i * 16); changed = true; break }
            })
            if(changed) mesh.instanceMatrix.needsUpdate = true          // sent only when a copy moved (most sleep)
        }
        sync()
        out.push({ mesh, sync })
    }
    return out
}
