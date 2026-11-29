"""interior_matcher.py - the room behind door 3: the honors coaching matcher's briefing room.

Run (Blender 4.5 LTS portable, unpacked in tools/blender/):
    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/interior_matcher.py -- world/models matcher

Writes world/models/interior-matcher.glb. Same method and helpers as interior_lab_mission.py (copied, not imported):
primitives in code, Cycles light baked into a vertex colour (COLOR_0) and graded, one white material, no normals, no UVs.
Environment: INT_SAMPLES (default 192), INT_PREVIEW=<dir> (corner-camera render), INT_EXPO_MATCHER (exposure).

The room is 8 x 6 m round the origin, floor top at 0, walls 3 m: back (+Y) and left (-X), open toward the camera
corner (+X, -Y). Palette: dark green-grey walls and carpet, the door's mint #9fe0b7 for trim, seats and screens.
Nodes: Thing_laptop, Thing_board, Thing_phone, Exit (hinge origin), Focus, Static.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
# bake_models builds every model it knows at import unless the names after the output folder match none of them
_argv = sys.argv
_out = _argv[_argv.index('--') + 1] if '--' in _argv else 'world/models'
sys.argv = [_argv[0], '--', _out, '__none__']
import bake_models as B                                                    # noqa: E402
sys.argv = _argv
from bake_models import lin, reset, join, densify                          # noqa: E402

OUT = os.path.abspath(_out)
B.OUT = OUT
SAMPLES = int(os.environ.get('INT_SAMPLES', '192'))
PREVIEW = os.environ.get('INT_PREVIEW')
X0, X1, Y0, Y1, H, T = -4.0, 4.0, -3.0, 3.0, 3.0, 0.2       # floor 8 x 6 m, walls 3 m high, 0.2 thick
EXPO = 6.0                                                  # set per room before building (glow strengths use it)


# ------------------------------------------------------------------------------------------------ helpers
def bx(name, size, loc, c, rot=(0, 0, 0), bev=0.01, segs=1):
    return B._rbox(name, size, loc, c, rot, bev, segs)


def cy(name, r, depth, loc, c, rot=(0, 0, 0), verts=16, bev=0.003, r2=None):
    return B._rcyl(name, r, depth, loc, c, rot, verts, bev, r2)


rod, ball, pslab, turn = B._rod, B._ball, B._pslab, B._turn


def tube(name, pts, r, color, closed=False, sharp=False, res=3, round_=1):
    """A curve through pts with a round section turned into a mesh (cables, coils), at a low resolution."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = r; cu.bevel_resolution = round_; cu.resolution_u = res; cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for p, q in zip(sp.bezier_points, pts):
        p.co = q; p.handle_left_type = p.handle_right_type = 'VECTOR' if sharp else 'AUTO'
    sp.use_cyclic_u = closed
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    return B.finish(bpy.context.active_object, color, name, 0, smooth=1.2)


def gs(c, k):
    """Emission strength that makes colour c come out of the grade with its brightest channel at about k."""
    return k / (EXPO * max(1e-4, max(lin(c)[:3])))


def glow(o, c, k):
    return B._glow(o, c, gs(c, k))


def light(kind, name, loc, c, power, aim=None, **kw):
    return B._light(kind, '__' + name, loc, c, power, aim, **kw)


class grp:
    """Everything made inside `with grp('Thing_x'):` ends up in that node; the rest goes to Static."""
    def __init__(s, name):
        s.name = name

    def __enter__(s):
        s.before = set(bpy.context.scene.objects)
        return s

    def __exit__(s, *a):
        for o in set(bpy.context.scene.objects) - s.before:
            o['grp'] = s.name


def mesh(name, verts, faces, c, normal=None):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    if normal is not None:
        bm = bmesh.new(); bm.from_mesh(me)
        for f in bm.faces:
            f.normal_update()
            if f.normal.dot(normal) < 0:
                f.normal_flip()
        bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return B.finish(o, c, name, 0, smooth=0)


class Face:
    """A flat face to draw on (a screen, a whiteboard): origin = its bottom-left corner, u right, v up, w x h metres.
    Coordinates are 0..1 across and up; d lifts a layer off the face toward the viewer."""
    def __init__(s, origin, u, v, w, h, lift=0.002):
        s.o, s.u, s.v = Vector(origin), Vector(u).normalized(), Vector(v).normalized()
        s.n = s.u.cross(s.v); s.w, s.h, s.lift = w, h, lift

    def P(s, a, b, d=0.0):
        return s.o + s.u * (a * s.w) + s.v * (b * s.h) + s.n * (s.lift + d)

    def M(s, x, y, d=0.0):
        return s.o + s.u * x + s.v * y + s.n * (s.lift + d)

    def _out(s, o, c, k):
        if k:
            glow(o, c, k)
        return o

    def rect(s, a0, b0, a1, b1, c, k=0.0, d=0.0, name='px'):
        return s._out(mesh(name, [s.P(a0, b0, d), s.P(a1, b0, d), s.P(a1, b1, d), s.P(a0, b1, d)], [(0, 1, 2, 3)], c, s.n), c, k)

    def line(s, pts, wid, c, k=0.0, d=0.003, name='ln'):
        q = [(a * s.w, b * s.h) for a, b in pts]
        vs, fs = [], []
        for i, (x, y) in enumerate(q):
            j0, j1 = max(0, i - 1), min(len(q) - 1, i + 1)
            tx, ty = q[j1][0] - q[j0][0], q[j1][1] - q[j0][1]
            L = math.hypot(tx, ty) or 1.0
            nx, ny = -ty / L * wid / 2, tx / L * wid / 2
            vs += [s.M(x + nx, y + ny, d), s.M(x - nx, y - ny, d)]
        for i in range(len(q) - 1):
            fs.append((2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1))
        return s._out(mesh(name, vs, fs, c, s.n), c, k)

    def ring(s, a, b, r, wid, c, k=0.0, d=0.003, n=28, aspect=1.0):
        pts = [(a + r * math.cos(t / n * math.tau) / aspect, b + r * math.sin(t / n * math.tau)) for t in range(n + 1)]
        return s.line(pts, wid, c, k, d, 'ring')

    def disc(s, a, b, r, c, k=0.0, d=0.004, n=16, aspect=1.0):
        vs = [s.P(a, b, d)] + [s.P(a + r * math.cos(t / n * math.tau) / aspect, b + r * math.sin(t / n * math.tau), d) for t in range(n)]
        return s._out(mesh('dot', vs, [(0, 1 + t, 1 + (t + 1) % n) for t in range(n)], c, s.n), c, k)

    def poly(s, pts, c, k=0.0, d=0.002, name='fill'):
        return s._out(mesh(name, [s.P(a, b, d) for a, b in pts], [tuple(range(len(pts)))], c, s.n), c, k)

    def tri(s, a, b, r, c, k=0.0, d=0.004):
        return s.poly([(a - r, b - r * 0.8), (a + r, b - r * 0.8), (a, b + r)], c, k, d, 'tri')


def rotz(v, a):
    return Vector((v[0] * math.cos(a) - v[1] * math.sin(a), v[0] * math.sin(a) + v[1] * math.cos(a), v[2]))


def place(o, a, pivot):
    """Turn o by a about Z round pivot (rotation baked in)."""
    return turn(o, a, pivot)


