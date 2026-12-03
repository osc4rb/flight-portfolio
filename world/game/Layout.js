/* Layout.js — the island's plan as plain data and functions, with no imports (Stage.js re-exports all of it, and
   node can load it to check the plan). After husam.world's road (measured in .claude/shots/husam/SPEC.md): one closed
   loop, about 8 m wide, with ten stops in a set order, each a paved plaza beside the road with a painted pad by the
   kerb and its place set back facing the road. Ours runs 742 m: out of the start hangar's door, east along the
   airfield, north up the east side, west along the far shore and back down the west side to the hangar.
   Also here: the terrain (height, the coast, the grass map), so the road and the plazas sit level in gentle hills. */

// ---------------------------------------------------------------- small helpers
export function hash(x, y) { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296 }
export function vnoise(x, y) { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf)
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v }
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }

// ---------------------------------------------------------------- the start
// the start hangar (Hangar.js, starthangar.glb) at the runway's west end: its floor centre; the jet waits at (-1, -3)
// inside it facing the open front, so it rolls straight out onto the runway
export const HANGAR = { x: - 123, y: 0.64, z: - 109 }   // y: the floor top, 4 cm over the ground (0.6) so the two never z-fight
export const START_SPOT = { x: HANGAR.x - 8.6, y: HANGAR.y + 3.6, z: HANGAR.z - 5.7 }   // you, upstairs in its office (Reveal's disc)
export const START_TRUCK = { x: HANGAR.x - 2, z: HANGAR.z + 8 }   // the truck, inside by its roll-up door
export const START_DOOR = { x: HANGAR.x - 2, z: HANGAR.z + 12.6 }  // the roll-up door: its apron joins the road's start corner

// ---------------------------------------------------------------- the coast
export const R_LAND = 150                 // the island's smallest radius (m): the road and every place are inside it
// headlands and bays instead of a circle: the shore's radius turns with the bearing, 150 to 178 m, then the beach runs
// 28 m into the sea (terrain half-width 210)
let coastX = NaN, coastZ = NaN, coastLast = 0      // the last answer: Ground.js asks for the same point twice in a row (height, then grass)
export function coastR(x, z)
{
    if(x === coastX && z === coastZ) return coastLast
    const a = Math.atan2(z, x)
    const n = (Math.sin(2 * a + 0.7) * 0.45 + Math.sin(3 * a + 2.1) * 0.3 + Math.sin(5 * a + 4.0) * 0.2 + Math.sin(9 * a + 1.1) * 0.1) / 1.05
    coastX = x; coastZ = z; coastLast = R_LAND + 14 + 14 * Math.max(-1, Math.min(1, n))
    return coastLast
}
export const TE = 210, SEG = 140          // terrain half-extent and grid

// ---------------------------------------------------------------- the road
export const ROAD_W = 8
// control points of the closed Catmull-Rom loop, in driving order; s = 0 is the start line past the hangar's corner. Like
// his, it follows the shore about 35-45 m in (closer on the west), waves a little along the airfield, and swings in round
// the foot of the high ground on the far side (HILL), so no stretch runs dead straight
const LOOP = [ [ - 98, - 66 ], [ - 75, - 69 ], [ - 53, - 69 ], [ - 30, - 68 ], [ - 8, - 65 ], [ 15, - 63 ], [ 37, - 63 ], [ 60, - 65 ], [ 82, - 67 ], [ 101, - 63 ],
    [ 115, - 50 ], [ 120, - 31 ], [ 120, - 12 ], [ 117, 6 ], [ 112, 22 ], [ 108, 38 ], [ 106, 56 ], [ 101, 76 ], [ 90, 94 ], [ 73, 106 ], [ 54, 113 ], [ 35, 115 ],
    [ 18, 111 ], [ 5, 101 ], [ - 6, 87 ], [ - 19, 76 ], [ - 35, 73 ], [ - 51, 79 ], [ - 66, 82 ], [ - 80, 74 ], [ - 90, 60 ], [ - 100, 46 ], [ - 112, 32 ], [ - 122, 16 ],
    [ - 130, - 2 ], [ - 134, - 22 ], [ - 130, - 40 ], [ - 123, - 57 ], [ - 112, - 66 ] ]
