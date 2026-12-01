"""interior_matcher.py - the honors coaching matcher's study lounge, on the baked-lightmap pipeline (room_bake.py).

Run (from the repo root):
    bash tools/blender-scripts/room_run.sh interior_matcher.py draft     # 512 px layout check
    bash tools/blender-scripts/room_run.sh interior_matcher.py           # final 2048 px

Writes world/rooms/matcher/room.glb + baked.webp, and the orbit preview .claude/shots/rooms/matcher-blender.png.
Room: 5.0 x 4.5 m, floor top at Z 0, walls on the back (+Y) and left (-X). Accent: the door's mint #9fe0b7.
Nodes: Thing_laptop, Thing_board, Thing_phone, Exit, Focus, Static, Screen_<key> (real pictures).
Pictures used: matcher (laptop), site-matcher (phone), site-honors and site-leadership (pinned prints), plaza (framed).
"""
import bpy, math, os, sys, random
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R                                                          # noqa: E402

PI = math.pi
MINT = '#9fe0b7'
rnd = random.Random(7)


# ------------------------------------------------------------------------------------------------ small helpers
def M(*a, **k):
    return R.mat(*a, **k)


def P(c, loc, yaw=0.0):
    """Local point c (x right, y back, z up) of a thing at loc turned by yaw -> world."""
    s, co = math.sin(yaw), math.cos(yaw)
    return (loc[0] + c[0] * co - c[1] * s, loc[1] + c[0] * s + c[1] * co, loc[2] + c[2])


def lbox(name, size, c, m, loc, yaw=0.0, rx=0.0, bevel=0.008, segs=2):
    return R.box(name, size, P(c, loc, yaw), m, rot=(rx, 0, yaw), bevel=bevel, segs=segs)


def tilted_screen(key, w, h, center, yaw, tilt, glow, name=None):
    """A picture quad facing local -Y, leaning back by tilt, turned by yaw about Z. Its rotation is applied."""
    path = None
    for ext in ('.webp', '.png', '.jpg'):
        p = os.path.join(R.SCREENS, key + ext)
        if os.path.exists(p):
            path = p
            break
    m = M('#ffffff', rough=0.25, emit=glow, image=path) if path else M('#1b2330', rough=0.3, emit=glow * 0.4, emit_color='#5a7aa8')
    o = R.plane(name or 'Screen_' + key, w, h, center, (PI / 2 - tilt, 0, yaw), m)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o['screen'] = key
    return o


def flat_pic(key, w, h, loc, roll, facing, glow):
    """A picture hung on a wall (facing '-Y' back wall, '+X' left wall), rolled in its plane by roll."""
    path = os.path.join(R.SCREENS, key + '.webp')
    m = M('#ffffff', rough=0.5, emit=glow, image=path if os.path.exists(path) else None)
    rot = {'-Y': (PI / 2, roll, 0), '+X': (PI / 2, 0, PI / 2 + roll)}[facing]
    o = R.plane('Screen_' + key, w, h, loc, rot, m)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    o['screen'] = key
    return o


class Mark:
    """Everything made between Mark() and .objs()/.group(key) belongs to one thing."""
    def __init__(s):
        s.before = set(bpy.data.objects)

    def objs(s):
        return [o for o in bpy.data.objects if o not in s.before and o.type == 'MESH' and not o.get('screen')]

    def group(s, name):
        return R.group(s.objs(), name)


# ------------------------------------------------------------------------------------------------ materials
R.reset()
FLOOR = M('#5e4430', 0.45, kind='wood', scale=1.2)
SLAB = M('#d8cdb8', 0.8, kind='plaster')
WALL = M('#2d5b52', 0.9, kind='plaster', scale=1.5)
WALL_IN = M('#264f4e', 0.9, kind='plaster', scale=1.5)
WALLCUT = M('#d9d0bd', 0.9, kind='plaster')
TRIM = M('#e6dcc6', 0.6)
WOOD = M('#a06b3f', 0.5, kind='wood', scale=1.4)
WOOD_D = M('#5b3a25', 0.5, kind='wood', scale=1.4)
WOOD_L = M('#c79a63', 0.5, kind='wood', scale=1.4)
BLACK = M('#18181b', 0.5, kind='plastic')
STEEL = M('#a4a8ac', 0.35, 0.9, kind='metal')
BRASS = M('#c9a24f', 0.3, 0.9)
WHITE = M('#e9e6df', 0.5, kind='plastic')
CERAMIC = M('#e6e0d2', 0.2)
CORK = M('#b8864f', 0.9, kind='fabric', scale=0.35)
LEAF = M('#2f7a46', 0.55, kind='plastic')
LEAF2 = M('#4d9a55', 0.55, kind='plastic')
POT = M('#b45f3d', 0.7, kind='concrete', scale=2)
POT_W = M('#e4ddcf', 0.6, kind='concrete', scale=2)
SOIL = M('#2b1c14', 0.95)
CHAIR_A = M('#9a5a32', 0.9, kind='fabric')
CHAIR_B = M('#1f6a66', 0.9, kind='fabric')
CUSH_MINT = M(MINT, 0.9, kind='fabric')
CUSH_CREAM = M('#e3d5b5', 0.9, kind='fabric')
THROW = M('#d4a24a', 0.95, kind='fabric')
CURTAIN = M('#b8975f', 0.95, kind='fabric')
RUG_O = M('#1a3a3a', 1.0, kind='carpet')
RUG_I = M('#245448', 1.0, kind='carpet')
RUG_S = M(MINT, 1.0, kind='carpet')
PAPER = M('#efe9d8', 0.8, kind='paper')
COFFEE = M('#2a1a10', 0.3)
BOOKS = [M(c, 0.8, kind='paper') for c in
         ('#b84a3c', '#2e5a7a', '#d9b04c', '#3f7a58', '#e4dccb', '#6d4a8a', '#c97a3c', '#223a50', '#9fe0b7', '#8a2f3c')]
