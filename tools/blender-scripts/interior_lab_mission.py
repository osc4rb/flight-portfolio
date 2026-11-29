"""interior_lab_mission.py - the rooms behind two of the project doors: the RF lab and mission control.

Run (Blender 4.5 LTS portable, unpacked in tools/blender/):
    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/interior_lab_mission.py -- world/models [lab mission]

Writes world/models/interior-lab.glb and interior-mission.glb. Same method as room.glb (bake_models.py, whose helpers
are imported): primitives in code, Cycles light baked into a vertex colour (COLOR_0) and graded, one white material,
no normals and no UVs. Room.js draws them unlit (MeshBasicMaterial, vertex colours, no tone mapping).
Environment: INT_SAMPLES (bake samples, default 192), INT_PREVIEW=<dir> (renders the corner camera's view of the
baked colours to <dir>/interior-<id>.png and prints its luminance), INT_EXPO_LAB / INT_EXPO_MISSION (exposure).

Each room is about 8 x 6 m round the origin, the floor's top at 0. Blender: X right, Y back, Z up; the walls are the
back (+Y) and the left (-X), open toward the camera corner (+X, -Y = glTF +X, +Z), like the cabin room.
Nodes (glTF names):
  Thing_<key>  each usable object, one mesh (lab: monitor, rack, board; mission: console, wall, board)
  Exit         the door leaf of the way out, in the left wall; its origin is on the hinge, closed
  Focus        an empty at the orbit centre
  Static       everything else, one mesh
The node boxes in glTF axes are printed as INTERIOR lines.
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


# ------------------------------------------------------------------------------------------------ the RF lab (lab)
def adsb_map(f, rnd):
    """The ADS-B screen, after tar1090: a dark map, range rings round the receivers, altitude-coloured trails ending
    in aircraft, and the aircraft list down the right."""
    f.rect(0, 0, 1, 1, '#06111c', 0.09, 0.0, 'scrbg')
    f.rect(0, 0.93, 1, 1, '#0d2236', 0.16, 0.001)                              # the title bar
    f.rect(0.74, 0, 1, 0.93, '#0a1826', 0.12, 0.001)                           # the list panel
    for k in range(12):                                                         # list rows
        b = 0.86 - k * 0.07
        f.rect(0.76, b, 0.76 + rnd.uniform(0.08, 0.2), b + 0.025, '#7fa8c8', 0.4, 0.002)
        f.rect(0.93, b, 0.98, b + 0.025, ['#ffb000', '#5cff7a', '#3fd0ff', '#ff6a3d'][k % 4], 0.6, 0.002)
    for g in range(1, 8):                                                       # faint graticule
        f.line([(g / 8 * 0.74, 0.0), (g / 8 * 0.74, 0.93)], 0.003, '#123049', 0.16, 0.002)
    for g in range(1, 6):
        f.line([(0, g / 6 * 0.93), (0.74, g / 6 * 0.93)], 0.003, '#123049', 0.16, 0.002)
    # a coast and a river as dim lines
    f.line([(0.0, 0.18), (0.08, 0.22), (0.16, 0.2), (0.25, 0.27), (0.31, 0.25), (0.42, 0.33), (0.5, 0.31), (0.6, 0.4), (0.74, 0.43)], 0.004, '#2a5a6e', 0.3)
    f.line([(0.3, 0.93), (0.33, 0.8), (0.29, 0.66), (0.35, 0.52), (0.33, 0.4), (0.36, 0.3)], 0.003, '#1f4a66', 0.26)
    rx = [(0.3, 0.55), (0.52, 0.62), (0.44, 0.38)]                              # receivers and their range rings
    for a, b in rx:
        for r in (0.09, 0.18):
            f.ring(a, b, r, 0.0025, '#1f4f70', 0.3, 0.003, 40, f.w / f.h)
        f.tri(a, b, 0.012, '#e8f1ff', 1.0)
    alt = ['#ff7a00', '#ffd000', '#63ff3a', '#00e0d0', '#2f8cff', '#c050ff']
    for k in range(11):
        a, b = rnd.uniform(0.04, 0.7), rnd.uniform(0.06, 0.88)
        hd = rnd.uniform(0, math.tau); turn_ = rnd.uniform(-0.25, 0.25)
        pts = [(a, b)]
        for _ in range(rnd.randint(5, 11)):
            hd += turn_ * rnd.uniform(0.3, 1.0)
            a, b = a + math.cos(hd) * 0.035, b + math.sin(hd) * 0.05
            if not (0.01 < a < 0.73 and 0.01 < b < 0.92):
                break
            pts.append((a, b))
        if len(pts) < 3:
            continue
        c = alt[k % len(alt)]
        f.line(pts, 0.006, c, 1.0, 0.004)
        f.disc(pts[-1][0], pts[-1][1], 0.011, '#ffffff' if k == 3 else c, 1.3, 0.005, 10, f.w / f.h)
    # the flagged one: a spoofed position far from where the signal strength says it is, ringed in red
    f.ring(0.62, 0.78, 0.035, 0.004, '#ff2d55', 1.2, 0.005, 24, f.w / f.h)
    f.line([(0.62, 0.78), (0.5, 0.6)], 0.003, '#ff2d55', 0.8, 0.005)


def rss_plots(f, rnd):
    """The second screen: RSS against distance with the fitted path-loss curve, and the score histogram."""
    f.rect(0, 0, 1, 1, '#0a0d12', 0.08, 0.0, 'scrbg')
    f.rect(0, 0.93, 1, 1, '#181e28', 0.16, 0.001)
    for (a0, b0, a1, b1) in ((0.08, 0.52, 0.95, 0.88), (0.08, 0.08, 0.95, 0.42)):
        f.line([(a0, b1), (a0, b0), (a1, b0)], 0.004, '#8a96a6', 0.55, 0.003)
        for g in range(1, 5):
            y = b0 + (b1 - b0) * g / 5
            f.line([(a0, y), (a1, y)], 0.002, '#222c38', 0.2, 0.002)
    for _ in range(140):                                                        # scatter
        x = rnd.uniform(0.02, 1.0); y = 0.85 - 0.55 * math.log10(1 + 9 * x) + rnd.gauss(0, 0.06)
        f.disc(0.08 + 0.86 * x, 0.52 + 0.36 * max(0.02, min(0.98, y)), 0.005, '#2f8cff', 0.9, 0.004, 6, f.w / f.h)
    f.line([(0.08 + 0.86 * x / 40, 0.52 + 0.36 * (0.85 - 0.55 * math.log10(1 + 9 * x / 40))) for x in range(1, 41)], 0.005, '#ffb000', 1.1, 0.005)
    for k in range(18):                                                         # histogram: honest left, spoofed right
        h = math.exp(-((k - 4) / 2.6) ** 2) * 0.3 + (math.exp(-((k - 14) / 1.8) ** 2) * 0.16 if k > 9 else 0)
        f.rect(0.1 + k * 0.047, 0.08, 0.1 + k * 0.047 + 0.036, 0.08 + h + 0.004, '#00d0a0' if k < 10 else '#ff4d6d', 0.8, 0.003)
    f.line([(0.6, 0.08), (0.6, 0.42)], 0.003, '#e8e8e8', 0.7, 0.004)          # the 1% threshold


def spectrum(f, rnd, peak=0.52):
    """A spectrum analyser trace: a noise floor and the 1090 MHz peak, on a dark graticule."""
    f.rect(0, 0, 1, 1, '#050a0c', 0.08, 0.0, 'scrbg')
    for g in range(1, 10):
        f.line([(g / 10, 0.04), (g / 10, 0.96)], 0.0015, '#173027', 0.22, 0.002)
    for g in range(1, 8):
        f.line([(0.0, g / 8), (1.0, g / 8)], 0.0015, '#173027', 0.22, 0.002)
    pts = []
    for k in range(90):
        a = k / 89
        y = 0.18 + rnd.uniform(-0.03, 0.03) + 0.62 * math.exp(-((a - peak) / 0.018) ** 2) + 0.12 * math.exp(-((a - 0.24) / 0.03) ** 2)
        pts.append((a, min(0.95, y)))
    f.line(pts, 0.0035, '#ffe14a', 1.3, 0.003)
    f.tri(peak, 0.84, 0.03, '#3cff9a', 1.0)


def smith(f, ink='#b83a3a', paper='#e4dfd2'):
    """A Smith chart poster: the unit circle, constant-resistance circles and constant-reactance arcs."""
    f.rect(0, 0, 1, 1, paper, 0.0, 0.0)
    asp = f.w / f.h; ca, cb, R = 0.5, 0.45, 0.42                     # centre and radius, in b units
    f.ring(ca, cb, R, 0.003, ink, 0.0, 0.002, 48, asp)
    for r in (0.2, 0.5, 1.0, 2.0, 4.0):
        rc = R / (1 + r)
        f.ring(ca + (R - rc) / asp, cb, rc, 0.002, ink, 0.0, 0.002, 40, asp)
    for x in (0.3, 0.6, 1.0, 2.0, 4.0):
        rc = R / x
        for sg in (1, -1):
            pts = []
            for j in range(90):
                t = -math.pi / 2 - j / 89 * math.pi
                px, py = R + rc * math.cos(t), rc + rc * math.sin(t)
                if px * px + py * py > R * R * 1.002:
                    if len(pts) > 1:
                        break
                    continue
                pts.append((ca + px / asp, cb + sg * py))
            if len(pts) > 2:
                f.line(pts, 0.002, ink, 0.0, 0.002)
    f.line([(ca - R / asp, cb), (ca + R / asp, cb)], 0.002, ink, 0.0, 0.002)
    f.rect(0.05, 0.92, 0.6, 0.95, '#3a3e45', 0.0, 0.002)


def lab():
    """The RF lab: a workbench with the ADS-B screens, the receiver rack with its SDRs and spectrum analyser, a
    whiteboard of the satellite Doppler work, antennas everywhere, coax on hooks and in the tray, a cable spool."""
    global EXPO
    reset(); B._emats.clear()
    EXPO = float(os.environ.get('INT_EXPO_LAB', '8.5'))
    rnd = random.Random(11)
    wall, trim, edge = '#2b3038', '#16191e', '#1d2026'
    steel, steel2, dark, black = '#7b828b', '#4a5059', '#22262c', '#121418'
    mat, card, paper = '#2f4d6b', '#8a6a48', '#dcd8cf'
    coax = ['#1d1f24', '#2f6fd0', '#d8b22a', '#1d1f24', '#c8402e']

    tile_floor('#3a3e45', '#33373e', 0.6, rnd)
    ex = shell(wall, trim, edge, -1.8, '#3c5d70')
    ceiling()

    # ---- walls: a surface raceway with outlets at 1.1 m, a cable tray at the top of the back wall, conduit runs
    bx('raceway', (X1 - X0 - 0.1, 0.03, 0.06), (0.05, Y1 - 0.015, 1.12), '#c9ccd0', bev=0.006)
    for x in (-3.4, -2.4, -1.4, -0.4, 0.5, 2.4, 3.4):
        bx('outlet', (0.08, 0.012, 0.11), (x, Y1 - 0.035, 1.12), '#e4e4de', bev=0.003)
    bx('raceway', (0.03, 3.6, 0.06), (X0 + 0.015, 0.95, 1.12), '#c9ccd0', bev=0.006)
    TZ = 2.62
    bx('traybot', (X1 - X0 - 0.2, 0.3, 0.01), (0.1, Y1 - 0.2, TZ), steel2, bev=0)
    for yy in (Y1 - 0.35, Y1 - 0.05):
        bx('trayside', (X1 - X0 - 0.2, 0.01, 0.08), (0.1, yy, TZ + 0.04), steel2, bev=0)
    for x in [X0 + 0.4 + k * 0.9 for k in range(9)]:
        bx('trayrung', (0.03, 0.3, 0.012), (x, Y1 - 0.2, TZ + 0.006), steel2, bev=0)
        rod('hanger', (x, Y1 - 0.2, TZ), (x, Y1 - 0.2, H), 0.006, steel2, 6)
    for k, c in enumerate(coax + coax[:3]):                                     # cables lying in the tray
        yy = Y1 - 0.32 + k * 0.034
        tube('traycable', [(X0 + 0.25, yy, TZ + 0.02), (-1.0, yy + rnd.uniform(-0.01, 0.01), TZ + 0.02), (1.5, yy, TZ + 0.025), (X1 - 0.15, yy, TZ + 0.02)], 0.009, c)
    for k, c in enumerate(coax[:4]):                                            # dropping from the tray into the rack
        x = 1.18 + k * 0.05
        tube('drop', [(x, Y1 - 0.2, TZ + 0.02), (x + 0.02, Y1 - 0.32, TZ - 0.1), (x + 0.03, Y1 - 0.42, 2.2)], 0.008, c)
    rod('conduit', (X0 + 0.04, Y1 - 0.04, TZ + 0.05), (X0 + 0.04, Y1 - 0.04, 0.0), 0.02, '#9aa0a8', 8)

    # ---- the workbench along the back wall: steel frame, laminate top, ESD mat, a shelf above, a shelf below
    BX0, BX1, BY0, BY1, BZ = -2.3, 0.7, 2.18, 2.96, 0.9
    BXc, BYc = (BX0 + BX1) / 2, (BY0 + BY1) / 2
    bx('benchtop', (BX1 - BX0, BY1 - BY0, 0.04), (BXc, BYc, BZ - 0.02), '#5c6067', bev=0.006)
    bx('benchedge', (BX1 - BX0, 0.02, 0.05), (BXc, BY0 - 0.01, BZ - 0.025), '#2a2d33', bev=0.004)
    bx('esdmat', (BX1 - BX0 - 0.1, BY1 - BY0 - 0.12, 0.004), (BXc, BYc - 0.03, BZ + 0.002), mat, bev=0.001)
    for x in (BX0 + 0.04, BX1 - 0.04):
        for yy in (BY0 + 0.04, BY1 - 0.04):
            bx('benchleg', (0.04, 0.04, BZ - 0.04), (x, yy, (BZ - 0.04) / 2), steel2, bev=0.004)
        bx('benchrail', (0.03, BY1 - BY0 - 0.08, 0.04), (x, BYc, 0.14), steel2, bev=0.004)
    bx('lowshelf', (BX1 - BX0 - 0.08, BY1 - BY0 - 0.1, 0.02), (BXc, BYc, 0.26), '#4a4e55', bev=0.003)
    for x in (-0.57, BX1 - 0.04):
        rod('upright', (x, BY1 - 0.05, BZ), (x, BY1 - 0.05, 1.78), 0.018, steel2, 8)
    bx('topshelf', (1.25, 0.4, 0.025), (0.05, BY1 - 0.22, 1.42), '#4a4e55', bev=0.004)
    bx('powerstrip', (1.2, 0.05, 0.05), (0.05, BY0 + 0.38, 1.395), '#1c1f24', bev=0.006)
    for k in range(7):
        glow(bx('psled', (0.012, 0.004, 0.008), (-0.48 + k * 0.17, BY0 + 0.354, 1.4), '#ff5a1f', bev=0), '#ff5a1f', 0.9)

    # the two screens of the ADS-B work on a clamp arm (Thing_monitor), the keyboard, the mouse
    with grp('Thing_monitor'):
        mo = []
        MZ = 1.24
        o1, f1 = monitor(-1.78, 2.6, MZ, 0.72, 0.41, math.radians(9))
        o2, f2 = monitor(-1.02, 2.62, MZ, 0.72, 0.41, math.radians(-9))
        mo += o1 + o2
        mo += [rod('armpole', (-1.4, 2.88, BZ), (-1.4, 2.88, 1.32), 0.018, steel, 8),
               bx('clamp', (0.08, 0.1, 0.06), (-1.4, 2.88, BZ + 0.03), steel2, bev=0.008),
               rod('arm', (-1.4, 2.88, 1.28), (-1.74, 2.66, 1.24), 0.014, steel, 8),
               rod('arm', (-1.4, 2.88, 1.28), (-1.06, 2.68, 1.24), 0.014, steel, 8)]
        mo += keyboard(-1.38, 2.36, BZ + 0.004, math.radians(2))
        mo.append(bx('mousepad', (0.26, 0.22, 0.003), (-1.06, 2.36, BZ + 0.006), '#15171b', bev=0.001))
        join(mo, 'monitorbody')
        adsb_map(f1, rnd)
        rss_plots(f2, rnd)
    # the PC under the bench, its glowing power button
    bx('tower', (0.22, 0.48, 0.46), (-1.9, 2.62, 0.5), '#1a1c20', bev=0.012)
    glow(cy('pcbutton', 0.008, 0.004, (-1.82, 2.379, 0.69), '#2f8cff', rot=(math.pi / 2, 0, 0), verts=10, bev=0), '#2f8cff', 1.0)
    for k in range(5):
        bx('vent', (0.14, 0.004, 0.008), (-1.9, 2.379, 0.4 + k * 0.03), '#0c0d10', bev=0)
    tube('cable', [(-1.85, 2.86, 0.4), (-1.7, 2.92, 0.7), (-1.6, 2.92, BZ - 0.02), (-1.5, 2.9, BZ + 0.01)], 0.006, black)

    # the right half of the bench: oscilloscope and bench supply on the shelf, soldering station, SDR dongles, a
    # laptop running a waterfall, a multimeter, reels, a mug, papers, the magnifier lamp at the end
    so, sf = None, None
    scope = [bx('scope', (0.36, 0.17, 0.2), (-0.33, 2.76, 1.535), '#c9ccd0', bev=0.012),
             bx('scopebezel', (0.2, 0.006, 0.13), (-0.40, 2.672, 1.545), '#202328', bev=0.002)]
    sf = Face((-0.49, 2.667, 1.488), (1, 0, 0), (0, 0, 1), 0.18, 0.115)
    sf.rect(0, 0, 1, 1, '#04100a', 0.1, 0.0, 'scrbg')
    sf.line([(k / 40, 0.5 + 0.32 * math.sin(k / 40 * math.tau * 2.5)) for k in range(41)], 0.003, '#ffd84a', 1.2)
    sf.line([(k / 40, 0.3 + (0.15 if (k // 5) % 2 else -0.1)) for k in range(41)], 0.0025, '#3cc8ff', 1.0)
    for k in range(6):
        cy('knob', 0.011, 0.012, (-0.25 + (k % 3) * 0.04, 2.67, 1.505 + (k // 3) * 0.05), '#2a2d33', rot=(math.pi / 2, 0, 0), verts=10, bev=0)
    psu = [bx('psu', (0.3, 0.24, 0.13), (0.07, 2.8, 1.5), '#2a2d33', bev=0.01)]
    for k, c in enumerate(('#ff4a2a', '#3cff7a')):
        glow(bx('psdigit', (0.07, 0.004, 0.025), (0.01 + k * 0.11, 2.678, 1.53), c, bev=0), c, 1.0)
    for k, c in enumerate(('#c8402e', '#1d1f24', '#c8402e')):
        cy('post', 0.008, 0.02, (0.01 + k * 0.06, 2.675, 1.47), c, rot=(math.pi / 2, 0, 0), verts=8, bev=0)
    tube('lead', [(0.01, 2.67, 1.47), (0.02, 2.6, 1.3), (0.05, 2.45, BZ + 0.01), (0.2, 2.4, BZ + 0.01)], 0.004, '#c8402e')
    tube('lead', [(0.07, 2.67, 1.47), (0.08, 2.58, 1.28), (0.12, 2.42, BZ + 0.01), (0.24, 2.36, BZ + 0.01)], 0.004, black)
    fa = Face((-0.5, Y1 - 0.012, 1.86), (1, 0, 0), (0, 0, 1), 1.1, 0.62, 0.001)
    fa.rect(0, 0, 1, 1, '#ece9e0', 0.0, 0.0)
    band_cols = ['#e0563a', '#f0b43a', '#5aa0d8', '#7cc26a', '#c77ac4', '#f28c4a', '#4f7fc8', '#d8d050', '#5cc0b8', '#e87a90']
    for r_ in range(9):                                                         # the frequency allocation chart: rows of bands
        a_ = 0.03; b0_ = 0.84 - r_ * 0.09
        while a_ < 0.96:
            L_ = min(0.97 - a_, rnd.uniform(0.012, 0.07))
            fa.rect(a_, b0_, a_ + L_, b0_ + 0.07, rnd.choice(band_cols), 0.0, 0.002)
            a_ += L_
    fa.rect(0.03, 0.93, 0.6, 0.97, '#3a3e45', 0.0, 0.002)
    bx('siggen', (0.34, 0.26, 0.1), (0.46, 2.78, 1.485), '#bfc3c8', bev=0.01)
    glow(bx('sgscreen', (0.1, 0.004, 0.04), (0.37, 2.648, 1.495), '#3cc8ff', bev=0), '#3cc8ff', 0.9)
    bx('station', (0.16, 0.14, 0.09), (-0.38, 2.6, BZ + 0.045), '#2a2d33', bev=0.01)
    glow(bx('stdigit', (0.06, 0.004, 0.022), (-0.38, 2.528, BZ + 0.06), '#ff4a2a', bev=0), '#ff4a2a', 1.0)
    cy('ironholder', 0.03, 0.12, (-0.2, 2.62, BZ + 0.06), '#5d636b', rot=(math.radians(30), 0, 0), verts=12, r2=0.015)
    rod('iron', (-0.2, 2.56, BZ + 0.1), (-0.2, 2.68, BZ + 0.2), 0.009, '#1c1f24', 8)
    tube('ironcord', [(-0.2, 2.68, BZ + 0.2), (-0.26, 2.72, BZ + 0.06), (-0.34, 2.66, BZ + 0.05)], 0.004, black)
    # the SDRs on the mat, their antennas, a pigtail, a board under test
    for k, (x, y, a) in enumerate(((-0.62, 2.42, 12), (-0.52, 2.35, -6))):
        bx('dongle', (0.03, 0.09, 0.014), (x, y, BZ + 0.011), '#1c1f24', (0, 0, math.radians(a)), 0.004)
        rod('whip', (x + 0.01, y + 0.05, BZ + 0.02), (x + 0.03, y + 0.07, BZ + 0.2), 0.004, black, 6)
    bx('hackrf', (0.12, 0.16, 0.025), (-0.12, 2.38, BZ + 0.016), '#d8dadf', (0, 0, math.radians(-8)), 0.006)
    rod('sma', (-0.1, 2.46, BZ + 0.018), (-0.09, 2.5, BZ + 0.018), 0.005, '#c9a64a', 6)
    tube('pigtail', [(-0.09, 2.5, BZ + 0.018), (-0.0, 2.55, BZ + 0.01), (0.08, 2.5, BZ + 0.01), (0.15, 2.55, BZ + 0.02)], 0.003, coax[1])
    bx('pcb', (0.12, 0.08, 0.004), (0.18, 2.56, BZ + 0.012), '#1f6b3a', (0, 0, math.radians(14)), 0.001)
    for k in range(6):
        bx('chip', (0.012, 0.012, 0.004), (0.15 + (k % 3) * 0.025, 2.54 + (k // 3) * 0.03, BZ + 0.016), black, bev=0)
    # the laptop with a waterfall
    lap = [bx('lapbase', (0.33, 0.23, 0.014), (0.3, 2.42, BZ + 0.009), '#3a3e45', (0, 0, math.radians(-14)), 0.004)]
    hinge = Vector((0.3, 2.42, BZ)) + rotz((0, 0.115, 0), math.radians(-14))
    lu = rotz((1, 0, 0), math.radians(-14)); lv = rotz((0, math.sin(math.radians(12)), math.cos(math.radians(12))), math.radians(-14))
    ln_ = lu.cross(lv)
    lap.append(bx('laplid', (0.33, 0.01, 0.22), tuple(hinge + lv * 0.11), '#3a3e45', (math.radians(-12), 0, math.radians(-14)), 0.004))
    lf = Face(hinge - lu * 0.15 + lv * 0.015 + ln_ * 0.0055, lu, lv, 0.3, 0.19)
    lf.rect(0, 0, 1, 1, '#06081a', 0.1, 0.0, 'scrbg')
    for r in range(14):                                                         # a waterfall: rows of hot spots
        b = r / 14
        for c in range(16):
            v = rnd.random() ** 3
            col = '#1a2a8a' if v < 0.3 else ('#2fb0ff' if v < 0.7 else '#ffe14a')
            if c in (7, 8) and r % 3 != 0:
                col = '#ffe14a'
            if v > 0.15 or c in (7, 8):
                lf.rect(c / 16, b, c / 16 + 1 / 16, b + 1 / 14, col, 0.3 if col == '#1a2a8a' else 0.8, 0.002)
    # meter, reels, mug, papers, tools on the mat
    bx('meter', (0.09, 0.17, 0.05), (0.46, 2.72, BZ + 0.028), '#e0b020', (0, 0, math.radians(20)), 0.012)
    bx('meterface', (0.06, 0.05, 0.004), (0.475, 2.69, BZ + 0.055), '#9fb090', (0, 0, math.radians(20)), 0)
    for k, c in enumerate(('#d8b22a', '#c8402e')):
        cy('reel', 0.06, 0.03, (-0.86 + k * 0.03, 2.86, BZ + 0.075 + k * 0.0), c, rot=(math.pi / 2, 0, math.radians(10)), verts=16)
    mug(-2.12, 2.35, BZ + 0.004, '#c8402e')
    papers(-0.72, 2.28, BZ + 0.004, 4, rnd, paper)
    bx('notebook', (0.16, 0.22, 0.014), (-2.05, 2.6, BZ + 0.011), '#2a3b55', (0, 0, math.radians(-8)), 0.003)
    rod('pen', (-2.1, 2.52, BZ + 0.02), (-1.98, 2.56, BZ + 0.02), 0.004, '#2f6fd0', 6)
    for k in range(3):
        rod('screwdriver', (0.0 + k * 0.03, 2.3, BZ + 0.012), (0.06 + k * 0.03, 2.18 + 0.02, BZ + 0.012), 0.006, ['#c8402e', '#e0b020', '#2f6fd0'][k], 6)
    # the magnifier lamp: base, arm, round head with a ring of light (the warm pool on the bench)
    LB = Vector((0.62, 2.28, BZ))
    el, hd = Vector((0.67, 2.34, 1.5)), Vector((0.4, 2.36, 1.3))
    cy('lampbase', 0.07, 0.03, (LB.x, LB.y, BZ + 0.015), black, verts=16)
    rod('lamparm', LB + Vector((0, 0, 0.03)), el, 0.012, '#d8dadf', 8)
    rod('lamparm', el, hd, 0.012, '#d8dadf', 8)
    ball('joint', 0.02, el, black)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.1, minor_radius=0.022, major_segments=28, minor_segments=8, location=tuple(hd), rotation=(math.radians(12), math.radians(-10), 0))
    B.finish(bpy.context.active_object, '#d8dadf', 'lamphead', smooth=1.2)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.1, minor_radius=0.008, major_segments=28, minor_segments=6, location=tuple(hd - Vector((0, 0, 0.02))), rotation=(math.radians(12), math.radians(-10), 0))
    glow(B.finish(bpy.context.active_object, '#ffd9a8', 'lampring', smooth=1.2), '#ffd9a8', 1.3)
    cy('lens', 0.085, 0.004, tuple(hd), '#9fb7c8', rot=(math.radians(12), math.radians(-10), 0), verts=24, bev=0)
    # under the bench: a bin of parts, a box, a coax spool
    bx('bin', (0.4, 0.3, 0.16), (-0.6, 2.55, 0.35), '#2f6fd0', bev=0.01)
    bx('box', (0.5, 0.4, 0.3), (0.2, 2.6, 0.15), card, (0, 0, math.radians(4)), 0.008)
    bx('box', (0.36, 0.3, 0.22), (0.15, 2.58, 0.41), '#9a7a54', (0, 0, math.radians(-6)), 0.008)
    cy('spool', 0.16, 0.12, (-1.0, 2.55, 0.16), '#6b5038', rot=(math.pi / 2, 0, 0), verts=24)
    cy('wound', 0.11, 0.1, (-1.0, 2.55, 0.16), coax[1], rot=(math.pi / 2, 0, 0), verts=24, bev=0)
    # the pegboard over the bench's left half with tools and coax jumpers on hooks
    PX0, PX1, PZ0, PZ1 = -2.3, -0.75, 1.55, 2.4
    bx('pegboard', (PX1 - PX0, 0.012, PZ1 - PZ0), ((PX0 + PX1) / 2, Y1 - 0.008, (PZ0 + PZ1) / 2), '#8a7454', bev=0.002)
    for k in range(10):
        x = PX0 + 0.12 + k * 0.145
        rod('hook', (x, Y1 - 0.015, 2.28), (x, Y1 - 0.07, 2.29), 0.003, steel, 5)
        if k % 2 == 0:
            coil(x, Y1 - 0.05, 2.29, rnd.uniform(0.11, 0.16), ['#1d1f24', '#22406a', '#1d1f24', '#1d1f24', '#d0a030'][k // 2], 'y', 5, 0.005, rnd)
        else:
            rod('tool', (x, Y1 - 0.03, 2.27), (x + rnd.uniform(-0.02, 0.02), Y1 - 0.03, 2.27 - rnd.uniform(0.15, 0.25)), 0.008, ['#c8402e', '#e0b020', '#2f6fd0', '#1c1f24'][k % 4], 6)
    for k in range(6):
        bx('tag', (0.06, 0.004, 0.08), (PX0 + 0.15 + k * 0.25, Y1 - 0.016, 1.7), paper, (0, math.radians(rnd.uniform(-6, 6)), 0), 0)

    # ---- the receiver rack (Thing_rack): an open 19-inch frame against the back wall
    RX, RW, RD, RH = 1.4, 0.6, 0.8, 2.05
    with grp('Thing_rack'):
        rk = []
        for x in (RX - RW / 2, RX + RW / 2):
            for yy in (Y1 - 0.05, Y1 - 0.05 - RD):
                rk.append(bx('post', (0.04, 0.04, RH), (x, yy, RH / 2), black, bev=0.004))
            rk.append(bx('rail', (0.02, RD, 0.04), (x, Y1 - 0.05 - RD / 2, RH - 0.02), black, bev=0.003))
            rk.append(bx('rail', (0.02, RD, 0.04), (x, Y1 - 0.05 - RD / 2, 0.06), black, bev=0.003))
        rk.append(bx('racktop', (RW + 0.04, RD + 0.04, 0.03), (RX, Y1 - 0.05 - RD / 2, RH + 0.015), black, bev=0.004))
        FY = Y1 - 0.05 - RD - 0.01                                              # the units' front face
        IW = RW - 0.06

        def unit(z0, u, c, depth=0.5, name='unit'):
            hh = u * 0.0445 - 0.003
            rk.append(bx(name, (IW, depth, hh), (RX, FY + depth / 2, z0 + hh / 2), c, bev=0.004))
            for s_ in (-1, 1):
                rk.append(bx('ear', (0.025, 0.006, hh), (RX + s_ * (RW / 2 - 0.005), FY - 0.002, z0 + hh / 2), c, bev=0.001))
            return z0 + hh / 2

        z = 0.1
        zc = unit(z, 3, '#1f2226', 0.6, 'ups'); z += 3 * 0.0445
        for k in range(4):
            glow(bx('upsled', (0.012, 0.004, 0.012), (RX + 0.18 + k * 0.025, FY - 0.004, zc + 0.03), '#3cff7a' if k < 3 else '#ffb000', bev=0), '#3cff7a' if k < 3 else '#ffb000', 1.2)
        zc = unit(z, 2, '#2c3036', 0.6, 'server'); z += 2 * 0.0445
        for k in range(8):
            rk.append(bx('bay', (0.055, 0.004, 0.06), (RX - 0.22 + k * 0.062, FY - 0.003, zc), '#3a3e45', bev=0.001))
            glow(bx('bayled', (0.006, 0.004, 0.006), (RX - 0.2 + k * 0.062, FY - 0.006, zc - 0.022), '#3cff7a', bev=0), '#3cff7a', 1.2)
        z += 0.03
        # the SDR shelf: four receivers in a row with their antennas up, one with a GPS puck
        rk.append(bx('sdrshelf', (IW, 0.55, 0.012), (RX, FY + 0.275, z), steel2, bev=0.002))
        for k in range(4):
            sx = RX - 0.2 + k * 0.135
            rk.append(bx('sdr', (0.11, 0.17, 0.05), (sx, FY + 0.12, z + 0.031), '#c9ccd0' if k % 2 == 0 else '#2f3a4a', bev=0.006))
            glow(bx('sdrled', (0.008, 0.004, 0.006), (sx - 0.03, FY + 0.033, z + 0.04), '#3cff7a', bev=0), '#3cff7a', 1.3)
            glow(bx('sdrled', (0.008, 0.004, 0.006), (sx - 0.015, FY + 0.033, z + 0.04), '#2f8cff', bev=0), '#2f8cff', 1.3)
            for j in (-1, 1):
                rk.append(rod('sma', (sx + j * 0.03, FY + 0.035, z + 0.03), (sx + j * 0.03, FY + 0.01, z + 0.03), 0.005, '#c9a64a', 6))
            rk.append(tube('jumper', [(sx + 0.03, FY + 0.01, z + 0.03), (sx + 0.04, FY - 0.04, z - 0.02), (sx + 0.02, FY - 0.05, z - 0.12)], 0.0045, coax[(k + 1) % len(coax)]))
            rk.append(rod('whip', (sx - 0.03, FY + 0.2, z + 0.06), (sx - 0.03 + (k - 1.5) * 0.02, FY + 0.22, z + 0.28), 0.005, black, 6))
        z += 0.3
        zc = unit(z, 1, '#1c1f24', 0.3, 'patch'); z += 0.0445
        for k in range(12):                                                     # the patch panel's bulkheads and jumpers
            px = RX - 0.24 + k * 0.044
            rk.append(cy('bulk', 0.007, 0.012, (px, FY - 0.004, zc), '#c9a64a', rot=(math.pi / 2, 0, 0), verts=8, bev=0))
            if k % 3 != 2:
                drop = rnd.uniform(0.08, 0.2)
                rk.append(tube('jumper', [(px, FY - 0.01, zc), (px + 0.01, FY - 0.06, zc - drop * 0.5), (px + rnd.uniform(-0.05, 0.05), FY - 0.05, zc - drop)], 0.004, coax[k % len(coax)]))
        z += 0.01
        zc = unit(z, 1, '#2c3036', 0.4, 'gpsdo'); z += 0.0445
        glow(bx('lock', (0.01, 0.004, 0.01), (RX - 0.2, FY - 0.004, zc), '#3cff7a', bev=0), '#3cff7a', 1.3)
        glow(bx('gpsdisp', (0.1, 0.004, 0.022), (RX + 0.05, FY - 0.004, zc), '#3cc8ff', bev=0), '#3cc8ff', 0.8)
        z += 0.03
        # the spectrum analyser at eye level
        zc = unit(z, 5, '#c4c7cb', 0.5, 'analyser'); z += 5 * 0.0445
        rk.append(bx('sabezel', (0.27, 0.006, 0.17), (RX - 0.09, FY - 0.004, zc + 0.005), '#202328', bev=0.002))
        sa = Face((RX - 0.215, FY - 0.0075, zc - 0.068), (1, 0, 0), (0, 0, 1), 0.25, 0.146)
        for k in range(8):
            rk.append(bx('sakey', (0.022, 0.006, 0.016), (RX + 0.1 + (k % 2) * 0.03, FY - 0.004, zc + 0.07 - (k // 2) * 0.03), '#3a3e45', bev=0.001))
        rk.append(cy('saknob', 0.025, 0.014, (RX + 0.21, FY - 0.008, zc - 0.04), '#3a3e45', rot=(math.pi / 2, 0, 0), verts=16))
        rk.append(cy('saport', 0.009, 0.015, (RX + 0.21, FY - 0.008, zc - 0.085), '#c9a64a', rot=(math.pi / 2, 0, 0), verts=10, bev=0))
        rk.append(tube('sacable', [(RX + 0.21, FY - 0.015, zc - 0.085), (RX + 0.25, FY - 0.08, zc - 0.2), (RX + 0.27, FY - 0.04, zc - 0.5)], 0.005, coax[1]))
        z += 0.04
        zc = unit(z, 1, '#1c1f24', 0.35, 'switch'); z += 0.0445
        for k in range(16):
            glow(bx('swled', (0.006, 0.004, 0.006), (RX - 0.24 + k * 0.03, FY - 0.004, zc + 0.008), '#3cff7a' if rnd.random() < 0.7 else '#ffb000', bev=0), '#3cff7a', 1.2)
            rk.append(bx('port', (0.02, 0.004, 0.014), (RX - 0.24 + k * 0.03, FY - 0.003, zc - 0.008), '#0c0d10', bev=0))
        for k in range(6):
            px_ = RX - 0.24 + k * 0.06
            rk.append(tube('ethernet', [(px_, FY - 0.01, zc - 0.008), (px_ + 0.01, FY - 0.06, zc + 0.03), (RX + 0.2 + k * 0.012, FY - 0.05, zc + 0.2), (RX + 0.25 + k * 0.01, FY + 0.1, RH + 0.03), (RX + 0.25 + k * 0.01, Y1 - 0.2, RH + 0.05)], 0.003, '#3d7bd9' if k % 2 else '#d8d0b4'))
        z += 0.08
        zc = unit(z, 2, '#2c3036', 0.5, 'recorder')
        glow(bx('recdisp', (0.16, 0.004, 0.03), (RX - 0.1, FY - 0.004, zc + 0.01), '#3cff7a', bev=0), '#3cff7a', 0.7)
        # on top: a GPS puck, a spare SDR box, a coil of cable
        rk.append(cy('gpspuck', 0.04, 0.02, (RX - 0.15, Y1 - 0.4, RH + 0.04), '#1c1f24', verts=16, bev=0.006))
        rk.append(bx('sdrbox', (0.2, 0.3, 0.1), (RX + 0.12, Y1 - 0.5, RH + 0.08), '#e8e4da', (0, 0, math.radians(-8)), 0.006))
        rk.append(cy('topcoil', 0.13, 0.03, (RX - 0.05, Y1 - 0.75, RH + 0.05), coax[2], verts=20, bev=0.01))
        # the cable loom down the rack's right side
        for k, c in enumerate(coax):
            rk.append(tube('loom', [(RX + RW / 2 + 0.03, FY + 0.05 + k * 0.015, RH), (RX + RW / 2 + 0.035, FY + 0.05 + k * 0.015, 1.0), (RX + RW / 2 + 0.03, FY + 0.06 + k * 0.015, 0.15)], 0.006, c))
        join(rk, 'rackbody')
        spectrum(sa, rnd)
    # a floor cable from the rack to the bench, taped down
    tube('floorcable', [(RX - 0.2, FY + 0.2, 0.01), (0.8, 1.9, 0.008), (0.2, 1.95, 0.008), (-0.2, 2.2, 0.01)], 0.008, black)
    bx('tape', (0.06, 0.2, 0.002), (0.55, 1.92, 0.012), '#e0b020', (0, 0, math.radians(80)), 0)

    # ---- the whiteboard on the right of the back wall (Thing_board): Doppler curves, a block diagram, notes
    WX0, WX1, WZ0, WZ1 = 2.05, 3.75, 1.26, 2.38
    with grp('Thing_board'):
        wb = [bx('wbface', (WX1 - WX0, 0.02, WZ1 - WZ0), ((WX0 + WX1) / 2, Y1 - 0.012, (WZ0 + WZ1) / 2), '#dfe2e6', bev=0.002),
              bx('wbframe', (WX1 - WX0 + 0.04, 0.03, 0.025), ((WX0 + WX1) / 2, Y1 - 0.015, WZ1 + 0.012), '#b7bcc2', bev=0.004),
              bx('wbframe', (WX1 - WX0 + 0.04, 0.03, 0.025), ((WX0 + WX1) / 2, Y1 - 0.015, WZ0 - 0.012), '#b7bcc2', bev=0.004),
              bx('wbframe', (0.025, 0.03, WZ1 - WZ0), (WX0 - 0.012, Y1 - 0.015, (WZ0 + WZ1) / 2), '#b7bcc2', bev=0.004),
              bx('wbframe', (0.025, 0.03, WZ1 - WZ0), (WX1 + 0.012, Y1 - 0.015, (WZ0 + WZ1) / 2), '#b7bcc2', bev=0.004),
              bx('wbtray', (0.6, 0.07, 0.02), ((WX0 + WX1) / 2, Y1 - 0.05, WZ0 - 0.03), '#b7bcc2', bev=0.004)]
        for k, c in enumerate(('#1c1f24', '#2f6fd0', '#c8402e')):
            wb.append(rod('marker', ((WX0 + WX1) / 2 - 0.2 + k * 0.08, Y1 - 0.05, WZ0 - 0.012), ((WX0 + WX1) / 2 - 0.08 + k * 0.08, Y1 - 0.055, WZ0 - 0.012), 0.009, c, 8))
        wb.append(bx('eraser', (0.12, 0.05, 0.035), ((WX0 + WX1) / 2 + 0.2, Y1 - 0.05, WZ0 - 0.005), '#3a3e45', bev=0.006))
        join(wb, 'boardbody')
        f = Face((WX0, Y1 - 0.023, WZ0), (1, 0, 0), (0, 0, 1), WX1 - WX0, WZ1 - WZ0, 0.001)
        ink, blue, red = '#22252b', '#2457b8', '#b8322a'
        # the Doppler S-curve of a satellite pass: frequency offset against time, with axes and two more passes
        f.line([(0.06, 0.92), (0.06, 0.42), (0.52, 0.42)], 0.005, ink)
        f.line([(0.06, 0.67), (0.52, 0.67)], 0.002, '#8a9098')
        for k, (sh, amp, c) in enumerate(((0.0, 0.22, blue), (0.07, 0.15, blue), (-0.06, 0.1, red))):
            f.line([(0.08 + 0.42 * t / 30, 0.67 + amp * -math.atan(10 * (t / 30 - 0.5 - sh)) / (math.pi / 2)) for t in range(31)], 0.005, c)
        for k in range(5):
            f.line([(0.1 + k * 0.09, 0.405), (0.1 + k * 0.09, 0.435)], 0.003, ink)
        # the receive chain: antenna, LNA, SDR, computer, IMU joining in
        boxes = [(0.6, 0.78), (0.72, 0.78), (0.84, 0.78), (0.84, 0.56)]
        for a, b in boxes:
            f.line([(a - 0.045, b - 0.06), (a + 0.045, b - 0.06), (a + 0.045, b + 0.06), (a - 0.045, b + 0.06), (a - 0.045, b - 0.06)], 0.004, ink)
        f.line([(0.645, 0.78), (0.675, 0.78)], 0.004, ink); f.line([(0.765, 0.78), (0.795, 0.78)], 0.004, ink)
        f.line([(0.84, 0.72), (0.84, 0.62)], 0.004, ink)
        f.line([(0.6, 0.84), (0.6, 0.95)], 0.004, red); f.line([(0.57, 0.95), (0.6, 0.9), (0.63, 0.95)], 0.004, red)
        f.line([(0.62, 0.56), (0.795, 0.56)], 0.004, blue)
        f.line([(0.58, 0.53), (0.66, 0.59)], 0.003, blue)
        # handwritten lines (squiggles) and a printed plot held by magnets
        for r in range(5):
            y = 0.3 - r * 0.055
            x0 = 0.06 + (0.04 if r % 2 else 0)
            while x0 < 0.5:                                                      # cursive words
                n_ = rnd.randint(8, 22); pts_ = []
                for k in range(n_):
                    t = k * 0.55
                    pts_.append((x0 + 0.0042 * t + 0.0035 * math.cos(t * 2.1), y + 0.016 * math.sin(t * 2.1) * rnd.uniform(0.6, 1.2) + (0.012 if rnd.random() < 0.08 else 0)))
                f.line(pts_, 0.0025, ink if r < 3 else blue)
                x0 = pts_[-1][0] + rnd.uniform(0.015, 0.03)
        f.rect(0.62, 0.08, 0.86, 0.42, paper, 0.0, 0.002)
        f.line([(0.64 + 0.2 * k / 20, 0.12 + 0.25 * (0.5 + 0.45 * math.sin(k / 20 * 5 + 1) * math.exp(-k / 25))) for k in range(21)], 0.003, blue, 0.0, 0.004)
        for a in (0.64, 0.84):
            f.disc(a, 0.41, 0.012, '#c8402e', 0.0, 0.006, 10, f.w / f.h)
        f.line([(0.9, 0.3), (0.95, 0.36), (0.92, 0.2)], 0.004, red)

    # ---- a rolling cart under the board with a VNA and a log-periodic antenna lying on it
    CX, CY = 2.95, 2.55
    for zz in (0.18, 0.72):
        bx('cartshelf', (1.0, 0.55, 0.025), (CX, CY, zz), '#4a4e55', bev=0.004)
    for dx in (-0.47, 0.47):
        for dy in (-0.25, 0.25):
            rod('cartpost', (CX + dx, CY + dy, 0.07), (CX + dx, CY + dy, 0.74), 0.012, steel2, 6)
            ball('wheel', 0.035, (CX + dx, CY + dy, 0.035), black, segs=8, rings=5)
    bx('vna', (0.4, 0.32, 0.16), (CX - 0.22, CY, 0.815), '#c9ccd0', bev=0.01)
    vf = Face((CX - 0.38, CY - 0.162, 0.77), (1, 0, 0), (0, 0, 1), 0.15, 0.1)
    vf.rect(0, 0, 1, 1, '#050a10', 0.1, 0.0, 'scrbg')
    vf.line([(k / 30, 0.75 - 0.6 * math.exp(-((k / 30 - 0.45) / 0.08) ** 2)) for k in range(31)], 0.003, '#3cff9a', 1.1)
    for k in range(4):
        cy('vport', 0.01, 0.015, (CX - 0.15 + k * 0.05, CY - 0.165, 0.79), '#c9a64a', rot=(math.pi / 2, 0, 0), verts=8, bev=0)
    rod('lpboom', (CX + 0.05, CY - 0.15, 0.76), (CX + 0.45, CY + 0.15, 0.76), 0.012, steel)
    for k in range(9):
        t = k / 8; L = 0.28 - 0.2 * t
        p = Vector((CX + 0.05, CY - 0.15, 0.765)).lerp(Vector((CX + 0.45, CY + 0.15, 0.765)), t)
        rod('lpel', p + Vector((-0.6, 0.8, 0)) * L, p - Vector((-0.6, 0.8, 0)) * L, 0.004, steel, 6)
    for k in range(3):                                                          # boxes on the lower shelf
        bx('box', (0.28, 0.4, 0.18), (CX - 0.3 + k * 0.32, CY, 0.285), [card, '#9a7a54', '#2a2d33'][k], (0, 0, math.radians(rnd.uniform(-5, 5))), 0.006)

    # ---- the steel shelving in the back-left corner: cases, boxes, coax spools, antennas in boxes, bins
    SX0, SX1, SY0, SY1, SH = -3.95, -2.5, 2.45, 2.95, 2.25
    for x in (SX0 + 0.02, SX1 - 0.02):
        for yy in (SY0 + 0.02, SY1 - 0.02):
            bx('spost', (0.035, 0.035, SH), (x, yy, SH / 2), '#5d636b', bev=0.003)
    levels = (0.12, 0.62, 1.12, 1.62, 2.12)
    for zz in levels:
        bx('sboard', (SX1 - SX0, SY1 - SY0, 0.02), ((SX0 + SX1) / 2, (SY0 + SY1) / 2, zz), '#6b7178', bev=0.003)
    sxc = (SX0 + SX1) / 2
    # level 0: two Pelican cases and a coax drum
    bx('case', (0.6, 0.42, 0.32), (SX0 + 0.35, 2.7, 0.29), '#1c1f24', bev=0.03, segs=2)
    bx('case', (0.5, 0.38, 0.26), (SX0 + 0.35, 2.7, 0.29 + 0.29), '#3a4a2c', bev=0.025, segs=2)
    cy('drum', 0.2, 0.3, (SX1 - 0.3, 2.7, 0.33), '#5c4430', rot=(0, math.pi / 2, 0), verts=24)
    cy('drumwire', 0.15, 0.26, (SX1 - 0.3, 2.7, 0.33), coax[0], rot=(0, math.pi / 2, 0), verts=24, bev=0)
    # level 1: labelled bins in a row
    for k in range(6):
        c = ['#2f6fd0', '#c8402e', '#e0b020', '#2f6fd0', '#3a8a4a', '#c8402e'][k]
        bx('partsbin', (0.21, 0.38, 0.15), (SX0 + 0.13 + k * 0.235, 2.72, levels[1] + 0.085), c, bev=0.008)
        bx('binlabel', (0.12, 0.004, 0.04), (SX0 + 0.13 + k * 0.235, 2.528, levels[1] + 0.12), paper, bev=0)
    # level 2: boxed antennas, a spare monitor lying down, a binder row
    for k in range(3):
        bx('antbox', (0.12, 0.42, 0.42 - k * 0.07), (SX0 + 0.12 + k * 0.14, 2.7, levels[2] + 0.22 - k * 0.035), [card, '#d8d0bc', '#9a7a54'][k], bev=0.006)
    for k in range(7):
        bx('binder', (0.06, 0.3, 0.32), (SX0 + 0.6 + k * 0.065, 2.72, levels[2] + 0.17), ['#2a3b55', '#e8e4da', '#2a3b55', '#c8402e', '#e8e4da', '#3a4a2c', '#2a3b55'][k], bev=0.004)
    bx('oldmon', (0.5, 0.36, 0.06), (SX1 - 0.32, 2.7, levels[2] + 0.04), '#2a2d33', (0, 0, math.radians(3)), 0.01)
    # level 3: coax spools of every colour, a GPS antenna, a box
    for k in range(5):
        cy('spool', 0.1, 0.08, (SX0 + 0.14 + k * 0.24, 2.7, levels[3] + 0.11), coax[k % len(coax)], rot=(math.pi / 2, 0, 0), verts=18)
        cy('flange', 0.12, 0.012, (SX0 + 0.14 + k * 0.24, 2.655, levels[3] + 0.11), '#2a2d33', rot=(math.pi / 2, 0, 0), verts=18, bev=0)
    # level 4: boxes and a folded tripod
    bx('box', (0.55, 0.42, 0.3), (SX0 + 0.35, 2.7, levels[4] + 0.16), card, (0, 0, math.radians(-3)), 0.008)
    bx('box', (0.45, 0.38, 0.24), (SX1 - 0.32, 2.7, levels[4] + 0.13), '#9a7a54', (0, 0, math.radians(5)), 0.008)
    rod('tripodleg', (sxc - 0.1, 2.6, levels[4] + 0.31), (sxc + 0.5, 2.6, levels[4] + 0.31), 0.012, black, 6)

    # ---- the left wall: a side bench with a toolbox and a drone radio, the log-periodic and a patch antenna on the
    # wall, a coax rack, the fire extinguisher by the door
    LX0, LX1, LY0, LY1, LZ = -3.95, -3.3, -0.7, 1.9, 0.76
    bx('sidetop', (LX1 - LX0, LY1 - LY0, 0.04), ((LX0 + LX1) / 2, (LY0 + LY1) / 2, LZ - 0.02), '#6b5848', bev=0.006)
    for yy in (LY0 + 0.05, LY1 - 0.05):
        for x in (LX0 + 0.05, LX1 - 0.05):
            bx('sideleg', (0.04, 0.04, LZ - 0.04), (x, yy, (LZ - 0.04) / 2), steel2, bev=0.004)
    bx('toolbox', (0.3, 0.5, 0.22), (-3.62, 1.45, LZ + 0.11), '#c8402e', bev=0.012)
    bx('toolboxlid', (0.31, 0.51, 0.03), (-3.62, 1.45, LZ + 0.235), '#a8302a', bev=0.008)
    rod('toolhandle', (-3.62, 1.3, LZ + 0.28), (-3.62, 1.6, LZ + 0.28), 0.01, black, 6)
    bx('radio', (0.18, 0.12, 0.06), (-3.6, 0.9, LZ + 0.03), '#1c1f24', (0, 0, math.radians(-12)), 0.01)
    rod('radioant', (-3.62, 0.9, LZ + 0.06), (-3.64, 0.88, LZ + 0.3), 0.005, black, 6)
    glow(bx('radioled', (0.004, 0.012, 0.006), (-3.51, 0.89, LZ + 0.04), '#ff4a2a', bev=0), '#ff4a2a', 1.0)
    mug(-3.5, 0.45, LZ, '#2f6fd0')
    papers(-3.62, 0.15, LZ, 5, rnd, paper)
    bx('crimper', (0.05, 0.22, 0.02), (-3.5, -0.2, LZ + 0.012), '#c8402e', (0, 0, math.radians(30)), 0.006)
    for k in range(3):
        cy('connbag', 0.03, 0.01, (-3.7 + k * 0.05, -0.45, LZ + 0.006 + k * 0.004), '#c9ccd0', verts=10, bev=0)
    bx('stool', (0.36, 0.36, 0.05), (-2.9, 0.6, 0.62), '#1c1f24', bev=0.02, segs=2)
    for a in range(4):
        t = a / 4 * math.tau + 0.6
        rod('stoolleg', (-2.9 + math.cos(t) * 0.1, 0.6 + math.sin(t) * 0.1, 0.6), (-2.9 + math.cos(t) * 0.22, 0.6 + math.sin(t) * 0.22, 0.0), 0.014, steel2, 6)
    # the log-periodic on the wall over the side bench, its coax down to the bench
    lp0, lp1 = Vector((X0 + 0.25, -0.2, 2.35)), Vector((X0 + 0.25, 1.6, 2.35))
    for p in (lp0.lerp(lp1, 0.2), lp0.lerp(lp1, 0.8)):
        rod('bracket', (X0, p.y, p.z), (p.x, p.y, p.z), 0.01, steel2, 6)
    rod('lpboom', tuple(lp0), tuple(lp1), 0.016, steel)
    for k in range(13):
        t = k / 12; L = 0.52 - 0.42 * t
        p = lp0.lerp(lp1, t)
        rod('lpel', (p.x, p.y, p.z - L), (p.x, p.y, p.z + L), 0.005, steel, 6)
    tube('lpcoax', [tuple(lp0), (X0 + 0.15, -0.3, 2.0), (X0 + 0.1, -0.3, 1.2), (X0 + 0.2, -0.2, LZ + 0.01)], 0.007, black)
    # a patch antenna panel and a coax rack with loops
    bx('patch', (0.3, 0.3, 0.02), (-3.62, 1.0, LZ + 0.01), '#e8e4da', (0, 0, math.radians(8)), 0.006)
    bx('patchel', (0.16, 0.16, 0.004), (-3.62, 1.0, LZ + 0.022), '#c9a64a', (0, 0, math.radians(8)), 0)
    smith(Face((X0 + 0.012, 1.68, 1.22), (0, 1, 0), (0, 0, 1), 0.6, 0.8, 0.001))
    for k in range(5):
        yy = 0.0 + k * 0.32
        rod('peg', (X0, yy, 1.62), (X0 + 0.12, yy, 1.64), 0.008, steel2, 6)
        coil(X0 + 0.07, yy, 1.64, rnd.uniform(0.16, 0.22), ['#1d1f24', '#1d1f24', '#22406a', '#1d1f24', '#2b2e34'][k], 'x', 5, 0.007, rnd)
    # a wall clock and a pinned sheet
    cy('clock', 0.15, 0.04, (X0 + 0.02, 2.0, 2.45), '#1c1f24', rot=(0, math.pi / 2, 0), verts=24)
    cy('clockface', 0.13, 0.004, (X0 + 0.042, 2.0, 2.45), '#e8e4da', rot=(0, math.pi / 2, 0), verts=24, bev=0)
    bx('hand', (0.004, 0.012, 0.09), (X0 + 0.046, 2.0, 2.48), black, (0, 0, 0), 0)
    bx('hand', (0.004, 0.07, 0.01), (X0 + 0.046, 2.03, 2.45), black, (math.radians(20), 0, 0), 0)
    bx('sheet', (0.004, 0.21, 0.297), (X0 + 0.012, -0.95, 1.5), paper, (math.radians(3), 0, 0), 0)
    # an ESD smock on a hook by the door, a backpack against the side bench
    rod('coathook', (X0, -0.5, 1.92), (X0 + 0.08, -0.5, 1.95), 0.008, steel, 6)
    bx('smock', (0.09, 0.5, 0.85), (X0 + 0.07, -0.5, 1.47), '#3d6fa8', (0, math.radians(-3), 0), 0.04, 2)
    bx('smockcollar', (0.11, 0.3, 0.06), (X0 + 0.08, -0.5, 1.9), '#2f5a8c', bev=0.02)
    for s_ in (-1, 1):
        rod('smocksleeve', (X0 + 0.09, -0.5 + s_ * 0.22, 1.85), (X0 + 0.1, -0.5 + s_ * 0.27, 1.25), 0.05, '#3d6fa8', 8)
    bp_ = [bx('backpack', (0.3, 0.2, 0.42), (-3.05, 1.55, 0.21), '#2a3b55', bev=0.07, segs=2),
           bx('pocket', (0.22, 0.06, 0.18), (-2.95, 1.55, 0.14), '#22314a', bev=0.04, segs=2)]
    turn(join(bp_, 'backpack'), math.radians(70), (-3.05, 1.55, 0), rx=math.radians(-10))
    # the fire extinguisher by the door
    cy('extbody', 0.075, 0.42, (X0 + 0.12, -0.95, 0.42), '#c8202a', verts=16, bev=0.02)
    cy('exttop', 0.03, 0.08, (X0 + 0.12, -0.95, 0.67), black, verts=10)
    tube('exthose', [(X0 + 0.12, -0.93, 0.7), (X0 + 0.18, -0.88, 0.6), (X0 + 0.2, -0.86, 0.35)], 0.008, black)
    bx('extbracket', (0.02, 0.08, 0.12), (X0 + 0.02, -0.95, 0.55), '#5d636b', bev=0.003)

    # ---- the middle and the front: the bench chair (a jacket over it), a discone on a tripod, the Yagi on its
    # tripod aimed out of the open side, a wooden cable spool, cases on the floor, a bin
    chair(-1.35, 1.72, math.radians(14), jacket='#2a3b55')
    chair(1.0, 1.45, math.radians(150))
    def tripod(x, y, h, spread=0.45):
        for a in range(3):
            t = a / 3 * math.tau + 0.4
            rod('tleg', (x, y, h), (x + math.cos(t) * spread, y + math.sin(t) * spread, 0), 0.014, black, 6)
        rod('tmast', (x, y, h - 0.2), (x, y, h + 0.4), 0.02, steel2, 8)
    tripod(-2.2, 0.6, 1.1)
    cy('dhub', 0.03, 0.08, (-2.2, 0.6, 1.53), steel2, verts=10)
    for a in range(12):                                                         # the cone and the disc are wires
        t = a / 12 * math.tau
        rod('cone', (-2.2, 0.6, 1.5), (-2.2 + math.cos(t) * 0.3, 0.6 + math.sin(t) * 0.3, 0.98), 0.005, steel, 5)
        if a % 2 == 0:
            rod('disc', (-2.2, 0.6, 1.58), (-2.2 + math.cos(t + 0.26) * 0.2, 0.6 + math.sin(t + 0.26) * 0.2, 1.58), 0.005, steel, 5)
    tube('dcoax', [(-2.2, 0.6, 1.0), (-2.15, 0.65, 0.4), (-2.4, 1.0, 0.01), (-3.3, 1.2, 0.01)], 0.007, black)
    tripod(2.65, -0.9, 1.25)
    yb0, yb1 = Vector((2.3, -0.55, 1.62)), Vector((3.3, -1.55, 1.95))
    rod('yboom', tuple(yb0), tuple(yb1), 0.014, steel, 8)
    rod('ymount', (2.65, -0.9, 1.65), (2.65, -0.9, 1.73), 0.02, steel2, 8)
    for k in range(9):
        t = k / 8; L = 0.26 - (0.04 if k else -0.02) - 0.03 * t
        p = yb0.lerp(yb1, t)
        rod('yel', (p.x, p.y, p.z - L), (p.x, p.y, p.z + L), 0.005, steel, 5)
    tube('ycoax', [(2.62, -0.88, 1.68), (2.6, -0.85, 1.2), (2.4, -0.7, 0.2), (2.0, -0.3, 0.01), (1.5, 0.6, 0.01)], 0.007, coax[0])
    # the cable spool on its side, a strap round it
    sd_ = rotz((0, -1, 0), math.radians(20)); SC_ = Vector((0.9, -1.65, 0.42))
    for s_ in (-1, 1):
        cy('spoolside', 0.42, 0.04, tuple(SC_ + sd_ * 0.2 * s_), '#8a6a48', rot=(math.pi / 2, 0, math.radians(20)), verts=28)
    cy('spoolcore', 0.3, 0.36, tuple(SC_), coax[0], rot=(math.pi / 2, 0, math.radians(20)), verts=28, bev=0)
    rod('spoolend', tuple(SC_ + Vector((0.0, 0.0, 0.3))), (0.6, -1.2, 0.01), 0.008, coax[0], 6)
    # cases on the floor at the front left, one open
    bx('case', (0.7, 0.5, 0.25), (-1.6, -1.9, 0.125), '#1c1f24', (0, 0, math.radians(12)), 0.03, 2)
    bx('foam', (0.64, 0.44, 0.03), (-1.6, -1.9, 0.25), '#2a2d33', (0, 0, math.radians(12)), 0.01)
    bx('caselid', (0.7, 0.06, 0.5), (-1.55, -1.6, 0.4), '#1c1f24', (math.radians(-12), 0, math.radians(12)), 0.03, 2)
    bx('sdrincase', (0.12, 0.17, 0.04), (-1.7, -1.95, 0.285), '#c9ccd0', (0, 0, math.radians(12)), 0.006)
    bx('case', (0.55, 0.4, 0.3), (-0.75, -2.35, 0.15), '#3a4a2c', (0, 0, math.radians(-20)), 0.03, 2)
    bx('box', (0.45, 0.35, 0.3), (-0.75, -2.35, 0.45), card, (0, 0, math.radians(-8)), 0.01)
    cy('trash', 0.16, 0.4, (-0.1, 2.0, 0.2), '#2a2d33', verts=20, r2=0.18)
    for k in range(3):
        ball('ball', 0.04, (-0.12 + k * 0.03, 2.0 + (k % 2) * 0.04, 0.41), paper, (1, 0.9, 0.85), segs=8, rings=5)
    bx('antimat', (1.4, 0.7, 0.012), (-1.35, 1.75, 0.006), '#1c1f24', (0, 0, math.radians(3)), 0.004)

    # ---- the island bench in the middle: a helical antenna under test on a mast, a laptop, a handheld analyser, a
    # Raspberry Pi with an SDR and a GPS puck, a breadboard, cables, a mug; boxes on the shelf below
    IX0, IX1, IY0, IY1, IZ = -1.15, 0.95, -0.55, 0.35, 0.92
    IXc, IYc = (IX0 + IX1) / 2, (IY0 + IY1) / 2
    bx('itop', (IX1 - IX0, IY1 - IY0, 0.04), (IXc, IYc, IZ - 0.02), '#5c6067', bev=0.006)
    bx('imat', (IX1 - IX0 - 0.12, IY1 - IY0 - 0.12, 0.004), (IXc, IYc, IZ + 0.002), mat, bev=0.001)
    for x in (IX0 + 0.05, IX1 - 0.05):
        for yy in (IY0 + 0.05, IY1 - 0.05):
            bx('ileg', (0.045, 0.045, IZ - 0.04), (x, yy, (IZ - 0.04) / 2), steel2, bev=0.004)
    bx('ishelf', (IX1 - IX0 - 0.1, IY1 - IY0 - 0.1, 0.02), (IXc, IYc, 0.24), '#4a4e55', bev=0.003)
    for k in range(3):
        bx('box', (0.42, 0.34, 0.2 + 0.04 * k), (IX0 + 0.3 + k * 0.5, IYc + rnd.uniform(-0.1, 0.1), 0.25 + 0.1 + 0.02 * k), [card, '#9a7a54', '#2a2d33'][k], (0, 0, math.radians(rnd.uniform(-8, 8))), 0.008)
    # the helix on its mast, aimed up at the sky like the satellite receiver it is
    HB = Vector((0.55, -0.1, IZ))
    cy('hbase', 0.12, 0.03, tuple(HB + Vector((0, 0, 0.015))), '#2a2d33', verts=16)
    rod('hmast', tuple(HB), tuple(HB + Vector((0, 0, 0.42))), 0.015, steel2, 8)
    hdir = Vector((-0.35, 0.25, 1)).normalized(); hs = HB + Vector((0, 0, 0.44))
    side = hdir.cross(Vector((0, 0, 1))).normalized(); up2 = side.cross(hdir).normalized()
    bpy.ops.mesh.primitive_plane_add(size=0.26, location=tuple(hs))
    gp = bpy.context.active_object; gp.rotation_euler = hdir.to_track_quat('Z', 'Y').to_euler()
    B.finish(gp, '#b7bcc2', 'groundplane', smooth=0)
    tube('helix', [tuple(hs + hdir * (0.02 + 0.06 * t / 8) + (side * math.cos(t / 8 * math.tau) + up2 * math.sin(t / 8 * math.tau)) * 0.055) for t in range(57)], 0.004, '#c9a64a', res=2, round_=0)
    tube('hcoax', [tuple(HB + Vector((0, 0, 0.4))), tuple(HB + Vector((-0.05, -0.05, 0.2))), tuple(HB + Vector((-0.25, -0.15, 0.01))), (0.0, -0.3, IZ + 0.01)], 0.005, coax[0])
    # the Pi with the SDR and the GPS puck
    bx('picase', (0.1, 0.07, 0.03), (0.0, -0.28, IZ + 0.017), '#c8402e', (0, 0, math.radians(-10)), 0.006)
    glow(bx('piled', (0.006, 0.004, 0.004), (0.04, -0.316, IZ + 0.024), '#3cff7a', bev=0), '#3cff7a', 1.2)
    bx('dongle', (0.03, 0.09, 0.014), (0.1, -0.22, IZ + 0.011), '#1c1f24', (0, 0, math.radians(25)), 0.004)
    cy('puck', 0.035, 0.018, (0.28, -0.35, IZ + 0.01), '#1c1f24', verts=14, bev=0.005)
    tube('pcable', [(0.28, -0.35, IZ + 0.01), (0.2, -0.38, IZ + 0.005), (0.08, -0.3, IZ + 0.01)], 0.003, black)
    # a laptop open toward the front
    bx('lapbase', (0.33, 0.23, 0.014), (-0.55, -0.22, IZ + 0.009), '#3a3e45', (0, 0, math.radians(170)), 0.004)
    ih = Vector((-0.55, -0.22, IZ)) + rotz((0, 0.115, 0), math.radians(170))
    iu = rotz((1, 0, 0), math.radians(170)); iv = rotz((0, math.sin(math.radians(14)), math.cos(math.radians(14))), math.radians(170))
    bx('laplid', (0.33, 0.01, 0.22), tuple(ih + iv * 0.11), '#3a3e45', (math.radians(-14), 0, math.radians(170)), 0.004)
    ilf = Face(ih - iu * 0.15 + iv * 0.015 + iu.cross(iv) * 0.0055, iu, iv, 0.3, 0.19)
    ilf.rect(0, 0, 1, 1, '#07101c', 0.1, 0.0, 'scrbg')
    ilf.line([(k / 30, 0.5 + 0.35 * math.atan(8 * (k / 30 - 0.5)) / 1.5) for k in range(31)], 0.004, '#3cc8ff', 1.1)
    for k in range(5):
        ilf.rect(0.05, 0.1 + k * 0.06, 0.05 + rnd.uniform(0.1, 0.3), 0.13 + k * 0.06, '#8fb4dc', 0.5, 0.002)
    # a handheld analyser, a breadboard, papers, a mug, a jumper
    bx('tinysa', (0.1, 0.07, 0.02), (-0.15, 0.1, IZ + 0.012), '#1c1f24', (0, 0, math.radians(-25)), 0.006)
    glow(bx('tinyscreen', (0.06, 0.04, 0.003), (-0.16, 0.1, IZ + 0.023), '#3cc8ff', (0, 0, math.radians(-25)), 0), '#3cc8ff', 0.8)
    bx('breadboard', (0.17, 0.055, 0.01), (-0.9, 0.1, IZ + 0.008), '#e8e4da', (0, 0, math.radians(12)), 0.002)
    for k in range(5):
        rod('jumperwire', (-0.96 + k * 0.025, 0.09, IZ + 0.014), (-0.94 + k * 0.025, 0.12, IZ + 0.03), 0.002, ['#c8402e', '#1d1f24', '#2f6fd0', '#e0b020', '#3a8a4a'][k], 4)
    papers(-0.35, 0.12, IZ + 0.004, 3, rnd, paper)
    mug(0.7, 0.18, IZ + 0.004, '#e8e4da')
    tube('isma', [(0.55, -0.1, IZ + 0.01), (0.6, 0.05, IZ + 0.008), (0.75, 0.0, IZ + 0.01), (0.85, 0.2, IZ + 0.012)], 0.004, coax[1])
    bx('stool', (0.36, 0.36, 0.05), (-0.2, -1.0, 0.62), '#1c1f24', bev=0.02, segs=2)
    for a in range(4):
        t = a / 4 * math.tau + 0.2
        rod('stoolleg', (-0.2 + math.cos(t) * 0.1, -1.0 + math.sin(t) * 0.1, 0.6), (-0.2 + math.cos(t) * 0.22, -1.0 + math.sin(t) * 0.22, 0.0), 0.014, steel2, 6)
    light('AREA', 'island', (-0.55, -0.45, IZ + 0.25), '#2f8cff', 6, aim=(0, -1, -0.3), shape='RECTANGLE', size=0.3, size_y=0.2)

    # ---- light: the world's dim cool fill, a faint overhead tube, the three glow pools (screens blue, the magnifier
    # warm, the rack and its analyser teal), small practicals
    w = bpy.context.scene.world; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = lin('#283247'); bg.inputs[1].default_value = 9
    light('AREA', 'tube', (-0.5, 0.6, H - 0.1), '#b8c8e0', 45, aim=(0, 0, -1), shape='RECTANGLE', size=3.0, size_y=0.25)
    light('AREA', 'mon', (-1.4, 2.5, 1.24), '#1f7bff', 60, aim=(0, -1, -0.25), shape='RECTANGLE', size=1.5, size_y=0.42)
    light('AREA', 'monback', (-1.4, 2.82, 1.3), '#1f7bff', 14, aim=(0, 1, 0.2), shape='RECTANGLE', size=1.4, size_y=0.3)
    light('SPOT', 'lamp', tuple(hd - Vector((0, 0, 0.04))), '#ff7a1a', 110, aim=(-0.15, -0.25, -1), spot_size=math.radians(110), spot_blend=0.7, shadow_soft_size=0.06)
    light('POINT', 'lampfill', tuple(hd - Vector((0, 0.05, 0.1))), '#ff7a1a', 10, shadow_soft_size=0.1)
    light('AREA', 'rack', (RX, FY - 0.25, 1.35), '#00d6a0', 55, aim=(0, -1, -0.15), shape='RECTANGLE', size=0.5, size_y=1.2)
    light('POINT', 'sa', (RX - 0.09, FY - 0.15, 1.15), '#ffd84a', 4, shadow_soft_size=0.05)
    light('AREA', 'laptop', (0.3, 2.35, BZ + 0.15), '#2f8cff', 5, aim=(0.2, -1, -0.4), shape='RECTANGLE', size=0.3, size_y=0.2)

    finish_room('lab', (0.0, 0.3, 1.0), EXPO)


# ------------------------------------------------------------------------------------------------ mission control
# continents as rough lon/lat outlines for the wall map
LAND = [
    [(-168, 66), (-140, 70), (-110, 72), (-85, 70), (-80, 63), (-64, 60), (-56, 52), (-66, 45), (-75, 38), (-81, 31), (-80, 25),
     (-90, 29), (-97, 26), (-97, 21), (-88, 21), (-87, 15), (-83, 9), (-79, 8), (-86, 13), (-92, 15), (-105, 20), (-110, 24),
     (-117, 32), (-124, 40), (-124, 48), (-133, 55), (-150, 60), (-165, 60)],
    [(-80, 8), (-72, 12), (-62, 10), (-50, 0), (-35, -6), (-39, -15), (-48, -26), (-58, -35), (-65, -42), (-68, -55), (-75, -48),
     (-71, -30), (-71, -18), (-81, -5), (-78, 2)],
    [(-10, 36), (-9, 43), (-2, 48), (-5, 54), (5, 58), (10, 63), (20, 70), (40, 68), (60, 70), (80, 73), (105, 77), (140, 72),
     (170, 69), (179, 66), (160, 60), (143, 52), (140, 46), (130, 42), (122, 40), (122, 31), (110, 21), (106, 10), (100, 13),
     (98, 8), (92, 22), (80, 15), (77, 8), (72, 21), (58, 25), (52, 17), (44, 12), (35, 28), (32, 31), (28, 36), (22, 37),
     (14, 40), (8, 44), (0, 38)],
    [(-17, 21), (-17, 14), (-8, 5), (5, 5), (9, 4), (9, -1), (13, -12), (12, -18), (18, -34), (26, -34), (33, -26), (40, -15),
     (40, -5), (51, 11), (43, 12), (35, 27), (32, 31), (20, 32), (10, 37), (-6, 36), (-10, 30)],
    [(114, -22), (122, -18), (131, -12), (137, -12), (142, -11), (146, -19), (153, -26), (150, -37), (141, -38), (131, -31), (115, -34)],
    [(-55, 60), (-45, 60), (-20, 70), (-18, 80), (-40, 83), (-60, 80), (-72, 77)],
    [(-180, -70), (-120, -73), (-60, -64), (0, -69), (60, -67), (120, -66), (180, -70), (180, -88), (-180, -88)],
    [(44, -25), (50, -16), (49, -12), (44, -16)],                                   # Madagascar
    [(130, 31), (135, 34), (141, 38), (142, 44), (139, 42), (132, 34)],             # Japan
    [(-6, 50), (2, 51), (-2, 56), (-5, 58), (-6, 55)],                              # Britain
]


def world_map(f, rnd):
    """The wall's map: an equirectangular world with a graticule, the orbit's ground track over three passes, the
    station's position and footprint, and the ground stations."""
    f.rect(0, 0, 1, 1, '#030a16', 0.1, 0.0, 'scrbg')
    mb = 0.88                                                                   # the map's top (a header strip above)
    f.rect(0, mb + 0.01, 1, 1, '#0b1f3a', 0.2, 0.001)
    for k in range(9):
        f.rect(0.02 + k * 0.11, mb + 0.035, 0.02 + k * 0.11 + 0.07, mb + 0.085, '#6f9ccf', 0.5, 0.002)
    P = lambda lon, lat: ((lon + 180) / 360, (lat + 90) / 180 * mb)
    for lon in range(-150, 180, 30):
        f.line([P(lon, -90), P(lon, 90)], 0.003, '#10294a', 0.22, 0.002)
    for lat in range(-60, 90, 30):
        f.line([P(-180, lat), P(180, lat)], 0.003, '#10294a', 0.22 if lat else 0.3, 0.002)
    for poly in LAND:
        f.poly([P(*p) for p in poly], '#123c52', 0.2, 0.003, 'land')
        f.line([P(*p) for p in poly + [poly[0]]], 0.004, '#2f7d96', 0.45, 0.004)
    # three passes of a 51.6 deg orbit, the earth turning ~23 deg each
    inc = math.radians(51.6)
    seg, prev = [], None
    tracks = []
    for k in range(361 * 3):
        u = k / 360 * math.tau
        lat = math.degrees(math.asin(math.sin(inc) * math.sin(u)))
        lon = math.degrees(math.atan2(math.cos(inc) * math.sin(u), math.cos(u))) - 22.9 * u / math.tau - 60
        lon = (lon + 180) % 360 - 180
        if prev is not None and abs(lon - prev) > 180:
            tracks.append((seg, k)); seg = []
        seg.append(P(lon, lat)); prev = lon
    tracks.append((seg, 361 * 3))
    now = int(361 * 1.55)
    start = 0
    for pts, end in tracks:
        n0 = end - len(pts)
        past = [p for i, p in enumerate(pts) if n0 + i <= now]
        fut = [p for i, p in enumerate(pts) if n0 + i >= now]
        if len(past) > 1:
            f.line(past, 0.007, '#ffcf3a', 1.0, 0.005)
        if len(fut) > 1:
            for j in range(0, len(fut) - 4, 8):                                 # the coming orbit, dashed
                f.line(fut[j:j + 5], 0.005, '#7fd4ff', 0.9, 0.005)
    u = now / 360 * math.tau
    lat = math.degrees(math.asin(math.sin(inc) * math.sin(u)))
    lon = (math.degrees(math.atan2(math.cos(inc) * math.sin(u), math.cos(u))) - 22.9 * u / math.tau - 60 + 180) % 360 - 180
    a, b = P(lon, lat)
    f.ring(a, b, 0.11, 0.004, '#ffcf3a', 0.8, 0.006, 40, f.w / f.h)
    f.disc(a, b, 0.012, '#ffffff', 1.4, 0.007, 12, f.w / f.h)
    for lon_, lat_ in ((-95, 30), (-80, 28), (-117, 35), (149, -35), (-4, 40), (28, -26)):
        a, b = P(lon_, lat_)
        f.tri(a, b, 0.008, '#5cff7a', 1.0)


