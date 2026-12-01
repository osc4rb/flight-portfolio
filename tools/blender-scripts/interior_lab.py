"""interior_lab.py - the RF lab room (id 'lab'): a cadet's bench room, baked like the other rooms.
Run: bash tools/blender-scripts/room_run.sh interior_lab.py [draft]
Writes world/rooms/lab/room.glb + baked.webp. Things: monitor, rack, board. Exit: door in the left wall.
"""
import bpy, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R  # noqa: E402

PI = math.pi
R.reset()
M = R.mat
LIME = '#b6f04a'

# ---------------------------------------------------------------- materials
wall_m = M('#2d4466', 0.92, kind='plaster', scale=1.0)
wall_in = M('#24385a', 0.92, kind='plaster')
cap_m = M('#8a8f96', 0.8, kind='concrete')
slab_m = M('#6a6a78', 0.9, kind='concrete', scale=0.8)
floor_m = M('#7a4624', 0.5, kind='wood', scale=1.0)
rug_m = M('#1e6560', 0.98, kind='carpet')
rug2_m = M('#143f42', 0.98, kind='carpet')
desk_m = M('#9a6a3a', 0.5, kind='wood', scale=1.4)
dark_wood = M('#3a2214', 0.55, kind='wood', scale=1.3)
metal_dk = M('#2c3036', 0.4, 0.85, kind='metal')
metal_lt = M('#a9afb6', 0.35, 0.9, kind='metal')
alu = M('#c3c8ce', 0.3, 0.9, kind='metal')
black = M('#17191c', 0.45, kind='plastic')
black_soft = M('#101214', 0.8, kind='plastic')
grey_pl = M('#5c6168', 0.5, kind='plastic')
beige = M('#b9b09c', 0.55, kind='plastic')
white_pl = M('#d9d9d4', 0.5, kind='plastic')
cork = M('#a77c4f', 0.95, kind='carpet', scale=0.5)
paper = M('#e6e1d3', 0.9, kind='paper')
frame_m = M('#241d17', 0.5, kind='wood')
lime_m = M(LIME, 0.4, emit=7.0)
lime_pl = M(LIME, 0.5, kind='plastic')
amber_led = M('#ffae3a', 0.4, emit=8.0)
red_led = M('#ff3b2a', 0.4, emit=7.0)
cyan_led = M('#35d6ff', 0.4, emit=6.0)
green_led = M('#5cff6b', 0.4, emit=6.0)
dark_glass = M('#0a1316', 0.2, emit=0.5, emit_color='#1c4a4d')
scope_scr = M('#0b1f17', 0.2, emit=0.9, emit_color='#27a35a')
night = M('#0a1430', 1.0, emit=0.9, emit_color='#2a4a9a')
star = M('#ffffff', 1.0, emit=9.0)
cityl = M('#ffcf70', 1.0, emit=7.0)
coax = M('#101112', 0.5, kind='plastic')
coax_b = M('#222a33', 0.5, kind='plastic')
cable_w = M('#d8d4c8', 0.5, kind='plastic')
cable_r = M('#a32a22', 0.5, kind='plastic')
cable_y = M('#c8a42a', 0.5, kind='plastic')
pcb = M('#1c6b3a', 0.35)
copper = M('#b97a45', 0.3, 0.9)
fabric_c = M('#2a2f38', 0.98, kind='fabric')
fabric_g = M('#4a5a3a', 0.98, kind='fabric')
cardboard = M('#a98558', 0.95, kind='paper')
cardboard2 = M('#8e6e45', 0.95, kind='paper')
orange_pl = M('#e0702a', 0.5, kind='plastic')
blue_pl = M('#2c5aa8', 0.5, kind='plastic')
red_pl = M('#a8322c', 0.5, kind='plastic')
yellow_pl = M('#d8b32e', 0.5, kind='plastic')
leaf = M('#3f7a3a', 0.8, kind='fabric')
pot = M('#b86a4b', 0.8, kind='concrete')
glass_m = M('#9fb7c4', 0.15)


class cap:
    """collect every object made inside the with-block"""
    def __enter__(self):
        self.before = set(bpy.context.scene.objects); self.objs = []; return self

    def __exit__(self, *a):
        self.objs = [o for o in bpy.context.scene.objects if o not in self.before and o.type == 'MESH']


def B(size, loc, m, rot=(0, 0, 0), bev=0.008):
    return R.box('b', size, loc, m, rot, bevel=min(bev, min(size) * 0.45), segs=2)


def C(r, d, loc, m, rot=(0, 0, 0), v=20, bev=0.003, r2=None):
    return R.cyl('c', r, d, loc, m, rot, v, bevel=min(bev, r * 0.4), r2=r2)


XR = (0, PI / 2, 0)   # cylinder axis along X
YR = (PI / 2, 0, 0)   # cylinder axis along Y


# ---------------------------------------------------------------- shell
X0, X1, Y0, Y1, T, H = -2.5, 2.5, -2.25, 2.25, 0.15, 2.8
B((X1 - X0 + T + 0.04, Y1 - Y0 + T + 0.04, 0.13), ((X0 - T + X1) / 2, (Y0 + Y1 + T) / 2, -0.065), slab_m, bev=0.012)
B((X1 - X0 - 0.02, Y1 - Y0 - 0.02, 0.02), (0, 0, 0.0), floor_m, bev=0.002)

WX0, WX1, WZ0, WZ1 = 1.2, 2.3, 1.0, 2.2          # window in the back wall
DY0, DY1, DH = -1.7, -0.75, 2.05                 # door in the left wall


def back_wall():
    xa, xb = X0 - T, X1
    parts = [(xa, WX0, 0, H), (WX1, xb, 0, H), (WX0, WX1, 0, WZ0), (WX0, WX1, WZ1, H)]
    for a, b, z0, z1 in parts:
        B((b - a, T, z1 - z0), ((a + b) / 2, Y1 + T / 2, (z0 + z1) / 2), wall_m, bev=0.004)
        B((b - a - 0.01, 0.02, z1 - z0 - 0.01), ((a + b) / 2, Y1 - 0.008, (z0 + z1) / 2), wall_in, bev=0.002)


def left_wall():
    parts = [(Y0, DY0, 0, H), (DY1, Y1, 0, H), (DY0, DY1, DH, H)]
    for a, b, z0, z1 in parts:
        B((T, b - a, z1 - z0), (X0 - T / 2, (a + b) / 2, (z0 + z1) / 2), wall_m, bev=0.004)
        B((0.02, b - a - 0.01, z1 - z0 - 0.01), (X0 + 0.008, (a + b) / 2, (z0 + z1) / 2), wall_in, bev=0.002)


back_wall(); left_wall()
# wall tops: a cap strip so the cut reads, skirting boards
B((X1 - X0 + T + 0.02, T + 0.02, 0.035), ((X0 - T + X1) / 2, Y1 + T / 2, H + 0.0175), cap_m, bev=0.006)
B((T + 0.02, Y1 - Y0, 0.035), (X0 - T / 2, (Y0 + Y1) / 2, H + 0.0175), cap_m, bev=0.006)
B((X1 - X0, 0.018, 0.09), (0, Y1 - 0.009, 0.045), dark_wood, bev=0.003)
for a, b in ((Y0, DY0), (DY1, Y1)):
    B((0.018, b - a, 0.09), (X0 + 0.009, (a + b) / 2, 0.045), dark_wood, bev=0.003)

# hidden: ceiling and the two closed sides keep the light in (not exported)
cl = B((5.4, 4.9, 0.05), (0, 0, H + 0.05), M('#2a2c32', 0.9)); cl.name = '__ceil'
cs = B((0.05, 4.9, H), (X1 + 0.05, 0, H / 2), M('#2c2b30', 0.9)); cs.name = '__side'
cf = B((5.4, 0.05, H), (0, Y0 - 0.05, H / 2), M('#2c2b30', 0.9)); cf.name = '__front'

