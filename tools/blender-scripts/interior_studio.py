"""interior_studio.py - the studio room (door #ff4fd8, project "The island"), baked with room_bake.py.

    bash tools/blender-scripts/room_run.sh interior_studio.py draft     (layout)
    bash tools/blender-scripts/room_run.sh interior_studio.py           (final)

Writes world/rooms/studio/room.glb + baked.webp. Things: Thing_screen (ultrawide showing the island), Thing_board
(cork board with site pages), Thing_piano + PianoKeys (upright piano, 88 keys), Exit (door in the left wall).
Room 5.0 x 4.5 m, floor top Z 0, walls on +Y (back) and -X (left).
"""
import bpy, math, os, sys, random
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import room_bake as R                                                       # noqa: E402

R.reset()
rnd = random.Random(11)
M = R.mat
ACC = '#ff4fd8'
X0, X1, Y0, Y1, H = -2.5, 2.5, -2.25, 2.25, 2.8
T = 0.16


def box(*a, **k):
    return R.box(*a, **k)


def tilt(o, axis, ang):
    """Turn o about its own centre round a world axis (X, Y or Z)."""
    c = sum((o.matrix_world @ Vector(v) for v in o.bound_box), Vector()) / 8
    Mx = Matrix.Translation(c) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-c)
    o.matrix_world = Mx @ o.matrix_world
    return o


# ------------------------------------------------------------------------------------------------ shell
floor_m = M('#4a2c20', 0.5, kind='wood', scale=1.0)
slab_m = M('#2a2326', 0.8, kind='concrete')
wall_m = M('#2a1f3a', 0.9, kind='plaster', scale=1.0)
wall_b = M('#251c36', 0.9, kind='plaster')
trim_m = M('#e9e4de', 0.6, kind='plastic')
dark = M('#17151a', 0.45, kind='plastic')

# floor: boards (a slab body + wood top in strips for seams)
box('slab', (5.0, 4.5, 0.12), (0, 0, -0.072), slab_m, bevel=0.01)
n = 9
for i in range(n):
    w = 4.5 / n
    box('board%d' % i, (5.0 - rnd.uniform(0, 0.02), w - 0.006, 0.02), (0, Y0 + w * (i + 0.5), -0.01), floor_m, bevel=0.004, segs=1)
    # the wave texture reads along x; shift each plank's tone by a tiny height change
# back wall with a window opening x 0.95..2.25, z 0.95..2.3
bx0, bx1 = X0 - T, X1
yb = Y1 + T / 2
wx0, wx1, wz0, wz1 = 0.95, 2.25, 0.95, 2.3
box('bw_l', (wx0 - bx0, T, H), ((bx0 + wx0) / 2, yb, H / 2), wall_b)
box('bw_r', (bx1 - wx1, T, H), ((wx1 + bx1) / 2, yb, H / 2), wall_b)
box('bw_lo', (wx1 - wx0, T, wz0), ((wx0 + wx1) / 2, yb, wz0 / 2), wall_b)
box('bw_hi', (wx1 - wx0, T, H - wz1), ((wx0 + wx1) / 2, yb, (wz1 + H) / 2), wall_b)
# left wall with a door opening y -1.85..-0.95, z 0..2.1
xl = X0 - T / 2
d0, d1, dz = -1.85, -0.95, 2.1
box('lw_f', (T, d0 - Y0 + 0.0, H), (xl, (Y0 + d0) / 2, H / 2), wall_m)
box('lw_b', (T, Y1 - d1, H), (xl, (d1 + Y1) / 2, H / 2), wall_m)
box('lw_hi', (T, d1 - d0, H - dz), (xl, (d0 + d1) / 2, (dz + H) / 2), wall_m)
# skirting
box('skirt_b', (5.0, 0.02, 0.09), (0, Y1 - 0.01, 0.045), trim_m, bevel=0.004, segs=1)
box('skirt_l1', (0.02, d0 - Y0, 0.09), (X0 + 0.01, (Y0 + d0) / 2, 0.045), trim_m, bevel=0.004, segs=1)
box('skirt_l2', (0.02, Y1 - d1, 0.09), (X0 + 0.01, (d1 + Y1) / 2, 0.045), trim_m, bevel=0.004, segs=1)
# hidden ceiling keeps the light in
box('__ceil', (5.6, 5.0, 0.1), (0, 0, H + 0.05), M('#2a2630', 0.9))
box('__front', (5.4, 0.05, 3.0), (0, Y0 - 0.2, 1.4), M('#1c1a20', 0.9))
box('__right', (0.05, 5.0, 3.0), (X1 + 0.2, 0, 1.4), M('#1c1a20', 0.9))

# door (Exit): frame + leaf
dm = M('#2a2f3a', 0.45, kind='plastic')
box('dframe_t', (0.1, 1.0, 0.07), (X0 + 0.03, (d0 + d1) / 2, dz - 0.03), trim_m, bevel=0.005, segs=1)
box('dframe_a', (0.1, 0.06, dz), (X0 + 0.03, d0 - 0.02, dz / 2), trim_m, bevel=0.005, segs=1)
box('dframe_b', (0.1, 0.06, dz), (X0 + 0.03, d1 + 0.02, dz / 2), trim_m, bevel=0.005, segs=1)
leaf = box('door_leaf', (0.05, d1 - d0 - 0.08, dz - 0.05), (X0 + 0.05, (d0 + d1) / 2, (dz - 0.05) / 2 + 0.01), dm, bevel=0.006)
knob = R.ball('knob', 0.03, (X0 + 0.11, d1 - 0.1, 1.0), M('#b8b8bc', 0.25, 1.0), segs=12, rings=8)
pnl = box('door_panel', (0.02, 0.62, 0.9), (X0 + 0.085, (d0 + d1) / 2, 1.45), M('#232834', 0.5, kind='plastic'), bevel=0.01)
pnl2 = box('door_panel2', (0.02, 0.62, 0.7), (X0 + 0.085, (d0 + d1) / 2, 0.55), M('#232834', 0.5, kind='plastic'), bevel=0.01)
R.group([leaf, knob, pnl, pnl2], 'Exit')

