/* Look.js — the island's look, ported from folio-2025 (Bruno Simon, MIT): his Ligthing.js, Fog.js, Cycles and the
   terrain colour node that MeshDefaultMaterial bounces light from. The shading itself is his MeshDefaultMaterial
   (engine/Materials). Every material in the scene is swapped for it, so the whole world shares one model:
   lit colour × light colour, a soft core-shadow edge and drop shadows that blend toward a tinted shadow colour,
   light bounced up from the ground colour, and a screen-space fog gradient that is also the sky.
   The colours (the presets below) are ours, except dusk, which is his. A full day lasts DAY seconds; ?time=0..1 pins it. */
import * as THREE from 'three/webgpu'
import { uniform, color, float, mix, smoothstep, texture, vec2, vec3, viewportUV, rangeFogFactor, Fn, uv, vertexColor, instancedBufferAttribute, materialOpacity, positionWorld, normalWorld, screenCoordinate, step, fract, sin, dot, time, max, min, floor, hash } from 'three/tsl'
import { Game } from '../engine/Game.js'
import { MeshDefaultMaterial } from '../engine/Materials/MeshDefaultMaterial.js'
import { PALETTE } from './Stage.js'
import { foliageMaterial } from './Foliage.js'

const DAY = 8 * 60
const C = (c) => new THREE.Color(c)
// day, dusk, night, dawn — light, shadow and fog colours, and the opening ring's glow (blue at every hour)
const PRESETS = {
    day:   { revealColor: C('#5f7dff'), revealIntensity: 12, lightColor: C('#fff2e0'), lightIntensity: 1.08, shadowColor: C('#9a8cff'), fogColorA: C('#c8f1ff'), fogColorB: C('#8fb8ff'), fogNearRatio: 0.45, fogFarRatio: 1.6 },
    dusk:  { revealColor: C('#6670ff'), revealIntensity: 8, lightColor: C('#ff8181'), lightIntensity: 1.2, shadowColor: C('#4e009c'), fogColorA: C('#3e53ff'), fogColorB: C('#ff4ce4'), fogNearRatio: 0, fogFarRatio: 1.25 },   // his DayCycles dusk
    night: { revealColor: C('#5a6cff'), revealIntensity: 10, lightColor: C('#7d8ce0'), lightIntensity: 0.85, shadowColor: C('#2b2a6e'), fogColorA: C('#16265c'), fogColorB: C('#2a1642'), fogNearRatio: - 0.2, fogFarRatio: 1.2 },
    dawn:  { revealColor: C('#6b84ff'), revealIntensity: 7, lightColor: C('#ffb38c'), lightIntensity: 1.25, shadowColor: C('#b03a7a'), fogColorA: C('#ffc9a6'), fogColorB: C('#c58cff'), fogNearRatio: 0.3, fogFarRatio: 1.4 },
}
const KEYS = [ [ 'day', 0 ], [ 'day', 0.5 ], [ 'dusk', 0.6 ], [ 'night', 0.7 ], [ 'night', 0.82 ], [ 'dawn', 0.92 ], [ 'day', 1 ] ]

export class Look
{
    constructor()
    {
        this.game = Game.getInstance()
        const g = this.game
        const pinned = /[?&]time=([\d.]+)/.exec(location.search)
        this.pinned = pinned ? parseFloat(pinned[1]) % 1 : null
        this.start = performance.now()
        this.progress = this.pinned ?? 0.08

        // the current values, interpolated from the presets every tick (Cycles)
        this.properties = {}
        for(const k in PRESETS.day) this.properties[k] = { value: PRESETS.day[k] instanceof THREE.Color ? PRESETS.day[k].clone() : PRESETS.day[k] }

        this.nightUniform = uniform(0)              // 0 by day, 1 at night: lamps and windows read it
        this.setLighting()
        this.setFog()
        this.setTerrain()
        g.lighting = this.lighting; g.fog = this.fog; g.terrain = this.terrain
        g.dayCycles = this
        this.cache = new Map()
        this.flying = false

        g.scene.fog = null                         // fog is in the shading now
        g.stage.hemi.intensity = 0
        this.update()
        g.ticker.events.on('tick', () => this.update(), 8.8)
    }

