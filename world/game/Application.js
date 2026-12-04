/* Application.js — the easter egg for staying too long (owner, 1 Dec: the clip that cuts to black and white and a job
   application). After 30 minutes of active play (Oscar, 2026-12-04; was 6) (input in the last 45 s, the tab in view), once per visit (Oscar, 2026-12-03): the frame
   freezes, the screen goes black and white, the sound stops, and a plain paper application form comes up. Submit
   stamps it and gives the colour back; Return (or Esc) closes it. Showing it unlocks the 'hired' achievement.
   Words: site.js → world.application. Preview: world/?debug=1&apply=1 (opens 3 s into play, every time). */
import { Game } from '../engine/Game.js'

const KEY = 'world-application'           // set once it has been shown: not again until the tab is closed (sessionStorage)
const AFTER = 30 * 60                     // s of active play
const IDLE = 45000                         // ms without input before the clock stops
const CSS = `
.apply{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;padding:16px;-webkit-backdrop-filter:grayscale(1) contrast(1.08);backdrop-filter:grayscale(1) contrast(1.08);overflow:auto}
.apply[hidden]{display:none}
.apply-form{position:relative;width:min(540px,100%);margin:auto;padding:26px 28px 22px;background:#f6f4ee;color:#111;font:400 13px/1.3 Arial,'Helvetica Neue',Helvetica,sans-serif;box-shadow:0 1px 0 #ccc,0 18px 40px -12px rgba(0,0,0,.55);transform:translateY(40px);opacity:0;transition:transform .35s cubic-bezier(.2,.8,.2,1),opacity .2s}
.apply.in .apply-form{transform:none;opacity:1}
.apply-no{display:flex;justify-content:space-between;font-size:10px;letter-spacing:.04em;text-transform:uppercase;color:#444}
.apply-form h2{margin:10px 0 2px;font:700 19px/1.15 Arial,Helvetica,sans-serif;letter-spacing:.01em;text-transform:uppercase}
.apply-place{margin:0 0 16px;padding-bottom:10px;border-bottom:2px solid #111;font-size:13px}
.apply-grid{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid #111;border-left:1px solid #111}
.apply-cell{display:flex;flex-direction:column;gap:3px;padding:5px 8px 6px;border-right:1px solid #111;border-bottom:1px solid #111;min-width:0}
.apply-cell.wide{grid-column:1/-1}
.apply-cell span{font-size:9.5px;letter-spacing:.05em;text-transform:uppercase;color:#333}
.apply-cell input,.apply-cell textarea{width:100%;border:0;padding:2px 0;background:transparent;color:#1a2a6e;font:400 16px/24px 'Courier New',Courier,monospace;outline:none;resize:none}
.apply-cell textarea{height:72px;background:repeating-linear-gradient(transparent 0 23px,#bbb 23px 24px)}
.apply-cell input.sig{font:400 24px/30px 'Segoe Script','Brush Script MT','Snell Roundhand',cursive}
.apply-cell:focus-within{background:#fffdf5}
.apply-row{display:flex;flex-wrap:wrap;gap:10px;justify-content:flex-end;margin-top:18px}
.apply-row button{padding:9px 14px;border:1px solid #111;background:#f6f4ee;color:#111;font:700 12px/1 Arial,Helvetica,sans-serif;letter-spacing:.04em;text-transform:uppercase;cursor:pointer}
.apply-row button.go{background:#111;color:#f6f4ee}
.apply-row button:focus-visible{outline:2px solid #1a2a6e;outline-offset:2px}
.apply-stamp{position:absolute;left:50%;top:46%;padding:10px 22px 12px;border:5px double #c8102e;color:#c8102e;text-align:center;font:900 46px/1 Impact,'Arial Black',Arial,sans-serif;letter-spacing:.06em;text-transform:uppercase;transform:translate(-50%,-50%) rotate(-9deg) scale(1.7);opacity:0;pointer-events:none;mix-blend-mode:multiply}
.apply-stamp small{display:block;margin-top:6px;font:700 15px/1 Arial,Helvetica,sans-serif;letter-spacing:.08em}
.apply.done .apply-stamp{opacity:.9;transform:translate(-50%,-50%) rotate(-9deg) scale(1);transition:transform .14s cubic-bezier(.3,1.6,.5,1),opacity .08s}
@media (max-width:480px){.apply-form{padding:20px 16px 16px}.apply-grid{grid-template-columns:1fr}.apply-stamp{font-size:36px}}
`

export class Application
{
    constructor()
    {
        this.game = Game.getInstance()
        this.words = (this.game.site.world || {}).application
        if(!this.words) return
        this.preview = /[?&]debug=1/.test(location.search) && /[?&]apply=1/.test(location.search)
        let seen = false
        try { seen = sessionStorage.getItem(KEY) === '1'; localStorage.removeItem(KEY) } catch(e) {}
        if(seen && !this.preview) return
        this.active = 0
        this.lastInput = - 1e9
        const mark = () => { this.lastInput = performance.now() }
        for(const type of [ 'keydown', 'pointerdown', 'wheel', 'touchstart' ]) addEventListener(type, mark, { passive: true, capture: true })
        this.tickFn = () => this.update()
        this.game.ticker.events.on('tick', this.tickFn, 11)
    }

