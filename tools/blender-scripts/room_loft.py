"""room_loft.py - builds world/models/room.glb, Oscar's room behind the cabin door (door 1), as a New York loft.

Style: after the published production notes on Netflix's Entergalactic (2022): a Lower Manhattan loft, tall industrial
windows onto a skyline of simple blocks with flat coloured window squares, the Empire State and Chrysler buildings as
far silhouettes, a painted look carried by colour (flat saturated fields, brush-like gradients, hard graphic shadow
shapes instead of soft AO), a dusk palette (blue and violet outside, amber and magenta pools inside, a few neons).
Only the style: no frames, characters, logos, lettering or art from the film. Every model here is built in code.

Run (Blender 4.5 LTS portable, in tools/blender/):
    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/room_loft.py -- world/models
    add  --preview <dir>       to render two PNGs from Room.js's orbit camera afterwards (from the exported GLB)
    or   --preview-only <dir>  to render them without rebuilding

The light is not baked by Cycles. Each face corner gets a colour computed here (CORNER-domain COLOR_0): the object's
flat colour times a painted light (a violet ambient, hard-edged pools from the pendants, the desk lamp and the paper
lantern, cool window light through the steel grids, graphic drop shadows under things, neon and monitor glows),
then brush-noise variation. Shadows are single ray casts, so their edges are hard. Room.js shows the room unlit
(MeshBasicMaterial with vertex colours), so this is the final look.

Room.js contract, unchanged from bake_models.py room() (Blender X right, Y back, Z up; glTF x, z up -> y, -y -> z):
  - nodes Room (static, one primitive), Shelf, Computer, Screen (0.8 x 0.45 plane, UVs, the CV is laid on it),
    Board, BoardFace (1.5 x 1.0 plane, UVs, the projects texture times its vertex colour), Phone, Chair (sways about
    its origin: the post), Lamp, and the empty Steam over the mug
  - Room.js cuts Laptop and Radio out of Room, and Trophy and ModelJet out of Shelf, by fixed boxes (Room.js CARVE),
    so those props sit exactly in those boxes and nothing else of Room or Shelf does
  - the poster (Room.js adds the picture at x -0.12, z 1.55 on the back wall) and the clock (Room.js adds the hands at
    x -0.12, z 2.2) keep their frames where they were; the back wall's face stays at Blender y 2.1
  - floor 4.8 x 4.2 m (x -2.4..2.4, y -2.1..2.1), walls 3.3 m, so Room.js's orbit (centre 1.05 m up, distance 7.5,
    FOV 30, half width 3.9) still frames it
"""
import bpy, bmesh, math, os, sys, random
import numpy as np
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.abspath(ARGS[0] if ARGS and not ARGS[0].startswith('--') else 'world/models')


def _opt(flag):
    return os.path.abspath(ARGS[ARGS.index(flag) + 1]) if flag in ARGS else None


PREVIEW = _opt('--preview') or _opt('--preview-only')
ONLY_PREVIEW = '--preview-only' in ARGS
GLB = os.path.join(OUT, 'room.glb')

X0, X1, Y0, Y1, H, TW = -2.4, 2.4, -2.1, 2.1, 3.3, 0.3          # floor 4.8 x 4.2, walls 3.3 high, 0.3 thick
WINS = ((-0.55, 0.45), (-1.85, -0.85))                           # the two street windows in the left wall (y ranges)
WZ0, WZ1 = 0.75, 2.85                                            # sill and head
BRICK_Y = 2.088                                                  # the bricks' face (mortar at 2.1)
CUT = '#231b36'                                                  # the cut edges of the diorama


# ------------------------------------------------------------------------------------------------ colour helpers
def hx(c):
    if not isinstance(c, str):
        return tuple(c)
    h = c.lstrip('#')
    return tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))


def mixc(a, b, t):
    a, b = hx(a), hx(b)
    return tuple(x + (y - x) * t for x, y in zip(a, b))


def vary(c, rnd, amt=0.08):
    """A hand-mixed variant of a colour: value and a little warm/cool drift."""
    c = hx(c); k = 1 + rnd.uniform(-amt, amt); w = rnd.uniform(-amt, amt) * 0.5
    return (min(1, c[0] * k * (1 + w)), min(1, c[1] * k), min(1, c[2] * k * (1 - w)))


def smooth(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a))) if b != a else (1.0 if x >= a else 0.0)
    return t * t * (3 - 2 * t)


# ------------------------------------------------------------------------------------------------ object registry
GRP = ['Room']


class group:
    def __init__(self, name): self.name = name
    def __enter__(self): GRP.append(self.name)
    def __exit__(self, *a): GRP.pop()


def reg(o, col, emit=0.0, jit=0.07, cast=True, grp=None):
    o['col'] = list(hx(col)); o['emit'] = float(emit); o['jit'] = float(jit); o['cast'] = 1.0 if cast else 0.0
    o['grp'] = grp or GRP[-1]
    return o


def attrs(o):
    """Per-face base colour, emission, brush amount and shadow casting, from the object's props (once)."""
    me = o.data
    if 'base' in me.attributes:
        return o
    n = len(me.polygons)
    a = me.attributes.new('base', 'FLOAT_VECTOR', 'FACE'); a.data.foreach_set('vector', list(o['col']) * n)
    for key in ('emit', 'jit', 'cast'):
        b = me.attributes.new(key, 'FLOAT', 'FACE'); b.data.foreach_set('value', [o[key]] * n)
    return o


def _sel(o):
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o; o.select_set(True)


def _post(o, col, name, bevel=0.0, segs=1, sm=None, dens=0.0, **kw):
    o.name = name
    _sel(o)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0:
        md = o.modifiers.new('b', 'BEVEL'); md.width = bevel; md.segments = segs; md.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier=md.name)
    if dens:
        densify(o, dens)
    if sm:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(sm))
    else:
        bpy.ops.object.shade_flat()
    o.select_set(False)
    return reg(o, col, **kw)


def box(name, size, loc, col, rot=(0, 0, 0), bevel=0.0, **kw):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.scale = size; o.rotation_euler = rot
    return _post(o, col, name, bevel, **kw)


def bx(name, x0, x1, y0, y1, z0, z1, col, **kw):
    return box(name, (x1 - x0, y1 - y0, z1 - z0), ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), col, **kw)


def cyl(name, r, depth, loc, col, rot=(0, 0, 0), verts=24, r2=None, bevel=0.0, sm=40, fill=True, **kw):
    ft = 'NGON' if fill else 'NOTHING'
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=verts, location=loc, rotation=rot, end_fill_type=ft)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=depth, vertices=verts, location=loc, rotation=rot, end_fill_type=ft)
    return _post(bpy.context.active_object, col, name, bevel, sm=sm, **kw)


def ball(name, r, loc, col, scale=(1, 1, 1), rot=(0, 0, 0), segs=16, rings=8, sm=80, **kw):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=segs, ring_count=rings)
    o = bpy.context.active_object; o.scale = scale; o.rotation_euler = rot
    return _post(o, col, name, sm=sm, **kw)


def rod(name, a, b, r, col, verts=8, **kw):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, vertices=verts, location=(a + b) / 2)
    o = bpy.context.active_object; o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return _post(o, col, name, sm=70, **kw)


def torus(name, R, r, loc, col, rot=(0, 0, 0), segs=32, rsegs=8, **kw):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=segs, minor_segments=rsegs,
                                     location=loc, rotation=rot)
    return _post(bpy.context.active_object, col, name, sm=70, **kw)


def tube(name, pts, r, col, closed=False, sharp=False, res=6, **kw):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = r; cu.bevel_resolution = 1; cu.resolution_u = res; cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for p, q in zip(sp.bezier_points, pts):
        p.co = q; p.handle_left_type = p.handle_right_type = 'VECTOR' if sharp else 'AUTO'
    sp.use_cyclic_u = closed
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    _sel(o); bpy.ops.object.convert(target='MESH')
    return _post(bpy.context.active_object, col, name, sm=70, **kw)


def slab(name, pts, thick, col, **kw):
    """A flat polygon extruded along its normal by thick, centred on it."""
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new(p) for p in pts])
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    nv = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    n = f.normal.copy()
    bmesh.ops.translate(bm, vec=n * thick, verts=nv)
    bmesh.ops.translate(bm, vec=n * (-thick / 2), verts=list(bm.verts))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return _post(o, col, name, **kw)


def plane(name, w, h, loc, rot, col, **kw):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.scale = (w, h, 1)
    return _post(o, col, name, **kw)


