"""interior_hangar.py - the room behind the hangar door: an aircraft hangar bay (Room.js interior).

Run (Blender 4.5 LTS portable, unpacked in tools/blender/):
    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/interior_hangar.py -- world/models hangar

Writes world/models/interior-hangar.glb. Same method as interior_lab_mission.py (helpers copied from it): primitives in
code, Cycles light baked into a vertex colour (COLOR_0) and graded, one white material, no normals and no UVs.
Environment: INT_SAMPLES (default 192), INT_PREVIEW=<dir> (renders the corner camera's view), INT_EXPO_HANGAR.

The bay is 10 x 7.5 m round the origin (the other interiors are 8 x 6), walls 3.8 m, floor top at 0. Blender: X right,
Y back, Z up; walls at the back (+Y) and the left (-X), open toward the camera corner (+X, -Y = glTF +X, +Z).
Nodes (glTF names):
  Thing_drone     the quadcopter on the workbench, back wall left
  Thing_rack      the equipment rack with antennas and a yagi, back wall
  Thing_receiver  the navigation receiver box on the left-wall bench
  Thing_helmet    the flight helmet on its stand, left of the floor
  Thing_board     the notice board on the back wall
  Exit            the personnel door in the left wall, origin on the hinge, closed
  Focus           an empty at the orbit centre
  Static          everything else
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
X0, X1, Y0, Y1, H, T = -5.0, 5.0, -3.75, 3.75, 3.8, 0.2    # floor 10 x 7.5 m, walls 3.8 m high, 0.2 thick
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



# ------------------------------------------------------------------------------------------------ the hangar bay
YEL = '#f2c230'


def grow(o, k, pivot, yaw=0.0):
    """Turn o about pivot, then scale it by k about the same point (display pieces are drawn a little over size)."""
    turn(o, yaw, pivot)
    o.scale = (k, k, k)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.select_set(False)
    return o


def stripe(x0, y0, x1, y1, c=YEL, w=0.09, z=0.003):
    """A painted line on the floor between two points."""
    d = Vector((x1 - x0, y1 - y0, 0)); L = d.length
    return bx('paint', (L + (w if abs(d.x) < 1e-6 or abs(d.y) < 1e-6 else 0), w, 0.006), ((x0 + x1) / 2, (y0 + y1) / 2, z), c,
              (0, 0, math.atan2(d.y, d.x)), 0.0005)


def back_ribs(col, step=0.3):
    """Corrugated steel sheeting: thin ribs up the back and left walls above the block band."""
    x = X0 + 0.15
    while x < X1 - 0.05:
        bx('rib', (0.055, 0.02, H - 1.12), (x, Y1 - 0.01, 1.12 + (H - 1.12) / 2), col, bev=0.0)
        x += step
    y = Y0 + 0.15
    while y < Y1 - 0.05:
        if abs(y + 1.9) > 0.7:                                                  # not across the door's frame
            bx('rib', (0.02, 0.055, H - 1.12), (X0 + 0.01, y, 1.12 + (H - 1.12) / 2), col, bev=0.0)
        y += step


def block_band(c1, c2):
    """Concrete block courses to 1.1 m on the back and left walls."""
    for k in range(5):
        c = c1 if k % 2 == 0 else c2
        z = 0.11 + k * 0.22
        bx('block', (X1 - X0, 0.03, 0.208), ((X0 + X1) / 2, Y1 - 0.015, z), c, bev=0.003)
        for a, b in ((Y0, -2.42), (-1.38, Y1)):
            bx('block', (0.03, b - a, 0.208), (X0 + 0.015, (a + b) / 2, z), c, bev=0.003)


def hangar():
    global EXPO
    reset(); B._emats.clear()
    EXPO = float(os.environ.get('INT_EXPO_HANGAR', '3.0'))
    rnd = random.Random(5)
    wall, trim, edge = '#7d868b', '#2b3036', '#3a3d41'
    steel, steel2, dark, black = '#8d949b', '#4d545c', '#2a2e34', '#14161a'
    red, orange, cone = '#a82a22', '#e0701c', '#e8631a'

    # ---- floor: poured concrete slabs with control joints, then the paint
    tiles, x = [], X0
    while x < X1 - 0.01:
        w = min(2.5, X1 - x); y = Y0
        while y < Y1 - 0.01:
            d = min(2.5, Y1 - y)
            c = rnd.choice(['#74767a', '#6c6e72', '#787a7d', '#707276'])
            tiles.append(bx('slab', (w - 0.012, d - 0.012, 0.024), (x + w / 2, y + d / 2, -0.012), c, bev=0.002))
            y += d
        x += w
    join(tiles, 'floor')
    ex = shell(wall, trim, edge, -1.9, '#4f6b5c')
    ceiling()
    block_band('#5d6164', '#575b5e')
    back_ribs('#97a0a5')
    bx('yellowband', (X1 - X0, 0.032, 0.07), ((X0 + X1) / 2, Y1 - 0.016, 1.145), YEL, bev=0.003)
    bx('yellowband', (0.032, 5.05, 0.07), (X0 + 0.016, 1.225, 1.145), YEL, bev=0.003)
    # high windows: a strip of frosted panes in dark frames along both walls
    PANE = '#bcd4ee'
    for k in range(7):
        xx = -4.5 + k * 0.62
        if xx > -0.25:
            continue
        bx('winframe', (0.56, 0.03, 0.62), (xx, Y1 - 0.02, 3.12), '#20252b', bev=0.004)
        glow(bx('pane', (0.5, 0.012, 0.55), (xx, Y1 - 0.04, 3.12), PANE, bev=0), PANE, 0.3)
    for k in range(5):
        yy = -2.8 + k * 1.3
        if abs(yy + 1.9) < 0.8:
            continue
        bx('winframe', (0.03, 1.2, 0.62), (X0 + 0.02, yy, 3.12), '#20252b', bev=0.004)
        glow(bx('pane', (0.012, 1.14, 0.55), (X0 + 0.04, yy, 3.12), PANE, bev=0), PANE, 0.3)
    # roof steel above the walls: a purlin along each wall and the cable tray under it
    bx('purlin', (X1 - X0, 0.12, 0.2), ((X0 + X1) / 2, Y1 - 0.1, H - 0.1), '#3b4148', bev=0.006)
    bx('purlin', (0.12, Y1 - Y0, 0.2), (X0 + 0.1, 0, H - 0.1), '#3b4148', bev=0.006)
    bx('traybot', (X1 - X0 - 0.2, 0.32, 0.01), (0.0, Y1 - 0.26, 3.5), steel2, bev=0)
    for yy in (Y1 - 0.42, Y1 - 0.1):
        bx('trayside', (X1 - X0 - 0.2, 0.01, 0.07), (0.0, yy, 3.535), steel2, bev=0)
    for k, c in enumerate(['#14161a', '#2f6fd0', '#14161a', '#d8b22a', '#14161a', '#c8402e']):
        yy = Y1 - 0.4 + k * 0.05
        tube('traycable', [(X0 + 0.3, yy, 3.52), (-1.5, yy, 3.52), (2.0, yy + rnd.uniform(-0.01, 0.01), 3.525), (X1 - 0.3, yy, 3.52)], 0.01, c)

    # ---- the roll-up door on the back wall: slats, guides, the drum above, a hazard-striped head, a control box
    DX0, DX1, DZ = 1.55, 4.75, 3.15
    DXc = (DX0 + DX1) / 2
    bx('doorframe', (DX1 - DX0 + 0.3, 0.05, DZ + 0.15), (DXc, Y1 - 0.025, (DZ + 0.15) / 2), '#33383e', bev=0.006)
    sl = []
    for k in range(20):
        c = '#bcc2c6' if k % 2 == 0 else '#b2b8bd'
        sl.append(bx('slat', (DX1 - DX0, 0.045, 0.148), (DXc, Y1 - 0.075, 0.1 + k * 0.1525), c, bev=0.004))
    for k in range(4):
        sl.append(bx('doorlite', (0.5, 0.01, 0.1), (DX0 + 0.55 + k * 0.7, Y1 - 0.1, 2.5), '#101419', bev=0))
    join(sl, 'rollerdoor')
    for xx in (DX0 - 0.08, DX1 + 0.08):
        bx('guide', (0.14, 0.12, DZ + 0.15), (xx, Y1 - 0.08, (DZ + 0.15) / 2), '#4d545c', bev=0.008)
    bx('bottomseal', (DX1 - DX0, 0.07, 0.07), (DXc, Y1 - 0.09, 0.035), black, bev=0.01)
    bx('drum', (DX1 - DX0 + 0.5, 0.3, 0.34), (DXc, Y1 - 0.2, DZ + 0.3), '#4d545c', bev=0.02)
    cy('drumcap', 0.17, 0.12, (DX1 + 0.3, Y1 - 0.2, DZ + 0.3), '#2a2e34', rot=(0, math.pi / 2, 0), verts=14)
    for k in range(12):
        bx('hazard', (0.13, 0.03, 0.07), (DX0 + 0.1 + k * 0.255, Y1 - 0.05, DZ + 0.12), YEL if k % 2 == 0 else black, bev=0)
    bx('ctrlbox', (0.14, 0.07, 0.22), (DX0 - 0.35, Y1 - 0.05, 1.3), '#d8dadf', bev=0.01)
    for k, c in enumerate(('#2fbf5a', '#d62f2f', '#e8e8e2')):
        cy('ctrlbtn', 0.016, 0.014, (DX0 - 0.35, Y1 - 0.09, 1.38 - k * 0.07), c, rot=(math.pi / 2, 0, 0), verts=10, bev=0)
    for xx in (DX0 + 0.1, DXc, DX1 - 0.1):                                       # bollards in front of the door
        parts = [cy('bollard', 0.1, 0.9, (xx, 2.55, 0.45), YEL, verts=14)]
        for k in range(3):
            parts.append(cy('bollstripe', 0.102, 0.08, (xx, 2.55, 0.3 + k * 0.22), black, verts=14, bev=0))
        join(parts, 'bollard')

    # ---- painted lines: the aircraft's envelope, the door zone, the walkway, a dashed centre line
    for (a, b) in (((-2.6, -2.9), (2.6, -2.9)), ((2.6, -2.9), (2.6, 1.8)), ((2.6, 1.8), (-2.6, 1.8)), ((-2.6, 1.8), (-2.6, -2.9))):
        stripe(a[0], a[1], b[0], b[1], w=0.1)
    for k in range(5):
        stripe(0.0, -2.6 + k * 0.85, 0.0, -2.1 + k * 0.85, '#d9d6cc', 0.07)
    for k in range(13):                                                          # hazard hatching before the door
        bx('hatch', (0.55, 0.1, 0.006), (DX0 + 0.12 + k * 0.25, 2.95, 0.003), YEL, (0, 0, math.radians(45)), 0.0005)
    stripe(DX0 - 0.1, 2.62, DX1 + 0.1, 2.62, w=0.08)
    stripe(-4.0, -3.4, -4.0, 2.0, '#3e8a56', 0.14)                              # pedestrian walkway, left wall
    stripe(-3.75, -3.4, -3.75, 2.0, '#3e8a56', 0.03)
    for (px, py, rx_, ry_) in ((2.9, 1.9, 0.7, 0.4), (-3.0, 0.9, 0.55, 0.3), (-0.4, 2.1, 0.5, 0.25), (3.9, -1.0, 0.45, 0.3)):
        ball('stain', 1.0, (px, py, 0.003), '#4a4c4f', (rx_, ry_, 0.002), (0, 0, rnd.uniform(0, 3)), 12, 5)
    bx('drainframe', (4.0, 0.22, 0.01), (0.0, -3.3, 0.004), '#3a3d41', bev=0.001)
    for k in range(20):
        bx('drainbar', (0.04, 0.16, 0.012), (-1.9 + k * 0.2, -3.3, 0.006), '#1a1c20', bev=0)

    # ---- the left wall: a first-aid cabinet, the fire extinguisher, a clock over the door, a warning sign
    bx('aidbox', (0.12, 0.42, 0.42), (X0 + 0.06, -0.55, 1.4), '#2f8a4f', bev=0.012)
    bx('aidcross', (0.014, 0.28, 0.08), (X0 + 0.127, -0.55, 1.4), '#e8e8e2', bev=0)
    bx('aidcross', (0.014, 0.08, 0.28), (X0 + 0.127, -0.55, 1.4), '#e8e8e2', bev=0)
    cy('ext', 0.075, 0.46, (X0 + 0.11, -3.15, 0.55), red, verts=14, bev=0.01)
    cy('extneck', 0.03, 0.08, (X0 + 0.11, -3.15, 0.82), '#c9ccd0', verts=10, bev=0)
    bx('exthandle', (0.04, 0.12, 0.02), (X0 + 0.11, -3.15, 0.87), '#2a2e34', bev=0.003)
    tube('exthose', [(X0 + 0.13, -3.1, 0.83), (X0 + 0.2, -3.0, 0.7), (X0 + 0.17, -3.0, 0.5)], 0.011, '#14161a')
    bx('extbracket', (0.02, 0.16, 0.05), (X0 + 0.02, -3.15, 0.62), steel2, bev=0.004)
    bx('extsign', (0.012, 0.3, 0.3), (X0 + 0.01, -3.15, 1.5), red, bev=0.003)
    bx('extsignwhite', (0.014, 0.1, 0.18), (X0 + 0.012, -3.15, 1.5), '#e8e8e2', bev=0)
    cy('clock', 0.17, 0.04, (X0 + 0.03, -1.9, 2.75), '#14161a', rot=(0, math.pi / 2, 0), verts=24)
    cy('clockface', 0.15, 0.004, (X0 + 0.052, -1.9, 2.75), '#e8e4da', rot=(0, math.pi / 2, 0), verts=24, bev=0)
    bx('hand', (0.004, 0.012, 0.1), (X0 + 0.056, -1.88, 2.79), '#14161a', (-0.5, 0, 0), 0)
    bx('hand', (0.004, 0.01, 0.07), (X0 + 0.057, -1.93, 2.74), '#14161a', (1.7, 0, 0), 0)
    bx('warnsign', (0.012, 0.36, 0.36), (X0 + 0.01, 0.3, 1.9), YEL, (math.radians(45), 0, 0), 0.004)
    bx('warnglyph', (0.014, 0.05, 0.2), (X0 + 0.013, 0.3, 1.9), black, bev=0)

    # ---- workbench 1 on the back wall, left: the drone's bench
    BX0, BX1, BY0, BY1, BZ = -4.8, -2.15, 2.98, 3.72, 0.92
    BXc, BYc = (BX0 + BX1) / 2, (BY0 + BY1) / 2
    bx('benchtop', (BX1 - BX0, BY1 - BY0, 0.05), (BXc, BYc, BZ - 0.025), '#a8885a', bev=0.006)
    bx('benchfront', (BX1 - BX0, 0.03, 0.14), (BXc, BY0 + 0.015, BZ - 0.12), '#3f464d', bev=0.004)
    for xx in (BX0 + 0.04, BX1 - 0.04, BXc):
        for yy in (BY0 + 0.04, BY1 - 0.04):
            bx('benchleg', (0.05, 0.05, BZ - 0.05), (xx, yy, (BZ - 0.05) / 2), '#3f464d', bev=0.004)
    bx('benchshelf', (BX1 - BX0 - 0.1, BY1 - BY0 - 0.1, 0.03), (BXc, BYc, 0.25), '#6b4e32', bev=0.004)
    bx('benchrail', (BX1 - BX0 - 0.1, 0.04, 0.06), (BXc, BY0 + 0.05, 0.22), '#3f464d', bev=0.004)
    for k in range(3):                                                           # boxes under the bench
        bx('bin', (0.5, 0.4, 0.2), (BX0 + 0.5 + k * 0.62, BYc, 0.37), ['#2e5f9a', '#a63a2e', '#2e5f9a'][k], bev=0.02)
    # pegboard above with outlined tools, and a shelf of parts bins
    bx('pegboard', (BX1 - BX0, 0.025, 1.0), (BXc, Y1 - 0.0125, 1.85), '#414850', bev=0.004)
    tl = []
    tx = BX0 + 0.2
    for k in range(10):                                                          # wrenches in a row, long to short
        L = 0.34 - k * 0.022
        tl.append(bx('wrench', (0.035, 0.008, L), (tx + k * 0.065, Y1 - 0.034, 2.16 - L / 2), steel, bev=0.003))
        tl.append(bx('wrenchhead', (0.06, 0.008, 0.045), (tx + k * 0.065, Y1 - 0.034, 2.16 - L - 0.01), steel, bev=0.003))
    for k in range(6):                                                           # screwdrivers
        xx = tx + 0.8 + k * 0.05
        tl.append(rod('driver', (xx, Y1 - 0.04, 2.05), (xx, Y1 - 0.04, 1.8), 0.009, ['#c0392b', '#e0b020', '#2e5f9a'][k % 3], 8))
        tl.append(rod('drivershaft', (xx, Y1 - 0.04, 1.8), (xx, Y1 - 0.04, 1.7), 0.003, steel, 6))
    tl += [bx('pliers', (0.06, 0.008, 0.2), (tx + 1.2, Y1 - 0.034, 1.85), '#a63a2e', bev=0.003),
           bx('pliers', (0.06, 0.008, 0.2), (tx + 1.3, Y1 - 0.034, 1.85), '#e0b020', bev=0.003),
           bx('hammer', (0.015, 0.02, 0.28), (tx + 1.6, Y1 - 0.04, 1.75), '#6b4e32', bev=0.003),
           bx('hammerhead', (0.1, 0.03, 0.04), (tx + 1.6, Y1 - 0.04, 1.9), steel2, bev=0.004)]
    for k in range(3):
        tl.append(cy('tape', 0.05, 0.03, (tx + 1.85 + k * 0.1, Y1 - 0.05, 2.1), ['#d62f2f', '#e8e8e2', '#14161a'][k], rot=(math.pi / 2, 0, 0), verts=14))
    bx('partshelf', (BX1 - BX0, 0.22, 0.03), (BXc, Y1 - 0.12, 2.48), '#4d545c', bev=0.004)
    for k in range(12):
        c = ['#c0392b', '#2e5f9a', '#e0b020', '#3e8a56'][k % 4]
        bx('partsbin', (0.17, 0.2, 0.12), (BX0 + 0.14 + k * 0.215, Y1 - 0.12, 2.565), c, bev=0.01)
        bx('partslabel', (0.1, 0.006, 0.03), (BX0 + 0.14 + k * 0.215, Y1 - 0.22, 2.58), '#e8e8e2', bev=0)

    # the quadcopter (Thing_drone): carbon X-frame, motors, 2-blade props, a flight-controller stack, a battery with straps
    QX, QY, QZ = -3.25, 3.28, BZ + 0.055
    carbon, bell = '#1d1f23', '#c0392b'
    with grp('Thing_drone'):
        d = []
        d.append(bx('bplate', (0.2, 0.13, 0.008), (QX, QY, QZ), carbon, bev=0.004))
        d.append(bx('tplate', (0.18, 0.11, 0.008), (QX, QY, QZ + 0.05), carbon, bev=0.004))
        for a in range(4):
            ang = math.radians(45 + a * 90)
            u = Vector((math.cos(ang), math.sin(ang), 0))
            c = Vector((QX, QY, QZ)) + u * 0.17
            d.append(bx('arm', (0.34, 0.032, 0.012), tuple(c), carbon, (0, 0, ang), 0.004))
            m = Vector((QX, QY, QZ)) + u * 0.32
            d.append(cy('motor', 0.027, 0.034, (m.x, m.y, QZ + 0.024), '#3a3f46', verts=14))
            d.append(cy('bellcap', 0.028, 0.012, (m.x, m.y, QZ + 0.047), bell if a < 2 else '#2a6ad2', verts=14))
            d.append(bx('prop', (0.24, 0.026, 0.004), (m.x, m.y, QZ + 0.058), '#1a1b1d', (0, 0, ang + 0.6 + a), 0))
            d.append(cy('nut', 0.008, 0.012, (m.x, m.y, QZ + 0.066), '#aab0b8', verts=8, bev=0))
            lp = Vector((QX, QY, QZ)) + u * 0.12
            d.append(rod('leg', (lp.x, lp.y, QZ), (lp.x + u.x * 0.05, lp.y + u.y * 0.05, BZ + 0.006), 0.007, dark, 6))
            d.append(ball('foot', 0.013, (lp.x + u.x * 0.05, lp.y + u.y * 0.05, BZ + 0.012), dark, segs=8, rings=5))
        for a in range(4):
            ang = math.radians(a * 90 + 45)
            d.append(rod('standoff', (QX + math.cos(ang) * 0.065, QY + math.sin(ang) * 0.045, QZ), (QX + math.cos(ang) * 0.065, QY + math.sin(ang) * 0.045, QZ + 0.05), 0.004, '#c9ccd0', 6))
        d.append(bx('fc', (0.05, 0.05, 0.012), (QX, QY, QZ + 0.019), '#1f6a3a', bev=0.002))
        d.append(bx('esc', (0.07, 0.06, 0.01), (QX, QY, QZ + 0.032), '#262a30', bev=0.002))
        d.append(bx('battery', (0.15, 0.05, 0.042), (QX, QY, QZ + 0.079), '#2b4f9a', bev=0.008))
        d.append(bx('strap', (0.014, 0.058, 0.05), (QX - 0.035, QY, QZ + 0.08), orange, bev=0))
        d.append(bx('strap', (0.014, 0.058, 0.05), (QX + 0.035, QY, QZ + 0.08), orange, bev=0))
        d.append(bx('camera', (0.045, 0.03, 0.04), (QX, QY - 0.1, QZ + 0.03), '#2a2e34', bev=0.005))
        d.append(cy('lens', 0.014, 0.014, (QX, QY - 0.12, QZ + 0.03), '#0b0d11', rot=(math.pi / 2, 0, 0), verts=12, bev=0))
        d.append(rod('gpsmast', (QX + 0.05, QY + 0.04, QZ + 0.05), (QX + 0.05, QY + 0.04, QZ + 0.15), 0.004, carbon, 6))
        d.append(cy('gps', 0.03, 0.014, (QX + 0.05, QY + 0.04, QZ + 0.158), '#14161a', verts=16))
        for s_ in (-1, 1):
            d.append(rod('antenna', (QX + s_ * 0.05, QY + 0.06, QZ + 0.02), (QX + s_ * 0.1, QY + 0.14, QZ + 0.07), 0.0035, dark, 6))
        grow(join(d, 'dronebody'), 1.2, (QX, QY, BZ), math.radians(20))
    # beside the drone: spare props, a soldering station, a lipo bag, a mug, loose sheets
    for k in range(4):
        bx('spareprop', (0.24, 0.026, 0.004), (-4.1, 3.25, BZ + 0.004 + k * 0.005), '#1a1b1d', (0, 0, math.radians(20 + k * 38)), 0)
    bx('lipobag', (0.28, 0.2, 0.05), (-4.45, 3.35, BZ + 0.025), '#b5532a', bev=0.015)
    bx('lipobagflap', (0.28, 0.07, 0.01), (-4.45, 3.28, BZ + 0.055), '#7a3418', bev=0.003)
    bx('station', (0.16, 0.14, 0.08), (-2.55, 3.3, BZ + 0.04), '#2a2e34', bev=0.01)
    rod('iron', (-2.5, 3.2, BZ + 0.1), (-2.4, 3.0, BZ + 0.02), 0.007, '#14161a', 8)
    glow(bx('stdigit', (0.06, 0.004, 0.022), (-2.55, 3.226, BZ + 0.05), '#ff4a2a', bev=0), '#ff4a2a', 1.0)
    cy('mug', 0.04, 0.095, (-2.4, 3.55, BZ + 0.0475), '#e8e8e2', verts=16)
    for k in range(3):
        bx('paper', (0.21, 0.297, 0.003), (-2.9 + k * 0.01, 3.55, BZ + 0.002 + k * 0.003), '#dcd8cf', (0, 0, math.radians(-10 + k * 8)), 0.0005)
    cy('vise_base', 0.05, 0.06, (-4.7, 3.55, BZ + 0.03), '#a63a2e', verts=10)
    bx('vise', (0.14, 0.1, 0.09), (-4.7, 3.55, BZ + 0.1), '#a63a2e', bev=0.01)
    bx('visejaw', (0.04, 0.12, 0.05), (-4.64, 3.55, BZ + 0.14), steel2, bev=0.004)
    # the laptop, open, its screen a flat colour block (no text)
    bx('laptopbase', (0.34, 0.24, 0.02), (-3.8, 3.5, BZ + 0.01), '#4a5058', (0, 0, math.radians(-8)), 0.008)
    bx('laptopscreen', (0.34, 0.012, 0.22), (-3.79, 3.62, BZ + 0.13), '#14161a', (math.radians(-12), 0, math.radians(-8)), 0.004)
    glow(bx('laptopglass', (0.31, 0.004, 0.19), (-3.79, 3.61, BZ + 0.13), '#2a5f9a', (math.radians(-12), 0, math.radians(-8)), 0), '#2a5f9a', 0.7)

    # ---- red rolling tool chest on the left wall between the benches
    TCx, TCy = -4.62, 2.62
    bx('chest', (0.62, 0.62, 0.78), (TCx, TCy, 0.55), red, bev=0.012)
    bx('chesttop', (0.64, 0.64, 0.04), (TCx, TCy, 0.96), '#2a2e34', bev=0.006)
    for k in range(6):
        bx('drawer', (0.01, 0.58, 0.1 if k < 5 else 0.14), (TCx + 0.315, TCy, 0.24 + k * 0.115), '#8c2018', bev=0.003)
        bx('pull', (0.02, 0.3, 0.014), (TCx + 0.33, TCy, 0.27 + k * 0.115), '#c9ccd0', bev=0.003)
    for sx, sy in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        cy('caster', 0.045, 0.04, (TCx + sx * 0.25, TCy + sy * 0.25, 0.045), '#14161a', rot=(0, math.pi / 2, 0), verts=10)
    bx('toolboxtop', (0.45, 0.2, 0.2), (TCx, TCy, 1.06), '#2e5f9a', bev=0.015)
    bx('toolboxhandle', (0.3, 0.02, 0.02), (TCx, TCy, 1.2), '#14161a', bev=0.004)

    # ---- bench 2 on the left wall: the navigation receiver
    LX0, LX1, LY0, LY1 = -4.97, -4.22, 0.1, 2.1
    LXc, LYc = (LX0 + LX1) / 2, (LY0 + LY1) / 2
    bx('lbenchtop', (LX1 - LX0, LY1 - LY0, 0.045), (LXc, LYc, BZ - 0.0225), '#c9ccd0', bev=0.005)
    bx('lbenchmat', (LX1 - LX0 - 0.08, LY1 - LY0 - 0.12, 0.004), (LXc, LYc, BZ + 0.002), '#2f4d6b', bev=0.001)
    for yy in (LY0 + 0.04, LY1 - 0.04, LYc):
        for xx in (LX0 + 0.04, LX1 - 0.04):
            bx('lleg', (0.045, 0.045, BZ - 0.045), (xx, yy, (BZ - 0.045) / 2), steel2, bev=0.004)
    bx('lshelf', (LX1 - LX0 - 0.05, LY1 - LY0 - 0.06, 0.02), (LXc, LYc, 0.25), '#4d545c', bev=0.003)
    for k in range(2):
        bx('lcase', (0.5, 0.36, 0.22), (LXc, 0.6 + k * 0.7, 0.37), ['#14161a', '#e0b020'][k], bev=0.03)
    # the receiver (Thing_receiver): a rugged case with a screen, two knobs, a row of ports, a whip and a GPS puck
    RXc, RYc, RZ = -4.58, 1.38, BZ
    with grp('Thing_receiver'):
        r = []
        r.append(bx('rcase', (0.26, 0.4, 0.11), (RXc, RYc, RZ + 0.055), '#2a2e34', bev=0.02))
        r.append(bx('rbumperL', (0.27, 0.05, 0.12), (RXc, RYc - 0.19, RZ + 0.06), orange, bev=0.02))
        r.append(bx('rbumperR', (0.27, 0.05, 0.12), (RXc, RYc + 0.19, RZ + 0.06), orange, bev=0.02))
        r.append(bx('rface', (0.2, 0.3, 0.012), (RXc, RYc, RZ + 0.116), '#14161a', bev=0.004))
        r.append(bx('rscreen', (0.1, 0.15, 0.006), (RXc + 0.04, RYc - 0.03, RZ + 0.123), '#06140c', bev=0.002))
        for k in range(2):
            r.append(cy('rknob', 0.022, 0.025, (RXc - 0.06, RYc + 0.055 + k * 0.065, RZ + 0.13), '#8d939b', verts=12))
        for k in range(4):
            r.append(cy('rport', 0.011, 0.02, (RXc + 0.13, RYc - 0.1 + k * 0.065, RZ + 0.07), '#c9a24a', rot=(0, math.pi / 2, 0), verts=8, bev=0))
        r.append(cy('rant', 0.013, 0.05, (RXc - 0.04, RYc - 0.15, RZ + 0.14), '#14161a', verts=8, bev=0))
        r.append(rod('rwhip', (RXc - 0.04, RYc - 0.15, RZ + 0.16), (RXc - 0.04, RYc - 0.17, RZ + 0.52), 0.006, '#14161a', 8))
        r.append(ball('rwhiptip', 0.012, (RXc - 0.04, RYc - 0.17, RZ + 0.52), '#e8e2d6', segs=8, rings=5))
        r.append(bx('rhandle', (0.02, 0.2, 0.025), (RXc + 0.14, RYc, RZ + 0.15), '#14161a', bev=0.006))
        r.append(rod('rhandlepost', (RXc + 0.14, RYc - 0.09, RZ + 0.11), (RXc + 0.14, RYc - 0.09, RZ + 0.15), 0.008, '#14161a', 6))
        r.append(rod('rhandlepost', (RXc + 0.14, RYc + 0.09, RZ + 0.11), (RXc + 0.14, RYc + 0.09, RZ + 0.15), 0.008, '#14161a', 6))
        r.append(glow(bx('rglow', (0.095, 0.145, 0.003), (RXc + 0.04, RYc - 0.03, RZ + 0.127), '#3cff9a', bev=0), '#3cff9a', 0.9))
        r.append(ball('rgpspuck', 0.045, (RXc + 0.05, RYc + 0.45, RZ + 0.02), '#e8e8e2', (1, 1, 0.35), segs=14, rings=6))
        r.append(tube('gpscable', [(RXc + 0.05, RYc + 0.45, RZ + 0.02), (RXc - 0.02, RYc + 0.3, RZ + 0.01), (RXc - 0.05, RYc + 0.2, RZ + 0.07)], 0.004, '#14161a'))
        r.append(cy('magmount', 0.035, 0.02, (RXc + 0.12, RYc - 0.42, RZ + 0.01), '#14161a', verts=12))
        r.append(rod('magwhip', (RXc + 0.12, RYc - 0.42, RZ + 0.02), (RXc + 0.12, RYc - 0.42, RZ + 0.4), 0.004, '#14161a', 8))
        r.append(tube('magcoax', [(RXc + 0.12, RYc - 0.42, RZ + 0.02), (RXc + 0.1, RYc - 0.3, RZ + 0.01), (RXc + 0.02, RYc - 0.19, RZ + 0.06)], 0.004, '#14161a'))
        grow(join(r, 'receiver'), 1.4, (RXc, RYc, RZ))
    # loose items on bench 2: a clipboard, a multimeter, a coax spool
    bx('clipboard', (0.23, 0.31, 0.012), (-4.45, 0.55, BZ + 0.006), '#6b4e32', (0, 0, math.radians(-20)), 0.004)
    bx('clippaper', (0.2, 0.28, 0.003), (-4.45, 0.55, BZ + 0.013), '#dcd8cf', (0, 0, math.radians(-20)), 0.0005)
    bx('multimeter', (0.1, 0.17, 0.04), (-4.5, 1.9, BZ + 0.02), orange, (0, 0, math.radians(15)), 0.01)
    cy('spool', 0.11, 0.1, (-4.45, 0.95, BZ + 0.06), '#2a2e34', verts=18)
    cy('spoolcoax', 0.1, 0.06, (-4.45, 0.95, BZ + 0.06), '#14161a', verts=18, bev=0)

    # ---- the notice board (Thing_board): aluminium frame, cork, pinned sheets in colour, a chart with blocks
    BOx, BOz = -1.35, 1.6
    BWd, BHt = 1.4, 1.0
    with grp('Thing_board'):
        n = [bx('bframe', (BWd + 0.08, 0.04, BHt + 0.08), (BOx, Y1 - 0.02, BOz), '#a7acb2', bev=0.008),
             bx('bcork', (BWd, 0.02, BHt), (BOx, Y1 - 0.05, BOz), '#b98d57', bev=0.003)]
        pins = [('#e8e4da', -0.5, 0.22, 0.26, 0.34, 4), ('#e8e4da', -0.18, 0.28, 0.26, 0.34, -3), ('#f2c230', 0.12, 0.25, 0.26, 0.34, 2),
                ('#e8e4da', 0.42, 0.2, 0.26, 0.34, -5), ('#d4dce8', -0.42, -0.2, 0.34, 0.26, -2), ('#e8e4da', -0.02, -0.22, 0.26, 0.34, 3),
                ('#e8a08a', 0.3, -0.17, 0.24, 0.3, -4), ('#e8e4da', 0.56, -0.26, 0.2, 0.26, 6)]
        for c_, dx, dz, w_, h_, rr in pins:
            n.append(bx('sheet', (w_, 0.004, h_), (BOx + dx, Y1 - 0.062, BOz + dz), c_, (0, math.radians(rr), 0), 0.0005))
            n.append(cy('pin', 0.007, 0.01, (BOx + dx, Y1 - 0.07, BOz + dz + h_ / 2 - 0.03), ['#d62f2f', '#2e5f9a', '#2fbf5a'][int(abs(dx * 10)) % 3], rot=(math.pi / 2, 0, 0), verts=8, bev=0))
            if c_ == '#e8e4da':
                n.append(bx('sheethead', (w_ - 0.04, 0.005, 0.04), (BOx + dx, Y1 - 0.066, BOz + dz + h_ / 2 - 0.055), '#2e5f9a', (0, math.radians(rr), 0), 0))
                for k in range(4):
                    n.append(bx('sheetline', (w_ - 0.06 - (k % 2) * 0.05, 0.005, 0.01), (BOx + dx - (k % 2) * 0.02, Y1 - 0.066, BOz + dz + 0.03 - k * 0.045), '#8d939b', (0, math.radians(rr), 0), 0))
        n += [bx('chartwater', (0.18, 0.005, 0.12), (BOx - 0.54, Y1 - 0.068, BOz - 0.2), '#6a9ac8', (0, math.radians(-2), 0), 0),
              bx('chartland', (0.12, 0.005, 0.1), (BOx - 0.44, Y1 - 0.068, BOz - 0.18), '#8fb06a', (0, math.radians(-2), 0), 0),
              bx('stringtag', (0.07, 0.004, 0.1), (BOx + 0.62, Y1 - 0.066, BOz + 0.36), '#d62f2f', bev=0)]
        join(n, 'noticeboard')
    bx('boardshelf', (BWd + 0.08, 0.1, 0.02), (BOx, Y1 - 0.06, BOz - BHt / 2 - 0.08), steel2, bev=0.003)

    # ---- electrical panel between the rack and the door, conduit to the tray
    bx('panel', (0.4, 0.1, 0.62), (1.18, Y1 - 0.05, 1.5), '#b9bec3', bev=0.01)
    bx('paneldoor', (0.36, 0.012, 0.56), (1.18, Y1 - 0.104, 1.5), '#a3a8ae', bev=0.004)
    bx('panelhandle', (0.02, 0.02, 0.1), (1.34, Y1 - 0.116, 1.5), '#14161a', bev=0.004)
    glow(bx('panelled', (0.02, 0.006, 0.02), (1.05, Y1 - 0.112, 1.72), '#ff4a2a', bev=0), '#ff4a2a', 0.9)
    rod('conduit', (1.18, Y1 - 0.05, 1.81), (1.18, Y1 - 0.05, 3.5), 0.022, '#9aa0a8', 8)
    for k in range(3):
        bx('conduitclamp', (0.05, 0.03, 0.03), (1.18, Y1 - 0.045, 2.0 + k * 0.5), steel2, bev=0.004)

    # ---- the equipment rack (Thing_rack): 19 in frame, UPS, radios, receivers, switch and patch panel, antennas on top
    RK_X, RK_Y, RK_W, RK_D, RK_H = 0.4, 3.26, 0.6, 0.8, 2.0
    FY = RK_Y - RK_D / 2                                                         # front plane of the rack
    UH = 0.0445
    with grp('Thing_rack'):
        k_ = []
        for sx in (-1, 1):
            for sy in (-1, 1):
                k_.append(bx('post', (0.04, 0.04, RK_H), (RK_X + sx * (RK_W / 2 - 0.02), RK_Y + sy * (RK_D / 2 - 0.02), 0.1 + RK_H / 2), '#1a1d21', bev=0.005))
        for z in (0.1, 0.1 + RK_H):
            k_.append(bx('rkplate', (RK_W, RK_D, 0.03), (RK_X, RK_Y, z), '#23272c', bev=0.006))
        for sx in (-1, 1):
            k_.append(bx('rkside', (0.012, RK_D - 0.06, RK_H - 0.04), (RK_X + sx * (RK_W / 2 - 0.006), RK_Y, 0.1 + RK_H / 2), '#2a2e34', bev=0.003))
        k_.append(bx('rkback', (RK_W - 0.04, 0.012, RK_H - 0.04), (RK_X, RK_Y + RK_D / 2 - 0.006, 0.1 + RK_H / 2), '#1a1d21', bev=0.003))
        for sx in (-1, 1):
            k_.append(cy('rkfoot', 0.04, 0.08, (RK_X + sx * 0.24, RK_Y + 0.28, 0.04), '#14161a', verts=10))
            k_.append(cy('rkfoot', 0.04, 0.08, (RK_X + sx * 0.24, RK_Y - 0.28, 0.04), '#14161a', verts=10))

        def unit(z0, u, col, kind):
            h = u * UH - 0.004; zc = z0 + h / 2 + 0.002
            y_front = FY + 0.012
            k_.append(bx('uears', (RK_W - 0.02, 0.012, h), (RK_X, y_front, zc), col, bev=0.003))
            k_.append(bx('ubody', (0.45, 0.4, h - 0.01), (RK_X, y_front + 0.2, zc), '#1a1d21', bev=0.004))
            yf = y_front - 0.008
            if kind == 'ups':
                k_.append(bx('ubadge', (0.18, 0.006, 0.03), (RK_X - 0.12, yf, zc + 0.03), '#d8d8d2', bev=0))
                k_.append(glow(bx('upsdisp', (0.12, 0.004, 0.035), (RK_X + 0.1, yf, zc + 0.03), '#3cc8ff', bev=0), '#3cc8ff', 0.9))
                for j in range(5):
                    k_.append(bx('vent', (0.4, 0.004, 0.006), (RK_X, yf, zc - 0.03 - j * 0.014), '#0c0d10', bev=0))
            elif kind == 'switch':
                for j in range(24):
                    k_.append(bx('swport', (0.016, 0.006, 0.012), (RK_X - 0.2 + j * 0.0176, yf, zc + (0.008 if j % 2 else -0.008)), '#0c0d10', bev=0))
                    if j % 3 == 0:
                        k_.append(glow(bx('swled', (0.006, 0.004, 0.005), (RK_X - 0.2 + j * 0.0176, yf - 0.002, zc + (0.02 if j % 2 else -0.02)), '#3cff7a', bev=0), '#3cff7a', 0.9))
            elif kind == 'patch':
                for j in range(24):
                    k_.append(bx('ppport', (0.014, 0.008, 0.016), (RK_X - 0.2 + j * 0.0176, yf, zc), '#0c0d10', bev=0))
            elif kind == 'radio':
                k_.append(glow(bx('rdisp', (0.14, 0.004, 0.04), (RK_X - 0.1, yf, zc), '#ffb23c', bev=0), '#ffb23c', 0.9))
                for j in range(2):
                    k_.append(cy('rknob', 0.016, 0.014, (RK_X + 0.1 + j * 0.06, yf - 0.004, zc), '#8d939b', rot=(math.pi / 2, 0, 0), verts=10, bev=0))
                k_.append(bx('rconn', (0.03, 0.008, 0.03), (RK_X + 0.2, yf, zc), steel, bev=0))
            elif kind == 'sdr':
                cols = ['#3cff7a', '#ffb23c', '#3cff7a', '#3cc8ff']
                for j in range(4):
                    k_.append(bx('sdrport', (0.03, 0.01, 0.02), (RK_X - 0.17 + j * 0.05, yf - 0.002, zc + 0.01), steel, bev=0))
                    k_.append(glow(bx('sdrled', (0.008, 0.004, 0.006), (RK_X - 0.17 + j * 0.05, yf - 0.002, zc - 0.012), cols[j], bev=0), cols[j], 0.9))
                k_.append(bx('sdrlabel', (0.12, 0.004, 0.02), (RK_X + 0.12, yf, zc + 0.008), '#d8d8d2', bev=0))
            elif kind == 'pdu':
                for j in range(8):
                    k_.append(bx('outlet', (0.025, 0.008, 0.02), (RK_X - 0.17 + j * 0.05, yf, zc), '#d8d8d2', bev=0))
                k_.append(glow(bx('pduled', (0.01, 0.004, 0.01), (RK_X + 0.22, yf, zc), '#ff4a2a', bev=0), '#ff4a2a', 0.9))
            else:
                for j in range(3):
                    k_.append(bx('blankscrew', (0.01, 0.006, 0.01), (RK_X + (j - 1) * 0.2, yf, zc), '#8d939b', bev=0))
            return z0 + u * UH
        z = 0.12
        z = unit(z, 3, '#2a2e34', 'ups') + 0.001
        z = unit(z, 1, '#2a2e34', 'blank')
        z = unit(z, 2, '#3a3f46', 'radio')
        z = unit(z, 1, '#2a2e34', 'blank')
        z = unit(z, 1, '#3a3f46', 'sdr')
        z = unit(z, 1, '#3a3f46', 'sdr')
        z = unit(z, 1, '#2a2e34', 'blank')
        z = unit(z, 1, '#3a3f46', 'switch')
        z = unit(z, 1, '#2a2e34', 'patch')
        z = unit(z, 2, '#3a3f46', 'radio')
        z = unit(z, 1, '#2a2e34', 'pdu')
        z = unit(z, 4, '#2a2e34', 'blank')
        # a shelf with a boxed radio
        k_.append(bx('rkshelf', (0.5, 0.42, 0.012), (RK_X, FY + 0.22, z + 0.02), '#2a2e34', bev=0.003))
        k_.append(bx('shelfradio', (0.3, 0.2, 0.11), (RK_X - 0.05, FY + 0.22, z + 0.083), '#d8a020', bev=0.012))
        k_.append(glow(bx('shelfled', (0.012, 0.004, 0.012), (RK_X + 0.07, FY + 0.12, z + 0.1), '#3cff7a', bev=0), '#3cff7a', 0.9))
        # patch cords from the panel, hanging down the front
        for k in range(5):
            xx = RK_X - 0.17 + k * 0.08
            k_.append(tube('patch', [(xx, FY - 0.004, 1.05), (xx + 0.02, FY - 0.04, 1.0), (xx + 0.04, FY - 0.04, 0.9), (xx + 0.1, FY - 0.02, 0.7)], 0.004, ['#2f6fd0', '#d8b22a', '#c8402e', '#2fbf5a', '#d8d8d2'][k], res=2, round_=0))
        # on top: whips on a ground plate, a mast with a six-element yagi pointing out of the bay, coax to the tray
        top = 0.1 + RK_H + 0.015
        k_.append(bx('antplate', (0.5, 0.4, 0.01), (RK_X, RK_Y, top + 0.005), '#9aa0a8', bev=0.002))
        for k, (ax, ay, hh) in enumerate(((-0.17, -0.1, 0.5), (0.0, -0.12, 0.35), (0.17, -0.1, 0.5), (-0.1, 0.12, 0.28))):
            k_.append(cy('antbase', 0.025, 0.04, (RK_X + ax, RK_Y + ay, top + 0.03), '#14161a', verts=10))
            k_.append(rod('whip', (RK_X + ax, RK_Y + ay, top + 0.05), (RK_X + ax, RK_Y + ay, top + 0.05 + hh), 0.005, '#14161a' if k % 2 else '#c9ccd0', 6))
        mx, my = RK_X + 0.2, RK_Y + 0.12
        k_.append(rod('mast', (mx, my, top), (mx, my, top + 0.85), 0.018, '#9aa0a8', 8))
        yz = top + 0.8
        k_.append(rod('boom', (mx, my - 0.5, yz), (mx, my + 0.35, yz), 0.012, '#c9ccd0', 8))
        for j in range(6):
            yy = my - 0.46 + j * 0.15
            L = 0.52 - (0.035 * j if j else -0.04)
            k_.append(rod('element', (mx - L / 2, yy, yz), (mx + L / 2, yy, yz), 0.005, '#d8dadf', 6))
        k_.append(bx('yagibox', (0.07, 0.07, 0.06), (mx, my - 0.35, yz + 0.04), '#14161a', bev=0.008))
        for ax, ay in ((-0.17, -0.1), (0.17, -0.1)):
            k_.append(tube('coax', [(RK_X + ax, RK_Y + ay, top + 0.05), (RK_X + ax * 0.8, RK_Y + 0.2, top + 0.9), (RK_X + ax * 0.6, Y1 - 0.25, 3.45)], 0.006, '#14161a', res=2))
        join(k_, 'rackbody')

    # ---- the flight helmet on its stand (Thing_helmet)
    HX, HY = -3.7, -2.5
    HZ = 1.3
    with grp('Thing_helmet'):
        h = [cy('hbase', 0.27, 0.035, (HX, HY, 0.0175), '#3a3f46', verts=20, bev=0.006)]
        h.append(cy('hbasering', 0.2, 0.03, (HX, HY, 0.05), '#2a2e34', verts=18, bev=0.004))
        h.append(rod('hpole', (HX, HY, 0.05), (HX, HY, HZ - 0.12), 0.022, '#8d939b', 10))
        h.append(cy('hcollar', 0.035, 0.05, (HX, HY, 0.5), '#14161a', verts=10))
        h.append(ball('hhead', 0.1, (HX, HY, HZ - 0.06), '#2a2e34', (1, 1.1, 1), segs=14, rings=8))
        h.append(ball('hshell', 0.158, (HX, HY, HZ + 0.02), '#d7d9d2', (0.95, 1.12, 0.98), segs=24, rings=14))
        h.append(ball('hnape', 0.13, (HX, HY + 0.05, HZ - 0.08), '#cfd1ca', (0.95, 1.0, 0.8), segs=16, rings=8))
        h.append(ball('hvisor', 0.168, (HX, HY - 0.03, HZ + 0.0), '#1b1812', (0.9, 1.05, 0.62), segs=24, rings=12))
        h.append(bx('hvisorrim', (0.29, 0.02, 0.012), (HX, HY - 0.155, HZ + 0.088), '#8d939b', bev=0.004))
        for s_ in (-1, 1):
            h.append(cy('hearcup', 0.058, 0.05, (HX + s_ * 0.165, HY + 0.01, HZ - 0.08), '#14161a', rot=(0, math.pi / 2, 0), verts=14))
            h.append(cy('hearshell', 0.05, 0.02, (HX + s_ * 0.19, HY + 0.01, HZ - 0.08), '#4a5058', rot=(0, math.pi / 2, 0), verts=14))
            h.append(bx('hstrap', (0.015, 0.012, 0.13), (HX + s_ * 0.075, HY - 0.075, HZ - 0.15), '#2a2e34', (0.2, 0, s_ * 0.2), 0.003))
        h.append(bx('hchin', (0.12, 0.03, 0.02), (HX, HY - 0.15, HZ - 0.23), '#2a2e34', bev=0.005))
        h.append(ball('hmask', 0.08, (HX, HY - 0.12, HZ - 0.19), '#1a1b1d', (1.0, 0.75, 0.85), segs=14, rings=8))
        h.append(cy('hmaskport', 0.025, 0.04, (HX, HY - 0.19, HZ - 0.19), '#8d939b', rot=(math.pi / 2, 0, 0), verts=10))
        h.append(rod('hmic', (HX + 0.16, HY - 0.03, HZ - 0.13), (HX + 0.08, HY - 0.15, HZ - 0.19), 0.005, '#14161a', 6))
        h.append(tube('hhose', [(HX - 0.07, HY - 0.15, HZ - 0.22), (HX - 0.2, HY - 0.15, HZ - 0.45), (HX - 0.14, HY - 0.08, HZ - 0.7)], 0.011, '#262a2e', res=3, round_=1))
        h.append(tube('hcord', [(HX - 0.19, HY + 0.01, HZ - 0.1), (HX - 0.3, HY + 0.1, HZ - 0.4), (HX - 0.2, HY + 0.3, 0.05)], 0.006, '#14161a', res=3, round_=0))
        h.append(bx('hvisorlatch', (0.05, 0.02, 0.025), (HX, HY - 0.16, HZ + 0.1), '#c9ccd0', bev=0.004))
        hb = join(h, 'helmetbody')
        grow(hb, 1.35, (HX, HY, 0), math.radians(40))
    bx('flightbag', (0.4, 0.2, 0.22), (HX - 0.55, HY - 0.5, 0.11), '#4a5238', (0, 0, math.radians(30)), 0.04)
    bx('bagpocket', (0.2, 0.02, 0.1), (HX - 0.45, HY - 0.58, 0.11), '#3a4130', (0, 0, math.radians(30)), 0.01)

    # ---- floor props: the ground power unit, a tyre stack, chocks and cones, a creeper, drums
    GX, GY = 3.5, 0.6
    gr = math.radians(14)
    gp = [bx('gpu', (0.9, 0.55, 0.62), (GX, GY, 0.55), '#e0a81c', (0, 0, gr), 0.04),
          bx('gputop', (0.92, 0.57, 0.05), (GX, GY, 0.89), '#2a2e34', (0, 0, gr), 0.01),
          bx('gpuvent', (0.02, 0.4, 0.28), (GX - 0.46, GY - 0.04, 0.6), black, (0, 0, gr), 0.004),
          rod('gpuhandle', (GX + 0.4, GY - 0.35, 0.8), (GX + 0.95, GY - 0.7, 0.4), 0.02, '#2a2e34', 8),
          rod('gpuhandle', (GX + 0.5, GY - 0.2, 0.8), (GX + 1.0, GY - 0.52, 0.4), 0.02, '#2a2e34', 8),
          bx('gpuband', (0.94, 0.58, 0.04), (GX, GY, 0.7), black, (0, 0, gr), 0.01)]
    for sy in (-1, 1):
        gp.append(cy('gpuwheel', 0.15, 0.09, (GX - 0.15, GY + sy * 0.34, 0.15), '#14161a', rot=(math.pi / 2, 0, gr), verts=16))
    gp.append(tube('gpucable', [(GX + 0.1, GY + 0.28, 0.85), (GX + 0.4, GY + 0.45, 0.4), (GX + 0.9, GY + 0.4, 0.03), (GX + 1.2, GY + 0.1, 0.03)], 0.03, '#14161a', res=3, round_=1))
    gp.append(bx('gpuplug', (0.1, 0.1, 0.1), (GX + 1.2, GY + 0.1, 0.07), '#2a2e34', bev=0.015))
    join(gp, 'gpu')
    for k in range(3):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.3, minor_radius=0.11, major_segments=20, minor_segments=8, location=(4.25, -1.55, 0.11 + k * 0.2))
        B.finish(bpy.context.active_object, '#1a1b1d', 'tyre', smooth=1.2)
        cy('rim', 0.19, 0.03, (4.25, -1.55, 0.11 + k * 0.2), '#8d939b', verts=14, bev=0)
    for k, (cx_, cy_) in enumerate(((-2.8, -3.2), (2.8, -3.2), (2.8, 2.0), (-2.8, 2.0))):
        parts = [cy('conebase', 0.2, 0.025, (cx_, cy_, 0.0125), '#14161a', verts=4, bev=0.003),
                 cy('cone', 0.15, 0.6, (cx_, cy_, 0.31), cone, verts=12, bev=0.002, r2=0.03),
                 cy('conestripe', 0.095, 0.08, (cx_, cy_, 0.36), '#e8e8e2', verts=12, bev=0, r2=0.082)]
        join(parts, 'cone')
    for k in range(2):
        cw = [bx('chock', (0.3, 0.2, 0.17), (1.2 + k * 0.5, -2.72, 0.085), YEL, (0, 0, math.radians(8 - k * 16)), 0.01),
              rod('chockrope', (1.2 + k * 0.5, -2.82, 0.14), (0.7 + k * 0.5, -2.95, 0.02), 0.008, '#14161a', 6)]
        join(cw, 'chock')
    cr = [bx('creeper', (0.45, 0.9, 0.06), (-0.55, -3.0, 0.085), '#2e5f9a', (0, 0, math.radians(-25)), 0.015)]
    for sx, sy in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        cr.append(ball('creepwheel', 0.035, (-0.55 + sx * 0.15, -3.0 + sy * 0.38, 0.035), black, segs=8, rings=5))
    join(cr, 'creeper')
    for k in range(2):                                                           # oil drums by the roll-up door
        yk = 1.5 + k * 0.62
        c1, c2 = ('#2e5f9a', '#1d3f6a') if k == 0 else ('#a63a2e', '#6a241c')
        cy('drum', 0.28, 0.88, (4.55, yk, 0.44), c1, verts=18)
        cy('drumring', 0.285, 0.03, (4.55, yk, 0.3), c2, verts=18, bev=0)
        cy('drumring', 0.285, 0.03, (4.55, yk, 0.6), c2, verts=18, bev=0)
        cy('drumcap', 0.1, 0.03, (4.55, yk, 0.885), '#14161a', verts=12, bev=0)
    # a propeller blade hung on the left wall front end
    join([bx('propblade', (0.14, 0.02, 1.1), (X0 + 0.14, -3.0, 2.5), '#2a2e34', (0, 0, 0), 0.01),
          bx('propbladetip', (0.14, 0.022, 0.1), (X0 + 0.14, -3.0, 3.0), YEL, bev=0.004)], 'propblade')

    # ---- a piston engine on a shop stand: crankcase, four finned cylinders, exhaust, prop flange
    EX, EY = -0.9, -1.0
    ea = math.radians(25)
    es = []
    for sy in (-1, 1):
        es.append(bx('eframe', (0.9, 0.06, 0.06), (EX, EY + sy * 0.3, 0.14), '#2e5f9a', bev=0.008))
    es.append(bx('ecross', (0.06, 0.66, 0.06), (EX - 0.35, EY, 0.14), '#2e5f9a', bev=0.008))
    es.append(bx('ecross', (0.06, 0.66, 0.06), (EX + 0.35, EY, 0.14), '#2e5f9a', bev=0.008))
    for sx in (-1, 1):
        es.append(bx('eupright', (0.06, 0.06, 0.62), (EX + sx * 0.35, EY, 0.45), '#2e5f9a', bev=0.008))
        for sy in (-1, 1):
            es.append(cy('ecaster', 0.04, 0.04, (EX + sx * 0.4, EY + sy * 0.3, 0.04), '#14161a', rot=(0, math.pi / 2, 0), verts=10))
    es.append(bx('eclamp', (0.7, 0.1, 0.05), (EX, EY, 0.78), '#2e5f9a', bev=0.008))
    es.append(bx('crankcase', (0.5, 0.3, 0.26), (EX, EY, 0.95), '#7a7f86', bev=0.02))
    for sx in (-1, 1):
        for sy in (-1, 1):
            cyl_y = EY + sy * 0.27
            es.append(cy('cylinder', 0.075, 0.24, (EX + sx * 0.14, cyl_y, 0.95), '#3a3d42', rot=(math.pi / 2, 0, 0), verts=14))
            for f in range(4):
                es.append(cy('fin', 0.095, 0.012, (EX + sx * 0.14, EY + sy * (0.2 + f * 0.05), 0.95), '#4a4e54', rot=(math.pi / 2, 0, 0), verts=14, bev=0))
            es.append(bx('rocker', (0.12, 0.06, 0.08), (EX + sx * 0.14, EY + sy * 0.4, 0.95), '#2a2e34', bev=0.01))
            es.append(tube('exhaust', [(EX + sx * 0.14, EY + sy * 0.34, 0.9), (EX + sx * 0.2, EY + sy * 0.42, 0.74), (EX + sx * 0.22, EY + sy * 0.3, 0.64), (EX + sx * 0.0, EY + sy * 0.18, 0.62)], 0.022, '#6b4a30', res=3, round_=1))
    es.append(cy('flange', 0.07, 0.05, (EX - 0.3, EY, 0.95), '#c9ccd0', rot=(0, math.pi / 2, 0), verts=14))
    es.append(cy('spinner', 0.05, 0.08, (EX - 0.36, EY, 0.95), '#8d939b', rot=(0, math.pi / 2, 0), verts=12, r2=0.015))
    es.append(bx('magneto', (0.1, 0.1, 0.1), (EX + 0.3, EY, 0.98), '#2a2e34', bev=0.01))
    es.append(bx('airbox', (0.2, 0.16, 0.08), (EX + 0.05, EY, 1.12), '#2a2e34', bev=0.015))
    join(es, 'engine')
    turn(bpy.data.objects['engine'], ea, (EX, EY, 0))

    # ---- light: dim cool fill, daylight from the high windows, work lights over the benches and the rack, a warm spot on the helmet
    w = bpy.context.scene.world; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = lin('#2a3548'); bg.inputs[1].default_value = 6
    light('AREA', 'winback', (-2.6, Y1 - 0.45, 3.2), '#cfe0ff', 200, aim=(0, -0.7, -0.7), shape='RECTANGLE', size=5.0, size_y=0.7)
    light('AREA', 'winleft', (X0 + 0.45, 0.0, 3.2), '#cfe0ff', 160, aim=(0.7, 0, -0.7), shape='RECTANGLE', size=0.7, size_y=5.0)
    for x_, y_ in ((-3.0, 2.2), (0.0, 1.0), (3.0, 0.6), (-1.5, -1.5)):
        light('SPOT', 'high%d%d' % (int(x_ * 10), int(y_ * 10)), (x_, y_, H - 0.1), '#fff1d6', 220, aim=(0, 0, -1), spot_size=math.radians(85), spot_blend=0.85, shadow_soft_size=0.15)
    light('AREA', 'bench', (-3.5, BY0 + 0.1, 2.0), '#fff4de', 90, aim=(0, 0.5, -1), shape='RECTANGLE', size=2.6, size_y=0.3)
    light('SPOT', 'helmet', (HX + 1.1, HY - 1.2, 3.0), '#ffb86a', 220, aim=(-0.4, 0.55, -1.7), spot_size=math.radians(28), spot_blend=0.5, shadow_soft_size=0.1)
    light('AREA', 'rack', (RK_X, FY - 0.5, 2.4), '#9fc8ff', 40, aim=(0, 0.4, -0.7), shape='RECTANGLE', size=0.8, size_y=0.8)
    finish_room('hangar', (0.0, 0.3, 1.0), EXPO)


only = sys.argv[sys.argv.index('--') + 2:] if '--' in sys.argv else []
for fn in (hangar,):
    if not only or fn.__name__ in only:
        T_START = __import__('time').time()
        fn()