# window frame, sill, glass-night plane, curtains
fm = M('#d9d4cc', 0.5, kind='plastic')
cx, cz = (wx0 + wx1) / 2, (wz0 + wz1) / 2
wy = Y1 - 0.02
box('wf_l', (0.05, 0.14, wz1 - wz0), (wx0 + 0.025, Y1 + 0.02, cz), fm, bevel=0.004, segs=1)
box('wf_r', (0.05, 0.14, wz1 - wz0), (wx1 - 0.025, Y1 + 0.02, cz), fm, bevel=0.004, segs=1)
box('wf_t', (wx1 - wx0, 0.14, 0.05), (cx, Y1 + 0.02, wz1 - 0.025), fm, bevel=0.004, segs=1)
box('wf_b', (wx1 - wx0, 0.14, 0.05), (cx, Y1 + 0.02, wz0 + 0.025), fm, bevel=0.004, segs=1)
box('wf_m', (0.035, 0.1, wz1 - wz0), (cx, Y1 + 0.04, cz), fm, bevel=0.004, segs=1)
box('wf_h', (wx1 - wx0, 0.1, 0.035), (cx, Y1 + 0.04, cz + 0.1), fm, bevel=0.004, segs=1)
box('sill', (wx1 - wx0 + 0.16, 0.26, 0.04), (cx, Y1 - 0.05, wz0 - 0.01), fm, bevel=0.006)
night = R.wall_plane('night', wx1 - wx0, wz1 - wz0, (cx, Y1 + T - 0.01, cz), '-Y', M('#2b3a66', 1.0, emit=0.9, emit_color='#2b3f7a'))
# curtain on the left side of the window, dark plum
cur = M('#3b2646', 0.95, kind='fabric', scale=2.0)
box('curtain', (0.28, 0.07, 1.75), (wx0 - 0.1, Y1 - 0.06, 1.55), cur, bevel=0.02, segs=2)
box('curtain2', (0.2, 0.06, 1.7), (wx0 + 0.12, Y1 - 0.06, 1.56), cur, bevel=0.02, segs=2)
R.rod('rail', (wx0 - 0.3, Y1 - 0.06, 2.45), (wx1 + 0.1, Y1 - 0.06, 2.45), 0.012, M('#1c1c20', 0.4, 0.9))

# ------------------------------------------------------------------------------------------------ desk
wood = M('#9a6a40', 0.45, kind='wood', scale=1.2)
oak = M('#8d6440', 0.5, kind='wood', scale=1.5)
white = M('#e2dedd', 0.5, kind='plastic')
black = M('#141317', 0.35, kind='plastic')
metal = M('#9a9ca4', 0.35, 1.0, kind='metal')
DX0, DX1, DY0, DY1, DZ = -1.55, 0.85, 1.5, 2.2, 0.74
dcx = (DX0 + DX1) / 2
box('desk_top', (DX1 - DX0, DY1 - DY0, 0.04), (dcx, (DY0 + DY1) / 2, DZ - 0.02), wood, bevel=0.008)
box('desk_leg_r', (0.04, 0.64, DZ - 0.04), (DX1 - 0.04, (DY0 + DY1) / 2, (DZ - 0.04) / 2), white, bevel=0.006, segs=1)
# drawer unit left
box('drawers', (0.45, 0.62, DZ - 0.04), (DX0 + 0.26, (DY0 + DY1) / 2 + 0.01, (DZ - 0.04) / 2), white, bevel=0.008)
for k in range(3):
    box('dr%d' % k, (0.01, 0.4, 0.17), (DX0 + 0.26, DY0 - 0.0 + 0.0, 0.14 + k * 0.2), M('#cfc9c4', 0.5), bevel=0.004, segs=1).location.y = DY0 + 0.075
    R.rod('dh%d' % k, (DX0 + 0.16, DY0 + 0.05, 0.2 + k * 0.2), (DX0 + 0.36, DY0 + 0.05, 0.2 + k * 0.2), 0.008, metal)
for k in range(3):
    R.cyl('dknob%d' % k, 0.012, 0.01, (DX0 + 0.26, DY0 - 0.01, 0.21 + k * 0.2), metal, rot=(math.pi / 2, 0, 0), verts=10)
box('dr_plinth', (0.43, 0.02, 0.03), (DX0 + 0.26, DY0 + 0.0, 0.02), M('#1c1a20', 0.5), bevel=0.004, segs=1)
# magenta LED strip under the desk front and a back strip
led = M('#ffffff', 0.4, emit=22.0, emit_color=ACC)
box('led_desk', (DX1 - DX0 - 0.1, 0.012, 0.012), (dcx, DY0 + 0.03, DZ - 0.05), led, bevel=0.002, segs=1)
box('led_back', (DX1 - DX0, 0.012, 0.014), (dcx, Y1 - 0.01, DZ + 0.4), led, bevel=0.002, segs=1)