def limb_view(f, rnd):
    """A camera feed: the earth's limb from orbit, its thin atmosphere, a truss and a solar array in the corner."""
    f.rect(0, 0, 1, 1, '#02040a', 0.06, 0.0, 'scrbg')
    R = 3.0; cyM = 0.52 * f.h - R
    pts = [(k / 40, (cyM + math.sqrt(R * R - ((k / 40 - 0.5) * f.w) ** 2)) / f.h) for k in range(41)]
    f.poly([(0, 0)] + pts + [(1, 0)], '#174a8c', 0.45, 0.002, 'earth')
    f.line(pts, 0.012, '#7fd0ff', 1.1, 0.004)
    for k in range(26):                                                         # cloud patches
        a, b = rnd.uniform(0.03, 0.97), rnd.uniform(0.04, 0.4)
        f.disc(a, b, rnd.uniform(0.012, 0.035), '#c8d8ec', 0.5, 0.003, 10, f.w / f.h * rnd.uniform(0.35, 0.6))
    f.rect(0.82, 0.88, 0.97, 0.95, '#ff3b30', 0.9, 0.004)                      # the live tag


def strip_charts(f, rnd, cols=('#3cff9a', '#ffcf3a', '#3cc8ff')):
    f.rect(0, 0, 1, 1, '#050c18', 0.08, 0.0, 'scrbg')
    n = len(cols)
    for i, c in enumerate(cols):
        b0 = 0.05 + i * 0.93 / n; b1 = b0 + 0.93 / n - 0.06
        f.line([(0.05, b1), (0.05, b0), (0.97, b0)], 0.004, '#4a6a8a', 0.5, 0.002)
        for g in range(1, 4):
            f.line([(0.05, b0 + (b1 - b0) * g / 4), (0.97, b0 + (b1 - b0) * g / 4)], 0.002, '#10243c', 0.25, 0.002)
        ph, fr, base = rnd.uniform(0, 6), rnd.uniform(2, 6), rnd.uniform(0.35, 0.6)
        f.line([(0.05 + 0.92 * k / 60, b0 + (b1 - b0) * (base + 0.28 * math.sin(k / 60 * fr + ph) + rnd.uniform(-0.05, 0.05))) for k in range(61)], 0.005, c, 1.0, 0.004)


