/* HouseInteriors.js — a room of its own for every house, built when you go in and thrown away when you leave.
   furnish(group, index, opts) fills an empty THREE.Group with one room, the same for the same house index:
   - a type (living room, bedroom, kitchen, study, studio) and one of 12 named palettes: (index % 5, (7 * index + 3) % 12)
     never repeats for the 43 houses; the layout, the pieces and the small things are then drawn from the index's own
     random numbers
   - drawn like the other interiors: unlit, light baked into vertex colours (a fixed sun, contact shadows under and
     behind things, the window's patch of light on the floor, warm pools round the lamps), so the whole room is ONE
     mesh ("Static") plus the door ("Exit"): two draw calls
   - metres, floor top at y = 0, the room round the origin, walls on the back (-z) and the left (-x), open toward +x
     and +z (the orbit camera's corner), like interior-hangar.glb
   Nodes made: 'Static', 'Exit' (the door out, its own material so Room.js can glow it), 'Focus' (the orbit's centre).
   No text anywhere: books, pictures and screens are blocks of colour. */
import * as THREE from 'three/webgpu'

// ---------------------------------------------------------------- the palettes (sRGB), after real interior schemes
// wall: the room's wall · wall2: the back wall (the accent) · wain: wainscot below 1 m (or null) · floor / floor2 · trim ·
// sofa · accent · wood · plant · art: three picture colours · door
export const PALETTES = [
    { name: 'Scandinavian',  wall: '#ece8df', wall2: '#e3ded2', wain: null,      floor: '#cdb18a', kind: 'wood',    trim: '#f7f4ee', sofa: '#8d9ca6', accent: '#d2a14a', wood: '#cfae80', metal: '#8d8f93', plant: '#55804d', art: ['#d1603d', '#2f4f6f', '#e2b04a'], door: '#e9e4d8' },
    { name: 'Mid-century',   wall: '#e6d8ba', wall2: '#3f6f6c', wain: null,      floor: '#7d4d2c', kind: 'wood',    trim: '#f3ebd7', sofa: '#c9792b', accent: '#b5442c', wood: '#8d5833', metal: '#b9a47a', plant: '#4d7a43', art: ['#c9792b', '#3f6f6c', '#e8d6a5'], door: '#b5442c' },
    { name: 'Japandi',       wall: '#d9d1c1', wall2: '#cbc1ae', wain: null,      floor: '#ad9068', kind: 'wood',    trim: '#efe9dd', sofa: '#625c53', accent: '#2f2f2d', wood: '#917a58', metal: '#3a3a3a', plant: '#5e7b53', art: ['#2f2f2d', '#b8a98f', '#8c6f4e'], door: '#917a58' },
    { name: 'Sage cottage',  wall: '#c9d1bf', wall2: '#b3bea7', wain: '#f1ede2', floor: '#bd9a6c', kind: 'wood',    trim: '#f6f2e8', sofa: '#cdbb9d', accent: '#a85e4a', wood: '#b48b5c', metal: '#8a7a5c', plant: '#4e7646', art: ['#a85e4a', '#6f8f7a', '#e3c98a'], door: '#6f8f7a' },
    { name: 'Navy library',  wall: '#2e3d56', wall2: '#26334b', wain: '#3b2a1e', floor: '#5d3c26', kind: 'wood',    trim: '#d9cdb4', sofa: '#7b302b', accent: '#c9a24a', wood: '#4b301f', metal: '#c9a24a', plant: '#3d6a47', art: ['#c9a24a', '#7b302b', '#d9cdb4'], door: '#7b302b' },
    { name: 'Terracotta',    wall: '#e2bd9f', wall2: '#cf8a62', wain: null,      floor: '#b86c47', floor2: '#c47b55', kind: 'checker', trim: '#f2e6d3', sofa: '#f0e7d8', accent: '#2f6d86', wood: '#7e5532', metal: '#5b4a3a', plant: '#547f45', art: ['#2f6d86', '#f0e7d8', '#cf8a62'], door: '#2f6d86' },
    { name: 'Industrial',    wall: '#8f8d89', wall2: '#757370', wain: null,      floor: '#6b6661', kind: 'concrete', trim: '#3c3a38', sofa: '#5d3f2d', accent: '#d09b2f', wood: '#7e5d3d', metal: '#2f2f31', plant: '#58774b', art: ['#d09b2f', '#2f2f31', '#b5b0a6'], door: '#2f2f31' },
    { name: 'Art deco',      wall: '#e7cdc6', wall2: '#7c9b8d', wain: '#efe3cb', floor: '#5d4838', kind: 'wood',    trim: '#efe3cb', sofa: '#2f5e58', accent: '#d5a94b', wood: '#4d3a2c', metal: '#d5a94b', plant: '#4c7a50', art: ['#d5a94b', '#2f5e58', '#c97d73'], door: '#2f5e58' },
    { name: 'Coastal',       wall: '#e0eaef', wall2: '#a9c5d5', wain: '#ffffff', floor: '#dccaa6', kind: 'wood',    trim: '#ffffff', sofa: '#f2f0e9', accent: '#1f4f7b', wood: '#d0bb96', metal: '#9aa7ae', plant: '#5c8a54', art: ['#1f4f7b', '#e6c27a', '#d8e3e8'], door: '#1f4f7b' },
    { name: 'Dark academia', wall: '#30493c', wall2: '#2a4034', wain: '#4a3223', floor: '#4e301f', kind: 'wood',    trim: '#cbb892', sofa: '#6c3b2b', accent: '#b8943f', wood: '#3f2a1c', metal: '#b8943f', plant: '#527a49', art: ['#b8943f', '#6c3b2b', '#cbb892'], door: '#4a3223' },
    { name: 'Bauhaus',       wall: '#efe9dc', wall2: '#e1ba2e', wain: null,      floor: '#c2b8a4', floor2: '#b3a891', kind: 'checker', trim: '#262626', sofa: '#c33b2d', accent: '#2c509e', wood: '#a8895c', metal: '#262626', plant: '#4f7c48', art: ['#c33b2d', '#2c509e', '#e1ba2e'], door: '#2c509e' },
    { name: 'Provencal',     wall: '#dad4e4', wall2: '#bfb1d3', wain: null,      floor: '#c9b18c', kind: 'wood',    trim: '#f6f2ea', sofa: '#8190b1', accent: '#dfc25b', wood: '#b79a72', metal: '#7a6f5a', plant: '#667f4b', art: ['#dfc25b', '#8190b1', '#f6f2ea'], door: '#8190b1' },
]
export const TYPES = [ 'living', 'bedroom', 'kitchen', 'study', 'studio' ]

const BOOKS = [ '#7a2e2b', '#2f4a6d', '#d0a954', '#3e6b52', '#e4dccb', '#5b3a5e', '#c76b3c', '#2a2a2e', '#8a9a6a', '#b9573f' ]
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const C = h => new THREE.Color(h)
const tone = (c, k) => c.clone().multiplyScalar(k)
const mix = (a, b, t) => a.clone().lerp(b, t)
const WALL_H = 2.8, WALL_T = 0.16

function rng(seed)
{
    let s = seed >>> 0
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296 }
}

// ---------------------------------------------------------------- the builder: primitives with the light baked in
const _p = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _t = new THREE.Vector3()
const _m = new THREE.Matrix4(), _nm = new THREE.Matrix3()
const GEO = {}
const unit = (key, make) => GEO[key] || (GEO[key] = (g => g.index ? g.toNonIndexed() : g)(make()))
const SUN = new THREE.Vector3(0.4, 0.8, 0.45)

class Builder
{
    constructor()
    {
        this.pos = []; this.col = []; this.rects = []; this.lights = []; this.patches = []
        this.m = new THREE.Matrix4(); this.stack = []
    }

    push(x = 0, y = 0, z = 0, ry = 0)
    {
        this.stack.push(this.m)
        this.m = new THREE.Matrix4().compose(_t.set(x, y, z), _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, ry), _s.set(1, 1, 1)).premultiply(this.m)
    }
    pop() { this.m = this.stack.pop() }

    // a unit geometry placed at (cx, cy, cz) with size (sx, sy, sz): o { rx, ry, rz, glow, ao, shadow }
    put(geo, cx, cy, cz, sx, sy, sz, color, o = {})
    {
        _e.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')
        _m.compose(_t.set(cx, cy, cz), _q.setFromEuler(_e), _s.set(sx, sy, sz)).premultiply(this.m)
        _nm.getNormalMatrix(_m)
        const P = geo.attributes.position, N = geo.attributes.normal, glow = o.glow || 0
        let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9
        for(let i = 0; i < P.count; i++)
        {
            _p.fromBufferAttribute(P, i).applyMatrix4(_m); _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize()
            let k
            if(glow) k = glow
            else
            {
                k = 0.74 + 0.32 * (_n.x * SUN.x + _n.y * SUN.y + _n.z * SUN.z)
                if(o.ao !== false && _p.y < 0.4 && _n.y < 0.6) k *= 0.7 + 0.3 * sm(0, 0.4, _p.y)     // contact darkening above the floor
                if(o.fade) k *= 1 - o.fade * (1 - sm(0, 1, (_p.y - o.fy0) / (o.fy1 - o.fy0)))
            }
            this.pos.push(_p.x, _p.y, _p.z); this.col.push(color.r * k, color.g * k, color.b * k)
            if(_p.x < x0) x0 = _p.x; if(_p.x > x1) x1 = _p.x; if(_p.z < z0) z0 = _p.z; if(_p.z > z1) z1 = _p.z
            if(_p.y < y0) y0 = _p.y; if(_p.y > y1) y1 = _p.y
        }
        if(!glow && !o.noShadow && y1 > 0.15)
        {
            if(y0 < 0.3) this.rects.push({ x0, x1, z0, z1, h: clamp(y1, 0.2, 2.1) })
            else if(y0 < 0.95 && y1 < 1.3) this.rects.push({ x0, x1, z0, z1, h: 0.3 })               // a table top: a soft shadow under it
        }
    }

    box(cx, y0, cz, sx, sy, sz, color, o) { this.put(unit('box', () => new THREE.BoxGeometry(1, 1, 1)), cx, y0 + sy / 2, cz, sx, sy, sz, color, o) }
    // r2: the top radius as a fraction of the bottom one
    cyl(cx, y0, cz, r, h, color, o = {}) { const r2 = o.r2 === undefined ? 1 : o.r2; this.put(unit('cyl' + r2, () => new THREE.CylinderGeometry(r2, 1, 1, 14, 1)), cx, y0 + h / 2, cz, r, h, r, color, o) }
    ball(cx, cy, cz, r, color, o = {}) { this.put(unit('ico', () => new THREE.IcosahedronGeometry(1, 1)), cx, cy, cz, r, r * (o.sy || 1), r, color, o) }
    plane(cx, cy, cz, sx, sy, color, o) { this.put(unit('plane', () => new THREE.PlaneGeometry(1, 1)), cx, cy, cz, sx, sy, 1, color, { ao: false, ...o }) }

    light(x, y, z, r, color, k) { _p.set(x, y, z).applyMatrix4(this.m); this.lights.push({ x: _p.x, y: _p.y, z: _p.z, r, color, k }) }

    mesh(name)
    {
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
        g.computeBoundingBox(); g.computeBoundingSphere()
        const m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); m.fog = false
        const mesh = new THREE.Mesh(g, m); mesh.name = name; mesh.userData.keepMaterial = true; mesh.castShadow = mesh.receiveShadow = false
        return mesh
    }
}

