"""interior_bullets.py - Falcon Bullets: the cadet dorm room where the tool was built (baked-lightmap pipeline, room_bake.py).

Run from the worktree root, through the lock wrapper:
    bash tools/blender-scripts/room_run.sh interior_bullets.py draft     (512 px, layout check)
    bash tools/blender-scripts/room_run.sh interior_bullets.py           (final, 2048 px)

Writes world/rooms/bullets/room.glb + baked.webp and .claude/shots/rooms/bullets-blender.png.
One story: a tidy USAFA dorm room. Standard-issue desk with the monitor showing the live tool, a small printer
with the printed bullet sheets, a corkboard, the bed made to inspection standard, a closed wardrobe.
Light: one soft warm ceiling key, daylight from the window, the desk lamp. No coloured pools.
Palette: cream walls, light wood, navy bedding as the one accent.
References (room contents and inspection standard, not copied as a look):
  https://www.dvidshub.net/image/9607585/cadet-military-education-training-streamlines-four-class-development (Vandenberg Hall inspection)
  https://www.usafa.af.mil/News/Article/429014/vandenberg-hall-boasts-new-facelift (rooms: drawers, bed, desk, chair per cadet)
Things: Thing_monitor (desk computer; Screen_bullets on it), Thing_board (corkboard; pinned prints are Screen_ quads),
Thing_printer (laser printer with a page coming out), Exit (door in the left wall, origin on its hinge).
"""
import bpy, math, os, sys, random
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import room_bake as R  # noqa: E402

ACC = '#5fb3cf'
X0, X1, Y0, Y1, WH, T = -2.5, 2.5, -2.25, 2.25, 2.8, 0.15
rnd = random.Random(7)
R.reset()
M = R.mat


def B(name, size, loc, m, rot=(0, 0, 0), b=0.006, s=1):
    if b > 0 and min(size) < b * 2.2:
        b = 0
    return R.box(name, size, loc, m, rot, b, s)


def C(name, r, d, loc, m, rot=(0, 0, 0), v=20, b=0.0, r2=None):
    return R.cyl(name, r, d, loc, m, rot, v, b, r2)


class Grp:
    def __init__(self, name):
        self.name = name
        self.objs = []

    def __enter__(self):
        self.before = set(bpy.data.objects)
        return self

    def __exit__(self, *a):
        self.objs = [o for o in bpy.data.objects if o not in self.before and o.type in ('MESH', 'CURVE') and not o.name.startswith('__')]
        if not self.name.startswith('__'):
            R.group(self.objs, self.name)


def span(a0, a1, z0, z1):
    return (a0 + a1) / 2, (z0 + z1) / 2, a1 - a0, z1 - z0


def set_origin(o, p):
    o.data.transform(o.matrix_world)
    o.matrix_world = Matrix.Identity(4)
    o.data.transform(Matrix.Translation(-Vector(p)))
    o.location = p


def place(meshes, cx, cy, zmin, rz=0.0):
    """Move imported meshes so their joint bbox centre sits at (cx, cy) and their lowest point at zmin."""
    pts = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
    lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    c = (lo + hi) / 2
    d = Vector((cx - c.x, cy - c.y, zmin - lo.z))
    for o in meshes:
        o.location += d
    bpy.context.view_layer.update()
    if rz:
        R.turn(meshes, rz, (cx, cy, 0))


# ------------------------------------------------------------------------------------------------ materials
wallm = M('#e6d8bf', 0.92, kind='plaster', scale=1.0)
skirt = M('#f4ece0', 0.6)
concrete = M('#9a968c', 0.95, kind='concrete', scale=1.0)
floorm = M('#c9a578', 0.6, kind='plastic')
plank = M('#a68358', 0.9)
desk_w = M('#d9b07a', 0.55, kind='wood', scale=1.2)
dark_w = M('#b98b55', 0.6, kind='wood', scale=1.2)
white_w = M('#e8e1d2', 0.4)
steel = M('#9aa1a8', 0.3, 0.9, kind='metal')
black_m = M('#202226', 0.35, 0.8)
black_p = M('#1c1d21', 0.45, kind='plastic')
dgrey_p = M('#34373d', 0.5, kind='plastic')
lgrey_p = M('#d3d3cd', 0.45, kind='plastic')
locker_m = M('#d7cdb8', 0.42, 0.0, kind='plastic')
locker_d = M('#b8ae98', 0.5)
fab_navy = M('#27364f', 0.95, kind='fabric')
fab_blue = M('#2b4468', 0.95, kind='fabric')
fab_grey = M('#4b5163', 0.95, kind='fabric')
fab_olive = M('#4d5640', 0.95, kind='fabric')
fab_white = M('#f1eee6', 0.95, kind='fabric')
fab_chair = M('#2d3a52', 0.95, kind='fabric')
carpet = M('#6a2229', 1.0, kind='carpet')
carpet2 = M('#9c8660', 1.0, kind='carpet')
paper_m = M('#c9c8c0', 0.9, kind='paper')
paper_y = M('#efe3a2', 0.9, kind='paper')
paper_b = M('#b9d9e6', 0.9, kind='paper')
paper_p = M('#efc5cf', 0.9, kind='paper')
cork = M('#bf8a52', 0.95, kind='concrete', scale=2.5)
ceramic = M('#cfe6ee', 0.25)
glass_boot = M('#101114', 0.22)
bin_m = M('#4c6877', 0.4, kind='plastic')
cardboard = M('#7a5a35', 0.9, kind='paper')
green_m = M('#3f6b3c', 0.8, kind='fabric')
pot_m = M('#9c4f36', 0.7)
brass = M('#c9a14a', 0.3, 0.9)
metal_dk = M('#6b7078', 0.4, 0.8, kind='metal')
cable_m = M('#15161a', 0.5)