    // ---------------------------------------------------------------- Ligthing.js (direction, colour, shadow colour)
    setLighting()
    {
        const L = this.lighting = {}
        L.phi = 0.63; L.theta = 0.72; L.phiAmplitude = 0.62; L.thetaAmplitude = 1.25
        L.spherical = new THREE.Spherical(1, L.phi, L.theta)
        L.direction = new THREE.Vector3().setFromSpherical(L.spherical).normalize()
        L.directionUniform = uniform(L.direction)
        L.colorUniform = uniform(color('#ffffff'))
        L.intensityUniform = uniform(1)
        L.lightBounceEdgeLow = uniform(float(- 1))
        L.lightBounceEdgeHigh = uniform(float(1))
        L.lightBounceDistance = uniform(float(1.5))
        L.lightBounceMultiplier = uniform(float(1))
        L.shadowColor = uniform(this.properties.shadowColor.value)
        L.coreShadowEdgeLow = uniform(float(- 0.25))
        L.coreShadowEdgeHigh = uniform(float(1))
        // the drop-shadow light is Stage's sun; we only steer it
        const sun = this.game.stage.sun
        sun.shadow.bias = - 0.001; sun.shadow.normalBias = 0.1; sun.shadow.radius = this.game.quality.level === 0 ? 3 : 2
    }

    // ---------------------------------------------------------------- Fog.js (radial screen gradient = sky + fog)
    setFog()
    {
        const F = this.fog = {}
        F.colorA = uniform(color('#ffffff')); F.colorB = uniform(color('#ffffff'))
        F.radialCenter = uniform(vec2(0.5, 0.35)); F.radialStart = uniform(0); F.radialEnd = uniform(0.9)
        F.color = mix(F.colorA, F.colorB, vec2(viewportUV.xy).sub(F.radialCenter).length().smoothstep(F.radialStart, F.radialEnd))
        this.game.scene.background = null
        this.game.scene.backgroundNode = F.color
        F.near = uniform(70); F.far = uniform(190)
        F.strength = rangeFogFactor(F.near, F.far)
    }

