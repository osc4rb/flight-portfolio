"""interior_cs37.py - the CS-37 squadron office (room id 'cs37'), baked with room_bake.py.

Run (from the worktree root):
    bash tools/blender-scripts/room_run.sh interior_cs37.py draft     # layout check
    bash tools/blender-scripts/room_run.sh interior_cs37.py           # final

One story: the cadet squadron office. The wall display shows the live squadron site, the open binder on the table is the
project (squadron standards summary), the board on the back wall is the squadron schedule (a plain grid of coloured
blocks, no text), the flag stands in the corner. Light: one soft warm ceiling key, daylight from the window, one desk lamp.
References (public pages; no interior photo of a USAFA squadron office was found, so the fittings are generic office
fittings and nothing from a squadron is copied): https://www.dvidshub.net/graphic/6119/usafa-cadet-squadron
(squadron flag colours only), https://www.dvidshub.net/news/500967/forging-future-leaders-usafa-cadet-integration-into-17th-training-wing.
No squadron patch artwork: plain colours and no text.
Nodes: Thing_screen (wall display, Screen_cs37), Thing_binder, Thing_board, Exit (left wall door), Screen_bullets, Screen_site-leadership.
Palette: cream walls, light wood, one terracotta wall, coral #ef8a6f accent.
"""
import bpy, math, os, sys, random
from mathutils import Vector, Matrix

try:
    HERE = os.path.dirname(os.path.abspath(__file__))
except NameError:
    HERE = os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R  # noqa: E402

R.reset()
_w = bpy.context.scene.world.node_tree.nodes['Background']
_w.inputs[0].default_value = R.lin('#f3e2c8'); _w.inputs[1].default_value = float(os.environ.get('CS37_FILL','0.3'))
rnd = random.Random(37)
M = R.mat
PI = math.pi

# ------------------------------------------------------------------------------------------------ helpers
def bx(name, size, loc, m, rot=(0, 0, 0), b=0.008, segs=1):
    mn = min(size)
    if b > 0 and mn < b * 2.5:
        b = mn / 3 if mn > 0.006 else 0
    return R.box(name, size, loc, m, rot, b, segs)


def cy(name, r, h, loc, m, rot=(0, 0, 0), verts=14, b=0.0, r2=None):
    return R.cyl(name, r, h, loc, m, rot, verts, b, r2)


def rd(name, a, b_, r, m, verts=6):
    return R.rod(name, a, b_, r, m, verts)


def bl(name, r, loc, m, scale=(1, 1, 1), rot=(0, 0, 0), segs=10, rings=6):
    return R.ball(name, r, loc, m, scale, rot, segs, rings)


def torus(name, Rr, r, loc, m, rot=(0, 0, 0), seg=16, mseg=6):
    bpy.ops.mesh.primitive_torus_add(major_radius=Rr, minor_radius=r, major_segments=seg, minor_segments=mseg, location=loc, rotation=rot)
    return R._finish(bpy.context.active_object, m, name, 0, 1)


def spin(o, axis, ang):
    c = o.matrix_world.translation.copy()
    o.matrix_world = Matrix.Translation(c) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-c) @ o.matrix_world


class cap:
    def __enter__(self):
        self.before = set(o.name for o in bpy.data.objects)
        return self

    def __exit__(self, *a):
        self.objs = [o for o in bpy.data.objects if o.name not in self.before and o.type == 'MESH']


# ------------------------------------------------------------------------------------------------ materials
coralc = '#ef8a6f'
coral = M('#e0714f', 0.5, kind='plastic')
coral_d = M('#c4604a', 0.6)
navy = M('#27365a', 0.8, kind='fabric')
navy_p = M('#1e2c4c', 0.5)
cream = M('#c9c0ac', 0.7)
paper = M('#f0ebdf', 0.9, kind='paper')
white = M('#ddd9d0', 0.5)
walnut = M('#8a5a36', 0.5)
walnut_d = M('#6b4528', 0.5)
oak = M('#c9a06a', 0.6)
black = M('#17181b', 0.5)
black_m = M('#202226', 0.35, 0.6)
steel = M('#9aa0aa', 0.3, 0.9, kind='metal')
steel_d = M('#5c626c', 0.4, 0.8, kind='metal')
slate_f = M('#cbbd9e', 0.9, kind='fabric')
gold = M('#c9a24a', 0.35, 0.8)
green_l = M('#3f7a45', 0.7)
green_l2 = M('#2e6238', 0.7)
cork = M('#b98a58', 0.95, kind='concrete', scale=3)
wallb = M('#c97b5c', 0.9)
walll = M('#e4d8c0', 0.9)
trim = M('#a49d8f', 0.6)
glass = M('#9db4c8', 0.1)

# ------------------------------------------------------------------------------------------------ the shell
X0, X1, Y0, Y1, WT, H = -2.5, 2.5, -2.25, 2.25, 0.15, 2.8
DY0, DY1, DH = -1.95, -1.05, 2.1                                    # door hole in the left wall
WX0, WX1, WZ0, WZ1 = 0.6, 1.6, 0.95, 2.25                           # window hole in the back wall


def slab():
    bx('floorboards', (4.65, 5.15, 0.03), (-0.075, 0.075, -0.015), oak, rot=(0, 0, PI / 2), b=0.006)
    bx('underlay', (5.15, 4.65, 0.09), (-0.075, 0.075, -0.075), M('#a89c86', 0.9), b=0.006)
    for k in range(31):                                               # plank joints
        y = Y0 + 0.01 + k * 0.1485
        R.plane('plank', 5.0, 0.004, (0.0, y, 0.0008), (0, 0, 0), M('#b08a56', 0.9))
    for k in range(18):                                               # staggered butt joints
        x = -2.4 + k * 0.28 + (k % 3) * 0.07
        y = Y0 + 0.08 + ((k * 7) % 30) * 0.1485
        R.plane('butt', 0.004, 0.14, (x, y, 0.0009), (0, 0, 0), M('#b58f5a', 0.9))


