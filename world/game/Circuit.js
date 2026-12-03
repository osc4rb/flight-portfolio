/* Circuit.js — the truck race: Bruno Simon's CircuitArea (folio-2025, MIT; world/bruno/areas/areas.glb) at half size, in the west
   meadow inside the loop (Layout.js TRACK: one level pad, nine no-grass circles). His circuit node is built object by object through
   the engine's own Objects (his colliders by name, scaled by TRACK.S): the bumpers, the blocks, the ramp, the podium, the crates and
   cones that fall over, the moving bars. His road is a collider box set, so here it is drawn as asphalt on the flat pad.
   His behaviour, kept: eight checkpoints in order, passed in their direction, then the start line again; a door shows the next one;
   the timer; R puts you back at the last checkpoint; falling out does too. The lamps count down as you close on the line, as the
   jet's start does, and the lap starts through it. Only in the truck. Rails come up with the lap (his rails.activate).
   Idle cost: the static track is merged into a few draws on the still shadow layer; nothing here updates until the truck is
   within reach of the track, and a lap's work is a segment test, the bars, the door and the strip.
   Words: site.js → world.car. Times: this device (localStorage, own keys); the shared board (Leaderboard.js, track 'car') takes a
   lap only when it is typed in and posted from a real finish. */
import * as THREE from 'three/webgpu'
import { color, uv, vec2, vec4 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../engine/Game.js'
import { gltfLoader } from './Stage.js'
import { TRACK } from './Layout.js'
import { mergeStatic } from './Batch.js'
import { Leaderboard, MAX } from './Leaderboard.js'

const BEST = 'world-car-best', TOP = 'world-car-top'
const S = TRACK.S
const O = new THREE.Vector3(TRACK.x, TRACK.y + S * 3.27, TRACK.z)         // the glb's circuit node sits 3.27 m up: his ground is its local y -3.27
const RAD = 3                                                              // m past a checkpoint's ends the truck still counts: with his 5.6 m gates the whole road and its kerb count, as on his full-size road
const BARS = 3.4 * S                                                        // m: his moving bars swing 5 m each way on a 15 m road; the road is half as wide here and the truck is not, so a third less
const SHIFT = new THREE.Vector3(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3()
const MIN = 15                                                             // the board takes nothing under 15 s (laps.sql)
const BACK = 14                                                            // m before the start line that R puts the truck, facing it: past the
                                                                            // added jump (23 m before the line), which a straight run from farther clips
const PRO = 24, RECORD = 20                                                // s: 'carPro' and 'carRecord' (site.js world.goals). Measured 3 Dec: the
                                                                           // best sectors of four boosted autopilot laps add to about 18.5 s, a clean
                                                                           // boosted lap is about 24 s and one without boost about 34 s
const yawOf = q => 2 * Math.atan2(q.y, q.w)                                // his pieces turn about Y only
const esc = t => String(t == null ? '' : t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export class Circuit
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        this.ready = false; this.running = false
        this.words = (g.site.world || {}).car || {}
        this.best = Number(localStorage.getItem(BEST)) || 0
        this.top = []; try { this.top = JSON.parse(localStorage.getItem(TOP) || '[]').filter(Number.isFinite) } catch(e) {}
        this.group = new THREE.Group(); this.group.name = 'circuit'
        g.scene.add(this.group)
        this.cps = []; this.resets = []; this.bars = []
        this.next = 0; this.last = 0; this.lit = 0; this.green = false; this.greenUntil = 0; this.count = 0
        this.prev = new THREE.Vector3(1e5, 0, 0)
        this.hudState = { gate: 0, n: 8, time: 0, best: 0, pen: 0, flash: false, count: 0, start: '' }
        this.leaderboard = new Leaderboard()
        this.rows = this.top.map(time => ({ name: '', time }))
        // R during a race or its start lights: back before the start, the race over until you cross the line again (Oscar,
        // 2026-12-03). C, a fall or the unstuck button: back to the last checkpoint, the clock running
        const p = g.player, respawn = p.respawn.bind(p), key = g.inputs.actions.get('respawn')
        p.respawn = (name, callback) =>
        {
            if(key && key.active && (this.running || this.count)) this.restart()
            else if(this.running) this.respawn()
            else respawn(name, callback)
        }
        g.inputs.events.on('checkpoint', action => { if(action.active && this.running && g.mode === 'drive' && !(g.modes && g.modes.locked)) this.respawn() })
        // a result card is closed like the others (Tokens.js does the same)
        const m = g.modes, close = m.close.bind(m)
        m.close = () => this.result ? this.closeResult() : close()
        gltfLoader(g.rendering.renderer).loadAsync('bruno/areas/areas.glb').then(gltf => this.build(gltf)).catch(e => console.warn('circuit failed', e))
    }

    // ---------------------------------------------------------------- building
    async build(gltf)
    {
        const g = this.game, root = gltf.scene.getObjectByName('circuit')
        if(!root) return
        // the still shadow map and Look exist once the world is up
        while(!g.shadows || !g.look) await new Promise(r => setTimeout(r, 120))
        this.stat = new THREE.Group(); this.stat.name = 'circuit-static'
        this.dyn = new THREE.Group(); this.dyn.name = 'circuit-moving'
        this.railsGroup = new THREE.Group(); this.railsGroup.name = 'circuit-rails'
        this.group.add(this.stat, this.dyn, this.railsGroup)
        const H = g.stage.height, rects = []
        // his jump (a palette slab) and its box, from physicalFixed004, copied before put() scales them: the model for the two added ramps
        const jump = root.getObjectByName('jump'), jumpBox = root.getObjectByName('cuboid131')
        const ramp = jump && jumpBox && { mesh: jump.clone(), q: jump.quaternion.clone(), s: jump.scale.clone(), boxQ: jumpBox.quaternion.clone(), box: jumpBox.scale.clone() }
        // a jump is ground (Physics.js 'floor'): as an 'object' the truck's low bumper box (which ignores the ground) met its buried front
        // face as a wall, so a slow truck stopped dead at the lip
        if(jumpBox) jumpBox.userData.category = 'floor'
        // his tyre slalom: four bumpers 7 m apart on his 15 m road are 3.9 m apart here, too close for the truck to weave through, so the
        // middle two go (their triangles in his blocks mesh and their colliders); the two left stand 11.7 m apart, on opposite sides
        const blocks = root.getObjectByName('blocks'), drop = [ 'cuboid133', 'cuboid136', 'tube024', 'tube025' ].map(k => root.getObjectByName(k)).filter(Boolean)
        if(blocks && drop.length)
        {
            root.updateMatrixWorld(true)
            const boxes = drop.map(c => new THREE.Box3(new THREE.Vector3(- 0.5, - 0.5, - 0.5), new THREE.Vector3(0.5, 0.5, 0.5)).applyMatrix4(c.matrixWorld).expandByScalar(0.3))
            const geo = blocks.geometry.clone(), pos = geo.attributes.position, idx = geo.index, keep = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3()
            const at = k => idx ? idx.getX(k) : k
            for(let t = 0; t < (idx ? idx.count : pos.count) / 3; t++)
            {
                const i = [ at(t * 3), at(t * 3 + 1), at(t * 3 + 2) ]
                A.fromBufferAttribute(pos, i[0]).add(B.fromBufferAttribute(pos, i[1])).add(C.fromBufferAttribute(pos, i[2])).divideScalar(3).applyMatrix4(blocks.matrixWorld)
                if(!boxes.some(b => b.containsPoint(A))) keep.push(...i)
            }
            geo.setIndex(keep); blocks.geometry = geo
            drop.forEach(c => c.removeFromParent())
        }
        for(const node of [ ...root.children ])
        {
            const n = node.name
            if(/^refCheckpoints/.test(n)) { this.cps.push({ n, pos: this.world(node.position), yaw: yawOf(node.quaternion), hw: node.scale.x * 0.5 * S }); continue }
            if(/^refRoad/.test(n)) { for(const c of node.children) rects.push({ pos: this.world(c.position), yaw: yawOf(c.quaternion), w: c.scale.x * S, l: c.scale.z * S }); continue }
            if(/^ref(Start$|InteractivePoint|Zone|PodiumConfetti|Timer|LeaderboardReset|StartingLights)|^Text/.test(n)) continue
            if(/^refLeaderboard$/.test(n)) { this.board = node; continue }
            if(/^refPodium/.test(n)) node.position.x -= 7                    // his podium stands in the road ahead of the line (his car is placed past it); here the truck drives up to the line, so it moves to the kerb
            const dynamic = /^refObjects/.test(n), kin = /^refObstacles/.test(n), rail = /^refRails/.test(n)
            const object = this.put(node, rail ? this.railsGroup : dynamic || kin ? this.dyn : this.stat)
            if(dynamic) this.resets.push(object)
            if(kin) this.bars.push({ object, base: new THREE.Vector3().copy(object.physical.initialState.position), phase: - this.bars.length })
            if(rail) this.rails = object
        }
        this.cps.sort((a, b) => a.n.localeCompare(b.n))
        this.cps.forEach((c, i) => { c.i = i; c.f = new THREE.Vector2(- Math.sin(c.yaw), - Math.cos(c.yaw)); c.lat = new THREE.Vector2(Math.cos(c.yaw), - Math.sin(c.yaw)) })
        this.setRoad(rects)
        this.setStart(rects)
        this.setRamps(ramp)
        this.setBoard()
        this.setDoors()
        // his rails stand only for a lap
        if(this.rails) g.objects.disable(this.rails)
        g.look.convert(this.group)
        this.stat.traverse(o => { delete o.userData.object })            // the fixed bodies never move their meshes: let mergeStatic fold them
        mergeStatic(this.stat)
        g.shadows.still([ this.stat, this.railsGroup, this.paving ])
        this.ready = true
        g.ticker.events.on('tick', () => this.update(), 9)
    }

    // glb coordinates (his circuit node's) → ours
    world(v, out = new THREE.Vector3()) { return out.set(O.x + S * v.x, O.y + S * v.y, O.z + S * v.z) }

    // one of his objects through the engine's Objects: colliders by name, scaled by S; fixed ones have no visual of their own
    put(node, parent)
    {
        const g = this.game
        if(/physical/i.test(node.name)) for(const c of node.children)
        {
            if(!/^(trimesh|hull|cuboid|tube|ball)/i.test(c.name)) continue
            c.position.multiplyScalar(S)
            if(/^(trimesh|hull)/i.test(c.name)) { c.geometry = c.geometry.clone(); c.geometry.scale(S, S, S) }
            else c.scale.multiplyScalar(S)
        }
        node.scale.multiplyScalar(S)
        const position = this.world(node.position)
        node.position.copy(position)
        const object = g.objects.addFromModel(node, { parent }, { position: position.clone(), rotation: node.quaternion, sleeping: true, mass: node.userData.mass })
        // his palette is read with nearest filtering and no mipmaps, or its swatches bleed into each other
        if(object.visual) object.visual.object3D.traverse(o => { const m = o.isMesh && o.material, map = m && m.name === 'palette' && m.map; if(map) { map.minFilter = map.magFilter = THREE.NearestFilter; map.generateMipmaps = false } })
        return object
    }

    // his road as asphalt on the level pad, with a pale kerb: one box per slab, merged
    setRoad(rects)
    {
        const boxes = (grow, y, h) => mergeGeometries(rects.map(r =>
        {
            const m = new THREE.Matrix4().compose(V1.set(r.pos.x, TRACK.y + y, r.pos.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.yaw), V2.set(r.w + grow, h, r.l + grow))
            return new THREE.BoxGeometry(1, 1, 1).applyMatrix4(m)
        }))
        const kerb = new THREE.Mesh(boxes(0.8, 0.02, 0.04), new THREE.MeshLambertMaterial({ color: '#d9d3c4' })), road = new THREE.Mesh(boxes(0, 0.04, 0.08), new THREE.MeshLambertMaterial({ color: '#6a6b7c' }))
        for(const m of [ kerb, road ]) { m.receiveShadow = true; m.userData.ground = true }
        road.userData.asphalt = true
        this.paving = new THREE.Group(); this.paving.add(kerb, road); this.group.add(this.paving)
        this.rects = rects
    }

    // two more of his jumps on the long straights (owner, 2 Dec: "a jump or two"), besides his own on the x -69.6 straight: one down the
    // west straight heading south, one on the diagonal back to the line (the south straight has his moving bars). Each is a copy of his
    // jump mesh and its box at S, centred on the road, its lip toward the heading. Places in world metres at S 0.55
    setRamps(ramp)
    {
        if(!ramp) return
        const g = this.game, Y = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), q = new THREE.Quaternion()
        for(const [ cx, cz, fx, fz ] of [ [ - 91.8, - 30.5, 0, - 1 ], [ - 58.5, 17.6, 0.574, - 0.819 ] ])
        {
            turn.setFromAxisAngle(Y, Math.atan2(fx, fz))                     // his jump climbs toward its local +z
            const y = TRACK.y + 0.01
            const m = ramp.mesh.clone(); m.position.set(cx, y, cz); m.quaternion.copy(turn).multiply(ramp.q); m.scale.copy(ramp.s).multiplyScalar(S)
            m.castShadow = m.receiveShadow = true; this.stat.add(m)
            q.copy(turn).multiply(ramp.boxQ)
            g.objects.add(null, { type: 'fixed', colliders: [ { shape: 'cuboid', category: 'floor', parameters: [ ramp.box.x * S / 2, ramp.box.y * S / 2, ramp.box.z * S / 2 ], position: { x: cx, y, z: cz }, quaternion: { x: q.x, y: q.y, z: q.z, w: q.w } } ] })
        }
    }

    // the start: a chequered line, a gantry with three lamps over it (as the jet's lap has), his lit door at each checkpoint
    setStart(rects)
    {
        const g = this.game, c0 = this.cps[0]
        const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32
        const x = cv.getContext('2d')
        for(let i = 0; i < 16; i++) for(let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#1d1c1b' : '#f2f0e5'; x.fillRect(i * 8, j * 8, 8, 8) }
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter
        const roadW = (rects.find(r => Math.abs((c0.pos.x - r.pos.x) * Math.cos(r.yaw) - (c0.pos.z - r.pos.z) * Math.sin(r.yaw)) < r.w / 2 && Math.abs((c0.pos.x - r.pos.x) * Math.sin(r.yaw) + (c0.pos.z - r.pos.z) * Math.cos(r.yaw)) < r.l / 2) || { w: 9 }).w
        const line = new THREE.Mesh(new THREE.PlaneGeometry(roadW, 1.2).rotateX(- Math.PI / 2), new THREE.MeshLambertMaterial({ map: tex }))
        line.position.set(c0.pos.x, TRACK.y + 0.09, c0.pos.z); line.rotation.y = c0.yaw; line.receiveShadow = true; line.userData.ground = true
        this.paving.add(line)
        const dark = new THREE.MeshLambertMaterial({ color: '#2d2c2b' }), top = 5, half = roadW / 2 + 0.5
        const ends = [ - 1, 1 ].map(s => new THREE.Vector3(c0.pos.x + c0.lat.x * s * half, TRACK.y, c0.pos.z + c0.lat.y * s * half))
        for(const e of ends)
        {
            const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, top, 0.5), dark); m.position.set(e.x, e.y + top / 2, e.z); m.castShadow = true; this.stat.add(m)
            g.objects.add(null, { type: 'fixed', colliders: [ { shape: 'cuboid', parameters: [ 0.25, top / 2, 0.25 ], position: { x: e.x, y: e.y + top / 2, z: e.z } } ] })
        }
        const bar = new THREE.Mesh(new THREE.BoxGeometry(half * 2 + 0.5, 0.5, 0.5), dark); bar.position.set(c0.pos.x, TRACK.y + top, c0.pos.z); bar.rotation.y = c0.yaw; bar.castShadow = true; this.stat.add(bar)
        this.lamps = [ - 1.6, 0, 1.6 ].map(k =>
        {
            const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), new THREE.MeshBasicMaterial({ color: '#3a2523' }))
            l.position.set(c0.pos.x + c0.lat.x * k, TRACK.y + top - 0.85, c0.pos.z + c0.lat.y * k); l.userData.keepMaterial = true; this.group.add(l)
            return l
        })
    }

    // his leaderboard plane shows this device's fastest laps, or everyone's when the shared board is on
    setBoard()
    {
        const node = this.board; if(!node) return
        const geo = node.geometry.clone(); geo.computeBoundingBox()
        const b = geo.boundingBox, size = b.getSize(V1), axes = [ 0, 1, 2 ].sort((a, c) => size.getComponent(c) - size.getComponent(a)), [ au, av ] = axes
        const pos = geo.attributes.position, uvs = new Float32Array(pos.count * 2)
        for(let i = 0; i < pos.count; i++)
        {
            uvs[i * 2] = (pos.getComponent(i, au) - b.min.getComponent(au)) / (size.getComponent(au) || 1)
            uvs[i * 2 + 1] = (pos.getComponent(i, av) - b.min.getComponent(av)) / (size.getComponent(av) || 1)
        }
        geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
        this.boardCanvas = document.createElement('canvas'); this.boardCanvas.width = 512; this.boardCanvas.height = Math.round(512 * size.getComponent(av) / (size.getComponent(au) || 1)) || 512
        this.boardTex = new THREE.CanvasTexture(this.boardCanvas); this.boardTex.colorSpace = THREE.SRGBColorSpace
        const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.boardTex, side: THREE.DoubleSide }))
        mesh.userData.keepMaterial = true
        mesh.position.copy(this.world(node.position)); mesh.quaternion.copy(node.quaternion); mesh.scale.copy(node.scale).multiplyScalar(S)
        this.group.add(mesh); this.boardMesh = mesh
        this.drawBoard()
    }

    drawBoard()
    {
        if(!this.boardCanvas) return
        const W = (this.game.site.world || {}), R = this.words, x = this.boardCanvas.getContext('2d'), w = this.boardCanvas.width, h = this.boardCanvas.height
        const shared = this.leaderboard.on, n = shared ? 5 : 3, step = (h - 90) / (n + 0.4)
        x.fillStyle = '#100f0f'; x.fillRect(0, 0, w, h)
        x.fillStyle = '#f2c94c'; x.fillRect(28, 26, 44, 5)
        x.fillStyle = '#cecdc3'; x.font = '600 30px system-ui, sans-serif'; x.fillText(R.board || (W.race || {}).board || '', 28, 66)
        for(let k = 0; k < n; k++)
        {
            const y = 70 + step * (k + 1), r = this.rows[k]
            x.fillStyle = '#878580'; x.font = '24px ui-monospace, Consolas, monospace'; x.fillText(String(k + 1), 28, y)
            x.fillStyle = k === 0 ? '#f2c94c' : '#cecdc3'; x.font = '600 30px ui-monospace, Consolas, monospace'
            x.fillText(r ? r.time.toFixed(1) + ' s' : '—', 64, y)
            if(r && r.name) { x.fillStyle = '#cecdc3'; x.font = '500 26px system-ui, sans-serif'; x.fillText(r.name.slice(0, 16), 230, y, 260) }
        }
        this.boardTex.needsUpdate = true
    }

    async refreshBoard()
    {
        const rows = await this.leaderboard.top(10, 'car')
        if(rows) { this.rows = rows; this.drawBoard(); if(this.result) this.fillResult() }
    }

    // his doors: the next checkpoint's, and the one just passed, striped columns of light that run up
    setDoors()
    {
        const g = this.game, geo = new THREE.PlaneGeometry(2, 2)
        const make = (hex) =>
        {
            const u = g.ticker.elapsedScaledUniform
            const m = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false })
            m.fog = false
            const base = uv(), stripes = base.x.mul(2 * 2.4).add(base.y.sub(u.mul(0.2))).fract().step(0.5)
            m.outputNode = vec4(color(hex).mul(2), base.y.oneMinus().mul(stripes))
            const mesh = new THREE.Mesh(geo, m); mesh.visible = false; mesh.userData.keepMaterial = true; mesh.renderOrder = 3
            this.group.add(mesh)
            return mesh
        }
        this.doorNext = make('#32ffc1'); this.doorDone = make('#cbff62')
    }

    door(mesh, c)
    {
        mesh.visible = true
        mesh.position.set(c.pos.x, TRACK.y + 1.3, c.pos.z); mesh.rotation.y = c.yaw; mesh.scale.set(c.hw + 0.4, 1.3, 1)
    }

    // ---------------------------------------------------------------- lamps and the lap
    setLamps(lit, green)
    {
        if(lit === this.lit && green === this.green) return
        if(lit > this.lit) this.game.sound.beep(false)
        this.lit = lit; this.green = green
        this.lamps.forEach((l, i) => l.material.color.set(green ? '#3ddc6a' : i < lit ? '#ff3b30' : '#3a2523'))
    }

    start(now)
    {
        const g = this.game, c0 = this.cps[0]
        this.running = true; this.t0 = now; this.next = 1; this.last = 0; this.count = 0; this.greenUntil = now + 2500
        if(this.rails) g.objects.enable(this.rails)
        for(const o of this.resets) g.objects.resetObject(o)
        this.door(this.doorNext, this.cps[1]); this.doorDone.visible = false
        g.sound.beep(true); g.juice.sparkle(V1.set(c0.pos.x, TRACK.y + 1, c0.pos.z), 22, '#ffd34d'); g.juice.shake(0.1)
        g.hud.toast(this.words.started)
    }

    // the lap is over (finished, or you left the truck): everything it showed goes
    stop()
    {
        const g = this.game
        this.running = false; this.next = 0; this.count = 0
        if(this.rails) g.objects.disable(this.rails)
        this.doorNext.visible = false; this.doorDone.visible = false
        for(const b of this.bars) b.object.physical.body.setNextKinematicTranslation(b.base), b.object.needsUpdate = true
        g.hud.race(null)
    }

    pass(i, now)
    {
        const g = this.game, c = this.cps[i], n = this.cps.length
        g.juice.sparkle(V1.set(c.pos.x + c.lat.x * c.hw, TRACK.y + 0.6, c.pos.z + c.lat.y * c.hw), 14, i ? '#32ffc1' : '#ffd34d')
        g.juice.sparkle(V1.set(c.pos.x - c.lat.x * c.hw, TRACK.y + 0.6, c.pos.z - c.lat.y * c.hw), 14, i ? '#32ffc1' : '#ffd34d')
        g.juice.shake(0.08)
        this.last = i
        this.door(this.doorDone, c)
        if(i === 0) { this.finish(now); return }                                    // the start line again
        g.sound.ring(i / n)
        this.next = (i + 1) % n
        this.door(this.doorNext, this.cps[this.next])
    }

    finish(now)
    {
        const g = this.game, R = this.words, t = (now - this.t0) / 1000, record = !this.best || t < this.best
        if(record) { this.best = t; localStorage.setItem(BEST, t.toFixed(2)) }
        this.stop()
        this.greenUntil = now + 2500
        this.lastLap = t; this.posted = false
        this.top = [ ...this.top, t ].sort((a, b) => a - b).slice(0, 3)
        localStorage.setItem(TOP, JSON.stringify(this.top.map(v => +v.toFixed(2))))
        if(!this.leaderboard.on) this.rows = this.top.map(time => ({ name: '', time }))
        this.drawBoard()
        g.sound.finish(); g.juice.confetti(V1.set(this.cps[0].pos.x, TRACK.y + 2, this.cps[0].pos.z), 60)
        g.hud.toast(`${R.lap} ${t.toFixed(1)} s · ${record ? R.newBest : `${R.best} ${this.best.toFixed(1)} s`}`, record)
        const a = g.achievements; if(a) { if(t < PRO) a.unlock('carPro'); if(t < RECORD) a.unlock('carRecord') }
        setTimeout(() => { if(g.mode === 'drive' && !this.running) this.showResult() }, 1400)
    }

    // R, falling out of the track's box: back before the last checkpoint, facing on, the lap's clock still running
    respawn()
    {
        if(!this.running || this.respawning) return
        const g = this.game, c = this.cps[this.last]
        this.respawning = true
        g.hud.wipe(() =>
        {
            g.physicalVehicle.moveTo(new THREE.Vector3(c.pos.x - c.f.x * 3.2, TRACK.y + 1.5, c.pos.z - c.f.y * 3.2), Math.atan2(- c.f.y, c.f.x))
            g.sound.hit(0.4)
            this.respawning = false
        })
        g.hud.toast(this.words.respawn)
    }

    // R: the race stops and the truck is back on the road before the start, facing it; through the line it starts again
    restart()
    {
        if(this.respawning) return
        const g = this.game, c = this.cps[0]
        this.respawning = true
        this.stop()
        g.hud.wipe(() =>
        {
            g.physicalVehicle.moveTo(new THREE.Vector3(c.pos.x - c.f.x * BACK, TRACK.y + 1.5, c.pos.z - c.f.y * BACK), Math.atan2(- c.f.y, c.f.x))
            this.respawning = false
        })
        g.hud.toast(this.words.restarted)
    }

    // ---------------------------------------------------------------- per frame
    // a pass through checkpoint c between two positions: the plane crossed forward, within its width
    cross(c, a, b)
    {
        const sa = (a.x - c.pos.x) * c.f.x + (a.z - c.pos.z) * c.f.y, sb = (b.x - c.pos.x) * c.f.x + (b.z - c.pos.z) * c.f.y
        if(!(sa < 0 && sb >= 0)) return false
        const t = sa / (sa - sb), x = a.x + (b.x - a.x) * t - c.pos.x, z = a.z + (b.z - a.z) * t - c.pos.z
        return Math.abs(x * c.lat.x + z * c.lat.y) < c.hw + RAD
    }

    update()
    {
        const g = this.game
        if(g.mode !== 'drive' || g.course && g.course.running)
        {
            if(this.running) this.stop()
            if(this.lit || this.green) this.setLamps(0, false)
            if(this.count) { this.count = 0; g.hud.race(null) }
            return
        }
        const p = g.physicalVehicle.position, R = TRACK.rect
        const near = p.x > R.x0 - 45 && p.x < R.x1 + 45 && p.z > R.z0 - 45 && p.z < R.z1 + 45
        if(near && !this.asked) { this.asked = true; this.refreshBoard() }                    // the shared board, the first time you come by
        if(!near && !this.running)
        {
            if(this.lit || this.green) this.setLamps(0, false)
            if(this.count) { this.count = 0; g.hud.race(null) }
            this.prev.copy(p); return
        }
        if(this.respawning && !this.running) { this.prev.copy(p); return }                // R: no start while the view is covered
        const now = performance.now(), jump = this.prev.distanceToSquared(p) > 25 * 25
        if(this.running) this.runTick(p, now, jump)
        else this.waitTick(p, now, jump)
        this.prev.copy(p)
    }

    // not racing, near the track: the lamps count down as you close on the start line from behind it; through it, the lap starts
    waitTick(p, now, jump)
    {
        const g = this.game, c0 = this.cps[0], green = now < this.greenUntil
        const along = (p.x - c0.pos.x) * c0.f.x + (p.z - c0.pos.z) * c0.f.y, across = Math.abs((p.x - c0.pos.x) * c0.lat.x + (p.z - c0.pos.z) * c0.lat.y)
        let lit = 0
        if(!green && along < 0 && across < c0.hw + 3) lit = along > - 12 ? 3 : along > - 22 ? 2 : along > - 34 ? 1 : 0
        this.setLamps(lit, green)
        if(!jump && !green && this.cross(c0, this.prev, p)) { this.start(now); return }
        const count = lit ? 4 - lit : 0
        if(count !== this.count)
        {
            this.count = count
            const h = this.hudState; h.keys = false; h.count = count; h.start = this.words.start || ''; h.best = this.best; h.pen = 0; h.flash = false
            g.hud.race(count ? h : null)
        }
    }

    runTick(p, now, jump)
    {
        const g = this.game, t = (now - this.t0) / 1000
        this.setLamps(0, now < this.greenUntil)
        if(!jump && this.cross(this.cps[this.next], this.prev, p)) { this.pass(this.next, now); if(!this.running) return }
        // his bars swing across the road
        for(const b of this.bars)
        {
            SHIFT.copy(b.base); SHIFT.z += Math.sin(t * 1.25 + b.phase) * BARS
            b.object.physical.body.setNextKinematicTranslation(SHIFT); b.object.needsUpdate = true
        }
        // out of the track's box, or fallen: the last checkpoint
        const R = TRACK.rect
        if(p.y < TRACK.y - 3 || p.x < R.x0 - 8 || p.x > R.x1 + 8 || p.z < R.z0 - 8 || p.z > R.z1 + 8) this.respawn()
        const h = this.hudState
        h.count = 0; h.gate = this.next; h.n = this.cps.length; h.time = t; h.best = this.best; h.pen = 0; h.keys = true
        g.hud.race(h)
    }

    // ---------------------------------------------------------------- the result: your lap, a name, the board (the jet's card)
    showResult()
    {
        const g = this.game, R = (g.site.world || {}).race || {}, W = this.words
        if(!this.lastLap || this.result) return
        const el = this.result = document.createElement('div'); el.className = 'h-result'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', W.board || R.board || '')
        const shared = this.leaderboard.on, ok = this.lastLap >= MIN
        el.innerHTML = '<div class="r-card"><header><span class="r-k">' + esc(R.yourLap) + '</span><b class="r-t">' + this.lastLap.toFixed(1) + ' s</b>'
            + '<button type="button" class="h-x" data-close aria-label="' + esc(R.close) + '">×</button></header>'
            + (shared && ok ? '<form class="r-form"><input maxlength="' + MAX + '" autocomplete="nickname" spellcheck="false" placeholder="' + esc(R.name) + '" aria-label="' + esc(R.name) + '"><button type="submit" class="r-post">' + esc(R.post) + '</button><p class="r-err" role="alert" hidden></p></form>' : '')
            + (this.lastLap < RECORD ? this.recordMail(this.lastLap) : '')
            + '<ol class="r-list"></ol></div>'
        document.getElementById('hud').appendChild(el)
        g.modes.lock(true)
        const input = el.querySelector('input'), form = el.querySelector('form')
        el.addEventListener('click', e => { if(e.target.closest('[data-close]')) this.closeResult() })
        if(input)
        {
            input.value = this.leaderboard.name
            input.addEventListener('keydown', e => { e.stopPropagation(); if(e.key === 'Escape') this.closeResult() })
            input.addEventListener('keyup', e => e.stopPropagation())
            // a name the board would refuse (Leaderboard.js nameProblem) says why and is not sent, as on the jet's card
            const err = form.querySelector('.r-err')
            input.addEventListener('input', () => { err.hidden = true })
            form.addEventListener('submit', async e =>
            {
                e.preventDefault()
                if(this.posted || !input.value.trim()) return
                const why = this.leaderboard.problem(input.value)
                if(why) { err.textContent = (R.names || {})[why] || ''; err.hidden = false; return }
                const btn = form.querySelector('button'); btn.disabled = true
                const done = await this.leaderboard.post(input.value, this.lastLap, 'car')
                if(done) { this.posted = true; btn.textContent = R.posted || ''; input.disabled = true; this.refreshBoard() }
                else btn.disabled = false
            })
            setTimeout(() => input.focus({ preventScroll: true }), 50)
        }
        this.fillResult()
        if(shared) this.refreshBoard()
    }

    // a lap under RECORD: a prefilled email to Oscar (site.js world.record, its truck subject and body). The visitor adds a name
    // and sends it themselves
    recordMail(t)
    {
        const M = (this.game.site.world || {}).record || {}; if(!M.href) return ''
        const body = (M.bodyCar || '').replace('{time}', t.toFixed(2)).replace('{date}', new Date().toISOString().slice(0, 10))
        const href = M.href + '?subject=' + encodeURIComponent(M.subjectCar || M.subject || '') + '&body=' + encodeURIComponent(body)
        return '<a class="r-mail" href="' + esc(href) + '">' + esc(M.text) + '</a>'
    }

    fillResult()
    {
        const list = this.result && this.result.querySelector('.r-list'); if(!list) return
        const me = this.leaderboard.name, mine = r => this.posted && r.name === me && Math.abs(r.time - this.lastLap) < 0.01
        list.innerHTML = this.rows.slice(0, 10).map((r, k) => '<li' + (mine(r) ? ' class="me"' : '') + '><span>' + (k + 1) + '</span><b>' + r.time.toFixed(1) + ' s</b><i>' + esc(r.name) + '</i></li>').join('')
    }

    closeResult()
    {
        if(!this.result) return
        this.result.remove(); this.result = null
        this.game.modes.lock(false)
        this.game.canvasElement.focus && this.game.canvasElement.focus()
    }
}
