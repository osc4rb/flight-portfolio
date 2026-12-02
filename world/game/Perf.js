/* Perf.js — picks the quality tier the GPU can hold at about 60 fps, and keeps it there.
   Tiers, best first (LEVELS): fewer pixels first, then the moving things' shadows every other frame and a smaller moving
   shadow map, then no edge blur, no multisampling, three-quarter pixels and last no bloom. Each tier is a whole state,
   so `apply(i)` can go either way.
   - At load: a discrete GPU (adapter info: NVIDIA, Intel Arc, an RTX/GTX/RX name) starts at the top; anything else
     (integrated, unknown, WebGL) starts at START (pixel ratio 1, every other moving-shadow frame, no edge blur), which
     holds about 60 fps on an AMD 780M laptop.
   - From 1.5 s after the reveal (the first frames still upload textures) it times real frames in 1 s windows, and the
     GPU's own time for them where the browser gives timestamps. A slow window (median over 20 ms) steps down one tier
     (two under 25 fps). Unless the GPU is shown to be the limit (its time over 45% of the frame) the steps that only save
     pixels (three-quarter pixels, no bloom) are not taken: they would blur the world without speeding it up; and they
     are taken only after two slow windows in a row.
   - During the first 15 s a window with headroom (three frames in four under 17.5 ms) tries one tier up; if the next
     window is slow it steps back and the early trial ends; any step down ends it too, so it cannot
     oscillate. After that it steps down when it must, checking every 3 s, so a heavier place (low flight, the truck at
     speed) can still lower it; a tier lost in a busy moment comes back after three calm windows in a row (the GPU under
     8 ms with frames holding 60 fps; without timestamps, frames under 12 ms), at most twice, and never again once a way
     back fails.
   A hidden tab gets no frames, so nothing is judged there. `?tier=N` pins a tier (no stepping). */
import { Game } from '../engine/Game.js'

export const LEVELS = [
    { pr: 1.5,  half: false, mover: 2048, msaa: true,  dof: true,  bloom: true },
    { pr: 1.25, half: false, mover: 2048, msaa: true,  dof: true,  bloom: true },
    { pr: 1,    half: false, mover: 2048, msaa: true,  dof: true,  bloom: true },
    { pr: 1,    half: true,  mover: 1024, msaa: true,  dof: true,  bloom: true },
    { pr: 1,    half: true,  mover: 1024, msaa: true,  dof: false, bloom: true },
    { pr: 1,    half: true,  mover: 1024, msaa: false, dof: false, bloom: true },
    { pr: 0.75, half: true,  mover: 1024, msaa: false, dof: false, bloom: true },
    { pr: 0.75, half: true,  mover: 1024, msaa: false, dof: false, bloom: false },
]
const START = 4                     // integrated or unknown GPUs
const PIXELS_ONLY = 6               // tiers from here on only save GPU time
const SLOW = 20                     // ms: a median frame longer than this steps down
const VERY_SLOW = 40                // ms: ... two tiers
const FINE = 17.5                   // ms: three frames in four under this is headroom to try a tier up
const GPU_BOUND = 0.45              // the GPU's share of the frame below which fewer pixels would not help
const SETTLE = 1500                 // ms after the reveal before the first window
const WINDOW = 1000                 // ms of frames per check
const AGAIN = 3000                  // ms between checks once the frame rate is fine
const TRY_UP = 15000                // ms after the first check during which it may try a tier up
const CALM = 3                      // windows in a row with headroom before a way back up
const CALM_GPU = 8                  // ms: GPU p75 that counts as plenty of headroom (frames holding 60 fps too)
const CALM_MS = 12                  // ms: p75 frame that does, where there are no timestamps
const BACKS = 2                     // ways back up, at most, after the first 15 s

export class Perf
{
    constructor()
    {
        this.game = Game.getInstance()
        const pin = /[?&]tier=(\d)/.exec(location.search)
        this.pinned = !!pin
        this.level = -1
        this.apply(pin ? Math.min(LEVELS.length - 1, + pin[1]) : START)
        this.upLocked = this.pinned
        this.best = this.level             // a way back never goes above where it started (or a discrete GPU's tier 0)
        this.trial = false
        if(!this.pinned) this.detect()
        this.game.reveal.then(() => { this.syncShadows(); setTimeout(() => { this.t0 = performance.now(); this.sample() }, SETTLE) })
    }

    // a discrete GPU starts at the top tier; the frame probe still steps it down if it must
    async detect()
    {
        try
        {
            const b = this.game.rendering.renderer.backend
            let info = b && b.device && b.device.adapterInfo
            if(!info && navigator.gpu) { const a = await navigator.gpu.requestAdapter(); info = a && a.info }
            if(!info) return
            this.adapter = [ info.vendor, info.architecture, info.description ].filter(Boolean).join(' ')
            const v = (info.vendor || '').toLowerCase(), arch = (info.architecture || '').toLowerCase()
            const discrete = v === 'nvidia' || (v === 'intel' && /xe-hpg|alchemist|battlemage/.test(arch)) || /\b(rtx|gtx|radeon rx|arc a|arc b)\b/i.test(info.description || '')
            if(discrete && this.level === START && !this.checked) { this.apply(0); this.best = 0 }
        }
        catch(e) {}
    }