CARD_COL = ['#9fe0b7', '#ee8f7a', '#f0d56f', '#8fc1e8', '#c2a8ea']


# ------------------------------------------------------------------------------------------------ pieces
def mug(name, loc, color, yaw=0.0):
    m = M(color, 0.25)
    R.cyl(name, 0.04, 0.09, (loc[0], loc[1], loc[2] + 0.045), m, verts=20, bevel=0.003)
    R.cyl(name + '_c', 0.034, 0.006, (loc[0], loc[1], loc[2] + 0.088), COFFEE, verts=20, bevel=0.0005)
    R.tube(name + '_h', [P((0.038, 0, 0.07), loc, yaw), P((0.07, 0, 0.065), loc, yaw), P((0.07, 0, 0.03), loc, yaw),
                         P((0.038, 0, 0.022), loc, yaw)], 0.006, m)


def plant(name, loc, n, length, spread, m, seed, pot=None, pot_r=0.12, pot_h=0.2):
    r = random.Random(seed)
    R.cyl(name + '_pot', pot_r, pot_h, (loc[0], loc[1], loc[2] + pot_h / 2), pot or POT, verts=20, bevel=0.006, r2=pot_r * 0.78)
    R.cyl(name + '_soil', pot_r * 0.82, 0.01, (loc[0], loc[1], loc[2] + pot_h - 0.004), SOIL, verts=16, bevel=0.001)
    top = Vector((loc[0], loc[1], loc[2] + pot_h))
    for i in range(n):
        ang = r.uniform(0, 2 * PI); tilt = r.uniform(0.25, spread)
        L = length * r.uniform(0.6, 1.0)
        d = Vector((math.sin(tilt) * math.cos(ang), math.sin(tilt) * math.sin(ang), math.cos(tilt)))
        c = top + d * (L / 2)
        R.ball('%s_l%d' % (name, i), 1.0, c, LEAF if i % 3 else LEAF2, scale=(L * 0.2, L * 0.035, L / 2),
               rot=d.to_track_quat('Z', 'Y').to_euler(), segs=10, rings=6)


def armchair(name, loc, yaw, fabric, cushion):
    lbox(name + '_base', (0.84, 0.86, 0.22), (0, 0, 0.27), fabric, loc, yaw, bevel=0.05, segs=3)
    for sx in (-1, 1):
        for sy in (-1, 1):
            R.cyl('%s_leg%d%d' % (name, sx, sy), 0.032, 0.17, P((sx * 0.34, sy * 0.35, 0.085), loc, yaw), WOOD_D, verts=10, bevel=0.002, r2=0.02)
    lbox(name + '_seat', (0.62, 0.64, 0.14), (0, -0.07, 0.43), fabric, loc, yaw, bevel=0.05, segs=3)
    lbox(name + '_back', (0.84, 0.2, 0.64), (0, 0.34, 0.69), fabric, loc, yaw, rx=-0.16, bevel=0.06, segs=3)
    lbox(name + '_bcush', (0.58, 0.15, 0.4), (0, 0.2, 0.7), cushion, loc, yaw, rx=-0.2, bevel=0.06, segs=3)
    for sx in (-1, 1):
        lbox('%s_arm%d' % (name, sx), (0.15, 0.8, 0.3), (sx * 0.385, -0.02, 0.5), fabric, loc, yaw, bevel=0.06, segs=4)
        R.cyl('%s_roll%d' % (name, sx), 0.07, 0.8, P((sx * 0.385, -0.02, 0.665), loc, yaw), fabric, rot=(PI / 2, 0, yaw), verts=16, bevel=0.01)
        lbox('%s_pipe%d' % (name, sx), (0.012, 0.78, 0.012), (sx * 0.31, -0.02, 0.42), cushion, loc, yaw, bevel=0.003, segs=1)
    lbox(name + '_scush', (0.6, 0.6, 0.1), (0, -0.07, 0.54), cushion, loc, yaw, bevel=0.045, segs=4)
    lbox(name + '_seam', (0.6, 0.012, 0.012), (0, -0.37, 0.5), WOOD_D, loc, yaw, bevel=0.003, segs=1)
    lbox(name + '_front', (0.7, 0.03, 0.2), (0, -0.4, 0.3), fabric, loc, yaw, bevel=0.012, segs=3)


def book_row(prefix, x_center, y0, y1, z, depth=0.2, maxh=0.3, seed=1, fill=0.9):
    r = random.Random(seed)
    y = y0
    i = 0
    while y < y1 - 0.05:
        w = r.uniform(0.022, 0.05); h = r.uniform(0.18, maxh)
        if r.random() > fill:
            y += r.uniform(0.04, 0.12); continue
        lean = 0.0 if r.random() < 0.85 else r.uniform(-0.25, -0.1)
        if lean and y + h * 0.3 > y1:
            lean = 0
        R.box('%s%d' % (prefix, i), (depth, w, h), (x_center, y + w / 2 + (-lean * h * 0.5 if lean else 0), z + h / 2 * (1 if not lean else 0.98)),
              r.choice(BOOKS), rot=(lean, 0, 0), bevel=0.003, segs=1)
        y += w + (0.01 if lean else 0.002)
        i += 1


# ------------------------------------------------------------------------------------------------ build
X0, X1, Y0, Y1 = -2.5, 2.5, -2.25, 2.25
WH = 2.8

