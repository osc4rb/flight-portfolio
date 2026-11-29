"""interior_bullets.py - the Falcon Bullets room: a cadet's dorm-room desk corner (Room.js interior behind door 2).

Run (Blender 4.5 LTS portable, unpacked in tools/blender/):
    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/interior_bullets.py -- world/models bullets

Writes world/models/interior-bullets.glb. Same method and helpers as interior_garage_studio.py (copied, so the room
builders can run side by side): primitives in code, Cycles light baked into the vertex colours, one white material.
Env: INTERIOR_SAMPLES (default 160), INTERIOR_PREVIEW=<dir>, BULLETS_EXPOSURE, BULLETS_FILL.

The room is 8 x 6 m around the origin, floor top at 0, walls at the back (Blender +Y) and the left (Blender -X).
Nodes (glTF names): Room (static props), Thing_monitor, Thing_board, Thing_printer (each its own mesh, origin at its
bounds' centre), Exit (door leaf, origin on its hinge), Focus.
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



# ================================================================================================ the bullets room
def bullets():
    """A dorm room's desk corner: an L-shaped desk in the back-left corner with a monitor showing a form of rows
    (monitor), a cork board of pinned index cards over it (board), a laser printer on a drawer cart with a page
    coming out (printer), a bookshelf, a twin bed with a grey blanket, a window with blinds, a wooden door out (Exit)."""
    start()
    rnd = random.Random(41)
    H = 2.9
    wallc, cap, slabc = '#c9c0a6', '#3a3a3d', '#2c2b2a'
    trim = '#8d867a'
    tile, joint = '#8c8a83', '#6e6c66'
    wood, woodd = '#a9794a', '#7d5632'
    black, black2, metal = '#17181b', '#2b2d31', '#8a9098'
    navy, blanket, sheet = '#1f2f4f', '#5d6168', '#d9d8d2'
    DOOR = (2.8, 3.68)
    WIN = (0.9, 2.3, 1.05, 2.35)                              # window in the left wall: y0, y1, z0, z1
    shell(H, wallc, cap, slabc, holes_back=[(DOOR[0], DOOR[1], 0, 2.12)], holes_left=[(WIN[0], WIN[1], WIN[2], WIN[3])])
    bx('skirt', (X1 - X0, 0.02, 0.1), (0, Y1 - 0.01, 0.05), trim, bev=0)
    bx('skirt', (0.02, Y1 - Y0, 0.1), (X0 + 0.01, 0, 0.05), trim, bev=0)
    # ---- speckled vinyl tile floor, 0.3 m tiles
    bx('gfloor', (X1 - X0, Y1 - Y0, 0.04), (0, 0, -0.02), tile, bev=0)['step'] = 0.08
    post_floor('gfloor', mottle=0.07)
    for k in range(1, 27):
        bx('tj', (0.006, Y1 - Y0, 0.002), (X0 + k * 0.3, 0, 0.001), joint, bev=0)
    for k in range(1, 20):
        bx('tj', (X1 - X0, 0.006, 0.002), (0, Y0 + k * 0.3, 0.001), joint, bev=0)
    bx('rug', (1.7, 1.2, 0.012), (-2.0, 1.3, 0.006), navy, bev=0.004)
    bx('rugband', (1.5, 1.0, 0.004), (-2.0, 1.3, 0.013), '#2a3d63', bev=0)

    # ---- window in the left wall: frame, blind slats, bright sky outside
    wy, wz = (WIN[0] + WIN[1]) / 2, (WIN[2] + WIN[3]) / 2
    ww, wh = WIN[1] - WIN[0], WIN[3] - WIN[2]
    sky = bx('sky', (0.02, ww + 0.1, wh + 0.1), (X0 - 0.55, wy, wz), '#cfe3f5', bev=0); B._glow(sky, '#cfe3f5', 2.2); sky.visible_shadow = False
    for z in (WIN[2] - 0.02, WIN[3] + 0.02):
        bx('wframe', (0.1, ww + 0.1, 0.05), (X0 + 0.02, wy, z), '#e2ded0', bev=0.005)
    for y in (WIN[0] - 0.02, WIN[1] + 0.02):
        bx('wframe', (0.1, 0.05, wh), (X0 + 0.02, y, wz), '#e2ded0', bev=0.005)
    bx('wmullion', (0.06, 0.04, wh), (X0 + 0.02, wy, wz), '#e2ded0', bev=0.005)
    bx('sill', (0.2, ww + 0.2, 0.03), (X0 + 0.08, wy, WIN[2] - 0.04), '#e2ded0', bev=0.006)
    for k in range(15):                                          # blinds, drawn part way
        z = WIN[3] - 0.06 - k * 0.058
        bx('slat', (0.03, ww - 0.04, 0.03), (X0 + 0.12, wy, z), '#d9d4c3', rot=(0.5, 0, 0), bev=0)
    bx('headrail', (0.06, ww, 0.05), (X0 + 0.12, wy, WIN[3] - 0.01), '#b9b4a3', bev=0.004)
    rod('wand', (X0 + 0.14, WIN[1] - 0.05, WIN[3] - 0.04), (X0 + 0.14, WIN[1] - 0.05, WIN[3] - 0.9), 0.006, '#c8c3b2', 6)
    bx('radiator', (0.12, 1.1, 0.6), (X0 + 0.08, wy - 0.1, 0.38), '#d8d3c4', bev=0.01)
    for k in range(9):
        bx('fin', (0.03, 0.04, 0.5), (X0 + 0.15, wy - 0.58 + k * 0.12, 0.38), '#c9c4b4', bev=0)

    # ---- the L-shaped desk in the corner: top along the back wall, return along the left wall
    DZ = 0.75
    DX0, DX1, DD = X0, -0.75, 0.7                              # back run: x from the corner, depth 0.7
    RY0, RY1, RD = 0.0, 2.3, 0.62                              # return along the left wall: y range, depth 0.62
    bx('desktop', (DX1 - DX0, DD, 0.035), ((DX0 + DX1) / 2, Y1 - DD / 2, DZ - 0.0175), wood, bev=0.006)
    bx('desktop', (RD, RY1 - RY0 - 0.001, 0.035), (X0 + RD / 2, (RY0 + RY1) / 2 - 0.001, DZ - 0.0175), wood, bev=0.006)
    for x, y in ((DX1 - 0.04, Y1 - DD + 0.04), (DX1 - 0.04, Y1 - 0.04), (X0 + RD - 0.04, RY0 + 0.04), (X0 + RD - 0.04, RY1 - DD + 0.04)):
        bx('deskleg', (0.045, 0.045, DZ - 0.035), (x, y, (DZ - 0.035) / 2), metal, bev=0.003)
    bx('modesty', (0.02, 0.5, 0.4), (X0 + RD - 0.04, 1.4, 0.5), wood, bev=0)
    bx('modesty', (1.6, 0.02, 0.4), (-2.9, Y1 - DD + 0.04, 0.5), wood, bev=0)
    PX0, PX1 = -1.5, DX1 - 0.02                                 # drawer pedestal at the right end of the back run
    bx('pedestal', (PX1 - PX0, DD - 0.06, DZ - 0.04), ((PX0 + PX1) / 2, Y1 - DD / 2, (DZ - 0.04) / 2), woodd, bev=0.008)
    for k in range(3):
        z = 0.15 + k * 0.2
        bx('drawer', (PX1 - PX0 - 0.04, 0.012, 0.17), ((PX0 + PX1) / 2, Y1 - DD + 0.03, z + 0.07), wood, bev=0.005)
        bx('pull', (0.12, 0.015, 0.012), ((PX0 + PX1) / 2, Y1 - DD + 0.015, z + 0.12), metal, bev=0)
    cy('wastebin', 0.14, 0.34, (-3.2, 1.6, 0.17), '#303236', verts=16, r2=0.12)
    bx('duffel', (0.75, 0.3, 0.3), (-3.1, 2.6, 0.17), '#3d4a38', rot=(0, 0, math.radians(8)), bev=0.04, segs=2)
    rod('strap', (-3.4, 2.5, 0.31), (-2.8, 2.55, 0.31), 0.012, black, 6)

    # ---- desk lamp
    LX, LY = -3.55, 2.65
    cy('lampbase', 0.09, 0.025, (LX, LY, DZ + 0.0125), black, verts=16)
    rod('lamparm1', (LX, LY, DZ + 0.02), (LX + 0.12, LY - 0.05, DZ + 0.38), 0.008, black, 6)
    rod('lamparm2', (LX + 0.12, LY - 0.05, DZ + 0.38), (LX + 0.3, LY - 0.12, DZ + 0.43), 0.008, black, 6)
    bx('lamphead', (0.2, 0.09, 0.05), (LX + 0.34, LY - 0.14, DZ + 0.43), black, rot=(0, 0.25, math.radians(-20)), bev=0.012)
    lamp = bx('lampled', (0.17, 0.07, 0.006), (LX + 0.35, LY - 0.14, DZ + 0.405), '#fff2d0', rot=(0, 0.25, math.radians(-20)), bev=0)
    B._glow(lamp, '#ffe9bd', 6); lamp.visible_shadow = False

    # ---- the monitor (Thing_monitor): a 24 in panel on a stand showing a form of rows, a keyboard, a mouse
    MX, MY = -2.05, 2.72
    with group('Thing_monitor'):
        bx('mbezel', (0.56, 0.026, 0.34), (MX, MY, DZ + 0.31), black, bev=0.008)
        scr = bx('mscreen', (0.52, 0.004, 0.3), (MX, MY - 0.015, DZ + 0.31), '#26405f', bev=0)
        B._glow(scr, '#2a4d7a', 1.4); scr.visible_shadow = False
        hb = bx('mui', (0.50, 0.003, 0.03), (MX, MY - 0.0175, DZ + 0.445), '#173a63', bev=0); B._glow(hb, '#1d4c82', 1.0)
        for r in range(6):
            z = DZ + 0.395 - r * 0.045
            row = bx('mui', (0.48, 0.003, 0.034), (MX, MY - 0.0175, z), '#e7ecf2', bev=0); B._glow(row, '#e7ecf2', 1.5)
            for x0, w, col in ((-0.22, 0.07, '#4f89c8'), (-0.11, 0.16 + 0.05 * (r % 3), '#9aa6b5'), (0.12, 0.09 + 0.02 * (r % 2), '#c9d2de')):
                s = bx('mui', (w, 0.003, 0.016), (MX + x0 + w / 2, MY - 0.0195, z), col, bev=0); B._glow(s, col, 1.4)
        btn = bx('mui', (0.10, 0.003, 0.026), (MX + 0.17, MY - 0.0175, DZ + 0.2), '#2f9e5b', bev=0); B._glow(btn, '#2f9e5b', 1.4)
        bx('mchin', (0.2, 0.02, 0.025), (MX, MY, DZ + 0.12), black2, bev=0.004)
        cy('mneck', 0.025, 0.2, (MX, MY + 0.07, DZ + 0.1), black2, verts=12)
        bx('mfoot', (0.28, 0.2, 0.012), (MX, MY, DZ + 0.006), black2, bev=0.005)
        pw = bx('mpower', (0.01, 0.004, 0.004), (MX + 0.24, MY - 0.014, DZ + 0.15), '#3cff7a', bev=0); B._glow(pw, '#3cff7a', 6)
    bx('keyboard', (0.44, 0.14, 0.02), (MX - 0.02, 2.28, DZ + 0.01), '#d8d8d3', bev=0.006)
    for r in range(4):
        for c in range(15):
            bx('key', (0.024, 0.024, 0.006), (MX - 0.02 - 0.2 + c * 0.0285, 2.28 - 0.045 + r * 0.03, DZ + 0.023), '#bfc0bb', bev=0)
    bx('mousepad', (0.22, 0.2, 0.004), (MX + 0.45, 2.3, DZ + 0.002), '#3a3d44', bev=0)
    bx('mouse', (0.06, 0.1, 0.03), (MX + 0.45, 2.3, DZ + 0.019), black2, bev=0.012, segs=2)
    # laptop (closed), calculator and a stack of paper on the return
    bx('laptop', (0.24, 0.34, 0.02), (X0 + 0.33, 0.55, DZ + 0.01), '#9ea3a8', bev=0.006)
    bx('laptoplogo', (0.05, 0.05, 0.002), (X0 + 0.33, 0.55, DZ + 0.021), '#d9dcde', bev=0)
    bx('calc', (0.08, 0.14, 0.012), (X0 + 0.3, 1.1, DZ + 0.006), '#2e3033', rot=(0, 0, math.radians(15)), bev=0.004)
    for k in range(8):
        bx('calckey', (0.012, 0.014, 0.004), (X0 + 0.27 + (k % 3) * 0.02, 1.07 + (k // 3) * 0.025, DZ + 0.014), '#8e9298', rot=(0, 0, math.radians(15)), bev=0)
    for k in range(14):
        bx('sheet', (0.22, 0.28, 0.003), (X0 + 0.3, 1.65, DZ + 0.002 + k * 0.003), sheet, rot=(0, 0, math.radians(rnd.uniform(-4, 4))), bev=0)
    cy('mug', 0.04, 0.09, (-3.0, 2.7, DZ + 0.045), '#2d5fa8', verts=16)
    for k, col in enumerate(('#d23a2a', '#1a1a1a', '#2a6ad2', '#e8b517')):
        rod('pen', (-3.0 + 0.01 * k - 0.015, 2.7, DZ + 0.09), (-3.0 + 0.03 * k - 0.03, 2.68 + 0.01 * k, DZ + 0.19), 0.005, col, 6)
    rod('hlight', (-2.85, 2.38, DZ + 0.008), (-2.7, 2.43, DZ + 0.008), 0.008, '#f2e63a', 8)
    bx('stapler', (0.14, 0.04, 0.04), (-3.1, 2.45, DZ + 0.02), '#2f3235', rot=(0, 0, math.radians(-12)), bev=0.008)
    bx('binder', (0.3, 0.34, 0.05), (-1.25, 2.4, DZ + 0.025), '#1d3b6e', rot=(0, 0, math.radians(7)), bev=0.006)
    bx('bindertab', (0.3, 0.008, 0.045), (-1.27, 2.23, DZ + 0.025), '#cfd2d6', rot=(0, 0, math.radians(7)), bev=0)
    for k in range(3):
        bx('sticky', (0.07, 0.07, 0.003), (-1.0, 2.0 - k * 0.09, DZ + 0.002), ('#f2e63a', '#f08fb0', '#8fd0f0')[k], rot=(0, 0, math.radians(rnd.uniform(-20, 20))), bev=0)

    # ---- the cork board over the desk (Thing_board): wood frame, cork, index cards with ruled lines, pins, string
    BX0, BX1, BZ0, BZ1 = -3.6, -0.9, 1.35, 2.45
    BY = Y1 - 0.03
    with group('Thing_board'):
        grid('corkface', BX1 - BX0, BZ1 - BZ0, ((BX0 + BX1) / 2, BY, (BZ0 + BZ1) / 2), (math.pi / 2, 0, 0), '#b98755', 0.045)
        bx('corkback', (BX1 - BX0, 0.008, BZ1 - BZ0), ((BX0 + BX1) / 2, BY + 0.006, (BZ0 + BZ1) / 2), '#7a5a38', bev=0)
        for z in (BZ0 - 0.02, BZ1 + 0.02):
            bx('bframe', (BX1 - BX0 + 0.08, 0.04, 0.04), ((BX0 + BX1) / 2, BY - 0.005, z), '#6e4a2c', bev=0.006)
        for x in (BX0 - 0.02, BX1 + 0.02):
            bx('bframe', (0.04, 0.04, BZ1 - BZ0), (x, BY - 0.005, (BZ0 + BZ1) / 2), '#6e4a2c', bev=0.006)
        cw, ch = 0.127 * 1.6, 0.0765 * 1.6
        cols = ('#f3efe2', '#f3efe2', '#f2e68a', '#a9d3ef', '#f0b6c8', '#f3efe2', '#bfe3b5')
        k = 0
        for r in range(7):
            for c in range(10):
                if rnd.random() < 0.18:
                    continue
                cx = BX0 + 0.14 + c * 0.265 + rnd.uniform(-0.03, 0.03)
                cz = BZ1 - 0.1 - r * 0.145 + rnd.uniform(-0.02, 0.02)
                ca = math.radians(rnd.uniform(-5, 5))
                yy = BY - 0.012 - (k % 3) * 0.003; k += 1
                bx('card', (cw, 0.003, ch), (cx, yy, cz), rnd.choice(cols), rot=(0, ca, 0), bev=0)
                for ln in range(5):                              # ruled lines, never letters
                    off = ch / 2 - 0.012 - ln * 0.02
                    lw = cw * (0.82 if ln else 0.5) * rnd.uniform(0.8, 1.0)
                    bx('rule', (lw, 0.0015, 0.0022), (cx - (cw - lw) / 2 * 0.9, yy - 0.002, cz + off), '#b33a3a' if ln == 0 else '#5a6b86', rot=(0, ca, 0), bev=0)
                ball('pin', 0.009, (cx, yy - 0.012, cz + ch * 0.42), rnd.choice(('#d23a2a', '#2a6ad2', '#f2c230', '#2aa24a', '#e8e8e8')), segs=8, rings=4)
        B._tube('string', [(BX0 + 0.3, BY - 0.03, BZ1 - 0.2), (BX0 + 1.1, BY - 0.032, BZ0 + 0.5), (BX1 - 0.4, BY - 0.03, BZ1 - 0.25)], 0.0025, '#b3241c')

    # ---- the printer and its cart (Thing_printer): a laser printer on a drawer cart, a page in the tray
    PXc, PYc = -0.3, 2.55
    bx('cartbody', (0.5, 0.45, 0.46), (PXc, PYc, 0.26), woodd, bev=0.008)
    for k in range(2):
        bx('cartdrawer', (0.44, 0.012, 0.18), (PXc, PYc - 0.228, 0.15 + k * 0.2), wood, bev=0.004)
        bx('cartpull', (0.1, 0.015, 0.012), (PXc, PYc - 0.238, 0.2 + k * 0.2), metal, bev=0)
    for x, y in ((PXc - 0.22, PYc - 0.18), (PXc + 0.22, PYc - 0.18), (PXc - 0.22, PYc + 0.18), (PXc + 0.22, PYc + 0.18)):
        cy('castor', 0.025, 0.03, (x, y, 0.015), black, verts=10)
    CZ = 0.49
    with group('Thing_printer'):
        bx('pbody', (0.44, 0.38, 0.24), (PXc, PYc, CZ + 0.12), '#d4d4cf', bev=0.015, segs=2)
        bx('ptop', (0.44, 0.38, 0.02), (PXc, PYc, CZ + 0.25), '#8b8e92', bev=0.01)
        bx('plid', (0.4, 0.18, 0.02), (PXc, PYc + 0.07, CZ + 0.27), '#c3c4c0', rot=(-0.05, 0, 0), bev=0.006)
        bx('ppanel', (0.18, 0.1, 0.012), (PXc + 0.1, PYc - 0.1, CZ + 0.265), black2, rot=(0.25, 0, 0), bev=0.004)
        for k, col in enumerate(('#3cff7a', '#f2c230', '#222222')):
            lg = bx('pled', (0.01, 0.01, 0.006), (PXc + 0.05 + k * 0.035, PYc - 0.115, CZ + 0.274), col, bev=0)
            if k < 2:
                B._glow(lg, col, 8)
        bx('pfront', (0.34, 0.01, 0.1), (PXc, PYc - 0.192, CZ + 0.1), '#9a9da1', bev=0.004)
        bx('pslot', (0.3, 0.012, 0.012), (PXc, PYc - 0.196, CZ + 0.16), black, bev=0)
        bx('ptray', (0.3, 0.2, 0.02), (PXc, PYc - 0.3, CZ + 0.02), '#c8c9c5', rot=(0.18, 0, 0), bev=0.006)
        bx('ppaper', (0.22, 0.32, 0.004), (PXc, PYc - 0.31, CZ + 0.036), sheet, rot=(0.18, 0, 0), bev=0)
        for ln in range(7):                                      # printed rows on the page
            bx('rule', (0.16, 0.012, 0.0015), (PXc - 0.02, PYc - 0.2 - ln * 0.035, CZ + 0.043 - ln * 0.0063), '#6a7080', rot=(0.18, 0, 0), bev=0)
        bx('pfeed', (0.3, 0.14, 0.012), (PXc, PYc + 0.2, CZ + 0.3), '#d8d8d3', rot=(-0.6, 0, 0), bev=0.003)
        bx('pfeedp', (0.22, 0.003, 0.2), (PXc, PYc + 0.17, CZ + 0.36), sheet, rot=(-0.15, 0, 0), bev=0)
    bx('ream', (0.22, 0.3, 0.05), (0.18, 2.62, 0.025), '#e8e4dc', bev=0.004)
    bx('reamwrap', (0.222, 0.302, 0.012), (0.18, 2.62, 0.025), '#a33a2a', bev=0)
    bx('ream', (0.22, 0.3, 0.05), (0.18, 2.62, 0.075), '#e8e4dc', bev=0.004)
    bx('cardbox', (0.3, 0.2, 0.18), (0.62, 2.62, 0.09), '#a7825a', bev=0.006)

    # ---- the swivel chair at the desk
    CHX, CHY = -2.0, 1.55
    for k in range(5):
        a = k * 2 * math.pi / 5 + 0.3
        rod('chairleg', (CHX, CHY, 0.12), (CHX + 0.3 * math.cos(a), CHY + 0.3 * math.sin(a), 0.07), 0.014, black2, 6)
        cy('caster', 0.028, 0.03, (CHX + 0.31 * math.cos(a), CHY + 0.31 * math.sin(a), 0.03), black, verts=10)
    cy('gas', 0.028, 0.34, (CHX, CHY, 0.29), '#4a4c50', verts=10)
    bx('seat', (0.47, 0.46, 0.07), (CHX, CHY, 0.5), '#2c3a56', bev=0.025, segs=2)
    bx('back', (0.44, 0.07, 0.5), (CHX, CHY - 0.24, 0.84), '#2c3a56', rot=(-0.1, 0, 0), bev=0.03, segs=2)
    bx('lumbar', (0.2, 0.03, 0.12), (CHX, CHY - 0.205, 0.68), '#3a4a6a', bev=0.01)
    for sx in (-0.25, 0.25):
        bx('arm', (0.045, 0.3, 0.025), (CHX + sx, CHY, 0.68), black2, bev=0.006)
        bx('armpost', (0.025, 0.025, 0.14), (CHX + sx, CHY - 0.06, 0.6), black2, bev=0)
    bx('jacket', (0.46, 0.04, 0.42), (CHX, CHY - 0.29, 0.86), '#1b2740', rot=(-0.1, 0, 0), bev=0.02)

    # ---- the bookshelf on the back wall: shelves of books, binders, a model aircraft, a cup, a photo
    SX0, SX1, SD, SH = 0.3, 1.5, 0.3, 1.9
    SY = Y1 - SD / 2
    for x in (SX0, SX1 - 0.025):
        bx('shside', (0.025, SD, SH), (x + 0.0125, SY, SH / 2), '#6d5436', bev=0.004)
    bx('shback', (SX1 - SX0, 0.01, SH), ((SX0 + SX1) / 2, Y1 - 0.006, SH / 2), '#5a4430', bev=0)
    lv = [0.05, 0.42, 0.79, 1.16, 1.53, SH - 0.0125]
    for z in lv:
        bx('shelf', (SX1 - SX0, SD, 0.025), ((SX0 + SX1) / 2, SY, z), '#6d5436', bev=0.004)
    bcols = ('#8a2a2a', '#2c4a7c', '#3d6b4a', '#c9b27a', '#4a3a6a', '#b0702a', '#2a2a2e', '#d9d4c0', '#6a3a28', '#355a6a')
    for si in range(4):
        x, z0 = SX0 + 0.035, lv[si] + 0.0125
        while x < SX1 - 0.07:
            if si == 0 and x > SX0 + 0.5:
                break
            w = rnd.uniform(0.022, 0.05); h = rnd.uniform(0.2, 0.33)
            bx('book', (w, SD - 0.07, h), (x + w / 2, SY - 0.01, z0 + h / 2), rnd.choice(bcols), bev=0.003)
            x += w + 0.002
    for k in range(3):
        bx('binderflat', (0.3, 0.26, 0.05), (SX0 + 0.82, SY, lv[0] + 0.0125 + 0.025 + k * 0.052), ('#1d3b6e', '#2c2c30', '#7a1f1f')[k], rot=(0, 0, math.radians(rnd.uniform(-5, 5))), bev=0.004)
    z0 = lv[4] + 0.0125
    bx('modelstand', (0.1, 0.06, 0.01), (SX0 + 0.3, SY, z0 + 0.005), black, bev=0)
    rod('modelbody', (SX0 + 0.22, SY, z0 + 0.09), (SX0 + 0.4, SY, z0 + 0.09), 0.012, '#9aa0a8', 8)
    bx('modelwing', (0.04, 0.2, 0.004), (SX0 + 0.31, SY, z0 + 0.09), '#9aa0a8', bev=0)
    bx('modeltail', (0.03, 0.004, 0.05), (SX0 + 0.4, SY, z0 + 0.12), '#9aa0a8', bev=0)
    rod('modelpost', (SX0 + 0.3, SY, z0 + 0.01), (SX0 + 0.3, SY, z0 + 0.08), 0.004, black, 6)
    cy('cup', 0.04, 0.05, (SX0 + 0.7, SY, z0 + 0.14), '#c9a640', verts=14, r2=0.025)
    cy('cupstem', 0.008, 0.06, (SX0 + 0.7, SY, z0 + 0.085), '#c9a640', verts=8)
    bx('cupbase', (0.07, 0.07, 0.05), (SX0 + 0.7, SY, z0 + 0.025), '#2a2a2e', bev=0.004)
    bx('photo', (0.13, 0.012, 0.17), (SX0 + 0.98, SY - 0.05, z0 + 0.085), '#2a2a2e', rot=(-0.15, 0, 0), bev=0.003)
    bx('photoimg', (0.1, 0.004, 0.13), (SX0 + 0.98, SY - 0.058, z0 + 0.088), '#8aa3b8', rot=(-0.15, 0, 0), bev=0)
    z0 = lv[3] + 0.0125
    for k in range(3):
        bx('flatbook', (0.26, 0.2, 0.04), (SX0 + 0.55, SY, z0 + 0.02 + k * 0.042), rnd.choice(bcols), rot=(0, 0, math.radians(rnd.uniform(-6, 6))), bev=0.004)

    # ---- a twin bed along the left wall in front: metal frame, mattress, grey blanket, pillow; footlocker; boots
    BY0, BY1 = -2.95, -0.95
    bx('bedframe', (0.97, BY1 - BY0, 0.05), (X0 + 0.5, (BY0 + BY1) / 2, 0.32), metal, bev=0.006)
    for x in (X0 + 0.03, X0 + 0.97):
        for y in (BY0 + 0.03, BY1 - 0.03):
            bx('bedleg', (0.04, 0.04, 0.32), (x, y, 0.16), metal, bev=0.003)
    bx('headboard', (0.97, 0.04, 0.5), (X0 + 0.5, BY0 + 0.02, 0.55), metal, bev=0.005)
    bx('mattress', (0.92, BY1 - BY0 - 0.06, 0.16), (X0 + 0.5, (BY0 + BY1) / 2, 0.43), '#d9d6cc', bev=0.04, segs=2)
    bx('blanket', (0.96, 1.5, 0.05), (X0 + 0.5, BY1 - 0.82, 0.54), blanket, bev=0.025, segs=2)
    bx('blanketfold', (0.96, 0.26, 0.055), (X0 + 0.5, BY0 + 0.65, 0.54), '#4d5158', bev=0.02)
    bx('pillow', (0.55, 0.32, 0.1), (X0 + 0.5, BY0 + 0.3, 0.57), '#e8e6df', rot=(0, 0, math.radians(2)), bev=0.045, segs=2)
    bx('bedstripe', (0.96, 0.05, 0.056), (X0 + 0.5, BY1 - 0.15, 0.54), '#c9b27a', bev=0)
    bx('footlocker', (0.85, 0.5, 0.38), (X0 + 0.55, BY1 + 0.32, 0.19), '#3a4036', bev=0.015)
    for x in (X0 + 0.25, X0 + 0.85):
        bx('lockerstrap', (0.03, 0.52, 0.385), (x, BY1 + 0.32, 0.19), '#2a2d28', bev=0)
    bx('lockerhasp', (0.06, 0.012, 0.06), (X0 + 0.55, BY1 + 0.07, 0.3), metal, bev=0)
    for k in range(2):                                           # a pair of polished boots on the floor
        bx('bootsole', (0.11, 0.29, 0.02), (-2.5 + k * 0.17, -1.3, 0.01), '#0d0d0f', bev=0.005)
        bx('bootfoot', (0.1, 0.22, 0.09), (-2.5 + k * 0.17, -1.33, 0.065), '#0f1012', bev=0.03, segs=2)
        bx('bootshaft', (0.09, 0.09, 0.2), (-2.5 + k * 0.17, -1.23, 0.15), '#0f1012', bev=0.02)
    cy('hamper', 0.2, 0.55, (-3.5, -0.3, 0.275), '#b9b1a0', verts=16, r2=0.22)
    bx('hamperclothes', (0.28, 0.26, 0.1), (-3.5, -0.3, 0.58), '#3b4a62', bev=0.04)

    # ---- on the wall: a pennant, a calendar and coat hooks by the door
    bx('pennant', (0.02, 0.5, 0.2), (X0 + 0.015, -0.0, 2.1), '#1f3f7a', bev=0)
    bx('pennantstripe', (0.022, 0.5, 0.05), (X0 + 0.017, 0.0, 2.1), '#c9a640', bev=0)
    bx('calendar', (0.28, 0.012, 0.38), (2.35, Y1 - 0.01, 1.55), '#f0eee6', bev=0)
    bx('calhead', (0.28, 0.013, 0.1), (2.35, Y1 - 0.011, 1.67), '#2c4a7c', bev=0)
    for r in range(5):
        for c in range(7):
            bx('calday', (0.025, 0.003, 0.025), (2.23 + c * 0.04, Y1 - 0.018, 1.58 - r * 0.045), '#c9cdd2', bev=0)
    bx('hookrail', (0.6, 0.02, 0.04), (1.95, Y1 - 0.02, 1.2), '#4a3a2a', bev=0.004)
    for k in range(3):
        rod('hook', (1.75 + k * 0.2, Y1 - 0.03, 1.18), (1.75 + k * 0.2, Y1 - 0.1, 1.21), 0.008, metal, 6)
    bx('coat', (0.34, 0.07, 0.62), (1.95, Y1 - 0.13, 0.85), '#222a3d', bev=0.03, segs=2)
    bx('capbill', (0.2, 0.2, 0.012), (1.75, Y1 - 0.14, 1.07), black, bev=0)
    bx('capcrown', (0.24, 0.2, 0.09), (1.75, Y1 - 0.12, 1.14), '#222a3d', bev=0.03)

    # ---- the door out (Exit)
    door(DOOR[0], DOOR[1], 2.1, '#6d5436', '#8a6340', metal, H)

    def lights():
        bx('__ceil', (X1 - X0 + 0.8, Y1 - Y0 + 0.8, 0.05), (0, 0, H + 0.06), wallc, bev=0)
        bx('__outwall', (0.05, Y1 - Y0 + 2, H + 1), (X0 - 0.7, 0, H / 2), wallc, bev=0)
        world_fill('#2a2d36', float(os.environ.get('BULLETS_FILL', '5')))
        B._light('AREA', '__day', (X0 - 0.3, wy, wz), '#d6e6ff', 520, aim=(1, 0, -0.35), shape='RECTANGLE', size=ww, size_y=wh)
        B._light('AREA', '__fluor', (-0.6, 0.2, H - 0.02), '#fff0d8', 180, aim=(0, 0, -1), shape='RECTANGLE', size=1.2, size_y=0.3)
        B._light('POINT', '__lampl', (LX + 0.36, LY - 0.16, DZ + 0.38), '#ffd9a0', 22, shadow_soft_size=0.05)
        B._light('AREA', '__mon', (MX, MY - 0.05, DZ + 0.31), '#5a8fd0', 9, aim=(0, -1, -0.1), shape='RECTANGLE', size=0.5, size_y=0.3)
        B._light('POINT', '__pled', (PXc + 0.05, PYc - 0.115, CZ + 0.3), '#3cff7a', 0.6, shadow_soft_size=0.02)
    return assemble('bullets', (-1.5, 1.2, 1.0), float(os.environ.get('BULLETS_EXPOSURE', '4.6')), lights)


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
for fn in (bullets,):
    if not only or fn.__name__ in only:
        p = fn()
        if os.environ.get('INTERIOR_PREVIEW'):
            preview(p, os.environ['INTERIOR_PREVIEW'], fn.__name__)
