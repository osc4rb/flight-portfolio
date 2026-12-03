/* Portal.js — going through a door. The person turns to the door, the camera eases down from the play corner to just
   behind and above their head (the opening's own timing, Reveal.js: about a second, eased in and out), the door
   swings in, white light pours out of the doorway and grows from it until it fills the screen. At full white the
   place behind the door comes in: the 3D room (`inside`), a page inside the world (`frame`), or another site
   (`navigate`); then the white fades away. exit() plays it back: a white flash, the person outside the door facing
   out, the camera easing back to play, the door swinging shut. No words during any of it.
   The frame is a full-screen page above the canvas with one back button (site.js → world.portal.back); Esc closes it,
   and a framed page (it gets ?framed=1) can close it with postMessage({ type: 'portal-close' }); it may say
   'portal-ready' when loaded, and is told 'portal-shown' once the white has gone (place.html). While it is open the
   island renders one frame in thirty and its sound is suspended.

   await game.portal.enter({ id, door, front, color, url, frame, inside, navigate, name })
   await game.portal.exit({ outside })      outside: optional, run at full white (leaving the 3D room)
   await game.portal.page(url, title)        a page in the frame where there is no door (resolves when closed)
   game.portal.busy, game.portal.open, game.portal.reset() */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'

const UP = new THREE.Vector3(0, 1, 0)
const M4 = new THREE.Matrix4(), Q = new THREE.Quaternion()   // scratch, reused every frame
const HEAD = 1.45                                   // the robot's height (Walker.setModel), feet at position.y − 0.8
const FEET = 0.8
const LENS = 50                                     // ° vertical, behind the head (View's play camera is 25°)
const OPEN = 1.75                                   // rad: the door ends 100° in from shut
const T = {                                         // seconds
    approach: 1.1,                                  // camera from the play corner to behind the head
    doorAt: 0.5, door: 0.95,                        // the door swings
    lightAt: 0.6, light: 0.85,                      // the doorway lights up
    flood: 0.6,                                     // the white grows from the doorway to the whole screen
    hold: 0.2, fade: 0.7,                           // full white, then the place shows
    flash: 0.28, back: 1.2, outFade: 0.7, close: 0.9,
}
const clamp01 = v => Math.max(0, Math.min(1, v))
const inOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(- 2 * t + 2, 3) / 2
const inQuad = t => t * t
const outQuad = t => 1 - (1 - t) * (1 - t)
const span = (t, a, d) => clamp01((t - a) / d)
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))
const lerp = (a, b, k) => a + (b - a) * k