# floor slab with a visible cut edge, wood on top
R.box('slab', (5.2, 4.7, 0.09), (-0.1, 0.1, -0.075), SLAB, bevel=0.006)
R.box('floor', (5.2, 4.7, 0.03), (-0.1, 0.1, -0.015), FLOOR, bevel=0.004)

# back wall (+Y) with the window opening x 0.75..1.85, z 0.85..2.1
WX0, WX1, WZ0, WZ1 = 0.75, 1.85, 0.85, 2.1
BY = 2.35
R.box('bw_l', (WX0 + 2.7, 0.2, WH), ((-2.7 + WX0) / 2, BY, WH / 2), WALL, bevel=0.012)
R.box('bw_r', (2.5 - WX1, 0.2, WH), ((WX1 + 2.5) / 2, BY, WH / 2), WALL, bevel=0.012)
R.box('bw_b', (WX1 - WX0, 0.2, WZ0), ((WX0 + WX1) / 2, BY, WZ0 / 2), WALL, bevel=0.008)
R.box('bw_t', (WX1 - WX0, 0.2, WH - WZ1), ((WX0 + WX1) / 2, BY, (WZ1 + WH) / 2), WALL, bevel=0.008)
# left wall (-X) with the door opening y -1.3..-0.4, z 0..2.05
DY0, DY1, DZ = -1.3, -0.4, 2.05
LX = -2.6
R.box('lw_f', (0.2, DY0 - Y0 + 0.0, WH), (LX, (Y0 + DY0) / 2, WH / 2), WALL_IN, bevel=0.012)
R.box('lw_b', (0.2, Y1 - DY1, WH), (LX, (DY1 + Y1) / 2, WH / 2), WALL_IN, bevel=0.012)
R.box('lw_t', (0.2, DY1 - DY0, WH - DZ), (LX, (DY0 + DY1) / 2, (DZ + WH) / 2), WALL_IN, bevel=0.008)
# skirting
R.box('skirt_b', (5.0, 0.016, 0.1), (0, Y1 - 0.008, 0.05), TRIM, bevel=0.003)
R.box('skirt_l1', (0.016, 0.85 - 0.0, 0.1), (X0 + 0.008, Y0 + 0.425 - 0.0, 0.05), TRIM, bevel=0.003)
R.box('skirt_l2', (0.016, Y1 - DY1, 0.1), (X0 + 0.008, (DY1 + Y1) / 2, 0.05), TRIM, bevel=0.003)
# door frame (interior face) and the door
for nm, (sz, loc) in {'ar_a': ((0.03, 0.07, DZ + 0.06), (X0 + 0.015, DY0 - 0.035, (DZ + 0.06) / 2)),
                      'ar_b': ((0.03, 0.07, DZ + 0.06), (X0 + 0.015, DY1 + 0.035, (DZ + 0.06) / 2)),
                      'ar_c': ((0.03, DY1 - DY0 + 0.14, 0.07), (X0 + 0.015, (DY0 + DY1) / 2, DZ + 0.035))}.items():
    R.box(nm, sz, loc, TRIM, bevel=0.004)

mk = Mark()
DOOR = M(MINT, 0.5, kind='plastic')
R.box('door', (0.05, 0.87, DZ - 0.01), (-2.6, (DY0 + DY1) / 2, (DZ - 0.01) / 2 + 0.005), DOOR, bevel=0.006)
for k, zc in enumerate((0.55, 1.5)):
    R.box('door_p%d' % k, (0.012, 0.6, 0.7 if k == 0 else 0.62), (-2.572, (DY0 + DY1) / 2, zc), M('#86c9a0', 0.5, kind='plastic'), bevel=0.004)
R.cyl('knob', 0.025, 0.04, (-2.55, DY1 - 0.1, 1.02), BRASS, rot=(0, PI / 2, 0), verts=14, bevel=0.003)
R.cyl('knob_r', 0.01, 0.05, (-2.585, DY1 - 0.1, 1.02), BRASS, rot=(0, PI / 2, 0), verts=10, bevel=0.001)
mk.group('Exit')

# window: frame, sill, night backdrop with a few lit windows and the moon
BD = M('#1b2d58', 0.9, emit=0.9)
R.wall_plane('night', 1.7, 1.8, (1.3, 2.52, 1.5), '-Y', BD)
for i in range(16):
    x = rnd.uniform(0.55, 2.05); z = rnd.uniform(0.7, 1.45)
    R.box('lit%d' % i, (rnd.uniform(0.03, 0.06), 0.01, rnd.uniform(0.05, 0.09)), (x, 2.5, z), M('#ffc98a', 0.5, emit=3.5), bevel=0.001, segs=1)