# ---------------------------------------------------------------- the window (back wall), night
cx, cz = (WX0 + WX1) / 2, (WZ0 + WZ1) / 2
R.wall_plane('sky', WX1 - WX0, WZ1 - WZ0, (cx, Y1 + 0.06, cz), '-Y', night)
for sx, sz in ((1.38, 2.05), (1.62, 1.84), (1.9, 2.1), (2.12, 1.93), (1.5, 1.6), (2.2, 1.55), (1.3, 1.45)):
    R.wall_plane('star', 0.012, 0.012, (sx, Y1 + 0.058, sz), '-Y', star)
for k, (sx, w) in enumerate(((1.3, 0.1), (1.42, 0.07), (1.58, 0.12), (1.78, 0.06), (1.95, 0.09), (2.15, 0.1), (2.25, 0.05))):
    R.wall_plane('city', w * 0.5, 0.012, (sx, Y1 + 0.058, 1.07 + 0.02 * (k % 3)), '-Y', cityl)
R.wall_plane('hill', WX1 - WX0, 0.1, (cx, Y1 + 0.059, WZ0 + 0.06), '-Y', M('#05070f', 1.0))
# frame, mullion, sill
for (sz, lo) in (((WX1 - WX0 + 0.1, 0.07, 0.05), (cx, Y1 - 0.03, WZ1 + 0.015)), ((WX1 - WX0 + 0.1, 0.07, 0.05), (cx, Y1 - 0.03, WZ0 - 0.005)),
                 ((0.05, 0.07, WZ1 - WZ0), (WX0 - 0.0, Y1 - 0.03, cz)), ((0.05, 0.07, WZ1 - WZ0), (WX1 + 0.0, Y1 - 0.03, cz)),
                 ((0.035, 0.05, WZ1 - WZ0), (cx, Y1 - 0.02, cz)), ((WX1 - WX0, 0.05, 0.035), (cx, Y1 - 0.02, cz + 0.12))):
    B(sz, lo, white_pl, bev=0.004)
B((WX1 - WX0 + 0.22, 0.2, 0.04), (cx, Y1 - 0.09, WZ0 - 0.03), dark_wood, bev=0.006)       # sill
# sill clutter: plant, mug, a little radio
with cap():
    C(0.055, 0.1, (1.38, Y1 - 0.1, WZ0 + 0.04), pot, v=16, r2=0.04)
    for k in range(7):
        a = k * 0.9
        R.ball('lf', 0.045, (1.38 + 0.05 * math.cos(a), Y1 - 0.1 + 0.05 * math.sin(a), WZ0 + 0.13 + 0.03 * (k % 3)), leaf, scale=(1, 1, 0.5), rot=(0, 0.5 * math.cos(a), a))
C(0.04, 0.09, (1.62, Y1 - 0.1, WZ0 + 0.065), orange_pl, v=18)
B((0.16, 0.07, 0.1), (2.0, Y1 - 0.1, WZ0 + 0.07), beige, rot=(0, 0, 0.1))
C(0.025, 0.04, (1.97, Y1 - 0.14, WZ0 + 0.07), black, rot=YR)
C(0.004, 0.18, (2.07, Y1 - 0.1, WZ0 + 0.2), metal_lt, v=6)

# ---------------------------------------------------------------- the door (left wall), the way out
dc = (DY0 + DY1) / 2
for y in (DY0 - 0.035, DY1 + 0.035):
    B((T + 0.03, 0.07, DH + 0.04), (X0 - T / 2, y, (DH + 0.04) / 2), white_pl, bev=0.004)
B((T + 0.03, DY1 - DY0 + 0.14, 0.07), (X0 - T / 2, dc, DH + 0.035), white_pl, bev=0.004)
B((0.14, DY1 - DY0 - 0.01, 0.02), (X0 - 0.05, dc, 0.01), dark_wood, bev=0.003)
R.wall_plane('dark', DY1 - DY0, DH, (X0 - T + 0.03, dc, DH / 2), '+X', M('#05060a', 1.0))
with cap() as door:
    B((0.045, DY1 - DY0 - 0.012, DH - 0.012), (X0 + 0.0, dc, DH / 2 + 0.002), M('#1f7a6a', 0.55, kind='wood'), bev=0.006)
    B((0.012, DY1 - DY0 - 0.22, DH - 0.4), (X0 + 0.027, dc, DH / 2 + 0.02), M('#18665a', 0.6, kind='wood'), bev=0.004)
    C(0.022, 0.07, (X0 + 0.06, DY1 - 0.07, 1.0), metal_lt, rot=XR, v=14)
    C(0.01, 0.12, (X0 + 0.09, DY1 - 0.07, 1.0), metal_lt, rot=YR, v=10)
    B((0.012, 0.012, 0.3), (X0 + 0.028, DY0 + 0.06, 1.55), lime_pl)
R.group(door.objs, 'Exit')
# a coat hook rail beside the door with a jacket and a headset
B((0.025, 0.7, 0.05), (X0 + 0.0125, -0.35, 1.7), dark_wood, bev=0.004)
for y in (-0.6, -0.4, -0.2, -0.05):
    C(0.008, 0.06, (X0 + 0.05, y, 1.7), metal_lt, rot=XR, v=8)
R.ball('jacket', 0.14, (X0 + 0.14, -0.4, 1.5), M('#33452e', 0.95, kind='fabric'), scale=(0.6, 1.0, 2.3))
R.ball('sleeve', 0.05, (X0 + 0.12, -0.2, 1.38), M('#33452e', 0.95, kind='fabric'), scale=(0.7, 0.8, 2.2))
with cap():
    R.tube('hs', [(X0 + 0.05, -0.6, 1.7), (X0 + 0.07, -0.6, 1.5), (X0 + 0.1, -0.52, 1.45), (X0 + 0.07, -0.5, 1.5)], 0.01, black)
    C(0.04, 0.025, (X0 + 0.07, -0.64, 1.5), black, rot=XR); C(0.04, 0.025, (X0 + 0.07, -0.5, 1.5), black, rot=XR)

# ---------------------------------------------------------------- floor dressing: rugs
rg = B((2.3, 1.55, 0.014), (-0.05, -0.55, 0.01), rug_m, rot=(0, 0, 0.14), bev=0.004)
B((2.0, 1.25, 0.016), (-0.05, -0.55, 0.012), rug2_m, rot=(0, 0, 0.14), bev=0.004)
B((0.9, 0.6, 0.012), (-1.55, -1.35, 0.008), M('#8a2a28', 0.98, kind='carpet'), rot=(0, 0, -0.2), bev=0.004)

# ---------------------------------------------------------------- the desk (back wall) with the monitor
DXA, DXB, DYA, DZ = -0.95, 1.05, 1.62, 0.75
dkx = (DXA + DXB) / 2
B((DXB - DXA, Y1 - DYA, 0.04), (dkx, (DYA + Y1) / 2, DZ - 0.02), desk_m, bev=0.008)
for x in (DXA + 0.05, DXB - 0.05):
    B((0.05, Y1 - DYA - 0.08, DZ - 0.04), (x, (DYA + Y1) / 2, (DZ - 0.04) / 2), metal_dk, bev=0.006)
B((DXB - DXA - 0.1, 0.03, 0.3), (dkx, Y1 - 0.06, DZ - 0.19), dark_wood, bev=0.004)      # modesty panel
# drawer unit on the left end
B((0.42, 0.55, 0.62), (DXA + 0.3, 1.94, 0.31), dark_wood, bev=0.008)
for k in range(3):
    B((0.38, 0.012, 0.17), (DXA + 0.3, 1.94 - 0.28, 0.1 + 0.19 * k), desk_m, bev=0.004)
    B((0.1, 0.014, 0.012), (DXA + 0.3, 1.94 - 0.29, 0.14 + 0.19 * k), metal_lt, bev=0.003)
