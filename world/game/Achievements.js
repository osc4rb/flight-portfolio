/* Achievements.js — small goals across the world, after folio-2025's achievements (his AchievementsArea and the
   unlock toasts). Kept in localStorage on this device only. Other modules call `game.achievements.unlock(id)`;
   the HUD shows a count and a list. */
import { Game } from '../engine/Game.js'

const KEY = 'world-achievements'
const COUNTS = 'world-counts'                           // running counts behind the tiered goals
const HIDDEN = new Set([ 'zapFoot', 'zapTruck', 'zapJet' ])   // shown as site.js world.hidden until found
const TIERS = { explosions: [ [ 10, 'boom10' ], [ 50, 'boom50' ], [ 100, 'boom100' ] ] }
// the ids in the order the list shows them; their titles and how-tos are in site.js → world.goals
const GOALS = ((window.FLIGHT_SITE || {}).world || {}).goals || {}
export const ACHIEVEMENTS = [ 'takeoff', 'lap', 'fast', 'lapPro', 'lapRecord', 'carPro', 'carRecord', 'tunnel', 'arches', 'near', 'land', 'splash', 'computer', 'room', 'mail',
    'explorer', 'glide', 'people', 'tokens', 'final', 'letters', 'crates', 'podium', 'blimp', 'secret', 'flip', 'treasure', 'honk',
    'boom10', 'boom50', 'boom100', 'zapFoot', 'zapTruck', 'zapJet' ]
    .filter(id => GOALS[id]).map(id => [ id, GOALS[id][0], GOALS[id][1] ])
const APPLY = ((window.FLIGHT_SITE || {}).world || {}).application
if(APPLY) ACHIEVEMENTS.push([ 'hired', APPLY.badge, APPLY.badgeHow ])     // Application.js; its words are in site.js

export class Achievements
{
    constructor()
    {
        this.game = Game.getInstance()
        try { this.done = new Set(JSON.parse(localStorage.getItem(KEY) || '[]')) } catch(e) { this.done = new Set() }
        try { this.counts = JSON.parse(localStorage.getItem(COUNTS) || '{}') || {} } catch(e) { this.counts = {} }
        this.groups = new Map()                             // folio-2025's Player reads this; we keep no progress groups
        this.game.hud.achievements(this.list())
    }

    list()
    {
        const H = ((window.FLIGHT_SITE || {}).world || {}).hidden || ''
        return ACHIEVEMENTS.map(([ id, title, how ]) => ({ id, ...(HIDDEN.has(id) && !this.done.has(id) ? { title: H, how: '' } : { title, how }), done: this.done.has(id) }))
    }

    unlock(id)
    {
        if(this.done.has(id) || !ACHIEVEMENTS.some(a => a[0] === id)) return false
        this.done.add(id)
        localStorage.setItem(KEY, JSON.stringify([ ...this.done ]))
        const [ , title ] = ACHIEVEMENTS.find(a => a[0] === id)
        const g = this.game
        g.hud.achievements(this.list(), title)
        g.sound && g.sound.chime()
        g.quests && g.quests.onUnlock(id)
        return true
    }

    // add one to a running count (Explosions.fireball counts 'explosions') and unlock each tier it reaches
    count(name)
    {
        const n = this.counts[name] = (this.counts[name] || 0) + 1
        localStorage.setItem(COUNTS, JSON.stringify(this.counts))
        for(const [ at, id ] of TIERS[name] || []) if(n >= at) this.unlock(id)
        return n
    }

    // folio-2025's Player reports truck stunts through his achievements API: map the ones we keep
    setProgress(name) { if(name === 'frontFlip' || name === 'backFlip' || name === 'upsideDown') this.unlock('flip') }
    addProgress(name) { if(name === 'honk') this.unlock('honk') }
}