function loopCurve(P, step = 2.5)
{
    const out = [], n = P.length
    for(let i = 0; i < n; i++)
    {
        const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n]
        const m = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step))
        for(let k = 0; k < m; k++)
        {
            const t = k / m, t2 = t * t, t3 = t2 * t
            out.push([ 0, 1 ].map(c => 0.5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t3)))
        }
    }
    return out
}
export const ROAD = { points: loopCurve(LOOP), S: [ 0 ], len: 0 }      // points (closed: the last joins the first), S: s at each point
{
    const P = ROAD.points
    for(let i = 1; i <= P.length; i++) { const a = P[i - 1], b = P[i % P.length]; ROAD.S.push(ROAD.S[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])) }
    ROAD.len = ROAD.S[P.length]
}
const wrapS = s => ((s % ROAD.len) + ROAD.len) % ROAD.len
// the point at s along the road and its direction of travel (tx, tz); right of travel is (-tz, tx)
export function roadAt(s)
{
    s = wrapS(s)
    const P = ROAD.points, S = ROAD.S
    let lo = 0, hi = P.length - 1
    while(lo < hi) { const m = (lo + hi + 1) >> 1; if(S[m] <= s) lo = m; else hi = m - 1 }
    const a = P[lo], b = P[(lo + 1) % P.length], l = S[lo + 1] - S[lo] || 1, t = (s - S[lo]) / l
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, tx: (b[0] - a[0]) / l, tz: (b[1] - a[1]) / l, s }
}
// the nearest point of the road to (x, z): its s, the distance to the centre line, and the side (+1 right of travel)
export function nearestRoad(x, z)
{
    const P = ROAD.points, n = P.length
    let best = Infinity, bs = 0, side = 1
    for(let i = 0; i < n; i++)
    {
        const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)), px = a[0] + dx * t - x, pz = a[1] + dz * t - z, d = px * px + pz * pz
        if(d < best) { best = d; bs = ROAD.S[i] + (ROAD.S[i + 1] - ROAD.S[i]) * t; side = (- dz * (x - a[0]) + dx * (z - a[1])) >= 0 ? 1 : - 1 }
    }
    return { s: bs, d: Math.sqrt(best), side }
}

// ---------------------------------------------------------------- the stops, in the order you pass them
// s along the road, side (+1 right of travel, -1 left), the plaza's depth (off the road) and width (along it), what
// Enter does there (door: that door's room · person: that section's panel · mail: the letter), the door id, and who
// stands on the plaza (a home.sections id). Like his: a plaza every 64-72 m, sides as the shore allows, the mailbox last.
// The story runs from the flight work by the runway, through the research, the squadron and the tools, to this site, the
// square, my room and the mailbox
const STOP_AT = [
    { id: 'hangar',  s: 38,  side: - 1, depth: 17, w: 24, kind: 'door', door: 'hangar' },
    { id: 'garage',  s: 102, side: - 1, depth: 18, w: 22, kind: 'door', door: 'garage', person: 'research' },
    { id: 'lab',     s: 166, side: - 1, depth: 18, w: 22, kind: 'door', door: 'lab' },
    { id: 'mission', s: 236, side: 1,   depth: 18, w: 22, kind: 'door', door: 'mission' },
    { id: 'cs37',    s: 304, side: 1,   depth: 18, w: 22, kind: 'door', door: 'cs37', person: 'leadership' },
    { id: 'bullets', s: 372, side: 1,   depth: 18, w: 34, kind: 'door', door: 'bullets', person: 'building', also: 'matcher' },
    { id: 'studio',  s: 440, side: 1,   depth: 18, w: 22, kind: 'door', door: 'studio' },
    { id: 'square',  s: 508, side: 1,   depth: 30, w: 32, kind: 'person', person: 'honors' },
    { id: 'room',    s: 578, side: - 1, depth: 18, w: 22, kind: 'door', door: 'room', person: 'life' },
    { id: 'mailbox', s: 650, side: - 1, depth: 9,  w: 12, kind: 'mail' },
]
const EDGE = ROAD_W / 2 + 0.8              // his: the plaza starts 0.8 m past the road's edge
export const STOPS = STOP_AT.map((a, index) =>
{
    const c = roadAt(a.s), rx = - c.tz, rz = c.tx, k = a.side
    const off = (along, out) => [ c.x + c.tx * along + rx * k * out, c.z + c.tz * along + rz * k * out ]
    const sp = roadAt(a.s - 9)
    return {
        ...a, index, off,
        road: [ c.x, c.z ], t: [ c.tx, c.tz ], r: [ rx, rz ],
        plaza: off(0, EDGE + a.depth / 2),                                 // the paved slab's centre
        site: a.kind === 'mail' ? off(0, EDGE + 4.6) : off(0, EDGE + a.depth * 0.66),   // the place, set back
        pad: a.kind === 'mail' ? off(0, EDGE + 1.8) : off(0, EDGE + 3.4),               // the painted pad by the kerb
        yaw: Math.atan2(- rx * k, - rz * k),                               // the place looks back at the road (along sin, cos)
        roadYaw: Math.atan2(c.tx, c.tz),
        spawn: { x: sp.x, z: sp.z, yaw: Math.atan2(- sp.tz, sp.tx) },      // on the road 9 m before the pad, facing along the loop
    }
})
export const STOP = Object.fromEntries(STOPS.map(st => [ st.id, st ]))