# ultrawide monitor (Thing_screen): island 2:1
MW, MH = 1.02, 0.51
mcx, mcy, mcz = -0.35, 1.93, DZ + 0.16 + MH / 2 + 0.02
bez = M('#101014', 0.3, kind='plastic')
scr_parts = []
scr_parts.append(box('mon_body', (MW + 0.04, 0.035, MH + 0.04), (mcx, mcy, mcz), bez, bevel=0.008))
scr_parts.append(box('mon_chin', (0.3, 0.03, 0.03), (mcx, mcy - 0.012, mcz - MH / 2 - 0.035), bez, bevel=0.005))
scr_parts.append(R.rod('mon_neck', (mcx, mcy + 0.1, DZ + 0.02), (mcx, mcy + 0.03, mcz - MH / 2), 0.02, M('#1a1a1f', 0.3, 0.8)))
scr_parts.append(R.cyl('mon_foot', 0.17, 0.012, (mcx, mcy + 0.1, DZ + 0.008), M('#1a1a1f', 0.3, 0.8)))
R.screen('island', MW, MH, (mcx, mcy - 0.019, mcz), '-Y', glow=4.5)
R.group(scr_parts, 'Thing_screen')
# second monitor (the world's studio page), left, turned in a little
m2 = [box('mon2', (0.44, 0.03, 0.30), (-1.0, 1.95, DZ + 0.2), bez, bevel=0.006),
      R.rod('mon2_neck', (-1.0, 2.05, DZ + 0.02), (-1.0, 1.97, DZ + 0.1), 0.014, M('#1a1a1f', 0.3, 0.8)),
      R.cyl('mon2_foot', 0.1, 0.01, (-1.0, 2.05, DZ + 0.006), M('#1a1a1f', 0.3, 0.8))]
s2 = R.screen('site-projects', 0.41, 0.26, (-1.0, 1.934, DZ + 0.2), '-Y', glow=1.4)
R.turn(m2 + [s2], 0.22, (-1.0, 1.95, 0))
# keyboard, mouse, tablet
box('kb', (0.42, 0.14, 0.018), (-0.35, 1.68, DZ + 0.009), M('#2a2a31', 0.45, kind='plastic'), rot=(0, 0, 0.04), bevel=0.006)
for r_ in range(3):
    box('keys%d' % r_, (0.38, 0.03, 0.006), (-0.35, 1.64 + r_ * 0.035, DZ + 0.021), M('#d8d4d0', 0.5, kind='plastic'), rot=(0, 0, 0.04), bevel=0.002, segs=1)
box('mouse', (0.06, 0.1, 0.03), (0.0, 1.66, DZ + 0.015), M('#1d1d22', 0.3, kind='plastic'), rot=(0, 0, 0.3), bevel=0.012)
box('tablet', (0.30, 0.19, 0.012), (0.42, 1.68, DZ + 0.006), M('#18181c', 0.4, kind='plastic'), rot=(0, 0, -0.22), bevel=0.006)
box('tablet_area', (0.2, 0.12, 0.002), (0.42, 1.68, DZ + 0.013), M('#2d2d34', 0.3, kind='plastic'), rot=(0, 0, -0.22), bevel=0.002, segs=1)
R.rod('stylus', (0.55, 1.62, DZ + 0.012), (0.66, 1.57, DZ + 0.014), 0.006, M('#e8e8ec', 0.4))
# desk lamp (warm), right end
lampm = M('#25252b', 0.4, 0.6)
R.cyl('lamp_base', 0.07, 0.015, (0.7, 1.9, DZ + 0.008), lampm)
R.rod('lamp_a', (0.7, 1.9, DZ + 0.015), (0.62, 1.85, DZ + 0.34), 0.008, lampm)
R.rod('lamp_b', (0.62, 1.85, DZ + 0.34), (0.45, 1.8, DZ + 0.42), 0.008, lampm)
R.cyl('lamp_shade', 0.07, 0.1, (0.43, 1.79, DZ + 0.4), M('#d9d2c4', 0.6), rot=(0.9, 0.3, 0), r2=0.035)
R.ball('lamp_bulb', 0.025, (0.43, 1.79, DZ + 0.37), M('#ffd9a0', 0.3, emit=40.0, emit_color='#ffcf90'))
R.light('POINT', 'desklamp', (0.43, 1.77, DZ + 0.36), '#ffb870', 60.0, shadow_soft_size=0.05)
# mug, headphones, book stack, cables, pens
R.cyl('mug', 0.04, 0.095, (-0.95, 1.62, DZ + 0.048), M('#ff4fd8', 0.35), verts=20)
R.tube('mug_h', [(-0.91, 1.62, DZ + 0.07), (-0.875, 1.62, DZ + 0.06), (-0.91, 1.62, DZ + 0.03)], 0.006, M('#ff4fd8', 0.35))
R.cyl('mug_in', 0.034, 0.004, (-0.95, 1.62, DZ + 0.097), M('#2a1608', 0.2))
R.tube('hp_band', [(0.2, 1.95, DZ + 0.02), (0.2, 1.95, DZ + 0.12), (0.28, 1.95, DZ + 0.16), (0.36, 1.95, DZ + 0.12), (0.36, 1.95, DZ + 0.02)], 0.012, black)
R.cyl('hp_l', 0.045, 0.03, (0.2, 1.95, DZ + 0.04), black, rot=(0, math.pi / 2, 0))
R.cyl('hp_r', 0.045, 0.03, (0.36, 1.95, DZ + 0.04), black, rot=(0, math.pi / 2, 0))
for i, (c, w, h) in enumerate([('#e2b84b', 0.22, 0.03), ('#c24d6b', 0.2, 0.025), ('#3f6fb5', 0.24, 0.035)]):
    box('bk%d' % i, (w, 0.16, h), (-1.27 + rnd.uniform(-0.01, 0.01), 1.72, DZ + h / 2 + sum([0.03, 0.025, 0.035][:i])), M(c, 0.7, kind='paper'),
        rot=(0, 0, rnd.uniform(-0.15, 0.15)), bevel=0.004, segs=1)
for i in range(3):
    R.rod('cable%d' % i, (-0.7 + i * 0.15, 2.15, DZ), (-0.7 + i * 0.15, 2.17, 0.0), 0.007, black)
R.tube('cable_floor', [(-0.55, 2.17, 0.01), (-0.2, 2.1, 0.01), (0.3, 2.17, 0.01), (0.9, 2.0, 0.01)], 0.008, black)
for i, c in enumerate(['#ff4fd8', '#37c0e0', '#f5d24a']):
    R.cyl('pen%d' % i, 0.007, 0.15, (-1.02 + i * 0.013, 1.55, DZ + 0.075 + i * 0.002), M(c, 0.4), rot=(0.2, 0.06 * i, 0), verts=8)
