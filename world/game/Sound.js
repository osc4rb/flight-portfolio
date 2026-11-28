/* Sound.js — every sound in the world is made here with WebAudio, from oscillators and noise. No sound files, so
   nothing to license. The context starts on the first key or tap (browsers require a gesture). N toggles mute; the
   choice is kept in localStorage on this device only.
   One-shots: steps (by surface: grass, paved, floor boards, sand), jump, land, coin (rising with a streak), talk blips
   (one voice per person), pop, hit, honk, brick clonk, chime, the opening reveal, the truck's spring squeaks on a
   landing, a lantern's metal clink. Loops: truck engine, wheels on the ground and the brake rub (his Player.js
   wheelsOnFloor group, measured), jet engine, wind. */
import { Game } from '../engine/Game.js'

const KEY = 'world-sound'

export class Sound
{
    constructor()
    {
        this.game = Game.getInstance()
        this.muted = localStorage.getItem(KEY) === 'off'
        this.ctx = null
        this.streak = { n: 0, t: 0 }
        this.last = {}
        const start = () => this.start()
        addEventListener('pointerdown', start, { once: false, capture: true })
        addEventListener('keydown', start, { once: false, capture: true })
        addEventListener('keydown', e => { if(e.code === 'KeyN' && !e.repeat && !/input|textarea/i.test(e.target.tagName)) this.toggle() })
        this.game.ticker.events.on('tick', () => this.update(), 9.5)
    }

    start()
    {
        if(this.ctx) { if(this.ctx.state === 'suspended') this.ctx.resume(); return }
        const AC = window.AudioContext || window.webkitAudioContext; if(!AC) return
        const c = this.ctx = new AC()
        this.out = c.createDynamicsCompressor(); this.out.threshold.value = - 14; this.out.ratio.value = 4
        this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.8
        this.out.connect(this.master).connect(c.destination)
        // one second of white noise, reused by every noisy sound
        this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate)
        const d = this.noise.getChannelData(0); for(let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
        this.setLoops()
        this.game.hud && this.game.hud.sound(this.muted)
    }

    toggle()
    {
        this.muted = !this.muted
        localStorage.setItem(KEY, this.muted ? 'off' : 'on')
        if(this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.05)
        this.game.hud && this.game.hud.sound(this.muted)
    }

    get ok() { return this.ctx && this.ctx.state === 'running' && !this.muted }
    // rate limit per sound name
    gate(name, ms) { const n = performance.now(); if(n - (this.last[name] || 0) < ms) return false; this.last[name] = n; return true }

    // ---------------------------------------------------------------- building blocks
    env(gain, t, a, peak, d)
    {
        gain.gain.setValueAtTime(0.0001, t)
        gain.gain.exponentialRampToValueAtTime(peak, t + a)
        gain.gain.exponentialRampToValueAtTime(0.0001, t + a + d)
    }

    tone({ type = 'sine', f0 = 440, f1 = f0, a = 0.005, d = 0.15, peak = 0.3, delay = 0, pan = 0, dest = this.out })
    {
        if(!this.ctx) return                    // before the first click there is no audio yet
        const c = this.ctx, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain()
        o.type = type; o.frequency.setValueAtTime(f0, t); if(f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + a + d)
        this.env(g, t, a, peak, d)
        let node = o.connect(g)
        if(pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; node = node.connect(p) }
        node.connect(dest)
        o.start(t); o.stop(t + a + d + 0.05)
    }

    burst({ type = 'lowpass', f0 = 800, f1 = f0, q = 1, a = 0.003, d = 0.12, peak = 0.3, delay = 0, rate = 1 })
    {
        const c = this.ctx, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
        s.buffer = this.noise; s.playbackRate.value = rate; s.loop = true
        f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if(f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + a + d)
        this.env(g, t, a, peak, d)
        s.connect(f).connect(g).connect(this.out)
        s.start(t, Math.random() * 0.8); s.stop(t + a + d + 0.05)
    }

