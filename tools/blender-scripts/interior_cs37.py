"""interior_cs37.py - the squadron ready room behind the CS-37 door (Room.js interior "cs37").

Run (Blender 4.5 LTS portable, unpacked in tools/blender/):
    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/interior_cs37.py -- world/models cs37

Writes world/models/interior-cs37.glb. Same method and conventions as interior_garage_studio.py (helpers copied):
primitives in code, Cycles light baked into vertex colours, one white material, drawn unlit by Room.js.
Env: INTERIOR_SAMPLES (default 160), CS37_EXPOSURE, INTERIOR_PREVIEW=<dir> renders the exported GLB from the corner.

Room 8 x 6 m around the origin, floor top at 0, walls at the back (Blender +Y) and the left (-X), open toward the camera
corner. Squadron colour #ef8a6f is the painted wall behind the podium. Nodes (glTF names):
  Room            every static prop, one mesh
  Thing_screen    the wall screen on the left wall (abstract panels, no text)
  Thing_binder    the staff-summary binder on its podium
  Thing_board     the cork notice board on the back wall
  Exit            the door leaf, origin on its hinge
  Focus           an empty at the orbit centre
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
_argv = sys.argv
_out = _argv[_argv.index('--') + 1] if '--' in _argv else 'world/models'
sys.argv = [_argv[0], '--', _out, '__none__']           # bake_models builds nothing at import with an unknown name
import bake_models as B                                  # noqa: E402
sys.argv = _argv
from bake_models import lin, join, densify               # noqa: E402

OUT = os.path.abspath(_out)
B.OUT = OUT
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
X0, X1, Y0, Y1, T = -4.0, 4.0, -3.0, 3.0, 0.2
GROUPS, PIVOTS, POST = {}, {}, []


# ------------------------------------------------------------------------------------------------ helpers


# ------------------------------------------------------------------------------------------------ helpers
def bx(name, size, loc, col, rot=(0, 0, 0), bev=0.006, segs=1):
    if bev > 0 and min(size) < bev * 2.2:
        bev = 0
    return B._rbox(name, size, loc, col, rot, bev, segs)


def cy(name, r, h, loc, col, rot=(0, 0, 0), verts=16, bev=0.0, r2=None):
    return B._rcyl(name, r, h, loc, col, rot, verts, bev, r2)


def rod(name, a, b, r, col, verts=8):
    return B._rod(name, a, b, r, col, verts)


def ball(name, r, loc, col, scale=(1, 1, 1), rot=(0, 0, 0), segs=12, rings=6):
    return B._ball(name, r, loc, col, scale, rot, segs, rings)


def torus(name, R, r, loc, col, rot=(0, 0, 0), seg=16, mseg=6):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=seg, minor_segments=mseg, location=loc, rotation=rot)
    return B.finish(bpy.context.active_object, col, name, smooth=1.2)


def grid(name, w, h, loc, rot, col, step):
    """A flat grid (UVs 0..1), w x h, step apart: the pegboard and the screen face."""
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=max(2, round(w / step) + 1), y_subdivisions=max(2, round(h / step) + 1), size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.scale = (w, h, 1)
    o['nodense'] = 1
    return B.finish(o, col, name, smooth=0)


def names():
    return set(o.name for o in bpy.context.scene.objects)


class group:
    """Everything made inside `with group('Thing_x'):` becomes that node."""
    def __init__(self, name, pivot=None):
        self.name, self.pivot = name, pivot

    def __enter__(self):
        self.before = names()

    def __exit__(self, *a):
        GROUPS.setdefault(self.name, []).extend(n for n in names() - self.before)
        if self.pivot is not None:
            PIVOTS[self.name] = self.pivot


def wall(axis, c, u0, u1, H, col, holes=()):
    """A wall along X (axis 'x', at y = c) or along Y (axis 'y', at x = c), cut around holes (u0, u1, z0, z1)."""
    cuts = sorted(set([u0, u1] + [h[0] for h in holes] + [h[1] for h in holes]))
    for a, b in zip(cuts, cuts[1:]):
        if b - a < 1e-4:
            continue
        hs = [h for h in holes if h[0] <= a + 1e-6 and b <= h[1] + 1e-6]
        for z0, z1 in ([(0, H)] if not hs else [(0, hs[0][2]), (hs[0][3], H)]):
            if z1 - z0 < 1e-3:
                continue
            if axis == 'x':
                bx('wall', (b - a, T, z1 - z0), ((a + b) / 2, c, (z0 + z1) / 2), col, bev=0)
            else:
                bx('wall', (T, b - a, z1 - z0), (c, (a + b) / 2, (z0 + z1) / 2), col, bev=0)


def spans(u0, u1, cuts):
    out = [(u0, u1)]
    for a, b in cuts:
        nxt = []
        for p, q in out:
            if b <= p or a >= q:
                nxt.append((p, q))
            else:
                if a > p: nxt.append((p, a))
                if b < q: nxt.append((b, q))
        out = nxt
    return out


def strip(name, axis, face, u, z, lu, lz, col):
    """A one-sided quad just off a wall's inner face (no edges to catch light): mortar joints."""
    if axis == 'x':
        return B.plane(name, lu, lz, (u, face - 0.002, z), (math.pi / 2, 0, 0), col)
    return B.plane(name, lu, lz, (face + 0.002, u, z), (math.pi / 2, 0, math.pi / 2), col)


