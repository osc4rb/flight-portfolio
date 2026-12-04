/* Quests.js — a short chain of things to do, told as messages from Oscar in a thread under the left tabs (Hud.js), in
   husam.world's speech-bubble slab: the robot's face (Face.js) and his name on a cream tab, a typing indicator, then the
   message on white; a tick when it is done, then the next one.
   The words are in site.js → world; each step ends when its `goal` achievement unlocks (Achievements.js), or, for a
   goal that is not an achievement (e.g. "door": a project's door opened, Room.js), when a module calls mark(goal);
   those are kept in localStorage `oscar-world-steps`.
   A step with `at: "jet"` and an `away` line tells you the jet is beside you; once you are more than NEAR m from it (on
   foot, in the truck, after a respawn or the map), that message turns into its `away` line, and back when you return.
   The thread opens with the help (site.js world.guide: each place and what to do there) above the messages. Until it
   has been opened once on this device (localStorage `world-help-seen`), a bubble beside the tab says so (guide.cue). */
import { Game } from '../engine/Game.js'
import { faceURL } from './Face.js'

const KEY = 'oscar-world-steps', SEEN = 'world-help-seen'
const NEAR = 25                                         // m from the jet's door: past this, "beside you" is not true
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

export class Quests
{
    constructor()
    {
        this.game = Game.getInstance()
        try { this.marks = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')) } catch(e) { this.marks = new Set() }
        const W = this.game.site.world || {}
        this.list = W.quests || []
        this.from = W.from || ''
        this.doneText = W.done || ''
        const G = W.guide || {}
        if(!this.list.length && !G.groups) return
        const face = faceURL('happy', 64)
        const guide = (G.groups || []).map(gr => `<h3>${esc(gr.title)}</h3><ul>${(gr.rows || []).map(([ k, t ]) => `<li><b>${esc(k)}</b><span>${esc(t)}</span></li>`).join('')}</ul>`).join('')

        this.el = document.createElement('div'); this.el.className = 'h-msgs'
        this.el.innerHTML = `<div class="h-msgrow"><button type="button" class="h-msghead" aria-expanded="true">${face ? `<img src="${esc(face)}" alt="" width="24" height="24">` : ''}<b>${esc(this.from)}</b><i class="h-unread" hidden></i></button>${G.cue ? `<button type="button" class="h-cue" hidden>${esc(G.cue)}</button>` : ''}</div>${guide ? `<div class="h-guidecard">${guide}</div>` : ''}<ol class="h-thread" aria-live="polite"></ol>`
        ;(document.getElementById('h-left') || document.getElementById('hud')).appendChild(this.el)
        this.thread = this.el.querySelector('.h-thread')
        this.toggle(false)                                  // folded at the start: a dot says a message is waiting
        this.el.querySelector('.h-msghead').addEventListener('click', () => this.toggle())
        this.cue = this.el.querySelector('.h-cue')
        let seen = false; try { seen = !!localStorage.getItem(SEEN) } catch(e) {}
        if(this.cue && !seen)
        {
            this.cue.addEventListener('click', () => this.toggle(true))
            this.game.reveal.then(() => setTimeout(() => { if(this.el.classList.contains('closed') && this.cue) { this.cue.hidden = false; this.el.querySelector('.h-unread').hidden = false } }, 4000))
        }
        this.step = this.list.findIndex(q => !this.isDone(q.goal))
        // the first message once the world is up; nothing if every step is already done on this device
        // started away from the jet (?go=, #from-, ?skip=1): a step's `away` line instead of its text
        const first = q => (this.game.reveal.skip && q.away) || q.text
        if(this.step >= 0) this.game.reveal.then(() => setTimeout(() => this.say(first(this.list[this.step]), false, this.list[this.step].goal), 1500))
        this.game.ticker.events.on('tick', () => this.where())
    }

    // the jet step's message follows where you are: its text beside the jet, its away line anywhere else
    where()
    {
        const g = this.game, q = this.list[this.step], li = this.current
        if(!li || !q || q.at !== 'jet' || !q.away || li.dataset.goal !== q.goal || !g.jet || !g.modes) return
        if(g.mode !== 'foot' && g.mode !== 'drive') return
        const me = g.modes.activePosition(), d = g.jet.door
        const text = Math.hypot(me.x - d.x, me.z - d.z) > NEAR ? q.away : q.text
        if(li.textContent !== text) li.textContent = text
    }

    isDone(id) { return this.marks.has(id) || !!(this.game.achievements && this.game.achievements.done.has(id)) }

    // a goal that is not an achievement is reached: remembered on this device, and the thread moves on if it was the step
    mark(id)
    {
        if(this.marks.has(id)) return
        this.marks.add(id)
        try { localStorage.setItem(KEY, JSON.stringify([ ...this.marks ])) } catch(e) {}
        this.onUnlock(id)
    }

    toggle(open = this.el.classList.contains('closed'))
    {
        this.el.classList.toggle('closed', !open)
        this.el.querySelector('.h-msghead').setAttribute('aria-expanded', open)
        if(open)
        {
            this.el.querySelector('.h-unread').hidden = true
            if(this.cue) { this.cue.remove(); this.cue = null; try { localStorage.setItem(SEEN, '1') } catch(e) {} }
        }
    }

    // typing dots for a moment, then the message; only the last three stay in view
    say(text, done = false, goal = null)
    {
        const typing = document.createElement('li'); typing.className = 'typing'; typing.innerHTML = '<span></span><span></span><span></span>'
        this.thread.appendChild(typing)
        setTimeout(() =>
        {
            typing.remove()
            const li = document.createElement('li'); li.textContent = text
            if(done) li.classList.add('last')
            if(goal) li.dataset.goal = goal
            this.thread.appendChild(li)
            while(this.thread.children.length > 3) this.thread.firstElementChild.remove()
            this.current = li
            const g = this.game
            g.sound && g.sound.message()
            if(this.el.classList.contains('closed')) this.el.querySelector('.h-unread').hidden = false
        }, Math.min(1600, 500 + text.length * 12))
    }

    // Achievements.unlock calls this: finishing the current step ticks its message and brings the next one
    onUnlock(id)
    {
        if(!this.el || this.step < 0 || this.step >= this.list.length || this.list[this.step].goal !== id) return
        if(this.current) this.current.classList.add('ok')
        this.step = this.list.findIndex((q, i) => i > this.step && !this.isDone(q.goal))
        setTimeout(() => this.step >= 0 ? this.say(this.list[this.step].text, false, this.list[this.step].goal) : this.doneText && this.say(this.doneText, true), 1400)
    }
}