def walls():
    # left wall (x -2.65..-2.5) with the door hole
    xc = X0 - WT / 2
    bx('wallL_a', (WT, DY0 - Y0, H), (xc, (Y0 + DY0) / 2, H / 2), walll, b=0)
    bx('wallL_head', (WT, DY1 - DY0, H - DH), (xc, (DY0 + DY1) / 2, DH + (H - DH) / 2), walll, b=0)
    bx('wallL_b', (WT, Y1 + WT - DY1, H), (xc, (DY1 + Y1 + WT) / 2, H / 2), walll, b=0)
    # back wall (y 2.25..2.4) with the window hole
    yc = Y1 + WT / 2
    bx('wallB_a', (WX0 - (X0 - WT), WT, H), ((X0 - WT + WX0) / 2, yc, H / 2), wallb, b=0)
    bx('wallB_b', (X1 - WX1, WT, H), ((WX1 + X1) / 2, yc, H / 2), wallb, b=0)
    bx('wallB_low', (WX1 - WX0, WT, WZ0), ((WX0 + WX1) / 2, yc, WZ0 / 2), wallb, b=0)
    bx('wallB_up', (WX1 - WX0, WT, H - WZ1), ((WX0 + WX1) / 2, yc, WZ1 + (H - WZ1) / 2), wallb, b=0)
    # caps and cut faces
    bx('capL', (WT + 0.03, Y1 + WT - Y0 + 0.03, 0.04), (xc, (Y0 + Y1 + WT) / 2, H + 0.02), trim, b=0.006)
    bx('capB', (X1 - X0 + WT + 0.03, WT + 0.03, 0.04), ((X0 - WT + X1) / 2, yc, H + 0.02), trim, b=0.006)
    bx('endL', (WT + 0.02, 0.025, H), (xc, Y0 - 0.0125, H / 2), trim, b=0.004)
    bx('endB', (0.025, WT + 0.02, H), (X1 + 0.0125, yc, H / 2), trim, b=0.004)
    # skirting
    bx('skirtB', (5.0, 0.02, 0.1), (0, Y1 - 0.01, 0.05), trim, b=0.004)
    bx('skirtL1', (0.02, DY0 - 0.04 - Y0, 0.1), (X0 + 0.01, (Y0 + DY0 - 0.04) / 2, 0.05), trim, b=0.004)
    bx('skirtL2', (0.02, Y1 - DY1 - 0.04, 0.1), (X0 + 0.01, (DY1 + 0.04 + Y1) / 2, 0.05), trim, b=0.004)
    # picture rail / cove line on the back wall
    bx('rail', (5.0, 0.02, 0.035), (0, Y1 - 0.01, 2.62), trim, b=0.004)
    bx('railL', (0.02, 4.5, 0.035), (X0 + 0.01, 0, 2.62), trim, b=0.004)


def window():
    cx, w, h = (WX0 + WX1) / 2, WX1 - WX0, WZ1 - WZ0
    cz = (WZ0 + WZ1) / 2
    yf = Y1 + 0.075
    for s_ in (-1, 1):
        bx('winjamb', (0.05, 0.1, h), (cx + s_ * (w / 2 - 0.025), yf, cz), white, b=0.004)
    bx('winhead', (w, 0.1, 0.05), (cx, yf, WZ1 - 0.025), white, b=0.004)
    bx('winsill_in', (w + 0.1, 0.1, 0.04), (cx, Y1 - 0.0, WZ0 - 0.0), white, b=0.008)
    bx('winsill', (w + 0.16, 0.2, 0.03), (cx, Y1 - 0.06, WZ0 + 0.012), white, b=0.01)
    bx('winmull_v', (0.035, 0.08, h - 0.1), (cx, yf, cz), white, b=0.004)
    bx('winmull_h', (w - 0.1, 0.08, 0.035), (cx, yf, cz - 0.1), white, b=0.004)
    for k in range(5):
        bx('slat', (w - 0.1, 0.03, 0.02), (cx, Y1 - 0.035, WZ1 - 0.075 - k * 0.026), M('#e8e0d0', 0.7), b=0.004)
    bx('blindbox', (w - 0.06, 0.07, 0.06), (cx, Y1 - 0.05, WZ1 - 0.03), M('#e8e0d0', 0.7), b=0.006)
    R.plane('sky', 1.3, 1.5, (cx, Y1 + 0.3, 1.6), (PI / 2, 0, PI), M('#cfe3f2', 0.9, emit=1.4, emit_color='#cfe3f2'))


def sill_things():
    cz = WZ0 + 0.03
    with cap() as c:                                                  # a model jet on the sill
        z = cz + 0.05
        cy('jetfus', 0.016, 0.26, (1.1, Y1 - 0.1, z), white, rot=(0, PI / 2, 0), verts=8)
        bx('jetwing', (0.1, 0.24, 0.006), (1.08, Y1 - 0.1, z), white, b=0)
        bx('jettail', (0.05, 0.1, 0.005), (0.97, Y1 - 0.1, z), white, b=0)
        bx('jetfin', (0.05, 0.005, 0.07), (0.975, Y1 - 0.1, z + 0.035), coral, b=0)
        bx('jetstand', (0.06, 0.05, 0.02), (1.1, Y1 - 0.1, cz + 0.01), black, b=0.004)