R.ball('moon', 0.085, (1.55, 2.5, 1.95), M('#e8eeff', 0.5, emit=7.0))
R.box('wf_l', (0.05, 0.08, WZ1 - WZ0), (WX0 + 0.025, 2.33, (WZ0 + WZ1) / 2), TRIM, bevel=0.004)
R.box('wf_r', (0.05, 0.08, WZ1 - WZ0), (WX1 - 0.025, 2.33, (WZ0 + WZ1) / 2), TRIM, bevel=0.004)
R.box('wf_t', (WX1 - WX0, 0.08, 0.05), ((WX0 + WX1) / 2, 2.33, WZ1 - 0.025), TRIM, bevel=0.004)
R.box('wf_b', (WX1 - WX0, 0.08, 0.05), ((WX0 + WX1) / 2, 2.33, WZ0 + 0.025), TRIM, bevel=0.004)
R.box('wf_m', (0.035, 0.05, WZ1 - WZ0), ((WX0 + WX1) / 2, 2.33, (WZ0 + WZ1) / 2), TRIM, bevel=0.003)
R.box('wf_h', (WX1 - WX0, 0.05, 0.035), ((WX0 + WX1) / 2, 2.33, 1.5), TRIM, bevel=0.003)
R.box('sill', (1.3, 0.14, 0.04), (1.3, 2.2, WZ0 + 0.01), TRIM, bevel=0.005)
# curtains and rod
R.rod('crod', (0.3, 2.14, 2.3), (2.3, 2.14, 2.3), 0.012, BRASS)
for nm, x, w in (('cur_l', 0.6, 0.26), ('cur_r', 2.0, 0.3)):
    R.box(nm, (w, 0.07, 2.05), (x, 2.14, 1.3), CURTAIN, bevel=0.03, segs=3)
# window bench with cushions
R.box('bench', (1.35, 0.4, 0.4), (1.3, 2.05, 0.2), WOOD, bevel=0.01)
R.box('bench_c', (1.3, 0.38, 0.09), (1.3, 2.05, 0.445), CUSH_CREAM, bevel=0.035, segs=3)
R.box('bench_p1', (0.36, 0.1, 0.3), (0.95, 2.12, 0.66), CUSH_MINT, rot=(-0.25, 0, 0.12), bevel=0.04, segs=3)
R.box('bench_p2', (0.34, 0.1, 0.28), (1.7, 2.12, 0.64), M('#2f6e63', 0.9, kind='fabric'), rot=(-0.25, 0, -0.18), bevel=0.04, segs=3)

# rug
RC = (0.0, -0.05)
R.box('rug_o', (2.9, 2.1, 0.02), (RC[0], RC[1], 0.01), RUG_O, rot=(0, 0, 0.1), bevel=0.006)
R.box('rug_s', (2.62, 1.82, 0.012), (RC[0], RC[1], 0.017), RUG_S, rot=(0, 0, 0.1), bevel=0.004)
R.box('rug_i', (2.5, 1.7, 0.012), (RC[0], RC[1], 0.021), RUG_I, rot=(0, 0, 0.1), bevel=0.004)

# armchairs facing each other across the table (profile to the camera)
armchair('chairA', (-1.2, -0.85, 0), 2.45, CHAIR_A, CUSH_CREAM)
armchair('chairB', (1.0, 0.8, 0), -0.75, CHAIR_B, CUSH_MINT)
R.box('throw', (0.5, 0.5, 0.03), P((0.42, -0.05, 0.64), (-1.2, -0.85, 0), 2.45), THROW, rot=(0, 0.25, 2.45 + 0.2), bevel=0.012)
R.box('pillowB', (0.34, 0.1, 0.3), P((-0.15, -0.05, 0.62), (1.0, 0.8, 0), -0.75), M('#e8b44e', 0.9, kind='fabric'), rot=(0.1, 0, -0.75 + 0.3), bevel=0.04, segs=3)
# pouf
R.cyl('pouf', 0.24, 0.34, (-0.45, -1.5, 0.19), M('#b8873f', 0.95, kind='fabric'), verts=32, bevel=0.05, r2=0.21)
R.cyl('pouf_band', 0.243, 0.012, (-0.45, -1.5, 0.2), WOOD_D, verts=32, bevel=0.002)
R.ball('pouf_btn', 0.022, (-0.45, -1.5, 0.355), WOOD_D, scale=(1, 1, 0.5), segs=8, rings=5)
R.tube('pouf_strap', [(-0.45, -1.5, 0.36), (-0.45, -1.5, 0.375), (-0.38, -1.5, 0.395), (-0.33, -1.5, 0.365)], 0.008, WOOD_D)

# low table
TB = (0.05, -0.05)
TZ = 0.4
R.box('tab_top', (1.1, 0.66, 0.045), (TB[0], TB[1], TZ), WOOD_L, rot=(0, 0, 0.12), bevel=0.012)
for sx in (-1, 1):
    for sy in (-1, 1):
        R.box('tab_leg%d%d' % (sx, sy), (0.045, 0.045, TZ - 0.02), P((sx * 0.48, sy * 0.27, (TZ - 0.02) / 2), (TB[0], TB[1], 0), 0.12), WOOD_D, rot=(0, 0, 0.12), bevel=0.004)
R.box('tab_shelf', (0.98, 0.54, 0.025), (TB[0], TB[1], 0.13), WOOD, rot=(0, 0, 0.12), bevel=0.006)
TT = TZ + 0.0225                                    # table top surface
for i, c in enumerate(('#2e5a7a', '#b84a3c', '#d9b04c')):
    R.box('tab_book%d' % i, (0.2 - i * 0.02, 0.15, 0.03), P((0.0, 0.0, 0.14 + 0.015 + i * 0.03), (TB[0], TB[1], 0), 0.12), M(c, 0.8, kind='paper'), rot=(0, 0, 0.12 + i * 0.3), bevel=0.003, segs=1)

