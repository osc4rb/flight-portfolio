/* Opening.js — the opening, after the loader and before the world. A globe of the island (the Map's own drawing wrapped
   on a sphere) turns above a sea of clouds. Click and the camera dives into a cloud; the white light of Portal.js
   fills the screen; the white clears on the hangar office in first person; the door swings open; the camera pulls back
   to the chase camera behind you. Reveal.js owns the order (its steps 0 and 1 call prepare, show and dive here) and the
   label ("Click to start", words in site.js → world.intro). All of it is drawn with materials that skip Reveal's cut.
   The globe is at 2500 m up, far from the island, so nothing of the world shows around it. */
import * as THREE from 'three/webgpu'
import { texture, normalWorld, normalView, positionLocal, vec3, float, mix, smoothstep, pow, normalize } from 'three/tsl'
import gsap from 'gsap'
import { Game } from '../engine/Game.js'

const R = 30, G = new THREE.Vector3(0, 2500, 0), SEA = - 38, D = 165, H = 85   // globe radius, centre, cloud level under it, orbit distance and height
const FAR = 7000
const lerp = (a, b, k) => a + (b - a) * k
const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(- 2 * k + 2, 2) / 2

export class Opening
{
    constructor()
    {
        this.game = Game.getInstance()
        this.state = 'off'
        this.a = 0.9                                  // where on the orbit the camera is
        this.dive = { k: 0 }
        this.pull = { k: 0 }
        this.cam = (cam) => this.camera(cam)
        this.cam.chase = true                         // Chase.js still builds its pose while this override is set (the pull-back reads it)
        this.eye = new THREE.Vector3(); this.look = new THREE.Vector3(); this.fpQ = new THREE.Quaternion()
    }

    // while the world loads is too early (the map needs the island): Reveal.start calls this
    prepare()
    {
        const g = this.game, v = g.view
        if(this.objects) return
        this.fov0 = v.camera.fov
        const objects = this.objects = new THREE.Group(); objects.userData.noReveal = true; objects.userData.keepInside = true

        // the island, from the Map's drawing
        const map = g.map
        if(map && !map.drawn) { map.draw(); map.drawn = true }
        const tex = new THREE.CanvasTexture(map.canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4
        const mat = new THREE.MeshBasicNodeMaterial({ toneMapped: false })
        const col = texture(tex, positionLocal.xz.div(2 * R).add(0.5)).rgb
        const lit = normalWorld.dot(normalize(vec3(0.55, 0.65, 0.5))).max(0)
        const rim = pow(float(1).sub(normalView.z.abs()), 3)
        mat.colorNode = col.mul(lit.mul(0.75).add(0.55)).add(vec3(0.35, 0.55, 1).mul(rim).mul(0.8))
        this.globe = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), mat)
        this.globe.position.copy(G)
        objects.add(this.globe)

