/* Summon.js — T on foot brings the truck to you. If a driveable vehicle is already within NEAR_R metres, nothing is
   summoned: a yellow chevron over the nearest one and an edge arrow show where it is. Words: site.js world.summon
   { near, far, blocked }. A parked car that is driveable can list itself in game.cars.list (items with .position). */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { JetTaxi } from './JetTaxi.js'

const NEAR_R = 40          // m: closer than this and the truck is "right there"
const COOLDOWN = 10000     // ms between summons
const SHOW_MS = 4000
const YELLOW = '#f2c94c'

export class Summon
{
    constructor()
    {
        this.game = Game.getInstance()
        this.lastAt = - Infinity
        this.shown = 0
        this.target = null
        this.v = new THREE.Vector3()

        const css = document.createElement('style')
        css.textContent = `.sm-arrow{position:absolute;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;pointer-events:none;opacity:0;transition:opacity .2s;z-index:6}
.sm-arrow.on{opacity:1}.sm-arrow svg{display:block;width:100%;height:100%;filter:drop-shadow(0 2px 4px rgba(0,0,0,.5))}`
        document.head.appendChild(css)

        const mat = new THREE.MeshBasicMaterial({ color: YELLOW, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })
        this.marker = new THREE.Group()
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.09, 8, 40), mat); ring.rotation.x = Math.PI / 2; ring.position.y = - 1.2
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.2, 4), mat); cone.rotation.x = Math.PI; cone.rotation.y = Math.PI / 4
        this.cone = cone
        this.marker.add(ring, cone)
        this.marker.visible = false
        this.marker.traverse(o => { o.renderOrder = 999; o.frustumCulled = false })
        this.game.scene.add(this.marker)

        this.arrow = document.createElement('div')
        this.arrow.className = 'sm-arrow'
        this.arrow.innerHTML = `<svg viewBox="0 0 24 24"><path d="M12 2l8 18-8-5-8 5z" fill="${YELLOW}" stroke="#1d1704" stroke-width="1.5" stroke-linejoin="round"/></svg>`
        const hud = document.getElementById('hud') || (this.game.hud && this.game.hud.root) || document.body
        hud.appendChild(this.arrow)

        window.addEventListener('keydown', (e) =>
        {
            if(e.code !== 'KeyT' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
            const t = e.target && e.target.tagName
            if(t === 'INPUT' || t === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return
            this.press()
        })
        this.game.ticker.events.on('tick', () => this.update(), 9)
        this.game.taxi = new JetTaxi()          // J calls the jet (it drops a rope); L lands it beside a place
    }

    words() { return ((this.game.site || {}).world || {}).summon || {} }

    vehicles()
    {
        const g = this.game, list = [ { name: 'truck', position: g.physicalVehicle.position, truck: true } ]
        const cars = g.cars && g.cars.list
        if(cars) for(const c of cars) if(c && c.position && c !== g.physicalVehicle) list.push({ name: 'car', position: c.position })
        return list
    }

    press()
    {
        const g = this.game
        if(g.mode !== 'foot' || (g.modes && g.modes.locked)) return
        if(g.room && g.room.state && g.room.state !== 'off') return
        if(g.reveal && g.reveal.active) return
        if(g.glider && g.glider.active) return
        const p = g.walker.position
        let best = null, bd = Infinity
        for(const v of this.vehicles()) { const d = Math.hypot(v.position.x - p.x, v.position.z - p.z); if(d < bd) { bd = d; best = v } }
        if(best && bd < NEAR_R) { this.show(best, bd); return }
        const now = performance.now()
        if(now - this.lastAt < COOLDOWN) return
        const spot = this.findSpot(p, g.walker.yaw)
        if(!spot) { const w = this.words().blocked; if(w) g.hud.toast(w); return }
        this.lastAt = now
        g.hud.wipe ? this.bring(spot, g.walker.yaw) : this.bring(spot, g.walker.yaw)
    }

    show(v, d)
    {
        this.target = v; this.shown = performance.now()
        const w = this.words().near
        if(w) this.game.hud.toast(w)
        this.game.sound && this.game.sound.pop && this.game.sound.pop(true)
    }

    free(x, z)
    {
        const g = this.game, st = g.stage
        const h = st.height(x, z)
        if(!(h > 0.4)) return null                                           // water and shore
        for(const [ dx, dz ] of [ [ 1.6, 0 ], [ - 1.6, 0 ], [ 0, 1.6 ], [ 0, - 1.6 ] ])
            if(Math.abs(st.height(x + dx, z + dz) - h) > 0.7) return null    // not flat
        for(const o of st.houses || []) if(Math.hypot(o.x - x, o.z - z) < o.r + 2.5) return null
        const probe = this.v.set(x, h + 1, z)
        if(g.hangar && g.hangar.where(probe).inside) return null
        for(const o of [ g.desk && g.desk.group, g.jet && g.jet.group ]) if(o && o.position.distanceTo(probe) < 5) return null
        return h
    }

    // 4–6 m beside the player: ahead-left, ahead-right, left, right, then wider
    findSpot(p, yaw)
    {
        const fx = Math.cos(yaw), fz = - Math.sin(yaw), rx = - fz, rz = fx    // forward and right on the ground
        const tries = []
        for(const dist of [ 5, 6, 4.5 ])
            for(const a of [ 0.9, - 0.9, 1.5, - 1.5, 0.3, - 0.3 ])
                tries.push([ p.x + (Math.cos(a) * fx + Math.sin(a) * rx) * dist, p.z + (Math.cos(a) * fz + Math.sin(a) * rz) * dist ])
        for(const [ x, z ] of tries) { const h = this.free(x, z); if(h !== null) return new THREE.Vector3(x, h + 1, z) }
        return null
    }

    bring(spot, yaw)
    {
        const g = this.game
        g.physicalVehicle.moveTo(spot, yaw)             // faces where the player faces
        g.juice.dust(spot.clone().setY(spot.y - 0.6), 14, { size: 0.7, spread: 1.6 })
        g.juice.ring && g.juice.ring(spot.clone().setY(spot.y - 0.8), 12)
        g.sound && g.sound.gate('summon', 500) && g.sound.summon()
        const w = this.words().far; if(w) g.hud.toast(w)
        g.modes && g.modes.refreshPrompt()
    }

    update()
    {
        const g = this.game, t = performance.now()
        const on = this.target && t - this.shown < SHOW_MS && g.mode === 'foot'
        if(!on) { this.marker.visible = false; this.arrow.classList.remove('on'); if(this.target && t - this.shown >= SHOW_MS) this.target = null; return }
        const pos = this.target.position, k = (t - this.shown) / SHOW_MS
        const fade = Math.min(1, (SHOW_MS - (t - this.shown)) / 500)
        this.marker.visible = true
        this.marker.position.set(pos.x, pos.y + 3.4, pos.z)
        this.cone.position.y = Math.sin(t / 220) * 0.35
        this.cone.rotation.y += 0.04
        this.marker.scale.setScalar(Math.max(0.01, fade))
        // edge arrow when the vehicle is off-screen
        const cam = g.view.camera, el = this.arrow
        this.v.set(pos.x, pos.y + 1.5, pos.z).project(cam)
        const behind = this.v.z > 1
        let sx = this.v.x, sy = this.v.y
        if(behind) { sx = - sx; sy = - sy }
        const off = behind || Math.abs(sx) > 0.95 || Math.abs(sy) > 0.92
        if(!off) { el.classList.remove('on'); return }
        const m = Math.max(Math.abs(sx) / 0.93, Math.abs(sy) / 0.88, 1e-4)
        const ex = sx / m, ey = sy / m
        const W = el.parentElement.clientWidth, H = el.parentElement.clientHeight
        el.style.transform = `translate(${(ex * 0.5 + 0.5) * W}px, ${(0.5 - ey * 0.5) * H}px) rotate(${Math.atan2(- ey * H, ex * W) * 180 / Math.PI + 90}deg)`
        el.style.opacity = fade
        el.classList.add('on')
    }
}
