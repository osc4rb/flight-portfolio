"""interior_studio.py - the studio room (door #ff4fd8, project "The island"), baked with room_bake.py.

    bash tools/blender-scripts/room_run.sh interior_studio.py draft     (layout)
    bash tools/blender-scripts/room_run.sh interior_studio.py           (final)

Writes world/rooms/studio/room.glb + baked.webp.
One story: the home desk where the island (this site's 3D world) is built. A wide screen shows the island, a second
screen the project pages, a graphics tablet and notebook hold the map sketches, the pin board holds printouts of the site
pages and notes, and a digital piano stands at the side for breaks (it plays the world's music).
Light: one soft warm ceiling key, daylight from the window, the desk lamp, a little fill. No coloured pools, no strips.
Palette: warm cream walls, one sage accent wall (left), light oak, cream and black props.
References (layout only, no photos copied): https://www.musicradar.com/news/home-studio-upgrades ,
https://technotim.com/posts/desk-tour-2023/ , https://www.sweetwater.com/insync/best-studio-desks-for-bedroom-producers/
Nodes kept: Thing_screen (Screen_island on the wide monitor), Thing_board (pin board with Screen_site-studio,
Screen_site-outside, Screen_site-building), Thing_piano + PianoKeys (88 keys, pitch 0.0235 m, the browser's contract),
Exit (door in the left wall), Screen_site-projects (second monitor), Screen_cv (wall print).
Room 5.0 x 4.5 m, floor top Z 0, walls on +Y (back) and -X (left).
"""
import bpy, math, os, sys, random
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R                                                       # noqa: E402

PI = math.pi
R.reset()
bg = bpy.context.scene.world.node_tree.nodes['Background']
bg.inputs[0].default_value = R.lin('#f3e2c8')
bg.inputs[1].default_value = float(os.environ.get('STUDIO_FILL', '0.3'))
_turn = R.turn


def _tn(objs, rz, pivot=(0, 0, 0)):
    bpy.context.view_layer.update()
    return _turn(objs, rz, pivot)


R.turn = _tn
rnd = random.Random(11)
M = R.mat
box, cyl, rod, ball, tube = R.box, R.cyl, R.rod, R.ball, R.tube
X0, X1, Y0, Y1, H = -2.5, 2.5, -2.25, 2.25, 2.8
T = 0.16


def tilt(o, axis, ang):
    """Turn o about its own centre round a world axis (X, Y or Z)."""
    bpy.context.view_layer.update()
    c = sum((o.matrix_world @ Vector(v) for v in o.bound_box), Vector()) / 8
    Mx = Matrix.Translation(c) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-c)
    o.matrix_world = Mx @ o.matrix_world
    return o


def tiltp(objs, axis, ang, pivot):
    bpy.context.view_layer.update()
    Mx = Matrix.Translation(pivot) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-Vector(pivot))
    for o in objs:
        o.matrix_world = Mx @ o.matrix_world


# ------------------------------------------------------------------------------------------------ materials
floor_m = M('#c9a577', 0.65, kind='plastic')
seam = M('#a98456', 0.8)
slab_m = M('#b9b2a6', 0.8, kind='concrete')
wall_b = M('#e8dcc4', 0.9, kind='plaster', scale=1.0)
wall_l = M('#9fb59b', 0.9, kind='plaster', scale=1.0)
skirt = M('#f4ece0', 0.6)
cream = M('#ece4d4', 0.55, kind='plastic')
trim = M('#f4ece0', 0.6)
oak = M('#c4965f', 0.55, kind='wood', scale=1.3)
oak_d = M('#a87b48', 0.6, kind='wood', scale=1.3)
white = M('#f1eee6', 0.5, kind='plastic')
black = M('#1c1c20', 0.4, kind='plastic')
bez = M('#17171b', 0.3, kind='plastic')
steel = M('#a5a8ae', 0.4)
paper = M('#f4efe2', 0.9, kind='paper')
kraft = M('#c9aa7c', 0.85, kind='paper')
lampm = M('#2a2a2f', 0.4)
leaf1 = M('#4f8a56', 0.55, kind='plastic')
leaf2 = M('#6aa56d', 0.55, kind='plastic')