    // ---------------------------------------------------------------- one-shots
    // a footstep, once per stride (Walker's cadence makes the walking loop). Pitch and level follow the speed; grass is
    // the softest, paved ground a sharp tap, floor boards a hollow knock, sand a dry crunch
    step(run, surface = 'grass', speed = run ? 5.2 : 2.6)
    {
        if(!this.ok) return
        const k = Math.min(1, speed / 5.2), r = (0.88 + k * 0.24) * (0.94 + Math.random() * 0.12), loud = 0.65 + k * 0.5
        if(surface === 'paved')
        {
            this.burst({ type: 'bandpass', f0: 2600 * r, f1: 1100 * r, q: 1.4, d: 0.045, peak: 0.085 * loud })
            this.tone({ type: 'sine', f0: 170 * r, f1: 85, d: 0.045, peak: 0.07 * loud })
        }
        else if(surface === 'floor')
        {
            this.tone({ type: 'triangle', f0: 230 * r, f1: 150 * r, d: 0.07, peak: 0.06 * loud })
            this.burst({ type: 'bandpass', f0: 1500 * r, q: 2, d: 0.03, peak: 0.05 * loud })
        }
        else if(surface === 'sand') this.burst({ type: 'lowpass', f0: 1300 * r, f1: 400 * r, q: 0.6, d: 0.09, peak: 0.06 * loud, rate: 0.7 })
        else
        {
            this.burst({ type: 'bandpass', f0: 1000 * r, f1: 380 * r, q: 0.8, d: 0.07, peak: 0.05 * loud })
            this.tone({ type: 'sine', f0: 95 * r, f1: 55, d: 0.05, peak: 0.035 * loud })
        }
    }
    jump() { if(!this.ok) return; this.tone({ type: 'triangle', f0: 260, f1: 620, a: 0.005, d: 0.16, peak: 0.16 }); this.burst({ type: 'highpass', f0: 2000, d: 0.08, peak: 0.05 }) }
    land(k = 0.5)
    {
        if(!this.ok) return
        this.tone({ type: 'sine', f0: 140, f1: 45, d: 0.18 + k * 0.1, peak: 0.15 + k * 0.25 })
        this.burst({ type: 'lowpass', f0: 900, f1: 200, d: 0.15 + k * 0.1, peak: 0.08 + k * 0.15 })
    }
    coin()
    {
        if(!this.ok) return
        const now = performance.now()
        this.streak.n = now - this.streak.t < 2500 ? Math.min(this.streak.n + 1, 12) : 0; this.streak.t = now
        const base = 988 * Math.pow(2, this.streak.n / 12)
        this.tone({ type: 'square', f0: base, d: 0.07, peak: 0.07 })
        this.tone({ type: 'square', f0: base * 1.335, d: 0.28, peak: 0.07, delay: 0.07 })
        this.tone({ type: 'sine', f0: base * 2, d: 0.3, peak: 0.05, delay: 0.07 })
    }
    // a talking blip: each person has a voice (base pitch); vowels go a little higher
    blip(voice = 1, ch = 'a')
    {
        if(!this.ok || !this.gate('blip', 45)) return
        const vowel = /[aeiouy]/i.test(ch), f = 210 * voice * (vowel ? 1.18 : 1) * (0.94 + Math.random() * 0.12)
        this.tone({ type: 'triangle', f0: f, f1: f * 0.92, a: 0.004, d: 0.05, peak: 0.09 })
    }
    pop(up = true) { if(!this.ok) return; this.tone({ type: 'sine', f0: up ? 420 : 700, f1: up ? 900 : 300, a: 0.004, d: 0.09, peak: 0.14 }) }
    tick() { if(!this.ok || !this.gate('tick', 60)) return; this.tone({ type: 'sine', f0: 1500, f1: 1200, a: 0.002, d: 0.03, peak: 0.04 }) }
    hit(k = 0.5)
    {
        if(!this.ok || !this.gate('hit', 90)) return
        this.tone({ type: 'sine', f0: 110, f1: 40, d: 0.2 + k * 0.2, peak: 0.12 + k * 0.3 })
        this.burst({ type: 'lowpass', f0: 2400, f1: 300, d: 0.12 + k * 0.15, peak: 0.08 + k * 0.25 })
    }
    clonk(k = 0.5)
    {
        if(!this.ok || !this.gate('clonk', 35)) return
        const f = 300 + Math.random() * 180
        this.tone({ type: 'square', f0: f, f1: f * 0.6, d: 0.06, peak: 0.03 + k * 0.06 })
        this.burst({ type: 'bandpass', f0: 1800, q: 2, d: 0.05, peak: 0.05 + k * 0.1 })
    }
    honk() { if(!this.ok || !this.gate('honk', 250)) return; for(const f of [ 392, 494 ]) this.tone({ type: 'sawtooth', f0: f, a: 0.01, d: 0.32, peak: 0.06 }) }
    // a short rising arpeggio for milestones
    chime() { if(!this.ok) return; [ 523, 659, 784, 1047 ].forEach((f, i) => this.tone({ type: 'triangle', f0: f, d: 0.35, peak: 0.1, delay: i * 0.08 })) }
    // a course gate: two rising notes, higher as the lap goes on
    ring(k = 0) { if(!this.ok) return; const f = 523 * Math.pow(2, k); this.tone({ type: 'triangle', f0: f, d: 0.18, peak: 0.12 }); this.tone({ type: 'triangle', f0: f * 1.5, d: 0.3, peak: 0.1, delay: 0.07 }) }
    // start lights: a low beep per red lamp, a high one for green
    beep(go = false) { if(!this.ok) return; this.tone({ type: 'square', f0: go ? 880 : 440, a: 0.004, d: go ? 0.4 : 0.16, peak: 0.07 }) }
    // afterburner light: a low thump and a rush
    boost() { if(!this.ok) return; this.tone({ type: 'sine', f0: 120, f1: 45, d: 0.4, peak: 0.3 }); this.burst({ type: 'bandpass', f0: 200, f1: 1600, q: 0.8, a: 0.05, d: 0.6, peak: 0.18 }) }
    // the opening: a long rising rush as the ring sweeps out, a soft chord as the island arrives, a low swell under it
    reveal()
    {
        if(!this.ok) return
        this.burst({ type: 'bandpass', f0: 180, f1: 3400, q: 0.7, a: 1.1, d: 1.1, peak: 0.16 })
        this.tone({ type: 'sine', f0: 55, f1: 110, a: 1.2, d: 1, peak: 0.16 })
        ;[ 392, 587, 784, 1175 ].forEach((f, i) => this.tone({ type: 'triangle', f0: f, a: 0.02, d: 1.8, peak: 0.055, delay: 1.25 + i * 0.07 }))
    }
    // the truck's springs when its wheels touch down again (his Player.js spring1 + spring2: played when more than one
    // wheel just touched; volume 0.05 + n x 0.02 and 0.05 + n x 0.1, rate 1-1.1 and 0.9-1.3, anti-spam 1 s and 0.2 s)
    springs(n = 2)
    {
        if(!this.ok) return
        if(this.gate('spring1', 1000))
        {
            const v = 0.05 + n * 0.02, r = 1 + Math.random() * 0.1
            this.tone({ type: 'sine', f0: 1150 * r, f1: 1550 * r, a: 0.01, d: 0.1, peak: v * 0.45 })
            this.tone({ type: 'sine', f0: 1450 * r, f1: 950 * r, a: 0.01, d: 0.12, peak: v * 0.35, delay: 0.08 })
        }
        if(this.gate('spring2', 200))
        {
            const v = 0.05 + n * 0.1, r = 0.9 + Math.random() * 0.4
            for(const [ m, p ] of [ [ 1, 0.5 ], [ 2.76, 0.3 ], [ 5.4, 0.18 ] ]) this.tone({ type: 'triangle', f0: 190 * r * m, f1: 150 * r * m, a: 0.004, d: 0.28, peak: v * 0.3 * p })
            this.burst({ type: 'bandpass', f0: 3200 * r, q: 3, d: 0.04, peak: v * 0.12 })
        }
    }
    // a lantern knocked about (his hitMetal group): a short bright clink, louder with the force (k 0..1)
    metal(k = 0.5)
    {
        if(!this.ok || !this.gate('metal', 100)) return                      // his antiSpam 0.1 s
        const f = 1300 * (0.9 + Math.random() * 0.2)                          // his rate 0.9-1.1
        this.tone({ type: 'triangle', f0: f, f1: f * 0.97, a: 0.002, d: 0.16, peak: 0.03 + k * 0.08 })
        this.tone({ type: 'sine', f0: f * 2.71, a: 0.002, d: 0.09, peak: 0.015 + k * 0.04 })
        this.burst({ type: 'highpass', f0: 3000, d: 0.03, peak: 0.02 + k * 0.05 })
    }
    whoosh() { if(!this.ok) return; this.burst({ type: 'bandpass', f0: 300, f1: 2400, q: 1.2, a: 0.12, d: 0.35, peak: 0.12 }) }
    boom() { if(!this.ok) return; this.tone({ type: 'sine', f0: 90, f1: 28, d: 0.9, peak: 0.5 }); this.burst({ type: 'lowpass', f0: 1800, f1: 120, a: 0.005, d: 0.9, peak: 0.45 }) }

