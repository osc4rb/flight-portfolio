"""interior_garage.py - the drone garage (door 'garage', accent #e5373b): the flight-data logger workshop.

    bash tools/blender-scripts/room_run.sh interior_garage.py [draft]

Writes world/rooms/garage/room.glb + baked.webp through room_bake.py.
Nodes: Thing_drone (delta-wing aircraft on its table), Thing_bench (Pi Zero + MAVLink radio + laptop bench),
Thing_board (pegboard and corkboard), Exit (steel side door in the left wall), Focus, Screen_site-garage,
Screen_airfield, Screen_island, Screen_town, Static.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R                                                       # noqa: E402

PI = math.pi
rnd = random.Random(7)
RED = '#e5373b'
X0, X1, Y0, Y1, H = -2.5, 2.5, -2.25, 2.25, 2.8
WT = 0.16

R.reset()
bpy.context.scene.world.node_tree.nodes['Background'].inputs[0].default_value = R.lin('#1a2038')
bpy.context.scene.world.node_tree.nodes['Background'].inputs[1].default_value = float(os.environ.get('GARAGE_FILL', '0.015'))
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
concrete = M('#4c4a52', 0.85, kind='concrete', scale=1.0)
stain = M('#35302b', 0.3)
plaster = M('#4a5788', 0.9, kind='plaster', scale=1.0)
plaster_lo = M('#27304f', 0.85, kind='plaster', scale=1.0)
trim = M('#26282b', 0.6)
steel = M('#9aa0a7', 0.35, 0.9, kind='metal')
dark = M('#1b1c1f', 0.5)
black = M('#101113', 0.45, kind='plastic')
rubber = M('#17181a', 0.95)
wood = M('#9a5d28', 0.65, kind='wood', scale=1.5)
wood_d = M('#6b3d1c', 0.7, kind='wood', scale=1.5)
red = M(RED, 0.4)
red_d = M('#a8282c', 0.45, kind='plastic')
yellow = M('#e7b416', 0.5)
white = M('#e9e8e2', 0.45, kind='plastic')
cardboard = M('#a98558', 0.9, kind='paper')
blue_bin = M('#2f5fa5', 0.5, kind='plastic')
green_pcb = M('#16774a', 0.4)
gold = M('#d9b35a', 0.3, 0.9)
carbon = M('#202226', 0.35, kind='plastic')
orange = M('#f2711c', 0.5)
cork = M('#a56f3c', 0.95, kind='plaster', scale=3.0)
peg = peg_mat('#a8763a', '#1c1208')

# ------------------------------------------------------------------------------------------------ shell
box('floor', (5.0, 4.5, 0.12), (0, 0, -0.06), concrete, bevel=0.012)
box('wallB', (5.0 + WT, WT, H), (-WT / 2, Y1 + WT / 2, H / 2), plaster, bevel=0.01)
box('wallL', (WT, 4.5 + WT, H), (X0 - WT / 2, WT / 2, H / 2), plaster, bevel=0.01)
box('lowB', (5.0, 0.012, 1.0), (0, Y1 - 0.006, 0.5), plaster_lo, bevel=0.003)
box('lowL', (0.012, 4.5, 1.0), (X0 + 0.006, 0, 0.5), plaster_lo, bevel=0.003)
box('capB', (5.0, 0.02, 0.025), (0, Y1 - 0.01, 1.01), trim, bevel=0.004)
box('capL', (0.02, 4.5, 0.025), (X0 + 0.01, 0, 1.01), trim, bevel=0.004)
box('baseB', (5.0, 0.016, 0.1), (0, Y1 - 0.008, 0.05), trim, bevel=0.003)
box('baseL', (0.016, 4.5, 0.1), (X0 + 0.008, 0, 0.05), trim, bevel=0.003)
box('__ceil', (5.1, 4.6, 0.05), (0, 0, H + 0.03), M('#b9b4aa', 0.9), bevel=0)
for x in (-1.25, 1.25):
    box('joint', (0.012, 4.5, 0.002), (x, 0, 0.001), dark, bevel=0)
box('joint', (5.0, 0.012, 0.002), (0, -0.15, 0.001), dark, bevel=0)
for (x, y, rx, ry) in [(0.35, -0.7, 0.4, 0.28), (1.6, 0.2, 0.22, 0.16), (0.1, 1.2, 0.3, 0.17), (1.4, -1.5, 0.3, 0.2)]:
    o = cyl('stain', 1.0, 0.002, (x, y, 0.0015), stain, verts=20, bevel=0); o.scale = (rx, ry, 1)
    o.rotation_euler = (0, 0, rnd.uniform(0, PI))
# floor drain
box('drain', (0.24, 0.24, 0.006), (1.15, -0.9, 0.003), dark, bevel=0.002)
for k in range(5):
    box('slot', (0.17, 0.014, 0.004), (1.15, -0.96 + k * 0.03, 0.0062), black, bevel=0)

# ------------------------------------------------------------------------------------------------ exit: steel side door
ex_y = -1.55
with Grab() as g:
    box('doorleaf', (0.05, 0.88, 2.0), (X0 + 0.045, ex_y, 1.02), red, bevel=0.01)
    box('doorpanel', (0.012, 0.66, 0.78), (X0 + 0.075, ex_y, 1.5), red_d, bevel=0.006)
    box('doorpanel', (0.012, 0.66, 0.78), (X0 + 0.075, ex_y, 0.55), red_d, bevel=0.006)
    box('doorbar', (0.03, 0.5, 0.05), (X0 + 0.09, ex_y - 0.2, 1.0), steel, bevel=0.01)
    box('kick', (0.012, 0.8, 0.2), (X0 + 0.076, ex_y, 0.11), steel, bevel=0.003)
    for z in (0.35, 1.0, 1.7):
        cyl('hinge', 0.018, 0.1, (X0 + 0.07, ex_y + 0.46, z), dark, verts=10)
R.group(g.objs, 'Exit')
box('framev', (0.07, 0.06, 2.1), (X0 + 0.04, ex_y - 0.47, 1.05), trim, bevel=0.005)
box('framev', (0.07, 0.06, 2.1), (X0 + 0.04, ex_y + 0.47, 1.05), trim, bevel=0.005)
box('frameh', (0.07, 1.0, 0.07), (X0 + 0.04, ex_y, 2.1), trim, bevel=0.005)
box('exitlamp', (0.06, 0.34, 0.12), (X0 + 0.04, ex_y, 2.3), M('#2a0d0e', 0.4, emit=3.0, emit_color=RED), bevel=0.01)
box('mat', (0.7, 0.9, 0.018), (X0 + 0.5, ex_y, 0.009), rubber, bevel=0.006)
# fire extinguisher beside the door
cyl('extinguisher', 0.075, 0.38, (X0 + 0.1, -0.86, 0.22), red, verts=20, bevel=0.01)
cyl('extcap', 0.04, 0.08, (X0 + 0.1, -0.86, 0.45), dark, verts=14)
rod('hose', (X0 + 0.1, -0.86, 0.46), (X0 + 0.18, -0.8, 0.28), 0.01, rubber, 8)

# ------------------------------------------------------------------------------------------------ roll-up door (left wall)
ru0, ru1, rzh = -0.62, 1.62, 2.18
yc, wd = (ru0 + ru1) / 2, ru1 - ru0
dx = X0 + 0.04
sec = rzh / 5
panel = M('#a3abc6', 0.5, kind='metal')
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
                     M('#9ec3f3', 0.2, emit=2.6, emit_color='#9ec3f3'), bevel=0)
            gl.visible_shadow = False
    else:
        box('section', (0.05, wd, sec - 0.012), (dx, yc, z0 + sec / 2), panel, bevel=0.005)
        for j in range(4):
            box('emboss', (0.012, wd / 4 - 0.1, sec - 0.12), (dx + 0.03, ru0 + wd / 8 + j * wd / 4 + 0.0, z0 + sec / 2), M('#8a93b0', 0.55, kind='metal'), bevel=0.004)
for y in (ru0 - 0.04, ru1 + 0.04):
    box('track', (0.07, 0.05, rzh + 0.1), (X0 + 0.05, y, (rzh + 0.1) / 2), steel, bevel=0.004)
box('tracktop', (0.12, wd + 0.2, 0.1), (X0 + 0.08, yc, rzh + 0.2), trim, bevel=0.005)
box('handle', (0.04, 0.16, 0.035), (dx + 0.04, yc, 0.34), steel, bevel=0.008)
rod('rope', (dx + 0.05, ru1 - 0.15, 0.8), (dx + 0.06, ru1 - 0.15, 0.2), 0.006, M('#c9b995', 0.9), 6)
ball('knob', 0.03, (dx + 0.06, ru1 - 0.15, 0.17), M('#c9b995', 0.9))

# ------------------------------------------------------------------------------------------------ shelving (back-left corner)
sx0, sx1, sy0, sy1 = X0 + 0.03, X0 + 0.93, Y1 - 0.5, Y1 - 0.03
levels = [0.14, 0.62, 1.1, 1.58, 2.06]
for x in (sx0 + 0.02, sx1 - 0.02):
    for y in (sy0 + 0.02, sy1 - 0.02):
        box('post', (0.04, 0.04, 2.1), (x, y, 1.05), M('#3a5d8f', 0.5, 0.4), bevel=0.004)
for z in levels:
    box('shelf', (sx1 - sx0, sy1 - sy0, 0.03), ((sx0 + sx1) / 2, (sy0 + sy1) / 2, z), M('#7c828a', 0.4, 0.8, kind='metal'), bevel=0.004)
xm, ym = (sx0 + sx1) / 2, (sy0 + sy1) / 2
# level 0: totes
for i, y in enumerate((sy0 + 0.2, sy0 + 0.2)):
    pass
box('tote', (0.38, 0.42, 0.3), (xm - 0.2, ym - 0.0, levels[0] + 0.165), M('#26282c', 0.5, kind='plastic'), bevel=0.02)
box('lid', (0.4, 0.44, 0.04), (xm - 0.2, ym, levels[0] + 0.33), yellow, bevel=0.012)
box('tote', (0.34, 0.42, 0.3), (xm + 0.2, ym, levels[0] + 0.165), M('#26282c', 0.5, kind='plastic'), bevel=0.02)
box('lid', (0.36, 0.44, 0.04), (xm + 0.2, ym, levels[0] + 0.33), red, bevel=0.012)
# level 1: LiPo bags and chargers
for k in range(4):
    box('lipobag', (0.2, 0.14, 0.07), (sx0 + 0.15 + k * 0.2, ym + 0.02, levels[1] + 0.05 + (k % 2) * 0.0), M('#a52a22', 0.7, kind='fabric'),
        rot=(0, 0, math.radians(rnd.uniform(-9, 9))), bevel=0.02)
box('charger', (0.2, 0.16, 0.1), (sx0 + 0.25, ym - 0.05, levels[1] + 0.07 + 0.08), black, bevel=0.012)
g_ = box('chargerled', (0.05, 0.004, 0.012), (sx0 + 0.25, ym - 0.135, levels[1] + 0.2), M('#1a3a22', 0.4, emit=6.0, emit_color='#35ff7a'), bevel=0)
box('ammocan', (0.3, 0.17, 0.2), (sx0 + 0.65, ym, levels[1] + 0.115), M('#4b5a2c', 0.6), bevel=0.01)
# level 2: bins with parts
for k, c in enumerate(('#d4cdbc', '#2f5fa5', '#d4cdbc')):
    box('bin', (0.26, 0.38, 0.2), (sx0 + 0.16 + k * 0.29, ym, levels[2] + 0.115), M(c, 0.5, kind='plastic'), bevel=0.012)
    for j in range(3):
        box('part', (0.05, 0.05, 0.03), (sx0 + 0.1 + k * 0.29 + j * 0.06, ym, levels[2] + 0.23), rnd.choice([orange, carbon, steel, yellow]), bevel=0)
# level 3: prop bundles and box
box('cardbox', (0.42, 0.4, 0.26), (sx0 + 0.25, ym, levels[3] + 0.145), cardboard, bevel=0.008)
box('tape', (0.43, 0.05, 0.004), (sx0 + 0.25, ym, levels[3] + 0.28), M('#c9a877', 0.5), bevel=0)
for k in range(6):
    box('prop', (0.3, 0.025, 0.006), (sx0 + 0.66, ym, levels[3] + 0.03 + k * 0.007), (carbon, orange)[k % 2], rot=(0, 0, math.radians(k * 17 - 40)), bevel=0)
# level 4 (top): coiled cable, paint cans, drone box
torus('coil', 0.11, 0.02, (sx0 + 0.22, ym, levels[4] + 0.05), orange, seg=20)
for k in range(2):
    cyl('paint', 0.085, 0.19, (sx0 + 0.62 + k * 0.18, ym, levels[4] + 0.11), steel if k else M('#c9c3b2', 0.5), verts=16)
# red LED strip under the top shelf
box('ledstrip', (sx1 - sx0 - 0.1, 0.02, 0.012), (xm, sy0 + 0.05, levels[3] - 0.03),
    M('#300a0b', 0.4, emit=8.0, emit_color=RED), bevel=0).visible_shadow = False
# broom leaning by the shelving
rod('broom', (sx1 + 0.12, Y1 - 0.12, 0.2), (sx1 + 0.07, Y1 - 0.05, 1.5), 0.014, wood, 8)
box('broomhead', (0.34, 0.07, 0.07), (sx1 + 0.13, Y1 - 0.14, 0.1), dark, rot=(0, 0, math.radians(8)), bevel=0.01)

# ------------------------------------------------------------------------------------------------ the bench (Thing_bench)
BX0, BX1, BD, BZ = -1.3, 1.45, 0.72, 0.92
bcx, bcy = (BX0 + BX1) / 2, Y1 - BD / 2
with Grab() as g:
    box('benchtop', (BX1 - BX0, BD, 0.05), (bcx, bcy, BZ - 0.025), wood, bevel=0.008)
    for x in (BX0 + 0.05, bcx, BX1 - 0.05):
        for y in (bcy - 0.31, bcy + 0.31):
            box('benchleg', (0.06, 0.06, BZ - 0.05), (x, y, (BZ - 0.05) / 2), M('#2c3036', 0.5, 0.4), bevel=0.004)
    box('benchshelf', (BX1 - BX0 - 0.1, BD - 0.1, 0.03), (bcx, bcy, 0.22), wood_d, bevel=0.005)
    box('apron', (BX1 - BX0, 0.02, 0.12), (bcx, bcy - BD / 2 + 0.01, BZ - 0.11), wood_d, bevel=0.004)
    # under the bench: toolbox, battery case, carton
    box('toolbox', (0.5, 0.26, 0.24), (-0.85, bcy, 0.355), red_d, bevel=0.014)
    rod('tbhandle', (-1.05, bcy, 0.5), (-0.65, bcy, 0.5), 0.012, dark, 6)
    box('case', (0.55, 0.4, 0.2), (0.0, bcy + 0.03, 0.33), M('#121315', 0.5, kind='plastic'), bevel=0.03)
    for x in (-0.15, 0.15):
        box('latch', (0.05, 0.015, 0.045), (x, bcy - 0.18, 0.34), yellow, bevel=0)
    box('carton', (0.46, 0.5, 0.34), (0.85, bcy + 0.02, 0.4), cardboard, rot=(0, 0, math.radians(4)), bevel=0.008)
    # anti-static mat, Pi Zero and the MAVLink radio
    mx, my = 0.0, 1.96
    lg = Grab().__enter__()
    box('antistat', (0.46, 0.32, 0.004), (mx, my, BZ + 0.002), M('#22353a', 0.8), bevel=0.001)
    pi = (mx - 0.1, my - 0.02, BZ + 0.012)
    box('pcb', (0.17, 0.08, 0.006), pi, green_pcb, rot=(0, 0, math.radians(-8)), bevel=0.002)
    box('soc', (0.03, 0.03, 0.006), (pi[0] + 0.01, pi[1], pi[2] + 0.006), black, rot=(0, 0, math.radians(-8)), bevel=0)
    box('hdr', (0.14, 0.012, 0.01), (pi[0] + 0.005, pi[1] + 0.028, pi[2] + 0.008), dark, rot=(0, 0, math.radians(-8)), bevel=0)
    for k in range(10):
        box('pin', (0.004, 0.004, 0.012), (pi[0] - 0.062 + k * 0.0125, pi[1] + 0.032 - k * 0.0018, pi[2] + 0.012), gold, bevel=0)
    box('sdslot', (0.03, 0.026, 0.004), (pi[0] - 0.088, pi[1] - 0.005, pi[2] + 0.005), steel, bevel=0)
    box('piled', (0.006, 0.004, 0.003), (pi[0] + 0.07, pi[1] - 0.03, pi[2] + 0.005), M('#143319', 0.4, emit=8.0, emit_color='#3bff74'), bevel=0)
    # radio: black body, antenna, red LED
    rx = (mx + 0.14, my + 0.0, BZ + 0.015)
    box('radio', (0.1, 0.06, 0.022), rx, M('#14161a', 0.4, kind='plastic'), rot=(0, 0, math.radians(14)), bevel=0.005)
    box('radiolabel', (0.06, 0.03, 0.002), (rx[0], rx[1], rx[2] + 0.012), M('#3a6ac0', 0.5), rot=(0, 0, math.radians(14)), bevel=0)
    cyl('sma', 0.007, 0.03, (rx[0] + 0.05, rx[1] + 0.012, rx[2]), gold, rot=(0, PI / 2, math.radians(14)), verts=10)
    rod('antenna', (rx[0] + 0.065, rx[1] + 0.015, rx[2]), (rx[0] + 0.1, rx[1] + 0.07, rx[2] + 0.17), 0.007, M('#101113', 0.5), 8)
    ball('antennatip', 0.009, (rx[0] + 0.1, rx[1] + 0.07, rx[2] + 0.17), M('#101113', 0.5))
    box('radioled', (0.008, 0.008, 0.004), (rx[0] - 0.03, rx[1] - 0.012, rx[2] + 0.013), M('#330b0c', 0.4, emit=10.0, emit_color=RED), bevel=0)
    tube('jumper', [(pi[0] + 0.07, pi[1] + 0.03, pi[2] + 0.01), (mx + 0.04, my + 0.07, BZ + 0.03), (rx[0] - 0.03, rx[1] + 0.02, rx[2] + 0.01)], 0.0035, M('#d33a2a', 0.5))
    tube('jumper', [(pi[0] + 0.05, pi[1] + 0.03, pi[2] + 0.01), (mx + 0.03, my + 0.1, BZ + 0.02), (rx[0] - 0.02, rx[1] + 0.03, rx[2] + 0.01)], 0.0035, M('#e7b416', 0.5))
    tube('usb', [(pi[0] - 0.09, pi[1] - 0.03, pi[2] + 0.005), (mx - 0.28, my - 0.12, BZ + 0.01), (mx - 0.38, my + 0.1, BZ + 0.01)], 0.0045, M('#1a1a1c', 0.5))
    lg.__exit__(); scale_about(lg.objs, (mx, my, BZ), 1.5)
    # LiPo packs
    for k, (px, py, c) in enumerate([(0.55, 1.78, '#2a62b8'), (0.58, 1.78, '#c23a1a')]):
        pass
    for k in range(3):
        box('lipo', (0.12, 0.05, 0.034), (0.62, 1.76, BZ + 0.019 + k * 0.036), ('#2a62b8', '#c23a1a', '#2a62b8')[k], rot=(0, 0, math.radians(rnd.uniform(-6, 6))), bevel=0.006)
        box('lipostrap', (0.02, 0.052, 0.036), (0.62 + 0.03, 1.76, BZ + 0.019 + k * 0.036), M('#101113', 0.5), bevel=0)
    box('xt60', (0.02, 0.012, 0.014), (0.55, 1.76, BZ + 0.1), yellow, bevel=0.002)
    tube('lipoleads', [(0.55, 1.76, BZ + 0.05), (0.5, 1.72, BZ + 0.02), (0.38, 1.8, BZ + 0.01)], 0.004, M('#d33a2a', 0.5))
    # soldering station on the left
    sx_, sy_ = -1.02, 1.92
    box('solderbase', (0.12, 0.14, 0.05), (sx_, sy_, BZ + 0.025), M('#2a2d33', 0.4, kind='plastic'), bevel=0.012)
    box('soldercoil', (0.03, 0.03, 0.06), (sx_ + 0.02, sy_ - 0.02, BZ + 0.08), steel, bevel=0.005)
    rod('ironbody', (sx_ + 0.04, sy_ + 0.02, BZ + 0.1), (sx_ + 0.2, sy_ - 0.12, BZ + 0.045), 0.012, M('#d26a1c', 0.5), 10)
    g2 = rod('irontip', (sx_ + 0.2, sy_ - 0.12, BZ + 0.045), (sx_ + 0.245, sy_ - 0.165, BZ + 0.03), 0.004, M('#ff6a13', 0.3, emit=14.0, emit_color='#ff8a30'), 6)
    cyl('solderspool', 0.05, 0.05, (-0.78, 2.1, BZ + 0.025), M('#b5b8bd', 0.4, 0.8), verts=18)
    cyl('solderwire', 0.042, 0.032, (-0.78, 2.1, BZ + 0.027), M('#d6d9de', 0.3, 0.9), verts=18)
    tube('ironcord', [(sx_ + 0.06, sy_ + 0.06, BZ + 0.03), (sx_ + 0.0, sy_ + 0.18, BZ + 0.01), (-0.6, 2.2, BZ + 0.01)], 0.004, dark)
    # multimeter, mug, zip-tie pack, screwdrivers
    box('meter', (0.09, 0.17, 0.035), (-0.5, 1.82, BZ + 0.018), yellow, rot=(0, 0, math.radians(18)), bevel=0.01)
    box('meterscr', (0.06, 0.05, 0.004), (-0.5, 1.86, BZ + 0.036), M('#7f9a78', 0.3, emit=0.5), rot=(0, 0, math.radians(18)), bevel=0)
    cyl('dial', 0.025, 0.012, (-0.505, 1.79, BZ + 0.04), black, verts=14)
    cyl('mug', 0.04, 0.1, (1.28, 2.1, BZ + 0.05), M('#d9d4c4', 0.4), verts=18)
    torus('mughandle', 0.025, 0.007, (1.33, 2.1, BZ + 0.05), M('#d9d4c4', 0.4), rot=(PI / 2, 0, 0), seg=12)
    for k in range(4):
        rod('screwdr', (-0.35 + k * 0.032, 1.6, BZ + 0.012), (-0.35 + k * 0.032, 1.78, BZ + 0.012), 0.009, (red, yellow, blue_bin, orange)[k], 8)
    # helping hands with a magnifier at the left end
    box('hhbase', (0.1, 0.1, 0.012), (-1.2, 1.7, BZ + 0.006), steel, bevel=0.003)
    rod('hharm', (-1.2, 1.7, BZ), (-1.2, 1.7, BZ + 0.2), 0.006, steel, 6)
    cyl('lens', 0.045, 0.01, (-1.2, 1.7, BZ + 0.21), M('#bfd4e6', 0.1), rot=(PI / 2.4, 0, 0), verts=20)
    torus('lensring', 0.045, 0.006, (-1.2, 1.7, BZ + 0.21), black, rot=(PI / 2.4, 0, 0), seg=20)
    # power strip and cord on the wall edge
    box('strip', (0.5, 0.05, 0.05), (1.0, Y1 - 0.03, BZ + 0.18), M('#e4e2dc', 0.5), bevel=0.008)
    box('stripsw', (0.025, 0.01, 0.022), (0.8, Y1 - 0.06, BZ + 0.18), M('#2a0d0e', 0.4, emit=8.0, emit_color=RED), bevel=0)
R.group(g.objs, 'Thing_bench')

# laptop (its own group of loose parts, part of the bench): lid + base + the real screen
lp = (0.95, 1.8)
with Grab() as g:
    box('lapbase', (0.34, 0.24, 0.018), (lp[0], lp[1], BZ + 0.009), M('#8d9199', 0.35, 0.9, kind='metal'), bevel=0.006)
    box('lapkeys', (0.29, 0.1, 0.004), (lp[0], lp[1] - 0.03, BZ + 0.02), black, bevel=0.001)
    box('lappad', (0.1, 0.06, 0.003), (lp[0], lp[1] - 0.09, BZ + 0.019), M('#7b7f87', 0.4), bevel=0.001)
    a = math.radians(14)
    hy, hz = lp[1] + 0.12, BZ + 0.018
    LW, LH = 0.34, 0.225
    box('laplid', (LW, 0.012, LH + 0.02), (lp[0], hy + math.sin(a) * LH / 2 + 0.012, hz + math.cos(a) * LH / 2), M('#8d9199', 0.35, 0.9, kind='metal'), rot=(-a, 0, 0), bevel=0.005)
    sc = R.screen('site-garage', LW - 0.03, LH - 0.025, (lp[0], hy - math.sin(a) * LH / 2 - 0.002, hz + math.cos(a) * LH / 2 + 0.004), '-Y', glow=2.4)
    tilt_screen(sc, a)
scale_about(g.objs, (lp[0], lp[1], BZ), 1.25)
R.turn(g.objs, 0.3, (lp[0], lp[1], 0))
R.group([o for o in g.objs if not o.get('screen')], 'Thing_bench')

# warm work lamp clamped to the bench's left end
lc = (-1.22, 2.05)
box('clamp', (0.06, 0.05, 0.08), (lc[0], lc[1], BZ + 0.04), dark, bevel=0.006)
box('lampbase', (0.08, 0.08, 0.02), (lc[0], lc[1], BZ + 0.09), dark, bevel=0.004)
rod('lamparm1', (lc[0], lc[1], BZ + 0.1), (lc[0] + 0.12, lc[1] - 0.02, BZ + 0.55), 0.008, steel, 8)
rod('lamparm2', (lc[0] + 0.12, lc[1] - 0.02, BZ + 0.55), (lc[0] + 0.42, lc[1] - 0.04, BZ + 0.6), 0.008, steel, 8)
shade = cyl('shade', 0.08, 0.1, (lc[0] + 0.46, lc[1] - 0.045, BZ + 0.58), M('#2a2d31', 0.4, 0.6), rot=(0, PI / 2.3, 0), verts=22, r2=0.035)
ball('bulb', 0.03, (lc[0] + 0.46, lc[1] - 0.045, BZ + 0.54), M('#ffb05a', 0.3, emit=40.0, emit_color='#ffb868')).visible_shadow = False

# ------------------------------------------------------------------------------------------------ pegboard + corkboard (Thing_board)
PX0, PX1, PZ0, PZ1 = -1.32, 1.45, 1.22, 2.36
pcx, pcz = (PX0 + PX1) / 2, (PZ0 + PZ1) / 2
PY = Y1 - 0.022
with Grab() as g:
    box('pegboard', (PX1 - PX0, 0.012, PZ1 - PZ0), (pcx, PY, pcz), peg, bevel=0.002)
    for z in (PZ0 - 0.015, PZ1 + 0.015):
        box('pegframe', (PX1 - PX0 + 0.06, 0.03, 0.03), (pcx, Y1 - 0.025, z), wood_d, bevel=0.006)
    for x in (PX0 - 0.015, PX1 + 0.015):
        box('pegframe', (0.03, 0.03, PZ1 - PZ0), (x, Y1 - 0.025, pcz), wood_d, bevel=0.006)
    ty = PY - 0.012
    # hung tools
    for k in range(5):                                  # screwdrivers, rows
        x = -1.2 + k * 0.07
        cyl('sdh', 0.014, 0.1, (x, ty, 1.92), (red, yellow, blue_bin, orange, red)[k], rot=(0, 0, 0), verts=10)
        rod('sds', (x, ty, 1.87), (x, ty, 1.7), 0.004, steel, 6)
    for k in range(4):                                  # open-end wrenches
        x = -0.7 + k * 0.09; L_ = 0.34 - k * 0.04
        box('wrench', (0.018, 0.006, L_), (x, ty, 1.95 - L_ / 2 + 0.02), steel, bevel=0.002)
        torus('wrenchhead', 0.016, 0.007, (x, ty, 1.95 + 0.03), steel, rot=(PI / 2, 0, 0), seg=14)
    rod('hammerh', (-0.18, ty, 1.55), (-0.18, ty, 2.0), 0.013, wood, 8)
    box('hammerhead', (0.1, 0.03, 0.04), (-0.18, ty, 2.02), dark, bevel=0.006)
    for k in range(2):                                  # pliers
        for s_ in (-1, 1):
            rod('pl', (0.05 + k * 0.1 + s_ * 0.012, ty, 1.58), (0.05 + k * 0.1 + s_ * 0.004, ty, 1.88), 0.007, (red_d, yellow)[k], 8)
        box('plhead', (0.03, 0.01, 0.05), (0.05 + k * 0.1, ty, 1.9), steel, bevel=0.003)
    box('tape', (0.09, 0.04, 0.07), (0.4, ty, 1.66), yellow, bevel=0.012)
    torus('tapecoil', 0.04, 0.01, (0.62, ty, 1.62), M('#2f7a3a', 0.5), rot=(PI / 2, 0, 0), seg=18)
    torus('cablecoil', 0.07, 0.012, (0.88, ty, 1.7), orange, rot=(PI / 2, 0, 0), seg=20)
    for k in range(7):                                  # hex keys
        rod('hex', (-0.55 + k * 0.022, ty, 1.5), (-0.55 + k * 0.022, ty, 1.5 + 0.12 + 0.01 * k), 0.004, steel, 6)
    for k in range(2):                                  # spare props hung by the hub
        box('hprop', (0.28, 0.008, 0.03), (1.1, ty, 1.95 - k * 0.12), carbon, rot=(0, 0.25 - k * 0.5, 0), bevel=0.002)
        cyl('hub', 0.014, 0.012, (1.1, ty, 1.95 - k * 0.12), orange, rot=(PI / 2, 0, 0), verts=10)
    box('zipbag', (0.1, 0.012, 0.14), (1.25, ty, 1.7), M('#d4d8dc', 0.3), bevel=0.003)
    box('drill', (0.05, 0.1, 0.17), (-1.1, ty - 0.03, 1.5), M('#2f5fa5', 0.5), bevel=0.012)
    box('drillhead', (0.06, 0.12, 0.06), (-1.1, ty - 0.03, 1.62), dark, bevel=0.012)
    for k in range(3):                                  # hanging bins
        box('hbin', (0.14, 0.09, 0.1), (0.15 + k * 0.17, ty - 0.03, 1.4), (blue_bin, yellow, red_d)[k], bevel=0.008)
        for j in range(3):
            box('hbinpart', (0.03, 0.03, 0.025), (0.11 + k * 0.17 + j * 0.035, ty - 0.03, 1.46), rnd.choice([orange, carbon, steel]), bevel=0)
    for k in range(4):                                  # more screwdrivers and files
        rod('file', (-0.95 + k * 0.045, ty, 1.35), (-0.95 + k * 0.045, ty, 1.55), 0.006, steel, 6)
        cyl('fileh', 0.012, 0.07, (-0.95 + k * 0.045, ty, 1.32), (carbon, wood, carbon, wood)[k], verts=10)
    box('flash', (0.045, 0.045, 0.2), (-0.2, ty - 0.01, 1.42), orange, bevel=0.012)
    box('clipboard', (0.2, 0.01, 0.28), (0.9, ty, 2.12), wood_d, rot=(0, 0.06, 0), bevel=0.003)
    box('clippaper', (0.17, 0.006, 0.24), (0.9, ty - 0.008, 2.12), M('#efeadb', 0.9, kind='paper'), rot=(0, 0.06, 0), bevel=0)
    for k in range(3):                                  # prop pairs on hooks, big
        box('bigprop', (0.34, 0.01, 0.035), (-1.1 + k * 0.0, ty, 2.14 - k * 0.09), carbon, rot=(0, 0.2 - k * 0.2, 0), bevel=0.003)
    torus('headphones', 0.07, 0.012, (0.6, ty, 2.12), M('#1b1c1f', 0.6), rot=(PI / 2, 0, 0), seg=20)
    # corkboard right of it, over the red tool cabinet
    CX0, CX1, CZ0, CZ1 = 1.58, 2.42, 1.22, 2.3
    box('cork', (CX1 - CX0, 0.02, CZ1 - CZ0), ((CX0 + CX1) / 2, Y1 - 0.02, (CZ0 + CZ1) / 2), cork, bevel=0.003)
    for (x, z, w, h_) in [((CX0 + CX1) / 2, CZ1 + 0.01, CX1 - CX0 + 0.06, 0.03), ((CX0 + CX1) / 2, CZ0 - 0.01, CX1 - CX0 + 0.06, 0.03)]:
        box('corkframe', (w, 0.03, h_), (x, Y1 - 0.025, z), wood_d, bevel=0.005)
    for x in (CX0 - 0.015, CX1 + 0.015):
        box('corkframe', (0.03, 0.03, CZ1 - CZ0), (x, Y1 - 0.025, (CZ0 + CZ1) / 2), wood_d, bevel=0.005)
R.group(g.objs, 'Thing_board')
cy_ = Y1 - 0.034
prints = [('airfield', 0.4, 0.27, 1.82, 1.9, 0.07), ('island', 0.3, 0.2, 2.15, 1.55, -0.1), ('town', 0.32, 0.21, 1.78, 1.5, 0.05)]
board_objs = []
for key, w, h_, x, z, a in prints:
    s = R.screen(key, w, h_, (x, cy_ - 0.001, z), '-Y', glow=0.25)
    s.rotation_euler = (PI / 2, a, 0)
    for dxp in (-w / 2 + 0.02, w / 2 - 0.02):
        c = Vector((x + dxp * math.cos(a), cy_ - 0.004, z + dxp * math.sin(a) + h_ / 2 - 0.02))
        ball('pin', 0.008, c, red)
        board_objs.append(bpy.context.active_object)
R.group(board_objs, 'Thing_board')
# small paper note and a part sketch printout without text (plain paper)
box('note', (0.14, 0.002, 0.18), (2.28, cy_ - 0.003, 2.05), M('#f1ecd8', 0.9, kind='paper'), rot=(0, -0.12, 0), bevel=0)
R.group([bpy.context.active_object], 'Thing_board')

# ------------------------------------------------------------------------------------------------ red tool cabinet at right end of bench
with Grab() as g:
    TCX, TCY = 1.98, Y1 - 0.27
    box('cabinet', (0.84, 0.5, 0.88), (TCX, TCY, 0.46), M('#a8242a', 0.35, kind='plastic'), bevel=0.02, segs=3)
    box('cabtop', (0.88, 0.54, 0.04), (TCX, TCY, 0.92), M('#3a3d42', 0.4, 0.6), bevel=0.012, segs=3)
    box('cabrim', (0.9, 0.56, 0.02), (TCX, TCY, 0.94), M('#6a707a', 0.35, 0.8, kind='metal'), bevel=0.006)
    box('cablock', (0.03, 0.012, 0.05), (TCX + 0.3, TCY - 0.27, 0.8), steel, bevel=0.005)
    cyl('cabkey', 0.008, 0.01, (TCX + 0.3, TCY - 0.278, 0.8), dark, rot=(PI / 2, 0, 0), verts=10)
    for k in range(5):
        h_ = 0.14
        z = 0.12 + k * 0.165
        box('drawer', (0.76, 0.014, h_), (TCX, TCY - 0.253, z), M('#d23a3e', 0.35), bevel=0.012, segs=3)
        box('dlabel', (0.12, 0.004, 0.03), (TCX - 0.28, TCY - 0.262, z + 0.03), M('#efeadb', 0.8, kind='paper'), bevel=0)
        box('dhandle', (0.36, 0.014, 0.02), (TCX, TCY - 0.268, z + 0.03), steel, bevel=0.006)
    for x in (TCX - 0.35, TCX + 0.35):
        cyl('wheel', 0.04, 0.03, (x, TCY - 0.18, 0.04), black, rot=(0, PI / 2, 0), verts=12)
        cyl('wheel', 0.04, 0.03, (x, TCY + 0.18, 0.04), black, rot=(0, PI / 2, 0), verts=12)
    # on top: a small parts tray and a radio
    box('tray', (0.3, 0.2, 0.04), (TCX - 0.2, TCY, 0.96), yellow, bevel=0.008)
    box('worklight', (0.12, 0.08, 0.14), (TCX + 0.25, TCY + 0.05, 1.01), M('#e7b416', 0.45), bevel=0.014)
    box('worklightface', (0.1, 0.006, 0.1), (TCX + 0.25, TCY - 0.0, 1.01), M('#fff2c0', 0.3, emit=3.0, emit_color='#ffe9a8'), bevel=0)
R.group(g.objs, 'Static')

# ------------------------------------------------------------------------------------------------ the drone on its table (Thing_drone)
TX, TY = 0.15, -0.25
TZ = 0.8
with Grab() as g:
    # table: steel frame on casters, rubber mat, foam cradle
    box('tabletop', (1.4, 0.9, 0.04), (TX, TY, TZ - 0.02), M('#8d93a6', 0.4, 0.7, kind='metal'), bevel=0.01)
    box('tablemat', (1.3, 0.8, 0.008), (TX, TY, TZ + 0.004), M('#30333a', 0.9, kind='plastic'), bevel=0.003)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box('tleg', (0.05, 0.05, TZ - 0.1), (TX + sx * 0.65, TY + sy * 0.39, (TZ - 0.1) / 2 + 0.08), M('#3a5d8f', 0.4, 0.5), bevel=0.004)
            cyl('caster', 0.04, 0.03, (TX + sx * 0.65, TY + sy * 0.39, 0.04), black, rot=(0, PI / 2, 0), verts=14)
    for sy in (-1, 1):
        box('trail', (1.3, 0.04, 0.04), (TX, TY + sy * 0.39, 0.32), M('#3a5d8f', 0.4, 0.5), bevel=0.004)
    box('tshelf', (1.26, 0.74, 0.02), (TX, TY, 0.3), M('#8b9096', 0.4, 0.7, kind='metal'), bevel=0.004)
    box('batterycrate', (0.4, 0.3, 0.18), (TX - 0.35, TY + 0.05, 0.4), M('#26282c', 0.5, kind='plastic'), bevel=0.02)
    # the aircraft, built facing +Y about (TX, TY), then turned
    z0 = TZ + 0.06
    wing = [(TX, TY + 0.58), (TX + 0.66, TY - 0.2), (TX + 0.62, TY - 0.3), (TX - 0.62, TY - 0.3), (TX - 0.66, TY - 0.2)]
    for sx in (-1, 1):                                              # foam cradle blocks
        box('cradle', (0.1, 0.5, 0.06), (TX + sx * 0.26, TY - 0.05, TZ + 0.038), M('#3d6fb0', 0.9, kind='fabric'), bevel=0.012)
    slab('wing', wing, z0, 0.035, M('#eeede7', 0.35, kind='plastic'), bevel=0.012)
    # red leading-edge stripes and elevons
    for sx in (-1, 1):
        slab('elevon', [(TX + sx * 0.12, TY - 0.29), (TX + sx * 0.6, TY - 0.285), (TX + sx * 0.615, TY - 0.2), (TX + sx * 0.12, TY - 0.2)][::sx],
             z0 + 0.036, 0.006, red, bevel=0.002)
        slab('stripe', [(TX + sx * 0.28, TY + 0.28), (TX + sx * 0.4, TY + 0.1), (TX + sx * 0.46, TY + 0.1), (TX + sx * 0.34, TY + 0.28)][::sx],
             z0 + 0.036, 0.004, red, bevel=0.0015)
        box('winglet', (0.016, 0.16, 0.14), (TX + sx * 0.655, TY - 0.2, z0 + 0.1), red, rot=(0, sx * -0.12, 0), bevel=0.006)
        led = M('#102e18', 0.4, emit=12.0, emit_color='#3bff74') if sx > 0 else M('#2e0d0f', 0.4, emit=12.0, emit_color=RED)
        ball('navled', 0.012, (TX + sx * 0.66, TY - 0.17, z0 + 0.18), led)
    ball('fuselage', 0.07, (TX, TY - 0.02, z0 + 0.06), M('#f6f5f0', 0.3, kind='plastic'), scale=(1.0, 3.6, 0.95))
    ball('canopy', 0.05, (TX, TY + 0.15, z0 + 0.1), M('#243242', 0.15), scale=(0.9, 2.2, 0.8))
    box('hatch', (0.09, 0.14, 0.006), (TX, TY - 0.2, z0 + 0.115), red, bevel=0.002)
    box('fin', (0.012, 0.18, 0.12), (TX, TY - 0.28, z0 + 0.13), red, rot=(0.2, 0, 0), bevel=0.004)
    rod('pitot', (TX, TY + 0.4, z0 + 0.06), (TX, TY + 0.54, z0 + 0.065), 0.005, steel, 6)
    # pusher motor, spinner and prop at the back
    cyl('motor', 0.034, 0.07, (TX, TY - 0.38, z0 + 0.075), M('#2a2d33', 0.35, 0.8), rot=(PI / 2, 0, 0), verts=18)
    cyl('spinner', 0.03, 0.05, (TX, TY - 0.44, z0 + 0.075), orange, rot=(PI / 2, 0, 0), verts=18, r2=0.008)
    box('blade', (0.46, 0.008, 0.045), (TX, TY - 0.415, z0 + 0.075), carbon, rot=(0, 0.35, 0), bevel=0.003)
    # the logger bay: a Pi and radio on the open hatch plate, and a LiPo
    box('baypcb', (0.07, 0.035, 0.005), (TX - 0.01, TY - 0.08, z0 + 0.118), green_pcb, bevel=0.001)
    box('baylipo', (0.1, 0.045, 0.03), (TX + 0.0, TY + 0.0, z0 + 0.12), M('#2a62b8', 0.5), bevel=0.005)
    rod('ant', (TX + 0.03, TY - 0.1, z0 + 0.12), (TX + 0.06, TY - 0.15, z0 + 0.34), 0.004, black, 6)
    tube('baywire', [(TX + 0.01, TY - 0.08, z0 + 0.12), (TX + 0.05, TY - 0.02, z0 + 0.13), (TX + 0.08, TY + 0.05, z0 + 0.1)], 0.0035, M('#d33a2a', 0.5))
_ac = ([o for o in g.objs if o.name.startswith(('wing', 'elevon', 'stripe', 'winglet', 'navled', 'fuselage', 'canopy', 'hatch', 'fin', 'pitot',
                                                  'motor', 'spinner', 'blade', 'baypcb', 'baylipo', 'ant', 'baywire', 'cradle'))])
scale_about(_ac, (TX, TY, TZ), 1.3)
R.turn(_ac, math.radians(75), (TX, TY, 0))
R.group(g.objs, 'Thing_drone')
# stuff beside the table (not part of the thing): crate of foam, prop tray on the shelf under it is in the group

# ------------------------------------------------------------------------------------------------ floor props
box('rug', (2.5, 1.9, 0.014), (0.2, -0.3, 0.007), M('#2d2a2c', 0.95, kind='carpet', scale=1.0), rot=(0, 0, math.radians(-4)), bevel=0.006)
box('rugb', (2.38, 1.78, 0.016), (0.2, -0.3, 0.008), M('#8f2a2d', 0.95, kind='carpet', scale=1.0), rot=(0, 0, math.radians(-4)), bevel=0.006)
box('rugc', (2.2, 1.6, 0.018), (0.2, -0.3, 0.009), M('#2d2a2c', 0.95, kind='carpet', scale=1.0), rot=(0, 0, math.radians(-4)), bevel=0.006)
torus('tyre', 0.22, 0.09, (-0.2, -1.8, 0.09), M('#141517', 0.9), seg=28)
torus('tyre', 0.22, 0.09, (-0.2, -1.8, 0.27), M('#141517', 0.9), seg=28)
gm_ = M('#c0262b', 0.5, kind='plastic')
box('gascan', (0.28, 0.14, 0.34), (1.55, -1.6, 0.17), gm_, rot=(0, 0, math.radians(20)), bevel=0.04, segs=4)
for zz in (0.1, 0.17, 0.24):
    box('gasrib', (0.285, 0.145, 0.012), (1.55, -1.6, zz), M('#a01e22', 0.5, kind='plastic'), rot=(0, 0, math.radians(20)), bevel=0.004)
rod('gashandle', (1.58, -1.61, 0.34), (1.63, -1.585, 0.37), 0.012, gm_, 8)
torus('gashandle2', 0.04, 0.012, (1.6, -1.6, 0.36), gm_, rot=(PI / 2, 0, math.radians(20)), seg=14)
cyl('gascap', 0.03, 0.05, (1.5, -1.58, 0.37), yellow, verts=14)
rod('gasspout', (1.5, -1.58, 0.37), (1.43, -1.55, 0.44), 0.013, yellow, 8)
# stool, pushed out from the bench
sp = (1.2, 1.15)
cyl('stoolseat', 0.18, 0.06, (sp[0], sp[1], 0.6), M('#a8242a', 0.6, kind='fabric'), verts=32, bevel=0.025)
for k in range(3):
    a = k * 2 * PI / 3 + 0.4
    rod('stoolleg', (sp[0], sp[1], 0.58), (sp[0] + 0.19 * math.cos(a), sp[1] + 0.19 * math.sin(a), 0.01), 0.013, steel, 8)
torus('stoolring', 0.12, 0.008, (sp[0], sp[1], 0.28), steel, seg=20)
# extension reel on the floor
rp = (2.05, -0.55)
cyl('reel', 0.17, 0.2, rp + (0.2,), orange, verts=24, bevel=0.01)
cyl('reelc', 0.13, 0.22, rp + (0.2,), M('#1b1c1f', 0.9), verts=24, bevel=0)
cyl('reelhub', 0.04, 0.24, rp + (0.2,), steel, verts=12)
box('reelframe', (0.04, 0.3, 0.5), (rp[0], rp[1], 0.26), steel, bevel=0.004)
tube('reelcord', [(rp[0] + 0.1, rp[1] - 0.14, 0.04), (1.8, -1.1, 0.012), (1.4, -1.4, 0.012), (0.95, 1.0, 0.012), (1.0, 2.1, BZ + 0.0)], 0.007, M('#e7b416', 0.5))
# rolling creeper
box('creeper', (0.45, 0.9, 0.05), (-1.1, -1.35, 0.075), M('#c93a3e', 0.5, kind='fabric'), rot=(0, 0, math.radians(35)), bevel=0.012)
for dx_, dy_ in ((-0.16, -0.38), (0.16, -0.38), (-0.16, 0.38), (0.16, 0.38)):
    a = math.radians(35)
    cyl('cw', 0.035, 0.03, (-1.1 + dx_ * math.cos(a) - dy_ * math.sin(a), -1.35 + dx_ * math.sin(a) + dy_ * math.cos(a), 0.035), black, verts=12)
_a = math.radians(35)
_cs, _sn = math.cos(_a), math.sin(_a)
cyl('creeperhead', 0.07, 0.3, (-1.1 + 0.0 * _cs - 0.34 * _sn, -1.35 + 0.0 * _sn + 0.34 * _cs, 0.13), M('#a82e32', 0.5, kind='fabric'), rot=(0, PI / 2, _a), verts=16, bevel=0.01)
for sx_ in (-0.21, 0.21):
    rod('creeperrail', (-1.1 + sx_ * _cs + 0.4 * _sn, -1.35 + sx_ * _sn - 0.4 * _cs, 0.1), (-1.1 + sx_ * _cs - 0.4 * _sn, -1.35 + sx_ * _sn + 0.4 * _cs, 0.1), 0.012, steel, 8)
# drone carry case, open lid
box('casebase', (0.7, 0.45, 0.2), (-1.45, 0.55, 0.1), M('#14161a', 0.5, kind='plastic'), rot=(0, 0, math.radians(8)), bevel=0.05, segs=4)
box('casehandle', (0.2, 0.025, 0.03), (-1.45 + 0.0, 0.55 - 0.235, 0.14), steel, rot=(0, 0, math.radians(8)), bevel=0.008)
for cxx, cyy in ((-1.78, 0.4), (-1.78, 0.72), (-1.12, 0.38), (-1.12, 0.7)):
    ball('casecorner', 0.03, (cxx, cyy, 0.17), M('#3a3d44', 0.5, kind='plastic'))
box('foam', (0.62, 0.38, 0.04), (-1.45, 0.55, 0.19), M('#292c33', 0.95, kind='fabric'), rot=(0, 0, math.radians(8)), bevel=0.006)
box('caselatch', (0.05, 0.015, 0.05), (-1.28, 0.34, 0.14), yellow, rot=(0, 0, math.radians(8)), bevel=0.003)
box('caselatch', (0.05, 0.015, 0.05), (-1.62, 0.37, 0.14), yellow, rot=(0, 0, math.radians(8)), bevel=0.003)
# cardboard boxes and totes under the roll-up door
box('carton2', (0.5, 0.4, 0.32), (-2.15, 0.15, 0.17), cardboard, rot=(0, 0, math.radians(-6)), bevel=0.02, segs=3)
box('c2tape', (0.06, 0.41, 0.004), (-2.15, 0.15, 0.331), M('#c9a877', 0.5), rot=(0, 0, math.radians(-6)), bevel=0)
box('c2flap', (0.5, 0.012, 0.004), (-2.15, 0.15, 0.332), M('#7e6140', 0.9, kind='paper'), rot=(0, 0, math.radians(-6)), bevel=0)
box('c2label', (0.001, 0.14, 0.09), (-1.895, 0.16, 0.2), M('#efeadb', 0.9, kind='paper'), rot=(0, 0, math.radians(-6)), bevel=0)
box('c2band', (0.01, 0.4, 0.03), (-1.9, 0.15, 0.1), M('#7e6140', 0.9, kind='paper'), rot=(0, 0, math.radians(-6)), bevel=0)
box('carton3', (0.4, 0.34, 0.26), (-2.15, 0.15, 0.48), cardboard, rot=(0, 0, math.radians(10)), bevel=0.02, segs=3)
box('c3tape', (0.05, 0.35, 0.004), (-2.15, 0.15, 0.612), M('#c9a877', 0.5), rot=(0, 0, math.radians(10)), bevel=0)
box('c3seam', (0.4, 0.012, 0.004), (-2.15, 0.15, 0.613), M('#7e6140', 0.9, kind='paper'), rot=(0, 0, math.radians(10)), bevel=0)
tm_ = M('#2f5fa5', 0.5, kind='plastic')
box('tote2', (0.5, 0.62, 0.26), (-2.1, 1.0, 0.14), tm_, bevel=0.035, segs=4)
box('tote2lid', (0.54, 0.66, 0.04), (-2.1, 1.0, 0.298), M('#1f4580', 0.5, kind='plastic'), bevel=0.018, segs=3)
box('tote2grip', (0.05, 0.2, 0.035), (-2.1 + 0.26, 1.0, 0.22), dark, bevel=0.012)
for k in range(3):
    box('tote2rib', (0.012, 0.012, 0.2), (-2.1 + 0.255, 0.8 + k * 0.2, 0.13), M('#24508f', 0.5, kind='plastic'), bevel=0.004)
box('tote2latch', (0.03, 0.07, 0.05), (-2.1 + 0.27, 1.0 - 0.0, 0.27), yellow, bevel=0.008)
# wall items: clock and a prop wreath on hook above the exit door side
cyl('clock', 0.14, 0.03, (X0 + 0.02, -0.15 + 0.0, 2.35), white, rot=(0, PI / 2, 0), verts=28, bevel=0.004)
box('clockh', (0.004, 0.012, 0.1), (X0 + 0.04, -0.15, 2.38), black, bevel=0)
box('clockh', (0.004, 0.09, 0.012), (X0 + 0.04, -0.12, 2.35), black, bevel=0)
# trash bin by the door
cyl('bin', 0.15, 0.4, (-2.2, -0.35, 0.2), M('#35393f', 0.6, kind='plastic'), verts=20, r2=0.18)
# a hi-vis jacket hanging on a hook rail next to the exit
box('hookrail', (0.03, 0.4, 0.04), (X0 + 0.03, -0.86, 1.75), wood_d, bevel=0.006)
box('jacket', (0.05, 0.3, 0.5), (X0 + 0.06, -0.86, 1.5), M('#e4c61a', 0.8, kind='fabric'), bevel=0.02)
box('jacketstripe', (0.054, 0.305, 0.04), (X0 + 0.06, -0.86, 1.45), M('#cfd2d6', 0.4), bevel=0)

box('pegled', (PX1 - PX0, 0.02, 0.014), ((PX0 + PX1) / 2, Y1 - 0.05, PZ1 + 0.06), M('#300a0b', 0.4, emit=9.0, emit_color=RED), bevel=0).visible_shadow = False
# ------------------------------------------------------------------------------------------------ light
# fluorescent tube over the drone table, hung on two cables
tz = 2.45
box('tubehousing', (1.3, 0.14, 0.04), (TX, TY, tz + 0.03), M('#d6d8da', 0.5), bevel=0.01)
box('tubelamp', (1.2, 0.05, 0.03), (TX, TY, tz - 0.005), M('#f4f8ff', 0.3, emit=9.0, emit_color='#eaf2ff'), bevel=0.008).visible_shadow = False
for x in (TX - 0.5, TX + 0.5):
    rod('cable', (x, TY, tz + 0.05), (x, TY, H + 0.03), 0.004, dark, 6)
R.light('AREA', 'tube', (TX, TY, tz - 0.04), '#cfe0ff', 50, aim=(0, 0, -1), shape='RECTANGLE', size=1.2, size_y=0.12)
# cool moonlight through the roll-up door windows
R.light('AREA', 'window', (X0 + 0.12, yc, 1.7), '#6f93ff', 900, aim=(1, 0.0, -0.18), shape='RECTANGLE', size=2.1, size_y=0.38)
# warm work lamp over the logger bench
R.light('SPOT', 'worklamp', (lc[0] + 0.46, lc[1] - 0.045, BZ + 0.55), '#ff9a40', 1000, aim=(0.55, 0.0, -1.0), spot_size=math.radians(85), spot_blend=0.7, shadow_soft_size=0.05)
# red accent: strip along the pegboard washes the back wall, strip under the shelf, exit lamp glow
R.light('AREA', 'redpeg', ((PX0 + PX1) / 2, Y1 - 0.12, PZ1 + 0.1), RED, 320, aim=(0, 0.15, -1), shape='RECTANGLE', size=PX1 - PX0, size_y=0.05)
R.light('AREA', 'redstrip', (sx0 + 0.45, sy0 + 0.1, levels[3] - 0.04), RED, 70, aim=(0.2, -0.3, -1), shape='RECTANGLE', size=0.8, size_y=0.05)
R.light('AREA', 'redexit', (X0 + 0.2, ex_y, 2.3), RED, 50, aim=(1, 0, -0.4), shape='RECTANGLE', size=0.3, size_y=0.12)
R.light('AREA', 'fill', (1.8, -1.6, 2.6), '#6f80b0', 4, aim=(-0.4, 0.5, -1), shape='SQUARE', size=2.0)

R.bake_room('garage', focus=(0.15, 0.55, 1.0), exposure=float(os.environ.get('ROOM_EXPO', '0.8')), sat=1.1, look='AgX - Punchy', edge_tint='#5a6aaa', edge=0.7)
