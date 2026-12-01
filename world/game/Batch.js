/* Batch.js — merges static meshes that share a material into one mesh, so they cost one draw call (and one in the
   shadow pass) instead of one each. Only direct children of `group` with no children of their own are merged. */
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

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
   one draw per material, in the view and in the shadow pass, and fewer objects to walk each frame. Left alone: anything
   whose name (or an ancestor's, below root) matches `live` (doors, lamps, screens, moving parts), instanced and skinned
   meshes, meshes with children, mirrored meshes and multi-material ones. Run it after Look has converted the materials
   and before anything copies a material per mesh (Juice.addTarget). The source geometries are shared with other
   copies of the model, so they are not disposed. */
export function mergeStatic(root, live)
{
    root.updateMatrixWorld(true)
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
                const geo = c.geometry, layout = Object.keys(geo.attributes).sort().map(n => { const a = geo.attributes[n]; return n + a.itemSize + a.array.constructor.name + a.normalized }).join()
                const key = [ c.material.uuid, c.castShadow, c.receiveShadow, c.renderOrder, c.layers.mask, c.frustumCulled, layout, JSON.stringify(c.userData) ].join('|')
                if(!groups.has(key)) groups.set(key, [])
                groups.get(key).push({ c, m: m.clone() })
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
        const geos = list.map(({ c, m }) => { const g = indexed ? c.geometry.clone() : (c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone()); g.morphAttributes = {}; g.applyMatrix4(m); return g })
        const geometry = mergeGeometries(geos)
        geos.forEach(g => g.dispose())
        if(!geometry) continue
        const first = list[0].c, mesh = new THREE.Mesh(geometry, first.material)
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