def blocks(axis, face, u0, u1, H, col, holes=(), course=0.2, length=0.4):
    """Mortar lines of a painted block wall on the inner face: bed joints in 1 m pieces, staggered head joints."""
    z, row = course, 0
    while z < H - 0.04:
        cut = [(h[0] - 0.01, h[1] + 0.01) for h in holes if h[2] - 0.01 <= z <= h[3] + 0.01]
        for p, q in spans(u0, u1, cut):
            n = max(1, round((q - p) / 1.0))
            for k in range(n):
                a, b = p + (q - p) * k / n, p + (q - p) * (k + 1) / n
                strip('mortar', axis, face, (a + b) / 2, z, b - a, 0.012, col)
        z += course; row += 1
    z, row = 0.0, 0
    while z < H - 0.04:
        zc = min(z + course, H) - course / 2
        u = u0 + (length / 2 if row % 2 else length)
        while u < u1 - 0.05:
            if not any(h[0] - 0.02 <= u <= h[1] + 0.02 and h[2] - 0.02 <= zc <= h[3] + 0.02 for h in holes):
                strip('mortar', axis, face, u, zc, 0.012, course - 0.012, col)
            u += length
        z += course; row += 1


def shell(H, wallc, capc, slabc, holes_back=(), holes_left=()):
    bx('slab', (X1 - X0 + T, Y1 - Y0 + T, 0.2), ((X0 - T + X1) / 2, (Y0 + Y1 + T) / 2, -0.14), slabc, bev=0.012)
    wall('x', Y1 + T / 2, X0 - T, X1, H, wallc, holes_back)
    wall('y', X0 - T / 2, Y0, Y1, H, wallc, holes_left)
    bx('cap', (X1 - X0 + T + 0.01, T + 0.01, 0.03), ((X0 - T + X1) / 2, Y1 + T / 2, H + 0.015), capc, bev=0.006)
    bx('cap', (T + 0.01, Y1 - Y0, 0.03), (X0 - T / 2, (Y0 + Y1) / 2, H + 0.015), capc, bev=0.006)


def door(hx0, hx1, h, frame, leaf, knob, H):
    """The way out, in the back wall between hx0 and hx1: jambs, a head, and the leaf (Exit, hinged at hx0)."""
    w = hx1 - hx0
    for x in (hx0 - 0.04, hx1 + 0.04):
        bx('jamb', (0.08, 0.06, h + 0.08), (x, Y1 - 0.02, (h + 0.08) / 2), frame, bev=0.008)
    bx('head', (w + 0.16, 0.06, 0.08), ((hx0 + hx1) / 2, Y1 - 0.02, h + 0.04), frame, bev=0.008)
    bx('reveal', (w, T, 0.02), ((hx0 + hx1) / 2, Y1 + T / 2, 0.01), frame, bev=0)
    bx('outside', (w + 0.1, 0.02, h + 0.05), ((hx0 + hx1) / 2, Y1 + T + 0.02, h / 2), '#0d0d0f', bev=0)
    with group('Exit', pivot=(hx0 + 0.01, Y1 + 0.05, 0.0)):
        parts = [bx('leaf', (w - 0.02, 0.045, h - 0.015), ((hx0 + hx1) / 2, Y1 + 0.05, h / 2), leaf, bev=0.008)]
        kx = hx1 - 0.09
        parts += [bx('rose', (0.05, 0.012, 0.16), (kx, Y1 + 0.022, 1.0), knob, bev=0.004),
                  rod('lever', (kx, Y1 + 0.0, 1.04), (kx - 0.13, Y1 - 0.01, 1.04), 0.011, knob, 8)]
        return parts


def post_floor(prefix, stains=(), mottle=0.12):
    """Concrete mottling and oil stains, painted into the baked colours of the objects named prefix*."""
    import numpy as np

    def run():
        for o in bpy.context.scene.objects:
            if o.type != 'MESH' or not o.name.startswith(prefix):
                continue
            me = o.data; a = me.color_attributes['Col']; n = len(me.vertices)
            c = np.empty(n * 4, np.float32); a.data.foreach_get('color', c); c = c.reshape(n, 4)
            mw = o.matrix_world
            for i, v in enumerate(me.vertices):
                p = mw @ v.co
                f = 1 + mottle * noise.noise(Vector((p.x * 0.7, p.y * 0.7, 0.3))) + 0.05 * noise.noise(Vector((p.x * 5, p.y * 5, 1.7)))
                for sx, sy, rx, ry, k in stains:
                    d = ((p.x - sx) / rx) ** 2 + ((p.y - sy) / ry) ** 2 + 0.45 * noise.noise(Vector((p.x * 3.1, p.y * 3.1, sx)))
                    if d < 1:
                        t = min(1.0, (1 - d) * 3)
                        f *= 1 - (1 - k) * t
                c[i, :3] *= f
            a.data.foreach_set('color', c.ravel())
    POST.append(run)


def post_holes(prefix, x0, z0, pitch, k=0.28):
    """Pegboard holes: darken every other vertex of the board's grid (holes at 2 x pitch)."""
    import numpy as np

    def run():
        for o in bpy.context.scene.objects:
            if o.type != 'MESH' or not o.name.startswith(prefix):
                continue
            me = o.data; a = me.color_attributes['Col']; n = len(me.vertices)
            c = np.empty(n * 4, np.float32); a.data.foreach_get('color', c); c = c.reshape(n, 4)
            mw = o.matrix_world
            P = [mw @ v.co for v in me.vertices]
            xs = {v: i for i, v in enumerate(sorted(set(round(p.x, 4) for p in P)))}
            zs = {v: i for i, v in enumerate(sorted(set(round(p.z, 4) for p in P)))}
            for i, p in enumerate(P):
                if xs[round(p.x, 4)] % 2 == 1 and zs[round(p.z, 4)] % 2 == 1:
                    c[i, :3] *= k
            a.data.foreach_set('color', c.ravel())
    POST.append(run)


def shelf_unit(x0, x1, y0, y1, levels, post, deck):
    """Steel wire shelving: four posts and decks with a front lip."""
    top = levels[-1] + 0.08
    for x in (x0 + 0.015, x1 - 0.015):
        for y in (y0 + 0.015, y1 - 0.015):
            cy('post', 0.013, top, (x, y, top / 2), post, verts=8)
    for z in levels:
        bx('deck', (x1 - x0, y1 - y0, 0.02), ((x0 + x1) / 2, (y0 + y1) / 2, z), deck, bev=0)
        bx('lip', (0.012, y1 - y0, 0.04), (x1 - 0.006, (y0 + y1) / 2, z + 0.01), post, bev=0)
        for k in range(1, 9):
            y = y0 + (y1 - y0) * k / 9
            bx('wire', (x1 - x0, 0.006, 0.006), ((x0 + x1) / 2, y, z + 0.013), post, bev=0)


