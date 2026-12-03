/* Weather.js — the island's time of day and weather, set from the Menu's Weather page (words: site.js → world.weather).
   - City: any city or town, worldwide; matches from Open-Meteo's geocoder (keyless) show while typing. With a city, Auto time follows that
     city's clock, sunrise and sunset, and Auto weather its current conditions, fetched again just after each quarter hour.
   - Time of day: Auto (default) follows the clock, keyed to sunrise and sunset (dawn peaks at sunrise, dusk at sunset,
     full night from an hour after sunset to an hour and a half before sunrise). Without a city it is the visitor's own
     clock, with sunrise and sunset worked out on the page from the date and a latitude guessed from the time zone's
     daylight saving; no request. Day, Dusk and Night hold the hour.
   - Weather: Auto (default) is the city's weather, and clear without a city. Clear, Cloud, Fog, Rain, Storm and Snow are fixed.
   The Time and Weather choices are kept on this device (localStorage); the city is not kept anywhere. The only requests
   go to Open-Meteo, carrying the typed text or the chosen city's coordinates (a GPS fix rounded to 0.1°, about 11 km), and only while typing a city or once one is set.
   What the weather changes: cloud greys and dims the light, fog pulls the fog in, rain and snow fall as his RainLines
   (folio-2025, Bruno Simon, MIT: the geometry and vertex shader are his, the snow is his short slow lines), snow lies
   in levels by the city's snow depth (patches, then full cover, then roofs, rocks and crowns) and clears within seconds when
   there is less, rain wets the ground, a storm adds lightning, and dark rain turns the lamps on.
   squall() lays a short storm over all of this when the last token drops (Tokens.js); it is never saved.
   URL (testing, not kept): ?sky=off (Look's 8-minute cycle), ?sky=gps (the browser's position as the city, its own
   prompt), ?weather=clear|cloud|fog|drizzle|rain|storm|snow, ?weather=live (the time zone's city), ?clock=HH:MM,
   ?sunrise=HH:MM&sunset=HH:MM; ?time= still pins the hour (Look.js). */
import * as THREE from 'three/webgpu'
import { attribute, Fn, mod, step, fract, uniform, vec2, vec3, color } from 'three/tsl'
import { Game } from '../engine/Game.js'
import { MeshDefaultMaterial } from '../engine/Materials/MeshDefaultMaterial.js'
import { WIND } from './Wind.js'
import { HANGAR } from './Stage.js'

const API = 'https://api.open-meteo.com/v1/forecast'
const GEO = 'https://geocoding-api.open-meteo.com/v1/search'
const KEY = 'world-sky'
const REFRESH = 15 * 60 * 1000                             // Open-Meteo's current conditions change on the quarter hour
const AFTER = 2 * 60 * 1000                                // fetched this long after each quarter hour
const clamp01 = (v) => Math.min(1, Math.max(0, v))
const UP = new THREE.Vector3(0, 1, 0)
const remap = (v, a, b, c, d) => c + (d - c) * clamp01((v - a) / (b - a))
// snow lying there (m) as a level for Look.setTerrain: none under 5 mm, a dusting in patches at 1 to 3 cm (0.15 to 0.4),
// the whole ground by about 6 cm (0.55), roofs, rocks and crowns from about 7 cm, white all over by about 25 cm (0.85)
const depthLevel = (m) => m <= 0.005 ? 0 : clamp01(Math.log(m / 0.005) / Math.log(100))
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

const TIMES = [ 'auto', 'day', 'dusk', 'night' ]
const PIN = { day: 0.25, dusk: 0.6, night: 0.75 }                          // Look's progress for the held hours
const KINDS = [ 'auto', 'clear', 'cloud', 'fog', 'rain', 'storm', 'snow' ]                 // auto: the city's real weather, clear without a city

// fixed conditions
const FORCED = {
    clear:   {},
    cloud:   { cloud: 0.9, wind: 0.3 },
    fog:     { cloud: 0.6, fog: 1 },
    drizzle: { cloud: 0.85, rain: 0.3, wind: 0.2 },
    rain:    { cloud: 0.95, rain: 0.75, wind: 0.45 },
    storm:   { cloud: 1, fog: 0.45, rain: 1, storm: 1, wind: 0.85 },     // a storm is dark as night and foggier than rain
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
    if(code >= 95) return { cloud: 1, fog: 0.4, rain: 0.9, storm: 1 }
    return {}
}

const hhmm = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? (+m[1]) * 60 + (+m[2]) : null }
const param = (k) => new URLSearchParams(location.search).get(k)

