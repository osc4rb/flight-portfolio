/* Foliage.js — leaf clumps, ported from folio-2025's World/Foliage.js (Bruno Simon, MIT). A clump is 80 small planes in a
   unit sphere with normals bent toward the sphere's surface, so it shades like one soft ball. His foliage image cuts each
   card's outline, and the wind turns the cut-out so the edges shimmer. His clumps face his fixed camera angle once; ours turn
   to the camera in the vertex shader (one shared camera basis a frame, no work per card), so the chase camera sees a full
   crown from every side. A clump the camera is inside, and cards right in front of the lens, are cut. Trees
   and bushes are built from them in Props.js; the colours per species are set on the mesh (userData.foliageColors).
   GroundLeaves (below) is his World/Leaves.js: fallen leaves that the truck, the walker and explosions push about. */
import * as THREE from 'three/webgpu'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Fn, float, mix, normalWorld, positionLocal, positionWorld, rotateUV, sin, cos, fract, texture, time, uniform, uv, vec2, vec4, color, instancedBufferAttribute, positionGeometry, normalGeometry, normalLocal, instanceIndex, cameraPosition, varyingProperty, smoothstep } from 'three/tsl'
import { rng, HANGAR } from './Stage.js'
import { WIND } from './Wind.js'
import { Game } from '../engine/Game.js'

// his foliage field: a 128 px signed-distance image in the red channel (world/bruno/foliage/foliageSDF.png), cut at a threshold
// in the shader. Read with his filters: nearest, no mipmaps, no colour space
export function leafTexture()
{
    const t = new THREE.TextureLoader().load('bruno/foliage/foliageSDF.png')
    t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.NearestFilter; t.magFilter = THREE.NearestFilter; t.generateMipmaps = false
    return t
}

// his Foliage.setGeometry: 80 cards of 0.8 m scattered through a unit sphere (denser toward the shell), each normal bent
// 85% toward the sphere's own, so the whole clump shades like one soft ball. One clump is a tree's leaf cluster or a bush
// cloudGeometry(n): the same ball with n cards, each grown so the n cover what his 80 do (the far version: see leafLod)
const clouds = new Map()
export function cloudGeometry(n = 80)
{
    if(clouds.has(n)) return clouds.get(n)
    const R = rng(11), planes = [], side = 0.8 * Math.sqrt(80 / n)
    for(let i = 0; i < n; i++)
    {
        const plane = new THREE.PlaneGeometry(side, side)
        const position = new THREE.Vector3().setFromSpherical(new THREE.Spherical(1 - Math.pow(R(), 3), Math.PI * 2 * R(), Math.PI * R()))
        plane.rotateZ(R() * 9999)
        plane.translate(position.x, position.y, position.z)
        const normal = position.clone().normalize(), pos = plane.attributes.position, nor = new Float32Array(12)
        for(let k = 0; k < 4; k++) { const v = new THREE.Vector3(pos.getX(k), pos.getY(k), pos.getZ(k)).lerp(normal, 0.85); nor.set([ v.x, v.y, v.z ], k * 3) }
        plane.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
        planes.push(plane)
    }
    const geo = mergeGeometries(planes); geo.computeBoundingSphere()
    clouds.set(n, geo)
    return geo
}

// Far leaves: a clump mesh (a square of trees or bushes, with its own bounding sphere) whose nearest edge is more than
// FAR metres from the camera draws the 24-card ball instead of the 80-card one. Checked a few times a second.
const FAR = 55, lodMeshes = []
export function leafLod(mesh)
{
    lodMeshes.push(mesh)
    if(lodMeshes.length > 1) return
    const g = Game.getInstance(), near = cloudGeometry(80), far = cloudGeometry(24), c = new THREE.Vector3()
    let wait = 0
    g.ticker.events.on('tick', () =>
    {
        if((wait -= 1) > 0) return
        wait = 12
        const cam = g.view.camera.position
        for(const m of lodMeshes)
        {
            if(!m.boundingSphere) continue
            c.copy(m.boundingSphere.center).applyMatrix4(m.matrixWorld)
            const want = c.distanceTo(cam) - m.boundingSphere.radius > FAR ? far : near
            if(m.geometry !== want) m.geometry = want
        }
    }, 9)
}