    // ---------------------------------------------------------------- loops
    setLoops()
    {
        const c = this.ctx
        const loop = (filterType, f, q) =>
        {
            const s = c.createBufferSource(), fl = c.createBiquadFilter(), g = c.createGain()
            s.buffer = this.noise; s.loop = true; fl.type = filterType; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0
            s.connect(fl).connect(g).connect(this.out); s.start()
            return { src: s, filter: fl, gain: g }
        }
        // truck: two detuned saws through a lowpass, plus a rumble of filtered noise
        const tg = c.createGain(), tf = c.createBiquadFilter(); tg.gain.value = 0; tf.type = 'lowpass'; tf.frequency.value = 400; tf.Q.value = 3
        const o1 = c.createOscillator(), o2 = c.createOscillator(); o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 50; o2.frequency.value = 25.3
        o1.connect(tf); o2.connect(tf); tf.connect(tg).connect(this.out); o1.start(); o2.start()
        this.truck = { gain: tg, filter: tf, o1, o2 }
        // jet: a bandpassed roar and a thin whine
        this.jet = loop('bandpass', 500, 0.6)
        const wo = c.createOscillator(), wg = c.createGain(); wo.type = 'sine'; wo.frequency.value = 1800; wg.gain.value = 0; wo.connect(wg).connect(this.out); wo.start()
        this.jet.whine = { osc: wo, gain: wg }
        // wind, always there, louder with speed
        this.wind = loop('lowpass', 380, 0.4)
        // his wheelsOnFloor group: pebbles under the rolling wheels, and stones rubbing when the truck brakes or slides
        this.pebbles = loop('bandpass', 900, 0.7)
        this.rub = loop('bandpass', 520, 1.1); this.rub.src.playbackRate.value = 0.8
    }