# ------------------------------------------------------------------------------------------------ shell
box('slab', (5.0, 4.5, 0.12), (0, 0, -0.072), slab_m, bevel=0.01)
box('floor', (5.0, 4.5, 0.02), (0, 0, -0.01), floor_m, bevel=0.004, segs=1)
for k in range(1, 12):
    box('plank', (5.0, 0.008, 0.002), (0, Y0 + k * 4.5 / 12, 0.001), seam, bevel=0)
bx0, bx1 = X0 - T, X1
yb = Y1 + T / 2
wx0, wx1, wz0, wz1 = 0.95, 2.25, 0.95, 2.3
box('bw_l', (wx0 - bx0, T, H), ((bx0 + wx0) / 2, yb, H / 2), wall_b)
box('bw_r', (bx1 - wx1, T, H), ((wx1 + bx1) / 2, yb, H / 2), wall_b)
box('bw_lo', (wx1 - wx0, T, wz0), ((wx0 + wx1) / 2, yb, wz0 / 2), wall_b)
box('bw_hi', (wx1 - wx0, T, H - wz1), ((wx0 + wx1) / 2, yb, (wz1 + H) / 2), wall_b)
xl = X0 - T / 2
d0, d1, dz = -1.85, -0.95, 2.1
box('lw_f', (T, d0 - Y0, H), (xl, (Y0 + d0) / 2, H / 2), wall_l)
box('lw_b', (T, Y1 - d1, H), (xl, (d1 + Y1) / 2, H / 2), wall_l)
box('lw_hi', (T, d1 - d0, H - dz), (xl, (d0 + d1) / 2, (dz + H) / 2), wall_l)
box('skirt_b', (5.0, 0.02, 0.09), (0, Y1 - 0.01, 0.045), skirt, bevel=0.004, segs=1)
box('skirt_l1', (0.02, d0 - Y0, 0.09), (X0 + 0.01, (Y0 + d0) / 2, 0.045), skirt, bevel=0.004, segs=1)
box('skirt_l2', (0.02, Y1 - d1, 0.09), (X0 + 0.01, (d1 + Y1) / 2, 0.045), skirt, bevel=0.004, segs=1)
box('__ceil', (5.1, 4.6, 0.1), (0, 0, H + 0.05), M('#efe6d6', 0.9), bevel=0)
box('__front', (5.4, 0.05, 3.0), (0, Y0 - 0.2, 1.4), M('#efe6d6', 0.9))
box('__right', (0.05, 5.0, 3.0), (X1 + 0.2, 0, 1.4), M('#efe6d6', 0.9))

# door (Exit)
dm = M('#efe6d4', 0.5, kind='plastic')
dpan = M('#ddd3c0', 0.55, kind='plastic')
box('dframe_t', (0.1, 1.0, 0.07), (X0 + 0.03, (d0 + d1) / 2, dz - 0.03), trim, bevel=0.005, segs=1)
box('dframe_a', (0.1, 0.06, dz), (X0 + 0.03, d0 - 0.02, dz / 2), trim, bevel=0.005, segs=1)
box('dframe_b', (0.1, 0.06, dz), (X0 + 0.03, d1 + 0.02, dz / 2), trim, bevel=0.005, segs=1)
leaf = box('door_leaf', (0.05, d1 - d0 - 0.08, dz - 0.05), (X0 + 0.05, (d0 + d1) / 2, (dz - 0.05) / 2 + 0.01), dm, bevel=0.006)
knob = ball('knob', 0.03, (X0 + 0.11, d1 - 0.1, 1.0), M('#c9a85a', 0.3), segs=12, rings=8)
pnl = box('door_panel', (0.02, 0.62, 0.9), (X0 + 0.085, (d0 + d1) / 2, 1.45), dpan, bevel=0.01)
pnl2 = box('door_panel2', (0.02, 0.62, 0.7), (X0 + 0.085, (d0 + d1) / 2, 0.55), dpan, bevel=0.01)
R.group([leaf, knob, pnl, pnl2], 'Exit')

