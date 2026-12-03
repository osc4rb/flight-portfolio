/* Weather.js — the island's sky follows the visitor's own. On by default; ?sky=off keeps Look's 8-minute cycle (Game.js),
   ?time= still pins the hour.
   - Clock: the visitor's local time sets Look's progress, keyed to the day's sunrise and sunset (dawn peaks at sunrise,
     dusk at sunset, full night from an hour after sunset to an hour and a half before sunrise).
   - Place, without a prompt: the time zone's city (Intl, e.g. America/Denver → Denver) is looked up on Open-Meteo's
     geocoder, keeping only a result in that same time zone. ?sky=gps asks the browser for the position instead (its own
     prompt), rounded to 0.1° (about 11 km) before it leaves the page.
   - Weather: Open-Meteo's current conditions (keyless) and the day's sunrise and sunset, every 15 minutes.
   Nothing is stored. The only requests go to Open-Meteo, carrying a city name or rounded coordinates.
   What it changes: cloud greys and dims the light, fog pulls the fog in, rain and snow fall as his RainLines (folio-2025,
   Bruno Simon, MIT: the geometry and vertex shader are his, the snow is his short slow lines), a storm adds lightning,
   and dark rain turns the lamps on.
   Debug: ?weather=clear|cloud|fog|drizzle|rain|storm|snow forces the conditions (no request), ?clock=HH:MM the time,
   ?sunrise=HH:MM&sunset=HH:MM the day. */
import * as THREE from 'three/webgpu'
import { attribute, Fn, mod, step, fract, uniform, vec2, vec3, color } from 'three/tsl'
import { Game } from '../engine/Game.js'
import { MeshDefaultMaterial } from '../engine/Materials/MeshDefaultMaterial.js'

const API = 'https://api.open-meteo.com/v1/forecast'
const GEO = 'https://geocoding-api.open-meteo.com/v1/search'
const REFRESH = 15 * 60 * 1000
const clamp01 = (v) => Math.min(1, Math.max(0, v))
const remap = (v, a, b, c, d) => c + (d - c) * clamp01((v - a) / (b - a))

// forced conditions for ?weather=
const FORCED = {
    clear:   {},
    cloud:   { cloud: 0.9, wind: 0.3 },
    fog:     { cloud: 0.6, fog: 1 },
    drizzle: { cloud: 0.85, rain: 0.3, wind: 0.2 },
    rain:    { cloud: 0.95, rain: 0.75, wind: 0.45 },
    storm:   { cloud: 1, rain: 1, storm: 1, wind: 0.85 },
    snow:    { cloud: 0.85, snow: 0.8, wind: 0.2 },
}

// WMO weather code (Open-Meteo's weather_code) → the same fields
function fromCode(code)
{
    if(code <= 0) return {}
    if(code === 1) return { cloud: 0.2 }
    if(code === 2) return { cloud: 0.5 }
    if(code === 3) return { cloud: 0.9 }
    if(code === 45 || code === 48) return { cloud: 0.6, fog: 1 }
    if(code >= 51 && code <= 57) return { cloud: 0.85, rain: 0.2 + (code % 10 - 1) * 0.05 }
    if(code >= 61 && code <= 67) return { cloud: 0.95, rain: { 61: 0.45, 63: 0.7, 65: 1, 66: 0.55, 67: 0.9 }[code] ?? 0.6 }
    if(code >= 71 && code <= 77) return { cloud: 0.85, snow: { 71: 0.4, 73: 0.7, 75: 1, 77: 0.3 }[code] ?? 0.5 }
    if(code >= 80 && code <= 82) return { cloud: 0.9, rain: [ 0.5, 0.75, 1 ][code - 80] }
    if(code === 85 || code === 86) return { cloud: 0.9, snow: code === 85 ? 0.5 : 0.9 }
    if(code >= 95) return { cloud: 1, rain: 0.9, storm: 1 }
    return {}
}

const hhmm = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : null }
const param = (k) => new URLSearchParams(location.search).get(k)

