/* Face.js — the robot's screen face, drawn on a canvas: two glowing pill eyes and a mouth on a dark screen, after
   screen-faced robots (BMO, Wall-E's EVE, an LED visor). It idles (blinks, glances about) and holds an expression for
   a moment when something happens (Walker.react). Redraws only when what it shows changes.
   Expressions: idle, happy, ouch, dizzy, shock, grin, wet. */
import * as THREE from 'three/webgpu'

export const INK = '#8ff5e4'
const BG = '#121619', RIM = '#1d1c1b'

// one frame of the face into a 2D context of size S; f = { expr, blink 0..1, lx, ly (glance, -1..1), talk 0..1 }
export function drawFace(x, S, f, rim = true)
{
    const r = (a, b, w, h, rad) => { x.beginPath(); x.roundRect(a, b, w, h, Math.max(0, Math.min(rad, w / 2, h / 2))) }
    x.clearRect(0, 0, S, S)
    if(rim) { x.fillStyle = RIM; r(0, 0, S, S, S * 0.16); x.fill(); x.fillStyle = BG; r(S * 0.055, S * 0.055, S * 0.89, S * 0.89, S * 0.12); x.fill() }
    else { x.fillStyle = BG; x.fillRect(0, 0, S, S) }
    x.save()
    if(rim) { r(S * 0.055, S * 0.055, S * 0.89, S * 0.89, S * 0.12); x.clip() }
    // faint scanlines, so it reads as a screen
    x.fillStyle = 'rgba(143,245,228,.045)'
    for(let y = 0; y < S; y += S / 40) x.fillRect(0, y, S, S / 120)

    x.fillStyle = x.strokeStyle = INK
    x.shadowColor = INK; x.shadowBlur = S * 0.07
    x.lineCap = x.lineJoin = 'round'; x.lineWidth = S * 0.055
    const e = f.expr || 'idle', lx = (f.lx || 0) * S * 0.06, ly = (f.ly || 0) * S * 0.04
    const ex = [ S * 0.32 + lx, S * 0.68 + lx ], ey = S * 0.42 + ly, ew = S * 0.13, eh = S * 0.21
    const my = S * 0.71 + ly * 0.5, mx = S * 0.5 + lx * 0.5
    const line = (pts) => { x.beginPath(); pts.forEach(([ a, b ], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.stroke() }
    const arc = (cx, cy, rad, a0, a1) => { x.beginPath(); x.arc(cx, cy, rad, a0, a1); x.stroke() }

    // eyes
    for(let i = 0; i < 2; i++)
    {
        const cx = ex[i], s = i ? - 1 : 1
        if(e === 'happy' || e === 'grin') arc(cx, ey + eh * 0.18, ew * 0.62, Math.PI * 1.1, Math.PI * 1.9)        // ^ ^
        else if(e === 'ouch') line([ [ cx - s * ew * 0.45, ey - eh * 0.3 ], [ cx + s * ew * 0.45, ey ], [ cx - s * ew * 0.45, ey + eh * 0.3 ] ])   // > <
        else if(e === 'dizzy') { const d = ew * 0.45; line([ [ cx - d, ey - d ], [ cx + d, ey + d ] ]); line([ [ cx + d, ey - d ], [ cx - d, ey + d ] ]) }
        else if(e === 'wet') line([ [ cx - ew * 0.5, ey + eh * 0.06 ], [ cx + ew * 0.5, ey + eh * 0.06 ] ])    // - -
        else if(e === 'shock') { x.beginPath(); x.arc(cx, ey, ew * 0.72, 0, Math.PI * 2); x.fill() }
        else
        {
            const h = Math.max(S * 0.025, eh * (1 - (f.blink || 0)))
            r(cx - ew / 2, ey - h / 2, ew, h, ew / 2); x.fill()
        }
    }
    // a drop of sweat when wet or wincing
    if(e === 'wet' || e === 'ouch')
    {
        x.lineWidth = S * 0.03; const dx = S * 0.84, dy = S * 0.26
        x.beginPath(); x.moveTo(dx, dy - S * 0.06); x.quadraticCurveTo(dx + S * 0.045, dy + S * 0.01, dx, dy + S * 0.03); x.quadraticCurveTo(dx - S * 0.045, dy + S * 0.01, dx, dy - S * 0.06); x.stroke()
        x.lineWidth = S * 0.055
    }

    // mouth
    const t = f.talk || 0, mw = S * 0.1
    if(t > 0.05 && e !== 'dizzy' && e !== 'shock') { r(mx - mw * 0.9, my - S * 0.02, mw * 1.8, S * (0.04 + t * 0.09), S * 0.04); x.fill() }
    else if(e === 'happy') arc(mx, my - S * 0.06, mw * 1.3, Math.PI * 0.2, Math.PI * 0.8)
    else if(e === 'grin') { x.beginPath(); x.moveTo(mx - mw * 1.3, my - S * 0.03); x.lineTo(mx + mw * 1.3, my - S * 0.03); x.quadraticCurveTo(mx, my + S * 0.13, mx - mw * 1.3, my - S * 0.03); x.fill() }
    else if(e === 'ouch' || e === 'wet') { const n = 6, w = mw * 2.4; line(Array.from({ length: n + 1 }, (_, k) => [ mx - w / 2 + w * k / n, my + (k % 2 ? - 1 : 1) * S * 0.022 ])) }
    else if(e === 'dizzy' || e === 'shock') { x.beginPath(); x.ellipse(mx, my + S * 0.01, mw * 0.42, mw * 0.55, 0, 0, Math.PI * 2); x.stroke() }
    else arc(mx, my - S * 0.04, mw * 0.85, Math.PI * 0.25, Math.PI * 0.75)
    x.restore()
}

// a still picture of the face (the thread's head in Quests.js, the letter in Mailbox.js)
export function faceURL(expr = 'happy', size = 144)
{
    const c = document.createElement('canvas'); c.width = c.height = size
    drawFace(c.getContext('2d'), size, { expr }, false)
    return c.toDataURL()
}

export class Face
{
    constructor(size = 256)
    {
        this.S = size
        this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = size
        this.ctx = this.canvas.getContext('2d')
        this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace
        this.expr = 'idle'; this.hold = 0
        this.blink = 0; this.nextBlink = 2 + Math.random() * 3; this.blinkT = - 1
        this.lx = 0; this.ly = 0; this.tx = 0; this.ty = 0; this.nextLook = 1.5
        this.talkUntil = 0; this.t = 0
        this.key = ''
        this.draw()
    }

    // hold an expression for a while, then back to idle
    set(expr, seconds = 2) { this.expr = expr; this.hold = seconds; this.blinkT = - 1; this.blink = 0 }
    talk(seconds) { this.talkUntil = this.t + seconds }

    update(dt)
    {
        this.t += dt
        if(this.hold > 0 && (this.hold -= dt) <= 0) this.expr = 'idle'
        // blink now and then (sometimes twice)
        if(this.blinkT < 0 && (this.nextBlink -= dt) <= 0) { this.blinkT = 0; this.nextBlink = Math.random() < 0.2 ? 0.25 : 2.5 + Math.random() * 3.5 }
        if(this.blinkT >= 0) { this.blinkT += dt; const k = this.blinkT / 0.16; this.blink = k >= 1 ? 0 : Math.sin(k * Math.PI); if(k >= 1) this.blinkT = - 1 }
        // glance somewhere, hold it, look back
        if((this.nextLook -= dt) <= 0)
        {
            const back = this.tx !== 0 || this.ty !== 0
            this.tx = back ? 0 : (Math.random() < 0.5 ? - 1 : 1) * (0.5 + Math.random() * 0.5); this.ty = back ? 0 : (Math.random() - 0.6) * 0.8
            this.nextLook = back ? 2.5 + Math.random() * 3 : 0.8 + Math.random() * 1.2
        }
        const k = Math.min(1, dt * 14); this.lx += (this.tx - this.lx) * k; this.ly += (this.ty - this.ly) * k
        const talk = this.t < this.talkUntil ? 0.5 + 0.5 * Math.sin(this.t * 26) : 0
        this.draw(talk)
    }

    draw(talk = 0)
    {
        const f = { expr: this.expr, blink: this.blink, lx: this.lx, ly: this.ly, talk }
        const key = `${f.expr}|${(f.blink * 8) | 0}|${Math.round(f.lx * 10)}|${Math.round(f.ly * 10)}|${(talk * 4) | 0}`
        if(key === this.key) return
        this.key = key
        drawFace(this.ctx, this.S, f)
        this.texture.needsUpdate = true
    }
}