# window: frame, sill, daylight plane, linen curtains
fm = M('#f4ece0', 0.5, kind='plastic')
cx, cz = (wx0 + wx1) / 2, (wz0 + wz1) / 2
box('wf_l', (0.05, 0.14, wz1 - wz0), (wx0 + 0.025, Y1 + 0.02, cz), fm, bevel=0.004, segs=1)
box('wf_r', (0.05, 0.14, wz1 - wz0), (wx1 - 0.025, Y1 + 0.02, cz), fm, bevel=0.004, segs=1)
box('wf_t', (wx1 - wx0, 0.14, 0.05), (cx, Y1 + 0.02, wz1 - 0.025), fm, bevel=0.004, segs=1)
box('wf_b', (wx1 - wx0, 0.14, 0.05), (cx, Y1 + 0.02, wz0 + 0.025), fm, bevel=0.004, segs=1)
box('wf_m', (0.035, 0.1, wz1 - wz0), (cx, Y1 + 0.04, cz), fm, bevel=0.004, segs=1)
box('wf_h', (wx1 - wx0, 0.1, 0.035), (cx, Y1 + 0.04, cz + 0.1), fm, bevel=0.004, segs=1)
box('sill', (wx1 - wx0 + 0.16, 0.26, 0.04), (cx, Y1 - 0.05, wz0 - 0.01), fm, bevel=0.006)
R.wall_plane('sky', wx1 - wx0, wz1 - wz0, (cx, Y1 + T - 0.01, cz), '-Y', M('#cfe2f2', 1.0, emit=1.0, emit_color='#cfe2f2'))
lin = M('#ece4d4', 0.95, kind='fabric', scale=2.0)
box('curtain', (0.26, 0.06, 1.75), (wx1 + 0.17, Y1 - 0.06, 1.55), lin, bevel=0.02, segs=2)
box('curtain2', (0.2, 0.05, 1.7), (wx1 - 0.02, Y1 - 0.06, 1.56), lin, bevel=0.02, segs=2)
rod('rail', (wx0 - 0.1, Y1 - 0.06, 2.45), (wx1 + 0.35, Y1 - 0.06, 2.45), 0.012, lampm)

# ------------------------------------------------------------------------------------------------ desk
DX0, DX1, DY0, DY1, DZ = -1.55, 0.85, 1.5, 2.2, 0.74
dcx = (DX0 + DX1) / 2
box('desk_top', (DX1 - DX0, DY1 - DY0, 0.04), (dcx, (DY0 + DY1) / 2, DZ - 0.02), oak, bevel=0.008)
box('desk_leg_r', (0.04, 0.64, DZ - 0.04), (DX1 - 0.04, (DY0 + DY1) / 2, (DZ - 0.04) / 2), white, bevel=0.006, segs=1)
box('desk_rail', (DX1 - DX0 - 0.5, 0.03, 0.12), (dcx + 0.2, DY1 - 0.04, DZ - 0.1), white, bevel=0.004, segs=1)
box('drawers', (0.45, 0.62, DZ - 0.04), (DX0 + 0.26, (DY0 + DY1) / 2 + 0.01, (DZ - 0.04) / 2), white, bevel=0.008)
for k in range(3):
    box('dr%d' % k, (0.4, 0.01, 0.17), (DX0 + 0.26, DY0 - 0.003, 0.14 + k * 0.2), cream, bevel=0.004, segs=1)
    rod('dh%d' % k, (DX0 + 0.16, DY0 - 0.02, 0.2 + k * 0.2), (DX0 + 0.36, DY0 - 0.02, 0.2 + k * 0.2), 0.008, steel)

# wide monitor (Thing_screen), 2:1
MW, MH = 1.08, 0.54
mcx, mcy, mcz = -0.35, 1.95, DZ + 0.15 + MH / 2 + 0.02
sp = [box('mon_body', (MW + 0.04, 0.035, MH + 0.04), (mcx, mcy, mcz), bez, bevel=0.008),
      box('mon_chin', (0.3, 0.03, 0.03), (mcx, mcy - 0.012, mcz - MH / 2 - 0.035), bez, bevel=0.005),
      rod('mon_neck', (mcx, mcy + 0.1, DZ + 0.02), (mcx, mcy + 0.03, mcz - MH / 2), 0.02, lampm),
      cyl('mon_foot', 0.17, 0.012, (mcx, mcy + 0.1, DZ + 0.008), lampm)]