# --- laptop (Thing_laptop): on the table, back-left, screen toward the camera corner
LP = P((-0.25, 0.12, TT), (TB[0], TB[1], 0), 0.12)
LP = (LP[0], LP[1], TT)
LY = PI / 4 + 0.06
mk = Mark()
lw, ld, lh = 0.43, 0.3, 0.27
lbox('lap_base', (lw, ld, 0.016), (0, 0, 0.008), M('#8d9096', 0.35, 0.8, kind='metal'), LP, LY, bevel=0.005)
lbox('lap_keys', (lw - 0.04, 0.15, 0.005), (0, -0.03, 0.0175), BLACK, LP, LY, bevel=0.002, segs=1)
lbox('lap_pad', (0.12, 0.07, 0.003), (0, -0.11, 0.0165), M('#76797e', 0.3, 0.6), LP, LY, bevel=0.001, segs=1)
t = 0.27
hx, hy, hz = 0, ld / 2 - 0.005, 0.02
cen = (hx, hy + math.sin(t) * lh / 2, hz + math.cos(t) * lh / 2)
lbox('lap_shell', (lw, 0.01, lh), cen, M('#8d9096', 0.35, 0.8, kind='metal'), LP, LY, rx=-t, bevel=0.004)
nrm = (0, -math.cos(t), math.sin(t))
scr_c = P((cen[0] + nrm[0] * 0.0065, cen[1] + nrm[1] * 0.0065, cen[2] + nrm[2] * 0.0065), LP, LY)
tilted_screen('matcher', lw - 0.025, (lw - 0.025) / 1.58, scr_c, LY, t, 6.0)
# notebook and mug belong to the laptop's spot
R.box('notebook', (0.2, 0.28, 0.02), P((0.42, -0.02, 0.01), LP, LY), M('#d9604a', 0.7, kind='paper'), rot=(0, 0, LY + 0.5), bevel=0.004)
R.box('notebook_p', (0.19, 0.265, 0.008), P((0.42, -0.02, 0.023), LP, LY), PAPER, rot=(0, 0, LY + 0.5), bevel=0.001, segs=1)
mug('lap_mug', P((-0.38, -0.1, 0), LP, LY), '#f0d56f', 0.5)
mk.group('Thing_laptop')
# more on the table: a second mug, coaster, small plant, pen
mug('tab_mug', P((0.38, -0.2, TT), (TB[0], TB[1], 0), 0.12), '#e98c78', 2.2)
R.cyl('coaster', 0.055, 0.006, P((0.38, -0.2, TT + 0.003), (TB[0], TB[1], 0), 0.12), WOOD_D, verts=20, bevel=0.001)
plant('tab_plant', P((-0.42, -0.18, TT), (TB[0], TB[1], 0), 0.12), 7, 0.2, 0.9, LEAF, 11, pot=POT_W, pot_r=0.05, pot_h=0.08)
R.rod('pen', P((0.1, -0.22, TT + 0.006), (TB[0], TB[1], 0), 0.12), P((0.19, -0.19, TT + 0.006), (TB[0], TB[1], 0), 0.12), 0.005, M('#2e5a7a', 0.4))

# --- credenza under the board, back wall
CZ = 0.7
R.box('cred', (1.62, 0.4, 0.6), (-0.65, 2.03, 0.4), WOOD, bevel=0.012)
R.box('cred_top', (1.68, 0.44, 0.03), (-0.65, 2.02, CZ + 0.015), WOOD_L, bevel=0.01)
for sx in (-1, 1):
    R.box('cred_pan%d' % sx, (0.77, 0.014, 0.5), (-0.65 + sx * 0.4, 1.826, 0.4), M('#6f8f85', 0.6, kind='wood', scale=1.4), bevel=0.006)
    R.cyl('cred_h%d' % sx, 0.014, 0.025, (-0.65 + sx * 0.09, 1.81, 0.4), BRASS, rot=(PI / 2, 0, 0), verts=10, bevel=0.002)
for sx in (-1, 1):
    for sy in (0, 1):
        R.cyl('cred_leg%d%d' % (sx, sy), 0.028, 0.1, (-0.65 + sx * 0.72, 1.9 + sy * 0.2, 0.05), WOOD_D, verts=10, bevel=0.002, r2=0.018)
R.box('cred_led', (1.5, 0.012, 0.012), (-0.65, 1.83, 0.098), M(MINT, 0.5, emit=14), bevel=0.002, segs=1)
plant('cred_plant', (-1.28, 2.0, CZ + 0.03), 12, 0.42, 0.9, LEAF, 5, pot=POT, pot_r=0.1, pot_h=0.16)
mug('cred_mug1', (-0.25, 1.98, CZ + 0.03), '#e6e0d2', 3.0)
mug('cred_mug2', (-0.12, 2.07, CZ + 0.03), '#2f6e63', 0.4)
for i, c in enumerate(('#b84a3c', '#2e5a7a', '#d9b04c', '#e4dccb')):
    R.box('cred_bk%d' % i, (0.22 - i * 0.015, 0.16, 0.035), (-0.78, 2.03, CZ + 0.0475 + i * 0.035), M(c, 0.8, kind='paper'), rot=(0, 0, 0.12 * (i - 1.5)), bevel=0.003, segs=1)
R.ball('cred_globe', 0.06, (-0.78, 2.03, CZ + 0.03 + 0.14 + 0.06), M('#3f7aa0', 0.4))
R.cyl('cred_globe_s', 0.025, 0.02, (-0.78, 2.03, CZ + 0.03 + 0.152), BRASS, verts=10, bevel=0.002)