// ---------------------------------------------------------------- furniture (local frame: front toward +z, floor y = 0)
function furniture(b, pal, R)
{
    const wood = C(pal.wood), accent = C(pal.accent), sofaC = C(pal.sofa), metal = C(pal.metal), plantC = C(pal.plant), trim = C(pal.trim)
    const dark = new THREE.Color(0.012, 0.012, 0.014)
    const vary = (c, a = 0.1) => tone(c, 1 + (R() - 0.5) * a)
    const art = pal.art.map(C)
    const F = {}

    F.sofa = (x, z, ry, w = 2.1, c = sofaC) =>
    {
        b.push(x, 0, z, ry)
        for(const sx of [ - 1, 1 ]) for(const sz of [ - 1, 1 ]) b.box(sx * (w / 2 - 0.08), 0, sz * 0.34, 0.05, 0.12, 0.05, tone(wood, 0.6))
        b.box(0, 0.1, 0, w, 0.22, 0.9, tone(c, 0.9))
        for(const s of [ - 1, 1 ]) b.box(s * (w / 2 - 0.1), 0.1, 0, 0.2, 0.52, 0.9, vary(c, 0.04))
        b.box(0, 0.3, - 0.36, w - 0.4, 0.55, 0.18, tone(c, 0.95))
        const n = w > 1.7 ? 3 : 2, cw = (w - 0.4) / n
        for(let i = 0; i < n; i++)
        {
            const cx = - (w - 0.4) / 2 + cw * (i + 0.5)
            b.box(cx, 0.32, 0.07, cw - 0.02, 0.15, 0.64, vary(tone(c, 1.06), 0.05))
            b.box(cx, 0.45, - 0.2, cw - 0.04, 0.4, 0.15, vary(tone(c, 1.04), 0.05), { rx: - 0.16 })
        }
        b.pop()
    }
    F.pillow = (x, y, z, ry, col, s = 0.4) => { b.push(x, y, z, ry); b.box(0, 0, 0, s, s * 0.9, 0.12, col, { rx: - 0.25 }); b.pop() }
    F.armchair = (x, z, ry, c = sofaC) =>
    {
        b.push(x, 0, z, ry)
        for(const sx of [ - 1, 1 ]) for(const sz of [ - 1, 1 ]) b.box(sx * 0.34, 0, sz * 0.3, 0.05, 0.14, 0.05, tone(wood, 0.6))
        b.box(0, 0.12, 0, 0.86, 0.22, 0.82, tone(c, 0.92))
        for(const s of [ - 1, 1 ]) b.box(s * 0.38, 0.12, 0.02, 0.14, 0.42, 0.8, vary(c, 0.04))
        b.box(0, 0.3, - 0.32, 0.74, 0.6, 0.18, tone(c, 0.96))
        b.box(0, 0.34, 0.06, 0.6, 0.14, 0.58, tone(c, 1.07))
        b.pop()
    }
    F.table = (x, z, ry, w, d, h, top = wood, round = false) =>
    {
        b.push(x, 0, z, ry)
        if(round) { b.cyl(0, h - 0.04, 0, w / 2, 0.04, top); b.cyl(0, 0, 0, 0.05, h - 0.04, tone(top, 0.7)); b.cyl(0, 0, 0, w * 0.22, 0.03, tone(top, 0.7)) }
        else
        {
            b.box(0, h - 0.04, 0, w, 0.04, d, top)
            for(const sx of [ - 1, 1 ]) for(const sz of [ - 1, 1 ]) b.box(sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.06), 0.05, h - 0.04, 0.05, tone(top, 0.7))
        }
        b.pop()
    }
    F.chair = (x, z, ry, c = wood) =>
    {
        b.push(x, 0, z, ry)
        for(const sx of [ - 1, 1 ]) for(const sz of [ - 1, 1 ]) b.box(sx * 0.18, 0, sz * 0.18, 0.035, 0.43, 0.035, tone(c, 0.75))
        b.box(0, 0.43, 0, 0.42, 0.04, 0.42, c)
        b.box(0, 0.47, - 0.2, 0.42, 0.42, 0.03, c)
        b.box(- 0.19, 0.47, - 0.2, 0.035, 0.42, 0.035, tone(c, 0.75)); b.box(0.19, 0.47, - 0.2, 0.035, 0.42, 0.035, tone(c, 0.75))
        b.pop()
    }
    F.stool = (x, z, h = 0.65, c = wood) =>
    {
        b.cyl(x, h - 0.04, z, 0.17, 0.04, c)
        for(let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; b.box(x + Math.cos(a) * 0.11, 0, z + Math.sin(a) * 0.11, 0.03, h - 0.04, 0.03, tone(c, 0.7)) }
        b.box(x, h * 0.4, z, 0.2, 0.02, 0.2, tone(c, 0.7), { ry: 0.78 })
    }
    F.books = (x0, y, z, w, depth = 0.2, max = 0.28) =>
    {
        let x = x0
        while(x < x0 + w - 0.06)
        {
            const t = 0.022 + R() * 0.03, h = 0.17 + R() * (max - 0.17), c = C(BOOKS[Math.floor(R() * BOOKS.length)])
            if(R() < 0.06) { x += 0.1 + R() * 0.15; continue }              // a gap
            if(x + t > x0 + w - 0.03) break
            const lean = R() < 0.05
            b.box(x + t / 2 + (lean ? 0.04 : 0), y, z, t, h, depth * (0.85 + R() * 0.15), tone(c, 0.9 + R() * 0.2), { rz: lean ? - 0.28 : 0, ao: false, noShadow: true })
            x += t + 0.003
        }
    }
    F.bookshelf = (x, z, ry, w = 0.9, h = 1.9, full = 1) =>
    {
        b.push(x, 0, z, ry)
        const dw = 0.3, wd = tone(wood, 0.92), n = Math.round(h / 0.36)
        b.box(0, 0, - dw / 2 + 0.01, w, h, 0.02, tone(wood, 0.55), { noShadow: true })
        for(const s of [ - 1, 1 ]) b.box(s * (w / 2 - 0.01), 0, 0, 0.02 + 0.005, h, dw, wd)
        b.box(0, 0, 0, w, 0.06, dw, tone(wd, 0.8)); b.box(0, h - 0.02, 0, w + 0.03, 0.03, dw + 0.02, wd)
        for(let i = 1; i < n; i++) b.box(0, i * (h / n), 0, w - 0.02, 0.025, dw - 0.02, wd, { noShadow: true })
        for(let i = 0; i < n; i++)
        {
            const y = i * (h / n) + (i ? 0.025 : 0.06), k = R()
            if(k < full) F.books(- w / 2 + 0.03, y, 0.01, w - 0.06, 0.2, Math.min(0.3, h / n - 0.06))
            else if(k < full + 0.3) { b.cyl(R() * 0.3 - 0.15, y, 0.02, 0.06, 0.2, C('#d9d2c0'), { r2: 0.55 }); b.box(R() * 0.2 + 0.1, y, 0.02, 0.18, 0.12, 0.14, accent) }
        }
        b.pop()
    }
    F.plant = (x, z, kind = 0, s = 1) =>
    {
        const pot = [ C('#b86a44'), C('#e9e4d8'), C('#3b3b3d'), C('#7b7a74') ][Math.floor(R() * 4)], g = vary(plantC, 0.2)
        b.cyl(x, 0, z, 0.15 * s, 0.28 * s, pot, { r2: 0.82 }); b.cyl(x, 0.27 * s, z, 0.13 * s, 0.015, C('#2a2018'), { ao: false })
        if(kind === 0)       // a leafy bush
            for(let i = 0; i < 5; i++) { const a = i * 1.26 + R(), r = 0.1 * s; b.ball(x + Math.cos(a) * r, (0.45 + R() * 0.25) * s, z + Math.sin(a) * r, (0.16 + R() * 0.07) * s, vary(g, 0.3), { sy: 0.85 }) }
        else if(kind === 1)  // a tall tree: a trunk and a crown
        {
            b.cyl(x, 0.27 * s, z, 0.022 * s, 0.9 * s, C('#6b4a2f'))
            for(let i = 0; i < 6; i++) { const a = i * 1.05, r = 0.17 * s; b.ball(x + Math.cos(a) * r, (1.0 + R() * 0.5) * s, z + Math.sin(a) * r, (0.2 + R() * 0.07) * s, vary(g, 0.3), { sy: 0.7 }) }
        }
        else                 // a succulent: flat leaves in a rosette
            for(let i = 0; i < 6; i++) { const a = i * 1.05; b.ball(x + Math.cos(a) * 0.06 * s, 0.34 * s, z + Math.sin(a) * 0.06 * s, 0.07 * s, vary(g, 0.2), { sy: 0.5 }) }
    }
    F.floorLamp = (x, z, c = C('#ffd9a0')) =>
    {
        b.cyl(x, 0, z, 0.13, 0.03, metal); b.box(x, 0.03, z, 0.02, 1.36, 0.02, metal)
        b.cyl(x, 1.3, z, 0.2, 0.28, c, { r2: 0.75, glow: 1.9 }); b.light(x, 1.45, z, 2.4, new THREE.Color(1, 0.74, 0.42), 0.45)
    }
    F.tableLamp = (x, y, z, c = C('#ffd9a0')) =>
    {
        b.cyl(x, y, z, 0.07, 0.02, metal); b.cyl(x, y + 0.02, z, 0.015, 0.18, metal)
        b.cyl(x, y + 0.17, z, 0.11, 0.15, c, { r2: 0.7, glow: 1.9 }); b.light(x, y + 0.3, z, 1.6, new THREE.Color(1, 0.74, 0.42), 0.4)
    }
    F.pendant = (x, z, y = 2.2, c = accent) =>
    {
        b.box(x, y, z, 0.012, WALL_H - y, 0.012, dark, { ao: false })
        b.cyl(x, y - 0.24, z, 0.24, 0.24, mix(c, C('#ffffff'), 0.2), { r2: 0.35, ao: false }); b.cyl(x, y - 0.235, z, 0.2, 0.02, C('#ffe2b0'), { glow: 2, r2: 1 })
        b.light(x, y - 0.3, z, 2.8, new THREE.Color(1, 0.76, 0.45), 0.42)
    }
    // a frame on a wall: `at` the centre across the wall, `y` its middle; drawn in the wall's local frame (+z out of it)
    F.art = (wall, along, y, w, h, style) =>
    {
        const hx = b.hx, hz = b.hz
        wall === 'back' ? b.push(along, 0, - hz, 0) : b.push(- hx, 0, along, Math.PI / 2)
        const fc = R() < 0.5 ? tone(wood, 0.8) : C('#232325'), mat = C('#f1ede3'), y0 = y - h / 2
        b.box(0, y0, 0.02, w, h, 0.04, fc, { ao: false }); b.box(0, y0 + 0.035, 0.042, w - 0.07, h - 0.07, 0.006, mat, { ao: false })
        const iw = w - 0.2, ih = h - 0.2, iy = y0 + 0.1, z = 0.05
        const [ a, c, d ] = art
        if(style === 0) { b.box(- iw * 0.2, iy, z, iw * 0.55, ih, 0.004, a, { ao: false }); b.box(iw * 0.18, iy + ih * 0.15, z + 0.003, iw * 0.5, ih * 0.6, 0.004, c, { ao: false }); b.box(0, iy, z + 0.006, iw * 0.2, ih * 0.35, 0.004, d, { ao: false }) }
        else if(style === 1) { b.box(0, iy, z, iw, ih, 0.004, d, { ao: false }); b.cyl(0, iy + ih * 0.5, z + 0.004, Math.min(iw, ih) * 0.32, 0.004, a, { rx: Math.PI / 2, ao: false }) }
        else if(style === 2) { for(let i = 0; i < 4; i++) b.box(0, iy + i * ih / 4, z, iw, ih / 4 - 0.01, 0.004, [ a, d, c, mix(a, d, 0.5) ][i], { ao: false }) }
        else { b.box(0, iy, z, iw, ih, 0.004, c, { ao: false }); b.box(0, iy, z + 0.003, iw * 0.5, ih * 0.62, 0.004, a, { ao: false }); b.cyl(0, iy + ih * 0.62, z + 0.006, iw * 0.25, 0.004, a, { rx: Math.PI / 2, ao: false }); b.box(0, iy, z + 0.009, iw * 0.2, ih * 0.3, 0.004, d, { ao: false }) }
        b.pop()
    }
    F.rug = (x, z, w, d, c, round = false) =>
    {
        const edge = tone(c, 0.82), o = { ao: false, noShadow: true }
        if(round) { b.cyl(x, 0.008, z, w / 2, 0.012, edge, o); b.cyl(x, 0.02, z, w / 2 - 0.1, 0.012, c, o); b.cyl(x, 0.033, z, w / 2 - 0.4, 0.008, mix(c, trim, 0.4), o) }
        else
        {
            b.box(x, 0.008, z, w, 0.012, d, edge, o); b.box(x, 0.02, z, w - 0.14, 0.012, d - 0.14, c, o)
            const st = mix(c, trim, 0.45); b.box(x, 0.032, z, w - 0.4, 0.008, 0.06, st, o); b.box(x, 0.032, z + d * 0.3, w - 0.4, 0.008, 0.06, st, o); b.box(x, 0.032, z - d * 0.3, w - 0.4, 0.008, 0.06, st, o)
        }
    }
    F.cat = (x, y, z, ry, c) => { b.push(x, y, z, ry); b.ball(0, 0.1, 0, 0.14, c, { sy: 0.65 }); b.ball(0.15, 0.17, 0, 0.075, c); b.box(0.16, 0.2, - 0.04, 0.025, 0.05, 0.025, c); b.box(0.16, 0.2, 0.04, 0.025, 0.05, 0.025, c); b.box(- 0.14, 0.04, 0.03, 0.18, 0.04, 0.04, tone(c, 0.85)); b.pop() }
    F.screen = (x, y, z, w, h, ry, c) =>
    {
        b.push(x, y, z, ry); b.box(0, 0, 0, w, h, 0.035, dark, { ao: false })
        b.plane(0, h / 2, 0.019, w - 0.04, h - 0.04, tone(c, 0.7), { glow: 1.25 })
        for(let i = 0; i < 4; i++) b.plane(- w * 0.18 + R() * 0.05, h * (0.25 + i * 0.16), 0.021, w * (0.25 + R() * 0.3), h * 0.07, mix(c, C('#ffffff'), 0.55), { glow: 1.5 })   // blocks of light, no text
        b.pop()
    }
    F.mug = (x, y, z, c) => { b.cyl(x, y, z, 0.04, 0.09, c, { ao: false }); b.cyl(x, y + 0.085, z, 0.034, 0.004, C('#3a2418'), { ao: false }) }
    F.cabinet = (x, z, ry, w, h, d, c, doors = 2, y0 = 0) =>
    {
        b.push(x, y0, z, ry)
        b.box(0, 0, 0, w, h, d, c, y0 ? { ao: false, noShadow: true } : undefined); if(!y0) b.box(0, 0, 0.015, w - 0.1, 0.1, d, dark, { noShadow: true, ao: false })
        for(let i = 0; i < doors; i++)
        {
            const dx = - w / 2 + w / doors * (i + 0.5)
            b.box(dx, h * 0.1, d / 2 + 0.004, w / doors - 0.03, h * 0.86, 0.02, tone(c, 1.06), { ao: false }); b.box(dx + (i % 2 ? - 1 : 1) * (w / doors / 2 - 0.07), h * 0.5, d / 2 + 0.02, 0.014, 0.12, 0.014, metal, { ao: false })
        }
        b.pop()
    }
    F.metal = metal; F.dark = dark; F.wood = wood
    return F
}

