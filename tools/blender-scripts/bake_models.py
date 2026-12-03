"""bake_models.py - builds the world's own models in Blender and exports them as GLB into world/models/.

Run (Blender 4.5 LTS portable, unpacked in tools/blender/):
    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/bake_models.py -- world/models

Each model is built from primitives in code (no outside art), bevelled, densified, and gets ambient occlusion baked
by Cycles into a vertex colour (COLOR_0). The world's Look.js multiplies a material's colour by its vertex colour,
so the AO shows up under folio-2025's lighting the way Henry Heffernan's baked rooms look soft.
Blender is Z up; the glTF exporter turns it into Y up (Blender -Y becomes glTF +Z, the side that faces the camera).
"""
import bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector, noise

OUT = os.path.abspath(sys.argv[sys.argv.index('--') + 1]) if '--' in sys.argv else os.path.abspath('world/models')
os.makedirs(OUT, exist_ok=True)


def lin(hexstr):
    """sRGB hex -> linear RGBA, the space glTF base colours are stored in."""
    h = hexstr.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c] + [1.0]


_mats = {}
def mat(hexstr, rough=0.8):
    if hexstr in _mats:
        return _mats[hexstr]
    m = bpy.data.materials.new('m' + hexstr.lstrip('#'))
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = lin(hexstr)
    b.inputs['Roughness'].default_value = rough
    _mats[hexstr] = m
    return m


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.cycles.samples = 48
    if s.world is None:
        s.world = bpy.data.worlds.new('w')


def finish(o, color, name=None, bevel=0.0, segs=3, smooth=0.6):
    if name:
        o.name = name
    o.data.materials.clear()
    o.data.materials.append(mat(color))
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0:
        md = o.modifiers.new('bevel', 'BEVEL'); md.width = bevel; md.segments = segs; md.limit_method = 'ANGLE'
        bpy.ops.object.modifier_apply(modifier=md.name)
    if smooth:
        bpy.ops.object.shade_smooth_by_angle(angle=smooth)
    o.select_set(False)
    return o


def box(name, size, loc, color, bevel=0.02, segs=3):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.scale = size
    return finish(o, color, name, bevel, segs)


def cyl(name, r, depth, loc, color, rot=(0, 0, 0), verts=32, bevel=0.01, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=verts, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=depth, vertices=verts, location=loc, rotation=rot)
    return finish(bpy.context.active_object, color, name, bevel, 2)


def sphere(name, r, loc, color, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=24, ring_count=12)
    o = bpy.context.active_object; o.scale = scale
    return finish(o, color, name, 0, smooth=1.2)


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object; o.name = name; o.select_set(False)
    return o


def densify(o, step):
    """Split long edges so vertex AO has enough points to land on."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    for _ in range(4):
        long = [e for e in bm.edges if e.calc_length() > step]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bm.to_mesh(o.data); bm.free()


def ground(z=0.0, size=40):
    bpy.ops.mesh.primitive_plane_add(size=size, location=(0, 0, z))
    g = bpy.context.active_object; g.name = '__ground'
    return g


def bake_ao(distance, floor=0.45, paint=None):
    """Cycles AO into a point colour attribute on every mesh, remapped to floor..1, optionally times a paint fn."""
    s = bpy.context.scene
    s.world.light_settings.distance = distance
    s.render.bake.target = 'VERTEX_COLORS'
    meshes = [o for o in s.objects if o.type == 'MESH' and not o.name.startswith('__')]
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        attr = o.data.color_attributes.get('Col') or o.data.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
        o.data.color_attributes.active_color = attr
        o.data.color_attributes.render_color_index = o.data.color_attributes.active_color_index
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.bake(type='AO')
    for o in meshes:
        a = o.data.color_attributes['Col']
        for i, d in enumerate(a.data):
            ao = d.color[0]
            k = floor + (1 - floor) * ao
            c = paint(o, o.data.vertices[i].co) if paint else (1, 1, 1)
            d.color = (c[0] * k, c[1] * k, c[2] * k, 1)


def export(name, extras=False):
    for o in list(bpy.context.scene.objects):
        if o.name.startswith('__'):
            bpy.data.objects.remove(o, do_unlink=True)
    path = os.path.join(OUT, name + '.glb')
    kw = dict(filepath=path, export_format='GLB', export_yup=True, export_apply=True, export_normals=True, export_extras=extras)
    try:
        bpy.ops.export_scene.gltf(**kw, export_vertex_color='ACTIVE')
    except TypeError:
        bpy.ops.export_scene.gltf(**kw, export_colors=True)
    print('wrote', path, os.path.getsize(path), 'bytes')


# ------------------------------------------------------------------------------------------------ desk (Desk.js)
def desk():
    reset()
    wood, dark, metal, key = '#b9824f', '#2a2928', '#9aa0a6', '#3a3937'
    box('top', (2.6, 1.1, 0.06), (0, 0, 0.77), wood, 0.012)
    for x, y in [(-1.2, -0.45), (1.2, -0.45), (-1.2, 0.45), (1.2, 0.45)]:
        box('leg', (0.07, 0.07, 0.74), (x, y, 0.37), dark, 0.01)
    box('drawers', (0.52, 0.95, 0.6), (0.92, 0.02, 0.43), wood, 0.012)
    for z in (0.58, 0.32):
        box('handle', (0.22, 0.03, 0.025), (0.92, -0.47, z), metal, 0.006)
    # monitor: bezel, stand, and the screen plane Desk.js finds by name (1.6 x 0.9, facing -Y = glTF +Z)
    box('bezel', (1.68, 0.06, 0.98), (0, 0.34, 1.57), dark, 0.025, 4)
    box('neck', (0.09, 0.06, 0.34), (0, 0.4, 0.97), dark, 0.015)
    box('foot', (0.5, 0.3, 0.025), (0, 0.32, 0.815), dark, 0.01)
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0.305, 1.57), rotation=(math.pi / 2, 0, 0))
    scr = bpy.context.active_object; scr.scale = (1.6, 0.9, 1)
    finish(scr, '#100f0f', 'Screen', smooth=0)
    # keyboard with keys, mouse, mug, lamp, plant
    box('keyboard', (0.9, 0.28, 0.025), (0, -0.2, 0.812), key, 0.008)
    keys = []
    for r in range(4):
        for c in range(14):
            keys.append(box('k', (0.048, 0.048, 0.018), (-0.39 + c * 0.06, -0.29 + r * 0.06, 0.83), '#4a4846', 0.006, 1))
    join(keys, 'keys')
    sphere('mouse', 0.06, (0.62, -0.22, 0.81), key, (0.65, 1, 0.38))
    cyl('mug', 0.055, 0.12, (-0.85, -0.05, 0.86), '#f2c94c', verts=24, r2=0.05)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.035, minor_radius=0.01, location=(-0.79, -0.05, 0.865), rotation=(math.pi / 2, 0, 0))
    finish(bpy.context.active_object, '#f2c94c', 'handle')
    cyl('lampbase', 0.09, 0.02, (-1.05, 0.3, 0.81), dark)
    cyl('lamparm', 0.012, 0.5, (-1.05, 0.25, 1.05), dark, rot=(0.35, 0, 0), verts=12)
    cyl('lampshade', 0.11, 0.16, (-1.05, 0.12, 1.28), dark, rot=(1.1, 0, 0), r2=0.04)
    cyl('pot', 0.1, 0.16, (1.12, 0.3, 0.88), '#c9895a', r2=0.08)
    for i, (dx, dy, dz, s) in enumerate([(0, 0, 1.06, 0.12), (0.06, 0.03, 1.12, 0.09), (-0.05, -0.02, 1.13, 0.08)]):
        bpy.ops.mesh.primitive_ico_sphere_add(radius=s, subdivisions=2, location=(1.12 + dx, 0.3 + dy, dz))
        finish(bpy.context.active_object, '#63a842', 'leaves', smooth=0)
    # chair
    box('seat', (0.55, 0.55, 0.08), (0, -0.95, 0.5), dark, 0.03, 4)
    box('back', (0.55, 0.07, 0.6), (0, -1.22, 0.88), dark, 0.03, 4)
    cyl('post', 0.03, 0.42, (0, -0.95, 0.27), metal, verts=12)
    for k in range(5):
        a = k / 5 * math.tau
        box('spoke', (0.32, 0.05, 0.035), (math.cos(a) * 0.16, -0.95 + math.sin(a) * 0.16, 0.07), metal, 0.01).rotation_euler.z = a
        sphere('caster', 0.035, (math.cos(a) * 0.3, -0.95 + math.sin(a) * 0.3, 0.035), dark)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True); o.select_set(False)
            if o.name != 'Screen':
                densify(o, 0.12)
    ground()
    bake_ao(0.45, 0.5)
    export('desk')


# ------------------------------------------------------------------------------------------------ fountain (Stage.js)
def fountain():
    reset()
    stone, trim, water = '#ddd5c4', '#b9b1a1', '#4cc3b6'
    cyl('step', 4.7, 0.25, (0, 0, 0.125), trim, verts=48, bevel=0.04)
    # basin: a cylinder with its top inset and pushed down
    bpy.ops.mesh.primitive_cylinder_add(radius=4.3, depth=0.75, vertices=48, location=(0, 0, 0.6))
    o = bpy.context.active_object
    bm = bmesh.new(); bm.from_mesh(o.data)
    topf = [f for f in bm.faces if f.normal.z > 0.9]
    r = bmesh.ops.inset_region(bm, faces=topf, thickness=0.4)
    bmesh.ops.translate(bm, vec=Vector((0, 0, -0.55)), verts=list({v for f in topf for v in f.verts}))
    bm.to_mesh(o.data); bm.free()
    finish(o, stone, 'basin', 0.04, 3)
    cyl('Water', 3.88, 0.04, (0, 0, 0.78), water, verts=48, bevel=0)
    cyl('pillar', 0.38, 1.4, (0, 0, 1.3), stone, verts=24, bevel=0.03)
    cyl('bowl1', 0.55, 0.38, (0, 0, 1.95), stone, verts=40, r2=1.5, bevel=0.03)
    cyl('water1', 1.38, 0.03, (0, 0, 2.13), water, verts=40, bevel=0)
    cyl('pillar2', 0.2, 0.9, (0, 0, 2.55), stone, verts=20, bevel=0.02)
    cyl('bowl2', 0.3, 0.26, (0, 0, 3.05), stone, verts=32, r2=0.8, bevel=0.02)
    cyl('water2', 0.72, 0.03, (0, 0, 3.17), water, verts=32, bevel=0)
    sphere('finial', 0.2, (0, 0, 3.4), trim)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            densify(o, 0.35)
    ground()
    bake_ao(1.2, 0.5)
    export('fountain')


# ------------------------------------------------------------------------------------------------ arch (Course.js)
def arch():
    """A unit sea arch: major radius 1, tube 0.2, standing in the XZ plane (fly through along Y). Course.js scales it
    by R and checks collision with the same shape: thickness x (1 + legs) with legs = 0.7 * max(0, 1 - z / 0.55)."""
    reset()
    bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=0.2, major_segments=128, minor_segments=28, rotation=(math.pi / 2, 0, 0))
    o = bpy.context.active_object
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bm = bmesh.new(); bm.from_mesh(o.data)
    kill = [v for v in bm.verts if not (-0.3 <= math.atan2(v.co.z, v.co.x) <= math.pi + 0.3)]
    bmesh.ops.delete(bm, geom=kill, context='VERTS')
    for v in bm.verts:
        th = math.atan2(v.co.z, v.co.x)
        c = Vector((math.cos(th), 0, math.sin(th)))
        out = v.co - c
        legs = 0.7 * max(0.0, 1 - v.co.z / 0.55)
        n = noise.noise(v.co * 4.0) * 0.18 + noise.noise(v.co * 11.0) * 0.06
        v.co = c + out * (1 + legs + n)
    bm.to_mesh(o.data); bm.free()
    finish(o, '#ffffff', 'arch', smooth=1.0)
    md = o.modifiers.new('sub', 'SUBSURF'); md.levels = 1
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='sub')
    bpy.ops.object.shade_smooth()

    base, dark, moss = lin('#c39a6b'), lin('#93735a'), lin('#74b84a')
    def paint(obj, co):
        n = noise.noise(co * 6.0) * 0.5 + 0.5
        c = [base[i] + (dark[i] - base[i]) * n * 0.8 for i in range(3)]
        if co.z < 0.1 + n * 0.08:
            c = [c[i] + (moss[i] - c[i]) * 0.75 for i in range(3)]
        return c
    ground(-0.02, 6)
    bake_ao(0.35, 0.4, paint)
    export('arch')


# ------------------------------------------------------------------------------------------------ truck (CarVisual.js)
def truck():
    """A lifted pickup in metres, front toward -Y, Z up from the ground. CarVisual (JS) finds these nodes by name:
    wheel-front-* / wheel-back-* (each spun about its own origin at the wheel centre, and moved up and down with its
    suspension), headlight, lightbar, taillight, reverse, blinker-left, blinker-right (lit by JS). The wheel centres
    match folio-2025's PhysicsVehicle (x +-0.9 forward, z +-0.75 across, radius 0.4)."""
    reset()
    yellow, dark, black, glass, tyre, rim = '#f2c94c', '#2d2c2b', '#1b1b1d', '#33424d', '#1d1c1b', '#5b5f66'
    lamp, red, amber, white = '#fff4c2', '#e0483e', '#ffae2a', '#f4f4f0'
    WZ, WR = 0.42, 0.42                      # wheel centre height and radius
    box('frame', (0.9, 2.7, 0.2), (0, 0, 0.66), black, 0.03)
    box('sill', (1.6, 3.12, 0.16), (0, 0.02, 0.94), yellow, 0.05, 3)
    box('cab', (1.56, 1.1, 0.74), (0, -0.15, 1.38), yellow, 0.1, 4)
    box('hood', (1.58, 0.98, 0.44), (0, -1.09, 1.21), yellow, 0.08, 4)
    box('roof', (1.44, 0.96, 0.06), (0, -0.15, 1.77), dark, 0.03)
    box('windshield', (1.36, 0.05, 0.5), (0, -0.71, 1.45), glass, 0.02).rotation_euler.x = 0.3
    box('rearwindow', (1.3, 0.05, 0.38), (0, 0.41, 1.46), glass, 0.02)
    for s in (-1, 1):
        box('sidewin', (0.05, 0.84, 0.4), (s * 0.785, -0.15, 1.46), glass, 0.02)
        box('mirror', (0.08, 0.16, 0.12), (s * 0.86, -0.6, 1.4), dark, 0.02)
    box('bedfloor', (1.5, 1.22, 0.08), (0, 0.95, 1.04), dark, 0.02)
    for s in (-1, 1):
        box('bedside', (0.1, 1.22, 0.38), (s * 0.75, 0.95, 1.21), yellow, 0.03)
        box('rail', (0.06, 1.18, 0.05), (s * 0.75, 0.95, 1.43), dark, 0.02)
    box('tailgate', (1.56, 0.1, 0.4), (0, 1.56, 1.2), yellow, 0.03)
    cyl('spare', 0.3, 0.2, (0, 1.0, 1.18), tyre, verts=24, bevel=0.05)
    cyl('sparehub', 0.16, 0.22, (0, 1.0, 1.18), rim, verts=16, bevel=0.02)
    # fender flares over each wheel
    for x in (-1, 1):
        for y in (-0.9, 0.9):
            box('fender', (0.26, 1.02, 0.1), (x * 0.84, y, 0.98), black, 0.04, 3)
    # front: grille, round headlights, blinkers, bumper and a bull bar
    box('grille', (0.66, 0.05, 0.26), (0, -1.585, 1.2), black, 0.02)
    for s in (-1, 1):
        cyl('headlight', 0.12, 0.06, (s * 0.55, -1.59, 1.22), lamp, rot=(math.pi / 2, 0, 0), verts=20, bevel=0.01)
        cyl('headring', 0.15, 0.04, (s * 0.55, -1.575, 1.22), dark, rot=(math.pi / 2, 0, 0), verts=20, bevel=0.01)
    box('blinker-left', (0.13, 0.05, 0.08), (0.7, -1.59, 1.05), amber, 0.015)
    box('blinker-right', (0.13, 0.05, 0.08), (-0.7, -1.59, 1.05), amber, 0.015)
    box('bumperF', (1.72, 0.2, 0.22), (0, -1.66, 0.9), black, 0.05)
    for s in (-1, 1):
        cyl('bar', 0.045, 0.46, (s * 0.42, -1.8, 1.08), black, verts=12, bevel=0.0)
    cyl('bar', 0.045, 0.94, (0, -1.8, 1.31), black, rot=(0, math.pi / 2, 0), verts=12, bevel=0.0)
    # back: tail lights, reverse lights, rear blinkers, bumper
    for s in (-1, 1):
        box('taillight', (0.18, 0.05, 0.2), (s * 0.64, 1.62, 1.22), red, 0.015)
        box('reverse', (0.1, 0.05, 0.07), (s * 0.4, 1.62, 1.3), white, 0.01)
    box('blinker-left-rear', (0.18, 0.05, 0.07), (0.64, 1.62, 1.07), amber, 0.01)
    box('blinker-right-rear', (0.18, 0.05, 0.07), (-0.64, 1.62, 1.07), amber, 0.01)
    box('bumperB', (1.72, 0.2, 0.2), (0, 1.66, 0.9), black, 0.05)
    # roof light bar: a dark bar on two feet, four lamps facing forward
    box('barbase', (1.32, 0.2, 0.12), (0, -0.42, 1.88), black, 0.03)
    for s in (-1, 1):
        box('barfoot', (0.08, 0.12, 0.1), (s * 0.55, -0.4, 1.82), black, 0.01)
    for i, x in enumerate((-0.48, -0.16, 0.16, 0.48)):
        box('lightbar', (0.26, 0.06, 0.08), (x, -0.53, 1.88), lamp, 0.01)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True); o.select_set(False)
            densify(o, 0.2)
    for name, x, y in [('wheel-front-left', 0.8, -0.9), ('wheel-front-right', -0.8, -0.9), ('wheel-back-left', 0.8, 0.9), ('wheel-back-right', -0.8, 0.9)]:
        parts = [cyl(name, WR - 0.04, 0.34, (x, y, WZ), tyre, rot=(0, math.pi / 2, 0), verts=32, bevel=0.07)]
        for k in range(18):                  # tread blocks round the tyre
            a = k / 18 * math.pi * 2
            b = box('tread', (0.3, 0.12, 0.07), (x, y + (WR - 0.04) * math.cos(a), WZ + (WR - 0.04) * math.sin(a)), tyre, 0.015)
            b.rotation_euler.x = a + math.pi / 2
            parts.append(b)
        parts.append(cyl('rim', 0.24, 0.36, (x, y, WZ), rim, rot=(0, math.pi / 2, 0), verts=20, bevel=0.02))
        parts.append(cyl('cap', 0.09, 0.38, (x, y, WZ), yellow, rot=(0, math.pi / 2, 0), verts=12, bevel=0.01))
        for p in parts:
            p.select_set(True); bpy.context.view_layer.objects.active = p
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True); p.select_set(False)
        w = join(parts, name)
        bpy.context.view_layer.objects.active = w; w.select_set(True)
        bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS'); w.select_set(False)
    ground()
    bake_ao(0.6, 0.5)
    export('truck')


def slab(name, pts, thick, color):
    """A flat polygon (list of (x, y, z)) given thickness along its normal: wings, fins, tails."""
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
    return finish(o, color, name, 0.03, 2)


# ------------------------------------------------------------------------------------------------ jet (Jet.js, JetVisual.js)
# Built to the standard of Bruno Simon's car (folio-2025 static/vehicle/default.glb): chunky chamfered parts in his
# palette's colours, his gradient paint on the named paint materials, emissive lamps, and every part that moves is its
# own named node with its origin on its hinge. Each moving node carries glTF extras: `hinge` (its axis in the glTF
# model's space: Blender x, z, -y), `swing` (how far it turns, rad), `slide` (a strut's axis) and `radius` (a wheel's).
# The rest pose is the gear down with its doors open, the canopy shut, the surfaces neutral, the nozzle closed.
def _jm(name, hexstr, rough=0.8):
    """A material by name (JetVisual.js and JetLights.js swap some by name: paintWhite, paintRed, glass, screen,
    burner, face)."""
    key = '=' + name
    if key not in _mats:
        m = bpy.data.materials.new(name); m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = lin(hexstr); b.inputs['Roughness'].default_value = rough
        _mats[key] = m
    return _mats[key]


def _jset(o, M):
    o.data.materials.clear(); o.data.materials.append(M)
    return o


def _jbox(name, size, loc, M, bevel=0.02, segs=1, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.scale = size
    return _jset(finish(o, '#ffffff', name, bevel, segs), M)


def _jcyl(name, r, depth, loc, M, rot=(0, 0, 0), verts=16, bevel=0.01, r2=None, smooth=0.6):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=verts, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=depth, vertices=verts, location=loc, rotation=rot)
    return _jset(finish(bpy.context.active_object, '#ffffff', name, bevel, 1, smooth), M)


def _jx(name, r, depth, loc, M, verts=16, bevel=0.01):
    """A cylinder along X (wheels, axles, roundels)."""
    return _jcyl(name, r, depth, loc, M, rot=(0, math.pi / 2, 0), verts=verts, bevel=bevel)


def _jrod(name, a, b, r, M, verts=8):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, vertices=verts, location=(a + b) / 2)
    o = bpy.context.active_object
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return _jset(finish(o, '#ffffff', name, 0.0, 1), M)


def _jball(name, r, loc, M, scale=(1, 1, 1), segs=12, rings=6, smooth=0.6):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=segs, ring_count=rings)
    o = bpy.context.active_object; o.scale = scale
    return _jset(finish(o, '#ffffff', name, 0, smooth=smooth), M)


def _jslab(name, pts, thick, M, bevel=0.025):
    """A flat polygon (list of (x, y, z)) given thickness along its normal: wings, fins, doors."""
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
    return _jset(finish(o, '#ffffff', name, bevel, 1), M)


def _jsec(w, zb, zt, xc=0.0, kind='body'):
    """A cross-section (x, z): 'body' is a ten-sided chamfered oval, 'box' a chamfered box."""
    h = zt - zb
    if kind == 'box':
        c = min(0.12, 0.3 * w, 0.2 * h)
        pts = [(w - c, zt), (w, zt - c), (w, zb + c), (w - c, zb), (-w + c, zb), (-w, zb + c), (-w, zt - c), (-w + c, zt)]
    else:
        pts = [(0.55 * w, zt), (0.93 * w, zt - 0.2 * h), (w, zb + 0.58 * h), (w, zb + 0.28 * h), (0.72 * w, zb),
               (-0.72 * w, zb), (-w, zb + 0.28 * h), (-w, zb + 0.58 * h), (-0.93 * w, zt - 0.2 * h), (-0.55 * w, zt)]
    return [(xc + x, z) for x, z in pts]


def _jloft(name, stations, M, kind='body', smooth=0.5):
    """Sections (y, half-width, bottom z, top z[, centre x]) joined along Y, capped at both ends."""
    bm = bmesh.new(); rings = []
    for st in stations:
        y, w, zb, zt = st[:4]
        rings.append([bm.verts.new((x, y, z)) for x, z in _jsec(w, zb, zt, st[4] if len(st) > 4 else 0.0, kind)])
    n = len(rings[0])
    for a, b in zip(rings, rings[1:]):
        for i in range(n):
            bm.faces.new([a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]])
    bm.faces.new(rings[0]); bm.faces.new(list(reversed(rings[-1])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return _jset(finish(o, '#ffffff', name, 0.0, 1, smooth), M)


def _jat(S, y):
    """The fuselage section at y, between two stations."""
    for a, b in zip(S, S[1:]):
        if a[0] >= y >= b[0]:
            t = (a[0] - y) / (a[0] - b[0])
            return (y,) + tuple(a[i] + (b[i] - a[i]) * t for i in (1, 2, 3))
    raise ValueError(y)


def _jcut(o, axis, lo=None, hi=None):
    """Keep the part of a mesh between lo and hi along a local axis."""
    n = Vector({'x': (1, 0, 0), 'y': (0, 1, 0), 'z': (0, 0, 1)}[axis])
    bm = bmesh.new(); bm.from_mesh(o.data)
    if lo is not None:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * lo, plane_no=n, clear_inner=True)
    if hi is not None:
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=n * hi, plane_no=n, clear_outer=True)
    bm.to_mesh(o.data); bm.free()
    return o