BOOKS = [M(h, 0.85, kind='paper') for h in ('#a63d3a', '#2e5688', '#3f7c5a', '#d0b878', '#5b4a85', '#c07830', '#252a31', '#e3dccb', '#7a3b2a', '#5fb3cf', '#294a63')]

S = bpy.context.scene

# ------------------------------------------------------------------------------------------------ shell
B('slab', (5.0, 4.5, 0.115), (0, 0, -0.0725), concrete, b=0)
B('floor', (5.0, 4.5, 0.015), (0, 0, -0.0075), floorm, b=0)
for k in range(1, 30):
    B('seam', (5.0, 0.004, 0.002), (0, Y0 + k * 0.15, 0.0), plank, b=0)

DOOR = (0.1, 1.0, 2.05)          # left wall: y0, y1, height
WIN = (0.75, 1.75, 1.0, 2.2)     # back wall: x0, x1, z0, z1


def wall_left():
    x = X0 - T / 2
    for (a, b, z0, z1) in ((Y0, DOOR[0], 0, WH), (DOOR[1], Y1 + T, 0, WH), (DOOR[0], DOOR[1], DOOR[2], WH)):
        c, zc, w, h = span(a, b, z0, z1)
        B('wallL', (T, w, h), (x, c, zc), wallm, b=0)


def wall_back():
    y = Y1 + T / 2
    for (a, b, z0, z1) in ((X0 - T, WIN[0], 0, WH), (WIN[1], X1, 0, WH), (WIN[0], WIN[1], 0, WIN[2]), (WIN[0], WIN[1], WIN[3], WH)):
        c, zc, w, h = span(a, b, z0, z1)
        B('wallB', (w, T, h), (c, y, zc), wallm, b=0)


wall_left(); wall_back()
B('skirtB', (X1 - X0, 0.018, 0.1), (0, Y1 - 0.009, 0.05), skirt, b=0.003)
B('skirtL1', (0.018, DOOR[0] - Y0, 0.1), (X0 + 0.009, (Y0 + DOOR[0]) / 2, 0.05), skirt, b=0.003)
B('skirtL2', (0.018, Y1 - DOOR[1], 0.1), (X0 + 0.009, (DOOR[1] + Y1) / 2, 0.05), skirt, b=0.003)
# a hidden ceiling and an outside wall keep light in
B('__ceil', (5.6, 5.0, 0.05), (0, 0, WH + 0.03), M('#efe6d6', 1.0), b=0)

# ------------------------------------------------------------------------------------------------ the door (Exit)
fr = M('#f4ece0', 0.5)
for y in (DOOR[0] - 0.04, DOOR[1] + 0.04):
    B('casing', (0.03, 0.08, DOOR[2] + 0.04), (X0 + 0.02, y, (DOOR[2] + 0.04) / 2), fr, b=0.004)
B('casing', (0.03, DOOR[1] - DOOR[0] + 0.16, 0.08), (X0 + 0.02, (DOOR[0] + DOOR[1]) / 2, DOOR[2] + 0.04), fr, b=0.004)
B('reveal', (T, DOOR[1] - DOOR[0], 0.015), (X0 - T / 2, (DOOR[0] + DOOR[1]) / 2, 0.0075), fr, b=0)
B('hall', (0.04, 1.4, 2.3), (X0 - 0.55, (DOOR[0] + DOOR[1]) / 2, 1.15), M('#0e1117', 1.0), b=0)
door_m = M('#c89a63', 0.55, kind='wood', scale=1.2)
with Grp('Exit') as g_exit:
    hinge = (X0 - 0.07, DOOR[1] - 0.01, 0.0)
    B('leaf', (0.045, DOOR[1] - DOOR[0] - 0.02, DOOR[2] - 0.015), (X0 - 0.065, (DOOR[0] + DOOR[1]) / 2, DOOR[2] / 2 + 0.005), door_m, b=0.006)
    for z in (0.5, 1.5):
        B('panel', (0.012, 0.6, 0.7), (X0 - 0.04, (DOOR[0] + DOOR[1]) / 2, z), door_m, b=0.004)
    B('rose', (0.016, 0.05, 0.05), (X0 - 0.038, DOOR[0] + 0.09, 1.0), steel, b=0.004)
    R.rod('lever', (X0 - 0.03, DOOR[0] + 0.09, 1.0), (X0 - 0.03, DOOR[0] + 0.23, 1.0), 0.009, steel, 8)
    for z in (0.3, 1.0, 1.75):
        C('hinge', 0.011, 0.07, (X0 - 0.04, DOOR[1] - 0.01, z), steel, v=8)
