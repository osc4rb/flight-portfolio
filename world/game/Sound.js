/* Sound.js — every sound in the world is a recording, played through WebAudio buffers the way folio-2025's Audio.js
   plays them through Howler (Bruno Simon, MIT; his recordings and his volumes, rates, anti-spam and distance fades).
   Where his world has nothing to match ours (feet, the jet, the glider, doors, the mailbox, the chest), the recordings
   are CC0 from Kenney's packs and freesound. world/sounds/SOURCES.md lists every file and where it came from.
   - Loading: the reveal's two sounds are fetched at once; the rest only once the opening has played (Reveal step 2),
     and the radio's music only when the radio is switched on (streamed).
   - The context starts on the first key or tap (browsers require a gesture). N toggles mute; the choice is kept in
     localStorage ('world-sound', also written by the front page).
   - Loops (truck, jet, glider, wind, sea, crickets, the island's ambience, muffled indoors) live in update(), after his Player.js and Audio.js
     onPlaying formulas; one-shots are the public methods below, called by the rest of the world. */
import * as THREE from 'three/webgpu'
import { Game } from '../engine/Game.js'

const KEY = 'world-sound'
const DIR = new URL('../sounds/', import.meta.url).href
const EARLY = [ 'reveal', 'click' ]
const n = (base, count) => Array.from({ length: count }, (_, i) => `${base}-${i + 1}`)
const STEPS = { grass: n('step-grass', 3), paved: n('step-paved', 4), floor: n('step-floor', 3), sand: n('step-sand', 4) }
// his hit groups (Audio.js): [ file, base volume ]
const HITS = [ [ 'hit-1', 0.35 ], [ 'hit-2', 0.35 ], [ 'hit-3', 0.35 ], [ 'soft-1', 0.8 ], [ 'soft-2', 0.8 ], [ 'soft-3', 0.8 ], [ 'soft-4', 0.8 ] ]
const REST = [
    'paper-in', 'paper-out', 'swoosh-in', 'swoosh-out', 'achieve', 'count-1', 'count-2', 'checkpoint', 'finish', 'applause',
    'engine', 'spin', 'energy', 'pebbles', 'rub', 'honk', 'spring-1', 'spring-2', 'piston',
    'hit-1', 'hit-2', 'hit-3', 'soft-1', 'soft-2', 'soft-3', 'soft-4', ...n('brick', 4), ...n('metal', 3),
    'trigger', 'explosion-1', 'explosion-2', 'rumble', ...n('bird', 6), 'crickets', 'owl', 'rooster', 'waves', 'wind', 'gulls', 'rain', ...n('thunder', 3), ...n('thunder-far', 2),
    ...STEPS.grass, ...STEPS.paved, ...STEPS.floor, ...STEPS.sand, 'jump', 'land-1', 'land-2', 'voice', 'coin',
    'ping', 'found', 'message', 'latch', 'car-door', 'canopy', 'roll-door', 'roll-stop', 'clunk', 'rise', 'flash', 'page',
    'flap', 'rush', 'flyby', 'jet', 'burner', 'burner-loop', 'tyres', 'splash', 'splash-small', 'creak',
    'bush-1', 'bush-2', 'sail', 'cloth', 'propeller'
]
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const remap = (v, a, b, c, d) => c + (d - c) * clamp((v - a) / (b - a), 0, 1)
const rand = (a, b) => a + Math.random() * (b - a)

export class Sound
{
    constructor()
    {
        this.game = Game.getInstance()
        try { this.muted = localStorage.getItem(KEY) === 'off' } catch(e) { this.muted = false }
        this.ctx = null
        this.bytes = {}; this.buffers = {}; this.decoding = {}
        this.loops = {}
        this.last = {}; this.lastPick = {}
        this.streak = { n: 0, t: 0 }
        this.mode = this.game.mode
        this.shore = 60; this.shoreT = 0
        this.ambient = { bird: 2, owl: rand(30, 90), gulls: rand(15, 40), wasNight: false }
        for(const name of EARLY) this.fetchBytes(name)

        // folio-2025's Player registers its sounds through game.audio (a stub in Game.js): its suspension hop and
        // flip sound play here; the rest of his car sounds run as loops in update()
        const audio = this.game.audio
        if(audio)
        {
            const quiet = { play: () => {} }
            audio.register = (o = {}) => /suspensions/.test(o.path || '') ? { play: (count = 1) => this.suspensions(count) } : quiet
        }

        const start = () => this.start()
        addEventListener('pointerdown', start, { capture: true })
        addEventListener('keydown', start, { capture: true })
        addEventListener('keydown', e => { if(e.code === 'KeyN' && !e.repeat && !/input|textarea/i.test(e.target.tagName)) this.toggle() })
        document.addEventListener('visibilitychange', () => this.level())
        this.game.ticker.events.on('tick', () => this.update(), 9.5)
    }