// the live camera's basis, shared by every clump: right, up and back (toward the camera), set once a frame
const BASIS = { right: uniform(new THREE.Vector3(1, 0, 0)), up: uniform(new THREE.Vector3(0, 1, 0)), back: uniform(new THREE.Vector3(0, 0, 1)), on: false }
function followCamera(game)
{
    if(BASIS.on) return
    BASIS.on = true
    const e = game.view.camera.matrixWorld.elements
    game.ticker.events.on('tick', () =>
    {
        const m = game.view.camera.matrixWorld.elements
        BASIS.right.value.set(m[0], m[1], m[2]).normalize(); BASIS.up.value.set(m[4], m[5], m[6]).normalize(); BASIS.back.value.set(m[8], m[9], m[10]).normalize()
    }, 9.5)
    BASIS.right.value.set(e[0], e[1], e[2]); BASIS.up.value.set(e[4], e[5], e[6]); BASIS.back.value.set(e[8], e[9], e[10])
}

// each clump's size, as an instanced attribute (Props.js fills it as it places the clumps)
export function leafSizes(mesh)
{
    if(!mesh.userData.leafSize) mesh.userData.leafSize = new THREE.InstancedBufferAttribute(new Float32Array(mesh.count).fill(1), 1)
    return mesh.userData.leafSize
}

// A clump's instance matrix carries only its centre and size (no rotation): the shader turns it to the camera with a
// roll of its own (from its index, as his random up). Kept for callers that still pass a facing: it is the identity.
export function leafFacing() { return new THREE.Quaternion() }

// the material, built once Look has set up the lighting (MeshDefaultMaterial reads game.lighting)
export function foliageMaterial(look, mesh, MeshDefaultMaterial)
{
    const leaf = look.leafTexture || (look.leafTexture = leafTexture())
    const threshold = uniform(0.3)
    // wind turns the cut-out a little, more at the crown's edge
    const wind = sin(time.mul(1.7).add(positionWorld.x.mul(0.35)).add(positionWorld.z.mul(0.27))).mul(0.5).add(sin(time.mul(3.1).add(positionLocal.y.mul(3))).mul(0.18))
        .mul(WIND.mul(2.5).add(1))                                                       // the city's wind (Wind.js)
    // see-through around the player, as in his Foliage (the leaf field shrinks toward the threshold near you)
    const near = look.holeDistance(0.4, 1.6)
    // the clump faces the camera: three has already placed the card by the instance matrix (centre + size x card, no
    // rotation), so the centre is that minus the card; the size is kept per instance in userData.leafSize
    const clump = varyingProperty('vec4', 'vLeafClump')
    const sizes = leafSizes(mesh)
    const positionNode = Fn(() =>
    {
        const g = positionGeometry, n = normalGeometry
        const size = instancedBufferAttribute(sizes)
        const centre = positionLocal.sub(g.mul(size))
        const roll = fract(sin(float(instanceIndex).mul(12.9898).add(1.7)).mul(43758.5453)).mul(6.2832), c = cos(roll), s = sin(roll)
        const turn = v => BASIS.right.mul(v.x.mul(c).sub(v.y.mul(s))).add(BASIS.up.mul(v.x.mul(s).add(v.y.mul(c)))).add(BASIS.back.mul(v.z))
        normalLocal.assign(turn(n))
        clump.assign(vec4(centre, size))
        // the crown sways with the wind (Wind.js): the clump moves downwind and back, more the higher it sits on the tree
        const sway = sin(time.mul(1.3).add(centre.x.mul(0.21)).add(centre.z.mul(0.17))).mul(0.5).add(0.6).mul(WIND).mul(centre.y.max(0).mul(0.09).min(0.6))
        return centre.add(turn(g).mul(size)).add(vec4(sway, 0, sway.mul(0.35), 0).xyz)
    })()
    // cut near the lens: a whole clump within a few metres of the camera (the camera among the crowns of a grove), and any
    // card closer than 3 m, so leaves never fill the screen
    const lens = smoothstep(clump.w.add(1), clump.w.add(3.5), clump.xyz.distance(cameraPosition)).mul(smoothstep(1.2, 3, positionWorld.distance(cameraPosition)))
    const alpha = texture(leaf, rotateUV(uv(), wind, vec2(0.5))).r.mul(near.mul(lens).mul(threshold.oneMinus()).add(threshold)).sub(threshold)
    const fc = mesh.userData.foliageColors      // [ shadow side, sun side ] for this mesh (a species, the bushes)
    const shadowSide = uniform(color(fc ? fc[0] : '#3c7a35')), sunSide = uniform(color(fc ? fc[1] : '#a6d95a'))
    let colorNode = mix(shadowSide, sunSide, normalWorld.dot(look.lighting.directionUniform).smoothstep(0, 1))
    if(mesh.instanceColor) colorNode = colorNode.mul(instancedBufferAttribute(mesh.instanceColor))
    if(look.terrain.snowTop) colorNode = mix(colorNode, look.terrain.snowColor(positionWorld.xz), look.terrain.snowTop(positionWorld.xz, normalWorld.y))     // snow on the crown's top (Look.setTerrain)
    const m = new MeshDefaultMaterial({ colorNode, alphaNode: alpha, hasLightBounce: true })
    m.positionNode = positionNode
    followCamera(look.game)
    m.receivedShadowPositionNode = positionLocal.add(look.lighting.directionUniform.mul(1))      // no self-shadow acne inside the clump
    m.maskShadowNode = texture(leaf).r.greaterThan(0.5)
    m.isMeshDefault = true
    m.userData.ownGlow = true
    m.emissive = new THREE.Color(0, 0, 0); m.emissiveIntensity = 0
    look.foliage = { threshold, shadowSide, sunSide }
    return m
}

