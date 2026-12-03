/* TabTitle.js — the browser tab's title scrolls as you move, ported from folio-2025's Title.js (Bruno Simon, MIT):
   a 30-slot line (after world.title.name, if set), the player at slot 10 and a tree every 18 slots sliding past by the distance
   travelled, at most 60 times a second and only when the rounded distance changes. Overlapping items are pushed
   apart, as his (each emoji counts 4 slots). Ours: the player is the walker, the truck, the jet or the glider, by mode;
   the jet's and the glider's speeds are scaled down so the line stays readable. Words and emoji: site.js →
   world.title; without it the page keeps its own title. */
import { Game } from '../engine/Game.js'

export class TabTitle
{
    constructor()
    {
        this.game = Game.getInstance()
        this.words = (this.game.site.world || {}).title
        if(!this.words || !this.words.foot) return

        // his numbers
        this.interval = 1 / 60
        this.lastTime = 0
        this.offset = 0
        this.offsetRounded = 0
        this.length = 30
        this.carPosition = 10
        this.objectInterval = 18

        this.game.ticker.events.on('tick', () => this.update(), 14)
    }

    // forward speed of whatever you are (m/s), signed: backing the truck up scrolls the other way
    speed()
    {
        const g = this.game
        if(g.mode === 'drive') return g.physicalVehicle.forwardSpeed || 0
        if(g.mode === 'fly') return (g.jet && g.jet.state ? g.jet.state.v : 0) * 0.25
        if(g.mode === 'glide') return (g.glider && g.glider.s ? g.glider.s.v : 0) * 0.5
        return g.walker ? g.walker.speed || 0 : 0
    }

    update()
    {
        const g = this.game, W = this.words
        if(g.reveal && g.reveal.active) return                         // the page's own title until the island opens
        this.offset += this.speed() * g.ticker.deltaScaled
        const offsetRounded = Math.floor(this.offset)
        const delta = g.ticker.elapsed - this.lastTime
        const player = W[g.mode] || W.foot || ''
        // also redraw when the mode changes while standing still (out of the jet, the player shows on foot)
        if(!(delta > this.interval && (offsetRounded !== this.offsetRounded || player !== this.player))) return
        this.lastTime = g.ticker.elapsed
        this.offsetRounded = offsetRounded
        this.player = player

        const line = []
        // base line (with potential overlapping)
        for(let i = 0; i < this.length; i++)
        {
            if(i === this.carPosition) line.push({ character: player, size: 4, position: i })
            if((i - offsetRounded) % this.objectInterval === 0) line.push({ character: W.tree || '', size: 4, position: i })
        }
        // move items away from each other
        for(let i = 0; i < line.length - 1; i++)
        {
            const left = line[i], right = line[i + 1]
            if(left.position + left.size > right.position)
            {
                const overlap = left.position + left.size - right.position
                let leftDelta = Math.ceil(overlap / 2)
                if(left.position - leftDelta < 0) leftDelta = 0
                left.position -= leftDelta
                right.position += overlap - leftDelta
            }
        }
        // the final title: no-break spaces, each item replacing `size` of them
        const title = Array(this.length).fill(' ')
        for(let i = 0; i < line.length; i++)
        {
            const item = line[i]
            title.splice(item.position, item.size, item.character)
            for(let j = i + 1; j < line.length; j++) line[j].position -= item.size - 1
        }
        document.title = (W.name || '') + title.join('')
    }
}