# ------------------------------------------------------------------------------------------------ door (Exit)
def door():
    xc = X0 - WT / 2
    cyc = (DY0 + DY1) / 2
    w = DY1 - DY0
    # lining
    for s in (DY0, DY1):
        bx('lining', (WT, 0.025, DH), (xc, s + (0.0125 if s == DY0 else -0.0125), DH / 2), trim, b=0)
    bx('lininghead', (WT, w, 0.025), (xc, cyc, DH - 0.0125), trim, b=0)
    # casing on the room side
    for s, o in ((DY0, -0.035), (DY1, 0.035)):
        bx('casing', (0.014, 0.07, DH + 0.07), (X0 + 0.007, s + o, (DH + 0.07) / 2), trim, b=0.003)
    bx('casinghead', (0.014, w + 0.14, 0.07), (X0 + 0.007, cyc, DH + 0.035), trim, b=0.003)
    bx('threshold', (WT, w, 0.012), (xc, cyc, 0.006), steel_d, b=0.002)
    # the leaf (Exit)
    leaf = [bx('leaf', (0.045, w - 0.06, DH - 0.03), (xc - 0.015, cyc, DH / 2 + 0.002), coral, b=0.006, segs=2)]
    for z0, z1 in ((0.2, 1.0), (1.12, 1.95)):
        leaf.append(bx('inset', (0.012, w - 0.3, z1 - z0), (X0 - 0.0615, cyc, (z0 + z1) / 2), coral_d, b=0.004))
    leaf.append(bx('kick', (0.012, w - 0.1, 0.16), (X0 - 0.0605, cyc, 0.1), steel, b=0.003))
    ky = DY1 - 0.1
    leaf.append(bx('rose', (0.014, 0.05, 0.05), (X0 - 0.0605, ky, 1.0), steel, b=0.004))
    leaf.append(rd('lever', (X0 - 0.052, ky, 1.0), (X0 - 0.052, ky - 0.12, 1.0), 0.011, steel, 8))
    leaf.append(rd('levergrip', (X0 - 0.052, ky - 0.12, 1.0), (X0 - 0.052, ky - 0.12, 0.97), 0.01, steel, 8))
    for z in (0.3, 1.05, 1.8):
        leaf.append(cy('hinge', 0.012, 0.07, (X0 - 0.062, DY0 + 0.012, z), steel, verts=8))
    leaf.append(bx('vision', (0.014, 0.15, 0.45), (X0 - 0.0605, cyc, 1.55), M('#7a8fa0', 0.15), b=0.003))
    R.group(leaf, 'Exit')
    # sign above the door: a plain green light bar, no text
    bx('exitbar', (0.05, 0.3, 0.1), (X0 + 0.025, cyc, DH + 0.2), M('#2c6a44', 0.5), b=0.008)
    # light switch, fire extinguisher by the door
    bx('switch', (0.012, 0.08, 0.12), (X0 + 0.006, DY1 + 0.2, 1.25), trim, b=0.003)
    bx('switchbtn', (0.016, 0.03, 0.05), (X0 + 0.01, DY1 + 0.2, 1.25), M('#bdb8ac', 0.4), b=0.002)
    cy('ext', 0.055, 0.34, (X0 + 0.08, Y0 + 0.14, 0.85), M('#b01e12', 0.35), verts=12)
    cy('extneck', 0.022, 0.07, (X0 + 0.08, Y0 + 0.14, 1.07), black, verts=8)
    bx('extbracket', (0.04, 0.03, 0.04), (X0 + 0.04, Y0 + 0.14, 0.95), black, b=0.003)
    rd('exthose', (X0 + 0.08, Y0 + 0.14, 1.08), (X0 + 0.12, Y0 + 0.2, 0.92), 0.008, black, 6)
    # a door mat and a boot tray
    bx('mat', (0.9, 0.7, 0.018), (X0 + 0.5, cyc, 0.009), M('#2a2e38', 1.0, kind='carpet'), b=0.006)
    bx('matedge', (0.82, 0.62, 0.006), (X0 + 0.5, cyc, 0.02), M('#363c4a', 1.0, kind='carpet'), b=0)


# ------------------------------------------------------------------------------------------------ the display (screen)
SCY, SCZ = 0.1, 1.58
def display():
    parts = []
    parts.append(bx('dpanel', (0.05, 1.0, 1.05), (X0 + 0.04, SCY, SCZ), black, b=0.012, segs=2))
    parts.append(bx('dback', (0.04, 0.5, 0.5), (X0 + 0.02, SCY, SCZ), black_m, b=0.006))
    parts.append(bx('dstrip', (0.01, 1.14, 1.19), (X0 + 0.006, SCY, SCZ), M('#ef8a6f', 0.5), b=0))
    parts.append(bx('dbar', (0.07, 0.8, 0.045), (X0 + 0.06, SCY, SCZ - 0.57), M('#15161a', 0.3, 0.5), b=0.01))
    for s in (-1, 1):
        parts.append(bx('dled', (0.01, 0.02, 0.01), (X0 + 0.07, SCY + s * 0.0, SCZ - 0.545), M('#47e08a', 0.5, emit=6.0), b=0) if s == 1 else
                     bx('dfoot', (0.02, 0.03, 0.02), (X0 + 0.06, SCY - 0.45, SCZ - 0.545), black_m, b=0.003))
    R.group(parts, 'Thing_screen')
    s = R.screen('cs37', 0.92, 0.968, (X0 + 0.0655, SCY, SCZ), '+X', glow=1.5)
    return s


def console():
    cyc = 0.1
    bx('console', (0.44, 1.56, 0.4), (X0 + 0.22, cyc, 0.3), walnut, b=0.01, segs=2)
    bx('contop', (0.46, 1.6, 0.03), (X0 + 0.23, cyc, 0.515), walnut_d, b=0.008)
    for k in range(3):
        y = cyc - 0.5 + k * 0.5
        bx('condoor', (0.012, 0.46, 0.34), (X0 + 0.446, y, 0.3), M('#9a6a40', 0.5), b=0.004)
        bx('conpull', (0.016, 0.1, 0.012), (X0 + 0.46, y, 0.42), steel, b=0.003)
    for sx in (0.06, 0.4):
        for sy in (cyc - 0.72, cyc + 0.72):
            rd('conleg', (X0 + sx, sy, 0.1), (X0 + sx + (0.01 if sx > 0.2 else -0.01), sy, 0.0), 0.016, black, 6)
    z = 0.53
    for k, (c, h) in enumerate((('#2a5a6a', 0.19), ('#c4604a', 0.22), ('#d9c28a', 0.2), ('#3d4a6e', 0.18))):
        bx('book', (0.14, 0.032, h), (X0 + 0.2, cyc + 0.15 + k * 0.034, z + h / 2), M(c, 0.8), b=0.003)
    bx('bookflat', (0.2, 0.15, 0.03), (X0 + 0.25, cyc + 0.34, z + 0.015), M('#8a8f9a', 0.8), rot=(0, 0, 0.2), b=0.003)
    cy('cmug', 0.04, 0.09, (X0 + 0.25, cyc - 0.4, z + 0.045), M(coralc, 0.35), verts=12)
    plant_small(X0 + 0.3, cyc - 0.65, z)