// ---------------------------------------------------------------- the room
function layout(b, F, pal, R, ctx, type)
{
    const { hx, hz } = ctx, wood = F.wood, accent = C(pal.accent), sofaC = C(pal.sofa), art = pal.art.map(C), trim = C(pal.trim), metal = F.metal
    const [ ba, bb ] = ctx.bfree, [ la, lb ] = ctx.lfree
    const rugC = mix(R() < 0.5 ? accent : art[Math.floor(R() * 3)], C(pal.wall), 0.35)
    const win = (wall, c, w, curtain = true) => ctx.windows.push({ wall, c, w, curtain })
    const artStyle = () => Math.floor(R() * 4)
    const cat = R() < 0.4

    if(type === 'living')
    {
        const sw = 1.9 + R() * 0.4, under = R() < 0.5
        const sx = under ? (ba + bb) / 2 - 0.6 : ba + 0.25 + sw / 2
        F.rug(sx + 0.2, 0.55, 3.0, 2.1, rugC, R() < 0.3)
        F.sofa(sx, - hz + 0.47, 0, sw)
        F.pillow(sx - sw * 0.32, 0.5, - hz + 0.7, 0.15, mix(accent, C('#ffffff'), 0.1)); F.pillow(sx + sw * 0.34, 0.5, - hz + 0.7, - 0.2, art[1])
        if(cat) F.cat(sx + sw * 0.1, 0.4, - hz + 0.95, 0.2, C('#cf9d6a'))
        if(under) win('back', sx, Math.min(1.6, sw - 0.1)); else { const wx = (sx + sw / 2 + 0.3 + bb - 0.25) / 2, ww = bb - 0.25 - (sx + sw / 2 + 0.3); if(ww > 0.9) win('back', wx, Math.min(1.5, ww)); else F.art('back', sx, 1.65, 1.0, 0.7, artStyle()) }
        F.table(sx + 0.2, 0.5, 0, 1.1, 0.6, 0.4, tone(wood, 1))
        F.mug(sx + 0.05, 0.4, 0.45, art[0]); F.books(sx + 0.38, 0.4, 0.5, 0.26, 0.18, 0.05)
        F.floorLamp(sx + sw / 2 + 0.35, - hz + 0.4)
        F.armchair(sx + sw / 2 + 1.5, 1.0, - Math.PI / 2 - 0.3, mix(sofaC, accent, 0.5))
        // the left wall: the books, then the television with the chairs turned to it
        const z0 = la + 0.15
        F.bookshelf(- hx + 0.17, z0 + 0.45, Math.PI / 2, 0.9, 1.95)
        if(lb - la > 2.8) { F.bookshelf(- hx + 0.17, z0 + 1.38, Math.PI / 2, 0.9, 1.3, 0.8) }
        const tz = lb - 0.85
        if(tz > z0 + 1.8) { F.cabinet(- hx + 0.22, tz, Math.PI / 2, 1.3, 0.5, 0.42, tone(wood, 0.9)); F.screen(- hx + 0.05, 0.85, tz, 1.1, 0.62, Math.PI / 2, tone(C(pal.accent), 0.6)) }
        else F.art('left', (z0 + lb) / 2 + 0.6, 1.5, 1.0, 0.7, artStyle())
        if(ctx.door === 'back') F.plant(bb + 0.5 > hx ? hx - 0.35 : bb + 0.2, - hz + 0.35, 1, 1)
        F.plant(hx - 0.35, - hz + 0.4, 1, 1.1)
        F.plant(- hx + 0.4, - hz + 0.4, 0, 1)
    }
    else if(type === 'bedroom')
    {
        const bw = [ 1.4, 1.6, 1.8 ][Math.floor(R() * 3)], bx = (ba + bb) / 2 + (R() - 0.5) * 0.6, ds = bw / 2 + 0.36
        const sheet = mix(C(pal.wall), C('#ffffff'), 0.5), duv = mix(R() < 0.5 ? accent : art[1], C('#ffffff'), 0.1)
        F.rug(bx, - hz + 1.5, bw + 1.4, 2.5, rugC, false)
        b.push(bx, 0, - hz + 1.07, 0)
        for(const sx of [ - 1, 1 ]) for(const sz of [ - 1, 1 ]) b.box(sx * (bw / 2 + 0.03), 0, sz * 0.95, 0.06, 0.16, 0.06, tone(wood, 0.7))
        b.box(0, 0.14, 0, bw + 0.1, 0.18, 2.06, tone(wood, 0.95)); b.box(0, 0.32, 0, bw, 0.22, 1.98, sheet)
        b.box(0, 0.2, - 0.98, bw + 0.2, 0.95, 0.07, mix(C(pal.sofa), wood, 0.3))
        b.box(0, 0.54, 0.22, bw + 0.04, 0.09, 1.4, duv); b.box(0, 0.5, 0.7, bw + 0.05, 0.08, 0.34, mix(duv, accent, 0.6))
        const pn = bw > 1.5 ? 2 : 1
        for(let i = 0; i < pn; i++) b.box((i - (pn - 1) / 2) * (bw / pn), 0.54, - 0.7, bw / pn - 0.1, 0.13, 0.36, C('#f3f0e8'), { rx: - 0.12 })
        b.pop()
        F.art('back', bx, 1.7, Math.min(1.5, bw), 0.8, artStyle())
        for(const s of [ - 1, 1 ])
        {
            const nx = bx + s * ds
            if(nx < ba + 0.2 || nx > bb - 0.2) continue
            F.cabinet(nx, - hz + 0.26, 0, 0.5, 0.5, 0.42, tone(wood, 1.05), 1)
            if(s < 0) F.tableLamp(nx, 0.5, - hz + 0.26); else { F.mug(nx, 0.5, - hz + 0.3, art[0]); F.books(nx - 0.16, 0.5, - hz + 0.28, 0.22, 0.2, 0.06) }
        }
        const wx = bx + bw / 2 + 0.36 + 0.9 < bb ? bx + bw / 2 + 0.36 + (bb - bx - bw / 2 - 0.36) / 2 + 0.1 : null
        if(wx !== null && bb - (bx + ds) > 1.0) win('back', wx, Math.min(1.3, bb - (bx + ds) - 0.5)); else if(ba < bx - ds - 1.2) win('back', (ba + bx - ds) / 2, 1.0)
        // the left wall: a wardrobe and a dresser with a mirror
        F.cabinet(- hx + 0.3, la + 0.2 + 0.65, Math.PI / 2, 1.3, 2.05, 0.58, tone(wood, 0.95), 2)
        if(lb - la > 3.3) { F.cabinet(- hx + 0.25, la + 2.05 + 0.6, Math.PI / 2, 1.0, 0.82, 0.46, tone(wood, 1.05), 2); b.push(- hx, 0, la + 2.65, Math.PI / 2); b.box(0, 1.1, 0.03, 0.7, 0.9, 0.03, C('#c9d6dc'), { glow: 1.0 }); b.box(0, 1.07, 0.02, 0.76, 0.96, 0.025, tone(wood, 0.8)); b.pop() }
        F.armchair(hx - 1.2, 1.25, 2.6 + R() * 0.3, mix(sofaC, C('#ffffff'), 0.1))
        F.plant(- hx + 0.4, - hz + 0.4, 1, 1.1); F.plant(hx - 0.4, hz - 0.45, 2, 1.2)
        if(cat) F.cat(bx + 0.3, 0.64, - hz + 2.0, 0.6, C('#5b5b5f'))
    }
    else if(type === 'kitchen')
    {
        const cab = mix(C(pal.wall2), R() < 0.5 ? C('#ffffff') : accent, 0.35), top = mix(C(pal.trim), wood, 0.25), inox = mix(metal, C('#ffffff'), 0.55)
        const mod = 0.6, nm = Math.floor((bb - ba - 0.7) / mod)
        const sinkAt = Math.floor(nm / 2) - (nm > 5 ? 0 : 0)
        let x = ba + 0.15
        // the fridge first, then the units: the sink's one under the window
        b.push(x + 0.38, 0, - hz + 0.37, 0); b.box(0, 0, 0, 0.74, 1.85, 0.72, inox); b.box(0, 1.12, 0.37, 0.7, 0.012, 0.01, dark2(F)); b.box(0.27, 0.8, 0.375, 0.02, 0.6, 0.02, metal); b.box(0.27, 1.25, 0.375, 0.02, 0.45, 0.02, metal); b.pop()
        x += 0.76
        let stoveX = 0, sinkX = 0
        for(let i = 0; i < nm; i++)
        {
            const cx = x + mod * (i + 0.5)
            if(i === sinkAt) sinkX = cx
            if(i === nm - 1 || i === Math.min(nm - 1, sinkAt + 2)) { if(!stoveX) stoveX = cx }
            F.cabinet(cx, - hz + 0.31, 0, mod - 0.005, 0.86, 0.62, cab, 1)
        }
        b.box(x + nm * mod / 2, 0.86, - hz + 0.33, nm * mod + 0.04, 0.04, 0.68, top, { ao: false })
        if(sinkX) { b.box(sinkX, 0.88, - hz + 0.34, 0.5, 0.025, 0.38, mix(inox, F.dark, 0.2)); b.cyl(sinkX, 0.9, - hz + 0.14, 0.012, 0.28, inox); b.box(sinkX, 1.15, - hz + 0.2, 0.012, 0.012, 0.12, inox); win('back', sinkX, Math.min(1.3, mod * 2.2)) }
        if(stoveX)
        {
            b.push(stoveX, 0.9, - hz + 0.33, 0); for(const sx of [ - 1, 1 ]) for(const sz of [ - 1, 1 ]) b.cyl(sx * 0.14, 0, sz * 0.12, 0.085, 0.012, F.dark, { ao: false }); b.pop()
            b.box(stoveX, 1.55, - hz + 0.3, 0.6, 0.12, 0.45, inox); b.box(stoveX, 1.67, - hz + 0.2, 0.28, 0.8, 0.26, inox)
        }
        // wall units on the stretch with no window
        for(let i = 0; i < nm; i++)
        {
            const cx = x + mod * (i + 0.5)
            if(Math.abs(cx - sinkX) < 0.9 || Math.abs(cx - stoveX) < 0.4) continue
            F.cabinet(cx, - hz + 0.18, 0, mod - 0.01, 0.7, 0.34, cab, 1, 1.5)
        }
        // the table, as an island or a dining table with chairs
        F.rug(0.2, 0.9, 2.6, 1.9, mix(rugC, C(pal.wall), 0.3), false)
        const round = R() < 0.4, tx = 0.3, tz = 0.95
        if(round) { F.table(tx, tz, 0, 1.0, 1.0, 0.75, tone(wood, 1), true); for(let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; F.chair(tx + Math.sin(a) * 0.75, tz + Math.cos(a) * 0.75, a + Math.PI, i % 2 ? tone(wood, 0.9) : mix(wood, accent, 0.4)) } }
        else
        {
            F.table(tx, tz, 0, 1.7, 0.9, 0.75, tone(wood, 1))
            for(const s of [ - 1, 1 ]) for(const k of [ - 0.4, 0.4 ]) F.chair(tx + k, tz + s * 0.68, s > 0 ? Math.PI : 0, k > 0 ? tone(wood, 0.9) : mix(wood, accent, 0.4))
        }
        b.cyl(tx, 0.75, tz, 0.07, 0.15, art[0], { r2: 0.8 }); for(let i = 0; i < 3; i++) b.ball(tx + (i - 1) * 0.03, 0.97 + i * 0.02, tz, 0.09, mix(C(pal.plant), art[1], 0.2 * i), { sy: 0.9 })     // a vase with a few leaves
        F.pendant(tx, tz, 2.15, accent)
        // the left wall: a tall cupboard and a shelf of jars
        F.cabinet(- hx + 0.3, la + 0.65, Math.PI / 2, 1.0, 2.0, 0.56, cab, 2)
        if(lb - la > 3.2) { b.push(- hx, 0, la + 2.4, Math.PI / 2); b.box(0, 1.35, 0.1, 1.2, 0.04, 0.22, wood); for(let i = 0; i < 4; i++) b.cyl(- 0.45 + i * 0.3, 1.39, 0.1, 0.07, 0.18, [ art[0], art[1], art[2], C('#e9e4d8') ][i], { r2: 0.9 }); b.box(0, 0.0 + 1.62, 0.1, 1.2, 0.04, 0.22, wood); F.books(- 0.5, 1.66, 0.1, 0.8, 0.16, 0.22); b.pop() }
        F.plant(hx - 0.4, - hz + 0.45, 1, 1.0)
    }
    else if(type === 'study')
    {
        const dx = (ba + bb) / 2 + (R() - 0.5) * 0.4, big = bb - ba > 5
        // the desk under the window, its chair turned away from the camera
        F.rug(dx, 0.6, 2.3, 1.7, rugC, R() < 0.35)
        b.push(dx, 0, - hz + 0.4, 0)
        b.box(0, 0.7, 0, 1.5, 0.045, 0.7, tone(wood, 1.05))
        b.box(- 0.62, 0, 0, 0.4, 0.7, 0.62, tone(wood, 0.85)); for(let i = 0; i < 3; i++) { b.box(- 0.62, 0.05 + i * 0.22, 0.311, 0.36, 0.17, 0.01, tone(wood, 1.0), { ao: false }); b.box(- 0.62, 0.12 + i * 0.22, 0.32, 0.12, 0.012, 0.012, metal, { ao: false }) }
        b.box(0.7, 0, - 0.28, 0.05, 0.7, 0.05, tone(wood, 0.7)); b.box(0.7, 0, 0.28, 0.05, 0.7, 0.05, tone(wood, 0.7)); b.box(- 0.2, 0, 0.3, 0.05, 0.7, 0.05, tone(wood, 0.7))
        b.pop()
        const sc = tone(C('#59a5d8'), 0.7)
        F.screen(dx + 0.15, 0.75, - hz + 0.3, 0.6, 0.34, 0, sc)
        b.box(dx + 0.15, 0.745, - hz + 0.3, 0.14, 0.02, 0.12, metal); b.box(dx + 0.15, 0.73, - hz + 0.3, 0.03, 0.15, 0.03, metal)
        b.box(dx + 0.12, 0.735, - hz + 0.62, 0.38, 0.015, 0.12, C('#2a2a2d'), { ao: false }); F.mug(dx + 0.65, 0.735, - hz + 0.55, accent)
        b.box(dx - 0.45, 0.735, - hz + 0.5, 0.22, 0.04, 0.3, C('#e9e4d8'), { ry: 0.2 }); b.box(dx - 0.45, 0.775, - hz + 0.5, 0.2, 0.025, 0.28, art[0], { ry: - 0.1 })
        F.tableLamp(dx - 0.65, 0.745, - hz + 0.2, mix(accent, C('#ffffff'), 0.3))
        F.chair(dx + 0.2, - hz + 1.15, Math.PI * 0.9 + R() * 0.3, tone(sofaC, 0.9))
        win('back', dx + 0.15, 1.5)
        // the left wall: two big bookcases and a ladder
        F.bookshelf(- hx + 0.17, la + 0.65, Math.PI / 2, 1.0, 2.2); if(lb - la > 2.4) F.bookshelf(- hx + 0.17, la + 1.7, Math.PI / 2, 1.0, 2.2)
        if(lb - la > 3.4) { F.bookshelf(- hx + 0.17, la + 2.75, Math.PI / 2, 0.9, 1.5, 0.7); }
        if(big) F.bookshelf(bb - 0.55, - hz + 0.17, 0, 0.9, 2.0)
        F.armchair(hx - 1.4, 0.2, - Math.PI / 2 - 0.6, mix(sofaC, accent, 0.3)); F.floorLamp(hx - 0.7, - 0.9)
        F.table(hx - 0.9, - 1.0 + 0.2, 0, 0.45, 0.45, 0.5, tone(wood, 0.9), true)
        // a globe
        b.cyl(- hx + 1.4, 0, - hz + 0.5, 0.12, 0.03, wood); b.cyl(- hx + 1.4, 0.03, - hz + 0.5, 0.012, 0.9, wood); b.ball(- hx + 1.4, 1.1, - hz + 0.5, 0.17, mix(C('#3b6c9a'), C('#6aa06a'), 0.3))
        F.plant(hx - 0.4, - hz + 0.4, 1, 1.0)
    }
    else   // studio: an easel, a workbench, a pegboard
    {
        const bx0 = ba + 1.1
        F.rug(0.2, 0.5, 3.3, 2.4, mix(C('#e9e4d8'), C(pal.wall), 0.3), false)
        for(let i = 0; i < 14; i++) b.box(- 1.2 + R() * 2.6, 0.03, - 0.3 + R() * 2.2, 0.06 + R() * 0.2, 0.004, 0.06 + R() * 0.15, art[Math.floor(R() * 3)], { ry: R() * 3, ao: false, noShadow: true })    // paint on the drop cloth
        // the bench along the back wall, with a pegboard above it
        const bl = Math.min(2.6, bb - ba - 1.0)
        b.push(bx0 + bl / 2 - 0.5, 0, - hz + 0.38, 0)
        b.box(0, 0.86, 0, bl, 0.06, 0.74, tone(wood, 1.0)); for(const s of [ - 1, 1 ]) { b.box(s * (bl / 2 - 0.06), 0, - 0.3, 0.06, 0.86, 0.06, tone(wood, 0.75)); b.box(s * (bl / 2 - 0.06), 0, 0.3, 0.06, 0.86, 0.06, tone(wood, 0.75)) }
        b.box(0, 0.3, 0, bl - 0.12, 0.03, 0.7, tone(wood, 0.8)); b.pop()
        for(let i = 0; i < 4; i++) b.cyl(bx0 - 0.3 + i * 0.2, 0.92, - hz + 0.3, 0.045, 0.1, art[i % 3], { r2: 0.95 })
        b.box(bx0 + 1.0, 0.92, - hz + 0.5, 0.3, 0.16, 0.2, tone(metal, 1.3)); b.box(bx0 + 1.45, 0.92, - hz + 0.3, 0.36, 0.1, 0.3, accent)
        b.box(bx0 + bl / 2 - 0.5, 1.35, - hz + 0.01, bl, 0.8, 0.02, tone(wood, 0.9), { ao: false })
        for(let i = 0; i < 9; i++) { const px = bx0 + 0.1 + i * (bl / 9); b.box(px - bl / 2 + 0.55 - 0.5 + bl / 2 - 0.55 + 0.5 - 0.5 + 0.5, 1.45 + (i % 3) * 0.17, - hz + 0.04, 0.03, 0.14 + (i % 2) * 0.08, 0.03, [ metal, art[0], art[1], tone(metal, 1.5) ][i % 4], { ao: false, rz: (i % 3 - 1) * 0.5 * 0 }) }
        F.pendant(bx0 + 0.4, - hz + 0.9, 2.1, metal)
        win('back', bx0 + bl + 0.55 + 0.2 < bb ? Math.min(bb - 0.9, bx0 + bl + 0.7) : bx0, 1.2)
        // the easel with a big canvas, a stool and a trolley
        const ex = 0.4 + (R() - 0.5) * 0.5, ez = 0.5
        b.push(ex, 0, ez, 0.3)
        b.box(- 0.3, 0, 0.1, 0.04, 1.8, 0.04, tone(wood, 0.9), { rx: 0.1 }); b.box(0.3, 0, 0.1, 0.04, 1.8, 0.04, tone(wood, 0.9), { rx: 0.1 }); b.box(0, 0, - 0.3, 0.04, 1.7, 0.04, tone(wood, 0.8), { rx: - 0.28 })
        b.box(0, 0.7, 0.06, 0.8, 0.03, 0.08, wood)
        b.box(0, 0.74, 0.1, 0.8, 1.0, 0.03, C('#f3f0e8'))
        b.box(- 0.12, 0.88, 0.122, 0.45, 0.6, 0.004, art[0], { ao: false }); b.box(0.12, 1.0, 0.126, 0.4, 0.5, 0.004, art[1], { ao: false }); b.cyl(0.0, 1.35, 0.13, 0.17, 0.004, art[2], { rx: Math.PI / 2, ao: false })
        b.pop()
        F.stool(ex + 0.9, ez + 0.9, 0.62, tone(wood, 0.9))
        b.box(ex + 1.5, 0, ez + 0.5, 0.45, 0.55, 0.35, tone(metal, 1.4)); for(let i = 0; i < 3; i++) b.cyl(ex + 1.4 + i * 0.1, 0.55, ez + 0.5, 0.035, 0.1, art[i], { r2: 0.9 })
        // along the left wall: crates and a shelf of jars
        const lz = la + 0.55
        for(let i = 0; i < 3; i++) b.box(- hx + 0.3, i * 0.32, lz + (i % 2) * 0.1, 0.55, 0.3, 0.7, tone(wood, 0.85 + i * 0.08), { ry: (i - 1) * 0.06 })
        b.push(- hx, 0, lz + 1.5, Math.PI / 2); b.box(0, 1.2, 0.1, 1.2, 0.04, 0.2, wood); b.box(0, 1.7, 0.1, 1.2, 0.04, 0.2, wood)
        for(let i = 0; i < 5; i++) { b.cyl(- 0.5 + i * 0.25, 1.24, 0.1, 0.06, 0.13 + (i % 2) * 0.05, art[i % 3], { r2: 0.9 }); b.cyl(- 0.5 + i * 0.25, 1.74, 0.1, 0.06, 0.1 + (i % 3) * 0.04, [ C('#e9e4d8'), art[2], art[0] ][i % 3], { r2: 0.9 }) }
        b.pop()
        F.plant(hx - 0.4, - hz + 0.4, 1, 1.1); F.plant(hx - 0.45, hz - 0.45, 0, 1.1)
        F.art('left', lb - 0.8, 1.6, 1.0, 1.0, artStyle())
    }
}
const dark2 = F => F.dark