R.screen('island', MW, MH, (mcx, mcy - 0.019, mcz), '-Y', glow=4.5)
R.group(sp, 'Thing_screen')
# second monitor (project pages), left, turned in
m2 = [box('mon2', (0.44, 0.03, 0.30), (-1.0, 1.95, DZ + 0.2), bez, bevel=0.006),
      rod('mon2_neck', (-1.0, 2.05, DZ + 0.02), (-1.0, 1.97, DZ + 0.1), 0.014, lampm),
      cyl('mon2_foot', 0.1, 0.01, (-1.0, 2.05, DZ + 0.006), lampm)]
s2 = R.screen('site-projects', 0.41, 0.26, (-1.0, 1.934, DZ + 0.2), '-Y', glow=1.4)
R.turn(m2 + [s2], 0.22, (-1.0, 1.95, 0))
# keyboard, mouse, tablet with stylus, notebook
box('kb', (0.42, 0.14, 0.018), (-0.35, 1.68, DZ + 0.009), M('#e6e0d4', 0.45, kind='plastic'), rot=(0, 0, 0.04), bevel=0.006)
for r_ in range(3):
    box('keys%d' % r_, (0.38, 0.03, 0.006), (-0.35, 1.64 + r_ * 0.035, DZ + 0.021), M('#fbf8f2', 0.5, kind='plastic'), rot=(0, 0, 0.04), bevel=0.002, segs=1)
box('mouse', (0.06, 0.1, 0.03), (0.0, 1.66, DZ + 0.015), M('#e6e0d4', 0.4, kind='plastic'), rot=(0, 0, 0.3), bevel=0.012)
box('tablet', (0.30, 0.19, 0.012), (0.42, 1.66, DZ + 0.006), M('#26262b', 0.4, kind='plastic'), rot=(0, 0, -0.22), bevel=0.006)
box('tablet_area', (0.2, 0.12, 0.002), (0.42, 1.66, DZ + 0.013), M('#3a3a41', 0.3, kind='plastic'), rot=(0, 0, -0.22), bevel=0.002, segs=1)
rod('stylus', (0.55, 1.6, DZ + 0.012), (0.66, 1.55, DZ + 0.014), 0.006, white)
box('notebook', (0.2, 0.26, 0.018), (-1.2, 1.7, DZ + 0.009), paper, rot=(0, 0, 0.15), bevel=0.004, segs=1)
box('notebook_c', (0.205, 0.265, 0.008), (-1.2, 1.7, DZ + 0.004), M('#8aa38a', 0.7, kind='paper'), rot=(0, 0, 0.15), bevel=0.003, segs=1)
rod('pencil', (-1.05, 1.62, DZ + 0.024), (-0.95, 1.58, DZ + 0.026), 0.005, M('#d8b24a', 0.5), verts=6)
# desk lamp (warm), right end
R.cyl('lamp_base', 0.07, 0.015, (0.7, 1.9, DZ + 0.008), lampm)
rod('lamp_a', (0.7, 1.9, DZ + 0.015), (0.62, 1.85, DZ + 0.34), 0.008, lampm)
rod('lamp_b', (0.62, 1.85, DZ + 0.34), (0.45, 1.8, DZ + 0.42), 0.008, lampm)
cyl('lamp_shade', 0.07, 0.1, (0.43, 1.79, DZ + 0.4), cream, rot=(0.9, 0.3, 0), r2=0.035)
ball('lamp_bulb', 0.025, (0.43, 1.79, DZ + 0.37), M('#ffd9a0', 0.3, emit=40.0, emit_color='#ffcf90'))
R.light('POINT', 'desklamp', (0.43, 1.77, DZ + 0.36), '#ffc890', 25.0, shadow_soft_size=0.05)
# mug, headphones, small plant, speakers, cables
cyl('mug', 0.04, 0.095, (-0.78, 1.62, DZ + 0.048), cream, verts=20)
tube('mug_h', [(-0.74, 1.62, DZ + 0.07), (-0.705, 1.62, DZ + 0.06), (-0.74, 1.62, DZ + 0.03)], 0.006, cream)
cyl('mug_in', 0.034, 0.004, (-0.78, 1.62, DZ + 0.097), M('#3a2412', 0.2))
tube('hp_band', [(0.12, 1.95, DZ + 0.02), (0.12, 1.95, DZ + 0.12), (0.2, 1.95, DZ + 0.16), (0.28, 1.95, DZ + 0.12), (0.28, 1.95, DZ + 0.02)], 0.012, black)
cyl('hp_l', 0.045, 0.03, (0.12, 1.95, DZ + 0.04), black, rot=(0, PI / 2, 0))
cyl('hp_r', 0.045, 0.03, (0.28, 1.95, DZ + 0.04), black, rot=(0, PI / 2, 0))
cyl('dpot', 0.05, 0.08, (0.62, 2.1, DZ + 0.04), cream, r2=0.04, verts=16)
for i in range(7):
    a = i * 0.9
    ball('dleaf%d' % i, 0.03, (0.62 + math.cos(a) * 0.03, 2.1 + math.sin(a) * 0.03, DZ + 0.12 + 0.02 * (i % 3)), leaf2, scale=(0.6, 0.6, 2.4), rot=(0.4 * math.cos(a), 0.4 * math.sin(a), 0), segs=8, rings=5)