// where each place stands: [ x, z, yaw ], the door facing along (sin yaw, cos yaw) (Room.js puts the doors there)
export const OLD_HANGAR = { x: STOP.hangar.pad[0], z: - 90.2, yaw: Math.PI }   // the runway hangar (garage.glb): its open front toward the pad, 6.6 m off it (HangarDoors.js)
export const HIDDEN_SPOTS = {
    cabin: [ ...STOP.room.site, STOP.room.yaw ],
    hangarDoor: [ OLD_HANGAR.x, OLD_HANGAR.z + 8, 0 ],          // in front of its doors
    doors: {
        garage: [ ...STOP.garage.site, STOP.garage.yaw ],
        lab: [ ...STOP.lab.site, STOP.lab.yaw ],
        mission: [ ...STOP.mission.site, STOP.mission.yaw ],
        cs37: [ ...STOP.cs37.site, STOP.cs37.yaw ],
        bullets: [ ...STOP.bullets.off(- 7.5, EDGE + 12), STOP.bullets.yaw ],
        matcher: [ ...STOP.bullets.off(8, EDGE + 12.5), STOP.bullets.yaw ],
        studio: [ ...STOP.studio.site, STOP.studio.yaw ],
    },
}
// the five people, in home.sections order (research, building, leadership, honors, life): each on a plaza, a little before
// its pad, facing the road. [ x, z, yaw ]. Ambience.js stands a lamp at (x + 3.2, z + 3.2) beside each: the spot is the
// first of a few where that lamp lands clear of the pad and the road
const PERSON_AT = { research: 'garage', building: 'bullets', leadership: 'cs37', honors: 'square', life: 'room' }
export const STATION_SPOTS = [ 'research', 'building', 'leadership', 'honors', 'life' ].map(id =>
{
    const st = STOP[PERSON_AT[id]]
    const tries = [ [ - 5.5, 5 ], [ 5.5, 5 ], [ - 6.5, 7 ], [ 6.5, 7 ], [ - 8, 6 ], [ 8, 6 ], [ - 9, 9 ], [ 9, 9 ], [ - 7.5, 3.5 ], [ 7.5, 3.5 ] ].map(([ a, o ]) => st.off(a, EDGE + o))
    const clear = ([ x, z ]) => Math.hypot(x + 3.2 - st.pad[0], z + 3.2 - st.pad[1]) > 7.5 && Math.abs((x + 3.2 - st.road[0]) * st.r[0] + (z + 3.2 - st.road[1]) * st.r[1]) > ROAD_W / 2 + 2.5
    return [ ...(tries.find(clear) || tries[0]), st.yaw ]
})
// the square: the fountain at the square stop's place, its slab disc reaching the road
export const PLAZA = { x: STOP.square.site[0], z: STOP.square.site[1], r: 15 }
export const MAILBOX_SPOT = { x: STOP.mailbox.site[0], z: STOP.mailbox.site[1], yaw: STOP.mailbox.yaw }
// a point `out` m in front of a spot's door
export const front = ([ x, z, yaw ], out) => [ x + Math.sin(yaw) * out, z + Math.cos(yaw) * out ]