def lamp(x, y, z):
    """A small warm table lamp: ceramic base, linen shade lit from inside."""
    cy('lampbase', 0.06, 0.13, (x, y, z + 0.065), M('#e9e2d2', 0.3), verts=14, r2=0.045)
    cy('lampneck', 0.012, 0.1, (x, y, z + 0.17), steel, verts=8)
    cy('lampshade', 0.1, 0.17, (x, y, z + 0.28), M('#ffcf94', 0.8, emit=5.0, emit_color='#ffb868'), verts=18, r2=0.065)
    R.light('POINT', '__lampL', (x, y, z + 0.27), '#ffb36b', 80, shadow_soft_size=0.06)


def plant_small(x, y, z):
    cy('spot', 0.07, 0.11, (x, y, z + 0.055), M('#d9d3c4', 0.5), verts=12, r2=0.055)
    for k in range(6):
        a = k * 1.05
        bl('sleaf', 0.06, (x + 0.05 * math.cos(a), y + 0.05 * math.sin(a), z + 0.19), green_l if k % 2 else green_l2, (0.5, 0.18, 1.5),
           (0.5 * math.sin(a), -0.5 * math.cos(a), a), segs=8, rings=5)


# ------------------------------------------------------------------------------------------------ lockers, flag
def lockers():
    pass


def flag():
    fx, fy = -1.7, 1.95
    cy('flagbase', 0.17, 0.035, (fx, fy, 0.0175), black, verts=20)
    cy('flagstem', 0.03, 0.05, (fx, fy, 0.06), black_m, verts=12)
    rd('flagpole', (fx, fy, 0.05), (fx, fy, 2.42), 0.016, gold, 8)
    bl('finial', 0.035, (fx, fy, 2.46), gold, segs=10, rings=6)
    rd('crossbar', (fx - 0.36, fy, 2.12), (fx + 0.36, fy, 2.12), 0.011, gold, 6)
    for s in (-1, 1):
        bl('barknob', 0.02, (fx + s * 0.37, fy, 2.12), gold, segs=8, rings=5)
    yy = fy - 0.02
    bx('flagnavy', (0.68, 0.014, 0.4), (fx, yy, 1.9), navy_p, b=0)
    bx('flagcream', (0.68, 0.016, 0.1), (fx, yy - 0.001, 1.65), cream, b=0)
    bx('flagcoral', (0.68, 0.014, 0.28), (fx, yy, 1.46), M(coralc, 0.6), b=0)
    bx('flagfringe', (0.68, 0.02, 0.025), (fx, yy, 1.30), gold, b=0.003)
    bx('flagsleeve', (0.7, 0.03, 0.04), (fx, yy, 2.1), navy_p, b=0.006)
    # tassel on the pole
    rd('cord', (fx, fy, 2.0), (fx + 0.04, fy, 1.5), 0.005, gold, 5)
    bl('tassel', 0.018, (fx + 0.04, fy, 1.47), gold, (1, 1, 2.2), segs=6, rings=4)


# ------------------------------------------------------------------------------------------------ board (Thing_board)
BCX, BCZ, BW, BH = -0.45, 1.65, 1.5, 1.1
def board():
    """The squadron schedule: a white board, a week grid of plain coloured blocks (no text)."""
    parts = []
    fy = Y1 - 0.02
    parts.append(bx('bframe', (BW + 0.1, 0.04, BH + 0.1), (BCX, fy, BCZ), walnut, b=0.008))
    parts.append(bx('bcork', (BW, 0.03, BH), (BCX, fy - 0.0075, BCZ), M('#f1ede2', 0.4), b=0))
    face = Y1 - 0.04 - 0.003
    x0, z0 = BCX - BW / 2 + 0.06, BCZ + BH / 2 - 0.06
    cw, rh = (BW - 0.12) / 5, 0.17
    parts.append(bx('hdr', (BW - 0.12, 0.003, 0.05), (BCX, face - 0.002, z0 - 0.025), M('#2f3d5e', 0.6), b=0))
    for k in range(6):
        parts.append(bx('gl', (0.004, 0.003, BH - 0.12), (x0 + k * cw, face - 0.003, BCZ - 0.0), M('#a8a291', 0.6), b=0))
    for k in range(5):
        parts.append(bx('gl', (BW - 0.12, 0.003, 0.004), (BCX, face - 0.003, z0 - 0.06 - k * rh), M('#a8a291', 0.6), b=0))
    blocks = [(0, 0, 1, coralc), (0, 2, 1, '#e8b517'), (1, 1, 2, '#5fa86b'), (2, 0, 1, '#4f86c6'), (2, 3, 1, coralc),
              (3, 1, 1, '#e8b517'), (3, 2, 2, '#4f86c6'), (4, 0, 2, '#5fa86b'), (1, 3, 1, '#4f86c6'), (4, 3, 1, coralc)]
    for c_, r_, n, col in blocks:
        parts.append(bx('blk', (cw - 0.03, 0.004, rh * n - 0.03), (x0 + (c_ + 0.5) * cw, face - 0.005, z0 - 0.06 - r_ * rh - rh * n / 2), M(col, 0.7), b=0))
    parts.append(bx('bledge', (BW + 0.1, 0.07, 0.025), (BCX, fy - 0.025, BCZ - BH / 2 - 0.07), walnut, b=0.004))
    for k, c in enumerate(('#c23a1a', '#2a6ad2', '#17181b')):
        parts.append(cy('marker', 0.008, 0.11, (-0.9 + k * 0.1, fy - 0.045, BCZ - BH / 2 - 0.045), M(c, 0.4), rot=(0, PI / 2, 0.15 * k), verts=8))
    R.group(parts, 'Thing_board')


# ------------------------------------------------------------------------------------------------ coffee station
def coffee():
    pass