    start()
    {
        if(this.ctx) { if(this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return }
        const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return
        const c = this.ctx = new AC()
        // a gentle safety limiter, not a pump: his mix sits well under it
        this.limiter = c.createDynamicsCompressor()
        this.limiter.threshold.value = - 8; this.limiter.knee.value = 8; this.limiter.ratio.value = 4
        this.limiter.attack.value = 0.004; this.limiter.release.value = 0.25
        this.master = c.createGain(); this.master.gain.value = 0
        this.out = c.createGain()                        // one-shots and anything else that plays into the world
        // the island's ambience (wind, crickets, birds, owl, gulls) goes through this bus: open outside, muffled indoors
        this.amb = c.createGain(); this.ambLP = c.createBiquadFilter(); this.ambLP.type = 'lowpass'; this.ambLP.frequency.value = 20000; this.ambLP.Q.value = 0.5
        this.amb.connect(this.ambLP).connect(this.out)
        this.out.connect(this.limiter); this.limiter.connect(this.master).connect(c.destination)
        this.level()
        for(const name in this.bytes) this.decode(name)
        this.game.hud && this.game.hud.sound(this.muted)
    }

    level()
    {
        if(!this.master) return
        const on = !this.muted && document.visibilityState !== 'hidden'
        this.master.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05)
        if(this.radioEl) this.radioEl.muted = !on
    }

    toggle()
    {
        this.muted = !this.muted
        try { localStorage.setItem(KEY, this.muted ? 'off' : 'on') } catch(e) {}
        this.level()
        this.game.hud && this.game.hud.sound(this.muted)
    }

    get ok() { return !!this.ctx && this.ctx.state === 'running' && !this.muted }
    // rate limit per sound name
    gate(name, ms) { const t = performance.now(); if(t - (this.last[name] || 0) < ms) return false; this.last[name] = t; return true }

    // ---------------------------------------------------------------- loading
    fetchBytes(name)
    {
        if(!this.bytes[name]) this.bytes[name] = fetch(DIR + name + '.mp3').then(r => r.ok ? r.arrayBuffer() : null).catch(() => null)
        return this.bytes[name]
    }

    // fetched now, decoded as soon as there is a context
    want(name) { const p = this.fetchBytes(name); if(this.ctx) this.decode(name); return p }

    decode(name)
    {
        if(!this.ctx) return null
        if(!this.decoding[name])
        {
            this.decoding[name] = this.fetchBytes(name)
                .then(b => b ? new Promise((ok, no) => this.ctx.decodeAudioData(b, ok, no)) : null)
                .then(buf => { if(buf) this.buffers[name] = buf; return buf })
                .catch(() => null)
        }
        return this.decoding[name]
    }

    // after the opening: everything else, a few at a time so the world's own loading goes first
    loadRest()
    {
        if(this.rest) return
        this.rest = true
        const queue = REST.slice()
        const next = () => { const name = queue.shift(); if(!name) return; this.want(name).then(next) }
        for(let i = 0; i < 4; i++) next()
    }

