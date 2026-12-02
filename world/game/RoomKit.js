/* RoomKit.js — the rooms' art, loaded only when a room is first wanted (Room.js asks; nothing here loads at startup).
   - myRoom(): Oscar's own room, Bruno Simon's "My Room in 3D": one baked mesh drawn with his shader (the day and the
     night bakes mixed, then three light colours laid on by a light map with a lighten blend), his chair that sways,
     the coffee steam, the Google Home LEDs, the Loupedeck's keys, the key light; our real pictures on the screens
   - cvRoom(): the résumé on a computer, Henry Heffernan's desk (MIT): his environment, decor and computer with their
     baked textures, the monitor where the CV page is laid (Desk.js), the steam over his mug
   - bakedRoom(id): a project room (tools/blender-scripts/interior_<id>.py, room_bake.py): rooms/<id>/room.glb with its
     light baked into rooms/<id>/baked.webp, drawn unlit; its Screen_<key> quads get the real pictures in rooms/screens/
   Everything is drawn unlit and without tone mapping: the light is in the textures. */
import * as THREE from 'three/webgpu'
import { texture, uniform, uniformArray, attribute, uv, vec3, mix, max, Fn, float, sRGBTransferEOTF, mx_noise_float, vec2, positionLocal } from 'three/tsl'
import { gltfLoader } from './Stage.js'

const DIR = 'rooms/'
// the real pictures for screens (world/rooms/screens/<key>.webp): the CV page, the world's own pages, app screenshots, renders
export const SCREEN_KEYS = [ 'cv', 'bullets', 'cs37', 'matcher', 'island', 'airfield', 'plaza', 'town',
    ...[ 'building', 'garage', 'hangar', 'honors', 'lab', 'leadership', 'matcher', 'mission', 'outside', 'papers', 'projects', 'research', 'studio' ].map(k => 'site-' + k) ]

const textures = new Map()
let loader = null
const model = (renderer, path) => (loader = loader || gltfLoader(renderer)).loadAsync(path)

// a texture, flipped for glTF UVs; srgb: false keeps the raw values (Bruno's shader mixes in sRGB, as his page did)
export function picture(path, srgb = true, flip = false)
{
    const key = path + (srgb ? '' : '#raw') + (flip ? '#flip' : '')
    if(!textures.has(key)) textures.set(key, new Promise((res, rej) => new THREE.TextureLoader().load(path, t =>
    {
        t.flipY = flip; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4
        res(t)
    }, undefined, rej)))
    return textures.get(key)
}

export const screenPicture = key => picture(DIR + 'screens/' + key + '.webp')

// unlit, no fog, no tone mapping, kept as it is by Look.convert and Reveal.mask
export function flat(params = {})
{
    const m = new THREE.MeshBasicMaterial({ toneMapped: false, ...params }); m.fog = false
    return m
}
const keep = o => { o.userData.keepMaterial = true; o.castShadow = o.receiveShadow = false }

// the screen key in a node's name: Screen_<key>, maybe with a number after it from a repeated name (Screen_cs37001)
export function screenKey(name)
{
    const n = String(name || '').replace(/^Screen_/, '')
    return SCREEN_KEYS.filter(k => n === k || n.startsWith(k)).sort((a, b) => b.length - a.length)[0] || null
}

// ---------------------------------------------------------------- the coffee steam (his CoffeeSteam shader, in TSL)
// a plane whose noise rises; its sides and top fade out
export function steamMaterial(col = '#d2958a', speed = 0.4, freq = [ 4, 5 ])
{
    const t = uniform(0), U = uv()
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
    m.fog = false
    m.colorNode = vec3(new THREE.Color(col))
    m.opacityNode = Fn(() =>
    {
        const p = vec2(U.x.mul(freq[0]), U.y.mul(freq[1]).sub(t.mul(speed)))
        const border = U.x.mul(4).min(U.x.oneMinus().mul(4)).clamp(0, 1).mul(U.y.oneMinus())
        return mx_noise_float(vec3(p, 0)).mul(border).mul(0.6).clamp(0, 1)
    })()
    // his vertex shader: the top sways sideways with a slower noise
    m.positionNode = Fn(() =>
    {
        const k = U.y.mul(3).pow(2)
        const n = mx_noise_float(vec3(U.x.mul(5), U.y.mul(5).sub(t.mul(0.2)), 1))
        return positionLocal.add(vec3(n.mul(k).mul(0.1), 0, 0))
    })()
    m.userData.time = t
    return m
}

