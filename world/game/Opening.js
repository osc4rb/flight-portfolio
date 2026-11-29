/* Opening.js — the opening. The home page's Fly in grows a white glow from the button and then loads this page; world/index.html
   is white until the world is built; direct() then fades the white away on you in first person in the hangar office, the
   door swings open, and the camera pulls back to the chase camera behind you. No globe, no ring, no "click to start"
   (owner, 28 Nov night). ?skip=1, ?go=<door> and #from-<door> skip all of it (Reveal.js). */
import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Game } from '../engine/Game.js'

const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(- 2 * k + 2, 2) / 2
const wait = s => new Promise(r => gsap.delayedCall(s, r))

export class Opening
{
    constructor()
    {
        this.game = Game.getInstance()
        this.state = 'off'
        this.pull = { k: 0 }
        this.cam = cam => this.camera(cam)
        this.cam.chase = true                         // Chase.js still builds its pose while this override is set (the pull-back reads it)
        this.eye = new THREE.Vector3(); this.fpQ = new THREE.Quaternion()
    }

    setFov(fov) { const v = this.game.view; for(const c of [ v.camera, v.defaultCamera ]) if(Math.abs(c.fov - fov) > 0.01) { c.fov = fov; c.updateProjectionMatrix() } }

    camera(cam)
    {
        if(this.state === 'fp') { cam.position.copy(this.eye); cam.quaternion.copy(this.fpQ) }
        else if(this.state === 'pull')
        {
            // blend from the eye to the chase pose View.update has just built
            const k = ease(this.pull.k)
            cam.position.lerpVectors(this.eye, cam.position, k)
            cam.quaternion.slerpQuaternions(this.fpQ, cam.quaternion, k)
        }
    }

    // the sound needs one input on this page: start it on the first one (the click on Fly in was the last page's)
    sound()
    {
        const g = this.game, go = () => g.sound && g.sound.start && g.sound.start()
        try { sessionStorage.removeItem('ob-flyin') } catch(e) {}
        go()
        addEventListener('pointerdown', go, { once: true }); addEventListener('keydown', go, { once: true })
    }

    async direct()
    {
        const g = this.game, w = g.walker, loader = document.getElementById('loader')
        this.sound()
        const d = g.hangar.doorPoint()
        this.eye.copy(w.position); this.eye.y += 0.5
        this.fpQ.setFromRotationMatrix(new THREE.Matrix4().lookAt(this.eye, new THREE.Vector3(d.x, this.eye.y + 0.2, d.z), new THREE.Vector3(0, 1, 0)))
        this.fov0 = g.view.camera.fov
        this.setFov(68)
        w.group.visible = false
        g.domElement.classList.add('intro')
        g.modes.lock(true)
        g.cameraOverride = this.cam; this.state = 'fp'
        await wait(0.3)                                  // a few frames of the office behind the white
        if(loader) { loader.style.transition = 'opacity 1s ease'; loader.classList.add('done'); setTimeout(() => loader.classList.contains('err') || loader.remove(), 1200) }
        await wait(1.3)
        g.hangar.openDoor()
        await wait(1.4)
        w.group.visible = true
        g.chaseOn = true
        this.state = 'pull'; this.pull.k = 0
        g.domElement.classList.remove('intro')
        await new Promise(done => gsap.to(this.pull, { k: 1, duration: 1.8, ease: 'none', onComplete: done }))
        g.cameraOverride = null; this.state = 'off'
        g.modes.lock(false)
    }
}