def _jshell(name, centre, scale, M, cuts, thick=0.0, segs=16, rings=10):
    """A slice of an ellipsoid (the canopy's glass, its sill and bows): cuts is [(axis, lo, hi)]; flat shaded;
    thick > 0 makes it a solid band."""
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=centre, segments=segs, ring_count=rings)
    o = bpy.context.active_object; o.name = name; o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for axis, lo, hi in cuts:
        _jcut(o, axis, lo, hi)
    if thick:
        md = o.modifiers.new('solid', 'SOLIDIFY'); md.thickness = thick; md.offset = 1.0
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=md.name)
    o.select_set(False)
    return _jset(o, M)


def _jpivot(o, p):
    """Put the object's origin on its hinge."""
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.context.scene.cursor.location = p
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); o.select_set(False)
    bpy.context.view_layer.update()
    return o


def _jhinge(o, axis, swing=0.0, **extra):
    a = Vector(axis).normalized()
    o['hinge'] = [round(a.x, 5), round(a.z, 5), round(-a.y, 5)]       # Blender (x, y, z) -> glTF (x, z, -y)
    if swing:
        o['swing'] = round(swing, 4)
    for k, v in extra.items():
        o[k] = v
    return o


def _jparent(child, par):
    bpy.context.view_layer.update()
    child.parent = par; child.matrix_parent_inverse = par.matrix_world.inverted()


def _jxf(o, m):
    """Move a part's mesh by a matrix (its own placement included) and leave the object at the origin."""
    o.data.transform(m @ o.matrix_basis); o.matrix_basis = Matrix.Identity(4); o.data.update()
    return o


def _jswing(o, pivot, axis, angle):
    """Turn a part's mesh about a hinge (used to build a part in its rest pose from a simpler one)."""
    p = Vector(pivot)
    return _jxf(o, Matrix.Translation(p) @ Matrix.Rotation(angle, 4, Vector(axis).normalized()) @ Matrix.Translation(-p))


def _juvz(o, z0=None, z1=None):
    """UV v = height (z0 at 0, z1 at 1), for the gradient paint: glTF flips v, so his mix(top, bottom, uv.y) reads the
    top at 0. Without z0/z1 the part's own height is used."""
    me = o.data; mw = o.matrix_world
    zs = [(mw @ v.co).z for v in me.vertices]
    if z0 is None:
        z0, z1 = min(zs), max(zs)
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices:
            uv.data[li].uv = (0.5, max(0.0, min(1.0, (zs[me.loops[li].vertex_index] - z0) / max(1e-6, z1 - z0))))
    return o


def _juvp(o):
    """UV across the part's two widest extents, centred at 0.5, for a lamp's radial glow."""
    me = o.data; vs = [v.co for v in me.vertices]
    lo = [min(v[i] for v in vs) for i in range(3)]; hi = [max(v[i] for v in vs) for i in range(3)]
    ext = [max(1e-6, hi[i] - lo[i]) for i in range(3)]; a, b = sorted(range(3), key=lambda i: -ext[i])[:2]
    uv = me.uv_layers.get('UVMap') or me.uv_layers.new(name='UVMap')
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = vs[me.loops[li].vertex_index]
            uv.data[li].uv = ((co[a] - lo[a]) / ext[a], (co[b] - lo[b]) / ext[b])
    return o


def jet():
    """Our jet, in the jet's own metres: Blender +Y is the jet's forward (+x in Jet.js), X its right side (+z), Z up;
    the ground is at Z -1.6 (Jet.js lifts the model by its gear height, 1.6). Same envelope as before (nose at +6,
    nozzle near -4.9, span 7.5, fin tips near 2.2), so flight and collision are unchanged. JetVisual.js moves the named
    parts; JetLights.js lights nav*, fintip*, strobe*, beacon*, lampLanding, lampTail and formation*."""
    reset()
    # his palette (folio-2025 palette.png swatches) and his gradient paints (JetVisual: warm white, his redGradient)
    W, R = _jm('paintWhite', '#fff2e8'), _jm('paintRed', '#ec3f1c')
    D, K, G = _jm('dark', '#4a413c'), _jm('black', '#1e0603'), _jm('grey', '#c8c2c1')
    M, Y, C = _jm('metal', '#575a5e'), _jm('yellow', '#e4a90c'), _jm('chrome', '#fde6e1')
    GL, SCR, BURN, FACE = _jm('glass', '#3dbbe7'), _jm('screen', '#8ff5e4'), _jm('burner', '#ff8641'), _jm('face', '#121619')
    LAMP = _jm('lamp', '#ffffff')
    WZ = (-0.2, 1.4)                         # the white paint's gradient: belly to spine
    static, named = [], []                   # static parts are joined into 'airframe'; lamps keep their own nodes

    def st(o, uvz=None):
        if uvz == 'own':
            _juvz(o)
        elif uvz:
            _juvz(o, *uvz)
        static.append(o); return o

    def lamp(o):
        _juvp(o); named.append(o); return o

    # ---- fuselage: radome, a red band, the white body with panel lines (vertex-colour bands, 'pline')
    S = [(6.00, 0.05, 0.58, 0.66), (5.70, 0.20, 0.50, 0.78), (5.25, 0.34, 0.40, 0.88), (4.60, 0.52, 0.22, 0.99),
         (3.90, 0.66, -0.06, 1.04), (3.00, 0.76, -0.12, 1.04), (1.80, 0.84, -0.12, 1.04), (1.20, 0.88, -0.12, 1.22),
         (0.60, 0.90, -0.12, 1.30), (-0.80, 0.92, -0.12, 1.30), (-2.00, 0.88, -0.10, 1.22), (-3.20, 0.74, 0.02, 1.12),
         (-4.10, 0.58, 0.14, 1.02), (-4.45, 0.52, 0.18, 0.98)]
    PL = [4.75, 3.95, 1.15, -0.85, -2.05, -3.35]
    body_st = [_jat(S, 5.0)] + [s for s in S if s[0] < 5.0]
    for p in PL:
        body_st += [_jat(S, p + 0.016), _jat(S, p), _jat(S, p - 0.016)]
    body_st.sort(key=lambda s: -s[0])
    body = st(_jloft('body', body_st, W), WZ)
    pl = body.data.attributes.new('pline', 'FLOAT', 'POINT')
    for i, v in enumerate(body.data.vertices):
        pl.data[i].value = 1.0 if any(abs(v.co.y - p) < 1e-4 for p in PL) else 0.0
    st(_jloft('radome', [s for s in S if s[0] >= 5.25], D))
    st(_jloft('band', [_jat(S, 5.25), _jat(S, 5.0)], R), 'own')
    # spine stripe (red), broken by the airbrake, which is red too
    sp = [(1.15, 0.20, 1.17, 1.25), (0.60, 0.30, 1.27, 1.345), (-0.80, 0.30, 1.27, 1.345)]
    st(_jloft('spine', sp, R, 'box'), (1.15, 1.36))
    sp2 = [(-2.0, 0.28, 1.19, 1.265), (-3.2, 0.22, 1.09, 1.165), (-3.7, 0.16, 1.05, 1.11)]
    st(_jloft('spine2', sp2, R, 'box'), (1.05, 1.36))

    # ---- intakes: trunks along the sides with a raked mouth: a red lip, a dark duct with the fan in it, a splitter
    # plate; a roundel on each side
    RAKE = 0.35; RA = math.atan(RAKE)
    for s in (-1, 1):
        TR = [(3.30, 0.34, -0.12, 0.80, 1.10), (2.60, 0.36, -0.12, 0.82, 1.12), (0.60, 0.36, -0.12, 0.80, 1.12),
              (-1.00, 0.36, -0.12, 0.72, 1.10), (-1.70, 0.32, -0.11, 0.62, 1.04), (-2.60, 0.22, -0.06, 0.48, 0.86)]
        trunk = _jloft('trunk', [(y, w, zb, zt, s * xc) for y, w, zb, zt, xc in TR], W, 'box')
        for v in trunk.data.vertices:                     # the mouth is raked: its top leans forward
            if abs(v.co.y - 3.30) < 1e-4:
                v.co.y += (v.co.z - 0.34) * RAKE
        st(trunk, WZ)
        mouth = lambda name, size, x, z, M_, b=0.0, dy=0.0: _jbox(name, size, (x, 3.30 + dy + (z - 0.34) * RAKE, z), M_, b, rot=(-RA, 0, 0))
        st(mouth('mouth', (0.62, 0.03, 0.88), s * 1.10, 0.34, D, 0.0, 0.012))
        st(mouth('duct', (0.5, 0.03, 0.74), s * 1.10, 0.34, K, 0.0, 0.02))
        st(_jcyl('fan', 0.2, 0.02, (s * 1.10, 3.30 + 0.028, 0.34), M, rot=(math.pi / 2 - RA, 0, 0), verts=16, bevel=0.0))
        st(_jcyl('fanhub', 0.06, 0.03, (s * 1.10, 3.30 + 0.035, 0.34), G, rot=(math.pi / 2 - RA, 0, 0), verts=10, bevel=0.0))
        st(mouth('lip', (0.80, 0.08, 0.07), s * 1.10, 0.80, R, 0.015, 0.02), 'own')
        st(mouth('lip', (0.80, 0.08, 0.07), s * 1.10, -0.12, R, 0.015, 0.02), 'own')
        st(mouth('lip', (0.07, 0.08, 0.99), s * 1.10 + 0.365, 0.34, R, 0.015, 0.02), 'own')
        st(mouth('lip', (0.07, 0.08, 0.99), s * 1.10 - 0.365, 0.34, R, 0.015, 0.02), 'own')
        st(_jslab('splitter', [(s * 0.71, 3.55, -0.04), (s * 0.71, 3.55, 0.74), (s * 0.71, 2.6, 0.74), (s * 0.71, 2.6, -0.04)], 0.035, G, 0.01))
        st(_jx('roundel', 0.21, 0.02, (s * 1.476, 1.4, 0.34), D, 24, 0.0))
        st(_jx('roundel', 0.165, 0.02, (s * 1.484, 1.4, 0.34), Y, 24, 0.0))
        st(_jx('roundel', 0.085, 0.02, (s * 1.492, 1.4, 0.34), R, 24, 0.0), 'own')

    # ---- wings: fixed panel, flap and aileron on a hinge line parallel to the trailing edge, a pod with the nav light
    TE = lambda x: -2.75 + (x - 0.9) * 0.4074
    H = lambda x: TE(x) + 0.42
    WZC = 0.62
    for s in (-1, 1):
        S_ = 'R' if s > 0 else 'L'
        st(_jslab('wing', [(s * 0.9, 1.0, WZC), (s * 3.6, -0.45, WZC), (s * 3.6, H(3.6), WZC), (s * 0.9, H(0.9), WZC)], 0.12, W, 0.03), WZ)
        for part, x0, x1 in (('flap', 0.95, 2.18), ('aileron', 2.22, 3.56)):
            o = _jslab(part + S_, [(s * x0, H(x0) - 0.02, WZC), (s * x1, H(x1) - 0.02, WZC), (s * x1, TE(x1), WZC), (s * x0, TE(x0), WZC)], 0.085, W, 0.02)
            _juvz(o, *WZ)
            a, b = Vector((s * x0, H(x0), WZC)), Vector((s * x1, H(x1), WZC))
            _jpivot(o, (a + b) / 2)
            d = (b - a) * s                    # hinge axes point to +x on both sides: a positive turn puts the trailing edge down
            _jhinge(o, d)
        st(_jbox('pod', (0.16, 1.9, 0.14), (s * 3.68, -0.75, WZC), W, 0.035), WZ)
        st(_jcyl('podnose', 0.07, 0.18, (s * 3.68, 0.27, WZC), D, rot=(-math.pi / 2, 0, 0), verts=10, r2=0.04))
        lamp(_jball('nav' + S_, 0.055, (s * 3.68, 0.38, WZC), LAMP))
        lamp(_jbox('formationWing' + S_, (0.015, 0.5, 0.04), (s * 3.765, -0.9, WZC), LAMP, 0.0))

    # ---- tail: all-moving stabilators, twin canted fins with rudders, ventral fins, the hook
    for s in (-1, 1):
        S_ = 'R' if s > 0 else 'L'
        o = _jslab('stab' + S_, [(s * 0.42, -3.0, 0.58), (s * 2.3, -3.72, 0.58), (s * 2.3, -4.38, 0.58), (s * 0.42, -4.62, 0.58)], 0.08, W, 0.025)
        _juvz(o, *WZ)
        tip = _jbox('stabtip', (0.07, 0.68, 0.095), (s * 2.31, -4.05, 0.58), R, 0.015); _juvz(tip)
        o = join([o, tip], 'stab' + S_)
        _jpivot(o, (0, -3.85, 0.58)); _jhinge(o, (1, 0, 0))
        # fin, built flat in its own plane (y, z), then canted outward and set on the shoulder
        rot, at = s * 0.35, Vector((s * 0.52, 0, 0.98))
        Mx = Matrix.Translation(at) @ Matrix.Rotation(rot, 4, 'Y')
        placed = lambda o, Mx=Mx: _jxf(o, Mx)
        fin = placed(_jslab('fin', [(0, -1.9, 0), (0, -3.05, 1.22), (0, -4.2, 1.22), (0, -4.2, 1.08), (0, -3.74, 1.08), (0, -3.74, 0.10), (0, -4.2, 0.10), (0, -4.2, 0)], 0.1, R, 0.025))
        st(_juvz(fin, 0.98, 2.2))
        named.append(_juvz(placed(_jbox('fintip' + S_, (0.13, 1.2, 0.11), (0, -3.62, 1.27), Y, 0.025)), 0.98, 2.4))
        rud = placed(_jslab('rudder' + S_, [(0, -3.77, 0.12), (0, -3.77, 1.06), (0, -4.19, 1.06), (0, -4.19, 0.12)], 0.07, R, 0.02))
        _juvz(rud, 0.98, 2.2)
        _jpivot(rud, Mx @ Vector((0, -3.76, 0.59))); _jhinge(rud, Matrix.Rotation(rot, 3, 'Y') @ Vector((0, 0, 1)))
        lamp(placed(_jball('strobe' + S_, 0.05, (0, -4.25, 1.27), LAMP)))
        lamp(placed(_jbox('formationFin' + S_, (0.012, 0.5, 0.04), (0.055, -2.75, 0.75), LAMP, 0.0)))
        vf = _jslab('ventral', [(0, -2.8, 0), (0, -3.1, -0.38), (0, -3.75, -0.38), (0, -3.82, 0)], 0.05, W, 0.015)
        _jxf(vf, Matrix.Translation((s * 0.42, 0, 0.08)) @ Matrix.Rotation(- s * 0.45, 4, 'Y'))
        st(vf, WZ)
    st(_jrod('hook', (0, -3.45, 0.14), (0, -4.25, -0.2), 0.035, D))
    st(_jbox('hooktip', (0.1, 0.16, 0.08), (0, -4.3, -0.22), Y, 0.015))

    # ---- nozzle: shroud, turbine face, the afterburner core and its flame holder, twelve petals that open with throttle
    NZ, NY = 0.6, -4.58
    st(_jcyl('shroud', 0.53, 0.3, (0, -4.43, NZ), M, rot=(math.pi / 2, 0, 0), verts=24, r2=0.49))
    st(_jcyl('turbine', 0.42, 0.04, (0, -4.5, NZ), K, rot=(math.pi / 2, 0, 0), verts=24, bevel=0.0))
    burner = _jcyl('burner', 0.33, 0.02, (0, -4.53, NZ), BURN, rot=(math.pi / 2, 0, 0), verts=24, bevel=0.0)
    lamp(burner)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.2, minor_radius=0.025, major_segments=16, minor_segments=6, location=(0, -4.56, NZ), rotation=(math.pi / 2, 0, 0))
    st(_jset(finish(bpy.context.active_object, '#ffffff', 'holder', 0, 1), D))
    for k in range(6):
        a = k * math.pi / 3
        st(_jbox('spoke', (0.025, 0.02, 0.36), (0, -4.555, NZ), D, 0.0, rot=(0, a, 0)))
    C_ = Vector((0, NY, NZ))
    for k in range(12):
        al = k * math.tau / 12
        o = _jbox('petal%02d' % k, (0.25, 0.36, 0.03), (0, -0.18, 0), M, 0.01)
        mw = Matrix.Translation(C_) @ Matrix.Rotation(al, 4, 'Y') @ Matrix.Translation((0, 0, 0.47)) @ Matrix.Rotation(-0.2, 4, Vector((-1, 0, 0)))
        _jxf(o, mw)
        hinge = C_ + Matrix.Rotation(al, 3, 'Y') @ Vector((0, 0, 0.47))
        _jpivot(o, hinge); _jhinge(o, Matrix.Rotation(al, 3, 'Y') @ Vector((-1, 0, 0)), 0.3)

    # ---- details: pitot, vanes, antennas, gun port, beacons, tail light, formation lights on the nose
    st(_jrod('pitot', (0, 5.9, 0.62), (0, 6.55, 0.62), 0.022, G, 8))
    st(_jcyl('pitotband', 0.03, 0.08, (0, 6.3, 0.62), Y, rot=(math.pi / 2, 0, 0), verts=8, bevel=0.0))
    for s in (-1, 1):
        st(_jbox('vane', (0.02, 0.12, 0.05), (s * 0.31, 5.25, 0.66), D, 0.005))
    st(_jslab('antenna', [(0, -2.3, 1.18), (0, -2.42, 1.4), (0, -2.6, 1.4), (0, -2.7, 1.18)], 0.03, D, 0.008))
    st(_jslab('antenna', [(0, 0.95, -0.1), (0, 0.85, -0.3), (0, 0.7, -0.3), (0, 0.62, -0.1)], 0.03, D, 0.008))
    st(_jbox('gunport', (0.05, 0.32, 0.07), (-0.62, 2.9, 0.88), K, 0.01))
    for s in (-1, 1):
        lamp(_jbox('formationNose' + ('R' if s > 0 else 'L'), (0.015, 0.45, 0.05), (s * 0.57, 4.35, 0.5), LAMP, 0.0))
    st(_jcyl('beaconbase', 0.085, 0.03, (0, 0.0, 1.345), D, verts=12, bevel=0.0))
    lamp(_jball('beacon', 0.065, (0, 0.0, 1.37), LAMP, (1, 1, 0.8)))
    st(_jcyl('beaconbase', 0.085, 0.03, (0, -0.4, -0.13), D, verts=12, bevel=0.0))
    lamp(_jball('beaconBelly', 0.065, (0, -0.4, -0.155), LAMP, (1, 1, 0.8)))
    lamp(_jball('lampTail', 0.05, (0, -4.43, 1.0), LAMP))

    # ---- cockpit: a dark tub, seat, coaming with two screens and the HUD glass (the pilot is added after the bake)
    st(_jslab('tub', [(-0.44, 1.6, 1.045), (0.44, 1.6, 1.045), (0.36, 3.95, 1.045), (-0.36, 3.95, 1.045)], 0.02, K, 0.0))
    st(_jbox('seat', (0.4, 0.16, 0.36), (0, 2.12, 1.24), D, 0.02))
    st(_jbox('seatpan', (0.4, 0.36, 0.08), (0, 2.3, 1.09), D, 0.02))
    st(_jbox('handle', (0.18, 0.03, 0.04), (0, 2.2, 1.43), Y, 0.008))
    st(_jbox('coaming', (0.62, 0.3, 0.14), (0, 3.55, 1.11), D, 0.02))
    for s in (-1, 1):
        named.append(_juvp(_jbox('screen' + ('R' if s > 0 else 'L'), (0.17, 0.012, 0.1), (s * 0.14, 3.395, 1.12), SCR, 0.0)))
    named.append(_jbox('hud', (0.2, 0.01, 0.14), (0, 3.64, 1.25), GL, 0.0, rot=(-0.3, 0, 0)))

    # ---- canopy: faceted glass on a dark sill with two bows; hinged at the back, its front lifts
    CC, CS = (0, 2.75, 1.04), (0.43, 1.25, 0.5)
    FS = (0.445, 1.27, 0.515)
    glass = _jshell('canopyGlass', CC, CS, GL, [('z', 0.0, None)])
    frame = [_jshell('sill', CC, FS, D, [('z', 0.0, 0.055)], 0.025),
             _jshell('bow', CC, FS, D, [('z', 0.0, None), ('y', 1.0, 1.06)], 0.025),
             _jshell('bow', CC, FS, D, [('z', 0.0, None), ('y', 0.42, 0.48)], 0.025)]
    canopy = join(frame, 'canopy')
    _jpivot(canopy, (0, 1.58, 1.1)); _jhinge(canopy, (1, 0, 0), 0.7)
    _jpivot(glass, (0, 1.58, 1.1)); _jparent(glass, canopy)

    # ---- airbrake on the spine, hinged at its front; a dark well under it
    ab_rot = (0.059, 0, 0)
    st(_jbox('well', (0.46, 1.04, 0.02), (0, -1.4, 1.265), K, 0.0, rot=ab_rot))
    ab = _jbox('airbrake', (0.5, 1.1, 0.045), (0, -1.4, 1.305), R, 0.012, rot=ab_rot)
    _juvz(ab, 1.05, 1.36)
    _jpivot(ab, (0, -0.85, 1.33)); _jhinge(ab, (-1, 0, 0), 1.0)

    # ---- landing gear: legs on pivots, struts that slide, wheels that spin, doors on hinges, dark bays
    # nose: retracts backward into the bay under the cockpit; its landing light rides on the leg
    P, A = Vector((0, 3.05, 0.15)), Vector((0, 3.45, -1.3))
    u = (A - P).normalized()
    leg = _jrod('gearNose', P, P + u * 0.86, 0.065, G, 10)
    lt = _jcyl('lamphousing', 0.07, 0.1, P + u * 0.5 + Vector((0, 0.08, 0)), G, rot=(-math.pi / 2, 0, 0), verts=10)
    leg = join([leg, lt], 'gearNose')
    _jpivot(leg, P); _jhinge(leg, (-1, 0, 0), math.radians(108))
    ll = lamp(_jball('lampLanding', 0.055, P + u * 0.5 + Vector((0, 0.14, 0)), LAMP, (1, 0.6, 1)))
    named.remove(ll); _jparent(ll, leg)
    ole = [_jrod('piston', P + u * 0.78, A - u * 0.3, 0.045, C, 10),
           _jbox('fork', (0.32, 0.12, 0.06), A - u * 0.36, D, 0.01),
           _jbox('forkL', (0.035, 0.12, 0.4), A + Vector((-0.135, 0, 0.17)), D, 0.008),
           _jbox('forkR', (0.035, 0.12, 0.4), A + Vector((0.135, 0, 0.17)), D, 0.008),
           _jbox('torque', (0.04, 0.16, 0.2), P + u * 0.95 + Vector((0, 0.09, 0)), G, 0.008)]
    ole = join(ole, 'oleoNose'); _jpivot(ole, P + u * 0.8); _jhinge(ole, -u, slide=[round(-u.x, 5), round(-u.z, 5), round(u.y, 5)])
    _jparent(ole, leg)
    hub = _juvz(_jx('hub', 0.17, 0.2, A, R, 16, 0.01))
    whl = join([_jx('tyre', 0.3, 0.18, A, D, 16, 0.03), hub, _jx('cap', 0.06, 0.21, A, Y, 10, 0.0)], 'wheelNose')
    _jpivot(whl, A); _jhinge(whl, (1, 0, 0), radius=0.3); _jparent(whl, ole)
    st(_jbox('baynose', (0.5, 2.0, 0.01), (0, 2.1, -0.122), K, 0.0))
    for s in (-1, 1):
        S_ = 'R' if s > 0 else 'L'
        d = _jbox('doorNose' + S_, (0.25, 2.0, 0.02), (s * 0.135, 2.1, -0.136), W, 0.006); _juvz(d, *WZ)
        hinge, close = (s * 0.26, 2.1, -0.13), (0, s, 0)
        _jswing(d, hinge, close, -1.5)
        _jpivot(d, hinge); _jhinge(d, close, 1.5)
    # mains: retract forward into the intake trunks; doors hinged on their inner edge
    for s in (-1, 1):
        S_ = 'R' if s > 0 else 'L'
        P, A, Wc = Vector((s * 1.08, -1.2, 0.05)), Vector((s * 1.08, -1.2, -1.22)), Vector((s * 1.24, -1.2, -1.22))
        leg = join([_jrod('leg', P, P + Vector((0, 0, -0.72)), 0.08, G, 10),
                    _jrod('brace', P + Vector((0, 0, -0.45)), Vector((s * 1.08, -0.62, 0.05)), 0.03, G, 8)], 'gearMain' + S_)
        _jpivot(leg, P); _jhinge(leg, (1, 0, 0), math.radians(100))
        ole = join([_jrod('piston', P + Vector((0, 0, -0.62)), A, 0.06, C, 10),
                    _jx('axle', 0.05, 0.2, A + Vector((s * 0.08, 0, 0)), G, 10, 0.0),
                    _jbox('torque', (0.05, 0.18, 0.22), A + Vector((0, -0.12, 0.3)), G, 0.008)], 'oleoMain' + S_)
        _jpivot(ole, P + Vector((0, 0, -0.62))); _jhinge(ole, (0, 0, 1), slide=[0, 1, 0]); _jparent(ole, leg)
        hub = _juvz(_jx('hub', 0.22, 0.28, Wc, R, 18, 0.012))
        whl = join([_jx('tyre', 0.38, 0.26, Wc, D, 18, 0.04), hub, _jx('cap', 0.08, 0.29, Wc, Y, 10, 0.0)], 'wheelMain' + S_)
        _jpivot(whl, Wc); _jhinge(whl, (1, 0, 0), radius=0.38); _jparent(whl, ole)
        st(_jbox('baymain', (0.4, 2.0, 0.01), (s * 1.155, -0.53, -0.122), K, 0.0))
        d = _jbox('doorMain' + S_, (0.41, 2.05, 0.02), (s * 1.155, -0.53, -0.136), W, 0.006); _juvz(d, *WZ)
        hinge, close = (s * 0.95, -0.53, -0.13), (0, -s, 0)
        _jswing(d, hinge, close, -1.6)
        _jpivot(d, hinge); _jhinge(d, close, 1.6)

    # ---- bake: join the still parts, densify, AO into vertex colours, darken the panel lines
    air = join(static, 'airframe')
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            densify(o, 0.3)
    ground(-1.6)
    bake_ao(0.6, 0.55)
    col, pl = air.data.color_attributes['Col'], air.data.attributes['pline']
    for i, d in enumerate(col.data):
        if pl.data[i].value > 0.5:
            c = d.color; d.color = (c[0] * 0.45, c[1] * 0.45, c[2] * 0.48, 1)
    air.data.attributes.remove(air.data.attributes['pline'])

    # ---- after the bake (they would leave AO marks on the airframe): the robot pilot and the boarding ladder
    # the pilot: the walker robot's box torso with its screen face (JetVisual puts the walker's own Face.js texture on it)
    pil = join([_jbox('torso', (0.4, 0.3, 0.34), (0, 2.42, 1.23), _jm('robot', '#fff2e8'), 0.04, 2),
                _jbox('arm', (0.08, 0.26, 0.08), (-0.25, 2.55, 1.15), D, 0.02),
                _jbox('arm', (0.08, 0.26, 0.08), (0.25, 2.55, 1.15), D, 0.02),
                _jrod('aerial', (0.1, 2.42, 1.4), (0.1, 2.42, 1.46), 0.01, D, 6),
                _jball('aerialtip', 0.022, (0.1, 2.42, 1.47), Y)], 'pilot')
    _jpivot(pil, (0, 2.42, 1.06)); _jhinge(pil, (0, 0, 1))
    face = _jbox('pilotFace', (0.27, 0.012, 0.25), (0, 2.574, 1.245), FACE, 0.0)
    _jparent(face, pil)
    # the ladder hooks over the right sill ahead of the intake (the walker climbs in on the right, Jet.door)
    top, foot = Vector((0.42, 3.75, 1.08)), Vector((1.42, 3.75, -1.6))
    lad = [_jrod('rail', top + Vector((0, 0.15, 0)), foot + Vector((0, 0.15, 0)), 0.025, Y, 8),
           _jrod('rail', top + Vector((0, -0.15, 0)), foot + Vector((0, -0.15, 0)), 0.025, Y, 8),
           _jbox('hook', (0.2, 0.36, 0.04), top + Vector((-0.06, 0, 0.02)), D, 0.01)]
    for k in range(1, 7):
        p = top + (foot - top) * (k / 7)
        lad.append(_jbox('rung', (0.06, 0.3, 0.035), p, D, 0.008))
    lad = join(lad, 'ladder')
    _jpivot(lad, top); _jhinge(lad, (0, -1, 0), 1.25)
    export('jet', extras=True)