// sunrise and sunset in local minutes without a request: the date, a latitude guessed from the time zone (daylight saving
// in January: southern; none: low latitude), solar noon near 12:10 (13:10 in summer time); about ±20 min for most places
function guessSun()
{
    const y = new Date().getFullYear(), jan = new Date(y, 0, 1).getTimezoneOffset(), jul = new Date(y, 6, 1).getTimezoneOffset()
    const now = new Date(), dst = now.getTimezoneOffset() < Math.max(jan, jul)
    const lat = (jan === jul ? 30 : jan < jul ? - 35 : 40) * Math.PI / 180
    const N = Math.floor((now - new Date(y, 0, 0)) / 864e5)
    const dec = 23.44 * Math.PI / 180 * Math.sin(2 * Math.PI * (284 + N) / 365)
    const cosH = (Math.sin(- 0.833 * Math.PI / 180) - Math.sin(lat) * Math.sin(dec)) / (Math.cos(lat) * Math.cos(dec))
    const half = Math.acos(Math.min(1, Math.max(- 1, cosH))) * 180 / Math.PI * 4      // minutes from solar noon
    const noon = 12 * 60 + 10 + (dst ? 60 : 0)
    return [ noon - half, noon + half ]
}

export class Weather
{
    constructor()
    {
        this.game = Game.getInstance()
        const look = this.game.look, sky = param('sky'), w = param('weather')
        let saved = {}
        try { saved = JSON.parse(localStorage.getItem(KEY) || '{}') || {} } catch(e) {}
        this.time = sky === 'off' ? 'cycle' : TIMES.includes(saved.time) ? saved.time : 'auto'
        this.kind = FORCED[w] ? w : KINDS.includes(saved.kind) ? saved.kind : 'auto'
        this.gps = sky === 'gps'
        this.guessCity = w === 'live'                              // testing: the time zone's city as the place
        this.urlPinned = look.pinned !== null                     // ?time= wins over the page until the visitor picks a time
        this.clockOverride = hhmm(param('clock'))
        const [ r, s ] = guessSun()
        this.sun = { rise: hhmm(param('sunrise')) ?? r, set: hhmm(param('sunset')) ?? s }
        this.fixedSun = param('sunrise') !== null || param('sunset') !== null
        this.place = null                                          // { name, coords, offset, rise, set }: this visit only
        this.live = {}
        this.target = { cloud: 0, fog: 0, rain: 0, snow: 0, storm: 0, wind: 0, ground: 0 }
        this.now = { ...this.target }
        this.flash = 0; this.nextFlash = 4; this.cover = 0; this.wet = 0
        this.sq = null; this.focus = null                         // a squall (squall()); a point a camera cut looks at, away from the player
        const update = look.update.bind(look)
        look.update = () => { update(); this.apply() }            // after Look sets its colours, every tick

        this.setRain()
        this.setPage()
        this.setTime(this.time, false)
        this.setKind(this.kind, false)
        if(this.kind !== 'auto') { this.now = { ...this.target }; this.cover = this.now.snow > 0.2 ? this.now.snow * 0.9 : 0 }     // a fixed choice is there on arrival
    }

    // ---------------------------------------------------------------- choices
    save() { try { localStorage.setItem(KEY, JSON.stringify({ time: this.time, kind: this.kind })) } catch(e) {} }

    setTime(t, user = true)
    {
        const look = this.game.look
        this.time = t
        if(user) { this.urlPinned = false; this.save() }
        if(!this.urlPinned)
        {
            if(!user) look.snap = true
            look.pinned = PIN[t] ?? null
            look.clock = t === 'auto' ? () => this.progress() : null
            if(t === 'cycle') look.start = performance.now() - (look.progress - 0.08 + 1) % 1 * 8 * 60 * 1000    // the cycle carries on from the hour shown
        }
        this.mark()
    }

    setKind(k, user = true)
    {
        this.kind = k
        if(user) this.save()
        if(k === 'auto' && (this.place || this.gps || this.guessCity)) this.goLive()
        this.target = { cloud: 0, fog: 0, rain: 0, snow: 0, storm: 0, wind: 0, ground: 0, ...(k === 'auto' ? this.live : FORCED[k] || {}) }
        this.mark()
    }