# ------------------------------------------------------------------------------------------------ assemble and export
def assemble(rid, focus, expo, lights_fn):
    lights_fn()
    for o in list(bpy.context.scene.objects):
        if o.type != 'MESH' or o.name.startswith(('__', 'Face_')) or o.get('nodense'):
            continue
        m = max(o.dimensions)
        if o.get('step'):
            densify(o, o['step'])
        elif m > 0.35:
            densify(o, 0.14 if m > 2.5 else 0.09)
    import time; t0 = time.time()
    meshes = B._bake_light(int(os.environ.get('INTERIOR_SAMPLES', '160')))
    print('BAKETIME %.0f s' % (time.time() - t0))
    B._grade(meshes, expo)
    for fn in POST:
        fn()
    base = bpy.data.materials.new('interior'); base.use_nodes = True
    b = base.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Roughness'].default_value = 1.0
    for o in meshes:
        o.data.materials.clear(); o.data.materials.append(base)
    taken = set()
    sc = bpy.context.scene
    for gname, members in GROUPS.items():
        objs = [bpy.data.objects[n] for n in members if n in bpy.data.objects and bpy.data.objects[n].type == 'MESH' and not n.startswith(('Face_', '__'))]
        faces = [bpy.data.objects[n] for n in members if n in bpy.data.objects and n.startswith('Face_')]
        g = join(objs, gname) if len(objs) > 1 else objs[0]
        g.name = gname; g.data.name = gname
        bpy.ops.object.select_all(action='DESELECT'); g.select_set(True); bpy.context.view_layer.objects.active = g
        if gname in PIVOTS:
            sc.cursor.location = PIVOTS[gname]; bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
        else:
            bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
        g.select_set(False)
        for f in faces:
            f.parent = g; f.matrix_parent_inverse = g.matrix_world.inverted(); taken.add(f.name)
        taken.add(g.name)
    static = [o for o in sc.objects if o.type == 'MESH' and o.name not in taken and not o.name.startswith('__')]
    r = join(static, 'Room'); r.data.name = 'Room'
    sc.cursor.location = (0, 0, 0)
    bpy.ops.object.select_all(action='DESELECT'); r.select_set(True); bpy.context.view_layer.objects.active = r
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); r.select_set(False)
    f = bpy.data.objects.new('Focus', None); sc.collection.objects.link(f); f.location = focus
    for o in sc.objects:
        if o.type == 'MESH' and 'Col' in o.data.color_attributes:
            o.data.color_attributes.active_color = o.data.color_attributes['Col']
    for o in list(sc.objects):
        if o.type in ('LIGHT', 'CAMERA') or o.name.startswith('__'):
            bpy.data.objects.remove(o, do_unlink=True)
        elif o.type == 'MESH' and not o.name.startswith('Face_'):
            while o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers[0])
    bpy.context.view_layer.update()
    total = 0
    for o in sorted(sc.objects, key=lambda o: o.name):
        def g3(p):
            return (p.x, p.z, -p.y)
        if o.type == 'MESH':
            pts = [g3(o.matrix_world @ Vector(c)) for c in o.bound_box]
            lo = [min(p[i] for p in pts) for i in range(3)]; hi = [max(p[i] for p in pts) for i in range(3)]
            n = len(o.data.vertices); total += n
            print('INTERIOR %s %-12s node (%.3f, %.3f, %.3f)  min (%.3f, %.3f, %.3f)  max (%.3f, %.3f, %.3f)  verts %d' % (
                rid, o.name, *g3(o.matrix_world.translation), *lo, *hi, n))
        else:
            print('INTERIOR %s %-12s node (%.3f, %.3f, %.3f)' % (rid, o.name, *g3(o.matrix_world.translation)))
    print('INTERIOR %s verts %d' % (rid, total))
    path = os.path.join(OUT, 'interior-%s.glb' % rid)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True, export_normals=False,
                              export_texcoords=True, export_vertex_color='ACTIVE', export_lights=False, export_cameras=False)
    print('wrote', path, os.path.getsize(path), 'bytes')
    return path



def start():
    B.reset(); B._emats.clear(); GROUPS.clear(); PIVOTS.clear(); POST.clear()


def world_fill(hexstr, strength):
    w = bpy.context.scene.world; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = lin(hexstr); bg.inputs[1].default_value = strength


def couch(name, cx, cy_, yaw, length, col, col2):
    """A couch whose front faces -X before the turn: base, seat cushions, back cushions, arms, feet."""
    parts = [bx('cbase', (0.9, length, 0.22), (cx, cy_, 0.19), '#1d1f22', bev=0.02),
             bx('cback', (0.22, length, 0.5), (cx + 0.36, cy_, 0.6), col, bev=0.05, segs=2)]
    n = max(1, round(length / 0.7))
    for k in range(n):
        yy = cy_ - length / 2 + 0.1 + (length - 0.2) * (k + 0.5) / n
        w = (length - 0.2) / n
        parts.append(bx('seat', (0.68, w - 0.01, 0.16), (cx - 0.05, yy, 0.38), col2, bev=0.045, segs=2))
        parts.append(bx('cushion', (0.2, w - 0.06, 0.34), (cx + 0.16, yy, 0.62), col2, rot=(0, math.radians(-8), 0), bev=0.06, segs=2))
    for s in (-1, 1):
        parts.append(bx('arm', (0.84, 0.12, 0.34), (cx, cy_ + s * (length / 2 - 0.06), 0.47), col, bev=0.04, segs=2))
        for t in (-0.4, 0.4):
            parts.append(cy('cleg', 0.02, 0.09, (cx + t, cy_ + s * (length / 2 - 0.08), 0.045), '#8a9098', verts=8))
    o = join(parts, name)
    B._turn(o, yaw, (cx, cy_, 0))
    return o