def cabinet_printer():
    cx, cyy = -0.82, 1.97
    bx('filecab', (0.5, 0.55, 0.72), (cx, cyy, 0.36), M('#7c828c', 0.4, 0.5, kind='metal'), b=0.008)
    for k in range(2):
        bx('drawer', (0.46, 0.012, 0.3), (cx, cyy - 0.282, 0.2 + k * 0.34), M('#8c929c', 0.4, 0.5, kind='metal'), b=0.004)
        bx('drawerpull', (0.16, 0.02, 0.02), (cx, cyy - 0.295, 0.3 + k * 0.34), steel, b=0.004)
    bx('printer', (0.44, 0.36, 0.2), (cx, cyy + 0.0, 0.82), M('#e0dcd0', 0.4), b=0.012, segs=2)
    bx('printlid', (0.4, 0.3, 0.025), (cx, cyy, 0.9375), M('#cfcbbf', 0.4), b=0.006)
    bx('printtray', (0.34, 0.2, 0.012), (cx, cyy - 0.26, 0.77), M('#bdb8ac', 0.4), rot=(0.2, 0, 0), b=0.003)
    bx('printpaper', (0.22, 0.3, 0.012), (cx, cyy - 0.24, 0.78), paper, rot=(0.14, 0, 0.05), b=0)
    bx('printpanel', (0.1, 0.02, 0.04), (cx + 0.14, cyy - 0.185, 0.87), black, b=0.003)
    bx('printled', (0.012, 0.006, 0.012), (cx + 0.18, cyy - 0.196, 0.87), M('#47e08a', 0.4, emit=6.0), b=0)


def plant_big(x, y):
    cy('bpot', 0.17, 0.3, (x, y, 0.15), M('#d9d3c4', 0.5), verts=16, r2=0.13)
    cy('bsoil', 0.14, 0.02, (x, y, 0.3), M('#2a1d14', 1.0), verts=12)
    for k in range(12):
        a = k * 2.399
        r = 0.04 + 0.08 * ((k * 5) % 7) / 7
        zz = 0.55 + 0.1 * ((k * 3) % 8)
        rd('stem', (x, y, 0.3), (x + r * math.cos(a), y + r * math.sin(a), zz), 0.007, green_l2, 5)
        bl('leaf', 0.13, (x + (r + 0.07) * math.cos(a), y + (r + 0.07) * math.sin(a), zz + 0.02), green_l if k % 2 else green_l2, (0.55, 0.12, 1.0),
           (0.8 * math.sin(a), -0.8 * math.cos(a), a), segs=10, rings=6)


# ------------------------------------------------------------------------------------------------ chairs, table
TZ = 0.78
def chair(cx, cyy, yaw, col):
    with cap() as c:
        dark = M('#1c1d21', 0.5)
        bx('seat', (0.5, 0.5, 0.07), (cx, cyy, 0.47), col, b=0.025, segs=2)
        bx('seatpan', (0.4, 0.4, 0.04), (cx, cyy, 0.42), dark, b=0.01)
        bx('back', (0.07, 0.46, 0.5), (cx - 0.25, cyy, 0.8), col, rot=(0, -0.14, 0), b=0.025, segs=2)
        bx('backframe', (0.03, 0.34, 0.22), (cx - 0.305, cyy, 0.7), dark, rot=(0, -0.14, 0), b=0.01)
        for s in (-1, 1):
            bx('armpost', (0.03, 0.03, 0.2), (cx - 0.02, cyy + s * 0.27, 0.58), dark, b=0.004)
            bx('armpad', (0.3, 0.055, 0.03), (cx + 0.03, cyy + s * 0.27, 0.69), dark, b=0.012, segs=2)
        cy('lift', 0.028, 0.24, (cx, cyy, 0.3), M('#9aa0aa', 0.3, 0.9), verts=8)
        cy('hub', 0.05, 0.05, (cx, cyy, 0.18), dark, verts=10)
        for k in range(5):
            a = k * 2 * PI / 5 + 0.3
            ex, ey = cx + 0.3 * math.cos(a), cyy + 0.3 * math.sin(a)
            rd('leg', (cx, cyy, 0.18), (ex, ey, 0.075), 0.02, dark, 6)
            bl('caster', 0.032, (ex, ey, 0.035), M('#0c0c0e', 0.4), segs=8, rings=5)
    R.turn(c.objs, yaw, (cx, cyy, 0))


def table():
    # walnut top (grain along X), trestle legs of dark steel
    bx('tabletop', (1.0, 2.4, 0.04), (-0.1, -0.1, TZ - 0.02), walnut, rot=(0, 0, PI / 2), b=0.012, segs=2)
    bx('tableedge', (0.96, 2.36, 0.02), (-0.1, -0.1, TZ - 0.05), walnut_d, rot=(0, 0, PI / 2), b=0.006)
    for x in (-1.0, 0.8):
        bx('tleg', (0.06, 0.78, 0.7), (x, -0.1, 0.37), black_m, b=0.008)
        bx('tfoot', (0.1, 0.9, 0.03), (x, -0.1, 0.015), black_m, b=0.006)
    bx('tstretch', (1.8, 0.06, 0.06), (-0.1, -0.1, 0.62), black_m, b=0.006)
    # cable box recessed in the top
    bx('grommet', (0.16, 0.1, 0.006), (-0.15, -0.1, TZ + 0.002), black_m, b=0.002)
    bx('portlid', (0.14, 0.08, 0.004), (-0.15, -0.1, TZ + 0.006), steel, b=0.002)