    // ---------------------------------------------------------------- clock → Look.progress
    // anchors in minutes, unwrapped so progress only grows across one turn from 1.5 h before sunrise
    progress()
    {
        const d = new Date(), P = this.place
        const r = P ? P.rise : this.sun.rise, s = Math.max(P ? P.set : this.sun.set, r + 150)
        let t = this.clockOverride ?? (P && P.offset !== null
            ? d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60 + P.offset       // the place's own clock
            : d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60)
        const start = r - 90
        t = ((t - start) % 1440 + 1440) % 1440 + start
        const A = [ [ r - 90, 0.82 ], [ r, 0.92 ], [ r + 60, 1.0 ], [ s - 60, 1.5 ], [ s, 1.6 ], [ s + 60, 1.7 ], [ r - 90 + 1440, 1.82 ] ]
        for(let i = 0; i < A.length - 1; i++)
            if(t >= A[i][0] && t <= A[i + 1][0]) return (A[i][1] + (A[i + 1][1] - A[i][1]) * (t - A[i][0]) / (A[i + 1][0] - A[i][0])) % 1
        return 0.25
    }

    // ---------------------------------------------------------------- place and weather (Open-Meteo, keyless)
    async goLive()
    {
        this.schedule()
        if(this.place) return this.refresh()
        if(this.guessed) return this.refresh()
        try
        {
            let lat, lon
            if(this.gps && navigator.geolocation)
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
            const k = this.gps ? 10 : 100                          // a GPS fix only to about 11 km; a city at its centre
            this.guessed = [ Math.round(lat * k) / k, Math.round(lon * k) / k ]
            await this.refresh()
        }
        catch(e) { /* no place, no weather: the clock alone */ }
    }

    // places matching what the visitor typed, worldwide (Open-Meteo's geocoder); "Portland, Oregon" or "Paris, US" keeps
    // the matches whose state, region or country holds the part after the comma
    async search(text)
    {
        const [ name, ...rest ] = text.split(',').map(x => x.trim()), more = rest.join(' ').toLowerCase()
        if(name.length < 2) return []
        const r = await fetch(`${GEO}?name=${encodeURIComponent(name.slice(0, 80))}&count=${more ? 20 : 6}&language=en&format=json`).then(r => r.json())
        let hits = r.results || []
        if(more) { const f = hits.filter(h => [ h.admin1, h.admin2, h.country, h.country_code ].some(v => v && v.toLowerCase().includes(more) || (v && more.includes(v.toLowerCase())))); if(f.length) hits = f }
        return hits.slice(0, 6).map(h => ({ name: [ h.name, h.admin1 !== h.name ? h.admin1 : '', h.country ].filter(Boolean).join(', '), lat: h.latitude, lon: h.longitude }))
    }

    // the typed text: the first suggestion, or a fresh search
    async setPlace(text)
    {
        if(this.hits && this.hits.length && this.hitsFor === text) return this.usePlace(this.hits[0])
        this.say(this.words.busy)
        try { const hits = await this.search(text); hits.length ? this.usePlace(hits[0]) : this.miss() }
        catch(e) { this.miss() }
    }

    async usePlace(h)
    {
        this.suggest([])
        this.place = { name: h.name, coords: [ Math.round(h.lat * 100) / 100, Math.round(h.lon * 100) / 100 ], offset: null, rise: this.sun.rise, set: this.sun.set }
        if(this.page) this.page.querySelector('input').value = ''
        this.schedule()
        await this.refresh()
        this.setTime('auto'); this.setKind('auto')                 // a city brings its own hour and weather
    }

    // no match: say so, then show the place in use again
    miss() { this.say(this.words.none); clearTimeout(this.missT); this.missT = setTimeout(() => this.mark(), 2500) }

    clearPlace()
    {
        this.place = null; this.live = {}
        clearTimeout(this.timer); this.timer = null
        this.setKind(this.kind, false)
    }

    // the next fetch: just after the next quarter hour, when Open-Meteo has new current conditions; a tab coming back
    // into view after a missed one fetches at once
    schedule()
    {
        clearTimeout(this.timer)
        const now = Date.now(), next = Math.floor((now - AFTER) / REFRESH) * REFRESH + REFRESH + AFTER
        this.timer = setTimeout(() => { this.refresh(); this.schedule() }, next - now)
        if(!this.onShow) document.addEventListener('visibilitychange', this.onShow = () =>
        {
            if(document.visibilityState === 'visible' && this.timer && Date.now() - (this.fetched || 0) > REFRESH) { this.refresh(); this.schedule() }
        })
    }