def join(objs, name):
    objs = [o for o in objs if o is not None]
    for o in objs:
        attrs(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object; o.name = name
    o.select_set(False)
    return o


def turn(o, rz, pivot, rx=0.0, ry=0.0):
    """Rotate o about pivot and bake it in; the origin ends at the pivot."""
    bpy.context.scene.cursor.location = pivot
    _sel(o); bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    o.rotation_euler = (rx, ry, rz)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.select_set(False)
    return o


def densify(o, step):
    bm = bmesh.new(); bm.from_mesh(o.data)
    for _ in range(5):
        long = [e for e in bm.edges if e.calc_length() > step]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bm.to_mesh(o.data); bm.free()


class MB:
    """Flat-faced geometry written straight into a mesh: grids, quads and discs, each face with its own colour."""
    def __init__(self, name, emit=0.0, jit=0.06, cast=True, grp=None):
        self.name, self.emit, self.jit, self.cast, self.grp = name, emit, jit, cast, grp
        self.v, self.f, self.fc, self.fe, self.fj, self.fk = [], [], [], [], [], []

    def _face(self, idx, col, emit, jit, cast):
        self.f.append(idx); self.fc.append(hx(col))
        self.fe.append(self.emit if emit is None else emit)
        self.fj.append(self.jit if jit is None else jit)
        self.fk.append((1.0 if self.cast else 0.0) if cast is None else (1.0 if cast else 0.0))

    def poly(self, pts, col, emit=None, jit=None, cast=None):
        i = len(self.v); self.v += [tuple(p) for p in pts]
        self._face(tuple(range(i, i + len(pts))), col, emit, jit, cast)

    def grid(self, o, u, v, col, step=0.05, nu=None, nv=None, emit=None, jit=None, cast=None):
        """Parallelogram o + s*u + t*v, normal u x v; col is a colour or fn(s, t, point) -> colour."""
        o, u, v = Vector(o), Vector(u), Vector(v)
        nu = nu or max(1, math.ceil(u.length / step - 1e-6)); nv = nv or max(1, math.ceil(v.length / step - 1e-6))
        b = len(self.v)
        for j in range(nv + 1):
            for i in range(nu + 1):
                self.v.append(tuple(o + u * (i / nu) + v * (j / nv)))
        for j in range(nv):
            for i in range(nu):
                a = b + j * (nu + 1) + i
                c = col((i + 0.5) / nu, (j + 0.5) / nv, o + u * ((i + 0.5) / nu) + v * ((j + 0.5) / nv)) if callable(col) else col
                if c is None:
                    continue
                self._face((a, a + 1, a + nu + 2, a + nu + 1), c, emit, jit, cast)

    def disc(self, c, u, v, r, col, segs=40, rings=1, a0=0.0, a1=math.tau, emit=None, jit=None, cast=None):
        """A disc (or a sector a0..a1) in the plane of unit vectors u, v around c; normal u x v."""
        c, u, v = Vector(c), Vector(u).normalized(), Vector(v).normalized()
        full = abs(a1 - a0 - math.tau) < 1e-6
        n = segs if full else max(2, int(segs * (a1 - a0) / math.tau))
        ring = []
        for k in range(rings + 1):
            rr = r * k / rings
            row = []
            for s in range(n if full else n + 1):
                a = a0 + (a1 - a0) * s / n
                row.append(len(self.v)); self.v.append(tuple(c + (u * math.cos(a) + v * math.sin(a)) * rr))
            ring.append(row)
        m = len(ring[0])
        for k in range(rings):
            for s in range(n):
                s2 = (s + 1) % m if full else s + 1
                cc = col(k, s) if callable(col) else col
                if k == 0:
                    self._face((ring[0][0], ring[1][s], ring[1][s2]), cc, emit, jit, cast)
                else:
                    self._face((ring[k][s], ring[k + 1][s], ring[k + 1][s2], ring[k][s2]), cc, emit, jit, cast)

    def build(self):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata(self.v, [], self.f)
        me.update()
        n = len(me.polygons)
        assert n == len(self.f), (self.name, n, len(self.f))
        a = me.attributes.new('base', 'FLOAT_VECTOR', 'FACE'); a.data.foreach_set('vector', [x for c in self.fc for x in c])
        for key, vals in (('emit', self.fe), ('jit', self.fj), ('cast', self.fk)):
            b = me.attributes.new(key, 'FLOAT', 'FACE'); b.data.foreach_set('value', vals)
        o = bpy.data.objects.new(self.name, me); bpy.context.collection.objects.link(o)
        o['col'] = [1, 1, 1]; o['emit'] = 0.0; o['jit'] = self.jit; o['cast'] = 1.0; o['grp'] = self.grp or GRP[-1]
        return o


def card(mb, origin, u, v, shapes, lift=0.0015):
    """Shapes painted on a flat card: origin, unit u (right), unit v (up), normal u x v. Each shape:
    ('rect', s0, t0, s1, t1, col) | ('disc', s, t, r, col) | ('half', s, t, r, col) | ('tri', (s,t), (s,t), (s,t), col)."""
    o, u, v = Vector(origin), Vector(u).normalized(), Vector(v).normalized(); nrm = u.cross(v)
    for k, sh in enumerate(shapes):
        off = nrm * lift * (k + 1)
        P = lambda s, t: o + u * s + v * t + off
        if sh[0] == 'rect':
            _, s0, t0, s1, t1, c = sh
            mb.grid(P(s0, t0), u * (s1 - s0), v * (t1 - t0), c, step=0.06)
        elif sh[0] == 'disc':
            _, s, t, r, c = sh
            mb.disc(P(s, t), u, v, r, c, segs=36, rings=2)
        elif sh[0] == 'half':
            _, s, t, r, c = sh
            mb.disc(P(s, t), u, v, r, c, segs=48, rings=2, a0=0.0, a1=math.pi)
        elif sh[0] == 'tri':
            _, a, b, c2, c = sh
            mb.poly([P(*a), P(*b), P(*c2)], c)


# ------------------------------------------------------------------------------------------------ the shell
def shell(rnd):
    # floor: wide planks running front to back, each run its own mixed colour
    fl = MB('floor', jit=0.05)
    oak = ['#b8763f', '#a9683a', '#c2834a', '#9c5c36', '#b06f3e']
    pw, x = 0.16, X0
    while x < X1 - 1e-6:
        w = min(pw, X1 - x); y = Y0 - rnd.uniform(0, 1.6)
        while y < Y1 - 1e-6:
            L = rnd.uniform(1.1, 2.3); ya, yb = max(y, Y0), min(y + L, Y1)
            if yb - ya > 0.01:
                fl.grid((x, ya, 0), (w, 0, 0), (0, yb - ya, 0), vary(rnd.choice(oak), rnd, 0.05), nu=4, step=0.035)
            y += L
        x += pw
    fl.build()

    # cut edges: the slab's front and right faces, the wall tops and ends (flat, unlit)
    cut = MB('cut', emit=1.0, cast=False)
    cut.grid((X0 - TW, Y0, -0.17), (X1 - X0 + TW, 0, 0), (0, 0, 0.17), CUT, nu=1, nv=1)
    cut.grid((X1, Y0, -0.17), (0, Y1 - Y0 + TW, 0), (0, 0, 0.17), CUT, nu=1, nv=1)
    cut.grid((X0 - TW, Y0, H), (TW, 0, 0), (0, Y1 - Y0 + TW, 0), CUT, nu=1, nv=1)
    cut.grid((X0 - TW, Y0, 0), (TW, 0, 0), (0, 0, H), CUT, nu=1, nv=1)
    cut.grid((X0, Y1, H), (X1 - X0, 0, 0), (0, TW, 0), CUT, nu=1, nv=1)
    cut.grid((X1, Y1, 0), (0, TW, 0), (0, 0, H), CUT, nu=1, nv=1)
    cut.build()

    # the left wall (the street side): painted plaster with two tall openings and their reveals
    lw = MB('leftwall', jit=0.07)
    plaster = '#7468a6'

    def hole(s, t, p):
        for y0, y1 in WINS:
            if y0 - 1e-6 < p.y < y1 + 1e-6 and WZ0 - 1e-6 < p.z < WZ1 + 1e-6:
                return None
        return plaster
    lw.grid((X0, Y0, 0), (0, Y1 - Y0, 0), (0, 0, H), hole, step=0.035)
    for y0, y1 in WINS:
        lw.grid((X0 - TW, y0, WZ0), (TW, 0, 0), (0, y1 - y0, 0), plaster, step=0.05)       # sill (up)
        lw.grid((X0 - TW, y0, WZ1), (0, y1 - y0, 0), (TW, 0, 0), plaster, step=0.05)       # head (down)
        lw.grid((X0 - TW, y0, WZ0), (0, 0, WZ1 - WZ0), (TW, 0, 0), plaster, step=0.05)     # jamb facing +y
        lw.grid((X0 - TW, y1, WZ0), (TW, 0, 0), (0, 0, WZ1 - WZ0), plaster, step=0.05)     # jamb facing -y
    lw.build()

    # the back wall (a party wall): exposed brick in American common bond, a header course every sixth row
    bw = MB('brick', jit=0.06)
    bw.grid((X0, Y1, 0), (X1 - X0, 0, 0), (0, 0, H), '#b98b86', step=0.06)                # mortar behind the bricks
    reds = ['#b04a3c', '#9c3f3a', '#be5843', '#8f3a42', '#a8474a', '#b5523a']
    course, gap = 0.0667, 0.010
    rows = int(H / course)
    for j in range(rows):
        z0 = j * course + gap / 2; header = j % 6 == 0
        L = 0.092 if header else 0.194
        x = X0 - (0 if j % 2 else (L + gap) / 2)
        while x < X1:
            a, b = max(x, X0), min(x + L, X1)
            if b - a > 0.02:
                c = vary(rnd.choice(reds), rnd, 0.09)
                # patches where old paint still clings to the brick
                if noise.noise(Vector(((a + b) * 0.9, z0 * 2.2, 3.1))) > 0.38:
                    c = mixc(c, '#d9b7a6', 0.55)
                bw.grid((a, BRICK_Y, z0), (b - a, 0, 0), (0, 0, course - gap), c, nu=4 if b - a > 0.15 else 2, nv=1)
            x += L + gap
    bw.build()

    # the windows: steel grids (3 x 6 panes), a deep sill board, two glints, and the city painted in each reveal
    for k, (y0, y1) in enumerate(WINS):
        steel = '#1b2133'; xs = X0 - 0.045
        fr = []
        fr.append(bx('wframe', xs - 0.02, xs + 0.02, y0, y0 + 0.05, WZ0, WZ1, steel))
        fr.append(bx('wframe', xs - 0.02, xs + 0.02, y1 - 0.05, y1, WZ0, WZ1, steel))
        fr.append(bx('wframe', xs - 0.02, xs + 0.02, y0, y1, WZ0, WZ0 + 0.05, steel))
        fr.append(bx('wframe', xs - 0.02, xs + 0.02, y0, y1, WZ1 - 0.05, WZ1, steel))
        for i in (1, 2):
            yy = y0 + 0.05 + (y1 - y0 - 0.1) * i / 3
            fr.append(bx('mullion', xs - 0.012, xs + 0.012, yy - 0.012, yy + 0.012, WZ0, WZ1, steel))
        for i in range(1, 6):
            zz = WZ0 + 0.05 + (WZ1 - WZ0 - 0.1) * i / 6
            fr.append(bx('muntin', xs - 0.012, xs + 0.012, y0, y1, zz - 0.01, zz + 0.01, steel))
        join(fr, 'window')
        bx('sillboard', X0 - 0.07, X0 + 0.07, y0 - 0.04, y1 + 0.04, WZ0 - 0.03, WZ0 + 0.012, '#8c5a3c', dens=0.06)
        gl = MB('glint', emit=1.0, cast=False, jit=0.0)
        for (s, t, w) in ((0.25, 1.6, 0.03), (0.42, 1.45, 0.012)):
            ya = y0 + s * (y1 - y0); za = t
            gl.poly([(xs - 0.006, ya, za), (xs - 0.006, ya + w, za), (xs - 0.006, ya + w + 0.35, za + 0.45),
                     (xs - 0.006, ya + 0.35, za + 0.45)], '#8f86d6')
        gl.build()
        skyline(y0, y1, rnd, k)


def skyline(y0, y1, rnd, k):
    """The city outside one window, painted on cards inside the 0.3 m reveal (unlit, cast no shadow). Rays from the
    camera go down and back through the reveal, so the part that shows is the back end of the window, raised a bit."""
    sky = MB('sky', emit=1.0, cast=False, jit=0.02)
    ya, yb, za, zb = y0 - 0.12, y1 + 0.12, WZ0 - 0.15, WZ1 + 0.12
    stops = [(0.5, '#f08c5a'), (1.15, '#e0607e'), (1.55, '#a8458f'), (2.05, '#5a3690'), (2.55, '#30296e'), (3.1, '#1d1a4c')]

    def skyc(s, t, p):
        z = p.z
        for (z0, c0), (z1, c1) in zip(stops, stops[1:]):
            if z <= z1:
                return mixc(c0, c1, smooth(z0, z1, z))
        return hx(stops[-1][1])
    xb = X0 - TW + 0.005
    sky.grid((xb, ya, za), (0, yb - ya, 0), (0, 0, zb - za), skyc, step=0.06)
    U, V = Vector((0, 1, 0)), Vector((0, 0, 1))
    if k == 0:   # the moon, a crescent: a pale disc with the sky's own colour over most of it
        sky.disc((xb + 0.004, y0 + 0.42 * (y1 - y0), 2.55), U, V, 0.07, '#ffe8c2', segs=28)
        sky.disc((xb + 0.007, y0 + 0.42 * (y1 - y0) + 0.028, 2.565), U, V, 0.062, skyc(0, 0, Vector((0, 0, 2.55))), segs=28)
    for _ in range(14):
        sy, sz = rnd.uniform(ya, yb), rnd.uniform(2.2, zb)
        sky.poly([(xb + 0.003, sy, sz), (xb + 0.003, sy + 0.008, sz), (xb + 0.003, sy + 0.008, sz + 0.008), (xb + 0.003, sy, sz + 0.008)], '#d8d0ff')
    sky.build()

    city = MB('city', emit=1.0, cast=False, jit=0.03)

    def block(x, a, b, z0, z1, col, lit=0.0, win=0.03, wins=('#ffbf5e', '#ffe3a3', '#78d6ff', '#ff7ac0'), cornice=None):
        city.grid((x, a, z0), (0, b - a, 0), (0, 0, z1 - z0), col, nu=1, nv=max(1, int((z1 - z0) / 0.2)))
        if cornice:
            city.grid((x + 0.001, a - 0.006, z1 - 0.018), (0, b - a + 0.012, 0), (0, 0, 0.018), cornice, nu=1, nv=1)
        if lit > 0:
            gap = win * 0.9; nyw = max(1, int((b - a - gap) / (win + gap))); nzw = max(1, int((z1 - z0 - 0.04) / (win * 1.4 + gap)))
            for i in range(nyw):
                for j in range(nzw):
                    if rnd.random() < lit:
                        wy = a + gap + i * (win + gap); wz = z1 - 0.04 - (j + 1) * (win * 1.4 + gap)
                        if wz < za:
                            continue
                        c = wins[0] if rnd.random() < 0.55 else rnd.choice(wins)
                        city.poly([(x + 0.002, wy, wz), (x + 0.002, wy + win, wz), (x + 0.002, wy + win, wz + win * 1.4), (x + 0.002, wy, wz + win * 1.4)], c)

    def tower(x, yc, z0, profile, col, lit=()):
        """A stepped silhouette: profile = [(half width, top z), ...] from the bottom up, above z0."""
        zb_ = z0
        for hw, zt in profile:
            city.grid((x, yc - hw, zb_), (0, 2 * hw, 0), (0, 0, zt - zb_), col, nu=1, nv=max(1, int((zt - zb_) / 0.2)))
            zb_ = zt
        for (wy, wz0, wz1) in lit:                       # a few lit window strips
            z = wz0
            while z < wz1:
                city.poly([(x + 0.002, yc + wy, z), (x + 0.002, yc + wy + 0.008, z), (x + 0.002, yc + wy + 0.008, z + 0.012), (x + 0.002, yc + wy, z + 0.012)], '#c9b8ff')
                z += 0.03

    far, haze = xb + 0.012, '#5d4f9e'
    if k == 0:   # the Empire State Building, the roof at 1.2 m above its base in this painting
        Hh, yc, z0 = 1.25, y0 + 0.74 * (y1 - y0), 1.02
        P = [(0.24, 0.07), (0.20, 0.21), (0.17, 0.26), (0.125, 0.73), (0.10, 0.82), (0.065, 0.93), (0.045, 1.0), (0.024, 1.07), (0.012, 1.11), (0.004, 1.19)]
        tower(far, yc, z0, [(hw * Hh, z0 + t * Hh) for hw, t in P], haze, lit=((-0.06, z0 + 0.4, z0 + 0.88), (0.035, z0 + 0.5, z0 + 0.9), (-0.01, z0 + 0.95, z0 + 1.15)))
    else:        # the Chrysler Building: the shaft, the stepped crown with its triangular windows, the needle
        Hh, yc, z0 = 1.2, y0 + 0.72 * (y1 - y0), 1.0
        P = [(0.11, 0.62), (0.085, 0.74), (0.07, 0.79)]
        tower(far, yc, z0, [(hw * Hh, z0 + t * Hh) for hw, t in P], haze, lit=((-0.05, z0 + 0.35, z0 + 0.7), (0.03, z0 + 0.4, z0 + 0.72)))
        zc = z0 + 0.79 * Hh
        for i in range(6):                                  # the crown's arches, narrowing
            hw = (0.07 - i * 0.0105) * Hh; h = 0.035 * Hh
            city.grid((far, yc - hw, zc), (0, 2 * hw, 0), (0, 0, h), haze, nu=1, nv=1)
            city.poly([(far + 0.002, yc - hw * 0.6, zc + 0.004), (far + 0.002, yc + hw * 0.6, zc + 0.004), (far + 0.002, yc, zc + h * 0.9)], '#f2e2b8')
            zc += h
        city.poly([(far, yc - 0.012, zc), (far, yc + 0.012, zc), (far, yc, zc + 0.24 * Hh)], haze)
    x1 = xb + 0.03           # far blocks, hazed
    yy = ya
    while yy < yb:
        w = rnd.uniform(0.07, 0.16); block(x1, yy, yy + w, za, rnd.uniform(1.1, 1.42), mixc('#463f8a', '#3a3580', rnd.random()), lit=0.25, win=0.016, wins=('#d9a55e', '#b993d6')); yy += w + rnd.uniform(0, 0.02)
    x2 = xb + 0.07           # mid blocks
    yy = ya
    while yy < yb:
        w = rnd.uniform(0.09, 0.2); block(x2, yy, yy + w, za, rnd.uniform(1.05, 1.75), mixc('#2c2a6e', '#332e78', rnd.random()), lit=0.45, win=0.022, cornice='#3d3888'); yy += w + rnd.uniform(0.02, 0.09)
    x3 = xb + 0.12           # near blocks, darkest, bigger windows, a water tank on one roof
    yy = ya; tank = False
    while yy < yb:
        w = rnd.uniform(0.18, 0.32); top = rnd.uniform(0.9, 1.3)
        block(x3, yy, yy + w, za, top, '#1c1a4a', lit=0.5, win=0.03, cornice='#2a2760')
        if not tank and yy + w > y0 + 0.35 * (y1 - y0):
            tank = True; ty = yy + w * 0.55; tz = top
            for lx in (-0.05, 0.05):
                city.poly([(x3 + 0.004, ty + lx - 0.004, tz), (x3 + 0.004, ty + lx + 0.004, tz), (x3 + 0.004, ty + lx * 0.7 + 0.004, tz + 0.09), (x3 + 0.004, ty + lx * 0.7 - 0.004, tz + 0.09)], '#141233')
            city.grid((x3 + 0.005, ty - 0.055, tz + 0.09), (0, 0.11, 0), (0, 0, 0.12), '#141233', nu=1, nv=1)
            city.poly([(x3 + 0.005, ty - 0.062, tz + 0.21), (x3 + 0.005, ty + 0.062, tz + 0.21), (x3 + 0.005, ty, tz + 0.27)], '#141233')
        yy += w + rnd.uniform(0.0, 0.05)
    city.build()


# ------------------------------------------------------------------------------------------------ the props
def leaf(loc, L, w, yaw, pitch, col, thick=0.006):
    d = Vector((-math.sin(yaw) * math.cos(pitch), math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
    return ball('leaf', 1, Vector(loc) + d * L / 2, col, (w / 2, L / 2, thick), (pitch, 0, yaw), 10, 5, jit=0.1)


def plant(base, rnd, n, reach, lf, cols, stem='#2e6a3a', up=(0.15, 0.75)):
    parts = []
    for k in range(n):
        yaw = k / n * math.tau + rnd.uniform(-0.4, 0.4)
        tilt = rnd.uniform(*up); ln = reach * rnd.uniform(0.55, 1.0)
        tip = Vector(base) + Vector((-math.sin(yaw) * math.sin(tilt), math.cos(yaw) * math.sin(tilt), math.cos(tilt))) * ln
        parts.append(rod('stem', base, tip, 0.006 if lf < 0.2 else 0.009, stem, 6))
        L = lf * rnd.uniform(0.8, 1.15)
        parts.append(leaf(tip, L, L * rnd.uniform(0.5, 0.62), yaw + rnd.uniform(-0.3, 0.3), rnd.uniform(-0.45, 0.35), cols[k % len(cols)]))
    return parts


GREENS = ['#3f9a4a', '#2f7d45', '#62b84a', '#2a6e52']
BOOKS = ['#d8456f', '#2b6fb3', '#f0b13a', '#3aa58c', '#7a3fa0', '#e86a3a', '#1f2a5c', '#efe6d6', '#c23b3b', '#5bc1d9', '#8a5a3a', '#2c2238']
INK = '#1b1a26'


def desk(rnd):
    DZ = 0.77
    bx('desktop', 0.2, 1.9, 1.38, 2.08, DZ - 0.045, DZ, '#9a5a34', bevel=0.006, dens=0.05)
    for x in (0.27, 1.83):                                    # steel trestles
        bx('leg', x - 0.02, x + 0.02, 1.44, 1.48, 0, DZ - 0.045, INK)
        bx('leg', x - 0.02, x + 0.02, 1.98, 2.02, 0, DZ - 0.045, INK)
        bx('legbar', x - 0.02, x + 0.02, 1.44, 2.02, 0.0, 0.03, INK)
        bx('legbar', x - 0.02, x + 0.02, 1.44, 2.02, DZ - 0.085, DZ - 0.045, INK)
    bx('crossbar', 0.27, 1.83, 1.99, 2.01, 0.16, 0.19, INK)
    # the computer: monitor (the Screen plane is its face), keyboard, mouse
    MX, MY, MZ = 0.95, 1.95, 1.13
    with group('Computer'):
        box('bezel', (0.86, 0.03, 0.51), (MX, MY, MZ), INK, bevel=0.008)
        box('mback', (0.56, 0.05, 0.34), (MX, MY + 0.035, MZ - 0.02), '#2a2838', bevel=0.012)
        box('neck', (0.06, 0.035, 0.3), (MX, MY + 0.07, DZ + 0.17), '#8f8aa8', bevel=0.006)
        box('mfoot', (0.26, 0.2, 0.014), (MX, MY + 0.02, DZ + 0.007), '#8f8aa8', bevel=0.004)
        box('keyboard', (0.44, 0.14, 0.018), (MX, 1.6, DZ + 0.009), '#2a2838', bevel=0.004)
        kb = MB('keys', jit=0.03)
        kb.grid((MX - 0.205, 1.54, DZ + 0.0185), (0.41, 0, 0), (0, 0.12, 0), lambda s, t, p: '#ff7a3d' if (int(s * 14), int(t * 5)) in ((0, 4), (13, 2)) else '#d8d0e8', nu=14, nv=5)
        kb.build()
        box('mouse', (0.06, 0.1, 0.03), (1.3, 1.58, DZ + 0.015), '#d8d0e8', bevel=0.012, segs=2)
    scr = plane('Screen', 0.8, 0.45, (MX, MY - 0.0155, MZ), (math.pi / 2, 0, 0), '#1a3a8c', emit=1.0, cast=False, grp='Screen')
    # the laptop, open and turned toward the chair (Room.js cuts it out: x 0.25..0.68, y 1.48..1.88, z above 0.7705)
    lp = [box('lapbase', (0.34, 0.23, 0.014), (0.46, 1.66, DZ + 0.009), '#bdb6d6', bevel=0.004),
          box('laplid', (0.34, 0.01, 0.22), (0.46, 1.795, DZ + 0.122), '#bdb6d6', rot=(math.radians(-14), 0, 0), bevel=0.003),
          box('lapscreen', (0.31, 0.004, 0.19), (0.46, 1.788, DZ + 0.122), '#3f8cff', rot=(math.radians(-14), 0, 0), emit=1.0, cast=False),
          box('lapkeys', (0.28, 0.1, 0.002), (0.46, 1.69, DZ + 0.017), '#3a3650')]
    turn(join(lp, 'laptop'), math.radians(11), (0.46, 1.66, DZ))
    # the mug and Steam, headphones, notebooks, a cactus, the cable down the back
    MUG = (1.5, 1.52)
    cyl('mug', 0.042, 0.095, (MUG[0], MUG[1], DZ + 0.0475), '#ff7a8a', verts=20)
    cyl('coffee', 0.036, 0.004, (MUG[0], MUG[1], DZ + 0.088), '#3a2018', verts=20)
    torus('mughandle', 0.028, 0.007, (MUG[0] + 0.045, MUG[1], DZ + 0.05), '#ff7a8a', rot=(math.pi / 2, 0, 0), segs=14, rsegs=6)
    st = bpy.data.objects.new('Steam', None); bpy.context.collection.objects.link(st); st.location = (MUG[0], MUG[1], DZ + 0.12)
    hp = [cyl('cup', 0.045, 0.03, (1.62, 1.95, DZ + 0.015), INK, verts=16),
          cyl('cup', 0.045, 0.03, (1.8, 1.92, DZ + 0.015), INK, verts=16),
          torus('band', 0.09, 0.008, (1.71, 1.935, DZ + 0.01), '#ff5b8a', segs=20, rsegs=6)]
    hp[-1].scale = (1, 0.45, 1)
    turn(join(hp, 'headphones'), math.radians(-10), (1.71, 1.935, DZ))
    box('notebook', (0.16, 0.22, 0.016), (1.72, 1.66, DZ + 0.008), '#2b6fb3', rot=(0, 0, math.radians(-9)), bevel=0.003)
    box('notebook', (0.15, 0.21, 0.012), (1.73, 1.65, DZ + 0.022), '#f0b13a', rot=(0, 0, math.radians(4)), bevel=0.003)
    cyl('pot', 0.04, 0.06, (0.26, 2.0, DZ + 0.03), '#e86a3a', verts=14, r2=0.034)
    cyl('cactus', 0.026, 0.12, (0.26, 2.0, DZ + 0.12), '#3f9a4a', verts=12, r2=0.02)
    tube('cable', [(MX + 0.05, MY + 0.06, 1.0), (MX + 0.08, 2.05, 0.7), (MX + 0.1, 2.06, 0.25), (1.05, 2.0, 0.01)], 0.007, INK)
    # the desk lamp (Lamp), an architect's lamp aimed at the desk
    LB = Vector((1.78, 1.98, DZ)); elbow, head = Vector((1.8, 2.0, 1.27)), Vector((1.56, 1.72, 1.24))
    d = Vector((-0.25, -0.35, -1)).normalized()
    with group('Lamp'):
        lm = [cyl('lampbase', 0.075, 0.02, (LB.x, LB.y, DZ + 0.01), '#ff5b3a', verts=20),
              rod('lamparm', LB + Vector((0, 0, 0.02)), elbow, 0.01, INK),
              rod('lamparm', elbow, head, 0.01, INK),
              ball('joint', 0.018, elbow, INK)]
        bpy.ops.mesh.primitive_cone_add(radius1=0.1, radius2=0.035, depth=0.13, vertices=24, location=head + d * 0.05,
                                        rotation=(-d).to_track_quat('Z', 'Y').to_euler(), end_fill_type='NOTHING')
        sh = bpy.context.active_object
        md = sh.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 0.006
        _sel(sh); bpy.ops.object.modifier_apply(modifier=md.name)
        lm.append(_post(sh, '#ff5b3a', 'lampshade', sm=60))
        lm.append(ball('bulb', 0.03, head + d * 0.07, '#fff0c8', emit=1.0, cast=False))
        join(lm, 'Lamp')
    # the chair: a shell on a swivel, turned off the desk (Chair sways about its post)
    CX, CY = 1.02, 1.0
    with group('Chair'):
        ch = [cyl('post', 0.028, 0.36, (CX, CY, 0.25), '#8f8aa8', verts=12)]
        for k in range(5):
            a = k / 5 * math.tau + 0.3
            tip = (CX + math.cos(a) * 0.3, CY + math.sin(a) * 0.3, 0.06)
            ch.append(rod('spoke', (CX, CY, 0.09), tip, 0.02, INK, 8))
            ch.append(ball('caster', 0.028, (tip[0], tip[1], 0.028), INK, segs=10, rings=6))
        ch.append(box('seat', (0.48, 0.46, 0.07), (CX, CY + 0.02, 0.47), '#2fb5a8', bevel=0.03, segs=2))
        ch.append(box('pad', (0.42, 0.4, 0.03), (CX, CY + 0.01, 0.515), '#ff7a3d', bevel=0.012, segs=2))
        ch.append(box('back', (0.46, 0.06, 0.4), (CX, CY + 0.25, 0.78), '#2fb5a8', rot=(math.radians(-10), 0, 0), bevel=0.03, segs=2))
        ch.append(rod('spine', (CX, CY + 0.2, 0.47), (CX, CY + 0.27, 0.64), 0.018, INK))
        o = join(ch, 'Chair'); turn(o, math.radians(-15), (CX, CY, 0))
    # the column beside the desk: cast iron, painted cream
    CC = (2.2, 1.75)
    col = [bx('plinth', CC[0] - 0.15, CC[0] + 0.15, CC[1] - 0.15, CC[1] + 0.15, 0, 0.12, '#c9b393', dens=0.08),
           cyl('base', 0.13, 0.08, (CC[0], CC[1], 0.16), '#c9b393', verts=24),
           cyl('shaft', 0.11, 2.5, (CC[0], CC[1], 1.45), '#c9b393', verts=24, r2=0.095, dens=0.1),
           torus('neck', 0.1, 0.014, (CC[0], CC[1], 2.66), '#c9b393', segs=24, rsegs=6),
           cyl('capital', 0.1, 0.3, (CC[0], CC[1], 2.85), '#c9b393', verts=24, r2=0.18),
           bx('abacus', CC[0] - 0.2, CC[0] + 0.2, CC[1] - 0.2, CC[1] + 0.2, 3.0, 3.08, '#c9b393'),
           bx('beam', CC[0] - 0.12, CC[0] + 0.12, 1.25, Y1, 3.08, H, '#3a2a40')]
    join(col, 'column')


def back_wall(rnd):
    """The credenza with the radio and turntable, the board, the poster frame, the clock, canvases, the art, the neons."""
    BX, BZ = -1.1, 1.58
    # the credenza: walnut, an open record cubby on the left and two sliding doors (top at 0.5)
    cr = [bx('credenza', -1.75, -0.45, 1.72, 2.08, 0.14, 0.5, '#7a4528', dens=0.06),
          bx('door', -1.18, -0.82, 1.712, 1.73, 0.17, 0.47, '#e8a93a', dens=0.06),
          bx('door', -0.82, -0.47, 1.712, 1.73, 0.17, 0.47, '#2b8f8a', dens=0.06),
          bx('cubby', -1.72, -1.2, 1.708, 1.73, 0.17, 0.47, '#2a1a1e', dens=0.06)]
    for x in (-1.7, -0.5):
        for y in (1.76, 2.04):
            cr.append(rod('peg', (x, y, 0.14), (x, y, 0.0), 0.014, INK))
    y = -1.71
    while y < -1.22:                                          # record sleeves standing in the cubby
        t = rnd.uniform(0.006, 0.012)
        cr.append(bx('sleeve', y, y + t, 1.735, 2.05, 0.18, 0.18 + rnd.uniform(0.26, 0.285), rnd.choice(BOOKS)))
        y += t + 0.002
    join(cr, 'credenza')
    # the radio (Room.js cuts it out: x -1.64..-1.26, y 1.85..2.05, z 0.5005..0.69)
    rd = [box('radio', (0.28, 0.14, 0.15), (-1.45, 1.95, 0.502 + 0.075), '#d8456f', bevel=0.012),
          cyl('dial', 0.03, 0.012, (-1.52, 1.876, 0.585), '#f0b13a', rot=(math.pi / 2, 0, 0), verts=16),
          box('grille', (0.1, 0.006, 0.08), (-1.39, 1.878, 0.575), INK),
          box('handle', (0.18, 0.02, 0.02), (-1.45, 1.95, 0.665), INK)]
    turn(join(rd, 'radio'), math.radians(4), (-1.45, 1.95, 0.5))
    # the turntable: plinth, platter, a record, the arm
    tt = [bx('plinth', -1.16, -0.74, 1.77, 2.05, 0.5, 0.58, '#e6dccb', dens=0.07),
          cyl('platter', 0.135, 0.012, (-0.98, 1.91, 0.586), '#2a2838', verts=32),
          cyl('record', 0.13, 0.004, (-0.98, 1.91, 0.594), '#141218', verts=32),
          cyl('label', 0.04, 0.002, (-0.98, 1.91, 0.597), '#ff7a3d', verts=20),
          rod('arm', (-0.8, 2.01, 0.6), (-0.9, 1.84, 0.6), 0.005, '#8f8aa8'),
          cyl('armbase', 0.022, 0.03, (-0.8, 2.01, 0.595), '#8f8aa8', verts=12)]
    join(tt, 'turntable')
    cyl('pot', 0.06, 0.1, (-0.6, 1.92, 0.55), '#5fd3b0', verts=16, r2=0.05)
    join(plant((-0.6, 1.92, 0.6), rnd, 8, 0.12, 0.09, GREENS, up=(0.1, 0.8)), 'plant')
    # the board (projects): a black steel frame round a cork face; BoardFace carries the projects texture
    with group('Board'):
        bd = [box('frame-t', (1.62, 0.05, 0.04), (BX, Y1 - 0.025, BZ + 0.53), INK),
              box('frame-b', (1.62, 0.05, 0.04), (BX, Y1 - 0.025, BZ - 0.53), INK),
              box('frame-l', (0.04, 0.05, 1.06), (BX - 0.79, Y1 - 0.025, BZ), INK),
              box('frame-r', (0.04, 0.05, 1.06), (BX + 0.79, Y1 - 0.025, BZ), INK),
              box('cork', (1.5, 0.03, 1.0), (BX, Y1 - 0.015, BZ), '#c08a58')]
        join(bd, 'Board')
    plane('BoardFace', 1.5, 1.0, (BX, Y1 - 0.031, BZ), (math.pi / 2, 0, 0), '#ffffff', grp='BoardFace', jit=0.0, dens=0.04)
    # the poster's frame (Room.js lays the picture at y 2.078) and the clock (Room.js adds the hands at y 2.0535)
    PX = -0.12
    box('posterframe', (0.38, 0.02, 0.52), (PX, Y1 - 0.01, 1.55), INK)
    cyl('clock', 0.13, 0.04, (PX, Y1 - 0.02, 2.2), INK, rot=(math.pi / 2, 0, 0), verts=32)
    cyl('clockface', 0.11, 0.004, (PX, Y1 - 0.042, 2.2), '#f6e7cf', rot=(math.pi / 2, 0, 0), verts=32, jit=0.02)
    # canvases leaning on the bricks between the credenza and the desk
    cv = MB('canvases', jit=0.05)
    def lean(x0, w, h, ang, shapes, y=BRICK_Y - 0.003):
        u = Vector((1, 0, 0)); v = Vector((0, math.sin(ang), math.cos(ang)))       # leaning back toward the wall
        base = Vector((x0, y - h * math.sin(ang) - 0.03, 0.0))
        nrm = u.cross(v)                                                            # faces the room (-y, up)
        o = base - nrm * 0.0
        # the stretcher's front edge and side (seen from the camera corner), then the painted face
        cv.grid(o + v * h - nrm * 0.03, nrm * 0.03, u * w, '#e6dccb', nu=1, nv=4)
        cv.grid(o + u * w - nrm * 0.03, v * h, nrm * 0.03, '#e6dccb', nu=8, nv=1)
        cv.grid(o, u * w, v * h, shapes[0][5], step=0.05)
        card(cv, o, u, v, shapes[1:], lift=0.002)
    lean(-0.43, 0.56, 0.82, 0.16, [('rect', 0, 0, 0.56, 0.82, '#22307a'), ('half', 0.28, 0.0, 0.24, '#ffcf4a'), ('rect', 0, 0.56, 0.56, 0.6, '#ff6a5c'), ('disc', 0.4, 0.68, 0.06, '#efe6d6')])
    lean(-0.36, 0.42, 0.55, 0.2, [('rect', 0, 0, 0.42, 0.55, '#5fd3b0'), ('tri', (0.05, 0.05), (0.37, 0.05), (0.21, 0.42), '#2c2238'), ('rect', 0.0, 0.47, 0.42, 0.5, '#d8456f')], y=BRICK_Y - 0.085)
    # a canvas hung over the desk
    card(cv, (0.5, BRICK_Y - 0.03, 2.12), (1, 0, 0), (0, 0, 1),
         [('rect', 0, 0, 0.92, 0.62, '#c2306a'), ('rect', 0.48, 0.1, 0.84, 0.52, '#5a2c8c'), ('disc', 0.36, 0.34, 0.2, '#ff8a3d'), ('rect', 0.06, 0.08, 0.86, 0.1, '#f0b13a')], lift=0.003)
    cv.build()
    bx('stretcher', 0.5, 1.42, BRICK_Y - 0.03, BRICK_Y, 2.12, 2.74, '#e6dccb', dens=0.08)
    # neons on the brick: a paper plane with its dashed trail over the board, a radio wave over the desk
    pink = [(-1.82, Y1 - 0.06, 2.34), (-1.55, Y1 - 0.06, 2.46), (-1.3, Y1 - 0.06, 2.4), (-1.05, Y1 - 0.06, 2.32), (-0.8, Y1 - 0.06, 2.42), (-0.62, Y1 - 0.06, 2.56)]
    dash = []
    for a, b in zip(pink, pink[1:]):
        a, b = Vector(a), Vector(b)
        dash.append(tube('neon', [a, a + (b - a) * 0.62], 0.013, '#ff3fa8', emit=1.0, cast=False))
    pl = [(-0.62, Y1 - 0.06, 2.56), (-0.36, Y1 - 0.06, 2.66), (-0.5, Y1 - 0.06, 2.52), (-0.62, Y1 - 0.06, 2.56), (-0.47, Y1 - 0.06, 2.6), (-0.36, Y1 - 0.06, 2.66)]
    dash.append(tube('neon', pl, 0.013, '#ff3fa8', sharp=True, emit=1.0, cast=False))
    join(dash, 'neonpink')
    wave = [(1.52 + i * 0.03, Y1 - 0.06, 2.42 + 0.07 * math.sin(i * 0.9)) for i in range(14)]
    tube('neon', wave, 0.012, '#4ff4ff', emit=1.0, cast=False, res=4)
    NEON_PTS.extend([Vector(p) for p in pink] + [Vector(p) for p in pl])
    WAVE_PTS.extend([Vector(p) for p in wave])
    for p in (pink[0], pink[-1], wave[0], wave[-1]):
        rod('standoff', (p[0], Y1 - 0.06, p[2]), (p[0], BRICK_Y, p[2]), 0.006, '#8f8aa8', 6)
    # snake plant in the corner by the shelf
    cyl('pot', 0.11, 0.26, (-1.92, 1.92, 0.13), '#2b6fb3', verts=20, r2=0.09)
    blades = []
    for k in range(9):
        a = k / 9 * math.tau + rnd.uniform(-0.3, 0.3); h = rnd.uniform(0.45, 0.8)
        blades.append(ball('blade', 1, (-1.92 + math.cos(a) * 0.04, 1.92 + math.sin(a) * 0.04, 0.26 + h / 2), rnd.choice(GREENS),
                           (0.028, 0.006, h / 2), (rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12), a), 10, 6))
    join(blades, 'snakeplant')


NEON_PTS, WAVE_PTS = [], []


def shelf(rnd):
    """The pipe shelf on the left wall, near the back: books, the trophy, the model jet, the RF gear and the drone."""
    sd, sy0, sy1 = 0.34, 0.6, 1.98
    sx = X0 + sd / 2
    levels = (0.03, 0.5, 0.97, 1.44, 1.93)
    top = [z + 0.015 for z in levels]
    bxx = X0 + 0.015
    sh = []
    for px in (X0 + 0.03, X0 + sd - 0.03):
        for py in (sy0 + 0.03, sy1 - 0.03):
            sh.append(cyl('pipe', 0.016, 1.96, (px, py, 0.98), INK, verts=10))
            sh.append(cyl('flange', 0.035, 0.012, (px, py, 0.006), INK, verts=12))
    for z in levels:
        sh.append(box('plank', (sd, sy1 - sy0, 0.03), (sx, (sy0 + sy1) / 2, z), '#a8683a', dens=0.08))

    def book(y, z, t, h, d, c, lean=0.0):
        sh.append(box('book', (d, t, h), (bxx + d / 2, y - math.sin(lean) * h / 2, z + math.cos(lean) * h / 2), c, rot=(lean, 0, 0), jit=0.1))
        if rnd.random() < 0.4:                               # a band of colour across the spine
            sh.append(box('band', (0.004, t + 0.002, h * 0.08), (bxx + d + 0.001, y - math.sin(lean) * h / 2, z + math.cos(lean) * h * rnd.uniform(0.2, 0.8)), rnd.choice(BOOKS), rot=(lean, 0, 0)))

    def books(y, z, n, hmax, ymax=9):
        for _ in range(n):
            t = rnd.uniform(0.024, 0.055); h = rnd.uniform(0.62, 1.0) * hmax; d = rnd.uniform(0.18, 0.26)
            if y + t > ymax:
                break
            book(y + t / 2, z, t, h, d, rnd.choice(BOOKS)); y += t + 0.002
        return y

    def lying(y, z, n, c0=0, ztop=None):
        for k in range(n):
            t = rnd.uniform(0.025, 0.04)
            if ztop is not None and k == n - 1:
                t = ztop - z
            sh.append(box('book', (rnd.uniform(0.2, 0.25), rnd.uniform(0.17, 0.24), t), (bxx + 0.14, y, z + t / 2), BOOKS[(c0 + k * 3) % len(BOOKS)], rot=(0, 0, math.radians(rnd.uniform(-6, 6))), jit=0.1))
            z += t
        return z

    # level 0: plywood crates, a red toolbox, binders
    y = sy0 + 0.05
    for c in ('#c08a52', '#b47c48'):
        sh.append(box('crate', (0.3, 0.3, 0.26), (bxx + 0.16, y + 0.15, top[0] + 0.13), c, rot=(0, 0, math.radians(rnd.uniform(-3, 3)))))
        sh.append(box('hole', (0.004, 0.1, 0.035), (bxx + 0.312, y + 0.15, top[0] + 0.2), '#3a2418'))
        y += 0.32
    sh.append(box('toolbox', (0.24, 0.36, 0.16), (bxx + 0.14, y + 0.19, top[0] + 0.08), '#e0402f'))
    sh.append(box('toolhandle', (0.03, 0.2, 0.025), (bxx + 0.14, y + 0.19, top[0] + 0.175), INK))
    y += 0.4
    for c in ('#2b6fb3', '#3aa58c', '#2b6fb3'):
        book(y + 0.035, top[0], 0.065, 0.32, 0.27, c); y += 0.068
    # level 1: books, a leaning one, the trophy (Room.js cuts it: x -2.31..-2.16, y 1.47..1.64), a paper stack
    y = books(sy0 + 0.04, top[1], 22, 0.36, ymax=1.3)
    book(y + 0.06, top[1], 0.035, 0.3, 0.22, '#f0b13a', lean=0.3)
    ty = 1.555
    sh += [cyl('trophybase', 0.05, 0.05, (bxx + 0.15, ty, top[1] + 0.0265), INK, verts=16),
           cyl('trophystem', 0.012, 0.08, (bxx + 0.15, ty, top[1] + 0.091), '#ffd04a', verts=10),
           cyl('trophycup', 0.028, 0.09, (bxx + 0.15, ty, top[1] + 0.176), '#ffd04a', verts=18, r2=0.06),
           torus('trophyhandle', 0.02, 0.006, (bxx + 0.15, ty - 0.05, top[1] + 0.19), '#ffd04a', rot=(0, math.pi / 2, 0), segs=12, rsegs=4),
           torus('trophyhandle', 0.02, 0.006, (bxx + 0.15, ty + 0.05, top[1] + 0.19), '#ffd04a', rot=(0, math.pi / 2, 0), segs=12, rsegs=4)]
    for k in range(5):
        sh.append(box('paper', (0.24, 0.2, 0.008), (bxx + 0.15, 1.83, top[1] + 0.004 + k * 0.008), '#efe6d6', rot=(0, 0, math.radians(rnd.uniform(-5, 5))), jit=0.03))
    # level 2: the model jet on a stand over a lying stack (Room.js cuts it: x -2.382..-2.07, y 0.63..0.93, z 1.099..1.25)
    jy = 0.806
    z = lying(jy, top[2], 3, 2, ztop=1.097)
    jz = 1.16
    sh += [cyl('jetstand', 0.03, 0.006, (bxx + 0.15, jy, 1.1025), INK, verts=14),
           rod('jetpost', (bxx + 0.15, jy, 1.1055), (bxx + 0.15, jy, jz), 0.004, INK, 6)]
    J = '#c9c6d8'
    jet = [rod('fuselage', (bxx + 0.15, jy - 0.14, jz), (bxx + 0.15, jy + 0.12, jz), 0.018, J, 12),
           cyl('nose', 0.018, 0.06, (bxx + 0.15, jy - 0.17, jz), J, rot=(math.pi / 2, 0, 0), verts=12, r2=0.002),
           slab('wing', [(bxx + 0.15, jy - 0.04, jz), (bxx + 0.27, jy + 0.06, jz), (bxx + 0.27, jy + 0.08, jz), (bxx + 0.15, jy + 0.07, jz)], 0.005, J),
           slab('wing', [(bxx + 0.15, jy - 0.04, jz), (bxx + 0.15, jy + 0.07, jz), (bxx + 0.03, jy + 0.08, jz), (bxx + 0.03, jy + 0.06, jz)], 0.005, J),
           slab('fin', [(bxx + 0.15, jy + 0.06, jz), (bxx + 0.15, jy + 0.12, jz), (bxx + 0.15, jy + 0.13, jz + 0.07)], 0.005, '#ff5b3a'),
           ball('canopy', 0.014, (bxx + 0.15, jy - 0.08, jz + 0.014), '#2c2238', (1, 2.2, 0.8))]
    jj = join(jet, 'modeljet')
    bpy.context.scene.cursor.location = (bxx + 0.15, jy, jz); _sel(jj); bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    jj.scale = (0.9, 0.9, 0.9); jj.select_set(False); turn(jj, math.radians(-25), (bxx + 0.15, jy, jz), rx=math.radians(6))
    _sel(jj); bpy.ops.object.transform_apply(location=False, rotation=True, scale=True); jj.select_set(False)
    sh.append(jj)
    y = books(sy0 + 0.4, top[2], 14, 0.4, ymax=1.62)
    sh.append(cyl('pot', 0.045, 0.07, (bxx + 0.16, 1.8, top[2] + 0.035), '#efe6d6', verts=14, r2=0.04))
    sh += plant((bxx + 0.16, 1.8, top[2] + 0.07), rnd, 10, 0.06, 0.06, GREENS[:3], up=(0.2, 1.1))
    # level 3: the RF bench: a software radio with two whips, a handheld, an analyser with its screen, coax
    sh += [box('sdr', (0.12, 0.16, 0.035), (bxx + 0.14, sy0 + 0.16, top[3] + 0.0175), '#8f95a8'),
           rod('whip', (bxx + 0.14, sy0 + 0.1, top[3] + 0.035), (bxx + 0.12, sy0 + 0.06, top[3] + 0.3), 0.003, INK, 6),
           rod('whip', (bxx + 0.14, sy0 + 0.22, top[3] + 0.035), (bxx + 0.13, sy0 + 0.27, top[3] + 0.28), 0.003, INK, 6),
           box('handheld', (0.05, 0.07, 0.17), (bxx + 0.2, sy0 + 0.36, top[3] + 0.085), '#2a2838'),
           rod('stubby', (bxx + 0.2, sy0 + 0.35, top[3] + 0.17), (bxx + 0.2, sy0 + 0.35, top[3] + 0.27), 0.006, INK, 6),
           box('knob', (0.02, 0.02, 0.02), (bxx + 0.2, sy0 + 0.38, top[3] + 0.18), '#ff7a3d'),
           box('analyser', (0.24, 0.3, 0.16), (bxx + 0.13, sy0 + 0.62, top[3] + 0.08), '#3a3550'),
           box('anscreen', (0.004, 0.16, 0.1), (bxx + 0.252, sy0 + 0.58, top[3] + 0.09), '#3fe0ff', emit=1.0, cast=False),
           torus('coax', 0.06, 0.008, (bxx + 0.15, sy0 + 0.88, top[3] + 0.01), INK, segs=20, rsegs=5),
           torus('coax', 0.055, 0.008, (bxx + 0.15, sy0 + 0.88, top[3] + 0.026), INK, segs=20, rsegs=5)]
    books(sy0 + 0.98, top[3], 12, 0.38, ymax=sy1 - 0.04)
    # the top: the quadcopter, a Yagi lying along the shelf, a trailing pothos
    dc, dz = Vector((bxx + 0.185, sy0 + 0.35, top[4] + 0.05)), top[4] + 0.05
    dr = [box('dbody', (0.12, 0.16, 0.05), dc, '#2a2a36'),
          box('battery', (0.06, 0.12, 0.03), dc + Vector((0, 0, 0.04)), '#ff6a3a'),
          box('gimbal', (0.04, 0.04, 0.04), dc + Vector((0, -0.09, -0.02)), INK)]
    for sx_, sy_ in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
        tip = dc + Vector((sx_ * 0.12, sy_ * 0.14, 0.0))
        dr.append(rod('arm', dc, tip, 0.01, '#2a2a36', 6))
        dr.append(cyl('motor', 0.018, 0.03, tip + Vector((0, 0, 0.015)), '#c7c2dc', verts=12))
        dr.append(cyl('prop', 0.075, 0.003, tip + Vector((0, 0, 0.034)), '#efe6d6', verts=24, jit=0.02))
        dr.append(cyl('leg', 0.006, 0.05, tip + Vector((0, 0, -0.03)), '#ff6a3a', verts=6))
    sh.append(join(dr, 'drone'))
    yb = [rod('boom', (bxx + 0.27, 1.2, top[4] + 0.012), (bxx + 0.27, 1.68, top[4] + 0.012), 0.008, INK, 6)]
    for k in range(6):
        yy = 1.24 + k * 0.08; L = 0.16 - k * 0.012
        yb.append(rod('element', (bxx + 0.27 - L, yy, top[4] + 0.02), (bxx + 0.27 + 0.02, yy, top[4] + 0.02), 0.003, '#c7c2dc', 6))
    sh.append(join(yb, 'yagi'))
    sh.append(cyl('pot', 0.06, 0.09, (bxx + 0.13, 1.82, top[4] + 0.045), '#d8456f', verts=16, r2=0.05))
    vine = [(bxx + 0.13, 1.82, top[4] + 0.09), (bxx + 0.3, 1.77, top[4] + 0.05), (bxx + 0.36, 1.72, top[4] - 0.25), (bxx + 0.37, 1.64, top[4] - 0.55)]
    sh.append(tube('vine', vine, 0.004, '#2e6a3a'))
    for k in range(9):
        t = k / 8; a, b = Vector(vine[min(3, int(t * 3))]), Vector(vine[min(3, int(t * 3) + 1)])
        p = a + (b - a) * (t * 3 - int(t * 3))
        sh.append(leaf(p, 0.07, 0.05, math.radians(90 + rnd.uniform(-50, 50)), rnd.uniform(-0.9, 0.2), rnd.choice(GREENS)))
    join(sh, 'Shelf')
    bpy.data.objects['Shelf']['grp'] = 'Shelf'


def left_side(rnd):
    """The radiator under the front window with the phone on its cover, the BMX, the lantern, the sills, drawings."""
    # radiator: cast-iron sections and a wood cover board (the phone stands on it at z 0.618)
    rad = []
    y = -1.6
    while y < -0.97:
        rad.append(box('section', (0.14, 0.04, 0.46), (X0 + 0.11, y + 0.02, 0.33), '#b8b2d6', bevel=0.012, segs=2))
        y += 0.05
    rad += [rod('pipe', (X0 + 0.11, -1.62, 0.12), (X0 + 0.11, -0.95, 0.12), 0.014, '#b8b2d6'),
            rod('valve', (X0 + 0.11, -0.95, 0.12), (X0 + 0.11, -0.9, 0.05), 0.012, '#b8b2d6')]
    join(rad, 'radiator')
    bx('cover', X0, -1.92, -1.66, -0.9, 0.598, 0.618, '#8c5a3c', dens=0.06)
    # the phone: a push-button desk set with the handset on the cradle and a coiled cord
    with group('Phone'):
        PH = Vector((-2.08, -1.38, 0.618))
        ph = [box('pbase', (0.2, 0.24, 0.06), PH + Vector((0, 0, 0.03)), '#ff6a5c', bevel=0.015, segs=2),
              box('pface', (0.16, 0.13, 0.02), PH + Vector((0.0, -0.04, 0.065)), '#ff6a5c', rot=(math.radians(14), 0, 0), bevel=0.006),
              box('cradle', (0.2, 0.06, 0.03), PH + Vector((0, 0.07, 0.075)), '#ff6a5c', bevel=0.01)]
        pad = MB('keypad', jit=0.02)
        n = Vector((0, -math.sin(math.radians(14)), math.cos(math.radians(14))))
        u = Vector((1, 0, 0)); v = n.cross(u)
        org = PH + Vector((0, -0.04, 0.065)) + n * 0.0105 - u * 0.0475 - v * 0.041
        for i in range(3):
            for j in range(4):
                c = org + u * (i * 0.035) + v * (j * 0.022)
                pad.grid(c, u * 0.025, v * 0.016, '#efe6d6' if (i, j) != (1, 0) else '#2c2238', nu=1, nv=1)
        ph.append(pad.build())
        hs = [rod('handset', PH + Vector((-0.085, 0.07, 0.11)), PH + Vector((0.085, 0.07, 0.11)), 0.02, '#ff6a5c', 10),
              ball('ear', 0.03, PH + Vector((-0.09, 0.07, 0.105)), '#ff6a5c', (1, 1.1, 0.7)),
              ball('mouth', 0.03, PH + Vector((0.09, 0.07, 0.105)), '#ff6a5c', (1, 1.1, 0.7))]
        ph += hs
        coil = [PH + Vector((0.1 + 0.012 * math.cos(t * 1.3), 0.05 + t * 0.006, 0.08 + 0.012 * math.sin(t * 1.3) - t * 0.002)) for t in range(16)]
        ph.append(tube('cord', coil, 0.003, '#ff6a5c', res=3))
        join(ph, 'Phone')
    # the BMX: 20 in mag wheels, steel frame, riser bars; built in its own plane, then leant on the wall
    bmx(rnd)
    # the paper lantern in the front corner (it glows; its light is the lantern below)
    LX, LY = -2.12, -1.86
    pp = MB('lantern', emit=1.0, cast=False, jit=0.04)
    for k in range(10):
        z0, z1 = 0.14 + k * 0.12, 0.14 + (k + 1) * 0.12
        rr = lambda z: 0.17 * (0.82 + 0.18 * math.sin(math.pi * (z - 0.14) / 1.2))
        for s in range(20):
            a0, a1 = s / 20 * math.tau, (s + 1) / 20 * math.tau
            c = '#ffdca3' if k % 2 else '#ffcf8a'
            pp.poly([(LX + rr(z0) * math.cos(a0), LY + rr(z0) * math.sin(a0), z0), (LX + rr(z0) * math.cos(a1), LY + rr(z0) * math.sin(a1), z0),
                     (LX + rr(z1) * math.cos(a1), LY + rr(z1) * math.sin(a1), z1), (LX + rr(z1) * math.cos(a0), LY + rr(z1) * math.sin(a0), z1)], c)
    pp.build()
    cyl('lanternbase', 0.1, 0.06, (LX, LY, 0.03), '#2a1a1e', verts=16)
    rod('lanternpole', (LX, LY, 0.06), (LX, LY, 0.14), 0.01, INK)
    # sill plants
    cyl('pot', 0.07, 0.11, (X0 - 0.01, 0.2, WZ0 + 0.067), '#e8a93a', verts=16, r2=0.06)
    join(plant((X0 - 0.01, 0.2, WZ0 + 0.12), rnd, 9, 0.16, 0.1, GREENS, up=(0.2, 1.0)), 'sillplant')
    cyl('pot', 0.05, 0.08, (X0 - 0.01, -1.15, WZ0 + 0.052), '#efe6d6', verts=14, r2=0.045)
    cyl('cactus', 0.035, 0.2, (X0 - 0.01, -1.15, WZ0 + 0.19), '#2f7d45', verts=12, r2=0.028)
    # drawings taped to the pier between the windows
    dw = MB('drawings', jit=0.03)
    card(dw, (X0 + 0.003, -0.8, 1.32), (0, 1, 0), (0, 0, 1), [('rect', 0, 0, 0.21, 0.297, '#efe6d6'), ('disc', 0.1, 0.17, 0.06, '#e0402f'), ('rect', 0.03, 0.05, 0.18, 0.07, '#2b6fb3')])
    card(dw, (X0 + 0.003, -0.79, 1.7), (0, 1, 0), (0, 0, 1), [('rect', 0, 0, 0.21, 0.297, '#f4ead8'), ('tri', (0.03, 0.04), (0.18, 0.04), (0.1, 0.22), '#3aa58c'), ('disc', 0.15, 0.24, 0.025, '#ff7a3d')])
    dw.build()


def bmx(rnd):
    FR, TY, RIM, CHR = '#ff5b3a', '#1a1726', '#f2b53a', '#c7c2dc'
    R = 0.255
    L = lambda u, h, w=0.0: Vector((w, -u, h))               # u forward (to -y), h up, w across
    rear, front = L(0, R), L(0.985, R)
    bb = L(0.335, 0.29)
    up = Vector((0, 0.259, 0.966))                            # the steering axis, 75 deg
    h2 = front + up * 0.36; h1 = h2 + up * 0.12
    seat = bb + Vector((0, 0.326, 0.946)) * 0.3
    p = []
    for c in (rear, front):
        p.append(torus('tyre', R - 0.028, 0.028, c, TY, rot=(0, math.pi / 2, 0), segs=36, rsegs=8))
        p.append(torus('rim', R - 0.06, 0.012, c, RIM, rot=(0, math.pi / 2, 0), segs=32, rsegs=6))
        p.append(cyl('hub', 0.025, 0.1, c, CHR, rot=(0, math.pi / 2, 0), verts=12))
        p.append(cyl('peg', 0.018, 0.2, c, CHR, rot=(0, math.pi / 2, 0), verts=10))
        for k in range(6):                                      # mag spokes
            a = k / 6 * math.tau + 0.3
            tip = c + Vector((0, math.cos(a), math.sin(a))) * (R - 0.07)
            p.append(rod('spoke', c, tip, 0.011, RIM, 6))
    for a, b, r in ((seat, h1, 0.017), (bb, h2, 0.019), (bb, seat, 0.017), (h2, h1, 0.021)):
        p.append(rod('tube', a, b, r, FR, 10))
    for w in (-0.045, 0.045):
        p.append(rod('stay', rear + Vector((w, 0, 0)), bb + Vector((w * 0.4, 0, 0)), 0.011, FR, 8))
        p.append(rod('stay', rear + Vector((w, 0, 0)), seat + Vector((w * 0.3, 0, -0.02)), 0.01, FR, 8))
        p.append(rod('fork', front + Vector((w, 0, 0)), h2 + Vector((w, 0, -0.02)), 0.012, FR, 8))
    p.append(rod('crown', h2 + Vector((-0.05, 0, -0.02)), h2 + Vector((0.05, 0, -0.02)), 0.014, FR, 8))
    stem = h1 + up * 0.04 + Vector((0, -0.02, 0))
    p.append(rod('stem', h1, stem, 0.016, CHR, 8))
    bars = [stem + Vector((-0.34, 0.03, 0.13)), stem + Vector((-0.12, 0.02, 0.13)), stem + Vector((-0.1, 0, 0.0)),
            stem + Vector((0.1, 0, 0.0)), stem + Vector((0.12, 0.02, 0.13)), stem + Vector((0.34, 0.03, 0.13))]
    p.append(tube('bars', bars, 0.011, CHR, sharp=True, res=2))
    p.append(rod('crossbar', stem + Vector((-0.112, 0.012, 0.07)), stem + Vector((0.112, 0.012, 0.07)), 0.009, CHR, 8))
    for s in (-1, 1):
        p.append(rod('grip', stem + Vector((s * 0.22, 0.026, 0.13)), stem + Vector((s * 0.35, 0.03, 0.13)), 0.017, RIM, 10))
    p.append(rod('post', seat, seat + Vector((0, 0.02, 0.07)), 0.013, CHR, 8))
    p.append(ball('saddle', 1, seat + Vector((0, 0.0, 0.09)), INK, (0.06, 0.13, 0.03), segs=12, rings=6))
    p.append(cyl('ring', 0.09, 0.008, bb + Vector((0.035, 0, 0)), CHR, rot=(0, math.pi / 2, 0), verts=24))
    p.append(cyl('cog', 0.03, 0.008, rear + Vector((0.035, 0, 0)), CHR, rot=(0, math.pi / 2, 0), verts=12))
    for dz in (0.09, -0.09):
        p.append(rod('chain', bb + Vector((0.035, 0, dz)), rear + Vector((0.035, 0, dz * 0.33)), 0.004, INK, 5))
    cr = Vector((0, -0.13, -0.11)).normalized() * 0.17
    for s in (1, -1):
        e = bb + Vector((s * 0.06, 0, 0)) + cr * s
        p.append(rod('crank', bb + Vector((s * 0.06, 0, 0)), e, 0.012, CHR, 6))
        p.append(box('pedal', (0.09, 0.1, 0.02), e + Vector((s * 0.05, 0, 0)), INK))
    o = join(p, 'bmx')
    _sel(o); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); o.select_set(False)
    lean, yaw = math.radians(-9), math.radians(4)
    M = Matrix.Translation((-1.95, 0.34, 0)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(lean, 4, 'Y')
    o.data.transform(M); o.data.update()
    xs = [v.co.x for v in o.data.vertices]
    o.data.transform(Matrix.Translation((X0 + 0.012 - min(xs), 0, 0)))
    o.data.update()


def floor_things(rnd):
    """The rugs, two floor cushions and a crate table."""
    rg = MB('rug', jit=0.06)
    xa, xb, ya, yb = -1.5, 1.2, -1.1, 0.75
    rg.grid((xa, ya, 0.004), (xb - xa, 0, 0), (0, yb - ya, 0), '#e2456a', step=0.035)
    rg.grid((xa + 0.16, ya + 0.16, 0.007), (xb - xa - 0.32, 0, 0), (0, yb - ya - 0.32, 0), '#1d6f78', step=0.035)
    for (a, b, c, d) in ((xa + 0.22, xb - 0.22, ya + 0.22, ya + 0.245), (xa + 0.22, xb - 0.22, yb - 0.245, yb - 0.22),
                         (xa + 0.22, xa + 0.245, ya + 0.22, yb - 0.22), (xb - 0.245, xb - 0.22, ya + 0.22, yb - 0.22)):
        rg.grid((a, c, 0.010), (b - a, 0, 0), (0, d - c, 0), '#f0b13a', step=0.05)
    rg.disc((-0.25, -0.1, 0.012), (1, 0, 0), (0, 1, 0), 0.42, '#ef7b45', segs=48, rings=6)
    rg.disc((0.3, 0.12, 0.015), (1, 0, 0), (0, 1, 0), 0.15, '#24265e', segs=36, rings=3)
    rg.grid((xa, ya, 0.0), (xb - xa, 0, 0), (0, 0, 0.004), '#a8304f', nu=20, nv=1)       # the front edge
    rg.grid((xb, ya, 0.0), (0, yb - ya, 0), (0, 0, 0.004), '#a8304f', nu=14, nv=1)       # the right edge
    rg.disc((1.02, 1.0, 0.018), (1, 0, 0), (0, 1, 0), 0.62, lambda k, s: '#ff7ac0' if k == 4 else '#5a3c9a', segs=48, rings=6)
    rg.build()
    # cushions and a crate table with a sketchbook
    box('cushion', (0.5, 0.5, 0.14), (-0.95, -0.55, 0.085), '#f0b13a', rot=(0, 0, math.radians(12)), bevel=0.05, segs=2, dens=0.07)
    box('cushion', (0.46, 0.46, 0.13), (-0.42, -0.86, 0.08), '#7a3fa0', rot=(0, 0, math.radians(-8)), bevel=0.05, segs=2, dens=0.07)
    ct = [bx('crate', -0.72, -0.28, -0.25, 0.1, 0.015, 0.3, '#c08a52', dens=0.06),
          bx('slot', -0.6, -0.4, -0.252, -0.24, 0.2, 0.24, '#3a2418')]
    join(ct, 'cratetable')
    box('sketchbook', (0.3, 0.22, 0.02), (-0.5, -0.08, 0.31), '#efe6d6', rot=(0, 0, math.radians(18)), jit=0.03)
    box('sketchcover', (0.15, 0.22, 0.004), (-0.43, -0.06, 0.322), '#2b6fb3', rot=(0, 0, math.radians(18)), jit=0.03)
    for k, c in enumerate(('#e0402f', '#3aa58c', '#f0b13a')):
        rod('marker', (-0.66 + k * 0.03, -0.2, 0.31), (-0.6 + k * 0.03, -0.05, 0.31), 0.007, c, 6)
    # a milk crate of records on the floor by the front edge, a stack of art books beside it
    CRX, CRY = 2.0, -0.4
    mc = [bx('cratebase', CRX - 0.17, CRX + 0.17, CRY - 0.17, CRY + 0.17, 0.0, 0.02, '#2b6fb3')]
    for (a, b, c, d) in ((-0.17, 0.17, -0.17, -0.15), (-0.17, 0.17, 0.15, 0.17), (-0.17, -0.15, -0.17, 0.17), (0.15, 0.17, -0.17, 0.17)):
        mc.append(bx('crateside', CRX + a, CRX + b, CRY + c, CRY + d, 0.0, 0.3, '#2b6fb3'))
        mc.append(bx('crateslot', CRX + a - 0.001, CRX + b + 0.001, CRY + c - 0.001, CRY + d + 0.001, 0.2, 0.25, '#1c3f78'))
    y = CRY - 0.14
    while y < CRY + 0.13:
        t = rnd.uniform(0.008, 0.014)
        mc.append(bx('lp', CRX - 0.155, CRX + 0.155, y, y + t, 0.02, 0.02 + rnd.uniform(0.29, 0.31), rnd.choice(BOOKS), rot=(math.radians(rnd.uniform(-6, 6)), 0, 0)))
        y += t + 0.004
    join(mc, 'recordcrate')
    z = 0.0
    for k in range(4):
        t = rnd.uniform(0.03, 0.05)
        box('artbook', (rnd.uniform(0.26, 0.32), rnd.uniform(0.22, 0.27), t), (1.62, -0.85, z + t / 2), BOOKS[(k * 5 + 1) % len(BOOKS)], rot=(0, 0, math.radians(rnd.uniform(-12, 12))), jit=0.1)
        z += t


def pendants():
    """Two enamel pendants on cords from the ceiling (not modelled): one over the desk, one high over the board."""
    out = []
    for P in PEND:
        b = Vector(P['pos']); rb, dsh = P['rb'], P['depth']
        rec = rb / math.tan(math.radians(P['cut']))
        z0 = b.z - rec
        bpy.ops.mesh.primitive_cone_add(radius1=rb, radius2=0.045, depth=dsh, vertices=32, location=(b.x, b.y, z0 + dsh / 2), end_fill_type='NOTHING')
        s = bpy.context.active_object
        md = s.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 0.008; md.offset = 1.0
        _sel(s); bpy.ops.object.modifier_apply(modifier=md.name)
        _post(s, '#1f5a4a', 'shade', sm=50)
        attrs(s)
        # the inside of the shade is enamel white: faces whose normal points at the axis
        me = s.data; base = me.attributes['base']
        for f in me.polygons:
            c = f.center; r = Vector((c.x - b.x, c.y - b.y, 0))
            if r.length > 1e-4 and f.normal.dot(r) < 0:
                base.data[f.index].vector = hx('#f6e7cf')
        out += [s, cyl('cap', 0.05, 0.05, (b.x, b.y, z0 + dsh + 0.02), '#1f5a4a', verts=16),
                rod('cord', (b.x, b.y, z0 + dsh + 0.04), (b.x, b.y, H), 0.005, INK, 6),
                cyl('canopy', 0.06, 0.03, (b.x, b.y, H - 0.015), '#1f5a4a', verts=16),
                ball('bulb', 0.04, b, '#fff0c8', emit=1.0, cast=False)]
    join(out, 'pendants')


# ------------------------------------------------------------------------------------------------ the painted light
# All in sRGB: a colour times a light, the way a painter multiplies a shadow colour over a flat.
AMB = Vector((0.42, 0.38, 0.70))                       # the room's violet dusk
LW = Vector((-0.80, -0.35, 0.50)).normalized()         # toward the dusk sky, out through the left windows
WIN = Vector((0.30, 0.36, 0.74))
DTOP = Vector((-0.22, -0.12, 1)).normalized()          # the graphic drop shadow under things
PEND = [dict(pos=(1.05, 1.45, 2.06), rb=0.19, depth=0.24, cut=40, core=24, col=(1.0, 0.64, 0.30), power=0.9, fall=1.7),
        dict(pos=(-1.55, 1.5, 2.62), rb=0.16, depth=0.3, cut=36, core=20, col=(1.0, 0.60, 0.32), power=0.95, fall=2.1)]
LAMP = dict(pos=Vector((1.56, 1.72, 1.24)) + Vector((-0.25, -0.35, -1)).normalized() * 0.07,
            axis=Vector((-0.25, -0.35, -1)).normalized(), cut=44, core=24, col=Vector((1.0, 0.52, 0.2)), power=1.0, fall=0.55, range=1.6)
LANT = dict(pos=Vector((-2.12, -1.86, 0.85)), col=Vector((1.0, 0.6, 0.3)), power=1.15, fall=1.2, range=3.0)
MON = dict(c=Vector((0.95, 1.934, 1.13)), col=Vector((0.12, 0.32, 0.78)), range=1.3)
PINK, CYAN = Vector((0.95, 0.18, 0.58)), Vector((0.2, 0.75, 0.95))


def band(lam):
    """Two flat tones and a hard terminator, the way a painted form turns."""
    return smooth(0.0, 0.06, lam) * (0.6 + 0.4 * smooth(0.3, 0.4, lam))


def _fan(d, r):
    """Five directions: d and four tilted by about r radians around it (the sampled edge of a small source)."""
    d = Vector(d).normalized(); a = d.orthogonal().normalized(); b = d.cross(a)
    return [d] + [(d + a * r * x + b * r * y).normalized() for x, y in ((1, 0), (-1, 0), (0, 1), (0, -1))]


LW5, DT5 = _fan(LW, 0.006), _fan(DTOP, 0.03)
DISC = [Vector((0, 0, 0))] + [Vector((math.cos(a), math.sin(a), 0)) * 0.03 for a in (0.3, 1.87, 3.44, 5.01)]


def seen(bvh, o, dirs, dist):
    """Fraction of rays that get through, pushed toward 0 or 1: a hard edge one cell wide, without stairs."""
    v = sum(1 for d in dirs if bvh.ray_cast(o, d, dist)[0] is None) / len(dirs)
    return smooth(0.15, 0.85, v)


def seen_pt(bvh, o, L, pad):
    dirs, dd = [], []
    for q in DISC:
        w = L + q - o; dd.append(w.length); dirs.append(w / w.length)
    v = sum(1 for d, l in zip(dirs, dd) if bvh.ray_cast(o, d, l - pad)[0] is None) / len(dirs)
    return smooth(0.15, 0.85, v)


def light_at(p, n, bvh, bvh_top):
    c = AMB.copy()
    o = p + n * 0.004
    drop = (1 - seen(bvh_top, o, DT5, 4.0)) if n.z > 0.35 else 0.0
    lam = n.dot(LW)
    if lam > 0:
        c += WIN * band(lam) * seen(bvh, o, LW5, 14.0)
    if n.x > 0:
        c += Vector((0.08, 0.10, 0.26)) * n.x * (1 - smooth(0.0, 1.8, p.x - X0))
    for P in PEND:
        Lp = Vector(P['pos']); v = Lp - p; d = v.length
        if d < 1e-4:
            continue
        l = v / d; lam = n.dot(l)
        if lam <= 0:
            continue
        cosang = l.z                                   # the cosine off the shade's down axis
        cut = math.cos(math.radians(P['cut']))
        if cosang < cut - 0.02:
            continue
        vis = seen_pt(bvh, o, Lp, 0.05)
        if vis <= 0:
            continue
        core = 0.5 + 0.5 * smooth(math.cos(math.radians(P['core'] + 2)), math.cos(math.radians(P['core'] - 2)), cosang)
        att = 1.0 / (1.0 + (d / P['fall']) ** 2) * 1.35
        c += Vector(P['col']) * P['power'] * core * att * band(lam) * smooth(cut - 0.02, cut + 0.01, cosang) * vis
    v = LAMP['pos'] - p; d = v.length
    if 1e-4 < d < LAMP['range']:
        l = v / d; lam = n.dot(l); cosang = (-l).dot(LAMP['axis']); cut = math.cos(math.radians(LAMP['cut']))
        if lam > 0 and cosang > cut - 0.02:
            core = 0.6 + 0.4 * smooth(math.cos(math.radians(LAMP['core'] + 3)), math.cos(math.radians(LAMP['core'] - 3)), cosang)
            c += LAMP['col'] * LAMP['power'] * core / (1 + (d / LAMP['fall']) ** 2) * band(lam) * smooth(cut - 0.02, cut + 0.01, cosang) * seen_pt(bvh, o, LAMP['pos'], 0.04)
    v = LANT['pos'] - p; d = v.length
    if 1e-4 < d < LANT['range']:
        l = v / d; lam = n.dot(l)
        if lam > 0 and bvh.ray_cast(o, l, d - 0.2)[0] is None:
            k = 0.55 + 0.45 * (1 - smooth(0.7, 0.8, d))
            c += LANT['col'] * LANT['power'] * k / (1 + (d / LANT['fall']) ** 2) * band(lam) * (1 - smooth(LANT['range'] * 0.7, LANT['range'], d))
        c += Vector((0.55, 0.32, 0.12)) * (1 - smooth(0.0, 0.75, d)) ** 2
    v = MON['c'] - p; d = v.length
    if 1e-4 < d < MON['range'] and v.y > 0:
        lam = n.dot(v / d)
        if lam > 0:
            c += MON['col'] * (v.y / d) * (1 - smooth(0.0, MON['range'], d)) ** 1.5 * (0.4 + 0.6 * lam) * 1.4
    for pts, col, R in ((NEON_PTS, PINK, 0.8), (WAVE_PTS, CYAN, 0.55)):
        if pts:
            dn = min((q - p).length for q in pts)
            if dn < R:
                c += col * (1 - smooth(0.0, R, dn)) ** 2 * 0.9
    if drop:
        c = Vector((c.x * (1 - 0.24 * drop), c.y * (1 - 0.28 * drop), c.z * (1 - 0.1 * drop)))
    c *= 1 - 0.30 * smooth(2.0, 3.3, p.z)                          # the walls go dark toward the unlit ceiling
    c *= 1 - 0.18 * smooth(1.7, 3.1, math.hypot(p.x, p.y - 0.3))   # and the far corners fall off
    return c


def _bvh(objs, occluders=()):
    V, P = [], []
    for o in objs:
        me = o.data; M = o.matrix_world
        cast = me.attributes['cast'].data
        base = len(V)
        V += [M @ v.co for v in me.vertices]
        for f in me.polygons:
            if cast[f.index].value > 0.5:
                P.append([base + i for i in f.vertices])
    for quad in occluders:
        b = len(V); V += [Vector(q) for q in quad]; P.append([b, b + 1, b + 2, b + 3])
    return BVHTree.FromPolygons(V, P, epsilon=0.0)


def paint(objs):
    occ = [((-4, -4, H + 0.02), (4, -4, H + 0.02), (4, 4, H + 0.02), (-4, 4, H + 0.02)),             # ceiling
           ((-4, Y0 - 0.02, -1), (4, Y0 - 0.02, -1), (4, Y0 - 0.02, H + 0.1), (-4, Y0 - 0.02, H + 0.1)),   # the open front
           ((X1 + 0.02, -4, -1), (X1 + 0.02, 4, -1), (X1 + 0.02, 4, H + 0.1), (X1 + 0.02, -4, H + 0.1))]   # the open side
    bvh = _bvh(objs, occ); bvh_top = _bvh(objs)
    total = 0
    for o in objs:
        me = o.data; M = np.array(o.matrix_world)
        nl, nv, nf = len(me.loops), len(me.vertices), len(me.polygons)
        lv = np.empty(nl, np.int32); me.loops.foreach_get('vertex_index', lv)
        co = np.empty(nv * 3, np.float32); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]
        cn = np.empty(nl * 3, np.float32); me.corner_normals.foreach_get('vector', cn); cn = cn.reshape(-1, 3) @ M[:3, :3].T
        cn /= np.maximum(np.linalg.norm(cn, axis=1, keepdims=True), 1e-9)
        lt = np.empty(nf, np.int32); me.polygons.foreach_get('loop_total', lt)
        lf = np.repeat(np.arange(nf), lt)
        base = np.empty(nf * 3, np.float32); me.attributes['base'].data.foreach_get('vector', base); base = base.reshape(-1, 3)
        emit = np.empty(nf, np.float32); me.attributes['emit'].data.foreach_get('value', emit)
        jit = np.empty(nf, np.float32); me.attributes['jit'].data.foreach_get('value', jit)
        lit_loops = emit[lf] < 0.5
        key = np.concatenate([lv[:, None], np.round(cn * 100).astype(np.int32)], axis=1)
        uk, inv = np.unique(key[lit_loops], axis=0, return_inverse=True) if lit_loops.any() else (np.zeros((0, 4), np.int32), np.zeros(0, np.int64))
        L = np.ones((nl, 3), np.float32)
        if len(uk):
            first = np.zeros(len(uk), np.int64); idx = np.nonzero(lit_loops)[0]
            first[inv.ravel()] = idx
            vals = np.empty((len(uk), 3), np.float32)
            for i, li in enumerate(first):
                c = light_at(Vector(co[lv[li]]), Vector(cn[li]), bvh, bvh_top)
                vals[i] = (c.x, c.y, c.z)
            L[idx] = vals[inv.ravel()]
            total += len(uk)
        if o.name == 'BoardFace':                                      # the projects texture must stay readable
            L = 0.25 * L + 0.75 * np.array([0.98, 0.9, 0.84], np.float32)
        # the brush: slow value strokes and a warm/cool drift, by world position
        nz1 = np.array([noise.noise(Vector((x * 2.1, y * 2.1, z * 5.0))) for x, y, z in co], np.float32)
        nz2 = np.array([noise.noise(Vector((x * 0.9 + 7.3, y * 0.9, z * 1.4))) for x, y, z in co], np.float32)
        j = jit[lf]
        col = base[lf] * L
        col *= (1 + j * 1.6 * nz1[lv])[:, None]
        col += (j * 0.9 * nz2[lv])[:, None] * np.array([0.10, -0.03, 0.12], np.float32)
        e = emit[lf] >= 0.5
        col[e] = base[lf][e] * (1 + j[e] * nz1[lv][e])[:, None]
        k = 0.8                                                        # a soft shoulder keeps hot pools saturated
        hi = col > k
        col[hi] = k + (1 - k) * (1 - np.exp(-(col[hi] - k) / (1 - k)))
        col = np.clip(col, 0, 1)
        lin = np.where(col <= 0.04045, col / 12.92, ((col + 0.055) / 1.055) ** 2.4)
        out = np.concatenate([lin, np.ones((nl, 1), np.float32)], axis=1)
        a = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
        a.data.foreach_set('color', out.astype(np.float32).ravel())
        me.color_attributes.active_color = a
    print('painted', total, 'light samples')


# ------------------------------------------------------------------------------------------------ assemble, check, export
NAMED = ('Computer', 'Screen', 'Board', 'BoardFace', 'Shelf', 'Phone', 'Chair', 'Lamp')
# Room.js CARVE boxes, glTF metres: x0, x1, y0, y1, z0, z1, from, centre-mode
CARVE = {'Laptop': (0.25, 0.68, 0.7705, 1.02, -1.88, -1.48, 'Room', False),
         'Radio': (-1.64, -1.26, 0.5005, 0.69, -2.05, -1.85, 'Room', False),
         'Print': (-0.29, 0.05, 1.31, 1.79, -2.0797, -2.0695, 'Room', True),
         'Hands': (-0.24, 0, 2.08, 2.32, -2.0558, -2.0515, 'Room', True),
         'Trophy': (-2.31, -2.16, 0.516, 0.745, -1.64, -1.47, 'Shelf', False),
         'ModelJet': (-2.382, -2.07, 1.099, 1.25, -0.93, -0.6305, 'Shelf', False)}


def carve_check():
    for k, (x0, x1, y0, y1, z0, z1, src, centre) in CARVE.items():
        o = bpy.data.objects[src]; me = o.data; me.calc_loop_triangles(); M = o.matrix_world
        g = [M @ v.co for v in me.vertices]
        g = [(p.x, p.z, -p.y) for p in g]
        inside = lambda q: x0 <= q[0] <= x1 and y0 <= q[1] <= y1 and z0 <= q[2] <= z1
        n = part = 0
        for t in me.loop_triangles:
            vs = [g[i] for i in t.vertices]
            if centre:
                n += inside(tuple(sum(c) / 3 for c in zip(*vs)))
            else:
                k_in = sum(inside(q) for q in vs); n += k_in == 3; part += 0 < k_in < 3
        print('CARVE %-8s from %-5s %6d triangles, %d cut across the box (left behind)' % (k, src, n, part))


def assemble():
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in meshes:
        attrs(o)
        lo = min((o.matrix_world @ Vector(c)).z for c in o.bound_box)
        if lo < -0.18:
            print('BELOW FLOOR', o.name, round(lo, 3))
    groups = {}
    for o in meshes:
        groups.setdefault(o.get('grp', 'Room'), []).append(o)
    out = []
    for name, objs in groups.items():
        o = join(objs, name) if len(objs) > 1 else objs[0]
        o.name = name; out.append(o)
    paint(out)
    white = bpy.data.materials.new('room'); white.use_nodes = True
    b = white.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Roughness'].default_value = 1.0
    for o in out:
        o.data.materials.clear(); o.data.materials.append(white)
        for key in ('base', 'emit', 'jit', 'cast'):
            if key in o.data.attributes:
                o.data.attributes.remove(o.data.attributes[key])
        o.data.color_attributes.active_color = o.data.color_attributes['Col']
        if o.name not in ('Screen', 'BoardFace'):
            while o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers[0])
    # origins: the bounds' centre for the things, the post for the chair, the room's origin for Room
    for o in out:
        if o.name == 'Room':
            bpy.context.scene.cursor.location = (0, 0, 0)
            _sel(o); bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); o.select_set(False)
            continue
        pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
        c = sum(pts, Vector()) / 8
        if o.name == 'Chair':
            c = Vector((1.02, 1.0, c.z))
        bpy.context.scene.cursor.location = c
        _sel(o); bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); o.select_set(False)
    tris = 0
    for o in out:
        me = o.data; me.calc_loop_triangles(); tris += len(me.loop_triangles)
        pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
        lo = [min(p.x for p in pts), min(p.z for p in pts), min(-p.y for p in pts)]
        hi = [max(p.x for p in pts), max(p.z for p in pts), max(-p.y for p in pts)]
        print('ROOMBOX %-9s node (%.3f, %.3f, %.3f) min (%.3f, %.3f, %.3f) max (%.3f, %.3f, %.3f) tris %d' % (
            o.name, o.location.x, o.location.z, -o.location.y, *lo, *hi, len(me.loop_triangles)))
    st = bpy.data.objects['Steam']
    print('ROOMBOX Steam     node (%.3f, %.3f, %.3f)' % (st.location.x, st.location.z, -st.location.y))
    print('ROOMTRIS', tris)
    carve_check()