def half(o, z=0.0, keep_above=True):
    """Cut a mesh with a horizontal plane, keeping one side."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, z), plane_no=(0, 0, 1 if keep_above else -1), clear_inner=True)
    bm.to_mesh(o.data); bm.free()


# ------------------------------------------------------------------------------------------------ hangar (Stage.js garage)
def garage():
    """A Quonset hangar you walk through: open at both ends (+Y toward the road's stop, glTF -Z; -Y toward the runway),
    each end a gable over a pair of sliding doors with hazard stripes (HangarDoors.js slides them), an office annex, and
    inside, either side of the aisle, the side work (world.hangar.things): three poster easels and a lectern with the
    proposal. Each is joined into 'Thing_<key>' with its picture surface 'Screen_<key>' (HangarDoors.js draws on it)."""
    reset()
    wall, rib, door, stripe, floor, annex = '#cfd2d6', '#7d838a', '#5d636a', '#f2c94c', '#8d8d88', '#e8e2d4'
    box('floor', (16.4, 12.4, 0.2), (0, 0, 0.1), floor, 0.05)

    def shell(depth, y):
        bpy.ops.mesh.primitive_cylinder_add(radius=8, depth=depth, vertices=48, location=(0, 0, 0), rotation=(math.pi / 2, 0, 0))
        o = bpy.context.active_object
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        half(o)
        o.location = (0, y, 0); o.scale = (1, 1, 0.72)
        return o

    roof = shell(12, 0)
    bm = bmesh.new(); bm.from_mesh(roof.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if abs(f.normal.y) > 0.9 or f.normal.z < -0.9], context='FACES')   # open ends and floor
    bm.to_mesh(roof.data); bm.free()
    md = roof.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 0.25
    bpy.context.view_layer.objects.active = roof; bpy.ops.object.modifier_apply(modifier='solid')
    finish(roof, wall, 'roof', 0.04, 2)
    for y in (6.0, -6.0):                                       # both ends: only the part above the doors
        gable = shell(0.25, y)
        half(gable, 4.9 / 0.72)
        finish(gable, wall, 'gable', 0.04, 2)
    for y in (-5.9, -3.0, 0.0, 3.0, 5.9):
        bpy.ops.mesh.primitive_torus_add(major_radius=8.12, minor_radius=0.12, major_segments=64, minor_segments=8, location=(0, 0, 0), rotation=(math.pi / 2, 0, 0))
        t = bpy.context.active_object
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        half(t)
        t.location = (0, y, 0); t.scale = (1, 1, 0.72)
        finish(t, rib, 'rib')
    for e in (1, -1):                                           # front (+Y) and back (-Y): header and two leaves
        box('header', (16.2, 0.35, 0.45), (0, e * 6.05, 4.85), rib, 0.05)
        for s in (-1, 1):
            box('door', (3.7, 0.25, 4.6), (s * 6.0, e * 6.25, 2.5), door, 0.05)
            box('stripe', (0.25, 0.27, 4.6), (s * 4.25, e * 6.26, 2.5), stripe, 0.02)
            box('stripe', (3.7, 0.27, 0.25), (s * 6.0, e * 6.26, 0.4), stripe, 0.02)
    box('annex', (3.0, 4.2, 3.0), (9.6, 3.6, 1.6), annex, 0.08)
    box('annex-roof', (3.3, 4.5, 0.2), (9.6, 3.6, 3.15), rib, 0.04)
    for y in (2.5, 4.5):
        box('window', (0.06, 1.1, 0.9), (11.12, y, 1.9), '#33424d', 0.02)
    box('annex-door', (1.0, 0.06, 2.0), (9.0, 5.72, 1.1), door, 0.02)
    for i, (x, y, sz) in enumerate([(-5.5, -4.5, 1.2), (-4.2, -4.6, 1.0), (-5.4, -3.2, 0.9), (5.0, -4.2, 1.4), (5.6, -2.6, 0.8)]):
        box('crate', (sz, sz, sz), (x, y, 0.2 + sz / 2), '#b9824f' if i % 2 else '#9c6b3f', 0.04)
    box('workbench', (0.8, 2.2, 0.9), (6.2, 4.3, 0.65), rib, 0.04)   # along the right wall by the front, off the aisle
    wood, board, paper = '#8a6a48', '#e8e4da', '#f4f1ea'

    def easel(key, x, y, face):
        """A poster easel facing +X (face 1) or -X (face -1) across the aisle: a 1.22 x 0.90 m poster on a board."""
        parts = [box('board', (0.05, 1.3, 0.98), (0, 0, 1.55), board, 0.01),
                 box('ledge', (0.16, 1.4, 0.05), (0.02, 0, 1.04), wood, 0.01)]
        for k in (-1, 1):
            parts.append(_rod('leg', (-0.05, k * 0.55, 0.2), (-0.05, k * 0.2, 2.2), 0.025, wood))
        parts.append(_rod('leg', (-0.75, 0, 0.2), (-0.08, 0, 2.1), 0.025, wood))
        face_ = plane('Screen_' + key, 1.22, 0.90, (0.03, 0, 1.55), (math.pi / 2, 0, math.pi / 2), paper)
        M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(0 if face > 0 else math.pi, 4, 'Z')
        for o in parts + [face_]:
            o.matrix_world = M @ o.matrix_world
        join(parts, 'Thing_' + key)

    def lectern(key, x, y, face):
        """A lectern facing +X or -X, the bound proposal open-faced on its slanted top."""
        t = math.radians(25)
        parts = [box('base', (0.5, 0.5, 0.05), (0, 0, 0.225), wood, 0.01),
                 box('column', (0.12, 0.12, 1.0), (0, 0, 0.7), wood, 0.01),
                 box('top', (0.5, 0.7, 0.04), (0, 0, 1.22), wood, 0.01),
                 box('binder', (0.32, 0.44, 0.03), (0, 0, 1.255), '#2b3a4f', 0.006)]
        parts[2].rotation_euler = parts[3].rotation_euler = (0, t, 0)
        for o in parts[2:]:
            o.location = (o.location.x + math.sin(t) * (o.location.z - 1.22), 0, 1.22 + math.cos(t) * (o.location.z - 1.22))
            bpy.context.view_layer.objects.active = o; o.select_set(True)
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=False); o.select_set(False)
        bpy.ops.mesh.primitive_plane_add(size=1, location=(math.sin(t) * 0.052, 0, 1.22 + math.cos(t) * 0.052))
        cover = bpy.context.active_object; cover.scale = (0.30, 0.42, 1)
        cover.rotation_mode = 'ZYX'; cover.rotation_euler = (0, t, math.pi / 2)   # its U to the reader's right, V up the slope
        finish(cover, paper, 'Screen_' + key, smooth=0)
        M = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(0 if face > 0 else math.pi, 4, 'Z')
        for o in parts + [cover]:
            o.matrix_world = M @ o.matrix_world
        join(parts, 'Thing_' + key)

    easel('ncrc', -5.0, 1.6, 1)
    easel('ncur', -5.0, -1.4, 1)
    easel('wrhc', 5.0, -1.4, -1)
    lectern('echo', 5.0, 1.6, -1)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True); o.select_set(False)
            densify(o, 0.6)
    ground()
    bake_ao(2.0, 0.45)
    export('garage')


def plane(name, w, h, loc, rot, color):
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.scale = (w, h, 1)
    return finish(o, color, name, smooth=0)


# ------------------------------------------------------------------------------------------------ room (Room.js)
# The room is a cutaway diorama lit in Cycles and baked into vertex colours (COLOR_0): Room.js shows it unlit, so the
# bake is the final look. Art direction measured from baked room portfolios (Bruno Simon's my-room-in-3d, Henry
# Heffernan's desk): a dark plum shell, one warm window key, a cool fill, and three practical glow pools (monitor blue,
# lamp orange, neon pink). Blender coordinates: X right, Y back, Z up; the camera sits at the +X -Y corner.
RX0, RX1, RY0, RY1, RH, RT = -2.4, 2.4, -2.1, 2.1, 2.6, 0.18     # floor 4.8 x 4.2, walls 2.6 high, 0.18 thick
ROOM_NAMED = ('Computer', 'Screen', 'Board', 'BoardFace', 'Shelf', 'Phone', 'Chair', 'Lamp')
ROOM_EXPOSURE = 6.4


def _rbox(name, size, loc, color, rot=(0, 0, 0), bevel=0.02, segs=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object; o.scale = size; o.rotation_euler = rot
    return finish(o, color, name, bevel, segs)


def _rcyl(name, r, depth, loc, color, rot=(0, 0, 0), verts=24, bevel=0.004, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=verts, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=depth, vertices=verts, location=loc, rotation=rot)
    return finish(bpy.context.active_object, color, name, bevel, 1)


def _rod(name, a, b, r, color, verts=10):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, vertices=verts, location=(a + b) / 2)
    o = bpy.context.active_object; o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return finish(o, color, name, 0, smooth=1.2)


def _ball(name, r, loc, color, scale=(1, 1, 1), rot=(0, 0, 0), segs=16, rings=8):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=segs, ring_count=rings)
    o = bpy.context.active_object; o.scale = scale; o.rotation_euler = rot
    return finish(o, color, name, 0, smooth=1.2)


def _tube(name, pts, r, color, closed=False, sharp=False):
    """A curve through pts with a round section, turned into a mesh: cables, the neon."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = r; cu.bevel_resolution = 2; cu.resolution_u = 6; cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for p, q in zip(sp.bezier_points, pts):
        p.co = q; p.handle_left_type = p.handle_right_type = 'VECTOR' if sharp else 'AUTO'
    sp.use_cyclic_u = closed
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    return finish(bpy.context.active_object, color, name, 0, smooth=1.2)


def _pslab(name, pts, thick, color):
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
    return finish(o, color, name, 0, smooth=0)


def _turn(o, rz, pivot, rx=0.0, ry=0.0):
    """Rotate o about pivot and bake the rotation in; the node's origin ends at pivot (the chair spins about it)."""
    bpy.context.scene.cursor.location = pivot
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    o.rotation_euler = (rx, ry, rz)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o.select_set(False)
    return o


_emats = {}
def _glow(o, hexstr, strength):
    key = (hexstr, strength)
    if key not in _emats:
        m = bpy.data.materials.new('e%s_%g' % (hexstr.lstrip('#'), strength)); m.use_nodes = True
        b = m.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = lin(hexstr)
        b.inputs['Emission Color'].default_value = lin(hexstr)
        b.inputs['Emission Strength'].default_value = strength
        _emats[key] = m
    o.data.materials.clear(); o.data.materials.append(_emats[key])
    return o


def _light(kind, name, loc, color, power, aim=None, **kw):
    d = bpy.data.lights.new(name, kind); d.color = lin(color)[:3]; d.energy = power
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new(name, d); bpy.context.collection.objects.link(o); o.location = loc
    if aim is not None:
        o.rotation_euler = Vector(aim).normalized().to_track_quat('-Z', 'Y').to_euler()
    return o


def _leaf(loc, L, w, yaw, pitch, color, thick=0.006):
    """A flattened leaf: its base at loc, pointing along yaw (about Z, 0 = +Y) and pitch (up from level)."""
    d = Vector((-math.sin(yaw) * math.cos(pitch), math.cos(yaw) * math.cos(pitch), math.sin(pitch)))
    return _ball('leaf', 1, Vector(loc) + d * L / 2, color, (w / 2, L / 2, thick), (pitch, 0, yaw), 10, 6)


def _plant(base, rnd, n, reach, leaf, cols, stem='#2e5a2a', up=(0.15, 0.75)):
    parts = []
    for k in range(n):
        yaw = k / n * math.tau + rnd.uniform(-0.4, 0.4)
        tilt = rnd.uniform(*up)                                  # from vertical
        ln = reach * rnd.uniform(0.55, 1.0)
        tip = Vector(base) + Vector((-math.sin(yaw) * math.sin(tilt), math.cos(yaw) * math.sin(tilt), math.cos(tilt))) * ln
        parts.append(_rod('stem', base, tip, 0.006 if leaf < 0.2 else 0.009, stem, 6))
        L = leaf * rnd.uniform(0.8, 1.15)
        parts.append(_leaf(tip, L, L * rnd.uniform(0.5, 0.62), yaw + rnd.uniform(-0.3, 0.3), rnd.uniform(-0.45, 0.35), cols[k % len(cols)]))
    return parts


def _bake_light(samples):
    s = bpy.context.scene
    s.cycles.samples = samples
    s.cycles.max_bounces = 8; s.cycles.diffuse_bounces = 4; s.cycles.glossy_bounces = 0
    s.cycles.transmission_bounces = 0; s.cycles.transparent_max_bounces = 2
    b = s.render.bake
    b.target = 'VERTEX_COLORS'
    b.use_pass_direct = True; b.use_pass_indirect = True
    b.use_pass_diffuse = True; b.use_pass_emit = True; b.use_pass_glossy = False; b.use_pass_transmission = False
    meshes = [o for o in s.objects if o.type == 'MESH' and not o.name.startswith('__')]
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        attr = o.data.color_attributes.get('Col') or o.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
        o.data.color_attributes.active_color = attr
        o.data.color_attributes.render_color_index = o.data.color_attributes.active_color_index
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.bake(type='COMBINED')
    return meshes


def _grade(meshes, expo, knee=0.6, blur=0.45):
    """Per-vertex noise out (one pass of neighbour averaging), exposure, then a soft shoulder so glows roll off."""
    import numpy as np
    for o in meshes:
        me = o.data; a = me.color_attributes['Col']; n = len(me.vertices)
        c = np.empty(n * 4, np.float32); a.data.foreach_get('color', c); c = c.reshape(n, 4)
        e = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
        if len(e) and blur > 0:
            s = np.zeros((n, 3), np.float32); k = np.zeros(n, np.float32)
            np.add.at(s, e[:, 0], c[e[:, 1], :3]); np.add.at(s, e[:, 1], c[e[:, 0], :3])
            np.add.at(k, e[:, 0], 1); np.add.at(k, e[:, 1], 1)
            m = k > 0
            avg = c[:, :3].copy(); avg[m] = s[m] / k[m, None]
            c[:, :3] = c[:, :3] * (1 - blur) + avg * blur
        rgb = np.maximum(c[:, :3] * expo, 0)
        hi = rgb > knee
        rgb[hi] = knee + (1 - knee) * (1 - np.exp(-(rgb[hi] - knee) / (1 - knee)))
        c[:, :3] = rgb; c[:, 3] = 1
        a.data.foreach_set('color', c.ravel())


def _export_room():
    """Like export(), without normals: the room is shown unlit from COLOR_0, and normals would split vertices."""
    for o in list(bpy.context.scene.objects):
        if o.name.startswith('__'):
            bpy.data.objects.remove(o, do_unlink=True)
        elif o.type == 'MESH' and o.name not in ('Screen', 'BoardFace'):
            while o.data.uv_layers:                                 # only the two textured quads keep UVs (fewer splits)
                o.data.uv_layers.remove(o.data.uv_layers[0])
    path = os.path.join(OUT, 'room.glb')
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True, export_normals=False,
                              export_texcoords=True, export_vertex_color='ACTIVE', export_lights=False)
    print('wrote', path, os.path.getsize(path), 'bytes')