    async refresh()
    {
        const P = this.place, coords = P ? P.coords : this.guessed
        if(!coords || (!P && this.kind !== 'auto')) return
        const url = `${API}?latitude=${coords[0]}&longitude=${coords[1]}&current=weather_code,cloud_cover,visibility,wind_speed_10m,snow_depth&daily=sunrise,sunset&timezone=auto&forecast_days=1`
        try
        {
            const r = await fetch(url).then(r => r.json()), c = r.current || {}
            const w = fromCode(c.weather_code ?? 0)
            this.fetched = Date.now()
            this.live = {
                cloud: Math.max(w.cloud || 0, (c.cloud_cover ?? 0) / 100 * 0.9),
                fog: Math.max(w.fog || 0, c.visibility != null ? remap(c.visibility, 5000, 500, 0, 1) : 0),
                rain: w.rain || 0, snow: w.snow || 0, storm: w.storm || 0,
                wind: remap(c.wind_speed_10m ?? 0, 5, 50, 0, 1),
                ground: depthLevel(c.snow_depth ?? 0),
            }
            this.code = c.weather_code
            if(this.kind === 'auto') this.target = { cloud: 0, fog: 0, rain: 0, snow: 0, storm: 0, wind: 0, ground: 0, ...this.live }
            const d = r.daily || {}, mins = (iso) => iso ? hhmm(iso.slice(11, 16)) : null
            const rise = d.sunrise && mins(d.sunrise[0]), set = d.sunset && mins(d.sunset[0]), offset = (r.utc_offset_seconds ?? 0) / 60
            if(P && this.place === P)
            {
                // the place's own clock and day
                P.offset = offset
                if(rise !== null && set !== null) { P.rise = rise; P.set = set }
            }
            else if(!this.fixedSun && rise !== null && set !== null)
            {
                // the guessed city's times are in its own zone; shift them into the visitor's clock
                const shift = - new Date().getTimezoneOffset() - offset
                this.sun = { rise: rise + shift, set: set + shift }
            }
        }
        catch(e) { /* keep the last conditions */ }
    }

    // ---------------------------------------------------------------- the Menu's Weather page (Hud.js's sheet)
    setPage()
    {
        const W = this.words = (this.game.site.world || {}).weather || {}
        const tabs = document.querySelector('#h-sheet .hs-tabs'), body = document.querySelector('#h-sheet .hs-body')
        if(!tabs || !body || !W.tab) return
        const sel = (k, label, list, names) => `<label class="hs-sel"><span class="hs-t">${esc(label)}</span><select data-k="${k}">${list.map(v => `<option value="${v}">${esc(names[v])}</option>`).join('')}</select></label>`
        tabs.insertAdjacentHTML('beforeend', `<button type="button" role="tab" class="hs-tab" data-page="wx" aria-selected="false">${esc(W.tab)}</button>`)
        body.insertAdjacentHTML('beforeend', `
          <div class="h-wx" data-page="wx" hidden>
            <h3 class="hs-t">${esc(W.place)}</h3>
            <form class="hs-place"><input type="text" name="q" placeholder="${esc(W.city)}" aria-label="${esc(W.place)}" autocomplete="off" spellcheck="false" maxlength="80" enterkeyhint="search"><button type="submit">${esc(W.set)}</button></form>
            <ul class="hs-sugg" hidden></ul>
            <p class="hs-where" hidden><span></span><button type="button" aria-label="${esc(W.clear)}" title="${esc(W.clear)}">×</button></p>
            <div class="hs-sels">${sel('time', W.time, TIMES, W.times || {})}${sel('kind', W.weather, KINDS, W.kinds || {})}</div>
            ${W.credit ? `<p class="hs-credit"><a href="${esc(W.creditUrl)}" target="_blank" rel="noopener">${esc(W.credit)}</a></p>` : ''}
          </div>`)
        const page = this.page = body.querySelector('.h-wx'), input = page.querySelector('input')
        page.addEventListener('change', e => { const s = e.target.closest('select'); if(s) s.dataset.k === 'time' ? this.setTime(s.value) : this.setKind(s.value) })
        page.addEventListener('click', e =>
        {
            const li = e.target.closest('.hs-sugg button')
            if(li) return this.usePlace(this.hits[+li.dataset.i])
            if(e.target.closest('.hs-where button')) this.clearPlace()
        })
        page.querySelector('form').addEventListener('submit', e => { e.preventDefault(); this.setPlace(input.value.trim()); input.blur() })
        // suggestions while typing, a short pause after the last key
        input.addEventListener('input', () =>
        {
            clearTimeout(this.typeT)
            const text = input.value.trim()
            if(text.length < 2) return this.suggest([])
            this.typeT = setTimeout(async () => { try { const hits = await this.search(text); if(input.value.trim() === text) { this.hitsFor = text; this.suggest(hits) } } catch(e) {} }, 300)
        })
        // typing a city drives nothing in the world (Escape still closes the sheet)
        for(const type of [ 'keydown', 'keyup' ]) input.addEventListener(type, e => { if(e.code !== 'Escape') e.stopPropagation() })
        this.mark()
    }

    suggest(hits)
    {
        this.hits = hits
        if(!this.page) return
        const ul = this.page.querySelector('.hs-sugg')
        ul.innerHTML = hits.map((h, i) => `<li><button type="button" data-i="${i}">${esc(h.name)}</button></li>`).join('')
        ul.hidden = !hits.length
    }