        // the sky: pale at the horizon, deep blue overhead
        const sky = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false })
        const y = normalize(positionLocal).y
        sky.colorNode = mix(vec3(0.78, 0.9, 1), vec3(0.16, 0.34, 0.86), smoothstep(- 0.05, 0.7, y))
        this.sky = new THREE.Mesh(new THREE.SphereGeometry(FAR * 0.8, 24, 16), sky)
        this.sky.position.copy(G); this.sky.renderOrder = - 10; this.sky.frustumCulled = false
        objects.add(this.sky)

        // the cloud sea
        const geo = new THREE.IcosahedronGeometry(1, 2), pos = geo.attributes.position, colors = new Float32Array(pos.count * 3)
        for(let i = 0; i < pos.count; i++) { const k = THREE.MathUtils.clamp(pos.getY(i) * 0.5 + 0.55, 0, 1), c = 0.7 + 0.3 * k; colors.set([ c * 0.93, c * 0.97, c ], i * 3) }
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        this.puffMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
        const N = 150, puffs = this.puffs = new THREE.InstancedMesh(geo, this.puffMat, N + 6), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3()
        let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
        for(let i = 0; i < N; i++)
        {
            const r = i < 30 ? 55 + rnd() * 90 : 90 + Math.sqrt(rnd()) * 480, a = rnd() * Math.PI * 2, w = 16 + rnd() * 30
            p.set(G.x + Math.cos(a) * r, G.y + SEA + (rnd() - 0.5) * 6, G.z + Math.sin(a) * r); s.set(w, w * (0.28 + rnd() * 0.18), w * (0.8 + rnd() * 0.4))
            m.compose(p, q, s); puffs.setMatrixAt(i, m)
        }
        puffs.count = N; puffs.frustumCulled = false
        objects.add(puffs)

        g.scene.add(objects)
        this.setFar(FAR); this.setFov(40)
        g.cameraOverride = this.cam
        this.state = 'orbit'; this.t0 = performance.now()
    }

    setFar(far) { const v = this.game.view; for(const c of [ v.camera, v.defaultCamera ]) { c.far = far; c.updateProjectionMatrix() } }
    setFov(fov) { const v = this.game.view; for(const c of [ v.camera, v.defaultCamera ]) if(Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix() } }

    orbitPos(a, out) { return out.set(G.x + Math.cos(a) * D, G.y + H, G.z + Math.sin(a) * D) }

    // the camera, each frame, in whichever state it is in
    camera(cam)
    {
        const g = this.game, dt = Math.min(0.1, g.ticker.delta || 0.016)
        const right = new THREE.Vector3()
        if(this.state === 'orbit')
        {
            this.a += dt * 0.07
            if(this.globe) this.globe.rotation.y += dt * 0.08
            this.orbitPos(this.a, cam.position); cam.lookAt(G.x, G.y - 6, G.z)
            // the label sits to the right of the globe, as the camera sees it
            if(g.reveal.anchor) { right.set(- Math.sin(this.a), 0, Math.cos(this.a)); g.reveal.anchor.copy(G).addScaledVector(right, - R - 8).setY(G.y + 4) }
        }
        else if(this.state === 'dive')
        {
            const k = this.dive.k
            if(this.globe) this.globe.rotation.y += dt * 0.08
            cam.position.lerpVectors(this.from, this.to, k * k * (0.4 + 0.6 * k) / 1)
            this.look.lerpVectors(this.look0, this.look1, k)
            cam.lookAt(this.look)
        }
        else if(this.state === 'fp')
        {
            cam.position.copy(this.eye); cam.quaternion.copy(this.fpQ)
        }
        else if(this.state === 'pull')
        {
            // blend from the eye to the chase pose View.update has just built
            const k = ease(this.pull.k)
            cam.position.lerpVectors(this.eye, cam.position, k)
            cam.quaternion.slerpQuaternions(this.fpQ, cam.quaternion, k)
        }
    }

    // the click: dive into the cloud under the globe, white, then the hangar office
    run()
    {
        const g = this.game, W = g.portal
        if(this.state !== 'orbit') return Promise.resolve()
        this.orbitPos(this.a, this.from = new THREE.Vector3())
        const dir = new THREE.Vector3(Math.cos(this.a), 0, Math.sin(this.a))
        this.to = new THREE.Vector3(G.x, G.y + SEA + 6, G.z).addScaledVector(dir, 40)
        this.look0 = new THREE.Vector3(G.x, G.y - 6, G.z)
        this.look1 = this.to.clone().addScaledVector(dir, - 30).add(new THREE.Vector3(0, - 4, 0))
        // a big cloud right where it ends
        const m = new THREE.Matrix4(), q = new THREE.Quaternion()
        for(let i = 0; i < 6; i++)
        {
            const p = this.to.clone().addScaledVector(dir, - 10 + i * 4).add(new THREE.Vector3((i % 3 - 1) * 9, (i % 2) * 2 - 1, (i % 2) * 8 - 4)), w = 30 + i * 3
            m.compose(p, q, new THREE.Vector3(w, w * 0.42, w * 0.9)); this.puffs.setMatrixAt(this.puffs.count + i - 0, m)
        }
        this.puffs.count += 6; this.puffs.instanceMatrix.needsUpdate = true
        this.state = 'dive'
        const white = k => W.light(k, Math.hypot(innerWidth, innerHeight) * 1.4, innerWidth / 2, innerHeight / 2, k)
        g.sound && g.sound.reveal && setTimeout(() => g.sound.reveal(), 40)
        const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
        return new Promise(done =>
        {
            const fov = { v: this.fov0 }
            gsap.timeline()
                .to(this.dive, { k: 1, duration: reduce ? 1 : 2.8, ease: 'power2.in', onUpdate: () => { this.setFov(lerp(40, 74, this.dive.k)); white(Math.max(0, (this.dive.k - 0.72) / 0.28) ** 1.5) } })
                .call(() => { this.swap(); white(1) })
                .to({}, { duration: 0.25 })
                .to({ k: 1 }, { k: 0, duration: reduce ? 0.3 : 0.9, ease: 'power1.out', onUpdate() { white(this.targets()[0].k) } })
                .call(() => { white(0); W.light(0, 0, 0, 0, 0) })
                .to({}, { duration: 0.35 })
                .call(() => { g.hangar.openDoor() })
                .to({}, { duration: reduce ? 0.4 : 1.4 })
                .call(() => this.pullBack(done))
        })
    }

    // at full white: the island's world again, and you in the office, looking at the door
    swap()
    {
        const g = this.game, r = g.reveal, w = g.walker
        for(const o of [ this.objects ]) { o.removeFromParent() }
        this.globe.geometry.dispose(); this.puffs.geometry.dispose()
        r.distance.value = 99999
        this.setFar(200); this.setFov(68)
        g.domElement.classList.remove('intro')
        r.hideLabel && r.hideLabel()
        w.group.visible = false
        const d = g.hangar.doorPoint()
        this.eye.copy(w.position); this.eye.y += 0.5
        const look = new THREE.Vector3(d.x, this.eye.y + 0.2, d.z), m = new THREE.Matrix4().lookAt(this.eye, look, new THREE.Vector3(0, 1, 0))
        this.fpQ.setFromRotationMatrix(m)
        this.state = 'fp'
        g.modes.lock(true)
    }

    pullBack(done)
    {
        const g = this.game
        g.walker.group.visible = true
        g.chaseOn = true
        this.state = 'pull'; this.pull.k = 0
        this.setFov(this.fov0)
        gsap.to(this.pull, { k: 1, duration: 1.8, ease: 'none', onComplete: () =>
        {
            g.cameraOverride = null; this.state = 'off'
            g.modes.lock(false)
            g.reveal.updateStep(2)
            done()
        } })
    }
}