# tower PC under the right side
with cap():
    B((0.2, 0.42, 0.44), (DXB - 0.2, 1.95, 0.22 + 0.01), black, bev=0.012)
    R.wall_plane('mesh', 0.17, 0.3, (DXB - 0.2, 1.74, 0.24), '-Y', M('#0c0d0e', 0.6, metal=0.7, kind='metal'))
    B((0.012, 0.01, 0.012), (DXB - 0.2 + 0.05, 1.738, 0.43), lime_m)
    for k in range(2):
        B((0.16, 0.01, 0.03), (DXB - 0.2, 1.738, 0.38 - 0.0 + 0.04 * k), grey_pl, bev=0.003)
    C(0.014, 0.01, (DXB - 0.2 - 0.05, 1.738, 0.43), metal_lt, rot=YR, v=12)
    for k in range(7):
        B((0.15, 0.006, 0.006), (DXB - 0.2, 1.738, 0.08 + 0.014 * k), M('#050607', 0.6), bev=0.001)

# monitor (Thing_monitor): panel, stand, keyboard, mouse, screen
MX, MY = 0.18, 1.98
with cap() as mon:
    B((0.66, 0.035, 0.42), (MX, MY, DZ + 0.36), black, rot=(-0.05, 0, 0.0), bev=0.012)
    B((0.07, 0.05, 0.25), (MX, MY + 0.05, DZ + 0.15), metal_dk, bev=0.01)
    B((0.28, 0.2, 0.014), (MX, MY - 0.0, DZ + 0.008), metal_dk, bev=0.006)
    B((0.1, 0.016, 0.01), (MX, MY - 0.0, DZ + 0.016), black)
    B((0.44, 0.15, 0.022), (MX - 0.03, 1.78, DZ + 0.012), black, rot=(0, 0, 0.05), bev=0.008)
    for r in range(4):
        for c in range(14):
            B((0.026, 0.026, 0.006), (MX - 0.03 - 0.2 + c * 0.031 + 0.01 * r, 1.78 + 0.049 - r * 0.031, DZ + 0.026), grey_pl, bev=0.002)
    R.ball('mouse', 0.035, (MX + 0.32, 1.8, DZ + 0.02), black, scale=(0.75, 1.2, 0.55))
    sc = R.screen('site-research', 0.6, 0.375, (MX, MY - 0.0195, DZ + 0.36), '-Y', glow=2.2)
    sc.rotation_euler = (PI / 2 - 0.05, 0, 0)
    mon.sc = sc
R.group(mon.objs, 'Thing_monitor')
# desk lamp (warm) on the left
with cap():
    B((0.14, 0.14, 0.02), (DXA + 0.5, 1.98, DZ + 0.01), metal_dk)
    R.rod('arm1', (DXA + 0.5, 1.98, DZ + 0.02), (DXA + 0.58, 1.9, DZ + 0.32), 0.008, metal_dk, verts=8)
    R.rod('arm2', (DXA + 0.58, 1.9, DZ + 0.32), (DXA + 0.66, 1.78, DZ + 0.4), 0.008, metal_dk, verts=8)
    C(0.06, 0.09, (DXA + 0.69, 1.74, DZ + 0.37), M('#d8c94a', 0.4, 0.4), rot=(0.9, 0, 0.5), r2=0.025)
    R.ball('bulb', 0.025, (DXA + 0.68, 1.75, DZ + 0.35), M('#ffd9a0', 0.4, emit=14.0, emit_color='#ffcf90'))
# laptop, open, off-axis (screen dark: lid tilted)
with cap():
    LX, LY, LR = -0.55, 1.78, 0.35
    base = B((0.34, 0.23, 0.016), (LX, LY, DZ + 0.01), metal_lt, rot=(0, 0, LR), bev=0.006)
    lid = B((0.34, 0.012, 0.23), (LX - 0.04 * math.sin(LR) * 0 , LY + 0.115 * math.cos(LR) + 0.03, DZ + 0.13), metal_lt, rot=(-0.28, 0, LR), bev=0.006)
    lid.location.x = LX - 0.115 * math.sin(LR) - 0.01
    scr = B((0.31, 0.004, 0.2), (LX, LY, DZ + 0.13), dark_glass, rot=(-0.28, 0, LR), bev=0.001)
    scr.location = (lid.location.x + 0.011 * math.sin(LR) * -0, lid.location.y - 0.008, DZ + 0.131)
    for r in range(3):
        B((0.26, 0.012, 0.008), (LX + 0.0, LY - 0.03 + r * 0.03, DZ + 0.02), grey_pl, rot=(0, 0, LR), bev=0.002)
# mug + pen holder + notes + notebook
C(0.04, 0.09, (-0.8, 1.7, DZ + 0.045), white_pl, v=20)
C(0.034, 0.002, (-0.8, 1.7, DZ + 0.088), M('#2a1a10', 0.2))
B((0.02, 0.012, 0.05), (-0.755, 1.7, DZ + 0.05), white_pl, bev=0.004)
C(0.035, 0.1, (0.62, 1.75, DZ + 0.05), black, v=16)
for k, c in enumerate((red_pl, blue_pl, yellow_pl, lime_pl)):
    R.rod('pen', (0.62 + 0.01 * k, 1.75, DZ + 0.09), (0.62 + 0.03 * k - 0.04, 1.75 + 0.02 * k - 0.02, DZ + 0.2), 0.004, c, verts=6)
B((0.21, 0.3, 0.03), (0.75, 1.78, DZ + 0.03), M('#1a3a5c', 0.8, kind='paper'), rot=(0, 0, 0.12))
B((0.19, 0.28, 0.01), (0.75, 1.78, DZ + 0.047), paper, rot=(0, 0, 0.12))
B((0.08, 0.08, 0.004), (0.48, 1.9, DZ + 0.004), M('#e8d840', 0.9, kind='paper'), rot=(0, 0, 0.5))
# scope on the desk's right end: small oscilloscope
with cap():
    B((0.3, 0.3, 0.17), (0.92, 1.99, DZ + 0.09), M('#5d6a74', 0.45, kind='plastic'), rot=(0, 0, -0.1), bev=0.012)
    B((0.19, 0.012, 0.12), (0.9, 1.83, DZ + 0.1), scope_scr, rot=(0, 0, -0.1), bev=0.002)
    for i in range(4):
        C(0.014, 0.016, (0.9 + 0.075 - 0.0 + 0.0 * i, 1.832, DZ + 0.05 + 0.0), black, rot=YR, v=12)
    C(0.016, 0.02, (0.99, 1.838, DZ + 0.12), black, rot=YR, v=12)
    C(0.016, 0.02, (0.99, 1.838, DZ + 0.065), black, rot=YR, v=12)
    for i in range(3):
        C(0.01, 0.014, (0.82 + 0.035 * i, 1.84, DZ + 0.035), alu, rot=YR, v=10)
    B((0.015, 0.01, 0.01), (0.84, 1.837, DZ + 0.16), green_led)
# wall shelf over the desk with a lime LED strip
SH_Z = 1.62
B((1.7, 0.22, 0.03), (0.0, Y1 - 0.11, SH_Z), dark_wood, bev=0.006)
for x in (-0.75, 0.75):
    B((0.025, 0.2, 0.07), (x, Y1 - 0.1, SH_Z - 0.05), metal_dk)
B((1.6, 0.012, 0.012), (0.0, Y1 - 0.2, SH_Z - 0.021), lime_m, bev=0.002)
R.light('AREA', 'strip', (0.0, Y1 - 0.26, SH_Z - 0.04), LIME, 80, aim=(0, 0.3, -1.0), size=1.5, size_y=0.12, shape='RECTANGLE')
# on the shelf: boxed radios, a router, a small drone-style frame, books and bins
for k, (w, d, h, m_, x) in enumerate(((0.22, 0.14, 0.12, beige, -0.7), (0.18, 0.12, 0.09, metal_dk, -0.5), (0.3, 0.17, 0.05, black, -0.25),
                                       (0.12, 0.12, 0.16, cardboard, 0.12), (0.2, 0.15, 0.1, cardboard2, 0.32), (0.16, 0.12, 0.2, blue_pl, 0.52), (0.14, 0.12, 0.12, grey_pl, 0.72))):
    B((w, d, h), (x, Y1 - 0.12, SH_Z + 0.015 + h / 2), m_, rot=(0, 0, 0.03 * ((k % 3) - 1)), bev=0.006)
for k in range(3):
    C(0.004, 0.2, (-0.7 + 0.04 * k, Y1 - 0.12, SH_Z + 0.015 + 0.12 + 0.1), metal_lt, v=6, rot=(0.0, 0.2 * (k - 1), 0))