def room():
    """The room you walk into from the cabin. A floor slab and two walls (back +Y, left -X) open toward the camera
    corner (-Y, +X = glTF +Z, +X). Room.js finds by node name: Computer + Screen (0.8 x 0.45, the CV is laid on it, so
    Desk.use takes scale 0.5), Board + BoardFace (1.5 x 1.0, projects drawn on it), Shelf (papers), Phone (contact),
    and Chair (spins about its post), Lamp, Steam (an empty over the mug) for small animations."""
    import random
    reset(); _emats.clear()
    rnd = random.Random(7)
    wall, trim, edge = '#3a2c34', '#241b20', '#2e2228'
    board1, board2, wood, wood2 = '#5a3a2c', '#6a4533', '#84543c', '#6a4533'
    rug, rugb, paper, green, green2, leafd = '#6c3c3c', '#cc8454', '#e8dfd0', '#7db81b', '#5f9a1c', '#4a7f22'
    black, black2, metal = '#1a1a1c', '#2a2628', '#6b6f76'
    X0, X1, Y0, Y1, H, T = RX0, RX1, RY0, RY1, RH, RT

    # ---- shell: slab with a cut edge, planks, two walls with a window hole in the left one
    _rbox('slab', (X1 - X0 + T, Y1 - Y0 + T, 0.17), ((X0 - T + X1) / 2, (Y0 + Y1 + T) / 2, -0.115), edge, bevel=0.012)
    planks, y = [], Y0
    row = 0
    while y < Y1 - 0.01:
        w = min(0.16, Y1 - y)
        x = X0 - rnd.uniform(0.2, 1.2) if row else X0
        x = max(x, X0)
        while x < X1 - 0.01:
            ln = min(rnd.uniform(0.9, 2.1), X1 - x)
            c = board1 if rnd.random() < 0.5 else board2
            planks.append(_rbox('plank', (ln - 0.006, w - 0.006, 0.03), (x + ln / 2, y + w / 2, -0.015), c, bevel=0.004, segs=1))
            x += ln
        y += w; row += 1
    join(planks, 'floor')
    WY0, WY1, WZ0, WZ1 = -0.85, 0.25, 0.95, 2.15                     # the window in the left wall
    wx = X0 - T / 2
    _rbox('wall', (T, WY0 - Y0, H), (wx, (Y0 + WY0) / 2, H / 2), wall, bevel=0.015)
    _rbox('wall', (T, Y1 + T - WY1, H), (wx, (WY1 + Y1 + T) / 2, H / 2), wall, bevel=0.015)
    _rbox('wall', (T, WY1 - WY0, WZ0), (wx, (WY0 + WY1) / 2, WZ0 / 2), wall, bevel=0.015)
    _rbox('wall', (T, WY1 - WY0, H - WZ1), (wx, (WY0 + WY1) / 2, (WZ1 + H) / 2), wall, bevel=0.015)
    _rbox('wall', (X1 - X0, T, H), ((X0 + X1) / 2, Y1 + T / 2, H / 2), wall, bevel=0.015)
    _rbox('cap', (T + 0.01, Y1 - Y0 + T + 0.01, 0.025), (wx, (Y0 + Y1 + T) / 2, H + 0.012), trim, bevel=0.006)
    _rbox('cap', (X1 - X0 + 0.005, T + 0.01, 0.025), ((X0 + X1) / 2 + 0.003, Y1 + T / 2, H + 0.012), trim, bevel=0.006)
    _rbox('skirt', (0.022, Y1 - Y0, 0.1), (X0 + 0.011, (Y0 + Y1) / 2, 0.05), trim, bevel=0.005)
    _rbox('skirt', (X1 - X0, 0.022, 0.1), ((X0 + X1) / 2, Y1 - 0.011, 0.05), trim, bevel=0.005)
    # window: frame, cross bars, sill, the sky pane (it glows a little and lets the sun through), rod and curtains
    fr = '#4a3a42'
    _rbox('wframe', (T + 0.02, 0.06, WZ1 - WZ0), (wx, WY0 + 0.03, (WZ0 + WZ1) / 2), fr, bevel=0.008)
    _rbox('wframe', (T + 0.02, 0.06, WZ1 - WZ0), (wx, WY1 - 0.03, (WZ0 + WZ1) / 2), fr, bevel=0.008)
    _rbox('wframe', (T + 0.02, WY1 - WY0, 0.06), (wx, (WY0 + WY1) / 2, WZ1 - 0.03), fr, bevel=0.008)
    _rbox('wbar', (0.04, 0.035, WZ1 - WZ0), (wx, (WY0 + WY1) / 2, (WZ0 + WZ1) / 2), fr, bevel=0.005)
    _rbox('wbar', (0.04, WY1 - WY0, 0.035), (wx, (WY0 + WY1) / 2, 1.62), fr, bevel=0.005)
    _rbox('sill', (T + 0.1, WY1 - WY0 + 0.12, 0.045), (wx + 0.05, (WY0 + WY1) / 2, WZ0 - 0.02), '#5c4850', bevel=0.008)
    glass = _rbox('glass', (0.01, WY1 - WY0 - 0.08, WZ1 - WZ0 - 0.06), (wx - 0.02, (WY0 + WY1) / 2, (WZ0 + WZ1) / 2 - 0.0), '#6aa3d9', bevel=0)
    _glow(glass, '#6aa3d9', 0.45); glass.visible_shadow = False
    _rod('rod', (X0 + 0.07, WY0 - 0.32, 2.3), (X0 + 0.07, WY1 + 0.3, 2.3), 0.012, metal)
    for y0, y1 in ((WY0 - 0.3, WY0 + 0.02), (WY1 - 0.04, WY1 + 0.28)):
        k, yy = 0, y0
        while yy < y1:
            _rcyl('curtain', 0.032, 1.95, (X0 + 0.08 + (k % 2) * 0.018, yy, 1.3), '#8c6a5a', verts=10, bevel=0)
            yy += 0.045; k += 1

    # ---- rug, rotated a little, with a border and an inner line
    rg = [_rbox('rug', (2.4, 1.7, 0.012), (0.75, 0.45, 0.006), rugb, bevel=0.004, segs=1),
          _rbox('rugfield', (2.24, 1.54, 0.004), (0.75, 0.45, 0.014), rug, bevel=0.001, segs=1)]
    for sx, sy, lx, ly in ((0, 0.55, 1.8, 0.03), (0, -0.55, 1.8, 0.03), (0.9, 0, 0.03, 1.13), (-0.9, 0, 0.03, 1.13)):
        rg.append(_rbox('rugline', (lx, ly, 0.004), (0.75 + sx, 0.45 + sy, 0.017), rugb, bevel=0.001, segs=1))
    _turn(join(rg, 'rug'), math.radians(6), (0.75, 0.45, 0))

    # ---- the desk against the back wall: top, legs on the left, a drawer unit on the right
    DX, DY, DZ = 1.05, 1.73, 0.77                                   # desk centre and top surface
    _rbox('desktop', (1.7, 0.7, 0.04), (DX, DY, DZ - 0.02), wood, bevel=0.015)
    for x, yy in ((0.26, 1.44), (0.26, 2.02)):
        _rbox('deskleg', (0.045, 0.045, DZ - 0.04), (x, yy, (DZ - 0.04) / 2), black, bevel=0.008)
    _rbox('deskbar', (0.04, 0.55, 0.04), (0.26, 1.73, 0.12), black, bevel=0.008)
    _rbox('drawers', (0.42, 0.62, DZ - 0.04), (1.66, 1.73, (DZ - 0.04) / 2), wood2, bevel=0.015)
    for z in (0.17, 0.42, 0.62):
        _rbox('drawerfront', (0.38, 0.012, 0.19 if z < 0.6 else 0.15), (1.66, 1.418, z), wood, bevel=0.004)
        _rbox('handle', (0.12, 0.018, 0.012), (1.66, 1.408, z + 0.05), metal, bevel=0.003)

    # the monitor (Computer + Screen), keyboard, mouse; the Screen is one quad, 0..1 UVs, facing -Y
    MX, MY, MZ = 0.95, 1.95, 1.13
    comp = [_rbox('bezel', (0.86, 0.03, 0.51), (MX, MY, MZ), black, bevel=0.012),
            _rbox('mback', (0.56, 0.05, 0.34), (MX, MY + 0.035, MZ - 0.02), black2, bevel=0.02),
            _rbox('neck', (0.06, 0.035, 0.3), (MX, MY + 0.07, DZ + 0.17), metal, bevel=0.01),
            _rbox('mfoot', (0.26, 0.2, 0.014), (MX, MY + 0.02, DZ + 0.007), metal, bevel=0.006),
            _rbox('keyboard', (0.44, 0.14, 0.02), (0.9, 1.58, DZ + 0.01), black2, rot=(0, 0, math.radians(-2)), bevel=0.006),
            _rbox('keys', (0.41, 0.11, 0.006), (0.9, 1.58, DZ + 0.022), '#3a3436', rot=(0, 0, math.radians(-2)), bevel=0.002),
            _ball('mouse', 0.05, (1.33, 1.57, DZ + 0.018), black2, (0.62, 1, 0.36), (0, 0, math.radians(8)))]
    join(comp, 'Computer')
    plane('Screen', 0.8, 0.45, (MX, MY - 0.0155, MZ), (math.pi / 2, 0, 0), '#0a1830')
    _glow(bpy.data.objects['Screen'], '#0082ff', 1.6)
    _rbox('mousemat', (0.27, 0.22, 0.004), (1.33, 1.58, DZ + 0.002), '#241b20', rot=(0, 0, math.radians(5)), bevel=0.002)
    # the laptop, open and turned toward the chair
    lp = [_rbox('lapbase', (0.34, 0.23, 0.014), (0.46, 1.66, DZ + 0.007), metal, bevel=0.005),
          _rbox('laplid', (0.34, 0.01, 0.22), (0.46, 1.775 + 0.02, DZ + 0.12), metal, rot=(math.radians(-14), 0, 0), bevel=0.004)]
    lscr = _rbox('lapscreen', (0.31, 0.004, 0.19), (0.46, 1.768 + 0.02, DZ + 0.12), '#3d8fff', rot=(math.radians(-14), 0, 0), bevel=0)
    _glow(lscr, '#3d8fff', 0.5); lp.append(lscr)
    _turn(join(lp, 'laptop'), math.radians(11), (0.46, 1.66, DZ))
    # papers, two overlapping stacks, notebooks, a pen
    for k, (px, py, a) in enumerate(((0.62, 1.5, 7), (0.72, 1.46, -12), (0.66, 1.52, 2))):
        _rbox('paper', (0.21, 0.297, 0.004), (px, py, DZ + 0.003 + k * 0.004), paper, rot=(0, 0, math.radians(a)), bevel=0.001, segs=1)
    _rbox('notebook', (0.16, 0.22, 0.016), (1.46, 1.88, DZ + 0.008), rug, rot=(0, 0, math.radians(-9)), bevel=0.004)
    _rbox('notebook', (0.15, 0.21, 0.012), (1.47, 1.87, DZ + 0.022), trim, rot=(0, 0, math.radians(4)), bevel=0.004)
    _rod('pen', (0.6, 1.42, DZ + 0.012), (0.74, 1.47, DZ + 0.012), 0.005, '#cc8454', 8)
    # the mug, and Steam (an empty just over it)
    MUG = (1.5, 1.52)
    _rcyl('mug', 0.042, 0.095, (MUG[0], MUG[1], DZ + 0.0475), '#cc8454', verts=20, bevel=0.003)
    _rcyl('coffee', 0.036, 0.004, (MUG[0], MUG[1], DZ + 0.088), '#2a1810', verts=20, bevel=0)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.028, minor_radius=0.007, major_segments=14, minor_segments=6,
                                     location=(MUG[0] + 0.045, MUG[1], DZ + 0.05), rotation=(math.pi / 2, 0, 0))
    finish(bpy.context.active_object, '#cc8454', 'mughandle', smooth=1.2)
    steam = bpy.data.objects.new('Steam', None); bpy.context.collection.objects.link(steam)
    steam.location = (MUG[0], MUG[1], DZ + 0.12)
    # headphones lying by the monitor, a small plant on the left corner
    hp = [_rcyl('cup', 0.045, 0.03, (1.62, 1.95, DZ + 0.015), black, verts=16, bevel=0.006),
          _rcyl('cup', 0.045, 0.03, (1.8, 1.92, DZ + 0.015), black, verts=16, bevel=0.006)]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.09, minor_radius=0.008, major_segments=20, minor_segments=6,
                                     location=(1.71, 1.935, DZ + 0.01), rotation=(0, 0, 0))
    hp.append(finish(bpy.context.active_object, black2, 'band', smooth=1.2))
    hp[-1].scale = (1, 0.45, 1)
    _turn(join(hp, 'headphones'), math.radians(-10), (1.71, 1.935, DZ))
    _rcyl('pot', 0.055, 0.09, (0.28, 1.98, DZ + 0.045), '#5c4040', verts=16, r2=0.045)
    _plant((0.28, 1.98, DZ + 0.09), rnd, 9, 0.12, 0.09, [green, green2, leafd], up=(0.1, 0.9))
    # the lamp: base on the desk, two arm rods, a shade aimed at the desk, a glowing bulb inside
    LB = Vector((1.78, 1.98, DZ))
    elbow, head = Vector((1.8, 2.0, 1.27)), Vector((1.56, 1.72, 1.24))
    lm = [_rcyl('lampbase', 0.075, 0.02, (LB.x, LB.y, DZ + 0.01), black, verts=20),
          _rod('lamparm', LB + Vector((0, 0, 0.02)), elbow, 0.01, black),
          _rod('lamparm', elbow, head, 0.01, black),
          _ball('joint', 0.018, elbow, black)]
    d = Vector((-0.25, -0.35, -1)).normalized()
    shade_c = head + d * 0.05
    bpy.ops.mesh.primitive_cone_add(radius1=0.1, radius2=0.035, depth=0.13, vertices=24, location=shade_c,
                                    rotation=(-d).to_track_quat('Z', 'Y').to_euler(), end_fill_type='NOTHING')
    shade = bpy.context.active_object
    md = shade.modifiers.new('solid', 'SOLIDIFY'); md.thickness = 0.006
    bpy.context.view_layer.objects.active = shade; bpy.ops.object.modifier_apply(modifier=md.name)
    lm.append(finish(shade, black, 'lampshade', smooth=1.2))
    bulb = _ball('bulb', 0.03, head + d * 0.07, '#ff6700')
    _glow(bulb, '#ffb070', 30); lm.append(bulb)
    _turn(join(lm, 'Lamp'), 0, (LB.x, LB.y, DZ))
    # cables: monitor and lamp down the back to a power strip on the floor
    _rbox('strip', (0.3, 0.06, 0.04), (1.0, 1.98, 0.02), black2, bevel=0.008)
    _tube('cable', [(MX + 0.05, MY + 0.06, 1.0), (MX + 0.08, 2.05, 0.7), (MX + 0.1, 2.06, 0.25), (1.05, 2.0, 0.03)], 0.007, black)
    _tube('cable', [(LB.x, LB.y + 0.05, DZ + 0.01), (1.75, 2.07, 0.6), (1.4, 2.06, 0.06), (1.12, 1.99, 0.03)], 0.006, black)
    _tube('cable', [(0.62, 1.8, DZ + 0.007), (0.7, 2.06, DZ - 0.02), (0.72, 2.07, 0.35), (0.88, 1.98, 0.03)], 0.005, '#d8d0c4')
    _tube('cable', [(0.9, 1.98, 0.02), (0.4, 1.9, 0.008), (-0.4, 1.75, 0.008), (-1.0, 1.98, 0.008), (-1.3, 2.06, 0.02)], 0.006, black)
    # bin under the desk with paper balls
    _rcyl('bin', 0.13, 0.3, (0.5, 1.85, 0.15), black2, verts=24, r2=0.15)
    for k in range(3):
        _ball('ball', 0.04, (0.47 + k * 0.03, 1.84 + (k % 2) * 0.04, 0.31 + k * 0.01), paper, (1, 0.9, 0.85), segs=10, rings=6)

    # ---- the chair, rotated off the desk, with a jacket over the back (Chair spins about its post)
    CX, CY = 1.02, 1.0
    ch = [_rcyl('post', 0.028, 0.38, (CX, CY, 0.26), metal, verts=12)]
    for k in range(5):
        a = k / 5 * math.tau + 0.3
        tip = (CX + math.cos(a) * 0.3, CY + math.sin(a) * 0.3, 0.07)
        ch.append(_rod('spoke', (CX, CY, 0.09), tip, 0.022, black, 8))
        ch.append(_ball('caster', 0.03, (tip[0], tip[1], 0.03), black, segs=10, rings=6))
    ch += [_rbox('seat', (0.5, 0.48, 0.08), (CX, CY + 0.02, 0.49), black2, bevel=0.03, segs=3),
           _rbox('seatpad', (0.46, 0.44, 0.03), (CX, CY + 0.02, 0.54), '#3a2c34', bevel=0.014, segs=2),
           _rod('backpost', (CX, CY - 0.2, 0.47), (CX, CY - 0.27, 0.72), 0.02, metal),
           _rbox('back', (0.46, 0.07, 0.5), (CX, CY - 0.27, 0.98), black2, rot=(math.radians(-8), 0, 0), bevel=0.03, segs=3)]
    for s in (-1, 1):
        ch.append(_rod('armpost', (CX + s * 0.25, CY + 0.02, 0.47), (CX + s * 0.26, CY + 0.02, 0.68), 0.015, black))
        ch.append(_rbox('armrest', (0.06, 0.3, 0.03), (CX + s * 0.26, CY + 0.04, 0.69), black, bevel=0.012))
    jk = '#7a3f2c'
    ch += [_rbox('jacket', (0.48, 0.05, 0.42), (CX + 0.02, CY - 0.33, 0.95), jk, rot=(math.radians(-6), 0, math.radians(3)), bevel=0.02, segs=2),
           _rbox('jackettop', (0.48, 0.14, 0.05), (CX + 0.02, CY - 0.28, 1.235), jk, rot=(0, 0, math.radians(3)), bevel=0.02, segs=2),
           _rbox('collar', (0.3, 0.08, 0.04), (CX + 0.02, CY - 0.22, 1.25), '#5e2f22', bevel=0.015)]
    for s in (-1, 1):
        ch.append(_rod('sleeve', (CX + s * 0.22, CY - 0.33, 1.16), (CX + s * 0.27, CY - 0.38, 0.62), 0.045, jk, 10))
    _turn(join(ch, 'Chair'), math.radians(-15), (CX, CY, 0))

    # ---- back wall, left of the desk: corkboard (Board + BoardFace 1.5 x 1.0), a chest, a poster and a clock
    BX, BZ = -1.1, 1.58
    board = [_rbox('frame-t', (1.62, 0.05, 0.06), (BX, Y1 - 0.025, BZ + 0.53), wood, bevel=0.01),
             _rbox('frame-b', (1.62, 0.05, 0.06), (BX, Y1 - 0.025, BZ - 0.53), wood, bevel=0.01),
             _rbox('frame-l', (0.06, 0.05, 1.06), (BX - 0.78, Y1 - 0.025, BZ), wood, bevel=0.01),
             _rbox('frame-r', (0.06, 0.05, 1.06), (BX + 0.78, Y1 - 0.025, BZ), wood, bevel=0.01),
             _rbox('cork', (1.5, 0.03, 1.0), (BX, Y1 - 0.015, BZ), '#a07a52', bevel=0.004)]
    join(board, 'Board')
    plane('BoardFace', 1.5, 1.0, (BX, Y1 - 0.031, BZ), (math.pi / 2, 0, 0), '#a07a52')
    _rbox('chest', (1.3, 0.38, 0.5), (BX, Y1 - 0.2, 0.25), wood2, bevel=0.02)
    for x in (BX - 0.32, BX + 0.32):
        _rbox('chestfront', (0.6, 0.012, 0.4), (x, Y1 - 0.395, 0.26), wood, bevel=0.005)
        _rbox('knob', (0.08, 0.02, 0.02), (x, Y1 - 0.405, 0.4), metal, bevel=0.004)
    for k, (c, t) in enumerate(((rug, 0.04), (trim, 0.03), ('#a08670', 0.035))):     # books lying on the chest
        _rbox('book', (0.24, 0.17, t), (BX + 0.25, Y1 - 0.2, 0.5 + 0.02 + k * 0.04), c, rot=(0, 0, math.radians(rnd.uniform(-12, 12))), bevel=0.004)
    _rbox('radio', (0.3, 0.14, 0.17), (BX - 0.35, Y1 - 0.15, 0.585), '#4a3a32', rot=(0, 0, math.radians(4)), bevel=0.015)
    _rcyl('dial', 0.035, 0.012, (BX - 0.42, Y1 - 0.225, 0.6), '#cc8454', rot=(math.pi / 2, 0, 0), verts=16)
    _rbox('grille', (0.12, 0.006, 0.1), (BX - 0.27, Y1 - 0.222, 0.59), black, bevel=0.002)
    _rcyl('pot', 0.06, 0.1, (BX + 0.0, Y1 - 0.18, 0.55), '#5c4040', verts=16, r2=0.05)
    _plant((BX, Y1 - 0.18, 0.6), rnd, 7, 0.1, 0.08, [green2, green, leafd], up=(0.05, 0.6))
    # skateboard leaning on the wall between chest and desk
    sk = [_rbox('deck', (0.2, 0.012, 0.78), (-0.22, Y1 - 0.09, 0.42), wood),
          _rbox('grip', (0.19, 0.004, 0.76), (-0.22, Y1 - 0.098, 0.42), black, bevel=0.002)]
    for zz in (0.15, 0.69):
        for s in (-1, 1):
            sk.append(_rcyl('wheel', 0.026, 0.03, (-0.22 + s * 0.07, Y1 - 0.05, zz), '#e8dfd0', rot=(0, math.pi / 2, 0), verts=12))
    _turn(join(sk, 'skate'), 0, (-0.22, Y1 - 0.09, 0), rx=math.radians(-12), ry=math.radians(4))
    # poster (a sunset print) and a clock
    PX = -0.12
    _rbox('poster', (0.38, 0.02, 0.52), (PX, Y1 - 0.01, 1.55), trim, bevel=0.005)
    _rbox('print', (0.32, 0.004, 0.46), (PX, Y1 - 0.022, 1.55), '#4a2c30', bevel=0)
    _rcyl('sun', 0.07, 0.004, (PX, Y1 - 0.026, 1.6), '#cc8454', rot=(math.pi / 2, 0, 0), verts=24, bevel=0)
    _rbox('hill', (0.32, 0.004, 0.12), (PX, Y1 - 0.028, 1.38), '#6c3c3c', bevel=0)
    _rcyl('clock', 0.13, 0.04, (PX, Y1 - 0.02, 2.2), trim, rot=(math.pi / 2, 0, 0), verts=28)
    _rcyl('clockface', 0.11, 0.004, (PX, Y1 - 0.042, 2.2), paper, rot=(math.pi / 2, 0, 0), verts=28, bevel=0)
    _rbox('hand', (0.012, 0.004, 0.08), (PX + 0.01, Y1 - 0.046, 2.23), black, rot=(0, math.radians(-25), 0), bevel=0)
    _rbox('hand', (0.06, 0.004, 0.01), (PX - 0.025, Y1 - 0.046, 2.19), black, rot=(0, math.radians(20), 0), bevel=0)

    # ---- the neon above the desk: a flight path ending in a paper plane (the third light pool)
    NY = Y1 - 0.035
    neon = '#ff115e'
    t1 = _tube('neon', [(1.18, NY, 1.86), (1.38, NY, 2.04), (1.58, NY, 1.94), (1.78, NY, 2.1), (1.96, NY, 2.18)], 0.011, neon)
    t2 = _tube('neon', [(2.0, NY, 2.15), (2.26, NY, 2.3), (2.06, NY, 2.33), (2.0, NY, 2.15)], 0.011, neon, sharp=True)
    t3 = _tube('neon', [(2.06, NY, 2.33), (2.08, NY, 2.22), (2.26, NY, 2.3)], 0.009, neon, sharp=True)
    for o in (t1, t2, t3):
        _glow(o, neon, 8)
    for x, z in ((1.25, 1.9), (1.7, 2.05), (2.1, 2.25)):
        _rcyl('standoff', 0.008, 0.03, (x, Y1 - 0.015, z), metal, rot=(math.pi / 2, 0, 0), verts=8, bevel=0)

    # ---- the tall plant right of the desk
    _rcyl('bigpot', 0.17, 0.36, (2.12, 1.82, 0.18), '#3d3236', verts=24, r2=0.14, bevel=0.01)
    _rcyl('soil', 0.155, 0.01, (2.12, 1.82, 0.355), '#2a1810', verts=24, bevel=0)
    _plant((2.12, 1.82, 0.36), rnd, 16, 1.05, 0.3, [green, green2, leafd, green], up=(0.08, 0.55))

    # ---- the shelf on the left wall, near the back: 30+ things of mixed height (Shelf, the papers)
    sd, sy0, sy1 = 0.34, 0.6, 1.98
    sx = X0 + sd / 2
    levels = (0.03, 0.5, 0.97, 1.44, 1.93)
    sh = [_rbox('side', (sd, 0.03, 1.96), (sx, sy0 + 0.015, 0.98), wood, bevel=0.008),
          _rbox('side', (sd, 0.03, 1.96), (sx, sy1 - 0.015, 0.98), wood, bevel=0.008),
          _rbox('shelfback', (0.015, sy1 - sy0, 1.96), (X0 + 0.0075, (sy0 + sy1) / 2, 0.98), '#4a3530', bevel=0.002)]
    for z in levels:
        sh.append(_rbox('shelfboard', (sd, sy1 - sy0 - 0.06, 0.03), (sx, (sy0 + sy1) / 2, z), wood, bevel=0.006))
    bcols = ['#5c3a3a', '#7a5a44', '#3d3236', '#a08670', '#2a2226', '#6b5848', '#8c6e52', '#4a3e44', '#cc8454', '#e0d4c0', '#6c3c3c']
    bx = X0 + 0.015

    def book(y, z, t, h, d, c, lean=0.0):
        sh.append(_rbox('book', (d, t, h), (bx + d / 2, y - math.sin(lean) * h / 2, z + math.cos(lean) * h / 2), c, rot=(lean, 0, 0), bevel=0.004, segs=1))

    def books(y, z, n, hmax):
        for _ in range(n):
            t = rnd.uniform(0.022, 0.055); h = rnd.uniform(0.62, 1.0) * hmax; d = rnd.uniform(0.17, 0.26)
            book(y + t / 2, z, t, h, d, rnd.choice(bcols)); y += t + 0.002
        return y

    def lying(y, z, n, c0=0):
        for k in range(n):
            t = rnd.uniform(0.025, 0.045)
            sh.append(_rbox('book', (rnd.uniform(0.2, 0.25), rnd.uniform(0.17, 0.24), t), (bx + 0.14, y, z + t / 2), bcols[(c0 + k * 3) % len(bcols)], rot=(0, 0, math.radians(rnd.uniform(-8, 8))), bevel=0.004, segs=1))
            z += t
        return z

    top = [z + 0.015 for z in levels]
    # level 0: storage boxes, binders, a lying stack
    y = sy0 + 0.05
    for c in ('#3d3236', '#5c4a40'):
        sh.append(_rbox('storebox', (0.3, 0.3, 0.26), (bx + 0.16, y + 0.15, top[0] + 0.13), c, rot=(0, 0, math.radians(rnd.uniform(-3, 3))), bevel=0.01))
        sh.append(_rbox('label', (0.004, 0.1, 0.05), (bx + 0.312, y + 0.15, top[0] + 0.17), paper, bevel=0))
        y += 0.32
    for c in (trim, '#6c3c3c', trim, '#4a3e44'):
        book(y + 0.035, top[0], 0.065, 0.32, 0.27, c); y += 0.068
    lying(y + 0.17, top[0], 3)
    # level 1: books, one leaning, a paper stack, a pen jar, a trophy
    y = books(sy0 + 0.04, top[1], 10, 0.38)
    book(y + 0.06, top[1], 0.035, 0.3, 0.22, '#8c6e52', lean=0.32); y += 0.13
    for k in range(5):
        sh.append(_rbox('paper', (0.24, 0.3, 0.008), (bx + 0.15, y + 0.16, top[1] + 0.004 + k * 0.008), paper, rot=(0, 0, math.radians(rnd.uniform(-6, 6))), bevel=0.001, segs=1))
    sh.append(_rcyl('jar', 0.04, 0.11, (bx + 0.24, y + 0.16, top[1] + 0.095), '#4a3e44', verts=14))
    for k in range(4):
        sh.append(_rod('pencil', (bx + 0.24, y + 0.16, top[1] + 0.06), (bx + 0.24 + rnd.uniform(-0.04, 0.04), y + 0.16 + rnd.uniform(-0.04, 0.04), top[1] + 0.21), 0.004, rnd.choice(['#cc8454', '#e0d4c0', '#2a2226']), 6))
    y += 0.34
    sh += [_rcyl('trophybase', 0.05, 0.05, (bx + 0.15, y + 0.06, top[1] + 0.025), trim, verts=16),
           _rcyl('trophystem', 0.012, 0.08, (bx + 0.15, y + 0.06, top[1] + 0.09), '#cc8454', verts=10),
           _rcyl('trophycup', 0.06, 0.09, (bx + 0.15, y + 0.06, top[1] + 0.175), '#cc8454', verts=18, r2=0.03)]
    # level 2: a lying stack with the model jet on a stand, books, a succulent
    z = lying(sy0 + 0.17, top[2], 3, 2)
    jy, jz = sy0 + 0.17, z + 0.07
    sh += [_rcyl('jetstand', 0.03, 0.006, (bx + 0.15, jy, z + 0.003), black, verts=14),
           _rod('jetpost', (bx + 0.15, jy, z), (bx + 0.15, jy, jz), 0.004, black, 6)]
    jet = [_rod('fuselage', (bx + 0.15, jy - 0.14, jz), (bx + 0.15, jy + 0.12, jz), 0.018, '#8a9098', 12),
           _rcyl('nose', 0.018, 0.06, (bx + 0.15, jy - 0.17, jz), '#8a9098', rot=(math.pi / 2, 0, 0), verts=12, r2=0.002),
           _pslab('wing', [(bx + 0.15, jy - 0.04, jz), (bx + 0.15 + 0.12, jy + 0.06, jz), (bx + 0.15 + 0.12, jy + 0.08, jz), (bx + 0.15, jy + 0.07, jz)], 0.005, '#8a9098'),
           _pslab('wing', [(bx + 0.15, jy - 0.04, jz), (bx + 0.15, jy + 0.07, jz), (bx + 0.15 - 0.12, jy + 0.08, jz), (bx + 0.15 - 0.12, jy + 0.06, jz)], 0.005, '#8a9098'),
           _pslab('fin', [(bx + 0.15, jy + 0.06, jz), (bx + 0.15, jy + 0.12, jz), (bx + 0.15, jy + 0.13, jz + 0.07)], 0.005, '#cc8454'),
           _ball('canopy', 0.014, (bx + 0.15, jy - 0.08, jz + 0.014), '#241b20', (1, 2.2, 0.8))]
    jj = join(jet, 'modeljet'); _turn(jj, math.radians(-25), (bx + 0.15, jy, jz), rx=math.radians(6))
    sh.append(jj)
    y = books(sy0 + 0.36, top[2], 8, 0.4)
    book(y + 0.05, top[2], 0.03, 0.27, 0.2, '#a08670', lean=0.25); y += 0.12
    sh.append(_rcyl('pot', 0.045, 0.07, (bx + 0.16, y + 0.07, top[2] + 0.035), paper, verts=14, r2=0.04))
    succ = _plant((bx + 0.16, y + 0.07, top[2] + 0.07), rnd, 10, 0.06, 0.06, [green, green2], up=(0.2, 1.1))
    sh += succ
    # level 3: a speaker, books, a leaning pair, a camera, a small box
    sh += [_rbox('speaker', (0.2, 0.16, 0.26), (bx + 0.12, sy0 + 0.12, top[3] + 0.13), black, bevel=0.012),
           _rcyl('cone', 0.05, 0.006, (bx + 0.222, sy0 + 0.12, top[3] + 0.09), black2, rot=(0, math.pi / 2, 0), verts=16),
           _rcyl('tweeter', 0.022, 0.006, (bx + 0.222, sy0 + 0.12, top[3] + 0.2), black2, rot=(0, math.pi / 2, 0), verts=12)]
    y = books(sy0 + 0.23, top[3], 7, 0.4)
    book(y + 0.05, top[3], 0.04, 0.33, 0.24, '#5c3a3a', lean=0.2)
    book(y + 0.1, top[3], 0.03, 0.3, 0.22, '#3d3236', lean=0.24); y += 0.2
    sh += [_rbox('camera', (0.12, 0.14, 0.09), (bx + 0.13, y + 0.08, top[3] + 0.045), black2, rot=(0, 0, math.radians(15)), bevel=0.01),
           _rcyl('lens', 0.035, 0.06, (bx + 0.2, y + 0.06, top[3] + 0.045), black, rot=(0, math.pi / 2, math.radians(15)), verts=16)]
    y += 0.22
    sh.append(_rbox('giftbox', (0.14, 0.14, 0.14), (bx + 0.12, y + 0.08, top[3] + 0.07), '#6c3c3c', rot=(0, 0, math.radians(10)), bevel=0.006))
    y = books(y + 0.18, top[3], 4, 0.36)
    # on top: boxes, a rolled poster, a trailing plant
    sh.append(_rbox('topbox', (0.3, 0.36, 0.2), (bx + 0.16, sy0 + 0.25, top[4] + 0.1), '#5c4a40', rot=(0, 0, math.radians(-4)), bevel=0.01))
    sh.append(_rbox('topbox', (0.24, 0.28, 0.14), (bx + 0.15, sy0 + 0.27, top[4] + 0.27), '#3d3236', rot=(0, 0, math.radians(7)), bevel=0.01))
    sh.append(_rod('roll', (bx + 0.12, sy0 + 0.55, top[4] + 0.04), (bx + 0.16, sy0 + 1.05, top[4] + 0.04), 0.035, paper, 12))
    sh.append(_rcyl('pot', 0.07, 0.11, (bx + 0.16, sy1 - 0.15, top[4] + 0.055), '#5c4040', verts=16, r2=0.06))
    for k in range(9):                                              # leaves trailing down over the front
        a = rnd.uniform(-1.2, 1.2)
        tip = (bx + 0.3 + rnd.uniform(0, 0.08), sy1 - 0.15 + a * 0.12, top[4] + 0.05 - rnd.uniform(0.0, 0.35))
        sh.append(_rod('vine', (bx + 0.16, sy1 - 0.15, top[4] + 0.1), tip, 0.004, '#2e5a2a', 6))
        sh.append(_leaf(tip, 0.07, 0.045, math.radians(-90) + a * 0.4, rnd.uniform(-1.0, -0.4), rnd.choice([green, green2])))
    join(sh, 'Shelf')

    # ---- under the window: a side table with the phone; the curtains frame it
    TX, TY = X0 + 0.32, -1.38
    _rbox('tabletop', (0.48, 0.48, 0.035), (TX, TY, 0.6), wood, bevel=0.01)
    for dx, dy in ((-0.2, -0.2), (0.2, -0.2), (-0.2, 0.2), (0.2, 0.2)):
        _rod('tableleg', (TX + dx * 0.9, TY + dy * 0.9, 0.585), (TX + dx, TY + dy, 0.0), 0.016, black, 8)
    _rbox('undershelf', (0.4, 0.4, 0.02), (TX, TY, 0.2), wood2, bevel=0.006)
    for k in range(3):
        _rbox('book', (0.22, 0.16, 0.035), (TX, TY, 0.21 + 0.0175 + k * 0.036), bcols[k * 4 % len(bcols)], rot=(0, 0, math.radians(rnd.uniform(-15, 15))), bevel=0.004)
    red = '#a8443a'
    PZ = 0.6175
    ph = [_rbox('body', (0.2, 0.24, 0.09), (TX, TY, PZ + 0.045), red, bevel=0.03, segs=3),
          _rbox('cradle', (0.07, 0.2, 0.04), (TX, TY, PZ + 0.105), red, bevel=0.012),
          _rcyl('dial', 0.07, 0.012, (TX + 0.0, TY - 0.07, PZ + 0.085), paper, rot=(0.4, 0, 0), verts=24),
          _rcyl('dialhub', 0.022, 0.016, (TX, TY - 0.072, PZ + 0.09), red, rot=(0.4, 0, 0), verts=12),
          _rod('grip', (TX, TY - 0.1, PZ + 0.16), (TX, TY + 0.1, PZ + 0.16), 0.02, red, 12),
          _ball('ear', 0.038, (TX, TY - 0.11, PZ + 0.145), red, (1, 1, 0.7)),
          _ball('mouth', 0.038, (TX, TY + 0.11, PZ + 0.145), red, (1, 1, 0.7))]
    _turn(join(ph, 'Phone'), math.radians(12), (TX, TY, PZ))
    _tube('cord', [(TX + 0.0, TY + 0.12, PZ + 0.13), (TX + 0.12, TY + 0.2, PZ + 0.02), (TX + 0.16, TY + 0.05, PZ + 0.005), (TX + 0.1, TY - 0.06, PZ + 0.03)], 0.005, red)
    # a framed photo on the left wall by the table
    _rbox('frame', (0.02, 0.32, 0.42), (X0 + 0.01, -1.72, 1.55), trim, bevel=0.005)
    _rbox('photo', (0.004, 0.26, 0.36), (X0 + 0.022, -1.72, 1.55), '#5a4a48', bevel=0)
    _rbox('photo2', (0.004, 0.26, 0.14), (X0 + 0.024, -1.72, 1.44), '#84543c', bevel=0)

    # ---- floor clutter: a backpack by the desk, shoes, a floor pile of books, two boxes in the front corner
    bp = [_rbox('backpack', (0.3, 0.18, 0.4), (-0.02, 1.62, 0.2), '#3d3236', bevel=0.07, segs=3),
          _rbox('pocket', (0.22, 0.06, 0.18), (-0.02, 1.52, 0.13), '#4a3e44', bevel=0.04, segs=2),
          _rod('strap', (-0.1, 1.72, 0.36), (-0.12, 1.75, 0.08), 0.015, trim, 8),
          _rod('strap', (0.06, 1.72, 0.36), (0.08, 1.75, 0.08), 0.015, trim, 8)]
    _turn(join(bp, 'backpack'), math.radians(18), (-0.02, 1.62, 0), rx=math.radians(-8))
    for k, (x, yy, a) in enumerate(((-1.55, -1.75, 20), (-1.38, -1.62, -8))):
        s = [_rbox('shoe', (0.11, 0.27, 0.07), (x, yy, 0.05), '#6b5848', bevel=0.03, segs=2),
             _rbox('sole', (0.115, 0.28, 0.025), (x, yy, 0.0125), '#2a2226', bevel=0.008)]
        _turn(join(s, 'shoe'), math.radians(a), (x, yy, 0))
    z = 0
    for k in range(5):
        t = rnd.uniform(0.03, 0.05)
        _rbox('book', (rnd.uniform(0.18, 0.24), rnd.uniform(0.24, 0.3), t), (-1.75, 0.3, z + t / 2), bcols[(k * 5) % len(bcols)], rot=(0, 0, math.radians(rnd.uniform(-20, 20))), bevel=0.004, segs=1)
        z += t
    _rbox('box', (0.46, 0.4, 0.34), (-2.08, -1.88, 0.17), '#7a5a40', rot=(0, 0, math.radians(-5)), bevel=0.01)
    _rbox('box', (0.36, 0.32, 0.26), (-2.06, -1.86, 0.47), '#8c6a4a', rot=(0, 0, math.radians(9)), bevel=0.01)
    _rbox('tape', (0.36, 0.05, 0.004), (-2.06, -1.86, 0.602), '#a08670', rot=(0, 0, math.radians(9)), bevel=0)

    # ---- lights: the window sun (blocked overhead by a ceiling that is not exported), a cool sky fill, the practicals
    _rbox('__ceil', (X1 - X0 + 0.6, Y1 - Y0 + 0.6, 0.05), ((X0 + X1) / 2 - 0.1, (Y0 + Y1) / 2 + 0.1, H + 0.06), wall, bevel=0)
    w = bpy.context.scene.world; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = lin('#2b3550'); bg.inputs[1].default_value = 20
    _light('SUN', '__sun', (0, 0, 5), '#ffd9a0', 7.0, aim=(0.8, -0.25, -0.55), angle=math.radians(6))
    _light('AREA', '__monitor', (MX, MY - 0.04, MZ), '#0082ff', 28, aim=(0, -1, -0.15), shape='RECTANGLE', size=0.8, size_y=0.45)
    _light('AREA', '__bias', (MX, MY + 0.07, MZ + 0.05), '#0082ff', 10, aim=(0, 1, 0.1), shape='RECTANGLE', size=0.5, size_y=0.3)
    _light('SPOT', '__lamp', head + d * 0.118, '#ff6700', 55, aim=d, spot_size=math.radians(120), spot_blend=0.6, shadow_soft_size=0.03)
    _light('POINT', '__lampfill', head + d * 0.14, '#ff6700', 6, shadow_soft_size=0.05)
    _light('POINT', '__neon', (1.72, Y1 - 0.2, 2.08), neon, 30, shadow_soft_size=0.25)

    # ---- bake: densify so light pools and shadows have points to land on, then Cycles, grade, merge, export
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or o.name in ('Screen', 'BoardFace') or o.name.startswith('__'):
            continue
        m = max(o.dimensions)
        if m > 0.3: densify(o, 0.1 if m > 1.0 else 0.07)
    meshes = _bake_light(int(os.environ.get('ROOM_SAMPLES', '256')))
    _grade(meshes, ROOM_EXPOSURE)
    # one white material for everything (the colour is all in COLOR_0); the static props become one mesh, "Room"
    base = bpy.data.materials.new('room'); base.use_nodes = True
    b = base.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Roughness'].default_value = 1.0
    for o in meshes:
        o.data.materials.clear(); o.data.materials.append(base)
    static = [o for o in meshes if o.name not in ROOM_NAMED]
    r = join(static, 'Room')
    bpy.context.scene.cursor.location = (0, 0, 0)
    r.select_set(True); bpy.context.view_layer.objects.active = r
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); r.select_set(False)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and 'Col' in o.data.color_attributes:
            o.data.color_attributes.active_color = o.data.color_attributes['Col']
    for o in list(bpy.context.scene.objects):
        if o.type == 'LIGHT':
            bpy.data.objects.remove(o, do_unlink=True)
    # glTF coordinates (x, y up, z toward the camera) of what Room.js uses, relative to the room's origin
    for n in ROOM_NAMED + ('Steam',):
        o = bpy.data.objects.get(n)
        if not o:
            continue
        if o.type == 'MESH':
            pts = [o.matrix_world @ Vector(c) for c in o.bound_box]
            lo = [min(p.x for p in pts), min(p.z for p in pts), min(-p.y for p in pts)]
            hi = [max(p.x for p in pts), max(p.z for p in pts), max(-p.y for p in pts)]
            print('ROOMBOX %-9s node (%.3f, %.3f, %.3f)  min (%.3f, %.3f, %.3f)  max (%.3f, %.3f, %.3f)  verts %d' % (
                n, o.location.x, o.location.z, -o.location.y, *lo, *hi, len(o.data.vertices)))
        else:
            print('ROOMBOX %-9s node (%.3f, %.3f, %.3f)' % (n, o.location.x, o.location.z, -o.location.y))
    print('ROOMVERTS', sum(len(o.data.vertices) for o in bpy.context.scene.objects if o.type == 'MESH'))
    _export_room()