R.cyl('penjar', 0.035, 0.09, (-1.0, 1.55, DZ + 0.045), M('#6a6a72', 0.4, 0.9), verts=16)
# the back strip's glow plus a small speaker pair
for sx in (-0.88, 0.24):
    box('spk%d' % (sx > 0), (0.1, 0.1, 0.17), (sx, 2.05, DZ + 0.085), M('#232328', 0.5, kind='fabric'), bevel=0.01)
    R.cyl('spk_c%d' % (sx > 0), 0.03, 0.01, (sx, 2.0, DZ + 0.065), M('#101012', 0.3), rot=(math.pi / 2, 0, 0))

# chair, pushed out and turned
cmx, cmy = -0.1, 0.85
cf = M('#ff4fd8', 0.7, kind='fabric', scale=1.5)
cb = M('#1a1a1f', 0.5, kind='plastic')
ch = []
ch.append(box('c_seat', (0.5, 0.5, 0.09), (cmx, cmy, 0.48), cf, bevel=0.03, segs=3))
ch.append(box('c_back', (0.48, 0.08, 0.6), (cmx, cmy - 0.28, 0.82), cf, rot=(-0.12, 0, 0), bevel=0.03, segs=3))
ch.append(box('c_head', (0.3, 0.07, 0.16), (cmx, cmy - 0.34, 1.2), cf, rot=(-0.12, 0, 0), bevel=0.025, segs=3))
ch.append(R.rod('c_post', (cmx, cmy, 0.1), (cmx, cmy, 0.44), 0.03, M('#2a2a30', 0.35, 1.0)))
for i in range(5):
    a = i * 2 * math.pi / 5
    ch.append(R.rod('c_leg%d' % i, (cmx, cmy, 0.1), (cmx + 0.27 * math.cos(a), cmy + 0.27 * math.sin(a), 0.045), 0.018, cb))
    ch.append(R.ball('c_wh%d' % i, 0.03, (cmx + 0.28 * math.cos(a), cmy + 0.28 * math.sin(a), 0.03), cb, segs=10, rings=6))
for sx in (-0.27, 0.27):
    ch.append(R.rod('c_arm%d' % (sx > 0), (cmx + sx, cmy - 0.1, 0.5), (cmx + sx, cmy - 0.1, 0.68), 0.015, cb))
    ch.append(box('c_armp%d' % (sx > 0), (0.07, 0.3, 0.035), (cmx + sx, cmy - 0.02, 0.69), cb, bevel=0.012))
R.turn(ch, 0.9, (cmx, cmy, 0))

# ------------------------------------------------------------------------------------------------ left wall: board, sofa
board_c = (-0.0, 0.0)
by0, by1, bz0, bz1 = -0.55, 1.15, 1.45, 2.45
bcy, bcz = (by0 + by1) / 2, (bz0 + bz1) / 2
bd = []
bd.append(box('b_frame', (0.05, by1 - by0 + 0.08, bz1 - bz0 + 0.08), (X0 + 0.025, bcy, bcz), M('#2b2b31', 0.4, 0.5, kind='metal'), bevel=0.01))
bd.append(box('b_cork', (0.03, by1 - by0, bz1 - bz0), (X0 + 0.05, bcy, bcz), M('#8a6240', 0.9, kind='concrete', scale=3.0), bevel=0.004, segs=1))
prints = [('site-studio', 0.62, 0.3875, -0.2, 2.12, 0.04), ('site-outside', 0.5, 0.3125, 0.45, 2.16, -0.05),
          ('site-building', 0.5, 0.3125, 0.12, 1.7, 0.03)]
pin_m = M('#ff4fd8', 0.3)
for key, w, h, py, pz, a in prints:
    pb = box('pp_' + key, (0.006, w + 0.03, h + 0.04), (X0 + 0.068, py, pz), M('#f1ede4', 0.7, kind='paper'), bevel=0.002, segs=1)
    tilt(pb, 'X', a); bd.append(pb)
    sc = R.screen(key, w, h, (X0 + 0.074, py, pz), '+X', glow=0.18)
    tilt(sc, 'X', a)
    for dy, dz_ in ((-w / 2 + 0.03, h / 2 + 0.008), (w / 2 - 0.03, h / 2 + 0.008)):
        pc = Vector((dy, dz_)); ca, sa = math.cos(a), math.sin(a)
        bd.append(R.ball('pin', 0.011, (X0 + 0.08, py + pc.x * ca - pc.y * sa, pz + pc.x * sa + pc.y * ca), pin_m, segs=8, rings=6))
# string of paper notes between
for i, (c, py, pz) in enumerate([('#f5d24a', -0.4, 1.72), ('#37c0e0', 0.7, 1.74), ('#ff4fd8', 0.86, 2.22)]):
    nb = box('note%d' % i, (0.006, 0.1, 0.1), (X0 + 0.07, py, pz), M(c, 0.7, kind='paper'), rot=(rnd.uniform(-0.2, 0.2), 0, 0), bevel=0.002, segs=1)
    bd.append(nb)
bd.append(box('b_led', (0.014, by1 - by0 + 0.1, 0.014), (X0 + 0.03, bcy, bz0 - 0.07), led, bevel=0.002, segs=1))
R.group(bd, 'Thing_board')
# floor lamp (warm)
R.cyl('fl_base', 0.12, 0.02, (-1.45, -0.95, 0.01), lampm)
R.rod('fl_pole', (-1.45, -0.95, 0.02), (-1.45, -0.95, 1.55), 0.012, lampm)
R.cyl('fl_shade', 0.17, 0.26, (-1.45, -0.95, 1.55), M('#e6dcc8', 0.7, emit=1.2, emit_color='#ffcf90'), r2=0.11, verts=24)
R.light('POINT', 'floorlamp', (-1.45, -0.95, 1.45), '#ffb06a', 45.0, shadow_soft_size=0.12)