def monitor(cx, cy_, cz, w, h, a, bezel='#121418', back='#1c1f24', stand=True, tilt=0.0, z_desk=None):
    """A flat screen standing on a desk, facing -Y turned by a about Z. Returns (objects, Face of its glass)."""
    objs = []
    rot = (tilt, 0, a)
    objs.append(bx('bezel', (w + 0.03, 0.025, h + 0.03), (cx, cy_, cz), bezel, rot, 0.006))
    off = rotz((0, 0.03, 0), a)
    objs.append(bx('mback', (w * 0.7, 0.04, h * 0.6), (cx + off.x, cy_ + off.y, cz - 0.01), back, rot, 0.01))
    if stand and z_desk is not None:
        o2 = rotz((0, 0.06, 0), a)
        objs.append(bx('neck', (0.05, 0.03, cz - z_desk - 0.02), (cx + o2.x, cy_ + o2.y, (cz + z_desk) / 2 - 0.02), '#2a2d33', (0, 0, a), 0.006))
        objs.append(bx('foot', (0.24, 0.17, 0.012), (cx + o2.x, cy_ + o2.y, z_desk + 0.006), '#2a2d33', (0, 0, a), 0.004))
    u = rotz((1, 0, 0), a); n = rotz((0, -1, 0), a)
    org = Vector((cx, cy_, cz)) - u * (w / 2) - Vector((0, 0, h / 2)) + n * 0.0126
    return objs, Face(org, u, (0, 0, 1), w, h)


def keyboard(x, y, z, a=0.0, c='#1c1f24'):
    o = [bx('keyboard', (0.44, 0.14, 0.02), (x, y, z + 0.01), c, (0, 0, a), 0.005),
         bx('keys', (0.41, 0.11, 0.006), (x, y, z + 0.022), '#33373e', (0, 0, a), 0.002)]
    m = rotz((0.32, 0.0, 0), a)
    o.append(ball('mouse', 0.045, (x + m.x, y + m.y, z + 0.016), c, (0.62, 1, 0.36), (0, 0, a)))
    return o