// ---------------------------------------------------------------- the land between: where the goodies are
// (tokens, the chest, crates and bricks live here, off the road): the high ground inside the loop, the pond, the woods
// out on the east headland, the dunes along the far shore, the west cliffs and the airfield's grass
export const HILL = { x: - 8, z: 14, h: 13, r: 38 }                   // the island's high ground, inside the loop
export const POND = { x: 52, z: 34, r: 15 }                           // a pond inside the loop's east side
export const SIDE = {
    hill: [ HILL.x, HILL.z ], pond: [ POND.x, POND.z ], woods: [ 132, 30 ], dunes: [ 20, 140 ], cliffs: [ - 146, 30 ],
    meadow: [ - 62, 56 ], airfield: [ 20, - 90 ],
}

// ---------------------------------------------------------------- the truck circuit (Circuit.js)
// his CircuitArea (folio-2025's areas.glb) at 0.55 of his size (half size until 2 Dec; the owner asked for it a little bigger), in the
// west meadow inside the loop: world = (x, y, z) + S * the glb's circuit coordinates, scaled about the track's own centre (glb
// x 6.9, z -13.5; box x -69.2..83, z -97..70). First placed by search: clear of the road, the plazas, the pond and the foot of the
// high ground; 0.55 still clears the road and the square's plaza. Its ground is one level pad (PADS) that cuts the hill's west
// flank; nine overlapping circles keep the trees and the grass blades off it
const TS = 0.55, TC = { x: - 54.55, z: - 8.75 }
export const TRACK = { x: TC.x - TS * 6.9, z: TC.z + TS * 13.5, y: 2, S: TS,
    rect: { x0: TC.x - TS * 76.1, x1: TC.x + TS * 76.1, z0: TC.z - TS * 83.5, z1: TC.z + TS * 83.5 } }
const TRACK_AREAS = [ - 1, 0, 1 ].flatMap(i => [ - 1, 0, 1 ].map(j => ({ x: TC.x + i * TS * 56, z: TC.z + j * TS * 60, r: TS * 44 })))

// ---------------------------------------------------------------- terrain
// flat zones: the runway (x, z, half-width, half-depth)
export const FLAT = [ { x: 0, z: - 112, w: 118, d: 16 } ]
// every area's centre and the radius kept clear of trees (Stage.setTrees) and grass-free round it
export const AREAS = () => [ { x: PLAZA.x, z: PLAZA.z, r: 20 },
    ...TRACK_AREAS,
    ...STOPS.filter(st => st.kind !== 'person').map(st => ({ x: st.plaza[0], z: st.plaza[1], r: Math.max(st.depth, st.w) / 2 + 2 })) ]

// his ground: grass in islands on sand (0 sand, 1 grass), and sand round every area, so each place stands in its own
// clearing. Ground.js paints it, Grass.js grows blades only where it is high, the trees stand on it (setTrees)
let AREA_LIST = null
export function grassMask(x, z)
{
    AREA_LIST = AREA_LIST || AREAS()
    // greener than his (husam.world's plazas sit in grass): sand shows in patches; under each plaza the blades stop (the slab covers it)
    let k = smooth(0.28, 0.44, vnoise(x * 0.035 + 11, z * 0.035 - 4) * 0.75 + vnoise(x * 0.12 + 2, z * 0.12 + 9) * 0.25)
    for(const c of AREA_LIST)          // the box test first: Ground.js asks this a million times at load
    {
        const dx = x - c.x, dz = z - c.z, R = c.r + 1
        if(dx >= R || dx <= - R || dz >= R || dz <= - R) continue
        const d = Math.hypot(dx, dz); if(d < R) k *= smooth(c.r * 0.6, R, d)
    }
    return k
}