def table_items():
    z = TZ
    # laptop open, screen faces the near side, showing the real Falcon Bullets screen
    lx, ly = -0.55, -0.34
    bx('lapbase', (0.3, 0.21, 0.016), (lx, ly, z + 0.008), M('#a9aeb7', 0.3, 0.8), b=0.006)
    bx('lapkeys', (0.26, 0.1, 0.004), (lx, ly - 0.01, z + 0.018), black, b=0.002)
    bx('lappad', (0.09, 0.05, 0.003), (lx, ly - 0.075, z + 0.017), M('#8c929c', 0.3, 0.8), b=0.001)
    hy = ly + 0.105
    ca = math.cos(0.26)
    cz = z + 0.016 + 0.1 * ca
    cyc_ = hy + 0.1 * math.sin(0.26)
    bx('laplid', (0.3, 0.008, 0.2), (lx, cyc_, cz), M('#a9aeb7', 0.3, 0.8), rot=(-0.26, 0, 0), b=0.003)
    s = R.screen('bullets', 0.276, 0.17, (lx, cyc_ - 0.007, cz), '-Y', glow=1.4)
    spin(s, 'X', -0.26)
    # closed laptop and notebook on the far side
    bx('lapclosed', (0.3, 0.21, 0.02), (0.35, 0.18, z + 0.01), M('#5c626c', 0.3, 0.8), rot=(0, 0, 0.3), b=0.006)
    bx('notebook', (0.17, 0.24, 0.015), (0.62, 0.15, z + 0.0075), M('#c4604a', 0.7), rot=(0, 0, -0.2), b=0.004)
    bx('notepages', (0.15, 0.22, 0.012), (0.62, 0.15, z + 0.0075), paper, rot=(0, 0, -0.2), b=0.0)
    rd('pen', (0.55, 0.05, z + 0.01), (0.7, 0.0, z + 0.01), 0.005, M('#2a6ad2', 0.4), 6)
    # speakerphone puck with a coral ring
    cy('puck', 0.1, 0.03, (-0.1, 0.05, z + 0.015), black_m, verts=24, b=0.004)
    torus('puckring', 0.09, 0.006, (-0.1, 0.05, z + 0.032), M('#ef8a6f', 0.4), seg=24, mseg=6)
    # papers, folders, mugs, water
    for k in range(4):
        bx('sheet', (0.21, 0.297, 0.002), (-0.9 + 0.01 * k, 0.2 - 0.01 * k, z + 0.001 + 0.002 * k), paper, rot=(0, 0, 0.35 - 0.2 * k), b=0)
    bx('folder', (0.24, 0.32, 0.012), (-0.35, 0.22, z + 0.006), M(coralc, 0.6), rot=(0, 0, -0.2), b=0.003)
    bx('folder', (0.24, 0.32, 0.012), (0.1, -0.38, z + 0.006), M('#27365a', 0.6), rot=(0, 0, 0.5), b=0.003)
    bx('folderpapers', (0.21, 0.29, 0.006), (0.1, -0.38, z + 0.016), paper, rot=(0, 0, 0.45), b=0)
    cy('tmug1', 0.04, 0.095, (-0.78, -0.3, z + 0.0475), cream, verts=14)
    cy('tmug2', 0.04, 0.095, (0.2, 0.24, z + 0.0475), M(coralc, 0.35), verts=14)
    cy('tmugcoffee', 0.034, 0.004, (0.2, 0.24, z + 0.09), M('#1a0f0a', 0.1), verts=12)
    cy('carafe2', 0.055, 0.22, (0.05, 0.3, z + 0.11), M('#c7dbe8', 0.1), verts=14, r2=0.045)
    cy('glass', 0.032, 0.09, (0.2, 0.34, z + 0.045), M('#d6e4ee', 0.05), verts=12, r2=0.038)
    cy('glass', 0.032, 0.09, (-0.4, -0.05, z + 0.045), M('#d6e4ee', 0.05), verts=12, r2=0.038)
    # tablet, pens cup
    bx('tablet', (0.24, 0.17, 0.008), (-0.35, -0.2, z + 0.004), black, rot=(0, 0, 0.15), b=0.004)
    cy('pencup', 0.04, 0.1, (0.3, -0.05, z + 0.05), M('#27365a', 0.5), verts=12)
    for k in range(4):
        rd('cupitem', (0.3, -0.05, z + 0.05), (0.3 + 0.025 * math.cos(k * 1.7), -0.05 + 0.025 * math.sin(k * 1.7), z + 0.16), 0.005, M(('#c23a1a', '#2a6ad2', '#17181b', '#e8b517')[k], 0.4), 5)
    # model jet on a stand, near the head of the table
    jx, jy = -1.05, -0.1
    bx('modelbase', (0.16, 0.12, 0.02), (jx, jy, z + 0.01), walnut_d, b=0.004)
    rd('modelpost', (jx, jy, z + 0.02), (jx, jy, z + 0.1), 0.006, steel, 6)
    cy('modelfus', 0.022, 0.34, (jx, jy, z + 0.13), M('#d9d6cd', 0.3), rot=(0, PI / 2, 0.0), verts=10)
    cy('modelnose', 0.022, 0.07, (jx + 0.2, jy, z + 0.13), M('#d9d6cd', 0.3), rot=(0, PI / 2, 0.0), verts=10, r2=0.003)
    bx('modelwing', (0.16, 0.36, 0.008), (jx - 0.02, jy, z + 0.125), M('#aeb4bd', 0.3), b=0.002)
    bx('modeltail', (0.07, 0.14, 0.006), (jx - 0.15, jy, z + 0.13), M('#aeb4bd', 0.3), b=0.002)
    bx('modelfin', (0.08, 0.008, 0.08), (jx - 0.15, jy, z + 0.17), coral, b=0.002)
    bx('modelcanopy', (0.08, 0.025, 0.02), (jx + 0.06, jy, z + 0.158), M('#2a3a55', 0.1, 0.4), b=0.006)
    # a small plant in the middle of the far edge
    plant_small(-0.6, 0.3, z)
    # cables: from the grommet to a power strip on the floor, from the laptop
    R.tube('cable', [(-0.15, -0.1, z), (-0.15, -0.1, z - 0.2), (-0.35, -0.0, 0.07), (-0.6, 0.35, 0.012)], 0.007, black)
    R.tube('cable', [(lx + 0.1, ly + 0.1, z + 0.01), (lx + 0.18, ly + 0.26, z + 0.01), (-0.15, -0.1, z + 0.006)], 0.0035, M('#d8d4c8', 0.5))
    bx('powerstrip', (0.35, 0.06, 0.04), (-0.6, 0.38, 0.02), M('#d8d4c8', 0.5), rot=(0, 0, 0.2), b=0.006)
    bx('strpled', (0.01, 0.004, 0.006), (-0.5, 0.375, 0.041), M('#47e08a', 0.4), b=0)


def desklamp():
    """A swing-arm desk lamp clamped at the +X end, warm, over the binder."""
    x, y, z = 1.02, 0.34, TZ
    cy('lampclamp', 0.06, 0.02, (x, y, z + 0.01), black_m, verts=14)
    rd('lamparm1', (x, y, z + 0.02), (x - 0.12, y - 0.05, z + 0.34), 0.007, black_m, 6)
    rd('lamparm2', (x - 0.12, y - 0.05, z + 0.34), (x - 0.34, y - 0.2, z + 0.4), 0.007, black_m, 6)
    cy('lampjoint', 0.014, 0.025, (x - 0.12, y - 0.05, z + 0.34), steel, rot=(0, PI / 2, 0), verts=8)
    cy('lamphead', 0.075, 0.12, (x - 0.38, y - 0.22, z + 0.4), M('#27365a', 0.4), rot=(0.9, 0.5, 0), verts=14, r2=0.03)
    bl('lampbulb', 0.03, (x - 0.4, y - 0.25, z + 0.34), M('#ffd9a8', 0.5, emit=20.0, emit_color='#ffc07a'), segs=8, rings=5)
    R.light('SPOT', '__desklamp', (x - 0.4, y - 0.25, z + 0.36), '#ffd9a0', 90, aim=(-0.1, -0.55, -0.85), spot_size=1.25, spot_blend=0.5, shadow_soft_size=0.05)