for sx in (-0.88, 0.2):
    box('spk%d' % (sx > 0), (0.1, 0.1, 0.17), (sx, 2.05, DZ + 0.085), M('#2a2a2e', 0.5, kind='fabric'), bevel=0.01)
    cyl('spk_c%d' % (sx > 0), 0.03, 0.01, (sx, 2.0, DZ + 0.065), black, rot=(PI / 2, 0, 0))
for i in range(2):
    rod('cable%d' % i, (-0.5 + i * 0.15, 2.15, DZ), (-0.5 + i * 0.15, 2.17, 0.0), 0.007, black)

# chair, pushed out and turned
cmx, cmy = -0.1, 0.9
cf = M('#e4d9c3', 0.85, kind='fabric', scale=1.5)
cb = M('#2a2a30', 0.5, kind='plastic')
ch = [box('c_seat', (0.5, 0.5, 0.09), (cmx, cmy, 0.48), cf, bevel=0.03, segs=3),
      box('c_back', (0.48, 0.08, 0.6), (cmx, cmy - 0.28, 0.82), cf, rot=(-0.12, 0, 0), bevel=0.03, segs=3),
      box('c_head', (0.3, 0.07, 0.16), (cmx, cmy - 0.34, 1.2), cf, rot=(-0.12, 0, 0), bevel=0.025, segs=3),
      rod('c_post', (cmx, cmy, 0.1), (cmx, cmy, 0.44), 0.03, cb)]
for i in range(5):
    a = i * 2 * PI / 5
    ch.append(rod('c_leg%d' % i, (cmx, cmy, 0.1), (cmx + 0.27 * math.cos(a), cmy + 0.27 * math.sin(a), 0.045), 0.018, cb))
    ch.append(ball('c_wh%d' % i, 0.03, (cmx + 0.28 * math.cos(a), cmy + 0.28 * math.sin(a), 0.03), cb, segs=10, rings=6))
R.turn(ch, 0.7, (cmx, cmy, 0))

# ------------------------------------------------------------------------------------------------ left wall: pin board
by0, by1, bz0, bz1 = -0.55, 1.15, 1.45, 2.45
bcy, bcz = (by0 + by1) / 2, (bz0 + bz1) / 2
bd = [box('b_frame', (0.05, by1 - by0 + 0.08, bz1 - bz0 + 0.08), (X0 + 0.025, bcy, bcz), oak_d, bevel=0.01),
      box('b_cork', (0.03, by1 - by0, bz1 - bz0), (X0 + 0.05, bcy, bcz), M('#c19a68', 0.95, kind='plaster', scale=3.0), bevel=0.004, segs=1)]
prints = [('site-studio', 0.62, 0.3875, -0.2, 2.12, 0.04), ('site-outside', 0.5, 0.3125, 0.45, 2.16, -0.05),
          ('site-building', 0.5, 0.3125, 0.12, 1.7, 0.03)]