def export():
    bpy.ops.export_scene.gltf(filepath=GLB, export_format='GLB', export_yup=True, export_apply=True, export_normals=False,
                              export_texcoords=True, export_vertex_color='ACTIVE', export_lights=False, export_extras=False)
    print('wrote', GLB, os.path.getsize(GLB), 'bytes')


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    rnd = random.Random(11)
    shell(rnd)
    desk(rnd)
    back_wall(rnd)
    shelf(rnd)
    left_side(rnd)
    floor_things(rnd)
    pendants()
    assemble()
    export()


# ------------------------------------------------------------------------------------------------ preview
def preview(outdir):
    """Re-import the GLB and render it unlit (Workbench, flat, vertex colour) from Room.js's orbit camera."""
    os.makedirs(outdir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=GLB)
    s = bpy.context.scene
    s.render.engine = 'BLENDER_WORKBENCH'
    sh = s.display.shading
    sh.light = 'FLAT'; sh.color_type = 'VERTEX'; sh.show_cavity = False; sh.show_shadows = False
    sh.show_object_outline = False; sh.show_specular_highlight = False
    s.view_settings.view_transform = 'Standard'
    s.world = bpy.data.worlds.new('w'); s.world.color = (0.0080, 0.0065, 0.0070)
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 1600, 900, 100
    s.display.render_aa = '16'
    for o in s.objects:
        if o.type == 'MESH' and o.data.color_attributes:
            o.data.color_attributes.active_color_index = 0
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = math.radians(30); cam.data.clip_start = 0.05
    centre = Vector((0, 0, 1.05)); asp = 1600 / 900; tan = math.tan(math.radians(15))
    views = [('room_loft_a.png', 0.0, 0.0, 1.0, centre), ('room_loft_b.png', -0.32, 0.12, 0.8, centre)]
    extra = os.environ.get('ROOM_VIEWS')
    if extra:                                                # more views for checking: "name:dx:dy:zoom[:x:y:z],..."
        for v in extra.split(','):
            f = v.split(':')
            views.append((f[0] + '.png', float(f[1]), float(f[2]), float(f[3]), Vector([float(x) for x in f[4:7]]) if len(f) > 4 else centre))
    for name, dx, dy, zoom, at in views:
        th, ph = math.pi / 4 + dx, 0.46 + dy
        d = Vector((math.sin(th) * math.cos(ph), -math.cos(th) * math.cos(ph), math.sin(ph)))     # glTF -> Blender
        dist = max(7.5, 3.9 / (tan * asp)) * zoom
        cam.location = at + d * dist
        cam.rotation_euler = (at - cam.location).to_track_quat('-Z', 'Y').to_euler()
        s.render.filepath = os.path.join(outdir, name)
        bpy.ops.render.render(write_still=True)
        print('preview', s.render.filepath)


if not ONLY_PREVIEW:
    build()
if PREVIEW:
    preview(PREVIEW)