    update()
    {
        if(!this.ctx || !this.truck) return
        const g = this.game, t = this.ctx.currentTime, set = (p, v, k = 0.08) => p.setTargetAtTime(v, t, k)
        const drive = g.mode === 'drive', fly = g.mode === 'fly'
        // truck
        const v = g.physicalVehicle, acc = Math.abs(g.player.accelerating || 0), boost = g.player.boosting || 0
        const rev = Math.min(1, (v.speed || 0) / 14) * 0.7 + acc * 0.3 + boost * 0.2
        set(this.truck.gain.gain, drive ? 0.05 + rev * 0.07 : 0, 0.15)
        set(this.truck.o1.frequency, 48 + rev * 70); set(this.truck.o2.frequency, 24.3 + rev * 35)
        set(this.truck.filter.frequency, 280 + rev * 900)
        // jet
        const s = g.jet.state, thr = fly ? s.thr + (g.inputs.actions.get('boost').active ? 0.5 : 0) : 0
        set(this.jet.gain.gain, fly ? 0.05 + thr * 0.16 : 0, 0.2); set(this.jet.filter.frequency, 380 + thr * 1400 + s.v * 6)
        set(this.jet.whine.gain.gain, fly ? 0.006 + thr * 0.01 : 0, 0.2); set(this.jet.whine.osc.frequency, 1500 + thr * 1500)
        // wind: a whisper on foot, a rush in the jet
        const speed = fly ? s.v : drive ? v.speed || 0 : (g.walker.speed || 0)
        set(this.wind.gain.gain, 0.012 + Math.min(1, speed / 60) * (fly ? 0.12 : 0.05), 0.4)
        set(this.wind.filter.frequency, 300 + Math.min(1, speed / 60) * 900, 0.4)
        // wheels on the ground (his Player.js, measured): pebbles = in contact x min(1, xzSpeed x 0.1) x 0.25; rub =
        // clamp(max(sideways, braking) x xzSpeed x 0.15 x wheels in contact / 4) x 0.4, up 20/s and down 5/s. His
        // in-air factor reads the height over his flat floor; on our hills the wheels in contact say the same. Scaled
        // for full-level noise (x 0.3), like the other loops here.
        const contact = v.wheels ? v.wheels.inContactCount / 4 : 0, xz = v.xzSpeed || 0
        set(this.pebbles.gain.gain, contact * Math.min(1, xz * 0.1) * 0.25 * 0.3, 0.1)
        set(this.pebbles.filter.frequency, 700 + Math.min(1, xz / 20) * 900, 0.2)
        const sideways = (1 - Math.abs(v.forwardRatio || 0)) * 0.6
        const rub = Math.min(1, Math.max(0, Math.max(sideways, g.player.braking || 0) * xz * 0.15 * contact)) * 0.4 * 0.3
        set(this.rub.gain.gain, rub, rub > this.rub.gain.gain.value ? 1 / 20 : 1 / 5)
        // honk (folio-2025's Player has the H action; its own horn sound is a stub)
        if(drive && g.inputs.actions.get('honk').active) this.honk()
    }
}
