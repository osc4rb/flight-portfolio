/* Third-person chase camera for walking and driving: low and behind, like the jet's chase, not Bruno's fixed corner view.
   View.update() calls apply() before it builds the camera offset and clear() after it has placed the camera.
   Mouse drag (or two fingers) turns the camera; it settles back behind you after a moment. Movement stays relative to
   the camera because Walker reads view.spherical.theta. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'

const PHI = Math.PI * 0.37, PHI_MIN = Math.PI * 0.3, PHI_MAX = Math.PI * 0.47
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a))

export class Chase
{
    constructor()
    {
        this.game = Game.getInstance()
        this.theta = null
        this.phi = PHI
        this.free = 0                    // seconds left that the player's own drag holds the camera
        this.on = false
        this.ray = null
    }

    get active()
    {
        const g = this.game
        return !!g.chaseOn && (!g.cameraOverride || g.cameraOverride.chase) && (g.mode === 'foot' || g.mode === 'drive')
    }

    // heading of whatever you control, as the camera's azimuth (camera sits behind it)
    heading()
    {
        const g = this.game
        if(g.mode === 'foot') return g.walker.yaw - Math.PI / 2
        const f = new THREE.Vector3(1, 0, 0).applyQuaternion(g.physicalVehicle.quaternion)
        return Math.atan2(- f.x, - f.z)
    }

    // mouse drag or two fingers
    drag(dx, dy)
    {
        if(!this.active) return false
        this.theta = (this.theta ?? this.game.view.spherical.theta) - dx * 0.006
        this.phi = Math.min(PHI_MAX, Math.max(PHI_MIN, this.phi - dy * 0.004))
        this.free = 2.2
        return true
    }

    fov(want, k)
    {
        const v = this.game.view
        for(const c of [ v.camera, v.defaultCamera ]) { const f = c.fov + (want - c.fov) * k; if(Math.abs(f - c.fov) > 0.01) { c.fov = f; c.updateProjectionMatrix() } }
    }

    apply()
    {
        const g = this.game, v = g.view, s = v.spherical, dt = g.ticker.delta
        const was = this.on
        this.on = this.active
        if(!this.on) { this.theta = null; if(was && this.fov0) this.fov(this.fov0, 1); return }
        // Bruno's 25° lens suits his far corner view; behind you a wide lens shows what is around you
        if(!this.fov0) this.fov0 = v.camera.fov
        this.fov(g.mode === 'drive' ? 56 : 54, Math.min(1, dt * 4))
        const h = this.heading()
        if(this.theta === null) this.theta = h
        this.free = Math.max(0, this.free - dt)
        // in the truck, and on foot while you hold forward (W with A or D steers the camera round, like a car) or drag a thumb;
        // A or D alone strafe across the view without swinging it round you
        const a = g.inputs.actions, pad = g.inputs.gamepad.joysticks.left
        const moving = g.mode === 'drive' || (g.walker.speed > 0.6 && (a.get('forward').active || (pad.active && pad.safeY < - 0.3) || (g.inputs.nipple.active && g.inputs.nipple.progress > 0)))
        if(this.free === 0 && moving) this.theta += wrap(h - this.theta) * Math.min(1, dt * (g.mode === 'drive' ? 3.2 : 2))
        if(this.free === 0) this.phi += (PHI - this.phi) * Math.min(1, dt * 1.5)
        this.theta = wrap(this.theta)
        s.theta = this.theta; s.phi = this.phi
        // closer than Bruno's corner view; the wheel still zooms a little
        const z = Math.min(1, Math.max(0, v.zoom.baseRatio))
        const r = (g.mode === 'drive' ? 8.5 : 6.5) + (1 - z) * 4
        s.radius.current = r
        v.spherical.offset.setFromSphericalCoords(r, s.phi, s.theta)
        v.zoom.smoothedRatio = v.zoom.smoothedRatio                 // not used while chasing
        return true
    }

    // keep the camera out of walls: cast from the player to the camera and stop short of the first solid
    collide(cam, focus)
    {
        if(!this.on) return
        const g = this.game, w = g.physics.world, R = g.RAPIER
        if(!w || !R) return
        const from = focus.clone(); from.y += 0.9
        const dir = cam.clone().sub(from), len = dir.length()
        if(len < 0.5) return
        dir.divideScalar(len)
        this.ray = this.ray || new R.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 1, z: 0 })
        this.ray.origin = { x: from.x, y: from.y, z: from.z }; this.ray.dir = { x: dir.x, y: dir.y, z: dir.z }
        // the walker and the truck you are in never block their own camera
        const me = g.walker.collider, body = g.mode === 'drive' ? g.physicalVehicle.chassis.physical.body : null
        const hit = w.castRay(this.ray, len, true, undefined, undefined, undefined, undefined, c => c !== me && !(body && c.parent() === body))
        if(hit && hit.timeOfImpact < len)
        {
            const t = Math.max(1.4, hit.timeOfImpact - 0.35)
            cam.copy(from).addScaledVector(dir, t)
            if(t < 8) cam.y += Math.min(4.2, (8 - t) * 0.9)     // squeezed against a wall: rise and look down over what you control
        }
    }
}