// ---------------------------------------------------------------- one or two things only this house has
// each: width along the wall, depth, tall (blocks a window), floor (stands free in the room), draw(b, F, pal, R) in the local frame (front +z, centred on the footprint)
const EXTRAS = [
    { name: 'piano', w: 1.5, d: 0.62, tall: true, draw: (b, F, pal) =>
    {
        const wd = tone(C(pal.wood), 0.55)
        b.box(0, 0, 0, 1.5, 1.15, 0.6, wd); b.box(0, 0.74, 0.31, 1.4, 0.04, 0.1, wd); b.box(0, 0.78, 0.29, 1.34, 0.025, 0.2, C('#f1ede0'), { ao: false })
        for(let i = 0; i < 12; i++) b.box(- 0.55 + i * 0.1, 0.8, 0.25, 0.04, 0.02, 0.12, F.dark, { ao: false })
        b.box(0, 1.15, 0.0, 1.54, 0.05, 0.64, tone(wd, 1.2)); b.box(- 0.6, 0, 0.3, 0.05, 0.74, 0.05, wd); b.box(0.6, 0, 0.3, 0.05, 0.74, 0.05, wd)
        F.stool(0, 0.85, 0.5, tone(wd, 1.1))
    } },
    { name: 'guitar', w: 0.5, d: 0.4, tall: false, draw: (b, F, pal) =>
    {
        const body = C(pal.accent), wd = C(pal.wood)
        b.box(0, 0, 0.08, 0.34, 0.03, 0.2, F.dark); b.box(- 0.1, 0, 0, 0.025, 0.5, 0.025, F.dark); b.box(0.1, 0, 0, 0.025, 0.5, 0.025, F.dark)
        b.push(0, 0.08, 0, 0); b.ball(0, 0.22, 0, 0.17, body, { sy: 1.3 }); b.ball(0, 0.46, 0, 0.12, body); b.cyl(0, 0.2, 0.055, 0.045, 0.01, F.dark, { rx: Math.PI / 2, ao: false }); b.box(0, 0.5, 0, 0.045, 0.7, 0.03, tone(wd, 0.7)); b.box(0, 1.15, 0, 0.07, 0.14, 0.03, F.dark); b.pop()
    } },
    { name: 'records', w: 1.1, d: 0.42, tall: false, draw: (b, F, pal) =>
    {
        F.cabinet(0, 0, 0, 1.1, 0.55, 0.4, tone(C(pal.wood), 0.9), 2)
        b.box(- 0.2, 0.55, 0, 0.42, 0.06, 0.34, F.dark); b.cyl(- 0.2, 0.61, 0, 0.14, 0.012, C('#3a3a3d'), { ao: false }); b.cyl(- 0.2, 0.62, 0, 0.04, 0.004, C(pal.accent), { ao: false })
        b.box(0.32, 0.55, 0, 0.2, 0.5, 0.22, tone(C(pal.wood), 0.7)); b.cyl(0.32, 0.72, 0.115, 0.06, 0.01, F.dark, { rx: Math.PI / 2, ao: false })
        for(let i = 0; i < 7; i++) b.box(0.0 + i * 0.012, 0.55, 0.0, 0.01, 0.3, 0.3, [ C('#b9573f'), C('#2f4a6d'), C('#d0a954'), C('#e4dccb') ][i % 4], { ao: false, noShadow: true })
    } },
    { name: 'aquarium', w: 1.1, d: 0.45, tall: false, draw: (b, F, pal) =>
    {
        F.cabinet(0, 0, 0, 1.1, 0.8, 0.42, tone(C(pal.wood), 0.85), 2)
        b.box(0, 0.8, 0, 1.0, 0.5, 0.36, new THREE.Color(0.25, 0.7, 0.9), { glow: 1.5 })
        b.box(0, 0.8, 0.0, 1.06, 0.03, 0.4, F.dark); b.box(0, 1.3, 0, 1.06, 0.03, 0.4, F.dark)
        for(let i = 0; i < 4; i++) b.box(- 0.3 + i * 0.22, 0.95 + (i % 2) * 0.12, 0.19, 0.08, 0.04, 0.01, C('#f08a3c'), { glow: 1.6 })
        b.ball(0.3, 0.85, 0.1, 0.07, C('#3f8a4a'), { glow: 1.1 }); b.ball(- 0.4, 0.86, 0.0, 0.08, C('#3f8a4a'), { glow: 1.1 })
        b.light(0, 1.0, 0.6, 2.0, new THREE.Color(0.3, 0.7, 1.0), 0.35)
    } },
    { name: 'fireplace', w: 1.6, d: 0.45, tall: true, draw: (b, F, pal) =>
    {
        const st = mix(C(pal.wall2), C('#8a8680'), 0.5)
        b.box(0, 0, 0, 1.5, 1.05, 0.4, st); b.box(0, 1.05, 0.02, 1.7, 0.07, 0.46, C(pal.wood)); b.box(0, 0.06, 0.205, 0.9, 0.62, 0.02, F.dark, { ao: false })
        b.plane(0, 0.37, 0.216, 0.8, 0.46, new THREE.Color(1, 0.5, 0.15), { glow: 1.9 }); b.plane(- 0.1, 0.29, 0.218, 0.35, 0.3, new THREE.Color(1, 0.8, 0.3), { glow: 2.1 })
        b.box(0, 0.06, 0.12, 0.7, 0.07, 0.08, C('#4a3020'), { ao: false })
        b.cyl(- 0.5, 1.12, 0, 0.05, 0.22, C(pal.accent), { r2: 0.7 }); b.box(0.42, 1.12, 0.0, 0.24, 0.3, 0.02, C(pal.art[1]))
        b.light(0, 0.45, 0.8, 3.0, new THREE.Color(1, 0.55, 0.2), 0.7)
    } },
    { name: 'bicycle', w: 0.9, d: 0.35, tall: false, draw: (b, F, pal) =>
    {
        const fr = C(pal.accent)
        for(const x of [ - 0.4, 0.4 ]) { b.cyl(x, 0.0, 0, 0.34, 0.03, F.dark, { rx: Math.PI / 2, ao: false }); b.cyl(x, 0.0, 0, 0.3, 0.034, C('#e9e4d8'), { rx: Math.PI / 2, ao: false }); b.cyl(x, 0.0, 0.0, 0.02, 0.05, F.metal, { rx: Math.PI / 2 }) }
        b.box(0.0, 0.2, 0, 0.8, 0.03, 0.03, fr); b.box(0.05, 0.1, 0, 0.5, 0.03, 0.03, fr, { rz: 0.9 }); b.box(0.2, 0.28, 0, 0.03, 0.34, 0.03, fr); b.box(- 0.38, 0.3, 0, 0.03, 0.4, 0.03, fr, { rz: 0.2 }); b.box(- 0.38, 0.62, 0, 0.03, 0.03, 0.4, F.dark)
        b.box(0.2, 0.62, 0, 0.2, 0.05, 0.1, F.dark)
    } },
    { name: 'telescope', w: 0.7, d: 0.7, tall: false, draw: (b, F, pal) =>
    {
        for(let i = 0; i < 3; i++) { const a = i * 2.09; b.box(Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2, 0.025, 1.0, 0.025, F.dark, { rz: Math.cos(a) * 0.2, rx: - Math.sin(a) * 0.2 }) }
        b.cyl(0, 1.0, 0, 0.09, 0.9, C('#e9e4d8'), { rx: 1.05, r2: 0.9 }); b.box(0, 0.98, 0, 0.12, 0.08, 0.12, tone(C(pal.metal), 1.3))
    } },
    { name: 'coats', w: 0.9, d: 0.4, tall: true, draw: (b, F, pal) =>
    {
        const wd = tone(C(pal.wood), 0.8)
        b.box(0, 1.55, - 0.12, 0.9, 0.06, 0.04, wd); for(let i = 0; i < 4; i++) b.cyl(- 0.3 + i * 0.2, 1.5, - 0.08, 0.012, 0.1, F.metal, { rx: Math.PI / 2 })
        b.box(- 0.3, 0.5, - 0.08, 0.28, 1.0, 0.1, C(pal.accent)); b.box(0.1, 0.55, - 0.08, 0.26, 0.95, 0.1, tone(C(pal.sofa), 0.9)); b.box(0.3, 0.9, - 0.08, 0.2, 0.55, 0.1, C(pal.art[2]))
        b.box(0.0, 0, 0.0, 0.8, 0.05, 0.3, wd); for(let i = 0; i < 3; i++) b.box(- 0.2 + i * 0.22, 0.05, 0.0, 0.12, 0.09, 0.26, [ F.dark, C(pal.art[0]), C('#e9e4d8') ][i])
    } },
    { name: 'mat', w: 0.9, d: 2.0, tall: false, floor: true, draw: (b, F, pal) =>
    {
        b.box(0, 0.008, 0, 0.64, 0.02, 1.8, mix(C(pal.accent), C('#ffffff'), 0.1), { ao: false, noShadow: true }); b.cyl(0.45, 0, 0.7, 0.07, 0.3, C(pal.art[1]))
        b.cyl(0.52, 0, - 0.3, 0.06, 0.12, F.dark); b.cyl(0.52, 0, - 0.1, 0.06, 0.12, F.dark)
    } },
    { name: 'sewing', w: 1.2, d: 0.6, tall: false, draw: (b, F, pal) =>
    {
        F.table(0, 0, 0, 1.2, 0.6, 0.75, C(pal.wood))
        b.box(0, 0.75, 0, 0.3, 0.05, 0.2, C('#e9e4d8')); b.box(0.06, 0.8, - 0.02, 0.18, 0.2, 0.08, C('#e9e4d8')); b.box(- 0.03, 1.0, - 0.02, 0.1, 0.03, 0.08, C('#e9e4d8'))
        for(let i = 0; i < 4; i++) b.cyl(0.35 + (i % 2) * 0.08, 0.75 + (i > 1 ? 0.05 : 0), 0.1 - (i % 2) * 0.1, 0.03, 0.05, C(pal.art[i % 3]))
        b.box(- 0.4, 0.75, 0.0, 0.3, 0.06, 0.4, C(pal.art[0]), { ry: 0.3 })
        F.chair(0, 0.65, Math.PI, mix(C(pal.wood), C(pal.accent), 0.3))
    } },
    { name: 'plantshelf', w: 0.9, d: 0.32, tall: true, draw: (b, F, pal) =>
    {
        const wd = C(pal.wood), g = C(pal.plant)
        for(const s of [ - 1, 1 ]) b.box(s * 0.42, 0, 0, 0.03, 1.6, 0.3, tone(wd, 0.9))
        for(let i = 0; i < 4; i++) { b.box(0, 0.05 + i * 0.45, 0, 0.9, 0.03, 0.3, wd); const n = 2 + (i % 2); for(let k = 0; k < n; k++) { const x = - 0.28 + k * (0.56 / (n - 1)); b.cyl(x, 0.08 + i * 0.45, 0, 0.07, 0.12, [ C('#b86a44'), C('#e9e4d8') ][(i + k) % 2], { r2: 0.8 }); b.ball(x, 0.28 + i * 0.45, 0, 0.1, tone(g, 0.85 + 0.1 * k), { sy: 0.9 }) } }
    } },
    { name: 'cushions', w: 1.6, d: 1.6, tall: false, floor: true, draw: (b, F, pal) =>
    {
        b.box(0, 0.008, 0, 1.6, 0.02, 1.6, tone(C(pal.wood), 1.1), { ao: false, noShadow: true })
        b.cyl(- 0.45, 0.03, 0.3, 0.3, 0.14, C(pal.art[0]), { r2: 0.9 }); b.cyl(0.35, 0.03, 0.4, 0.3, 0.14, C(pal.art[1]), { r2: 0.9 }); b.cyl(0.0, 0.03, - 0.4, 0.3, 0.14, C(pal.art[2]), { r2: 0.9 })
        F.table(0.0, 0.0, 0, 0.5, 0.5, 0.3, C(pal.wood), true)
    } },
]