# --- board (Thing_board): cork, paired coloured cards joined by string, two printouts
mk = Mark()
BX, BZ = -0.65, 1.55
R.box('board_fr', (1.72, 0.05, 1.16), (BX, 2.225, BZ), WOOD_D, bevel=0.008)
R.box('board_cork', (1.62, 0.02, 1.06), (BX, 2.205, BZ), CORK, bevel=0.003, segs=1)
FY = 2.194
cols = list(range(5))
perm = [2, 0, 4, 1, 3]
rows = (1.62, 1.22)
cardpos = []
for i in range(5):
    xa = BX - 0.62 + i * 0.31 + rnd.uniform(-0.02, 0.02)
    xb = BX - 0.62 + perm[i] * 0.31 + rnd.uniform(-0.02, 0.02)
    za = rows[0] + rnd.uniform(-0.03, 0.03); zb = rows[1] + rnd.uniform(-0.03, 0.03)
    col = M(CARD_COL[i], 0.8, kind='paper')
    R.box('cardA%d' % i, (0.2, 0.006, 0.14), (xa, FY, za), col, rot=(0, rnd.uniform(-0.07, 0.07), 0), bevel=0.001, segs=1)
    R.box('cardB%d' % i, (0.2, 0.006, 0.14), (xb, FY, zb), col, rot=(0, rnd.uniform(-0.07, 0.07), 0), bevel=0.001, segs=1)
    R.box('lineA%d' % i, (0.13, 0.002, 0.012), (xa, FY - 0.004, za + 0.03), M('#ffffff', 0.9, kind='paper') if False else PAPER, bevel=0.0005, segs=1)
    R.box('lineB%d' % i, (0.13, 0.002, 0.012), (xb, FY - 0.004, zb + 0.03), PAPER, bevel=0.0005, segs=1)
    R.ball('pinA%d' % i, 0.012, (xa, FY - 0.012, za - 0.045), M('#d9503f', 0.3), scale=(1, 0.6, 1), segs=8, rings=5)
    R.ball('pinB%d' % i, 0.012, (xb, FY - 0.012, zb + 0.045), M('#d9503f', 0.3), scale=(1, 0.6, 1), segs=8, rings=5)
    cardpos.append(((xa, za - 0.045), (xb, zb + 0.045), col))
    sag = 0.0
    R.tube('string%d' % i, [(xa, FY - 0.016, za - 0.045), ((xa + xb) / 2, FY - 0.02, (za + zb) / 2 - 0.01), (xb, FY - 0.016, zb + 0.045)], 0.0016, M('#d9503f', 0.8))
flat_pic('site-honors', 0.32, 0.2, (BX - 0.42, FY - 0.003, 1.9), 0.04, '-Y', 0.3)
flat_pic('site-leadership', 0.32, 0.2, (BX + 0.18, FY - 0.003, 1.91), -0.035, '-Y', 0.3)
R.ball('pinP1', 0.012, (BX - 0.42, FY - 0.012, 1.99), M('#f0d56f', 0.3), scale=(1, 0.6, 1), segs=8, rings=5)
R.ball('pinP2', 0.012, (BX + 0.18, FY - 0.012, 2.0), M('#8fc1e8', 0.3), scale=(1, 0.6, 1), segs=8, rings=5)
# a pair of blank sticky notes at the right
R.box('sticky1', (0.08, 0.004, 0.08), (BX + 0.62, FY - 0.001, 1.9), M('#f0d56f', 0.8, kind='paper'), rot=(0, 0.1, 0), bevel=0.001, segs=1)
R.box('sticky2', (0.08, 0.004, 0.08), (BX + 0.64, FY - 0.001, 1.78), M('#ee8f7a', 0.8, kind='paper'), rot=(0, -0.08, 0), bevel=0.001, segs=1)
mk.group('Thing_board')

# string lights above the board
pts = [(-1.45 + i * 0.3, 2.2, 2.42 - 0.07 * math.sin(PI * (i % 2 == 0) * 0) - 0.06 * ((i % 2))) for i in range(10)]
R.tube('strlight', pts, 0.003, BLACK)
for i, p in enumerate(pts):
    R.ball('bulb%d' % i, 0.016, (p[0], p[1], p[2] - 0.02), M('#ffc37a', 0.3, emit=16), segs=8, rings=5)

# --- bookshelf (left wall)
SY0, SY1 = 0.5, 1.75
SXC = -2.5 + 0.16
for sy in (SY0 + 0.015, SY1 - 0.015):
    R.box('sh_side', (0.32, 0.03, 2.0), (SXC, sy, 1.0), WOOD, bevel=0.005)
R.box('sh_back', (0.012, SY1 - SY0, 2.0), (-2.494, (SY0 + SY1) / 2, 1.0), WOOD_D, bevel=0.002, segs=1)
levels = [0.07, 0.47, 0.87, 1.27, 1.67, 2.0]
for k, z in enumerate(levels):
    R.box('sh_board%d' % k, (0.32, SY1 - SY0, 0.03), (SXC, (SY0 + SY1) / 2, z), WOOD, bevel=0.004)
for k, z in enumerate(levels[:4]):
    book_row('bk%d_' % k, -2.36, SY0 + 0.04, SY1 - 0.04, z + 0.015, depth=0.2, maxh=0.34, seed=20 + k, fill=0.93 if k != 2 else 0.6)
# shelf with objects: baskets, frame, plant
R.box('bask1', (0.24, 0.3, 0.2), (-2.36, 1.55, levels[2] + 0.115), M('#c79a63', 0.9, kind='fabric', scale=2), bevel=0.02, segs=2)
R.box('bask2', (0.24, 0.3, 0.2), (-2.36, 1.2, levels[2] + 0.115), M('#8d6b45', 0.9, kind='fabric', scale=2), bevel=0.02, segs=2)
R.box('shframe', (0.02, 0.22, 0.28), (-2.4, 0.85, levels[2] + 0.17), WOOD_D, rot=(0, -0.15, 0), bevel=0.003)
R.cyl('shvase', 0.04, 0.14, (-2.36, 0.65, levels[3] + 0.085), CERAMIC, verts=14, bevel=0.004)
plant('sh_plant', (-2.35, 1.4, levels[4] + 0.015), 8, 0.32, 1.0, LEAF2, 3, pot=POT_W, pot_r=0.07, pot_h=0.11)
plant('sh_plant2', (-2.35, 0.7, levels[5] + 0.015), 14, 0.45, 1.2, LEAF, 9, pot=POT, pot_r=0.09, pot_h=0.14)
for i in range(3):
    R.box('shtop_bk%d' % i, (0.18, 0.18 - i * 0.02, 0.05), (-2.35, 1.5, levels[5] + 0.015 + 0.025 + i * 0.05), M(('#2e5a7a', '#d9b04c', '#b84a3c')[i], 0.8, kind='paper'), rot=(0, 0, 0.3 * i), bevel=0.003, segs=1)