// ---------------------------------------------------------------- ground leaves: his World/Leaves.js on the CPU
// Fallen leaves in a square that follows the camera and wraps (his loop). The truck, the walker and a low jet push
// them (his formula: the mover's per-frame velocity x 100 plus 20 straight away from it, times its speed, fading from
// 0.5 to 2 m); the wind drags them where its noise dips; anything sliding lifts (min(speed, 2) x (1 - height / 6))
// against gravity x weight; damping 1.5/s, 0.75/s on water; they lie on the ground and tumble with height
// (sin(x x 3) x height). explode() is his: a push out of the middle, 0.2 x strength 20 inside half the radius, 0 at it.
// His runs in a compute shader with 2^7-2^11 leaves by season; ours is 512 (256 on touch screens) on the CPU, and a
// leaf that has settled sleeps until something comes by. His colours are autumn reds; ours are olive and amber.
const remapClamp = (v, a, b, c, d) => c + (d - c) * Math.max(0, Math.min(1, (v - a) / (b - a)))

export class GroundLeaves
{
    constructor(game)
    {
        this.game = game
        const N = this.count = game.quality.level > 0 ? 256 : 512, R = rng(91)
        const r = game.view.optimalArea && game.view.optimalArea.radius
        this.size = Number.isFinite(r) && r > 10 ? Math.min(70, Math.max(40, r * 2)) : 56
        this.scale = 0.3                     // his 0.25; our camera sits a little farther out
        this.gravity = 9.807; this.pushSideways = 20; this.pushMultiplier = 100; this.upward = 1
        this.damping = 1.5; this.waterDamping = 0.75; this.windStrength = 0.25; this.windMultiplier = 0.5; this.windFrequency = 0.005
        this.wind = new THREE.Vector2(1, 0.35).normalize(); this.windTime = 0

        // his geometry: a unit plane, two corners pushed along x (a skewed leaf), laid flat
        const geo = new THREE.PlaneGeometry(1, 1), a = geo.attributes.position.array
        a[0] += 0.15; a[3] += 0.15; a[6] -= 0.15; a[9] -= 0.15
        geo.rotateX(- Math.PI * 0.5)
        const mesh = this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide }), N)
        mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage)
        mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true; mesh.renderOrder = 2

        this.pos = new Float32Array(N * 3); this.vel = new Float32Array(N * 3); this.floor = new Float32Array(N)
        this.weight = new Float32Array(N); this.size1 = new Float32Array(N); this.rot = new Float32Array(N); this.tx = new Float32Array(N); this.tz = new Float32Array(N)
        this.awake = new Uint8Array(N); this.wet = new Uint8Array(N)
        const cA = new THREE.Color('#7d8f34'), cB = new THREE.Color('#d29a35'), c = new THREE.Color()
        const f = this.center()
        for(let i = 0; i < N; i++)
        {
            this.weight[i] = R() * 0.1 + 0.1
            this.size1[i] = R() * 0.5 + 0.5
            this.rot[i] = R() * Math.PI * 2
            this.tx[i] = (R() - 0.5) * 0.5; this.tz[i] = (R() - 0.5) * 0.5
            let x = (R() - 0.5) * this.size
            const z = (R() - 0.5) * this.size
            x += this.noise(x * 0.02, z * 0.02) * 15                          // his clumping: a noise offset along x
            this.pos[i * 3] = this.wrap(x + f.x, f.x); this.pos[i * 3 + 2] = this.wrap(z + f.z, f.z)
            this.settle(i); this.pos[i * 3 + 1] = this.floor[i]
            mesh.setColorAt(i, c.copy(cA).lerp(cB, R()))
            this.write(i)
        }
        game.scene.add(mesh)
        game.look.convert(mesh)
        this.explosion = null
    }

    center()
    {
        const p = this.game.view.focusPoint.position
        return Number.isFinite(p.x) && Number.isFinite(p.z) ? p : { x: 0, y: 0, z: 0 }
    }
    // a smooth 0..1 field (stands in for his perlin texture)
    noise(x, z) { return 0.5 + 0.5 * Math.sin(x * 6.1 + Math.sin(z * 4.3) * 2) * Math.cos(z * 5.7 - x * 1.9) }
    wrap(v, c) { const h = this.size * 0.5; return ((((v - c + h) % this.size) + this.size) % this.size) - h + c }

    // the ground under a leaf (his floor clamp: the terrain, or the water's surface)
    settle(i)
    {
        const x = this.pos[i * 3], z = this.pos[i * 3 + 2], h = this.game.stage.height(x, z)
        const hx = x - HANGAR.x, hz = z - HANGAR.z                                       // the start hangar's floor and apron (Hangar.js: x -11..13, z -12..12)
        this.wet[i] = h < 0.25 || (hx > - 12 && hx < 14 && hz > - 13 && hz < 13) ? 1 : 0     // not on the sea, nor in the start hangar
        this.floor[i] = (this.wet[i] ? Math.max(h, this.game.water ? this.game.water.surfaceElevation : 0) : h) + 0.02
    }

    write(i)
    {
        const m = this.m || (this.m = new THREE.Matrix4()), q = this.q || (this.q = new THREE.Quaternion()), e = this.e || (this.e = new THREE.Euler())
        const v = this.v3 || (this.v3 = new THREE.Vector3()), s = this.s3 || (this.s3 = new THREE.Vector3())
        const x = this.pos[i * 3], y = this.pos[i * 3 + 1], z = this.pos[i * 3 + 2], up = Math.max(0, y - this.floor[i])
        // his tumble: rotations grow with the height above the ground
        e.set(this.tx[i] + Math.sin(z * 3) * up, this.rot[i], this.tz[i] + Math.sin(x * 3) * up, 'YXZ')
        q.setFromEuler(e)
        s.setScalar(this.wet[i] ? 0 : this.size1[i] * this.scale)       // none on the sea, the wet sand or the hangar floor
        this.mesh.setMatrixAt(i, m.compose(v.set(x, y, z), q, s))
    }

    // his explode(): kept until the next update, which applies it once
    explode(c, radius = 7, strength = 20) { this.explosion = { x: c.x, z: c.z, r: radius, w: strength } }

    pushers()
    {
        const g = this.game, out = this.out || (this.out = [])
        out.length = 0
        const dt = g.ticker.deltaScaled || 1 / 60
        // per-frame velocity at 60 fps, as his physicalVehicle.velocity is per frame
        const v = g.physicalVehicle
        if(v && v.velocity && v.xzSpeed > 0.3) out.push({ p: v.position, vx: v.velocity.x / dt / 60, vy: v.velocity.y / dt / 60, vz: v.velocity.z / dt / 60, near: 0.5, far: 2 })
        const w = g.walker
        if(w && w.active && w.velocity && w.speed > 0.3) out.push({ p: w.position, vx: w.velocity.x / 60, vy: 0, vz: w.velocity.z / 60, near: 0.5, far: 1.6 })
        const j = g.jet
        if(g.mode === 'fly' && j && j.position && j.state && j.state.v > 8)
        {
            const above = j.position.y - g.stage.height(j.position.x, j.position.z)
            if(above < 10)
            {
                const yaw = j.state.yaw || 0, k = j.state.v / 60
                out.push({ p: j.position, vx: Math.cos(yaw) * k, vy: 0, vz: - Math.sin(yaw) * k, near: 1, far: 4 + (10 - above) * 0.4 })
            }
        }
        return out
    }

    update()
    {
        const g = this.game, dt = Math.min(g.ticker.deltaScaled, 1 / 20), f60 = dt * 60
        const c = this.center(), ground = g.stage.height(c.x, c.z)
        // nothing to see from high in the air or from the room under the island
        const show = Math.abs(c.y - ground) < 30
        this.mesh.visible = show
        if(!show) this.explosion = null                                // a blast far below or above is not kept for later
        if(!show || dt <= 0) return
        this.windTime += dt * 0.1
        const P = this.pushers(), ex = this.explosion, N = this.count, pos = this.pos, vel = this.vel
        const wx = this.wind.x, wz = this.wind.y, half = this.size * 0.5
        let dirty = false
        for(let i = 0; i < N; i++)
        {
            const i3 = i * 3
            let x = pos[i3], y = pos[i3 + 1], z = pos[i3 + 2]
            // his loop: a leaf that falls out of the square comes back in on the other side
            if(Math.abs(x - c.x) > half || Math.abs(z - c.z) > half)
            {
                x = pos[i3] = this.wrap(x, c.x); z = pos[i3 + 2] = this.wrap(z, c.z)
                this.settle(i); y = pos[i3 + 1] = this.floor[i]; vel[i3] = vel[i3 + 1] = vel[i3 + 2] = 0
                this.write(i); dirty = true
            }
            // pushed by what moves near it
            for(const p of P)
            {
                const dx = x - p.p.x, dy = y - p.p.y, dz = z - p.p.z, d = Math.hypot(dx, dy, dz)
                const near = remapClamp(d, p.near, p.far, 1, 0); if(near <= 0) continue
                const l = Math.hypot(dx, dz) || 1, speed = Math.hypot(p.vx, p.vy, p.vz)
                const k = speed * near * f60
                vel[i3] += (p.vx * this.pushMultiplier + dx / l * this.pushSideways) * k
                vel[i3 + 2] += (p.vz * this.pushMultiplier + dz / l * this.pushSideways) * k
                this.awake[i] = 1
            }
            if(ex)
            {
                const dx = x - ex.x, dz = z - ex.z, d = Math.hypot(dx, dz), m = remapClamp(d, ex.r * 0.5, ex.r, 0.2, 0)
                if(m > 0) { vel[i3] += dx * m * ex.w; vel[i3 + 2] += dz * m * ex.w; this.awake[i] = 1 }
            }
            // the wind drags them where its noise dips under its strength
            const n = this.noise(x * this.windFrequency + wx * this.windTime, z * this.windFrequency + wz * this.windTime)
            const ws = Math.max(0, (this.windStrength - n) * this.weight[i] * this.windMultiplier) * f60
            if(ws > 0) { vel[i3] += wx * ws; vel[i3 + 2] += wz * ws; this.awake[i] = 1 }
            if(!this.awake[i]) continue

            // keep a shove from a jet sane (his leaves never meet one)
            const hs = Math.hypot(vel[i3], vel[i3 + 2]); if(hs > 14) { vel[i3] *= 14 / hs; vel[i3 + 2] *= 14 / hs }
            // his upward fly against gravity x weight (both set, not accumulated, every frame)
            const floor = this.floor[i], up = remapClamp(y - floor, 0, 6, 1, 0)
            vel[i3 + 1] = Math.min(Math.hypot(vel[i3], vel[i3 + 2]), 2) * this.upward * up - this.gravity * this.weight[i]
            // damping: low on water, high in the air
            const damping = Math.max(this.wet[i] ? this.waterDamping : this.damping, y - floor > 0.05 ? this.damping : 0) * dt
            vel[i3] *= 1 - damping; vel[i3 + 2] *= 1 - damping
            x += vel[i3] * dt; y += vel[i3 + 1] * dt; z += vel[i3 + 2] * dt
            pos[i3] = x; pos[i3 + 2] = z
            this.settle(i)
            pos[i3 + 1] = Math.max(y, this.floor[i])
            this.write(i); dirty = true
            // settled: sleep until something comes by
            if(pos[i3 + 1] <= this.floor[i] + 0.001 && Math.hypot(vel[i3], vel[i3 + 2]) < 0.03) { this.awake[i] = 0; vel[i3] = vel[i3 + 2] = 0 }
        }
        this.explosion = null
        if(dirty) this.mesh.instanceMatrix.needsUpdate = true
    }
}