// ---------------------------------------------------------------- Oscar's room: My Room in 3D
const raw = h => { const c = parseInt(h.slice(1), 16); return new THREE.Vector3((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255) }
export const MYROOM = {
    scale: 0.42,                    // his units to metres: the room is about 10 of his units, a 4.2 m room
    yaw: Math.PI / 2,               // his camera looks from (-x, +z); ours from (+x, +z)
    tv: '#ff115e', desk: '#ff6700', pc: '#0082ff',            // his three light colours (Baked.js)
    tvStrength: 1.47, deskStrength: 1.9, pcStrength: 1.4,
}

export async function myRoom(renderer)
{
    const F = n => model(renderer, DIR + 'myroom/' + n + '.glb')
    const [ room, chair, steam, pc, mac, elgato, leds, keys, day, night, light, ledMask, pcPic, macPic ] = await Promise.all([
        F('room'), F('chair'), F('steam'), F('pc'), F('mac'), F('elgato'), F('leds'), F('loupedeck'),
        picture(DIR + 'myroom/day.webp', false), picture(DIR + 'myroom/night.webp', false), picture(DIR + 'myroom/light.webp', false),
        picture(DIR + 'myroom/ledmask.png', false), picture(DIR + 'screens/airfield.webp', true, true), picture(DIR + 'screens/stealth.webp', true, true) ])   // his screens' UVs run as his videos did (flipped)
    const R = MYROOM
    const U = {
        night: uniform(1),
        tv: uniform(raw(R.tv)), tvStrength: uniform(R.tvStrength),
        desk: uniform(raw(R.desk)), deskStrength: uniform(R.deskStrength),
        pc: uniform(raw(R.pc)), pcStrength: uniform(R.pcStrength),
    }
    // his fragment shader: mix(day, night), then the light map's r, b, g channels lay the TV, PC and desk colours on
    // with a lighten blend. He mixed raw sRGB values and wrote them out unchanged, so we decode once at the end.
    const baked = (glow = uniform(0)) =>
    {
        const m = new THREE.MeshBasicNodeMaterial({ toneMapped: false }); m.fog = false; m.userData.glow = glow
        m.colorNode = Fn(() =>
        {
            const t = uv()
            const lighten = (base, c, k) => mix(base, max(base, c), k)
            const map = texture(light, t).rgb
            const a = mix(texture(day, t).rgb, texture(night, t).rgb, U.night)
            const b = lighten(a, U.tv, map.r.mul(U.tvStrength))
            const c = lighten(b, U.pc, map.b.mul(U.pcStrength))
            const d = lighten(c, U.desk, map.g.mul(U.deskStrength))
            return sRGBTransferEOTF(d).mul(float(1).add(glow.mul(0.55)))
        })()
        return m
    }
    const group = new THREE.Group(); group.name = 'myroom'
    const inner = new THREE.Group(); inner.rotation.y = R.yaw; inner.scale.setScalar(R.scale); group.add(inner)
    const material = baked()
    const add = (scene, fn) => { for(const c of [ ...scene.children ]) { inner.add(c); c.traverse(o => { if(o.isMesh) { fn(o); keep(o) } }) } }
    add(room.scene, o => { o.material = material; o.name = 'Baked' })
    // his chair: the baked material too, swaying about its own foot
    const chairGroup = chair.scene.children.find(c => c.isMesh || c.children.length) || chair.scene.children[0]
    add(chair.scene, o => { o.material = material })
    const steamMat = steamMaterial()
    add(steam.scene, o => { o.material = steamMat; o.renderOrder = 2 })
    // the screens: the CV page on the PC, Building: Stealth with the Stealth Startup logo from LinkedIn on the Mac (he showed his own videos there)
    let pcScreen = null, macScreen = null
    add(pc.scene, o => { o.material = flat({ map: pcPic }); pcScreen = o; o.name = 'PcScreen' })
    add(mac.scene, o => { o.material = flat({ map: macPic }); macScreen = o; o.name = 'MacScreen' })
    add(elgato.scene, o => { o.material = flat({ color: '#ffffff' }) })
    const ledItems = []
    const ledList = [ ...leds.scene.children ].sort((a, b) => a.name < b.name ? - 1 : 1)
    const ledColors = [ '#196aff', '#ff0000', '#ff5d00', '#7db81b' ]
    add(leds.scene, () => {})
    ledList.forEach((o, i) => { o.material = flat({ color: ledColors[i % 4], transparent: true, alphaMap: ledMask }); ledItems.push(o) })
    const keyItems = []
    add(keys.scene, o => { o.material = flat({ color: '#ffffff', transparent: true, opacity: 0 }); keyItems.push(o) })
    group.updateMatrixWorld(true)
    return { group, inner, uniforms: U, material, baked, chair: chairGroup, steam: steamMat, pcScreen, macScreen, leds: ledItems, keys: keyItems }
}

// ---------------------------------------------------------------- the résumé on a computer: Henry Heffernan's desk
export const CV = {
    scale: 0.28,                    // his units to metres (his scene multiplies by 900): the desk top stands 0.75 m up
    yaw: Math.PI / 2,               // his camera looks from (-x, +z); ours from (+x, +z)
    screen: { at: [ 0, 950 / 900, 255 / 900 ], tilt: - 3 * Math.PI / 180, w: 1280 / 900, h: 1024 / 900 },   // MonitorScreen.ts
    steam: { at: [ 1670 / 900, 200 / 900, 900 / 900 ], w: 280 / 900, h: 700 / 900 },                         // CoffeeSteam.ts
}

export async function cvRoom(renderer)
{
    const F = n => model(renderer, DIR + 'cv/' + n + '.glb'), T = n => picture(DIR + 'cv/' + n + '.webp')
    const [ env, decor, computer, envTex, decorTex, compTex, cvPic ] = await Promise.all([ F('environment'), F('decor'), F('computer'), T('environment'), T('decor'), T('computer'), picture(DIR + 'screens/cv.webp', true, true) ])
    const group = new THREE.Group(); group.name = 'cvroom'
    const inner = new THREE.Group(); inner.rotation.y = CV.yaw; inner.scale.setScalar(CV.scale); group.add(inner)
    // his BakedModel: each model with its one baked texture, unlit
    for(const [ g, tex ] of [ [ env, envTex ], [ decor, decorTex ], [ computer, compTex ] ])
    {
        const m = flat({ map: tex })
        for(const c of [ ...g.scene.children ]) { inner.add(c); c.traverse(o => { if(o.isMesh) { o.material = m; keep(o) } }) }
    }
    const S = CV.screen
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(S.w, S.h), flat({ map: cvPic }))
    screen.name = 'CvScreen'; screen.position.set(...S.at); screen.rotation.x = S.tilt; keep(screen)
    inner.add(screen)
    const steamMat = steamMaterial('#c9c9c9', 0.6, [ 3, 5 ])
    const steam = new THREE.Mesh(new THREE.PlaneGeometry(CV.steam.w, CV.steam.h, 8, 16), steamMat)
    steam.position.set(...CV.steam.at); steam.renderOrder = 2; keep(steam)
    inner.add(steam)
    group.updateMatrixWorld(true)
    return { group, inner, screen, steam: steamMat, screenSize: { w: S.w * CV.scale, h: S.h * CV.scale } }
}

