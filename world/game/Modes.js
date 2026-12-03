/* Modes.js — who you control: on foot, in the car, or in the jet. E (or Enter / the touch button) gets in, gets
   out, or talks to a résumé keeper; R respawns; Esc closes the panel. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'

export class Modes
{
    constructor()
    {
        this.game = Game.getInstance()
        this.locked = false
        // while a résumé panel is open the input filter is 'modal', which mutes folio-2025's own actions (interact
        // included), so closing gets its own action in that category
        this.game.inputs.addActions([ { name: 'close', categories: [ 'modal' ], keys: [ 'Keyboard.Escape', 'Keyboard.KeyE', 'Keyboard.Enter', 'Gamepad.circle', 'Gamepad.cross' ] } ])

        this.game.inputs.events.on('interact', (action) => { if(action.active) this.interact() })
        this.game.inputs.interactiveButtons.events.on('interact', () => this.interact())
        this.game.inputs.events.on('close', (action) => { if(action.active && this.locked && performance.now() - this.lockedAt > 250) this.close() })
        // R: folio-2025's Player respawns the car; on foot or in the jet we handle it here
        this.game.inputs.events.on('respawn', (action) =>
        {
            if(!action.active || this.locked) return
            // back to the start facing its door, the camera cut there behind you (not gliding across the island)
            if(this.game.mode === 'foot') this.game.hud.wipe(() => this.game.walker.teleport(this.home(), this.game.hangar.startYaw()))
            // in a lap (or its countdown) R starts the lap again instead (Course.restart)
            const c = this.game.course
            if(this.game.mode === 'fly') { if(c && c.placing) return; if(c && c.canKey(true)) c.restart(); else this.game.jet.crash('respawn') }
            if(this.game.mode === 'glide') { const p = this.game.glider.position; this.game.glider.land(this.game.stage.height(p.x, p.z) < - 0.3) }
        })
        this.game.ticker.events.on('tick', () => this.update(), 7.5)
        // Esc gets out of the truck, as E does (it is not a page to leave)
        addEventListener('keydown', e => { if(e.code === 'Escape' && !e.repeat && !this.locked && this.game.mode === 'drive' && this.game.hud.$('h-panel').hidden && !(this.game.map && this.game.map.open)) this.out() })
    }

    // the HUD's Back while in a vehicle: out of the truck, or out of the jet (climb out on the ground, bail out in the air)
    out()
    {
        const g = this.game
        if(g.mode === 'drive') { this.leave('drive'); return true }
        if(g.mode === 'fly') { if(g.jet.carry && g.taxi) g.taxi.letGo(); this.leave('fly', false, !(g.jet.state.ground && g.jet.state.v < 3)); return true }
        return false
    }

    start()
    {
        const j = this.game.juice
        j.addTarget(this.game.carVisual.group, 'truck', () => this.interact())
        j.addTarget(this.game.jet.group, 'jet', () => this.interact())
        j.addTarget(this.game.desk.group, 'computer', () => this.game.desk.use())
        j.addTarget(this.game.sky.blimp, 'blimp', () => this.game.sky.showLinks())
        const room = this.game.room
        if(room)
        {
            room.start()
            for(const d of room.doors) { if(d.walkIn) continue; const t = j.addTarget(d.obj, 'door', () => room.go(d)); t.at = () => d.front.clone() }
            const hd = room.hangarDoors                    // the runway hangar's things: a click walks you to one and opens its card
            for(const h of (hd && hd.things) || []) { const t = j.addTarget(h.node, 'thing', () => hd.use(h)); t.at = () => h.spot.clone() }
        }
        this.game.mode = 'foot'
        // you start upstairs in the start hangar's office (Hangar.start), facing its door
        this.game.walker.moveTo(this.home(), this.game.hangar.startYaw())
        this.game.walker.setActive(true)
        // the hangar's fading parts get their own materials now: after look.convert(), before Game compiles the shaders
        this.game.hangar.prepare && this.game.hangar.prepare()
        this.game.reveal.then(() => this.game.hud.ready())
        this.refreshPrompt()
    }

    // where the robot starts, and where R or a fall puts it back: the office upstairs in the start hangar
    home()
    {
        return this.game.hangar.start()               // upstairs in the start hangar's office
    }

    activePosition()
    {
        if(this.game.mode === 'drive') return this.game.physicalVehicle.position
        if(this.game.mode === 'fly') return this.game.jet.carry || this.game.jet.position      // on the rope: where you hang
        if(this.game.mode === 'glide' && this.game.glider) return this.game.glider.position
        return this.game.walker.position
    }

    // the words E shows (site.js world.prompts); a missing one shows no prompt, E still works
    words() { return ((this.game.site || {}).world || {}).prompts || {} }

    // what E does right now
    action()
    {
        const g = this.game, st = g.stations && g.stations.near, W = this.words()
        const about = (verb) => verb ? [ verb, st.section.title ].filter(Boolean).join(' · ') : null
        if(this.locked) return null
        if(g.mode === 'foot')
        {
            const rope = g.taxi && g.taxi.grabAction()                          // the called jet's rope, over you
            if(rope) return rope
            if(st) return { label: about(W.read), run: () => g.stations.open(st) }
            const p = g.walker.position
            if(g.hangar && g.hangar.nearDoor(p)) return { label: ((g.site.world || {}).hangar || {}).open, run: () => g.hangar.openDoor() }
            const hd = g.room && g.room.hangarDoors, thing = hd && hd.near(p)
            if(thing) return { label: thing.label, thing, run: () => hd.use(thing) }
            const door = g.room && g.room.near(p)
            if(door) return { label: door.name, door, run: () => g.room.go(door) }
            if(g.mailbox && g.mailbox.near(p)) return { label: ((g.site.world || {}).mail || {}).prompt, run: () => g.mailbox.open() }
            if(p.distanceTo(g.physicalVehicle.position) < 4) return { label: W.truck, run: () => this.enter('drive') }
            if(p.distanceTo(g.jet.door) < 5 && g.jet.state.ground) return { label: W.jet, run: () => this.enter('fly') }
            if(p.distanceTo(g.desk.front) < 3.5) return { label: W.computer, run: () => g.desk.use() }
        }
        if(g.mode === 'drive')
        {
            const rope = g.taxi && g.physicalVehicle.speed < 3 && g.taxi.grabAction(true)
            if(rope) return rope
            if(st && g.physicalVehicle.speed < 3) return { label: about(W.read), run: () => g.stations.open(st) }
            const hd = g.room && g.room.hangarDoors, thing = hd && g.physicalVehicle.speed < 3 && hd.near(g.physicalVehicle.position, 4.5)
            if(thing) return { label: thing.label, thing, run: () => hd.use(thing) }
            if(g.physicalVehicle.speed < 3) return { label: W.getOut, run: () => this.leave('drive') }
        }
        if(g.mode === 'fly' && g.jet.carry) return { label: ((g.site.world || {}).jet || {}).letGo, run: () => g.taxi.letGo() }
        if(g.mode === 'fly')
            return g.jet.state.ground && g.jet.state.v < 3 ? { label: W.climbOut, run: () => this.leave('fly') } : { label: W.bailOut, run: () => this.leave('fly', false, true) }
        return null
    }

    interact()
    {
        if(performance.now() - (this.lockedAt || 0) < 250) return          // the key that just opened or closed a panel
        if(this.locked) { this.close(); return }
        const a = this.action(); if(a) a.run()
    }

    close() { if(this.game.mailbox && this.game.mailbox.isOpen) this.game.mailbox.close(); else if(this.game.course && this.game.course.result) this.game.course.closeResult(); else if(this.game.map && this.game.map.open) this.game.map.close(); else if(this.desk) this.desk.leave(); else if(this.game.room && this.game.room.state !== 'off' && this.game.hud.$('h-panel').hidden) this.game.room.close(); else this.game.hud.closePanel() }

    enter(mode)
    {
        const g = this.game
        g.walker.setActive(false)
        g.mode = mode
        g.sound.pop(true); g.juice.dust(g.walker.feet(), 5, { size: 0.4 })
        if(mode === 'drive') { g.player.state = 1; g.carVisual.squash.kick(- 5); const t = this.words().drive; if(t) g.hud.toast(t) }
        if(mode === 'fly') { g.jet.enter(); g.cameraOverride = (cam) => g.jet.camera(cam); this.far(true) }
        this.refreshPrompt()
    }

    leave(mode, instant = false, bail = false)
    {
        const g = this.game
        let spot, yaw
        if(mode === 'drive')
        {
            // out beside the truck, facing where it faces (the camera sits behind it, so W walks on the way you drove);
            // the driver's side unless a wall or a prop is there, then the other side, behind, in front
            const v = g.physicalVehicle, flat = (x, z) => { const d = new THREE.Vector3(x, 0, z).applyQuaternion(v.quaternion).setY(0); return d.lengthSq() > 1e-6 ? d.normalize() : null }
            const fwd = flat(1, 0) || new THREE.Vector3(1, 0, 0), side = flat(0, 1) || new THREE.Vector3(- fwd.z, 0, fwd.x)
            const at = (d, k) => v.position.clone().addScaledVector(d, k).setY(v.position.y + 1)
            spot = g.walker.clearSpot([ at(side, 2.6), at(side, - 2.6), at(fwd, - 3.8), at(fwd, 3.8), at(side, 3.6), at(side, - 3.6) ], v.position)
            yaw = Math.atan2(- fwd.z, fwd.x)
        }
        else if(bail && g.glider)
        {
            // out of the cockpit under a glider; the empty jet flies on until it comes down
            const from = g.jet.position.clone(), yaw = g.jet.state.yaw
            g.jet.exit()
            g.glider.start(from, yaw, 'bail')
            g.walker && g.walker.react('bail')
            return
        }
        else
        {
            spot = bail ?g.jet.position.clone().add(new THREE.Vector3(0, - 3, 0)) : g.jet.door.add(new THREE.Vector3(0, 1.2, 0))
            g.jet.exit(); g.cameraOverride = null; this.far(false)
            if(bail) g.jet.crash('ejected')
        }
        if(instant) spot = g.jet.door.add(new THREE.Vector3(0, 1.2, 0))
        g.mode = 'foot'
        g.walker.setActive(true)
        g.walker.moveTo(spot, yaw ?? g.walker.yaw)
        this.refreshPrompt()
    }

    far(on)
    {
        const v = this.game.view
        for(const cam of [ v.camera, v.defaultCamera ]) { cam.far = on ? 1400 : 200; cam.updateProjectionMatrix() }
        this.game.look.flight(on)
    }

    lock(on)
    {
        this.locked = on
        this.lockedAt = performance.now()
        const f = this.game.inputs.filters
        f.clear(); f.add(on ? 'modal' : 'wandering')
        this.refreshPrompt()
    }

    refreshPrompt()
    {
        const a = this.action()
        this.game.hud.prompt(a && !a.door ? a.label : null)
        this.game.room && this.game.room.sign(a && a.door || null)
        const b = this.game.inputs.interactiveButtons
        if(a) b.addItems([ 'interact' ]); else b.removeItems([ 'interact' ])
    }

    update()
    {
        this.tick = (this.tick || 0) + 1
        // closeness, after his camera: 30 m in the truck (his play distance); on foot about 25 m, easing out to 27 m at a run
        const z = this.game.view.zoom, w = this.game.walker
        z.modeOffset = this.game.mode === 'foot' ? 0.35 - 0.15 * Math.min(1, Math.max(0, (w.speed - 2) / 5)) : 0
        if(this.tick % 10 === 0) this.refreshPrompt()
        if(this.game.mode !== 'fly') this.game.hud.$('h-flight').hidden = true
        else this.game.hud.flight(this.game.jet.state, this.game.jet.position.y - Math.max(0, this.game.stage.height(this.game.jet.position.x, this.game.jet.position.z)))
    }
}