def mug(x, y, z, c):
    o = [cy('mug', 0.04, 0.095, (x, y, z + 0.0475), c, verts=16)]
    o.append(cy('coffee', 0.034, 0.004, (x, y, z + 0.088), '#2a1810', verts=16, bev=0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.026, minor_radius=0.007, major_segments=12, minor_segments=6,
                                     location=(x + 0.043, y, z + 0.05), rotation=(math.pi / 2, 0, 0))
    o.append(B.finish(bpy.context.active_object, c, 'mughandle', smooth=1.2))
    return o


def papers(x, y, z, n, rnd, c='#dcd8cf', w=0.21, d=0.297):
    for k in range(n):
        bx('paper', (w, d, 0.003), (x + rnd.uniform(-0.03, 0.03), y + rnd.uniform(-0.03, 0.03), z + 0.002 + k * 0.003), c, (0, 0, math.radians(rnd.uniform(-14, 14))), 0.0005)


def chair(x, y, a, seat='#2a2f38', frame='#15171b', back_h=0.55, jacket=None):
    ch = [cy('post', 0.026, 0.36, (x, y, 0.26), '#5d636b', verts=10)]
    for k in range(5):
        t = k / 5 * math.tau + 0.3
        tip = (x + math.cos(t) * 0.3, y + math.sin(t) * 0.3, 0.07)
        ch.append(rod('spoke', (x, y, 0.09), tip, 0.02, frame, 6))
        ch.append(ball('caster', 0.028, (tip[0], tip[1], 0.03), frame, segs=8, rings=5))
    ch += [bx('seat', (0.5, 0.48, 0.08), (x, y, 0.49), seat, bev=0.03, segs=2),
           rod('backpost', (x, y - 0.2, 0.47), (x, y - 0.27, 0.7), 0.02, '#5d636b'),
           bx('back', (0.46, 0.07, back_h), (x, y - 0.27, 0.72 + back_h / 2), seat, (math.radians(-8), 0, 0), 0.03, 2)]
    for s_ in (-1, 1):
        ch.append(rod('armpost', (x + s_ * 0.25, y, 0.47), (x + s_ * 0.26, y, 0.67), 0.014, frame))
        ch.append(bx('armrest', (0.06, 0.28, 0.03), (x + s_ * 0.26, y + 0.02, 0.68), frame, bev=0.01))
    if jacket:
        ch += [bx('jacket', (0.48, 0.05, 0.4), (x + 0.02, y - 0.33, 0.95), jacket, (math.radians(-6), 0, math.radians(3)), 0.02, 2),
               bx('jackettop', (0.48, 0.13, 0.05), (x + 0.02, y - 0.28, 0.72 + back_h - 0.02), jacket, (0, 0, math.radians(3)), 0.02, 2)]
        for s_ in (-1, 1):
            ch.append(rod('sleeve', (x + s_ * 0.22, y - 0.33, 1.12), (x + s_ * 0.27, y - 0.38, 0.62), 0.043, jacket, 8))
    return turn(join(ch, 'chair'), a, (x, y, 0))


def coil(x, y, z, r, c, axis='y', turns=5, wire=0.006, rnd=None):
    """A coil of one cable hanging from a hook at (x, y, z): loops of slightly different size, each a teardrop that
    hangs from the hook, stacked against the wall. axis: the wall's normal axis ('y' back wall, 'x' left wall)."""
    rnd = rnd or random.Random(int(x * 1000 + y * 100))
    out = []
    for k in range(turns):
        rr = r * rnd.uniform(0.85, 1.1); sway = rnd.uniform(-0.12, 0.12); lean = rnd.uniform(-0.03, 0.03)
        pts = []
        for j in range(8):
            t = j / 8 * math.tau
            a = rr * math.sin(t) * 0.82 + sway * rr * (1 - math.cos(t)) / 2
            b = -rr * (1 - math.cos(t)) * 1.15
            off = (k - turns / 2) * wire * 1.6 + lean * (1 - math.cos(t)) / 2
            pts.append((x + a, y - off, z + b) if axis == 'y' else (x + off, y + a, z + b))
        out.append(tube('coil', pts, wire, c, closed=True, res=2, round_=0))
    return out


def shell(wall, trim, edge, door_y, door_c, door_w=1.0, door_h=2.15, sign='#18c964'):
    """Slab, back and left walls (the left one with the exit's hole), caps, skirting, the exit door and its sign.
    Returns the door leaf (Exit)."""
    bx('slab', (X1 - X0 + T, Y1 - Y0 + T, 0.2), ((X0 - T + X1) / 2, (Y0 + Y1 + T) / 2, -0.12), edge, bev=0.012)
    wx = X0 - T / 2
    dy0, dy1 = door_y - door_w / 2, door_y + door_w / 2
    bx('wall', (T, dy0 - Y0, H), (wx, (Y0 + dy0) / 2, H / 2), wall, bev=0.015)
    bx('wall', (T, Y1 + T - dy1, H), (wx, (dy1 + Y1 + T) / 2, H / 2), wall, bev=0.015)
    bx('wall', (T, door_w, H - door_h), (wx, door_y, (door_h + H) / 2), wall, bev=0.01)
    bx('wall', (X1 - X0, T, H), ((X0 + X1) / 2, Y1 + T / 2, H / 2), wall, bev=0.015)
    bx('cap', (T + 0.01, Y1 - Y0 + T + 0.01, 0.03), (wx, (Y0 + Y1 + T) / 2, H + 0.015), trim, bev=0.006)
    bx('cap', (X1 - X0 + 0.005, T + 0.01, 0.03), ((X0 + X1) / 2 + 0.003, Y1 + T / 2, H + 0.015), trim, bev=0.006)
    bx('skirt', (0.02, dy0 - Y0, 0.1), (X0 + 0.01, (Y0 + dy0) / 2, 0.05), trim, bev=0.004)
    bx('skirt', (0.02, Y1 - dy1 - 0.08, 0.1), (X0 + 0.01, (dy1 + 0.08 + Y1) / 2, 0.05), trim, bev=0.004)
    bx('skirt', (X1 - X0, 0.02, 0.1), ((X0 + X1) / 2, Y1 - 0.01, 0.05), trim, bev=0.004)
    # the frame proud of the wall, the dark gap behind the leaf, the leaf with a lever, a kick plate and a vision panel
    fx = X0 + 0.02
    bx('jamb', (0.06, 0.08, door_h + 0.06), (fx, dy0 - 0.04, (door_h + 0.06) / 2), trim, bev=0.008)
    bx('jamb', (0.06, 0.08, door_h + 0.06), (fx, dy1 + 0.04, (door_h + 0.06) / 2), trim, bev=0.008)
    bx('dhead', (0.06, door_w + 0.16, 0.08), (fx, door_y, door_h + 0.04), trim, bev=0.008)
    bx('gap', (0.02, door_w, door_h), (X0 - T + 0.01, door_y, door_h / 2), '#07080a', bev=0)
    with grp('Exit'):
        lx = X0 - 0.04
        leaf = [bx('leaf', (0.05, door_w - 0.02, door_h - 0.02), (lx, door_y, door_h / 2), door_c, bev=0.008),
                bx('kick', (0.006, door_w - 0.1, 0.22), (lx + 0.028, door_y, 0.14), '#8d939b', bev=0.001),
                bx('vision', (0.008, 0.16, 0.6), (lx + 0.027, door_y + 0.22, 1.55), '#0b0e12', bev=0.002),
                bx('lockplate', (0.012, 0.05, 0.16), (lx + 0.03, dy0 + 0.1, 1.02), '#8d939b', bev=0.003),
                rod('lever', (lx + 0.07, dy0 + 0.1, 1.02), (lx + 0.07, dy0 + 0.24, 1.0), 0.011, '#9aa0a8', 8),
                rod('leverneck', (lx + 0.03, dy0 + 0.1, 1.02), (lx + 0.07, dy0 + 0.1, 1.02), 0.012, '#9aa0a8', 8),
                bx('closer', (0.05, 0.3, 0.06), (lx + 0.05, dy1 - 0.2, door_h - 0.08), '#5d636b', bev=0.01)]
        ex = turn(join(leaf, 'Exit'), 0, (X0 - 0.04, dy1 - 0.01, 0))
    # the exit sign over the door
    bx('signbox', (0.05, 0.34, 0.15), (X0 + 0.04, door_y, door_h + 0.26), '#e8e8e2', bev=0.006)
    glow(bx('signface', (0.006, 0.3, 0.11), (X0 + 0.068, door_y, door_h + 0.26), sign, bev=0), sign, 1.0)
    light('POINT', 'exit', (X0 + 0.25, door_y, door_h + 0.2), sign, 3.0, shadow_soft_size=0.1)
    return ex


def tile_floor(a, b, size, rnd, gap=0.004, z=-0.012, th=0.024):
    tiles, x = [], X0
    while x < X1 - 0.01:
        w = min(size, X1 - x); y = Y0
        while y < Y1 - 0.01:
            d = min(size, Y1 - y)
            c = a if (round((x - X0) / size) + round((y - Y0) / size)) % 2 == 0 else b
            if rnd.random() < 0.12:
                c = b if c == a else a
            tiles.append(bx('tile', (w - gap, d - gap, th), (x + w / 2, y + d / 2, z), c, bev=0.002))
            y += d
        x += w
    return join(tiles, 'floor')


def ceiling():
    """A ceiling that is not exported: it keeps the world's light out from above, so the light comes from the open
    sides and the practicals, as in the cabin room."""
    bx('__ceil', (X1 - X0 + 0.8, Y1 - Y0 + 0.8, 0.05), ((X0 + X1) / 2 - 0.2, (Y0 + Y1) / 2 + 0.2, H + 0.06), '#111111', bev=0)


# ------------------------------------------------------------------------------------------------ bake and export
def finish_room(name, focus, expo):
    s = bpy.context.scene
    print('INTERIOR %s built in %.0f s' % (name, __import__('time').time() - T_START))
    fo = bpy.data.objects.new('Focus', None); s.collection.objects.link(fo); fo.location = focus
    for o in s.objects:
        if o.type != 'MESH' or o.name.startswith('__') or o.get('flat'):
            continue
        m = max(o.dimensions)
        if m > 0.3:
            densify(o, 0.16 if m > 0.6 else 0.12)
    import time
    t0 = time.time()
    print('INTERIOR %s bake: %d meshes, %d verts, %d samples' % (name, sum(1 for o in s.objects if o.type == 'MESH'),
          sum(len(o.data.vertices) for o in s.objects if o.type == 'MESH'), SAMPLES))
    heavy = sorted(((len(o.data.vertices), o.name) for o in s.objects if o.type == 'MESH'), reverse=True)[:10]
    print('INTERIOR %s heaviest: %s' % (name, ', '.join('%s %d' % (n, v) for v, n in heavy)))
    meshes = B._bake_light(SAMPLES)
    print('INTERIOR %s baked in %.0f s' % (name, time.time() - t0))
    B._grade(meshes, expo)
    base = bpy.data.materials.new('interior'); base.use_nodes = True
    bsdf = base.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (1, 1, 1, 1); bsdf.inputs['Roughness'].default_value = 1.0
    for o in meshes:
        o.data.materials.clear(); o.data.materials.append(base)
    groups = {}
    for o in meshes:
        groups.setdefault(o.get('grp', 'Static'), []).append(o)
    nodes = {}
    for g, objs in groups.items():
        o = join(objs, g) if len(objs) > 1 else objs[0]
        o.name = g; o.data.name = g
        if 'grp' in o:
            del o['grp']
        nodes[g] = o
        if g == 'Static':
            s.cursor.location = (0, 0, 0)
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); o.select_set(False)
        elif g.startswith('Thing_'):
            bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS'); o.select_set(False)
    for o in s.objects:
        if o.type == 'MESH' and 'Col' in o.data.color_attributes:
            o.data.color_attributes.active_color = o.data.color_attributes['Col']
    for o in list(s.objects):
        if o.type == 'LIGHT' or o.name.startswith('__'):
            bpy.data.objects.remove(o, do_unlink=True)
    for o in s.objects:
        if o.type == 'MESH':
            while o.data.uv_layers:
                o.data.uv_layers.remove(o.data.uv_layers[0])
    total = 0
    for g in sorted(nodes):
        o = nodes[g]
        ws = [o.matrix_world @ v.co for v in o.data.vertices]; total += len(ws)
        lo = [min(w.x for w in ws), min(w.z for w in ws), min(-w.y for w in ws)]
        hi = [max(w.x for w in ws), max(w.z for w in ws), max(-w.y for w in ws)]
        L = o.location
        print('INTERIOR %s %-14s node (%.3f, %.3f, %.3f)  min (%.3f, %.3f, %.3f)  max (%.3f, %.3f, %.3f)  verts %d' % (
            name, g, L.x, L.z, -L.y, *lo, *hi, len(ws)))
    print('INTERIOR %s %-14s node (%.3f, %.3f, %.3f)' % (name, 'Focus', fo.location.x, fo.location.z, -fo.location.y))
    print('INTERIOR %s verts %d' % (name, total))
    path = os.path.join(OUT, 'interior-%s.glb' % name)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True, export_normals=False,
                              export_texcoords=False, export_vertex_color='ACTIVE', export_lights=False, export_cameras=False)
    print('wrote', path, os.path.getsize(path), 'bytes')
    if PREVIEW:
        preview(name, Vector(focus))