function extras(b, F, pal, R, ctx, index)
{
    const { hx, hz } = ctx, [ ba, bb ] = ctx.bfree, [ la, lb ] = ctx.lfree
    const e1 = index % EXTRAS.length, e2 = (e1 + 5 + Math.floor(R() * 5)) % EXTRAS.length
    const left = ctx.door === 'left'
    const blocked = (x0, x1, z0, z1) =>
    {
        const dx0 = left ? - hx : ctx.dpos - 0.9, dx1 = left ? - hx + 1.7 : ctx.dpos + 0.9, dz0 = left ? ctx.dpos - 0.9 : - hz, dz1 = left ? ctx.dpos + 0.9 : - hz + 1.7   // the door's front stays clear
        if(x1 > dx0 && x0 < dx1 && z1 > dz0 && z0 < dz1) return true
        for(const r of b.rects) if(x1 > r.x0 - 0.12 && x0 < r.x1 + 0.12 && z1 > r.z0 - 0.12 && z0 < r.z1 + 0.12) return true
        return false
    }
    for(const E of [ EXTRAS[e1], EXTRAS[e2] ])
    {
        const tries = []
        if(E.floor) for(let k = 0; k < 30; k++) tries.push({ x: - hx + 1.2 + R() * (ctx.w - 2.4), z: - hz + 1.0 + R() * (ctx.d - 2.6), ry: 0, fw: E.w, fd: E.d })
        else
        {
            for(let x = ba + E.w / 2 + 0.1; x <= bb - E.w / 2; x += 0.2) tries.push({ wall: 'back', x, z: - hz + E.d / 2 + 0.03, ry: 0, fw: E.w, fd: E.d })
            for(let z = la + E.w / 2 + 0.1; z <= lb - E.w / 2; z += 0.2) tries.push({ wall: 'left', x: - hx + E.d / 2 + 0.03, z, ry: Math.PI / 2, fw: E.d, fd: E.w })
            for(let i = tries.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [ tries[i], tries[j] ] = [ tries[j], tries[i] ] }
        }
        for(const t of tries)
        {
            if(blocked(t.x - t.fw / 2, t.x + t.fw / 2, t.z - t.fd / 2, t.z + t.fd / 2)) continue
            if(E.tall && t.wall && ctx.windows.find(q => q.wall === t.wall && Math.abs((t.wall === 'back' ? t.x : t.z) - q.c) < q.w / 2 + E.w / 2 + 0.25)) continue
            b.push(t.x, 0, t.z, t.ry); E.draw(b, F, pal); b.pop()
            ctx.placed.push(E.name)
            break
        }
    }
}