    update()
    {
        if(this.shown) return
        // wall-clock time between frames, at most 1 s (a hidden tab gets no frames, so its gap never counts)
        const now = performance.now(), dt = Math.min(1, (now - (this.prev || now)) / 1000)
        this.prev = now
        if(this.preview) { this.active += dt; if(this.active > 3 && this.free()) this.show(); return }
        if(document.visibilityState !== 'visible' || now - this.lastInput > IDLE) return
        this.active += dt
        if(this.active >= AFTER && this.free()) this.show()
    }

    // not over a page, the desk's screen or the map
    free()
    {
        const g = this.game
        return !(g.portal && g.portal.paused) && !(g.desk && g.desk.active) && !(g.map && g.map.open) && !document.documentElement.classList.contains('portal')
    }

    build()
    {
        const w = this.words, f = w.fields || {}
        const style = document.createElement('style'); style.textContent = CSS; document.head.append(style)
        const root = document.createElement('div'); root.className = 'apply'; root.hidden = true
        root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', w.title)
        const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
        root.innerHTML = `<form class="apply-form" novalidate>
            <div class="apply-no"><span>${esc(w.form)}</span><span>${esc(w.rev)}</span></div>
            <h2>${esc(w.title)}</h2>
            <p class="apply-place">${esc(w.place)}</p>
            <div class="apply-grid">
              <label class="apply-cell wide"><span>${esc(f.name)}</span><input name="name" autocomplete="off" spellcheck="false"></label>
              <label class="apply-cell"><span>${esc(f.years)}</span><input name="years" inputmode="decimal" autocomplete="off"></label>
              <label class="apply-cell"><span>${esc(f.date)}</span><input name="date" autocomplete="off"></label>
              <label class="apply-cell wide"><span>${esc(f.reason)}</span><textarea name="reason" rows="3"></textarea></label>
              <label class="apply-cell wide"><span>${esc(f.signature)}</span><input name="signature" class="sig" autocomplete="off" spellcheck="false"></label>
            </div>
            <div class="apply-row"><button type="button" class="back">${esc(w.back)}</button><button type="submit" class="go">${esc(w.submit)}</button></div>
            <div class="apply-stamp" aria-live="polite">${esc(w.stamp)}<small>${esc(w.note)}</small></div>
          </form>`
        document.body.append(root)
        this.root = root
        this.form = root.querySelector('form')
        this.form.addEventListener('submit', e => { e.preventDefault(); this.submit() })
        root.querySelector('.back').addEventListener('click', () => this.close())
        // the island's keys (WASD, M, E, Esc...) never see typing in the form; Esc anywhere is Return
        this.form.addEventListener('keydown', e => { if(e.key === 'Escape') { e.preventDefault(); this.close() } e.stopPropagation() })
        this.guard = e =>
        {
            if(this.root.contains(e.target)) return
            if(e.key === 'Escape') this.close()
            e.stopImmediatePropagation()
        }
        root.addEventListener('wheel', e => e.stopPropagation(), { passive: true })
    }

    show()
    {
        if(this.shown) return
        this.shown = true
        try { sessionStorage.setItem(KEY, '1') } catch(e) {}
        if(!this.root) this.build()
        const g = this.game
        // the cut: the frame holds, the sound stops, the colour goes
        this.pause(true)
        const years = this.active / (365.25 * 24 * 3600)
        const field = n => this.form.elements.namedItem(n)
        field('years').value = years.toFixed(6)
        field('date').value = new Date().toLocaleDateString(undefined, { year: 'numeric', month: '2-digit', day: '2-digit' })
        this.root.hidden = false
        this.root.classList.remove('done')
        void this.root.offsetWidth
        this.root.classList.add('in')
        addEventListener('keydown', this.guard, true)
        setTimeout(() => this.root.hidden || field('name').focus({ preventScroll: true }), 380)
        g.achievements && g.achievements.unlock('hired')
    }

    submit()
    {
        if(this.root.classList.contains('done')) return
        this.root.classList.add('done')
        for(const el of this.form.elements) el.disabled = true
        clearTimeout(this.timer)
        this.timer = setTimeout(() => this.close(), 2400)
    }

    close()
    {
        if(!this.root || this.root.hidden) return
        clearTimeout(this.timer)
        removeEventListener('keydown', this.guard, true)
        if(document.activeElement && this.root.contains(document.activeElement)) document.activeElement.blur()
        this.root.classList.remove('in')
        this.root.hidden = true
        this.pause(false)
        if(!this.preview) this.game.ticker.events.off('tick', this.tickFn)
        for(const el of this.form.elements) el.disabled = false
    }

    // the world stops: the ticker skips its frames (the canvas keeps the last one) and the sound is suspended
    pause(on)
    {
        const g = this.game, t = g.ticker, snd = g.sound
        if(on && !this.held)
        {
            const own = Object.prototype.hasOwnProperty.call(t, 'update'), update = t.update
            this.held = () => { if(own) t.update = update; else delete t.update }
            t.update = function(elapsed) { this.elapsed = elapsed / 1000 }
            this.soundWas = !!(snd && snd.ctx && snd.ctx.state === 'running')
            if(this.soundWas) snd.ctx.suspend().catch(() => {})
        }
        if(!on && this.held)
        {
            this.held(); this.held = null
            if(this.soundWas && snd && snd.ctx) snd.ctx.resume().catch(() => {})
            this.soundWas = false
        }
    }
}