for o in g_exit.objs:
    set_origin(o, hinge)
    o['hinge'] = 1

# ------------------------------------------------------------------------------------------------ window with blinds
wx, wz = (WIN[0] + WIN[1]) / 2, (WIN[2] + WIN[3]) / 2
ww, wh = WIN[1] - WIN[0], WIN[3] - WIN[2]
# the sky behind the glass: a real, baked thin slab inside the wall (an object named __ is dropped from the export and the panes read black)
night = M('#cfe1ee', 1.0, emit=1.1, emit_color='#e6edf2')
B('sky', (ww, 0.01, wh), (wx, Y1 + 0.1, wz), night, b=0)
sky_low = M('#f1e3c8', 1.0, emit=1.0, emit_color='#f3e4c6')
B('skyglow', (ww, 0.01, 0.35), (wx, Y1 + 0.095, WIN[2] + 0.175), sky_low, b=0)
frm = M('#f4ece0', 0.45)
for z in (WIN[2] - 0.02, WIN[3] + 0.02):
    B('wframe', (ww + 0.12, 0.1, 0.05), (wx, Y1 + 0.02, z), frm, b=0.005)
for x in (WIN[0] - 0.02, WIN[1] + 0.02):
    B('wframe', (0.05, 0.1, wh), (x, Y1 + 0.02, wz), frm, b=0.005)
B('wmull', (0.04, 0.08, wh), (wx, Y1 + 0.02, wz), frm, b=0.004)
B('sill', (ww + 0.2, 0.2, 0.03), (wx, Y1 - 0.06, WIN[2] - 0.045), frm, b=0.006)
B('headrail', (ww, 0.05, 0.05), (wx, Y1 - 0.06, WIN[3] - 0.02), M('#b8b3a2', 0.4), b=0.004)
blind = M('#e9e1d0', 0.5)
n_sl = 17
for k in range(n_sl):
    z = WIN[3] - 0.06 - k * 0.039
    B('slat', (ww - 0.03, 0.045, 0.012), (wx, Y1 - 0.06, z), blind, rot=(0.55, 0, 0), b=0)
B('blindend', (ww - 0.03, 0.03, 0.03), (wx, Y1 - 0.06, WIN[3] - 0.06 - n_sl * 0.039), M('#b8b3a2', 0.4), b=0.004)
R.rod('wand', (WIN[1] - 0.04, Y1 - 0.12, WIN[3] - 0.05), (WIN[1] - 0.04, Y1 - 0.12, 1.2), 0.005, blind, 6)

# ------------------------------------------------------------------------------------------------ the bed
BX0, BX1, BY0, BY1 = -2.47, -1.52, -2.15, -0.15
bxc = (BX0 + BX1) / 2
for x in (BX0 + 0.03, BX1 - 0.03):
    for y in (BY0 + 0.03, BY1 - 0.03):
        B('bedleg', (0.045, 0.045, 0.3), (x, y, 0.15), metal_dk, b=0.004)
for x in (BX0 + 0.03, BX1 - 0.03):
    B('bedrail', (0.04, BY1 - BY0, 0.07), (x, (BY0 + BY1) / 2, 0.29), metal_dk, b=0.004)
for y in (BY0 + 0.03, BY1 - 0.03):
    B('bedrail', (BX1 - BX0, 0.04, 0.07), (bxc, y, 0.29), metal_dk, b=0.004)
B('mattress', (0.9, 1.96, 0.2), (bxc, -1.15, 0.42), fab_white, b=0.05, s=3)
B('blanket', (0.95, 1.5, 0.05), (bxc, -1.38, 0.54), fab_navy, b=0.02, s=2)
B('sheetfold', (0.93, 0.2, 0.056), (bxc, -0.6, 0.545), fab_white, b=0.02, s=2)
B('stripe', (0.953, 0.04, 0.052), (bxc, -0.8, 0.545), M('#c8a54a', 0.9, kind='fabric'), b=0)
B('blkfold', (0.8, 0.5, 0.06), (bxc, -1.9, 0.59), fab_grey, b=0.02, s=2)
B('pillow', (0.58, 0.36, 0.12), (bxc, -0.38, 0.62), fab_white, rot=(0, 0, 0.03), b=0.05, s=3)
for y in (BY1 - 0.03,):
    for x in (BX0 + 0.03, BX1 - 0.03):
        C('post', 0.02, 0.95, (x, y, 0.62), metal_dk, v=10)
    R.rod('hdrail', (BX0 + 0.03, y, 1.08), (BX1 - 0.03, y, 1.08), 0.02, metal_dk, 10)
    R.rod('hdrail', (BX0 + 0.03, y, 0.82), (BX1 - 0.03, y, 0.82), 0.015, metal_dk, 10)
for x in (BX0 + 0.03, BX1 - 0.03):
    C('post', 0.018, 0.55, (x, BY0 + 0.03, 0.4), metal_dk, v=10)