// ---------------------------------------------------------------- the shell: floor, walls, windows, door
function shell(b, pal, R, ctx, type)
{
    const { w, d, hx, hz } = ctx, wallC = C(pal.wall), wall2 = C(pal.wall2), trim = C(pal.trim), floorC = C(pal.floor), floor2 = C(pal.floor2 || pal.floor)
    const sd = ctx.sd, rects = b.rects, lights = b.lights
    // the light at a floor or wall point: contact shadows from the furniture, pools of lamplight, the window's patch
    const patch = ctx.windows.filter(x => x.wall === 'back' || x.wall === 'left')
    const lit = (x, y, z, wallAxis, out) =>
    {
        let k = 1, r = 1, g = 1, bl = 1
        for(const R2 of rects)
        {
            const sx = sd[0] * R2.h * 0.5, sz = sd[1] * R2.h * 0.5
            const rx0 = R2.x0 + Math.min(0, sx), rx1 = R2.x1 + Math.max(0, sx), rz0 = R2.z0 + Math.min(0, sz), rz1 = R2.z1 + Math.max(0, sz)
            const dx = Math.max(rx0 - x, 0, x - rx1), dz = Math.max(rz0 - z, 0, z - rz1)
            if(wallAxis)       // on a wall: only what stands against it shades it, and only below its own height
            {
                const against = wallAxis === 'back' ? R2.z0 < - hz + 0.45 : R2.x0 < - hx + 0.45
                if(!against) continue
                const along = wallAxis === 'back' ? dx : dz, up = Math.max(0, y - R2.h)
                k *= 1 - 0.38 * (1 - sm(0, 0.4, Math.hypot(along, up))) * (y < R2.h + 0.4 ? 1 : 0)
            }
            else k *= 1 - 0.42 * clamp(R2.h, 0.3, 1) * (1 - sm(0, 0.12 + 0.2 * R2.h, Math.hypot(dx, dz)))
        }
        if(wallAxis === 'back') { k *= 0.85 + 0.15 * sm(0, 0.8, x + hx) * 1 }
        if(wallAxis === 'left') { k *= 0.85 + 0.15 * sm(0, 0.8, z + hz) }
        if(wallAxis) { k *= 0.84 + 0.16 * sm(0, 0.7, y) * 1; k *= 0.86 + 0.14 * sm(WALL_H, WALL_H - 0.6, y) * 0 + 0.14 * 1 }
        else { k *= 0.8 + 0.2 * sm(0, 0.6, z + hz); k *= 0.8 + 0.2 * sm(0, 0.6, x + hx) }
        for(const L of lights)
        {
            const f = 1 - sm(0, L.r, Math.hypot(x - L.x, y - L.y, z - L.z)); if(f <= 0) continue
            r += L.color.r * L.k * f * 1.4; g += L.color.g * L.k * f * 1.4; bl += L.color.b * L.k * f * 1.4
        }
        if(!wallAxis) for(const P of b.patches)
        {
            const s = (x - P.ox) * P.ux + (z - P.oz) * P.uz, t = (x - P.ox) * P.vx + (z - P.oz) * P.vz
            const f = sm(- 0.04, 0.1, s) * sm(1.04, 0.9, s) * sm(- 0.04, 0.1, t) * sm(1.04, 0.9, t); if(f <= 0) continue
            r += 0.32 * f; g += 0.34 * f; bl += 0.36 * f
        }
        out.r = k * r; out.g = k * g; out.b = k * bl
        return out
    }
    const tmp = { r: 1, g: 1, b: 1 }
    const tri = (pts, cols) => { for(let i = 0; i < 3; i++) { b.pos.push(...pts[i]); b.col.push(cols[i][0], cols[i][1], cols[i][2]) } }
    const quad = (p, cfun, base, jitter) => { const cs = p.map(q => { const L = lit(q[0], q[1], q[2], q.wall, { r: 1, g: 1, b: 1 }); const f = q.f || 1; return [ base.r * L.r * f * jitter, base.g * L.g * f * jitter, base.b * L.b * f * jitter ] }); tri([ p[0], p[1], p[2] ], [ cs[0], cs[1], cs[2] ]); tri([ p[0], p[2], p[3] ], [ cs[0], cs[2], cs[3] ]) }

    // the lights from the windows are known first: lamp lights are in already; add each window's patch on the floor
    for(const wn of ctx.windows)
    {
        if(wn.wall === 'back') { const x0 = wn.c - wn.w / 2, x1 = wn.c + wn.w / 2, reach = 2.0; b.patches.push({ ox: x0 + 0.1, oz: - hz, ux: 1 / (x1 - x0), uz: 0, vx: 0.18 / reach, vz: 1 / reach, pad: 1 }) }
        else { const z0 = wn.c - wn.w / 2, z1 = wn.c + wn.w / 2, reach = 2.0; b.patches.push({ ox: - hx, oz: z0 + 0.1, ux: 1 / reach, uz: 0.18 / reach, vx: 0, vz: 1 / (z1 - z0) }) }
    }
    // patches: s along the window's reach, t across it; for the back wall s = x across, t = z out (see the param order)
    b.patches = b.patches.map(P => ({ ...P }))

    // floor: planks along x, tiles, or concrete, a cell at a time; its light is per vertex
    const cx = 0.25, cz = pal.kind === 'wood' ? 0.2 : 0.25, nx = Math.ceil(w / cx), nz = Math.ceil(d / cz)
    for(let j = 0; j < nz; j++)
    {
        const z0 = - hz + j * d / nz, z1 = - hz + (j + 1) * d / nz, plank = 1 + (R() - 0.5) * 0.12, off = R()
        for(let i = 0; i < nx; i++)
        {
            const x0 = - hx + i * w / nx, x1 = - hx + (i + 1) * w / nx
            let base = floorC, jit = plank * (1 + (R() - 0.5) * 0.03)
            if(pal.kind === 'checker') { base = (Math.floor(i / 2) + Math.floor(j / 2)) % 2 ? floor2 : floorC; jit = 1 + (R() - 0.5) * 0.02 }
            else if(pal.kind === 'concrete') jit = 1 + (R() - 0.5) * 0.07
            else if(((i + Math.floor(off * 5)) % 5) === 0) jit *= 0.93                                    // the plank's joint
            const edge = pal.kind !== 'wood' && ((i % 2 === 0) || (j % 2 === 0)) ? 0.94 : 1
            quad([ [ x0, 0, z0 ], [ x0, 0, z1 ], [ x1, 0, z1 ], [ x1, 0, z0 ] ].map(p => Object.assign(p, { wall: null, f: edge })), null, base, jit)
        }
    }
    // the slab under the floor, its edge in the trim colour
    const slab = tone(trim, 0.7)
    b.box(0, - 0.23, 0, w + WALL_T * 2, 0.22, d + WALL_T * 2, slab, { ao: false })

    // the back wall's inner face (wainscot below 1 m), then the left wall's
    const mk = (wall) =>
    {
        const len = wall === 'back' ? w : d, n = Math.ceil(len / 0.25), m = Math.ceil(WALL_H / 0.25), c = wall === 'back' ? wall2 : wallC, wain = pal.wain ? C(pal.wain) : null, shade = wall === 'back' ? 0.94 : 0.82
        const at = (u, y) => wall === 'back' ? [ - hx + u, y, - hz + 0.001 ] : [ - hx + 0.001, y, - hz + u ]
        for(let i = 0; i < n; i++) for(let j = 0; j < m; j++)
        {
            const u0 = i * len / n, u1 = (i + 1) * len / n, y0 = j * WALL_H / m, y1 = (j + 1) * WALL_H / m
            const base = wain && y1 <= 1.0 + 0.001 ? wain : c, f = shade * (1 + (R() - 0.5) * 0.01)
            const P = wall === 'back' ? [ at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1) ] : [ at(u1, y0), at(u0, y0), at(u0, y1), at(u1, y1) ]
            P.forEach(p => { p.wall = wall; p.f = f })
            quad(P, null, base, 1)
        }
    }
    mk('back'); mk('left')
    // the stripes of the wallpaper on two palettes
    if(pal.name === 'Art deco' || pal.name === 'Provencal') for(let u = 0.1; u < w - 0.1; u += 0.34) { const y0 = pal.wain ? 1.06 : 0.12; b.plane(- hx + u, (y0 + WALL_H - 0.08) / 2, - hz + 0.004, 0.07, WALL_H - 0.08 - y0, tone(wall2, 0.93), { ao: false }) }
    // the wall's thickness, outside, and its cap
    b.box(0, 0, - hz - WALL_T / 2, w + WALL_T * 2, WALL_H, WALL_T, tone(wall2, 0.8), { ao: false }); b.box(- hx - WALL_T / 2, 0, 0, WALL_T, WALL_H, d, tone(wallC, 0.8), { ao: false })
    b.box(0, WALL_H, - hz - WALL_T / 2, w + WALL_T * 2, 0.05, WALL_T + 0.02, trim, { ao: false }); b.box(- hx - WALL_T / 2, WALL_H, 0, WALL_T + 0.02, 0.05, d, trim, { ao: false })
    // skirting
    const door = ctx.door
    b.box(0, 0, - hz + 0.012, w, 0.1, 0.024, trim, { ao: false, noShadow: true }); b.box(- hx + 0.012, 0, 0, 0.024, 0.1, d, trim, { ao: false, noShadow: true })
    if(pal.wain) { b.box(0, 1.0, - hz + 0.012, w, 0.04, 0.03, trim, { ao: false, noShadow: true }); b.box(- hx + 0.012, 1.0, 0, 0.03, 0.04, d, trim, { ao: false, noShadow: true }) }
    // the windows
    for(const wn of ctx.windows)
    {
        wn.wall === 'back' ? b.push(wn.c, 0, - hz, 0) : b.push(- hx, 0, wn.c, Math.PI / 2)
        const ww = wn.w, y0 = 0.9, hh = 1.3, sky = new THREE.Color(0.72, 0.86, 1.0)
        b.plane(0, y0 + hh / 2, 0.012, ww, hh, sky, { glow: 1.7 })
        b.box(0, y0 - 0.04, 0.05, ww + 0.2, 0.05, 0.12, trim, { ao: false }); b.box(0, y0 + hh, 0.03, ww + 0.14, 0.07, 0.07, trim, { ao: false })
        for(const s of [ - 1, 1 ]) b.box(s * (ww / 2 + 0.03), y0, 0.03, 0.07, hh, 0.07, trim, { ao: false })
        b.box(0, y0, 0.03, 0.04, hh, 0.05, trim, { ao: false }); b.box(0, y0 + hh * 0.5, 0.03, ww, 0.04, 0.05, trim, { ao: false })
        if(wn.curtain)
        {
            const cc = mix(C(pal.accent), C(pal.wall), 0.4)
            b.box(0, y0 + hh + 0.14, 0.09, ww + 0.9, 0.025, 0.025, C(pal.metal), { ao: false })
            for(const s of [ - 1, 1 ]) for(let i = 0; i < 3; i++) b.box(s * (ww / 2 + 0.12 + i * 0.1), 0.5, 0.1, 0.1, 1.9, 0.07, tone(cc, 0.9 + i * 0.07), { ao: false, noShadow: true })
        }
        b.pop()
    }
}