R.box('sh_led', (0.012, SY1 - SY0 - 0.06, 0.012), (-2.34, (SY0 + SY1) / 2, 2.0 - 0.02), M(MINT, 0.5, emit=14), bevel=0.002, segs=1)

# left wall picture (real render of the world)
R.box('fr_plaza', (0.03, 0.68, 0.48), (-2.485, -0.0 + 0.05, 1.55), WOOD_D, bevel=0.006)
flat_pic('plaza', 0.62, 0.42, (-2.468, 0.05, 1.55), 0.0, '+X', 0.25)

# left wall by the door: a picture, a shelf with things, hooks and a bag
R.box('fr_island', (0.03, 0.46, 0.34), (-2.485, -1.78, 1.62), WOOD_D, bevel=0.006)
flat_pic('island', 0.4, 0.28, (-2.468, -1.78, 1.62), 0.03, '+X', 0.25)
R.box('wshelf', (0.2, 0.62, 0.03), (-2.4, -1.78, 1.2), WOOD_L, bevel=0.005)
for i, c in enumerate(('#2e5a7a', '#b84a3c', '#d9b04c')):
    R.box('wsh_bk%d' % i, (0.16, 0.04, 0.2 - i * 0.015), (-2.4, -1.97 + i * 0.045, 1.215 + (0.2 - i * 0.015) / 2), M(c, 0.8, kind='paper'), bevel=0.003, segs=1)
mug('wsh_mug', (-2.4, -1.62, 1.215), '#9fe0b7', 0.2)
plant('wsh_plant', (-2.4, -1.74, 1.215), 6, 0.2, 0.9, LEAF2, 21, pot=POT_W, pot_r=0.045, pot_h=0.07)
R.box('hookbar', (0.03, 0.5, 0.06), (-2.485, -1.78, 1.85), WOOD_D, bevel=0.005)
for i in range(3):
    R.cyl('hook%d' % i, 0.01, 0.06, (-2.45, -1.95 + i * 0.17, 1.85), BRASS, rot=(0, PI / 2, 0), verts=8, bevel=0.001)

# floor clutter: cushions, magazines, shoes of the rug
R.box('fl_cush1', (0.4, 0.4, 0.12), (-0.9, 0.5, 0.07), CUSH_MINT, rot=(0, 0, 0.5), bevel=0.05, segs=3)
for ang in (0, PI / 2):
    R.box('fl_cush1_p%d' % int(ang), (0.4 if ang == 0 else 0.012, 0.012 if ang == 0 else 0.4, 0.012), (-0.9, 0.5, 0.13), WOOD_D, rot=(0, 0, 0.5), bevel=0.002, segs=1)
R.box('fl_cush2', (0.38, 0.38, 0.11), (-0.85, 0.62, 0.185), M('#e8b44e', 0.9, kind='fabric'), rot=(0, 0, 0.2), bevel=0.05, segs=3)
for i, c in enumerate(('#d9604a', '#e4dccb', '#2e5a7a')):
    R.box('mag%d' % i, (0.22, 0.3, 0.008), (0.75, -0.95 + i * 0.01, 0.026 + i * 0.009), M(c, 0.7, kind='paper'), rot=(0, 0, 0.4 + i * 0.35), bevel=0.001, segs=1)
R.tube('floor_cable', [(1.35, 1.95, 0.01), (1.5, 1.2, 0.01), (1.62, 0.65, 0.01), (1.78, 0.45, 0.03)], 0.005, BLACK)

# floor lamp, back-left corner (nearer the bookshelf is the shelf; lamp stands beside the credenza end)
LAMPX, LAMPY = -1.95, 1.95
R.cyl('lamp_base', 0.14, 0.03, (LAMPX, LAMPY, 0.015), BLACK, verts=24, bevel=0.005)
R.rod('lamp_pole', (LAMPX, LAMPY, 0.03), (LAMPX, LAMPY, 1.5), 0.012, BRASS)
SHADE = M('#ffd7a0', 0.9, emit=3.2)
R.cyl('lamp_shade', 0.2, 0.28, (LAMPX, LAMPY, 1.64), SHADE, verts=28, bevel=0.002, r2=0.14)
R.ball('lamp_bulb', 0.035, (LAMPX, LAMPY, 1.53), M('#fff0d0', 0.3, emit=20))

# floor plant, back-right corner, and a basket by the door
plant('big_plant', (2.15, 1.85, 0.0), 22, 0.85, 1.1, LEAF, 17, pot=POT, pot_r=0.17, pot_h=0.3)
R.cyl('basket', 0.24, 0.3, (-2.05, -1.85, 0.15), M('#b8935a', 0.95, kind='fabric', scale=2), verts=24, bevel=0.02, r2=0.28)
R.cyl('basket_rim', 0.28, 0.02, (-2.05, -1.85, 0.3), M('#8d6b45', 0.95, kind='fabric'), verts=28, bevel=0.005)
for sx in (-1, 1):
    R.tube('basket_h%d' % sx, [(-2.05 + sx * 0.28, -1.85, 0.27), (-2.05 + sx * 0.33, -1.85, 0.3), (-2.05 + sx * 0.28, -1.85, 0.2)], 0.012, M('#8d6b45', 0.95))