# ------------------------------------------------------------------------------------------------ cabin (Room.js door)
def cabin():
    """The small house by the start disc that the room is inside. Door on the -Y side (glTF +Z), named Door."""
    reset()
    log, roof, trim, stone = '#b07a4f', '#7d4b3a', '#f4f0e6', '#a9a39a'
    box('base', (5.4, 4.4, 0.3), (0, 0, 0.15), stone, 0.04)
    logs = []
    for i in range(9):
        z = 0.42 + i * 0.27
        logs.append(box('log', (5.0, 0.26, 0.26), (0, -2.0, z), log, 0.1, 3))
        logs.append(box('log', (5.0, 0.26, 0.26), (0, 2.0, z), log, 0.1, 3))
        logs.append(box('log', (0.26, 4.26, 0.26), (-2.45, 0, z), log, 0.1, 3))
        logs.append(box('log', (0.26, 4.26, 0.26), (2.45, 0, z), log, 0.1, 3))
    join(logs, 'walls')
    # gables and the roof
    for y in (-2.0, 2.0):
        slab('gable', [(-2.55, y, 2.72), (2.55, y, 2.72), (0, y, 4.1)], 0.24, log)
    for s in (-1, 1):
        r = box('roof', (3.3, 5.2, 0.16), (s * 1.3, 0, 3.5), roof, 0.03)
        r.rotation_euler.y = s * math.atan2(1.38, 2.55)
    box('ridge', (0.24, 5.3, 0.22), (0, 0, 4.17), roof, 0.04)
    box('chimney', (0.6, 0.6, 1.6), (1.4, 1.0, 3.8), stone, 0.04)
    # door (Room.js walks you in through it) and windows
    box('doorframe', (1.2, 0.16, 2.2), (0, -2.08, 1.4), trim, 0.02)
    box('Door', (1.0, 0.12, 2.05), (0, -2.12, 1.33), '#3d5a73', 0.02)
    sphere('knob', 0.05, (0.36, -2.2, 1.3), '#f2c94c')
    box('step', (1.6, 0.7, 0.18), (0, -2.55, 0.09), stone, 0.03)
    for x in (-1.6, 1.6):
        box('winframe', (0.9, 0.16, 0.8), (x, -2.08, 1.6), trim, 0.02)
        box('Window', (0.74, 0.18, 0.64), (x, -2.08, 1.6), '#ffd98a', 0.01)
    box('sidewin', (0.16, 0.9, 0.8), (-2.53, 0.4, 1.6), trim, 0.02)
    box('Window', (0.18, 0.74, 0.64), (-2.53, 0.4, 1.6), '#ffd98a', 0.01)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True); o.select_set(False)
            densify(o, 0.5)
    ground()
    bake_ao(1.0, 0.45)
    export('cabin')


# ------------------------------------------------------------------------------------------------ doorway (Room.js doors)
def doorway():
    """A free-standing door in a frame on a stone step, ajar. Room.js tints the node named Panel per site."""
    reset()
    trim, stone = '#f4f0e6', '#a9a39a'
    box('step', (1.9, 0.9, 0.2), (0, 0, 0.1), stone, 0.03)
    box('post', (0.18, 0.22, 2.5), (-0.68, 0, 1.45), trim, 0.03)
    box('post', (0.18, 0.22, 2.5), (0.68, 0, 1.45), trim, 0.03)
    box('lintel', (1.6, 0.26, 0.22), (0, 0, 2.75), trim, 0.03)
    # the panel, hinged on the left post: built with its left edge at the origin, then swung open
    p = box('Panel', (1.14, 0.08, 2.4), (0.57, 0, 0), '#3d5a73', 0.02)
    bpy.context.view_layer.objects.active = p; p.select_set(True)
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False); p.select_set(False)
    p.location = (-0.6, -0.02, 1.42); p.rotation_euler.z = -0.55
    a = -0.55
    sphere('knob', 0.045, (-0.6 + 1.0 * math.cos(a) + 0.07 * math.sin(a), -0.02 + 1.0 * math.sin(a) - 0.07 * math.cos(a), 1.4), '#f2c94c')
    box('dark', (1.16, 0.02, 2.42), (0, 0.06, 1.42), '#1d1c1b', 0)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); o.select_set(False)
            densify(o, 0.3)
    ground()
    bake_ao(0.8, 0.45)
    export('doorway')


def crate():
    """An explosive crate, 1 m, centred on its origin (Explosions.js gives it a 0.5 m cuboid collider): red boards, a
    dark frame on every edge, and a yellow warning plate with a black triangle on two sides."""
    reset()
    red, frame, plate, ink = '#c8412d', '#4a2a1c', '#f2c94c', '#1d1c1b'
    box('boards', (0.94, 0.94, 0.94), (0, 0, 0), red, 0.02)
    for k in range(1, 4):                    # board seams
        for s in (-1, 1):
            box('seam', (0.95, 0.012, 0.012), (0, s * 0.471, -0.47 + k * 0.235), frame, 0)
            box('seam', (0.012, 0.95, 0.012), (s * 0.471, 0, -0.47 + k * 0.235), frame, 0)
    e = 0.5 - 0.06
    for a in (-1, 1):
        for b in (-1, 1):
            box('edge', (1.0, 0.12, 0.12), (0, a * e, b * e), frame, 0.02)
            box('edge', (0.12, 1.0, 0.12), (a * e, 0, b * e), frame, 0.02)
            box('edge', (0.12, 0.12, 1.0), (a * e, b * e, 0), frame, 0.02)
    for s in (-1, 1):
        box('plate', (0.46, 0.02, 0.4), (0, s * 0.485, 0), plate, 0.01)
        slab('mark', [(-0.15, s * 0.5, -0.12), (0.15, s * 0.5, -0.12), (0, s * 0.5, 0.15)], 0.012, ink)
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); o.select_set(False)
            densify(o, 0.25)
    ground(-0.5)
    bake_ao(0.5, 0.5)
    join([o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.name.startswith('__')], 'Crate')
    export('crate')


def _lid_half(o):
    """Keep the upper half of a cylinder (its axis along x), closing the cut so the lid's underside is solid."""
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=(0, 0, 0), plane_no=(0, 0, 1), clear_inner=True)
    edge = [e for e in bm.edges if e.is_boundary]
    bmesh.ops.holes_fill(bm, edges=edge, sides=0)
    bm.to_mesh(o.data); bm.free()


