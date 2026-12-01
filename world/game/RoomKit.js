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
import { texture, uniform, uv, vec3, mix, max, Fn, float, sRGBTransferEOTF, mx_noise_float, vec2, positionLocal } from 'three/tsl'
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
        picture(DIR + 'myroom/ledmask.png', false), picture(DIR + 'screens/cv.webp', true, true), picture(DIR + 'screens/site-building.webp', true, true) ])   // his screens' UVs run as his videos did (flipped)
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
    // the screens: the CV page on the PC, the world's Building page on the Mac (he showed his own videos there)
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
    await Promise.all(screens.map(async ([ o, key ]) =>
    {
        o.material = flat({ color: '#0c0d10' })
        try { const t = await screenPicture(key); o.material = flat({ map: t }) } catch(e) {}
    }))
    return g.scene
}