// the door out (Exit): its own mesh, so Room.js can glow it under the pointer
function door(pal, ctx, R)
{
    const b = new Builder(), { hx, hz } = ctx
    const trim = C(pal.trim), leaf = C(pal.door), brass = mix(C(pal.metal), C('#d9b45a'), 0.5)
    ctx.door === 'left' ? b.push(- hx, 0, ctx.dpos, Math.PI / 2) : b.push(ctx.dpos, 0, - hz, 0)
    const o = { ao: false }
    b.box(0, 0, 0.04, 1.08, 2.18, 0.08, trim, o)                            // the architrave
    b.box(0, 0, 0.09, 0.9, 2.06, 0.03, tone(leaf, 0.75), o)                  // the opening, dark, behind the leaf
    b.box(0, 0, 0.115, 0.88, 2.04, 0.05, leaf, o)
    for(const y of [ 0.12, 1.12 ]) b.box(0, y, 0.145, 0.64, y > 1 ? 0.8 : 0.86, 0.012, tone(leaf, 1.12), o)    // the two panels
    b.ball(0.34, 1.0, 0.18, 0.036, brass, o); b.cyl(0.34, 0.98, 0.15, 0.012, 0.06, brass, { rx: Math.PI / 2, ao: false })
    b.pop()
    return b.mesh('Exit')
}