// ---------------------------------------------------------------- a project room (room_bake.py)
// renders of the island (airfield, island, plaza and town are stills of the current world, world/sites/img/still-*), at
// most two to a room: the extra ones show one of the world's pages instead, cropped to fit
const ISLAND_SHOTS = [ 'airfield', 'island', 'plaza', 'town', 'site-studio' ]
const SWAP = {
    cs37: { airfield: 'site-honors', island: 'site-outside' },
    studio: { 'site-studio': 'plaza' },                               // the studio page's old picture showed the old town
    mission: { town: 'site-outside', plaza: 'site-building' },
    garage: { town: 'site-hangar' },
}

// a picture laid on a quad without stretching it: cropped to the quad's shape (a copy of the texture, the cached one
// keeps its own repeat)
function cover(o, t)
{
    const img = t.image, P = o.geometry.attributes.position, U = o.geometry.attributes.uv; if(!img || !img.width || !U) return t
    // the quad's width and height: the distances along its u and its v (its own 0..1 UVs)
    const at = (u, v) => { let b = 0, d = Infinity; for(let i = 0; i < U.count; i++) { const e = Math.hypot(U.getX(i) - u, U.getY(i) - v); if(e < d) { d = e; b = i } } return new THREE.Vector3().fromBufferAttribute(P, b) }
    const o0 = at(0, 0), quad = o0.distanceTo(at(1, 0)) / Math.max(1e-6, o0.distanceTo(at(0, 1))), pic = img.width / img.height
    if(Math.abs(quad / pic - 1) < 0.03) return t
    const c = t.clone()
    if(pic > quad) { c.repeat.set(quad / pic, 1); c.offset.set((1 - quad / pic) / 2, 0) }
    else { c.repeat.set(1, pic / quad); c.offset.set(0, (1 - pic / quad) / 2) }
    c.needsUpdate = true
    return c
}