R.rod('ftrail', (BX0 + 0.03, BY0 + 0.03, 0.66), (BX1 - 0.03, BY0 + 0.03, 0.66), 0.018, metal_dk, 10)

# framed picture above the bed
fz = 1.85
B('frame', (0.04, 0.78, 0.5), (X0 + 0.02, -1.1, fz), M('#2a2420', 0.5), b=0.006)
R.screen('plaza', 0.7, 0.394, (X0 + 0.043, -1.1, fz), '+X', glow=0.25)
# ------------------------------------------------------------------------------------------------ wardrobe in the back-left corner
LX0, LX1, LY0, LY1, LH = -2.46, -1.66, 1.72, 2.24, 2.0
B('lback', (0.8, 0.02, LH), ((LX0 + LX1) / 2, LY1 - 0.01, LH / 2), locker_d, b=0)
for x in (LX0 + 0.01, LX1 - 0.01):
    B('lside', (0.02, LY1 - LY0, LH), (x, (LY0 + LY1) / 2, LH / 2), locker_m, b=0.003)
B('ltop', (0.8, LY1 - LY0, 0.03), ((LX0 + LX1) / 2, (LY0 + LY1) / 2, LH - 0.015), locker_m, b=0.005)
B('lbottom', (0.8, LY1 - LY0, 0.03), ((LX0 + LX1) / 2, (LY0 + LY1) / 2, 0.06), locker_d, b=0)
B('lplinth', (0.8, 0.02, 0.06), ((LX0 + LX1) / 2, LY0 + 0.01, 0.03), locker_d, b=0)
LM = (LX0 + LX1) / 2
B('ldiv', (0.02, LY1 - LY0, LH), (LM, (LY0 + LY1) / 2, LH / 2), locker_m, b=0.003)
B('lshelf', (0.38, LY1 - LY0 - 0.02, 0.02), (LM - 0.2, (LY0 + LY1) / 2, 1.6), locker_m, b=0.003)
B('lshelf', (0.38, LY1 - LY0 - 0.02, 0.02), (LM + 0.2, (LY0 + LY1) / 2, 1.75), locker_m, b=0.003)
# closed left door
with Grp('__tmp') as gl:
    B('ldoor', (0.38, 0.022, LH - 0.1), (LM - 0.2, LY0, (LH - 0.1) / 2 + 0.07), locker_m, b=0.005)
    for k in range(5):
        B('vent', (0.24, 0.008, 0.012), (LM - 0.2, LY0 - 0.012, 1.7 + k * 0.03), locker_d, b=0)
        B('vent', (0.24, 0.008, 0.012), (LM - 0.2, LY0 - 0.012, 0.22 + k * 0.03), locker_d, b=0)
    B('lhandle', (0.02, 0.02, 0.14), (LM - 0.05, LY0 - 0.018, 1.0), steel, b=0.004)
with Grp('__tmp2') as gr:
    B('rdoor', (0.38, 0.022, LH - 0.1), (LM + 0.2, LY0, (LH - 0.1) / 2 + 0.07), locker_m, b=0.005)
    for k in range(5):
        B('vent', (0.24, 0.008, 0.012), (LM + 0.2, LY0 - 0.012, 1.7 + k * 0.03), locker_d, b=0)
    B('rhandle', (0.02, 0.02, 0.14), (LM + 0.05, LY0 - 0.018, 1.0), steel, b=0.004)
# ------------------------------------------------------------------------------------------------ the desk
DX0, DX1, DY0, DY1, DZ = -1.55, 0.55, 1.5, 2.25, 0.74
B('desktop', (DX1 - DX0, DY1 - DY0, 0.04), ((DX0 + DX1) / 2, (DY0 + DY1) / 2, DZ - 0.02), desk_w, b=0.007, s=2)
B('legpanel', (0.04, 0.7, DZ - 0.04), (DX0 + 0.03, 1.88, (DZ - 0.04) / 2), desk_w, b=0.005)
B('modesty', (1.5, 0.02, 0.4), (-0.78, DY1 - 0.04, 0.5), desk_w, b=0.004)
PX0, PX1 = 0.0, 0.52
B('pedestal', (PX1 - PX0 - 0.02, 0.65, DZ - 0.04), ((PX0 + PX1) / 2, 1.885, (DZ - 0.04) / 2), dark_w, b=0.005)
for k in range(3):
    z = 0.13 + k * 0.2
    B('drawer', (0.46, 0.014, 0.18), ((PX0 + PX1) / 2, 1.555, z + 0.05), desk_w, b=0.005)
    B('pull', (0.12, 0.016, 0.014), ((PX0 + PX1) / 2, 1.543, z + 0.1), steel, b=0.003)
# computer tower under the desk, its LED
B('tower', (0.2, 0.43, 0.43), (-1.3, 1.95, 0.215), black_p, b=0.01, s=2)
#B('towerled', (0.012, 0.006, 0.12), (-1.3, 1.73, 0.3), M(ACC, 0.3, emit=12.0), b=0)