def table(f, rnd, head='#1f3a66', row='#8fb4dc', flag=('#5cff7a', '#ffcf3a')):
    f.rect(0, 0, 1, 1, '#050c18', 0.08, 0.0, 'scrbg')
    f.rect(0, 0.9, 1, 1, head, 0.3, 0.001)
    for k in range(10):
        b = 0.82 - k * 0.08
        f.rect(0.05, b, 0.05 + rnd.uniform(0.15, 0.35), b + 0.035, row, 0.45, 0.002)
        f.rect(0.5, b, 0.5 + rnd.uniform(0.1, 0.25), b + 0.035, row, 0.35, 0.002)
        f.rect(0.88, b, 0.95, b + 0.035, flag[0] if rnd.random() < 0.8 else flag[1], 0.8, 0.002)


def schematic(f, rnd):
    """A suit systems page: a loop of boxes and pipes with values beside them."""
    f.rect(0, 0, 1, 1, '#050c18', 0.08, 0.0, 'scrbg')
    f.rect(0, 0.9, 1, 1, '#1f3a66', 0.3, 0.001)
    pts = [(0.15, 0.7), (0.5, 0.7), (0.85, 0.7), (0.85, 0.25), (0.5, 0.25), (0.15, 0.25)]
    f.line(pts + [pts[0]], 0.006, '#3cc8ff', 0.8, 0.003)
    for a, b in pts:
        f.rect(a - 0.06, b - 0.06, a + 0.06, b + 0.06, '#0e2a4a', 0.3, 0.004)
        f.line([(a - 0.06, b - 0.06), (a + 0.06, b - 0.06), (a + 0.06, b + 0.06), (a - 0.06, b + 0.06), (a - 0.06, b - 0.06)], 0.004, '#8fb4dc', 0.7, 0.005)
        f.rect(a - 0.05, b - 0.13, a + 0.05, b - 0.095, '#5cff7a' if rnd.random() < 0.8 else '#ffcf3a', 0.8, 0.005)