# ------------------------------------------------------------------------------------------------ upright piano (left wall, faces +X)
def tiltp(objs, axis, ang, pivot):
    Mx = Matrix.Translation(pivot) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-Vector(pivot))
    for o in objs:
        o.matrix_world = Mx @ o.matrix_world


walnut = M('#3a2418', 0.42, kind='wood', scale=1.3)
walnut_d = M('#1f130c', 0.5, kind='wood', scale=1.3)
brassm = M('#d9a63c', 0.3)
paperm = M('#efe9da', 0.8, kind='paper')
inkm = M('#1a1a22', 0.6)
PIANO = []


def pb(o):
    PIANO.append(o)
    return o


PYC = 0.3
# plinth, toe blocks, cheeks, back core
pb(box('pn_base', (0.58, 1.40, 0.09), (-2.195, PYC, 0.045), walnut_d, bevel=0.004, segs=1))
for yy in (-0.40, 1.00):
    pb(box('pn_toe', (0.65, 0.10, 0.12), (-2.165, yy, 0.06), walnut, bevel=0.008))
    pb(box('pn_cheek', (0.60, 0.06, 1.045), (-2.19, yy + (0.02 if yy < 0 else -0.02), 0.6425), walnut, bevel=0.008))
pb(box('pn_core', (0.59, 1.38, 1.045), (-2.195, PYC, 0.6425), walnut_d, bevel=0.003, segs=1))
# lower knee panel with a raised frame, upper front panel, name board with brass plate
pb(box('pn_knee', (0.03, 1.38, 0.53), (-1.885, PYC, 0.355), walnut, bevel=0.006))
pb(box('pn_knee_in', (0.008, 1.0, 0.38), (-1.866, PYC, 0.355), walnut_d, bevel=0.003, segs=1))
pb(box('pn_upper', (0.02, 1.38, 0.385), (-1.89, PYC, 0.9725), walnut, bevel=0.005))
pb(box('pn_name', (0.022, 1.23, 0.06), (-1.889, PYC, 0.75), walnut, bevel=0.004))
pb(box('pn_plate', (0.004, 0.16, 0.022), (-1.876, PYC, 0.75), brassm, bevel=0.001, segs=1))
# keybed, key slip, arms
pb(box('pn_bed', (0.175, 1.38, 0.08), (-1.8125, PYC, 0.659), walnut_d, bevel=0.003, segs=1))
pb(box('pn_slip', (0.046, 1.38, 0.112), (-1.703, PYC, 0.656), walnut, bevel=0.004))
for yy in (-0.3825, 0.9825):
    pb(box('pn_arm', (0.22, 0.135, 0.625), (-1.79, yy, 0.4325), walnut, bevel=0.01))
# lid
pb(box('pn_lid', (0.63, 1.52, 0.035), (-2.18, PYC, 1.1825), walnut, bevel=0.01))
# music desk: ledge, board, open score with staff lines (built upright, then leaned back)
pb(box('pn_ledge', (0.12, 1.0, 0.018), (-1.82, PYC, 0.92), walnut, bevel=0.004))
md = [box('pn_md', (0.012, 1.0, 0.30), (-1.775, PYC, 1.079), walnut, bevel=0.004)]
for sgn in (-1, 1):
    py_ = PYC + sgn * 0.222
    md.append(box('score_pg', (0.003, 0.44, 0.26), (-1.7665, py_, 1.08), paperm, bevel=0.0005, segs=1))
    for s in range(3):
        for ln in range(5):
            md.append(box('staff', (0.001, 0.38, 0.0007), (-1.7645, py_, 1.17 - 0.08 * s - 0.006 * ln), inkm, bevel=0, segs=1))
tiltp(md, 'Y', -0.22, Vector((-1.775, PYC, 0.929)))
PIANO.extend(md)
# pedals
for yy in (0.18, 0.30, 0.42):
    pb(R.rod('pedal_r', (-1.865, yy, 0.30), (-1.84, yy, 0.07), 0.005, brassm, verts=8))
    pb(box('pedal', (0.09, 0.045, 0.012), (-1.80, yy, 0.062), brassm, bevel=0.003))
# bench, a little pulled out
bn = []
bcx, bcy = -1.24, 0.34
bn.append(box('bn_seat', (0.36, 0.75, 0.07), (bcx, bcy, 0.445), M('#2a1c18', 0.5, kind='fabric', scale=2.0), bevel=0.03, segs=3))
bn.append(box('bn_apron', (0.34, 0.73, 0.05), (bcx, bcy, 0.385), walnut, bevel=0.004))
for sx in (-0.15, 0.15):
    for sy in (-0.33, 0.33):
        bn.append(box('bn_leg', (0.04, 0.04, 0.38), (bcx + sx, bcy + sy, 0.19), walnut, bevel=0.006))
