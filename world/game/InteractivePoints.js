/* InteractivePoints.js — folio-2025's InteractivePoints.js (Bruno Simon, MIT), ported to our world: everything you can
   use or go into (the doors, the five people, the mailbox, the truck, the jet, the computer, the hangar's office door,
   the runway hangar's things)
   has his marker. Within sight it is a small dark diamond with a white line; when E would act on it, the diamond opens,
   its one-word label slides out in his label type (Amatic SC) and his Enter key icon springs up in the middle. Too far,
   in the air, or while a panel, the map, the room or a door is open, it shrinks away.
   His materials, sizes, colours (#251f2b, white) and timings (elastic.out(1.3,0.4) 1.5 s open, back.in(4.5) 0.6 s close,
   the key elastic.out(1.3,0.8) after 0.6 s, the label power2 0.6 s) are kept. Ours: the tweens run on the game's ticker
   (the same gsap eases), the group turns to face the camera (his faced a fixed corner), and which point is open follows
   Modes.action(), so the marker and E always agree. Words: site.js world.places, world.doors labels, home.sections. */
import * as THREE from 'three/webgpu'
import { color, Fn, max, mix, step, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import gsap from 'gsap'
import { Game } from '../engine/Game.js'
import { FONT, loadFont } from './Props.js'

const HIDDEN = 3, OPEN = 4, CONCEALED = 5                     // his states
const SIGHT = { foot: 48, drive: 80 }                         // m: a concealed diamond shows this close (none in the air)
const SCALE = 1.1                                             // his group scale is 0.85; our things stand a little bigger
const V = new THREE.Vector3(), C = new THREE.Vector3(), UP = new THREE.Vector3(), Q = new THREE.Quaternion()
const REF = 30                                                // m: the play camera's distance; closer than this the marker keeps its screen size

export class InteractivePoints
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        this.items = []
        this.tweens = []
        this.active = null
        this.revealed = false
        this.backColor = uniform(color('#251f2b'))
        this.frontColor = uniform(color('#ffffff'))
        this.plane = new THREE.PlaneGeometry(2, 2)
        this.labelGeometry = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0)
        this.setKeyIcon()
        loadFont().then(() => this.build())
        g.ticker.events.on('tick', () => this.update(), 10.5)
    }

    // ---------------------------------------------------------------- tweens on the game's clock, with gsap's eases
    to(target, key, value, duration, ease, delay = 0, done = null)
    {
        this.tweens = this.tweens.filter(t => !(t.target === target && t.key === key))
        this.tweens.push({ target, key, from: target[key], value, duration, ease: gsap.parseEase(ease), delay, t: 0, done })
    }

    tick(dt)
    {
        for(const t of this.tweens)
        {
            if(t.delay > 0) { t.delay -= dt; if(t.delay > 0) continue; t.from = t.target[t.key] }
            t.t = Math.min(1, t.t + dt / t.duration)
            t.target[t.key] = t.from + (t.value - t.from) * t.ease(t.t)
        }
        const ended = this.tweens.filter(t => t.t >= 1)
        if(ended.length) { this.tweens = this.tweens.filter(t => t.t < 1); for(const t of ended) t.done && t.done() }
    }

    // his key icon: one mesh, moved into whichever point is open
    setKeyIcon()
    {
        const tex = new THREE.TextureLoader().load('bruno/interactivePoints/interactivePointsKeyIconEnter.png')
        const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false })
        m.fog = false
        const front = this.frontColor
        m.outputNode = Fn(() =>
        {
            texture(tex, vec2(uv().x, uv().y.oneMinus())).r.lessThan(0.5).discard()
            return vec4(vec3(front), 1)
        })()
        const mesh = this.keyIcon = new THREE.Mesh(this.plane, m)
        mesh.renderOrder = 8; mesh.position.z = 0.01; mesh.scale.setScalar(0); mesh.visible = false
        mesh.userData.keepMaterial = true
        this.key = { s: 0 }
        this.touch = matchMedia('(pointer: coarse)').matches
    }

    // ---------------------------------------------------------------- what has a point
    build()
    {
        const g = this.game, S = g.site, W = S.world || {}, P = W.places || {}, H = g.stage.height
        const add = (id, text, at, o = {}) => { if(text) this.items.push(this.create(id, text, at, o)) }
        for(const st of (g.stations && g.stations.list) || [])
            add('person', st.section.title, (o) => o.set(st.x, H(st.x, st.z) + 2.45, st.z), { station: st })
        for(const d of (g.room && g.room.doors) || [])
            if(d.label && !d.walkIn) add('door', d.label, (o) => o.copy(d.front).setY(d.front.y + 1.7), { door: d })
        const hd = g.room && g.room.hangarDoors                 // the runway hangar's things (HangarDoors.js)
        for(const t of (hd && hd.things) || []) add('thing', t.label, (o) => o.copy(t.mark), { thing: t })
        if(g.mailbox) add('mailbox', P.mailbox, (o) => o.copy(g.mailbox.position).setY(g.mailbox.position.y + 1.7))
        add('truck', P.truck, (o) => o.copy(g.physicalVehicle.position).setY(g.physicalVehicle.position.y + 2.1), { hideIn: 'drive' })
        add('jet', P.jet, (o) => o.copy(g.jet.door).setY(g.jet.door.y + 1.4), { hideIn: 'fly' })
        if(g.treasure) add('chest', P.chest, (o) => o.copy(g.treasure.position).setY(g.treasure.position.y + 1.3), { gone: () => g.treasure.opened })
        add('computer', P.computer, (o) => o.copy(g.desk.front).setY(g.desk.front.y + 1.5))
        if(g.hangar && g.hangar.doorPoint) add('office', P.office, (o) => o.copy(g.hangar.doorPoint()).setY(g.hangar.doorPoint().y + 1.9))
        g.reveal.then(() => { this.revealed = true })
    }

    // his create(): a group with the diamond and the label; ALIGN_LEFT (the label to the right of the diamond)
    create(kind, text, at, o)
    {
        const g = this.game
        const group = new THREE.Group()
        group.rotation.reorder('YXZ'); group.rotation.x = - Math.PI * 0.15
        group.scale.setScalar(SCALE * 0.85)
        group.visible = false
        g.scene.add(group)

        // the label: his 64 px canvas, black with the text in white, read as a mask
        const height = 64, left = 60, right = 12, font = `700 ${height}px ${FONT}`
        const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')
        ctx.font = font
        const width = Math.ceil(ctx.measureText(text).width) + left + right + 2
        canvas.width = width; canvas.height = height
        ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, width, height)
        ctx.font = font; ctx.fillStyle = '#ffffff'; ctx.textAlign = 'start'; ctx.textBaseline = 'middle'
        ctx.fillText(text, left + 1, height * 0.5 + 2)
        const labelTexture = new THREE.CanvasTexture(canvas)
        labelTexture.minFilter = labelTexture.magFilter = THREE.NearestFilter; labelTexture.generateMipmaps = false

        const fog = g.fog, back = this.backColor, frontC = this.frontColor
        const fogged = () => fog ? mix(back, fog.color, fog.strength) : back
        const labelOffset = uniform(1)
        const labelMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: true })
        labelMaterial.fog = false
        labelMaterial.outputNode = Fn(() =>
        {
            const u = vec2(uv().x.sub(labelOffset), uv().y)
            const t = texture(labelTexture, u).r
            u.x.greaterThan(1).discard()
            u.x.lessThan(0).discard()
            return vec4(mix(fogged(), frontC, t), 1)
        })()
        const label = new THREE.Mesh(this.labelGeometry, labelMaterial)
        label.renderOrder = 6; label.scale.set(0.75 * width / height, 0.75, 1); label.position.z = - 0.01; label.visible = false
        group.add(label)

        // the diamond: a square turned 45°, its size the threshold, a white line inside its edge
        const threshold = uniform(0), lineThickness = uniform(0.15), lineOffset = uniform(0.175)
        const diamondMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: true })
        diamondMaterial.fog = false
        diamondMaterial.outputNode = Fn(() =>
        {
            const q = uv()
            const distance = max(q.x.sub(0.5).abs(), q.y.sub(0.5).abs()).mul(2)
            const line = step(threshold.sub(distance).sub(lineOffset).abs(), lineThickness.mul(0.5))
            distance.greaterThan(threshold).discard()
            return vec4(mix(fogged(), frontC, line), 1)
        })()
        const diamond = new THREE.Mesh(this.plane, diamondMaterial)
        diamond.renderOrder = 7; diamond.rotation.z = Math.PI * 0.25; diamond.visible = false
        group.add(diamond)
        for(const m of [ label, diamond ]) { m.userData.keepMaterial = true; m.frustumCulled = false }

        const item = { kind, text, at, ...o, group, label, diamond, state: HIDDEN, materials: [ labelMaterial, diamondMaterial ], u: { threshold, lineThickness, lineOffset, labelOffset } }
        return item
    }

    depth(item, on)
    {
        for(const m of item.materials) { m.depthTest = on; m.needsUpdate = true }
    }

    // ---------------------------------------------------------------- his hide, reveal and conceal
    hide(item)
    {
        if(item.state === HIDDEN) return
        item.state = HIDDEN
        const u = item.u
        this.to(u.threshold, 'value', 0, 0.6, 'back.in(4.5)')
        this.to(u.lineThickness, 'value', 0.15, 0.6, 'back.in(4.5)')
        this.to(u.lineOffset, 'value', 0.175, 0.6, 'back.in(4.5)', 0, () => { if(item.state === HIDDEN) { item.diamond.visible = item.label.visible = false; item.group.visible = false } })
        this.to(u.labelOffset, 'value', 1, 0.6, 'power2.in')
        if(this.active === item) { this.keyOut(); this.active = null }
    }

    reveal(item)
    {
        if(item.state === OPEN) return
        item.state = OPEN
        const u = item.u
        item.group.visible = item.diamond.visible = item.label.visible = true
        this.to(u.threshold, 'value', 0.5, 1.5, 'elastic.out(1.3,0.4)')
        this.to(u.lineThickness, 'value', 0.075, 1.5, 'elastic.out(1.3,0.4)')
        this.to(u.lineOffset, 'value', 0.15, 1.5, 'elastic.out(1.3,0.4)')
        this.to(u.labelOffset, 'value', 0, 0.6, 'power2.out', 0.2)
        if(!this.touch)
        {
            item.group.add(this.keyIcon)
            this.keyIcon.visible = true; this.key.s = 0; this.keyIcon.scale.setScalar(0)
            this.to(this.key, 's', 0.25, 1.5, 'elastic.out(1.3,0.8)', 0.6)
        }
        this.depth(item, false)
        this.game.sound && this.game.sound.paper(true)
    }

    conceal(item)
    {
        if(item.state === CONCEALED) return
        const was = item.state
        item.state = CONCEALED
        const u = item.u, ease = was === HIDDEN ? 'power2.out' : 'back.in(4.5)'
        if(was === OPEN) this.game.sound && this.game.sound.paper(false)
        item.group.visible = item.diamond.visible = true
        this.to(u.threshold, 'value', 0.25, 0.6, ease, 0.2)
        this.to(u.lineThickness, 'value', 0.15, 0.6, ease, 0.2)
        this.to(u.lineOffset, 'value', 0.175, 0.6, ease, 0.2, () => { if(item.state === CONCEALED) { item.label.visible = false; this.depth(item, true) } })
        this.to(u.labelOffset, 'value', - 1, 0.6, 'power2.in')
        if(this.active === item) { this.keyOut(); this.active = null }
    }

    keyOut() { this.to(this.key, 's', 0, 0.6, 'power2.in', 0, () => { if(this.key.s <= 0.001) this.keyIcon.visible = false }) }

    // ---------------------------------------------------------------- which point E acts on: Modes.action()'s own order
    current()
    {
        const g = this.game, a = g.modes && g.modes.action()
        if(!a || a.rope) return null                                     // the called jet's rope has no point: the prompt shows
        const st = g.stations && g.stations.near
        if(g.mode === 'drive') return st ? this.items.find(i => i.station === st) || null : a.thing ? this.items.find(i => i.thing === a.thing) || null : null
        if(g.mode !== 'foot') return null
        if(st) return this.items.find(i => i.station === st) || null
        if(a.thing) return this.items.find(i => i.thing === a.thing) || null
        const p = g.walker.position
        if(g.hangar && g.hangar.nearDoor && g.hangar.nearDoor(p)) return this.items.find(i => i.kind === 'office') || null
        if(a.chest) return this.items.find(i => i.kind === 'chest') || null
        if(a.door) return this.items.find(i => i.door === a.door) || null
        if(g.mailbox && g.mailbox.near(p)) return this.items.find(i => i.kind === 'mailbox') || null
        if(p.distanceTo(g.physicalVehicle.position) < 4) return this.items.find(i => i.kind === 'truck') || null
        if(p.distanceTo(g.jet.door) < 5 && g.jet.state.ground) return this.items.find(i => i.kind === 'jet') || null
        if(p.distanceTo(g.desk.front) < 3.5) return this.items.find(i => i.kind === 'computer') || null
        return null
    }

    // Hud.prompt asks: is the thing E acts on already shown by an open point? A person's point sits behind their
    // speech bubble, so for a person the prompt shows instead
    covers() { const c = !this.touch && this.revealed && this.items.length > 0 && this.current(); return !!c && !c.station }

    update()
    {
        const g = this.game, dt = Math.min(g.ticker.delta || 0.016, 0.1)
        if(!this.items.length) return
        this.tick(dt)
        this.keyIcon.scale.setScalar(this.key.s)
        const busy = !this.revealed || (g.places && g.places.busy(false)) || g.mode === 'off'
        const sight = SIGHT[g.mode] || 0
        const me = g.modes.activePosition()
        const want = busy || !sight ? null : this.current()
        g.view.camera.getWorldPosition(C)
        for(const item of this.items)
        {
            item.at(V)
            const near = !busy && sight && item.hideIn !== g.mode && !(item.gone && item.gone()) && Math.hypot(V.x - me.x, V.z - me.z) < sight
            if(!near) this.hide(item)
            else if(item === want) { if(this.active && this.active !== item) this.conceal(this.active); this.active = item; this.reveal(item) }
            else this.conceal(item)
            if(!item.group.visible) continue
            // steady screen size: nearer than the play camera it scales down, and it rides above the robot instead of over it
            const k = Math.min(1, Math.max(0.3, V.distanceTo(C) / REF))
            item.group.scale.setScalar(SCALE * 0.85 * k)
            if(item.kind !== 'person') { g.view.camera.getWorldQuaternion(Q); V.addScaledVector(UP.set(0, 1, 0).applyQuaternion(Q), 1.1 * k) }
            item.group.position.copy(V)
            item.group.rotation.y = Math.atan2(C.x - V.x, C.z - V.z)
        }
    }
}