def chest():
    """A small pirate treasure chest, 0.9 x 0.55 m, origin at the centre of its base. Two nodes: Body and Lid; the Lid's
    origin is its hinge (back edge, top of the body), so Treasure.js opens it by turning the node about x. Colours are
    swatches of folio-2025's palette. Body is hollow with a heap of gold inside."""
    reset()
    wood, seam, iron, gold, ink = '#b36d45', '#574e37', '#575a5e', '#e4a90c', '#1e0603'
    W, D, H, R = 0.9, 0.55, 0.36, 0.275
    body, lid = [], []
    body.append(box('floor', (W, D, 0.04), (0, 0, 0.02), seam, 0.01))
    for s in (-1, 1):
        body.append(box('wall', (W, 0.045, H), (0, s * (D / 2 - 0.0225), H / 2), wood, 0.012))
        body.append(box('wall', (0.045, D, H), (s * (W / 2 - 0.0225), 0, H / 2), wood, 0.012))
    for k in (1, 2):                                   # plank seams on the front and the back
        for s in (-1, 1):
            body.append(box('seam', (W - 0.02, 0.012, 0.012), (0, s * (D / 2 + 0.002), k * H / 3), seam, 0))
    for sx in (-1, 1):                                 # iron corners and the two straps across front and back
        for sy in (-1, 1):
            body.append(box('corner', (0.07, 0.07, H + 0.02), (sx * (W / 2 - 0.02), sy * (D / 2 - 0.02), H / 2), iron, 0.012))
        for sy in (-1, 1):
            body.append(box('strap', (0.075, 0.02, H), (sx * 0.27, sy * (D / 2 + 0.004), H / 2), iron, 0.006))
    body.append(box('lockplate', (0.12, 0.022, 0.15), (0, -D / 2 - 0.006, H - 0.04), gold, 0.01))
    body.append(box('keyhole', (0.02, 0.012, 0.05), (0, -D / 2 - 0.018, H - 0.05), ink, 0))
    rnd = [(-0.30, -0.12), (-0.16, 0.10), (-0.02, -0.08), (0.12, 0.12), (0.28, -0.05), (0.2, -0.16), (-0.24, 0.16), (0.02, 0.08), (0.30, 0.14), (-0.08, -0.17)]
    for i, (x, y) in enumerate(rnd):                   # the heap of gold inside, a few coins proud of it
        body.append(sphere('gold', 0.095, (x, y, 0.2 + 0.05 * (i % 3)), gold, (1.3, 1.0, 0.65)))
    # the lid: a barrel top, hinged on the back edge
    cyl_o = cyl('lid', R, W, (0, 0, H), wood, rot=(0, math.pi / 2, 0), verts=32, bevel=0)
    cyl_o.location = (0, 0, 0)
    _lid_half(cyl_o); cyl_o.location = (0, 0, H)
    bpy.context.view_layer.objects.active = cyl_o
    bpy.ops.object.shade_smooth_by_angle(angle=0.6)
    lid.append(cyl_o)
    for sx in (-1, 1):
        b = cyl('band', R + 0.012, 0.075, (sx * 0.27, 0, 0), iron, rot=(0, math.pi / 2, 0), verts=32, bevel=0)
        _lid_half(b); b.location = (sx * 0.27, 0, H)
        lid.append(b)
    lid.append(box('hasp', (0.09, 0.02, 0.17), (0, -R - 0.004, H + 0.0), iron, 0.008))
    lid.append(box('lidlip', (W, 0.02, 0.035), (0, -D / 2 + 0.0, H + 0.0), seam, 0.006))
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); o.select_set(False)
            densify(o, 0.12)
    ground(0)
    b_obj = join(body, 'Body'); l_obj = join(lid, 'Lid')
    bpy.context.scene.cursor.location = (0, D / 2 - 0.01, H)
    bpy.ops.object.select_all(action='DESELECT'); l_obj.select_set(True); bpy.context.view_layer.objects.active = l_obj
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); l_obj.select_set(False)
    bake_ao(0.35, 0.5)
    export('chest')


def token():
    """A pirate doubloon, 0.6 m across, origin at its centre, its face toward glTF +z: gold with a raised rim and a
    skull and crossbones stamped on it (palette swatches: gold, light gold, white, black)."""
    reset()
    gold, rim, bone, ink = '#e4a90c', '#f8a658', '#fff2e8', '#1e0603'
    parts = []
    face = cyl('face', 0.27, 0.05, (0, 0, 0), gold, rot=(math.pi / 2, 0, 0), verts=40, bevel=0.004)
    parts.append(face)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.285, minor_radius=0.034, major_segments=40, minor_segments=10, rotation=(math.pi / 2, 0, 0))
    parts.append(finish(bpy.context.active_object, rim, 'rim', 0, smooth=1.2))
    y = -0.03                                           # the stamped side is Blender -y (glTF +z)
    for sx in (-1, 1):                                  # crossbones: two rods with a knob at each end
        parts.append(_rod('bone', (-sx * 0.15, y, -0.14), (sx * 0.15, y, 0.06), 0.02, bone))
        for ex, ez in ((-sx * 0.15, -0.14), (sx * 0.15, 0.06)):
            for dx in (-0.018, 0.018):
                parts.append(_ball('knob', 0.03, (ex + dx, y, ez), bone))
    parts.append(_ball('skull', 0.115, (0, y - 0.008, 0.07), bone, (1, 0.55, 0.95)))
    parts.append(box('jaw', (0.1, 0.05, 0.06), (0, y - 0.004, -0.01), bone, 0.012))
    for sx in (-1, 1):
        parts.append(_ball('eye', 0.032, (sx * 0.045, y - 0.03, 0.08), ink, (1, 0.5, 1.15)))
    parts.append(box('nose', (0.02, 0.012, 0.035), (0, y - 0.034, 0.035), ink, 0))
    for k in (-1, 0, 1):
        parts.append(box('tooth', (0.012, 0.014, 0.05), (k * 0.032, y - 0.028, -0.012), ink, 0))
    for o in bpy.context.scene.objects:
        if o.type == 'MESH':
            o.select_set(True); bpy.context.view_layer.objects.active = o
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); o.select_set(False)
            densify(o, 0.1)
    join(parts, 'Token')
    bake_ao(0.2, 0.6)
    export('token')


# ------------------------------------------------------------------------------------------------ start hangar (the spawn)
# Built in the game's frame (metres): origin at the centre of the floor, floor top at y=0, +x the open front toward
# the runway, +y up, +z the side toward the camera. _sh_b() maps that to Blender (x, -z, y); the glTF exporter maps
# it back, so the GLB is in the same frame. Every part is tagged with the node it joins (_SH['grp']).
_SH = {'grp': 'Shell'}


def _sh_b(p):
    return (p[0], -p[2], p[1])


def _sh_t(o):
    o['sh'] = _SH['grp']
    return o


def _sh_r(a, b, step):
    n = int(round((b - a) / step))
    return [a + i * step for i in range(n + 1)]


