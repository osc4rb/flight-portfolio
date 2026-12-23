/* Leaderboard.js — the shared lap board. Laps go to a Supabase table (tools/supabase/laps.sql) through its REST API
   with the project's public anon key; the table only allows reading and adding. With no project set in site.js →
   world.leaderboard, `on` is false and the race keeps its best times on this device only.
   Names are checked here for both boards (jet and truck), and the same check runs in the table (laps.sql lap_name_ok),
   so a name posted around the site is refused too. */
import { Game } from '../engine/Game.js'

const NAME = 'world-race-name'
// The lap changed on 2 Dec 2026 (Course.js: the woven lap): laps of the first lap stay in the table but are not shown
const SINCE = '2026-12-02T05:00:00Z'
// Laps named only 'test' or 'test' and a number (either track) stay in the table but are not shown
const TESTS = '&name=not.imatch.' + encodeURIComponent('^(c[.])?test ?[0-9]*$')

// ---------------------------------------------------------------- names (Oscar, 2026-12-03: at most 10 characters, no
// profanity or slurs, nor ways around the check). A name is at most MAX characters of letters, digits, space, - and _.
// Before the check, look-alikes become plain letters (full-width, accents, Cyrillic and Greek homoglyphs, zero-width
// characters); then digits read as letters (0 o, 1 i or l, 3 e, 4 a, 5 s, 7 t, 8 b, 6 and 9 g), ph reads as f, spaces
// and punctuation go, a letter may repeat, and the name is read backwards too. ANY words are refused anywhere in the
// name, WHOLE words only as the whole name (they hide inside ordinary names: class, grape). The lists are ROT13 so the
// source does not spell them out; laps.sql holds the same lists.
export const MAX = 10
const ANY = 'shp shx shd spx sipx six fuvg fulg phag gjng jnax ovgpu ovngpu ogpu juber fyhg pbpx qvpx qvyqb wvmm cravf intvan chffl obbo cbea uragnv zvys nffubyr qhzonff wnpxnff onfgneq crqbcuvyr zbyrfg avtt avtn avte arteb sntt sntbg genaal ergneq puvax tbbx xvxr jrgonpx ornare enturnq gbjryurnq xxx anmv uvgyre'
const WHOLE = 'nff nefr nany nahf phz frk gvg gvgf ubr snt fcvp pbba qlxr cnxv wnc ubzb urvy encr encvfg crqb'
const rot = w => w.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97))
const pattern = (list, whole) => list.split(' ').map(w => new RegExp((whole ? '^' : '') + [ ...rot(w) ].map(c => c + '+').join('') + (whole ? '$' : '')))
const BAD = [ ...pattern(ANY, false), ...pattern(WHOLE, true) ]
const LOOK = {
    // Cyrillic
    'а': 'a', 'в': 'b', 'г': 'r', 'е': 'e', 'ё': 'e', 'з': '3', 'і': 'i', 'ї': 'i', 'ј': 'j', 'к': 'k', 'м': 'm', 'н': 'h', 'о': 'o',
    'п': 'n', 'р': 'p', 'с': 'c', 'т': 't', 'у': 'y', 'х': 'x', 'ш': 'w', 'щ': 'w', 'ъ': 'b', 'ь': 'b', 'э': 'e', 'ѕ': 's', 'һ': 'h',
    'ԁ': 'd', 'ԛ': 'q', 'ԝ': 'w', 'ӏ': 'l', 'ү': 'y',
    // Greek
    'α': 'a', 'β': 'b', 'γ': 'y', 'ε': 'e', 'ζ': 'z', 'η': 'n', 'ι': 'i', 'κ': 'k', 'μ': 'u', 'ν': 'v', 'ο': 'o', 'ρ': 'p', 'ς': 's',
    'τ': 't', 'υ': 'u', 'χ': 'x', 'ω': 'w',
    // Latin look-alikes that NFKC keeps
    'ı': 'i', 'ł': 'l', 'ø': 'o', 'đ': 'd', 'ħ': 'h', 'ŧ': 't', 'ƒ': 'f', 'ɑ': 'a', 'ɡ': 'g', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'þ': 'p',
}
const HIDDEN = /[­͏؜ᅟᅠ឴឵᠋-᠎​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ]/g
const LEET = { '0': 'o', '3': 'e', '4': 'a', '5': 's', '6': 'g', '7': 't', '8': 'b', '9': 'g' }

