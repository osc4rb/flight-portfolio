/* Detail.js — real ground photographs for the terrain: grass, sand, rock and asphalt from Poly Haven (CC0), resized to 512 px
   (world/textures/). Look.js multiplies the terrain's vertex colours by how much lighter or darker each photo is than
   its own average, so the island keeps its palette and gains real grain. Each has `mean`, its average linear luminance.
   A texture that fails to load is left out and the terrain stays as it was. */
import * as THREE from 'three/webgpu'

const NAMES = [ 'grass', 'sand', 'rock', 'asphalt' ]
const lin = c => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4) }

export async function loadDetail()
{
    const out = {}
    await Promise.all(NAMES.map(name => new Promise(done =>
    {
        const img = new Image()
        img.onload = () =>
        {
            const c = document.createElement('canvas'); c.width = c.height = 32
            const x = c.getContext('2d'); x.drawImage(img, 0, 0, 32, 32)
            const d = x.getImageData(0, 0, 32, 32).data
            let s = 0; for(let i = 0; i < d.length; i += 4) s += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2])
            const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true
            out[name] = { texture: t, mean: s / (d.length / 4) }
            done()
        }
        img.onerror = () => done()
        img.src = new URL('../textures/' + name + '.jpg', import.meta.url).href
    })))
    return NAMES.every(n => out[n]) ? out : null
}