// the hills before any levelling: rolling ground, the high ground inside the loop, headlands out by the shore and a pond
export function rise(x, z)
{
    const r = Math.hypot(x, z)
    let h = (vnoise(x * 0.02, z * 0.02) - 0.5) * 7 + (vnoise(x * 0.06 + 9, z * 0.06) - 0.5) * 2 + 2.6
    const hx = x - HILL.x, hz = z - HILL.z
    h += HILL.h * Math.exp(- (hx * hx + hz * hz) / (HILL.r * HILL.r))
    h += smooth(122, 152, r) * smooth(0.3, 0.75, vnoise(x * 0.016 + 40, z * 0.016)) * 11
    h = 1.2 + Math.log(1 + Math.exp((h - 1.2) * 1.6)) / 1.6           // low ground eases out at 1.2 m: no sea inland
    const px = x - POND.x, pz = z - POND.z, pd = Math.sqrt(px * px + pz * pz)
    if(pd < POND.r * 1.8) h = h * smooth(POND.r * 0.55, POND.r * 1.8, pd) - 2.2 * (1 - smooth(POND.r * 0.3, POND.r, pd))
    return h
}

// the island before the road: the hills, the airfield and the start hangar's spit levelled, the beach down to the sea
export function base(x, z)
{
    const r = Math.hypot(x, z)
    let h = rise(x, z)
    let flat = 0
    for(const f of FLAT) flat = Math.max(flat, 1 - smooth(0.75, 1.25, Math.max(Math.abs(x - f.x) / f.w, Math.abs(z - f.z) / f.d)))
    // the airfield: flat from the runway north past the hangars and the road along it (fading 52-68 m out), and south
    // of it one low beach down to the sea, so no ridge stands across the strip
    const dz = z + 112, rwX = 1 - smooth(112, 124, Math.abs(x))
    flat = Math.max(flat, rwX * (dz > 0 ? 1 - smooth(52, 68, dz) : 1))
    // the start hangar's ground, out past the runway's west end on a spit of land, wide enough on the north side for
    // the truck's apron up to the road's corner
    const west = smooth(- 96, - 104, x) * (1 - smooth(140, 150, - x)) * (1 - smooth(22, 34, Math.abs(z + 104)))
    flat = Math.max(flat, west)
    h = h * (1 - flat) + 0.6 * flat
    if(r > R_LAND)                     // coastR is never under R_LAND, so inside it the beach term is 0
    {
        const rc = coastR(x, z), coast = smooth(rc, rc + 28, r) * (1 - rwX * (1 - smooth(10, 16, Math.abs(dz)))) * (1 - west)   // beach down into the sea; not under the runway's ends
        h = h * (1 - coast) - 4 * coast
    }
    return h
}

// the road's own height: the ground under it, smoothed along it so it rolls gently (about ±30 m of road), then a field
// on the terrain grid: each node's distance to the road's centre line and the road's height there. height() blends the
// ground into the road within 17 m of it
export const RF = (() =>
{
    const P = ROAD.points, n = P.length, raw = P.map(([ x, z ]) => base(x, z))
    let y = raw
    for(let pass = 0; pass < 3; pass++)
    {
        const W = 10, out = new Array(n)
        for(let i = 0; i < n; i++) { let s = 0; for(let k = - W; k <= W; k++) s += y[(i + k + n) % n]; out[i] = s / (2 * W + 1) }
        y = out
    }
    y = y.map(v => Math.max(0.6, v))
    const N = SEG + 1, cell = 2 * TE / SEG, D = new Float32Array(N * N).fill(99), Y = new Float32Array(N * N), R = 24
    for(let i = 0; i < n; i++)
    {
        const a = P[i], b = P[(i + 1) % n], ya = y[i], yb = y[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1
        const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - R + TE) / cell)), i1 = Math.min(SEG, Math.ceil((Math.max(a[0], b[0]) + R + TE) / cell))
        const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - R + TE) / cell)), j1 = Math.min(SEG, Math.ceil((Math.max(a[1], b[1]) + R + TE) / cell))
        for(let j = j0; j <= j1; j++) for(let k = i0; k <= i1; k++)
        {
            const x = - TE + k * cell, z = - TE + j * cell
            const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)), d = Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)
            const o = k + j * N
            if(d < D[o]) { D[o] = d; Y[o] = ya + (yb - ya) * t }
        }
    }
    return { N, cell, D, Y, y }
})()
// the road's height at s (the smoothed profile)
export function roadY(s)
{
    const S = ROAD.S, n = ROAD.points.length
    s = wrapS(s)
    let lo = 0, hi = n - 1
    while(lo < hi) { const m = (lo + hi + 1) >> 1; if(S[m] <= s) lo = m; else hi = m - 1 }
    const t = (s - S[lo]) / (S[lo + 1] - S[lo] || 1)
    return RF.y[lo] + (RF.y[(lo + 1) % n] - RF.y[lo]) * t
}
let RFd = 99, RFy = 0                     // roadField's answer (no allocation: Ground.js asks a million times)
function roadField(x, z)
{
    const N = RF.N, c = RF.cell, fx = (x + TE) / c, fz = (z + TE) / c
    if(fx < 0 || fz < 0 || fx >= N - 1 || fz >= N - 1) { RFd = 99; return }
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = i + j * N, D = RF.D, Y = RF.Y
    if(D[o] > 40 && D[o + 1] > 40 && D[o + N] > 40 && D[o + N + 1] > 40) { RFd = 99; return }
    RFd = (D[o] * (1 - u) + D[o + 1] * u) * (1 - v) + (D[o + N] * (1 - u) + D[o + N + 1] * u) * v
    RFy = (Y[o] * (1 - u) + Y[o + 1] * u) * (1 - v) + (Y[o + N] * (1 - u) + Y[o + N + 1] * u) * v
}