SCREENS = (strip_charts, table, schematic, strip_charts, table)


def console(x0, x1, yc, z0, rnd, n_mon=3, thing=False, chairs=True, jackets=()):
    """A console section facing the wall (+Y): a sloped kick front, the desk, a riser with screens, keyboards, voice
    loop panels, headsets, binders, mugs, and chairs on the operators' side (-Y). Returns its objects."""
    objs0 = set(bpy.context.scene.objects)
    body, top, riser, kick = '#4c5866', '#20262f', '#38424f', '#2d3540'
    W = x1 - x0; xc = (x0 + x1) / 2
    DZ = z0 + 0.74
    bx('cbody', (W, 0.55, 0.7), (xc, yc + 0.1, z0 + 0.35), body, bev=0.012)
    bx('ckick', (W - 0.04, 0.05, 0.5), (xc, yc - 0.19, z0 + 0.3), kick, (math.radians(-10), 0, 0), 0.008)
    bx('cdesk', (W + 0.02, 0.9, 0.05), (xc, yc, DZ - 0.025), top, bev=0.01)
    bx('cedge', (W + 0.02, 0.05, 0.06), (xc, yc - 0.45, DZ - 0.03), '#5d6b7a', bev=0.012)
    bx('criser', (W, 0.3, 0.5), (xc, yc + 0.32, DZ + 0.25), riser, (math.radians(8), 0, 0), 0.012)
    bx('cbridge', (W, 0.36, 0.04), (xc, yc + 0.3, DZ + 0.52), body, bev=0.01)
    faces = []
    mw = (W - 0.12) / n_mon - 0.03
    for k in range(n_mon):
        mx = x0 + 0.06 + (k + 0.5) * (W - 0.12) / n_mon
        objs, face = monitor(mx, yc + 0.15, DZ + 0.3, mw, mw * 0.58, 0.0, tilt=math.radians(-8))
        # a tilted face: rebuild the drawing frame with the tilt
        tl = math.radians(-8)
        v = Vector((0, -math.sin(tl), math.cos(tl)))
        n = Vector((0, -math.cos(tl), -math.sin(tl)))
        org = Vector((mx, yc + 0.15, DZ + 0.3)) - Vector((mw / 2, 0, 0)) - v * (mw * 0.58 / 2) + n * 0.0126
        faces.append(Face(org, (1, 0, 0), v, mw, mw * 0.58))
    for k, face in enumerate(faces):
        SCREENS[(k + int(rnd.uniform(0, 5))) % len(SCREENS)](face, rnd)
    # the voice loop panel on the riser's face: rows of lit keys
    bx('vloop', (0.34, 0.05, 0.12), (xc - W / 2 + 0.25, yc - 0.05, DZ + 0.06), '#1c1f24', (math.radians(-25), 0, 0), 0.006)
    for r in range(3):
        for c in range(8):
            col = '#e8f1ff' if rnd.random() < 0.6 else ('#ffcf3a' if rnd.random() < 0.6 else '#5cff7a')
            glow(bx('vkey', (0.025, 0.006, 0.018), (xc - W / 2 + 0.115 + c * 0.039, yc - 0.083 + r * 0.012, DZ + 0.035 + r * 0.03), col, (math.radians(-25), 0, 0), 0), col, 0.8 if col != '#e8f1ff' else 0.55)
    for k in range(max(1, int(W / 0.65))):
        kx = x0 + (k + 0.5) * W / max(1, int(W / 0.65))
        keyboard(kx + 0.05, yc - 0.22, DZ, math.radians(rnd.uniform(-4, 4)))
        if rnd.random() < 0.7:                                                  # a headset lying by the keyboard
            hx, hy = kx - 0.3, yc - 0.2
            cy('cup', 0.042, 0.03, (hx, hy, DZ + 0.015), '#15171b', verts=12, bev=0.005)
            cy('cup', 0.042, 0.03, (hx + 0.15, hy + 0.03, DZ + 0.015), '#15171b', verts=12, bev=0.005)
            rod('band', (hx, hy, DZ + 0.03), (hx + 0.15, hy + 0.03, DZ + 0.03), 0.008, '#2a2d33', 6)
            rod('boom', (hx, hy, DZ + 0.035), (hx + 0.08, hy - 0.08, DZ + 0.035), 0.003, '#2a2d33', 5)
        if rnd.random() < 0.5:
            mug(kx + 0.33, yc - 0.1, DZ, rnd.choice(['#e8e4da', '#2a3b55', '#c8402e']))
        if rnd.random() < 0.6:
            papers(kx - 0.1, yc + 0.0, DZ, rnd.randint(2, 4), rnd, '#dcd8cf')
        if rnd.random() < 0.4:
            bx('binder', (0.3, 0.26, 0.05), (kx + 0.2, yc + 0.05, DZ + 0.025), rnd.choice(['#e8e4da', '#2a3b55']), (0, 0, math.radians(rnd.uniform(-20, 20))), 0.004)
        if chairs:
            chair(kx + rnd.uniform(-0.05, 0.05), yc - 0.85, math.radians(rnd.uniform(-25, 25)), seat='#26364f',
                  jacket=jackets[k] if k < len(jackets) else None)
    # a console phone and a light on a gooseneck
    bx('phone', (0.18, 0.2, 0.06), (x1 - 0.15, yc - 0.05, DZ + 0.03), '#1c1f24', (0, 0, math.radians(-10)), 0.012)
    rod('handset', (x1 - 0.22, yc - 0.07, DZ + 0.07), (x1 - 0.08, yc - 0.03, DZ + 0.07), 0.018, '#1c1f24', 8)
    return faces