def preview(name, focus):
    """The corner camera's view of the baked colours, drawn unlit like Room.js (the orbit: azimuth 45 deg, elevation
    0.46 rad, a 30 deg vertical lens), plus a luminance readout to compare with the measured rooms (~70-110 median)."""
    import numpy as np
    s = bpy.context.scene
    pm = bpy.data.materials.new('__pv'); pm.use_nodes = True; nt = pm.node_tree; nt.nodes.clear()
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
    e = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(a.outputs['Color'], e.inputs['Color']); nt.links.new(e.outputs[0], out.inputs['Surface'])
    for o in s.objects:
        if o.type == 'MESH':
            o.data.materials.clear(); o.data.materials.append(pm)
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes['Background']; bg.inputs[0].default_value = lin('#0d0c12'); bg.inputs[1].default_value = 1.0
    cam = bpy.data.objects.new('__cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam)
    cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = math.radians(30); cam.data.clip_end = 200
    asp = 16 / 9; tan = math.tan(math.radians(15))
    dist = float(os.environ.get('INT_DIST', '0')) or max(11.0, 6.1 / (tan * asp))
    th, ph = math.pi / 4, 0.46
    loc = focus + Vector((math.sin(th) * math.cos(ph), -math.cos(th) * math.cos(ph), math.sin(ph))) * dist
    cam.location = loc; cam.rotation_euler = (focus - loc).to_track_quat('-Z', 'Y').to_euler(); s.camera = cam
    s.render.engine = 'CYCLES'; s.cycles.samples = 12
    try:
        s.cycles.use_denoising = False
    except Exception:
        pass
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 1280, 720, 100
    s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'
    s.render.image_settings.file_format = 'PNG'
    os.makedirs(PREVIEW, exist_ok=True)
    s.render.filepath = os.path.join(PREVIEW, 'interior-%s.png' % name)
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(s.render.filepath)
    px = np.array(img.pixels[:], np.float32).reshape(-1, 4)[:, :3]
    lum = px @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    room = lum[lum > 0.06]
    print('PREVIEW %s %s  median %.0f  mean %.0f  room-median %.0f  p95 %.0f  clipped %.2f%%' % (
        name, s.render.filepath, np.median(lum) * 255, lum.mean() * 255, np.median(room) * 255,
        np.percentile(lum, 95) * 255, (px.max(1) > 0.98).mean() * 100))
    for extra in os.environ.get('INT_SHOTS', '').split(';'):
        if not extra.startswith(name + ':'):
            continue
        # name:x,y,z:tx,ty,tz:lens   (Blender coordinates)
        _, p, t, ang = extra.split(':')
        p = Vector([float(v) for v in p.split(',')]); t = Vector([float(v) for v in t.split(',')])
        cam.location = p; cam.rotation_euler = (t - p).to_track_quat('-Z', 'Y').to_euler(); cam.data.angle_y = math.radians(float(ang))
        s.render.filepath = os.path.join(PREVIEW, 'interior-%s-%d.png' % (name, abs(hash(extra)) % 1000))
        bpy.ops.render.render(write_still=True)
        print('PREVIEW shot', s.render.filepath)



# ------------------------------------------------------------------------------------------------ the matcher room
MINT = '#9fe0b7'
INK = {'k': '#1b1f22', 'b': '#2457c5', 'g': '#1a8a52', 'r': '#c2352d'}


def pairing_board(f, rnd):
    """The whiteboard: coach boxes down the left with their cap dots, coachee boxes down the right, a marker line
    from each coachee to a coach, one pair crossed out and redrawn, a tick at each pair. Bars stand in for writing."""
    f.rect(0, 0, 1, 1, '#e9ece7', 0.0, 0.0, 'board')
    for k in range(7):                                                          # ghosting where something was wiped
        a = rnd.uniform(0.3, 0.6); b = rnd.uniform(0.1, 0.85)
        f.line([(a, b), (a + rnd.uniform(0.04, 0.12), b + rnd.uniform(-0.03, 0.03))], 0.012, '#dfe2dd', 0.0, 0.0015)
    n = 6
    cb = [0.82 - k * 0.135 for k in range(n)]                                   # box tops
    bh = 0.095
    f.rect(0.05, 0.9, 0.3, 0.95, INK['g'], 0.0, 0.002)                          # column headers: two heavy bars
    f.rect(0.70, 0.9, 0.95, 0.95, INK['b'], 0.0, 0.002)
    caps = [3, 2, 2, 1, 3, 2]
    for k in range(n):
        b1 = cb[k]; b0 = b1 - bh
        for (a0, a1, c) in ((0.05, 0.3, INK['g']), (0.70, 0.95, INK['b'])):
            f.line([(a0, b0), (a1, b0), (a1, b1), (a0, b1), (a0, b0)], 0.007, c, 0.0, 0.002)
        f.rect(0.075, b0 + 0.04, 0.075 + rnd.uniform(0.07, 0.13), b0 + 0.052, INK['k'], 0.0, 0.003)   # a name
        f.rect(0.725, b0 + 0.04, 0.725 + rnd.uniform(0.07, 0.13), b0 + 0.052, INK['k'], 0.0, 0.003)
        for c_ in range(caps[k]):                                               # per-coach cap dots
            f.disc(0.225 + c_ * 0.022, b0 + 0.014, 0.008, INK['g'], 0.0, 0.003, 10, f.w / f.h)
    pairs = [(0, 1), (1, 0), (2, 2), (3, 4), (4, 3), (5, 5)]                    # coachee -> coach
    for (i, j) in pairs:
        a1, b1_ = 0.30, cb[j] - bh / 2
        a2, b2_ = 0.70, cb[i] - bh / 2
        mid = 0.5 + rnd.uniform(-0.03, 0.03)
        crossed = (i, j) == (3, 4)
        c = INK['r'] if crossed else INK['k']
        f.line([(a1, b1_), (mid - 0.04, (b1_ * 0.7 + b2_ * 0.3)), (mid + 0.04, (b1_ * 0.3 + b2_ * 0.7)), (a2, b2_)], 0.006, c, 0.0, 0.003)
        if crossed:
            f.line([(0.43, b1_ - 0.05), (0.57, b2_ + 0.05)], 0.008, INK['r'], 0.0, 0.004)
        else:
            f.line([(0.93, b2_ + 0.0), (0.945, b2_ - 0.02), (0.975, b2_ + 0.03)], 0.006, INK['g'], 0.0, 0.004)
    f.line([(0.30, cb[3] - bh / 2), (0.5, 0.2), (0.7, cb[4] - bh / 2)], 0.006, INK['b'], 0.0, 0.004)   # the redrawn pair
    f.ring(0.5, 0.2, 0.025, 0.006, INK['r'], 0.0, 0.004, 20, f.w / f.h)
    f.rect(0.4, 0.04, 0.6, 0.07, INK['k'], 0.0, 0.003)


def laptop_screen(f, rnd):
    """The match sheet: a mint header, a coach column, a coachee column, a bar for each score."""
    f.rect(0, 0, 1, 1, '#0d1512', 0.14, 0.0, 'scr')
    f.rect(0, 0.9, 1, 1, MINT, 0.9, 0.001)
    f.rect(0.04, 0.94, 0.3, 0.97, '#10201a', 0.0, 0.002)
    f.rect(0, 0, 0.14, 0.9, '#13201b', 0.2, 0.001)
    for k in range(5):
        f.rect(0.025, 0.78 - k * 0.15, 0.115, 0.84 - k * 0.15, MINT if k == 1 else '#34504a', 0.6, 0.002)
    for r in range(11):
        b = 0.82 - r * 0.073
        f.rect(0.15, b, 0.99, b + 0.06, '#16231e' if r % 2 else '#1b2c26', 0.2, 0.002)
        f.rect(0.17, b + 0.02, 0.17 + rnd.uniform(0.1, 0.19), b + 0.04, '#c9d8d0', 0.5, 0.003)
        f.rect(0.43, b + 0.02, 0.43 + rnd.uniform(0.1, 0.19), b + 0.04, '#c9d8d0', 0.5, 0.003)
        w = rnd.uniform(0.1, 0.3)
        f.rect(0.7, b + 0.018, 0.7 + w, b + 0.042, MINT if w > 0.14 else '#e8c36a', 0.9, 0.003)


def phone_screen(f, rnd):
    """A group chat: a mint title bar, grey bubbles on the left, mint bubbles on the right."""
    f.rect(0, 0, 1, 1, '#0d1512', 0.16, 0.0, 'scr')
    f.rect(0, 0.9, 1, 1, MINT, 0.9, 0.001)
    f.disc(0.1, 0.95, 0.035, '#10201a', 0.0, 0.002, 10, f.w / f.h)
    f.rect(0.2, 0.935, 0.6, 0.96, '#10201a', 0.0, 0.002)
    b = 0.78
    for k in range(6):
        w = rnd.uniform(0.35, 0.65)
        right = k % 3 == 1
        a0 = 0.95 - w if right else 0.05
        f.rect(a0, b - 0.09, a0 + w, b, MINT if right else '#2a3a34', 0.8 if right else 0.35, 0.002)
        f.rect(a0 + 0.05, b - 0.055, a0 + w * 0.8, b - 0.04, '#10201a' if right else '#c9d8d0', 0.0 if right else 0.5, 0.003)
        b -= 0.13
    f.rect(0.05, 0.02, 0.95, 0.08, '#1c2d27', 0.3, 0.002)


def matcher():
    """The briefing room: a conference table with a laptop, a phone on a stand and a speakerphone; the pairing
    whiteboard on the back wall; a credenza with the coffee machine; a binder shelf; the cork board of pinned cards."""
    global EXPO
    reset(); B._emats.clear()
    EXPO = float(os.environ.get('INT_EXPO_MATCHER', '7.2'))
    rnd = random.Random(33)
    wall, trim, edge, wains = '#2e3b37', '#1b2421', '#1f2724', '#242e2b'
    steel, steel2, dark, black = '#7b828b', '#4a5059', '#22262c', '#121418'
    TZ = 0.76                                                                    # table top
    mint_seat, grey_seat = '#86c4a0', '#2d3936'

    tile_floor('#2b3532', '#252f2c', 0.6, rnd)
    ex = shell(wall, trim, edge, -1.8, '#6aa985')
    ceiling()

    # ---- walls: dado, mint chair rail
    bx('dado', (X1 - X0, 0.02, 0.9), ((X0 + X1) / 2, Y1 - 0.01, 0.45), wains, bev=0.004)
    bx('rail', (X1 - X0, 0.028, 0.035), ((X0 + X1) / 2, Y1 - 0.014, 0.915), MINT, bev=0.005)
    for (ya, yb) in ((Y0, -2.3), (-1.3, Y1)):
        bx('dado', (0.02, yb - ya, 0.9), (X0 + 0.01, (ya + yb) / 2, 0.45), wains, bev=0.004)
        bx('rail', (0.028, yb - ya, 0.035), (X0 + 0.014, (ya + yb) / 2, 0.915), MINT, bev=0.005)
    bx('vent', (0.02, 0.6, 0.2), (X0 + 0.01, 1.9, 2.7), '#d4d8d4', bev=0.004)
    for k in range(5):
        bx('slat', (0.012, 0.56, 0.008), (X0 + 0.02, 1.9, 2.63 + k * 0.035), '#9aa09c', bev=0.001)
    bx('switch', (0.014, 0.075, 0.115), (X0 + 0.007, -2.62, 1.2), '#e4e4de', bev=0.003)
    bx('toggle', (0.012, 0.02, 0.035), (X0 + 0.02, -2.62, 1.2), '#cfcfc8', bev=0.002)
    bx('stat', (0.02, 0.1, 0.1), (X0 + 0.01, -0.75, 1.45), '#e4e4de', bev=0.006)
    glow(bx('statlcd', (0.004, 0.05, 0.03), (X0 + 0.022, -0.75, 1.46), MINT, bev=0), MINT, 0.7)
    cy('extinguisher', 0.07, 0.42, (X0 + 0.1, -0.2, 0.66), '#c8321f', verts=14, bev=0.012)
    cy('extneck', 0.03, 0.06, (X0 + 0.1, -0.2, 0.9), '#2a2d33', verts=10, bev=0.004)
    bx('extvalve', (0.1, 0.03, 0.03), (X0 + 0.1, -0.2, 0.94), '#2a2d33', bev=0.005)
    bx('extband', (0.02, 0.17, 0.04), (X0 + 0.03, -0.2, 0.7), steel2, bev=0.004)
    bx('extsign', (0.006, 0.18, 0.18), (X0 + 0.004, -0.2, 1.3), '#c8321f', bev=0.002)

    # ---- the wall clock and a framed bar chart
    cy('clockrim', 0.18, 0.04, (X0 + 0.02, 0.6, 2.4), '#16191e', rot=(0, math.pi / 2, 0), verts=24, bev=0.005)
    cy('clockface', 0.16, 0.008, (X0 + 0.043, 0.6, 2.4), '#e8e8e2', rot=(0, math.pi / 2, 0), verts=24, bev=0)
    bx('hourhand', (0.004, 0.015, 0.09), (X0 + 0.05, 0.6, 2.4 + 0.045), '#16191e', bev=0)
    bx('minhand', (0.004, 0.012, 0.13), (X0 + 0.05, 0.6 + 0.045, 2.4 - 0.02), '#16191e', (math.radians(-60), 0, 0), 0)
    for k in range(12):
        t = k / 12 * math.tau
        bx('tick', (0.004, 0.01, 0.02), (X0 + 0.05, 0.6 + 0.14 * math.sin(t), 2.4 + 0.14 * math.cos(t)), '#16191e', (-t, 0, 0), 0)
    bx('frame', (0.9, 0.03, 0.62), (-2.9, Y1 - 0.015, 1.75), '#d4d8d4', bev=0.006)
    ff = Face((-3.34, Y1 - 0.031, 1.47), (1, 0, 0), (0, 0, 1), 0.88, 0.56)
    ff.rect(0, 0, 1, 1, '#e8e6dd', 0.0, 0.0, 'print')
    for k, h in enumerate((0.3, 0.5, 0.42, 0.68, 0.58, 0.8)):
        ff.rect(0.08 + k * 0.15, 0.1, 0.08 + k * 0.15 + 0.1, 0.1 + h * 0.8, MINT if k % 2 == 0 else '#34504a', 0.0, 0.002)
    ff.line([(0.06, 0.08), (0.96, 0.08)], 0.006, '#2e3b37', 0.0, 0.002)

    # ---- the cork board on the left wall: index cards in two columns, joined in pairs by red string
    CY0, CZ0 = 0.75, 1.55
    bx('corkframe', (0.034, 1.3, 0.9), (X0 + 0.017, CY0, CZ0), '#6a5238', bev=0.008)
    bx('cork', (0.012, 1.24, 0.84), (X0 + 0.04, CY0, CZ0), '#b18a58', bev=0.003)
    pins = []
    for k in range(5):
        for side, yy, col in ((0, CY0 - 0.42, '#f0ead8'), (1, CY0 + 0.42, '#bfe3cd')):
            z = CZ0 + 0.31 - k * 0.15
            c = col if rnd.random() < 0.7 else '#f2d38a'
            bx('card', (0.004, 0.2, 0.12), (X0 + 0.048, yy + rnd.uniform(-0.02, 0.02), z), c, (rnd.uniform(-0.06, 0.06), 0, 0), 0.001)
            bx('cardline', (0.004, 0.12, 0.01), (X0 + 0.051, yy, z + 0.02), '#6b6f6a', bev=0)
            bx('cardline', (0.004, 0.09, 0.01), (X0 + 0.051, yy - 0.015, z - 0.01), '#6b6f6a', bev=0)
            pins.append((yy + (0.1 if side == 0 else -0.1), z + 0.04))
    for k in range(5):
        j = (k + (1 if k % 2 else 0)) % 5
        tube('string', [(X0 + 0.056, CY0 - 0.32, CZ0 + 0.35 - k * 0.15), (X0 + 0.06, CY0, CZ0 + 0.3 - (j + k) * 0.075), (X0 + 0.056, CY0 + 0.32, CZ0 + 0.35 - j * 0.15)], 0.0016, '#c2352d', res=2, round_=0)
    for (yy, z) in pins:
        ball('pin', 0.009, (X0 + 0.058, yy, z), '#c2352d', segs=6, rings=4)

    # ---- the whiteboard (Thing_board)
    with grp('Thing_board'):
        BC, BZc, BW, BH = 0.2, 1.72, 3.2, 1.3
        bx('bframe', (BW + 0.1, 0.045, BH + 0.1), (BC, Y1 - 0.0225, BZc), '#b9bdbf', bev=0.008)
        bx('bsurf', (BW, 0.012, BH), (BC, Y1 - 0.051, BZc), '#e9ece7', bev=0.002)
        bx('btray', (BW * 0.8, 0.075, 0.03), (BC, Y1 - 0.06, BZc - BH / 2 - 0.045), '#b9bdbf', bev=0.006)
        for k, c in enumerate((INK['k'], INK['b'], INK['g'], INK['r'])):
            cy('marker', 0.0085, 0.13, (BC - 0.5 + k * 0.16, Y1 - 0.065, BZc - BH / 2 - 0.02), c, rot=(0, math.pi / 2, math.radians(8 * k - 10)), verts=8, bev=0.002)
        bx('eraser', (0.12, 0.05, 0.04), (BC + 0.6, Y1 - 0.065, BZc - BH / 2 - 0.01), '#2e3b37', bev=0.008)
        bx('eraserpad', (0.12, 0.05, 0.012), (BC + 0.6, Y1 - 0.065, BZc - BH / 2 - 0.036), '#c9a15a', bev=0.002)
        for (mx, mz, mc) in ((BC - 1.56, BZc + 0.58, '#c2352d'), (BC + 1.55, BZc + 0.6, MINT), (BC + 0.02, BZc + 0.6, '#2457c5')):
            cy('magnet', 0.022, 0.012, (mx, Y1 - 0.062, mz), mc, rot=(math.pi / 2, 0, 0), verts=10, bev=0.002)
        pairing_board(Face((BC - BW / 2, Y1 - 0.057, BZc - BH / 2), (1, 0, 0), (0, 0, 1), BW, BH, 0.004), rnd)
        for (sx, sz, sc) in ((BC + 1.28, BZc + 0.5, '#f2d38a'), (BC + 1.35, BZc - 0.45, '#bfe3cd')):
            bx('sticky', (0.1, 0.004, 0.1), (sx, Y1 - 0.061, sz), sc, bev=0.0008)

    # ---- the conference table
    TXc, TYc, TW, TD = 0.2, 0.0, 3.0, 1.1
    bx('ttop', (TW, TD, 0.04), (TXc, TYc, TZ - 0.02), '#a58f6c', bev=0.012)
    bx('tedge', (TW + 0.01, TD + 0.01, 0.014), (TXc, TYc, TZ - 0.047), '#2b2f2c', bev=0.004)
    for sx in (-1, 1):
        bx('tleg', (0.05, 0.86, TZ - 0.06), (TXc + sx * (TW / 2 - 0.3), TYc, (TZ - 0.06) / 2), '#242a27', bev=0.006)
        bx('tfoot', (0.12, 0.98, 0.03), (TXc + sx * (TW / 2 - 0.3), TYc, 0.015), '#1a1f1d', bev=0.006)
    bx('trail', (TW - 0.6, 0.05, 0.1), (TXc, TYc + 0.2, TZ - 0.1), '#242a27', bev=0.006)
    bx('grommet', (0.16, 0.1, 0.006), (TXc - 0.55, TYc + 0.05, TZ + 0.003), '#16191e', bev=0.002)
    bx('grommetlid', (0.07, 0.07, 0.008), (TXc - 0.55, TYc + 0.05, TZ + 0.008), '#8d939b', bev=0.002)

    # ---- chairs
    for (x, y, a, s, j) in ((-0.9, -0.98, 0.0, mint_seat, None), (0.2, -1.12, math.radians(12), grey_seat, None),
                            (1.2, -0.92, math.radians(-8), mint_seat, None),
                            (-0.7, 1.0, math.pi + math.radians(6), grey_seat, '#46586a'), (0.5, 1.12, math.pi - math.radians(14), mint_seat, None),
                            (1.4, 0.92, math.pi, grey_seat, None), (2.35, 0.1, math.pi / 2 - math.radians(10), mint_seat, None)):
        chair(x, y, a, s, '#15191a', 0.5, j)

    # ---- the laptop (Thing_laptop)
    LX, LY, LA = 1.05, -0.2, math.radians(28)
    with grp('Thing_laptop'):
        Lp = lambda dx, dy, dz: Vector((LX, LY, TZ)) + rotz((dx, dy, dz), LA)
        bx('lbase', (0.38, 0.26, 0.016), Lp(0, 0, 0.008), '#b9bdbf', (0, 0, LA), 0.006)
        bx('lkeys', (0.33, 0.12, 0.004), Lp(0, 0.04, 0.018), '#1c2024', (0, 0, LA), 0.002)
        for r_ in range(4):
            bx('lkeyrow', (0.31, 0.006, 0.003), Lp(0, 0.0 + r_ * 0.028, 0.0215), '#3a4048', (0, 0, LA), 0.0005)
        bx('lpad', (0.11, 0.07, 0.003), Lp(0, -0.075, 0.0175), '#9da2a6', (0, 0, LA), 0.002)
        th_ = math.radians(18)
        hinge = Lp(0, 0.12, 0.016)
        v_ = rotz(Vector((0, math.sin(th_), math.cos(th_))), LA)
        n_ = rotz(Vector((0, -math.cos(th_), math.sin(th_))), LA)
        u_ = rotz(Vector((1, 0, 0)), LA)
        LH, LW = 0.25, 0.38
        ctr = hinge + v_ * (LH / 2)
        bx('lid', (LW, 0.012, LH), ctr, '#b9bdbf', (-th_, 0, LA), 0.005)
        bx('bezel', (LW - 0.02, 0.004, LH - 0.02), ctr + n_ * 0.007, '#0b0d0f', (-th_, 0, LA), 0.001)
        sw, sh = LW - 0.04, LH - 0.04
        laptop_screen(Face(ctr - u_ * (sw / 2) - v_ * (sh / 2) + n_ * 0.009, u_, v_, sw, sh), rnd)
        bx('lcharger', (0.06, 0.05, 0.03), Lp(-0.26, 0.22, 0.015), '#d8dcdc', (0, 0, LA), 0.006)
        tube('lcable', [Lp(-0.26, 0.2, 0.02), Lp(-0.2, 0.14, 0.012), Lp(-0.19, 0.08, 0.01)], 0.004, '#d8dcdc', res=2, round_=0)

    # ---- the phone (Thing_phone) on a stand with a weighted base
    PX, PY, PA = 1.55, 0.3, math.radians(24)
    with grp('Thing_phone'):
        Pp = lambda dx, dy, dz: Vector((PX, PY, TZ)) + rotz((dx, dy, dz), PA)
        cy('pbase', 0.11, 0.018, Pp(0, 0, 0.009), '#1c2024', verts=18, bev=0.004)
        rod('pstem', Pp(0, 0.03, 0.018), Pp(0, 0.05, 0.21), 0.012, '#8d939b', 8)
        ph_ = math.radians(16)
        PW, PH = 0.125, 0.255
        v2 = rotz(Vector((0, math.sin(ph_), math.cos(ph_))), PA)
        n2 = rotz(Vector((0, -math.cos(ph_), math.sin(ph_))), PA)
        u2 = rotz(Vector((1, 0, 0)), PA)
        pc = Pp(0, 0.05, 0.21) + v2 * (PH / 2 - 0.02) + n2 * 0.012
        bx('pcradle', (0.12, 0.03, 0.012), Pp(0, 0.02, 0.22) + n2 * 0.01, '#8d939b', (-ph_, 0, PA), 0.003)
        bx('pback', (PW + 0.01, 0.012, PH + 0.01), pc + n2 * 0.006, MINT, (-ph_, 0, PA), 0.012, 2)
        bx('pbody', (PW, 0.01, PH), pc + n2 * 0.015, '#0b0d0f', (-ph_, 0, PA), 0.011, 2)
        phone_screen(Face(pc + n2 * 0.021 - u2 * ((PW - 0.012) / 2) - v2 * ((PH - 0.02) / 2), u2, v2, PW - 0.012, PH - 0.02), rnd)
        tube('pcable', [Pp(0, 0.05, 0.02), Pp(0.05, 0.0, 0.01), Pp(0.14, -0.04, 0.006), Pp(0.2, 0.0, 0.006)], 0.004, '#e8e8e2', res=2, round_=0)

    # ---- on the table
    SP = (TXc - 0.15, TYc - 0.02)
    cy('spk', 0.12, 0.034, (SP[0], SP[1], TZ + 0.017), '#16191e', verts=24, bev=0.008)
    glow(cy('spkring', 0.1, 0.004, (SP[0], SP[1], TZ + 0.036), MINT, verts=24, bev=0), MINT, 0.8)
    cy('spkcap', 0.085, 0.006, (SP[0], SP[1], TZ + 0.038), '#16191e', verts=24, bev=0.002)
    for k in range(3):
        a = k / 3 * math.tau + 0.5
        bx('spkbtn', (0.02, 0.02, 0.007), (SP[0] + 0.045 * math.cos(a), SP[1] + 0.045 * math.sin(a), TZ + 0.043), '#4a5059', (0, 0, a), 0.003)
    tube('spkcable', [(SP[0] + 0.12, SP[1], TZ + 0.006), (SP[0] + 0.3, SP[1] + 0.1, TZ + 0.006), (TXc - 0.55, TYc + 0.05, TZ + 0.01)], 0.004, black, res=2, round_=0)
    for (bx_, by_, col) in ((-0.95, 0.15, '#7fb3d0'), (-0.7, -0.3, '#d8dcdc'), (0.95, 0.38, '#7fb3d0')):
        cy('bottle', 0.033, 0.2, (TXc + bx_, TYc + by_, TZ + 0.1), col, verts=12, bev=0.006)
        cy('bottlecap', 0.016, 0.03, (TXc + bx_, TYc + by_, TZ + 0.215), '#2a2d33', verts=8, bev=0.002)
    for (mx, my, mc) in ((-0.55, 0.3, '#e8e8e2'), (0.6, -0.25, MINT), (1.3, -0.4, '#e8e8e2')):
        mug(TXc + mx, TYc + my, TZ, mc)
    for (px_, py_, a_) in ((-0.7, -0.15, 0.1), (0.15, 0.3, -0.2), (-0.1, -0.38, 0.05)):
        papers(TXc + px_, TYc + py_, TZ, 5, rnd)
        bx('folder', (0.24, 0.31, 0.008), (TXc + px_, TYc + py_, TZ + 0.025), '#d8c08a', (0, 0, a_), 0.002)
        bx('foldertab', (0.07, 0.014, 0.008), (TXc + px_ + 0.06, TYc + py_ + 0.155, TZ + 0.025), MINT, (0, 0, a_), 0.002)
    for k in range(3):
        bx('notebook', (0.17, 0.23, 0.012), (TXc - 1.15, TYc - 0.2, TZ + 0.006 + k * 0.012), ('#2e3b37', MINT, '#2e3b37')[k], (0, 0, math.radians(14 - k * 6)), 0.003)
    rod('pen', (TXc - 1.08, TYc - 0.3, TZ + 0.045), (TXc - 0.95, TYc - 0.26, TZ + 0.045), 0.005, '#1b1f22', 6)
    rod('pen', (TXc + 0.2, TYc - 0.45, TZ + 0.005), (TXc + 0.3, TYc - 0.4, TZ + 0.005), 0.005, '#2457c5', 6)
    for (tx, ty, ta) in ((-0.9, -0.5, 0.0), (0.25, -0.5, 0.05), (1.2, -0.5, -0.05), (-0.7, 0.5, math.pi), (1.6, 0.5, math.pi + 0.1)):
        bx('tent', (0.12, 0.06, 0.07), (TXc + tx, TYc + ty, TZ + 0.035), '#e8e8e2', (0, 0, ta), 0.003)
        bx('tentstripe', (0.12, 0.062, 0.012), (TXc + tx, TYc + ty, TZ + 0.012), MINT, (0, 0, ta), 0.001)
    bx('remote', (0.05, 0.16, 0.02), (TXc + 1.0, TYc - 0.1, TZ + 0.01), '#16191e', (0, 0, math.radians(30)), 0.006)

    # ---- the credenza with the coffee machine, a water cooler, a bin
    CX0, CX1, CYb, CYf, CH = -3.85, -2.0, 3.0, 2.55, 0.78
    bx('cred', (CX1 - CX0, CYb - CYf, CH - 0.03), ((CX0 + CX1) / 2, (CYb + CYf) / 2, (CH - 0.03) / 2 + 0.06), '#2a3330', bev=0.006)
    bx('credtop', (CX1 - CX0 + 0.04, CYb - CYf + 0.04, 0.03), ((CX0 + CX1) / 2, (CYb + CYf) / 2 - 0.01, CH - 0.015), '#a58f6c', bev=0.006)
    bx('credbase', (CX1 - CX0 - 0.1, CYb - CYf - 0.06, 0.06), ((CX0 + CX1) / 2, (CYb + CYf) / 2, 0.03), '#16191e', bev=0.004)
    for k in range(3):
        xx = CX0 + (k + 0.5) * (CX1 - CX0) / 3
        bx('creddoor', ((CX1 - CX0) / 3 - 0.03, 0.012, CH - 0.2), (xx, CYf - 0.004, 0.42), '#34413d', bev=0.004)
        bx('credpull', (0.12, 0.012, 0.018), (xx, CYf - 0.016, 0.62), MINT, bev=0.003)
    bx('coffeemach', (0.24, 0.3, 0.36), (-3.55, 2.8, CH + 0.18), '#1f2326', bev=0.012)
    bx('cmtop', (0.26, 0.32, 0.03), (-3.55, 2.8, CH + 0.375), '#2a2d33', bev=0.008)
    bx('cmdrip', (0.2, 0.13, 0.018), (-3.55, 2.65, CH + 0.055), '#16191e', bev=0.003)
    cy('carafe', 0.07, 0.16, (-3.55, 2.66, CH + 0.145), '#1a1310', verts=14, bev=0.005, r2=0.06)
    cy('carafelid', 0.062, 0.02, (-3.55, 2.66, CH + 0.235), '#16191e', verts=14, bev=0.003)
    glow(bx('cmled', (0.02, 0.004, 0.012), (-3.55, 2.645, CH + 0.3), '#ff5a1f', bev=0), '#ff5a1f', 0.8)
    for k in range(4):
        cy('cup', 0.035, 0.08, (-3.1 + k * 0.1, 2.78, CH + 0.04), ('#e8e8e2', MINT, '#e8e8e2', '#2e3b37')[k], verts=10, bev=0.003)
    for k in range(7):
        cy('papercup', 0.035, 0.075, (-2.55, 2.8, CH + 0.04 + k * 0.012), '#f4f4ee', verts=10, bev=0.001, r2=0.028)
    bx('sugarbox', (0.14, 0.09, 0.1), (-2.3, 2.72, CH + 0.05), '#c9a15a', bev=0.004)
    bx('ctray', (0.34, 0.22, 0.012), (-3.1, 2.72, CH + 0.006), '#8d939b', bev=0.003)
    bx('cooler', (0.32, 0.32, 0.95), (-1.78, 2.78, 0.475), '#d8dcdc', bev=0.01)
    bx('coolertop', (0.32, 0.32, 0.03), (-1.78, 2.78, 0.965), '#bfc3c4', bev=0.008)
    cy('jug', 0.14, 0.4, (-1.78, 2.78, 1.18), '#6fb0d0', verts=16, bev=0.01, r2=0.12)
    cy('jugneck', 0.05, 0.05, (-1.78, 2.78, 1.4), '#6fb0d0', verts=10, bev=0.003)
    bx('coolertap', (0.04, 0.05, 0.04), (-1.86, 2.6, 0.85), '#2e6fd0', bev=0.004)
    bx('coolertap', (0.04, 0.05, 0.04), (-1.7, 2.6, 0.85), '#c2352d', bev=0.004)
    bx('coolerdrip', (0.2, 0.05, 0.012), (-1.78, 2.6, 0.77), '#8d939b', bev=0.003)
    cy('bin', 0.15, 0.45, (-1.3, 2.7, 0.225), '#242a27', verts=14, bev=0.006, r2=0.12)

    # ---- the binder shelf right of the board
    SXc, SYc, SW, SD, SHt = 3.2, 2.78, 1.3, 0.38, 1.95
    sx0, sx1 = SXc - SW / 2, SXc + SW / 2
    for s_ in (sx0, sx1):
        bx('sside', (0.025, SD, SHt), (s_, SYc, SHt / 2), '#3a4743', bev=0.004)
    bx('sback', (SW, 0.012, SHt), (SXc, Y1 - 0.006, SHt / 2), '#242e2b', bev=0.002)
    bx('splinth', (SW, SD - 0.04, 0.08), (SXc, SYc - 0.01, 0.04), '#16191e', bev=0.004)
    shelf_z = [0.1, 0.52, 0.94, 1.36, SHt - 0.012]
    for z in shelf_z:
        bx('shelf', (SW, SD, 0.025), (SXc, SYc, z), '#3a4743', bev=0.004)
    bcols = ['#2f4f6e', MINT, '#c9c3ae', '#d8c08a', '#4a5a4f', '#6a7f8f', '#e8e8e2', '#8a3a36', '#2e3b37']
    for row, z0 in enumerate(shelf_z[:-1]):
        x = sx0 + 0.04
        while x < sx1 - 0.08:
            if row == 3 and SXc - 0.1 < x < SXc + 0.3 and rnd.random() < 0.8:
                x += 0.05
                continue
            wb = rnd.uniform(0.035, 0.075); hb = rnd.uniform(0.28, 0.36)
            lean = math.radians(rnd.uniform(-5, 5)) if rnd.random() < 0.15 else 0.0
            bx('binder', (wb, 0.27, hb), (x + wb / 2, SYc - 0.01, z0 + 0.0125 + hb / 2), rnd.choice(bcols), (0, lean, 0), 0.004)
            bx('bspine', (wb * 0.6, 0.004, 0.06), (x + wb / 2, SYc - 0.147, z0 + 0.0125 + hb * 0.62), '#e8e8e2', bev=0)
            x += wb + 0.004
    bx('archivebox', (0.4, 0.3, 0.26), (SXc - 0.2, SYc, SHt + 0.13), '#b79b6b', (0, 0, math.radians(4)), 0.006)
    bx('archivelid', (0.42, 0.32, 0.03), (SXc - 0.2, SYc, SHt + 0.27), '#a58a5a', (0, 0, math.radians(4)), 0.005)
    bx('archivebox', (0.4, 0.3, 0.26), (SXc + 0.3, SYc, SHt + 0.13), '#b79b6b', (0, 0, math.radians(-5)), 0.006)

    # ---- a plant in the back-right corner
    PXp, PYp = 3.55, 1.75
    cy('pot', 0.17, 0.32, (PXp, PYp, 0.16), '#e8e8e2', verts=14, bev=0.01, r2=0.13)
    cy('soil', 0.15, 0.01, (PXp, PYp, 0.32), '#2a1810', verts=12, bev=0)
    for k in range(14):
        B._leaf((PXp, PYp, 0.32), rnd.uniform(0.4, 0.75), rnd.uniform(0.09, 0.14), k / 14 * math.tau + rnd.uniform(-0.2, 0.2), rnd.uniform(0.7, 1.2), ('#3f7a52', '#4f9262', '#2f6a44')[k % 3])

    # ---- light
    w = bpy.context.scene.world; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = lin('#34463f'); bg.inputs[1].default_value = 6
    for x in (-0.9, 0.5, 1.9):
        light('SPOT', 'down%d' % int(x * 10), (x, 0.0, H - 0.05), '#f6f3e8', 55, aim=(0, 0, -1), spot_size=math.radians(80), spot_blend=0.8, shadow_soft_size=0.1)
    light('AREA', 'board', (0.2, 1.9, H - 0.15), '#f2f6f0', 150, aim=(0, 1, -0.55), shape='RECTANGLE', size=3.6, size_y=0.5)
    light('AREA', 'cred', (-2.9, 2.3, H - 0.1), '#f6f0e0', 40, aim=(0, 0.4, -1), shape='RECTANGLE', size=1.8, size_y=0.4)
    light('POINT', 'spk', (SP[0], SP[1], TZ + 0.15), MINT, 4.0, shadow_soft_size=0.08)

    finish_room('matcher', (0.2, 0.3, 1.0), EXPO)


only = sys.argv[sys.argv.index('--') + 2:] if '--' in sys.argv else []
for fn in (matcher,):
    if not only or fn.__name__ in only:
        T_START = __import__('time').time()
        fn()