# ---- the monitor (Thing_monitor)
MXc, MYc = -0.45, 2.06
mpz = DZ + 0.14 + 0.235
with Grp('Thing_monitor') as g_mon:
    B('bezel', (0.77, 0.03, 0.47), (MXc, MYc, mpz), black_p, b=0.01, s=2)
    B('mback', (0.6, 0.05, 0.38), (MXc, MYc + 0.035, mpz), dgrey_p, b=0.02, s=2)
    B('mneck', (0.08, 0.03, 0.24), (MXc, MYc + 0.03, DZ + 0.13), metal_dk, b=0.005)
    B('mfoot', (0.3, 0.2, 0.012), (MXc, MYc - 0.02, DZ + 0.006), metal_dk, b=0.005)
    #B('mled', (0.008, 0.004, 0.008), (MXc + 0.33, MYc - 0.016, mpz - 0.2), M('#59ff9a', 0.3, emit=15.0), b=0)
    kb = R.import_glb(os.path.join(R.OUT, 'cv', 'computer.glb'), (0, 0, 0), 0.0, 0.28)
    keep = []
    for o in kb:
        if o.name.startswith('keyboard'):
            o.data.materials.clear(); o.data.materials.append(M('#25282d', 0.4, kind='plastic')); keep.append(o)
        elif o.name.startswith('mouse'):
            o.data.materials.clear(); o.data.materials.append(M('#2b2e34', 0.35, kind='plastic')); keep.append(o)
        else:
            bpy.data.objects.remove(o, do_unlink=True)
    place(keep, MXc + 0.04, 1.77, DZ + 0.004)
    B('mousepad', (0.9, 0.32, 0.004), (MXc + 0.05, 1.77, DZ + 0.002), M('#22262d', 0.95, kind='fabric'), b=0.001)
R.screen('bullets', 0.71, 0.449, (MXc, MYc - 0.0165, mpz + 0.005), '-Y', glow=2.2)

# ---- desk lamp, mug, pens, papers
LAMPX, LAMPY = -1.3, 1.93
C('lampbase', 0.09, 0.03, (LAMPX, LAMPY, DZ + 0.015), black_m, v=24, b=0.004)
R.rod('lamparm1', (LAMPX, LAMPY, DZ + 0.03), (LAMPX + 0.12, LAMPY - 0.1, DZ + 0.42), 0.009, black_m, 8)
R.rod('lamparm2', (LAMPX + 0.12, LAMPY - 0.1, DZ + 0.42), (LAMPX + 0.33, LAMPY - 0.22, DZ + 0.46), 0.009, black_m, 8)
C('lamphead', 0.065, 0.16, (LAMPX + 0.38, LAMPY - 0.25, DZ + 0.44), black_m, rot=(0.9, 0.3, 0), v=20, b=0.003, r2=0.03)
bulb = R.ball('lampbulb', 0.03, (LAMPX + 0.41, LAMPY - 0.3, DZ + 0.39), M('#fff0cf', 0.3, emit=40.0), segs=12, rings=6)
C('mug', 0.042, 0.095, (-0.98, 1.72, DZ + 0.0475), ceramic, v=20, b=0.003)
B('mughandle', (0.012, 0.03, 0.05), (-0.94, 1.72, DZ + 0.05), ceramic, b=0.003)
C('pencup', 0.045, 0.11, (-0.9, 2.15, DZ + 0.055), M('#3a4a5e', 0.4), v=18, b=0.003)
for k, col in enumerate(('#d23a2a', '#1a1a1a', '#2a6ad2', '#e8b517', ACC)):
    R.rod('pen', (-0.9 + 0.012 * (k - 2), 2.15, DZ + 0.1), (-0.9 + 0.03 * (k - 2), 2.15 + 0.01 * (k - 2), DZ + 0.2), 0.005, M(col, 0.4), 6)
B('notebook', (0.2, 0.28, 0.02), (-0.95, 1.9, DZ + 0.01), M('#33496b', 0.7, kind='paper'), rot=(0, 0, 0.2), b=0.004)
B('notepage', (0.185, 0.265, 0.016), (-0.945, 1.9, DZ + 0.011), paper_m, rot=(0, 0, 0.2), b=0)
R.rod('pen', (-0.88, 1.8, DZ + 0.026), (-0.8, 1.82, DZ + 0.026), 0.005, M('#2a6ad2', 0.4), 6)
R.rod('hl', (-1.1, 1.65, DZ + 0.007), (-1.0, 1.62, DZ + 0.007), 0.008, M('#f2e63a', 0.4), 8)
# tidy stack of forms in a tray, binders on the right
B('tray', (0.3, 0.38, 0.015), (0.3, 1.8, DZ + 0.0075), lgrey_p, b=0.003)
for k, (dx, dy, a) in enumerate(((0, 0, 0.02), (0.005, 0.01, -0.03), (-0.004, -0.01, 0.05))):
    B('form', (0.215, 0.28, 0.0025), (0.3 + dx, 1.8 + dy, DZ + 0.016 + k * 0.0), paper_m, rot=(0, 0, a), b=0)