pin_m = M('#f4ece0', 0.3)
for key, w, h, py, pz, a in prints:
    pb = box('pp_' + key, (0.006, w + 0.03, h + 0.04), (X0 + 0.068, py, pz), paper, bevel=0.002, segs=1)
    tilt(pb, 'X', a); bd.append(pb)
    sc = R.screen(key, w, h, (X0 + 0.074, py, pz), '+X', glow=0.18)
    tilt(sc, 'X', a)
    for dy, dz_ in ((-w / 2 + 0.03, h / 2 + 0.008), (w / 2 - 0.03, h / 2 + 0.008)):
        ca, sa = math.cos(a), math.sin(a)
        bd.append(ball('pin', 0.011, (X0 + 0.08, py + dy * ca - dz_ * sa, pz + dy * sa + dz_ * ca), pin_m, segs=8, rings=6))
for i, (c, py, pz) in enumerate([('#f0d98a', -0.4, 1.72), ('#e4d9c3', 0.7, 1.74), ('#cfe0cb', 0.86, 2.22)]):
    bd.append(box('note%d' % i, (0.006, 0.1, 0.1), (X0 + 0.07, py, pz), M(c, 0.7, kind='paper'), rot=(rnd.uniform(-0.2, 0.2), 0, 0), bevel=0.002, segs=1))
R.group(bd, 'Thing_board')
# floor lamp (warm), by the door
R.cyl('fl_base', 0.12, 0.02, (-1.45, -0.95, 0.01), lampm)
rod('fl_pole', (-1.45, -0.95, 0.02), (-1.45, -0.95, 1.55), 0.012, lampm)
cyl('fl_shade', 0.17, 0.26, (-1.45, -0.95, 1.55), M('#efe4cc', 0.7, emit=1.0, emit_color='#ffd9a0'), r2=0.11, verts=24)
R.light('POINT', 'floorlamp', (-1.45, -0.95, 1.45), '#ffc890', 15.0, shadow_soft_size=0.12)

# ------------------------------------------------------------------------------------------------ digital piano (left wall, faces +X)
walnut = M('#6a4a32', 0.45, kind='wood', scale=1.3)
walnut_d = M('#2a2220', 0.5, kind='plastic')
brassm = M('#d9b45c', 0.3)
inkm = M('#1a1a22', 0.6)
PIANO = []


def pb(o):
    PIANO.append(o)
    return o


PYC = 0.3
KT = 0.72
KP = 0.0235
KXR = -1.875
KS = PYC - 52 * KP / 2
# end cheeks, rear beam, key bed, control panel, name rail
for yy in (PYC - 0.65, PYC + 0.65):
    pb(box('pn_cheek', (0.46, 0.07, KT - 0.02), (-1.96, yy, (KT - 0.02) / 2), walnut, bevel=0.008))
pb(box('pn_beam', (0.04, 1.30, 0.12), (-2.15, PYC, 0.3), walnut, bevel=0.005))
pb(box('pn_bed', (0.46, 1.36, 0.045), (-1.96, PYC, KT - 0.043), walnut, bevel=0.006))
pb(box('pn_panel', (0.17, 1.34, 0.09), (-1.99, PYC, KT + 0.045), walnut_d, bevel=0.01))
pb(box('pn_rail', (0.03, 1.34, 0.025), (-1.884, PYC, KT + 0.01), walnut, bevel=0.004))
for k in range(5):
    pb(cyl('pn_knob', 0.012, 0.012, (-1.935, PYC - 0.45 + k * 0.1, KT + 0.095), M('#cfc8bb', 0.4), verts=10))
pb(box('pn_plate', (0.004, 0.14, 0.014), (-1.868, PYC, KT + 0.012), brassm, bevel=0.001, segs=1))
# pedals
for yy in (0.18, 0.30, 0.42):
    pb(box('pedal', (0.09, 0.045, 0.012), (-1.80, yy, 0.03), brassm, bevel=0.003))
pb(box('pedal_bar', (0.12, 0.2, 0.025), (-1.88, 0.30, 0.012), walnut, bevel=0.004))
# music stand with an open score
md = [box('pn_md', (0.012, 0.55, 0.26), (-2.0, PYC, KT + 0.23), walnut, bevel=0.004)]
md.append(box('score_pg', (0.004, 0.48, 0.22), (-1.992, PYC, KT + 0.23), paper, bevel=0.0005, segs=1))
for s in range(3):
    for ln in range(5):
        md.append(box('staff', (0.001, 0.42, 0.0007), (-1.989, PYC, KT + 0.30 - 0.06 * s - 0.005 * ln), inkm, bevel=0, segs=1))
