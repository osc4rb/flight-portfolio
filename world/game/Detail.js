/* Detail.js — real ground photographs for the terrain: grass, sand, rock and asphalt from Poly Haven (CC0), resized to 512 px
   (world/textures/). Look.js multiplies the terrain's vertex colours by how much lighter or darker each photo is than
   its own average, so the island keeps its palette and gains real grain. Each has `mean`, its average linear luminance.
   A texture that fails to load is left out and the terrain stays as it was. */
import * as THREE from 'three/webgpu'

const NAMES = [ 'grass', 'sand', 'rock', 'asphalt' ]
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }

// the average linear luminance of a 32 px copy of the picture
function meanOf(ctx, picture)
{
    ctx.drawImage(picture, 0, 0, 32, 32)
    const d = ctx.getImageData(0, 0, 32, 32).data
    let s = 0; for(let i = 0; i < d.length; i += 4) s += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2])
    return s / (d.length / 4)
}
const meanHere = (img) => { const c = document.createElement('canvas'); c.width = c.height = 32; return meanOf(c.getContext('2d'), img) }

// the same, read back in a worker: on the main thread the read-back waits for the GPU, which is busy starting up while
// the world loads (about a second for the four). The worker's canvas gives the same numbers
// the worker is left idle afterwards, never terminated (and held here, so never collected): ending a worker that drew on
// a canvas waits for the GPU to tear the canvas down, which held the main thread for about a second
let kept = null
function meanWorker()
{
    if(typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') return null
    const url = URL.createObjectURL(new Blob([ `const lin = ${lin.toString()}; ${meanOf.toString()}
        onmessage = (e) => { const c = new OffscreenCanvas(32, 32); postMessage({ id: e.data.id, mean: meanOf(c.getContext('2d'), e.data.bitmap) }); e.data.bitmap.close() }` ], { type: 'text/javascript' }))
    const worker = kept = new Worker(url), jobs = new Map()
    URL.revokeObjectURL(url)
    let next = 0
    worker.onmessage = (e) => { jobs.get(e.data.id).resolve(e.data.mean); jobs.delete(e.data.id) }
    worker.onerror = () => { for(const j of jobs.values()) j.reject(); jobs.clear() }
    return {
        mean: (img) => createImageBitmap(img).then(bitmap => new Promise((resolve, reject) => { const id = next++; jobs.set(id, { resolve, reject }); worker.postMessage({ id, bitmap }, [ bitmap ]) })),
    }
}

export async function loadDetail()
{
    const out = {}, off = meanWorker()
    await Promise.all(NAMES.map(name => new Promise(done =>
    {
        const img = new Image()
        img.onload = () =>
        {
            const keep = (mean) =>
            {
                const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true
                out[name] = { texture: t, mean }
                done()
            }
            if(off) off.mean(img).then(keep, () => keep(meanHere(img)))
            else keep(meanHere(img))
        }
        img.onerror = () => done()
        img.src = new URL('../textures/' + name + '.jpg', import.meta.url).href
    })))
    return NAMES.every(n => out[n]) ? out : null
}