    // ---------------------------------------------------------------- Terrain.js + Floor.js: the data map's colour
    // R slab path, G grass, B water depth (Ground.js). Colour: his sand, teal and deep-blue gradient by depth (stops 0.1, 0.3,
    // 0.9) mixed with the grass colour, then his slab colours over the path. terrainNode (R: height, G: grass blades) stays
    // the grass map's, which Water.js and the blades read.
    setTerrain()
    {
        const T = this.terrain = {}, map = this.game.grass.map, st = this.game.stage, TE = 210
        T.grassColorUniform = uniform(color(PALETTE.grass))
        T.sandColorUniform = uniform(color(PALETTE.sand))
        const teal = uniform(color(PALETTE.teal)), deep = uniform(color(PALETTE.deep)), slabHigh = uniform(color(PALETTE.slabHigh)), slabLow = uniform(color(PALETTE.slabLow))
        T.terrainNode = Fn(([ position ]) => texture(map, position.div(TE * 2).add(0.5)))
        T.dataNode = Fn(([ position ]) => texture(st.ground.texture, position.div(TE * 2).add(0.5)))
        T.grassAmount = (g) => smoothstep(0.25, 0.75, g)                     // a crisper island edge, as his painted map has
        // snow in levels (Weather.js sets T.snow, 0 to 1, from the city's snow depth and falling snow): a dusting lies in
        // patches where the noise is low, more snow joins them into a full cover, the beach and paths last; from about
        // 0.55 it settles on whatever faces up (roofs, rocks, crowns). T.wet darkens the ground after rain
        T.snow = uniform(0); T.wet = uniform(0)
        const noise = st.ground.noise, snowWhite = uniform(color('#eef3f8'))
        T.snowNoise = (p) => smoothstep(0.25, 0.75, texture(noise, p.mul(0.013)).r.mul(0.65).add(texture(noise, vec2(p.y, p.x).mul(0.049).add(0.37)).r.mul(0.35)))
        T.snowColor = (p) => snowWhite.mul(texture(noise, p.mul(0.31)).r.mul(0.08).add(0.95))
        T.snowGround = (p, late = 0) => { const t = T.snowNoise(p).mul(0.42).add(late).add(0.03); return smoothstep(t, t.add(0.07), T.snow) }
        T.snowTop = (p, up) => { const t = T.snowNoise(p.mul(2.3)).mul(0.2).add(0.55); return smoothstep(t, t.add(0.1), T.snow).mul(smoothstep(0.35, 0.8, up)) }
        T.onGround = (base, p, late = 0) => mix(base.mul(float(1).sub(T.wet.mul(0.3))), T.snowColor(p), T.snowGround(p, late))
        T.onTop = (base) => mix(base, T.snowColor(positionWorld.xz), T.snowTop(positionWorld.xz, normalWorld.y))
        // on the terrain: none under water, the beach a little later, paved paths (late 0.4) only in deep snow, as roads
        T.terrainSnow = (p, d, g, late = 0) => T.snowGround(p, late).mul(smoothstep(0.14, 0.06, d.b)).mul(mix(smoothstep(0.1, 0.2, T.snow), float(1), T.grassAmount(g)))
        T.baseColor = (g, b) =>
        {
            const water = mix(T.sandColorUniform, teal, b.sub(0.1).div(0.2).clamp(0, 1))
            return mix(mix(water, deep, b.sub(0.3).div(0.6).clamp(0, 1)), T.grassColorUniform, T.grassAmount(g))
        }
        // what the light bounces off (MeshDefaultMaterial): no slab texture, the slabs' middle colour
        T.colorNode = Fn(([ data ]) =>
        {
            const p = positionWorld.xz, d = T.dataNode(p)
            return mix(mix(T.baseColor(d.g, d.b), mix(slabLow, slabHigh, 0.5), smoothstep(0.3, 0.6, d.r)), T.snowColor(p), T.terrainSnow(p, d, d.g, smoothstep(0.3, 0.6, d.r).mul(0.4)))
        })
        // the grass on the ground, less where tyre tracks bared the sand
        T.groundGrass = () => { const p = positionWorld.xz, g = T.dataNode(p).g; return this.game.tracks ? g.mul(float(1).sub(this.game.tracks.sample(p))) : g }
        // his Floor.js shadowNode: the ground under the grass in the shadow colour, not under the slab paths
        T.slabAmount = () => { const p = positionWorld.xz; return smoothstep(0.3, 0.6, T.dataNode(p).r.add(texture(st.ground.noise, p.mul(0.03)).r.sub(0.5).mul(0.7))) }
        T.grassShade = () => { const p = positionWorld.xz, s = T.grassAmount(T.groundGrass()).mul(float(1).sub(T.slabAmount())).mul(float(1).sub(T.snowGround(p))); return this.game.grass && this.game.grass.cover ? s.mul(this.game.grass.cover(positionWorld.xz)) : s }   // only where blades stand (Grass.cover): beyond them the grass ground stays lit
        // the terrain mesh itself: tyre tracks bare the sand under the grass, the slab texture shows through the path
        T.meshColor = () =>
        {
            const p = positionWorld.xz, d = T.dataNode(p), g = T.groundGrass()
            const slabs = texture(st.ground.slabs, p.mul(0.175)).r, slab = T.slabAmount()
            const lit = slabs.sub(0.5).mul(2.0).add(0.5).clamp(0, 1)       // more spread between the light and dark slabs so the path reads on the sand
            const col = mix(T.baseColor(g, d.b), mix(slabLow.mul(0.88), slabHigh, lit), slab)
            return mix(col.mul(float(1).sub(T.wet.mul(0.3))), T.snowColor(p), T.terrainSnow(p, d, g, slab.mul(0.4)))
        }
    }

