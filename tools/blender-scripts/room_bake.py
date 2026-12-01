"""room_bake.py - the baked-lightmap pipeline for the rooms, in the way of Bruno Simon's My Room in 3D and Henry
Heffernan's computer room: the scene is lit in Cycles, its light is baked into ONE texture atlas, and the browser
draws that texture unlit (MeshBasicMaterial, no tone mapping). Imported by the interior_*.py scripts.

    import room_bake as R
    R.reset()
    ... build the room with R.box / R.cyl / R.rod / R.ball / R.tube / R.plane / R.image_plane / R.light ...
    o['grp'] = 'Thing_board'          # usable things (one mesh each in the GLB); 'Exit' for the way out
    R.bake_room('lab', focus=(x, y, z))

Output (world/rooms/<id>/):
    room.glb     Draco. Nodes: Static (everything else), Thing_<key>, Exit, Focus (an empty), Screen_<key> (unbaked
                 quads with their own 0..1 UVs: the browser lays a real picture on them, world/rooms/screens/<key>.webp)
                 UV0 of every baked node is the atlas. No normals, no vertex colours.
    baked.webp   the atlas, denoised, through the AgX view transform (what you see is what the browser shows)
    (env ROOM_PREVIEW=1 or preview=True) .claude/shots/rooms/<id>-blender.png: the orbit camera's view of the result,
                 drawn unlit like Room.js (ROOM_SHOTS overrides the folder)

Blender axes: X right, Y back, Z up; walls at the back (+Y) and the left (-X), open toward the camera corner
(+X, -Y), floor top at Z 0. glTF: x = X, y = Z, z = -Y.
Environment: ROOM_SAMPLES (default 160), ROOM_SIZE (atlas px, default 2048), ROOM_PREVIEW (1: write preview.png),
ROOM_DRAFT (1: 512 px, 24 samples, for layout checks).
"""
import bpy, bmesh, math, os, sys, time
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
OUT = os.path.join(ROOT, 'world', 'rooms')
SCREENS = os.path.join(OUT, 'screens')
# previews go beside the other room screenshots, never into the published folder
SHOTS = os.environ.get('ROOM_SHOTS') or os.path.abspath(os.path.join(ROOT, '..', '..', 'shots', 'rooms'))
DRAFT = os.environ.get('ROOM_DRAFT') == '1'
SAMPLES = int(os.environ.get('ROOM_SAMPLES', '24' if DRAFT else '160'))
SIZE = int(os.environ.get('ROOM_SIZE', '512' if DRAFT else '2048'))
T0 = time.time()

_mats = {}


# ------------------------------------------------------------------------------------------------ colour and materials
def lin(hexstr, a=1.0):
    h = hexstr.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c) + (a,)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mats.clear()
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.device = 'CPU'
    s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True
    bg = s.world.node_tree.nodes['Background']; bg.inputs[0].default_value = lin('#0b0a10'); bg.inputs[1].default_value = 0.0
    return s