    apply(i)
    {
        i = Math.max(0, Math.min(LEVELS.length - 1, i))
        if(i === this.level) return
        const L = LEVELS[i], was = LEVELS[this.level] || {}, g = this.game, r = g.rendering, v = g.viewport
        this.level = i
        if(L.pr !== was.pr) { v.pixelRatioMax = L.pr; v.measure(); v.events.trigger('change') }
        this.syncShadows()
        if(r.scenePass && L.msaa !== was.msaa) r.scenePass.options.samples = L.msaa ? undefined : 0
        if(L.dof !== was.dof || L.bloom !== was.bloom)
        {
            const base = L.dof ? r.cheapDOFPass : r.scenePassColor
            r.postProcessing.outputNode = L.bloom ? base.add(r.bloomPass) : base
            r.postProcessing.needsUpdate = true
        }
    }

    // the moving things' shadow map (Shadows.js, made after Perf: synced again at the reveal; the still map is drawn rarely
    // anyway): every other frame (one frame behind) and smaller on the lower tiers
    syncShadows()
    {
        const g = this.game, L = LEVELS[this.level], mover = g.shadows && g.shadows.mover
        if(!mover) return
        mover.shadow.autoUpdate = !L.half
        if(!this.halfTick) { let odd = false; this.halfTick = () => { if(!mover.shadow.autoUpdate && (odd = !odd)) mover.shadow.needsUpdate = true }; g.ticker.events.on('tick', this.halfTick, 997) }   // just before Rendering (998)
        mover.shadow.needsUpdate = true
        if(mover.shadow.mapSize.x !== L.mover) mover.shadow.mapSize.set(L.mover, L.mover)
    }

    sample()
    {
        if(this.pinned || this.disabled) return
        if(document.hidden) { setTimeout(() => this.sample(), 2000); return }
        const times = [], gpu = [], r = this.game.rendering.renderer, b = r.backend
        // the GPU's time per frame, where the browser has timestamp queries (three requests the feature when it exists)
        const timed = !!(b && b.isWebGPUBackend && r.hasFeature && r.hasFeature('timestamp-query'))
        if(timed) b.trackTimestamp = true
        let last = performance.now()
        const end = last + WINDOW
        const frame = now =>
        {
            times.push(now - last); last = now
            if(timed && b.trackTimestamp) r.resolveTimestampsAsync('render').then(ms => { if(ms > 1) gpu.push(ms) }, () => {})     // under 1 ms: a frame whose passes were not all timed
            if(now < end) requestAnimationFrame(frame)
            else { if(timed) b.trackTimestamp = false; setTimeout(() => this.judge(times, gpu, timed), 100) }     // the last timestamps land
        }
        requestAnimationFrame(frame)
    }

    judge(times, gpu, timed)
    {
        if(document.hidden || times.length < 5) { setTimeout(() => this.sample(), 1000); return }
        this.checked = true
        const mid = a => { a.sort((x, y) => x - y); return a[a.length >> 1] }
        const median = mid(times), p75 = times[Math.floor(times.length * 0.75)], gpuMs = gpu.length > times.length / 3 ? gpu.sort((x, y) => x - y)[Math.floor(gpu.length * 0.75)] : null      // p75: some frames report only part of their passes
        // with timestamps, the pixel-only tiers need the GPU to be the limit (no reading: not shown to be); without them
        // (another browser, WebGL) the frame time is all there is
        const cpuBound = timed ? gpuMs === null || gpuMs < median * GPU_BOUND : false
        this.last = { median: + median.toFixed(1), p75: + p75.toFixed(1), gpu: gpuMs === null ? null : + gpuMs.toFixed(1), level: this.level }
        const early = performance.now() - this.t0 < TRY_UP
        if(median > SLOW)
        {
            let to = this.trial ? this.level + 1 : this.level + (median > VERY_SLOW ? 2 : 1)     // a tier tried that did not hold: back, and stay
            if(cpuBound) to = Math.min(to, Math.max(this.level, PIXELS_ONLY - 1))
            // the pixel-only tiers blur the whole world: only after two slow windows in a row at the tier above them
            this.slow = (this.slow || 0) + 1
            if(to >= PIXELS_ONLY && this.slow < 2) to = Math.max(this.level, PIXELS_ONLY - 1)
            if(this.trial === 'back') this.backs = BACKS                                            // a way back that did not hold: no more
            this.upLocked = true; this.trial = false; this.calm = 0
            if(to === this.level) { setTimeout(() => this.sample(), 500); return }
            this.slow = 0
            this.apply(to)
            setTimeout(() => this.sample(), 500)
            return
        }
        this.trial = false; this.slow = 0
        if(early && !this.upLocked && this.level > 0 && p75 < FINE)
        {
            this.apply(this.level - 1); this.trial = true; this.best = Math.min(this.best, this.level)
            setTimeout(() => this.sample(), 500)
            return
        }
        // the way back: a step down taken in a busy moment (another tab, the first uploads) comes back up after CALM
        // windows in a row with plenty of headroom, at most BACKS times, and never again once a way back fails
        // calm: the GPU well under a 60 Hz frame (or, without timestamps, frames well under one)
        this.calm = (gpuMs !== null ? gpuMs < CALM_GPU && p75 < FINE : p75 < CALM_MS) ? (this.calm || 0) + 1 : 0
        if(!early && this.upLocked && this.calm >= CALM && (this.backs || 0) < BACKS && this.level > this.best)
        {
            this.backs = (this.backs || 0) + 1; this.calm = 0
            this.apply(this.level - 1); this.trial = 'back'
            setTimeout(() => this.sample(), 500)
            return
        }
        setTimeout(() => this.sample(), early ? 500 : AGAIN)
    }
}