    // ---------------------------------------------------------------- swap every material for MeshDefaultMaterial
    convert(root = this.game.scene)
    {
        for(const h of this.game.stage.houses || []) h.obj.traverse(c => { if(!c.userData.noDetail) c.userData.detail = true })     // the buildings get a wall photograph (below); not a picture or a stand in it (HangarDoors.js)
        // the truck, the jet and the glider move and are driven: no snow on their paint (the walker marks its own)
        const g = this.game
        for(const v of [ g.carVisual && g.carVisual.group, g.jet && g.jet.group, g.glider && g.glider.group ]) if(v) v.traverse(c => { if(c.isMesh) c.userData.noSnow = true })
        root.traverse(o =>
        {
            if(!o.isMesh || !o.material || o.userData.keepMaterial) return
            if(Array.isArray(o.material)) { o.material = o.material.map(m => this.convertMaterial(m, o)); return }
            o.material = this.convertMaterial(o.material, o)
        })
    }

    convertMaterial(m, mesh)
    {
        if(m.isMeshDefault || m.isMeshBasicMaterial || m.isMeshBasicNodeMaterial || m.isSpriteMaterial || m.isLineBasicMaterial || m.isPointsMaterial) return m
        if(!(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshPhysicalMaterial || m.isMeshLambertNodeMaterial)) return m
        if(m.positionNode) return m                                                 // custom vertex shaders (grass) are built by hand
        if(m.userData.foliage) { const k = 'foliage:' + mesh.uuid; if(!this.cache.has(k)) this.cache.set(k, foliageMaterial(this, mesh, MeshDefaultMaterial)); return this.cache.get(k) }
        const inst = mesh.isInstancedMesh && mesh.instanceColor
        const key = m.uuid + (inst ? ':' + mesh.uuid : '') + (mesh.userData.ground ? ':ground' : '') + (mesh.userData.slabs ? ':slabs' : '') + (mesh.userData.detail ? ':detail' : '') + (mesh.userData.softUp ? ':soft' : '') + (mesh.userData.noSnow ? ':nosnow' : '')
        if(this.cache.has(key)) return this.cache.get(key)

        let base = uniform(m.color ? m.color.clone() : new THREE.Color(1, 1, 1))
        if(m.map) base = texture(m.map).rgb.mul(base)
        if(m.vertexColors) base = base.mul(vertexColor().rgb)
        if(inst) base = base.mul(instancedBufferAttribute(mesh.instanceColor).rgb)
        if(mesh.userData.slabs) base = this.slabs(base)
        if(mesh.userData.terrain) base = this.terrain.meshColor()
        if(mesh.userData.detail && this.game.detail)       // walls: the rock photograph's grain, flat on the wall, at half strength
        {
            const D = this.game.detail.rock, lum = t => t.rgb.dot(vec3(0.2126, 0.7152, 0.0722)), q = vec2(positionWorld.x.add(positionWorld.z), positionWorld.y)
            base = base.mul(mix(float(1), lum(texture(D.texture, q.mul(0.3))).add(lum(texture(D.texture, q.mul(0.071).add(0.37)))).mul(0.5).div(D.mean).clamp(0.5, 1.8), 0.5))
        }
        if(mesh.userData.asphalt && this.game.detail)     // the runway: a real asphalt photograph, sampled at two scales
        {
            const D = this.game.detail.asphalt, lum = t => t.rgb.dot(vec3(0.2126, 0.7152, 0.0722)), p = positionWorld.xz
            base = base.mul(mix(float(1), lum(texture(D.texture, p.mul(0.25))).add(lum(texture(D.texture, p.mul(0.06).add(0.37)))).mul(0.5).div(D.mean).clamp(0.4, 2.2), 0.9))
        }
        if(mesh.userData.ground && !mesh.userData.terrain && this.game.tracks) base = base.mul(float(1).sub(this.game.tracks.sample(positionWorld.xz).mul(0.3)))     // tyre tracks
        if(!mesh.userData.terrain && !mesh.userData.noSnow) base = mesh.userData.ground ? this.terrain.onGround(base, positionWorld.xz, 0.4) : this.terrain.onTop(base)     // snow (setTerrain)
        const out = new MeshDefaultMaterial({
            colorNode: base,
            // houses that hide you dissolve in a screen-door pattern (crisp, keeps colours); others blend as before
            alphaNode: m.userData.fade ? this.holeNode() : m.transparent ? materialOpacity : float(1),
            transparent: m.transparent,
            side: m.side,
            hasLightBounce: !mesh.userData.noBounce && !mesh.userData.ground,
            hasWater: !mesh.userData.ground,                                          // his white waterline where things cross the surface
            // his Floor.js: the ground under the grass sits in the shadow colour (the blades carry the light)
            shadowNode: mesh.userData.terrain ? this.terrain.grassShade() : undefined,
            // big rock (Course.js) leans its normals toward up, so whole mountainsides don't fall into core shadow
            normalNode: mesh.userData.ground ? vec3(0, 1, 0) : mesh.userData.softUp ? mix(normalWorld, vec3(0, 1, 0), float(mesh.userData.softUp)).normalize() : undefined,
        })
        out.isMeshDefault = true
        out.name = m.name; out.opacity = m.opacity; out.map = m.map || null
        out.emissive = new THREE.Color(0, 0, 0); out.emissiveIntensity = 0
        out.flatShading = !!m.flatShading
        out.polygonOffset = m.polygonOffset; out.polygonOffsetFactor = m.polygonOffsetFactor; out.polygonOffsetUnits = m.polygonOffsetUnits
        out.depthWrite = m.depthWrite
        out.userData.ownGlow = true                                                 // Juice glows it in place
        // a plain colour (no picture, not see-through): Batch.mergeStatic can bake it into the vertices and merge the
        // part with the rest of its model under one material (bakedMaterial)
        if(!m.map && !inst && !m.transparent && m.color && !mesh.userData.slabs && !mesh.userData.terrain && !mesh.userData.ground && !mesh.userData.asphalt)
            out.userData.bake = { color: m.color.clone(), vc: !!m.vertexColors, fade: !!m.userData.fade, side: m.side, flat: !!m.flatShading, depthWrite: m.depthWrite,
                detail: !!mesh.userData.detail, softUp: mesh.userData.softUp || 0, noBounce: !!mesh.userData.noBounce, noSnow: !!mesh.userData.noSnow,
                offset: m.polygonOffset ? m.polygonOffsetFactor + ':' + m.polygonOffsetUnits : '' }
        this.cache.set(key, out)
        return out
    }