R.turn(bn, 0.07, (bcx, bcy, 0))
PIANO.extend(bn)
# brass lamp on the lid, warm light on the keys and the score
LX, LY = -1.90, 0.62
pb(R.cyl('pl_base', 0.06, 0.02, (-2.2, 0.95, 1.21), brassm, verts=20))
pb(R.rod('pl_pole', (-2.2, 0.95, 1.2), (-2.2, 0.95, 1.34), 0.008, brassm))
pb(R.rod('pl_boom', (-2.2, 0.95, 1.34), (LX, LY, 1.35), 0.007, brassm))
pb(R.cyl('pl_shade', 0.075, 0.09, (LX, LY, 1.305), M('#1f6a50', 0.35), r2=0.03, verts=24))
pb(R.ball('pl_bulb', 0.02, (LX, LY, 1.26), M('#ffd9a0', 0.3, emit=40.0, emit_color='#ffcf90'), segs=10, rings=6))
R.light('POINT', 'pianolamp', (LX, LY, 1.23), '#ffb870', 38.0, shadow_soft_size=0.04)
# metronome and a short stack of scores
mx_, my_ = -2.12, -0.2
pb(R.cyl('met', 0.06, 0.17, (mx_, my_, 1.2 + 0.085), walnut, r2=0.02, verts=4, rot=(0, 0, math.pi / 4)))
pb(R.rod('met_rod', (mx_ + 0.036, my_, 1.215), (mx_ + 0.03, my_ + 0.02, 1.34), 0.003, brassm, verts=6))
pb(box('met_wt', (0.014, 0.014, 0.02), (mx_ + 0.032, my_ + 0.012, 1.3), brassm, bevel=0.002, segs=1))
zz = 1.2
for i, c in enumerate(['#e9e1cf', '#c24d6b', '#3f6fb5']):
    pb(box('sc%d' % i, (0.23, 0.31, 0.011), (-2.2, 0.38, zz + 0.0055), M(c, 0.7, kind='paper'), rot=(0, 0, 0.12 * (i - 1) + 0.05), bevel=0.002, segs=1))
    zz += 0.011
R.group(PIANO, 'Thing_piano')
R.light('AREA', 'pianofill', (-0.9, 0.3, 1.9), '#ffc9a0', 55.0, aim=(-1, 0, -0.55), size=1.3, size_y=0.5, shape='RECTANGLE')

# keyboard: 88 keys A0..C8, low end at -Y (contract with the browser: pitch 0.0235, white 0.022 x 0.150 x 0.020)
KT = 0.72
KP = 0.0235
KXR = -1.875
KS = PYC - 52 * KP / 2
kw_m = M('#ece6da', 0.4)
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



# ------------------------------------------------------------------------------------------------ corner shelf (back-left)
sh = M('#7d5a3d', 0.5, kind='wood', scale=1.3)
SX0, SX1, SY0, SY1 = -2.46, -1.62, 1.82, 2.2
SH = 2.0
box('sh_l', (0.03, SY1 - SY0, SH), (SX0 + 0.015, (SY0 + SY1) / 2, SH / 2), sh, bevel=0.005, segs=1)
box('sh_r', (0.03, SY1 - SY0, SH), (SX1 - 0.015, (SY0 + SY1) / 2, SH / 2), sh, bevel=0.005, segs=1)
for z in (0.04, 0.5, 0.95, 1.4, 1.98):
    box('shelf', (SX1 - SX0, SY1 - SY0, 0.03), ((SX0 + SX1) / 2, (SY0 + SY1) / 2, z), sh, bevel=0.005, segs=1)
sx_c = (SX0 + SX1) / 2
# row z 0.5-0.95: boxes (plain colours)
for i, (c, w, h) in enumerate([('#c9b79a', 0.2, 0.3), ('#37c0e0', 0.18, 0.22), ('#e9e4de', 0.16, 0.36), ('#c24d6b', 0.14, 0.2)]):
    box('storebox%d' % i, (w, 0.26, h), (SX0 + 0.1 + i * 0.2 - 0.0 if False else SX0 + 0.12 + i * 0.19, 2.04 + rnd.uniform(-0.02, 0.02), 0.515 + h / 2), M(c, 0.7, kind='paper'), bevel=0.008)
# row z 0.95-1.4: books
bx_ = SX0 + 0.05
for i in range(11):
    w = rnd.uniform(0.025, 0.045); h = rnd.uniform(0.2, 0.36)
    c = rnd.choice(['#e2b84b', '#c24d6b', '#3f6fb5', '#e9e4de', '#4a8f6a', '#ff4fd8', '#7a5aa8'])
    box('book%d' % i, (w, 0.22, h), (bx_ + w / 2, 2.04, 0.965 + h / 2), M(c, 0.7, kind='paper'), rot=(0, 0, 0), bevel=0.003, segs=1)
    bx_ += w + 0.004
# figures row z 1.4-1.98: a plane model, a robot, a ship
pm = M('#f4f0ea', 0.4, kind='plastic')
pa = M('#ff4fd8', 0.4)
mod = []
px, py, pz = sx_c, 2.04, 1.62
mod.append(R.cyl('pl_body', 0.025, 0.28, (px, py, pz), pm, rot=(0, math.pi / 2, 0.3), verts=14, r2=0.02))
mod.append(box('pl_wing', (0.05, 0.3, 0.008), (px + 0.015, py, pz), pm, rot=(0, 0, 0.3), bevel=0.003, segs=1))
mod.append(box('pl_tail', (0.03, 0.12, 0.006), (px - 0.12, py - 0.03, pz + 0.0), pa, rot=(0, 0, 0.3), bevel=0.002, segs=1))
mod.append(box('pl_fin', (0.04, 0.006, 0.07), (px - 0.12, py - 0.03, pz + 0.035), pa, rot=(0, 0, 0.3), bevel=0.002, segs=1))
mod.append(R.rod('pl_stand', (px, py, pz - 0.02), (px, py, 1.42), 0.006, M('#2a2a30', 0.3, 1.0)))
rob = M('#c9c9d2', 0.35, 0.6)
R.box('rob_b', (0.08, 0.06, 0.1), (SX0 + 0.12, 2.04, 1.47), rob)
R.ball('rob_h', 0.035, (SX0 + 0.12, 2.04, 1.56), rob, segs=12, rings=8)
R.ball('rob_e', 0.012, (SX0 + 0.12, 2.0, 1.565), M('#ff4fd8', 0.3, emit=30.0, emit_color=ACC), segs=8, rings=6)
box('trophy_b', (0.07, 0.07, 0.03), (SX1 - 0.12, 2.04, 1.425), M('#2a2a30', 0.4), bevel=0.004)
R.cyl('trophy', 0.025, 0.1, (SX1 - 0.12, 2.04, 1.5), M('#e2b84b', 0.25, 1.0), r2=0.04)
# lowest: a stack of print tubes, a rolled mat
for i in range(3):
    R.cyl('tube%d' % i, 0.04, 0.34, (SX0 + 0.12 + i * 0.09, 2.04, 0.06 + 0.04), M(['#e9e1cf', '#37c0e0', '#c24d6b'][i], 0.6, kind='paper'), verts=14)
