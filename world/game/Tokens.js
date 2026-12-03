/* Tokens.js — 24 tokens hidden round the island, and a 25th that appears when you have them all.
   A token is a small gold cube stood on its corner, after Fez's cube bits: it bobs and turns, a glint runs over its
   cut edges, and each face shows that token's glyph, lit (Bruno Simon's achievement glyphs, folio-2025, MIT), bright
   enough for the bloom pass. A soft pool of light under it shows at night. Walk, drive or fly into one: it jumps,
   flashes and bursts, and a note under the counter shows your count and the next line from site.js world.tokens.lines
   (by how many you have, so the lines climb whatever the order). After the 24th, world.tokens.all shows, the counter
   crackles from 24/24 to 0/1 (Hud.crackle), and the last token drops at a random place (placeFinal, kept with the
   progress): on foot or in the truck the view cuts to it, it falls in a short beam while lightning strikes round the
   map, and a storm sweeps over the island and clears as the beam fades (Weather.squall). After that it has no beam,
   only small arcs flickering round it. It opens the reward card (world.tokens.reward). Achievements: 'tokens'
   (all 24) and 'final'. Progress is kept on this device (localStorage 'world-tokens': found, final, spot).
   Model: world/models/tokencube.glb (nodes Frame and Glyph), tools/blender-scripts/bake_models.py tokencube().
   Glyphs: world/models/token-glyphs.png, a 5×5 atlas of 128 px cells (cell k = Bruno's glyph CELLS[k]); cell 24 is the
   last token's.
   Preview (debug only): world/?debug=1&tokens=N starts with the first N found (not saved); tokens=24 plays the 24th
   (the notice, the crackle and the drop); tokens=final also takes you to the last token; tokens=reward opens the card.
   game.tokens.replay() plays the 24th again (nothing saved); game.tokens.goFinal() walks you there. */
import * as THREE from 'three/webgpu'
import { color, texture, uv, vec2, vec3, float, mix, uniform, instancedBufferAttribute, normalWorld, positionWorld, cameraPosition, max, dot, pow, sin, smoothstep, vertexColor } from 'three/tsl'
import { Game } from '../engine/Game.js'