def _sh_box(name, x0, x1, y0, y1, z0, z1, color, bevel=0.0, yaw=0.0, tilt=(0.0, 0.0)):
    """A box from its bounds; yaw turns it about its own vertical axis, tilt = Blender (X, Y) rotations."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=_sh_b(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)))
    o = bpy.context.active_object; o.scale = (abs(x1 - x0), abs(z1 - z0), abs(y1 - y0))
    o.rotation_euler = (tilt[0], tilt[1], yaw)
    return _sh_t(finish(o, color, name, bevel, 1))


def _sh_bc(name, c, s, color, bevel=0.0, yaw=0.0, tilt=(0.0, 0.0)):
    return _sh_box(name, c[0] - s[0] / 2, c[0] + s[0] / 2, c[1] - s[1] / 2, c[1] + s[1] / 2, c[2] - s[2] / 2, c[2] + s[2] / 2,
                   color, bevel, yaw, tilt)


def _sh_cyl(name, r, h, c, color, axis='y', verts=16, r2=None, bevel=0.0, yaw=0.0, fill=True):
    rot = {'y': (0, 0, yaw), 'x': (0, math.pi / 2, yaw), 'z': (math.pi / 2, 0, yaw)}[axis]
    kw = dict(depth=h, vertices=verts, location=_sh_b(c), rotation=rot, end_fill_type='NGON' if fill else 'NOTHING')
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, **kw)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, **kw)
    return _sh_t(finish(bpy.context.active_object, color, name, bevel, 1))


def _sh_beam(name, a, b, w, color):
    A, Bv = Vector(_sh_b(a)), Vector(_sh_b(b)); d = Bv - A
    bpy.ops.mesh.primitive_cube_add(size=1, location=(A + Bv) / 2)
    o = bpy.context.active_object; o.scale = (w, w, d.length)
    o.rotation_euler = d.to_track_quat('Z', 'X').to_euler()
    return _sh_t(finish(o, color, name, 0, smooth=0))


def _sh_rod(name, a, b, r, color, verts=8):
    return _sh_t(_rod(name, _sh_b(a), _sh_b(b), r, color, verts))


def _sh_ball(name, r, c, color, scale=(1, 1, 1)):
    return _sh_t(_ball(name, r, _sh_b(c), color, (scale[0], scale[2], scale[1]), segs=10, rings=6))


def _sh_slab(name, pts, thick, color):
    return _sh_t(_pslab(name, [_sh_b(p) for p in pts], thick, color))


def _sh_face(name, pts, color, up=(0, 1, 0)):
    """One flat polygon (paint on the floor, a map on the wall), its face turned toward up."""
    bm = bmesh.new()
    f = bm.faces.new([bm.verts.new(_sh_b(p)) for p in pts])
    bm.normal_update()
    if f.normal.dot(Vector(_sh_b(up))) < 0:
        f.normal_flip()
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    return _sh_t(finish(o, color, name, 0, smooth=0))


def _sh_mark(name, x0, x1, z0, z1, color, y=0.005):
    return _sh_face(name, [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)], color)


def _sh_flip(o):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(o.data); bm.free()
    return o


def _sh_preview(outdir):
    """Two renders from the game camera's corner: everything, then with Roof, WallNear and OfficeFront hidden."""
    s = bpy.context.scene
    for m in list(bpy.data.materials):
        if not m.use_nodes or 'Principled BSDF' not in m.node_tree.nodes:
            continue
        nt = m.node_tree; b = nt.nodes['Principled BSDF']
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'
        mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'
        mul.inputs[0].default_value = b.inputs['Base Color'].default_value[:3]
        nt.links.new(a.outputs['Color'], mul.inputs[1]); nt.links.new(mul.outputs[0], b.inputs['Base Color'])
        if m.name == 'mffe2a8':
            b.inputs['Emission Color'].default_value = lin('#ffe2a8'); b.inputs['Emission Strength'].default_value = 4.0
    _sh_box('__grass', -120, 120, -0.6, -0.25, -120, 120, '#7cb35a')
    _sh_box('__runway', 13, 120, -0.3, -0.02, -14, 14, '#4f5257')
    cam = bpy.data.objects.new('__cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam)
    cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = math.radians(25)
    loc, at = Vector(_sh_b((22, 26, 22))), Vector(_sh_b((-2, 2, 0)))
    cam.location = loc; cam.rotation_euler = (at - loc).to_track_quat('-Z', 'Y').to_euler(); s.camera = cam
    _light('SUN', '__sun', (0, 0, 40), '#fff1dc', 4.0, aim=_sh_b((-0.45, -1.0, -0.35)), angle=0.05)
    s.world.use_nodes = True
    bg = s.world.node_tree.nodes['Background']; bg.inputs[0].default_value = lin('#cfe3f5'); bg.inputs[1].default_value = 1.1
    s.render.engine = 'CYCLES'; s.cycles.samples = 32
    try:
        s.cycles.use_denoising = True
    except Exception:
        pass
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 1280, 800, 100
    s.view_settings.view_transform = 'Standard'
    s.render.image_settings.file_format = 'PNG'
    for tag, hide in (('full', ()), ('open', ('Roof', 'WallNear', 'OfficeFront'))):
        for o in s.objects:
            top = o
            while top.parent:
                top = top.parent
            o.hide_render = top.name in hide
        s.render.filepath = os.path.join(outdir, 'starthangar_%s.png' % tag)
        bpy.ops.render.render(write_still=True)
        print('preview', s.render.filepath)


def starthangar():
    """The two-storey hangar the player starts in, at the west end of the runway. The game builds the colliders from
    the same numbers and finds these nodes by name: Floor, Shell (walls, doors and floor dressing), WallNear (the
    camera-side wall, faded), Roof (trusses, header, windsock, and Lamp1..Lamp6, the warm insides of the shades),
    Mezzanine (the upper deck and the office's contents), OfficeFront (the office's two camera-side walls, faded),
    OfficeDoor (origin at its hinge (-9.5, 3.6, -4), opens about y), Stairs and Platform (the computer's deck, kept
    clear)."""
    import random
    reset()
    rnd = random.Random(11)
    R = rnd.uniform

    def G(g):
        _SH['grp'] = g
    B_, BC, M, F = _sh_box, _sh_bc, _sh_mark, _sh_face
    galv, ribc, base = '#b8bcc2', '#8f949b', '#6f6a64'
    orange, yellow, black, white = '#ff7b1c', '#f2c230', '#1d1c1b', '#f1ede2'
    steel, steeld, cream, trim = '#5d6470', '#4a505a', '#e9e4d6', '#6b4a32'
    concrete, joint, stain = '#b3afa6', '#97938a', '#8f8a80'
    red, blue, alu, rubber, wood, paper = '#d03a2f', '#2f6fb0', '#c7ccd1', '#232325', '#a5784f', '#f4f1e8'
    warm = '#ffe2a8'

    # ---------------------------------------------------------------- Floor: slab, joints, paint
    G('Floor')
    B_('slab', -11, 13, -0.3, 0, -12, 12, concrete, 0.03)
    for x in (-5.0, 1.0, 7.0, 11.02):
        M('joint', x - 0.015, x + 0.015, -12, 12, joint, 0.003)
    for z in (-6.0, 0.0, 6.0):
        M('joint', -11, 13, z - 0.015, z + 0.015, joint, 0.003)
    for (x, z, r) in ((-4.6, -2.4, 0.75), (-2.3, 8.3, 0.55), (6.3, -6.4, 0.35), (2.6, -0.8, 0.28), (-0.4, 6.4, 0.3)):
        n = 12
        F('stain', [(x + r * R(0.7, 1.2) * math.cos(k / n * math.tau), 0.004, z + r * R(0.6, 1.1) * math.sin(k / n * math.tau)) for k in range(n)], stain)
    M('centreline', -6, 13, -3.075, -2.925, yellow)
    M('stopbar', 5.4, 5.58, -3.9, -2.1, yellow)
    w = 0.12
    M('bay', -5, 1, 5, 5 + w, white); M('bay', -5, 1, 11 - w, 11, white)
    M('bay', -5, -5 + w, 5, 11, white); M('bay', 1 - w, 1, 5, 11, white)
    M('hazard', 10.6, 11.0, -12, 12, black)
    for k in range(30):
        z0 = -12 + 0.8 * k
        F('hazard', [(10.6, 0.008, z0), (11.0, 0.008, z0 + 0.4), (11.0, 0.008, z0 + 0.8), (10.6, 0.008, z0 + 0.4)], yellow)

    # ---------------------------------------------------------------- Shell: back wall, far side wall, far door leaf
    G('Shell')
    B_('backwall', -11.2, -11.0, -0.3, 8, -12.2, 12.2, galv)
    B_('sidewall', -11.0, 11.0, -0.3, 8, -12.2, -12.0, galv)
    B_('base', -11.0, -10.96, 0, 0.6, -12, 12, base)
    B_('base', -11.0, 11.0, 0, 0.6, -12.0, -11.96, base)
    for z in _sh_r(-11.6, 11.6, 0.8):
        B_('rib', -11.0, -10.94, 0.6, 8, z - 0.05, z + 0.05, ribc)
    for x in _sh_r(-10.6, 10.6, 0.8):
        B_('rib', x - 0.05, x + 0.05, 0.6, 8, -12.0, -11.94, ribc)
    for x0 in (-3.5, 0.5, 4.5, 8.0):
        B_('skylight', x0, x0 + 2.2, 6.0, 7.2, -11.95, -11.9, '#dce9ee')
    B_('column', 10.65, 11.05, -0.3, 8, -12.25, -12.0, ribc)
    B_('leaf', 3, 11, 0.05, 7.7, -12.6, -12.22, '#9aa1a8')
    B_('leafedge', 10.75, 11.0, 0.05, 7.7, -12.62, -12.2, yellow)
    B_('track', 2.6, 11.4, 7.72, 7.95, -12.65, -12.2, steeld)
    # conduit and a fuse box on the far wall
    B_('fusebox', 2.0, 2.6, 1.55, 2.25, -11.94, -11.8, '#7d8a8f', 0.01)
    for x in (2.15, 2.45):
        _sh_rod('conduit', (x, 2.25, -11.9), (x, 7.4, -11.9), 0.025, '#9aa0a6', 6)

    # rack under the office (blue uprights, orange beams) with boxes
    for z in (-11.75, -9.2, -6.65):
        for x in (-10.9, -10.3):
            B_('upright', x - 0.04, x + 0.04, 0, 3.0, z - 0.04, z + 0.04, '#2f5f9a')
    for y in (0.12, 1.15, 2.2):
        for x in (-10.9, -10.3):
            B_('beam', x - 0.04, x + 0.04, y, y + 0.1, -11.8, -6.6, orange)
        B_('shelf', -10.9, -10.3, y + 0.1, y + 0.13, -11.8, -6.6, '#b09a74')
    for y in (0.25, 1.28, 2.33):
        z = -11.6
        while z < -6.9:
            d = R(0.35, 0.75); h = R(0.25, 0.7)
            if rnd.random() < 0.85:
                BC('carton', (-10.6 + R(-0.05, 0.05), y + h / 2, z + d / 2), (0.5, h, d), rnd.choice(('#c49a6c', '#b58a5a', '#d2ab78', '#8c3b34')), 0.01, R(-0.08, 0.08))
            z += d + R(0.05, 0.2)
    # a second rack of parts bins under the walkway
    for z in (-3.2, -1.2, 0.8):
        for x in (-10.9, -10.4):
            B_('upright', x - 0.04, x + 0.04, 0, 2.4, z - 0.04, z + 0.04, '#2f5f9a')
    for y in (0.4, 1.2, 2.0):
        B_('shelf', -10.95, -10.35, y, y + 0.04, -3.25, 0.85, '#8f949b')
        for k in range(8):
            BC('bin', (-10.62, y + 0.13, -3.0 + k * 0.48), (0.42, 0.22, 0.38), rnd.choice(('#e8b72c', '#2f6fb0', '#d03a2f', '#e8b72c')), 0.01)
    # air compressor and spare panels against the back wall
    _sh_cyl('tank', 0.32, 1.3, (-10.2, 0.5, 9.4), '#3c6e9e', axis='z', verts=16, bevel=0.03)
    BC('motor', (-10.2, 1.0, 9.1), (0.42, 0.36, 0.5), '#3a3d42', 0.02)
    _sh_cyl('flywheel', 0.2, 0.06, (-10.2, 1.05, 9.42), '#c8412d', axis='z', verts=14)
    for z in (8.9, 9.9):
        _sh_cyl('wheel', 0.1, 0.06, (-10.47, 0.1, z), rubber, axis='x', verts=10)
    for k, z in enumerate((2.4, 2.75, 3.15)):
        B_('panel', -10.92, -10.86, 0.02, 2.4 - k * 0.3, z - 0.55, z + 0.55, ('#9aa1a8', '#cfd2d6', '#8f949b')[k], 0.01, tilt=(0, 0.05 + k * 0.03))
    # crates under the high end of the stair
    BC('crate', (-5.55, 0.35, 4.5), (0.65, 0.7, 0.75), '#9c6b3f', 0.03, 0.08)
    BC('crate', (-5.5, 0.95, 4.45), (0.5, 0.5, 0.55), '#b9824f', 0.03, -0.12)
    # fire extinguisher by the stair foot of the mezzanine
    B_('firesign', -5.75, -5.35, 1.1, 1.75, -11.94, -11.92, '#d8342c')
    _sh_cyl('extinguisher', 0.09, 0.52, (-5.55, 0.9, -11.78), '#d8342c', verts=14, bevel=0.02)
    _sh_cyl('valve', 0.035, 0.1, (-5.55, 1.2, -11.78), black, verts=8)
    B_('bracket', -5.62, -5.48, 0.75, 0.82, -11.94, -11.68, steeld)
    # workbench, pegboard, tools
    B_('benchtop', -4, 1, 0.86, 0.92, -11.5, -10.5, wood, 0.01)
    for x in (-3.93, 0.93):
        for z in (-11.43, -10.57):
            B_('leg', x - 0.035, x + 0.035, 0, 0.86, z - 0.035, z + 0.035, steeld)
    B_('lowshelf', -3.95, 0.95, 0.2, 0.24, -11.45, -10.55, steeld)
    BC('toolbox', (-3.1, 1.04, -11.0), (0.55, 0.24, 0.26), red, 0.02, 0.12)
    BC('drill', (-1.7, 0.99, -10.85), (0.22, 0.09, 0.07), yellow, 0.01, -0.5)
    BC('drillgrip', (-1.66, 0.96, -10.78), (0.05, 0.12, 0.06), black, 0.005, -0.5)
    BC('vice', (0.7, 1.0, -10.72), (0.2, 0.16, 0.22), '#2f5f9a', 0.01)
    _sh_cyl('can', 0.06, 0.16, (-0.6, 1.0, -11.25), '#2f6f3c', verts=10)
    F('rag', [(-2.4, 0.925, -10.8), (-2.0, 0.925, -10.9), (-1.95, 0.925, -10.62), (-2.3, 0.925, -10.55)], '#b03a2e')
    BC('parts', (-0.8, 0.29, -11.0), (0.6, 0.1, 0.5), '#8c3b34', 0.01, 0.2)
    BC('parts', (-2.6, 0.33, -11.05), (0.5, 0.18, 0.45), '#c49a6c', 0.01, -0.1)
    B_('pegboard', -3.8, 0.8, 1.05, 2.1, -11.94, -11.91, '#d8b98a')
    for k in range(9):
        x = -3.5 + k * 0.48
        L = R(0.18, 0.34)
        BC('tool', (x, 1.6, -11.9), (0.04, L, 0.015), ('#3a3d42', '#d03a2f', '#3a3d42', '#2f6fb0')[k % 4], 0, 0, (0, R(-0.15, 0.15)))
    BC('hammer', (0.45, 1.8, -11.9), (0.05, 0.3, 0.015), '#a5784f'); BC('hammerhead', (0.45, 1.95, -11.89), (0.14, 0.05, 0.03), '#3a3d42')
    # tool chest
    B_('chest', 1.6, 2.6, 0.08, 1.05, -11.6, -10.95, red, 0.02)
    B_('chestlid', 1.58, 2.62, 1.05, 1.13, -11.62, -10.93, '#a82e25', 0.01)
    for k, y in enumerate((0.3, 0.52, 0.7, 0.85, 0.98)):
        B_('seam', 1.62, 2.58, y, y + 0.012, -10.95, -10.94, '#6e1f19')
        B_('pull', 1.95, 2.25, y + 0.05, y + 0.07, -10.95, -10.92, alu)
    for x in (1.68, 2.52):
        for z in (-11.52, -11.03):
            _sh_cyl('caster', 0.04, 0.04, (x, 0.04, z), black, axis='z', verts=8)
    # oil drums, one on its side
    for (x, z, c) in ((3.45, -11.3, blue), (4.12, -11.25, '#e8b72c')):
        _sh_cyl('drum', 0.29, 0.88, (x, 0.44, z), c, verts=18, bevel=0.02)
        for y in (0.3, 0.6):
            _sh_cyl('hoop', 0.3, 0.03, (x, y, z), c, verts=18)
        _sh_cyl('bung', 0.04, 0.03, (x + 0.15, 0.89, z), black, verts=8)
    _sh_cyl('drum', 0.29, 0.88, (3.9, 0.29, -10.3), '#c8412d', axis='x', verts=18, bevel=0.02, yaw=0.35)
    BC('drumchock', (3.6, 0.05, -9.95), (0.18, 0.1, 0.12), yellow, 0.01, 0.35)
    # ladder against the far wall
    for x in (5.2, 5.66):
        _sh_rod('ladder', (x, 0, -10.85), (x, 3.3, -11.88), 0.025, alu, 6)
    for k in range(1, 11):
        t = k / 11
        _sh_rod('rung', (5.2, 3.3 * t, -10.85 - 1.03 * t), (5.66, 3.3 * t, -10.85 - 1.03 * t), 0.018, alu, 6)
    # tyres
    for k in range(3):
        c = (6.75 + R(-0.06, 0.06), 0.11 + k * 0.22, -11.2 + R(-0.06, 0.06))
        _sh_cyl('tyre', 0.34, 0.21, c, rubber, verts=16, bevel=0.04)
        _sh_cyl('hub', 0.17, 0.215, c, '#9aa0a6', verts=12)
    _sh_cyl('tyre', 0.34, 0.21, (7.55, 0.34, -11.65), rubber, axis='z', verts=16, bevel=0.04, yaw=0.2)
    _sh_cyl('hub', 0.17, 0.215, (7.55, 0.34, -11.65), '#9aa0a6', axis='z', verts=12, yaw=0.2)
    # baggage cart, front left
    B_('cartbed', 8.1, 10.1, 0.38, 0.48, -11.45, -10.25, yellow, 0.02)
    for x in (8.4, 9.8):
        for z in (-11.45, -10.25):
            _sh_cyl('cartwheel', 0.16, 0.1, (x, 0.16, z), rubber, axis='z', verts=12)
            _sh_rod('cartpost', (x, 0.48, z + (0.04 if z < -11 else -0.04)), (x, 1.0, z + (0.04 if z < -11 else -0.04)), 0.025, black, 6)
    for z in (-11.41, -10.29):
        _sh_rod('cartrail', (8.4, 1.0, z), (9.8, 1.0, z), 0.025, black, 6)
    _sh_rod('towhandle', (10.1, 0.43, -10.85), (10.5, 0.12, -10.85), 0.03, black, 6)
    _sh_cyl('towring', 0.07, 0.03, (10.52, 0.11, -10.85), black, verts=10)
    BC('suitcase', (8.6, 0.72, -10.85), (0.62, 0.45, 0.9), '#2f5f9a', 0.05, 0.08)
    BC('suitcase', (9.35, 0.66, -10.95), (0.5, 0.34, 0.7), '#8c3b34', 0.05, -0.15)
    BC('duffel', (9.5, 0.95, -10.6), (0.55, 0.26, 0.3), '#6b7a52', 0.08, 0.3)
    # traffic cones
    for (x, z) in ((10.15, 2.5), (10.25, -9.6), (10.2, 5.2)):
        B_('conebase', x - 0.18, x + 0.18, 0, 0.03, z - 0.18, z + 0.18, black)
        _sh_cyl('cone', 0.15, 0.5, (x, 0.28, z), orange, verts=12, r2=0.025)
        _sh_cyl('coneband', 0.105, 0.08, (x, 0.3, z), white, verts=12, r2=0.09)
    # cable reels and the tow bar between the jet and the stair landing
    for dz in (-0.25, 0.25):
        _sh_cyl('reel', 0.5, 0.06, (8.6, 0.5, 3.45 + dz), '#a5784f', axis='z', verts=18)
    _sh_cyl('reelcore', 0.3, 0.44, (8.6, 0.5, 3.45), '#2d2c2b', axis='z', verts=14)
    _sh_cyl('reelflat', 0.38, 0.05, (9.75, 0.025, 4.6), '#a5784f', verts=16)
    _sh_cyl('reelflat', 0.38, 0.05, (9.75, 0.33, 4.6), '#a5784f', verts=16)
    _sh_cyl('reelcore', 0.24, 0.26, (9.75, 0.18, 4.6), '#e0483e', verts=12)
    _sh_rod('towbar', (3.7, 0.3, 2.95), (7.3, 0.3, 3.25), 0.05, yellow, 8)
    _sh_cyl('towbareye', 0.12, 0.04, (3.6, 0.3, 2.94), yellow, verts=12)
    for dz in (-0.22, 0.22):
        _sh_cyl('towwheel', 0.18, 0.08, (6.6, 0.18, 3.19 + dz), rubber, axis='z', verts=12)
    _sh_rod('towaxle', (6.6, 0.18, 2.95), (6.6, 0.18, 3.43), 0.025, black, 6)
    for (x, z, a) in ((4.15, 4.4, 0.3), (4.7, 4.85, -0.2)):
        BC('chock', (x, 0.07, z), (0.36, 0.14, 0.2), yellow, 0.02, a)
    _sh_rod('chockrope', (4.25, 0.1, 4.45), (4.6, 0.1, 4.8), 0.012, '#d8c8a0', 5)

    # ---------------------------------------------------------------- WallNear: camera-side wall, truck door, near leaf
    G('WallNear')
    B_('nearwall', -11.0, -4.0, -0.3, 8, 12.0, 12.2, galv)
    B_('nearwall', 0.0, 11.0, -0.3, 8, 12.0, 12.2, galv)
    B_('nearwall', -4.0, 0.0, 3.6, 8, 12.0, 12.2, galv)
    B_('base', -11, -4.25, 0, 0.6, 12.2, 12.24, base); B_('base', 0.25, 11, 0, 0.6, 12.2, 12.24, base)
    B_('base', -11, -4.0, 0, 0.6, 11.96, 12.0, base); B_('base', 0.0, 11, 0, 0.6, 11.96, 12.0, base)
    for x in _sh_r(-10.6, 2.6, 0.8):
        B_('rib', x - 0.05, x + 0.05, 3.85 if -4.3 < x < 0.3 else 0.6, 8, 12.2, 12.26, ribc)
    for x in _sh_r(-10.6, 10.6, 0.8):
        if not (-4.3 < x < 0.3):
            B_('rib', x - 0.05, x + 0.05, 0.6, 8, 11.94, 12.0, ribc)
    for (z0, z1) in ((12.2, 12.27), (11.93, 12.0)):
        B_('trim', -4.25, -4.0, 0, 3.85, z0, z1, orange)
        B_('trim', 0.0, 0.25, 0, 3.85, z0, z1, orange)
        B_('trim', -4.25, 0.25, 3.6, 3.85, z0, z1, orange)
    _sh_cyl('drum', 0.2, 4.4, (-2.0, 4.0, 11.7), ribc, axis='x', verts=16)
    for x in (-4.22, 0.22):
        B_('drumplate', x - 0.03, x + 0.03, 3.72, 4.3, 11.42, 12.0, steeld)
    B_('doorlip', -4.0, 0.0, 3.66, 3.8, 11.62, 11.76, '#c9cdd2')
    B_('guide', -4.15, -4.0, 0, 3.8, 11.86, 12.0, steeld)
    B_('guide', 0.0, 0.15, 0, 3.8, 11.86, 12.0, steeld)
    for x0 in (-10.2, -7.0, -3.0):
        B_('skylight', x0, x0 + 2.2, 6.0, 7.2, 12.2, 12.29, '#dce9ee')
    B_('column', 10.65, 11.05, -0.3, 8, 12.0, 12.25, ribc)
    B_('leaf', 3, 11, 0.05, 7.7, 12.28, 12.6, '#9aa1a8')
    for y in (1.2, 3.8, 6.4):
        B_('stiffener', 3.05, 10.7, y - 0.06, y + 0.06, 12.6, 12.65, ribc)
    for x in _sh_r(3.6, 10.0, 1.6):
        B_('stiffener', x - 0.05, x + 0.05, 0.1, 7.6, 12.6, 12.64, ribc)
    B_('leafedge', 10.7, 11.0, 0.05, 7.7, 12.6, 12.64, yellow)
    for k in range(9):
        y0 = 0.25 + 0.82 * k
        F('leafhazard', [(10.7, y0, 12.645), (11.0, y0 + 0.3, 12.645), (11.0, y0 + 0.55, 12.645), (10.7, y0 + 0.25, 12.645)], black, (0, 0, 1))
    B_('leafgrip', 10.45, 10.55, 1.0, 1.7, 12.64, 12.72, black)
    B_('track', 2.6, 11.4, 7.72, 7.95, 12.2, 12.65, steeld)
    BC('walllamp', (-2.0, 4.65, 12.32), (0.36, 0.14, 0.16), steeld, 0.01)
    BC('walllampglass', (-2.0, 4.57, 12.34), (0.3, 0.03, 0.12), warm)

    # ---------------------------------------------------------------- TruckDoor: the roll-up curtain between the guides
    # origin at its top edge (-2, 3.72, 11.92); Hangar.js rolls it up into the drum by shrinking its y scale
    G('TruckDoor')
    for k in range(25):
        y1 = 3.72 - k * 0.15
        B_('slat', -4.0, 0.0, y1 - 0.135, y1, 11.885, 11.955, '#c9cdd2', 0.006)
        B_('slatgap', -3.98, -0.02, y1 - 0.15, y1 - 0.135, 11.89, 11.95, ribc)
    B_('bottombar', -4.0, 0.0, 0.0, 0.08, 11.87, 11.97, steeld, 0.01)
    B_('pull', -2.25, -1.75, 0.45, 0.5, 11.84, 11.87, alu)
    B_('pull', -2.25, -1.75, 0.45, 0.5, 11.97, 12.0, alu)

    # ---------------------------------------------------------------- Roof: gable, trusses, lamps, windsock
    G('Roof')
    for s in (-1, 1):
        _sh_slab('roof', [(-11.4, 8.0, s * 12.4), (11.4, 8.0, s * 12.4), (11.4, 10.2, 0), (-11.4, 10.2, 0)], 0.15, '#b5523b')
        for x in _sh_r(-10.8, 10.8, 1.2):
            _sh_beam('seam', (x, 8.1, s * 12.4), (x, 10.3, 0), 0.06, '#8d3d2e')
        B_('gutter', -11.45, 11.45, 7.82, 8.0, s * 12.4 - 0.12, s * 12.4 + 0.12, ribc)
        _sh_beam('barge', (11.47, 8.0, s * 12.47), (11.47, 10.25, 0), 0.16, orange)
        _sh_beam('barge', (-11.47, 8.0, s * 12.47), (-11.47, 10.25, 0), 0.16, orange)
    B_('ridge', -11.5, 11.5, 10.2, 10.38, -0.18, 0.18, '#8d3d2e', 0.02)
    _sh_slab('gable', [(10.95, 8.0, -12.2), (10.95, 8.0, 12.2), (10.95, 10.12, 0)], 0.12, galv)
    _sh_slab('gable', [(-11.1, 8.0, -12.2), (-11.1, 8.0, 12.2), (-11.1, 10.12, 0)], 0.12, galv)
    for z in _sh_r(-11.2, 11.2, 0.8):
        top = 8.0 + 2.12 * (1 - abs(z) / 12.2) - 0.06
        if top > 8.12:
            B_('rib', 11.01, 11.05, 8.0, top, z - 0.05, z + 0.05, ribc)
    B_('header', 10.75, 11.2, 7.5, 8.0, -12.2, 12.2, ribc, 0.02)
    B_('headerstripe', 11.2, 11.22, 7.6, 7.9, -12.0, 12.0, yellow)
    def chord(z):
        return 7.92 + 2.12 * (1 - abs(z) / 12.0)
    for T in (-8.8, -4.4, 0.0, 4.4, 8.8):
        B_('chord', T - 0.07, T + 0.07, 7.43, 7.57, -12.0, 12.0, steeld)
        _sh_beam('chord', (T, chord(-12), -12), (T, chord(0), 0), 0.14, steeld)
        _sh_beam('chord', (T, chord(0), 0), (T, chord(12), 12), 0.14, steeld)
        zs = [-10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10]
        for z in zs:
            _sh_beam('web', (T, 7.5, z), (T, chord(z), z), 0.07, steeld)
        for z0, z1 in zip([-12] + zs, zs + [12]):
            a, b = (z0, z1) if abs(z0) > abs(z1) else (z1, z0)    # diagonals lean toward the ridge
            _sh_beam('web', (T, 7.5, a), (T, chord(b), b), 0.06, steeld)
    for z in (-6.0, 6.0):
        B_('strut', -8.8, 8.8, 7.46, 7.54, z - 0.04, z + 0.04, steeld)
    lamps = []
    for (x, z) in ((-4.4, -6.0), (0.0, -6.0), (4.4, -6.0), (-4.4, 6.0), (0.0, 6.0), (4.4, 6.0)):
        _sh_rod('cable', (x, 7.43, z), (x, 6.82, z), 0.012, black, 5)
        _sh_cyl('lampcap', 0.13, 0.08, (x, 6.8, z), '#2f5d50', verts=12)
        _sh_cyl('shade', 0.5, 0.42, (x, 6.56, z), '#2f5d50', verts=16, r2=0.12, fill=False)
        G('Lamps')                                               # one node: Hangar.js draws it unlit, so it glows
        inner = _sh_flip(_sh_cyl('glow', 0.485, 0.41, (x, 6.56, z), warm, verts=16, r2=0.11, fill=False))
        _sh_ball('bulb', 0.12, (x, 6.5, z), warm)
        lamps.append('Lamps')
        G('Roof')
    lamps = ['Lamps']
    # windsock on the front camera-side corner
    _sh_rod('sockpole', (11.2, 7.95, 12.15), (11.2, 11.6, 12.15), 0.05, white, 8)
    _sh_cyl('sockring', 0.3, 0.05, (11.2, 11.45, 12.15), black, axis='x', verts=12)
    for k in range(4):
        r0, r1 = 0.3 - k * 0.045, 0.3 - (k + 1) * 0.045
        _sh_cyl('sock', r0, 0.4, (11.2 + 0.4 * k + 0.22, 11.45 - 0.08 * k - 0.04, 12.15 - 0.12 * k - 0.06),
                (orange, white)[k % 2], axis='x', verts=12, r2=r1, yaw=-0.3)

    # ---------------------------------------------------------------- Mezzanine: deck, railing, office contents
    G('Mezzanine')
    B_('deck', -11, -6, 3.35, 3.6, -12, 12, steel, 0.01)
    for z in _sh_r(-3.0, 10.8, 1.2):
        M('plate', -11, -6.0, z - 0.01, z + 0.01, steeld, 3.603)
    B_('edge', -6.0, -5.98, 3.37, 3.58, -12, 12, yellow)
    B_('girder', -6.25, -6.0, 3.05, 3.35, -12, 12, steeld)
    for z in _sh_r(-10.0, 10.0, 2.0):
        B_('joist', -11, -6.25, 3.17, 3.35, z - 0.06, z + 0.06, steeld)
    for z in (-11.85, -8.0, -4.0, 0.0, 4.0, 8.0, 11.85):
        B_('post', -6.2, -6.0, 0, 3.05, z - 0.1, z + 0.1, steel)
        B_('postfoot', -6.28, -5.92, 0, 0.03, z - 0.18, z + 0.18, steeld)
    for (z0, z1) in ((-4.0, 4.0), (5.6, 11.95)):
        n = max(2, int(round((z1 - z0) / 1.1)))
        for k in range(n + 1):
            z = z0 + (z1 - z0) * k / n
            _sh_rod('rpost', (-6.03, 3.6, z), (-6.03, 4.65, z), 0.025, yellow, 8)
        _sh_rod('rail', (-6.03, 4.625, z0), (-6.03, 4.625, z1), 0.025, yellow, 8)
        _sh_rod('rail', (-6.03, 4.12, z0), (-6.03, 4.12, z1), 0.018, yellow, 8)
        B_('toe', -6.06, -6.0, 3.6, 3.72, z0, z1, yellow)
    # the walkway: lockers, a bench, a water cooler, stacked crates
    for k in range(6):
        z = 8.0 + k * 0.5
        B_('locker', -10.9, -10.45, 3.6, 5.4, z + 0.01, z + 0.49, ('#3d6e95', '#3a6890')[k % 2], 0.01)
        for y in (5.15, 5.22, 5.29):
            B_('vent', -10.452, -10.445, y, y + 0.025, z + 0.1, z + 0.4, '#24405a')
        B_('latch', -10.45, -10.42, 4.4, 4.55, z + 0.38, z + 0.42, alu)
    B_('bench', -10.2, -9.85, 4.02, 4.07, 8.4, 10.6, wood, 0.01)
    for z in (8.55, 10.45):
        B_('benchleg', -10.15, -9.9, 3.6, 4.02, z - 0.03, z + 0.03, steeld)
    BC('kitbag', (-10.02, 4.22, 9.9), (0.34, 0.28, 0.7), '#6b7a52', 0.1, 0.08)
    BC('helmetbag', (-10.0, 4.17, 8.9), (0.3, 0.2, 0.36), '#2e3b4e', 0.05, -0.2)
    BC('cooler', (-10.65, 4.15, -3.35), (0.36, 1.1, 0.36), white, 0.03)
    _sh_cyl('bottle', 0.13, 0.42, (-10.65, 4.92, -3.35), '#7fb6d6', verts=12, bevel=0.03)
    BC('crate', (-10.45, 3.95, 1.4), (0.8, 0.7, 0.9), '#9c6b3f', 0.03, 0.06)
    BC('crate', (-10.5, 4.55, 1.35), (0.6, 0.5, 0.6), '#b9824f', 0.03, -0.1)
    BC('crate', (-10.4, 3.85, 2.5), (0.7, 0.5, 0.7), '#c49a6c', 0.02, 0.2)
    # the office: floor, linings, trim
    B_('officefloor', -10.94, -6.06, 3.6, 3.612, -11.94, -4.06, '#b88a5c')
    for z in _sh_r(-11.6, -4.4, 0.4):
        M('plank', -10.94, -6.06, z - 0.006, z + 0.006, '#946a43', 3.614)
    B_('lining', -10.94, -10.9, 3.6, 6.2, -11.94, -4.06, cream)
    B_('lining', -10.9, -6.06, 3.6, 6.2, -11.94, -11.9, cream)
    B_('skirting', -10.9, -10.88, 3.6, 3.72, -11.9, -4.06, trim)
    B_('skirting', -10.88, -6.06, 3.6, 3.72, -11.9, -11.88, trim)
    B_('cap', -10.96, -10.88, 6.16, 6.24, -11.96, -4.06, trim)
    B_('cap', -10.96, -6.06, 6.16, 6.24, -11.96, -11.88, trim)
    # rug
    rc = (-8.35, 3.62, -7.9); ry = 0.09
    BC('rug', rc, (2.2, 0.012, 3.1), '#d8b060', 0, ry)
    BC('rugfield', (rc[0], 3.627, rc[2]), (1.9, 0.004, 2.8), '#8c3b34', 0, ry)
    BC('rugband', (rc[0], 3.63, rc[2]), (1.6, 0.003, 0.12), '#d8b060', 0, ry)
    # desk under the window, looking out at the jet
    dy = 0.05
    B_('desktop', -7.05, -6.25, 4.3, 4.35, -9.35, -7.65, '#9a6a44', 0.01, dy)
    B_('pedestal', -7.0, -6.3, 3.612, 4.3, -9.3, -8.85, '#86593a', 0.01, dy)
    for y in (3.85, 4.05):
        B_('drawerline', -7.006, -7.0, y, y + 0.012, -9.27, -8.88, '#5a3a28')
    for y in (3.75, 3.95, 4.17):
        B_('drawerpull', -7.03, -7.0, y, y + 0.02, -9.12, -9.02, alu)
    for z in (-7.72,):
        for x in (-6.98, -6.32):
            B_('deskleg', x - 0.03, x + 0.03, 3.612, 4.3, z - 0.03, z + 0.03, '#86593a')
    B_('modesty', -6.34, -6.3, 3.85, 4.3, -8.85, -7.75, '#86593a')
    for (x, z, a, c) in ((-6.72, -8.95, 0.35, paper), (-6.58, -8.7, -0.18, paper), (-6.82, -8.25, 0.95, '#7fa7c9'),
                         (-6.5, -7.98, 0.06, paper), (-6.51, -7.97, 0.12, paper), (-6.9, -8.55, -0.6, '#f2d16b')):
        BC('paper', (x, 4.352 + rnd.random() * 0.004, z), (0.21, 0.003, 0.297) if c != '#f2d16b' else (0.08, 0.003, 0.08), c, 0, a)
    BC('clipboard', (-6.62, 4.357, -8.45), (0.23, 0.008, 0.32), '#a5784f', 0, -0.12)
    BC('clip', (-6.62, 4.365, -8.6), (0.08, 0.012, 0.03), alu, 0, -0.12)
    _sh_cyl('mug', 0.045, 0.1, (-6.42, 4.4, -8.38), '#c8412d', verts=12)
    BC('mughandle', (-6.42, 4.4, -8.32), (0.015, 0.06, 0.03), '#c8412d')
    _sh_cyl('pens', 0.035, 0.1, (-6.38, 4.4, -9.2), '#3a3d42', verts=10)
    for k in range(3):
        _sh_rod('pen', (-6.38 + 0.01 * k, 4.42, -9.2 + 0.01 * k), (-6.38 + 0.025 * k - 0.02, 4.53, -9.2 + 0.02 * (k - 1)), 0.005, ('#d03a2f', '#2f6fb0', '#f2c230')[k], 4)
    BC('radio', (-6.42, 4.4, -7.8), (0.16, 0.1, 0.22), '#2d2c2b', 0.01, -0.1)
    _sh_rod('antenna', (-6.4, 4.45, -7.72), (-6.36, 4.75, -7.68), 0.004, alu, 4)
    # desk lamp
    _sh_cyl('lampbase', 0.08, 0.025, (-6.42, 4.362, -9.05), '#2f5d50', verts=12)
    _sh_rod('lamparm', (-6.42, 4.37, -9.05), (-6.5, 4.72, -9.0), 0.01, '#2f5d50', 5)
    _sh_rod('lamparm', (-6.5, 4.72, -9.0), (-6.68, 4.66, -8.85), 0.01, '#2f5d50', 5)
    _sh_cyl('lampshade', 0.08, 0.1, (-6.7, 4.62, -8.83), '#2f5d50', verts=12, r2=0.03)
    _sh_cyl('lampglow', 0.07, 0.005, (-6.7, 4.57, -8.83), '#fff0c8', verts=12)
    # model jet on a stand
    _sh_rod('stand', (-6.62, 4.355, -7.95), (-6.62, 4.46, -7.95), 0.006, black, 4)
    BC('modeljet', (-6.62, 4.48, -7.95), (0.26, 0.035, 0.045), '#8a9097', 0.008, 0.55)
    BC('modelwing', (-6.63, 4.475, -7.95), (0.09, 0.006, 0.24), '#8a9097', 0, 0.55)
    BC('modelfin', (-6.72, 4.51, -7.89), (0.05, 0.05, 0.006), yellow, 0, 0.55)
    # chair, turned toward the window
    cx, cz = -7.55, -8.5
    for k in range(5):
        a = k / 5 * math.tau + 0.3
        _sh_rod('chairleg', (cx, 3.68, cz), (cx + 0.28 * math.cos(a), 3.64, cz + 0.28 * math.sin(a)), 0.018, black, 5)
        _sh_ball('chaircaster', 0.03, (cx + 0.28 * math.cos(a), 3.64, cz + 0.28 * math.sin(a)), black)
    _sh_rod('chairpost', (cx, 3.68, cz), (cx, 4.02, cz), 0.025, alu, 8)
    BC('chairseat', (cx, 4.06, cz), (0.48, 0.08, 0.48), '#2e3b4e', 0.03, 0.22)
    BC('chairback', (cx - 0.27 * math.cos(0.22), 4.42, cz + 0.27 * math.sin(0.22)), (0.07, 0.5, 0.44), '#2e3b4e', 0.03, 0.22, (0, 0.12))
    # filing cabinet with a helmet on it
    fc = (-10.6, 4.27, -11.58)
    BC('cabinet', fc, (0.54, 1.32, 0.6), '#6f7d6a', 0.01, -0.05)
    for k in range(4):
        y = 3.72 + k * 0.31
        BC('drawer', (fc[0] + 0.012, y + 0.14, fc[2] + 0.302), (0.48, 0.27, 0.01), '#7f8d79', 0, -0.05)
        BC('drawerpull', (fc[0] + 0.012, y + 0.22, fc[2] + 0.31), (0.14, 0.025, 0.02), alu, 0, -0.05)
    _sh_ball('helmet', 0.15, (-10.6, 5.06, -11.55), '#e9e6df', (1.0, 0.85, 1.1))
    BC('visor', (-10.52, 5.05, -11.45), (0.14, 0.07, 0.12), '#2a3b4a', 0.02, 0.6)
    # wall map of the coast with a flown route, pinned (no text)
    B_('mapframe', -10.0, -7.6, 4.35, 5.75, -11.9, -11.87, trim)
    B_('mapsea', -9.93, -7.67, 4.42, 5.68, -11.87, -11.865, '#6fa8cf')
    up = (0, 0, 1)
    F('land', [(-9.93, 4.42, -11.862), (-9.93, 5.68, -11.862), (-9.4, 5.68, -11.862), (-9.1, 5.3, -11.862), (-9.25, 4.95, -11.862),
               (-8.85, 4.7, -11.862), (-8.95, 4.42, -11.862)], '#86b86a', up)
    F('land', [(-9.6, 4.42, -11.861), (-9.6, 4.9, -11.861), (-9.25, 4.85, -11.861), (-9.1, 4.62, -11.861), (-9.2, 4.42, -11.861)], '#d8c38a', up)
    F('land', [(-8.2, 5.25, -11.862), (-7.9, 5.45, -11.862), (-7.75, 5.2, -11.862), (-7.95, 5.0, -11.862)], '#86b86a', up)
    F('land', [(-8.55, 4.55, -11.862), (-8.35, 4.68, -11.862), (-8.25, 4.52, -11.862)], '#86b86a', up)
    route = [(-9.35, 5.1), (-8.9, 5.35), (-8.3, 5.38), (-7.95, 5.22), (-8.2, 4.85), (-8.4, 4.6)]
    for (a, b) in zip(route, route[1:]):
        _sh_rod('route', (a[0], a[1], -11.857), (b[0], b[1], -11.857), 0.007, '#d03a2f', 4)
    for (x, y) in (route[0], route[3], route[-1]):
        _sh_ball('pin', 0.022, (x, y, -11.85), ('#f2c230'))
    BC('chart', (-7.2, 4.95, -11.885), (0.42, 0.55, 0.008), paper, 0, 0, (0, 0.07))
    for k, h in enumerate((0.12, 0.22, 0.17, 0.3, 0.26)):
        B_('bar', -7.36 + k * 0.07, -7.32 + k * 0.07, 4.75, 4.75 + h, -11.88, -11.877, ('#2f6fb0', '#2f6fb0', '#d03a2f', '#2f6fb0', '#e8b72c')[k])
    # low shelf, binders, a plant, a clock on the back wall
    B_('bookshelf', -10.9, -10.56, 3.612, 4.52, -8.7, -7.0, '#86593a', 0.01)
    B_('shelfgap', -10.565, -10.555, 3.66, 4.04, -8.65, -7.05, '#3b2a20')
    B_('shelfgap', -10.565, -10.555, 4.1, 4.47, -8.65, -7.05, '#3b2a20')
    for (y0, y1) in ((3.66, 4.04), (4.1, 4.47)):
        z = -8.6
        while z < -7.25:
            t = R(0.05, 0.09); h = R(0.26, 0.36)
            BC('binder', (-10.68, y0 + h / 2 + 0.005, z + t / 2), (0.26, h, t), rnd.choice(('#2f6fb0', '#d03a2f', '#2f7a4f', '#e8b72c', '#2e3b4e', '#f1ede2')))
            z += t + 0.006
    BC('binder', (-10.7, 4.18, -7.18), (0.26, 0.3, 0.07), '#d03a2f', 0, 0, (0.35, 0))
    _sh_cyl('pot', 0.1, 0.16, (-10.72, 4.6, -7.3), '#b5653d', verts=12, r2=0.08)
    _sh_cyl('soil', 0.085, 0.01, (-10.72, 4.675, -7.3), '#4a3426', verts=12)
    for p in _plant(Vector(_sh_b((-10.72, 4.66, -7.3))), rnd, 9, 0.26, 0.14, ['#4f8a3c', '#6aa84f', '#3d7a34']):
        _sh_t(p)
    _sh_cyl('clockrim', 0.19, 0.03, (-10.885, 5.55, -7.9), '#3a3d42', axis='x', verts=18)
    _sh_cyl('clockface', 0.165, 0.032, (-10.882, 5.55, -7.9), white, axis='x', verts=18)
    B_('hand', -10.864, -10.86, 5.55, 5.68, -7.91, -7.89, black)
    B_('hand', -10.864, -10.86, 5.54, 5.56, -7.9, -7.8, black)
    # coat hook by the door with a flight jacket (sage shell, orange lining) and a cap
    B_('hookrail', -10.9, -10.86, 5.46, 5.54, -5.9, -4.5, trim)
    for z in (-5.7, -5.3, -4.8):
        _sh_rod('peg', (-10.86, 5.5, z), (-10.76, 5.53, z), 0.012, '#d9a640', 5)
    jy = 0.04
    BC('jacket', (-10.76, 4.98, -5.3), (0.2, 0.78, 0.5), '#6b7a52', 0.04, jy)
    for dz in (-0.29, 0.29):
        BC('sleeve', (-10.76, 4.92, -5.3 + dz), (0.16, 0.7, 0.13), '#617047', 0.03, jy, (0.04 * (dz > 0) - 0.02, 0))
    BC('collar', (-10.76, 5.39, -5.3), (0.22, 0.1, 0.36), '#3a3a36', 0.02, jy)
    BC('lining', (-10.655, 4.98, -5.3), (0.012, 0.68, 0.07), orange, 0, jy)
    BC('cuff', (-10.76, 4.6, -5.59), (0.17, 0.07, 0.14), '#3a3a36', 0.01, jy)
    BC('cuff', (-10.76, 4.6, -5.01), (0.17, 0.07, 0.14), '#3a3a36', 0.01, jy)
    BC('patch', (-10.652, 5.12, -5.18), (0.012, 0.08, 0.08), '#d03a2f', 0, jy)
    _sh_ball('cap', 0.1, (-10.8, 5.47, -4.8), '#2e3b4e', (0.9, 0.55, 1.0))
    BC('capbill', (-10.7, 5.44, -4.8), (0.1, 0.015, 0.14), '#2e3b4e', 0, 0, (0, 0.3))
    # floor clutter: a box of manuals, the waste bin, a dropped sheet
    BC('manualbox', (-10.45, 3.8, -6.55), (0.5, 0.38, 0.42), '#c49a6c', 0.01, 0.18)
    for k in range(4):
        BC('manual', (-10.52 + k * 0.09, 4.0, -6.55), (0.06, 0.3, 0.3), ('#2f6fb0', '#f1ede2', '#d03a2f', '#2e3b4e')[k], 0, 0.18 + R(-0.1, 0.1))
    _sh_cyl('bin', 0.14, 0.32, (-6.65, 3.772, -9.78), '#2f5d50', verts=12, r2=0.16)
    for (x, z) in ((-6.62, -9.74), (-6.9, -10.15)):
        _sh_ball('crumple', 0.045, (x, 3.95 if z > -10 else 3.655, z), paper)
    BC('paper', (-7.6, 3.636, -7.2), (0.21, 0.003, 0.297), paper, 0, 0.8)

    # ---------------------------------------------------------------- OfficeFront: the two camera-side walls
    G('OfficeFront')
    t = 0.06
    B_('wall', -6 - t, -6 + t, 3.6, 6.2, -12.0, -10.0, cream)
    B_('wall', -6 - t, -6 + t, 3.6, 6.2, -7.0, -4 + t, cream)
    B_('wall', -6 - t, -6 + t, 3.6, 4.5, -10.0, -7.0, cream)
    B_('wall', -6 - t, -6 + t, 5.6, 6.2, -10.0, -7.0, cream)
    B_('wall', -11.0, -9.5, 3.6, 6.2, -4 - t, -4 + t, cream)
    B_('wall', -8.5, -6 - t, 3.6, 6.2, -4 - t, -4 + t, cream)
    B_('wall', -9.5, -8.5, 5.7, 6.2, -4 - t, -4 + t, cream)
    e = t + 0.02
    # window: casing on both faces, a sill and a mullion
    for (z0, z1, y0, y1) in ((-10.08, -10.0, 4.42, 5.68), (-7.0, -6.92, 4.42, 5.68), (-10.08, -6.92, 5.6, 5.68), (-10.08, -6.92, 4.42, 4.5)):
        B_('casing', -6 - e, -6 + e, y0, y1, z0, z1, trim)
    B_('sill', -6.16, -5.86, 4.44, 4.5, -10.12, -6.88, trim)
    B_('mullion', -6.02, -5.98, 4.5, 5.6, -8.52, -8.48, trim)
    # door casing on both faces
    for (x0, x1, y0, y1) in ((-9.58, -9.5, 3.6, 5.78), (-8.5, -8.42, 3.6, 5.78), (-9.58, -8.42, 5.7, 5.78)):
        B_('casing', x0, x1, y0, y1, -4 - e, -4 + e, trim)
    B_('cap', -6 - e, -6 + e, 6.2, 6.26, -12.0, -4 + e, trim)
    B_('cap', -11.0, -6 + e, 6.2, 6.26, -4 - e, -4 + e, trim)
    B_('skirting', -6 - e, -6 + e, 3.6, 3.7, -12.0, -10.0, trim)
    B_('skirting', -6 - e, -6 + e, 3.6, 3.7, -10.0, -4 + e, trim)
    B_('skirting', -11.0, -9.58, 3.6, 3.7, -4 - e, -4 + e, trim)
    B_('skirting', -8.42, -6 + e, 3.6, 3.7, -4 - e, -4 + e, trim)
    B_('corner', -6 - e, -6 + e, 3.6, 6.26, -4 - e, -4 + e, trim)
    BC('porchlamp', (-8.15, 5.85, -3.89), (0.16, 0.2, 0.1), '#2f5d50', 0.01)
    BC('porchglass', (-8.15, 5.8, -3.835), (0.1, 0.12, 0.02), warm)

    # ---------------------------------------------------------------- OfficeDoor: the leaf, hinged at (-9.5, 3.6, -4)
    G('OfficeDoor')
    B_('leaf', -9.5, -8.5, 3.6, 5.7, -4.025, -3.975, '#3d5a73', 0.008)
    for (y0, y1) in ((3.88, 4.62), (4.86, 5.48)):
        for z0, z1 in ((-4.033, -4.025), (-3.975, -3.967)):
            B_('doorpanel', -9.36, -8.64, y0, y1, z0, z1, '#4a6a85')
    B_('kick', -9.46, -8.54, 3.62, 3.8, -4.03, -3.97, alu)
    for s in (-1, 1):
        BC('rose', (-8.62, 4.62, -4 + s * 0.031), (0.05, 0.12, 0.012), '#d9a640')
        BC('lever', (-8.67, 4.66, -4 + s * 0.05), (0.13, 0.025, 0.025), '#d9a640', 0.005)
    for y in (3.8, 5.45):
        B_('hinge', -9.5, -9.47, y, y + 0.1, -4.03, -3.97, '#d9a640')

    # ---------------------------------------------------------------- Stairs: 12 rises of 0.3, 12 runs of 0.6
    G('Stairs')
    for k in range(1, 12):
        xn, y = -6 + 0.6 * k, 3.6 - 0.3 * k
        B_('tread', xn - 0.62, xn, y - 0.05, y, 4.08, 5.52, steel, 0.008)
        M('nosing', xn - 0.06, xn - 0.005, 4.1, 5.5, yellow, y + 0.003)
    for (z0, z1) in ((4.0, 4.08), (5.52, 5.6)):
        zc = (z0 + z1) / 2
        _sh_slab('stringer', [(-6.0, 3.65, zc), (1.2, 0.05, zc), (1.2, 0.0, zc), (0.6, 0.0, zc), (-6.0, 3.3, zc)], z1 - z0, steeld)
    for zc in (4.04, 5.56):
        _sh_rod('handrail', (-6.0, 4.55, zc), (1.2, 0.95, zc), 0.025, yellow, 8)
        _sh_rod('kneerail', (-6.0, 4.1, zc), (1.2, 0.5, zc), 0.018, yellow, 8)
        for x in (-5.4, -3.6, -1.8, 0.0, 1.15):
            yl = 3.6 - 0.5 * (x + 6)
            _sh_rod('stairpost', (x, max(0.0, yl + 0.05), zc), (x, yl + 0.95, zc), 0.022, yellow, 8)
        B_('stairfoot', 1.0, 1.25, 0, 0.03, zc - 0.1, zc + 0.1, steeld)

    # ---------------------------------------------------------------- Platform: the computer's deck (left clear)
    G('Platform')
    B_('deck', 5, 9.5, 0, 0.6, 6, 11.5, '#84543c', 0.01)
    for x in _sh_r(5.3, 9.2, 0.3):
        M('plankline', x - 0.008, x + 0.008, 6.0, 11.5, '#6e4430', 0.602)
    dark = '#3b2a20'
    M('edge', 5.0, 9.5, 6.0, 6.08, dark, 0.604); M('edge', 5.0, 9.5, 11.42, 11.5, dark, 0.604)
    M('edge', 5.0, 5.08, 6.0, 11.5, dark, 0.604); M('edge', 9.42, 9.5, 6.0, 11.5, dark, 0.604)
    B_('kickband', 4.99, 9.51, 0, 0.12, 5.99, 11.51, dark)
    # the steps come up in front of the desk (Desk.js stands it at the back of the deck, z 7, facing +z)
    B_('step', 4.7, 5.0, 0, 0.4, 8.7, 10.7, '#84543c', 0.01)
    B_('step', 4.4, 4.7, 0, 0.2, 8.7, 10.7, '#84543c', 0.01)
    M('stepnose', 4.7, 4.76, 8.7, 10.7, dark, 0.403)
    M('stepnose', 4.4, 4.46, 8.7, 10.7, dark, 0.203)
    rail, rh = '#5a3a28', 1.4
    for z in _sh_r(6.05, 11.45, 1.08):
        B_('rpost', 9.38, 9.46, 0.6, rh, z - 0.04, z + 0.04, rail)
    for x in _sh_r(5.05, 9.42, 1.0925):
        B_('rpost', x - 0.04, x + 0.04, 0.6, rh, 11.38, 11.46, rail)
    B_('toprail', 9.36, 9.48, rh, rh + 0.06, 6.0, 11.48, rail, 0.01)
    B_('toprail', 5.0, 9.48, rh, rh + 0.06, 11.36, 11.48, rail, 0.01)
    B_('midrail', 9.39, 9.45, 1.0, 1.05, 6.0, 11.46, rail)
    B_('midrail', 5.0, 9.45, 1.0, 1.05, 11.39, 11.45, rail)

    # ---------------------------------------------------------------- bake and assemble the nodes
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        n = o.name.split('.')[0]
        densify(o, 2.6 if n in ('rib', 'seam', 'web', 'chord', 'rpost', 'rail', 'tool') else 1.1)

    # each part's colour goes into the vertex colour with its AO, and every part then shares one white material, so
    # each node below is one draw call in the world
    def paint(o, co):
        m = o.active_material
        c = m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value if m and m.use_nodes else (1, 1, 1, 1)
        v = 1.0
        if o.get('sh') == 'Floor' and o.name.startswith('slab'):
            v = 1 + 0.07 * noise.noise(Vector(co) * 0.3) + 0.03 * noise.noise(Vector(co) * 1.7)
        return (c[0] * v, c[1] * v, c[2] * v)
    ground(-0.3, 80)
    bake_ao(1.2, 0.5, paint)
    white = mat('#ffffff')
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and not o.name.startswith('__'):
            o.data.materials.clear(); o.data.materials.append(white)
    groups = {}
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and 'sh' in o:
            groups.setdefault(o['sh'], []).append(o)
    nodes = {}
    for g, objs in groups.items():
        if len(objs) == 1:
            objs[0].name = g; nodes[g] = objs[0]
        else:
            nodes[g] = join(objs, g)
        nodes[g].name = g
    # every node's origin at the model's origin, except the two that move: the office door's hinge, the roll-up's top
    pivots = {'OfficeDoor': (-9.5, 3.6, -4.0), 'TruckDoor': (-2.0, 3.72, 11.92)}
    for g, o in nodes.items():
        bpy.context.scene.cursor.location = _sh_b(pivots.get(g, (0, 0, 0)))
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); o.select_set(False)
    for name in set(lamps):
        o = nodes[name]
        mw = o.matrix_world.copy(); o.parent = nodes['Roof']; o.matrix_world = mw
    for o in nodes.values():
        if 'sh' in o:
            del o['sh']
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
    for g, o in sorted(nodes.items()):
        ws = [o.matrix_world @ v.co for v in o.data.vertices]
        lo = [min(w[i] for w in ws) for i in range(3)]; hi = [max(w[i] for w in ws) for i in range(3)]
        print('node %-12s verts %6d  x %.3f..%.3f  y %.3f..%.3f  z %.3f..%.3f' % (g, len(o.data.vertices), lo[0], hi[0], lo[2], hi[2], -hi[1], -lo[1]))
    export('starthangar')
    if os.environ.get('SH_PREVIEW'):
        _sh_preview(os.environ['SH_PREVIEW'])