R.cyl('mat', 0.06, 0.4, (sx_c + 0.2, 2.0, 0.1), M('#ff4fd8', 0.7, kind='fabric'), rot=(0, math.pi / 2, 0.0), verts=16)
# magenta strip on the shelf side, glowing on the wall
box('led_shelf', (0.012, 0.012, SH - 0.1), (SX1 + 0.012, SY1 - 0.01, SH / 2), led, bevel=0.002, segs=1)

# ------------------------------------------------------------------------------------------------ console under the window with the 3D printer
CX0, CX1, CY0, CY1 = 0.95, 2.4, 1.82, 2.2
box('con_top', (CX1 - CX0, CY1 - CY0, 0.04), ((CX0 + CX1) / 2, (CY0 + CY1) / 2, 0.52), oak, bevel=0.008)
for lx in (CX0 + 0.04, CX1 - 0.04):
    for ly in (CY0 + 0.04, CY1 - 0.04):
        R.rod('con_leg', (lx, ly, 0.0), (lx, ly, 0.5), 0.016, M('#1c1c20', 0.4, 0.8))
box('con_shelf', (CX1 - CX0 - 0.1, CY1 - CY0 - 0.06, 0.025), ((CX0 + CX1) / 2, (CY0 + CY1) / 2, 0.2), oak, bevel=0.005, segs=1)
for i, c in enumerate(['#3b3e48', '#c9b79a', '#ff4fd8']):
    box('cbox%d' % i, (0.22, 0.26, 0.14 + 0.02 * i), (1.1 + i * 0.26, 2.0, 0.21 + 0.07 + 0.01 * i), M(c, 0.7, kind='paper'), rot=(0, 0, rnd.uniform(-0.2, 0.2)), bevel=0.01)
# printer (frame + gantry + bed + spool)
prm = M('#2a2a31', 0.4, 0.6, kind='plastic')
pcx, pcy = 1.3, 2.0
R.box('pr_base', (0.36, 0.34, 0.06), (pcx, pcy, 0.56), prm)
for sx in (-0.16, 0.16):
    R.box('pr_post%d' % (sx > 0), (0.03, 0.03, 0.36), (pcx + sx, pcy + 0.14, 0.77), prm)
R.box('pr_top', (0.35, 0.05, 0.03), (pcx, pcy + 0.14, 0.95), prm)
R.box('pr_gantry', (0.34, 0.025, 0.025), (pcx, pcy + 0.12, 0.77), M('#9a9ca4', 0.3, 1.0))
R.box('pr_head', (0.05, 0.05, 0.05), (pcx + 0.04, pcy + 0.08, 0.745), M('#ff4fd8', 0.4))
R.box('pr_bed', (0.28, 0.26, 0.012), (pcx, pcy - 0.02, 0.6), M('#101014', 0.3, kind='plastic'))
R.box('pr_part', (0.07, 0.06, 0.07), (pcx + 0.02, pcy - 0.02, 0.64), M('#ff4fd8', 0.35))
R.cyl('pr_spool', 0.07, 0.05, (pcx + 0.04, pcy + 0.2, 1.0), M('#37c0e0', 0.5), rot=(0, math.pi / 2, 0), verts=24)
R.box('pr_led', (0.3, 0.012, 0.012), (pcx, pcy - 0.15, 0.93), led)
# bonsai-ish desk plant, big floor plant by the window
potm = M('#d9d4cc', 0.6, kind='plastic')
lf1 = M('#3a8a50', 0.55, kind='plastic'); lf2 = M('#52a862', 0.55, kind='plastic')
R.cyl('pot', 0.17, 0.3, (2.12, 0.5, 0.15), potm, r2=0.15, verts=24)
R.cyl('soil', 0.15, 0.02, (2.12, 0.5, 0.3), M('#2a1a10', 0.9))
for i in range(16):
    a = rnd.uniform(0, 6.28); r = rnd.uniform(0.06, 0.28); h = rnd.uniform(0.4, 1.0)
    tip = Vector((2.12 + math.cos(a) * r * 1.3, 0.5 + math.sin(a) * r * 1.3, 0.3 + h))
    R.rod('stem%d' % i, (2.12, 0.5, 0.3), tip, 0.006, M('#2a5a35', 0.6), verts=6)
    for k in range(2):
        R.ball('leaf%d_%d' % (i, k), 0.085, tip + Vector((0, 0, -0.09 * k)), lf1 if (i + k) % 2 else lf2,
               scale=(1.0, 0.35, 1.9 - 0.3 * k), rot=(0.3 * rnd.uniform(-1, 1), 0.3 * rnd.uniform(-1, 1), a), segs=10, rings=6)
# small plant on the desk edge
R.cyl('dpot', 0.05, 0.08, (0.62, 2.1, DZ + 0.04), M('#ff4fd8', 0.5), r2=0.04, verts=16)
for i in range(7):
    a = i * 0.9
    R.ball('dleaf%d' % i, 0.03, (0.62 + math.cos(a) * 0.03, 2.1 + math.sin(a) * 0.03, DZ + 0.12 + 0.02 * (i % 3)), lf2, scale=(0.6, 0.6, 2.4), rot=(0.4 * math.cos(a), 0.4 * math.sin(a), 0), segs=8, rings=5)