md.append(box('pn_ledge', (0.05, 0.55, 0.012), (-1.98, PYC, KT + 0.105), walnut, bevel=0.003))
tiltp(md, 'Y', -0.2, Vector((-2.0, PYC, KT + 0.1)))
PIANO.extend(md)
# bench, a little pulled out
bn = []
bcx, bcy = -1.25, 0.34
bn.append(box('bn_seat', (0.36, 0.75, 0.07), (bcx, bcy, 0.445), M('#e4d9c3', 0.8, kind='fabric', scale=2.0), bevel=0.03, segs=3))
bn.append(box('bn_apron', (0.34, 0.73, 0.05), (bcx, bcy, 0.385), walnut, bevel=0.004))
for sx in (-0.15, 0.15):
    for sy in (-0.33, 0.33):
        bn.append(box('bn_leg', (0.04, 0.04, 0.38), (bcx + sx, bcy + sy, 0.19), walnut, bevel=0.006))
R.turn(bn, 0.07, (bcx, bcy, 0))
PIANO.extend(bn)
R.group(PIANO, 'Thing_piano')

# keyboard: 88 keys A0..C8, low end at -Y (contract with the browser: pitch 0.0235, white 0.022 x 0.150 x 0.020)
kw_m = M('#f3eee2', 0.4)
kb_m = M('#141317', 0.3)
KEYS = []
wi = 0
for n in range(88):
    if (n % 12) in (1, 4, 6, 9, 11):
        yc = KS + KP * wi
        KEYS.append(box('kb%d' % n, (0.095, 0.0135, 0.011), (KXR + 0.0475, yc, KT + 0.0008 + 0.0055), kb_m, bevel=0, segs=1))
    else:
        KEYS.append(box('kw%d' % n, (0.150, 0.0220, 0.020), (KXR + 0.075, KS + KP * (wi + 0.5), KT - 0.010), kw_m, bevel=0, segs=1))
        wi += 1
assert wi == 52 and len(KEYS) == 88
R.group(KEYS, 'PianoKeys')

# ------------------------------------------------------------------------------------------------ corner shelf (back-left): reference books
SX0, SX1, SY0, SY1 = -2.46, -1.62, 1.82, 2.2
SH = 2.0
box('sh_l', (0.03, SY1 - SY0, SH), (SX0 + 0.015, (SY0 + SY1) / 2, SH / 2), oak, bevel=0.005, segs=1)
box('sh_r', (0.03, SY1 - SY0, SH), (SX1 - 0.015, (SY0 + SY1) / 2, SH / 2), oak, bevel=0.005, segs=1)
for z in (0.04, 0.5, 0.95, 1.4, 1.98):
    box('shelf', (SX1 - SX0, SY1 - SY0, 0.03), ((SX0 + SX1) / 2, (SY0 + SY1) / 2, z), oak, bevel=0.005, segs=1)
bcols = ['#e9e1cf', '#c9aa7c', '#8aa38a', '#d6c4a0', '#b7a58a', '#f4ece0', '#6f8a73']
for row, z0 in ((0, 0.065), (1, 0.515), (2, 0.965), (3, 1.415)):
    bx_ = SX0 + 0.05
    for i in range(10 if row else 9):
        w = rnd.uniform(0.025, 0.045); h = rnd.uniform(0.2, 0.36)
        if bx_ + w > SX1 - 0.05:
            break
        box('book', (w, 0.22, h), (bx_ + w / 2, 2.04, z0 + h / 2), M(rnd.choice(bcols), 0.7, kind='paper'), bevel=0.003, segs=1)
        bx_ += w + 0.004
for i, (c, w, h) in enumerate([('#c9aa7c', 0.2, 0.14), ('#e9e1cf', 0.18, 0.12)]):
    box('storebox%d' % i, (w, 0.26, h), (SX0 + 0.16 + i * 0.3, 2.04, 1.415 + h / 2), M(c, 0.75, kind='paper'), bevel=0.008)