    // one material for every baked part of a model (Batch.mergeStatic): the colour is in the vertices. Per model, so a
    // hover glow or a fade on one building never reaches another
    bakedMaterial(root, b)
    {
        const key = 'baked:' + root.uuid + ':' + [ b.fade, b.side, b.flat, b.depthWrite, b.detail, b.softUp, b.noBounce, b.noSnow, b.offset ].join()
        if(this.cache.has(key)) return this.cache.get(key)
        let base = vertexColor().rgb
        if(b.detail && this.game.detail)
        {
            const D = this.game.detail.rock, lum = t => t.rgb.dot(vec3(0.2126, 0.7152, 0.0722)), q = vec2(positionWorld.x.add(positionWorld.z), positionWorld.y)
            base = base.mul(mix(float(1), lum(texture(D.texture, q.mul(0.3))).add(lum(texture(D.texture, q.mul(0.071).add(0.37)))).mul(0.5).div(D.mean).clamp(0.5, 1.8), 0.5))
        }
        if(!b.noSnow) base = this.terrain.onTop(base)
        const out = new MeshDefaultMaterial({
            colorNode: base,
            alphaNode: b.fade ? this.holeNode() : float(1),
            side: b.side,
            hasLightBounce: !b.noBounce,
            hasWater: true,
            normalNode: b.softUp ? mix(normalWorld, vec3(0, 1, 0), float(b.softUp)).normalize() : undefined,
        })
        out.isMeshDefault = true; out.name = 'baked'
        out.emissive = new THREE.Color(0, 0, 0); out.emissiveIntensity = 0
        out.flatShading = b.flat; out.depthWrite = b.depthWrite
        if(b.offset) { const [ f, u ] = b.offset.split(':').map(Number); out.polygonOffset = true; out.polygonOffsetFactor = f; out.polygonOffsetUnits = u }
        out.userData.ownGlow = true
        this.cache.set(key, out)
        return out
    }

