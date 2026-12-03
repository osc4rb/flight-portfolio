"""interior_mission.py - the mission room (door 'mission'): the student support room for NASA SUITS (Spacesuit User
Interface Technologies for Students). Output: world/rooms/mission/ (room.glb, baked.webp).

    bash tools/blender-scripts/room_run.sh interior_mission.py [draft]

One story: the team's test-week support room for the AR spacesuit display. The console desk (Thing_console) has two
monitors, a display on an arm, the keyboard, a mixed-reality headset on its stand and the EVA procedure printouts. The
wall display (Thing_wall) shows the mission page. The cork board (Thing_board) holds the printed EVA checklists. A
work table in the middle has the open headset case, a laptop (Screen_island) and the checklists. A support table and
a storage cabinet hold spare cases. Light: one soft warm key (a ceiling panel), daylight from the back window, one
desk lamp. No coloured pools. Palette: cream walls, light wood, white laminate, one accent colour (a NASA-blue wall).
Nodes: Thing_console, Thing_wall, Thing_board, Screen_arm, Screen_island, Exit (door in the left wall), Focus, Static.

References (the kind of room; photos not opened in this run, only the pages' text):
  https://www.nasa.gov/learning-resources/spacesuit-user-interface-technologies-for-students/  (SUITS: HoloLens 2
      interface, EVA procedures, onsite test week at Johnson Space Center; links to the 2023 test-week photos)
  https://www.mispacegrant.org/claws-team-digs-johnson-space-center/  (a student team testing a HoloLens suit interface at JSC)
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R                                                       # noqa: E402

PI = math.pi
rnd = random.Random(11)
X0, X1, Y0, Y1, H = -2.5, 2.5, -2.25, 2.25, 2.8
WT = 0.16

R.reset()
_bg = bpy.context.scene.world.node_tree.nodes['Background']
_bg.inputs[0].default_value = R.lin('#f3e2c8')
_bg.inputs[1].default_value = float(os.environ.get('MISSION_FILL', '0.3'))
_turn = R.turn


def _tn(objs, rz, pivot=(0, 0, 0)):
    bpy.context.view_layer.update()
    return _turn(objs, rz, pivot)


R.turn = _tn
M = R.mat
box, cyl, rod, ball, tube = R.box, R.cyl, R.rod, R.ball, R.tube


class Grab:
    def __enter__(s):
        s.before = set(bpy.context.scene.objects); return s

    def __exit__(s, *a):
        s.objs = [o for o in bpy.context.scene.objects if o not in s.before]


def torus(name, R1, r, loc, m, rot=(0, 0, 0), seg=24):
    bpy.ops.mesh.primitive_torus_add(location=loc, rotation=rot, major_radius=R1, minor_radius=r, major_segments=seg, minor_segments=8)
    return R._finish(bpy.context.active_object, m, name, 0, 1)


# ------------------------------------------------------------------------------------------------ materials
floor_m = M('#c9a070', 0.7, kind='plastic')
seam = M('#9a7650', 0.8)
wall_b = M('#e6d9c0', 0.9, kind='plaster', scale=1.0)
wall_l = M('#4a6ba3', 0.9, kind='plaster', scale=1.0)           # the one accent wall
skirt = M('#f4ece0', 0.6)
trim = M('#2b2d31', 0.6)
steel = M('#a5acb4', 0.45, kind='metal')
steel_d = M('#5d636b', 0.5, kind='metal')
dark = M('#26282c', 0.55)
black = M('#16171a', 0.5, kind='plastic')
white = M('#f1eee6', 0.45, kind='plastic')
cream = M('#ece4d4', 0.55, kind='plastic')
lam = M('#efe9dc', 0.5, kind='plastic')                         # laminate desk tops
birch = M('#dcb27a', 0.6, kind='wood', scale=1.2)
birch_d = M('#b98b55', 0.65, kind='wood', scale=1.2)
cork = M('#bf8a52', 0.95, kind='plaster', scale=3.0)
paper = M('#f4efe2', 0.9, kind='paper')
ink = M('#4a4d55', 0.9)
blue = M('#3f66a6', 0.5, kind='plastic')
blue_d = M('#2f4f86', 0.6, kind='plastic')
red = M('#d9482b', 0.5)
chair_m = M('#d6cfc0', 0.95, kind='fabric', scale=1.0)
chair_b = M('#5878ae', 0.95, kind='fabric', scale=1.0)
foam = M('#3d4047', 0.95, kind='fabric')
case_m = M('#34363c', 0.5, kind='plastic')
glass_t = M('#2a3550', 0.15)
warm_bulb = M('#ffe3b0', 0.5, emit=18.0)
sky_m = M('#e9f1f7', 0.2, emit=1.6, emit_color='#f6f0e2')
led_g = M('#43e08c', 0.4, emit=5.0)
SCR = R.SCREENS


# ------------------------------------------------------------------------------------------------ shell
box('floor', (5.0, 4.5, 0.12), (0, 0, -0.06), floor_m, bevel=0.012)
for k in range(1, 18):
    box('plank', (5.0, 0.008, 0.002), (0, Y0 + k * 4.5 / 18, 0.001), seam, bevel=0)
    for j in range(4):
        box('plankend', (0.008, 4.5 / 18, 0.002), (-2.2 + ((j + k * 2) % 5) * 1.0 + 0.3, Y0 + (k - 0.5) * 4.5 / 18, 0.001), seam, bevel=0)
box('wallB', (5.0 + WT, WT, H), (-WT / 2, Y1 + WT / 2, H / 2), wall_b, bevel=0.01)
box('wallL', (WT, 4.5 + WT, H), (X0 - WT / 2, WT / 2, H / 2), wall_l, bevel=0.01)
box('baseB', (5.0, 0.02, 0.09), (0, Y1 - 0.01, 0.045), skirt, bevel=0.004)
box('baseL', (0.02, 4.5, 0.09), (X0 + 0.01, 0, 0.045), skirt, bevel=0.004)
box('__ceil', (5.1, 4.6, 0.05), (0, 0, H + 0.03), M('#efe6d6', 0.9), bevel=0)

# ------------------------------------------------------------------------------------------------ exit: the door (left wall)
ex_y = -1.2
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


# ------------------------------------------------------------------------------------------------ helpers
def chair(cx, cy, rz, m=chair_m, z=0.0):
    """Office chair facing +Y, then turned by rz about its centre."""
    p = [box('seat', (0.5, 0.48, 0.09), (cx, cy, z + 0.48), m, bevel=0.04, segs=4),
         box('back', (0.46, 0.08, 0.55), (cx, cy - 0.27, z + 0.82), m, rot=(-0.12, 0, 0), bevel=0.045, segs=4),
         cyl('lift', 0.025, 0.36, (cx, cy, z + 0.28), steel),
         cyl('hub', 0.05, 0.05, (cx, cy, z + 0.1), black),
         box('armL', (0.05, 0.3, 0.035), (cx - 0.27, cy - 0.04, z + 0.68), black, bevel=0.012),
         box('armR', (0.05, 0.3, 0.035), (cx + 0.27, cy - 0.04, z + 0.68), black, bevel=0.012)]
    for k in range(5):
        a = k * 2 * PI / 5 + 0.3
        tip = (cx + 0.28 * math.cos(a), cy + 0.28 * math.sin(a), z + 0.06)
        p.append(rod('spoke', (cx, cy, z + 0.09), tip, 0.018, black))
        p.append(ball('caster', 0.032, (tip[0], tip[1], z + 0.032), black))
    R.turn(p, rz, (cx, cy, 0))
    return p


def mug(x, y, z, m, r=0.04, h=0.095):
    cyl('mug', r, h, (x, y, z + h / 2), m, bevel=0.003)
    tube('mug_h', [(x + r, y, z + h * 0.75), (x + r + 0.03, y, z + h * 0.6), (x + r, y, z + h * 0.3)], 0.006, m, res=3)


def sheet(x, y, z, w, h, mode='wall', rot=0.0, lines=7, head=blue, boxes=True):
    """A printed EVA checklist: paper, a coloured header bar, rows of text and check squares. mode 'wall' faces -Y
    (on the back wall, local u along x, v up z), mode 'flat' lies on a table (u along x, v along y). rot turns it."""
    objs = []
    t = 0.003

    def part(nm, du, dv, cu, cv, dz, m):
        if mode == 'wall':
            return box(nm, (du, t, dv), (x + cu * math.cos(rot) - 0, y - dz, z + cv), m, rot=(0, 0, 0), bevel=0.0005)
        return box(nm, (du, dv, t), (x + cu, y + cv, z + dz), m, rot=(0, 0, 0), bevel=0.0005)
    objs.append(part('sheet', w, h, 0, 0, 0.0015, paper))
    objs.append(part('head', w - 0.03, h * 0.1, 0, h * 0.5 - h * 0.1, 0.0045, head))
    for i in range(lines):
        v = h * 0.5 - h * 0.2 - i * (h * 0.7 / max(1, lines))
        ww = w * (0.46 + 0.28 * rnd.random())
        objs.append(part('row', ww, h * 0.022, -w * 0.5 + 0.045 + ww / 2 + w * 0.08, v, 0.0045, ink))
        if boxes:
            objs.append(part('chk', w * 0.05, w * 0.05, -w * 0.5 + 0.035, v, 0.0045, ink))
    if mode == 'flat' and rot:
        R.turn(objs, rot, (x, y, z))
    elif mode == 'wall' and rot:
        R.turn(objs, 0, (x, y, z))
        for o in objs:
            o.rotation_euler[1] += rot
    return objs


def monitor(name, x, y, z, rz, w=0.56, h=0.34, key=None, stand=0.16):
    """Monitor facing -Y, foot at (x, y, z), turned by rz about the foot. Returns parts."""
    p = [box(name + '_bez', (w + 0.025, 0.03, h + 0.025), (x, y, z + stand + h / 2 + 0.03), black, bevel=0.008),
         box(name + '_back', (w * 0.5, 0.045, h * 0.6), (x, y + 0.035, z + stand + h / 2 + 0.03), steel_d, bevel=0.012),
         box(name + '_neck', (0.05, 0.03, stand + 0.04), (x, y + 0.045, z + (stand + 0.04) / 2 + 0.015), steel_d, bevel=0.005),
         cyl(name + '_foot', 0.11, 0.015, (x, y + 0.06, z + 0.0075), steel_d, bevel=0.003)]
    if key:
        p.append(R.screen(key, w, h, (x, y - 0.017, z + stand + h / 2 + 0.03), '-Y', glow=1.4))
    R.turn(p, rz, (x, y + 0.06, z))
    return p


def laptop(cx, cy, z, rz, key, W=0.32, D=0.22, a=0.32):
    """Laptop facing -Y; its open lid leans back by a."""
    LH = 0.21
    p = [box('lap_base', (W, D, 0.015), (cx, cy, z + 0.0075), steel_d, bevel=0.006),
         box('lap_keys', (W - 0.04, D - 0.08, 0.004), (cx, cy - 0.01, z + 0.017), black, bevel=0.002)]
    hy, hz = cy + D / 2, z + 0.012
    p.append(box('lap_lid', (W, 0.012, LH), (cx, hy + math.sin(a) * LH / 2, hz + math.cos(a) * LH / 2), black, rot=(-a, 0, 0), bevel=0.005))
    sc = R.wall_plane('Screen_' + key, W - 0.03, LH - 0.025, (cx, hy + math.sin(a) * LH / 2 - 0.0065 * math.cos(a), hz + math.cos(a) * LH / 2 - 0.0065 * math.sin(a)), '-Y',
                      M('#1b2330', 0.25, emit=1.2, image=os.path.join(SCR, key + '.webp')))
    sc.rotation_euler = (PI / 2 - a, 0, 0)
    sc['screen'] = key
    p.append(sc)
    R.turn(p, rz, (cx, cy, 0))
    return p


# ------------------------------------------------------------------------------------------------ console desk (back wall)
DX0, DX1, DY0, DY1, DZ = -1.75, 0.65, 1.55, 2.2, 0.74
CXm = (DX0 + DX1) / 2
with Grab() as g:
    box('deskTop', (DX1 - DX0, DY1 - DY0, 0.04), (CXm, (DY0 + DY1) / 2, DZ - 0.02), lam, bevel=0.012)
    box('deskEdge', (DX1 - DX0, 0.02, 0.05), (CXm, DY0 + 0.01, DZ - 0.065), birch, bevel=0.005)
    box('deskSideL', (0.04, DY1 - DY0 - 0.04, DZ - 0.04), (DX0 + 0.04, (DY0 + DY1) / 2, (DZ - 0.04) / 2), white, bevel=0.008)
    box('deskBack', (DX1 - DX0 - 0.5, 0.03, 0.4), (CXm - 0.2, DY1 - 0.04, DZ - 0.25), white, bevel=0.006)
    # drawer unit, right
    box('drawers', (0.44, DY1 - DY0 - 0.04, DZ - 0.04), (DX1 - 0.24, (DY0 + DY1) / 2, (DZ - 0.04) / 2), white, bevel=0.01)
    for i in range(3):
        box('drawerF', (0.4, 0.02, 0.19), (DX1 - 0.24, DY0 - 0.005, 0.1 + i * 0.205), cream, bevel=0.01)
        box('drawerH', (0.14, 0.02, 0.018), (DX1 - 0.24, DY0 - 0.025, 0.14 + i * 0.205), steel, bevel=0.005)
    # monitors: left and right angled in, the project's own two displays
    monitor('monL', -1.12, DY1 - 0.34, DZ, -0.3, w=0.56, h=0.34, key='site-projects')
    monitor('monR', -0.05, DY1 - 0.34, DZ, 0.3, w=0.56, h=0.34, key='site-research')
    # a display on an arm above, between them
    ax = -0.58
    rod('arm_v', (ax, DY1 - 0.08, DZ), (ax, DY1 - 0.08, DZ + 0.8), 0.014, steel_d)
    box('arm_h', (0.03, 0.2, 0.03), (ax, DY1 - 0.18, DZ + 0.8), steel_d, bevel=0.005)
    box('arm_bez', (0.5, 0.03, 0.3), (ax, DY1 - 0.3, DZ + 0.8), black, bevel=0.01)
    sa = R.wall_plane('Screen_arm', 0.475, 0.275, (ax, DY1 - 0.3165, DZ + 0.8), '-Y',
                      M('#1b2330', 0.3, emit=1.2, image=os.path.join(SCR, 'bullets.webp')))
    sa['screen'] = 'bullets'
    # keyboard, mouse, pad
    box('keyboard', (0.44, 0.15, 0.02), (-0.58, 1.74, DZ + 0.01), black, rot=(0, 0, 0.03), bevel=0.008)
    box('keys', (0.4, 0.11, 0.008), (-0.58, 1.74, DZ + 0.024), M('#2b2f38', 0.5, kind='plastic'), rot=(0, 0, 0.03), bevel=0.003)
    box('pad', (0.22, 0.19, 0.004), (-0.18, 1.76, DZ + 0.002), M('#c8cdd6', 0.9, kind='fabric'), bevel=0.001)
    ball('mouse', 0.032, (-0.18, 1.76, DZ + 0.016), black, scale=(0.9, 1.4, 0.55))
    # the headset on a stand: carrier ring, tinted visor, rear dial
    hx, hy = 0.32, 1.72
    cyl('hs_base', 0.09, 0.016, (hx, hy, DZ + 0.008), steel_d)
    cyl('hs_pole', 0.012, 0.2, (hx, hy, DZ + 0.11), steel)
    cyl('hs_head', 0.07, 0.07, (hx, hy, DZ + 0.235), white, bevel=0.015, verts=24)
    torus('hs_ring', 0.095, 0.014, (hx, hy, DZ + 0.285), steel_d, seg=28)
    ball('hs_visor', 0.1, (hx, hy - 0.085, DZ + 0.285), glass_t, scale=(1.15, 0.38, 0.5))
    box('hs_brow', (0.2, 0.03, 0.02), (hx, hy - 0.115, DZ + 0.325), steel_d, bevel=0.008)
    cyl('hs_dial', 0.026, 0.02, (hx, hy + 0.1, DZ + 0.285), black, rot=(PI / 2, 0, 0))
    # warm desk lamp, left
    cyl('lamp_base', 0.07, 0.02, (-1.62, 2.05, DZ + 0.01), black)
    rod('lamp_a', (-1.62, 2.05, DZ + 0.02), (-1.54, 1.98, DZ + 0.36), 0.01, black)
    rod('lamp_b', (-1.54, 1.98, DZ + 0.36), (-1.4, 1.86, DZ + 0.44), 0.01, black)
    cyl('lamp_head', 0.065, 0.1, (-1.36, 1.83, DZ + 0.41), cream, rot=(0.6, 0.0, 0.5), r2=0.03)
    ball('lamp_bulb', 0.025, (-1.35, 1.82, DZ + 0.39), warm_bulb)
    # checklists, a binder, mugs, a notebook
    sheet(-1.4, 1.64, DZ + 0.002, 0.21, 0.297, mode='flat', rot=0.35, lines=9)
    sheet(-1.34, 1.68, DZ + 0.006, 0.21, 0.297, mode='flat', rot=0.1, lines=9)
    box('binder', (0.3, 0.26, 0.045), (0.5, 2.0, DZ + 0.0225), blue, rot=(0, 0, 0.1), bevel=0.008)
    box('binder_pg', (0.28, 0.24, 0.03), (0.5, 2.0, DZ + 0.02), paper, rot=(0, 0, 0.1), bevel=0.002)
    box('notebook', (0.2, 0.28, 0.018), (-0.95, 1.66, DZ + 0.009), M('#e6dfcf', 0.7, kind='fabric'), rot=(0, 0, 0.25), bevel=0.005)
    box('pen', (0.14, 0.012, 0.012), (-0.85, 1.64, DZ + 0.024), red, rot=(0, 0, 0.9), bevel=0.003)
    mug(0.55, 1.62, DZ, M('#e9e6df', 0.35))
    mug(-0.2, 2.1, DZ, M('#4a6ba3', 0.35), r=0.038)
    tube('cab1', [(-0.4, 2.15, DZ), (-0.4, 2.2, DZ - 0.15), (-0.2, 2.2, 0.05)], 0.011, black, res=6)
R.group(g.objs, 'Thing_console')
box('tower', (0.2, 0.42, 0.42), (-1.2, 2.0, 0.22), cream, bevel=0.015)
box('tower_led', (0.01, 0.2, 0.01), (-1.2, 1.78, 0.38), led_g, bevel=0.002)

# ------------------------------------------------------------------------------------------------ the wall display (left wall)
WY, WZ, WW, WHt = 0.85, 1.6, 1.6, 0.9
with Grab() as g:
    box('wd_frame', (0.05, WW + 0.1, WHt + 0.1), (X0 + 0.03, WY, WZ), black, bevel=0.012)
    box('wd_mount', (0.03, 0.7, 0.4), (X0 + 0.015, WY, WZ), steel_d, bevel=0.01)
    R.screen('site-mission', WW, WHt, (X0 + 0.0575, WY, WZ), '+X', glow=2.0)
    box('wd_shelf', (0.1, 1.0, 0.025), (X0 + 0.05, WY, WZ - WHt / 2 - 0.12), birch, bevel=0.005)
    for i, (c, h_) in enumerate((('#e6dfcf', 0.2), ('#4a6ba3', 0.17), ('#e6dfcf', 0.15))):
        box('wd_book', (0.07, 0.04, h_), (X0 + 0.06, WY - 0.3 + 0.045 * i, WZ - WHt / 2 - 0.107 + h_ / 2), M(c, 0.7, kind='paper'), bevel=0.003)
R.group(g.objs, 'Thing_wall')

# ------------------------------------------------------------------------------------------------ the cork board (back wall, right)
BX, BZ, BW, BH = 1.75, 1.55, 1.3, 0.95
with Grab() as g:
    box('bd_frame', (BW + 0.08, 0.04, BH + 0.08), (BX, 2.23, BZ), birch_d, bevel=0.008)
    box('bd_cork', (BW, 0.02, BH), (BX, 2.215, BZ), cork, bevel=0.003)
    for ox, oz, w_, h_, k in ((-0.43, 0.0, 0.3, 0.42, 9), (-0.07, 0.02, 0.3, 0.42, 8), (0.28, 0.0, 0.3, 0.42, 9), (0.5, 0.2, 0.2, 0.28, 5)):
        sheet(BX + ox, 2.2, BZ + oz, w_, h_, mode='wall', lines=k)
        ball('pin', 0.011, (BX + ox, 2.195, BZ + oz + h_ / 2 - 0.02), red, scale=(1, 0.6, 1))
    # a printed route line over a map sheet: a plain sheet with a thin route
    box('bd_map', (0.34, 0.003, 0.24), (BX - 0.1, 2.2, BZ - 0.33), M('#d9d2bc', 0.9, kind='paper'), bevel=0.0005)
    for i, (a_, b_) in enumerate((((-0.14, -0.06), (-0.04, 0.02)), ((-0.04, 0.02), (0.06, -0.04)), ((0.06, -0.04), (0.14, 0.06)))):
        rod('route', (BX - 0.1 + a_[0], 2.196, BZ - 0.33 + a_[1]), (BX - 0.1 + b_[0], 2.196, BZ - 0.33 + b_[1]), 0.003, blue_d, 6)
    box('bd_note', (0.07, 0.003, 0.07), (BX + 0.35, 2.2, BZ - 0.3), M('#f2d45c', 0.9, kind='paper'), rot=(0, 0, 0.1), bevel=0.0005)
    box('bd_tray', (BW, 0.06, 0.03), (BX, 2.2, BZ - BH / 2 - 0.04), birch_d, bevel=0.005)
R.group(g.objs, 'Thing_board')

# ------------------------------------------------------------------------------------------------ support table (under the board)
sx, sy = 1.75, 1.95
box('sup_top', (1.4, 0.55, 0.035), (sx, sy, 0.7425), lam, bevel=0.01)
for ax_ in (-0.64, 0.64):
    for ay_ in (-0.22, 0.22):
        box('sup_leg', (0.04, 0.04, 0.725), (sx + ax_, sy + ay_, 0.3625), white, bevel=0.006)
box('sup_rail', (1.3, 0.03, 0.05), (sx, sy - 0.24, 0.66), white, bevel=0.006)
# a closed hardware case and an open one with foam
box('sc_base', (0.5, 0.34, 0.14), (sx - 0.4, sy + 0.05, 0.76 + 0.07), case_m, rot=(0, 0, 0.1), bevel=0.012)
box('sc_lid', (0.5, 0.34, 0.03), (sx - 0.4, sy + 0.05, 0.76 + 0.155), steel_d, rot=(0, 0, 0.1), bevel=0.006)
for k in (-0.18, 0.18):
    box('sc_latch', (0.04, 0.012, 0.035), (sx - 0.4 + k, sy - 0.12, 0.84), steel, rot=(0, 0, 0.1), bevel=0.003)
box('sc_handle', (0.14, 0.02, 0.025), (sx - 0.4, sy - 0.13, 0.84), black, rot=(0, 0, 0.1), bevel=0.006)
# the small display on a stand (Screen_island)
ix, iy = sx + 0.3, sy + 0.08
box('is_base', (0.22, 0.14, 0.012), (ix, iy, 0.76 + 0.006), steel_d, bevel=0.004)
box('is_neck', (0.04, 0.025, 0.14), (ix, iy + 0.04, 0.76 + 0.08), steel_d, bevel=0.004)
box('is_bez', (0.46, 0.025, 0.28), (ix, iy, 0.76 + 0.26), black, bevel=0.008)
si = R.wall_plane('Screen_island', 0.436, 0.25, (ix, iy - 0.0135, 0.76 + 0.26), '-Y',
                  M('#1b2330', 0.3, emit=1.2, image=os.path.join(SCR, 'island.webp')))
si['screen'] = 'island'
mug(sx + 0.62, sy - 0.1, 0.76, M('#e9e6df', 0.35))
box('sup_stack', (0.3, 0.22, 0.05), (sx + 0.55, sy + 0.1, 0.76 + 0.025), M('#5878ae', 0.7, kind='paper'), rot=(0, 0, -0.08), bevel=0.003)

# ------------------------------------------------------------------------------------------------ storage cabinet (left wall, under the wall display)
cy0, cy1 = 0.0, 1.7
box('cab_body', (0.42, cy1 - cy0, 0.5), (X0 + 0.22, (cy0 + cy1) / 2, 0.25), white, bevel=0.01)
box('cab_top', (0.44, cy1 - cy0 + 0.02, 0.03), (X0 + 0.23, (cy0 + cy1) / 2, 0.515), birch, bevel=0.008)
for i in range(3):
    yy = cy0 + 0.28 + i * 0.57
    box('cab_door', (0.015, 0.52, 0.42), (X0 + 0.435, yy, 0.25), cream, bevel=0.008)
    box('cab_h', (0.02, 0.1, 0.02), (X0 + 0.45, yy + 0.2, 0.35), steel, bevel=0.005)
# two cases on top, one tall
box('ct1_b', (0.34, 0.5, 0.18), (X0 + 0.25, 0.55, 0.53 + 0.09), case_m, rot=(0, 0, 0.08), bevel=0.012)
box('ct1_l', (0.34, 0.5, 0.025), (X0 + 0.25, 0.55, 0.53 + 0.1925), steel_d, rot=(0, 0, 0.08), bevel=0.006)
box('ct2_b', (0.3, 0.4, 0.14), (X0 + 0.27, 1.2, 0.53 + 0.07), cream, rot=(0, 0, -0.1), bevel=0.012)
box('ct2_l', (0.3, 0.4, 0.025), (X0 + 0.27, 1.2, 0.53 + 0.1525), steel, rot=(0, 0, -0.1), bevel=0.006)

# ------------------------------------------------------------------------------------------------ the work table (middle of the room)
TX, TY, TZ = 0.45, -0.45, 0.74
with Grab() as g:
    box('wt_top', (1.5, 0.8, 0.035), (TX, TY, TZ - 0.0175), lam, bevel=0.01)
    box('wt_edge', (1.5, 0.02, 0.04), (TX, TY - 0.39, TZ - 0.055), birch, bevel=0.004)
    for ax_ in (-0.68, 0.68):
        for ay_ in (-0.34, 0.34):
            box('wt_leg', (0.045, 0.045, TZ - 0.03), (TX + ax_, TY + ay_, (TZ - 0.03) / 2), white, bevel=0.006)
    box('wt_rail', (1.4, 0.03, 0.05), (TX, TY + 0.34, TZ - 0.1), white, bevel=0.006)
    # the open headset case: shell, foam with a cut-out, the headset in it
    cx_, cy_ = TX - 0.35, TY + 0.05
    box('hc_base', (0.5, 0.36, 0.08), (cx_, cy_, TZ + 0.04), case_m, rot=(0, 0, 0.1), bevel=0.02)
    box('hc_foam', (0.44, 0.3, 0.04), (cx_, cy_, TZ + 0.075), foam, rot=(0, 0, 0.1), bevel=0.004)
    box('hc_lid', (0.5, 0.03, 0.34), (cx_ - 0.03, cy_ + 0.26, TZ + 0.2), case_m, rot=(-0.28, 0, 0.1), bevel=0.012)
    box('hc_lidfoam', (0.44, 0.02, 0.28), (cx_ - 0.03, cy_ + 0.24, TZ + 0.195), foam, rot=(-0.28, 0, 0.1), bevel=0.004)
    for k in (-0.18, 0.18):
        box('hc_latch', (0.04, 0.012, 0.035), (cx_ + k, cy_ - 0.18, TZ + 0.05), steel, rot=(0, 0, 0.1), bevel=0.003)
    ball('hc_visor', 0.09, (cx_ - 0.01, cy_ - 0.01, TZ + 0.1), glass_t, scale=(1.2, 0.5, 0.35), rot=(0, 0, 0.1))
    torus('hc_ring', 0.085, 0.012, (cx_ - 0.01, cy_ + 0.03, TZ + 0.1), steel_d, seg=26)
    # checklists and a clipboard
    sheet(TX + 0.2, TY - 0.18, TZ + 0.002, 0.21, 0.297, mode='flat', rot=-0.3, lines=9)
    sheet(TX + 0.26, TY - 0.2, TZ + 0.006, 0.21, 0.297, mode='flat', rot=-0.15, lines=9)
    box('clip', (0.23, 0.32, 0.012), (TX + 0.58, TY - 0.2, TZ + 0.006), birch_d, rot=(0, 0, 0.2), bevel=0.003)
    sheet(TX + 0.58, TY - 0.2, TZ + 0.0125, 0.2, 0.28, mode='flat', rot=0.2, lines=8)
    mug(TX - 0.02, TY - 0.3, TZ, M('#4a6ba3', 0.35))
    mug(TX + 0.12, TY + 0.28, TZ, M('#e9e6df', 0.35), r=0.042)
laptop(TX + 0.25, TY + 0.2, TZ, 0.35, 'site-papers')
chair(0.0, -1.35, 0.0, m=chair_b)
chair(1.05, -1.3, 0.3, m=chair_m)
# the console chair, pushed back from the desk
chair(-0.7, 0.85, 0.25, m=chair_m)

# ------------------------------------------------------------------------------------------------ window (back wall, above the console)
wx, wz = 0.1, 2.15
box('win_frame', (1.7, 0.05, 0.62), (wx, 2.215, wz), trim, bevel=0.01)
box('win_glass', (1.6, 0.012, 0.52), (wx, 2.19, wz), sky_m, bevel=0).visible_shadow = False
for k in (-0.4, 0.0, 0.4):
    box('win_mull', (0.03, 0.04, 0.52), (wx + k, 2.19, wz), trim, bevel=0.004)
box('win_sill', (1.8, 0.1, 0.03), (wx, 2.17, wz - 0.33), cream, bevel=0.005)

# a framed NASA-blue wall clock by the door (plain round clock, no text)
cyl('clock', 0.14, 0.03, (X0 + 0.02, -0.15, 2.3), white, rot=(0, PI / 2, 0))
box('clock_h1', (0.01, 0.01, 0.1), (X0 + 0.045, -0.15, 2.34), dark, bevel=0.002)
box('clock_h2', (0.01, 0.07, 0.01), (X0 + 0.045, -0.12, 2.3), dark, bevel=0.002)

# ------------------------------------------------------------------------------------------------ light
tz = 2.62
K = float(os.environ.get('MISSION_KEY', '0.5'))
R.light('AREA', 'key', (0.1, 0.0, tz - 0.05), '#fff0dc', 130 * K, aim=(0, 0, -1), shape='RECTANGLE', size=3.4, size_y=2.8)
R.light('AREA', 'tube', (0.0, 1.7, tz - 0.06), '#fff0dc', 30 * K, aim=(0, 0, -1), shape='RECTANGLE', size=2.0, size_y=0.4)
R.light('AREA', 'window', (wx, 2.0, wz), '#fff3e2', 190 * K, aim=(0, -1, -0.45), shape='RECTANGLE', size=1.6, size_y=0.5)
R.light('SPOT', 'worklamp', (-1.36, 1.8, DZ + 0.36), '#ffd9a0', 70 * K, aim=(0.15, -0.25, -1.0), spot_size=math.radians(90), spot_blend=0.8, shadow_soft_size=0.06)
R.light('AREA', 'fill', (1.8, -1.6, 2.6), '#ffe6c8', 40 * K, aim=(-0.4, 0.5, -1), shape='SQUARE', size=2.6)

R.bake_room('mission', focus=(0.0, 0.8, 1.0), exposure=float(os.environ.get('ROOM_EXPO', '0.9')), sat=1.05,
            look='AgX - Base Contrast', edge_tint='#c9b79a', edge=0.6)