// ---------------------------------------------------------------- the entry point
// furnish(group, index, { w, d, type, palette }) → { size: { w, d }, type, palette, exit, focus, glow, dispose }
// `glow`: [{ m, base }] for Room.js's thing.glow (the door's own material).
export function furnish(group, index, opts = {})
{
    const R = rng(index * 7919 + 104729)
    const type = opts.type || TYPES[((index % 5) + 5) % 5]
    const pal = opts.palette ? PALETTES.find(p => p.name === opts.palette) || PALETTES[0] : PALETTES[(7 * index + 3) % PALETTES.length]
    const w = opts.w || 6.4 + R() * 1.8, d = opts.d || 5.2 + R() * 1.2
    const hx = w / 2, hz = d / 2
    const doorLeft = R() < 0.5
    const ctx = { w, d, hx, hz, windows: [], door: doorLeft ? 'left' : 'back', sd: [ 0, 1 ] }
    ctx.dpos = doorLeft ? hz - 1.1 : hx - 1.1
    ctx.bfree = [ - hx + 0.1, doorLeft ? hx - 0.2 : hx - 1.9 ]
    ctx.lfree = [ - hz + 0.1, doorLeft ? hz - 1.85 : hz - 0.25 ]
    const b = new Builder(); b.hx = hx; b.hz = hz
    const F = furniture(b, pal, R)
    layout(b, F, pal, R, ctx, type)
    ctx.placed = []
    extras(b, F, pal, R, ctx, index)
    // a mat inside the door
    doorMat(b, ctx, pal)
    shell(b, pal, R, ctx, type)
    const main = b.mesh('Static')
    const exit = door(pal, ctx, R)
    const focus = new THREE.Object3D(); focus.name = 'Focus'; focus.position.set(0, 1.0, 0)
    group.add(main, exit, focus)
    const api = { size: { w, d }, type, palette: pal.name, extras: ctx.placed, exit, focus, glow: [], dispose: () => dispose(group) }
    return api
}
function doorMat(b, ctx, pal)
{
    const c = mix(C(pal.accent), C(pal.wall), 0.4), o = { ao: false, noShadow: true }
    if(ctx.door === 'left') b.box(- ctx.hx + 0.5, 0.008, ctx.dpos, 0.7, 0.012, 0.95, c, o); else b.box(ctx.dpos, 0.008, - ctx.hz + 0.5, 0.95, 0.012, 0.7, c, o)
}

// leave: free the geometry and materials, empty the group
export function dispose(group)
{
    for(const c of [ ...group.children ])
    {
        c.traverse(o => { if(o.isMesh) { o.geometry.dispose(); const ms = Array.isArray(o.material) ? o.material : [ o.material ]; ms.forEach(m => m && m.dispose()) } })
        group.remove(c)
    }
}