B('formstack', (0.215, 0.28, 0.05), (0.3, 1.8, DZ + 0.043), paper_m, rot=(0, 0, 0.015), b=0.001)
B('formstack2', (0.215, 0.28, 0.03), (0.3, 1.8, DZ + 0.083), paper_b, rot=(0, 0, -0.025), b=0.001)
B('clip', (0.05, 0.018, 0.012), (0.37, 1.7, DZ + 0.104), steel, rot=(0, 0, 0.1), b=0.002)
for k, col in enumerate(('#27455f', '#1c2430', ACC, '#27455f', '#3a4552')):
    B('binder', (0.058, 0.26, 0.32), (0.0 + k * 0.062 + 0.04, 2.05, DZ + 0.16), M(col, 0.5, kind='plastic'), rot=(0, 0, 0.0 if k < 4 else 0.0), b=0.006)
    B('spine', (0.06, 0.004, 0.2), (0.04 + k * 0.062, 1.917, DZ + 0.17), M('#eeeeea', 0.5), b=0)
B('binderlean', (0.058, 0.26, 0.32), (0.4, 2.05, DZ + 0.16), M('#a8453a', 0.5, kind='plastic'), rot=(0, 0.28, 0), b=0.006)
# cables
R.tube('cable', [(MXc + 0.05, MYc + 0.06, DZ + 0.05), (MXc + 0.2, 2.2, DZ - 0.01), (-0.1, 2.2, 0.35), (-0.9, 2.2, 0.3), (-1.25, 2.08, 0.1)], 0.006, cable_m)
R.tube('cable', [(MXc + 0.1, 1.9, DZ + 0.005), (MXc + 0.1, 1.95, DZ + 0.02), (MXc + 0.09, 2.0, DZ + 0.005)], 0.004, cable_m)

# ------------------------------------------------------------------------------------------------ corkboard (Thing_board)
CX0, CX1, CZ0, CZ1 = -1.5, 0.5, 1.5, 2.32
cxm, czm = (CX0 + CX1) / 2, (CZ0 + CZ1) / 2
cy_face = Y1 - 0.0375   # the cork's front face is at Y1 - 0.035; layers sit in front of it (smaller y)
pins = [M(c, 0.3) for c in ('#d23a2a', '#2a6ad2', '#f2c230', '#2aa24a', ACC, '#e8e8e8')]
with Grp('Thing_board') as g_board:
    B('cork', (CX1 - CX0, 0.03, CZ1 - CZ0), (cxm, Y1 - 0.02, czm), cork, b=0.003)
    for z in (CZ0 - 0.02, CZ1 + 0.02):
        B('bframe', (CX1 - CX0 + 0.08, 0.05, 0.04), (cxm, Y1 - 0.025, z), dark_w, b=0.007, s=2)
    for x in (CX0 - 0.02, CX1 + 0.02):
        B('bframe', (0.04, 0.05, CZ1 - CZ0), (x, Y1 - 0.025, czm), dark_w, b=0.007, s=2)
    # small cards and sheets (baked), prints are Screen_ quads below
    cards = [(-1.4, 2.18, 0.1, 0.075, paper_y), (-1.28, 1.64, 0.12, 0.08, paper_p), (-0.62, 2.22, 0.12, 0.08, paper_y),
             (-0.2, 1.62, 0.11, 0.075, paper_b), (0.08, 2.26, 0.1, 0.07, paper_m), (0.32, 1.7, 0.12, 0.09, paper_y),
             (0.4, 2.12, 0.1, 0.075, paper_p), (-1.36, 1.9, 0.1, 0.075, paper_m), (-0.85, 1.58, 0.1, 0.07, paper_y),
             (0.05, 1.58, 0.1, 0.07, paper_m)]
    for k, (x, z, w, h, m) in enumerate(cards):
        a = rnd.uniform(-0.12, 0.12)
        B('card', (w, 0.003, h), (x, cy_face - 0.0025 - 0.0006 * k, z), m, rot=(0, a, 0), b=0)
        R.ball('pin', 0.009, (x, cy_face - 0.012 - 0.0006 * k, z + h * 0.38), pins[k % len(pins)], segs=8, rings=4)
    # larger sheets: a duty roster (white), a calendar page with a grid of coloured days
    B('roster', (0.2, 0.003, 0.28), (-0.98, cy_face - 0.0025, 1.92), paper_m, rot=(0, 0.04, 0), b=0)
    B('calhead', (0.2, 0.004, 0.04), (-0.98, cy_face - 0.0045, 2.06), M('#27455f', 0.8), rot=(0, 0.04, 0), b=0)
    for r in range(4):
        for c in range(5):
            if (r * 5 + c) % 7 in (2, 5):
                B('calday', (0.028, 0.004, 0.028), (-1.066 + c * 0.042, cy_face - 0.0055, 2.0 - r * 0.045), M(ACC, 0.7), rot=(0, 0.04, 0), b=0)
    for x, z in ((-1.07, 2.07), (-0.89, 2.07), (-1.07, 1.77), (-0.89, 1.77)):
        R.ball('pin', 0.009, (x, cy_face - 0.012, z), pins[int(abs(x * 7 + z * 3)) % len(pins)], segs=8, rings=4)
    R.tube('string', [(-1.3, cy_face - 0.03, 2.2), (-0.95, cy_face - 0.032, 1.65), (-0.2, cy_face - 0.03, 2.15), (0.3, cy_face - 0.032, 1.75)], 0.0025, M('#b3241c', 0.6))
