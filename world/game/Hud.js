/* Hud.js — the 2D layer over the world, in husam.world's UI (measured: .claude/shots/husam/SPEC.md §4, his index.html
   CSS lines 20-470): one "slab" material, flat cream with a 2.5 px ink edge and a hard ink drop, Bungee for labels and
   Barlow for sentences (self-hosted in world/fonts/). Tabs pinned to the screen's edges slide in once the island is up:
   Back and the token count on the left; Menu, Map (yellow) and the jet's and the truck's call buttons (JetTaxi.js, TruckCall.js) on the right. Menu (O)
   holds the controls, the achievements and sound. The next stop rides the screen's edge as his ink pill with a diamond
   and the stop's name, an arrow turning round it; it points to the jet only at the very start, then to the next stop
   along the road you have not been to (Stops.js). Also: the E prompt (only for what has no interactive point), résumé
   panels, toasts, the achievement card, speech bubbles, the flight readout and the sky fade for respawns.
   Words come from site.js → world (nav, help); the panel shows a section's items the way the résumé page does. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
const typing = e => { const t = e.target && e.target.tagName; return t === 'INPUT' || t === 'TEXTAREA' || (e.target && e.target.isContentEditable) }

// his tab icons (index.html lines 775-777), the token cube, and the sheet's close cross
const ICON = {
    back: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4l-6 6 6 6"/></svg>',
    menu: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M0 4h20M0 10h20M0 16h20"/></svg>',
    map: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 21.5s-6.5-6.2-6.5-11.3a6.5 6.5 0 0 1 13 0c0 5.1-6.5 11.3-6.5 11.3z"/><circle cx="12" cy="10.2" r="2.4"/><path d="M4 21.5h16"/></svg>',
    token: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5 17.8 6v8L10 18.5 2.2 14V6z" fill="currentColor" opacity=".3"/><path d="M10 1.5 17.8 6 10 10.5 2.2 6z" fill="currentColor"/><path d="M10 1.5 17.8 6v8L10 18.5 2.2 14V6zM10 10.5v8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>',
    sound: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z"/><path class="w" d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
    x: '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M2 2l14 14M16 2L2 16"/></svg>',
}

// the pointer (his updatePointer, line 4118): screen margins, the pill's half height, the ease
const GD = { top: 70, topNarrow: 76, bottom: 96, bottomTouch: 150, side: 16, half: 20, ease: 6, show: 6 }
const START_R = 30                  // m from where you began: past this the jet is no longer the pointer's target
const P = new THREE.Vector3()       // scratch

export class Hud
{
    constructor()
    {
        this.game = Game.getInstance()
        const S = this.game.site, W = S.world || {}, nav = W.nav || {}
        this.coarse = matchMedia('(pointer: coarse)').matches
        this.nav = nav
        this.el = document.getElementById('hud')
        this.el.classList.toggle('coarse', this.coarse)
        this.el.innerHTML = `
          <div class="h-tabs h-tabs-l" id="h-left">
            <a class="h-tab h-back" href="../index.html" title="${esc(nav.backTitle)}">${ICON.back}<span class="h-w">${esc(nav.back)}</span></a>
            <button type="button" class="h-tab h-tokens" id="h-tokens" hidden title="${esc((W.tokens || {}).title)}"></button>
          </div>
          <nav class="h-tabs h-tabs-r" id="h-right" aria-label="${esc(nav.world)}">
            <button type="button" class="h-tab" id="h-menu" aria-expanded="false" aria-controls="h-sheet" title="${esc(nav.menuTitle)}">${ICON.menu}<span class="h-w">${esc(nav.menu)}</span><kbd class="h-w" aria-hidden="true">O</kbd></button>
            <button type="button" class="h-tab h-mapbtn" id="h-map" title="${esc(nav.mapTitle)}">${ICON.map}<span class="h-w">${esc(nav.map)}</span><kbd class="h-w" aria-hidden="true">M</kbd></button>
          </nav>
          <section class="h-sheet" id="h-sheet" role="dialog" aria-modal="false" aria-labelledby="h-sheet-h">
            <div class="hs-head">
              <h2 class="hs-h" id="h-sheet-h">${esc(nav.menu)}</h2>
              <button type="button" class="hs-sound" id="h-sound" aria-pressed="true" title="${esc(nav.soundTitle)}">${ICON.sound}<span>${esc(nav.sound)}</span><b></b></button>
              <button type="button" class="hs-x" data-sheet-close aria-label="${esc(nav.close)}">${ICON.x}</button>
              <div class="hs-tabs" role="tablist">
                <button type="button" role="tab" class="hs-tab" data-page="guide" aria-selected="true">${esc((W.guide || {}).tab)}</button>
                <button type="button" role="tab" class="hs-tab" data-page="keys" aria-selected="false">${esc(nav.controls)}</button>
                <button type="button" role="tab" class="hs-tab" data-page="ach" aria-selected="false">${esc(nav.achievements)} <span id="h-achn"></span></button>
              </div>
            </div>
            <div class="hs-body">
              <div class="h-help h-guidebox" id="h-guidebox" data-page="guide" hidden>${this.guideHtml(W.guide || {})}</div>
              <div class="h-help" id="h-helpbox" data-page="keys" hidden>${this.helpHtml(W.help || {})}</div>
              <div class="h-achbox" id="h-achbox" data-page="ach" hidden></div>
            </div>
          </section>
          <div class="h-award" id="h-award" role="status" aria-live="polite"><span class="ha-badge" aria-hidden="true">★</span><span><small class="ha-k">${esc(nav.achievement)}</small><b class="ha-t"></b><span class="ha-d"></span></span></div>
          <div class="h-bubble" id="h-bubble" aria-live="polite"><span id="h-btext"></span></div>
          <div class="h-bubble h-me" id="h-mbubble" aria-live="polite"><span id="h-mbtext"></span></div>
          <button type="button" class="h-guide" id="h-guide"><span class="gd-ar" aria-hidden="true"></span><span class="gd-dia" aria-hidden="true"></span><span class="gd-w"></span></button>
          <button type="button" class="h-prompt" id="h-prompt" hidden></button>
          <div class="h-flight" id="h-flight" hidden></div>
          <div class="h-race" id="h-race" hidden></div>
          <div class="h-toast" id="h-toast" role="status" aria-live="polite"></div>
          <div class="h-panel" id="h-panel" hidden role="dialog" aria-modal="true" aria-labelledby="h-ptitle"></div>
          <button type="button" class="h-btn h-deskback" id="h-deskback" hidden>${esc(nav.deskBack)} <kbd>E</kbd></button>
          <div class="h-links" id="h-links" hidden></div>
          <div class="h-wipe" id="h-wipe"></div>`
        this.$ = id => document.getElementById(id)
        this.sheetPage = 'guide'

        // a monitor, a room screen or a panel is the page: the tabs step aside; so do they while the map is open
        this.game.ticker.events.on('tick', () =>
        {
            const g = this.game, on = (g.desk && g.desk.state !== 'idle') || !this.$('h-panel').hidden
            if(on !== this.covered) { this.covered = on; this.el.classList.toggle('covered', on); if(on) this.sheet(false) }
            const map = !!(g.map && g.map.open)
            if(map !== this.mapOpen) { this.mapOpen = map; this.el.classList.toggle('map-open', map); if(map) this.sheet(false) }
            this.guide()
        }, 11)
        this.$('h-menu').addEventListener('click', () => this.sheet(!this.sheetOpen))
        this.$('h-sheet').addEventListener('click', e =>
        {
            if(e.target.closest('[data-sheet-close]')) return this.sheet(false)
            const tab = e.target.closest('.hs-tab'); if(tab) this.page(tab.dataset.page)
        })
        this.$('h-map').addEventListener('click', () => this.game.map && (this.game.map.open ? this.game.map.close() : this.game.map.show()))
        this.$('h-sound').addEventListener('click', () => { this.game.sound.start(); this.game.sound.toggle() })
        this.sound(this.game.sound ? this.game.sound.muted : false)
        this.el.querySelector('.h-back').addEventListener('click', e => { if(this.game.modes && this.game.modes.out()) e.preventDefault() })
        this.$('h-prompt').addEventListener('click', () => this.game.modes.interact())
        this.$('h-deskback').addEventListener('click', () => this.game.desk.leave())
        this.$('h-guide').addEventListener('click', () => { const t = this.gd.target; if(t && t.go) { this.gd.on = false; this.$('h-guide').classList.remove('show'); t.go() } })
        this.$('h-panel').addEventListener('click', e => { if(e.target.closest('[data-close]') || e.target.id === 'h-panel') this.closePanel() })
        addEventListener('keydown', e =>
        {
            if(typing(e)) return
            if(e.code === 'KeyO' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && !this.covered && !this.mapOpen && !this.el.classList.contains('in-room')) this.sheet(!this.sheetOpen)
            if(e.code === 'Escape' && this.sheetOpen) this.sheet(false)
            // not the E that just opened it (Modes.interact runs first, on the same keydown)
            if((e.key === 'Escape' || e.code === 'KeyE') && !this.$('h-panel').hidden && performance.now() - this.panelAt > 250) this.closePanel()
        })
        this.gd = { on: false, x: - 1, y: - 1, w: 0, key: null, target: null, ct: 0, cols: [], colsAt: 0 }
    }

    // the guide page: each place and what a visitor finds or does there (site.js → world.guide)
    guideHtml(G)
    {
        return (G.groups || []).map(gr => `<h3 class="hs-t">${esc(gr.title)}</h3><ul class="hs-keys hs-guide">${(gr.rows || []).map(([ k, t ]) => `<li><b>${esc(k)}</b><span>${esc(t)}</span></li>`).join('')}</ul>`).join('')
    }

    // the controls page: his key list, one row per key (site.js → world.help)
    helpHtml(H)
    {
        const rows = list => `<ul class="hs-keys">${(list || []).map(([ k, t ]) => `<li><span>${String(k).split(' / ').map(x => `<kbd>${esc(x)}</kbd>`).join(' ')}</span><span>${esc(t)}</span></li>`).join('')}</ul>`
        if(this.coarse) return rows(H.touch)
        return (H.groups || []).map(gr => `<h3 class="hs-t">${esc(gr.title)}</h3>${rows(gr.keys)}`).join('')
    }

    // the tabs slide in from the screen's edges once the island is revealed (Modes.js calls this)
    ready()
    {
        this.el.classList.add('live')
        this.readyAt = performance.now()
    }

    // the menu sheet (his .setp): Guide, Controls, Achievements and Weather; the pages are [hidden] while it is shut (Minimap.js reads that)
    sheet(on)
    {
        on = !!on
        if(on === !!this.sheetOpen) return
        this.sheetOpen = on
        this.el.classList.toggle('sheet-open', on)
        this.$('h-menu').setAttribute('aria-expanded', on)
        this.page(this.sheetPage)
        this.game.sound && this.game.sound.pop && this.game.sound.pop(on)
        if(on) { const t = this.$('h-sheet').querySelector('.hs-tab[aria-selected="true"]'); t && t.focus({ preventScroll: true }) }
        else this.game.canvasElement && this.game.canvasElement.focus && this.game.canvasElement.focus()
    }

    page(id)
    {
        this.sheetPage = id
        for(const t of this.el.querySelectorAll('.hs-tab')) t.setAttribute('aria-selected', t.dataset.page === id)
        for(const p of this.el.querySelectorAll('.hs-body > [data-page]')) p.hidden = !this.sheetOpen || p.dataset.page !== id
    }

    // the old ? button's job is the sheet's Controls page now
    help(on) { if(on) this.page('keys'); this.sheet(on) }

    prompt(text)
    {
        const p = this.$('h-prompt')
        if(text && this.game.points && this.game.points.covers()) text = null     // its interactive point shows the label and the key
        if(!text) { p.hidden = true; this.promptText = null; return }
        if(text === this.promptText && !p.hidden) return
        this.promptText = text
        p.innerHTML = `<kbd>E</kbd><span>${esc(text)}</span>`; p.hidden = false
        p.classList.remove('pop'); void p.offsetWidth; p.classList.add('pop')
        this.game.sound && this.game.sound.tick()
    }

    sound(muted)
    {
        const b = this.$('h-sound'); if(!b) return
        b.setAttribute('aria-pressed', !muted); b.classList.toggle('off', muted)
        b.querySelector('b').textContent = muted ? this.nav.off || '' : this.nav.on || ''
    }

    // a speech bubble over a person, typed out a letter at a time with their voice
    say(text, color, voice = 1)
    {
        const b = this.$('h-bubble'), t = this.$('h-btext')
        clearInterval(this.typeT)
        if(!text) { b.classList.remove('on'); return }
        b.style.setProperty('--c', color || 'var(--yellow)')
        t.textContent = ''; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on')
        this.game.sound && this.game.sound.pop(true)
        let i = 0
        this.typeT = setInterval(() =>
        {
            i++; t.textContent = text.slice(0, i)
            const ch = text[i - 1]
            if(ch && /[a-z0-9]/i.test(ch) && i % 2) this.game.sound && this.game.sound.blip(voice, ch)
            if(i >= text.length) clearInterval(this.typeT)
        }, 26)
    }

    // the robot's own bubble (Walker.react): typed the same way, gone again after a moment
    me(text, color, voice = 0.72)
    {
        const b = this.$('h-mbubble'), t = this.$('h-mbtext')
        clearInterval(this.meT); clearTimeout(this.meHide)
        b.style.setProperty('--c', color || 'var(--yellow)')
        t.textContent = ''; b.classList.remove('on'); void b.offsetWidth; b.classList.add('on')
        let i = 0
        this.meT = setInterval(() =>
        {
            i++; t.textContent = text.slice(0, i)
            const ch = text[i - 1]
            if(ch && /[a-z0-9]/i.test(ch) && i % 2) this.game.sound && this.game.sound.blip(voice, ch)
            if(i >= text.length) clearInterval(this.meT)
        }, 30)
        this.meHide = setTimeout(() => b.classList.remove('on'), 1900 + text.length * 30)
    }

    meOn() { return this.$('h-mbubble').classList.contains('on') }
    bubbleBusy() { return this.$('h-bubble').classList.contains('on') }
    meAt(x, y) { this.bubbleAt(x, y, 'h-mbubble') }

    bubbleAt(x, y, id = 'h-bubble')
    {
        const b = this.$(id)
        if(x === null || x < - 0.1 || x > 1.1) { b.style.visibility = 'hidden'; return }
        b.style.visibility = ''
        const W = innerWidth, half = b.offsetWidth / 2 + 10, px = Math.min(W - half, Math.max(half, x * W))   // keep it on screen
        b.style.left = px.toFixed(1) + 'px'; b.style.top = (Math.max(0.12, y) * 100).toFixed(2) + '%'
    }

    // his toast: a cream slab dropping in at the top centre (yellow for a good one), leaving wound up and shrunk
    toast(text, gold)
    {
        const t = this.$('h-toast')
        if(!text) return
        clearTimeout(this.toastT); clearTimeout(this.toastOut)
        t.textContent = text; t.classList.toggle('gold', !!gold); t.classList.remove('leaving'); t.classList.add('on')
        this.toastT = setTimeout(() => { t.classList.add('leaving'); this.toastOut = setTimeout(() => t.classList.remove('on', 'leaving'), 450) }, 3600)
    }

    // the tokens found (Tokens.js): the cube and n/24 on a left tab, shown from the first one; 0/1 with a glowing blue
    // cube (hunt) while the last one is out there; blue once the last is found
    tokens(got, total, done, pop, hunt = false)
    {
        const c = this.$('h-tokens'); c.hidden = got === 0 && !done && !hunt
        c.innerHTML = `${ICON.token}<span>${got}/${total}</span>`
        c.classList.toggle('done', !!done)
        c.classList.toggle('hunt', !!hunt)
        if(pop) { c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop') }
    }

    // the 24th (Tokens.allFound): the count crackles like a lightning strike, a jitter and a flash (world.css .crackle;
    // reduced motion keeps the flash), with the zap; `then` redraws it (as 0/1) halfway through
    crackle(then)
    {
        const c = this.$('h-tokens')
        clearTimeout(this.crackT); clearTimeout(this.crackOff)
        if(!c) { then && then(); return }
        c.classList.remove('crackle', 'pop'); void c.offsetWidth; c.classList.add('crackle')
        this.game.sound && this.game.sound.zap && this.game.sound.zap()
        this.crackT = setTimeout(() => then && then(), 480)
        this.crackOff = setTimeout(() => c.classList.remove('crackle'), 1000)
    }

    panel(section, color, back)
    {
        const p = this.$('h-panel'), ext = h => /^https?:/.test(h) ? ' target="_blank" rel="noopener"' : '', N = this.nav
        const items = (section.items || []).map(it => it.sub ? `<li class="sub">${esc(it.sub)}</li>`
            : `<li><span class="when">${esc(it.when || '')}</span><p>${it.href && !/^\?/.test(it.href) ? `<a href="${esc(it.href)}"${ext(it.href)}><b>${esc(it.lead)}</b></a>` : `<b>${esc(it.lead || '')}</b>`} ${md(it.text || '')}</p></li>`).join('')
        p.innerHTML = `<div class="h-card" style="--c:${color}"><header><h2 id="h-ptitle">${esc(section.title)}</h2><button type="button" class="h-x" data-close aria-label="${esc(N.close)}">${ICON.x}</button></header>
          <ul${section.plain ? ' class="plain"' : ''}>${items}</ul><footer>${section.id ? `<a href="../index.html#${esc(section.id)}">${esc(N.onPage)}</a>` : '<span></span>'}<button type="button" class="h-btn" data-close>${esc(back || N.panelBack)} <kbd>E</kbd></button></footer></div>`
        p.hidden = false
        this.panelAt = performance.now()
        p.classList.remove('in'); void p.offsetWidth; p.classList.add('in')
        this.game.sound && (this.game.sound.pop(true), this.game.sound.whoosh())
        this.say(null)
        this.game.modes.lock(true)
        const x = p.querySelector('.h-x'); if(x) x.focus({ preventScroll: true })
    }

    closePanel()
    {
        const p = this.$('h-panel'); if(p.hidden) return
        p.hidden = true
        const room = this.game.room
        if(room && room.state !== 'off') room.panelClosed(); else this.game.modes.lock(false)
        this.game.sound && this.game.sound.pop(false)
        const st = this.game.stations; if(st && st.talker) { st.talker.line++; st.talker = null }     // greet again with the next line
        this.game.canvasElement.focus && this.game.canvasElement.focus()
    }

    flight(s, agl)
    {
        const f = this.$('h-flight'); f.hidden = this.game.mode !== 'fly'
        f.innerHTML = `<span><b>${Math.round(s.v * 1.944 * 2)}</b> kt</span><span><b>${Math.max(0, Math.round(agl * 3.28 * 2))}</b> ft</span><span>thr <b>${Math.round(s.thr * 100)}</b>%</span>`
    }

    // the achievements: the count on the sheet's tab, his sticker cards on its page, and his award card when one unlocks
    achievements(list, unlocked)
    {
        const n = list.filter(a => a.done).length
        this.$('h-achn').textContent = `${n}/${list.length}`
        this.$('h-achbox').innerHTML = `<ul class="hs-stk">${list.map((a, i) => `<li class="${a.done ? 'got' : ''}" style="--r:${a.done ? ((i * 37) % 7 - 3) * 0.6 : 0}deg"><b>${esc(a.title)}</b><span>${esc(a.how)}</span></li>`).join('')}</ul>`
        if(!unlocked) return
        const a = list.find(x => x.title === unlocked) || {}, u = this.$('h-award')
        u.querySelector('.ha-t').textContent = unlocked
        u.querySelector('.ha-d').textContent = a.how || ''
        clearTimeout(this.unlockT); clearTimeout(this.unlockOut)
        u.classList.remove('on', 'leaving'); void u.offsetWidth; u.classList.add('on'); this.el.classList.add('award-on')
        this.unlockT = setTimeout(() => { u.classList.add('leaving'); this.unlockOut = setTimeout(() => { u.classList.remove('on', 'leaving'); this.el.classList.remove('award-on') }, 450) }, 4000)
    }

    // the contact links from site.js, shown for a while (the blimp)
    links(list)
    {
        const el = this.$('h-links')
        el.innerHTML = list.map(l => `<a class="h-btn" href="${esc(l.href)}"${/^https?:/.test(l.href) ? ' target="_blank" rel="noopener"' : ''}>${esc(l.label)}</a>`).join('')
        el.hidden = false; el.classList.remove('in'); void el.offsetWidth; el.classList.add('in')
        clearTimeout(this.linksT); this.linksT = setTimeout(() => { el.hidden = true }, 9000)
    }

    deskBack(on, text)
    {
        const b = this.$('h-deskback')
        if(this.deskBackText === undefined) this.deskBackText = b.innerHTML
        b.innerHTML = text ? `${esc(text)} <kbd>E</kbd>` : this.deskBackText
        b.hidden = !on
    }

    // the lap readout while flying, his green time-trial strip: next gate (or the start's countdown), lap time with its
    // penalties, best time on this device. Called every frame of a lap: built once, then only changed text is written;
    // r.flash (a penalty) flashes it red
    race(r)
    {
        const el = this.$('h-race'); if(!el) return
        const show = !!r && (r.time !== undefined || !!r.count) && (this.game.mode === 'fly' || this.game.mode === 'drive')
        if(el.hidden === show) { el.hidden = !show; this.el.classList.toggle('racing', show); if(!show) this.el.classList.remove('race-keys') }
        if(!show) return
        if(!this.raceParts)
        {
            const R = (this.game.site.world || {}).race || {}, esc = t => String(t || '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
            el.innerHTML = '<span class="hr-l"><span></span><small></small></span><span class="hr-t"></span>'
                + `<span class="hr-k" hidden><span><kbd>R</kbd> ${esc(R.restart)}</span><span><kbd>C</kbd> ${esc(R.checkpoint)}</span></span>`
            this.raceParts = [ el.querySelector('.hr-l > span'), el.querySelector('.hr-l small'), el.querySelector('.hr-t'), el.querySelector('.hr-k') ]
        }
        const N = this.nav, [ l, s, t ] = this.raceParts
        const label = r.count ? r.start : `${N.gate} ${r.gate === 0 ? r.n : r.gate}/${r.n}`
        const sub = (r.pen ? `+${r.pen} s` : '') + (r.pen && r.best ? ' · ' : '') + (r.best ? `${N.best} ${r.best.toFixed(1)}` : '')
        const time = r.count ? String(r.count) : r.time.toFixed(1)
        if(l.textContent !== label) l.textContent = label
        if(s.textContent !== sub) { s.textContent = sub; s.hidden = !sub }
        if(t.textContent !== time) t.textContent = time
        const k = this.raceParts[3], keys = !!r.keys && !this.coarse                             // R and C (Course.js), during a jet lap, keyboard only
        if(k.hidden === keys) { k.hidden = !keys; this.el.classList.toggle('race-keys', keys) }
        if(r.flash && el.animate) el.animate([ { backgroundColor: '#e5484d', transform: 'translateX(-50%) scale(1.08)', offset: 0 } ], { duration: 650, easing: 'cubic-bezier(.2,.8,.3,1)' })
    }

    // his respawn fade: the sky closes over the view, the callback runs while it is covered, the view opens again
    wipe(callback)
    {
        const w = this.$('h-wipe')
        if(w.classList.contains('in')) { callback && callback(); return true }
        w.classList.add('in')
        setTimeout(() => { try { callback && callback() } finally { setTimeout(() => w.classList.remove('in'), 120) } }, 380)
        return true
    }

    // ---------------------------------------------------------------- the next stop, pinned to the screen's edge (his .gd)
    // At the very start it points to the jet, until you get into something, take off, reach a stop or walk away from where
    // you began; after that, to the next stop along the road you have not been to. Hidden while the target is on screen,
    // over panels, the map, the menu, rooms, a lap or truck race, in the jet or glider, and while a stop's exit sign is up;
    // a click travels there (the map's Go).
    target()
    {
        const g = this.game, G = this.gd
        if(!G.left)
        {
            const p = g.modes && g.modes.activePosition && g.modes.activePosition()
            if(p && !G.home) G.home = p.clone()
            const ach = g.achievements && g.achievements.done
            if(g.mode !== 'foot' || (ach && ach.has('takeoff')) || (g.stops && g.stops.list.some(s => s.visited)) || (p && G.home && Math.hypot(p.x - G.home.x, p.z - G.home.z) > START_R)) G.left = true
            else if(g.jet && g.places && g.places.get('jet'))
            {
                if(!G.jet) { const pl = g.places.get('jet'); G.jet = { key: 'jet', name: pl.name, at: o => o.copy(g.jet.position).setY(g.jet.position.y + 2), near: () => [ g.jet.position ], go: () => g.map && g.map.go(pl) } }
                return G.jet
            }
        }
        const st = g.stops && g.stops.next && g.stops.next(); if(!st) return null
        if(!G.stops) G.stops = new Map()
        if(!G.stops.has(st.id))
        {
            const site = new THREE.Vector3(st.site[0], st.y + 1, st.site[1]), pad = new THREE.Vector3(st.pad[0], st.y, st.pad[1])
            G.stops.set(st.id, { key: 'stop-' + st.id, name: st.name, at: o => o.set(st.site[0], st.y + 6, st.site[1]), near: () => [ site, pad ], go: () => g.map && g.map.goStop(st) })
        }
        return G.stops.get(st.id)
    }

    guide()
    {
        const g = this.game, G = this.gd, el = this.$('h-guide'), now = performance.now(), dt = Math.min(0.1, g.ticker.delta || 0.016)
        const busy = !this.readyAt || this.covered || this.mapOpen || this.sheetOpen || this.el.classList.contains('in-room')
            || (g.places && g.places.busy && g.places.busy(true)) || (g.course && g.course.running) || (g.circuit && g.circuit.running)
            || g.mode === 'fly' || g.mode === 'glide' || (g.stops && (g.stops.shown || g.stops.busy || g.stops.inside))
        let t = busy ? null : this.target()
        // shown after the first move, or after a few idle seconds (his: drove || 6 s)
        if(t && !this.moved) { const p = g.modes.activePosition(); if(!G.p0) G.p0 = p.clone(); this.moved = g.mode !== 'foot' || p.distanceTo(G.p0) > 1.5; if(!this.moved && now - this.readyAt < GD.show * 1000) t = null }
        let want = !!t
        const W = innerWidth, H = innerHeight, cam = g.view.camera
        let x = 0, y = 0, ang = 0
        if(want && G.key !== t.key) { G.key = t.key; el.querySelector('.gd-w').textContent = t.name; el.setAttribute('aria-label', t.name); G.w = 0 }
        if(want && !G.w) G.w = el.offsetWidth || 120
        if(want)
        {
            const p = t.at(P).project(cam)
            let px = p.x, py = p.y
            if(p.z > 1) { px = - px; py = - py; const m = Math.max(Math.abs(px), Math.abs(py)) || 1; px /= m; py /= m }
            const e = G.on ? 0.9 : 1
            const onView = v => { const q = P.copy(v).project(cam); return q.z <= 1 && Math.abs(q.x) < 0.85 && q.y < 0.8 && q.y > - 0.75 }
            if((p.z <= 1 && Math.abs(px) < 0.92 * e && Math.abs(py) < 0.9 * e) || t.near().some(onView)) want = false
            else
            {
                const narrow = W < 760, sx = px * W / 2, sy = - py * H / 2
                const top = narrow ? GD.topNarrow : GD.top, bot = this.coarse ? GD.bottomTouch : GD.bottom
                const hw = W / 2 - GD.side - G.w / 2 - 14, hh0 = H / 2 - top - 26, hh1 = H / 2 - bot - 26
                const k = Math.min(Math.abs(sx) > 1e-3 ? hw / Math.abs(sx) : 1e9, Math.abs(sy) > 1e-3 ? (sy < 0 ? hh0 : hh1) / Math.abs(sy) : 1e9)
                x = W / 2 + sx * k; y = H / 2 + sy * k
                // clear of the tab columns at the left and right edges
                if(now - G.colsAt > 300) { G.colsAt = now; G.cols = [ '#h-left', '#h-right', '.h-mini' ].map(s => document.querySelector(s)).filter(n => n && !n.hidden && n.offsetParent !== null).map(n => n.getBoundingClientRect()).filter(r => r.height > 0) }
                let moved = false
                for(const r of G.cols) if(x + G.w / 2 > r.left - 10 && x - G.w / 2 < r.right + 10 && y - GD.half < r.bottom + 10 && y + GD.half > r.top - 10) { y = r.bottom + 10 + GD.half; moved = true }
                ang = moved ? Math.atan2(H / 2 + sy - y, W / 2 + sx - x) : Math.atan2(sy, sx)
            }
        }
        if(want !== G.on && want && now - G.ct < 500) want = false
        if(want !== G.on) { G.on = want; G.ct = now; el.classList.toggle('show', want); if(want) G.x = - 1 }
        G.target = want ? t : null
        if(!want) return
        if(G.x < 0) { G.x = x; G.y = y } else { const k = Math.min(1, dt * GD.ease); G.x += (x - G.x) * k; G.y += (y - G.y) * k }
        el.style.transform = `translate(${(G.x - G.w / 2).toFixed(1)}px,${(G.y - GD.half).toFixed(1)}px)`
        const ca = Math.abs(Math.cos(ang)), sa = Math.abs(Math.sin(ang)), rr = Math.min(ca > 0.01 ? G.w / 2 / ca : 1e4, sa > 0.01 ? 22 / sa : 1e4)
        el.firstElementChild.style.transform = `rotate(${ang.toFixed(3)}rad) translateX(${(rr + 2).toFixed(1)}px)`
    }
}