    // the chosen options and the place line
    mark()
    {
        if(!this.page) return
        const W = this.words
        for(const s of this.page.querySelectorAll('select'))
        {
            const time = s.dataset.k === 'time'
            // with a city, Auto follows it: the option says so
            s.options[0].textContent = this.place && W.synced ? W.synced : (time ? W.times : W.kinds).auto
            s.value = time ? this.time : this.kind
        }
        this.say(this.place ? this.place.name : '')
    }

    say(text)
    {
        if(!this.page) return
        const p = this.page.querySelector('.hs-where')
        p.hidden = !text
        p.querySelector('span').textContent = text
        p.querySelector('button').hidden = !this.place || text !== this.place.name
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
            side: uniform(new THREE.Vector2(0.707, - 0.707)),         // the lines' width: across the view (apply), so no camera sees them edge-on
            streak: uniform(new THREE.Vector3()),                    // the jet's travel over a frame or two: each line's upper end (where the drop was) trails ahead along it
        }
        const m = new MeshDefaultMaterial({ colorNode: color('#ffffff'), normalNode: vec3(0, 1, 0), transparent: true, hasCoreShadows: true, hasDropShadows: false, hasLightBounce: false, hasFog: false, hasWater: false })
        m.positionNode = Fn(() =>
        {
            const p = attribute('position').toVar(), o = attribute('offset'), random = attribute('random'), tangent = vec2(0.707, - 0.707)
            p.xz.mulAssign(R.size); p.xz.subAssign(R.center)
            const half = R.size.mul(0.5)
            p.x.assign(mod(p.x.add(half), R.size).sub(half)); p.z.assign(mod(p.z.add(half), R.size).sub(half))
            p.xz.addAssign(R.center)
            p.xz.addAssign(R.side.mul(o.x.mul(R.thickness)))
            const progress = R.localTime.add(random).mod(1)
            p.y.assign(R.elevation.add(R.length))
            p.y.subAssign(R.length.mul(o.y.oneMinus()))
            p.y.subAssign(progress.mul(R.elevation.add(R.length)))
            p.y.assign(p.y.clamp(0, R.elevation))
            p.y.addAssign(step(R.visibleRatio, fract(random.mul(99))).mul(99))       // hidden lines go far overhead
            p.addAssign(R.streak.mul(o.y))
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
        // a squall (below) lays the storm over the chosen weather for a few seconds; the chosen weather is never changed
        const S = this.sq, env = S ? this.squallLevel(S, dt) : 0
        const k = 1 - Math.exp(- dt / (S ? 0.35 : 3))            // conditions ease over a few seconds (a squall follows its own curve)
        for(const key in this.now)
        {
            const own = this.target[key] || 0, goal = key === 'ground' ? own : own + ((FORCED.storm[key] || 0) - own) * env
            this.now[key] += (goal - this.now[key]) * k
        }
        const { cloud, fog, rain, snow, storm, wind } = this.now
        const inRoom = !!(g.room && g.room.bg)
        const L = look.lighting, F = look.fog
        const focus = this.focus || g.view.focusPoint.smoothedPosition    // a view away from the player (Tokens' drop) brings the rain and fog there

        // rain and snow, around the camera's focus (his RainLines.update)
        const R = this.rain, fall = inRoom ? 0 : Math.max(rain, snow), snowy = 1 - Math.pow(1 - clamp01(snow / Math.max(fall, 1e-3)), 4)
        R.visibleRatio.value = fall * fall
        R.mesh.visible = R.visibleRatio.value > 1e-5
        if(R.mesh.visible)
        {
            const f = focus, fly = look.flying || g.mode === 'glide'      // the jet, or the glider after a bail-out
            const cam = g.view.camera, d = cam.getWorldDirection(this.dir || (this.dir = new THREE.Vector3())), l = Math.hypot(d.x, d.z)
            if(l > 0.05) R.side.value.set(- d.z / l, d.x / l)        // the jet and the chase camera turn: his fixed width only suits his fixed camera
            if(fly)
            {
                // in the air: a box 110 m wide and 50 m tall round the camera, centred a little ahead of it (lines farther
                // out are thinner than a pixel), and in the jet each line is drawn as a streak along its path over 1/30 s
                const c = cam.position, a = l > 0.05 ? 25 / l : 0
                R.size.value = 110 * (1 - 0.45 * snowy)
                R.center.value.set(c.x + d.x * a, c.z + d.z * a)
                R.mesh.position.y = Math.max(- 0.3, c.y - 25)           // never under the sea (it is see-through)
                R.elevation.value = 50
                if(g.mode === 'fly' && g.jet) R.streak.value.copy(g.jet.forward).multiplyScalar(g.jet.state.v / 30); else R.streak.value.set(0, 0, 0)
            }
            else
            {
                R.size.value = Math.max(40, (g.view.optimalArea.radius || 30) * 2) * (1 - 0.45 * snowy)    // flakes closer together
                R.center.value.set(f.x, f.z)
                R.mesh.position.y = - 0.3
                R.elevation.value = 20
                R.streak.value.set(0, 0, 0)
            }
            R.length.value = THREE.MathUtils.lerp(remap(rain, 0, 1, 1, 3), 0.12, snowy)
            R.thickness.value = THREE.MathUtils.lerp(0.02, 0.12, snowy)
            R.speed = THREE.MathUtils.lerp(remap(rain, 0, 1, 0.2, 0.4), 0.05, snowy)
            R.incline.value = remap(wind, 0, 1, 0.1, 0.4) * (1 - snowy * 0.5)
            R.localTime.value += dt * R.speed
        }
        // the snow level (Look.setTerrain draws it): the snow lying in the city, within a few seconds of a new city or
        // choice; falling snow builds it up past that to its own strength over about 30 s (light snow a dusting, heavy snow
        // onto the roofs). Less snow than is lying (the snow stopped, another city, another choice) clears in a few seconds
        const ground = this.target.ground || 0, cap = snow > 0.2 ? Math.max(ground, snow * 0.9) : ground, ease = 1 - Math.exp(- dt / 1.2)
        if(this.cover < ground) this.cover += (ground - this.cover) * ease
        else if(this.cover < cap) this.cover = Math.min(cap, this.cover + dt / 40 * snow)
        else this.cover += (cap - this.cover) * ease
        this.cover = clamp01(this.cover)
        // rain wets the ground within seconds, and it dries as fast when the rain stops
        const wetGoal = clamp01(rain * 1.3)
        this.wet = this.wet < wetGoal ? Math.min(wetGoal, this.wet + dt / 8) : this.wet + (wetGoal - this.wet) * ease
        if(S) { this.cover = S.cover; this.wet = S.wet + (Math.max(S.wet, 0.8) - S.wet) * env }   // a squall leaves the ground as it found it
        look.terrain.snow.value = inRoom ? 0 : this.cover
        look.terrain.wet.value = inRoom ? 0 : this.wet * (1 - this.cover)
        if(g.grass && g.grass.bury) g.grass.bury.value = inRoom ? 0 : remap(this.cover, 0.5, 0.85, 0, 0.85)
        WIND.value = inRoom ? 0 : wind                            // the grass and the tree crowns (Wind.js)
        // the bolt of a strike on you flickers for a moment (strike below)
        if(this.boltT > 0) { this.boltT -= dt; this.boltGroup.visible = this.boltT > 0 && (this.boltT > 0.3 || this.boltT % 0.1 > 0.05) }
        if(inRoom) return

        // cloud: the light dims and loses its colour, shadows go soft, the sky greys
        const grey = (c, a, dark) => { const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; c.lerp(new THREE.Color(l, l, l * 1.04).multiplyScalar(dark), a) }
        const wet = Math.max(rain, snow * 0.5)
        L.intensityUniform.value *= (1 - 0.3 * cloud - 0.15 * wet) * (1 - 0.5 * storm)      // a storm darkens it to near night
        grey(L.colorUniform.value, 0.65 * cloud, 1)
        // shade = colour × shadowColor, lit = colour × light × intensity: an overcast sky brings the two together (soft shadows)
        L.shadowColor.value.lerp(L.colorUniform.value.clone().multiplyScalar(L.intensityUniform.value * 0.8), 0.7 * cloud)
        grey(F.colorA.value, 0.75 * cloud, (1 - 0.25 * wet + 0.1 * snow) * (1 - 0.6 * storm))
        grey(F.colorB.value, 0.75 * cloud, (1 - 0.3 * wet + 0.1 * snow) * (1 - 0.6 * storm))

        // fog: the far edge comes in to a few tens of metres; the colour pales
        if(fog > 0.001)
        {
            const d = g.view.camera.position.distanceTo(focus)
            const far = look.flying ? 140 : d + 22, near = look.flying ? 20 : d * 0.55
            F.far.value = THREE.MathUtils.lerp(F.far.value, far, fog)
            F.near.value = THREE.MathUtils.lerp(F.near.value, near, fog)
            const pale = (c) => { const l = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722; c.lerp(new THREE.Color(l, l, l).multiplyScalar(1.15 * (1 - 0.6 * storm)), 0.6 * fog) }
            pale(F.colorA.value); pale(F.colorB.value)
        }

        // dark rain or a storm turns the lamps (and the truck and jet lights) on
        look.nightUniform.value = Math.max(look.nightUniform.value, clamp01(cloud * wet * 0.8 + storm * 0.85))

        // lightning: a double flicker every 5 to 18 s in a storm
        if(storm > 0.5)
        {
            this.nextFlash -= dt
            if(this.nextFlash <= 0)
            {
                // how far the strike is: a near one lights the island fully and its thunder follows within a few seconds
                const km = Math.random() < 0.4 ? 0.3 + Math.random() * 1.1 : 2 + Math.random() * 3
                this.flash = this.peak = km < 1.5 ? 1 : 0.55; this.second = 0.12; this.nextFlash = 5 + Math.random() * 13
                // rarely, a near strike hits you instead: 1 near flash in 40 (on average once in 20 min of storm), and never
                // again for 30 min after a hit, so a visitor may go a whole storm without one
                const due = performance.now() > (this.zapNext || 0)
                if(!(km < 1.5 && due && Math.random() < 0.025 && this.strike()))
                {
                    g.sound && g.sound.thunder(km)
                    // a near flash shows its bolt somewhere on the map, 30 to 90 m away, in front of the camera so it is seen
                    if(km < 1.5 && !(g.room && g.room.bg)) { const f = focus, c = g.view.camera.position, a = Math.atan2(f.z - c.z, f.x - c.x) + (Math.random() - 0.5) * 2.2, r = 30 + Math.random() * 60, x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r; this.bolt(new THREE.Vector3(x, g.stage.height(x, z), z), 0.6) }
                }
            }
            if(this.second > 0 && (this.second -= dt) <= 0) this.flash = Math.max(this.flash, this.peak * 0.8)
        }
        if(this.flash > 0.001)
        {
            L.intensityUniform.value += this.flash * 1.6
            F.colorA.value.lerp(new THREE.Color('#e8ecff'), this.flash * 0.6); F.colorB.value.lerp(new THREE.Color('#c8d0ff'), this.flash * 0.5)
            this.flash *= Math.exp(- dt * 9)
        }
    }

    // ---------------------------------------------------------------- lightning hits you
    // On foot (or under the glider), in the truck or in the jet: a bolt comes down onto you with a zap and a crack, the
    // screen flashes negative, then jitters in black and white as it settles (world.css .zap), and the robot reacts. The
    // truck or the jet loses power for a moment and boots back up. Each is a hidden achievement (Achievements.js).
    // game.weather.strike() forces one during a storm (?debug=1 exposes game); outside a storm it does nothing.
    strike()
    {
        const g = this.game, mode = g.mode
        const who = mode === 'drive' ? 'zapTruck' : mode === 'fly' ? 'zapJet' : mode === 'foot' || mode === 'glide' ? 'zapFoot' : null
        if(!who || this.sq || this.now.storm <= 0.5 || (g.room && g.room.bg) || (g.modes && g.modes.locked)) return false   // only in a storm
        const at = (g.modes ? g.modes.activePosition() : g.walker.position).clone()
        if(at.x - HANGAR.x > - 12 && at.x - HANGAR.x < 11.5 && Math.abs(at.z - HANGAR.z) < 12.5 && at.y < HANGAR.y + 12) return false   // under the start hangar's roof
        this.bolt(at)
        this.zapNext = performance.now() + 30 * 60e3
        this.flash = this.peak = 1.3; this.second = 0.09
        g.sound && g.sound.zap()
        if(g.juice) { g.juice.shake(0.9); g.juice.sparkle(at, 40, '#dfe8ff') }
        const c = g.canvasElement
        if(c) { c.classList.remove('zap'); void c.offsetWidth; c.classList.add('zap'); clearTimeout(this.zapT); this.zapT = setTimeout(() => c.classList.remove('zap'), 1100) }
        g.walker && g.walker.react && g.walker.react('zap')
        if(who === 'zapTruck' && g.player)
        {
            // folio-2025's Player reads no controls while locked, so the truck rolls on without power
            const p = g.player, P = p.constructor
            if(p.state === P.STATE_DEFAULT)
            {
                p.state = P.STATE_LOCKED
                setTimeout(() => { if(p.state === P.STATE_LOCKED) p.state = P.STATE_DEFAULT; g.sound && g.sound.boot(); g.carVisual && g.carVisual.squash && g.carVisual.squash.kick(- 4) }, 1600)
            }
        }
        if(who === 'zapJet' && g.jet && g.jet.stall) g.jet.stall(1.6)
        g.achievements && g.achievements.unlock(who)
        return true
    }

    // ---------------------------------------------------------------- a squall (Tokens.js: the last token drops)
    // The storm preset sweeps over the whole island for `len` s and clears back to the visitor's own weather (the same
    // choice, city and values: only the blend changes, nothing is saved). For the first `bolts` s lightning strikes round
    // the map, every other bolt in front of the camera (near `at` while the view is on it). It never strikes you: strike() waits until well after.
    squall(at, { len = 5, bolts = 3.4, rise = 1.6, fall = 2 } = {})
    {
        this.sq = { t: 0, len, bolts, rise, fall, at: at.clone(), next: 0.1, n: 0, wet: this.wet, cover: this.cover }
        this.zapNext = Math.max(this.zapNext || 0, performance.now() + (len + 90) * 1000)
        this.nextFlash = Math.max(this.nextFlash, len + 2)
    }

    // the squall's strength now (0 to 1, eased in and out), and its bolts
    squallLevel(S, dt)
    {
        const g = this.game, ease = v => v * v * (3 - 2 * v)
        S.t += dt
        if(S.t >= S.len) { this.sq = null; return 0 }
        if(S.t < S.bolts && (S.next -= dt) <= 0 && !(g.room && g.room.bg))
        {
            S.next = 0.25 + Math.random() * 0.35
            const cam = g.view.camera.position, near = S.n++ % 2 === 0
            let x, z
            if(near)
            {
                // in front of the camera: beside or beyond the token while the view is on it (Tokens' drop), else 40 to
                // 110 m ahead where the camera looks (the jet or the glider: no camera cut)
                const d = g.view.camera.getWorldDirection(this.dir || (this.dir = new THREE.Vector3())), cut = !!this.focus
                const a = (cut ? Math.atan2(S.at.z - cam.z, S.at.x - cam.x) : Math.atan2(d.z, d.x)) + (Math.random() - 0.5) * 0.7
                const r = cut ? Math.hypot(S.at.x - cam.x, S.at.z - cam.z) + (Math.random() - 0.3) * 30 : 40 + Math.random() * 70
                x = cam.x + Math.cos(a) * r; z = cam.z + Math.sin(a) * r
            }
            else { x = (Math.random() - 0.5) * 320; z = (Math.random() - 0.5) * 320 }     // anywhere on the island
            this.bolt(new THREE.Vector3(x, g.stage.height(x, z), z), near ? 0.45 : 0.6)
            this.flash = this.peak = near ? 0.6 : 0.25; this.second = near ? 0.1 : 0       // soft, so the dark still reads
            if(g.sound && S.n % 3 === 1) g.sound.thunder(near ? 0.4 + Math.random() * 0.6 : 1 + Math.random() * 2)
        }
        return S.t < S.rise ? ease(S.t / S.rise) : S.t > S.len - S.fall ? ease((S.len - S.t) / S.fall) : 1
    }

    // a jagged bolt from about 80 m up down to `at`, with two short forks
    bolt(at, r = 0.24)
    {
        const g = this.game
        if(!this.boltGroup)
        {
            this.boltGroup = new THREE.Group()
            this.boltGroup.userData.noReveal = true; this.boltGroup.userData.noSnow = true
            this.boltMat = new THREE.MeshBasicNodeMaterial({ color: '#f2f5ff', fog: false })
            this.boltGeo = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0)
            g.scene.add(this.boltGroup)
        }
        const G = this.boltGroup, N = 14
        while(G.children.length) G.remove(G.children[0])
        const top = new THREE.Vector3(at.x + (Math.random() - 0.5) * 16, at.y + 80, at.z + (Math.random() - 0.5) * 16), pts = []
        for(let i = 0; i <= N; i++)
        {
            const t = i / N, p = top.clone().lerp(at, t), w = 5 * (1 - t * 0.7)
            if(i > 0 && i < N) { p.x += (Math.random() - 0.5) * w; p.z += (Math.random() - 0.5) * w }
            pts.push(p)
        }
        const seg = (a, b, r) =>
        {
            const m = new THREE.Mesh(this.boltGeo, this.boltMat), d = b.clone().sub(a)
            m.position.copy(a); m.scale.set(r, d.length(), r); m.quaternion.setFromUnitVectors(UP, d.normalize())
            m.frustumCulled = false; G.add(m)
        }
        for(let i = 0; i < N; i++) seg(pts[i], pts[i + 1], r)
        for(const i of [ 4, 8 ]) seg(pts[i], pts[i].clone().add(new THREE.Vector3((Math.random() - 0.5) * 14, - 9 - Math.random() * 6, (Math.random() - 0.5) * 14)), r / 2)
        G.visible = true; this.boltT = 0.45
    }
}