def mat(hexstr, rough=0.7, metal=0.0, kind=None, scale=1.0, emit=0.0, emit_color=None, image=None, alpha=None):
    """A Principled material, cached by its arguments.
    kind: None (flat), 'wood' (grain), 'fabric' (fine noise), 'concrete' (blotches), 'paper', 'metal' (brushed),
          'plastic' (very faint noise), 'carpet'. Detail is procedural, so it bakes into the atlas.
    emit: emission strength (lamps, LEDs, screens); emit_color defaults to the base colour.
    image: a picture file (screens, posters) used as base and emission colour."""
    key = (hexstr, rough, metal, kind, scale, emit, emit_color, image, alpha)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new('m%d_%s' % (len(_mats), hexstr.lstrip('#')))
    m['base'] = hexstr                       # the cut edges take this colour (_cut_edges)
    m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    b = N['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    base = lin(hexstr)
    col_out = None
    if image:
        t = N.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(image, check_existing=True)
        t.extension = 'EXTEND'; col_out = t.outputs['Color']
        if alpha:
            L.new(t.outputs['Alpha'], b.inputs['Alpha'])
    elif kind:
        tc = N.new('ShaderNodeTexCoord'); mp = N.new('ShaderNodeMapping'); L.new(tc.outputs['Object'], mp.inputs['Vector'])
        mp.inputs['Scale'].default_value = (scale, scale, scale)
        dark = tuple(v * 0.72 for v in base[:3]) + (1,)
        light = tuple(min(1, v * 1.18) for v in base[:3]) + (1,)
        ramp = N.new('ShaderNodeValToRGB')
        ramp.color_ramp.elements[0].color = dark; ramp.color_ramp.elements[1].color = light
        if kind == 'wood':
            w = N.new('ShaderNodeTexWave'); w.wave_type = 'BANDS'; w.bands_direction = 'X'
            w.inputs['Scale'].default_value = 6.0; w.inputs['Distortion'].default_value = 7.0
            w.inputs['Detail'].default_value = 3.0; w.inputs['Detail Scale'].default_value = 1.6
            L.new(mp.outputs['Vector'], w.inputs['Vector']); L.new(w.outputs['Fac'], ramp.inputs['Fac'])
            ramp.color_ramp.elements[0].position = 0.15; ramp.color_ramp.elements[1].position = 0.95
        elif kind == 'metal':
            n = N.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 60.0; n.inputs['Detail'].default_value = 8.0
            mp.inputs['Scale'].default_value = (scale * 0.05, scale * 4, scale * 4)
            L.new(mp.outputs['Vector'], n.inputs['Vector']); L.new(n.outputs['Fac'], ramp.inputs['Fac'])
            ramp.color_ramp.elements[0].position = 0.35; ramp.color_ramp.elements[1].position = 0.65
            ramp.color_ramp.elements[0].color = tuple(v * 0.9 for v in base[:3]) + (1,)
            ramp.color_ramp.elements[1].color = tuple(min(1, v * 1.08) for v in base[:3]) + (1,)
        else:
            n = N.new('ShaderNodeTexNoise')
            sc, det, lo, hi, k0, k1 = {
                'fabric': (180.0, 2.0, 0.42, 0.58, 0.85, 1.08),
                'carpet': (260.0, 4.0, 0.3, 0.7, 0.8, 1.1),
                'concrete': (7.0, 9.0, 0.3, 0.75, 0.78, 1.12),
                'paper': (90.0, 2.0, 0.45, 0.55, 0.96, 1.02),
                'plastic': (40.0, 2.0, 0.45, 0.55, 0.95, 1.03),
                'plaster': (14.0, 6.0, 0.35, 0.68, 0.9, 1.06),
            }.get(kind, (20.0, 4.0, 0.4, 0.6, 0.9, 1.05))
            n.inputs['Scale'].default_value = sc; n.inputs['Detail'].default_value = det
            L.new(mp.outputs['Vector'], n.inputs['Vector']); L.new(n.outputs['Fac'], ramp.inputs['Fac'])
            ramp.color_ramp.elements[0].position = lo; ramp.color_ramp.elements[1].position = hi
            ramp.color_ramp.elements[0].color = tuple(v * k0 for v in base[:3]) + (1,)
            ramp.color_ramp.elements[1].color = tuple(min(1, v * k1) for v in base[:3]) + (1,)
        col_out = ramp.outputs['Color']
    if col_out is not None:
        L.new(col_out, b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = base
    if emit > 0:
        if image:
            L.new(col_out, b.inputs['Emission Color'])
        else:
            b.inputs['Emission Color'].default_value = lin(emit_color or hexstr)
        b.inputs['Emission Strength'].default_value = emit
    _mats[key] = m
    return m


def paint(o, m):
    if isinstance(m, str):
        m = mat(m)
    o.data.materials.clear(); o.data.materials.append(m)
    return o


# ------------------------------------------------------------------------------------------------ primitives
def _finish(o, m, name, bevel=0.0, segs=2, smooth=True):
    o.name = name or o.name
    paint(o, m)
    if bevel > 0:
        b = o.modifiers.new('bev', 'BEVEL'); b.width = bevel; b.segments = segs; b.limit_method = 'ANGLE'
        b.harden_normals = False
    if smooth:
        try:
            o.data.shade_smooth_by_angle = True
        except Exception:
            pass
    return o


def box(name, size, loc, m, rot=(0, 0, 0), bevel=0.01, segs=2):
    """A box size (x, y, z) centred at loc, turned by rot (radians), with rounded edges."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(o, m, name, bevel, segs)


def cyl(name, r, depth, loc, m, rot=(0, 0, 0), verts=24, bevel=0.004, r2=None):
    if r2 is None:
        bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=depth, vertices=verts, location=loc, rotation=rot)
    else:
        bpy.ops.mesh.primitive_cone_add(radius1=r, radius2=r2, depth=depth, vertices=verts, location=loc, rotation=rot)
    return _finish(bpy.context.active_object, m, name, bevel, 1)


def rod(name, a, b, r, m, verts=10):
    a, b = Vector(a), Vector(b); d = b - a
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d.length, vertices=verts, location=(a + b) / 2)
    o = bpy.context.active_object; o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return _finish(o, m, name)


def ball(name, r, loc, m, scale=(1, 1, 1), rot=(0, 0, 0), segs=20, rings=10):
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=loc, segments=segs, ring_count=rings)
    o = bpy.context.active_object; o.scale = scale; o.rotation_euler = rot
    return _finish(o, m, name)


def tube(name, pts, r, m, closed=False, res=4):
    """A round tube through pts (cables, rails, frames), as a mesh."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'
    cu.bevel_depth = r; cu.bevel_resolution = 2; cu.resolution_u = res; cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts) - 1)
    for p, q in zip(sp.bezier_points, pts):
        p.co = q; p.handle_left_type = p.handle_right_type = 'AUTO'
    sp.use_cyclic_u = closed
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object
    return _finish(o, m, name)


