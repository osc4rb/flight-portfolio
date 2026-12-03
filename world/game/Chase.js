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
        this.aside = null                // a clear azimuth to swing to while the one behind you is walled in (a door at your back)
        this.look = 0                    // frames until the next search for it
    }

    // start again behind whatever you control at the normal distance. `behind` keeps it directly behind you, even with a
    // wall there, until you move or drag; out of a room or a door's page it is false, so the camera swings to the clear
    // side of the door instead of rising steeply against it
    reset(behind = true)
    {
        this.theta = null; this.phi = PHI; this.free = 0; this.cl = undefined; this.aside = null; this.look = 0; this.idle = 0; this.snap = false; this.behind = behind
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
        // on foot: the way the keys send you while they do (the body is still turning there for a few frames), else the facing
        if(g.mode === 'foot') return (g.walker.travel ?? g.walker.yaw) - Math.PI / 2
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
        if(!this.on) { this.theta = null; this.cl = undefined; this.aside = null; if(was && this.fov0) this.fov(this.fov0, 1); return }
        // Bruno's 25° lens suits his far corner view; behind you a wide lens shows what is around you
        if(!this.fov0) this.fov0 = v.camera.fov
        this.fov(g.mode === 'drive' ? 56 : 54, Math.min(1, dt * 4))
        const h = this.heading()
        if(this.theta === null) { this.theta = h; this.snap = true; this.look = 0; this.free = 0 }          // (back) on: the first frame may cut straight to a clear side
        this.free = Math.max(0, this.free - dt)
        if(this.behind) { if(g.walker.speed > 0.6 || this.free > 0) this.behind = false; else this.aside = null }
        // The camera finds its own comfortable place (owner, 28 Nov night): it eases round behind whatever you steer while
        // you move, quicker the more you head away from it, and settles behind you again after a moment standing still.
        // A drag of your own holds it for a couple of seconds.
        const wk = g.walker, drive = g.mode === 'drive'
        let rate = 0
        if(drive) rate = 3
        else if(wk.speed > 0.6)
        {
            const vx = wk.velocity.x, vz = wk.velocity.z, l = Math.hypot(vx, vz) || 1
            const ahead = (vx * - Math.sin(this.theta) + vz * - Math.cos(this.theta)) / l          // 1: straight away from the camera, -1: toward it
            // walking back toward the camera it backs off with you rather than swinging half way round the robot
            // (which turned the whole view while you held S); sideways and away it eases round as before
            rate = ahead < - 0.4 ? 0 : 0.5 + 1.8 * Math.max(0, ahead)
            this.idle = 0
        }
        else { this.idle = (this.idle || 0) + dt; if(this.idle > 2.5) rate = 0.6 }
        // walled in behind you: ease round to the nearest clear side instead (collide() finds it), quicker than the follow
        if(this.free === 0 && this.aside !== null) this.theta += wrap(this.aside - this.theta) * Math.min(1, dt * 5)
        else if(this.free === 0 && rate) this.theta += wrap(h - this.theta) * Math.min(1, dt * rate)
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
        // Nor do the thin and the small things: a tree trunk or a lamp post crossing the line pulled the camera from
        // 10 m to 2 m in one frame and let it ease back over seconds, a lurch every time you passed a tree. Walls,
        // houses, rocks, the terrain and the truck still count.
        const thin = c =>
        {
            const s = c.shape, r = s.radius
            if(r !== undefined && r < 0.6 && !s.halfExtents) return true                               // trunks, posts, poles (cylinders, capsules, balls)
            const b = c.parent(), h = s.halfExtents
            return !!(h && b && b.isDynamic() && Math.max(h.x, h.y, h.z) < 1.1)                         // cones, crates, bricks, fence panels you can knock over
        }
        const skip = c => c !== me && !(body && c.parent() === body) && !thin(c)
        const cast = (d, l) => { this.ray.dir = { x: d.x, y: d.y, z: d.z }; const h = w.castRay(this.ray, l, true, undefined, undefined, undefined, undefined, skip); return h ? h.timeOfImpact : l }
        let hitT = cast(dir, len)
        // a wall right behind you (a door you just came out of, a house you back into): look for the nearest azimuth that
        // is clear for most of the distance and swing there, rather than squeezing in and rising over the roof. Searched
        // every few frames and only while blocked, so it costs nothing in the open
        // inside the start hangar or walking through the runway hangar (HangarDoors.js): no swing aside, no rise
        const hg = g.hangar, rh = g.room && g.room.hangarDoors, inside = (hg && hg.inside) || (rh && rh.inside), close = () => hitT < Math.min(4, len * 0.6)
        const sp = g.view.spherical, d = new THREE.Vector3()
        if(inside || this.behind) this.aside = null
        else if(close() && this.free === 0 && this.look-- <= 0)
        {
            this.look = 6
            let best = null
            for(const a of [ 0.45, 0.9, 1.3, 1.7, 2.1, 2.6, Math.PI ])
            {
                for(const sg of [ 1, - 1 ])
                {
                    const th = this.theta + a * sg
                    if(cast(d.setFromSphericalCoords(1, sp.phi, th), len) > len * 0.8) { best = th; break }
                }
                if(best !== null) break
            }
            this.aside = best
        }
        // swung aside: go back behind you once that is clear again (you walked away from the wall)
        else if(!close() && this.aside !== null && this.look-- <= 0)
        {
            this.look = 6
            if(cast(d.setFromSphericalCoords(1, sp.phi, this.heading()), len) > len * 0.8) this.aside = null
        }
        // the first frame after coming back (out of a room or a door): no swing, start on the clear side at the normal distance
        if(this.snap)
        {
            this.snap = false
            if(this.aside !== null && close() && !this.behind)
            {
                this.theta = sp.theta = this.aside
                dir.setFromSphericalCoords(1, sp.phi, this.aside); this.ray.origin = { x: from.x, y: from.y, z: from.z }
                hitT = cast(dir, len)
            }
        }
        // the free length: straight in when something is in the way, slowly back out once it is clear
        const free = hitT < len ? Math.max(1.4, hitT - 0.35) : len
        const dt = Math.min(0.1, g.ticker.delta || 0.016)
        // in: over a few frames (a door frame used to pull it in 7 m at once); out: slowly. Never longer than the ray's own length
        if(this.cl === undefined) this.cl = free
        else if(free < this.cl) this.cl += (free - this.cl) * Math.min(1, dt * 14)
        else this.cl += (free - this.cl) * Math.min(1, dt * 2.5)
        if(hitT < len && this.cl - free < 0.02) this.cl = free
        const t = Math.min(len, this.cl)
        cam.copy(from).addScaledVector(dir, t)
        const under = rh && rh.covers(cam)                                                       // the camera under the runway hangar's arch, you in or out
        // squeezed against a wall outside: rise and look down over what you control, but only as far as you can still be
        // seen from there (never up over a roof or an eave). Inside the start hangar it never rises (the roof is a ceiling
        // the player cannot see through): it just comes in closer
        if(t < 8 && !inside && !under)
        {
            const up = Math.min(4.2, (8 - t) * 0.9, t * 1.2), to = cam.clone().setY(cam.y + up).sub(from), l = to.length()
            this.ray.origin = { x: from.x, y: from.y, z: from.z }
            cam.y += up * Math.max(0, Math.min(1, (cast(to.divideScalar(l), l) - 0.4) / l))
        }
        if(hg && hg.inside && hg.roofY) cam.y = Math.min(cam.y, hg.roofY - 0.6)
        if(rh && (rh.inside || under)) cam.y = Math.min(cam.y, rh.ceiling(cam))      // under the runway hangar's arch
        // never under the ground or the sea
        const st = g.stage, water = g.water ? g.water.surfaceElevation : 0
        if(st && st.height && !inside) cam.y = Math.max(cam.y, Math.max(st.height(cam.x, cam.z), water) + 0.6)
    }
}