B((0.012, 0.012, 0.012), (-0.7, Y1 - 0.06, SH_Z + 0.11), red_led)
B((0.03, 0.012, 0.012), (-0.25, Y1 - 0.04, SH_Z + 0.05), amber_led)
# cable down the back of the desk + a power strip
B((0.34, 0.06, 0.04), (0.55, 2.1, 0.05), white_pl, bev=0.01)
R.tube('pw', [(0.4, 2.1, 0.06), (0.1, 2.0, 0.02), (-0.3, 2.1, 0.02), (-0.5, 2.2, 0.1)], 0.008, coax)
R.tube('mc', [(MX, MY + 0.03, DZ + 0.2), (MX + 0.02, 2.2, DZ - 0.02), (0.5, 2.18, 0.4), (0.55, 2.1, 0.07)], 0.007, coax)

# ---------------------------------------------------------------- the chair (pushed out, turned)
CHX, CHY, CHR = 0.05, 0.95, 0.9
with cap() as ch:
    for k in range(5):
        a = k * 2 * PI / 5 + CHR
        R.rod('leg', (CHX, CHY, 0.1), (CHX + 0.26 * math.cos(a), CHY + 0.26 * math.sin(a), 0.055), 0.017, black_soft, verts=8)
        C(0.025, 0.04, (CHX + 0.27 * math.cos(a), CHY + 0.27 * math.sin(a), 0.03), black, v=12)
    C(0.03, 0.34, (CHX, CHY, 0.27), metal_dk, v=14)
    R.box('seat', (0.46, 0.46, 0.09), (CHX, CHY, 0.48), fabric_c, (0, 0, CHR + 0.4), bevel=0.04, segs=5)
    R.box('seatp', (0.4, 0.4, 0.02), (CHX, CHY, 0.53), M('#1c2028', 0.98, kind='fabric'), (0, 0, CHR + 0.4), bevel=0.009, segs=3)
    R.box('back', (0.44, 0.08, 0.5), (CHX + 0.23 * math.sin(CHR + 0.4) * -1, CHY - 0.23 * math.cos(CHR + 0.4) * -1, 0.8), fabric_c, (0.12, 0, CHR + 0.4 + 0), bevel=0.04, segs=5)
    R.box('backm', (0.28, 0.02, 0.3), (CHX + 0.19 * math.sin(CHR + 0.4) * -1, CHY - 0.19 * math.cos(CHR + 0.4) * -1, 0.82), M('#1c2028', 0.98, kind='fabric'), (0.12, 0, CHR + 0.4), bevel=0.008, segs=3)
    R.box('lumb', (0.3, 0.05, 0.1), (CHX + 0.2 * math.sin(CHR + 0.4) * -1, CHY - 0.2 * math.cos(CHR + 0.4) * -1, 0.64), black, (0.12, 0, CHR + 0.4), bevel=0.02, segs=4)
    for s in (-1, 1):
        R.rod('arm', (CHX + s * 0.22 * math.cos(CHR + 0.4), CHY + s * 0.22 * math.sin(CHR + 0.4), 0.5), (CHX + s * 0.22 * math.cos(CHR + 0.4), CHY + s * 0.22 * math.sin(CHR + 0.4), 0.68), 0.01, black, verts=8)
        B((0.05, 0.28, 0.03), (CHX + s * 0.22 * math.cos(CHR + 0.4) + 0.0, CHY + s * 0.22 * math.sin(CHR + 0.4), 0.69), black, rot=(0, 0, CHR + 0.4 + PI / 2), bev=0.01)