def plane(name, w, h, loc, rot, m):
    """A w x h quad (its own UVs 0..1, u along w, v up h), centred at loc; rot turns it from lying flat facing +Z."""
    bpy.ops.mesh.primitive_plane_add(size=1, location=loc, rotation=rot)
    o = bpy.context.active_object; o.scale = (w, h, 1)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return _finish(o, m, name, smooth=False)


def wall_plane(name, w, h, loc, facing, m):
    """A w x h quad standing upright, its front toward facing: '+X', '-X', '+Y', '-Y' (the room's open side is +X/-Y)."""
    rot = {'-Y': (math.pi / 2, 0, 0), '+Y': (math.pi / 2, 0, math.pi), '+X': (math.pi / 2, 0, math.pi / 2),
           '-X': (math.pi / 2, 0, -math.pi / 2)}[facing]
    return plane(name, w, h, loc, rot, m)


def screen(key, w, h, loc, facing, glow=2.0, tint='#ffffff'):
    """A screen that shows a real picture: world/rooms/screens/<key>.webp (or .png/.jpg). In Blender it glows with
    that picture so its light falls on the desk; in the GLB it is 'Screen_<key>', left out of the bake (the browser
    lays the picture on it, sharp)."""
    path = None
    for ext in ('.webp', '.png', '.jpg'):
        p = os.path.join(SCREENS, key + ext)
        if os.path.exists(p):
            path = p; break
    m = mat(tint, rough=0.25, emit=glow, image=path) if path else mat('#1b2330', rough=0.3, emit=glow * 0.4, emit_color='#5a7aa8')
    o = wall_plane('Screen_' + key, w, h, loc, facing, m)
    o['screen'] = key
    return o


def light(kind, name, loc, color, power, aim=None, **kw):
    """kind 'AREA' | 'POINT' | 'SPOT' | 'SUN'. aim: a direction the light points along. kw: size, size_y, shape,
    spot_size, spot_blend, shadow_soft_size ..."""
    d = bpy.data.lights.new(name, kind); d.color = lin(color)[:3]; d.energy = power
    for k, v in kw.items():
        setattr(d, k, v)
    o = bpy.data.objects.new(name, d); bpy.context.collection.objects.link(o); o.location = loc
    if aim is not None:
        o.rotation_euler = Vector(aim).normalized().to_track_quat('-Z', 'Y').to_euler()
    return o


def turn(objs, rz, pivot=(0, 0, 0)):
    """Turn objects about Z round pivot (the transform is applied)."""
    from mathutils import Matrix
    M = Matrix.Translation(pivot) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Translation(-Vector(pivot))
    for o in objs:
        o.matrix_world = M @ o.matrix_world
    return objs


def group(objs, grp):
    """Mark objects as one usable thing ('Thing_<key>') or the way out ('Exit')."""
    for o in objs:
        o['grp'] = grp
    return objs