# ------------------------------------------------------------------------------------------------ island token (Tokens.js)
def tokencube():
    """The island's collectible (Tokens.js), after Fez's cube bits: a 0.6 m cube with its edges cut into facets (one
    flat bevel, kept sharp) and each face sunk 2.5 cm into a square panel. Two nodes: Frame (the gold body, AO in its
    vertex colours) and Glyph (the six panels, UV 0..1 upright on every side face), which Tokens.js lights with the
    token's glyph. Origin at the centre. Not the pirate doubloon (token.glb, chest())."""
    reset()
    bpy.ops.mesh.primitive_cube_add(size=0.6)
    o = bpy.context.active_object; o.name = 'Frame'
    md = o.modifiers.new('bevel', 'BEVEL'); md.width = 0.06; md.segments = 1; md.limit_method = 'NONE'
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=md.name)
    o.data.materials.append(mat('#f2b632', 0.35))
    o.data.materials.append(mat('#1b1430', 0.6))
    bm = bmesh.new(); bm.from_mesh(o.data)
    big = [f for f in bm.faces if max(abs(c) for c in f.normal) > 0.99]
    bmesh.ops.inset_individual(bm, faces=big, thickness=0.035, depth=-0.025)
    uv = bm.loops.layers.uv.active or bm.loops.layers.uv.new('UVMap')     # the cube's own map, rewritten on the panels
    half = 0.3 - 0.06 - 0.035                            # the panel's half side
    for f in big:
        f.material_index = 1
        n = f.normal
        up = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((0, 1, 0))
        right = up.cross(n)
        for l in f.loops:
            p = l.vert.co
            l[uv].uv = (p.dot(right) / (2 * half) + 0.5, p.dot(up) / (2 * half) + 0.5)
    bm.to_mesh(o.data); bm.free()
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.separate(type='MATERIAL'); bpy.ops.object.mode_set(mode='OBJECT')
    for p in bpy.context.scene.objects:
        if p.type == 'MESH':
            p.name = 'Glyph' if p.data.materials[p.data.polygons[0].material_index].name == 'm1b1430' else 'Frame'
    bake_ao(0.25, 0.55)
    export('tokencube')


# ------------------------------------------------------------------------------------------------ the name (Letters.js)
NAME_FONT = os.environ.get('NAME_FONT') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'fonts', 'ArchivoBlack-Regular.ttf')
NAME_THICK = float(os.environ.get('NAME_THICK') or -0.015)
def letters():
    """The knock-over name's letters (Letters.js), after Bruno Simon's BRUNO SIMON in folio-2025's areas.glb
    (refLettersPhysicalDynamic), measured there: a heavy grotesque (Helvetica Bold-like), extruded flat with no bevel,
    1.45 m cap height, 0.46 m deep (0.32 of the cap), the I 0.36 m wide (0.25 of the cap), the B 1.22 m (0.84),
    curves at a low resolution (72-258 vertices a letter), one cuboid collider a letter.
    Ours: Archivo Black (SIL OFL, tools/fonts/), thickened by NAME_THICK of the cap on each side (Blender's
    text offset; -0.015 as shipped: Archivo Black is heavier than his, so it is eroded a little), at a 2.9 m cap, 0.93 m deep. One node per letter A-Z, origin at its bounding box's
    centre, Y up, the face toward glTF +Z."""
    reset()
    font = bpy.data.fonts.load(os.path.abspath(NAME_FONT))
    CAP, DEPTH = 2.9, 0.93
    red = mat('#e5373b', 0.7)
    def glyph(ch, size, offset=0.0):
        cu = bpy.data.curves.new('t' + ch, 'FONT'); cu.body = ch; cu.font = font; cu.size = size
        cu.resolution_u = 4; cu.extrude = 0.0; cu.offset = offset; cu.fill_mode = 'BOTH'
        o = bpy.data.objects.new(ch, cu); bpy.context.scene.collection.objects.link(o)
        bpy.context.view_layer.update()
        return o
    # the cap height in font units: an E at size 1 (flat top and bottom)
    e = glyph('E', 1.0); ys = [v[1] for v in e.bound_box]; cap1 = max(ys) - min(ys); bpy.data.objects.remove(e, do_unlink=True)
    t = NAME_THICK * CAP
    k = (CAP - 2 * t) / cap1                 # the offset grows the cap by 2t
    for i in range(26):
        ch = chr(65 + i)
        o = glyph(ch, k, t)
        o.data.extrude = DEPTH / 2
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.convert(target='MESH')
        o = bpy.context.active_object; o.name = ch
        # stand it up: the text lies in Blender's XY plane; turn it so its face looks toward -Y (glTF +Z)
        o.rotation_euler = (math.pi / 2, 0, 0)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
        o.data.materials.clear(); o.data.materials.append(red)
        bm = bmesh.new(); bm.from_mesh(o.data)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(o.data); bm.free()
        for p in o.data.polygons:
            p.use_smooth = False
        o.location = (0, 0, 0)
        dims = o.dimensions
        print('letter %s verts %4d  w %.2f  h %.2f  d %.2f' % (ch, len(o.data.vertices), dims.x, dims.z, dims.y))
    export('letters')

only = sys.argv[sys.argv.index('--') + 2:] if '--' in sys.argv else []
for fn in (desk, fountain, arch, truck, jet, garage, room, cabin, doorway, crate, chest, token, tokencube, starthangar, letters):
    if not only or fn.__name__ in only:
        fn()