// where they are: [ x, z ] stands 1.1 m over the ground there; [ x, z, y ] hangs at height y (the rocks out at sea:
// only the jet gets there). Off the roads and the places, spread round the whole island: hilltops, the woods, the
// beaches and the open ground, with the first one in sight of the start hangar's door. Move them freely.
export const SPOTS = [
    [ - 100, - 86 ], [ 8, 0 ], [ - 24, 24 ], [ 14, 32 ], [ 52, 54 ], [ 70, 26 ], [ 32, 30 ], [ 134, 24 ],       // by the start; the high ground; the pond; the woods
    [ 140, 54 ], [ 136, - 10 ], [ 20, 128 ], [ - 30, 124 ], [ 62, 132 ], [ - 80, 118 ], [ - 146, 30 ], [ - 142, - 40 ],   // the woods; the far shore's dunes; the west cliffs
    [ - 44, 62 ], [ - 80, 40 ], [ 20, - 92 ], [ 96, - 88 ], [ - 30, - 58 ], [ 30, - 46 ],                     // the meadows inside the loop; the airfield's grass
    [ 8, 206, 18 ], [ 189, - 32, 21 ],                                                                        // over two sea rocks: the jet's
]
export const FINAL = [ - 8, 14 ]              // one place the last token can be: the top of the high ground inside the loop (Layout.js HILL); placeFinal() picks
const KEY = 'world-tokens'
const SIZE = 1.25, FINAL_SIZE = 2.1           // scale of the 0.6 m model
const LIFT = 1.1                              // m over the ground
const GOLD = '#f2b632', BLUE = '#8fb4ff'
const RADIUS = { foot: 1.8, drive: 3, glide: 3.2, fly: 7 }
// the drop: from DROP.height m over its place in DROP.fall s, the beam fading over DROP.fade s after it lands; the view
// stays on it for DROP.view s; a candidate place closer than DROP.away m to you is skipped
const DROP = { height: 24, fall: 1.4, fade: 1.4, view: 4.4, away: 40 }
const SQUALL = { len: 5.4, bolts: 2.4, rise: 2.4, fall: 2 }     // Weather.squall
const ARCS = 4, SEGS = 4                                          // the arcs round the last token: re-drawn every 0.08 to 0.18 s
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const CORNER = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 1, 1).normalize(), new THREE.Vector3(0, 1, 0))
const UP = new THREE.Vector3(0, 1, 0)
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export class Tokens
{
    constructor()
    {
        const g = this.game = Game.getInstance()
        this.words = ((g.site.world || {}).tokens) || {}
        this.total = SPOTS.length
        this.list = SPOTS.map(([ x, z, y ], i) => ({ i, x, z, air: y !== undefined, y: y !== undefined ? y : g.stage.height(x, z) + LIFT, found: false, anim: - 1, phase: i * 1.7 }))
        const [ fx, fz ] = FINAL
        this.final = { i: this.total, x: fx, z: fz, y: g.stage.height(fx, fz) + LIFT + 0.6, found: false, anim: - 1, phase: 0, on: false, grow: 0 }
        this.load()
        this.debug()
        const keep = this.final.spot === undefined && this.got() === this.total
        this.placeFinal(this.final.spot)
        if(keep) this.save()                                            // a save from before the place was kept
        this.uTime = uniform(0)
        this.atlas = new THREE.TextureLoader().load('models/token-glyphs.png', t => { this.atlasImage = t.image })
        this.atlas.colorSpace = THREE.NoColorSpace
        this.setMeshes(g.stage.models.tokencube)
        this.setBeam()
        this.setArcs()
        this.setDom()
        this.wrapClose()
        this.last = null
        this.sparkT = 0
        g.ticker.events.on('tick', () => this.update(), 9.6)
        this.hud(false)
        if(this.got() === this.total) this.showFinal(false)
        if(this.debugAction) setTimeout(() => this.debugAction(), 600)
    }

    got() { return this.list.filter(t => t.found).length }

    // ---------------------------------------------------------------- progress on this device
    load()
    {
        let s = null
        try { s = JSON.parse(localStorage.getItem(KEY) || 'null') } catch(e) {}
        if(!s) return
        for(const i of s.found || []) if(this.list[i]) this.list[i].found = true
        this.final.found = !!s.final
        if(Number.isInteger(s.spot)) this.final.spot = s.spot
    }
    save()
    {
        if(this.noSave) return
        const found = this.list.filter(t => t.found).map(t => t.i), spot = found.length === this.total ? this.final.spot : undefined
        try { localStorage.setItem(KEY, JSON.stringify({ found, final: this.final.found, spot })) } catch(e) {}
    }

    // ?debug=1&tokens=N | final | reward: preview the later states without collecting (nothing is saved)
    debug()
    {
        const q = new URLSearchParams(location.search), v = q.get('tokens')
        if(!q.has('debug') || v === null) return
        this.noSave = true
        const n = /^\d+$/.test(v) ? Math.min(this.total, Number(v)) : this.total
        this.list.forEach((t, i) => { t.found = i < n })
        this.final.found = false
        if(n === this.total) this.debugAction = () => this.replay()
        if(v === 'final') this.debugAction = () => this.goFinal()
        if(v === 'reward') this.debugAction = () => this.reward()
    }

    // the last token's place, picked at random when the 24th is found (and kept with the progress): the high ground or
    // the place of any ground token but the first (that one is in sight of the start); not one within DROP.away m of `away`
    placeFinal(k, away = null)
    {
        const c = [ FINAL, ...SPOTS.slice(1).filter(s => s.length === 2) ], f = this.final
        if(!(Number.isInteger(k) && k >= 0 && k < c.length))
        {
            let ok = c.map((_, i) => i)
            if(away) { const far = ok.filter(i => Math.hypot(c[i][0] - away.x, c[i][1] - away.z) > DROP.away); if(far.length) ok = far }
            k = ok[Math.floor(Math.random() * ok.length)]
        }
        const [ x, z ] = c[k]
        f.spot = k; f.x = x; f.z = z; f.y = this.game.stage.height(x, z) + LIFT + 0.6
        this.beam && this.beam.position.set(f.x, f.y - LIFT - 0.6, f.z)
    }

    // ---------------------------------------------------------------- the look
    setMeshes(gltf)
    {
        const g = this.game, parts = {}
        if(gltf)
        {
            gltf.scene.updateMatrixWorld(true)
            gltf.scene.traverse(o => { if(o.isMesh) parts[/glyph/i.test(o.name) || /glyph/i.test(o.parent && o.parent.name || '') ? 'glyph' : 'frame'] = o.geometry.clone().applyMatrix4(o.matrixWorld) })
        }
        // stand-ins if the model is missing: a plain cube, its faces as panels
        if(!parts.frame) parts.frame = new THREE.BoxGeometry(0.6, 0.6, 0.6)
        if(!parts.glyph) parts.glyph = new THREE.BoxGeometry(0.5, 0.5, 0.5)
        const night = g.look ? g.look.nightUniform : uniform(0)
        const n = this.total + 1                                      // the 24, then the last one

        // the frame: lit by hand, so it reads at any hour (a soft sun, its baked AO, a rim, and a glint that runs over it)
        const frame = (base) =>
        {
            const m = new THREE.MeshBasicNodeMaterial()
            const ao = parts.frame.attributes.color ? vertexColor().rgb : vec3(1)
            const light = max(dot(normalWorld, vec3(0.45, 0.85, 0.3).normalize()), 0)
            const view = cameraPosition.sub(positionWorld).normalize()
            const rim = pow(float(1).sub(max(dot(normalWorld, view), 0)), 3)
            const sweep = smoothstep(0.92, 1, sin(positionWorld.y.mul(2.6).add(positionWorld.x.add(positionWorld.z).mul(1.3)).sub(this.uTime.mul(3.2))))
            m.colorNode = color(base).mul(ao).mul(light.mul(0.75).add(0.5)).add(color('#ffe3a0').mul(rim.mul(0.45))).add(color('#ffffff').mul(sweep.mul(1.6)))
            return m
        }
        this.frame = new THREE.InstancedMesh(parts.frame, frame(GOLD), this.total)
        this.finalFrame = new THREE.Mesh(parts.frame, frame(BLUE))

        // the glyph panels: each token's cell from the atlas, bright over a dark panel, breathing
        const cells = new THREE.InstancedBufferAttribute(new Float32Array(this.total).map((_, i) => i), 1)
        const glyph = (cell, glow, dark) =>
        {
            const m = new THREE.MeshBasicNodeMaterial()
            const col = cell.mod(5), row = cell.div(5).floor()
            const at = vec2(col.add(float(0.125).add(uv().x.mul(0.75))).div(5), float(1).sub(row.add(float(0.125).add(uv().y.mul(0.75))).div(5)))
            const mask = smoothstep(0.3, 0.6, texture(this.atlas, at).r)        // the 3× upscaled glyph, edges sharpened
            const pulse = sin(this.uTime.mul(2.4).add(cell.mul(1.3))).mul(0.2).add(0.9)
            m.colorNode = mix(color(dark), color(glow).mul(pulse.mul(night.mul(0.9).add(1.9))), mask)
            return m
        }
        this.glyphs = new THREE.InstancedMesh(parts.glyph, glyph(instancedBufferAttribute(cells), '#ffe39a', '#2a1d10'), this.total)
        this.finalGlyph = new THREE.Mesh(parts.glyph, glyph(float(24), '#d8e6ff', '#0f1630'))

        // the pool of light under each one: faint by day, warm at night
        const pool = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
        const d = uv().sub(0.5).length().mul(2)
        pool.colorNode = color('#ffc867').mul(float(1).sub(smoothstep(0, 1, d)).pow(2)).mul(night.mul(0.9).add(0.12))
        pool.fog = false
        const disc = new THREE.PlaneGeometry(3.2, 3.2).rotateX(- Math.PI / 2)
        this.pools = new THREE.InstancedMesh(disc, pool, n)
        this.pools.renderOrder = 2

        for(const m of [ this.frame, this.glyphs, this.pools ]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false }
        this.frame.castShadow = true
        this.finalGroup = new THREE.Group(); this.finalGroup.add(this.finalFrame, this.finalGlyph); this.finalGroup.visible = false
        this.finalFrame.castShadow = true
        for(const m of [ this.frame, this.glyphs, this.pools, this.finalFrame, this.finalGlyph ]) { m.userData.keepMaterial = true; m.name = 'tokens' }
        g.scene.add(this.frame, this.glyphs, this.pools, this.finalGroup)
        // the pools never move: set once (a found token's goes dark)
        this.setPools()
    }

    setPools()
    {
        const m = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), s = this.game.stage
        this.list.forEach((t, i) => this.pools.setMatrixAt(i, t.found || t.air ? zero : m.makeTranslation(t.x, s.height(t.x, t.z) + 0.08, t.z)))
        const f = this.final
        this.pools.setMatrixAt(this.total, f.on && !f.found ? m.compose(new THREE.Vector3(f.x, s.height(f.x, f.z) + 0.08, f.z), new THREE.Quaternion(), new THREE.Vector3(1.8, 1, 1.8)) : zero)
        this.pools.instanceMatrix.needsUpdate = true
    }

    // the cue over the last token: a tall soft shaft of blue light, seen from across the island
    setBeam()
    {
        const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })
        this.beamLevel = uniform(0)
        const y = uv().y
        m.colorNode = color('#7fa6ff').mul(float(1).sub(smoothstep(0.05, 1, y)).mul(smoothstep(0, 0.04, y))).mul(sin(this.uTime.mul(2)).mul(0.15).add(0.85)).mul(this.beamLevel)
        m.fog = false
        const geo = new THREE.CylinderGeometry(0.8, 2.2, 90, 20, 1, true).translate(0, 45, 0)
        this.beam = new THREE.Mesh(geo, m)
        this.beam.userData.keepMaterial = true; this.beam.userData.noReveal = true
        this.beam.frustumCulled = false; this.beam.renderOrder = 3; this.beam.visible = false
        const f = this.final; this.beam.position.set(f.x, f.y - LIFT - 0.6, f.z)
        this.game.scene.add(this.beam)
    }

    // small electric arcs round the last token (and a larger crackle while it drops): thin bright rods, one instanced
    // mesh, re-drawn every 0.08 to 0.18 s around its centre
    setArcs()
    {
        const m = new THREE.MeshBasicNodeMaterial({ fog: false })
        m.colorNode = color('#cfe0ff').mul(2.4)
        const geo = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true).translate(0, 0.5, 0)
        this.arcs = new THREE.InstancedMesh(geo, m, ARCS * SEGS)
        this.arcs.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        this.arcs.frustumCulled = false; this.arcs.visible = false; this.arcs.name = 'tokens'
        Object.assign(this.arcs.userData, { keepMaterial: true, noReveal: true, noSnow: true })
        this.arcT = 0
        this.game.scene.add(this.arcs)
    }

    // new shapes: each arc leaves the cube's surface and jags outward over SEGS rods; about one in three is off this time
    rollArcs()
    {
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0)
        const dir = () => new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize()
        let n = 0
        for(let a = 0; a < ARCS; a++)
        {
            if(Math.random() < 0.35) { for(let i = 0; i < SEGS; i++) this.arcs.setMatrixAt(n++, zero); continue }
            const d = dir(), from = d.clone().multiplyScalar(0.85), to = d.clone().add(dir().multiplyScalar(0.6)).normalize().multiplyScalar(1.7 + Math.random() * 1.1)
            let p = from
            for(let i = 1; i <= SEGS; i++)
            {
                const nx = from.clone().lerp(to, i / SEGS)
                if(i < SEGS) nx.add(dir().multiplyScalar(0.22))
                const v = nx.clone().sub(p), r = 0.022 + Math.random() * 0.014
                q.setFromUnitVectors(UP, v.clone().normalize())
                this.arcs.setMatrixAt(n++, m.compose(p, q, s.set(r, v.length(), r)))
                p = nx
            }
        }
        this.arcs.instanceMatrix.needsUpdate = true
    }

    // ---------------------------------------------------------------- the words on screen
    setDom()
    {
        const hud = document.getElementById('hud')
        const css = document.createElement('style')
        css.textContent = `
.tk-note{position:absolute;left:50%;bottom:92px;display:flex;align-items:center;gap:12px;padding:9px 18px 9px 9px;border-radius:16px;background:rgba(16,15,15,.9);color:var(--hi);max-width:calc(100vw - 32px);transform:translate(-50%,14px);opacity:0;pointer-events:none;transition:opacity .25s,transform .25s}
.tk-note.on{opacity:1;transform:translate(-50%,0);transition:opacity .2s,transform .5s cubic-bezier(.34,1.7,.64,1)}
.tk-note canvas{width:40px;height:40px;border-radius:10px;flex:none}
.tk-note small{display:block;color:var(--ac);font:700 12px var(--mono);letter-spacing:.04em}
.tk-note b{display:block;font:600 15px/1.3 var(--sys);min-height:1.3em}
.tk-note.all{border:1px solid #7fa6ff}.tk-note.all small{color:#9dbaff}
.h-tokens{gap:7px;cursor:pointer;border:0}
.h-tokens svg{width:16px;height:16px}
.h-tokens.done{color:#9dbaff}
.tk-card{position:fixed;inset:0;z-index:30;display:grid;place-items:center;padding:16px;background:rgba(6,8,16,.55);opacity:0;transition:opacity .3s}
.tk-card.on{opacity:1}
.tk-card>div{width:min(440px,100%);box-sizing:border-box;padding:24px;border-radius:18px;background:#100f0f;border:1px solid #7fa6ff;box-shadow:0 0 60px -10px rgba(127,166,255,.55);transform:translateY(16px) scale(.97);transition:transform .45s cubic-bezier(.34,1.56,.64,1)}
.tk-card.on>div{transform:none}
.tk-row{display:grid;grid-template-columns:repeat(12,1fr);gap:4px;margin:0 0 20px}
.tk-row canvas{width:100%;aspect-ratio:1;border-radius:5px}
.tk-card small{display:block;color:#9dbaff;font:700 12px var(--mono);letter-spacing:.08em;text-transform:uppercase}
.tk-card h2{margin:6px 0 8px;font:700 26px/1.2 var(--sys);color:var(--hi)}
.tk-card p{margin:0;color:var(--tx)}
.tk-code{display:inline-block;margin-top:14px;padding:6px 10px;border-radius:8px;background:#1c1b1a;color:var(--ac);font:700 14px var(--mono);letter-spacing:.06em}
.tk-act{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:20px}
.tk-act a{display:inline-flex;align-items:center;height:40px;padding:0 16px;border-radius:999px;background:var(--ac);color:#1d1704;font:700 14px var(--sys);text-decoration:none}
.tk-act button{height:40px;padding:0 14px;border:0;border-radius:999px;background:transparent;color:var(--mu);font:600 14px var(--sys);cursor:pointer}
.tk-act button:hover{color:var(--hi)}
@media (prefers-reduced-motion:reduce){.tk-note,.tk-card,.tk-card>div{transition:none}}`
        document.head.appendChild(css)
        this.noteEl = document.createElement('div'); this.noteEl.className = 'tk-note'; this.noteEl.setAttribute('role', 'status'); this.noteEl.setAttribute('aria-live', 'polite')
        this.noteEl.innerHTML = '<canvas width="80" height="80"></canvas><div><small></small><b></b></div>'
        hud.appendChild(this.noteEl)
        this.cardEl = document.createElement('div'); this.cardEl.className = 'tk-card'; this.cardEl.hidden = true
        this.cardEl.setAttribute('role', 'dialog'); this.cardEl.setAttribute('aria-modal', 'true')
        this.cardEl.addEventListener('click', e => { if(e.target === this.cardEl || e.target.closest('[data-close]')) this.closeCard() })
        hud.appendChild(this.cardEl)
        // the counter (Hud.js draws it; a click opens the card once the last token is found)
        const chip = document.getElementById('h-tokens')
        if(chip) chip.addEventListener('click', () => { if(this.final.found) this.reward() })
    }

    // n/24; once all 24 are found and the last one is out there, 0/1 with the blue token (24/24 while it crackles)
    hud(pop)
    {
        const h = this.game.hud; if(!h.tokens) return
        const got = this.got(), hunt = got === this.total && !this.final.found && !this.crackling
        hunt ? h.tokens(0, 1, false, pop, true) : h.tokens(got, this.total, this.final.found, pop)
    }

    // a glyph cell drawn on a small canvas: gold on dark, or blue for the last one
    drawGlyph(canvas, cell, on = true)
    {
        const c = canvas.getContext('2d'), w = canvas.width, last = cell === this.total
        c.fillStyle = last ? '#0f1630' : on ? '#2a1d10' : '#1c1b1a'; c.fillRect(0, 0, w, w)
        const img = this.atlasImage; if(!img || !on) return
        c.save()
        c.drawImage(img, (cell % 5) * 128 + 16, Math.floor(cell / 5) * 128 + 16, 96, 96, w * 0.14, w * 0.14, w * 0.72, w * 0.72)
        c.globalCompositeOperation = 'multiply'; c.fillStyle = last ? '#c9dbff' : '#ffd36b'; c.fillRect(0, 0, w, w)
        c.restore()
    }

    // the note under the counter: the glyph, the count, the line typed out
    note(n, text, all = false, cell = n - 1)
    {
        const el = this.noteEl; if(!el) return
        this.drawGlyph(el.querySelector('canvas'), all ? this.total : cell)
        el.classList.toggle('all', all)
        el.querySelector('small').textContent = `${n}/${this.total}`
        const b = el.querySelector('b'); b.textContent = ''
        el.classList.remove('on'); void el.offsetWidth; el.classList.add('on')
        clearInterval(this.typeT); clearTimeout(this.noteT)
        const s = String(text || ''); let i = 0
        this.typeT = setInterval(() => { b.textContent = s.slice(0, ++i); if(i >= s.length) clearInterval(this.typeT) }, 28)
        this.noteT = setTimeout(() => el.classList.remove('on'), (all ? 5200 : 2400) + s.length * 28)
    }

    // the reward card: the 24 glyphs you found, then Oscar's product
    reward()
    {
        const g = this.game, r = this.words.reward || {}
        const el = this.cardEl; if(!el || this.cardOpen) return
        if(!this.atlasImage) { setTimeout(() => this.reward(), 250); return }      // the glyphs are drawn from the atlas
        const ext = /^https?:/.test(r.href || '') ? ' target="_blank" rel="noopener"' : ''
        el.innerHTML = `<div aria-labelledby="tk-title"><div class="tk-row">${this.list.map(() => '<canvas width="48" height="48"></canvas>').join('')}</div>
          <small id="tk-title">${esc(r.eyebrow)}</small>${r.title ? `<h2>${esc(r.title)}</h2>` : ''}${r.org ? `<div class="tk-org"><i aria-hidden="true">${r.org.img ? `<img src="${esc(r.org.img)}" alt="">` : esc(r.org.logo)}</i><span><b>${esc(r.org.name)}</b><em>${esc(r.org.sub)}</em></span></div>` : ''}<p>${esc(r.text)}</p>${r.code ? `<span class="tk-code">${esc(r.code)}</span>` : ''}
          <div class="tk-act">${r.href ? `<a href="${esc(r.href)}"${ext}>${esc(r.cta)}</a>` : ''}<button type="button" data-close>${esc(r.close)} <kbd>E</kbd></button></div></div>`
        el.querySelectorAll('.tk-row canvas').forEach((c, i) => this.drawGlyph(c, i, this.list[i].found))
        el.hidden = false; void el.offsetWidth; el.classList.add('on')
        this.cardOpen = true
        g.modes && g.modes.lock(true)
        g.sound && (g.sound.pop(true), g.sound.whoosh())
        const a = el.querySelector('a, button'); a && a.focus({ preventScroll: true })
    }
    closeCard()
    {
        const g = this.game, el = this.cardEl; if(!this.cardOpen) return
        this.cardOpen = false
        el.classList.remove('on'); el.hidden = true
        g.modes && g.modes.lock(false)
        g.sound && g.sound.pop(false)
        g.canvasElement.focus && g.canvasElement.focus()
    }
    // Esc, E or Enter close the card (Modes' 'close' action, which fires while the controls are locked)
    wrapClose()
    {
        const m = this.game.modes; if(!m) return
        const orig = m.close.bind(m)
        m.close = () => { if(this.cardOpen) return this.closeCard(); orig() }
    }

    // ---------------------------------------------------------------- the last token
    // in place, or (drop) falling from DROP.height m in its beam; once down it has no beam
    showFinal(drop = false)
    {
        const f = this.final; if(f.on) return
        f.on = true; f.grow = 1; f.fall = drop && !f.found ? 0 : - 1; f.lift = drop ? DROP.height : 0
        this.finalGroup.visible = !f.found
        this.beamLevel.value = 0; this.beam.visible = false
        this.beam.position.set(f.x, f.y - LIFT - 0.6, f.z)
        this.setPools()
    }

    // the 24th: the notice and the achievement; the counter crackles to 0/1, then the last token drops somewhere
    allFound(quiet = false)
    {
        const g = this.game
        this.note(this.total, this.words.all, true)
        if(!quiet) g.achievements && g.achievements.unlock('tokens')
        this.crackling = true; this.hud(false)
        const swap = () => { this.crackling = false; this.hud(false) }
        g.hud.crackle ? g.hud.crackle(swap) : swap()
        this.dropIn = 1.1                                               // s of game time (update)
    }

    // debug: play the 24th again from a full count (nothing is saved)
    replay()
    {
        const f = this.final
        this.noSave = true
        this.list.forEach(t => { t.found = true })
        f.found = false; f.on = false; f.fall = - 1; f.spot = undefined; this.finalGroup.visible = false; this.arcs.visible = false
        this.endDrop && this.endDrop()
        this.dropIn = 0
        this.setPools()
        this.allFound(true)
    }

    // the drop: a random place away from you; on foot or in the truck the view cuts to it until it is down and the storm
    // is clearing (in the air it plays where it is); lightning and the storm come from Weather.squall
    drop()
    {
        const g = this.game, f = this.final, you = g.modes ? g.modes.activePosition().clone() : null
        this.placeFinal(undefined, you)
        this.save()
        const at = new THREE.Vector3(f.x, f.y, f.z), W = () => g.weather
        const start = () =>
        {
            f.on = false; this.showFinal(true)
            W() && W().squall && W().squall(at, SQUALL)
            g.sound && g.sound.play('rise', { volume: 0.3, rate: 0.8 })
        }
        const cut = you && (g.mode === 'foot' || g.mode === 'drive') && !g.modes.locked && !g.cameraOverride && !(g.room && g.room.state && g.room.state !== 'off')
        if(!cut) { start(); return }
        // the camera on your side of it, 24 m out and high over the trees, high enough to see it over the ground between
        const H = (x, z) => g.stage.height(x, z), d = new THREE.Vector3(you.x - at.x, 0, you.z - at.z)
        if(d.lengthSq() < 1) d.set(1, 0, 1)
        d.normalize()
        const cam = at.clone().addScaledVector(d, 24)
        cam.y = Math.max(at.y + 17, H(cam.x, cam.z) + 12)
        for(let i = 1; i < 10; i++) { const q = at.clone().lerp(cam, i / 10), need = H(q.x, q.z) + 2.5 - (at.y + 1); if(need > 0) cam.y = Math.max(cam.y, at.y + 1 + need * 10 / i) }
        const look = new THREE.Vector3()
        const view = c => { c.position.copy(cam); c.lookAt(look.set(at.x, at.y + 1 + f.lift * 0.85, at.z)) }
        g.hud.wipe(() =>
        {
            g.modes.lock(true)
            if(g.mode === 'drive' && g.physicalVehicle) { const b = g.physicalVehicle.chassis.physical.body; b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true) }
            g.cameraOverride = view
            if(W()) W().focus = at
            start()
            this.endDrop = () =>
            {
                this.viewLeft = 0; this.endDrop = null
                if(g.cameraOverride === view) g.cameraOverride = null
                if(W() && W().focus === at) W().focus = null
                g.modes.lock(false)
            }
            this.viewLeft = DROP.view                                    // s of game time (update)
        })
    }

    // it lands: a ring and a burst, a thud, and the beam starts to fade
    land()
    {
        const g = this.game, f = this.final, at = new THREE.Vector3(f.x, f.y, f.z)
        f.fall = - 1; f.lift = 0
        g.juice.ring(at, 24, '#cfe0ff', 7)
        g.juice.sparkle(at, 30, '#a9c4ff')
        if(!reduced()) g.juice.shake && g.juice.shake(0.3)
        g.sound && (g.sound.play('clunk', { volume: 0.4, rate: 0.7 }), g.sound.play('ping', { volume: 0.35, delay: 0.1 }))
        this.setPools()
    }

    // debug: stand a few metres from the last token
    goFinal()
    {
        const g = this.game, f = this.final
        if(!f.on) { this.list.forEach(t => { t.found = true }); this.noSave = true; this.hud(false); this.setPools(); this.showFinal(false) }
        if(g.mode === 'drive') g.modes.leave('drive', true)
        if(g.mode !== 'foot') return
        const spot = new THREE.Vector3(f.x + 5, g.stage.height(f.x + 5, f.z + 5) + 1.2, f.z + 5)
        g.walker.moveTo ? g.walker.moveTo(spot, Math.PI * 0.75) : g.walker.teleport(spot)
        const p = g.view.focusPoint; p.trackedPosition.copy(spot); p.smoothedPosition.copy(spot)
    }

    // ---------------------------------------------------------------- picking up
    take(t)
    {
        const g = this.game, last = t === this.final
        t.found = true; t.anim = 0
        const at = new THREE.Vector3(t.x, t.y, t.z)
        g.juice.sparkle(at, last ? 40 : 18, last ? '#a9c4ff' : '#ffd34d')
        g.juice.ring(at, last ? 24 : 14, last ? '#cfe0ff' : '#ffe08a', last ? 7 : 5)
        g.juice.shake && g.juice.shake(last ? 0.35 : 0.08)
        g.walker && g.walker.screen && g.walker.screen.set('happy', 1.2)
        if(last)
        {
            g.juice.confetti(at, 90)
            g.sound && (g.sound.play('found', { volume: 0.5, rate: 0.8 }), g.sound.play('achieve', { volume: 0.5, delay: 0.15 }))
            this.save(); this.hud(true); this.setPools()
            g.achievements && g.achievements.unlock('final')
            setTimeout(() => this.reward(), 1100)
            return
        }
        const n = this.got()
        this.crackling = n === this.total                       // 24/24 shows until the crackle (allFound)
        g.sound && (g.sound.play('found', { volume: 0.4, rate: Math.pow(2, (n - 1) / 30) }), g.sound.play('coin', { volume: 0.18, rate: Math.pow(2, (n - 1) / 24) }))
        this.save(); this.hud(true); this.setPools()
        const lines = this.words.lines || []
        if(n < this.total) { this.note(n, lines[Math.min(n, lines.length) - 1], false, t.i); return }
        this.allFound()
    }

    update()
    {
        const g = this.game, dt = g.ticker.delta, T = g.ticker.elapsed
        this.uTime.value = T
        // the drop's timeline runs on game time, so a tab in the background keeps it in step with the world
        if(this.dropIn > 0 && (this.dropIn -= dt) <= 0) this.drop()
        if(this.viewLeft > 0 && (this.viewLeft -= dt) <= 0) g.hud.wipe(() => this.endDrop && this.endDrop())
        if(!g.modes) return
        const p = g.modes.activePosition(), mode = g.mode
        const R = RADIUS[mode] || 2, seg = new THREE.Line3(this.last || p.clone(), p.clone()), on = new THREE.Vector3()
        const inRoom = g.room && g.room.state && g.room.state !== 'off'
        const hit = t =>
        {
            if(t.found || inRoom) return false
            const c = new THREE.Vector3(t.x, t.y, t.z)
            if(mode === 'fly') { seg.closestPointToPoint(c, true, on); return on.distanceTo(c) < R }
            return Math.hypot(p.x - t.x, p.z - t.z) < R * (t === this.final ? 1.5 : 1) && Math.abs(p.y + 0.6 - t.y) < 2.8
        }
        for(const t of this.list) if(hit(t)) this.take(t)
        if(this.final.on && this.final.fall < 0 && hit(this.final)) this.take(this.final)
        this.last = (this.last || new THREE.Vector3()).copy(p)

        // the 24 bob and turn; a found one jumps, swells and is gone
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), pos = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0)
        const pose = (t, size) =>
        {
            let y = t.y + (t.lift || 0) + Math.sin(T * 1.8 + t.phase) * 0.14, spin = T * 1.1 + t.phase, k = size
            if(t.anim >= 0)
            {
                t.anim += dt
                const a = t.anim / 0.55
                if(a >= 1) { t.anim = - 1; return null }
                y += Math.sin(Math.min(1, a * 1.6) * Math.PI / 2) * 1.5
                spin += t.anim * t.anim * 40
                k = size * (a < 0.22 ? 1 + a * 2.4 : 1.53 * Math.pow(1 - (a - 0.22) / 0.78, 2))
            }
            else if(t.found) return null
            q.setFromAxisAngle(UP, spin).multiply(CORNER)
            return m.compose(pos.set(t.x, y, t.z), q, s.setScalar(k))
        }
        this.list.forEach((t, i) => { const mm = pose(t, SIZE); this.frame.setMatrixAt(i, mm || zero); this.glyphs.setMatrixAt(i, mm || zero) })
        this.frame.instanceMatrix.needsUpdate = true; this.glyphs.instanceMatrix.needsUpdate = true

        // the last one: falls in its beam (drop), lands, the beam fades; then arcs flicker round it, and it glints now and then
        const f = this.final
        if(f.on)
        {
            if(f.fall >= 0)
            {
                f.fall += dt
                const k = Math.min(1, f.fall / DROP.fall)
                f.lift = DROP.height * (1 - k * k)
                this.beamLevel.value = 0.42 * Math.min(1, f.fall / 0.3)
                if(k >= 1) this.land()
            }
            else if(this.beamLevel.value > 0) this.beamLevel.value = Math.max(0, this.beamLevel.value - dt * 0.42 / DROP.fade)
            const mm = pose(f, FINAL_SIZE)
            if(mm) { this.finalGroup.visible = true; mm.decompose(this.finalGroup.position, this.finalGroup.quaternion, this.finalGroup.scale) }
            else { this.finalGroup.visible = false }
            this.beam.visible = this.beamLevel.value > 0.001
            const cam = g.view.camera.position, arcs = !f.found && this.finalGroup.visible && cam.distanceTo(this.finalGroup.position) < 150
            this.arcs.visible = arcs
            if(arcs)
            {
                this.arcs.position.copy(this.finalGroup.position)
                this.arcs.scale.setScalar(f.fall >= 0 ? 1.8 : 1)
                if((this.arcT -= dt) <= 0) { this.arcT = f.fall >= 0 ? 0.06 : 0.08 + Math.random() * 0.1; this.rollArcs() }
            }
            if(!f.found && (this.sparkT -= dt) < 0 && p.distanceTo(this.finalGroup.position) < 80) { this.sparkT = 0.35; g.juice.sparkle(this.finalGroup.position.clone(), 1, '#cfe0ff') }
        }
    }
}