def import_glb(path, loc=(0, 0, 0), rz=0.0, scale=1.0, m=None, mats=None):
    """Bring in a reference model (Henry's computer setup, Bruno's chair ...): its meshes, moved, turned and scaled,
    painted with m, or per mesh name with mats {name_part: material}. Returns the new mesh objects."""
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.context.scene.objects if o not in before]
    roots = [o for o in new if o.parent is None]
    from mathutils import Matrix
    M = Matrix.Translation(loc) @ Matrix.Rotation(rz, 4, 'Z') @ Matrix.Scale(scale, 4)
    for o in roots:
        o.matrix_world = M @ o.matrix_world
    bpy.context.view_layer.update()
    meshes = [o for o in new if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
        if mats:
            for part, mm in mats.items():
                if part in o.name:
                    paint(o, mm); break
            else:
                if m: paint(o, m)
        elif m:
            paint(o, m)
    for o in new:
        if o.type != 'MESH':
            bpy.data.objects.remove(o, do_unlink=True)
    return meshes


# ------------------------------------------------------------------------------------------------ bake and export
def _select(objs, active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def _join(objs, name):
    if len(objs) == 1:
        o = objs[0]
    else:
        _select(objs); bpy.ops.object.join(); o = bpy.context.active_object
    o.name = name; o.data.name = name
    return o


def _lin_of(m):
    """A material's base colour, linear RGB."""
    if m is None:
        return (0.3, 0.3, 0.3)
    if m.get('base'):
        return lin(m['base'])[:3]
    try:
        return tuple(m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value[:3])
    except Exception:
        return (0.3, 0.3, 0.3)


def _cut_edges(bake, tint, strength, exposure):
    """The faces the cutaway slices through (wall tops, the walls' open ends, the floor slab's front sides) see no
    light in the bake and came out black. Like the clean coloured edges of My Room in 3D, each gets a flat glow of its
    own material's colour under a soft ambient tint. Levels: top 1, wall ends 0.75, slab sides 0.45. Emission is
    scaled by 2^-exposure, so the edge reads the same whatever the room's exposure."""
    boxes = {}
    for o in bake:
        ws = [o.matrix_world @ v.co for v in o.data.vertices]
        if ws:
            boxes[o] = (min(p.x for p in ws), max(p.x for p in ws), min(p.y for p in ws), max(p.y for p in ws),
                        min(p.z for p in ws), max(p.z for p in ws))
    floors = [(o, b) for o, b in boxes.items() if b[5] <= 0.04 and b[4] < -0.005]
    if not floors:
        print('ROOM cut edges: no floor slab found, left as baked'); return
    fb = max(floors, key=lambda t: (t[1][1] - t[1][0]) * (t[1][3] - t[1][2]))[1]
    xmax, ymin = fb[1], fb[2]
    tall = [b[5] for b in boxes.values() if b[5] - b[4] > 1.8 and b[4] < 0.2]
    ztop = max(tall) if tall else None
    tl = lin(tint)[:3]
    mats, count = {}, 0

    def edge_mat(src, level):
        key = (src.name if src else '', level)
        if key not in mats:
            c = _lin_of(src)
            col = tuple(0.55 * a + 0.45 * b for a, b in zip(c, tl))
            m = bpy.data.materials.new('edge_%d' % len(mats)); m.use_nodes = True
            p = m.node_tree.nodes['Principled BSDF']
            p.inputs['Base Color'].default_value = (0, 0, 0, 1); p.inputs['Roughness'].default_value = 1.0
            p.inputs['Emission Color'].default_value = col + (1,)
            p.inputs['Emission Strength'].default_value = strength * level * 2 ** (-exposure)
            mats[key] = m
        return mats[key]

    for o, b in boxes.items():
        mw = o.matrix_world; nm = mw.to_3x3().inverted().transposed()
        slots = {}
        for p in o.data.polygons:
            n = (nm @ p.normal).normalized(); c = mw @ p.center
            level = None
            if ztop is not None and n.z > 0.5 and c.z >= ztop - 0.03:
                level = 1.0
            elif (n.x > 0.5 and c.x >= xmax - 0.03) or (n.y < -0.5 and c.y <= ymin + 0.03):
                level = 0.75 if c.z > 0.02 else 0.45
            if level is None:
                continue
            src = o.data.materials[p.material_index] if len(o.data.materials) else None
            em = edge_mat(src, level)
            if em.name not in slots:
                o.data.materials.append(em); slots[em.name] = len(o.data.materials) - 1
            p.material_index = slots[em.name]; count += 1
    print('ROOM cut edges: %d faces (room x <= %.2f, y >= %.2f, wall top %s)' % (count, xmax, ymin, '%.2f' % ztop if ztop else '-'))


def bake_room(rid, focus, exposure=0.0, look='AgX - Base Contrast', samples=None, size=None, preview=None,
              margin=0.006, bounces=6, edge_tint='#7a74c4', edge=0.6, sat=1.0):
    """Bake the scene's light into one atlas and write world/rooms/<rid>/room.glb + baked.webp (+ preview.png).
    edge_tint / edge: the cut edges' ambient colour and strength (_cut_edges; edge=0 leaves them as baked).
    sat: saturation of the scene-linear light before AgX (1 = as rendered)."""
    s = bpy.context.scene
    samples = samples or SAMPLES; size = size or SIZE
    out = os.path.join(OUT, rid); os.makedirs(out, exist_ok=True)
    print('ROOM %s built in %.0f s' % (rid, time.time() - T0))
    meshes = [o for o in s.objects if o.type == 'MESH' and not o.name.startswith('__')]
    # every object its own mesh data, modifiers applied (shared data would share UVs and overlap in the atlas)
    _select(meshes)
    bpy.ops.object.make_single_user(object=True, obdata=True, material=False)
    bpy.ops.object.convert(target='MESH')
    meshes = [o for o in s.objects if o.type == 'MESH' and not o.name.startswith('__')]
    screens = [o for o in meshes if o.get('screen')]
    bake = [o for o in meshes if not o.get('screen')]
    if edge > 0:
        _cut_edges(bake, edge_tint, edge, exposure)
    for o in bake:
        while o.data.uv_layers:
            o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.uv_layers.new(name='bake')
    # one atlas for all: unwrap every object together, even texel density, pack
    t = time.time()
    _select(bake)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')
    print('ROOM %s unwrapped %d objects in %.0f s' % (rid, len(bake), time.time() - t))
    # the target image on every material of the baked objects
    img = bpy.data.images.new('bake_' + rid, size, size, alpha=False, float_buffer=True)
    used = {m for o in bake for m in o.data.materials if m}
    for m in used:
        m.use_nodes = True
        n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.name = '__bake'; n.image = img
        for x in m.node_tree.nodes:
            x.select = False
        n.select = True; m.node_tree.nodes.active = n
    s.cycles.samples = samples
    s.cycles.max_bounces = bounces; s.cycles.diffuse_bounces = bounces; s.cycles.glossy_bounces = 1
    s.cycles.transmission_bounces = 2; s.cycles.transparent_max_bounces = 4
    try:
        s.cycles.use_denoising = False
    except Exception:
        pass
    b = s.render.bake
    b.target = 'IMAGE_TEXTURES'; b.margin = 12; b.use_clear = True
    try:
        b.margin_type = 'EXTEND'
    except Exception:
        pass
    b.use_pass_direct = True; b.use_pass_indirect = True
    b.use_pass_diffuse = True; b.use_pass_emit = True; b.use_pass_glossy = False; b.use_pass_transmission = True
    _select(bake)
    t = time.time()
    print('ROOM %s baking %d objects, %d verts, %d px, %d samples' % (rid, len(bake), sum(len(o.data.vertices) for o in bake), size, samples))
    bpy.ops.object.bake(type='COMBINED')
    print('ROOM %s baked in %.0f s' % (rid, time.time() - t))
    # denoise and grade through the compositor (AgX, exposure), written as the atlas
    path = os.path.join(out, 'baked.webp')
    _develop(img, path, exposure, look, size, sat)
    # the GLB: one plain material for the baked nodes (the browser puts the atlas on), the screens keep theirs
    base = bpy.data.materials.new('baked')
    for o in bake:
        o.data.materials.clear(); o.data.materials.append(base)
    for o in screens:
        key = o['screen']; sm = bpy.data.materials.new('screen_' + key)
        o.data.materials.clear(); o.data.materials.append(sm)
        o.name = 'Screen_' + key
    groups = {}
    for o in bake:
        groups.setdefault(o.get('grp', 'Static'), []).append(o)
    nodes = {}
    for g, objs in groups.items():
        o = _join(objs, g)
        if 'grp' in o:
            del o['grp']
        nodes[g] = o
        _select([o])
        if g == 'Static':
            s.cursor.location = (0, 0, 0); bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
        elif g != 'Exit' or not o.get('hinge'):
            bpy.ops.object.origin_set(type='ORIGIN_GEOMETRY', center='BOUNDS')
    fo = bpy.data.objects.new('Focus', None); s.collection.objects.link(fo); fo.location = focus
    for o in list(s.objects):
        if o.type in ('LIGHT', 'CAMERA') or o.name.startswith('__'):
            bpy.data.objects.remove(o, do_unlink=True)
    for g in sorted(nodes):
        o = nodes[g]; ws = [o.matrix_world @ v.co for v in o.data.vertices]
        lo = [min(w.x for w in ws), min(w.z for w in ws), min(-w.y for w in ws)]
        hi = [max(w.x for w in ws), max(w.z for w in ws), max(-w.y for w in ws)]
        print('ROOM %s %-16s min (%.2f, %.2f, %.2f) max (%.2f, %.2f, %.2f) verts %d' % (rid, g, *lo, *hi, len(ws)))
    glb = os.path.join(out, 'room.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', export_yup=True, export_apply=True, export_normals=False,
                              export_texcoords=True, export_vertex_color='NONE', export_materials='EXPORT',
                              export_image_format='NONE', export_lights=False, export_cameras=False, export_extras=True,
                              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
                              export_draco_position_quantization=14, export_draco_texcoord_quantization=14)
    print('ROOM %s wrote %s %d KB and %s %d KB' % (rid, glb, os.path.getsize(glb) // 1024, path, os.path.getsize(path) // 1024))
    if preview or (preview is None and os.environ.get('ROOM_PREVIEW') == '1'):
        _preview(rid, Vector(focus), path, out)
    print('ROOM %s done in %.0f s' % (rid, time.time() - T0))


def _develop(img, path, exposure, look, size, sat=1.0):
    """The raw bake (linear, noisy) -> OIDN denoise -> (saturation) -> AgX -> webp, through the compositor."""
    s = bpy.context.scene
    s.render.engine = 'BLENDER_WORKBENCH'
    s.render.resolution_x = s.render.resolution_y = size; s.render.resolution_percentage = 100
    s.render.use_compositing = True; s.render.use_sequencer = False
    s.view_settings.view_transform = 'AgX'
    try:
        s.view_settings.look = look
    except Exception:
        s.view_settings.look = 'None'
    s.view_settings.exposure = exposure; s.view_settings.gamma = 1.0
    cam = bpy.data.objects.new('__devcam', bpy.data.cameras.new('__devcam')); s.collection.objects.link(cam); s.camera = cam
    cam.location = (0, 0, -500)                                                     # looks at nothing: the scene pass is empty
    s.use_nodes = True
    nt = s.node_tree; nt.nodes.clear()
    i = nt.nodes.new('CompositorNodeImage'); i.image = img
    d = nt.nodes.new('CompositorNodeDenoise')
    try:
        d.use_hdr = True; d.prefilter = 'ACCURATE'
    except Exception:
        pass
    c = nt.nodes.new('CompositorNodeComposite')
    nt.links.new(i.outputs['Image'], d.inputs['Image'])
    last = d.outputs['Image']
    if abs(sat - 1.0) > 1e-3:
        h = nt.nodes.new('CompositorNodeHueSat')
        try:
            h.inputs['Saturation'].default_value = sat
        except Exception:
            h.color_saturation = sat
        nt.links.new(last, h.inputs['Image']); last = h.outputs['Image']
    nt.links.new(last, c.inputs['Image'])
    st = s.render.image_settings; st.file_format = 'WEBP'; st.quality = 88; st.color_mode = 'RGB'
    s.render.filepath = path
    t = time.time()
    bpy.ops.render.render(write_still=True)
    if os.path.exists(path + '.webp'):
        os.replace(path + '.webp', path)
    s.use_nodes = False
    s.render.engine = 'CYCLES'
    bpy.data.objects.remove(cam, do_unlink=True)
    print('ROOM developed (denoise, sat %.2f, AgX %s, exposure %+.2f) in %.0f s' % (sat, look, exposure, time.time() - t))


def _preview(rid, focus, atlas, out):
    """The orbit camera's view (Room.js: azimuth 45 deg, elevation 0.46 rad, 30 deg lens), unlit like the browser."""
    import numpy as np
    s = bpy.context.scene
    tex = bpy.data.images.load(atlas)
    pm = bpy.data.materials.new('__pv'); pm.use_nodes = True; nt = pm.node_tree; nt.nodes.clear()
    uv = nt.nodes.new('ShaderNodeUVMap'); uv.uv_map = 'bake'
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = tex
    e = nt.nodes.new('ShaderNodeEmission'); o_ = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(uv.outputs['UV'], t.inputs['Vector']); nt.links.new(t.outputs['Color'], e.inputs['Color']); nt.links.new(e.outputs[0], o_.inputs['Surface'])
    for o in s.objects:
        if o.type != 'MESH':
            continue
        if o.name.startswith('Screen_'):
            key = o.name[7:]; img = None
            for ext in ('.webp', '.png', '.jpg'):
                p = os.path.join(SCREENS, key + ext)
                if os.path.exists(p):
                    img = bpy.data.images.load(p, check_existing=True); break
            sm = bpy.data.materials.new('__pvs'); sm.use_nodes = True; snt = sm.node_tree; snt.nodes.clear()
            se = snt.nodes.new('ShaderNodeEmission'); so = snt.nodes.new('ShaderNodeOutputMaterial')
            if img:
                st = snt.nodes.new('ShaderNodeTexImage'); st.image = img; snt.links.new(st.outputs['Color'], se.inputs['Color'])
            snt.links.new(se.outputs[0], so.inputs['Surface'])
            o.data.materials.clear(); o.data.materials.append(sm)
        else:
            o.data.materials.clear(); o.data.materials.append(pm)
    s.world.node_tree.nodes['Background'].inputs[0].default_value = lin('#0c0b0b'); s.world.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    cam = bpy.data.objects.new('__cam', bpy.data.cameras.new('__cam')); s.collection.objects.link(cam)
    cam.data.sensor_fit = 'VERTICAL'; cam.data.angle_y = math.radians(30); cam.data.clip_end = 200
    pts = [o.matrix_world @ v.co for o in s.objects if o.type == 'MESH' for v in o.data.vertices]
    w = max(p.x for p in pts) - min(p.x for p in pts); d = max(p.y for p in pts) - min(p.y for p in pts)
    tan = math.tan(math.radians(15)); asp = 16 / 9
    dist = max(7.5 * max(1, (w + d) / 9), 3.9 * max(1, (w + d) / 9) / (tan * asp))
    th, ph = math.pi / 4, 0.46
    loc = focus + Vector((math.sin(th) * math.cos(ph), -math.cos(th) * math.cos(ph), math.sin(ph))) * dist
    cam.location = loc; cam.rotation_euler = (focus - loc).to_track_quat('-Z', 'Y').to_euler(); s.camera = cam
    s.render.engine = 'CYCLES'; s.cycles.samples = 8
    s.render.resolution_x, s.render.resolution_y, s.render.resolution_percentage = 1280, 720, 100
    s.view_settings.view_transform = 'Standard'; s.view_settings.look = 'None'; s.view_settings.exposure = 0
    s.render.image_settings.file_format = 'PNG'; s.render.image_settings.color_mode = 'RGB'
    os.makedirs(SHOTS, exist_ok=True)
    s.render.filepath = os.path.join(SHOTS, rid + '-blender.png')
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(s.render.filepath)
    px = np.array(img.pixels[:], np.float32).reshape(-1, 4)[:, :3]
    lum = px @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    inroom = lum > 0.09
    room = lum[inroom]
    mx, mn = px.max(1), px.min(1)
    pools = ((mx - mn) / np.maximum(mx, 1e-4) > 0.6) & (mx > 0.5)
    # My Room in 3D (night, the same measure on its own screenshot): median 61, p90 126, pools 0.12
    print('ROOM %s preview %s  room-median %.0f  p90 %.0f  pools %.3f  clipped %.2f%%' % (
        rid, s.render.filepath, np.median(room) * 255 if len(room) else 0, np.percentile(room, 90) * 255 if len(room) else 0,
        pools[inroom].mean() if inroom.any() else 0, (mx > 0.98).mean() * 100))
