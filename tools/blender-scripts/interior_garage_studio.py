"""interior_garage_studio.py - the garage and the studio you walk into from their doors (Room.js interiors).

Run (Blender 4.5 LTS portable, unpacked in tools/blender/):
    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/interior_garage_studio.py -- world/models [garage studio]

Writes world/models/interior-garage.glb and interior-studio.glb. Same method as the cabin room (bake_models.room):
primitives in code, Cycles light baked into the vertex colours (COLOR_0), graded, one white material; Room.js draws
them unlit. Env: INTERIOR_SAMPLES (default 160), INTERIOR_PREVIEW=<dir> renders the exported GLB unlit from the room
camera's corner (wide and close) and prints its luminance.

Each room is 8 x 6 m around the origin, floor top at 0, walls at the back (Blender +Y, glTF -Z) and the left (Blender
-X, glTF -X), open toward the camera corner (glTF +X +Z). Nodes (glTF names):
  Room            every static prop, one mesh
  Thing_<key>     each usable thing, its own mesh, origin at its bounds' centre
                  garage: drone, bench, board  ·  studio: desk, screen, board
  Face_screen     (studio) child of Thing_screen: the big screen's face, 1.9 x 1.07 m, UVs 0..1 (glTF flipY false),
                  facing glTF +X; baked with assets/world-hero.webp so its colours are the island
  Exit            the door leaf you leave by, origin on its hinge (bottom of the hinge edge); it swings about glTF Y
  Focus           an empty at the orbit centre
The glTF boxes Room.js needs are printed as INTERIOR lines.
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


# ================================================================================================ the garage
def garage():
    """A drone workshop in a block-walled garage: the quadcopter on the workbench (drone), the Pi logger's
    electronics corner at the bench's right end (bench), the tool pegboard over the bench (board), a sectional roll-up
    door in the left wall letting cool daylight in through its windows, a steel side door out (Exit)."""
    start()
    rnd = random.Random(11)
    H = 3.2
    block, mortar, cap, slabc = '#78808b', '#40454d', '#2a2e33', '#34312e'
    concrete, steel, dark, dark2 = '#5f5b56', '#8a9098', '#1c1e21', '#2c2f33'
    wood, red, yellow, orange, carbon, paper = '#a8794a', '#b3241c', '#e8b517', '#ff6a13', '#222428', '#e8e2d6'
    DOOR = (1.75, 2.7)                                     # the exit in the back wall
    RU = (-2.2, 0.6, 2.62)                                  # the roll-up door in the left wall: y0, y1, height
    shell(H, block, cap, slabc, holes_back=[(DOOR[0], DOOR[1], 0, 2.12)], holes_left=[(RU[0], RU[1], 0, RU[2])])
    blocks('x', Y1, X0, X1, H, mortar, [(DOOR[0] - 0.08, DOOR[1] + 0.08, 0, 2.2)])
    blocks('y', X0, Y0, Y1, H, mortar, [(RU[0] - 0.12, RU[1] + 0.12, 0, RU[2] + 0.1)])
    bx('gfloor', (X1 - X0, Y1 - Y0, 0.04), (0, 0, -0.02), concrete, bev=0)['step'] = 0.08
    post_floor('gfloor', stains=[(-2.6, -0.6, 0.55, 0.38, 0.55), (-2.1, -1.4, 0.3, 0.22, 0.62), (-1.0, 2.2, 0.5, 0.25, 0.72),
                                 (0.9, 1.9, 0.22, 0.16, 0.6), (2.2, -1.2, 0.35, 0.28, 0.8), (-3.0, 0.3, 0.25, 0.4, 0.66)])
    for x in (-1.3, 1.4):                                    # saw-cut control joints
        bx('joint', (0.012, Y1 - Y0, 0.002), (x, 0, 0.001), '#4a4743', bev=0)
    bx('joint', (X1 - X0, 0.012, 0.002), (0, 0.0, 0.001), '#4a4743', bev=0)
    bx('drain', (0.22, 0.22, 0.004), (0.25, -0.75, 0.002), '#3b3a38', bev=0)
    for k in range(5):
        bx('slot', (0.16, 0.012, 0.002), (0.25, -0.83 + k * 0.04, 0.005), '#1a1918', bev=0)

    # ---- the sectional roll-up door: four sections, the top one with windows; tracks, torsion spring, pull rope
    dx = X0 - 0.06
    yc, wd = (RU[0] + RU[1]) / 2, RU[1] - RU[0] + 0.1
    sec = (RU[2] - 0.02) / 4
    door_c, door_p = '#bfc3c7', '#aeb2b6'
    ww = (wd - 0.24) / 4 - 0.14                                # window width
    wys = [RU[0] + 0.12 + (j + 0.5) * (wd - 0.24) / 4 - 0.05 for j in range(4)]
    for k in range(4):
        z0 = 0.02 + k * sec
        if k < 3:
            bx('section', (0.05, wd, sec - 0.012), (dx, yc, z0 + sec / 2), door_c, bev=0.006)
            for y in wys:
                bx('emboss', (0.012, (wd - 0.24) / 4 - 0.08, sec - 0.2), (dx + 0.03, y, z0 + sec / 2), door_p, bev=0.004)
            continue
        wz0, wz1 = z0 + 0.14, z0 + sec - 0.14                   # the top section: rails and stiles round four windows
        bx('section', (0.05, wd, wz0 - z0), (dx, yc, (z0 + wz0) / 2), door_c, bev=0)
        bx('section', (0.05, wd, z0 + sec - 0.012 - wz1), (dx, yc, (wz1 + z0 + sec - 0.012) / 2), door_c, bev=0)
        for p, q in spans(yc - wd / 2, yc + wd / 2, [(y - ww / 2, y + ww / 2) for y in wys]):
            bx('stile', (0.05, q - p, wz1 - wz0), (dx, (p + q) / 2, (wz0 + wz1) / 2), door_c, bev=0)
        for y in wys:
            g = bx('glass', (0.006, ww, wz1 - wz0), (dx, y, (wz0 + wz1) / 2), '#bcd7f5', bev=0)
            B._glow(g, '#a9cbff', 3.0); g.visible_shadow = False
    bx('seal', (0.06, wd, 0.02), (dx, yc, 0.01), dark, bev=0)
    bx('handle', (0.03, 0.14, 0.03), (dx + 0.04, yc, 0.3), steel, bev=0.004)
    bx('lock', (0.02, 0.05, 0.08), (dx + 0.035, yc, 1.0), steel, bev=0.004)
    rod('rope', (dx + 0.05, yc + 0.6, 0.05 + sec), (dx + 0.06, yc + 0.6, 0.6), 0.005, '#c8b89a', 6)
    ball('ropeknob', 0.03, (dx + 0.06, yc + 0.6, 0.58), '#c8b89a')
    for y in (RU[0] - 0.08, RU[1] + 0.08):
        bx('track', (0.06, 0.04, RU[2] + 0.1), (X0 + 0.04, y, (RU[2] + 0.1) / 2), steel, bev=0)
        bx('bracket', (0.1, 0.1, 0.2), (X0 + 0.06, y, RU[2] + 0.2), dark2, bev=0.004)
    rod('torsion', (X0 + 0.1, RU[0] - 0.15, RU[2] + 0.32), (X0 + 0.1, RU[1] + 0.15, RU[2] + 0.32), 0.016, dark2, 10)
    for y in (yc - 0.35, yc + 0.35):
        cy('spring', 0.05, 0.5, (X0 + 0.1, y, RU[2] + 0.32), '#3a3d40', rot=(math.pi / 2, 0, 0), verts=14)
    for y in (RU[0] - 0.12, RU[1] + 0.12):
        cy('drum', 0.07, 0.05, (X0 + 0.1, y, RU[2] + 0.32), dark2, rot=(math.pi / 2, 0, 0), verts=14)
    # ---- wire shelving against the left wall, behind the roll-up door: totes, LiPo bags, bins, boxes
    SX0, SX1, SY0, SY1 = X0 + 0.02, X0 + 0.52, 1.15, 2.65
    L = (0.12, 0.62, 1.12, 1.62)
    shelf_unit(SX0, SX1, SY0, SY1, L, '#6f757c', '#7d838a')
    for k, y in enumerate((SY0 + 0.38, SY1 - 0.38)):
        bx('tote', (0.44, 0.66, 0.34), (SX0 + 0.25, y, L[0] + 0.18), '#24262a', bev=0.02)
        bx('lid', (0.47, 0.7, 0.05), (SX0 + 0.25, y, L[0] + 0.37), yellow, bev=0.012)
    for k in range(3):
        bx('lipobag', (0.22, 0.13, 0.09), (SX0 + 0.22, SY0 + 0.2 + k * 0.17, L[1] + 0.06), '#a8281f' if k != 1 else '#c23a1a', rot=(0, 0, math.radians(rnd.uniform(-8, 8))), bev=0.02)
    bx('ammocan', (0.3, 0.16, 0.19), (SX0 + 0.22, SY0 + 0.78, L[1] + 0.105), '#4b5a2c', bev=0.01)
    rod('canhandle', (SX0 + 0.12, SY0 + 0.78, L[1] + 0.21), (SX0 + 0.32, SY0 + 0.78, L[1] + 0.21), 0.008, dark, 6)
    bx('charger', (0.2, 0.16, 0.08), (SX0 + 0.25, SY0 + 1.15, L[1] + 0.05), dark, bev=0.01)
    g = bx('chargerled', (0.004, 0.06, 0.02), (SX0 + 0.352, SY0 + 1.15, L[1] + 0.06), '#22ff66', bev=0); B._glow(g, '#22ff66', 6)
    bx('chargerbox', (0.24, 0.2, 0.06), (SX0 + 0.24, SY0 + 1.36, L[1] + 0.04), '#3d6fb0', bev=0.006)
    for k in range(4):
        c = ('#cfc8b8', '#2d5fa8', '#cfc8b8', '#b8402a')[k]
        bx('bin', (0.36, 0.3, 0.2), (SX0 + 0.22, SY0 + 0.2 + k * 0.34, L[2] + 0.11), c, bev=0.012)
        for j in range(3):
            bx('part', (0.05, 0.05, 0.03), (SX0 + 0.16 + j * 0.06, SY0 + 0.2 + k * 0.34, L[2] + 0.22), rnd.choice([orange, carbon, '#7d838a', yellow]), bev=0)
    for k in range(3):
        bx('dronebox', (0.42, 0.42, 0.18), (SX0 + 0.23, SY0 + 0.28 + k * 0.46, L[3] + 0.1 + (k % 2) * 0.0), '#a7825a', rot=(0, 0, math.radians(rnd.uniform(-5, 5))), bev=0.01)
        bx('tape', (0.42, 0.05, 0.004), (SX0 + 0.23, SY0 + 0.28 + k * 0.46, L[3] + 0.192), '#c9a877', bev=0)
    torus('cable', 0.12, 0.022, (SX0 + 0.24, SY0 + 0.5, L[3] + 0.31), orange, seg=18)
    for k in range(2):
        cy('paintcan', 0.085, 0.19, (SX0 + 0.2, SY1 - 0.3 + k * 0.18, L[3] + 0.29), '#9aa0a6' if k else '#c8c3b5', verts=16)
    # broom and shovel leaning in the corner behind the shelving
    rod('broom', (X0 + 0.15, SY1 + 0.15, 0.25), (X0 + 0.08, Y1 - 0.06, 1.55), 0.014, '#b58c58', 8)
    bx('broomhead', (0.32, 0.07, 0.07), (X0 + 0.16, SY1 + 0.16, 0.12), dark, rot=(0, 0, math.radians(70)), bev=0.01)
    bx('bristle', (0.3, 0.06, 0.1), (X0 + 0.16, SY1 + 0.16, 0.05), '#a08a5a', rot=(0, 0, math.radians(70)), bev=0)

    # ---- the workbench along the back wall
    WB0, WB1, WZ = -2.75, 1.3, 0.92
    WY = Y1 - 0.39
    bx('benchtop', (WB1 - WB0, 0.78, 0.05), ((WB0 + WB1) / 2, WY, WZ - 0.025), wood, bev=0.008)
    for x in (WB0 + 0.05, (WB0 + WB1) / 2, WB1 - 0.05):
        for y in (WY - 0.33, WY + 0.33):
            bx('benchleg', (0.05, 0.05, WZ - 0.05), (x, y, (WZ - 0.05) / 2), dark2, bev=0.004)
    bx('benchshelf', (WB1 - WB0 - 0.1, 0.7, 0.025), ((WB0 + WB1) / 2, WY, 0.2), '#8a6440', bev=0.005)
    bx('apron', (WB1 - WB0, 0.02, 0.1), ((WB0 + WB1) / 2, WY - 0.39, WZ - 0.1), '#8a6440', bev=0.004)
    # under the bench: a red toolbox, a battery case, cardboard, a coiled cord
    bx('toolbox', (0.5, 0.25, 0.24), (-2.2, WY, 0.33), red, bev=0.012)
    rod('tbhandle', (-2.4, WY, 0.48), (-2.0, WY, 0.48), 0.012, dark, 6)
    bx('case', (0.52, 0.38, 0.2), (-1.35, WY + 0.05, 0.31), '#121315', bev=0.03, segs=2)
    for x in (-1.5, -1.2):
        bx('latch', (0.05, 0.015, 0.05), (x, WY - 0.145, 0.33), '#4a4d52', bev=0)
    bx('carton', (0.46, 0.5, 0.36), (-0.5, WY + 0.05, 0.39), '#a7825a', rot=(0, 0, math.radians(4)), bev=0.008)
    torus('cord', 0.14, 0.02, (0.35, WY - 0.05, 0.235), '#2f7a3a', seg=18)
    # the vise at the left end
    bx('vise', (0.12, 0.22, 0.1), (WB0 + 0.2, WY - 0.24, WZ + 0.06), '#3d5a80', bev=0.01)
    bx('jaw', (0.14, 0.03, 0.08), (WB0 + 0.2, WY - 0.37, WZ + 0.08), '#3d5a80', bev=0.006)
    rod('screw', (WB0 + 0.2, WY - 0.38, WZ + 0.05), (WB0 + 0.2, WY - 0.52, WZ + 0.05), 0.01, steel, 6)
    rod('bar', (WB0 + 0.12, WY - 0.52, WZ + 0.05), (WB0 + 0.28, WY - 0.52, WZ + 0.05), 0.007, steel, 6)
    # a power strip on the wall over the bench, its switch glowing; cords down to the bench
    bx('strip', (0.6, 0.05, 0.06), (0.4, Y1 - 0.025, 1.08), '#e4e2dc', bev=0.008)
    g = bx('switch', (0.03, 0.012, 0.025), (0.13, Y1 - 0.055, 1.08), '#ff2a14', bev=0); B._glow(g, '#ff2a14', 10)
    B._tube('cord', [(0.25, Y1 - 0.05, 1.06), (0.3, Y1 - 0.08, WZ + 0.02), (0.45, Y1 - 0.25, WZ + 0.008)], 0.005, dark)
    B._tube('cord', [(0.55, Y1 - 0.05, 1.06), (0.65, Y1 - 0.1, WZ + 0.02), (0.9, Y1 - 0.2, WZ + 0.008)], 0.005, dark)
    # loose things on the bench left of the drone: prop pack, hex drivers, a rag, zip ties, a can
    bx('propbag', (0.2, 0.12, 0.012), (-2.25, WY + 0.05, WZ + 0.006), '#d4d8dc', rot=(0, 0, math.radians(12)), bev=0)
    for k in range(4):
        bx('prop', (0.24, 0.022, 0.006), (-2.25, WY + 0.05, WZ + 0.015 + k * 0.006), (carbon, orange)[k % 2], rot=(0, 0, math.radians(12 + k * 25)), bev=0)
    for k in range(5):
        rod('hexdriver', (-1.95 + k * 0.035, WY - 0.2, WZ + 0.01), (-1.95 + k * 0.035, WY - 0.02, WZ + 0.01), 0.009, ('#d23a2a', '#2a6ad2', '#e8b517', '#2aa24a', '#222222')[k], 8)
    bx('rag', (0.3, 0.24, 0.012), (-0.25, WY - 0.2, WZ + 0.006), '#6a7f99', rot=(0.06, 0.04, math.radians(-20)), bev=0)
    cy('can', 0.035, 0.16, (-0.35, WY + 0.22, WZ + 0.08), '#2f5aa8', verts=14)
    cy('canhead', 0.012, 0.03, (-0.35, WY + 0.22, WZ + 0.175), red, verts=8)

    # ---- the pegboard over the bench (board): a holed board in a wood frame, tools hung on hooks
    PB0, PB1, PZ0, PZ1 = -2.62, -0.18, 1.1, 2.3
    PY = Y1 - 0.035
    with group('Thing_board'):
        grid('pegface', PB1 - PB0, PZ1 - PZ0, ((PB0 + PB1) / 2, PY, (PZ0 + PZ1) / 2), (math.pi / 2, 0, 0), '#9c7a52', 0.0254)
        bx('pegback', (PB1 - PB0, 0.008, PZ1 - PZ0), ((PB0 + PB1) / 2, PY + 0.006, (PZ0 + PZ1) / 2), '#7a5e3e', bev=0)
        for z in (PZ0 - 0.02, PZ1 + 0.02):
            bx('pegframe', (PB1 - PB0 + 0.08, 0.035, 0.04), ((PB0 + PB1) / 2, PY - 0.005, z), '#6e4f32', bev=0.005)
        for x in (PB0 - 0.02, PB1 + 0.02):
            bx('pegframe', (0.04, 0.035, PZ1 - PZ0), (x, PY - 0.005, (PZ0 + PZ1) / 2), '#6e4f32', bev=0.005)
        hy = PY - 0.01
        chrome = '#aab0b8'
        # wrenches, small to large
        for k in range(8):
            x, L = -2.48 + k * 0.055, 0.13 + k * 0.018
            zt = 2.18
            rod('hook', (x, PY, zt + 0.02), (x, PY - 0.04, zt + 0.02), 0.003, steel, 6)
            torus('ring', 0.012 + k * 0.001, 0.004, (x, hy - 0.01, zt), chrome, rot=(math.pi / 2, 0, 0), seg=12, mseg=4)
            bx('wrench', (0.011 + k * 0.001, 0.005, L), (x, hy - 0.01, zt - 0.01 - L / 2), chrome, bev=0)
            bx('jaw', (0.03 + k * 0.002, 0.005, 0.016), (x, hy - 0.01, zt - 0.02 - L), chrome, bev=0)
        # screwdrivers in a rack
        bx('rack', (0.42, 0.06, 0.025), (-1.72, PY - 0.03, 2.12), dark2, bev=0.004)
        for k in range(7):
            x = -1.9 + k * 0.06
            cy('sdhandle', 0.013, 0.09, (x, PY - 0.035, 2.18), ('#d23a2a', '#e8b517', '#1d1f22', '#d23a2a', '#2a6ad2', '#e8b517', '#1d1f22')[k], verts=8)
            rod('shaft', (x, PY - 0.035, 2.11), (x, PY - 0.035, 1.98 - (k % 3) * 0.03), 0.0035, chrome, 6)
        # pliers and cutters
        for k in range(3):
            x = -1.35 + k * 0.1
            rod('hook', (x, PY, 1.98), (x, PY - 0.05, 1.98), 0.003, steel, 6)
            col = ('#c0392b', '#2a6ad2', orange)[k]
            rod('plier', (x, hy - 0.02, 1.97), (x - 0.03, hy - 0.02, 1.78), 0.007, col, 6)
            rod('plier', (x, hy - 0.02, 1.97), (x + 0.03, hy - 0.02, 1.78), 0.007, col, 6)
            rod('nose', (x, hy - 0.02, 1.97), (x, hy - 0.02, 2.04), 0.005, chrome, 6)
        # hammer, hacksaw, tape measure, glasses, a clipboard with a checklist
        rod('hammer', (-1.0, hy - 0.02, 1.62), (-1.0, hy - 0.02, 1.95), 0.012, '#b58c58', 8)
        bx('head', (0.12, 0.03, 0.03), (-1.0, hy - 0.02, 1.96), '#3a3d40', bev=0.004)
        for a, b in (((-0.85, 1.4), (-0.45, 1.4)), ((-0.85, 1.4), (-0.85, 1.5)), ((-0.45, 1.4), (-0.45, 1.5)), ((-0.85, 1.5), (-0.45, 1.5))):
            rod('saw', (a[0], hy - 0.02, a[1]), (b[0], hy - 0.02, b[1]), 0.006, '#2a6ad2', 6)
        bx('blade', (0.4, 0.004, 0.012), (-0.65, hy - 0.02, 1.41), chrome, bev=0)
        bx('tapemeasure', (0.07, 0.04, 0.07), (-1.2, hy - 0.02, 1.62), yellow, bev=0.012)
        bx('clipboard', (0.23, 0.01, 0.32), (-0.6, PY - 0.01, 1.92), '#8a6440', bev=0.004)
        bx('sheet', (0.21, 0.004, 0.27), (-0.6, PY - 0.018, 1.9), paper, bev=0)
        for k in range(6):
            bx('line', (0.15, 0.002, 0.005), (-0.585, PY - 0.021, 2.0 - k * 0.035), '#5a5a5a', bev=0)
            bx('tick', (0.012, 0.002, 0.012), (-0.68, PY - 0.021, 2.0 - k * 0.035), '#5a5a5a', bev=0)
        bx('clip', (0.08, 0.016, 0.03), (-0.6, PY - 0.02, 2.07), steel, bev=0.003)
        # spools of wire and solder on a dowel
        rod('dowel', (-1.95, PY, 1.36), (-1.95, PY - 0.12, 1.36), 0.006, steel, 6)
        rod('dowel', (-1.95 + 0.48, PY, 1.36), (-1.95 + 0.48, PY - 0.12, 1.36), 0.006, steel, 6)
        rod('spoolbar', (-1.98, PY - 0.08, 1.36), (-1.44, PY - 0.08, 1.36), 0.006, steel, 6)
        for k, c in enumerate(('#c0392b', '#1d1f22', yellow, '#b9bcc0')):
            cy('spool', 0.05, 0.06, (-1.88 + k * 0.12, PY - 0.08, 1.36), c, rot=(0, math.pi / 2, 0), verts=16)
        torus('extcord', 0.13, 0.016, (-0.32, hy - 0.04, 1.62), orange, rot=(math.pi / 2, 0, 0), seg=20)
        rod('hook', (-0.32, PY, 1.74), (-0.32, PY - 0.06, 1.74), 0.004, steel, 6)
        bx('glasses', (0.15, 0.03, 0.05), (-1.62, hy - 0.02, 1.62), '#2c3a44', bev=0.01)
    post_holes('pegface', PB0, PZ0, 0.0254)
    # the shop light over the pegboard
    bx('shoplight', (1.6, 0.12, 0.05), (-1.4, Y1 - 0.08, 2.52), '#d8d8d4', bev=0.01)
    g = bx('shoptube', (1.5, 0.03, 0.012), (-1.4, Y1 - 0.1, 2.493), '#fff1dc', bev=0); B._glow(g, '#ffe7c4', 9)
    rod('chain', (-2.0, Y1 - 0.08, 2.55), (-2.0, Y1 - 0.06, 2.8), 0.004, steel, 6)
    rod('chain', (-0.8, Y1 - 0.08, 2.55), (-0.8, Y1 - 0.06, 2.8), 0.004, steel, 6)

    # ---- the quadcopter on the bench (drone)
    QX, QY, QZ = -1.25, WY - 0.02, WZ + 0.14
    with group('Thing_drone'):
        cy('plate', 0.1, 0.006, (QX, QY, QZ), carbon, verts=8)
        cy('plate', 0.09, 0.006, (QX, QY, QZ + 0.05), carbon, verts=8)
        for a in range(4):
            ang = math.radians(45 + a * 90)
            dxy = Vector((math.cos(ang), math.sin(ang), 0))
            c = Vector((QX, QY, QZ)) + dxy * 0.16
            bx('arm', (0.32, 0.03, 0.016), tuple(c), carbon, rot=(0, 0, ang), bev=0.004)
            m = Vector((QX, QY, QZ)) + dxy * 0.3
            cy('motor', 0.026, 0.032, (m.x, m.y, QZ + 0.024), '#3a3f46', verts=14, bev=0.003)
            cy('bell', 0.027, 0.012, (m.x, m.y, QZ + 0.045), red if a < 2 else '#2a6ad2', verts=14)
            pa = rnd.uniform(0, math.pi)
            bx('prop', (0.25, 0.024, 0.005), (m.x, m.y, QZ + 0.056), '#1a1b1d' if a % 2 else orange, rot=(0, 0, pa), bev=0)
            cy('nut', 0.008, 0.012, (m.x, m.y, QZ + 0.063), '#aab0b8', verts=8)
            # landing legs out at 45 deg between motor and centre
            lp = Vector((QX, QY, QZ)) + dxy * 0.12
            rod('leg', (lp.x, lp.y, QZ - 0.005), (lp.x + dxy.x * 0.04, lp.y + dxy.y * 0.04, WZ + 0.008), 0.007, dark, 6)
            ball('foot', 0.012, (lp.x + dxy.x * 0.04, lp.y + dxy.y * 0.04, WZ + 0.01), dark)
        for a in range(4):                                    # standoffs
            ang = math.radians(a * 90)
            rod('standoff', (QX + math.cos(ang) * 0.055, QY + math.sin(ang) * 0.055, QZ), (QX + math.cos(ang) * 0.055, QY + math.sin(ang) * 0.055, QZ + 0.05), 0.004, '#c0392b', 6)
        bx('fc', (0.045, 0.045, 0.014), (QX, QY, QZ + 0.018), '#d06a1a', bev=0.002)
        bx('pi', (0.065, 0.03, 0.006), (QX - 0.01, QY + 0.04, QZ + 0.033), '#1f7a3a', bev=0)
        bx('battery', (0.15, 0.048, 0.04), (QX, QY, QZ + 0.076), yellow, bev=0.008)
        bx('strap', (0.012, 0.055, 0.046), (QX - 0.03, QY, QZ + 0.077), '#c0392b', bev=0)
        bx('strap', (0.012, 0.055, 0.046), (QX + 0.03, QY, QZ + 0.077), '#c0392b', bev=0)
        rod('gpsmast', (QX - 0.06, QY - 0.03, QZ + 0.05), (QX - 0.06, QY - 0.03, QZ + 0.16), 0.004, carbon, 6)
        cy('gps', 0.03, 0.014, (QX - 0.06, QY - 0.03, QZ + 0.165), '#1d1f22', verts=16, bev=0.003)
        for s in (-1, 1):
            rod('antenna', (QX + 0.07, QY + s * 0.02, QZ + 0.03), (QX + 0.13, QY + s * 0.07, QZ + 0.08), 0.0035, dark, 6)
            cy('antip', 0.006, 0.02, (QX + 0.13, QY + s * 0.07, QZ + 0.08), '#e8e2d6', verts=8)
        B._tube('wire', [(QX - 0.01, QY + 0.04, QZ + 0.036), (QX + 0.02, QY + 0.06, QZ + 0.045), (QX + 0.02, QY + 0.02, QZ + 0.03)], 0.002, red)
        B._tube('wire', [(QX - 0.02, QY + 0.035, QZ + 0.036), (QX - 0.03, QY + 0.06, QZ + 0.05), (QX - 0.02, QY + 0.01, QZ + 0.03)], 0.002, '#1d1f22')

    # ---- the electronics end of the bench: the Pi logger on a breadboard, the flight controller and radio, test gear
    EX = 0.6
    with group('Thing_bench'):
        bx('esdmat', (1.25, 0.6, 0.004), (EX, WY + 0.02, WZ + 0.002), '#30628e', bev=0)
        bx('breadboard', (0.165, 0.055, 0.01), (EX - 0.18, WY - 0.08, WZ + 0.009), '#efece4', bev=0.002)
        bx('pi', (0.065, 0.03, 0.004), (EX - 0.18, WY - 0.0, WZ + 0.01), '#1f7a3a', bev=0)
        bx('header', (0.05, 0.005, 0.008), (EX - 0.18, WY + 0.012, WZ + 0.016), '#121214', bev=0)
        bx('sd', (0.012, 0.01, 0.002), (EX - 0.218, WY - 0.0, WZ + 0.013), '#2a2a2a', bev=0)
        bx('adc', (0.028, 0.018, 0.003), (EX - 0.12, WY - 0.08, WZ + 0.016), '#2a5bb0', bev=0)
        bx('fcbox', (0.084, 0.05, 0.018), (EX + 0.0, WY - 0.05, WZ + 0.013), '#d9dbdd', bev=0.004)
        bx('fclabel', (0.05, 0.03, 0.002), (EX + 0.0, WY - 0.05, WZ + 0.023), '#2a2d31', bev=0)
        bx('radio', (0.075, 0.045, 0.022), (EX + 0.12, WY - 0.02, WZ + 0.015), '#1d1f22', bev=0.004)
        rod('radioant', (EX + 0.155, WY - 0.02, WZ + 0.026), (EX + 0.16, WY + 0.0, WZ + 0.16), 0.004, '#1d1f22', 6)
        for k, c in enumerate(('#d23a2a', '#1d1f22', yellow, '#2aa24a', '#2a6ad2')):
            B._tube('jumper', [(EX - 0.165 + k * 0.006, WY + 0.012, WZ + 0.02), (EX - 0.14 + k * 0.004, WY + 0.04 - k * 0.006, WZ + 0.06),
                               (EX - 0.06, WY - 0.0, WZ + 0.05), (EX - 0.03 + k * 0.006, WY - 0.04, WZ + 0.024)], 0.0018, c)
        for k, c in enumerate(('#d23a2a', '#1d1f22', yellow)):
            B._tube('jumper', [(EX - 0.13 + k * 0.006, WY - 0.08, WZ + 0.02), (EX - 0.135, WY - 0.05, WZ + 0.05), (EX - 0.17 + k * 0.005, WY - 0.06, WZ + 0.016)], 0.0018, c)
        B._tube('usb', [(EX - 0.215, WY - 0.005, WZ + 0.012), (EX - 0.3, WY + 0.02, WZ + 0.01), (EX - 0.36, WY + 0.12, WZ + 0.008), (EX - 0.3, WY + 0.2, WZ + 0.01)], 0.003, '#2a2d31')
        # laptop running the ground station (teal glow)
        bx('lapbase', (0.34, 0.24, 0.016), (EX - 0.38, WY + 0.08, WZ + 0.01), '#4a4d52', rot=(0, 0, math.radians(14)), bev=0.005)
        lid = bx('laplid', (0.34, 0.012, 0.23), (EX - 0.38, WY + 0.21, WZ + 0.125), '#4a4d52', rot=(math.radians(-12), 0, math.radians(14)), bev=0.004)
        s = bx('lapscreen', (0.31, 0.004, 0.2), (EX - 0.38, WY + 0.2, WZ + 0.126), '#18e0a0', rot=(math.radians(-12), 0, math.radians(14)), bev=0)
        s.location.y -= 0.008; B._glow(s, '#18e0a0', 2.2)
        # bench power supply with lit readouts and leads
        bx('psu', (0.2, 0.24, 0.12), (EX + 0.42, WY + 0.15, WZ + 0.06), '#2b2e33', bev=0.008)
        for k, c in enumerate(('#ff3b2f', '#22ff66')):
            g = bx('readout', (0.06, 0.004, 0.022), (EX + 0.37 + k * 0.09, WY + 0.028, WZ + 0.09), c, bev=0); B._glow(g, c, 9)
        for k, c in enumerate(('#d23a2a', '#1d1f22')):
            cy('post', 0.008, 0.02, (EX + 0.39 + k * 0.05, WY + 0.025, WZ + 0.035), c, rot=(math.pi / 2, 0, 0), verts=8)
            B._tube('lead', [(EX + 0.39 + k * 0.05, WY + 0.015, WZ + 0.035), (EX + 0.3, WY - 0.12, WZ + 0.01), (EX + 0.1, WY - 0.16, WZ + 0.006), (EX + 0.0, WY - 0.08, WZ + 0.02)], 0.0025, c)
        # multimeter with its probes
        bx('meter', (0.09, 0.17, 0.04), (EX + 0.22, WY - 0.16, WZ + 0.022), yellow, rot=(0, 0, math.radians(-18)), bev=0.012)
        bx('meterface', (0.06, 0.06, 0.004), (EX + 0.226, WY - 0.14, WZ + 0.043), '#3a4a3a', rot=(0, 0, math.radians(-18)), bev=0)
        for k, c in enumerate(('#d23a2a', '#1d1f22')):
            B._tube('probe', [(EX + 0.2 + k * 0.02, WY - 0.24, WZ + 0.03), (EX + 0.15, WY - 0.3, WZ + 0.008), (EX + 0.02 + k * 0.05, WY - 0.26, WZ + 0.008)], 0.003, c)
            rod('probetip', (EX + 0.02 + k * 0.05, WY - 0.26, WZ + 0.01), (EX - 0.07 + k * 0.05, WY - 0.24, WZ + 0.01), 0.005, c, 6)
        # soldering station, iron in its holder, brass wool
        bx('station', (0.12, 0.15, 0.09), (EX + 0.5, WY - 0.12, WZ + 0.045), '#1d1f22', bev=0.008)
        g = bx('stationled', (0.004, 0.05, 0.016), (EX + 0.438, WY - 0.12, WZ + 0.06), '#ff6a13', bev=0); B._glow(g, '#ff6a13', 8)
        cy('holder', 0.035, 0.03, (EX + 0.34, WY - 0.2, WZ + 0.015), '#2a2d31', verts=14)
        ball('brass', 0.03, (EX + 0.34, WY - 0.2, WZ + 0.035), '#c9a24a', (1, 1, 0.6))
        rod('coil', (EX + 0.36, WY - 0.16, WZ + 0.04), (EX + 0.43, WY - 0.04, WZ + 0.12), 0.012, '#8a9098', 8)
        rod('iron', (EX + 0.37, WY - 0.14, WZ + 0.05), (EX + 0.45, WY - 0.0, WZ + 0.15), 0.008, '#1d1f22', 8)
        B._tube('ironcord', [(EX + 0.45, WY - 0.0, WZ + 0.15), (EX + 0.5, WY + 0.02, WZ + 0.1), (EX + 0.52, WY - 0.05, WZ + 0.05)], 0.003, '#1d1f22')
        # helping hands with a magnifier over the breadboard
        cy('hhbase', 0.04, 0.02, (EX - 0.05, WY + 0.12, WZ + 0.01), '#2a2d31', verts=12)
        rod('hharm', (EX - 0.05, WY + 0.12, WZ + 0.02), (EX - 0.1, WY + 0.04, WZ + 0.16), 0.004, '#8a9098', 6)
        torus('magnifier', 0.045, 0.006, (EX - 0.14, WY - 0.01, WZ + 0.17), '#1d1f22', rot=(math.radians(60), 0, math.radians(20)), seg=16, mseg=4)
        rod('hharm', (EX - 0.05, WY + 0.12, WZ + 0.02), (EX - 0.0, WY + 0.0, WZ + 0.1), 0.004, '#8a9098', 6)
        bx('clip', (0.02, 0.008, 0.012), (EX - 0.0, WY - 0.005, WZ + 0.095), '#d23a2a', bev=0)
    # the clamp work lamp over the mat (static)
    LB = Vector((EX + 0.62, WY + 0.33, WZ))
    elbow, head = LB + Vector((-0.05, -0.05, 0.45)), Vector((EX + 0.18, WY + 0.05, WZ + 0.52))
    bx('clamp', (0.05, 0.08, 0.08), (LB.x, LB.y, WZ - 0.02), dark, bev=0.006)
    rod('lamparm', LB, elbow, 0.009, dark, 8)
    rod('lamparm', elbow, head, 0.009, dark, 8)
    ball('joint', 0.016, elbow, dark)
    dvec = (Vector((EX - 0.05, WY - 0.05, WZ)) - head).normalized()
    bpy.ops.mesh.primitive_cone_add(radius1=0.09, radius2=0.035, depth=0.12, vertices=20, location=head + dvec * 0.04,
                                    rotation=(-dvec).to_track_quat('Z', 'Y').to_euler(), end_fill_type='NOTHING')
    shade = bpy.context.active_object
    md = shade.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 0.005
    bpy.context.view_layer.objects.active = shade; bpy.ops.object.modifier_apply(modifier=md.name)
    B.finish(shade, '#d0471c', 'lampshade', smooth=1.2)
    bulb = ball('bulb', 0.028, head + dvec * 0.07, '#ffb070'); B._glow(bulb, '#ffb070', 30)

    # ---- the exit: a steel side door in the back wall, a caged light over it, an extinguisher, a switch
    door(DOOR[0], DOOR[1], 2.1, '#2a2f35', '#5d6670', '#b9bcc0', H)
    kick = bx('kick', (DOOR[1] - DOOR[0] - 0.1, 0.006, 0.25), ((DOOR[0] + DOOR[1]) / 2, Y1 + 0.025, 0.14), '#8a9098', bev=0)
    GROUPS['Exit'].append(kick.name)
    bx('bulkhead', (0.18, 0.06, 0.12), ((DOOR[0] + DOOR[1]) / 2, Y1 - 0.03, 2.38), dark2, bev=0.02)
    g = ball('bulkglass', 0.05, ((DOOR[0] + DOOR[1]) / 2, Y1 - 0.07, 2.38), '#ffcf8a', (1.2, 0.6, 0.8)); B._glow(g, '#ffcf8a', 14)
    for k in range(3):
        rod('cage', ((DOOR[0] + DOOR[1]) / 2 - 0.06 + k * 0.06, Y1 - 0.1, 2.33), ((DOOR[0] + DOOR[1]) / 2 - 0.06 + k * 0.06, Y1 - 0.1, 2.43), 0.003, dark, 4)
    cy('extinguisher', 0.075, 0.42, (2.92, Y1 - 0.1, 0.62), '#c0251a', verts=16)
    ball('extop', 0.075, (2.92, Y1 - 0.1, 0.83), '#c0251a', (1, 1, 0.6))
    bx('exvalve', (0.04, 0.04, 0.08), (2.92, Y1 - 0.1, 0.9), '#2a2d31', bev=0)
    B._tube('exhose', [(2.92, Y1 - 0.13, 0.9), (2.86, Y1 - 0.18, 0.75), (2.85, Y1 - 0.17, 0.5)], 0.008, '#1d1f22')
    bx('exbracket', (0.08, 0.04, 0.1), (2.92, Y1 - 0.02, 0.7), '#1d1f22', bev=0)
    bx('switch', (0.07, 0.015, 0.11), (1.55, Y1 - 0.008, 1.22), '#e4e2dc', bev=0.004)
    rod('conduit', (1.55, Y1 - 0.015, 1.28), (1.55, Y1 - 0.015, H), 0.011, '#9aa0a6', 8)
    bx('panel', (0.36, 0.08, 0.52), (-3.35, Y1 - 0.04, 1.55), '#9aa0a6', bev=0.008)
    rod('conduit', (-3.35, Y1 - 0.02, 1.81), (-3.35, Y1 - 0.02, H), 0.014, '#9aa0a6', 8)

    # ---- the red rolling tool chest and top box on the right of the back wall
    TC = 3.45
    bx('chest', (0.72, 0.48, 0.88), (TC, Y1 - 0.28, 0.08 + 0.44), red, bev=0.01)
    bx('topbox', (0.7, 0.44, 0.46), (TC, Y1 - 0.27, 0.96 + 0.23 + 0.01), red, bev=0.01)
    bx('lidlip', (0.72, 0.46, 0.03), (TC, Y1 - 0.27, 1.43), '#8f1c16', bev=0.006)
    for z, hgt in ((0.2, 0.16), (0.38, 0.16), (0.56, 0.16), (0.72, 0.12), (0.86, 0.1)):
        bx('drawer', (0.66, 0.006, hgt - 0.02), (TC, Y1 - 0.523, z), '#8f1c16', bev=0)
        bx('pull', (0.5, 0.018, 0.014), (TC, Y1 - 0.535, z + hgt / 2 - 0.03), '#c8ccd0', bev=0)
    for z in (1.04, 1.13, 1.22, 1.31):
        bx('drawer', (0.64, 0.006, 0.07), (TC, Y1 - 0.493, z), '#8f1c16', bev=0)
        bx('pull', (0.46, 0.016, 0.012), (TC, Y1 - 0.502, z + 0.02), '#c8ccd0', bev=0)
    for x in (TC - 0.3, TC + 0.3):
        for y in (Y1 - 0.48, Y1 - 0.08):
            cy('caster', 0.035, 0.03, (x, y, 0.04), dark, rot=(0, math.pi / 2, 0), verts=10)
    cy('canbrushes', 0.06, 0.14, (TC - 0.18, Y1 - 0.22, 1.51), '#9aa0a6', verts=14)
    for k in range(4):
        rod('brush', (TC - 0.18, Y1 - 0.22, 1.5), (TC - 0.2 + k * 0.015, Y1 - 0.24 + k * 0.01, 1.72), 0.006, ('#b58c58', '#d23a2a', '#b58c58', '#1d1f22')[k], 6)
    bx('shoprag', (0.3, 0.2, 0.015), (TC + 0.15, Y1 - 0.25, 1.453), '#c23a1a', rot=(0.05, 0, math.radians(12)), bev=0)
    bx('caseontop', (0.3, 0.2, 0.1), (TC + 0.12, Y1 - 0.25, 1.51), '#2a6ad2', rot=(0, 0, math.radians(-8)), bev=0.01)

    # ---- the floor: a delta wing on sawhorses, the landing pad, a stool, a shop vac, ladder, cord reel, cartons
    for y in (-0.85, -0.05):                                 # sawhorses under the delta wing
        bx('sawtop', (1.0, 0.09, 0.05), (-1.45, y, 0.72), '#b58c58', bev=0.006)
        for sx in (-0.38, 0.38):
            for sy in (-0.12, 0.12):
                rod('sawleg', (-1.45 + sx, y, 0.7), (-1.45 + sx * 1.1, y + sy * 1.2, 0.0), 0.022, '#b58c58', 6)
    wz = 0.79
    wing = [B._pslab('deltawing', [(-1.45, -1.25, wz), (-0.65, 0.25, wz), (-2.25, 0.25, wz)], 0.04, '#555c63')]
    for s in (-1, 1):
        wing.append(bx('elevon', (0.62, 0.11, 0.016), (-1.45 + s * 0.42, 0.3, wz), orange, bev=0))
        wing.append(B._pslab('winglet', [(-1.45 + s * 0.79, 0.05, wz + 0.02), (-1.45 + s * 0.79, 0.29, wz + 0.02), (-1.45 + s * 0.79, 0.3, wz + 0.2)], 0.012, '#2a2d31'))
    wing += [bx('pod', (0.12, 0.6, 0.08), (-1.45, -0.4, wz + 0.05), '#2a2d31', bev=0.02),
             cy('motor', 0.025, 0.04, (-1.45, 0.3, wz + 0.04), '#3a3f46', rot=(math.pi / 2, 0, 0), verts=12),
             bx('pusher', (0.22, 0.008, 0.02), (-1.45, 0.33, wz + 0.04), '#1a1b1d', rot=(0, math.radians(30), 0), bev=0)]
    B._turn(join(wing, 'delta'), math.radians(-8), (-1.45, -0.4, wz))
    cy('pad', 0.6, 0.012, (1.75, -0.6, 0.006), orange, verts=40)
    cy('padring', 0.48, 0.004, (1.75, -0.6, 0.013), '#1d1f22', verts=40)
    cy('padinner', 0.4, 0.004, (1.75, -0.6, 0.015), orange, verts=40)
    for dx_ in (-0.08, 0.08):
        bx('H', (0.045, 0.26, 0.004), (1.75 + dx_, -0.6, 0.019), '#1d1f22', bev=0)
    bx('H', (0.16, 0.045, 0.004), (1.75, -0.6, 0.019), '#1d1f22', bev=0)
    # the ground station on its tripod by the pad: a patch antenna over the radio, a tablet clamped on the mast
    GX, GY = 3.0, -0.35
    for k in range(3):
        a = k / 3 * math.tau + 0.5
        rod('tripod', (GX, GY, 1.0), (GX + math.cos(a) * 0.42, GY + math.sin(a) * 0.42, 0.0), 0.012, '#2a2d31', 6)
    rod('mast', (GX, GY, 0.95), (GX, GY, 1.62), 0.016, '#3a3d40', 8)
    bx('patch', (0.06, 0.22, 0.22), (GX - 0.02, GY, 1.72), '#e4e2dc', rot=(0, math.radians(-15), math.radians(-160)), bev=0.012)
    bx('gsradio', (0.12, 0.08, 0.04), (GX, GY + 0.05, 1.3), '#1d1f22', bev=0.006)
    g = bx('gsled', (0.012, 0.004, 0.012), (GX - 0.03, GY + 0.008, 1.31), '#22ff66', bev=0); B._glow(g, '#22ff66', 10)
    bx('tablet', (0.2, 0.012, 0.14), (GX - 0.05, GY - 0.05, 1.12), '#1d1f22', rot=(math.radians(-25), 0, math.radians(30)), bev=0.006)
    s_ = bx('tabletscreen', (0.18, 0.004, 0.12), (GX - 0.053, GY - 0.058, 1.122), '#18e0a0', rot=(math.radians(-25), 0, math.radians(30)), bev=0)
    B._glow(s_, '#18e0a0', 1.5)
    B._tube('gscable', [(GX, GY + 0.05, 1.28), (GX + 0.05, GY + 0.02, 0.9), (GX + 0.1, GY, 0.3), (GX + 0.3, GY + 0.3, 0.012), (GX + 0.6, GY + 1.0, 0.012)], 0.005, '#1d1f22')
    # rolling stool at the bench
    cy('stoolseat', 0.18, 0.07, (0.15, 1.75, 0.55), '#1d1f22', verts=20, bev=0.02)
    cy('stoolpost', 0.022, 0.4, (0.15, 1.75, 0.3), steel, verts=10)
    for k in range(5):
        a = k / 5 * math.tau + 0.4
        tip = (0.15 + math.cos(a) * 0.24, 1.75 + math.sin(a) * 0.24, 0.05)
        rod('stoolleg', (0.15, 1.75, 0.1), tip, 0.014, dark, 6)
        ball('caster', 0.025, (tip[0], tip[1], 0.025), dark)
    # shop vac by the shelving
    cy('vac', 0.2, 0.42, (-3.5, 0.95, 0.27), '#e8b517', verts=20, bev=0.01)
    cy('vactop', 0.21, 0.12, (-3.5, 0.95, 0.54), '#1d1f22', verts=20, bev=0.01)
    B._tube('vachose', [(-3.35, 0.9, 0.55), (-3.1, 0.7, 0.45), (-3.05, 0.95, 0.05), (-3.3, 1.15, 0.04)], 0.025, '#2a2d31')
    for k in range(4):
        cy('vacwheel', 0.03, 0.02, (-3.5 + math.cos(k * 1.57) * 0.18, 0.95 + math.sin(k * 1.57) * 0.18, 0.03), dark, verts=8)
    # step ladder leaning by the roll-up door
    for s in (-1, 1):
        rod('rail', (X0 + 0.45, -2.55 + s * 0.22, 0.0), (X0 + 0.07, -2.55 + s * 0.2, 1.75), 0.022, '#9aa0a6', 6)
    for k in range(4):
        z = 0.32 + k * 0.38
        xx = X0 + 0.45 - (0.38 * z / 1.75)
        bx('step', (0.12, 0.42, 0.03), (xx, -2.55, z), '#9aa0a6', bev=0)
    # cord reel and cartons near the right edge
    B._tube('floorcord', [(1.5, 2.15, 0.62), (1.45, 2.0, 0.012), (0.9, 1.3, 0.012), (0.2, 1.2, 0.012), (-0.3, 1.6, 0.012), (-0.5, 2.25, 0.012)], 0.008, orange)
    bx('carton', (0.6, 0.45, 0.42), (3.35, 1.4, 0.21), '#a7825a', rot=(0, 0, math.radians(-6)), bev=0.01)
    bx('carton', (0.5, 0.4, 0.3), (3.33, 1.42, 0.57), '#b48d62', rot=(0, 0, math.radians(8)), bev=0.01)
    bx('cartontape', (0.5, 0.06, 0.004), (3.33, 1.42, 0.722), '#c9a877', rot=(0, 0, math.radians(8)), bev=0)
    bx('pelican', (0.55, 0.4, 0.22), (2.95, 0.75, 0.11), '#1d1f22', rot=(0, 0, math.radians(20)), bev=0.03)
    bx('drip', (0.3, 0.35, 0.004), (-2.6, -0.65, 0.002), '#2b2826', bev=0)
    # charger cart beside the bench: batteries on charge
    bx('cart', (0.5, 0.4, 0.02), (1.65, 2.3, 0.62), '#3a3d40', bev=0)
    bx('cart', (0.5, 0.4, 0.02), (1.65, 2.3, 0.15), '#3a3d40', bev=0)
    for x in (1.42, 1.88):
        for y in (2.12, 2.48):
            cy('cartpost', 0.01, 0.62, (x, y, 0.33), steel, verts=6)
    bx('chargerbig', (0.22, 0.16, 0.08), (1.58, 2.3, 0.67), dark, bev=0.01)
    g = bx('chled', (0.08, 0.004, 0.02), (1.58, 2.219, 0.68), '#22ff66', bev=0); B._glow(g, '#22ff66', 8)
    for k in range(3):
        bx('lipo', (0.14, 0.045, 0.035), (1.8, 2.18 + k * 0.1, 0.65), (yellow, '#2a6ad2', yellow)[k], bev=0.006)

    def lights():
        bx('__ceil', (X1 - X0 + 0.8, Y1 - Y0 + 0.8, 0.05), (0, 0, H + 0.06), block, bev=0)
        bx('__outwall', (0.05, Y1 - Y0 + 2, H + 1), (X0 - 2.6, 0, H / 2), block, bev=0)
        world_fill('#1e2636', float(os.environ.get('GARAGE_FILL', '5')))
        B._light('AREA', '__day', (X0 - 0.7, -0.8, 2.6), '#a9c8ff', 800, aim=(1, 0, -0.75), shape='RECTANGLE', size=3.0, size_y=0.8)
        B._light('AREA', '__shop', (-1.4, Y1 - 0.12, 2.47), '#ffe2b8', 110, aim=(0, -0.35, -1), shape='RECTANGLE', size=1.5, size_y=0.08)
        B._light('SPOT', '__lamp', head + dvec * 0.1, '#ff8a2a', 160, aim=dvec, spot_size=math.radians(110), spot_blend=0.6, shadow_soft_size=0.03)
        B._light('POINT', '__lampfill', head + dvec * 0.12, '#ff7a1a', 8, shadow_soft_size=0.05)
        B._light('AREA', '__gcs', (EX - 0.38, WY + 0.17, WZ + 0.13), '#18e0a0', 14, aim=(0.2, -1, -0.2), shape='RECTANGLE', size=0.3, size_y=0.2)
        B._light('POINT', '__bulk', ((DOOR[0] + DOOR[1]) / 2, Y1 - 0.2, 2.35), '#ffc070', 30, shadow_soft_size=0.08)
    return assemble('garage', (-0.4, 0.5, 1.0), float(os.environ.get('GARAGE_EXPOSURE', '6.0')), lights)


# ================================================================================================ the studio
def studio():
    """A dark studio: the desk with two monitors and ARIA's hologram on its pad (desk), a big screen on the left wall
    showing the island (screen), the whiteboard of sticky notes over the couch (board), a 3D printer on its cabinet,
    a slatted acoustic wall with a magenta neon, a floor lamp, a wooden door out (Exit)."""
    start()
    rnd = random.Random(23)
    H = 3.0
    wallc, cap, slabc = '#2a2c40', '#18191f', '#1e1d24'
    p1, p2, black, black2, metal = '#5a4030', '#4d3628', '#141418', '#26262c', '#8a9098'
    cyan, magenta, paper = '#5ff3ff', '#ff2bd6', '#e8e2d6'
    DOOR = (2.8, 3.68)
    shell(H, wallc, cap, slabc, holes_back=[(DOOR[0], DOOR[1], 0, 2.12)])
    bx('skirt', (X1 - X0, 0.02, 0.1), (0, Y1 - 0.01, 0.05), cap, bev=0)
    bx('skirt', (0.02, Y1 - Y0, 0.1), (X0 + 0.01, 0, 0.05), cap, bev=0)
    # oak planks
    y, row, planks = Y0, 0, []
    while y < Y1 - 0.01:
        w = min(0.19, Y1 - y)
        x = X0 - (rnd.uniform(0.3, 1.4) if row else 0)
        x = max(x, X0)
        while x < X1 - 0.01:
            ln = min(rnd.uniform(1.2, 2.4), X1 - x)
            planks.append(bx('plank', (ln - 0.006, w - 0.006, 0.03), (x + ln / 2, y + w / 2, -0.015), p1 if rnd.random() < 0.5 else p2, bev=0.003))
            x += ln
        y += w; row += 1
    join(planks, 'sfloor')

    # ---- slatted acoustic wall behind the desk, a magenta neon on it
    SL0, SL1 = X0 + 0.02, -0.95
    bx('felt', (SL1 - SL0, 0.02, H - 0.02), ((SL0 + SL1) / 2, Y1 - 0.01, (H - 0.02) / 2), '#16161c', bev=0)
    x = SL0 + 0.02
    while x < SL1 - 0.01:
        bx('slat', (0.028, 0.022, H - 0.06), (x, Y1 - 0.031, (H - 0.06) / 2 + 0.02), '#7a5234', bev=0)
        x += 0.046
    NY = Y1 - 0.07
    pts = []
    for k in range(25):
        t = k / 24
        xx = -3.45 + t * 2.1
        amp = math.sin(t * math.pi) * (0.2 if k % 2 else -0.2) * (0.6 + 0.4 * math.sin(k * 1.7))
        pts.append((xx, NY, 2.35 + amp))
    n = B._tube('neon', pts, 0.012, magenta, sharp=True); B._glow(n, magenta, 9)
    for xx in (-3.3, -2.4, -1.5):
        cy('standoff', 0.008, 0.04, (xx, Y1 - 0.05, 2.35), metal, rot=(math.pi / 2, 0, 0), verts=8)

    # ---- the desk (desk): two monitors, keyboard, the ARIA pad and its hologram, speakers, odds
    DX0, DX1, DZ = -3.75, -1.25, 0.74
    DY = Y1 - 0.42
    HOLO = Vector((-3.4, DY + 0.05, DZ + 0.36))
    with group('Thing_desk'):
        bx('desktop', (DX1 - DX0, 0.75, 0.04), ((DX0 + DX1) / 2, DY, DZ - 0.02), '#7a5236', bev=0.012)
        for x in (DX0 + 0.06, DX1 - 0.06):
            bx('frame', (0.06, 0.65, 0.03), (x, DY, DZ - 0.06), black, bev=0)
            bx('leg', (0.06, 0.06, DZ - 0.07), (x, DY, (DZ - 0.07) / 2), black, bev=0.004)
            bx('foot', (0.07, 0.65, 0.03), (x, DY, 0.015), black, bev=0.004)
        bx('beam', (DX1 - DX0 - 0.12, 0.05, 0.05), ((DX0 + DX1) / 2, DY + 0.2, DZ - 0.08), black, bev=0)
        bx('deskmat', (1.1, 0.4, 0.004), (-2.5, DY - 0.12, DZ + 0.002), '#2a2a33', bev=0)
        for mx, yaw, col, st in ((-2.92, 12, '#2f6bff', 2.0), (-2.14, -12, '#7a5cff', 2.0)):
            mon = [bx('bezel', (0.64, 0.025, 0.38), (mx, DY + 0.13, DZ + 0.42), black, bev=0.006),
                   bx('mback', (0.4, 0.04, 0.24), (mx, DY + 0.16, DZ + 0.42), black2, bev=0.01),
                   rod('arm', (mx, DY + 0.18, DZ + 0.42), (mx + (0.2 if mx < -2.5 else -0.2), DY + 0.3, DZ + 0.3), 0.012, black2, 8)]
            sc = bx('screen', (0.61, 0.004, 0.35), (mx, DY + 0.116, DZ + 0.42), col, bev=0); B._glow(sc, col, st)
            mon.append(sc)
            for k in range(9):                                # lines of code / interface on the screens
                ln = rnd.uniform(0.12, 0.42) if mx < -2.5 else rnd.uniform(0.08, 0.2)
                xo = -0.27 + (rnd.uniform(0, 0.08) if mx < -2.5 else (0.0 if k < 5 else 0.3))
                mon.append(bx('text', (ln, 0.002, 0.012), (mx + xo + ln / 2, DY + 0.113, DZ + 0.56 - k * 0.032), '#c9d6ff' if k % 3 else '#ffb86b', bev=0))
            B._turn(join(mon, 'monitor'), math.radians(yaw), (mx, DY + 0.13, DZ))
        cy('pole', 0.02, 0.6, (-2.53, DY + 0.3, DZ + 0.3), black2, verts=10)
        bx('clampdesk', (0.08, 0.1, 0.06), (-2.53, DY + 0.3, DZ + 0.03), black2, bev=0.006)
        bx('keyboard', (0.44, 0.14, 0.025), (-2.53, DY - 0.13, DZ + 0.016), '#2c2c34', bev=0.006)
        for r_ in range(4):
            bx('keys', (0.4, 0.024, 0.008), (-2.53, DY - 0.18 + r_ * 0.032, DZ + 0.032), '#d8d6d0' if r_ else '#ff8a3a', bev=0)
        ball('mouse', 0.05, (-2.12, DY - 0.13, DZ + 0.018), black2, (0.62, 1, 0.36))
        for x in (-3.55, -1.45):
            bx('speaker', (0.13, 0.15, 0.22), (x, DY + 0.18, DZ + 0.11), '#2c2c34', bev=0.01)
            cy('cone', 0.04, 0.006, (x, DY + 0.104, DZ + 0.09), black, rot=(math.pi / 2, 0, 0), verts=14)
        cy('mug', 0.04, 0.095, (-1.6, DY - 0.18, DZ + 0.048), '#e8e2d6', verts=16)
        torus('handle', 0.026, 0.007, (-1.555, DY - 0.18, DZ + 0.05), '#e8e2d6', rot=(math.pi / 2, 0, 0), seg=12, mseg=4)
        bx('notebook', (0.17, 0.23, 0.014), (-1.75, DY - 0.05, DZ + 0.007), '#2a5a52', rot=(0, 0, math.radians(-10)), bev=0.003)
        rod('pen', (-1.78, DY - 0.16, DZ + 0.018), (-1.68, DY + 0.02, DZ + 0.018), 0.005, '#e8b517', 6)
        bx('phone', (0.075, 0.155, 0.009), (-3.0, DY - 0.2, DZ + 0.005), black, rot=(0, 0, math.radians(14)), bev=0.003)
        # headphone stand
        cy('hpbase', 0.06, 0.012, (-1.45, DY - 0.05, DZ + 0.006), black2, verts=14)
        rod('hppost', (-1.45, DY - 0.05, DZ), (-1.45, DY - 0.05, DZ + 0.28), 0.008, black2, 6)
        torus('hpband', 0.085, 0.01, (-1.45, DY - 0.05, DZ + 0.23), black, rot=(math.pi / 2, 0, math.pi / 2), seg=16, mseg=4)
        for s in (-1, 1):
            cy('hpcup', 0.04, 0.03, (-1.45, DY - 0.05 + s * 0.085, DZ + 0.17), '#3a3a44', rot=(math.pi / 2, 0, 0), verts=14)
        # ARIA: the pad and the hologram over it
        cy('holobase', 0.1, 0.035, (HOLO.x, HOLO.y, DZ + 0.018), black2, verts=24, bev=0.006)
        g = cy('holoring', 0.085, 0.006, (HOLO.x, HOLO.y, DZ + 0.038), cyan, verts=24); B._glow(g, cyan, 12)
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.1, location=HOLO)
        core = B.finish(bpy.context.active_object, cyan, 'holocore', smooth=0); B._glow(core, cyan, 10)
        for k, (rx, ry) in enumerate(((70, 0), (60, 55), (110, -40))):
            t = torus('holoorbit', 0.16 + k * 0.02, 0.004, tuple(HOLO), '#8ff8ff', rot=(math.radians(rx), math.radians(ry), 0), seg=32, mseg=4)
            B._glow(t, '#8ff8ff', 8)
        for k in range(6):
            a = k / 6 * math.tau
            p = HOLO + Vector((math.cos(a) * 0.22, math.sin(a) * 0.22, math.sin(a * 2) * 0.06))
            g = ball('holodot', 0.008, tuple(p), cyan); B._glow(g, cyan, 10)
        # PC tower under the desk with a lit edge
        bx('tower', (0.22, 0.46, 0.48), (-1.55, DY + 0.05, 0.25), '#1a1a20', bev=0.01)
        g = bx('towerled', (0.004, 0.42, 0.012), (-1.661, DY + 0.05, 0.47), magenta, bev=0); B._glow(g, magenta, 6)
        g = bx('towerfan', (0.004, 0.14, 0.14), (-1.661, DY - 0.05, 0.3), '#5ff3ff', bev=0); B._glow(g, '#5ff3ff', 1.5)
    B._tube('cable', [(-2.53, DY + 0.33, DZ - 0.05), (-2.4, DY + 0.33, 0.3), (-1.9, DY + 0.25, 0.02), (-1.6, DY + 0.1, 0.02)], 0.008, black)
    B._tube('cable', [(-3.4, DY + 0.33, DZ - 0.04), (-3.3, DY + 0.34, 0.2), (-3.0, DY + 0.3, 0.012), (-1.7, DY + 0.32, 0.012)], 0.006, black)
    # the chair, turned toward the room
    CX, CY = -2.3, DY - 0.85
    ch = [cy('post', 0.026, 0.36, (CX, CY, 0.26), metal, verts=10)]
    for k in range(5):
        a = k / 5 * math.tau + 0.2
        tip = (CX + math.cos(a) * 0.32, CY + math.sin(a) * 0.32, 0.07)
        ch.append(rod('spoke', (CX, CY, 0.09), tip, 0.02, black, 6))
        ch.append(ball('caster', 0.03, (tip[0], tip[1], 0.03), black))
    ch += [bx('seat', (0.52, 0.5, 0.08), (CX, CY + 0.02, 0.48), '#22222a', bev=0.03, segs=2),
           rod('backpost', (CX, CY - 0.22, 0.46), (CX, CY - 0.3, 0.7), 0.02, metal),
           bx('back', (0.48, 0.06, 0.62), (CX, CY - 0.31, 1.03), '#22222a', rot=(math.radians(-10), 0, 0), bev=0.03, segs=2),
           bx('headrest', (0.3, 0.06, 0.12), (CX, CY - 0.37, 1.42), '#22222a', rot=(math.radians(-10), 0, 0), bev=0.02)]
    for s in (-1, 1):
        ch.append(rod('armpost', (CX + s * 0.26, CY + 0.02, 0.48), (CX + s * 0.27, CY + 0.02, 0.68), 0.015, black))
        ch.append(bx('armrest', (0.06, 0.28, 0.03), (CX + s * 0.27, CY + 0.04, 0.69), black, bev=0.01))
    B._turn(join(ch, 'chair'), math.radians(-70), (CX, CY, 0))
    # a monstera between the desk and the couch
    cy('bigpot', 0.2, 0.42, (-0.75, 2.55, 0.21), '#c9c3b5', verts=24, r2=0.16, bev=0.01)
    cy('soil', 0.17, 0.01, (-0.75, 2.55, 0.415), '#2a1810', verts=20)
    B._plant((-0.75, 2.55, 0.42), rnd, 14, 1.15, 0.34, ['#3f7d2a', '#2f6a22', '#4a8f32'], up=(0.1, 0.65))

    # ---- the couch against the back wall, the whiteboard over it (board), a floor lamp, a guitar
    CX0, CX1, CYb = -0.35, 2.05, Y1 - 0.45
    couch, couch2 = '#8a4b34', '#7a4130'
    bx('couchbase', (CX1 - CX0, 0.86, 0.26), ((CX0 + CX1) / 2, CYb, 0.2), couch2, bev=0.03, segs=2)
    bx('couchback', (CX1 - CX0, 0.22, 0.48), ((CX0 + CX1) / 2, CYb + 0.32, 0.55), couch2, bev=0.05, segs=2)
    for s, x in ((-1, CX0 + 0.1), (1, CX1 - 0.1)):
        bx('arm', (0.2, 0.86, 0.36), (x, CYb, 0.42), couch2, bev=0.05, segs=2)
    for k in range(3):
        cw = (CX1 - CX0 - 0.4) / 3
        x = CX0 + 0.2 + cw * (k + 0.5)
        bx('seatcushion', (cw - 0.02, 0.62, 0.14), (x, CYb - 0.08, 0.4), couch, bev=0.04, segs=2)
        bx('backcushion', (cw - 0.03, 0.18, 0.4), (x, CYb + 0.16, 0.66), couch, rot=(math.radians(-10), 0, 0), bev=0.05, segs=2)
    for x in (CX0 + 0.12, CX1 - 0.12):
        cy('couchleg', 0.025, 0.07, (x, CYb - 0.36, 0.035), black, verts=8)
    bx('pillow', (0.4, 0.14, 0.36), (CX0 + 0.45, CYb + 0.02, 0.62), '#d0a040', rot=(math.radians(-15), 0, math.radians(14)), bev=0.06, segs=2)
    bx('pillow', (0.36, 0.13, 0.32), (CX1 - 0.45, CYb + 0.02, 0.6), '#d8d2c4', rot=(math.radians(-15), 0, math.radians(-10)), bev=0.06, segs=2)
    bx('throw', (0.6, 0.5, 0.03), (CX1 - 0.55, CYb - 0.12, 0.49), '#3f5a6e', rot=(0.06, 0.05, math.radians(8)), bev=0.012)
    bx('throwhang', (0.55, 0.03, 0.3), (CX1 - 0.55, CYb - 0.4, 0.36), '#3f5a6e', rot=(math.radians(8), 0, math.radians(8)), bev=0.01)
    WBx0, WBx1, WBz0, WBz1 = -0.15, 1.85, 1.32, 2.42
    with group('Thing_board'):
        bx('wbframe', (WBx1 - WBx0 + 0.04, 0.03, WBz1 - WBz0 + 0.04), ((WBx0 + WBx1) / 2, Y1 - 0.015, (WBz0 + WBz1) / 2), '#9aa0a6', bev=0.006)
        bx('wb', (WBx1 - WBx0, 0.006, WBz1 - WBz0), ((WBx0 + WBx1) / 2, Y1 - 0.033, (WBz0 + WBz1) / 2), '#e6e6e0', bev=0)
        bx('tray', (0.6, 0.05, 0.02), ((WBx0 + WBx1) / 2, Y1 - 0.05, WBz0 - 0.03), '#9aa0a6', bev=0)
        for k, c in enumerate(('#2a6ad2', '#d23a2a', '#1d1f22')):
            rod('marker', ((WBx0 + WBx1) / 2 - 0.2 + k * 0.14, Y1 - 0.055, WBz0 - 0.012), ((WBx0 + WBx1) / 2 - 0.08 + k * 0.14, Y1 - 0.055, WBz0 - 0.012), 0.008, c, 6)
        cols = ('#ffe066', '#ff8fc8', '#7ae0ff', '#a8f07a', '#ffb066')
        for cx_ in range(4):
            for cz in range(3):
                if rnd.random() < 0.18:
                    continue
                x = WBx0 + 0.14 + cx_ * 0.26 + rnd.uniform(-0.03, 0.03)
                z = WBz1 - 0.16 - cz * 0.25 + rnd.uniform(-0.03, 0.03)
                bx('note', (0.075 * 1.0 + 0.0, 0.003, 0.075), (x, Y1 - 0.038, z), rnd.choice(cols), rot=(0, math.radians(rnd.uniform(-6, 6)), 0), bev=0)
        for k in range(3):                                     # printed sheets and a sketch of a quad, taped on the right
            x = WBx1 - 0.55 + k * 0.17
            bx('sheet', (0.15, 0.003, 0.21), (x, Y1 - 0.038, WBz1 - 0.2 - (k % 2) * 0.06), paper, rot=(0, math.radians(rnd.uniform(-4, 4)), 0), bev=0)
        for (a, b2) in (((WBx1 - 0.52, 1.6), (WBx1 - 0.2, 1.8)), ((WBx1 - 0.52, 1.8), (WBx1 - 0.2, 1.6))):
            rod('stroke', (a[0], Y1 - 0.038, a[1]), (b2[0], Y1 - 0.038, b2[1]), 0.004, '#2a6ad2', 6)
        for (px, pz) in ((WBx1 - 0.52, 1.6), (WBx1 - 0.2, 1.8), (WBx1 - 0.52, 1.8), (WBx1 - 0.2, 1.6)):
            torus('rotor', 0.05, 0.003, (px, Y1 - 0.038, pz), '#2a6ad2', rot=(math.pi / 2, 0, 0), seg=16, mseg=3)
        for k in range(4):
            bx('stroke', (rnd.uniform(0.25, 0.6), 0.003, 0.008), (WBx0 + 0.55 + rnd.uniform(-0.05, 0.05), Y1 - 0.038, 1.52 - k * 0.045), '#1d1f22' if k else '#d23a2a', bev=0)
    # floor lamp right of the couch
    LX, LY = 2.38, 2.62
    cy('lampbase', 0.15, 0.025, (LX, LY, 0.0125), black, verts=20)
    rod('lamppole', (LX, LY, 0.02), (LX, LY, 1.55), 0.012, black, 8)
    cy('lampshade', 0.22, 0.32, (LX, LY, 1.6), '#e8d8b8', verts=24, r2=0.18)
    g = ball('lampbulb', 0.05, (LX, LY, 1.58), '#ffd09a'); B._glow(g, '#ffd09a', 20)
    g = cy('shadeglow', 0.17, 0.004, (LX, LY, 1.442), '#ffd09a', verts=20); B._glow(g, '#ffd09a', 12)
    # guitar on a stand
    GX, GY = 2.4, 1.85
    gt = [ball('body', 0.17, (GX, GY, 0.32), '#b5652c', (1, 0.32, 1.25)),
          ball('upper', 0.13, (GX, GY, 0.58), '#b5652c', (1, 0.32, 1.1)),
          cy('hole', 0.045, 0.004, (GX, GY - 0.055, 0.44), black, rot=(math.pi / 2, 0, 0), verts=14),
          bx('neck', (0.05, 0.03, 0.48), (GX, GY - 0.01, 0.92), '#3a2414', bev=0),
          bx('headstock', (0.08, 0.03, 0.17), (GX, GY - 0.005, 1.24), '#1d1f22', bev=0.006),
          bx('bridge', (0.12, 0.012, 0.025), (GX, GY - 0.056, 0.26), '#1d1f22', bev=0)]
    B._turn(join(gt, 'guitar'), math.radians(-25), (GX, GY, 0), rx=math.radians(-12))
    for s in (-1, 1):
        rod('gstand', (GX + s * 0.15, GY + 0.05, 0.0), (GX, GY + 0.16, 0.65), 0.008, black, 6)
        rod('gstand', (GX + s * 0.15, GY + 0.05, 0.0), (GX + s * 0.1, GY - 0.12, 0.18), 0.008, black, 6)

    # ---- the left wall: the big screen (screen) over a media console, tall speakers; the 3D printer and spools
    SY, SZ, SW, SH = -1.3, 1.5, 1.9, 1.07
    with group('Thing_screen'):
        bx('tvbezel', (0.05, SW + 0.04, SH + 0.04), (X0 + 0.045, SY, SZ), black, bev=0.006)
        bx('tvmount', (0.03, 0.4, 0.3), (X0 + 0.015, SY, SZ), black2, bev=0)
        face = grid('Face_screen', SW, SH, (X0 + 0.0715, SY, SZ), (math.pi / 2, 0, math.pi / 2), '#6aa0c8', 0.025)
    _screen_material(face)
    bx('console', (0.45, 2.4, 0.42), (X0 + 0.245, SY, 0.23), '#3a2a20', bev=0.01)
    for k in range(3):
        bx('consolefront', (0.006, 0.76, 0.32), (X0 + 0.47, SY - 0.8 + k * 0.8, 0.23), '#4d3628', bev=0)
        for j in range(12):
            bx('cslat', (0.008, 0.02, 0.3), (X0 + 0.475, SY - 1.15 + k * 0.8 + j * 0.06, 0.23), '#5e4330', bev=0)
    for k in range(4):
        cy('cfoot', 0.018, 0.02, (X0 + 0.25 + (k % 2) * 0.0, SY - 1.1 + (k // 2) * 2.2, 0.01), black, verts=8)
    bx('soundbar', (0.1, 0.95, 0.07), (X0 + 0.3, SY, 0.475), '#1d1f22', bev=0.02)
    bx('gameconsole', (0.3, 0.18, 0.06), (X0 + 0.25, SY + 0.78, 0.47), '#e8e6e0', rot=(0, 0, math.radians(4)), bev=0.012)
    bx('controller', (0.15, 0.1, 0.04), (X0 + 0.32, SY - 0.75, 0.46), '#1d1f22', rot=(0, 0, math.radians(-20)), bev=0.015)
    for k in range(5):
        bx('record', (0.31, 0.012, 0.31), (X0 + 0.2, SY - 1.08 + k * 0.016, 0.6), ('#c23a1a', '#1d1f22', '#d0a040', '#2a5a52', '#e8e2d6')[k], rot=(0, math.radians(-4), 0), bev=0)
    cy('spot', 0.05, 0.1, (X0 + 0.25, SY + 1.0, 0.49), '#c9c3b5', verts=12)
    B._plant((X0 + 0.25, SY + 1.0, 0.54), rnd, 8, 0.16, 0.08, ['#3f7d2a', '#4a8f32'], up=(0.3, 1.2))
    for y in (SY - 1.42, SY + 1.42):
        bx('tallspeaker', (0.24, 0.26, 1.05), (X0 + 0.22, y, 0.525), '#1d1f22', bev=0.012)
        for z in (0.45, 0.68, 0.9):
            cy('woofer', 0.07 if z < 0.9 else 0.03, 0.006, (X0 + 0.343, y, z), '#2c2c34', rot=(0, math.pi / 2, 0), verts=16)
    # printer cabinet, the printer (a bed-slinger), a floating shelf of spools and prints
    PX0, PY0, PY1, PZ = X0 + 0.02, 0.45, 1.55, 0.74
    bx('cabinet', (0.55, PY1 - PY0, PZ), (PX0 + 0.275, (PY0 + PY1) / 2, PZ / 2), '#9e9a93', bev=0.01)
    for k in range(2):
        bx('cabdoor', (0.006, (PY1 - PY0) / 2 - 0.02, PZ - 0.06), (PX0 + 0.553, PY0 + (PY1 - PY0) * (0.25 + k * 0.5), PZ / 2), '#8e8a84', bev=0)
        bx('cabknob', (0.02, 0.012, 0.08), (PX0 + 0.56, (PY0 + PY1) / 2 + (k - 0.5) * 0.08, PZ * 0.6), black, bev=0)
    PC = Vector((PX0 + 0.28, (PY0 + PY1) / 2, PZ))
    pr = '#ff6a13'
    bx('pbase', (0.38, 0.34, 0.06), (PC.x, PC.y, PZ + 0.03), '#2c2c34', bev=0.006)
    for s in (-1, 1):
        rod('prail', (PC.x - 0.2, PC.y + s * 0.08, PZ + 0.07), (PC.x + 0.2, PC.y + s * 0.08, PZ + 0.07), 0.006, metal, 6)
    bx('bed', (0.26, 0.26, 0.008), (PC.x + 0.03, PC.y, PZ + 0.085), '#1d1f22', bev=0)
    bx('print', (0.06, 0.06, 0.05), (PC.x + 0.03, PC.y - 0.03, PZ + 0.114), pr, bev=0.006)
    cy('print2', 0.03, 0.03, (PC.x + 0.06, PC.y + 0.06, PZ + 0.104), pr, verts=12)
    for s in (-1, 1):
        bx('zframe', (0.03, 0.03, 0.44), (PC.x - 0.12, PC.y + s * 0.2, PZ + 0.28), '#2c2c34', bev=0)
    bx('ztop', (0.03, 0.43, 0.03), (PC.x - 0.12, PC.y, PZ + 0.5), '#2c2c34', bev=0)
    rod('xgantry', (PC.x - 0.1, PC.y - 0.2, PZ + 0.26), (PC.x - 0.1, PC.y + 0.2, PZ + 0.26), 0.008, metal, 6)
    bx('head', (0.07, 0.07, 0.09), (PC.x - 0.05, PC.y - 0.02, PZ + 0.23), pr, bev=0.008)
    bx('lcd', (0.06, 0.12, 0.05), (PC.x + 0.2, PC.y - 0.1, PZ + 0.04), '#2c2c34', rot=(0, math.radians(-20), 0), bev=0.004)
    g = bx('lcdglow', (0.004, 0.09, 0.03), (PC.x + 0.23, PC.y - 0.1, PZ + 0.045), '#79b8ff', rot=(0, math.radians(-20), 0), bev=0); B._glow(g, '#79b8ff', 5)
    rod('spoolarm', (PC.x - 0.12, PC.y + 0.0, PZ + 0.52), (PC.x - 0.12, PC.y + 0.0, PZ + 0.58), 0.006, metal, 6)
    cy('spool', 0.1, 0.07, (PC.x - 0.12, PC.y, PZ + 0.64), pr, rot=(0, math.pi / 2, 0), verts=20)
    B._tube('filament', [(PC.x - 0.1, PC.y + 0.02, PZ + 0.62), (PC.x + 0.02, PC.y + 0.05, PZ + 0.5), (PC.x - 0.05, PC.y - 0.02, PZ + 0.28)], 0.002, pr)
    bx('floatshelf', (0.24, 1.1, 0.035), (X0 + 0.12, (PY0 + PY1) / 2, 1.72), '#7a5236', bev=0.006)
    for k, c in enumerate(('#e8e6e0', '#2a6ad2', '#1d1f22', '#a8f07a')):
        cy('spoolshelf', 0.1, 0.07, (X0 + 0.13, PY0 + 0.15 + k * 0.17, 1.84), c, rot=(math.pi / 2, 0, 0), verts=18)
    # a printed boat and a printed model plane at the shelf's end
    bx('benchy', (0.06, 0.04, 0.025), (X0 + 0.13, PY1 - 0.18, 1.75), pr, bev=0.008)
    bx('benchycab', (0.03, 0.03, 0.03), (X0 + 0.125, PY1 - 0.18, 1.78), pr, bev=0.004)
    pl = [rod('fus', (X0 + 0.13, PY1 - 0.14, 1.8), (X0 + 0.13, PY1 + 0.04, 1.8), 0.012, '#d8d6d0', 8),
          bx('wing', (0.2, 0.04, 0.006), (X0 + 0.13, PY1 - 0.07, 1.8), '#d8d6d0', bev=0)]
    B._turn(join(pl, 'printedplane'), math.radians(20), (X0 + 0.13, PY1 - 0.05, 1.8))
    # a drone case and a filament carton by the cabinet
    bx('dronecase', (0.5, 0.36, 0.2), (X0 + 0.9, 1.25, 0.1), '#1d1f22', rot=(0, 0, math.radians(-14)), bev=0.03)
    bx('carton', (0.24, 0.24, 0.24), (X0 + 0.78, 0.6, 0.12), '#a7825a', rot=(0, 0, math.radians(10)), bev=0.008)

    # ---- the middle: rug, coffee table with odds, a beanbag facing the screen
    bx('rug', (3.0, 2.1, 0.012), (0.85, 1.05, 0.006), '#a39a8a', bev=0)
    bx('rugfield', (2.84, 1.94, 0.004), (0.85, 1.05, 0.014), '#4b5666', bev=0)
    bx('coffeetop', (1.1, 0.55, 0.04), (0.85, 1.35, 0.4), '#7a5236', bev=0.01)
    for dx_ in (-0.48, 0.48):
        for dy_ in (-0.22, 0.22):
            rod('ctleg', (0.85 + dx_, 1.35 + dy_, 0.38), (0.85 + dx_ * 1.03, 1.35 + dy_ * 1.03, 0.016), 0.015, black, 6)
    bx('ctshelf', (1.0, 0.45, 0.02), (0.85, 1.35, 0.12), '#5e4330', bev=0)
    bx('laptop', (0.32, 0.22, 0.02), (0.6, 1.4, 0.43), '#9aa0a6', rot=(0, 0, math.radians(8)), bev=0.006)
    bx('controller', (0.15, 0.1, 0.04), (1.05, 1.25, 0.44), '#e8e6e0', rot=(0, 0, math.radians(30)), bev=0.015)
    for k in range(3):
        bx('book', (0.24, 0.17, 0.03), (1.15, 1.45, 0.435 + k * 0.03), ('#2a5a52', '#c23a1a', '#d8d2c4')[k], rot=(0, 0, math.radians(rnd.uniform(-10, 10))), bev=0.004)
    # a small quad on the table
    q = [bx('qbody', (0.08, 0.05, 0.025), (0.9, 1.5, 0.44), '#1d1f22', bev=0.006)]
    for a in range(4):
        ang = math.radians(45 + a * 90)
        q.append(bx('qarm', (0.13, 0.015, 0.008), (0.9 + math.cos(ang) * 0.06, 1.5 + math.sin(ang) * 0.06, 0.43), '#1d1f22', rot=(0, 0, ang), bev=0))
        q.append(cy('qprop', 0.045, 0.004, (0.9 + math.cos(ang) * 0.12, 1.5 + math.sin(ang) * 0.12, 0.445), '#ff6a13', verts=14))
    join(q, 'tinyquad')
    cy('mug2', 0.04, 0.09, (0.45, 1.2, 0.465), '#2a5a52', verts=14)
    ball('beanbag', 0.42, (-0.7, 0.05, 0.3), '#2f5f5a', (1.05, 1.0, 0.72))
    ball('beandent', 0.3, (-0.85, 0.05, 0.5), '#2f5f5a', (1, 1.05, 0.5))

    # ---- the way out: a wooden door, coat hooks, shoes and a backpack
    door(DOOR[0], DOOR[1], 2.1, cap, '#4a3a2e', '#c9a24a', H)
    bx('hookrail', (0.24, 0.03, 0.06), (3.86, Y1 - 0.015, 1.65), '#7a5236', bev=0.004)
    for k in range(2):
        rod('hook', (3.8 + k * 0.12, Y1 - 0.03, 1.65), (3.8 + k * 0.12, Y1 - 0.08, 1.68), 0.006, metal, 6)
    bx('jacket', (0.36, 0.08, 0.6), (3.82, Y1 - 0.08, 1.32), '#3b4a33', rot=(0, math.radians(-4), 0), bev=0.03, segs=2)
    bx('backpack', (0.3, 0.2, 0.42), (3.65, Y1 - 0.2, 0.21), '#1d1f22', rot=(0, 0, math.radians(-12)), bev=0.06, segs=2)
    for k, (x, y, a) in enumerate(((3.1, 2.55, 15), (3.28, 2.5, -10))):
        s = [bx('shoe', (0.11, 0.27, 0.07), (x, y, 0.05), '#d8d6d0', bev=0.03), bx('sole', (0.115, 0.28, 0.025), (x, y, 0.0125), '#2a2a2e', bev=0.008)]
        B._turn(join(s, 'shoe'), math.radians(a), (x, y, 0))

    def lights():
        bx('__ceil', (X1 - X0 + 0.8, Y1 - Y0 + 0.8, 0.05), (0, 0, H + 0.06), wallc, bev=0)
        world_fill('#232842', float(os.environ.get('STUDIO_FILL', '14')))
        B._light('POINT', '__holo', tuple(HOLO), '#5ff3ff', 30, shadow_soft_size=0.12)
        for mx, col in ((-2.92, '#2f6bff'), (-2.14, '#7a5cff')):
            B._light('AREA', '__mon', (mx, DY + 0.09, DZ + 0.42), col, 14, aim=(0, -1, -0.1), shape='RECTANGLE', size=0.6, size_y=0.34)
        B._light('AREA', '__tv', (X0 + 0.1, SY, SZ), '#7fb0d8', 70, aim=(1, 0, -0.1), shape='RECTANGLE', size=SW, size_y=SH)
        for xx in (-3.2, -2.4, -1.6):
            B._light('POINT', '__neon', (xx, Y1 - 0.25, 2.35), magenta, 16, shadow_soft_size=0.2)
        B._light('POINT', '__floorlamp', (LX, LY, 1.55), '#ffb070', 45, shadow_soft_size=0.1)
        B._light('POINT', '__tower', (-1.75, DY - 0.1, 0.35), magenta, 3, shadow_soft_size=0.1)
    return assemble('studio', (-0.5, 0.6, 1.0), float(os.environ.get('STUDIO_EXPOSURE', '9.3')), lights)


def _screen_material(face):
    """The big screen's face during the bake: assets/world-hero.webp as emission (cropped to the island), so its
    baked colours and the light it throws are the island's."""
    path = os.path.join(ROOT, 'assets', 'world-hero.webp')
    m = bpy.data.materials.new('screenface'); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (0.01, 0.01, 0.01, 1)
    if os.path.exists(path):
        tc = nt.nodes.new('ShaderNodeTexCoord')
        mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Location'].default_value = (0.47, 0.25, 0); mp.inputs['Scale'].default_value = (0.5, 0.5625, 1)
        tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = bpy.data.images.load(path); tx.extension = 'EXTEND'
        nt.links.new(tc.outputs['UV'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], tx.inputs['Vector'])
        nt.links.new(tx.outputs['Color'], b.inputs['Emission Color'])
    else:
        b.inputs['Emission Color'].default_value = lin('#6aa0c8')
    b.inputs['Emission Strength'].default_value = 1.6
    face.data.materials.clear(); face.data.materials.append(m)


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
for fn in (garage, studio):
    if not only or fn.__name__ in only:
        p = fn()
        if os.environ.get('INTERIOR_PREVIEW'):
            preview(p, os.environ['INTERIOR_PREVIEW'], fn.__name__)