def pool_table(cx, cy_):
    """A 9 ft table: outer 2.6 x 1.4 m, felt at 0.8 m, wood rails, six pockets, the balls racked at the +X end."""
    L, W, Z = 2.6, 1.4, 0.8
    felt, felt2, wd, wd2 = '#1f6b46', '#175a3a', '#5a3622', '#3d2416'
    bx('ptop', (L - 0.2, W - 0.2, 0.06), (cx, cy_, Z - 0.03), felt, bev=0.004)
    bx('papron', (L - 0.1, W - 0.1, 0.22), (cx, cy_, Z - 0.17), wd2, bev=0.012)
    for s in (-1, 1):
        bx('rail', (L, 0.12, 0.08), (cx, cy_ + s * (W / 2 - 0.06), Z + 0.02), wd, bev=0.02)
        bx('rail', (0.12, W - 0.24, 0.08), (cx + s * (L / 2 - 0.06), cy_, Z + 0.02), wd, bev=0.02)
        bx('cushion', (L - 0.34, 0.05, 0.04), (cx, cy_ + s * (W / 2 - 0.145), Z + 0.02), felt2, bev=0.01)
        bx('cushion', (0.05, W - 0.34, 0.04), (cx + s * (L / 2 - 0.145), cy_, Z + 0.02), felt2, bev=0.01)
    for sx in (-1, 1):
        for sy in (-1, 1):
            bx('pleg', (0.16, 0.16, Z - 0.28), (cx + sx * (L / 2 - 0.2), cy_ + sy * (W / 2 - 0.2), (Z - 0.28) / 2), wd, bev=0.015)
            bx('pfoot', (0.2, 0.2, 0.025), (cx + sx * (L / 2 - 0.2), cy_ + sy * (W / 2 - 0.2), 0.0125), '#2c2e33', bev=0.004)
            cy('corner', 0.062, 0.02, (cx + sx * (L / 2 - 0.1), cy_ + sy * (W / 2 - 0.1), Z + 0.065), '#0c0c0e', verts=12)
    for sy in (-1, 1):
        cy('midpocket', 0.055, 0.02, (cx, cy_ + sy * (W / 2 - 0.085), Z + 0.065), '#0c0c0e', verts=12)
    for d in (-0.7, -0.35, 0.0, 0.35, 0.7):
        for sy in (-1, 1):
            bx('diamond', (0.02, 0.02, 0.004), (cx + d, cy_ + sy * (W / 2 - 0.06), Z + 0.063), '#e9dfc4', bev=0)
    r = 0.0286
    cols = ['#e8b517', '#2a5ab0', '#c23a1a', '#4a2a6a', '#e07a1a', '#1f6b30', '#7a2a1a', '#17181b', '#e8b517', '#2a5ab0', '#c23a1a', '#4a2a6a', '#e07a1a', '#1f6b30', '#7a2a1a']
    k = 0
    bx0 = cx + 0.55
    for col in range(5):
        for row in range(col + 1):
            ball('pball', r, (bx0 + col * r * 1.75, cy_ + (row - col / 2) * r * 2.02, Z + 0.03 + r), cols[k], segs=8, rings=5); k += 1
    ball('cueball', r, (cx - 0.55, cy_ + 0.05, Z + 0.03 + r), '#f1ede2', segs=8, rings=5)