R.box('bk_blanket', (0.34, 0.3, 0.12), (-2.05, -1.85, 0.34), M('#2f6e63', 0.95, kind='fabric'), rot=(0.1, 0.1, 0.5), bevel=0.05, segs=3)

# --- side table with the phone dock (Thing_phone)
ST = (1.95, 0.5)
R.cyl('side_top', 0.36, 0.035, (ST[0], ST[1], 0.52), WOOD_L, verts=32, bevel=0.01)
R.cyl('side_leg', 0.03, 0.5, (ST[0], ST[1], 0.25), WOOD_D, verts=12, bevel=0.003)
R.cyl('side_base', 0.2, 0.03, (ST[0], ST[1], 0.015), WOOD_D, verts=24, bevel=0.006)
ZT = 0.5375
PY = PI / 4 + 0.15
mk = Mark()
DK = (ST[0] - 0.02, ST[1] + 0.04, ZT)
lbox('dock_tray', (0.43, 0.27, 0.02), (0, 0, 0.01), M('#2b2f33', 0.5, kind='plastic'), DK, PY, bevel=0.008, segs=2)
lbox('dock_rest', (0.32, 0.08, 0.05), (0, 0.06, 0.05), M('#2b2f33', 0.5, kind='plastic'), DK, PY, rx=-0.1, bevel=0.01)
lbox('dock_lip', (0.32, 0.02, 0.035), (0, -0.1, 0.04), M('#2b2f33', 0.5, kind='plastic'), DK, PY, bevel=0.004)
pt = 0.38
pc = (0, 0.06, 0.02 + math.cos(pt) * 0.095 + 0.016)
lbox('phone_body', (0.29, 0.016, 0.182), pc, M('#101114', 0.3, 0.5), DK, PY, rx=-pt, bevel=0.006)
pn = (0, -math.cos(pt), math.sin(pt))
sc = P((pc[0] + pn[0] * 0.009, pc[1] + pn[1] * 0.009, pc[2] + pn[2] * 0.009), DK, PY)
tilted_screen('site-matcher', 0.27, 0.169, sc, PY, pt, 4.0)
R.cyl('phone_cam', 0.006, 0.004, P((0.0, 0.07, 0.02 + math.cos(pt) * 0.095 + 0.016), DK, PY), BLACK, verts=8, bevel=0.0005)
mug('side_mug', (ST[0] + 0.2, ST[1] - 0.18, 0.54), '#f0e8d4', 1.0)
R.cyl('side_saucer', 0.065, 0.008, (ST[0] + 0.2, ST[1] - 0.18, 0.54), CERAMIC, verts=20, bevel=0.002)
R.tube('phone_cable', [(DK[0] - 0.12, DK[1] + 0.06, ZT), (ST[0] - 0.2, ST[1] + 0.2, 0.545), (ST[0] - 0.28, ST[1] + 0.34, 0.5), (ST[0] - 0.3, ST[1] + 0.5, 0.2), (ST[0] - 0.2, 2.2, 0.03)], 0.004, BLACK)
mk.group('Thing_phone')

# ceiling to keep the light in (not exported)
R.box('__ceil', (5.4, 4.9, 0.05), (-0.1, 0.1, WH + 0.03), M('#33333a', 0.9), bevel=0.0)

# ------------------------------------------------------------------------------------------------ light
# window: cool moonlight from the opening
R.light('AREA', 'win', (1.3, 2.43, 1.47), '#7f9fff', 650, aim=(0, -1, -0.12), shape='RECTANGLE', size=1.05, size_y=1.2)
# floor lamp: warm, under the shade
R.light('POINT', 'lamp', (LAMPX, LAMPY - 0.05, 1.42), '#ffa850', 520, shadow_soft_size=0.08)
R.light('AREA', 'lamp_up', (LAMPX, LAMPY - 0.1, 1.82), '#ffbb70', 25, aim=(0, 0, 1), shape='DISK', size=0.3)
# string lights and mint strips
R.light('POINT', 'str1', (-1.1, 2.1, 2.3), '#ffc37a', 25, shadow_soft_size=0.1)
R.light('POINT', 'str2', (-0.3, 2.1, 2.3), '#ffc37a', 25, shadow_soft_size=0.1)
R.light('AREA', 'mint1', (-0.65, 1.7, 0.12), MINT, 40, aim=(0, -0.3, -1), shape='RECTANGLE', size=1.4, size_y=0.2)
R.light('AREA', 'mintwall', (-0.65, 1.95, 0.5), MINT, 45, aim=(0, 0.3, 1), shape='RECTANGLE', size=1.5, size_y=0.12)
R.light('AREA', 'mint2', (-2.3, 1.12, 1.95), MINT, 12, aim=(0.2, 0, -1), shape='RECTANGLE', size=0.2, size_y=1.1)
# a soft fill so the camera-side corner is not black
R.light('POINT', 'fill', (1.4, -1.6, 1.8), '#a8b8ff', 22, shadow_soft_size=0.3)

R.bake_room('matcher', focus=(0.0, 0.3, 1.0), exposure=float(os.environ.get('ROOM_EXPO', '0.85')), sat=1.08, look='AgX - Base Contrast', edge_tint='#5a8a9a', edge=0.7)