# real prints pinned on the board
for key, w, h, x, z, a in (('bullets', 0.4, 0.253, -0.6, 1.9, 0.05), ('site-building', 0.34, 0.2125, -0.05, 1.85, -0.04), ('cs37', 0.27, 0.283, 0.24, 2.1, 0.03), ('matcher', 0.28, 0.177, -1.2, 2.17, -0.06)):
    s = R.screen(key, w, h, (x, cy_face - 0.012 - 0.002 * (1 if key == 'cs37' else 0), z), '-Y', glow=0.2)
    s.rotation_euler = (math.pi / 2, a, 0)
    R.ball('pin', 0.01, (x, cy_face - 0.02, z + h / 2 - 0.02), pins[sum(map(ord, key)) % len(pins)], segs=8, rings=4)
# LED strip over the board
#B('ledstrip', (CX1 - CX0, 0.012, 0.012), (cxm, Y1 - 0.014, CZ1 + 0.07), M(ACC, 0.3, emit=9.0), b=0)

# ------------------------------------------------------------------------------------------------ printer on its cabinet (Thing_printer)
CBX0, CBX1, CBY0, CBY1, CBH = 0.62, 1.52, 1.68, 2.22, 0.62
B('cab', (CBX1 - CBX0, CBY1 - CBY0, CBH), ((CBX0 + CBX1) / 2, (CBY0 + CBY1) / 2, CBH / 2), white_w, b=0.007, s=2)
for k, z in enumerate((0.16, 0.42)):
    B('cabdrawer', (0.4, 0.012, 0.2), (0.85, CBY0 - 0.005, z + 0.03), M('#8e8b80', 0.5), b=0.004)
    B('cabpull', (0.1, 0.016, 0.012), (0.85, CBY0 - 0.016, z + 0.1), steel, b=0.003)
B('cabdoor', (0.4, 0.012, 0.46), (1.25, CBY0 - 0.005, 0.31), M('#8e8b80', 0.5), b=0.004)
B('cabknob', (0.016, 0.016, 0.1), (1.12, CBY0 - 0.016, 0.31), steel, b=0.003)
PXc, PYc, PZ = 0.93, 1.96, CBH
with Grp('Thing_printer') as g_pr:
    B('pbody', (0.5, 0.42, 0.22), (PXc, PYc, PZ + 0.11), M('#dad8d0', 0.4, kind='plastic'), b=0.018, s=3)
    B('ptop', (0.5, 0.42, 0.03), (PXc, PYc, PZ + 0.235), M('#8f9298', 0.4, kind='plastic'), b=0.012, s=2)
    B('plid', (0.46, 0.2, 0.02), (PXc - 0.01, PYc + 0.1, PZ + 0.26), M('#c4c5c0', 0.3, kind='plastic'), b=0.005)
    # input tray at the back with a paper stack leaning up
    B('pintray', (0.34, 0.14, 0.012), (PXc, PYc + 0.2, PZ + 0.32), M('#a7a9ac', 0.4, kind='plastic'), rot=(-0.85, 0, 0), b=0.003)
    B('pinpaper', (0.22, 0.003, 0.2), (PXc, PYc + 0.22, PZ + 0.36), paper_m, rot=(-0.8, 0, 0), b=0)
    # control panel with a small display and lit buttons
    B('ppanel', (0.2, 0.1, 0.014), (PXc + 0.12, PYc - 0.09, PZ + 0.255), M('#1b1e23', 0.35, kind='plastic'), rot=(0.18, 0, 0), b=0.004)
    B('pdisplay', (0.08, 0.004, 0.04), (PXc + 0.18, PYc - 0.095, PZ + 0.267), M('#8ad7ee', 0.3, emit=3.0), rot=(0.18, 0, 0), b=0)
    for k, col in enumerate(('#59ff9a', '#ffbf3a', '#8a919a')):
        B('pbtn', (0.014, 0.014, 0.006), (PXc + 0.06 + k * 0.025, PYc - 0.09, PZ + 0.267), M(col, 0.3, emit=12.0 if k < 2 else 0.0), b=0)
    # front: output slot, output tray, a printed page coming out
    B('pfront', (0.4, 0.012, 0.13), (PXc - 0.02, PYc - 0.213, PZ + 0.12), M('#9a9da2', 0.4, kind='plastic'), b=0.004)
    B('pslot', (0.34, 0.016, 0.014), (PXc - 0.02, PYc - 0.216, PZ + 0.07), black_p, b=0)
    B('pouttray', (0.34, 0.22, 0.012), (PXc - 0.02, PYc - 0.31, PZ + 0.058), M('#b3b5b8', 0.4, kind='plastic'), rot=(0.1, 0, 0), b=0.003)
    B('pout_lip', (0.34, 0.012, 0.03), (PXc - 0.02, PYc - 0.415, PZ + 0.07), M('#b3b5b8', 0.4, kind='plastic'), b=0.003)
    B('ppage', (0.215, 0.3, 0.003), (PXc - 0.02, PYc - 0.31, PZ + 0.07), paper_m, rot=(0.1, 0, 0), b=0)
    B('ppage2', (0.215, 0.12, 0.003), (PXc - 0.02, PYc - 0.41, PZ + 0.068), paper_m, rot=(-0.02, 0, 0), b=0)
    for k in range(4):
        B('pprint', (0.15, 0.012, 0.0015), (PXc - 0.05, PYc - 0.25 - k * 0.04, PZ + 0.074 - k * 0.003), M('#5fb3cf' if k == 0 else '#697381', 0.8), rot=(0.1, 0, 0), b=0)