# ---------------------------------------------------------------- the rack (left wall) - Thing_rack
RX, RY, RW, RD, RHH = -2.18, 0.72, 0.62, 0.58, 1.78
with cap() as rk:
    for sy in (-1, 1):
        for sx in (-1, 1):
            B((0.04, 0.04, RHH), (RX + sx * (RD / 2 - 0.02), RY + sy * (RW / 2 - 0.02), RHH / 2), metal_dk, bev=0.004)
    B((RD, RW, 0.04), (RX, RY, 0.11), metal_dk, bev=0.004)
    B((RD, RW, 0.03), (RX, RY, RHH - 0.015), metal_dk, bev=0.004)
    B((0.02, RW, RHH), (RX - RD / 2 + 0.01, RY, RHH / 2), M('#1b1d21', 0.7, kind='metal'), bev=0.002)
    for sy in (-1, 1):
        B((RD - 0.04, 0.012, RHH - 0.2), (RX, RY + sy * (RW / 2 - 0.005), RHH / 2 + 0.02), M('#1b1d21', 0.7, kind='metal'), bev=0.002)
    for cz in (0.14, 0.4, 0.98, 1.3, 1.6):
        C(0.012, 0.01, (RX + RD / 2 + 0.003, RY - RW / 2 + 0.005, cz), alu, rot=XR, v=8)
    FX = RX + RD / 2 + 0.012

    def panel(z, h, m_, w=RW - 0.075, y=RY):
        B((0.02, w, h - 0.004), (FX, y, z + h / 2), m_, bev=0.003)
        return z + h
    z = 0.16
    # PSU (black, fan grille, switch)
    panel(z, 0.2, black)
    C(0.075, 0.012, (FX + 0.012, RY - 0.1, z + 0.1), M('#0c0d0e', 0.5, 0.7), rot=XR, v=24)
    for r_ in (0.02, 0.04, 0.06):
        C(r_, 0.014, (FX + 0.013, RY - 0.1, z + 0.1), black_soft, rot=XR, v=24, bev=0.0)
    B((0.014, 0.03, 0.05), (FX + 0.012, RY + 0.17, z + 0.1), red_pl)
    B((0.012, 0.012, 0.012), (FX + 0.014, RY + 0.1, z + 0.14), green_led)
    z += 0.22
    # blanking and switch panel
    panel(z, 0.044, grey_pl)
    for k in range(8):
        B((0.012, 0.022, 0.014), (FX + 0.012, RY - 0.19 + k * 0.048, z + 0.022), black)
        B((0.01, 0.006, 0.006), (FX + 0.016, RY - 0.19 + k * 0.048, z + 0.035), green_led if k % 3 else amber_led)
    z += 0.046
    # shelf with SDR boxes, LNA and a patch antenna
    SHZ = z + 0.02
    B((0.5, RW - 0.07, 0.02), (RX + 0.02, RY, SHZ), metal_lt, bev=0.003)
    sdrs = ((RY - 0.2, 0.1, 0.07, 0.15, metal_lt), (RY - 0.07, 0.09, 0.05, 0.12, M('#d0742a', 0.4, 0.8, kind='metal')), (RY + 0.05, 0.1, 0.1, 0.07, black))
    for y, w, h, d, m_ in sdrs:
        B((d + 0.1, w, h), (RX + 0.1, y, SHZ + 0.01 + h / 2), m_, bev=0.008)
        C(0.008, 0.018, (RX + 0.1 + (d + 0.1) / 2 + 0.008, y + 0.025, SHZ + 0.01 + h * 0.6), cardboard if False else M('#d4b04a', 0.3, 0.9), rot=XR, v=8, bev=0.0)
        B((0.012, 0.01, 0.01), (RX + 0.1 + (d + 0.1) / 2 + 0.002, y - 0.02, SHZ + 0.01 + h * 0.3), cyan_led)
    # LNA: a small silver box with two SMA ports
    B((0.12, 0.07, 0.04), (RX + 0.0, RY + 0.19, SHZ + 0.03), alu, bev=0.005)
    for dy in (-0.025, 0.025):
        C(0.007, 0.03, (RX + 0.0 - 0.06 - 0.01, RY + 0.19 + dy, SHZ + 0.03), M('#d4b04a', 0.3, 0.9), rot=XR, v=8, bev=0.0)
    # patch antenna on the shelf
    B((0.12, 0.12, 0.012), (RX + 0.16, RY + 0.12, SHZ + 0.016), M('#1c6b3a', 0.4), bev=0.003)
    B((0.065, 0.065, 0.004), (RX + 0.16, RY + 0.12, SHZ + 0.024), copper, bev=0.001)
    z += 0.2
    # spectrum analyzer: a tall box with a dark display and knobs
    panel(z, 0.3, M('#8f969e', 0.4, 0.5, kind='metal'))
    B((0.012, 0.28, 0.17), (FX + 0.014, RY - 0.03, z + 0.17), black, bev=0.003)
    B((0.008, 0.25, 0.14), (FX + 0.02, RY - 0.03, z + 0.17), dark_glass, bev=0.001)
    for i in range(5):
        B((0.012, 0.04, 0.02), (FX + 0.016, RY - 0.12 + i * 0.045, z + 0.045), black)
    for i, y in enumerate((0.19, 0.19, 0.19)):
        C(0.022, 0.025, (FX + 0.02, RY + y - 0.05 * 0, z + 0.2 - 0.08 * i), black, rot=XR, v=16)
        B((0.003, 0.003, 0.02), (FX + 0.033, RY + y, z + 0.2 - 0.08 * i + 0.006), alu)
    C(0.01, 0.02, (FX + 0.02, RY - 0.12, z + 0.05 - 0.02), M('#d4b04a', 0.3, 0.9), rot=XR, v=8, bev=0)
    z += 0.32
    # second analyzer panel (amber display), and a patch bay with coax in
    panel(z, 0.088, M('#3a4048', 0.4, 0.6, kind='metal'))
    B((0.01, 0.14, 0.04), (FX + 0.014, RY - 0.1, z + 0.044), M('#271a05', 0.4, emit=1.6, emit_color='#ff9a1a'), bev=0.002)
    for k in range(8):
        C(0.011, 0.018, (FX + 0.016, RY + 0.0 + 0.027 * (k - 0.5) + 0.04, z + 0.044), alu, rot=XR, v=10, bev=0.0)
    z += 0.09
    panel(z, 0.044, red_pl)
    C(0.014, 0.014, (FX + 0.016, RY, z + 0.022), black, rot=XR, v=14)
    z += 0.046
    # a drawer / blanking pieces with LEDs up to the top
    panel(z, 0.13, M('#23262b', 0.5, 0.6, kind='metal'))
    for k in range(10):
        B((0.01, 0.014, 0.014), (FX + 0.014, RY - 0.2 + k * 0.04, z + 0.065), (green_led, cyan_led, amber_led, red_led)[k % 4] if k % 3 else lime_m)
    z += 0.14
    panel(z, 0.044, grey_pl)
    z += 0.046
    panel(z, 0.088, black)
    C(0.03, 0.01, (FX + 0.015, RY + 0.12, z + 0.044), M('#0c0d0e', 0.5, 0.7), rot=XR, v=18)
    # quadrifilar antenna on a mast on top
    mz = RHH
    C(0.02, 0.5, (RX - 0.05, RY + 0.12, mz + 0.25), M('#d8d8d0', 0.6, kind='plastic'), v=14)
    C(0.045, 0.012, (RX - 0.05, RY + 0.12, mz + 0.006), metal_lt, v=18)
    for k in range(4):
        pts = []
        for i in range(0, 9):
            t = i / 8.0
            a = k * PI / 2 + t * PI * 1.2
            pts.append((RX - 0.05 + 0.06 * math.cos(a), RY + 0.12 + 0.06 * math.sin(a), mz + 0.18 + 0.28 * t))
        R.tube('helix', pts, 0.004, copper)
    C(0.065, 0.014, (RX - 0.05, RY + 0.12, mz + 0.47), cap_m, v=20)
    # coax: antenna -> LNA -> SDRs, with a hanging slack loop
    R.tube('cx1', [(RX - 0.05, RY + 0.12, mz + 0.2), (RX - 0.06, RY + 0.26, mz + 0.02), (RX + 0.0, RY + 0.34, 1.2), (RX + 0.1, RY + 0.34, 0.6), (RX + 0.12, RY + 0.22, SHZ + 0.04)], 0.0045, coax)
    R.tube('cx2', [(RX - 0.07, RY + 0.19, SHZ + 0.03), (RX - 0.1, RY + 0.1, SHZ + 0.08), (RX + 0.15, RY - 0.0, SHZ + 0.12), (RX + 0.2, RY - 0.17, SHZ + 0.04)], 0.0045, coax_b)
    R.tube('cx3', [(FX + 0.02, RY + 0.065, 1.28), (FX + 0.12, RY + 0.05, 1.2), (FX + 0.2, RY + 0.12, 0.98), (FX + 0.14, RY + 0.22, 0.7), (FX + 0.0, RY + 0.25, 0.6)], 0.0045, coax)
    R.tube('cx4', [(FX + 0.02, RY - 0.04, 1.28), (FX + 0.1, RY - 0.12, 1.1), (FX + 0.14, RY - 0.24, 0.9), (FX + 0.1, RY - 0.34, 0.6)], 0.0045, coax_b)
    R.tube('usb', [(RX + 0.2, RY - 0.19, SHZ + 0.04), (FX + 0.1, RY - 0.3, SHZ - 0.05), (FX + 0.18, RY - 0.34, 0.3), (FX + 0.0, RY - 0.4, 0.02)], 0.003, cable_w)
R.group(rk.objs, 'Thing_rack')
# a coax spool on the floor in front of the rack, and a ladder-back stool
with cap():
    for dz in (0.0, 0.17):
        C(0.2, 0.012, (-1.62, 0.1, 0.1 + dz - 0.0), M('#3a3f46', 0.5, 0.6, kind='metal'), v=28)
    C(0.185, 0.17, (-1.62, 0.1, 0.19), coax, v=28, bev=0.0)
    C(0.04, 0.19, (-1.62, 0.1, 0.19), metal_lt, v=12)
    R.tube('tail', [(-1.62 + 0.18, 0.1, 0.15), (-1.35, -0.1, 0.02), (-1.1, -0.35, 0.015), (-0.8, -0.3, 0.012)], 0.006, coax)
    B((0.12, 0.05, 0.1), (-1.62, 0.3, 0.05), cardboard, rot=(0, 0, 0.3))
with cap():
    C(0.17, 0.04, (-1.55, 1.3, 0.42), fabric_g, v=20, bev=0.015)
    for k in range(3):
        a = k * 2 * PI / 3 + 0.4
        R.rod('sl', (-1.55 + 0.1 * math.cos(a), 1.3 + 0.1 * math.sin(a), 0.4), (-1.55 + 0.17 * math.cos(a), 1.3 + 0.17 * math.sin(a), 0.02), 0.014, metal_dk, verts=8)