// each plaza is levelled at the road's height there: a box along the road (w along, depth off it, from under the road's
// edge), or a disc (the square's fountain). { x, z, w, d, tx, tz, y } or { x, z, r, y, round }
export const PADS = [
    ...STOPS.map(st => { const c = st.off(0, (ROAD_W / 2 + EDGE + st.depth) / 2); return { x: c[0], z: c[1], w: st.w / 2 + 1, d: (EDGE + st.depth - ROAD_W / 2) / 2 + 1.5, tx: st.t[0], tz: st.t[1], y: roadY(st.s) } }),
    { x: PLAZA.x, z: PLAZA.z, r: PLAZA.r + 2, y: roadY(STOP.square.s), round: true },
    // the circuit's level ground: flat out to `a` of its half size, then down to the hills by `b`
    { x: TC.x, z: TC.z, w: TS * 80, d: TS * 88, tx: 1, tz: 0, y: TRACK.y, a: 0.97, b: 1.25 },
]

export function height(x, z)
{
    let h = base(x, z)
    roadField(x, z)
    if(RFd < 18) { const k = 1 - smooth(ROAD_W / 2 + 1.5, ROAD_W / 2 + 13, RFd); h += (RFy - h) * k }
    for(const f of PADS)
    {
        const ex = (f.round ? f.r : Math.max(f.w, f.d)) * 1.5
        if(x - f.x >= ex || f.x - x >= ex || z - f.z >= ex || f.z - z >= ex) continue
        const dx = x - f.x, dz = z - f.z
        const q = f.round ? Math.hypot(dx, dz) / f.r : Math.max(Math.abs(dx * f.tx + dz * f.tz) / f.w, Math.abs(- dx * f.tz + dz * f.tx) / f.d)
        const k = 1 - smooth(f.a || 0.85, f.b || 1.35, q)
        if(k > 0) h += (f.y - h) * k
    }
    return h
}

// height, coastR and grassMask with everything they read, as source text: Ground.js runs them in workers to make the
// ground map off the main thread. If they come to read anything not listed here, the worker fails and Ground.js makes
// the map on the main thread instead
export function terrainSource()
{
    AREA_LIST = AREA_LIST || AREAS()
    const json = JSON.stringify, arr = a => '[' + Array.from(a, v => Math.round(v * 100) / 100).join(',') + ']'
    return `const R_LAND = ${R_LAND}, TE = ${TE}, ROAD_W = ${ROAD_W}, FLAT = ${json(FLAT)}, PADS = ${json(PADS)}, HILL = ${json(HILL)}, POND = ${json(POND)}, smooth = ${smooth}
        const RF = { N: ${RF.N}, cell: ${RF.cell}, D: new Float32Array(${arr(RF.D)}), Y: new Float32Array(${arr(RF.Y)}) }
        let AREA_LIST = ${json(AREA_LIST)}, coastX = NaN, coastZ = NaN, coastLast = 0, RFd = 99, RFy = 0
        ${hash}
        ${vnoise}
        ${rise}
        ${base}
        ${roadField}
        ${coastR}
        ${height}
        ${grassMask}`
}