    // the terrain's vertex colours times real grass, sand and rock photographs (Detail.js): sand where the colour leans warm,
    // rock on the high ground; each is sampled at two scales so the tiling does not show
    ground(base)
    {
        const D = this.game.detail, vc = vertexColor().rgb, p = positionWorld.xz
        const lum = t => t.rgb.dot(vec3(0.2126, 0.7152, 0.0722))
        const ratio = (d, s) => lum(texture(d.texture, p.mul(s))).add(lum(texture(d.texture, p.mul(s * 0.23).add(0.37)))).mul(0.5).div(d.mean).clamp(0.4, 2.2)
        const sandness = smoothstep(0.0, 0.1, vc.r.sub(vc.g)), rockness = smoothstep(4, 10, positionWorld.y)
        const d = mix(mix(ratio(D.grass, 0.16), ratio(D.rock, 0.1), rockness), ratio(D.sand, 0.2), sandness)
        return base.mul(mix(float(1), d, 0.9))
    }

    // stone slabs in staggered rows: darker gaps, each slab a little lighter or darker (paths and the plaza)
    slabs(base)
    {
        const q = positionWorld.xz.div(vec2(1.5, 1.1)), row = floor(q.y)
        const p = vec2(q.x.add(row.mul(0.5)), q.y)
        const cell = floor(p), f = fract(p)
        const edge = min(min(f.x, f.x.oneMinus()), min(f.y, f.y.oneMinus()))
        const gap = smoothstep(0.025, 0.06, edge)
        const tint = hash(cell.x.add(cell.y.mul(57.13)).add(311.7)).mul(0.18).add(0.91)
        return mix(base.mul(0.68), base.mul(tint), gap)
    }

    // a house that hides you opens a soft dithered hole around you on screen; the rest of it stays solid
    holeUniforms()
    {
        if(!this.hole) this.hole = { center: uniform(vec2(0.5, 0.5)), radius: uniform(0.11), aspect: uniform(1) }
        return this.hole
    }
    // 0 at the player's spot on screen, 1 away from it
    holeDistance(inner = 0.55, outer = 1)
    {
        const H = this.holeUniforms(), d = viewportUV.sub(H.center).mul(vec2(H.aspect, 1)).length()
        return smoothstep(H.radius.mul(inner), H.radius.mul(outer), d)
    }

    holeNode()
    {
        const H = this.holeUniforms()
        const rand = fract(sin(dot(screenCoordinate.xy.floor(), vec2(12.9898, 78.233))).mul(43758.5453))
        const d = viewportUV.sub(H.center).mul(vec2(H.aspect, 1)).length()
        const inside = smoothstep(H.radius, H.radius.mul(0.55), d)
        return step(rand, float(1).sub(materialOpacity.oneMinus().mul(inside).mul(1.2)))
    }

    // grass gets the same shading with its own vertex shader and an up normal on both sides
    // (as in folio-2025's Grass.js: the blade is the ground's colour, its root sits in the shadow colour)
    grassMaterial(grass)
    {
        // a blade is grass-coloured wherever it grows: on an island's soft edge the ground there is half sand, and blades
        // that took that colour read as orange grass (his islands have crisp edges, so his never do)
        const T = this.terrain, ground = T.grassColorUniform
        const colorNode = mix(mix(ground.mul(grass.shade), color('#fff1b8'), grass.flower), T.snowColor(positionWorld.xz), T.snowGround(positionWorld.xz))
        const positionNode = grass.positionNode
        const out = new MeshDefaultMaterial({ colorNode, normalNode: vec3(0, 1, 0), side: THREE.DoubleSide, flipBackNormals: false, hasCoreShadows: true, hasLightBounce: false, shadowNode: grass.tip.oneMinus() })   // his Grass.js: root in the shadow colour, tip lit
        out.positionNode = positionNode
        out.isMeshDefault = true
        return out
    }

    flight(on) { this.flying = on }