def mission():
    """Mission control after the flight control rooms in Houston: two rows of consoles facing a wall of screens (the
    ground track map, a camera feed of the earth's limb, telemetry), the back row up a step, blue-grey everything,
    the suit helmet on its stand by the front row, a timeline board, binders, clocks, coffee."""
    global EXPO
    reset(); B._emats.clear()
    EXPO = float(os.environ.get('INT_EXPO_MISSION', '9.0'))
    rnd = random.Random(29)
    wall, trim, edge = '#232b37', '#141922', '#1a2029'
    carpet_a, carpet_b = '#2b3442', '#273040'
    panel = '#2c3646'

    tile_floor(carpet_a, carpet_b, 0.5, rnd, gap=0.003)
    ex = shell(wall, trim, edge, -1.9, '#4a5868')
    ceiling()
    # acoustic panels on the walls, a dado line
    bx('dado', (X1 - X0, 0.02, 0.04), (0, Y1 - 0.01, 0.9), trim, bev=0.004)
    bx('dado', (0.02, Y1 - (-1.3), 0.04), (X0 + 0.01, (Y1 - 1.3) / 2, 0.9), trim, bev=0.004)

    # ---- the wall of screens (Thing_wall)
    with grp('Thing_wall'):
        wl = []
        def frame(x0, x1, z0, z1):
            wl.append(bx('wsbezel', (x1 - x0 + 0.06, 0.06, z1 - z0 + 0.06), ((x0 + x1) / 2, Y1 - 0.03, (z0 + z1) / 2), '#0b0d11', bev=0.01))
            return Face((x0, Y1 - 0.061, z0), (1, 0, 0), (0, 0, 1), x1 - x0, z1 - z0)
        fc = frame(-1.6, 1.6, 0.95, 2.75)
        fl = frame(-3.55, -1.75, 1.6, 2.6)
        fr = frame(1.75, 3.55, 1.6, 2.6)
        fl2 = frame(-3.55, -1.75, 0.95, 1.5)
        fr2 = frame(1.75, 3.55, 0.95, 1.5)
        wl.append(bx('wsshelf', (7.3, 0.18, 0.04), (0, Y1 - 0.09, 0.9), '#0b0d11', bev=0.006))
        for x in (-3.0, 0.0, 3.0):
            wl.append(rod('wsmount', (x, Y1, 1.9), (x, Y1 - 0.02, 1.9), 0.03, '#0b0d11', 8))
        join(wl, 'wallbody')
        world_map(fc, rnd)
        limb_view(fl, rnd)
        strip_charts(fr, rnd)
        table(fl2, rnd)
        strip_charts(fr2, rnd, ('#ffcf3a', '#3cc8ff'))
    # a row of clocks over the wall (dim red digits, after the timers above the real wall)
    for k in range(5):
        x = -2.4 + k * 1.2
        bx('clockbox', (0.62, 0.05, 0.14), (x, Y1 - 0.025, 2.88), '#0b0d11', bev=0.006)
        for j in range(6):
            glow(bx('digit', (0.06, 0.004, 0.08), (x - 0.22 + j * 0.088 + (0.02 if j > 1 else 0) + (0.02 if j > 3 else 0), Y1 - 0.052, 2.88), '#ff3b2a', bev=0), '#ff3b2a', 0.9)

    # ---- the front row (floor level) and the back row (up a step); the front row's right section is Thing_console
    FYc = 1.15
    console(-3.15, -1.9, FYc, 0.0, rnd, 2, jackets=(None, '#5a3a2c'))
    console(-1.8, -0.1, FYc, 0.0, rnd, 3)
    with grp('Thing_console'):
        console(0.0, 1.75, FYc, 0.0, rnd, 3, jackets=('#26364f',))
        # the suit helmet on its stand at the row's end, under a warm spot
        HX, HY = 2.75, 1.15
        cy('pedestal', 0.28, 0.9, (HX, HY, 0.45), '#1c2230', verts=24, bev=0.02)
        cy('pedtop', 0.32, 0.04, (HX, HY, 0.92), '#3a4656', verts=24, bev=0.01)
        bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.03, major_segments=28, minor_segments=8, location=(HX, HY, 0.97))
        B.finish(bpy.context.active_object, '#a8afb8', 'neckring', smooth=1.2)
        cy('neck', 0.15, 0.08, (HX, HY, 1.0), '#d8dadf', verts=24)
        ball('helmet', 0.2, (HX, HY, 1.2), '#eceef0', (1.0, 1.08, 1.12), segs=32, rings=16)
        # the visor: the front of a slightly larger shell, gold, cut by clean planes (brow, chin, sides)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=0.212, location=(0, 0, 0), segments=40, ring_count=20)
        vis = bpy.context.active_object; vis.scale = (1.0, 1.08, 1.12)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        bm = bmesh.new(); bm.from_mesh(vis.data)
        for co, no in (((0, -0.06, 0), (0, 1, 0)), ((0, 0, 0.12), (0, 0.45, 1)), ((0, 0, -0.13), (0, 0.2, -1)),
                       ((0.15, 0, 0), (1, 0.4, 0)), ((-0.15, 0, 0), (-1, 0.4, 0))):
            g = bm.verts[:] + bm.edges[:] + bm.faces[:]
            bmesh.ops.bisect_plane(bm, geom=g, plane_co=co, plane_no=Vector(no).normalized(), clear_outer=True)
        bm.to_mesh(vis.data); bm.free()
        vis.location = (HX, HY, 1.2)
        B.finish(vis, '#7a5a14', 'visor', smooth=1.2)
        md = vis.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 0.006
        bpy.context.view_layer.objects.active = vis; bpy.ops.object.modifier_apply(modifier=md.name)
        for s_ in (-1, 1):                                                       # the lamps, flush on the sides
            cy('hlamp', 0.026, 0.05, (HX + s_ * 0.175, HY - 0.05, 1.3), '#d8dadf', rot=(math.pi / 2, 0, 0), verts=12)
            glow(cy('hlampface', 0.02, 0.004, (HX + s_ * 0.175, HY - 0.077, 1.3), '#fff1d0', rot=(math.pi / 2, 0, 0), verts=12, bev=0), '#fff1d0', 1.0)
        # a tablet on the pedestal edge showing the AR overlay layout
        bx('tablet', (0.24, 0.17, 0.012), (HX - 0.12, HY - 0.25, 0.95), '#1c1f24', (math.radians(-20), 0, math.radians(15)), 0.006)

    # the step up to the back row, its nosing, a rail along it
    TY0, TY1, TZ = -3.0, -0.45, 0.3
    bx('tier', (X1 - (-3.05), TY1 - TY0, TZ), ((X1 - 3.05) / 2, (TY0 + TY1) / 2, TZ / 2 - 0.01), carpet_a, bev=0.008)
    bx('nosing', (X1 - (-3.05), 0.05, 0.03), ((X1 - 3.05) / 2, TY1 - 0.02, TZ - 0.0), '#5d6b7a', bev=0.006)
    for k in range(10):
        glow(bx('stepled', (0.12, 0.004, 0.01), (-2.7 + k * 0.75, TY1 + 0.003, TZ - 0.05), '#3cc8ff', bev=0), '#3cc8ff', 0.6)
    bx('step', (0.3, TY1 - TY0, 0.15), (-3.2, (TY0 + TY1) / 2, 0.075 - 0.01), carpet_b, bev=0.006)
    for x in (-2.95, -1.0, 1.0, 2.95):
        rod('railpost', (x, TY1 - 0.12, TZ), (x, TY1 - 0.12, TZ + 0.8), 0.02, '#8d939b', 8)
    rod('rail', (-2.95, TY1 - 0.12, TZ + 0.8), (2.95, TY1 - 0.12, TZ + 0.8), 0.022, '#8d939b', 8)
    # the back row, up on the tier
    BYc = -1.35
    console(-2.9, -1.0, BYc, TZ, rnd, 3, jackets=('#26364f',))
    console(-0.9, 1.0, BYc, TZ, rnd, 3)
    console(1.1, 2.6, BYc, TZ, rnd, 2)
    # chairs for the back row sit on the tier: console() puts them at z 0, so lift those made beyond the tier's front
    for o in bpy.context.scene.objects:
        if o.name.startswith('chair') and o.type == 'MESH':
            bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
            if max(p.y for p in bb) < TY1 and min(p.z for p in bb) < 0.05:
                o.location.z += TZ
    # ---- the coffee corner on the tier's right: a cart, the pot, cups, a water jug
    CX, CY = 3.4, -2.3
    bx('cart', (0.8, 0.5, 0.04), (CX, CY, TZ + 0.85), '#3a4656', bev=0.008)
    bx('cartlow', (0.8, 0.5, 0.03), (CX, CY, TZ + 0.25), '#3a4656', bev=0.006)
    for dx in (-0.37, 0.37):
        for dy in (-0.22, 0.22):
            rod('cartleg', (CX + dx, CY + dy, TZ), (CX + dx, CY + dy, TZ + 0.85), 0.012, '#8d939b', 6)
    bx('coffeemaker', (0.25, 0.25, 0.35), (CX - 0.18, CY + 0.05, TZ + 0.87 + 0.175), '#15171b', bev=0.015)
    cy('pot', 0.07, 0.14, (CX - 0.18, CY - 0.05, TZ + 0.94), '#3a2a20', verts=14)
    glow(bx('cmled', (0.01, 0.004, 0.01), (CX - 0.1, CY - 0.076, TZ + 1.15), '#ff3b2a', bev=0), '#ff3b2a', 1.2)
    for k in range(4):
        cy('cup', 0.035, 0.09, (CX + 0.1 + (k % 2) * 0.09, CY - 0.1 + (k // 2) * 0.1, TZ + 0.915), '#e8e4da', verts=12, r2=0.028)
    cy('jug', 0.12, 0.35, (CX + 0.2, CY, TZ + 0.44), '#6a9ac0', verts=16, bev=0.02)
    # ---- the left wall: the timeline board (Thing_board), a binder cabinet, the door
    with grp('Thing_board'):
        BY0, BY1, BZ0, BZ1 = 0.1, 2.5, 1.0, 2.15
        bd = [bx('tbface', (0.02, BY1 - BY0, BZ1 - BZ0), (X0 + 0.012, (BY0 + BY1) / 2, (BZ0 + BZ1) / 2), '#e6e9ec', bev=0.002)]
        for zz in (BZ0 - 0.012, BZ1 + 0.012):
            bd.append(bx('tbframe', (0.03, BY1 - BY0 + 0.04, 0.025), (X0 + 0.015, (BY0 + BY1) / 2, zz), '#8d939b', bev=0.004))
        for yy in (BY0 - 0.012, BY1 + 0.012):
            bd.append(bx('tbframe', (0.03, 0.025, BZ1 - BZ0), (X0 + 0.015, yy, (BZ0 + BZ1) / 2), '#8d939b', bev=0.004))
        bd.append(bx('tbtray', (0.06, 0.7, 0.02), (X0 + 0.05, (BY0 + BY1) / 2, BZ0 - 0.03), '#8d939b', bev=0.004))
        join(bd, 'boardbody')
        f = Face((X0 + 0.023, BY0, BZ0), (0, 1, 0), (0, 0, 1), BY1 - BY0, BZ1 - BZ0, 0.001)
        ink = '#2a2f38'
        for k in range(13):                                                     # day columns
            f.line([(0.06 + k * 0.072, 0.06), (0.06 + k * 0.072, 0.9)], 0.002, '#a8b0ba')
        for r in range(7):                                                      # crew/system rows
            f.line([(0.02, 0.15 + r * 0.11), (0.98, 0.15 + r * 0.11)], 0.002, '#a8b0ba')
            f.rect(0.01, 0.17 + r * 0.11, 0.05, 0.23 + r * 0.11, ink, 0.0, 0.002)
        mags = ['#2457b8', '#b8322a', '#d8a020', '#2a8a4a', '#2457b8', '#6a3aa8']
        for r in range(7):                                                      # the plan: magnetic strips
            a = 0.06 + rnd.randint(0, 3) * 0.072
            while a < 0.9:
                L = rnd.randint(1, 4) * 0.072
                f.rect(a + 0.004, 0.16 + r * 0.11, min(0.92, a + L - 0.004), 0.24 + r * 0.11, rnd.choice(mags), 0.0, 0.004)
                a += L + rnd.randint(0, 2) * 0.072
        f.line([(0.5, 0.04), (0.5, 0.94)], 0.006, '#b8322a', 0.0, 0.006)       # today
        f.rect(0.06, 0.92, 0.94, 0.97, ink, 0.0, 0.002)
        for k in range(3):
            f.rect(0.7 + k * 0.09, 0.01, 0.78 + k * 0.09, 0.05, '#dcd8cf', 0.0, 0.003)
    for k in range(4):                                                          # four clocks over the board
        yy = 0.55 + k * 0.6
        cy('wclock', 0.13, 0.04, (X0 + 0.02, yy, 2.55), '#0b0d11', rot=(0, math.pi / 2, 0), verts=24)
        cy('wclockface', 0.115, 0.004, (X0 + 0.042, yy, 2.55), '#e8e4da', rot=(0, math.pi / 2, 0), verts=24, bev=0)
        a = k * 1.3
        bx('hand', (0.004, 0.01, 0.08), (X0 + 0.046, yy + math.sin(a) * 0.03, 2.55 + math.cos(a) * 0.03), '#0b0d11', (-a, 0, 0), 0)
        bx('hand', (0.004, 0.008, 0.06), (X0 + 0.047, yy + math.sin(a * 2.7) * 0.025, 2.55 + math.cos(a * 2.7) * 0.025), '#0b0d11', (-a * 2.7, 0, 0), 0)
    # the binder cabinet between the board and the door, binders on it and in it
    KX0, KY0, KY1 = X0 + 0.0, -1.25, -0.05
    bx('cabinet', (0.45, KY1 - KY0, 1.0), (X0 + 0.225, (KY0 + KY1) / 2, 0.5), '#3a4656', bev=0.01)
    bx('cabtop', (0.47, KY1 - KY0 + 0.02, 0.03), (X0 + 0.235, (KY0 + KY1) / 2, 1.015), '#20262f', bev=0.006)
    for k in range(2):
        bx('cabdoor', (0.012, (KY1 - KY0) / 2 - 0.02, 0.9), (X0 + 0.455, KY0 + (k + 0.5) * (KY1 - KY0) / 2, 0.5), '#4c5866', bev=0.004)
        bx('cabhandle', (0.02, 0.012, 0.12), (X0 + 0.47, KY0 + (KY1 - KY0) / 2 + (-0.05 if k == 0 else 0.05), 0.6), '#8d939b', bev=0.003)
    yy = KY0 + 0.05
    while yy < KY1 - 0.1:
        t = rnd.uniform(0.05, 0.08)
        bx('binder', (0.28, t, rnd.uniform(0.28, 0.32)), (X0 + 0.2, yy + t / 2, 1.03 + 0.15), rnd.choice(['#e8e4da', '#2a3b55', '#e8e4da', '#7a1f24']), bev=0.004)
        yy += t + 0.004
    bx('binderlying', (0.3, 0.25, 0.05), (X0 + 0.22, KY1 - 0.2, 1.055), '#2a3b55', (0, 0, math.radians(8)), 0.004)
    # a plant by the cabinet, a bin, a printer on a stand at the front, a flag stand left out (no flags)
    cy('bigpot', 0.18, 0.4, (3.62, 2.6, 0.2), '#20262f', verts=20, r2=0.15)
    B._plant((3.62, 2.6, 0.4), rnd, 14, 0.55, 0.24, ['#3f7d2a', '#4a8f32', '#2e6a24'], up=(0.08, 0.6))
    cy('trash', 0.15, 0.38, (-0.05, 0.25, 0.19), '#20262f', verts=18, r2=0.17)
    bx('printstand', (0.6, 0.5, 0.7), (-2.4, -2.55, TZ + 0.35), '#3a4656', bev=0.01)
    bx('printer', (0.48, 0.4, 0.3), (-2.4, -2.55, TZ + 0.85), '#d8dadf', bev=0.02)
    bx('printout', (0.21, 0.25, 0.01), (-2.4, -2.38, TZ + 1.0), '#e8e4da', (math.radians(20), 0, 0), 0)
    glow(bx('printled', (0.03, 0.004, 0.01), (-2.25, -2.752, TZ + 0.92), '#3cff7a', bev=0), '#3cff7a', 1.0)
    # cable ramp across the walkway and a box of headsets by the step
    bx('ramp', (1.1, 0.14, 0.02), (-3.5, -0.2, 0.01), '#d8a020', bev=0.006)
    bx('headsetbox', (0.4, 0.3, 0.2), (-3.6, -2.7, 0.1), '#8a6a48', (0, 0, math.radians(8)), 0.008)

    # ---- light: dim cool fill, a faint row of downlights, the wall of screens (blue), the consoles' glow (teal),
    # the warm spot on the helmet
    w = bpy.context.scene.world; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = lin('#25324a'); bg.inputs[1].default_value = 8
    for x in (-2.5, 0.0, 2.5):
        light('SPOT', 'down%d' % int(x * 10), (x, -0.3, H - 0.05), '#c8d4ff', 30, aim=(0, 0.2, -1), spot_size=math.radians(70), spot_blend=0.8, shadow_soft_size=0.1)
    light('AREA', 'wall', (0, Y1 - 0.3, 1.85), '#1f6bff', 260, aim=(0, -1, -0.2), shape='RECTANGLE', size=7.0, size_y=1.8)
    light('AREA', 'frontrow', (-0.7, FYc + 0.05, 1.2), '#00c8b0', 70, aim=(0, -1, -0.3), shape='RECTANGLE', size=4.6, size_y=0.3)
    light('AREA', 'backrow', (-0.2, BYc + 0.05, TZ + 1.2), '#00c8b0', 70, aim=(0, -1, -0.3), shape='RECTANGLE', size=5.4, size_y=0.3)
    light('SPOT', 'helmet', (HX - 0.3, HY - 0.6, 2.8), '#ffb24a', 150, aim=(0.3, 0.6, -1.6), spot_size=math.radians(30), spot_blend=0.5, shadow_soft_size=0.08)

    finish_room('mission', (0.0, 0.2, 1.0), EXPO)


only = sys.argv[sys.argv.index('--') + 2:] if '--' in sys.argv else []
for fn in (lab, mission):
    if not only or fn.__name__ in only:
        T_START = __import__('time').time()
        fn()