# ---------------------------------------------------------------- the board (back wall, left) - Thing_board
BX, BZ, BW, BHT = -1.72, 1.78, 1.3, 0.92
PY = Y1 - 0.03
with cap() as bd:
    B((BW + 0.08, 0.035, BHT + 0.08), (BX, Y1 - 0.0175, BZ), frame_m, bev=0.008)
    B((BW, 0.012, BHT), (BX, Y1 - 0.034, BZ), cork, bev=0.002)
    R.tube('yarn1', [(BX - 0.45, PY - 0.012, BZ + 0.25), (BX - 0.1, PY - 0.016, BZ + 0.05), (BX + 0.28, PY - 0.012, BZ - 0.1), (BX + 0.5, PY - 0.014, BZ + 0.2)], 0.0016, M('#c0262a', 0.9, kind='fabric'))
    R.tube('yarn2', [(BX - 0.45, PY - 0.012, BZ + 0.25), (BX - 0.3, PY - 0.016, BZ - 0.15), (BX + 0.1, PY - 0.014, BZ - 0.28)], 0.0016, M('#c0262a', 0.9, kind='fabric'))
    R.tube('yarn3', [(BX + 0.28, PY - 0.012, BZ - 0.1), (BX + 0.4, PY - 0.016, BZ - 0.25), (BX + 0.52, PY - 0.012, BZ - 0.3)], 0.0016, M('#c0262a', 0.9, kind='fabric'))
    # printouts (real pictures) and blank sheets, pinned off-axis
    p1 = R.screen('site-lab', 0.38, 0.238, (BX - 0.28, PY - 0.03, BZ + 0.2), '-Y', glow=0.25); p1.rotation_euler = (PI / 2, 0, 0.0)
    p1.rotation_euler = (PI / 2, 0, -0.05)
    p2 = R.screen('airfield', 0.42, 0.236, (BX + 0.3, PY - 0.03, BZ + 0.1), '-Y', glow=0.25); p2.rotation_euler = (PI / 2, 0, 0.04)
    p3 = R.screen('island', 0.3, 0.15, (BX + 0.12, PY - 0.03, BZ - 0.3), '-Y', glow=0.25); p3.rotation_euler = (PI / 2, 0, -0.03)
    for (px, pz, w, h, rz, m_) in ((BX - 0.52, BZ - 0.08, 0.2, 0.28, 0.08, paper), (BX - 0.2, BZ - 0.28, 0.24, 0.17, -0.1, paper),
                                   (BX + 0.52, BZ + 0.28, 0.14, 0.2, 0.05, paper), (BX + 0.55, BZ - 0.18, 0.12, 0.17, -0.07, M('#d8c8a0', 0.9, kind='paper'))):
        s = R.plane('sheet', w, h, (px, PY - 0.026, pz), (PI / 2, 0, rz), m_)
    for (px, pz, c_) in ((BX - 0.55, BZ + 0.36, M('#e8d840', 0.9, kind='paper')), (BX - 0.05, BZ + 0.38, M('#ee8844', 0.9, kind='paper')), (BX + 0.42, BZ - 0.36, M('#7fd0d8', 0.9, kind='paper')),
                         (BX - 0.58, BZ - 0.36, M('#e87a9a', 0.9, kind='paper'))):
        R.plane('note', 0.07, 0.07, (px, PY - 0.027, pz), (PI / 2, 0, px * 1.3), c_)
    for (px, pz, c_) in ((BX - 0.28, BZ + 0.33, red_pl), (BX + 0.3, BZ + 0.2, blue_pl), (BX + 0.12, BZ - 0.22, yellow_pl), (BX - 0.45, BZ + 0.25, red_pl), (BX + 0.28, BZ - 0.1, red_pl), (BX - 0.52, BZ + 0.06, lime_pl)):
        R.ball('pin', 0.01, (px, PY - 0.036, pz), c_, segs=8, rings=5)
R.group([o for o in bd.objs if not o.get('screen')], 'Thing_board')
# a little shelf under the board with a few boxes, in the corner
B((1.25, 0.34, 0.025), (-1.8, Y1 - 0.17, 0.82), dark_wood, bev=0.005)
for x in (-2.35, -1.25):
    B((0.025, 0.32, 0.82), (x, Y1 - 0.17, 0.41), dark_wood, bev=0.005)
B((1.25, 0.34, 0.025), (-1.8, Y1 - 0.17, 0.4), dark_wood, bev=0.005)
B((1.25, 0.34, 0.025), (-1.8, Y1 - 0.17, 0.04), dark_wood, bev=0.005)
for k, (w, h, d, m_, x, z0) in enumerate(((0.3, 0.2, 0.26, cardboard, -2.15, 0.83), (0.22, 0.14, 0.26, cardboard2, -1.88, 0.83), (0.2, 0.26, 0.2, blue_pl, -1.62, 0.83),
                                           (0.28, 0.16, 0.26, orange_pl, -1.4, 0.83), (0.3, 0.2, 0.28, grey_pl, -2.12, 0.41), (0.26, 0.24, 0.28, cardboard, -1.75, 0.41),
                                           (0.22, 0.12, 0.28, yellow_pl, -1.45, 0.41))):
    B((w, d, h), (x, Y1 - 0.18, z0 + h / 2 + 0.012), m_, rot=(0, 0, 0.04 * ((k % 3) - 1)), bev=0.01)
    B((0.04, d + 0.004, h + 0.004), (x, Y1 - 0.18, z0 + h / 2 + 0.012), M('#d8cfa8', 0.5, kind='plastic'), rot=(0, 0, 0.04 * ((k % 3) - 1)), bev=0.002)
    B((w * 0.45, 0.004, h * 0.4), (x - w * 0.18, Y1 - 0.18 - d / 2 - 0.002, z0 + h * 0.6), paper, bev=0.001)
for k in range(5):
    B((0.025, 0.2, 0.2 + 0.03 * (k % 2)), (-2.3 + 0.03 * k, Y1 - 0.2, 0.05 + 0.12 + 0.015 * (k % 2)), (red_pl, blue_pl, paper, grey_pl, lime_pl)[k], bev=0.003)
for k, (r_, d_) in enumerate(((0.05, 0.04), (0.06, 0.07), (0.045, 0.05))):
    C(r_ * 1.6, d_ * 0.7, (-1.7 + k * 0.25, Y1 - 0.2, 0.065), coax_b if k != 1 else cable_y, v=18, bev=0.002)
# floor boxes by the shelf (pushed)
B((0.42, 0.34, 0.26), (-0.95, 0.7 + 1.0, 0.13), cardboard, rot=(0, 0, 0.15), bev=0.01) if False else None

# ---------------------------------------------------------------- the workbench (right front): soldering, multimeter
BXC, BYC = 1.62, 0.15
B((0.62, 1.15, 0.045), (BXC, BYC, 0.74), M('#9a8a6a', 0.55, kind='wood', scale=1.2), rot=(0, 0, 0.0), bev=0.008)
for sx in (-1, 1):
    for sy in (-1, 1):
        B((0.05, 0.05, 0.72), (BXC + sx * 0.27, BYC + sy * 0.52, 0.36), metal_dk, bev=0.004)
B((0.56, 0.04, 0.05), (BXC, BYC - 0.52, 0.2), metal_dk); B((0.56, 0.04, 0.05), (BXC, BYC + 0.52, 0.2), metal_dk)
BZ0 = 0.765
# green cutting mat
B((0.5, 0.7, 0.004), (BXC + 0.0, BYC - 0.12, BZ0 + 0.002), M('#2f6a4a', 0.7), rot=(0, 0, 0.03), bev=0.001)
# soldering station: base with display, iron in holder
with cap():
    B((0.15, 0.12, 0.07), (BXC + 0.1, BYC + 0.34, BZ0 + 0.035), M('#2c4a7c', 0.5, kind='plastic'), rot=(0, 0, 0.3), bev=0.012)
    B((0.1, 0.01, 0.03), (BXC + 0.1 - 0.02, BYC + 0.34 - 0.06, BZ0 + 0.045), M('#150808', 0.3, emit=2.5, emit_color='#ff3010'), rot=(0, 0, 0.3), bev=0.001)
    C(0.015, 0.012, (BXC + 0.1 + 0.03, BYC + 0.34 - 0.05, BZ0 + 0.04), black, rot=YR, v=12)
    R.rod('stand1', (BXC - 0.02, BYC + 0.2, BZ0 + 0.0), (BXC - 0.02, BYC + 0.2, BZ0 + 0.09), 0.01, metal_dk)
    B((0.07, 0.07, 0.02), (BXC - 0.02, BYC + 0.2, BZ0 + 0.01), metal_dk)
    R.rod('iron', (BXC - 0.02, BYC + 0.19, BZ0 + 0.08), (BXC + 0.03, BYC + 0.02, BZ0 + 0.13), 0.009, M('#d0a020', 0.5))
    R.rod('tip', (BXC + 0.03, BYC + 0.02, BZ0 + 0.13), (BXC + 0.035, BYC - 0.005, BZ0 + 0.138), 0.003, metal_lt, verts=6)
    R.tube('ironcord', [(BXC + 0.01, BYC + 0.14, BZ0 + 0.1), (BXC + 0.08, BYC + 0.25, BZ0 + 0.04), (BXC + 0.12, BYC + 0.3, BZ0 + 0.03)], 0.004, black)