# ------------------------------------------------------------------------------------------------ rug, beanbag, clutter
rug = M('#4a1c50', 1.0, kind='carpet', scale=1.0)
rg = box('rug', (2.5, 1.9, 0.015), (0.3, -0.05, 0.008), rug, rot=(0, 0, 0.12), bevel=0.006, segs=1)
box('rug_in', (2.0, 1.4, 0.004), (0.3, -0.05, 0.017), M('#2a1a30', 1.0, kind='carpet'), rot=(0, 0, 0.12), bevel=0.002, segs=1)
box('rug_in2', (1.4, 0.8, 0.004), (0.3, -0.05, 0.02), M('#ff4fd8', 1.0, kind='carpet'), rot=(0, 0, 0.12), bevel=0.002, segs=1)
# beanbag
bb = M('#34457a', 0.95, kind='fabric', scale=1.5)
R.ball('bean', 0.42, (1.0, 0.3, 0.26), bb, scale=(1.0, 1.0, 0.62), rot=(0, 0, 0.5), segs=24, rings=12)
R.ball('bean2', 0.3, (0.88, 0.45, 0.46), bb, scale=(1.0, 0.9, 0.7), rot=(0.3, 0.2, 0.5), segs=20, rings=10)
# laptop closed on the beanbag side, a speaker, and a stack of a few boxes on the floor
box('floorbox1', (0.4, 0.3, 0.26), (2.2, 0.0, 0.13), M('#c9b79a', 0.8, kind='paper'), rot=(0, 0, 0.4), bevel=0.01)
box('floorbox2', (0.34, 0.26, 0.2), (2.2, 0.02, 0.36), M('#8d6440', 0.8, kind='paper'), rot=(0, 0, 0.1), bevel=0.01)
box('floorbox3', (0.22, 0.22, 0.16), (2.15, -0.1, 0.08), M('#37c0e0', 0.8, kind='paper'), rot=(0, 0, 0.6), bevel=0.01)
for fb, tp in (('floorbox1', 0.26), ('floorbox2', 0.2)):
    pass
box('tape1', (0.05, 0.31, 0.003), (2.2, 0.0, 0.262), M('#d8c9a8', 0.5, kind='plastic'), rot=(0, 0, 0.4), bevel=0.001, segs=1)
box('label1', (0.12, 0.003, 0.08), (2.0, -0.17, 0.14), M('#f1ede4', 0.7, kind='paper'), rot=(0, 0, 0.4), bevel=0.001, segs=1)
box('tape2', (0.05, 0.27, 0.003), (2.2, 0.02, 0.462), M('#d8c9a8', 0.5, kind='plastic'), rot=(0, 0, 0.1), bevel=0.001, segs=1)
R.tube('bean_seam', [(0.62, 0.3, 0.3), (0.85, 0.12, 0.5), (1.1, 0.12, 0.5), (1.35, 0.3, 0.3)], 0.006, M('#1e2850', 0.95, kind='fabric'))
R.rod('bean_handle', (0.75, 0.62, 0.52), (0.95, 0.66, 0.54), 0.012, M('#1e2850', 0.95, kind='fabric'))
for lx in (-0.1, 0.1):
    R.cyl('fl_foot%d' % (lx > 0), 0.02, 0.03, (-1.45 + lx, -0.95, 0.015), lampm, verts=10)
# a wall print behind the desk, over the speakers
fr = M('#1a1a1f', 0.4, kind='plastic')
for key, fx, fz, w, h in (('site-projects', 1.55, 2.2, 0.0, 0.0),):
    pass
fr1 = box('frame1', (0.54, 0.02, 0.36), (-1.0, Y1 - 0.01, 1.7), fr, bevel=0.004, segs=1)
R.screen('cv', 0.48, 0.3, (-1.0, Y1 - 0.025, 1.7), '-Y', glow=0.25)
R.rod('wire', (-1.1, Y1 - 0.01, 1.7), (-1.0, Y1 - 0.01, 1.95), 0.002, black)
# the neon: a wave of tube on the back wall above the monitor
R.tube('neon', [(-0.9, Y1 - 0.02, 2.2), (-0.65, Y1 - 0.02, 2.4), (-0.4, Y1 - 0.02, 2.2), (-0.15, Y1 - 0.02, 2.4), (0.1, Y1 - 0.02, 2.2)], 0.011,
       M('#ffb0ee', 0.3, emit=70.0, emit_color=ACC), res=8)

# ------------------------------------------------------------------------------------------------ light
R.light('AREA', 'win', (cx, Y1 + 0.6, cz), '#5f86ff', 900.0, aim=(0.05, -1, -0.15), size=wx1 - wx0, size_y=wz1 - wz0, shape='RECTANGLE')
R.light('AREA', 'magenta_wall', (-1.0, 2.05, 2.55), ACC, 260.0, aim=(0, -0.2, -1), size=1.8, size_y=0.12, shape='RECTANGLE')
R.light('AREA', 'magenta_board', (X0 + 0.24, 0.3, 1.41), ACC, 45.0, aim=(-1, 0, 0.5), size=1.7, size_y=0.05, shape='RECTANGLE')
R.light('POINT', 'fill', (1.6, -1.4, 2.5), '#6a62b0', 10.0, shadow_soft_size=0.4)

R.light('AREA', 'ceilfill', (0, 0.2, 2.7), '#7a70b8', 5.0, aim=(0, 0, -1), size=3.5, size_y=3.0, shape='RECTANGLE')
R.light('AREA', 'doorwash', (-2.2, -1.4, 2.5), '#ffd2b0', 12.0, aim=(-0.3, 0, -1), size=0.6, size_y=0.6, shape='RECTANGLE')
R.bake_room('studio', focus=(-0.5, 1.0, 1.0), exposure=float(os.environ.get('STUDIO_EXPO', '1.0')), sat=1.2, look='AgX - Punchy', edge_tint='#6a4a9a', edge=0.7)
