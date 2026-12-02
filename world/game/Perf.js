/* Perf.js — keeps the frame rate up on slower machines. Half a second after the island is revealed it times real frames
   for a second and a half; while the median frame is slower than about 50 fps it takes the next step down and checks
   again. It keeps checking every few seconds after that, so a heavier place (the truck at speed, low flight over the
   trees) can still step it down. Steps, cheapest to see first:
   1. the moving things' shadows are drawn every other frame (they lag by one frame)
   2. fewer pixels (pixel ratio 1.5 → 1.25)
   3. fewer pixels (→ 1; never below 1, which blurs the world and its labels)
   4. no edge blur, a smaller shadow map
   5. no bloom
   A hidden tab gets no frames, so nothing is judged there. */
import { Game } from '../engine/Game.js'

const SLOW = 20                     // ms: a median frame longer than this steps down
const WINDOW = 1500                 // ms of frames per check
const AGAIN = 4000                  // ms between checks once the frame rate is fine

export class Perf
{
    constructor()
    {
        this.game = Game.getInstance()
        this.level = 0
        this.steps = [ () => this.halfShadow() ]
        const pr = this.game.viewport.pixelRatio
        if(pr > 1.3) this.steps.push(() => this.pixels(1.25))
        if(pr > 1) this.steps.push(() => this.pixels(1))
        this.steps.push(() => this.blur(), () => this.bloom())
        this.game.reveal.then(() => setTimeout(() => this.sample(), 500))
    }

    halfShadow()
    {
        const shadow = this.game.shadows ? this.game.shadows.mover.shadow : this.game.stage.sun.shadow     // the moving map (Shadows.js); the still one is drawn rarely anyway
        shadow.autoUpdate = false
        shadow.needsUpdate = true
        let odd = false
        this.game.ticker.events.on('tick', () => { odd = !odd; if(odd) shadow.needsUpdate = true }, 997)     // just before Rendering (998)
    }

    pixels(ratio)
    {
        const v = this.game.viewport
        v.pixelRatioMax = ratio
        v.measure()
        v.events.trigger('change')
    }

    blur()
    {
        const r = this.game.rendering
        r.postProcessing.outputNode = r.scenePassColor.add(r.bloomPass)
        r.postProcessing.needsUpdate = true
        const sun = this.game.shadows ? this.game.shadows.mover : this.game.stage.sun
        sun.shadow.mapSize.set(1024, 1024)
    }

    bloom()
    {
        const r = this.game.rendering
        r.postProcessing.outputNode = r.scenePassColor
        r.postProcessing.needsUpdate = true
    }

    sample()
    {
        if(!this.steps.length) return
        if(document.hidden) { setTimeout(() => this.sample(), 2000); return }
        const times = []
        let last = performance.now()
        const end = last + WINDOW
        const frame = now => { times.push(now - last); last = now; now < end ? requestAnimationFrame(frame) : this.judge(times) }
        requestAnimationFrame(frame)
    }

    judge(times)
    {
        times.sort((a, b) => a - b)
        const median = times[times.length >> 1] || 0
        this.last = median
        if(median <= SLOW || document.hidden) { setTimeout(() => this.sample(), AGAIN); return }
        this.steps.shift()()
        this.level++
        setTimeout(() => this.sample(), 700)
    }
}