# ------------------------------------------------------------------------------------------------ binder (Thing_binder)
BIX, BIY, TH = 0.92, -0.12, 0.3
def binder():
    zc = TZ + 0.1
    base = Matrix.Translation((BIX, BIY, zc)) @ Matrix.Rotation(TH, 4, 'X')
    parts = []

    def put(o, x, v, w, yaw=0.0):
        o.matrix_world = base @ Matrix.Translation((x, v, w)) @ Matrix.Rotation(yaw, 4, 'Z') @ o.matrix_world
        parts.append(o)
        return o
    wood = M('#6a4428', 0.45, kind='wood')
    put(bx('standboard', (0.84, 0.54, 0.02), (0, 0, 0), wood, b=0.006), 0, 0, 0)
    put(bx('standlip', (0.8, 0.02, 0.03), (0, 0, 0), wood, b=0.004), 0, -0.26, 0.022)
    parts.append(bx('standback', (0.78, 0.03, 0.17), (BIX, BIY + 0.235, TZ + 0.085), walnut_d, b=0.004))
    parts.append(bx('standfront', (0.78, 0.03, 0.045), (BIX, BIY - 0.235, TZ + 0.0225), walnut_d, b=0.004))
    nv = M('#1f3560', 0.55)
    put(bx('coverL', (0.3, 0.4, 0.012), (0, 0, 0), nv, b=0.004), -0.17, 0.0, 0.016)
    put(bx('coverR', (0.3, 0.4, 0.012), (0, 0, 0), nv, b=0.004), 0.17, 0.0, 0.016)
    put(bx('spine', (0.05, 0.4, 0.034), (0, 0, 0), M('#16264a', 0.5), b=0.01, segs=2), 0, 0.0, 0.03)
    put(bx('stackL', (0.27, 0.37, 0.026), (0, 0, 0), paper, b=0.003), -0.165, 0.0, 0.035)
    put(bx('stackR', (0.27, 0.37, 0.034), (0, 0, 0), paper, b=0.003), 0.165, 0.0, 0.039)
    put(bx('pageL', (0.24, 0.34, 0.002), (0, 0, 0), M('#fbf8ee', 0.9, kind='paper'), b=0), -0.165, 0.0, 0.0485, 0.03)
    put(bx('pageR', (0.24, 0.34, 0.002), (0, 0, 0), M('#fbf8ee', 0.9, kind='paper'), b=0), 0.165, 0.0, 0.057, -0.025)
    # punched holes row and rings
    for k, v in enumerate((-0.12, 0.0, 0.12)):
        put(torus('ring', 0.03, 0.0045, (0, 0, 0), steel, rot=(PI / 2, 0, 0), seg=16, mseg=5), 0, v, 0.05)
        put(cy('ringbase', 0.011, 0.012, (0, 0, 0), steel, verts=8), 0, v, 0.035)
    # divider tabs along the right edge, coloured
    for k, c in enumerate((coralc, '#e8b517', '#5fa86b', '#4f86c6', coralc, '#e8b517')):
        put(bx('tab', (0.05, 0.05, 0.003), (0, 0, 0), M(c, 0.6), b=0), 0.31, -0.15 + k * 0.06, 0.054)
    # sticky flags on the left stack, a loose page corner, a highlighter
    for k, c in enumerate((coralc, '#f4e08a')):
        put(bx('flagtab', (0.03, 0.06, 0.003), (0, 0, 0), M(c, 0.7), b=0), -0.31, 0.1 - 0.12 * k, 0.05)
    put(rd('hilite', (0, 0, 0), (0.14, 0.02, 0), 0.008, M('#f4e08a', 0.4), 6), -0.1, -0.2, 0.062)
    R.group(parts, 'Thing_binder')
    # a pen beside the stand and a coaster with a mug
    rd('bpen', (BIX + 0.5, BIY - 0.05, TZ + 0.005), (BIX + 0.44, BIY - 0.25, TZ + 0.005), 0.005, M('#27365a', 0.4), 6)
    cy('bmug', 0.042, 0.095, (BIX + 0.52, BIY + 0.25, TZ + 0.0475), cream, verts=14)
    cy('bmugcoffee', 0.036, 0.004, (BIX + 0.52, BIY + 0.25, TZ + 0.092), M('#1a0f0a', 0.1), verts=12)


# ------------------------------------------------------------------------------------------------ nook, rugs
def armchair(cx, cyy, yaw, col):
    """Faces +X before the turn."""
    with cap() as c:
        bx('acbase', (0.78, 0.8, 0.22), (cx, cyy, 0.25), col, b=0.04, segs=2)
        bx('acseat', (0.58, 0.62, 0.14), (cx + 0.06, cyy, 0.43), col, b=0.05, segs=2)
        bx('acback', (0.2, 0.8, 0.62), (cx - 0.3, cyy, 0.6), col, rot=(0, -0.12, 0), b=0.06, segs=2)
        bx('acbackcush', (0.14, 0.6, 0.4), (cx - 0.2, cyy, 0.62), col, rot=(0, -0.18, 0), b=0.06, segs=2)
        for s in (-1, 1):
            bx('acarm', (0.66, 0.13, 0.3), (cx + 0.02, cyy + s * 0.34, 0.5), col, b=0.05, segs=2)
            for sx in (-0.3, 0.3):
                rd('acleg', (cx + sx, cyy + s * 0.34, 0.14), (cx + sx * 1.1, cyy + s * 0.38, 0.0), 0.018, walnut_d, 6)
        for s2 in (-1, 1):
            bx('acpipe', (0.62, 0.012, 0.012), (cx + 0.06, cyy + s2 * 0.3, 0.5), M('#a8442f', 0.9, kind='fabric'), b=0.004)
        bx('acseam', (0.012, 0.6, 0.012), (cx + 0.2, cyy, 0.51), M('#a8442f', 0.9, kind='fabric'), b=0.004)
        for s2 in (-1, 1):
            for sx in (-0.3, 0.3):
                cy('acfoot', 0.025, 0.04, (cx + sx * 1.1, cyy + s2 * 0.38, 0.02), walnut_d, verts=8, r2=0.018)
        bx('acpillow', (0.1, 0.34, 0.3), (cx - 0.08, cyy - 0.14, 0.62), M('#e9e2d2', 0.9, kind='fabric'), rot=(0.1, -0.35, 0.2), b=0.04, segs=2)
    R.turn(c.objs, yaw, (cx, cyy, 0))