# helping hands + magnifier, solder reel, flux
with cap():
    B((0.07, 0.07, 0.015), (BXC - 0.14, BYC + 0.05, BZ0 + 0.0075), metal_dk)
    C(0.006, 0.28, (BXC - 0.14, BYC + 0.05, BZ0 + 0.15), metal_lt, v=8)
    R.rod('c1', (BXC - 0.14, BYC + 0.05, BZ0 + 0.26), (BXC - 0.2, BYC - 0.04, BZ0 + 0.2), 0.004, metal_lt, verts=6)
    R.rod('c2', (BXC - 0.14, BYC + 0.05, BZ0 + 0.22), (BXC - 0.09, BYC - 0.05, BZ0 + 0.16), 0.004, metal_lt, verts=6)
    C(0.045, 0.02, (BXC - 0.16, BYC - 0.07, BZ0 + 0.25), glass_m, rot=(1.2, 0, 0), v=20)
    C(0.05, 0.035, (BXC + 0.2, BYC + 0.2, BZ0 + 0.018), M('#c8c8c8', 0.4, 0.9), v=20)
    C(0.02, 0.036, (BXC + 0.2, BYC + 0.2, BZ0 + 0.018), black, v=12)
# multimeter, PCB, SDR dongles, tweezers, little parts tray
with cap():
    B((0.09, 0.17, 0.035), (BXC - 0.05, BYC - 0.36, BZ0 + 0.02), yellow_pl, rot=(0, 0, 0.5), bev=0.01)
    B((0.065, 0.005, 0.07), (BXC - 0.05, BYC - 0.36, BZ0 + 0.04), M('#3a5a3a', 0.3, emit=0.5), rot=(0, 0, 0.5))
    C(0.016, 0.008, (BXC - 0.06, BYC - 0.36, BZ0 + 0.042), black, rot=(0.0, 0, 0))
    B((0.16, 0.1, 0.005), (BXC + 0.12, BYC - 0.2, BZ0 + 0.0065), pcb, rot=(0, 0, -0.4), bev=0.001)
    for i in range(5):
        B((0.012, 0.012, 0.006), (BXC + 0.09 + 0.02 * i, BYC - 0.2 + 0.01 * (i % 2), BZ0 + 0.012), black)
    for i, (dy, c_) in enumerate(((0.0, alu), (0.04, alu), (0.08, black))):
        B((0.055, 0.02, 0.01), (BXC + 0.2, BYC - 0.45 + dy, BZ0 + 0.007), c_, rot=(0, 0, 0.2 * i), bev=0.002)
        C(0.005, 0.015, (BXC + 0.17, BYC - 0.45 + dy, BZ0 + 0.007), M('#d4b04a', 0.3, 0.9), rot=XR, v=8, bev=0)
    for i in range(4):
        R.rod('tw', (BXC - 0.2, BYC - 0.1 + 0.015 * i, BZ0 + 0.004), (BXC - 0.08, BYC - 0.05 + 0.015 * i + 0.06 * (i == 1), BZ0 + 0.004 + 0.002 * i), 0.002, metal_lt, verts=6)
    B((0.2, 0.14, 0.03), (BXC + 0.06, BYC - 0.48, BZ0 + 0.0175), white_pl, rot=(0, 0, 0.1), bev=0.006)
    for i in range(4):
        B((0.04, 0.05, 0.006), (BXC + 0.0 + 0.045 * i - 0.04, BYC - 0.48, BZ0 + 0.035), (red_pl, blue_pl, yellow_pl, lime_pl)[i], rot=(0, 0, 0.1))
# magnifier lamp warm light
R.light('POINT', 'warm', (BXC - 0.16, BYC + 0.0, BZ0 + 0.55), '#ffa040', 110, shadow_soft_size=0.12)
R.ball('lampbulb', 0.02, (BXC - 0.16, BYC - 0.07, BZ0 + 0.3), M('#ffd9a0', 0.4, emit=12.0, emit_color='#ffcf90'))
# a second SDR hooked to a laptop-less dongle with antenna on the bench edge
R.rod('whip', (BXC + 0.22, BYC - 0.3, BZ0 + 0.01), (BXC + 0.23, BYC - 0.25, BZ0 + 0.3), 0.003, metal_lt, verts=6)
B((0.04, 0.02, 0.012), (BXC + 0.22, BYC - 0.3, BZ0 + 0.012), black)

# ---------------------------------------------------------------- tripod + log-periodic antenna in front of the window
TX, TY = 1.78, 1.45
with cap():
    top = Vector((TX, TY, 1.12))
    for k in range(3):
        a = k * 2 * PI / 3 + 0.5
        R.rod('tl', top, (TX + 0.38 * math.cos(a), TY + 0.38 * math.sin(a), 0.0), 0.012, metal_dk, verts=8)
        C(0.016, 0.02, (TX + 0.38 * math.cos(a), TY + 0.38 * math.sin(a), 0.01), black, v=10)
    C(0.02, 0.5, (TX, TY, 1.25), metal_lt, v=12)
    C(0.03, 0.06, (TX, TY, 1.12), black, v=12)
    # boom and elements (a log-periodic, pointing out of the window plane towards the camera side)
    R.rod('boom', (TX, TY - 0.55, 1.5), (TX, TY + 0.25, 1.5), 0.008, metal_lt, verts=8)
    C(0.025, 0.05, (TX, TY, 1.5), black, rot=(0, 0, 0))
    for k in range(9):
        y = TY - 0.52 + k * 0.075
        w = 0.34 - k * 0.032
        R.rod('el', (TX - w, y, 1.5), (TX + w, y, 1.5), 0.004, metal_lt, verts=6)
    R.tube('cx5', [(TX, TY + 0.22, 1.5), (TX + 0.1, TY + 0.4, 1.1), (TX + 0.3, TY + 0.2, 0.4), (TX + 0.5, TY - 0.3, 0.02), (TX + 0.2, TY - 0.7, 0.012), (-1.0, -0.2, 0.012)], 0.0045, coax)
# a mast stub with a whip on the floor corner right of the window + a drone-cleaned case
with cap():
    C(0.06, 0.04, (2.25, 1.9, 0.02), metal_dk, v=16)
    C(0.012, 0.9, (2.25, 1.9, 0.45), metal_lt, v=10)
    C(0.02, 0.06, (2.25, 1.9, 0.9), black, v=10)
    R.rod('whip2', (2.25, 1.9, 0.9), (2.25, 1.9, 1.35), 0.003, metal_lt, verts=6)
    B((0.5, 0.36, 0.22), (2.1, 1.0, 0.11), M('#2a2d33', 0.5, 0.4, kind='metal'), rot=(0, 0, 0.12), bev=0.015)
    B((0.18, 0.04, 0.03), (2.1, 0.83, 0.2), lime_pl, rot=(0, 0, 0.12))
    B((0.42, 0.3, 0.16), (2.12, 1.02, 0.3), cardboard, rot=(0, 0, 0.25), bev=0.01)
    B((0.06, 0.304, 0.164), (2.12, 1.02, 0.3), M('#d8cfa8', 0.5, kind='plastic'), rot=(0, 0, 0.25), bev=0.002)
    B((0.16, 0.004, 0.08), (2.08, 0.87, 0.31), paper, rot=(0, 0, 0.25), bev=0.001)
    B((0.18, 0.3, 0.012), (2.07, 1.03, 0.381), cardboard2, rot=(0, 0, 0.25 + 0.04), bev=0.003)
    B((0.5, 0.012, 0.03), (2.1, 0.83, 0.17), lime_pl, rot=(0, 0, 0.12))

# ---------------------------------------------------------------- left wall extras: pegboard above the rack's neighbour, clock
B((0.02, 0.5, 0.4), (X0 + 0.01, 1.55, 1.75), M('#7a6a4a', 0.8, kind='paper'), bev=0.003)
for i in range(5):
    R.rod('tl', (X0 + 0.04, 1.35 + 0.08 * i, 1.65 + 0.03 * (i % 2)), (X0 + 0.07, 1.35 + 0.08 * i, 1.8 - 0.04 * (i % 3)), 0.006, (red_pl, blue_pl, yellow_pl, metal_lt, orange_pl)[i], verts=6)