export async function bakedRoom(renderer, id)
{
    const [ g, atlas ] = await Promise.all([ model(renderer, DIR + id + '/room.glb'), picture(DIR + id + '/baked.webp') ])
    const m = flat({ map: atlas })
    const screens = []
    g.scene.traverse(o =>
    {
        if(!o.isMesh) return
        keep(o)
        const key = /^Screen_/.test(o.name) ? screenKey(o.name) : null
        if(key) screens.push([ o, key ]); else o.material = m
    })
    // each screen its real picture (a dark glass until it has loaded)
    const swap = SWAP[id] || {}
    await Promise.all(screens.map(async ([ o, key ]) =>
    {
        o.material = flat({ color: '#0c0d10' })
        const k = swap[key] || key
        try { const t = await screenPicture(k); o.material = flat({ map: k === key ? t : cover(o, t) }) } catch(e) {}
    }))
    g.scene.userData.atlas = atlas
    return g.scene
}

// ---------------------------------------------------------------- music: the neon sign and the piano's keys
// the sign over the guitar in Oscar's room: one word as a bent glass tube (drawn as single strokes on a canvas), dim
// glass when off; lit, the tube glows past the bloom's threshold and a soft pink wash spreads on the wall behind it.
// set(k): 0 off .. 1 lit
const NEON = { h: 0.25, color: '#ff4fa3', core: '#ffd6ea' }
// single-stroke letters on a 100-high grid (cap height 18..86, x-height 47..86): [ width, draw(c, x) ]; the sign's word
// is site.js → world.music.sign, so only its letters are drawn here
const LETTERS = {
    N: [ 52, (c, x) => { c.moveTo(x + 6, 86); c.lineTo(x + 6, 18); c.lineTo(x + 46, 86); c.lineTo(x + 46, 18) } ],
    e: [ 50, (c, x) => { c.moveTo(x + 6, 66); c.lineTo(x + 44, 66); c.arc(x + 25, 66, 19, 0, Math.PI * 0.28, true) } ],
    o: [ 48, (c, x) => { c.moveTo(x + 43, 66); c.arc(x + 24, 66, 19, 0, Math.PI * 2) } ],
    n: [ 46, (c, x) => { c.moveTo(x + 6, 86); c.lineTo(x + 6, 64); c.arc(x + 23, 64, 17, Math.PI, 0); c.lineTo(x + 40, 86) } ],
    s: [ 40, (c, x) => { const q = Math.PI / 4; c.moveTo(x + 20 + 10 * Math.cos(q), 57 - 10 * Math.sin(q)); c.arc(x + 20, 57, 10, - q, Math.PI / 2, true); c.arc(x + 20, 76.5, 9.5, - Math.PI / 2, 3 * q) } ],
    c: [ 44, (c, x) => { const q = Math.PI / 4; c.moveTo(x + 23 + 19 * Math.cos(q), 66 - 19 * Math.sin(q)); c.arc(x + 23, 66, 19, - q, q, true) } ],
    r: [ 36, (c, x) => { c.moveTo(x + 6, 86); c.lineTo(x + 6, 48); c.moveTo(x + 6, 64); c.arc(x + 20, 64, 14, Math.PI, - Math.PI / 4) } ],
    b: [ 50, (c, x) => { c.moveTo(x + 6, 18); c.lineTo(x + 6, 86); c.moveTo(x + 44, 66); c.arc(x + 25, 66, 19, 0, Math.PI * 2) } ],
    4: [ 48, (c, x) => { c.moveTo(x + 34, 86); c.lineTo(x + 34, 18); c.lineTo(x + 4, 64); c.lineTo(x + 44, 64) } ],
}
const letter = ch => LETTERS[ch] || LETTERS[ch.toLowerCase()] || [ 30, () => {} ]
function neonCanvas(word, lit)
{
    const H = 120, cv = document.createElement('canvas'), c = cv.getContext('2d')
    let W = 24; for(const ch of word) W += letter(ch)[0] + 8
    cv.width = Math.round(W * 2.5); cv.height = Math.round(H * 2.5)
    c.scale(2.5, 2.5); c.translate(0, 8); c.lineCap = c.lineJoin = 'round'
    const path = () => { c.beginPath(); let x = 12; for(const ch of word) { const [ w, draw ] = letter(ch); draw(c, x); x += w + 8 } }
    if(lit)
    {
        c.shadowColor = NEON.color
        for(const [ w, b, a ] of [ [ 12, 18, 0.5 ], [ 7, 8, 0.9 ] ]) { c.shadowBlur = b; c.strokeStyle = NEON.color; c.globalAlpha = a; c.lineWidth = w; path(); c.stroke() }
        c.shadowBlur = 0; c.globalAlpha = 1; c.strokeStyle = NEON.core; c.lineWidth = 2.6; path(); c.stroke()
    }
    else { c.strokeStyle = 'rgba(232,196,214,0.55)'; c.lineWidth = 5; path(); c.stroke(); c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1.4; path(); c.stroke() }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
    return { t, aspect: cv.width / cv.height }
}
export function neonSign(word = 'Neon')
{
    const group = new THREE.Group(); group.name = 'NeonSign'
    const off = neonCanvas(word, false), on = neonCanvas(word, true)
    const h = NEON.h, w = h * on.aspect
    // the clear acrylic back plate, the dim glass, the lit tube, the wash on the wall
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.04, h * 1.08), flat({ color: '#ffffff', transparent: true, opacity: 0.07, depthWrite: false }))
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat({ map: off.t, transparent: true, depthWrite: false }))
    const lit = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat({ map: on.t, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }))
    const wc = document.createElement('canvas'); wc.width = wc.height = 128
    const wx = wc.getContext('2d'), gr = wx.createRadialGradient(64, 64, 0, 64, 64, 64)
    gr.addColorStop(0, 'rgba(255,79,163,0.9)'); gr.addColorStop(0.45, 'rgba(255,79,163,0.28)'); gr.addColorStop(1, 'rgba(255,79,163,0)')
    wx.fillStyle = gr; wx.fillRect(0, 0, 128, 128)
    const washT = new THREE.CanvasTexture(wc); washT.colorSpace = THREE.SRGBColorSpace
    const wash = new THREE.Mesh(new THREE.PlaneGeometry(w * 2.3, h * 4.2), flat({ map: washT, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }))
    plate.position.z = - 0.004; wash.position.z = - 0.006; lit.position.z = 0.002
    plate.renderOrder = wash.renderOrder = 3; glass.renderOrder = 4; lit.renderOrder = 5
    for(const m of [ wash, plate, glass, lit ]) { keep(m); group.add(m) }
    const base = new THREE.Color(1, 1, 1)
    return { group, w, h, set(k)
    {
        lit.material.opacity = k; lit.material.color.copy(base).multiplyScalar(1 + k * 0.7)        // over 1: the bloom catches it
        wash.material.opacity = k * 0.75
        glass.material.opacity = 1 - k * 0.6
    } }
}

