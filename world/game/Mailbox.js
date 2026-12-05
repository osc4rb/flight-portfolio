/* Mailbox.js — the letter, after husam.world's mailbox (structure and timings measured from his page; our own art
   and words). Bump the mailbox with the truck, or walk up and press E: the flag goes up and a letter opens with an
   airmail stripe, the robot's face (Face.js), the email with a Copy button and the links. X, a click outside or Esc closes it.
   Words: site.js → world.mail; the email and links come from site.js → contact. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'
import { faceURL } from './Face.js'
import { MAILBOX_SPOT } from './Stage.js'

export const MAILBOX = MAILBOX_SPOT                                 // the road's last stop, before the start hangar (Layout.js)
const NEAR = 2.8                                                    // m: on foot, E opens it
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export class Mailbox
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        this.words = (g.site.world || {}).mail || {}
        this.isOpen = false
        this.last = 0
        this.position = new THREE.Vector3(MAILBOX.x, g.stage.height(MAILBOX.x, MAILBOX.z), MAILBOX.z)
        this.setModel()
        this.setLetter()
        g.ticker.events.on('tick', () => this.update(), 9.6)
    }

    setModel()
    {
        const g = this.game, m = (c) => new THREE.MeshLambertMaterial({ color: c })
        const group = this.group = new THREE.Group()
        group.position.copy(this.position); group.rotation.y = MAILBOX.yaw
        const mesh = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; group.add(o); return o }
        mesh(new THREE.BoxGeometry(0.16, 1.1, 0.16), m('#6b4a32'), 0, 0.55, 0)                        // the post
        const blue = m('#2f6fb0')
        mesh(new THREE.BoxGeometry(0.46, 0.34, 0.7), blue, 0, 1.27, 0)                                 // the box
        const roof = mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.7, 16, 1, false, 0, Math.PI), blue, 0, 1.44, 0)
        roof.rotation.set(Math.PI / 2, 0, Math.PI / 2)
        mesh(new THREE.BoxGeometry(0.4, 0.34, 0.02), m('#1d3f63'), 0, 1.3, 0.355)                      // the door
        this.flag = new THREE.Group(); this.flag.name = 'flag'; this.flag.position.set(0.25, 1.3, - 0.18); group.add(this.flag)
        const f1 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.05), m('#c8443b')); f1.position.y = 0.2; f1.castShadow = true
        const f2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.16), m('#c8443b')); f2.position.set(0, 0.36, 0.08); f2.castShadow = true
        this.flag.add(f1, f2)
        this.flag.rotation.x = Math.PI / 2 - 0.15                                                       // down: lying along the box
        g.scene.add(group)
        g.objects.add(null, { type: 'fixed', friction: 0.5, colliders: [ { shape: 'cylinder', parameters: [ 0.75, 0.3 ], position: { x: this.position.x, y: this.position.y + 0.75, z: this.position.z } } ] })
        this.wobble = 0
    }

    setLetter()
    {
        const g = this.game, W = this.words, C = g.site.contact || {}
        const face = faceURL('happy', 144)
        const links = (C.links || []).filter(l => l.href && !/^mailto:/.test(l.href))
            .map(l => `<a class="l-link" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>`).join('')
        this.el = document.createElement('div'); this.el.className = 'h-letter'; this.el.hidden = true
        this.el.setAttribute('role', 'dialog'); this.el.setAttribute('aria-modal', 'true'); this.el.setAttribute('aria-labelledby', 'h-ltitle')
        this.el.innerHTML = `<div class="l-card"><i class="l-stripe"></i>
            <button type="button" class="h-x" data-close aria-label="${esc(W.close)}">×</button>
            ${face ? `<img class="l-face" src="${face}" alt="" width="72" height="72">` : ''}
            <h2 id="h-ltitle">${esc(W.title)}</h2>
            <div class="l-mail"><a href="mailto:${esc(C.email)}"><span>${esc(C.email)}</span></a><button type="button" class="l-copy">${esc(W.copy)}</button></div>
            ${links ? `<div class="l-links">${links}</div>` : ''}</div>`
        document.getElementById('hud').appendChild(this.el)
        this.el.addEventListener('click', e => { if(e.target === this.el || e.target.closest('[data-close]')) this.close() })
        const copy = this.el.querySelector('.l-copy')
        copy.addEventListener('click', async () =>
        {
            try { await navigator.clipboard.writeText(window.FLIGHT_MAIL ? window.FLIGHT_MAIL(C.email) : C.email) } catch(e) {}
            copy.textContent = W.copied; clearTimeout(this.copyT); this.copyT = setTimeout(() => { copy.textContent = W.copy }, 1600)
        })
    }

    near(p) { return Math.hypot(p.x - this.position.x, p.z - this.position.z) < NEAR }

    open()
    {
        const g = this.game, now = performance.now()
        if(this.isOpen || now - this.last < 2500) return
        this.last = now
        this.wobble = 1
        g.sound && g.sound.mail()
        g.achievements && g.achievements.unlock && g.achievements.unlock('mail')
        this.back = document.activeElement
        setTimeout(() =>                                   // his 260 ms: the flag goes up first
        {
            this.isOpen = true
            this.el.hidden = false
            this.el.classList.remove('in'); void this.el.offsetWidth; this.el.classList.add('in')
            g.modes.lock(true)
            const x = this.el.querySelector('.h-x'); x && x.focus({ preventScroll: true })
        }, 260)
    }

    close()
    {
        if(!this.isOpen) return
        this.isOpen = false
        this.el.hidden = true
        const R = this.game.room
        this.game.modes.lock(!!(R && R.state !== 'off'))           // opened from the room's phone: the room keeps the lock
        this.back && this.back.focus && this.back.focus({ preventScroll: true })
    }

    update()
    {
        const g = this.game, dt = g.ticker.delta || 0.016
        // the truck bumping it opens the letter: close enough that the bumper is at the post (its collider is 0.3 m, the
        // truck's half length about 1.4 m), driving at it, and faster than pulling up onto the stop pad
        if(g.mode === 'drive' && !g.modes.locked)
        {
            const pv = g.physicalVehicle, v = pv.position, dx = this.position.x - v.x, dz = this.position.z - v.z
            const d = Math.hypot(dx, dz), vel = pv.velocity, vl = Math.hypot(vel.x, vel.z)
            const toward = vl > 1e-6 && d > 1e-6 ? (vel.x * dx + vel.z * dz) / (vl * d) : 0
            if(d < 2.1 && pv.speed > 2.5 && toward > 0.5) this.open()
        }
        // the flag: up while the letter is open (and a moment after), down again later
        const up = this.isOpen || performance.now() - this.last < 4000
        const want = up ? 0 : Math.PI / 2 - 0.15
        this.flag.rotation.x += (want - this.flag.rotation.x) * Math.min(1, dt * 8)
        if(this.wobble > 0.001) { this.wobble *= Math.exp(- dt * 4); this.group.rotation.z = Math.sin(performance.now() * 0.03) * 0.12 * this.wobble }
        else this.group.rotation.z = 0
    }
}