# ------------------------------------------------------------------------------------------------ console under the window, plant
CX0, CX1, CY0, CY1 = 0.95, 2.4, 1.82, 2.2
box('con_top', (CX1 - CX0, CY1 - CY0, 0.04), ((CX0 + CX1) / 2, (CY0 + CY1) / 2, 0.52), oak, bevel=0.008)
for lx in (CX0 + 0.04, CX1 - 0.04):
    for ly in (CY0 + 0.04, CY1 - 0.04):
        rod('con_leg', (lx, ly, 0.0), (lx, ly, 0.5), 0.016, lampm)
box('con_shelf', (CX1 - CX0 - 0.1, CY1 - CY0 - 0.06, 0.025), ((CX0 + CX1) / 2, (CY0 + CY1) / 2, 0.2), oak, bevel=0.005, segs=1)
for i, c in enumerate(['#c9aa7c', '#e9e1cf']):
    box('cbox%d' % i, (0.22, 0.26, 0.14 + 0.02 * i), (1.15 + i * 0.28, 2.0, 0.21 + 0.07 + 0.01 * i), M(c, 0.75, kind='paper'), rot=(0, 0, rnd.uniform(-0.15, 0.15)), bevel=0.01)
for i, (c, w, h) in enumerate([('#8aa38a', 0.04, 0.2), ('#e9e1cf', 0.035, 0.24), ('#c9aa7c', 0.04, 0.18), ('#d6c4a0', 0.035, 0.22)]):
    box('cbook%d' % i, (w, 0.2, h), (1.75 + i * 0.043, 2.0, 0.54 + h / 2), M(c, 0.7, kind='paper'), bevel=0.003, segs=1)
potm = M('#f1eee6', 0.6, kind='plastic')
cyl('pot', 0.17, 0.3, (2.12, 0.5, 0.15), potm, r2=0.15, verts=24)
cyl('soil', 0.15, 0.02, (2.12, 0.5, 0.3), M('#3a2616', 0.9))
for i in range(12):
    a = rnd.uniform(0, 6.28); r = rnd.uniform(0.06, 0.28); h = rnd.uniform(0.4, 1.0)
    tip = Vector((2.12 + math.cos(a) * r * 1.3, 0.5 + math.sin(a) * r * 1.3, 0.3 + h))
    rod('stem%d' % i, (2.12, 0.5, 0.3), tip, 0.006, M('#3a6a40', 0.6), verts=6)
    for k in range(2):
        ball('leaf%d_%d' % (i, k), 0.085, tip + Vector((0, 0, -0.09 * k)), leaf1 if (i + k) % 2 else leaf2,
             scale=(1.0, 0.35, 1.9 - 0.3 * k), rot=(0.3 * rnd.uniform(-1, 1), 0.3 * rnd.uniform(-1, 1), a), segs=10, rings=6)

# wall print over the desk (Screen_cv)
fr = M('#2a2a2f', 0.4, kind='plastic')
box('frame1', (0.54, 0.02, 0.36), (-1.0, Y1 - 0.01, 1.7), fr, bevel=0.004, segs=1)
R.screen('cv', 0.48, 0.3, (-1.0, Y1 - 0.025, 1.7), '-Y', glow=0.25)

# ------------------------------------------------------------------------------------------------ light
K = float(os.environ.get('STUDIO_KEY', '0.5'))
R.light('AREA', 'key', (0.0, 0.2, 2.62), '#fff0dc', 130 * K, aim=(0, 0, -1), shape='RECTANGLE', size=3.4, size_y=2.8)
R.light('AREA', 'win', (cx, Y1 + 0.6, cz), '#fff3e2', 220 * K, aim=(0.05, -1, -0.15), size=wx1 - wx0, size_y=wz1 - wz0, shape='RECTANGLE')
R.light('AREA', 'fill', (1.8, -1.6, 2.6), '#ffe6c8', 40 * K, aim=(-0.4, 0.5, -1), shape='SQUARE', size=2.6)
R.bake_room('studio', focus=(-0.5, 1.0, 1.0), exposure=float(os.environ.get('ROOM_EXPO', '0.9')), sat=1.05, look='AgX - Base Contrast', edge_tint='#e0b89a', edge=0.6)