cpt = Vector((PXc, PYc, PZ))
for o in g_pr.objs:
    o.data.transform(Matrix.Translation(cpt) @ Matrix.Scale(1.18, 4) @ Matrix.Translation(-cpt) @ o.matrix_world)
    o.matrix_world = Matrix.Identity(4)
# reams and a paper box beside it
for k in range(2):
    B('ream', (0.22, 0.3, 0.055), (1.33, 1.95, PZ + 0.0275 + k * 0.057), paper_m, rot=(0, 0, 0.05 * k), b=0.003)
    B('reamwrap', (0.222, 0.302, 0.018), (1.33, 1.95, PZ + 0.0275 + k * 0.057), M('#2a5d8a', 0.6), rot=(0, 0, 0.05 * k), b=0)
B('papercart', (0.3, 0.22, 0.12), (1.38, 2.05, PZ + 0.18), cardboard, rot=(0, 0, -0.1), b=0.005)

# ------------------------------------------------------------------------------------------------ chair, rug, floor things
CHX, CHY = -0.45, 1.05
ch = []
for k in range(5):
    a = k * 2 * math.pi / 5 + 0.3
    ch.append(R.rod('chleg', (CHX, CHY, 0.14), (CHX + 0.3 * math.cos(a), CHY + 0.3 * math.sin(a), 0.07), 0.016, metal_dk, 8))
    ch.append(C('caster', 0.027, 0.03, (CHX + 0.31 * math.cos(a), CHY + 0.31 * math.sin(a), 0.03), black_p, v=10))
ch.append(C('gas', 0.03, 0.32, (CHX, CHY, 0.3), M('#4a4c50', 0.35, 0.8), v=12))
ch.append(B('seat', (0.5, 0.48, 0.08), (CHX, CHY, 0.5), fab_chair, b=0.03, s=3))
ch.append(B('back', (0.46, 0.08, 0.5), (CHX, CHY + 0.25, 0.84), fab_chair, rot=(0.1, 0, 0), b=0.035, s=3))
for sx in (-0.27, 0.27):
    ch.append(B('arm', (0.05, 0.3, 0.03), (CHX + sx, CHY, 0.7), black_p, b=0.008))
    ch.append(B('armpost', (0.03, 0.03, 0.18), (CHX + sx, CHY + 0.05, 0.6), black_p, b=0.004))
#ch.append(B('jacketch', (0.48, 0.05, 0.4), (CHX, CHY + 0.3, 0.86), fab_navy, rot=(0.1, 0, 0), b=0.025, s=2))
R.turn(ch, math.radians(-150), (CHX, CHY, 0))

# ------------------------------------------------------------------------------------------------ lights
w = S.world.node_tree.nodes['Background']
w.inputs[0].default_value = R.lin('#f3e2c8'); w.inputs[1].default_value = float(os.environ.get('BULLETS_FILL', '0.3'))
K = float(os.environ.get('BULLETS_KEY', '0.5'))
R.light('AREA', 'key', (0.0, 0.0, WH - 0.05), '#fff0dc', 130 * K, aim=(0, 0, -1), shape='RECTANGLE', size=3.4, size_y=2.8)
R.light('AREA', 'window', (wx, Y1 + 0.3, wz), '#fff3e2', 220 * K, aim=(0, -1, -0.3), shape='RECTANGLE', size=ww, size_y=wh)
R.light('SPOT', 'lamp', (LAMPX + 0.4, LAMPY - 0.28, DZ + 0.4), '#ffd9a0', 90 * K, aim=(0.15, -0.45, -1), spot_size=math.radians(100), spot_blend=0.8, shadow_soft_size=0.05)
R.light('AREA', 'fill', (1.8, -1.6, 2.6), '#ffe6c8', 40 * K, aim=(-0.4, 0.5, -1), shape='SQUARE', size=2.6)

R.bake_room('bullets', focus=(-0.2, 0.9, 1.0), exposure=float(os.environ.get('BULLETS_EXPO', '0.9')), bounces=int(os.environ.get('BULLETS_BOUNCES', '6')), sat=1.05, look='AgX - Base Contrast', edge_tint='#e0b89a', edge=0.6)