def floor_lamp(x, y):
    cy('flbase', 0.12, 0.025, (x, y, 0.0125), black_m, verts=18)
    rd('flpole', (x, y, 0.02), (x, y, 1.5), 0.013, black_m, 6)
    cy('flshade', 0.2, 0.28, (x, y, 1.62), M('#ffcf94', 0.8, emit=3.5, emit_color='#ffb868'), verts=20, r2=0.13)
    R.light('POINT', '__floorlamp', (x, y, 1.6), '#ffb36b', 320, shadow_soft_size=0.1)


def nook():
    plant_big(2.2, 0.85)


def rugs():
    bx('rugborder', (3.4, 2.3, 0.012), (-0.1, -0.15, 0.006), M('#c8b898', 0.95, kind='carpet'), b=0.004)
    bx('rugfield', (3.2, 2.1, 0.006), (-0.1, -0.15, 0.015), M('#e1d4b8', 1.0, kind='carpet'), b=0)


def extras():
    cy('clockrim', 0.15, 0.04, (-0.45, Y1 - 0.02, 2.5), black, rot=(PI / 2, 0, 0), verts=24)
    cy('clockface', 0.135, 0.044, (-0.45, Y1 - 0.022, 2.5), M('#f0ebdf', 0.5), rot=(PI / 2, 0, 0), verts=24)
    rd('hand1', (-0.45, Y1 - 0.048, 2.5), (-0.45, Y1 - 0.048, 2.6), 0.005, black, 5)
    rd('hand2', (-0.45, Y1 - 0.048, 2.5), (-0.38, Y1 - 0.048, 2.46), 0.005, black, 5)
    bx('thermo', (0.09, 0.02, 0.09), (0.25, Y1 - 0.01, 1.3), trim, b=0.004)
    cy('bin', 0.17, 0.5, (1.25, 1.75, 0.25), M('#8a5a36', 0.5), verts=16, r2=0.2)
    bx('hookboard', (0.02, 0.5, 0.06), (X0 + 0.01, DY1 + 0.45, 1.75), walnut, b=0.004)
    for k in range(3):
        cy('hook', 0.008, 0.07, (X0 + 0.04, DY1 + 0.28 + 0.17 * k, 1.75), steel, rot=(0, PI / 2, 0), verts=6)
    bl('cap', 0.09, (X0 + 0.07, DY1 + 0.28, 1.74), M('#27365a', 0.9, kind='fabric'), (0.9, 1.0, 0.55), segs=10, rings=6)


# ------------------------------------------------------------------------------------------------ lights
def lights():
    bx('__ceil', (5.3, 4.8, 0.05), (-0.075, 0.075, 2.95), M('#efe6d6', 0.9), b=0)
    bx('__wallE', (0.05, 4.8, 3.0), (2.65, 0.0, 1.4), M('#efe6d6', 0.9), b=0)
    bx('__wallS', (5.3, 0.05, 3.0), (-0.1, -2.4, 1.4), M('#efe6d6', 0.9), b=0)
    K = float(os.environ.get('CS37_KEY', '0.5'))
    R.light('AREA', '__key', (0.0, 0.0, 2.7), '#fff0dc', 130 * K, aim=(0, 0, -1), shape='RECTANGLE', size=3.4, size_y=2.8)
    R.light('AREA', '__window', (1.1, 2.1, 1.7), '#fff3e2', 200 * K, aim=(0, -1, -0.3), shape='RECTANGLE', size=1.0, size_y=1.2)
    R.light('AREA', '__fill', (1.8, -1.6, 2.6), '#ffe6c8', 40 * K, aim=(-0.4, 0.5, -1), shape='SQUARE', size=2.6)


# ------------------------------------------------------------------------------------------------ build
slab(); walls(); window(); sill_things(); door()
display(); console(); flag(); board(); cabinet_printer(); plant_big(0.38, 1.92)
rugs(); table(); table_items(); binder(); desklamp()
chair(-0.7, 0.88, -PI / 2 + 0.1, slate_f)
chair(0.4, 1.0, -PI / 2 - 0.3, slate_f)
chair(-0.45, -1.2, PI / 2 - 0.25, slate_f)
chair(0.45, -1.45, PI / 2 + 0.55, M('#d98466', 0.9, kind='fabric'))
nook(); extras(); lights()

def consolidate():
    sc = bpy.context.scene
    objs = [o for o in sc.objects if o.type == 'MESH' and not o.name.startswith('__') and not o.get('screen')]
    R._select(objs)
    bpy.ops.object.make_single_user(object=True, obdata=True, material=False)
    bpy.ops.object.convert(target='MESH')
    objs = [o for o in sc.objects if o.type == 'MESH' and not o.name.startswith('__') and not o.get('screen')]
    groups = {}
    for o in objs:
        m = o.data.materials[0].name if o.data.materials else ''
        groups.setdefault((o.get('grp'), m), []).append(o)
    for (g, m), lst in groups.items():
        if len(lst) > 1:
            R._select(lst)
            bpy.ops.object.join()
    print('ROOM consolidated %d objects into %d' % (len(objs), len(groups)))


consolidate()
expo = float(os.environ.get('CS37_EXPOSURE', '0.9'))
R.bake_room('cs37', focus=(0.0, 0.0, 1.0), exposure=expo, sat=1.05, look='AgX - Base Contrast', edge_tint='#e0b89a', edge=0.6)