    // ---------------------------------------------------------------- Cycles: interpolate the presets
    update()
    {
        const g = this.game
        // the hour: pinned (?time= or the Weather page), the clock (Weather.js), or the 8-minute cycle. A change made on
        // the page plays forward to it (day to night through dusk, night to day through dawn) in about 4 s; a small step
        // back is taken back; a snap (load, Weather.js arriving) jumps there
        const goal = this.pinned ?? (this.clock ? this.clock() : (0.08 + (performance.now() - this.start) / 1000 / DAY) % 1)
        if(this.snap !== false) { this.progress = goal; this.snap = false }
        else
        {
            let d = (goal - this.progress + 1) % 1
            if(d > 0.9) d -= 1
            const dt = Math.min(g.ticker.delta || 0, 0.1)
            this.progress = Math.abs(d) < 1e-4 ? goal : (this.progress + d * (1 - Math.exp(- dt * 1.2)) + 1) % 1
        }
        let a = KEYS[0], b = KEYS[1]
        for(let i = 0; i < KEYS.length - 1; i++) if(this.progress >= KEYS[i][1] && this.progress <= KEYS[i + 1][1]) { a = KEYS[i]; b = KEYS[i + 1]; break }
        const t = b[1] > a[1] ? THREE.MathUtils.smoothstep(this.progress, a[1], b[1]) : 0, pa = PRESETS[a[0]], pb = PRESETS[b[0]]
        for(const k in this.properties)
        {
            const p = this.properties[k]
            if(p.value instanceof THREE.Color) p.value.lerpColors(pa[k], pb[k], t)
            else p.value = pa[k] + (pb[k] - pa[k]) * t
        }
        // the room (Room.js) keeps one daylight, the sun coming in over the open corner
        const inRoom = !!(g.room && g.room.bg)
        if(inRoom) for(const k in this.properties) { const p = this.properties[k], v = PRESETS.day[k]; if(p.value instanceof THREE.Color) p.value.copy(v); else p.value = v }
        const P = this.properties, L = this.lighting, F = this.fog
        const pr = this.progress
        this.nightUniform.value = inRoom ? 0 : THREE.MathUtils.smoothstep(pr, 0.6, 0.7) * (1 - THREE.MathUtils.smoothstep(pr, 0.84, 0.94))

        // sun direction swings with the day (Ligthing.js)
        L.spherical.theta = L.theta + Math.sin(- (this.progress + 9 / 16) * Math.PI * 2) * L.thetaAmplitude
        L.spherical.phi = L.phi + Math.cos(- (this.progress + 9 / 16) * Math.PI * 2) * 0.5 * L.phiAmplitude
        L.direction.setFromSpherical(L.spherical).normalize()
        if(inRoom) L.direction.copy(g.room.sunDir)
        g.stage.sunOffset.copy(L.direction).multiplyScalar(80)
        L.colorUniform.value.copy(P.lightColor.value)
        L.intensityUniform.value = P.lightIntensity.value
        L.shadowColor.value.copy(P.shadowColor.value)

        // the see-through hole follows the player on screen
        if(this.hole)
        {
            const p = (g.modes ? g.modes.activePosition() : g.walker.position).clone(); p.y += 0.6
            const cam2 = g.view.camera; cam2.matrixWorldInverse.copy(cam2.matrixWorld).invert(); p.project(cam2)
            this.hole.center.value.set((p.x + 1) / 2, (1 - p.y) / 2); this.hole.aspect.value = g.viewport.width / g.viewport.height
        }

        // fog (Fog.js): distances from the camera, wider in the jet
        F.colorA.value.copy(P.fogColorA.value); F.colorB.value.copy(P.fogColorB.value)
        const rb = g.room && g.room.bg; if(rb) { F.colorA.value.copy(rb[0]); F.colorB.value.copy(rb[1]) }
        const cam = g.view.camera.position, f = g.view.focusPoint.smoothedPosition, d = cam.distanceTo(f)
        const near = this.flying ? 160 : d + 12, amp = this.flying ? 700 : 110
        F.near.value = near + P.fogNearRatio.value * amp * 0.3
        F.far.value = near + P.fogFarRatio.value * amp
    }
}