export class Weather
{
    constructor()
    {
        this.game = Game.getInstance()
        const sky = param('sky') || 'local'
        this.forced = FORCED[param('weather')] || null
        this.clockOverride = hhmm(param('clock'))
        // sunrise and sunset in local minutes; a mid-latitude guess until the forecast gives the real ones
        this.sunrise = hhmm(param('sunrise')) ?? 6 * 60 + 45
        this.sunset = hhmm(param('sunset')) ?? 18 * 60
        this.fixedSun = param('sunrise') !== null || param('sunset') !== null
        this.target = { cloud: 0, fog: 0, rain: 0, snow: 0, storm: 0, wind: 0, ...(this.forced || {}) }
        this.now = { ...this.target }
        this.flash = 0; this.nextFlash = 4

        const look = this.game.look
        if(sky === 'local' || sky === 'gps' || this.clockOverride !== null) look.clock = () => this.progress()
        const update = look.update.bind(look)
        look.update = () => { update(); this.apply() }            // after Look sets its colours, every tick

        this.setRain()
        if(!this.forced && (sky === 'local' || sky === 'gps')) this.locate(sky === 'gps')
    }

    // ---------------------------------------------------------------- clock → Look.progress
    // anchors in local minutes, unwrapped so progress only grows across one turn from 1.5 h before sunrise
    progress()
    {
        const d = new Date(), r = this.sunrise, s = Math.max(this.sunset, r + 150)
        let t = this.clockOverride ?? d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60
        const start = r - 90
        t = ((t - start) % 1440 + 1440) % 1440 + start
        const A = [ [ r - 90, 0.82 ], [ r, 0.92 ], [ r + 60, 1.0 ], [ s - 60, 1.5 ], [ s, 1.6 ], [ s + 60, 1.7 ], [ r - 90 + 1440, 1.82 ] ]
        for(let i = 0; i < A.length - 1; i++)
            if(t >= A[i][0] && t <= A[i + 1][0]) return (A[i][1] + (A[i + 1][1] - A[i][1]) * (t - A[i][0]) / (A[i + 1][0] - A[i][0])) % 1
        return 0.25
    }

    // ---------------------------------------------------------------- place and weather (Open-Meteo, keyless)
    async locate(gps)
    {
        try
        {
            let lat, lon
            if(gps && navigator.geolocation)
            {
                const p = await new Promise((ok, no) => navigator.geolocation.getCurrentPosition(ok, no, { maximumAge: 3600e3, timeout: 15e3 }))
                lat = p.coords.latitude; lon = p.coords.longitude
            }
            else
            {
                const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
                const city = zone.includes('/') ? zone.split('/').pop().replace(/_/g, ' ') : ''
                if(!city) return
                const r = await fetch(`${GEO}?name=${encodeURIComponent(city)}&count=10&language=en&format=json`).then(r => r.json())
                const hit = (r.results || []).find(x => x.timezone === zone)
                if(!hit) return
                lat = hit.latitude; lon = hit.longitude
            }
            this.coords = [ Math.round(lat * 10) / 10, Math.round(lon * 10) / 10 ]
            await this.fetchWeather()
            this.timer = setInterval(() => this.fetchWeather(), REFRESH)
        }
        catch(e) { /* no place, no weather: the clock alone */ }
    }

    async fetchWeather()
    {
        const [ lat, lon ] = this.coords
        const url = `${API}?latitude=${lat}&longitude=${lon}&current=weather_code,cloud_cover,visibility,wind_speed_10m&daily=sunrise,sunset&timezone=auto&forecast_days=1`
        try
        {
            const r = await fetch(url).then(r => r.json()), c = r.current || {}
            const w = fromCode(c.weather_code ?? 0)
            this.target = {
                cloud: Math.max(w.cloud || 0, (c.cloud_cover ?? 0) / 100 * 0.9),
                fog: Math.max(w.fog || 0, c.visibility != null ? remap(c.visibility, 5000, 500, 0, 1) : 0),
                rain: w.rain || 0, snow: w.snow || 0, storm: w.storm || 0,
                wind: remap(c.wind_speed_10m ?? 0, 5, 50, 0, 1),
            }
            this.code = c.weather_code
            const d = r.daily || {}, mins = (iso) => iso ? hhmm(iso.slice(11, 16)) : null
            if(!this.fixedSun && d.sunrise && d.sunset && mins(d.sunrise[0]) !== null)
            {
                // the forecast's times are in the place's own zone; shift them into the visitor's clock
                const shift = - new Date().getTimezoneOffset() - (r.utc_offset_seconds ?? 0) / 60
                this.sunrise = mins(d.sunrise[0]) + shift; this.sunset = mins(d.sunset[0]) + shift
            }
        }
        catch(e) { /* keep the last conditions */ }
    }