    // ---------------------------------------------------------------- playing
    // a group's next file, never the same one twice in a row (his playRandomNext)
    pick(list)
    {
        if(typeof list === 'string') return list
        const key = list[0]
        let i = Math.floor(Math.random() * list.length)
        if(list.length > 1 && list[i] === this.lastPick[key]) i = (i + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length
        return (this.lastPick[key] = list[i])
    }

    // the time scale (bullet time slows every sound, as his globalRate does)
    get rateScale() { const t = this.game.time; return t && t.defaultScale ? clamp(t.scale / t.defaultScale, 0.5, 2) : 1 }

    // where a position sits for the ear: his camera-relative pan and linear distance fade
    place(at, fade)
    {
        const v = this.game.view
        if(!at || !v || !v.camera) return { pan: 0, gain: 1 }
        const f = v.focusPoint && v.focusPoint.position
        const d = f ? Math.hypot(at.x - f.x, at.y - f.y, at.z - f.z) : 0
        const p = (this.tmp || (this.tmp = new THREE.Vector3())).set(at.x, at.y, at.z).applyMatrix4(v.camera.matrixWorldInverse)
        const len = p.length() || 1
        return { pan: clamp(p.x / len, - 0.8, 0.8), gain: fade ? remap(d, 0, fade, 1, 0) : 1 }
    }

    play(list, { volume = 0.5, rate = 1, delay = 0, at = null, fade = 0, pan = 0, bus = null } = {})
    {
        if(!this.ok) return null
        const name = this.pick(list)
        const buf = this.buffers[name]
        if(!buf)
        {
            // not loaded yet: ask for it, and play it if it arrives in time to still belong to the moment
            const t0 = performance.now(), p = this.decode(name) || this.fetchBytes(name)
            p && p.then(() => { if(this.buffers[name] && performance.now() - t0 < 300) this.play(name, { volume, rate, delay, at, fade, pan, bus }) })
            return null
        }
        const where = at ? this.place(at, fade) : { pan, gain: 1 }
        const gain = volume * where.gain
        if(gain < 0.004) return null
        const c = this.ctx, src = c.createBufferSource(), g = c.createGain()
        src.buffer = buf
        src.playbackRate.value = clamp(rate * this.rateScale, 0.25, 4)
        g.gain.value = gain
        let node = src.connect(g)
        if(where.pan && c.createStereoPanner) { const sp = c.createStereoPanner(); sp.pan.value = where.pan; node = node.connect(sp) }
        node.connect(bus === 'amb' && this.amb ? this.amb : this.out)
        src.start(c.currentTime + delay)
        return src
    }

    // ---------------------------------------------------------------- on foot
    // a footstep, once per stride (Walker's cadence): by what is underfoot, a little louder and brighter when running
    step(run, surface = 'grass', speed = run ? 5.2 : 2.6)
    {
        const k = Math.min(1, speed / 5.2)
        this.play(STEPS[surface] || STEPS.grass, { volume: (surface === 'floor' ? 0.16 : 0.13) + k * 0.12, rate: (0.92 + k * 0.08) * rand(0.94, 1.06) })
    }
    // thunder from a flash km away (Weather.js): sound takes about 3 s a km, a near one cracks higher and louder (his
    // Lightnings.js rates), a far one rolls low; heard through the walls indoors
    thunder(km, seen = true)
    {
        const near = km < 1.5
        this.play(near ? n('thunder', 3) : n('thunder-far', 2), {
            volume: near ? rand(0.4, 0.55) : rand(0.35, 0.5),
            rate: near ? 1.3 + rand(0, 0.1) - remap(km, 0.3, 1.5, 0, 0.3) : rand(1, 1.3),
            delay: seen ? Math.min(km / 0.343, 12) : 0, pan: rand(- 0.5, 0.5), bus: 'amb'
        })
    }
    // lightning hitting you (Weather.strike): an electric crackle made here (noise chopped into short bursts through a
    // bandpass, over a buzz that falls in pitch), with a near thunder crack at once
    zap()
    {
        if(!this.ok) return
        const c = this.ctx, t = c.currentTime, len = 0.9
        const buf = c.createBuffer(1, Math.floor(c.sampleRate * len), c.sampleRate), d = buf.getChannelData(0)
        let on = 1, hold = 0
        for(let i = 0; i < d.length; i++)
        {
            if(--hold <= 0) { on = Math.random() < 0.6 ? 1 : 0.08; hold = Math.floor(c.sampleRate * (0.004 + Math.random() * 0.03)) }
            d[i] = (Math.random() * 2 - 1) * on * Math.pow(1 - i / d.length, 1.5)
        }
        const src = c.createBufferSource(), bp = c.createBiquadFilter(), gn = c.createGain()
        src.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = 3200; bp.Q.value = 0.8; gn.gain.value = 0.45
        src.connect(bp).connect(gn).connect(this.out); src.start(t)
        const osc = c.createOscillator(), og = c.createGain()
        osc.type = 'sawtooth'; osc.frequency.setValueAtTime(220, t); osc.frequency.exponentialRampToValueAtTime(40, t + 0.7)
        og.gain.setValueAtTime(0.16, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.75)
        osc.connect(og).connect(this.out); osc.start(t); osc.stop(t + 0.8)
        this.thunder(0.3, false)
    }
    // the truck or the jet coming back on after a strike: a rising whine and a clunk
    boot() { this.play('rise', { volume: 0.25, rate: 1.6 }); this.play('clunk', { volume: 0.2, delay: 0.35 }) }
    jump() { this.play('jump', { volume: 0.1, rate: rand(1.1, 1.3) }) }
    // a landing: the robot's feet, the truck's tyres, the jet's wheels on the runway (or the sea), the glider's seat
    land(k = 0.5)
    {
        const g = this.game, mode = g.mode
        if(mode === 'fly')
        {
            const jet = g.jet
            if(jet && jet.floating) { this.splash(0.6); return }
            this.play('tyres', { volume: 0.18 + k * 0.22, rate: rand(0.92, 1.05) })
            this.play('land-2', { volume: 0.3 + k * 0.3, rate: 0.8 })
            return
        }
        if(mode === 'glide') { this.play('land-2', { volume: 0.45, rate: 0.9 }); this.play('sail', { volume: 0.15, rate: 0.75, delay: 0.08 }); return }
        if(mode === 'drive') { this.play(HITS.slice(3).map(h => h[0]), { volume: 0.8 * (0.25 + k * 0.6), rate: rand(0.9, 1.1) }); return }
        this.play(k > 0.5 ? 'land-2' : 'land-1', { volume: 0.12 + k * 0.3, rate: rand(0.95, 1.1) })
    }

    // ---------------------------------------------------------------- people and things
    coin()
    {
        const now = performance.now()
        this.streak.n = now - this.streak.t < 2500 ? Math.min(this.streak.n + 1, 12) : 0; this.streak.t = now
        this.play('coin', { volume: 0.3, rate: Math.pow(2, this.streak.n / 12) })
    }
    // a talking blip: each person has a voice (base pitch); vowels go a little higher
    blip(voice = 1, ch = 'a')
    {
        if(!this.gate('blip', 45)) return
        const vowel = /[aeiouy]/i.test(ch)
        this.play('voice', { volume: 0.07, rate: 0.7 * voice * (vowel ? 1.12 : 1) * rand(0.95, 1.05) })
    }
    // his menu and modal click: higher opening, lower closing (Audio.js 'click', rate 1 or 0.6)
    pop(up = true)
    {
        if(this.game.mode !== this.mode) return          // getting in or out: the door's sound plays instead (update)
        if(!this.gate('pop', 40)) return
        this.play('click', { volume: 0.25, rate: up ? 1 : 0.6 })
    }
    // hover and small prompts: the same click, quieter
    tick() { if(!this.gate('tick', 60)) return; this.play('click', { volume: 0.12, rate: 1.3 }) }
    // a marker opening and closing (his InteractivePoints reveal and conceal)
    paper(open = true) { if(!this.gate('paper', 120)) return; this.play(open ? 'paper-in' : 'paper-out', { volume: 0.25 }) }
    // his truck hits (hitDefault): stone crashes and soft impacts, louder with the force (k 0..1)
    hit(k = 0.5)
    {
        if(!this.gate('hit', 100)) return
        const [ name, base ] = HITS[Math.floor(Math.random() * HITS.length)]
        this.play(name, { volume: base * (0.2 + k * 0.8), rate: rand(0.9, 1.1) })
    }
    // his bricks: letters, props and anything knocked over
    clonk(k = 0.5)
    {
        if(!this.gate('clonk', 100)) return
        this.play(n('brick', 4), { volume: 0.6 * Math.pow(clamp(0.3 + k * 0.9, 0, 1), 2), rate: rand(0.9, 1.1) })
    }
    // a lantern knocked about (his hitMetal)
    metal(k = 0.5)
    {
        if(!this.gate('metal', 100)) return
        this.play(n('metal', 3), { volume: 0.6 * Math.pow(clamp(0.25 + k, 0, 1), 2), rate: rand(0.9, 1.1) })
    }
    honk() {}                                            // the horn is a loop (update), held while H is down
    // milestones and achievements (his 'Money Reward', anti-spam 0.5 s)
    chime() { if(!this.gate('chime', 500)) return; this.play('achieve', { volume: 0.4 }) }
    // the course (his CircuitArea): a gate, the start lights, the lap, the podium
    ring(k = 0) { this.play('checkpoint', { volume: 0.5, rate: 1 + k * 0.45 }) }
    beep(go = false) { this.play(go ? 'count-2' : 'count-1', { volume: 0.5 }) }
    finish() { this.play('finish', { volume: 0.5 }) }
    applause() { this.play('finish', { volume: 0.45 }); this.play('applause', { volume: 0.5, delay: 0.4 }) }
    // the jet's afterburner lighting (the loop takes over in update)
    boost() { this.play('burner', { volume: 0.22 }) }
    // the opening (his Reveal, volume 0.5)
    reveal() { this.play('reveal', { volume: 0.5 }) }
    // the truck's springs when its wheels touch down again (his Player.js spring1 + spring2)
    springs(count = 2)
    {
        if(this.gate('spring1', 1000)) this.play('spring-1', { volume: 0.05 + count * 0.02, rate: rand(1, 1.1) })
        if(this.gate('spring2', 200)) this.play('spring-2', { volume: 0.05 + count * 0.1, rate: rand(0.9, 1.3) })
    }
    // his truck hop and flip (Player.js suspensions)
    suspensions(count = 1) { if(!this.gate('suspensions', 100)) return; this.play('piston', { volume: 0.3 + count * 0.08, rate: rand(0.9, 1.1) }) }
    // T brings the truck
    summon() { this.play('piston', { volume: 0.45, rate: 0.85 }); this.play(HITS.slice(3).map(h => h[0]), { volume: 0.5, delay: 0.05 }) }
    // panels, the desk, a room's object, the jet leaving the ground or passing close to rock
    whoosh()
    {
        if(!this.gate('whoosh', 150)) return
        if(this.game.mode === 'fly') this.play('flyby', { volume: 0.4, rate: rand(0.9, 1.1) })
        else this.play('swoosh-in', { volume: 0.25 })
    }
    // a crate going off or the jet hitting the ground (his ExplosiveCrates); on the sea, a splash instead
    boom()
    {
        if(this.wet()) { this.splash(1); return }
        this.play([ 'explosion-1', 'explosion-2' ], { volume: 0.7, rate: rand(0.9, 1.2) })
    }
    // the jet through the name: the biggest one, with a low rumble after it
    blast()
    {
        this.play('explosion-1', { volume: 0.9, rate: 0.75, delay: 0.05 })
        this.play('rumble', { volume: 0.55, delay: 0.12 })
    }
    // a crate's fuse (his triggerClick)
    crate() { this.play('trigger', { volume: 0.8, rate: rand(0.7, 2) }) }
    splash(k = 1)
    {
        if(!this.gate('splash', 250)) return
        this.play('splash', { volume: 0.25 + k * 0.3, rate: rand(0.9, 1.05) })
        this.play('splash-small', { volume: 0.2 * k, rate: rand(0.85, 1), delay: 0.35 })
    }
    // J: the jet is called (JetTaxi.js)
    call() { if(!this.gate('call', 600)) return; this.play('ping', { volume: 0.2, rate: 1.2 }); this.play('message', { volume: 0.14, delay: 0.12 }) }
    // the jet's rope: paid out, caught, let go of, climbed up into the cockpit
    rope(what = 'grab')
    {
        if(what === 'drop') this.play('swoosh-in', { volume: 0.2, rate: 0.7 })
        else if(what === 'grab') { this.play('sail', { volume: 0.25, rate: 1.3 }); this.play('clunk', { volume: 0.12, rate: 1.2, delay: 0.05 }) }
        else if(what === 'go') this.play('swoosh-out', { volume: 0.3 })
        else if(what === 'in') this.play('canopy', { volume: 0.3, rate: 0.9 })
    }
    // the gear going down (a hiss and a lock) or coming up
    gear(down = true)
    {
        this.play('piston', { volume: 0.3, rate: down ? 0.75 : 0.95 })
        if(down) this.play('clunk', { volume: 0.1, rate: 0.8, delay: 0.32 })
    }
    // the pirate chest: the lid's hinge, then the lid landing open; brushing through its bushes
    creak() { this.play('creak', { volume: 0.4, rate: rand(0.85, 0.95) }); this.play('land-1', { volume: 0.25, rate: 0.8, delay: 0.6 }) }
    bush() { if(!this.gate('bush', 350)) return; this.play([ 'bush-1', 'bush-2' ], { volume: 0.22, rate: rand(0.9, 1.1) }) }
    // the mailbox: its metal flap, then the letter
    mail() { this.play('flap', { volume: 0.35, rate: 0.9 }); this.play('page', { volume: 0.35, delay: 0.18 }) }
    // a door: the latch; the walk toward it; the white light
    door(what = 'latch')
    {
        if(what === 'latch') this.play('latch', { volume: 0.4, rate: rand(0.95, 1.05) })
        else if(what === 'rise') this.play('rise', { volume: 0.25 })
        else if(what === 'flash') { if(this.gate('flash', 300)) this.play('flash', { volume: 0.25 }) }
    }
    // the hangar's roll-up door (dur s) and its office door
    rollDoor(dur = 1.3) { this.play('roll-door', { volume: 0.3, rate: 1.58 / Math.max(0.6, dur) }); this.play('roll-stop', { volume: 0.25, delay: dur }) }
    // the round map's closeness cue: silent far out, quicker and brighter on top of the place
    ping(k = 0) { if(k < 0.25) return; this.play('ping', { volume: 0.03 + k * 0.08, rate: 0.9 + k * 0.4 }) }
    // a place found, and a message from Oscar
    found() { this.play('found', { volume: 0.3 }) }
    message() { if(!this.gate('message', 400)) return; this.play('message', { volume: 0.22 }) }

    // anything still calling the old synth: a soft click, never a raw tone or noise
    tone({ peak = 0.1, delay = 0 } = {}) { if(this.gate('tone', 80)) this.play('click', { volume: Math.min(0.2, peak * 1.5), delay }) }
    burst() {}

    // the speaker in My Room: his music (CC0), streamed when it is switched on
    radio(on)
    {
        if(on && !this.radioEl)
        {
            const el = this.radioEl = new Audio(DIR + 'music.mp3')
            el.loop = true; el.preload = 'none'; el.volume = 0.3
            el.muted = this.muted || document.visibilityState === 'hidden'
        }
        this.radioOn = on
        if(!this.radioEl) return
        if(on && !this.muted) this.radioEl.play().catch(() => {})
        else this.radioEl.pause()
    }

    // ---------------------------------------------------------------- loops
    // a loop's gain and rate move toward their targets; it starts the first time it is wanted
    loop(name, volume, rate = 1, up = 0.1, down = 0.4, bus = null)
    {
        let L = this.loops[name]
        if(!L)
        {
            if(volume < 0.002) return
            const buf = this.buffers[name]; if(!buf) { this.decode(name); return }
            const c = this.ctx, src = c.createBufferSource(), g = c.createGain()
            src.buffer = buf; src.loop = true; g.gain.value = 0
            src.connect(g).connect(bus === 'amb' ? this.amb : this.out); src.start(c.currentTime, Math.random() * buf.duration)
            L = this.loops[name] = { src, gain: g, v: 0 }
        }
        const t = this.ctx.currentTime
        L.gain.gain.setTargetAtTime(volume, t, volume > L.v ? up : down)
        L.src.playbackRate.setTargetAtTime(clamp(rate * this.rateScale, 0.25, 4), t, 0.2)
        L.v = volume
    }

    // the edge of the island: the nearest water within 48 m (his waves follow the distance to the terrain's side)
    shoreDistance(p)
    {
        const st = this.game.stage, sea = this.sea()
        if(!st || !st.height) return 60
        if(st.height(p.x, p.z) < sea) return 0
        for(let r = 8; r <= 48; r += 8)
            for(let i = 0; i < 12; i++)
            {
                const a = i / 12 * Math.PI * 2
                if(st.height(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r) < sea) return r
            }
        return 60
    }
    sea() { const w = this.game.water; return w && w.surfaceElevation !== undefined ? w.surfaceElevation : - 0.4 }
    // over open water: where a splash replaces a boom
    wet()
    {
        const g = this.game, st = g.stage
        const p = g.mode === 'fly' && g.jet ? g.jet.position : g.mode === 'glide' && g.glider && g.glider.position ? g.glider.position : g.view && g.view.focusPoint && g.view.focusPoint.position
        return !!(p && st && st.height && st.height(p.x, p.z) < this.sea() - 0.3 && p.y < this.sea() + 6)
    }

    update()
    {
        const g = this.game
        if(!this.rest && (!g.reveal || g.reveal.skip || g.reveal.step >= 2)) this.loadRest()
        const mode = g.mode
        if(!this.ctx || this.ctx.state !== 'running') { this.mode = mode; return }

        // getting in and out: the truck's door, the jet's canopy, the glider's sail
        if(mode !== this.mode)
        {
            const was = this.mode
            if(mode === 'drive' || was === 'drive' && mode === 'foot') this.play('car-door', { volume: 0.3, rate: mode === 'drive' ? 1 : 1.08 })
            else if(mode === 'fly' || was === 'fly' && mode === 'foot') this.play('canopy', { volume: 0.3, rate: mode === 'fly' ? 0.9 : 1.1 })
            if(mode === 'glide') this.play('sail', { volume: 0.4 })
            this.mode = mode
        }

        const room = !!(g.room && g.room.bg)
        const drive = mode === 'drive', fly = mode === 'fly', glide = mode === 'glide'
        const focus = g.view && g.view.focusPoint ? g.view.focusPoint.position : null

        // ---- the truck (his Player.js onPlaying, only while you drive it)
        const v = g.physicalVehicle || {}, P = g.player || {}, act = g.inputs && g.inputs.actions
        const accRaw = drive ? Math.abs(P.accelerating || 0) : 0, boostRaw = drive ? P.boosting || 0 : 0
        const acc = accRaw * 0.5, boosting = boostRaw + 1, xz = drive ? v.xzSpeed || 0 : 0
        const tc = !drive && g.truckCall ? g.truckCall.engine(focus) : null          // the empty truck driving itself to you (TruckCall.js)
        this.loop('engine', drive ? Math.max(0.05, acc * boosting * 0.8) : tc ? tc.vol : 0, tc ? tc.rate : remap(acc * boosting, 0, 1, 0.6, 1.1), 0.1, 0.4)
        const spin = clamp(xz * 0.1, 0, 1)
        this.loop('spin', spin * 0.3, 1 + spin, 0.1, 0.4)
        this.loop('energy', (0.5 + accRaw * 0.5) * boostRaw * 0.3, 0.95 + accRaw * 2, 0.1, 1)
        const contact = drive && v.wheels ? v.wheels.inContactCount / 4 : 0
        let pebbles = contact * Math.min(1, xz * 0.1) * 0.25
        const sideways = (1 - Math.abs(v.forwardRatio || 0)) * 0.6
        const rub = drive ? clamp(Math.max(sideways, P.braking || 0) * xz * 0.15 * contact, 0, 1) * 0.4 : 0
        this.loop('rub', rub, 0.8, 0.05, 0.2)
        const honk = act && act.get('honk')
        this.loop('honk', drive && honk && honk.active ? 0.5 : 0, 1, 0.02, 0.05)

        // ---- the jet: the engine with the throttle, the afterburner, the air, the wheels on the runway
        const s = g.jet && g.jet.state, jv = fly && s ? s.v || 0 : 0
        const thr = fly && s ? s.thr || 0 : 0, burn = fly && s && !s.ground && act && act.get('boost') && act.get('boost').active
        // the empty jet flying itself (JetTaxi.js: on its way to you, or home), by its distance
        const away = !fly && g.jet && g.jet.auto && focus ? Math.pow(remap(g.jet.position.distanceTo(focus), 12, 180, 1, 0), 2) : 0
        this.loop('jet', fly ? 0.06 + thr * 0.16 + (burn ? 0.03 : 0) : away * 0.2, fly ? 0.72 + thr * 0.38 + Math.min(1, jv / 100) * 0.12 : 0.85, 0.25, 0.5)
        this.loop('burner-loop', burn ? 0.12 : 0, 1, 0.1, 0.35)
        if(fly && s && s.ground && !g.jet.floating) pebbles = Math.max(pebbles, Math.min(1, jv * 0.06) * 0.22)
        this.loop('pebbles', pebbles, 1, 0.1, 0.25)

        // ---- the glider: the air and the sail
        const gs = glide && g.glider ? g.glider.s : null, gv = gs ? gs.v || 0 : 0
        this.loop('cloth', glide ? 0.25 + Math.min(1, gv / 25) * 0.3 : 0, 0.9 + Math.min(1, gv / 40) * 0.3, 0.2, 0.5)
        const air = fly ? Math.pow(Math.min(1, jv / 90), 2) * 0.35 : glide ? Math.pow(Math.min(1, gv / 30), 2) * 0.3 : away * 0.25
        this.loop('rush', air, 0.75 + Math.min(1, (fly ? jv / 90 : gv / 30)) * 0.6, 0.3, 0.6)

        // ---- the island (his Audio.js ambiants), quiet indoors
        const night = g.look && g.look.nightUniform ? g.look.nightUniform.value : 0
        const outside = !room
        // indoors the same ambience is heard through the walls: low-passed near 1 kHz and about 10 dB down, over 0.6 s
        { const t = this.ctx.currentTime; this.ambLP.frequency.setTargetAtTime(room ? 1000 : 20000, t, 0.2); this.amb.gain.setTargetAtTime(room ? 0.316 : 1, t, 0.2) }
        // the weather (Weather.js): his rain loop, fading in from a drizzle and giving way to snow, and his wind, rising
        // with the weather's own; birds, gulls and crickets keep quiet while it pours
        const W = g.weather && g.weather.now || {}, wr = W.rain || 0, ws = W.snow || 0, wst = W.storm || 0
        const hush = 1 - clamp(remap(wr, 0.2, 0.8, 0, 1) + wst, 0, 1)
        this.loop('rain', remap(wr, 0.1, 0.6, 0, 1) * remap(ws, 0, 0.6, 1, 0), 1, 2, 3, 'amb')
        this.loop('wind', Math.max(fly || glide ? 0.05 : 0.1, Math.pow(remap(W.wind || 0, 0.3, 1, 0, 1), 3) * 0.7), 1, 1.5, 1.5, 'amb')
        this.loop('crickets', night * 0.55 * hush, 1, 4, 4, 'amb')
        this.shoreT -= g.ticker.delta
        if(this.shoreT <= 0 && focus) { this.shoreT = 0.4; this.shore = fly || glide ? 60 : this.shoreDistance(focus) }
        let waves = outside ? Math.pow(remap(this.shore, 0, 40, 1, 0.1), 2) * 0.7 * (this.shore >= 60 ? 0 : 1) : 0
        if(fly && g.jet && g.jet.floating) waves = 0.6
        this.loop('waves', waves, 1, 1, 1.5)
        if(this.radioEl) { const want = this.radioOn && room && !this.muted; if(want && this.radioEl.paused) this.radioEl.play().catch(() => {}); else if(!want && !this.radioEl.paused) this.radioEl.pause() }

        // the blimp's engines, when it passes near
        const blimp = g.sky && g.sky.blimp
        if(blimp && focus && outside)
        {
            const d = blimp.position.distanceTo(focus)
            this.loop('propeller', Math.pow(remap(d, 20, 110, 1, 0), 2) * 0.22, 0.55, 1, 1)
        }

        // birds by day, an owl at night, the rooster when night ends, gulls near the shore (his timings)
        const dt = g.ticker.delta, A = this.ambient, isNight = night > 0.5
        const around = () => ({ pan: (Math.random() < 0.5 ? - 1 : 1) * rand(0.3, 0.7) })
        // a storm's far rumbles between the flashes (his Lightnings.js plays distant thunder on its own too)
        if(wst > 0.5 && (A.rumble = (A.rumble ?? rand(8, 20)) - dt) <= 0) { A.rumble = rand(14, 34); this.thunder(rand(5, 9), false) }
        if(!fly && !glide && this.rest)
        {
            if((A.bird -= dt) <= 0)
            {
                A.bird = rand(0.5, 5.5)
                if(!isNight && Math.random() < 0.5 * hush) this.play(n('bird', 6), { volume: rand(0.2, 0.5) * (night < 0.2 ? 1 : 0.5), rate: rand(1, 1.7), bus: 'amb', ...around() })
            }
            if((A.owl -= dt) <= 0) { A.owl = rand(30, 90); if(isNight && Math.random() < 0.5) this.play('owl', { volume: rand(0.2, 0.45), rate: rand(1, 1.3), bus: 'amb', ...around() }) }
            if((A.gulls -= dt) <= 0) { A.gulls = rand(20, 50); if(!isNight && this.shore < 25 && Math.random() < 0.4 * hush) this.play('gulls', { volume: rand(0.12, 0.25), rate: rand(0.95, 1.1), bus: 'amb', ...around() }) }
            if(A.wasNight && !isNight) this.play('rooster', { volume: rand(0.1, 0.3), bus: 'amb', ...around() })
        }
        A.wasNight = isNight
    }
}
