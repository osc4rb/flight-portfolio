/* Ground.js — the terrain data map, after folio-2025's terrain texture (Bruno Simon, MIT; his Terrain.js and
   World/Floor.js read it the same way). One RGBA texture over our terrain's whole extent:
     R  slab path mask (painted from the road network: Stage.setRoads)
     G  grass amount (0 on sand and under water)
     B  water depth, 0 at the shore to 1 about 3.6 m down (his sand, teal, deep-blue gradient reads it)
   His real map is a painted image; ours is made at load from our height function and the road polylines.
   Also here: a small tileable noise (the slab edges) and his slab texture (world/bruno/floor/slabs.png). */
import * as THREE from 'three/webgpu'

export const GROUND_RES = 1024
const SEA = - 0.4, DEPTH = 3.6

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// a Catmull-Rom curve through the control points, sampled about every `step` metres
export function curve(pts, step = 2.5)
{
    const out = []
    for(let i = 0; i < pts.length - 1; i++)
    {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)]
        const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
        for(let k = 0; k < n; k++)
        {
            const t = k / n, t2 = t * t, t3 = t2 * t
            out.push([ 0, 1 ].map(c => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3)))
        }
    }
    out.push(pts[pts.length - 1].slice())
    return out
}

// the map: roads = [{ points, width }], discs = [{ x, z, r }] (the plaza), height(x, z), coastR(x, z), grassMask(x, z) (0 sand to 1
// grass, Stage.grassMask: his grass islands on sand)
export function buildGround({ roads, discs = [], height, coastR, TE, grassMask = null })
{
    const RES = GROUND_RES, k = RES / (2 * TE)
    // paths painted white on black with a little blur, then read back as the R channel
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = RES
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, RES, RES)
    ctx.filter = 'blur(1.1px)'
    ctx.strokeStyle = ctx.fillStyle = '#fff'; ctx.lineCap = ctx.lineJoin = 'round'
    for(const r of roads)
    {
        ctx.lineWidth = r.width * k
        ctx.beginPath()
        r.points.forEach(([ x, z ], i) => { const px = (x + TE) * k, py = (z + TE) * k; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py) })
        ctx.stroke()
    }
    for(const d of discs) { ctx.beginPath(); ctx.arc((d.x + TE) * k, (d.z + TE) * k, d.r * k, 0, Math.PI * 2); ctx.fill() }
    const paint = ctx.getImageData(0, 0, RES, RES).data

    const data = new Uint8Array(RES * RES * 4)
    for(let j = 0; j < RES; j++) for(let i = 0; i < RES; i++)
    {
        const x = - TE + (i + 0.5) / k, z = - TE + (j + 0.5) / k, h = height(x, z), r = Math.hypot(x, z)
        // grass: land that is not the beach (the beach is the lower ground near the coast) — Grass.js's old sand test, softened
        const grass = smooth(0.05, 0.35, h) * Math.max(1 - smooth(coastR(x, z) - 8, coastR(x, z) - 4, r), smooth(0.9, 1.5, h)) * (grassMask ? grassMask(x, z) : 1)
        const depth = Math.min(1, Math.max(0, (SEA - h) / DEPTH))
        const o = (i + j * RES) * 4
        data[o] = paint[o]; data[o + 1] = Math.round(grass * 255); data[o + 2] = Math.round(depth * 255); data[o + 3] = 255
    }
    const texture = new THREE.DataTexture(data, RES, RES, THREE.RGBAFormat, THREE.UnsignedByteType)
    texture.magFilter = texture.minFilter = THREE.LinearFilter
    texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping
    texture.generateMipmaps = false
    texture.needsUpdate = true

    const path = (x, z) =>
    {
        const i = Math.floor((x + TE) * k), j = Math.floor((z + TE) * k)
        return i < 0 || j < 0 || i >= RES || j >= RES ? 0 : data[(i + j * RES) * 4] / 255
    }
    return { texture, data, RES, TE, path, noise: makeNoise(), slabs: loadSlabs() }
}

// tileable value noise, 128 px, two octaves: the slabs' ragged edge (his perlin noise texture does this in the original)
function makeNoise()
{
    const N = 128, G1 = 8, G2 = 16, rnd = (() => { let s = 1337; return () => { s = Math.imul(s ^ s >>> 15, 2246822519) + 374761393 | 0; return ((s ^ s >>> 13) >>> 0) / 4294967296 } })()
    const grid = (G) => Array.from({ length: G * G }, rnd)
    const g1 = grid(G1), g2 = grid(G2)
    const sample = (g, G, u, v) =>
    {
        const x = u * G, y = v * G, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
        const at = (a, b) => g[(b % G) * G + (a % G)]
        const top = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx, bot = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx
        return top + (bot - top) * sy
    }
    const data = new Uint8Array(N * N * 4)
    for(let y = 0; y < N; y++) for(let x = 0; x < N; x++)
    {
        const v = Math.round(255 * (sample(g1, G1, x / N, y / N) * 0.65 + sample(g2, G2, x / N, y / N) * 0.35)), o = (x + y * N) * 4
        data[o] = data[o + 1] = data[o + 2] = v; data[o + 3] = 255
    }
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType)
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true
    return t
}

// his slab texture: a mask read through .r; it only shows once the file has loaded
function loadSlabs()
{
    const t = new THREE.TextureLoader().load('bruno/floor/slabs.png')
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.colorSpace = THREE.NoColorSpace
    t.anisotropy = 4
    return t
}
