/* Leaderboard.js — the shared lap board. Laps go to a Supabase table (tools/supabase/laps.sql) through its REST API
   with the project's public anon key; the table only allows reading and adding. With no project set in site.js →
   world.leaderboard, `on` is false and the race keeps its best times on this device only. */
import { Game } from '../engine/Game.js'

const NAME = 'world-race-name'
// The lap changed on 2 Dec 2026 (Course.js: the woven lap): laps of the first lap stay in the table but are not shown
const SINCE = '2026-12-02T05:00:00Z'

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

    headers(extra = {}) { return { apikey: this.key, Authorization: 'Bearer ' + this.key, ...extra } }

    // the fastest laps, fastest first: [{ name, time }]. The truck circuit's laps are the same table's rows whose name starts
    // with 'c.' (the name rule allows the dot; nobody types it): `track` 'car' reads those, 'jet' (the default) everything else
    async top(n = 10, track = 'jet')
    {
        if(!this.on) return null
        try
        {
            const f = track === 'car' ? '&name=like.c.*' : '&name=not.like.c.*'
            const r = await fetch(`${this.url}/rest/v1/laps?select=name,time&created_at=gte.${SINCE}${f}&order=time.asc&limit=${n}`, { headers: this.headers() })
            return r.ok ? (await r.json()).map(x => ({ name: track === 'car' ? String(x.name).slice(2) : x.name, time: +x.time })) : null
        }
        catch(e) { return null }
    }

    // post a lap; true when the board took it. The truck's laps are stored as 'c.' + the name (see top)
    async post(name, time, track = 'jet')
    {
        if(!this.on) return false
        name = String(name).replace(/[^A-Za-z0-9 ._'-]/g, '').trim().slice(0, 16)
        if(!name || !(time >= 15 && time <= 900)) return false
        this.name = name
        try
        {
            const row = { name: track === 'car' ? 'c.' + name.slice(0, 14) : name, time: +time.toFixed(2) }
            const r = await fetch(`${this.url}/rest/v1/laps`, { method: 'POST', headers: this.headers({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }), body: JSON.stringify(row) })
            return r.ok
        }
        catch(e) { return false }
    }
}