// the piano's keys (rooms/studio: the 'PianoKeys' node, interior_studio.py): which key each vertex belongs to, from its
// place on the keyboard (88 keys A0..C8, white pitch 23.5 mm, the low end at +z, the fronts at +x, the black keys
// floating 0.8 mm over the white tops), and a material that dips each key by its own amount in the vertex shader.
// press: 88 values 0..1, written every frame
const PITCH = 0.0235, GAP = 0.00075
const WHITE = [ 0, 2, 3, 5, 7, 8, 10 ]                               // A B C D E F G, semitones from A
export function pianoKeys(mesh, atlas)
{
    const P = mesh.geometry.attributes.position, n = P.count
    let ymin = Infinity, zmax = - Infinity, xmin = Infinity, xmax = - Infinity
    for(let i = 0; i < n; i++) { ymin = Math.min(ymin, P.getY(i)); zmax = Math.max(zmax, P.getZ(i)); xmin = Math.min(xmin, P.getX(i)); xmax = Math.max(xmax, P.getX(i)) }
    const top = ymin + 0.020, key = new Float32Array(n), along = new Float32Array(n)
    const white = w => Math.floor(w / 7) * 12 + WHITE[w % 7]
    for(let i = 0; i < n; i++)
    {
        const s = (zmax + GAP - P.getZ(i)) / PITCH
        const k = P.getY(i) > top + 0.0004 ? white(Math.max(0, Math.round(s) - 1)) + 1 : white(Math.min(51, Math.max(0, Math.floor(s))))
        key[i] = Math.min(87, k); along[i] = (P.getX(i) - xmin) / Math.max(1e-4, xmax - xmin)
    }
    mesh.geometry.setAttribute('pianoKey', new THREE.BufferAttribute(key, 1))
    mesh.geometry.setAttribute('pianoAlong', new THREE.BufferAttribute(along, 1))
    const press = uniformArray(new Array(88).fill(0), 'float'), glow = uniform(0)
    const m = new THREE.MeshBasicNodeMaterial({ toneMapped: false }); m.fog = false; m.userData.glow = glow
    const k = Fn(() => press.element(attribute('pianoKey', 'float').toInt()))
    m.positionNode = positionLocal.sub(vec3(0, k().mul(attribute('pianoAlong', 'float')).mul(0.0085), 0))
    m.colorNode = texture(atlas, uv()).rgb.mul(float(1).sub(k().mul(0.22))).mul(float(1).add(glow.mul(0.55)))
    mesh.material = m; keep(mesh)
    return { press: press.array, update() { press.needsUpdate = true } }
}