    // ---------------------------------------------------------------- rain and snow: his RainLines
    setRain()
    {
        const N = 2 ** 11, pos = new Float32Array(N * 12), off = new Float32Array(N * 8), rnd = new Float32Array(N * 4), idx = new Uint16Array(N * 6)
        for(let i = 0; i < N; i++)
        {
            const x = Math.random(), z = Math.random(), r = Math.random()
            for(let v = 0; v < 4; v++)
            {
                pos.set([ x, 0, z ], (i * 4 + v) * 3)
                off.set([ v === 0 || v === 1 ? 1 : 0, v === 0 || v === 3 ? 1 : 0 ], (i * 4 + v) * 2)
                rnd[i * 4 + v] = r
            }
            idx.set([ i * 4, i * 4 + 3, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 ], i * 6)
        }
        const g = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        g.setAttribute('offset', new THREE.Float32BufferAttribute(off, 2))
        g.setAttribute('random', new THREE.Float32BufferAttribute(rnd, 1))
        g.index = new THREE.Uint16BufferAttribute(idx, 1)

        const R = this.rain = {
            thickness: uniform(0.015), elevation: uniform(20), incline: uniform(0.2), size: uniform(60), center: uniform(vec2()),
            length: uniform(2), localTime: uniform(0), visibleRatio: uniform(0), speed: 0.25,
        }
        const m = new MeshDefaultMaterial({ colorNode: color('#ffffff'), normalNode: vec3(0, 1, 0), transparent: true, hasCoreShadows: true, hasDropShadows: false, hasLightBounce: false, hasFog: false, hasWater: false })
        m.positionNode = Fn(() =>
        {
            const p = attribute('position').toVar(), o = attribute('offset'), random = attribute('random'), tangent = vec2(0.707, - 0.707)
            p.xz.mulAssign(R.size); p.xz.subAssign(R.center)
            const half = R.size.mul(0.5)
            p.x.assign(mod(p.x.add(half), R.size).sub(half)); p.z.assign(mod(p.z.add(half), R.size).sub(half))
            p.xz.addAssign(R.center)
            p.xz.addAssign(tangent.mul(o.x.mul(R.thickness)))
            const progress = R.localTime.add(random).mod(1)
            p.y.assign(R.elevation.add(R.length))
            p.y.subAssign(R.length.mul(o.y.oneMinus()))
            p.y.subAssign(progress.mul(R.elevation.add(R.length)))
            p.y.assign(p.y.clamp(0, R.elevation))
            p.y.addAssign(step(R.visibleRatio, fract(random.mul(99))).mul(99))       // hidden lines go far overhead
            p.xz.addAssign(tangent.mul(p.y.mul(R.incline).mul(- 1)))
            return p
        })()
        m.isMeshDefault = true
        const mesh = R.mesh = new THREE.Mesh(g, m)
        mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.userData.keepMaterial = true; mesh.visible = false
        this.game.scene.add(mesh)
    }