def arcade(x0, cy_, accent, glow, idx):
    """An upright cabinet against the left wall, facing +X: 0.8 deep, 0.68 wide, 1.82 tall. Abstract shapes only."""
    body, panel = '#1c1d22', '#2a2c34'
    d = 0.8
    xs = x0
    bx('acab', (d, 0.68, 0.72), (xs + d / 2, cy_, 0.36), body, bev=0.012)
    bx('acabmid', (0.56, 0.68, 0.22), (xs + 0.28, cy_, 0.83), body, bev=0.012)
    bx('apanel', (0.3, 0.64, 0.05), (xs + d - 0.17, cy_, 0.9), panel, rot=(0, math.radians(-12), 0), bev=0.008)
    bx('ahood', (0.5, 0.68, 0.65), (xs + 0.25, cy_, 1.3), body, bev=0.012)
    sc = bx('ascreen', (0.012, 0.5, 0.4), (xs + 0.505, cy_, 1.3), glow, rot=(0, math.radians(-8), 0), bev=0); B._glow(sc, glow, 3.0)
    for k in range(4):
        lit = k % 2 == 0
        bl = bx('ablock', (0.014, 0.08 + 0.03 * ((k + idx) % 3), 0.06), (xs + 0.51, cy_ - 0.15 + k * 0.1, 1.2 + 0.07 * ((k * 2 + idx) % 4)), '#fff6d8' if lit else '#17181b', rot=(0, math.radians(-8), 0), bev=0)
        B._glow(bl, '#fff6d8' if lit else '#17181b', 2.0 if lit else 0.1)
    bx('abezel', (0.04, 0.58, 0.04), (xs + 0.495, cy_, 1.53), body, bev=0)
    bx('amarq', (0.4, 0.68, 0.2), (xs + 0.22, cy_, 1.72), body, bev=0.01)
    mq = bx('amarqglow', (0.012, 0.6, 0.14), (xs + 0.425, cy_, 1.72), accent, bev=0); B._glow(mq, accent, 3.5)
    torus('amarqring', 0.045, 0.012, (xs + 0.435, cy_, 1.72), '#17181b', rot=(0, math.pi / 2, 0), seg=14, mseg=4)
    for s in (-1, 1):
        bx('aside', (0.5, 0.004, 0.06), (xs + 0.45, cy_ + s * 0.342, 1.05), accent, rot=(0, math.radians(-30), 0), bev=0)
        bx('aside', (0.5, 0.004, 0.04), (xs + 0.45, cy_ + s * 0.342, 0.9), glow, rot=(0, math.radians(-30), 0), bev=0)
    px = xs + d - 0.17
    cy('stick', 0.007, 0.1, (px, cy_ - 0.14, 0.97), '#d8d6d0', verts=8)
    ball('stickball', 0.022, (px, cy_ - 0.14, 1.03), accent, segs=8, rings=5)
    cy('stickbase', 0.03, 0.01, (px, cy_ - 0.14, 0.935), '#0d0d0f', verts=10)
    for k in range(6):
        c = (accent, glow, '#e9e4d8', '#e8b517', '#c23a1a', '#2a6ad2')[k]
        cy('abtn', 0.018, 0.012, (px - 0.02 + (k // 3) * 0.06, cy_ + (k % 3) * 0.055, 0.957), c, verts=10)
    bx('acoin', (0.012, 0.12, 0.2), (xs + d, cy_, 0.5), '#3a3d44', bev=0.004)
    g = bx('acoinglow', (0.014, 0.03, 0.05), (xs + d + 0.004, cy_ - 0.03, 0.55), '#ffd36b', bev=0); B._glow(g, '#ffd36b', 4)


# ================================================================================================ the ready room
def cs37():
    """Cadet Squadron 37's ready room: a coral squadron wall behind a podium with the staff-summary binder (binder),
    a wall screen on the left wall with couches facing it (screen), a cork notice board of pinned sheets on the back
    wall (board), a coffee counter, a flag, a trophy shelf, a steel door out (Exit)."""
    start()
    rnd = random.Random(37)
    H = 3.0
    wallc, cap, slabc = '#cfc9bc', '#4a4d52', '#2c2e33'
    coral, coral2 = '#ef8a6f', '#d9694c'
    navy, steel, black, black2 = '#1f2b44', '#8a9098', '#17181b', '#2c2e33'
    wood, wood2, paper, cork = '#8a5e3b', '#6b4a30', '#ece7da', '#b98a58'
    couchc, couchc2 = '#46505f', '#3b4453'
    DOOR = (2.8, 3.68)
    CX0, CX1 = -0.7, 2.6                                   # the coral wall's span on the back wall
    shell(H, wallc, cap, slabc, holes_back=[(DOOR[0], DOOR[1], 0, 2.12)])
    bx('skirt', (X1 - X0, 0.02, 0.1), (0, Y1 - 0.01, 0.05), cap, bev=0)
    bx('skirt', (0.02, Y1 - Y0, 0.1), (X0 + 0.01, 0, 0.05), cap, bev=0)
    # carpet tiles in two shades, 0.5 m squares
    for i in range(16):
        for j in range(12):
            bx('tile', (0.496, 0.496, 0.012), (X0 + 0.25 + i * 0.5, Y0 + 0.25 + j * 0.5, 0.006), '#3a4252' if (i + j) % 2 else '#343b49', bev=0)

    # ---- the squadron wall: coral paint, a navy base band and a blank shield made of plain shapes
    bx('coralwall', (CX1 - CX0, 0.02, H - 0.1), ((CX0 + CX1) / 2, Y1 - 0.01, (H - 0.1) / 2 + 0.1), coral, bev=0)
    bx('navyband', (CX1 - CX0, 0.025, 0.28), ((CX0 + CX1) / 2, Y1 - 0.0125, 0.24), navy, bev=0)
    bx('chairrail', (CX1 - CX0, 0.03, 0.04), ((CX0 + CX1) / 2, Y1 - 0.015, 0.42), '#f4efe4', bev=0)
    SX, SZ = 0.95, 2.0
    sh = [bx('shieldbase', (0.62, 0.03, 0.74), (SX, Y1 - 0.02, SZ), navy, bev=0.01),
          bx('shieldin', (0.54, 0.034, 0.66), (SX, Y1 - 0.022, SZ), '#f4efe4', bev=0.006),
          bx('shieldtop', (0.54, 0.038, 0.2), (SX, Y1 - 0.024, SZ + 0.23), navy, bev=0.004)]
    for k in range(3):                                      # chevrons
        for s in (-1, 1):
            sh.append(bx('chev', (0.3, 0.04, 0.034), (SX + s * 0.13, Y1 - 0.026, SZ + 0.06 - k * 0.1), coral2, rot=(0, math.radians(-s * 28), 0), bev=0))
    sh.append(cy('star', 0.05, 0.04, (SX, Y1 - 0.026, SZ + 0.25), '#f4efe4', rot=(math.pi / 2, 0, 0), verts=5))
    join(sh, 'shield')
    # framed prints: aircraft silhouettes, no text
    for px, pz, pw, ph in ((-0.3, 1.6, 0.5, 0.36), (2.2, 1.75, 0.36, 0.5)):
        bx('frame', (pw + 0.05, 0.03, ph + 0.05), (px, Y1 - 0.015, pz), '#17181b', bev=0.005)
        bx('matte', (pw, 0.032, ph), (px, Y1 - 0.016, pz), '#e9e4d8', bev=0)
        bx('printsky', (pw * 0.76, 0.034, ph * 0.76), (px, Y1 - 0.017, pz), '#6f98b8', bev=0)
        bx('printplane', (pw * 0.5, 0.036, 0.018), (px, Y1 - 0.018, pz), '#e9e4d8', rot=(0, math.radians(14), 0), bev=0)
        bx('printwing', (0.02, 0.036, ph * 0.3), (px + 0.02, Y1 - 0.018, pz), '#e9e4d8', rot=(0, math.radians(14), 0), bev=0)

    # ---- the podium (binder): a lectern; the binder lies open on its top
    PX, PY = 0.95, Y1 - 0.55
    bx('podiummat', (0.9, 0.7, 0.01), (PX, PY - 0.3, 0.017), '#242b39', bev=0)
    with group('Thing_binder'):
        bx('lectbase', (0.6, 0.46, 0.06), (PX, PY, 0.03), black2, bev=0.008)
        bx('lectbody', (0.5, 0.38, 0.92), (PX, PY, 0.52), wood2, bev=0.012)
        bx('lectpanel', (0.4, 0.02, 0.7), (PX, PY - 0.2, 0.52), '#7a5738', bev=0.006)
        bx('lecttop', (0.58, 0.44, 0.04), (PX, PY, 1.0), wood, bev=0.01)
        bx('lectlip', (0.54, 0.02, 0.03), (PX, PY - 0.2, 1.06), wood, bev=0.003)
        bind = [bx('cover', (0.34, 0.27, 0.05), (PX, PY + 0.005, 1.065), navy, bev=0.008),
                bx('spine', (0.34, 0.04, 0.055), (PX, PY - 0.14, 1.067), '#17233a', bev=0.008),
                bx('pagesblock', (0.31, 0.24, 0.035), (PX + 0.005, PY + 0.01, 1.07), '#f1ede2', bev=0.003),
                bx('labelslot', (0.1, 0.005, 0.025), (PX, PY - 0.161, 1.067), '#e9e4d8', bev=0)]
        for k in range(5):                                  # coloured tabs along the page edge
            bind.append(bx('tab', (0.015, 0.05, 0.036), (PX + 0.16, PY - 0.06 + k * 0.045, 1.07), (coral, '#e8b517', '#5fa86b', '#4f86c6', coral)[k], bev=0))
        for k in range(8):                                  # printed rows on the page: unreadable
            bind.append(bx('row', (0.2 - (k % 3) * 0.03, 0.006, 0.002), (PX - 0.02, PY + 0.1 - k * 0.025, 1.0885), '#3b3b40', bev=0))
        for k in range(3):                                  # rings
            bind.append(cy('ring', 0.012, 0.045, (PX - 0.14, PY - 0.07 + k * 0.08, 1.075), steel, rot=(0, math.pi / 2, 0), verts=8))
        join(bind, 'binderobj')
        bx('penholder', (0.05, 0.05, 0.06), (PX + 0.22, PY - 0.14, 1.05), black, bev=0.006)
        rod('pen1', (PX + 0.22, PY - 0.14, 1.05), (PX + 0.23, PY - 0.13, 1.14), 0.005, '#2a6ad2', 6)

    # ---- the notice board (board): cork in a wooden frame, pinned sheets with grey lines of print
    BX0, BX1, BZ0, BZ1 = -3.15, -1.15, 0.95, 2.15
    DX = 0.4
    BY = Y1
    with group('Thing_board'):
        bx('bframe', (BX1 - BX0 + 0.1, 0.04, BZ1 - BZ0 + 0.1), ((BX0 + BX1) / 2, BY - 0.02, (BZ0 + BZ1) / 2), wood2, bev=0.008)
        bx('bcork', (BX1 - BX0, 0.03, BZ1 - BZ0), ((BX0 + BX1) / 2, BY - 0.0225, (BZ0 + BZ1) / 2), cork, bev=0)
        for k, (x, z, w, h, c, a) in enumerate((
                (-3.3, 1.85, 0.3, 0.4, paper, 3), (-2.9, 1.9, 0.26, 0.3, '#f4e08a', -5), (-2.55, 1.8, 0.34, 0.44, paper, -2),
                (-2.1, 1.88, 0.28, 0.36, '#9fd0e8', 6), (-1.8, 1.8, 0.2, 0.28, paper, -4),
                (-3.25, 1.35, 0.44, 0.3, paper, -3), (-2.7, 1.3, 0.24, 0.24, '#f0a69a', 5), (-2.3, 1.38, 0.5, 0.32, paper, 2),
                (-1.85, 1.28, 0.2, 0.22, '#f4e08a', -7), (-3.0, 1.08, 0.3, 0.2, paper, 4), (-2.5, 1.06, 0.26, 0.18, '#a8d5a0', -3))):
            zz = BY - 0.041 - 0.0006 * k
            bx('sheet', (w, 0.006, h), (x + DX, zz, z), c, rot=(0, math.radians(a), 0), bev=0)
            for r_ in range(int(h / 0.05)):
                ln = w * (0.8 - 0.25 * ((r_ * 7 + k) % 3) / 2)
                bx('line', (ln, 0.002, 0.008), (x + DX - (w - ln) * 0.4, zz - 0.004, z + h / 2 - 0.05 - r_ * 0.05), '#6b6b72', rot=(0, math.radians(a), 0), bev=0)
            ball('pin', 0.011, (x + DX, zz - 0.006, z + h / 2 - 0.02), ('#c23a1a', '#2a6ad2', '#e8b517')[k % 3], segs=6, rings=4)
        bx('ledge', (BX1 - BX0 + 0.1, 0.06, 0.03), ((BX0 + BX1) / 2, BY - 0.05, BZ0 - 0.07), wood2, bev=0.004)
        for k in range(3):
            cy('marker', 0.008, 0.11, (-2.9 + k * 0.1, BY - 0.05, BZ0 - 0.04), ('#c23a1a', '#2a6ad2', '#17181b')[k], rot=(0, math.pi / 2, 0), verts=8)

    # ---- the wall screen on the left wall (screen): a big panel with abstract panels, on an AV cabinet
    SY, SCZ, SW, SH = -0.3, 1.75, 2.3, 1.3
    with group('Thing_screen'):
        bx('tvframe', (0.06, SW + 0.08, SH + 0.08), (X0 + 0.03, SY, SCZ), black, bev=0.01)
        sf = bx('tvface', (0.012, SW, SH), (X0 + 0.065, SY, SCZ), '#1a2740', bev=0)
        B._glow(sf, '#26466f', 1.3)

        def panel(y0, y1, z0, z1, col, st=1.6):
            o = bx('panel', (0.008, y1 - y0, z1 - z0), (X0 + 0.074, (y0 + y1) / 2, (z0 + z1) / 2), col, bev=0); B._glow(o, col, st); return o
        top, bot = SCZ + SH / 2, SCZ - SH / 2
        panel(SY - SW / 2 + 0.08, SY + SW / 2 - 0.08, top - 0.2, top - 0.08, coral, 2.0)
        for k in range(7):                                  # bar chart
            hh = 0.15 + 0.5 * abs(math.sin(k * 1.3 + 0.4))
            panel(SY - SW / 2 + 0.12 + k * 0.11, SY - SW / 2 + 0.2 + k * 0.11, bot + 0.1, bot + 0.1 + hh, '#5ab0ff' if k % 2 else '#7fd0b0', 1.8)
        panel(SY + 0.05, SY + SW / 2 - 0.1, bot + 0.12, top - 0.32, '#2d4d7a', 1.4)
        for k in range(9):                                  # dots on the map block
            panel(SY + 0.1 + (k % 3) * 0.28, SY + 0.16 + (k % 3) * 0.28, bot + 0.2 + (k // 3) * 0.17, bot + 0.26 + (k // 3) * 0.17, '#ffd36b', 2.4)
        for k in range(4):                                  # list rows
            panel(SY - 0.35, SY - 0.02 * k, bot + 0.48 + k * 0.1, bot + 0.52 + k * 0.1, '#b9c8e6', 1.5)
        bx('soundbar', (0.08, 1.4, 0.07), (X0 + 0.06, SY, bot - 0.12), black2, bev=0.012)
    bx('avcab', (0.45, 2.4, 0.42), (X0 + 0.24, SY, 0.21), black2, bev=0.01)
    for k in range(3):
        bx('avdoor', (0.01, 0.76, 0.36), (X0 + 0.475, SY - 0.8 + k * 0.8, 0.21), '#212329', bev=0)
        bx('avpull', (0.012, 0.18, 0.012), (X0 + 0.485, SY - 0.8 + k * 0.8, 0.34), steel, bev=0)
    bx('console', (0.2, 0.12, 0.03), (X0 + 0.22, SY + 0.5, 0.435), '#3a3d44', bev=0.006)
    g = bx('conled', (0.02, 0.01, 0.01), (X0 + 0.3, SY + 0.5, 0.45), '#6bff8a', bev=0); B._glow(g, '#6bff8a', 6)

    # ---- flag on a stand by the board, trophy shelf on the left wall
    FX, FY = -0.85, Y1 - 0.4
    cy('flagbase', 0.14, 0.03, (FX, FY, 0.015), black2, verts=18)
    rod('flagpole', (FX, FY, 0.0), (FX, FY, 2.45), 0.016, '#c9a24a', 8)
    ball('flagfinial', 0.032, (FX, FY, 2.48), '#c9a24a', segs=8, rings=5)
    fl = [bx('flagcloth', (0.02, 0.62, 0.42), (FX, FY + 0.32, 2.15), navy, bev=0)]
    for k in range(3):
        fl.append(bx('flagstripe', (0.024, 0.62, 0.05), (FX, FY + 0.32, 2.3 - k * 0.1), '#e9e4d8' if k != 1 else coral, bev=0))
    fl.append(cy('flagstar', 0.06, 0.026, (FX, FY + 0.12, 2.05), '#e9e4d8', rot=(0, math.pi / 2, 0), verts=5))
    join(fl, 'flagobj')
    # ---- cue rack on the left wall, front end
    RY = -2.35
    bx('rackboard', (0.03, 0.9, 0.3), (X0 + 0.015, RY, 1.55), wood2, bev=0.004)
    for yy in (RY - 0.3, RY + 0.3):
        bx('rackhook', (0.1, 0.07, 0.03), (X0 + 0.06, yy, 1.5), wood2, bev=0.004)
    for k, yy in enumerate((RY - 0.12, RY + 0.12)):
        rod('cue', (X0 + 0.07, yy, 0.55), (X0 + 0.07, yy, 1.62), 0.008, '#c9a56a', 6)
        rod('cuebutt', (X0 + 0.07, yy, 0.55), (X0 + 0.07, yy, 0.95), 0.013, '#3a2418', 6)
        rod('cuetip', (X0 + 0.07, yy, 1.62), (X0 + 0.07, yy, 1.64), 0.0065, '#6fa4c8', 6)

    # ---- seating facing the screen, a coffee table with odds, a rug
    bx('rug', (2.8, 2.6, 0.01), (-1.9, -0.9, 0.017), '#2b3550', bev=0)
    bx('rugborder', (2.6, 2.4, 0.004), (-1.9, -0.9, 0.023), '#8b6a46', bev=0)
    bx('rugfield', (2.4, 2.2, 0.004), (-1.9, -0.9, 0.026), '#2f3a58', bev=0)
    couch('couch1', -0.9, -0.9, 0.0, 2.0, couchc, couchc2)
    couch('armchairA', -2.0, -2.3, math.radians(-90), 0.95, '#7c5a44', '#8a664d')
    CTX, CTY = -2.0, -0.9
    bx('ctop', (0.7, 1.1, 0.04), (CTX, CTY, 0.4), wood, bev=0.01)
    for dx_ in (-0.3, 0.3):
        for dy_ in (-0.48, 0.48):
            rod('ctleg', (CTX + dx_, CTY + dy_, 0.38), (CTX + dx_ * 1.04, CTY + dy_ * 1.04, 0.012), 0.016, black, 6)
    bx('ctshelf', (0.62, 1.0, 0.02), (CTX, CTY, 0.12), wood2, bev=0)
    for k, c in enumerate(('#2a5a52', '#c23a1a', '#d8d2c4', navy)):
        bx('mag', (0.2, 0.27, 0.012), (CTX - 0.12, CTY + 0.3, 0.426 + k * 0.012), c, rot=(0, 0, math.radians(rnd.uniform(-12, 12))), bev=0)
    cy('mugA', 0.04, 0.095, (CTX + 0.15, CTY - 0.2, 0.468), '#e8e2d6', verts=16)
    cy('mugB', 0.04, 0.095, (CTX + 0.05, CTY - 0.4, 0.468), coral, verts=16)
    bx('remote', (0.05, 0.17, 0.02), (CTX - 0.1, CTY - 0.1, 0.43), black, rot=(0, 0, math.radians(30)), bev=0.005)
    pool_table(2.0, -1.55)
    arcade(-3.97, 1.28, '#ef8a6f', '#5ff3ff', 0)
    arcade(-3.97, 1.96, '#ffd36b', '#ff5fb0', 1)
    arcade(-3.97, 2.64, '#5fa8ff', '#9dff7a', 2)
    bx('sidetop', (0.4, 0.4, 0.04), (-0.2, 2.4, 0.5), wood, bev=0.008)
    rod('sideleg', (-0.2, 2.4, 0.0), (-0.2, 2.4, 0.5), 0.025, black, 8)
    cy('bin', 0.17, 0.5, (3.2, 1.0, 0.25), '#2a6aa8', verts=16, r2=0.2)

    # ---- the way out, wall clock, switch plates
    door(DOOR[0], DOOR[1], 2.1, cap, '#5a5e66', steel, H)
    g = bx('exitglow', (0.28, 0.004, 0.08), ((DOOR[0] + DOOR[1]) / 2, Y1 - 0.037, 2.4), '#6bff8a', bev=0); B._glow(g, '#6bff8a', 4)
    cy('clockrim', 0.16, 0.025, (-0.1, Y1 - 0.016, 2.6), black, rot=(math.pi / 2, 0, 0), verts=24)
    cy('clockface', 0.15, 0.03, (-0.1, Y1 - 0.02, 2.6), '#e9e4d8', rot=(math.pi / 2, 0, 0), verts=24)
    rod('hand1', (-0.1, Y1 - 0.04, 2.6), (-0.1, Y1 - 0.04, 2.72), 0.005, black, 6)
    rod('hand2', (-0.1, Y1 - 0.04, 2.6), (-0.03, Y1 - 0.04, 2.57), 0.006, black, 6)
    bx('thermostat', (0.08, 0.02, 0.08), (3.3, Y1 - 0.01, 1.35), '#e9e4d8', bev=0.004)
    bx('lightswitch', (0.05, 0.015, 0.08), (2.65, Y1 - 0.008, 1.25), '#e9e4d8', bev=0.003)

    def lights():
        bx('__ceil', (X1 - X0 + 0.8, Y1 - Y0 + 0.8, 0.05), (0, 0, H + 0.06), wallc, bev=0)
        world_fill('#9aa6c0', float(os.environ.get('CS37_FILL', '6')))
        for px, py in ((-1.5, -1.0), (1.2, -1.0), (-1.5, 1.6), (1.4, 1.3)):
            B._light('AREA', '__ceilpanel', (px, py, H - 0.05), '#fff2dc', float(os.environ.get('CS37_PANEL', '120')), aim=(0, 0, -1), shape='RECTANGLE', size=0.9, size_y=0.6)
        B._light('AREA', '__tv', (X0 + 0.1, SY, SCZ), '#6fa4e8', 90, aim=(1, 0, -0.1), shape='RECTANGLE', size=SW, size_y=SH)
        for k_, gl in enumerate(('#5ff3ff', '#ff5fb0', '#9dff7a')):
            B._light('AREA', '__arc', (X0 + 0.6, 1.28 + 0.68 * k_, 1.3), gl, 12, aim=(1, 0, 0), shape='RECTANGLE', size=0.5, size_y=0.4)
        B._light('POINT', '__binder', (PX, PY - 0.3, 1.5), '#ffe2b0', 25, shadow_soft_size=0.15)
    return assemble('cs37', (0.0, 0.0, 1.0), float(os.environ.get('CS37_EXPOSURE', '5')), lights)


# ------------------------------------------------------------------------------------------------ preview
def preview(path, outdir, rid):
    """Render the exported GLB the way Room.js shows it: unlit vertex colours on the dark void, from the corner."""
    import numpy as np
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    s = bpy.context.scene
    s.render.engine = 'BLENDER_WORKBENCH'
    s.display.shading.light = 'FLAT'; s.display.shading.color_type = 'VERTEX'
    s.world = bpy.data.worlds.new('w'); s.world.color = lin('#161314')[:3]
    s.view_settings.view_transform = 'Standard'
    s.render.resolution_x, s.render.resolution_y = 1280, 800
    s.render.image_settings.file_format = 'PNG'
    focus = bpy.data.objects['Focus'].matrix_world.translation.copy()
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
    cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = math.radians(30); cam.data.clip_end = 200
    for tag, dist, th, ph in (('wide', 15.0, math.pi / 4, 0.46), ('close', 9.0, math.pi / 4, 0.46), ('side', 12.0, math.pi / 4 + 0.35, 0.36)):
        loc = focus + Vector((math.sin(th) * math.cos(ph), -math.cos(th) * math.cos(ph), math.sin(ph))) * dist
        cam.location = loc; cam.rotation_euler = (focus - loc).to_track_quat('-Z', 'Y').to_euler()
        out = os.path.join(outdir, 'interior-%s-%s.png' % (rid, tag))
        s.render.filepath = out
        bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(out); px = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(px)
        px = px.reshape(-1, 4)[:, :3]
        bg = np.array([0x16, 0x13, 0x14]) / 255
        m = np.abs(px - bg).sum(1) > 0.02
        lum = (px[m] @ np.array([0.2126, 0.7152, 0.0722])) * 255
        print('PREVIEW %s %s room %.0f%% of frame, luminance median %.0f p10 %.0f p90 %.0f' % (
            rid, tag, 100 * m.mean(), np.median(lum), np.percentile(lum, 10), np.percentile(lum, 90)))


only = sys.argv[sys.argv.index('--') + 2:] if '--' in sys.argv else []
if not only or 'cs37' in only:
    p = cs37()
    if os.environ.get('INTERIOR_PREVIEW'):
        preview(p, os.environ['INTERIOR_PREVIEW'], 'cs37')