C(0.12, 0.03, (X0 + 0.02, -1.1, 2.4), white_pl, rot=XR, v=28)
C(0.1, 0.01, (X0 + 0.04, -1.1, 2.4), M('#101214', 0.6), rot=XR, v=28, bev=0)
R.rod('hand1', (X0 + 0.05, -1.1, 2.4), (X0 + 0.05, -1.1, 2.47), 0.003, white_pl, verts=6)
R.rod('hand2', (X0 + 0.05, -1.1, 2.4), (X0 + 0.05, -1.04, 2.36), 0.003, white_pl, verts=6)
# frame: a small framed print of the plain Iridium sky, no text (a flat dark photo plate)
B((0.02, 0.4, 0.3), (X0 + 0.015, -0.2, 2.35), frame_m, bev=0.003)
R.plane('p', 0.34, 0.24, (X0 + 0.028, -0.2, 2.35), (0, PI / 2, 0), M('#0f1a33', 0.9, emit=0.7, emit_color='#243f78'))


# ---------------------------------------------------------------- floor: flight case with gear, a small drone, plant, bin
with cap():
    CX, CY, CR = -0.95, -1.35, -0.3
    B((0.62, 0.42, 0.14), (CX, CY, 0.07), M('#26292e', 0.5, 0.5, kind='metal'), rot=(0, 0, CR), bev=0.012)
    B((0.56, 0.36, 0.1), (CX, CY, 0.15), M('#3b3f46', 0.9, kind='fabric'), rot=(0, 0, CR), bev=0.005)
    for i, (dx, dy, w, d, m_) in enumerate(((-0.17, -0.07, 0.12, 0.09, metal_lt), (-0.02, -0.08, 0.1, 0.07, black), (0.12, -0.07, 0.12, 0.08, orange_pl),
                                         (-0.12, 0.09, 0.2, 0.1, M('#d4b04a', 0.4, 0.8)), (0.12, 0.09, 0.14, 0.1, M('#0b0b0c', 0.9)))):
        c, sn = math.cos(CR), math.sin(CR)
        B((w, d, 0.05), (CX + dx * c - dy * sn, CY + dx * sn + dy * c, 0.19), m_, rot=(0, 0, CR), bev=0.006)
    lid = B((0.62, 0.04, 0.4), (CX + 0.2 * math.sin(CR) * -1 * 0 - 0.0, CY + 0.25, 0.34), M('#26292e', 0.5, 0.5, kind='metal'), rot=(-0.12, 0, CR), bev=0.012)
    for dx in (-0.18, 0.18):
        B((0.04, 0.03, 0.03), (CX + dx * math.cos(CR), CY + dx * math.sin(CR) - 0.21, 0.1), metal_lt)
        B((0.05, 0.012, 0.045), (CX + dx * math.cos(CR) - 0.0 * math.sin(CR), CY + dx * math.sin(CR) - 0.218, 0.1), alu, rot=(0, 0, CR), bev=0.004)
    for sx in (-0.3, 0.3):
        for sy in (-0.2, 0.2):
            c, sn = math.cos(CR), math.sin(CR)
            B((0.045, 0.045, 0.15), (CX + sx * c - sy * sn, CY + sx * sn + sy * c, 0.075), alu, rot=(0, 0, CR), bev=0.008)
    B((0.14, 0.03, 0.02), (CX + 0.0, CY - 0.0 + 0.0, 0.0), metal_lt, bev=0.002) if False else None
    R.tube('hnd', [(CX - 0.12 * math.cos(CR) + 0.04 * math.sin(CR), CY - 0.12 * math.sin(CR) - 0.24, 0.12), (CX - 0.0, CY - 0.28, 0.12), (CX + 0.12 * math.cos(CR), CY + 0.12 * math.sin(CR) - 0.26, 0.12)], 0.007, metal_dk)
    R.tube('ccx', [(CX - 0.17, CY - 0.02, 0.2), (CX - 0.3, CY - 0.2, 0.05), (CX - 0.55, CY - 0.1, 0.012), (CX - 0.7, CY + 0.2, 0.012)], 0.0045, coax_b)
# a small quad drone on the rug (the satellite-navigation project's airframe: plain black)
with cap():
    DRX, DRY, DRR = 0.55, -0.9, 0.5
    B((0.1, 0.12, 0.035), (DRX, DRY, 0.045), black, rot=(0, 0, DRR), bev=0.01)
    B((0.07, 0.05, 0.02), (DRX, DRY, 0.075), lime_pl, rot=(0, 0, DRR), bev=0.006)
    for k in range(4):
        a = DRR + PI / 4 + k * PI / 2
        ex, ey = DRX + 0.14 * math.cos(a), DRY + 0.14 * math.sin(a)
        R.rod('arm', (DRX, DRY, 0.05), (ex, ey, 0.045), 0.008, M('#303338', 0.5, kind='plastic'), verts=8)
        C(0.015, 0.03, (ex, ey, 0.06), M('#44484e', 0.4, 0.7), v=12)
        C(0.095, 0.004, (ex, ey, 0.082), M('#0c0d0e', 0.6), v=24, bev=0)
        B((0.012, 0.012, 0.012), (ex, ey, 0.025), (red_led, green_led, red_led, green_led)[k])
    C(0.007, 0.03, (DRX - 0.0, DRY, 0.1), metal_lt, v=8)
# plant in the front-left corner, a bin by the desk
with cap():
    C(0.14, 0.26, (-2.15, -1.95, 0.13), pot, v=20, r2=0.11)
    for k in range(9):
        a = k * 0.7
        R.ball('lf', 0.12, (-2.15 + 0.14 * math.cos(a), -1.95 + 0.14 * math.sin(a), 0.5 + 0.12 * (k % 4)), leaf, scale=(1, 0.35, 0.7), rot=(0.4 * math.cos(a), 0.4 * math.sin(a), a))
    R.rod('stem', (-2.15, -1.95, 0.25), (-2.15, -1.95, 0.7), 0.012, M('#3a5a2a', 0.8), verts=6)
    C(0.11, 0.3, (1.28, 1.5, 0.15), M('#2a2d33', 0.7, kind='plastic'), v=20, r2=0.1)
    for k in range(3):
        R.ball('pp', 0.05, (1.28 + 0.03 * k, 1.5 + 0.02 * k, 0.32 + 0.01 * k), white_pl, scale=(1, 1, 0.8))
# rack lime strip
B((0.012, 0.012, 0.6), (RX + RD / 2 + 0.008, RY - RW / 2 - 0.002, 1.0), lime_m, bev=0.002)
R.light('AREA', 'rackstrip', (RX + RD / 2 + 0.06, RY - RW / 2 - 0.05, 1.0), LIME, 30, aim=(0, 1, 0), size=0.04, size_y=0.6, shape='RECTANGLE')

# ---------------------------------------------------------------- lights
R.light('AREA', 'moon', (cx, Y1 + 0.5, cz), '#5a80ff', 300, aim=(0, -1, -0.15), size=1.0, size_y=1.1, shape='RECTANGLE')
R.light('AREA', 'monblue', (MX, MY - 0.5, DZ + 0.35), '#8a70ff', 70, aim=(0, 1, 0), size=0.55, size_y=0.4, shape='RECTANGLE')
R.light('AREA', 'rackfill', (RX + 1.1, RY - 0.2, 1.3), '#4fd8ff', 40, aim=(-1, 0, 0), size=0.5, size_y=1.2, shape='RECTANGLE')
R.light('POINT', 'lampwarm', (DXA + 0.68, 1.74, DZ + 0.34), '#ffa24a', 140, shadow_soft_size=0.06)
R.light('POINT', 'amb', (0.3, -0.4, 2.55), '#3a4a8a', 30, shadow_soft_size=0.4)
R.light('AREA', 'rackglow', (RX + 0.5, RY, 1.2), '#20d8c0', 35, aim=(1, 0, -0.1), size=0.3, size_y=1.2, shape='RECTANGLE')
R.light('POINT', 'doorspill', (-2.0, -1.2, 2.3), '#6a80d0', 16, shadow_soft_size=0.3)

R.bake_room('lab', focus=(-0.35, 0.9, 1.0), exposure=float(os.environ.get('LAB_EXPOSURE', '1.5')), sat=1.2, look='AgX - Punchy', edge_tint='#5a6aaa', edge=0.7)