// the name as it would be shown: look-alikes made plain, spaces tidied
export function tidyName(raw)
{
    let s = String(raw == null ? '' : raw).normalize('NFKC').normalize('NFD').replace(/\p{M}/gu, '').replace(HIDDEN, '')
    s = [ ...s ].map(ch => { const lo = ch.toLowerCase(), m = LOOK[lo]; return m ? (ch === lo ? m : m.toUpperCase()) : ch }).join('')
    return s.normalize('NFC').replace(/\s+/g, ' ').trim()
}

// the readings the blocklist is checked against
function readings(name)
{
    const s = name.toLowerCase().replace(/[0-9]/g, c => LEET[c] || c).replace(/ph/g, 'f')
    const out = []
    for(const v of [ s.replace(/1/g, 'i'), s.replace(/1/g, 'l'), s.replace(/1/g, 'i').replace(/l/g, 'i') ])
    {
        const t = v.replace(/[^a-z]/g, '')
        out.push(t, [ ...t ].reverse().join(''))
    }
    return out
}

// '' when the name may go on the board, else why not: 'long', 'chars' or 'bad' (site.js world.race.names)
export function nameProblem(raw)
{
    const name = tidyName(raw)
    if(!name) return 'chars'
    if(!/^[A-Za-z0-9 _-]+$/.test(name) || !/[A-Za-z0-9]/.test(name)) return 'chars'
    if(name.length > MAX) return 'long'
    return readings(name).some(r => BAD.some(re => re.test(r))) ? 'bad' : ''
}

export class Leaderboard
{
    constructor()
    {
        const L = (Game.getInstance().site.world || {}).leaderboard || {}
        this.url = String(L.url || '').replace(/\/+$/, '')
        this.key = L.key || ''
        this.on = !!(this.url && this.key)
    }

    get name() { return localStorage.getItem(NAME) || '' }
    set name(v) { localStorage.setItem(NAME, v) }

    // see nameProblem above
    problem(name) { return nameProblem(name) }

    headers(extra = {}) { return { apikey: this.key, Authorization: 'Bearer ' + this.key, ...extra } }

    // the fastest laps, fastest first: [{ name, time }]. The truck circuit's laps are the same table's rows whose name starts
    // with 'c.' (the name rule allows the dot; nobody types it): `track` 'car' reads those, 'jet' (the default) everything else
    async top(n = 10, track = 'jet')
    {
        if(!this.on) return null
        try
        {
            const f = (track === 'car' ? '&name=like.c.*' : '&name=not.like.c.*') + TESTS
            const r = await fetch(`${this.url}/rest/v1/laps?select=name,time&created_at=gte.${SINCE}${f}&order=time.asc&limit=${n}`, { headers: this.headers() })
            return r.ok ? (await r.json()).map(x => ({ name: track === 'car' ? String(x.name).slice(2) : x.name, time: +x.time })) : null
        }
        catch(e) { return null }
    }

    // post a lap; true when the board took it. A name nameProblem refuses is not sent. The truck's laps are stored as
    // 'c.' + the name (see top)
    async post(name, time, track = 'jet')
    {
        if(!this.on) return false
        name = tidyName(name)
        if(nameProblem(name) || !(time >= 15 && time <= 900)) return false
        this.name = name
        try
        {
            const row = { name: track === 'car' ? 'c.' + name : name, time: +time.toFixed(2) }
            const r = await fetch(`${this.url}/rest/v1/laps`, { method: 'POST', headers: this.headers({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }), body: JSON.stringify(row) })
            return r.ok
        }
        catch(e) { return false }
    }
}