export class Portal
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        this.words = (g.site.world || {}).portal || {}
        this.busy = false
        this.open = false                           // a frame is showing
        this.anims = []
        this.override = cam => this.camera(cam)
        this.cache = new Map()                      // door object -> its measured pose (and its glow pieces), built at idle
        this.setDom()
        this.warmLater()
        g.ticker.events.on('tick', () => this.update(), 5)       // before View (7) asks for the camera, before Walker (2.5) moves
        addEventListener('keydown', e => { if((e.key === 'Escape' || (e.code === 'KeyE' && !/INPUT|TEXTAREA/.test((e.target || {}).tagName))) && this.open && !this.busy) { e.preventDefault(); this.exit() } })
        addEventListener('message', e =>
        {
            if(!this.iframe || e.source !== this.iframe.contentWindow || !e.data) return
            if(e.data.type === 'portal-ready' && this.frameReady) this.frameReady()
            if(e.data.type === 'portal-close' && this.open && !this.busy) this.exit()
        })
        addEventListener('popstate', () =>
        {
            if(this.ownBack) { this.ownBack = false; return }                       // our own step back off the page's entry
            if(this.shutting) return                                                // a second Back during the closing flash: it only used up the guard entry
            if(!this.open) return; if(this.busy) this.popped = true; else this.exit({ popped: true })
        })
        // back from another site through the browser's back button: the page comes back from the cache still white
        addEventListener('pageshow', e => { if(e.persisted && this.leaving) this.reset() })
    }

    // ---------------------------------------------------------------- per-door work done ahead, one door per idle slot
    cached(o)
    {
        const c = this.cache.get(o.door)
        if(c && c.d && c.d.front.distanceToSquared(o.front) < 1e-6) { c.d.id = o.id; c.d.color = o.color || '#ffffff'; return c.d }
        const d = this.measure(o); d.glowParts = this.buildGlow(d)
        this.cache.set(o.door, { d })
        return d
    }

    warmLater(tries = 0)
    {
        const g = this.game, idle = fn => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 60))
        const todo = () => ((g.room && g.room.doors) || []).filter(x => !x.walkIn && (x.anchor || x.obj) && x.front && !this.cache.has(x.anchor || x.obj))
        const step = () =>
        {
            if(this.busy || this.open || (g.reveal && g.reveal.active)) return setTimeout(() => idle(step), 800)
            const x = todo()[0]
            if(x) { try { this.cached({ id: x.id, door: x.anchor || x.obj, front: x.front.clone(), color: x.color || '#f2c94c' }) } catch(e) { this.cache.set(x.anchor || x.obj, { d: null }) } return idle(step) }
            if(tries++ < 40 && !(g.room && g.room.doors && g.room.doors.length)) setTimeout(() => idle(step), 1000)
        }
        setTimeout(() => idle(step), 2000)
    }

    // ---------------------------------------------------------------- the white light and the frame
    setDom()
    {
        this.lightEl = document.createElement('div'); this.lightEl.className = 'portal-light'; this.lightEl.setAttribute('aria-hidden', 'true')
        document.body.appendChild(this.lightEl)
        this.frameEl = document.createElement('div'); this.frameEl.className = 'portal-frame'; this.frameEl.tabIndex = - 1
        this.backEl = document.createElement('button'); this.backEl.type = 'button'; this.backEl.className = 'h-btn portal-back'
        this.backEl.textContent = this.words.back || ''
        const k = document.createElement('kbd'); k.textContent = 'E'; this.backEl.append(' ', k)
        this.backEl.addEventListener('click', () => this.exit())
        this.frameEl.appendChild(this.backEl)
        document.body.appendChild(this.frameEl)
    }

    // a: the glow's strength, r: its radius in px, x/y: its centre in px, fill: solid white over everything
    light(a, r, x, y, fill)
    {
        const s = this.lightEl.style
        if(a <= 0 && fill <= 0) { this.lightEl.classList.remove('on'); return }
        this.lightEl.classList.add('on')
        s.setProperty('--pa', a.toFixed(3)); s.setProperty('--pr', Math.round(r) + 'px')
        s.setProperty('--px', Math.round(x) + 'px'); s.setProperty('--py', Math.round(y) + 'px'); s.setProperty('--pf', fill.toFixed(3))
    }

    // where the doorway is on screen, and how tall
    screen()
    {
        const cam = this.game.view.camera, W = innerWidth, H = innerHeight, d = this.target
        const c = d.light.clone().project(cam)
        if(c.z > 1 || Math.abs(c.x) > 1.5 || Math.abs(c.y) > 1.5) return { x: W / 2, y: H / 2, h: H * 0.2 }
        const top = d.light.clone().addScaledVector(UP, d.size.y / 2).project(cam), bot = d.light.clone().addScaledVector(UP, - d.size.y / 2).project(cam)
        return { x: (c.x + 1) / 2 * W, y: (1 - c.y) / 2 * H, h: Math.abs(top.y - bot.y) / 2 * H }
    }

    // ---------------------------------------------------------------- the door: its swinging part and its light
    measure(o)
    {
        const g = this.game, door = o.door, front = o.front.clone()
        door.updateMatrixWorld(true)
        const origin = door.getWorldPosition(new THREE.Vector3())
        const n = origin.clone().sub(front).setY(0); if(n.lengthSq() < 1e-6) n.set(0, 0, - 1); n.normalize()   // into the door
        const d = { id: o.id, door, front, n, out: n.clone().negate(), color: o.color || '#ffffff', yawIn: Math.atan2(- n.z, n.x) }
        d.yawOut = Math.atan2(- d.out.z, d.out.x)
        const panel = door.getObjectByName('Panel') || door.getObjectByName('Door')
        const dark = door.getObjectByName('dark')
        if(dark) d.dark = dark
        if(panel && panel.parent)
        {
            const P = panel.parent, inv = P.matrixWorld.clone().invert(), scale = P.matrixWorld.getMaxScaleOnAxis()
            const w = n.clone().transformDirection(inv).setY(0).normalize()            // into the door, in the panel's parent's space
            const u = new THREE.Vector3(w.z, 0, - w.x)                                  // across it, same handedness as x/z
            const c = origin.clone().applyMatrix4(inv)
            const pts = []
            panel.traverse(m =>
            {
                if(!m.isMesh || !m.geometry) return
                if(!m.geometry.boundingBox) m.geometry.computeBoundingBox()
                const b = m.geometry.boundingBox, L = inv.clone().multiply(m.matrixWorld)
                for(let i = 0; i < 8; i++) pts.push(new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(L))
            })
            if(pts.length)
            {
                const U = p => p.clone().sub(c).dot(u), Wd = p => p.clone().sub(c).dot(w)
                let u0 = Infinity, u1 = - Infinity, w0 = Infinity, w1 = - Infinity, y0 = Infinity, y1 = - Infinity
                for(const p of pts) { const a = U(p), b = Wd(p); u0 = Math.min(u0, a); u1 = Math.max(u1, a); w0 = Math.min(w0, b); w1 = Math.max(w1, b); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y) }
                // the hinge: on the inner face, the side away from the knob (our door models keep it as its own node),
                // else the side farther from the door's middle, left on a tie
                const knob = door.getObjectByName('knob'), ku = knob && knob.parent === P ? U(this.centre(knob, inv)) : null
                const uh = ku !== null ? (Math.abs(ku - u0) > Math.abs(ku - u1) ? u0 : u1) : Math.abs(u0) >= Math.abs(u1) - 0.02 * scale ? u0 : u1, side = uh <= 0 ? 1 : - 1
                const hinge = c.clone().addScaledVector(u, uh).addScaledVector(w, w1)
                let far = null, width = 0
                for(const p of pts) { const l = Math.hypot(U(p) - uh, Wd(p) - w1); if(l > width) { width = l; far = p } }
                const now = Math.atan2(Wd(far) - w1, U(far) - uh), want = side > 0 ? OPEN : Math.PI - OPEN
                hinge.y = panel.position.y
                // the knob is its own node in our door models: it swings with the panel
                const parts = [ panel ]
                if(ku !== null) parts.push(knob)
                d.panel = { parts: parts.map(obj => ({ obj, pos: obj.position.clone(), quat: obj.quaternion.clone() })), hinge, beta: - wrap(want - now), axis: UP.clone(), open: 0 }
                // the opening: where the panel stands when shut, just in front of its outer face
                const shut = u1 - u0 > width * 0.9, across = shut ? Math.min(width, u1 - u0) : width
                const thick = shut ? w1 - w0 : Math.min(w1 - w0, 0.1 / Math.max(scale, 0.01))   // an ajar panel's depth is its swing
                const mid = c.clone().addScaledVector(u, uh + side * across / 2).addScaledVector(w, w1 - thick - 0.012 / Math.max(scale, 0.01))
                mid.y = (y0 + y1) / 2
                d.light = mid.applyMatrix4(P.matrixWorld)
                d.size = new THREE.Vector2(across * scale * 0.98, (y1 - y0) * scale * 0.98)
            }
        }
        const op = door.userData.opening                                            // a wide opening (HangarDoors.js): its own light
        if(op && !d.light) { d.light = op.light.clone(); d.size = op.size.clone() }
        if(!d.light)
        {
            const box = new THREE.Box3().setFromObject(door), h = Math.min(2.4, Math.max(1.6, box.max.y - box.min.y))
            d.light = origin.clone().addScaledVector(d.out, 0.15); d.light.y = front.y + h / 2 + 0.05
            d.size = new THREE.Vector2(1.1, h)
        }
        return d
    }

    // the middle of an object's meshes, in the space `inv` maps world into (baked models keep their nodes at 0)
    centre(obj, inv)
    {
        const box = new THREE.Box3()
        obj.traverse(m =>
        {
            if(!m.isMesh || !m.geometry) return
            if(!m.geometry.boundingBox) m.geometry.computeBoundingBox()
            box.union(m.geometry.boundingBox.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld)))
        })
        return box.isEmpty() ? obj.position.clone() : box.getCenter(new THREE.Vector3())
    }

    swing(s)
    {
        const p = this.target && this.target.panel; if(!p) return
        const q = new THREE.Quaternion().setFromAxisAngle(p.axis, p.beta * s)
        for(const part of p.parts)
        {
            part.obj.quaternion.copy(q).multiply(part.quat)
            part.obj.position.copy(part.pos).sub(p.hinge).applyQuaternion(q).add(p.hinge)
            part.obj.updateMatrixWorld(true)
        }
        p.open = s
    }

    // the light in the doorway: a bright card, a soft halo around the frame, a pool on the ground in front
    glowTexture()
    {
        if(this.tex) return this.tex
        const c = document.createElement('canvas'); c.width = c.height = 128
        const x = c.getContext('2d'), r = x.createRadialGradient(64, 64, 0, 64, 64, 64)
        r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)')
        x.fillStyle = r; x.fillRect(0, 0, 128, 128)
        this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace
        return this.tex
    }

    buildGlow(d)
    {
        const g = this.game
        const mat = map => { const m = new THREE.MeshBasicMaterial({ color: '#ffffff', map: map || null, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }); m.fog = false; return m }
        const face = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.out)
        const card = new THREE.Mesh(new THREE.PlaneGeometry(d.size.x, d.size.y), mat())
        card.position.copy(d.light); card.quaternion.copy(face)
        const halo = new THREE.Mesh(new THREE.PlaneGeometry(d.size.x * 2.6, d.size.y * 1.7), mat(this.glowTexture()))
        halo.position.copy(d.light).addScaledVector(d.out, 0.04); halo.quaternion.copy(face)
        const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat(this.glowTexture()))
        pool.position.copy(d.light).addScaledVector(d.out, 1.2)
        const ground = g.stage && g.stage.height ? g.stage.height(pool.position.x, pool.position.z) : d.front.y
        pool.position.y = Math.max(ground, d.front.y) + 0.05; pool.rotation.set(- Math.PI / 2, 0, d.yawOut); pool.scale.set(2.4, d.size.x * 2.2, 1)
        const parts = [ card, halo, pool ]
        for(const m of parts) { m.renderOrder = 20; m.castShadow = m.receiveShadow = false; m.userData.keepMaterial = true; m.userData.noReveal = true; m.frustumCulled = false }
        return parts
    }

    addGlow()
    {
        const d = this.target, g = this.game
        this.glow = d.glowParts || (d.glowParts = this.buildGlow(d))
        for(const m of this.glow) { m.material.opacity = 0; g.scene.add(m) }
        // the dark inside a free-standing door goes: the light is behind the door now
        if(d.dark && d.darkWas === undefined) d.darkWas = d.dark.visible
    }

    setGlow(v)
    {
        if(!this.glow) return
        const [ card, halo, pool ] = this.glow, b = 1 + v * 1.6
        card.material.opacity = v; card.material.color.setRGB(b, b * 0.985, b * 0.95)
        halo.material.opacity = v * 0.75; pool.material.opacity = v * 0.6
        if(this.target.dark) this.target.dark.visible = v > 0.02 ? false : this.target.darkWas !== false
    }

    removeGlow()
    {
        if(!this.glow) return
        for(const m of this.glow) m.removeFromParent()      // kept (cached with the door) for the next time
        this.glow = null
        const d = this.target; if(d && d.dark) d.dark.visible = d.darkWas !== false
    }

    // ---------------------------------------------------------------- the camera
    head()
    {
        const g = this.game, d = this.target
        if(g.mode === 'foot' && g.walker) { const p = g.walker.position; return new THREE.Vector3(p.x, p.y - FEET + HEAD, p.z) }
        return d.front.clone().setY(d.front.y + HEAD)
    }

    pose()
    {
        const c = this.cam, d = this.target, head = this.head()
        if(c.out)
        {
            // just inside the doorway, over the head, looking out at what is ahead
            const pos = head.clone().addScaledVector(d.n, 1.15).addScaledVector(UP, 0.38)
            return { pos, aim: head.clone().addScaledVector(d.out, 6).addScaledVector(UP, - 0.5) }
        }
        const back = lerp(1.15, 0.3, c.push), up = lerp(0.38, 0.22, c.push)
        return { pos: head.clone().addScaledVector(d.n, - back).addScaledVector(UP, up), aim: d.light }
    }

    camera(cam)
    {
        if(this.prev) this.prev(cam)
        const c = this.cam; if(!c || !this.target) return
        if(c.k > 0)
        {
            const p = this.pose()
            Q.setFromRotationMatrix(M4.lookAt(p.pos, p.aim, UP))
            cam.position.lerp(p.pos, c.k); cam.quaternion.slerp(Q, c.k)
        }
        // his play lens is 25°: the shot over the shoulder opens to a first-person lens, then closes on the light
        const v = this.game.view, f = lerp(this.fov0, LENS, c.k) * (1 - 0.24 * c.zoom)
        for(const k of [ v.camera, v.defaultCamera ]) if(Math.abs(k.fov - f) > 0.01) { k.fov = f; k.updateProjectionMatrix() }
    }

    takeCamera(out)
    {
        const g = this.game
        this.fov0 = g.view.camera.fov
        this.cam = { k: 0, push: 0, zoom: 0, out: !!out }
        if(g.cameraOverride !== this.override) { this.prev = g.cameraOverride || null; g.cameraOverride = this.override }
    }

    releaseCamera()
    {
        const g = this.game, v = g.view
        if(this.cam && this.fov0) for(const k of [ v.camera, v.defaultCamera ]) { k.fov = this.fov0; k.updateProjectionMatrix() }
        if(g.cameraOverride === this.override) g.cameraOverride = this.prev || null
        this.prev = null; this.cam = null; this.override.chase = false
    }

    // ---------------------------------------------------------------- the person
    // walk to the door's front and turn to face it (Walker reads its speed and yaw; the modes are locked)
    steer(dt)
    {
        const g = this.game, w = g.walker, d = this.target, s = this.walk
        if(!s || g.mode !== 'foot' || !w || !w.active) return
        const p = w.position, dx = s.to.x - p.x, dz = s.to.z - p.z, l = Math.hypot(dx, dz)
        let want = s.yaw
        if(s.go && l > 0.12 && s.t < 1.6) { want = Math.atan2(- dz, dx); w.speed = Math.min(s.speed, l * 5 + 0.6) }
        else s.go = false
        s.t += dt
        w.yaw += wrap(want - w.yaw) * Math.min(1, dt * (s.go ? 12 : 8))
        w.still = - 1e3                                                    // no turning to face the camera meanwhile
        if(!s.go && d && Math.abs(wrap(s.yaw - w.yaw)) < 0.01) w.yaw = s.yaw
    }

    // ---------------------------------------------------------------- labels and the HUD stay out of it
    hideLabels(on)
    {
        if(on)
        {
            this.sprites = []
            this.game.scene.traverse(o => { if(o.isSprite && o.material && o.material.map && o.material.map.isCanvasTexture) this.sprites.push({ o, was: o.visible }) })
        }
        else if(this.sprites) { for(const s of this.sprites) s.o.visible = s.was; this.sprites = null }
    }

    classes(portal, frame)
    {
        const h = document.documentElement
        h.classList.toggle('portal', !!portal)
        if(frame !== undefined) h.classList.toggle('portal-open', !!frame)
    }

    // ---------------------------------------------------------------- the island under the frame
    pauseWorld(on)
    {
        const g = this.game, r = g.rendering, snd = g.sound
        if(on && !this.paused)
        {
            this.paused = true; this.frameCount = 0
            const render = r.render
            r.render = () => { if(this.frameCount++ % 30 === 0) return render.call(r) }
            this.restoreRender = () => { delete r.render; if(r.render !== render) r.render = render }
            if(snd && snd.ctx && snd.ctx.state === 'running') { this.soundWas = true; snd.ctx.suspend().catch(() => {}) }
        }
        if(!on && this.paused)
        {
            this.paused = false
            this.restoreRender && this.restoreRender(); this.restoreRender = null
            if(this.soundWas && snd && snd.ctx) snd.ctx.resume().catch(() => {})
            this.soundWas = false
        }
    }

    // ---------------------------------------------------------------- sound: the latch, a soft rise, the white light
    play(what)
    {
        const s = this.game.sound; if(!s || !s.ok) return
        s.door(what)
    }

    // ---------------------------------------------------------------- timing, on the world's own ticker
    run(dur, fn)
    {
        return new Promise(resolve => this.anims.push({ t: 0, dur: Math.max(0, dur), fn, resolve }))
    }

    update()
    {
        const dt = Math.min(this.game.ticker.delta || 0, 1 / 20)
        if(this.walk) this.steer(dt)
        if(this.paused) { const c = this.game.sound && this.game.sound.ctx; if(c && c.state === 'running') { this.soundWas = true; c.suspend().catch(() => {}) } }
        if(this.sprites) for(const s of this.sprites) s.o.visible = false
        if(!this.anims.length) return
        for(const a of this.anims.slice())
        {
            a.t += dt
            const k = a.dur ? Math.min(1, a.t / a.dur) : 1
            a.fn && a.fn(k, a.t)
            if(k >= 1) { this.anims.splice(this.anims.indexOf(a), 1); a.resolve() }
        }
    }

    reduced() { return matchMedia('(prefers-reduced-motion: reduce)').matches }

    // ---------------------------------------------------------------- in
    async enter(o = {})
    {
        const g = this.game
        if(this.busy || this.open || !o.door || !o.front || g.mode === 'fly' || g.mode === 'glide') return
        this.busy = true
        this.popped = false
        const reduce = this.reduced()
        const d = this.target = this.cached(o)
        d.opts = o
        g.modes && g.modes.lock(true)
        g.hud && g.hud.prompt && g.hud.prompt(null)
        g.room && g.room.sign && g.room.sign(null)
        this.classes(true)
        this.hideLabels(true)
        this.addGlow()

        // the person: to the front of the door, facing in (a click from far away puts them near it first)
        const w = g.walker
        if(g.mode === 'foot' && w && w.active)
        {
            const to = d.front.clone(), far = Math.hypot(w.position.x - to.x, w.position.z - to.z)
            const ahead = (w.position.x - d.light.x) * d.out.x + (w.position.z - d.light.z) * d.out.z     // m in front of the doorway
            if(far > 9 || ahead < - 0.1) w.moveTo(to.clone().addScaledVector(d.out, far > 9 ? 2 : 0).setY(Math.max(to.y + FEET + 0.1, w.position.y)), d.yawIn)
            const l = Math.hypot(w.position.x - to.x, w.position.z - to.z)
            this.walk = { to, yaw: d.yawIn, go: !reduce, speed: Math.min(7, Math.max(2.6, l / 0.85)), t: 0 }
            if(reduce) w.yaw = d.yawIn
        }

        if(reduce)
        {
            this.swing(1); this.setGlow(1); this.play('latch')
            await this.run(0.25, k => this.light(k, Math.hypot(innerWidth, innerHeight) * 1.4, innerWidth / 2, innerHeight / 2, k))
            await this.run(0.1)
        }
        else
        {
            this.takeCamera(false)
            let rose = false, latched = false, r0 = 0
            const all = T.approach + T.flood
            await this.run(all, (k, t) =>
            {
                const c = this.cam; if(!c) return
                c.k = inOut(span(t, 0, T.approach))
                if(t >= T.doorAt && !latched) { latched = true; this.play('latch') }
                this.swing(inOut(span(t, T.doorAt, T.door)))
                this.setGlow(inQuad(span(t, T.lightAt, T.light)))
                // the push: on over the head into the light, the lens closing a little
                const f = span(t, T.approach - 0.05, T.flood + 0.05)
                c.push = inQuad(f); c.zoom = inQuad(f)
                if(t >= T.approach - 0.08 && !rose) { rose = true; this.play('rise') }
                if(t >= T.approach - 0.12)
                {
                    const s = this.screen(), e = span(t, T.approach - 0.12, T.flood + 0.12), W = innerWidth, H = innerHeight
                    if(!r0) r0 = Math.max(40, s.h * 0.9)
                    const r = lerp(r0, Math.hypot(W, H) * 1.4, inQuad(e)), m = e * e
                    this.light(Math.min(1, e * 3), r, lerp(s.x, W / 2, m), lerp(s.y, H / 2, m), clamp01((e - 0.72) / 0.28))
                }
            })
            this.light(1, Math.hypot(innerWidth, innerHeight) * 1.4, innerWidth / 2, innerHeight / 2, 1)
            await this.run(T.hold)
        }

        // full white: the place behind the door
        if(g.mode === 'foot' && w) d.standY = w.position.y
        this.walk = null
        if(w) w.still = 0
        this.releaseCamera()
        this.hideLabels(false)
        if(o.inside)
        {
            try { await o.inside() } catch(e) { console.error('portal inside', e) }
        }
        else if(o.url && o.frame)
        {
            await this.showFrame(o.url, o.name || o.id)
        }
        else if(o.navigate || o.url)
        {
            this.leaving = true
            try { o.navigate ? o.navigate() : (location.href = o.url) } catch(e) { console.error('portal navigate', e) }
            // still here after a while (the page did not leave): come back out
            setTimeout(() => { if(this.leaving && !document.hidden) this.reset() }, 5000)
            return
        }
        await this.run(reduce ? 0.3 : T.fade, k => this.light(1 - outQuad(k), Math.hypot(innerWidth, innerHeight) * 1.4, innerWidth / 2, innerHeight / 2, 1 - outQuad(k)))
        this.light(0, 0, 0, 0, 0)
        if(this.open && this.iframe)
        {
            this.pauseWorld(true); this.focusFrame()
            try { this.iframe.contentWindow.postMessage({ type: 'portal-shown', id: d.id }, '*') } catch(e) {}   // its cards come in now
        }
        this.classes(!!this.open, !!this.open)
        this.busy = false
        if(this.popped && this.open) { this.popped = false; this.exit({ popped: true }) }
    }

    showFrame(url, title)
    {
        let src = url
        try { const u = new URL(url, location.href); u.searchParams.set('framed', '1'); src = u.href } catch(e) {}
        const f = this.iframe = document.createElement('iframe')
        f.className = 'portal-page'; f.title = title || ''
        f.setAttribute('allow', 'clipboard-write; fullscreen')
        f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin')
        this.frameEl.insertBefore(f, this.backEl)
        this.frameEl.classList.add('on')
        this.open = true
        // a guard entry under the page's own: a Back pressed twice in the closing flash lands on it, not off the world.
        // dropGuard() steps off it once the close is over
        try { history.pushState({ portalGuard: 1 }, ''); history.pushState({ portal: this.target.id }, '') } catch(e) {}
        return new Promise(resolve =>
        {
            let done = false
            const go = () => { if(done) return; done = true; this.frameReady = null; resolve() }
            this.frameReady = go                                                   // a page of ours says so itself (portal-ready)
            f.addEventListener('load', () =>
            {
                // a page from this site (every page it goes on to, too): Esc inside it closes it
                try { f.contentWindow.addEventListener('keydown', e => { if((e.key === 'Escape' || (e.code === 'KeyE' && !/INPUT|TEXTAREA/.test((e.target || {}).tagName))) && this.open && !this.busy) { e.preventDefault(); this.exit() } }) } catch(e) {}
                go()
            })
            setTimeout(go, 3000)
            f.src = src
        })
    }

    // the keys into the page: a page from this site gets the focus (its own keydown closes it, showFrame); a page from
    // another site keeps it out here, because its keys never reach this window, Esc and E included. A click into it
    // still gives it the keys; its back button closes it then
    focusFrame()
    {
        const f = this.iframe; if(!f) return
        let own = false
        try { own = !!f.contentDocument && f.contentWindow.location.href !== 'about:blank' } catch(e) {}     // not loaded yet: out here too
        if(own) f.focus(); else this.frameEl.focus({ preventScroll: true })
    }

    // a page over a room you are in (Room.js): white in, the page, and Esc, its back button, portal-close or the
    // browser's back close only the page (white out); resolves once it has closed. The door you came in stays the
    // target, the person and the camera stay where they are. `back`: the back button's words while it shows.
    async frame(url, title, back)
    {
        if(this.busy || this.open || !this.target) return
        const reduce = this.reduced(), white = k => this.light(k, Math.hypot(innerWidth, innerHeight) * 1.4, innerWidth / 2, innerHeight / 2, k)
        this.busy = true; this.popped = false
        this.classes(true)
        this.play('flash')
        await this.run(reduce ? 0.15 : 0.35, k => white(k * k))
        white(1)
        this.backLabel(back)
        await this.showFrame(url, title)
        await this.run(reduce ? 0.3 : 0.7, k => white(1 - outQuad(k)))
        this.light(0, 0, 0, 0, 0)
        this.pauseWorld(true)
        if(this.iframe) { this.focusFrame(); try { this.iframe.contentWindow.postMessage({ type: 'portal-shown', id: this.target.id }, '*') } catch(e) {} }
        this.classes(true, true)
        this.busy = false
        await new Promise(resolve =>
        {
            this.closing = resolve
            if(this.popped) { this.popped = false; this.exit({ popped: true }) }
        })
    }

    // a page over the island where there is no door (Stations.js: the five people): frame() with a stand-in target
    // and the controls locked while it shows
    async page(url, title, back)
    {
        if(this.busy || this.open) return
        const g = this.game, own = !this.target
        if(own) { this.target = { id: 'page' }; g.modes && g.modes.lock(true) }
        try { await this.frame(url, title, back) }
        finally
        {
            if(own && this.target && this.target.id === 'page')
            {
                this.target = null; this.classes(false, false)
                g.modes && g.modes.lock(!!(g.room && g.room.state !== 'off'))      // a room keeps its own lock
            }
        }
    }

    // the page frame() opened: white, the page gone, white out; you are where you were before it
    async closePage(o = {})
    {
        const done = this.closing; this.closing = null
        this.busy = true; this.shutting = true
        if(!o.popped) this.leaveEntry()
        const reduce = this.reduced(), white = k => this.light(k, Math.hypot(innerWidth, innerHeight) * 1.4, innerWidth / 2, innerHeight / 2, k)
        this.pauseWorld(false)
        this.play('flash')
        await this.run(reduce ? 0.15 : 0.28, k => white(outQuad(k)))
        white(1)
        this.open = false
        this.frameEl.classList.remove('on')
        if(this.iframe) { this.iframe.remove(); this.iframe = null }
        this.backLabel()
        this.classes(true, false)
        await this.run(reduce ? 0.3 : 0.6, k => white(1 - outQuad(k)))
        this.light(0, 0, 0, 0, 0)
        this.classes(false, false)
        this.busy = false
        this.dropGuard()
        done && done()
    }

    backLabel(text) { this.backEl.firstChild.textContent = text || this.words.back || '' }

    // the close is over: off the guard entry under the page, unless a Back in the flash already used it up
    dropGuard()
    {
        this.shutting = false
        if(!history.state || !history.state.portalGuard) return
        this.ownBack = true; clearTimeout(this.ownBackT); this.ownBackT = setTimeout(() => { this.ownBack = false }, 1000)
        try { history.back() } catch(e) { this.ownBack = false }
    }

    // closing a page by its own controls: off its history entry straight away (not at full white), so a browser Back
    // pressed during the white flash is one step more, never two at once
    leaveEntry()
    {
        if(!history.state || !history.state.portal) return
        this.ownBack = true; clearTimeout(this.ownBackT); this.ownBackT = setTimeout(() => { this.ownBack = false }, 1000)
        try { history.back() } catch(e) { this.ownBack = false }
    }

    // a white flash with no door (the hangar's computer into its room and back): white in, mid() at full white (it
    // may take a while: the white holds), white out. Resolves once the white has gone.
    async flash(mid)
    {
        if(this.busy) return false
        const reduce = this.reduced(), white = k => this.light(k, Math.hypot(innerWidth, innerHeight) * 1.4, innerWidth / 2, innerHeight / 2, k)
        this.busy = true
        this.classes(true)
        this.play('flash')
        await this.run(reduce ? 0.15 : 0.35, k => white(k * k))
        white(1)
        try { await mid() } catch(e) { console.error('portal flash', e) }
        await this.run(reduce ? 0.3 : 0.7, k => white(1 - outQuad(k)))
        this.light(0, 0, 0, 0, 0)
        this.classes(false, false)
        this.busy = false
        return true
    }

    // ---------------------------------------------------------------- out
    async exit(o = {})
    {
        const g = this.game, d = this.target
        if(this.busy) return
        if(this.closing && !o.outside) return this.closePage(o)
        if(!d) { if(o.outside) try { await o.outside() } catch(e) { console.error('portal outside', e) } return }
        if(!this.open && !o.outside) return
        this.busy = true
        if(this.open) { this.shutting = true; if(!o.popped) this.leaveEntry() }
        const reduce = this.reduced(), W = () => innerWidth, H = () => innerHeight, big = () => Math.hypot(W(), H()) * 1.4
        this.classes(true)
        this.pauseWorld(false)
        if(g.sound && g.sound.ctx && g.sound.ctx.state === 'suspended') await Promise.race([ g.sound.ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 120)) ])
        this.play('flash')
        await this.run(reduce ? 0.2 : T.flash, k => this.light(outQuad(k), big(), W() / 2, H() / 2, outQuad(k)))
        this.light(1, big(), W() / 2, H() / 2, 1)

        // full white: out of the place, back in front of the door facing out
        if(this.open)
        {
            this.open = false
            this.frameEl.classList.remove('on')
            if(this.iframe) { this.iframe.remove(); this.iframe = null }
        }
        if(o.outside) { try { await o.outside() } catch(e) { console.error('portal outside', e) } }
        g.modes && g.modes.lock(true)
        g.hud && g.hud.prompt && g.hud.prompt(null)
        this.hideLabels(true)
        const w = g.walker
        if(g.mode === 'foot' && w)
        {
            w.setActive(true)
            w.moveTo(d.front.clone().addScaledVector(d.out, 0.4).setY(d.standY !== undefined ? d.standY + 0.05 : d.front.y + FEET + 0.1), d.yawOut)
            w.still = - 1e3
            this.walk = { to: d.front, yaw: d.yawOut, go: false, speed: 0, t: 0 }
            const f = g.view.focusPoint, p = w.position
            f.trackedPosition.copy(p); f.smoothedPosition.copy(p); f.position && f.position.copy(p)
        }
        if(!this.glow) this.addGlow()
        this.setGlow(1)

        if(reduce)
        {
            this.swing(0); this.setGlow(0)
            await this.run(0.3, k => this.light(1 - k, big(), W() / 2, H() / 2, 1 - k))
        }
        else
        {
            // the chase camera (Chase.js) runs under this one, so the ease ends on the camera play goes on with, not a cut
            this.takeCamera(true); this.cam.k = 1; this.override.chase = true
            const open = this.target.panel ? this.target.panel.open || 1 : 0
            await this.run(0.12 + T.back, (k, t) =>
            {
                const c = this.cam; if(!c) return
                const a = span(t, 0.12, T.outFade), b = span(t, 0.12, T.back)
                this.light(1 - outQuad(a), big(), W() / 2, H() / 2, 1 - outQuad(a))
                c.k = 1 - inOut(b)
                this.setGlow(1 - outQuad(span(t, 0.12, T.outFade + 0.2)))
                this.swing(open * (1 - inOut(span(t, 0.35, T.close))))
            })
        }
        this.finish()
    }

    // everything back as it was, at once
    finish()
    {
        const g = this.game
        this.light(0, 0, 0, 0, 0)
        this.swing(0)
        this.removeGlow()
        this.releaseCamera()
        this.hideLabels(false)
        this.walk = null
        if(g.walker) g.walker.still = 0
        this.classes(false, false)
        g.modes && g.modes.lock(false)
        g.canvasElement && g.canvasElement.focus && g.canvasElement.focus()
        this.target = null
        this.busy = false
        this.dropGuard()
    }

    reset()
    {
        this.anims.length = 0
        this.leaving = false
        if(this.closing) { const c = this.closing; this.closing = null; this.backLabel(); c() }
        this.popped = false
        this.pauseWorld(false)
        if(this.iframe) { this.iframe.remove(); this.iframe = null }
        this.frameEl.classList.remove('on')
        this.open = false
        if(this.target) this.finish()
        else { this.light(0, 0, 0, 0, 0); this.classes(false, false); this.releaseCamera(); this.busy = false; this.shutting = false }
    }
}
