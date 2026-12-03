"""interior_garage.py - the drone garage (door 'garage'): the NASA ULI flight-data logger workshop.

    bash tools/blender-scripts/room_run.sh interior_garage.py [draft]

Writes world/rooms/garage/room.glb + baked.webp through room_bake.py.
One story: a student builds and tests the logger for a fixed delta-wing drone. The drone lies on its work table with
the hatch open and the Pi Zero logger board and LiPo showing; the bench has the laptop with the logger page, a second
Pi Zero, the MAVLink radio, LiPo packs, a soldering station and a multimeter; the pegboard holds the hand tools.
Light: one soft warm key (a ceiling panel), daylight from the roll-up door's windows, the bench lamp. No coloured pools.
Nodes: Thing_drone (aircraft, its table), Thing_bench (bench and everything on it, laptop), Exit (side door),
Focus, Screen_site-garage (laptop), Screen_airfield (printout on the cork board), Static.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R                                                       # noqa: E402

PI = math.pi
rnd = random.Random(7)
X0, X1, Y0, Y1, H = -2.5, 2.5, -2.25, 2.25, 2.8
WT = 0.16

R.reset()
_bg = bpy.context.scene.world.node_tree.nodes['Background']
_bg.inputs[0].default_value = R.lin('#f3e2c8')
_bg.inputs[1].default_value = float(os.environ.get('GARAGE_FILL', '0.3'))
_turn = R.turn


def _tn(objs, rz, pivot=(0, 0, 0)):
    bpy.context.view_layer.update()
    return _turn(objs, rz, pivot)


R.turn = _tn
M = R.mat
box, cyl, rod, ball, tube = R.box, R.cyl, R.rod, R.ball, R.tube


class Grab:
    """Collect every object made inside the with-block."""
    def __enter__(s):
        s.before = set(bpy.context.scene.objects); return s

    def __exit__(s, *a):
        s.objs = [o for o in bpy.context.scene.objects if o not in s.before]


def torus(name, R1, r, loc, m, rot=(0, 0, 0), seg=24):
    bpy.ops.mesh.primitive_torus_add(location=loc, rotation=rot, major_radius=R1, minor_radius=r, major_segments=seg, minor_segments=8)
    return R._finish(bpy.context.active_object, m, name, 0, 1)


def slab(name, pts, z0, th, m, bevel=0.008):
    """A convex polygon (x, y) extruded up by th from z0."""
    bm = bmesh.new()
    lo = [bm.verts.new((x, y, z0)) for x, y in pts]
    hi = [bm.verts.new((x, y, z0 + th)) for x, y in pts]
    bm.faces.new(lo[::-1]); bm.faces.new(hi)
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    return R._finish(o, m, name, bevel, 2)


def peg_mat(base, hole, pitch=0.075):
    """Pegboard: base colour with a grid of dark round holes (object coordinates x and z)."""
    m = bpy.data.materials.new('peg'); m.use_nodes = True
    nt = m.node_tree; N = nt.nodes; L = nt.links
    b = N['Principled BSDF']; b.inputs['Roughness'].default_value = 0.8
    tc = N.new('ShaderNodeTexCoord'); sp = N.new('ShaderNodeSeparateXYZ'); L.new(tc.outputs['Object'], sp.inputs['Vector'])
    k = 2 * PI / pitch

    def mul(a):
        n = N.new('ShaderNodeMath'); n.operation = 'MULTIPLY'; n.inputs[1].default_value = k; L.new(a, n.inputs[0]); return n

    def sin(a):
        n = N.new('ShaderNodeMath'); n.operation = 'SINE'; L.new(a, n.inputs[0]); return n
    sx, sz = sin(mul(sp.outputs['X']).outputs[0]), sin(mul(sp.outputs['Z']).outputs[0])
    pr = N.new('ShaderNodeMath'); pr.operation = 'MULTIPLY'; L.new(sx.outputs[0], pr.inputs[0]); L.new(sz.outputs[0], pr.inputs[1])
    gt = N.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = 0.8; L.new(pr.outputs[0], gt.inputs[0])
    mx = N.new('ShaderNodeMix'); mx.data_type = 'RGBA'
    mx.inputs[6].default_value = R.lin(base); mx.inputs[7].default_value = R.lin(hole)
    L.new(gt.outputs[0], mx.inputs[0]); L.new(mx.outputs[2], b.inputs['Base Color'])
    m['base'] = base
    return m


def scale_about(objs, pivot, f):
    from mathutils import Matrix
    bpy.context.view_layer.update()
    Mx = Matrix.Translation(pivot) @ Matrix.Scale(f, 4) @ Matrix.Translation(-Vector(pivot))
    for o in objs:
        o.matrix_world = Mx @ o.matrix_world


def tilt_screen(o, a, rz=0.0):
    """Lean a wall_plane('-Y') screen back by a (top toward +Y), then turn it by rz."""
    o.rotation_euler = (PI / 2 - a, 0, rz)
    return o


# ------------------------------------------------------------------------------------------------ materials
floor_m = M('#bd9468', 0.7, kind='plastic')
wall_b = M('#e2d0b0', 0.9, kind='plaster', scale=1.0)
wall_l = M('#bf6a5c', 0.9, kind='plaster', scale=1.0)
skirt = M('#f4ece0', 0.6)
trim = M('#2b2d31', 0.6)
steel = M('#a5acb4', 0.45, kind='metal')
steel_d = M('#5d636b', 0.5, kind='metal')
dark = M('#26282c', 0.55)
black = M('#16171a', 0.5, kind='plastic')
rubber = M('#232427', 0.95)
birch = M('#dcb27a', 0.6, kind='wood', scale=1.2)
birch_d = M('#b98b55', 0.65, kind='wood', scale=1.2)
red = M('#d04a3e', 0.45)
red_d = M('#b13a31', 0.5, kind='plastic')
yellow = M('#efbf2a', 0.5)
white = M('#f1eee6', 0.45, kind='plastic')
cream = M('#ece4d4', 0.55, kind='plastic')
cardboard = M('#b99464', 0.9, kind='paper')
blue = M('#3e73b8', 0.5, kind='plastic')
green_pcb = M('#1f8a55', 0.4)
gold = M('#e0bd62', 0.35)
carbon = M('#2a2c31', 0.4, kind='plastic')
orange = M('#f0792a', 0.5)
cork = M('#bf8a52', 0.95, kind='plaster', scale=3.0)
peg = peg_mat('#c19a68', '#4a3520')
paper = M('#f4efe2', 0.9, kind='paper')
tote_g = M('#8d949c', 0.5, kind='plastic')

# ------------------------------------------------------------------------------------------------ shell
box('floor', (5.0, 4.5, 0.12), (0, 0, -0.06), floor_m, bevel=0.012)
box('wallB', (5.0 + WT, WT, H), (-WT / 2, Y1 + WT / 2, H / 2), wall_b, bevel=0.01)
box('wallL', (WT, 4.5 + WT, H), (X0 - WT / 2, WT / 2, H / 2), wall_l, bevel=0.01)
seam = M('#8f6c48', 0.8)
PH = 4.5 / 18
tones = [M(h, 0.7, kind='plastic') for h in ('#c29a6e', '#b78d61', '#c9a276', '#bb9367')]
for k in range(1, 19):                                  # 18 rows; the back row (k = 18) used to have no end seams or tones
    if k < 18:
        box('plank', (5.0, 0.008, 0.002), (0, Y0 + k * PH, 0.001), seam, bevel=0)
    ends = sorted(set(-2.2 + ((j + k * 2) % 5) * 1.0 + 0.3 for j in range(4)))
    for xe in ends:
        box('plankend', (0.008, PH, 0.002), (xe, Y0 + (k - 0.5) * PH, 0.001), seam, bevel=0)
    cuts = [X0] + ends + [X1]
    for n in range(len(cuts) - 1):                      # one board per run, each its own tone
        a, b = cuts[n] + 0.006, cuts[n + 1] - 0.006
        box('board', (b - a, PH - 0.012, 0.003), ((a + b) / 2, Y0 + (k - 0.5) * PH, 0.0025), tones[(k * 3 + n * 5) % 4], bevel=0)
box('baseB', (5.0, 0.02, 0.09), (0, Y1 - 0.01, 0.045), skirt, bevel=0.004)
box('baseL', (0.02, 4.5, 0.09), (X0 + 0.01, 0, 0.045), skirt, bevel=0.004)
box('__ceil', (5.1, 4.6, 0.05), (0, 0, H + 0.03), M('#efe6d6', 0.9), bevel=0)

# ------------------------------------------------------------------------------------------------ exit: side door
ex_y = -1.55
with Grab() as g:
    box('doorleaf', (0.05, 0.88, 2.0), (X0 + 0.045, ex_y, 1.02), cream, bevel=0.01)
    box('doorpanel', (0.012, 0.64, 0.78), (X0 + 0.075, ex_y, 1.5), M('#ddd3c0', 0.55, kind='plastic'), bevel=0.006)
    box('doorpanel', (0.012, 0.64, 0.78), (X0 + 0.075, ex_y, 0.55), M('#ddd3c0', 0.55, kind='plastic'), bevel=0.006)
    box('doorbar', (0.03, 0.5, 0.05), (X0 + 0.1, ex_y - 0.2, 1.0), steel, bevel=0.012)
    box('kick', (0.012, 0.8, 0.2), (X0 + 0.076, ex_y, 0.11), steel, bevel=0.003)
    for z in (0.35, 1.0, 1.7):
        cyl('hinge', 0.018, 0.1, (X0 + 0.07, ex_y + 0.46, z), dark, verts=10)
R.group(g.objs, 'Exit')
box('framev', (0.07, 0.06, 2.1), (X0 + 0.04, ex_y - 0.47, 1.05), trim, bevel=0.005)
box('framev', (0.07, 0.06, 2.1), (X0 + 0.04, ex_y + 0.47, 1.05), trim, bevel=0.005)
box('frameh', (0.07, 1.0, 0.07), (X0 + 0.04, ex_y, 2.1), trim, bevel=0.005)
box('mat', (0.7, 0.9, 0.018), (X0 + 0.5, ex_y, 0.009), M('#5b4a3a', 0.95, kind='carpet', scale=1.0), bevel=0.006)

# ------------------------------------------------------------------------------------------------ roll-up door (left wall)
ru0, ru1, rzh = -0.62, 1.62, 2.18
yc, wd = (ru0 + ru1) / 2, ru1 - ru0
dx = X0 + 0.04
sec = rzh / 5
panel = M('#e6dfd0', 0.5, kind='metal')
for k in range(5):
    z0 = k * sec
    if k == 3:
        box('railb', (0.05, wd, 0.06), (dx, yc, z0 + 0.03), panel, bevel=0.004)
        box('railt', (0.05, wd, 0.06), (dx, yc, z0 + sec - 0.03), panel, bevel=0.004)
        n = 5; ww = (wd - 0.1) / n
        for j in range(n + 1):
            box('stile', (0.05, 0.05, sec), (dx, ru0 + 0.025 + j * (wd - 0.05) / n, z0 + sec / 2), panel, bevel=0.004)
        for j in range(n):
            gl = box('glass', (0.012, ww - 0.04, sec - 0.14), (dx + 0.005, ru0 + 0.05 + (j + 0.5) * ww + 0.025, z0 + sec / 2),
                     M('#e9f1f7', 0.2, emit=1.6, emit_color='#f6f0e2'), bevel=0)
            gl.visible_shadow = False
    else:
        box('section', (0.05, wd, sec - 0.012), (dx, yc, z0 + sec / 2), panel, bevel=0.005)
        for j in range(4):
            box('emboss', (0.012, wd / 4 - 0.1, sec - 0.12), (dx + 0.03, ru0 + wd / 8 + j * wd / 4, z0 + sec / 2),
                M('#d8d0bf', 0.55, kind='metal'), bevel=0.004)
for y in (ru0 - 0.04, ru1 + 0.04):
    box('track', (0.07, 0.05, rzh + 0.1), (X0 + 0.05, y, (rzh + 0.1) / 2), steel, bevel=0.004)
box('tracktop', (0.12, wd + 0.2, 0.1), (X0 + 0.08, yc, rzh + 0.2), trim, bevel=0.005)
box('handle', (0.04, 0.16, 0.035), (dx + 0.04, yc, 0.34), steel_d, bevel=0.008)

# ------------------------------------------------------------------------------------------------ shelving (back-left corner)
sx0, sx1, sy0, sy1 = X0 + 0.03, X0 + 0.93, Y1 - 0.5, Y1 - 0.03
levels = [0.14, 0.62, 1.1, 1.58, 2.06]
for x in (sx0 + 0.02, sx1 - 0.02):
    for y in (sy0 + 0.02, sy1 - 0.02):
        box('post', (0.04, 0.04, 2.1), (x, y, 1.05), M('#566b84', 0.5, 0.0), bevel=0.006)
for z in levels:
    box('shelf', (sx1 - sx0, sy1 - sy0, 0.03), ((sx0 + sx1) / 2, (sy0 + sy1) / 2, z), M('#bcc2c8', 0.5, kind='metal'), bevel=0.006)
xm, ym = (sx0 + sx1) / 2, (sy0 + sy1) / 2
# level 0: two grey totes
box('tote', (0.38, 0.4, 0.3), (xm - 0.2, ym, levels[0] + 0.165), tote_g, bevel=0.025, segs=3)
box('lid', (0.4, 0.42, 0.04), (xm - 0.2, ym, levels[0] + 0.33), M('#6c737b', 0.5, kind='plastic'), bevel=0.014)
box('tote', (0.34, 0.4, 0.3), (xm + 0.2, ym, levels[0] + 0.165), tote_g, bevel=0.025, segs=3)
box('lid', (0.36, 0.42, 0.04), (xm + 0.2, ym, levels[0] + 0.33), M('#6c737b', 0.5, kind='plastic'), bevel=0.014)
# level 1: LiPo charging bag, charger
box('lipobag', (0.3, 0.2, 0.08), (sx0 + 0.25, ym, levels[1] + 0.055), M('#d6573f', 0.7, kind='fabric'), rot=(0, 0, math.radians(-6)), bevel=0.025, segs=3)
box('lipobagzip', (0.3, 0.012, 0.02), (sx0 + 0.25, ym - 0.04, levels[1] + 0.1), M('#7a2a1e', 0.6), rot=(0, 0, math.radians(-6)), bevel=0.003)
box('charger', (0.22, 0.17, 0.1), (sx0 + 0.65, ym, levels[1] + 0.065), black, bevel=0.014)
box('chargerface', (0.12, 0.004, 0.05), (sx0 + 0.65, ym - 0.087, levels[1] + 0.07), M('#a9c8a4', 0.3, emit=0.5), bevel=0)
# level 2: part bins
for k, c in enumerate(('#ece6d6', '#3e73b8', '#ece6d6')):
    box('bin', (0.26, 0.38, 0.2), (sx0 + 0.16 + k * 0.29, ym, levels[2] + 0.115), M(c, 0.5, kind='plastic'), bevel=0.014)
    box('binlabel', (0.12, 0.004, 0.04), (sx0 + 0.16 + k * 0.29, ym - 0.192, levels[2] + 0.17), M('#e0b83a', 0.6), bevel=0)
# level 3: drone spare props and a foam case
box('cardbox', (0.42, 0.4, 0.26), (sx0 + 0.25, ym, levels[3] + 0.145), cardboard, bevel=0.012)
box('tape', (0.43, 0.05, 0.004), (sx0 + 0.25, ym, levels[3] + 0.28), M('#d5b988', 0.5), bevel=0)
for k in range(5):
    box('prop', (0.32, 0.03, 0.006), (sx0 + 0.66, ym, levels[3] + 0.03 + k * 0.007), (carbon, orange)[k % 2], rot=(0, 0, math.radians(k * 15 - 30)), bevel=0)
# level 4: a coil of cable and a box
torus('coil', 0.11, 0.02, (sx0 + 0.22, ym, levels[4] + 0.05), orange, seg=20)
box('smallbox', (0.3, 0.3, 0.2), (sx0 + 0.65, ym, levels[4] + 0.115), M('#ece6d6', 0.6, kind='paper'), bevel=0.01)

# ------------------------------------------------------------------------------------------------ the bench (Thing_bench)
BX0, BX1, BD, BZ = -1.3, 1.45, 0.72, 0.92
bcx, bcy = (BX0 + BX1) / 2, Y1 - BD / 2
with Grab() as g:
    box('benchtop', (BX1 - BX0, BD, 0.05), (bcx, bcy, BZ - 0.025), birch, bevel=0.01, segs=3)
    for x in (BX0 + 0.05, BX1 - 0.05):
        for y in (bcy - 0.31, bcy + 0.31):
            box('benchleg', (0.06, 0.06, BZ - 0.05), (x, y, (BZ - 0.05) / 2), steel_d, bevel=0.008)
    box('benchshelf', (BX1 - BX0 - 0.1, BD - 0.1, 0.03), (bcx, bcy, 0.22), birch_d, bevel=0.006)
    box('apron', (BX1 - BX0, 0.02, 0.12), (bcx, bcy - BD / 2 + 0.01, BZ - 0.11), birch_d, bevel=0.004)
    # under the bench: toolbox, case with the spare flight batteries
    box('toolbox', (0.5, 0.28, 0.24), (-0.85, bcy, 0.355), red_d, bevel=0.02, segs=3)
    rod('tbhandle', (-1.05, bcy, 0.5), (-0.65, bcy, 0.5), 0.012, dark, 6)
    box('case', (0.55, 0.4, 0.2), (0.0, bcy + 0.03, 0.33), M('#2a2c31', 0.5, kind='plastic'), bevel=0.035, segs=3)
    for x in (-0.15, 0.15):
        box('latch', (0.05, 0.015, 0.045), (x, bcy - 0.18, 0.34), yellow, bevel=0)
    box('lipobox', (0.4, 0.4, 0.22), (0.85, bcy + 0.02, 0.34), M('#d6573f', 0.7, kind='fabric'), bevel=0.03, segs=3)
    # anti-static mat, Pi Zero, MAVLink radio, jumpers, USB lead
    mx, my = 0.0, 1.96
    lg = Grab().__enter__()
    box('antistat', (0.46, 0.32, 0.004), (mx, my, BZ + 0.002), M('#3a4a52', 0.8), bevel=0.001)
    pi = (mx - 0.1, my - 0.02, BZ + 0.012)
    box('pcb', (0.17, 0.08, 0.006), pi, green_pcb, rot=(0, 0, math.radians(-8)), bevel=0.002)
    box('soc', (0.03, 0.03, 0.006), (pi[0] + 0.01, pi[1], pi[2] + 0.006), black, rot=(0, 0, math.radians(-8)), bevel=0)
    box('hdr', (0.14, 0.012, 0.01), (pi[0] + 0.005, pi[1] + 0.028, pi[2] + 0.008), dark, rot=(0, 0, math.radians(-8)), bevel=0)
    for k in range(10):
        box('pin', (0.004, 0.004, 0.012), (pi[0] - 0.062 + k * 0.0125, pi[1] + 0.032 - k * 0.0018, pi[2] + 0.012), gold, bevel=0)
    box('sdslot', (0.03, 0.026, 0.004), (pi[0] - 0.088, pi[1] - 0.005, pi[2] + 0.005), steel, bevel=0)
    box('piled', (0.006, 0.004, 0.003), (pi[0] + 0.07, pi[1] - 0.03, pi[2] + 0.005), M('#143319', 0.4, emit=3.0, emit_color='#5fe08a'), bevel=0)
    rx = (mx + 0.14, my + 0.0, BZ + 0.015)
    box('radio', (0.1, 0.06, 0.022), rx, M('#2a2d33', 0.4, kind='plastic'), rot=(0, 0, math.radians(14)), bevel=0.005)
    box('radiolabel', (0.06, 0.03, 0.002), (rx[0], rx[1], rx[2] + 0.012), M('#4a7cc8', 0.5), rot=(0, 0, math.radians(14)), bevel=0)
    cyl('sma', 0.007, 0.03, (rx[0] + 0.05, rx[1] + 0.012, rx[2]), gold, rot=(0, PI / 2, math.radians(14)), verts=10)
    rod('antenna', (rx[0] + 0.065, rx[1] + 0.015, rx[2]), (rx[0] + 0.1, rx[1] + 0.07, rx[2] + 0.17), 0.007, M('#1b1c1f', 0.5), 8)
    ball('antennatip', 0.009, (rx[0] + 0.1, rx[1] + 0.07, rx[2] + 0.17), M('#1b1c1f', 0.5))
    tube('jumper', [(pi[0] + 0.07, pi[1] + 0.03, pi[2] + 0.01), (mx + 0.04, my + 0.07, BZ + 0.03), (rx[0] - 0.03, rx[1] + 0.02, rx[2] + 0.01)], 0.0035, M('#d33a2a', 0.5))
    tube('jumper', [(pi[0] + 0.05, pi[1] + 0.03, pi[2] + 0.01), (mx + 0.03, my + 0.1, BZ + 0.02), (rx[0] - 0.02, rx[1] + 0.03, rx[2] + 0.01)], 0.0035, M('#e7b416', 0.5))
    tube('usb', [(pi[0] - 0.09, pi[1] - 0.03, pi[2] + 0.005), (mx - 0.28, my - 0.12, BZ + 0.01), (mx - 0.38, my + 0.1, BZ + 0.01)], 0.0045, M('#1a1a1c', 0.5))
    lg.__exit__(); scale_about(lg.objs, (mx, my, BZ), 1.5)
    # LiPo packs
    for k in range(3):
        box('lipo', (0.12, 0.05, 0.034), (0.62, 1.76, BZ + 0.019 + k * 0.036), ('#3e73b8', '#d6573f', '#3e73b8')[k], rot=(0, 0, math.radians(rnd.uniform(-6, 6))), bevel=0.006)
        box('lipostrap', (0.02, 0.052, 0.036), (0.62 + 0.03, 1.76, BZ + 0.019 + k * 0.036), black, bevel=0)
    box('xt60', (0.02, 0.012, 0.014), (0.55, 1.76, BZ + 0.1), yellow, bevel=0.002)
    tube('lipoleads', [(0.55, 1.76, BZ + 0.05), (0.5, 1.72, BZ + 0.02), (0.38, 1.8, BZ + 0.01)], 0.004, M('#d33a2a', 0.5))
    # soldering station on the left
    sx_, sy_ = -1.02, 1.92
    box('solderbase', (0.12, 0.14, 0.05), (sx_, sy_, BZ + 0.025), M('#3a3d44', 0.4, kind='plastic'), bevel=0.014)
    box('soldercoil', (0.03, 0.03, 0.06), (sx_ + 0.02, sy_ - 0.02, BZ + 0.08), steel, bevel=0.005)
    rod('ironbody', (sx_ + 0.04, sy_ + 0.02, BZ + 0.1), (sx_ + 0.2, sy_ - 0.12, BZ + 0.045), 0.012, M('#e07a2a', 0.5), 10)
    rod('irontip', (sx_ + 0.2, sy_ - 0.12, BZ + 0.045), (sx_ + 0.245, sy_ - 0.165, BZ + 0.03), 0.004, steel_d, 6)
    cyl('solderspool', 0.05, 0.05, (-0.78, 2.1, BZ + 0.025), M('#c4c8cd', 0.4), verts=18)
    cyl('solderwire', 0.042, 0.032, (-0.78, 2.1, BZ + 0.027), M('#e2e5e9', 0.3), verts=18)
    tube('ironcord', [(sx_ + 0.06, sy_ + 0.06, BZ + 0.03), (sx_ + 0.0, sy_ + 0.18, BZ + 0.01), (-0.6, 2.2, BZ + 0.01)], 0.004, dark)
    # multimeter, mug, screwdrivers
    box('meter', (0.09, 0.17, 0.035), (-0.5, 1.82, BZ + 0.018), yellow, rot=(0, 0, math.radians(18)), bevel=0.012)
    box('meterscr', (0.06, 0.05, 0.004), (-0.5, 1.86, BZ + 0.036), M('#a9bba0', 0.3), rot=(0, 0, math.radians(18)), bevel=0)
    cyl('dial', 0.025, 0.012, (-0.505, 1.79, BZ + 0.04), black, verts=14)
    cyl('mug', 0.04, 0.1, (1.28, 2.1, BZ + 0.05), M('#f1ede2', 0.4), verts=18)
    torus('mughandle', 0.025, 0.007, (1.33, 2.1, BZ + 0.05), M('#f1ede2', 0.4), rot=(PI / 2, 0, 0), seg=12)
    for k in range(4):
        rod('screwdr', (-0.35 + k * 0.032, 1.6, BZ + 0.012), (-0.35 + k * 0.032, 1.78, BZ + 0.012), 0.009, (red, yellow, blue, orange)[k], 8)
    # helping hands with a magnifier at the left end
    box('hhbase', (0.1, 0.1, 0.012), (-1.2, 1.7, BZ + 0.006), steel, bevel=0.003)
    rod('hharm', (-1.2, 1.7, BZ), (-1.2, 1.7, BZ + 0.2), 0.006, steel, 6)
    cyl('lens', 0.045, 0.01, (-1.2, 1.7, BZ + 0.21), M('#d3e4f0', 0.1), rot=(PI / 2.4, 0, 0), verts=20)
    torus('lensring', 0.045, 0.006, (-1.2, 1.7, BZ + 0.21), black, rot=(PI / 2.4, 0, 0), seg=20)
R.group(g.objs, 'Thing_bench')

# laptop with the logger page (its own loose parts, grouped with the bench): lid, base and the real screen
lp = (0.95, 1.8)
with Grab() as g:
    lapm = M('#b7bcc4', 0.35, 0.0, kind='plastic')
    box('lapbase', (0.34, 0.24, 0.018), (lp[0], lp[1], BZ + 0.009), lapm, bevel=0.006)
    box('lapkeys', (0.29, 0.1, 0.004), (lp[0], lp[1] - 0.03, BZ + 0.02), black, bevel=0.001)
    box('lappad', (0.1, 0.06, 0.003), (lp[0], lp[1] - 0.09, BZ + 0.019), M('#9096a0', 0.4), bevel=0.001)
    a = math.radians(14)
    hy, hz = lp[1] + 0.12, BZ + 0.018
    LW, LH = 0.34, 0.225
    box('laplid', (LW, 0.012, LH + 0.02), (lp[0], hy + math.sin(a) * LH / 2 + 0.012, hz + math.cos(a) * LH / 2), lapm, rot=(-a, 0, 0), bevel=0.005)
    sc = R.screen('site-garage', LW - 0.03, LH - 0.025, (lp[0], hy - math.sin(a) * LH / 2 - 0.002, hz + math.cos(a) * LH / 2 + 0.004), '-Y', glow=1.6)
    tilt_screen(sc, a)
scale_about(g.objs, (lp[0], lp[1], BZ), 1.3)
R.turn(g.objs, 0.3, (lp[0], lp[1], 0))
R.group([o for o in g.objs if not o.get('screen')], 'Thing_bench')

# work lamp clamped to the bench's left end
lc = (-1.22, 2.05)
box('clamp', (0.06, 0.05, 0.08), (lc[0], lc[1], BZ + 0.04), dark, bevel=0.006)
box('lampbase', (0.08, 0.08, 0.02), (lc[0], lc[1], BZ + 0.09), dark, bevel=0.004)
rod('lamparm1', (lc[0], lc[1], BZ + 0.1), (lc[0] + 0.12, lc[1] - 0.02, BZ + 0.55), 0.008, steel, 8)
rod('lamparm2', (lc[0] + 0.12, lc[1] - 0.02, BZ + 0.55), (lc[0] + 0.42, lc[1] - 0.04, BZ + 0.6), 0.008, steel, 8)
cyl('shade', 0.08, 0.1, (lc[0] + 0.46, lc[1] - 0.045, BZ + 0.58), M('#e8e2d2', 0.4), rot=(0, PI / 2.3, 0), verts=22, r2=0.035)
ball('bulb', 0.03, (lc[0] + 0.46, lc[1] - 0.045, BZ + 0.54), M('#ffe2b0', 0.3, emit=12.0, emit_color='#ffe2b0')).visible_shadow = False

# ------------------------------------------------------------------------------------------------ pegboard and cork board
PX0, PX1, PZ0, PZ1 = -1.32, 1.1, 1.22, 2.3
pcx, pcz = (PX0 + PX1) / 2, (PZ0 + PZ1) / 2
PY = Y1 - 0.022
box('pegboard', (PX1 - PX0, 0.012, PZ1 - PZ0), (pcx, PY, pcz), peg, bevel=0.002)
for z in (PZ0 - 0.015, PZ1 + 0.015):
    box('pegframe', (PX1 - PX0 + 0.06, 0.03, 0.03), (pcx, Y1 - 0.025, z), birch_d, bevel=0.006)
for x in (PX0 - 0.015, PX1 + 0.015):
    box('pegframe', (0.03, 0.03, PZ1 - PZ0), (x, Y1 - 0.025, pcz), birch_d, bevel=0.006)
ty = PY - 0.012
for k in range(6):                                  # screwdrivers, row
    x = -1.22 + k * 0.075
    cyl('sdh', 0.015, 0.1, (x, ty, 2.08), (red, yellow, blue, orange, red, yellow)[k], verts=10)
    rod('sds', (x, ty, 2.03), (x, ty, 1.84), 0.004, steel, 6)
for k in range(2):                                  # pliers and cutters
    for s_ in (-1, 1):
        rod('pl', (-0.7 + k * 0.14 + s_ * 0.013, ty, 1.72), (-0.7 + k * 0.14 + s_ * 0.004, ty, 2.06), 0.008, (red_d, yellow)[k], 8)
    box('plhead', (0.034, 0.012, 0.055), (-0.7 + k * 0.14, ty, 2.08), steel, bevel=0.003)
for k in range(3):                                  # open-end wrenches
    x = -0.38 + k * 0.09; L_ = 0.34 - k * 0.05
    box('wrench', (0.02, 0.006, L_), (x, ty, 2.1 - L_ / 2), steel, bevel=0.002)
    torus('wrenchhead', 0.017, 0.007, (x, ty, 2.1 + 0.02), steel, rot=(PI / 2, 0, 0), seg=14)
for k in range(7):                                  # hex keys
    rod('hex', (-0.04 + k * 0.022, ty, 1.85), (-0.04 + k * 0.022, ty, 1.85 + 0.12 + 0.012 * k), 0.004, steel_d, 6)
rod('hammerh', (0.4, ty, 1.7), (0.4, ty, 2.15), 0.014, birch_d, 8)
box('hammerhead', (0.11, 0.032, 0.045), (0.4, ty, 2.17), dark, bevel=0.008)
box('tapeb', (0.09, 0.04, 0.07), (0.7, ty, 1.95), yellow, bevel=0.014)
torus('tapecoil', 0.04, 0.012, (0.92, ty, 1.95), M('#3a8a4a', 0.5), rot=(PI / 2, 0, 0), seg=18)
box('zipbag', (0.1, 0.012, 0.14), (0.7, ty, 1.72), M('#dde2e6', 0.3), bevel=0.003)
for k in range(3):                                  # hanging parts bins
    box('hbin', (0.14, 0.09, 0.1), (-1.05 + k * 0.17, ty - 0.03, 1.45), (blue, yellow, red_d)[k], bevel=0.012, segs=3)
for k in range(4):                                  # files
    rod('file', (-0.45 + k * 0.045, ty, 1.35), (-0.45 + k * 0.045, ty, 1.55), 0.006, steel, 6)
    cyl('fileh', 0.012, 0.07, (-0.45 + k * 0.045, ty, 1.32), (carbon, birch_d, carbon, birch_d)[k], verts=10)
box('clipboard', (0.2, 0.01, 0.28), (0.45, ty, 1.46), birch_d, bevel=0.003)
box('clippaper', (0.17, 0.006, 0.24), (0.45, ty - 0.008, 1.46), paper, bevel=0)
box('drill', (0.05, 0.1, 0.17), (0.88, ty - 0.03, 1.45), blue, bevel=0.015, segs=3)
box('drillhead', (0.06, 0.12, 0.06), (0.88, ty - 0.03, 1.57), dark, bevel=0.015, segs=3)
# cork board right of it, with the flight-test airfield print
CX0, CX1, CZ0, CZ1 = 1.24, 1.98, 1.22, 2.3
box('cork', (CX1 - CX0, 0.02, CZ1 - CZ0), ((CX0 + CX1) / 2, Y1 - 0.02, (CZ0 + CZ1) / 2), cork, bevel=0.003)
for (x, z, w, h_) in [((CX0 + CX1) / 2, CZ1 + 0.01, CX1 - CX0 + 0.06, 0.03), ((CX0 + CX1) / 2, CZ0 - 0.01, CX1 - CX0 + 0.06, 0.03)]:
    box('corkframe', (w, 0.03, h_), (x, Y1 - 0.025, z), birch_d, bevel=0.005)
for x in (CX0 - 0.015, CX1 + 0.015):
    box('corkframe', (0.03, 0.03, CZ1 - CZ0), (x, Y1 - 0.025, (CZ0 + CZ1) / 2), birch_d, bevel=0.005)
cy_ = Y1 - 0.034
key, w, h_, x, z = 'airfield', 0.5, 0.34, (CX0 + CX1) / 2, 1.9
s = R.screen(key, w, h_, (x, cy_ - 0.001, z), '-Y', glow=0.12)
s.rotation_euler = (PI / 2, 0.04, 0)
for dxp in (-w / 2 + 0.02, w / 2 - 0.02):
    ball('pin', 0.009, (x + dxp, cy_ - 0.004, z + h_ / 2 - 0.02), red)
box('note', (0.14, 0.002, 0.18), (x - 0.12, cy_ - 0.003, 1.5), paper, rot=(0, -0.1, 0), bevel=0)
box('note', (0.14, 0.002, 0.18), (x + 0.14, cy_ - 0.003, 1.48), M('#f2d96a', 0.9, kind='paper'), rot=(0, 0.08, 0), bevel=0)

# ------------------------------------------------------------------------------------------------ tool cabinet at the right end of the bench
with Grab() as g:
    TCX, TCY = 1.98, Y1 - 0.27
    box('cabinet', (0.84, 0.5, 0.88), (TCX, TCY, 0.46), M('#c2493e', 0.4, kind='plastic'), bevel=0.025, segs=3)
    box('cabtop', (0.88, 0.54, 0.04), (TCX, TCY, 0.92), M('#4a4d54', 0.4, kind='plastic'), bevel=0.014, segs=3)
    for k in range(5):
        h_ = 0.14
        z = 0.12 + k * 0.165
        box('drawer', (0.76, 0.014, h_), (TCX, TCY - 0.253, z), M('#d85a4c', 0.4), bevel=0.012, segs=3)
        box('dlabel', (0.12, 0.004, 0.03), (TCX - 0.28, TCY - 0.262, z + 0.03), paper, bevel=0)
        box('dhandle', (0.36, 0.014, 0.02), (TCX, TCY - 0.268, z + 0.03), steel, bevel=0.006)
    for x in (TCX - 0.35, TCX + 0.35):
        cyl('wheel', 0.04, 0.03, (x, TCY - 0.18, 0.04), black, rot=(0, PI / 2, 0), verts=12)
        cyl('wheel', 0.04, 0.03, (x, TCY + 0.18, 0.04), black, rot=(0, PI / 2, 0), verts=12)
    box('tray', (0.3, 0.2, 0.04), (TCX - 0.2, TCY, 0.96), yellow, bevel=0.01)
    # a small plant
    cyl('pot', 0.06, 0.09, (TCX + 0.25, TCY, 0.985), M('#f1ede2', 0.5), verts=18, bevel=0.008, r2=0.048)
    for k in range(7):
        a_ = k * 2 * PI / 7
        ball('leaf', 0.045, (TCX + 0.25 + 0.04 * math.cos(a_), TCY + 0.04 * math.sin(a_), 1.07 + 0.02 * (k % 2)), M('#5f9a55', 0.6), scale=(1, 1, 1.5))
    ball('leaf', 0.05, (TCX + 0.25, TCY, 1.11), M('#74b068', 0.6), scale=(1, 1, 1.4))
R.group(g.objs, 'Static')

# ------------------------------------------------------------------------------------------------ the drone on its work table (Thing_drone)
TX, TY = 0.15, -0.25
TZ = 0.8
with Grab() as gt_:
    box('tabletop', (1.9, 1.1, 0.045), (TX, TY, TZ - 0.0225), birch, bevel=0.012, segs=3)
    box('tableapron', (1.8, 1.0, 0.08), (TX, TY, TZ - 0.085), birch_d, bevel=0.008)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box('tleg', (0.055, 0.055, TZ - 0.1), (TX + sx * 0.88, TY + sy * 0.49, (TZ - 0.1) / 2 + 0.08), steel_d, bevel=0.01)
            cyl('caster', 0.04, 0.03, (TX + sx * 0.88, TY + sy * 0.49, 0.04), black, rot=(0, PI / 2, 0), verts=14)
    for sy in (-1, 1):
        box('trail', (1.7, 0.04, 0.04), (TX, TY + sy * 0.49, 0.3), steel_d, bevel=0.006)
    box('tshelf', (1.72, 1.0, 0.025), (TX, TY, 0.3), birch_d, bevel=0.005)
    box('batterycrate', (0.4, 0.3, 0.18), (TX - 0.35, TY + 0.05, 0.4), M('#3a3d44', 0.5, kind='plastic'), bevel=0.03, segs=3)
    box('proptray', (0.36, 0.28, 0.06), (TX + 0.4, TY - 0.05, 0.345), M('#e9e3d3', 0.5, kind='plastic'), bevel=0.012)
with Grab() as ga:
    z0 = TZ + 0.06
    wing = [(TX, TY + 0.58), (TX + 0.66, TY - 0.2), (TX + 0.62, TY - 0.3), (TX - 0.62, TY - 0.3), (TX - 0.66, TY - 0.2)]
    for sx in (-1, 1):                                              # foam cradle blocks
        box('cradle', (0.1, 0.5, 0.06), (TX + sx * 0.26, TY - 0.05, TZ + 0.035), M('#4a82c4', 0.9, kind='fabric'), bevel=0.014, segs=3)
    slab('wing', wing, z0, 0.035, M('#f4f2ec', 0.35, kind='plastic'), bevel=0.012)
    for sx in (-1, 1):
        slab('elevon', [(TX + sx * 0.12, TY - 0.29), (TX + sx * 0.6, TY - 0.285), (TX + sx * 0.615, TY - 0.2), (TX + sx * 0.12, TY - 0.2)][::sx],
             z0 + 0.036, 0.006, red, bevel=0.002)
        slab('stripe', [(TX + sx * 0.28, TY + 0.28), (TX + sx * 0.4, TY + 0.1), (TX + sx * 0.46, TY + 0.1), (TX + sx * 0.34, TY + 0.28)][::sx],
             z0 + 0.036, 0.004, red, bevel=0.0015)
        box('winglet', (0.016, 0.16, 0.14), (TX + sx * 0.655, TY - 0.2, z0 + 0.1), red, rot=(0, sx * -0.12, 0), bevel=0.006)
    # fuselage pod with an open logger bay
    box('fuselage', (0.16, 0.56, 0.1), (TX, TY - 0.02, z0 + 0.075), M('#fbfaf5', 0.3, kind='plastic'), bevel=0.05, segs=4)
    ball('canopy', 0.05, (TX, TY + 0.2, z0 + 0.1), M('#33475c', 0.15), scale=(0.9, 2.0, 0.7))
    box('bay', (0.13, 0.26, 0.006), (TX, TY - 0.1, z0 + 0.126), M('#33363c', 0.6), bevel=0.002)
    box('baypcb', (0.05, 0.1, 0.005), (TX - 0.03, TY - 0.14, z0 + 0.131), green_pcb, bevel=0.001)
    box('baysoc', (0.02, 0.02, 0.004), (TX - 0.03, TY - 0.13, z0 + 0.1355), black, bevel=0)
    box('baypins', (0.006, 0.09, 0.008), (TX - 0.05, TY - 0.14, z0 + 0.134), gold, bevel=0)
    box('baysd', (0.02, 0.02, 0.003), (TX - 0.03, TY - 0.185, z0 + 0.1345), steel, bevel=0)
    box('bayled', (0.008, 0.008, 0.003), (TX - 0.015, TY - 0.105, z0 + 0.1345), M('#143319', 0.4, emit=3.0, emit_color='#5fe08a'), bevel=0)
    box('baylipo', (0.05, 0.12, 0.03), (TX + 0.035, TY - 0.07, z0 + 0.14), blue, bevel=0.005)
    box('baycover', (0.1, 0.22, 0.006), (TX + 0.19, TY - 0.0, z0 + 0.038), red, rot=(0, 0, 0.35), bevel=0.003)
    tube('baywire', [(TX - 0.02, TY - 0.11, z0 + 0.134), (TX + 0.005, TY - 0.09, z0 + 0.14), (TX + 0.03, TY - 0.11, z0 + 0.145)], 0.0035, M('#d33a2a', 0.5))
    rod('ant', (TX - 0.04, TY - 0.2, z0 + 0.13), (TX - 0.07, TY - 0.24, z0 + 0.36), 0.004, black, 6)
    rod('pitot', (TX, TY + 0.4, z0 + 0.06), (TX, TY + 0.54, z0 + 0.065), 0.005, steel, 6)
    box('fin', (0.012, 0.18, 0.12), (TX, TY - 0.28, z0 + 0.13), red, rot=(0.2, 0, 0), bevel=0.004)
    cyl('motor', 0.034, 0.07, (TX, TY - 0.38, z0 + 0.075), steel_d, rot=(PI / 2, 0, 0), verts=18)
    cyl('spinner', 0.03, 0.05, (TX, TY - 0.44, z0 + 0.075), orange, rot=(PI / 2, 0, 0), verts=18, r2=0.008)
    box('blade', (0.46, 0.008, 0.045), (TX, TY - 0.415, z0 + 0.075), carbon, rot=(0, 0.35, 0), bevel=0.003)
scale_about(ga.objs, (TX, TY, TZ), 1.45)
R.turn(ga.objs, math.radians(75), (TX, TY, 0))
R.group(gt_.objs + ga.objs, 'Thing_drone')

# ------------------------------------------------------------------------------------------------ floor and wall items
# stool at the bench
sp = (1.2, 1.15)
cyl('stoolseat', 0.18, 0.06, (sp[0], sp[1], 0.6), M('#d7a468', 0.6, kind='wood', scale=1.0), verts=32, bevel=0.025)
for k in range(3):
    a = k * 2 * PI / 3 + 0.4
    rod('stoolleg', (sp[0], sp[1], 0.58), (sp[0] + 0.19 * math.cos(a), sp[1] + 0.19 * math.sin(a), 0.01), 0.013, steel, 8)
torus('stoolring', 0.12, 0.008, (sp[0], sp[1], 0.28), steel, seg=20)
box('rug', (2.6, 2.0, 0.014), (0.2, -0.3, 0.007), M('#6f8f8c', 0.95, kind='carpet', scale=1.0), rot=(0, 0, math.radians(-4)), bevel=0.007)
CX_, CY_ = -0.95, -1.5
# the drone's carry case, open, with its spare props
box('casebase', (0.7, 0.45, 0.2), (CX_, CY_, 0.1), M('#2c2e34', 0.5, kind='plastic'), rot=(0, 0, math.radians(8)), bevel=0.05, segs=4)
box('casefoam', (0.62, 0.38, 0.04), (CX_, CY_, 0.19), M('#4a4e57', 0.95, kind='fabric'), rot=(0, 0, math.radians(8)), bevel=0.006)
box('casehandle', (0.2, 0.025, 0.03), (CX_, CY_ - 0.235, 0.14), steel, rot=(0, 0, math.radians(8)), bevel=0.008)
for k in range(2):
    box('caseprop', (0.34, 0.03, 0.008), (CX_, CY_ - 0.05 + k * 0.1, 0.215), (carbon, orange)[k], rot=(0, 0, math.radians(8 + k * 4)), bevel=0)
for xx in (CX_ - 0.17, CX_ + 0.17):
    box('caselatch', (0.05, 0.015, 0.05), (xx, CY_ - 0.225, 0.14), yellow, rot=(0, 0, math.radians(8)), bevel=0.003)

# ------------------------------------------------------------------------------------------------ light
# one soft warm key from the ceiling over the drone table
tz = 2.62
K = float(os.environ.get('GARAGE_KEY', '0.5'))
R.light('AREA', 'key', (0.1, 0.0, tz - 0.05), '#fff0dc', 130 * K, aim=(0, 0, -1), shape='RECTANGLE', size=3.4, size_y=2.8)
R.light('AREA', 'tube', (TX, TY, tz - 0.06), '#fff0dc', 30 * K, aim=(0, 0, -1), shape='RECTANGLE', size=1.2, size_y=0.4)
# daylight from the roll-up door's windows
R.light('AREA', 'window', (X0 + 0.12, yc, 1.7), '#fff3e2', 220 * K, aim=(1, 0.0, -0.25), shape='RECTANGLE', size=2.1, size_y=0.4)
# bench lamp
R.light('SPOT', 'worklamp', (lc[0] + 0.46, lc[1] - 0.045, BZ + 0.55), '#ffd9a0', 90 * K, aim=(0.55, 0.0, -1.0), spot_size=math.radians(100), spot_blend=0.8, shadow_soft_size=0.06)
# soft fill from the open corner
R.light('AREA', 'fill', (1.8, -1.6, 2.6), '#ffe6c8', 40 * K, aim=(-0.4, 0.5, -1), shape='SQUARE', size=2.6)

R.bake_room('garage', focus=(0.15, 0.55, 1.0), exposure=float(os.environ.get('ROOM_EXPO', '0.9')), sat=1.05, look='AgX - Base Contrast', edge_tint='#e0b89a', edge=0.6)
