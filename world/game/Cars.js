/* Cars.js — a parked car on the island can be driven. The island has none now (the KayKit cars left with the town:
   the truck and the jet are the vehicles), so `list` is empty and Modes' actions pass through unchanged; a scene object
   with a mesh named car_<kind>_wheel… would be picked up again.
   There is one physics vehicle (folio-2025's PhysicsVehicle, shown by CarVisual as the truck). Getting into a car
   hides the parked mesh, moves the vehicle to its spot and yaw, and swaps CarVisual's body and wheels for that car's
   (the model is baked to the chassis scale: wheelbase 1.8 m). The truck stays behind as a parked copy with its own
   collider. Getting out parks the car where it stands (a static mesh and collider again), puts the vehicle back where
   the truck was and restores the truck's body, so Modes' truck logic works unchanged.
   Hooks wrapped at runtime on game.modes (instance properties, Modes.js is not edited): action() and leave().
   Words: site.js world.prompts.car (the label by a car); without it the truck's label with "truck" -> "car".
   Public: game.cars.list [{ position, object, name, yaw }], game.cars.nearest(pos, maxDist), game.cars.active. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'

const REST = 0.513, GROUND = REST + 0.42      // chassis centre to the ground at rest (CarVisual's wheel centre height)
const K = 3.5                                 // raw KayKit car (0.94 long) -> 3.3 m: wheelbase 1.75 m on the physics wheels' 1.8 m
const NEAR = 3.5                              // m: how close on foot to drive a car
const HALF = [ 0.69, 0.4, 1.57 ]              // collider half extents in the car's own axes (x width, y height, z length)
const FAR_Y = - 1000

export class Cars
{
    constructor()
    {
        this.game = Game.getInstance()
        const g = this.game
        this.list = []
        this.active = null
        this.truck = null
        g.cars = this

        this.find()
        this.wrapModes()
        g.ticker.events.on('tick', () => this.update(), 7.6)
    }

    // ---------------------------------------------------------------- setup
    find()
    {
        const g = this.game, cv = g.carVisual
        const found = []
        for(const c of g.scene.children)
        {
            if(c === cv.group || c.userData.carItem) continue
            let name = null
            c.traverse(m => { const r = /^(car_[a-z]+)_wheel/.exec(m.name); if(r) name = r[1] })
            if(name) found.push({ object: c, name })
        }
        for(const f of found)
        {
            const o = f.object
            o.updateMatrixWorld(true)
            const old = new THREE.Box3().setFromObject(o), centre = old.getCenter(new THREE.Vector3())
            // the street's own collider (a 4.2 m cuboid at the box centre): park it far below, ours replaces it
            for(const ob of g.objects.list.values())
            {
                const p = ob.physical
                if(!p || p.type !== 'fixed' || p.colliders.length !== 1) continue
                const t = p.colliders[0].translation()
                if(Math.hypot(t.x - centre.x, t.y - centre.y, t.z - centre.z) < 0.05) { p.body.setTranslation({ x: 0, y: FAR_Y, z: 0 }, true); break }
            }
            // the chassis scale, the same ground
            o.scale.setScalar(K)
            o.updateMatrixWorld(true)
            const box = new THREE.Box3().setFromObject(o)
            o.position.y += old.min.y - box.min.y
            o.updateMatrixWorld(true)
            const item = { object: o, name: f.name, position: o.position.clone(), yaw: o.rotation.y, lift: o.position.y - old.min.y, body: null }
            o.userData.carItem = item
            item.drive = this.buildDrive(o)
            item.body = g.objects.add(null, { type: 'fixed', friction: 0.5, position: { x: o.position.x, y: old.min.y + HALF[1], z: o.position.z }, rotation: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), item.yaw), colliders: [ { shape: 'cuboid', parameters: HALF, position: { x: 0, y: 0, z: 0 } } ] }).physical.body
            this.list.push(item)
            g.juice.addTarget(o, 'car', () => this.use(item))
        }
    }

    // a copy of the car in chassis metres: geometry scaled by K, wheels found, ready to hang under CarVisual.tilt
    buildDrive(src)
    {
        const g = this.game, model = src.clone(true)
        model.position.set(0, 0, 0); model.rotation.set(0, 0, 0); model.scale.set(1, 1, 1)
        const wheels = []
        model.traverse(c =>
        {
            if(!c.isMesh) return
            c.geometry = c.geometry.clone(); c.geometry.scale(K, K, K); c.geometry.computeBoundingBox()
            if(/_wheel_/.test(c.name)) { c.position.multiplyScalar(K); wheels.push(c) }
            c.castShadow = true; c.receiveShadow = true
        })
        let bottom = Infinity
        for(const w of wheels) bottom = Math.min(bottom, w.position.y + w.geometry.boundingBox.min.y)
        model.position.y = - GROUND - bottom                          // the tyres touch the ground the truck's do
        const holder = new THREE.Group()
        holder.add(model)
        const fwd = new THREE.Vector3(0, 0, 1)                        // KayKit cars face +z
        holder.quaternion.setFromUnitVectors(fwd, new THREE.Vector3(1, 0, 0))
        const axle = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd).normalize()
        const items = g.physicalVehicle.wheels.items
        const list = wheels.map(w =>
        {
            const p = w.position.clone().applyQuaternion(holder.quaternion), q = new THREE.Vector3(p.x, 0, p.z)
            let best = 0
            items.forEach((it, i) => { if(it.basePosition.distanceTo(q) < items[best].basePosition.distanceTo(q)) best = i })
            return { node: w, base: w.quaternion.clone(), baseY: w.position.y, lift: 0, physical: best, front: /front/.test(w.name), axle, cx: p.x, cz: p.z }
        })
        return { holder, model, wheels: list }
    }

    // ---------------------------------------------------------------- hooks into Modes
    wrapModes()
    {
        const m = this.game.modes, action = m.action.bind(m), leave = m.leave.bind(m)
        m.action = () =>
        {
            const g = this.game, W = m.words(), orig = action()
            if(g.mode !== 'foot' || m.locked) return orig
            if(orig && orig.label !== W.truck) return orig
            const p = g.walker.position, car = this.nearest(p, NEAR)
            if(!car) return orig
            const truck = g.physicalVehicle.position
            if(orig && Math.hypot(p.x - truck.x, p.z - truck.z) < Math.hypot(p.x - car.position.x, p.z - car.position.z)) return orig
            const label = W.car || (W.truck ? W.truck.replace(/truck/i, 'car') : null)
            return { label, run: () => this.use(car) }
        }
        m.leave = (mode, ...rest) =>
        {
            const out = leave(mode, ...rest)
            if(mode === 'drive' && this.active) this.park()
            return out
        }
    }

    nearest(pos, maxDist = Infinity)
    {
        let best = null, bd = maxDist
        for(const c of this.list)
        {
            if(c === this.active) continue
            const d = Math.hypot(pos.x - c.position.x, pos.z - c.position.z)
            if(d < bd && Math.abs(pos.y - c.position.y) < 4) { bd = d; best = c }
        }
        return best
    }

    // ---------------------------------------------------------------- get in
    use(item)
    {
        const g = this.game, m = g.modes
        if(m.locked || g.mode !== 'foot' || this.active) return
        this.take(item)
        m.enter('drive')
    }

    yawOf(q) { const f = new THREE.Vector3(1, 0, 0).applyQuaternion(q); return Math.atan2(- f.z, f.x) }

    take(item)
    {
        const g = this.game, v = g.physicalVehicle, cv = g.carVisual
        // the truck stays where it stands, as a parked copy with a collider
        const yaw = this.yawOf(v.quaternion)
        this.truck = { position: v.position.clone(), yaw }
        this.parkTruck(true)
        this.active = item
        item.object.visible = false
        item.body.setTranslation({ x: 0, y: FAR_Y, z: 0 }, true)
        const o = item.object, ground = o.position.y - item.lift
        v.moveTo(new THREE.Vector3(o.position.x, ground + GROUND + 0.35, o.position.z), o.rotation.y - Math.PI / 2)
        this.swap(item.drive)
    }

    swap(d)
    {
        const cv = this.game.carVisual
        if(!this.truckVisual) this.truckVisual = { holder: cv.holder, model: cv.model, wheels: cv.wheels }
        cv.holder.visible = false
        if(cv.cellGroup) cv.cellGroup.visible = !d                    // the truck's boost cells go with its body
        if(d) { d.holder.visible = true; cv.tilt.add(d.holder); cv.holder = d.holder; cv.model = d.model; cv.wheels = d.wheels }
        else { const t = this.truckVisual; cv.holder = t.holder; cv.model = t.model; cv.wheels = t.wheels; cv.holder.visible = true }
        cv.holder.scale.set(1, 1, 1)
    }

    parkTruck(on)
    {
        const g = this.game, cv = g.carVisual
        if(on)
        {
            if(!this.truckCopy)
            {
                this.truckCopy = new THREE.Group()
                this.truckCopy.add(cv.parkedCopy ? cv.parkedCopy() : cv.holder.clone(true))
                g.scene.add(this.truckCopy)
                this.truckBody = g.objects.add(null, { type: 'fixed', friction: 0.5, colliders: [ { shape: 'cuboid', parameters: [ 1.3, 0.55, 0.85 ], position: { x: 0, y: 0, z: 0 } } ] }).physical.body
            }
            const t = this.truck, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), t.yaw)
            this.truckCopy.position.copy(t.position); this.truckCopy.quaternion.copy(q); this.truckCopy.visible = true
            this.truckBody.setTranslation(t.position, true); this.truckBody.setRotation(q, true)
        }
        else if(this.truckCopy)
        {
            this.truckCopy.visible = false
            this.truckBody.setTranslation({ x: 0, y: FAR_Y, z: 0 }, true)
        }
    }

    // ---------------------------------------------------------------- get out: park the car, the truck comes back
    park()
    {
        const g = this.game, v = g.physicalVehicle, item = this.active
        if(!item) return
        const o = item.object, yaw = this.yawOf(v.quaternion), phi = yaw + Math.PI / 2
        const ground = v.position.y - GROUND
        o.position.set(v.position.x, ground + item.lift, v.position.z)
        o.rotation.set(0, phi, 0)
        o.visible = true
        o.updateMatrixWorld(true)
        item.position.copy(o.position); item.yaw = phi
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), phi)
        item.body.setTranslation({ x: o.position.x, y: ground + HALF[1], z: o.position.z }, true)
        item.body.setRotation(q, true)
        // the truck's body and place
        const d = item.drive; d.holder.parent && d.holder.parent.remove(d.holder)
        this.swap(null)
        this.active = null
        this.parkTruck(false)
        const t = this.truck
        v.moveTo(new THREE.Vector3(t.position.x, t.position.y + 0.2, t.position.z), t.yaw)
        this.truck = null
    }

    update()
    {
        const g = this.game
        if(!this.active) return
        this.active.position.copy(g.physicalVehicle.position)
        if(g.mode !== 'drive') this.park()          // left the car some other way (a door, a respawn): park it all the same
    }
}