    // ---------------------------------------------------------------- after Look.update: weather over the time of day
    apply()
    {
        const g = this.game, look = g.look, dt = Math.min(g.ticker.delta || 0, 0.1)
        const k = 1 - Math.exp(- dt / 3)                          // conditions ease over a few seconds
        for(const key in this.now) this.now[key] += ((this.target[key] || 0) - this.now[key]) * k
        const { cloud, fog, rain, snow, storm, wind } = this.now
        const inRoom = !!(g.room && g.room.bg)
        const L = look.lighting, F = look.fog

        // rain and snow, around the camera's focus (his RainLines.update)
        const R = this.rain, fall = inRoom ? 0 : Math.max(rain, snow), snowy = 1 - Math.pow(1 - clamp01(snow / Math.max(fall, 1e-3)), 4)
        R.visibleRatio.value = fall * fall
        R.mesh.visible = R.visibleRatio.value > 1e-5
        if(R.mesh.visible)
        {
            const f = g.view.focusPoint.smoothedPosition, fly = look.flying
            R.size.value = Math.max(40, (g.view.optimalArea.radius || 30) * 2) * (fly ? 2.5 : 1) * (1 - 0.45 * snowy)    // flakes closer together
            R.center.value.set(f.x, f.z)
            R.mesh.position.y = fly ? Math.max(- 0.3, f.y - 25) : - 0.3
            R.elevation.value = fly ? 50 : 20
            R.length.value = THREE.MathUtils.lerp(remap(rain, 0, 1, 1, 3), 0.12, snowy)
            R.thickness.value = THREE.MathUtils.lerp(0.02, 0.12, snowy)
            R.speed = THREE.MathUtils.lerp(remap(rain, 0, 1, 0.2, 0.4), 0.05, snowy)
            R.incline.value = remap(wind, 0, 1, 0.1, 0.4) * (1 - snowy * 0.5)
            R.localTime.value += dt * R.speed
        }
        if(inRoom) return

        // cloud: the light dims and loses its colour, shadows go soft, the sky greys
        const grey = (c, a, dark) => { const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; c.lerp(new THREE.Color(l, l, l * 1.04).multiplyScalar(dark), a) }
        const wet = Math.max(rain, snow * 0.5)
        L.intensityUniform.value *= 1 - 0.3 * cloud - 0.15 * wet
        grey(L.colorUniform.value, 0.65 * cloud, 1)
        // shade = colour × shadowColor, lit = colour × light × intensity: an overcast sky brings the two together (soft shadows)
        L.shadowColor.value.lerp(L.colorUniform.value.clone().multiplyScalar(L.intensityUniform.value * 0.8), 0.7 * cloud)
        grey(F.colorA.value, 0.75 * cloud, 1 - 0.25 * wet + 0.1 * snow)
        grey(F.colorB.value, 0.75 * cloud, 1 - 0.3 * wet + 0.1 * snow)

        // fog: the far edge comes in to a few tens of metres; the colour pales
        if(fog > 0.001)
        {
            const d = g.view.camera.position.distanceTo(g.view.focusPoint.smoothedPosition)
            const far = look.flying ? 140 : d + 22, near = look.flying ? 20 : d * 0.55
            F.far.value = THREE.MathUtils.lerp(F.far.value, far, fog)
            F.near.value = THREE.MathUtils.lerp(F.near.value, near, fog)
            const pale = (c) => { const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; c.lerp(new THREE.Color(l, l, l).multiplyScalar(1.15), 0.6 * fog) }
            pale(F.colorA.value); pale(F.colorB.value)
        }

        // dark rain or a storm turns the lamps (and the truck and jet lights) on
        look.nightUniform.value = Math.max(look.nightUniform.value, clamp01(cloud * wet * 0.8 + storm * 0.3))

        // lightning: a double flicker every 5 to 18 s in a storm
        if(storm > 0.5)
        {
            this.nextFlash -= dt
            if(this.nextFlash <= 0) { this.flash = 1; this.second = 0.12; this.nextFlash = 5 + Math.random() * 13 }
            if(this.second > 0 && (this.second -= dt) <= 0) this.flash = Math.max(this.flash, 0.8)
        }
        if(this.flash > 0.001)
        {
            L.intensityUniform.value += this.flash * 1.6
            F.colorA.value.lerp(new THREE.Color('#e8ecff'), this.flash * 0.6); F.colorB.value.lerp(new THREE.Color('#c8d0ff'), this.flash * 0.5)
            this.flash *= Math.exp(- dt * 9)
        }
    }
}
