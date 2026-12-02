"""interior_mission.py - the baked room behind the blue door: the student mission-control room (NASA SUITS spacesuit AR
display, Azimuth, Astronaut Scholarship). Output: world/rooms/mission/ (room.glb, baked.webp).

Run from the worktree root (through the lock wrapper):
    bash tools/blender-scripts/room_run.sh interior_mission.py draft
    bash tools/blender-scripts/room_run.sh interior_mission.py

Things: console (desk, three monitors, keyboard, AR headset on the desk), wall (the big display on the left wall),
board (the pinboard on the back wall). Exit: the door in the left wall. Pictures come from world/rooms/screens/.
"""
import math, os, sys, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import room_bake as R
from room_bake import mat, box, cyl, rod, ball, tube, plane, wall_plane, screen, light, turn, group

s = R.reset()
rnd = random.Random(29)
ACC = '#3f6fe0'
XL, XR, YF, YB = -2.5, 2.5, -2.25, 2.25

# ---------------------------------------------------------------- materials
plaster = mat('#33427c', 0.85, kind='plaster', scale=1.0)
plaster_hi = mat('#222d5c', 0.85, kind='plaster', scale=1.3)
floor_m = mat('#5a3a28', 0.55, kind='wood', scale=1.1)
slab_m = mat('#1c2027', 0.9, kind='concrete')
base_m = mat('#171b22', 0.6, kind='plastic')
desk_top = mat('#5d6577', 0.45, kind='plastic')
desk_body = mat('#2b313b', 0.55, kind='plastic')
metal = mat('#9aa3ae', 0.35, 0.9, kind='metal')
dmetal = mat('#3b424c', 0.4, 0.8, kind='metal')
black = mat('#12141a', 0.45, kind='plastic')
blk_gl = mat('#0b0d12', 0.15)
white = mat('#d8dce2', 0.5, kind='plastic')
fabric_d = mat('#222833', 0.95, kind='fabric', scale=1.0)
fabric_b = mat('#1f3a78', 0.95, kind='fabric')
rug_m = mat('#1e2f6a', 1.0, kind='carpet')
wood_m = mat('#6b4a30', 0.55, kind='wood', scale=1.2)
cork_m = mat('#92603e', 0.95, kind='paper', scale=2.0)
frame_m = mat('#c5cad2', 0.4, 0.8, kind='metal')
paper_m = mat('#e6e4dc', 0.9, kind='paper')
led_blue = mat(ACC, 0.4, emit=22.0)
led_green = mat('#43e08c', 0.4, emit=6.0)
led_amber = mat('#ffb04a', 0.4, emit=6.0)
warm_bulb = mat('#ffd9a0', 0.5, emit=25.0)
sky_m = mat('#4d7ae6', 0.5, emit=0.3)
mug_a = mat('#e9e6df', 0.35)
mug_b = mat('#c24a3a', 0.35)
mug_c = mat('#2a62c9', 0.35)
plant_g = mat('#2f6a3c', 0.8, kind='fabric', scale=0.6)
pot_m = mat('#a8714f', 0.7, kind='concrete', scale=3.0)
gold = mat('#c9a24a', 0.12, 1.0)
helm_w = mat('#e8eaee', 0.3)
orange = mat('#d9692a', 0.5, kind='plastic')
cable_k = mat('#101216', 0.6)
cable_b = mat('#2c4fb0', 0.6)
door_m = mat('#34415a', 0.5, kind='plastic')


def B(name, size, loc, m, rot=(0, 0, 0), bevel=0.008, segs=2):
    return box(name, size, loc, m, rot, bevel, segs)


# ---------------------------------------------------------------- shell
# floor slab: its cut edge shows on the open sides
slab = [B('floor', (5.3, 4.7, 0.14), (-0.05, 0.075, -0.07), floor_m, bevel=0.012),
        B('floor_cut', (5.34, 4.74, 0.05), (-0.05, 0.075, -0.145), slab_m, bevel=0.01)]
# back wall
B('wall_back', (5.3, 0.16, 2.8), (-0.05, 2.33, 1.4), plaster, bevel=0.012)
# left wall in pieces round the door (y -1.65..-0.75, 2.1 high)
B('wall_L1', (0.16, 0.6, 2.8), (-2.58, -1.95, 1.4), plaster, bevel=0.012)
B('wall_L2', (0.16, 3.15, 2.8), (-2.58, 0.825, 1.4), plaster, bevel=0.012)
B('wall_L3', (0.16, 0.9, 0.7), (-2.58, -1.2, 2.45), plaster, bevel=0.012)
# the corner post and wall caps stay inside the walls; skirting
B('skirt_back', (4.98, 0.03, 0.1), (0.0, 2.235, 0.05), base_m, bevel=0.006)
B('skirt_left', (0.03, 3.95, 0.1), (-2.485, 0.27, 0.05), base_m, bevel=0.006)
# a darker band along the lower wall, a lighter upper wall (panel line)
B('dado_back', (4.98, 0.02, 0.9), (0.0, 2.24, 0.55), plaster_hi, bevel=0.006)
B('dado_left', (0.02, 3.6, 0.9), (-2.49, 0.45, 0.55), plaster_hi, bevel=0.006)
B('rail_back', (4.98, 0.035, 0.04), (0.0, 2.23, 1.02), frame_m, bevel=0.004)
B('rail_left', (0.035, 3.6, 0.04), (-2.485, 0.45, 1.02), frame_m, bevel=0.004)
# a hidden lid keeps the light in
B('__ceil', (5.3, 4.7, 0.1), (-0.05, 0.075, 2.9), plaster)

# ---------------------------------------------------------------- the door (Exit)
door = []
door.append(B('door_leaf', (0.05, 0.86, 2.06), (-2.56, -1.2, 1.03), door_m, bevel=0.01))
door.append(B('door_inset1', (0.012, 0.6, 0.7), (-2.53, -1.2, 1.5), mat('#3d4c68', 0.5, kind='plastic'), bevel=0.004))
door.append(B('door_inset2', (0.012, 0.6, 0.7), (-2.53, -1.2, 0.6), mat('#3d4c68', 0.5, kind='plastic'), bevel=0.004))
door.append(cyl('handle_rose', 0.03, 0.02, (-2.525, -0.86, 1.0), metal, rot=(0, math.pi / 2, 0)))
door.append(rod('handle', (-2.51, -0.86, 1.0), (-2.45, -0.92, 1.0), 0.012, metal))
door.append(B('door_window', (0.014, 0.22, 0.5), (-2.53, -1.2, 1.78), mat('#6f9bff', 0.3, emit=0.8), bevel=0.003))
group(door, 'Exit')
B('frame_a', (0.1, 0.05, 2.12), (-2.56, -1.66, 1.06), frame_m, bevel=0.005)
B('frame_b', (0.1, 0.05, 2.12), (-2.56, -0.74, 1.06), frame_m, bevel=0.005)
B('frame_c', (0.1, 0.97, 0.05), (-2.56, -1.2, 2.1), frame_m, bevel=0.005)
# a green exit lamp over the door (a plain lit strip, no text)
B('exit_lamp', (0.05, 0.3, 0.07), (-2.5, -1.2, 2.3), led_green, bevel=0.01)
# coat hooks and a jacket by the door
B('hook_rail', (0.04, 0.5, 0.05), (-2.48, -0.45, 1.75), dmetal, bevel=0.004)
for i, hy in enumerate((-0.62, -0.45, -0.28)):
    rod('hook%d' % i, (-2.46, hy, 1.75), (-2.4, hy, 1.79), 0.008, metal)
B('jacket', (0.12, 0.34, 0.62), (-2.4, -0.45, 1.42), mat('#7a2c26', 0.95, kind='fabric'), bevel=0.04)
ball('lanyard', 0.04, (-2.4, -0.3, 1.66), mat('#e4e6ea', 0.6), scale=(0.5, 0.9, 1.2))


# ---------------------------------------------------------------- helpers
def monitor(name, x, y, z, rz, key, w=0.62, h=0.36, glow=2.0, stand=0.2):
    """A monitor facing -Y turned by rz about its foot; returns (parts, screen)."""
    p = [B(name + '_bezel', (w + 0.025, 0.035, h + 0.025), (x, y, z + stand + h / 2 + 0.03), black, bevel=0.01),
         B(name + '_back', (w * 0.55, 0.05, h * 0.7), (x, y + 0.035, z + stand + h / 2 + 0.03), dmetal, bevel=0.012),
         B(name + '_neck', (0.05, 0.03, stand + 0.04), (x, y + 0.045, z + (stand + 0.04) / 2 + 0.015), dmetal, bevel=0.005),
         cyl(name + '_foot', 0.11, 0.015, (x, y + 0.06, z + 0.0075), dmetal, bevel=0.003)]
    sc = screen(key, w, h, (x, y - 0.0185, z + stand + h / 2 + 0.03), '-Y', glow=glow)
    turn(p + [sc], rz, (x, y + 0.06, z))
    return p, sc


def chair(cx, cy, rz, z=0.0, m=fabric_d):
    """An office chair seen from above facing +Y, then turned by rz about its centre."""
    p = [B('seat', (0.5, 0.48, 0.09), (cx, cy, z + 0.48), m, bevel=0.04, segs=4),
         B('back', (0.46, 0.08, 0.55), (cx, cy - 0.27, z + 0.82), m, rot=(-0.12, 0, 0), bevel=0.045, segs=4),
         B('lumbar', (0.3, 0.05, 0.14), (cx, cy - 0.31, z + 0.6), black, rot=(-0.12, 0, 0), bevel=0.02),
         cyl('lift', 0.025, 0.36, (cx, cy, z + 0.28), metal),
         cyl('hub', 0.05, 0.05, (cx, cy, z + 0.1), black),
         B('armL', (0.05, 0.3, 0.035), (cx - 0.27, cy - 0.04, z + 0.68), black, bevel=0.012),
         B('armR', (0.05, 0.3, 0.035), (cx + 0.27, cy - 0.04, z + 0.68), black, bevel=0.012),
         B('armL_s', (0.03, 0.04, 0.17), (cx - 0.27, cy + 0.03, z + 0.6), black, bevel=0.006),
         B('armR_s', (0.03, 0.04, 0.17), (cx + 0.27, cy + 0.03, z + 0.6), black, bevel=0.006)]
    for k in range(5):
        a = k * 2 * math.pi / 5 + 0.3
        tip = (cx + 0.28 * math.cos(a), cy + 0.28 * math.sin(a), z + 0.06)
        p.append(rod('spoke', (cx, cy, z + 0.09), tip, 0.018, black))
        p.append(ball('caster', 0.032, (tip[0], tip[1], z + 0.032), black))
    turn(p, rz, (cx, cy, 0))
    return p


def mug(x, y, z, m, r=0.04, h=0.095):
    cyl('mug', r, h, (x, y, z + h / 2), m, bevel=0.003)
    tube('mug_h', [(x + r, y, z + h * 0.75), (x + r + 0.03, y, z + h * 0.6), (x + r, y, z + h * 0.3)], 0.006, m, res=3)


def papers(x, y, z, n, w=0.21, d=0.297, rot=0.0, m=None):
    for i in range(n):
        B('paper', (w, d, 0.002), (x + rnd.uniform(-0.01, 0.01), y + rnd.uniform(-0.01, 0.01), z + 0.001 + 0.0022 * i),
          m or paper_m, rot=(0, 0, rot + rnd.uniform(-0.08, 0.08)), bevel=0.0005)


# ---------------------------------------------------------------- the console desk (back wall)
DX0, DX1, DY0, DY1, DZ = -1.45, 1.15, 1.5, 2.2, 0.74
con = []
con.append(B('desk_top', (DX1 - DX0, DY1 - DY0, 0.04), ((DX0 + DX1) / 2, (DY0 + DY1) / 2, DZ - 0.02), desk_top, bevel=0.012))
con.append(B('desk_lip', (DX1 - DX0, 0.025, 0.05), ((DX0 + DX1) / 2, DY0 + 0.0125, DZ - 0.06), black, bevel=0.005))
con.append(B('desk_sideL', (0.04, DY1 - DY0 - 0.04, DZ - 0.04), (DX0 + 0.04, (DY0 + DY1) / 2 + 0.01, (DZ - 0.04) / 2), desk_body, bevel=0.008))
con.append(B('desk_back', (DX1 - DX0 - 0.1, 0.03, 0.4), ((DX0 + DX1) / 2, DY1 - 0.04, DZ - 0.25), desk_body, bevel=0.006))
# drawer unit right
con.append(B('drawers', (0.44, DY1 - DY0 - 0.04, DZ - 0.04), (DX1 - 0.26, (DY0 + DY1) / 2 + 0.01, (DZ - 0.04) / 2), desk_body, bevel=0.01))
for i in range(3):
    con.append(B('drawer_f', (0.4, 0.02, 0.19), (DX1 - 0.26, DY0 - 0.005, 0.1 + i * 0.205), mat('#343c49', 0.5, kind='plastic'), bevel=0.01))
    con.append(B('drawer_h', (0.14, 0.02, 0.018), (DX1 - 0.26, DY0 - 0.025, 0.14 + i * 0.205), metal, bevel=0.005))
# blue strip under the front lip
con.append(B('led_strip', (DX1 - DX0 - 0.1, 0.012, 0.012), ((DX0 + DX1) / 2, DY0 + 0.05, DZ - 0.052), led_blue, bevel=0.003))
# footrest bar and cable tray
con.append(rod('foot_bar', (DX0 + 0.1, DY0 + 0.18, 0.14), (DX1 - 0.5, DY0 + 0.18, 0.14), 0.014, metal))
# monitors: the middle one shows the mission page, the sides the island and the airfield
for nm, x, rz, key in (('monL', -0.82, -0.28, 'airfield'), ('monC', -0.12, 0.0, 'site-mission'), ('monR', 0.58, 0.28, 'town')):
    p, sc = monitor(nm, x, DY1 - 0.36, DZ, rz, key, w=0.62, h=0.36)
    con += p
# a small second-row monitor on an arm above the middle one
arm = [rod('arm_v', (-0.12, DY1 - 0.1, DZ), (-0.12, DY1 - 0.1, DZ + 0.82), 0.014, dmetal),
       B('arm_h', (0.03, 0.2, 0.03), (-0.12, DY1 - 0.2, DZ + 0.82), dmetal, bevel=0.005),
       B('arm_bezel', (0.5, 0.03, 0.3), (-0.12, DY1 - 0.32, DZ + 0.8), black, bevel=0.01)]
con += arm
con.append(wall_plane('Screen_arm', 0.475, 0.275, (-0.12, DY1 - 0.3365, DZ + 0.8), '-Y', mat('#1b2330', 0.3, emit=1.2, image=os.path.join(R.SCREENS, 'bullets.webp'))))
con[-1]['screen'] = 'bullets'
# keyboard, mouse, pad
con.append(B('keyboard', (0.44, 0.15, 0.02), (-0.12, 1.74, DZ + 0.01), black, rot=(0, 0, 0.04), bevel=0.008))
con.append(B('keys', (0.4, 0.11, 0.008), (-0.12, 1.74, DZ + 0.024), mat('#262b35', 0.5, kind='plastic'), rot=(0, 0, 0.04), bevel=0.003))
con.append(B('mouse_pad', (0.24, 0.2, 0.004), (0.3, 1.76, DZ + 0.002), mat('#1a2f66', 0.9, kind='fabric'), bevel=0.001))
con.append(ball('mouse', 0.032, (0.3, 1.76, DZ + 0.016), black, scale=(0.9, 1.4, 0.55)))
# mission control mixer / button box left
con.append(B('btnbox', (0.3, 0.14, 0.04), (-1.18, 1.78, DZ + 0.02), dmetal, rot=(0, 0, -0.1), bevel=0.008))
for i in range(6):
    con.append(cyl('btn', 0.014, 0.012, (-1.28 + 0.037 * i, 1.78 + 0.02 * (i % 2) - 0.012, DZ + 0.046), [orange, led_blue, led_green][i % 3], bevel=0.002))
# AR headset on a little stand on the desk, right of the keyboard
hx, hy = 0.82, 1.7
con.append(cyl('ar_base', 0.09, 0.016, (hx, hy, DZ + 0.008), dmetal))
con.append(cyl('ar_pole', 0.012, 0.22, (hx, hy, DZ + 0.12), metal))
con.append(ball('ar_head', 0.07, (hx, hy, DZ + 0.31), black, scale=(1.0, 1.1, 0.5)))
con.append(tube('ar_band', [(hx - 0.1, hy - 0.02, DZ + 0.3), (hx - 0.1, hy + 0.1, DZ + 0.33), (hx, hy + 0.15, DZ + 0.34), (hx + 0.1, hy + 0.1, DZ + 0.33), (hx + 0.1, hy - 0.02, DZ + 0.3), (hx, hy - 0.1, DZ + 0.28)], 0.014, black, closed=True))
vis = ball('ar_visor', 0.1, (hx, hy - 0.07, DZ + 0.29), mat('#3a6df0', 0.1, 0.5, emit=1.2), scale=(1.1, 0.35, 0.42))
con.append(vis)
con.append(ball('ar_glint', 0.012, (hx + 0.06, hy - 0.11, DZ + 0.3), led_blue))
# desk lamp (warm) on the left
con.append(cyl('lamp_base', 0.07, 0.02, (-1.3, 2.05, DZ + 0.01), black))
con.append(rod('lamp_a', (-1.3, 2.05, DZ + 0.02), (-1.22, 1.98, DZ + 0.36), 0.01, black))
con.append(rod('lamp_b', (-1.22, 1.98, DZ + 0.36), (-1.05, 1.88, DZ + 0.46), 0.01, black))
con.append(cyl('lamp_head', 0.065, 0.1, (-1.0, 1.85, DZ + 0.43), black, rot=(0.6, 0.0, 0.5), r2=0.03))
con.append(ball('lamp_bulb', 0.025, (-0.99, 1.84, DZ + 0.4), warm_bulb))
light('SPOT', 'lamp_spot', (-1.0, 1.8, DZ + 0.36), '#ff9a48', 420, aim=(0.15, -0.25, -1.0), spot_size=math.radians(85), spot_blend=0.6, shadow_soft_size=0.04)
# mugs, notebook, papers, headphones
mug(0.98, 1.62, DZ, mug_b)
mug(-1.38, 1.62, DZ, mug_a, r=0.042)
mug(0.48, 2.12, DZ, mug_c, r=0.038)
con.append(B('notebook', (0.21, 0.29, 0.02), (0.58, 1.66, DZ + 0.01), mat('#233a73', 0.7, kind='fabric'), rot=(0, 0, 0.3), bevel=0.006))
papers(-0.72, 1.62, DZ, 5, rot=0.5)
con.append(B('pen', (0.14, 0.012, 0.012), (0.42, 1.62, DZ + 0.026), orange, rot=(0, 0, 0.9), bevel=0.003))
con.append(tube('headphones', [(-0.5, 1.64, DZ + 0.012), (-0.52, 1.64, DZ + 0.12), (-0.62, 1.64, DZ + 0.15), (-0.72, 1.64, DZ + 0.12), (-0.74, 1.64, DZ + 0.012)], 0.01, black))
con.append(cyl('cup_l', 0.04, 0.03, (-0.5, 1.64, DZ + 0.02), black))
con.append(cyl('cup_r', 0.04, 0.03, (-0.74, 1.64, DZ + 0.02), black))
# cables over the back edge to the floor
con.append(tube('cab1', [(-0.1, 2.13, DZ), (-0.1, 2.2, DZ - 0.15), (-0.2, 2.2, 0.05), (0.2, 2.0, 0.012), (0.9, 1.4, 0.012)], 0.012, cable_k, res=6))
con.append(tube('cab2', [(0.6, 2.13, DZ), (0.62, 2.2, DZ - 0.15), (0.7, 2.18, 0.05), (1.1, 1.8, 0.012), (1.6, 1.3, 0.012)], 0.01, cable_b, res=6))
group(con, 'Thing_console')

# a tower under the desk (not part of the clickable group, to keep it simple)
B('tower', (0.2, 0.42, 0.42), (-0.5, 2.0, 0.22), black, bevel=0.015)
B('tower_led', (0.01, 0.2, 0.01), (-0.5, 1.78, 0.38), led_blue, bevel=0.002)

# ---------------------------------------------------------------- the big wall display (left wall)
wd = []
wd.append(B('wd_frame', (0.06, 1.86, 1.1), (-2.455, 0.7, 1.55), black, bevel=0.012))
wd.append(B('wd_mount', (0.05, 0.9, 0.5), (-2.475, 0.7, 1.55), dmetal, bevel=0.01))
sc = wall_plane('Screen_island', 1.78, 1.02, (-2.424, 0.7, 1.55), '+X', mat('#1b2330', 0.3, emit=2.2, image=os.path.join(R.SCREENS, 'island.webp')))
sc['screen'] = 'island'
wd.append(B('wd_shelf', (0.08, 1.2, 0.025), (-2.44, 0.7, 0.98), dmetal, bevel=0.005))
group(wd, 'Thing_wall')
light('AREA', 'wall_glow', (-2.0, 0.7, 1.55), '#6a5cff', 360, aim=(1, 0, -0.1), shape='RECTANGLE', size=1.78, size_y=1.02)

# ---------------------------------------------------------------- the pinboard (back wall, right)
bd = []
BX, BZ, BW, BH = 1.78, 1.5, 1.2, 0.95
bd.append(B('board_frame', (BW + 0.08, 0.04, BH + 0.08), (BX, 2.23, BZ), frame_m, bevel=0.008))
bd.append(B('board_cork', (BW, 0.02, BH), (BX, 2.215, BZ), cork_m, bevel=0.003))
prints = [('site-research', 0.34, 0.24, -0.34, 0.21, 0.03), ('site-honors', 0.3, 0.2, 0.0, 0.25, -0.04),
          ('cs37', 0.28, 0.2, 0.34, 0.2, 0.06), ('site-papers', 0.3, 0.2, -0.3, -0.12, -0.03),
          ('plaza', 0.34, 0.23, 0.08, -0.15, 0.05), ('matcher', 0.22, 0.16, 0.42, -0.14, -0.05)]
for k, w, h, ox, oz, rz in prints:
    p = screen(k, w, h, (BX + ox, 2.2, BZ + oz), '-Y', glow=0.25)
    turn([p], rz, (BX + ox, 2.2, BZ + oz))
    # a pin
    bd.append(ball('pin', 0.011, (BX + ox, 2.195, BZ + oz + h / 2 - 0.02), [mug_b, led_blue, led_amber][len(bd) % 3], scale=(1, 0.6, 1)))
# a string line of red thread between prints
bd.append(tube('thread', [(BX - 0.34, 2.19, BZ + 0.2), (BX, 2.19, BZ + 0.02), (BX + 0.34, 2.19, BZ + 0.18)], 0.003, mug_b, res=4))
# sticky notes (plain colours)
for i, (ox, oz, c) in enumerate(((-0.52, 0.34, '#f2d45c'), (0.5, 0.36, '#f08aa0'), (-0.52, -0.3, '#7ad6a0'), (0.52, -0.35, '#f2d45c'))):
    bd.append(B('note', (0.07, 0.003, 0.07), (BX + ox, 2.2, BZ + oz), mat(c, 0.9, kind='paper'), rot=(0, 0, rnd.uniform(-0.2, 0.2)), bevel=0.0005))
bd.append(B('board_tray', (BW, 0.06, 0.03), (BX, 2.2, BZ - BH / 2 - 0.04), frame_m, bevel=0.005))
group(bd, 'Thing_board')

# ---------------------------------------------------------------- credenza under the board
B('cred', (1.1, 0.42, 0.7), (1.8, 2.0, 0.37), desk_body, bevel=0.012)
B('cred_top', (1.14, 0.46, 0.03), (1.8, 2.0, 0.745), desk_top, bevel=0.01)
for i in range(2):
    B('cred_door', (0.52, 0.02, 0.56), (1.53 + 0.54 * i, 1.78, 0.37), mat('#343c49', 0.5, kind='plastic'), bevel=0.008)
    B('cred_h', (0.02, 0.02, 0.14), (1.78 + 0.31 * i, 1.765, 0.37), metal, bevel=0.004)
    B('cred_panel', (0.44, 0.008, 0.48), (1.53 + 0.54 * i, 1.768, 0.37), mat('#2a3140', 0.5, kind='plastic'), bevel=0.006)
for fx in (1.35, 2.25):
    B('cred_foot', (0.06, 0.06, 0.03), (fx, 1.85, 0.015), black, bevel=0.005)
    B('cred_foot', (0.06, 0.06, 0.03), (fx, 2.18, 0.015), black, bevel=0.005)
# printer, plant, mugs, a stack of folders
B('printer', (0.4, 0.3, 0.18), (1.5, 2.02, 0.84), white, bevel=0.02)
B('printer_tray', (0.3, 0.2, 0.01), (1.5, 1.87, 0.79), dmetal, rot=(0.1, 0, 0), bevel=0.003)
B('printer_lid', (0.38, 0.28, 0.02), (1.5, 2.02, 0.94), mat('#c4c8d0', 0.4, kind='plastic'), bevel=0.01)
B('printer_slot', (0.3, 0.01, 0.02), (1.5, 1.87, 0.86), black, bevel=0.003)
for vx in range(5):
    B('printer_vent', (0.012, 0.012, 0.07), (1.35 + 0.02 * vx, 1.865, 0.82), black, bevel=0.002)
B('printer_led', (0.03, 0.005, 0.01), (1.62, 1.87, 0.9), led_green, bevel=0.002)
cyl('pot', 0.08, 0.14, (2.12, 2.0, 0.83), pot_m, r2=0.06)
for i in range(7):
    a = i * 0.9
    ball('leaf', 0.07, (2.12 + 0.07 * math.cos(a), 2.0 + 0.07 * math.sin(a), 0.98 + 0.05 * (i % 3)), plant_g, scale=(0.7, 0.45, 1.5), rot=(0.3 * math.cos(a), 0.3 * math.sin(a), a))
mug(1.85, 1.95, 0.76, mug_a)
for i, c in enumerate(('#2f5fc4', '#d9d4c4', '#3a4a66')):
    B('folder', (0.3, 0.22, 0.03), (1.9, 1.9, 0.775 + 0.032 * i), mat(c, 0.7, kind='paper'), rot=(0, 0, 0.12 * i - 0.1), bevel=0.003)

# ---------------------------------------------------------------- slit window above the console (practical fill)
B('win_frame', (2.0, 0.05, 0.55), (-0.1, 2.215, 2.2), black, bevel=0.01)
plane('win_glass', 1.9, 0.45, (-0.1, 2.185, 2.2), (math.pi / 2, 0, math.pi), sky_m)
B('win_mullion', (0.03, 0.04, 0.5), (-0.1, 2.19, 2.2), black, bevel=0.004)
B('win_mullion2', (0.03, 0.04, 0.5), (-0.6, 2.19, 2.2), black, bevel=0.004)
B('win_mullion3', (0.03, 0.04, 0.5), (0.4, 2.19, 2.2), black, bevel=0.004)
light('AREA', 'win_light', (-0.1, 2.0, 2.2), '#6d95ff', 90, aim=(0, -1, -0.45), shape='RECTANGLE', size=1.9, size_y=0.45)

# ---------------------------------------------------------------- helmet mock-up on a wall shelf (above the left corner)
B('shelf', (0.9, 0.3, 0.035), (-1.95, 2.08, 1.55), wood_m, bevel=0.008)
B('bracketA', (0.025, 0.24, 0.16), (-2.3, 2.1, 1.46), dmetal, bevel=0.004)
B('bracketB', (0.025, 0.24, 0.16), (-1.6, 2.1, 1.46), dmetal, bevel=0.004)
hel = [ball('helmet', 0.185, (-1.95, 2.05, 1.77), helm_w, scale=(1, 1.05, 1.05)),
       cyl('neck_ring', 0.15, 0.04, (-1.95, 2.05, 1.58), metal),
       ball('helmet_visor', 0.16, (-1.95, 1.95, 1.78), mat('#b78a2c', 0.08, 1.0), scale=(0.95, 0.65, 0.68)),
       B('helmet_port', (0.04, 0.04, 0.06), (-1.77, 2.06, 1.76), dmetal, bevel=0.008),
       ball('helmet_cam', 0.018, (-1.95, 1.87, 1.93), black)]
turn(hel, 0.55, (-1.95, 2.05, 0))
# books and a model rocket on the shelf
for i, (c, w, h) in enumerate((('#2f5fc4', 0.04, 0.26), ('#d9d4c4', 0.05, 0.22), ('#8d3a30', 0.035, 0.24), ('#3a4a66', 0.045, 0.2))):
    B('book', (w, 0.18, h), (-2.4 + 0.05 * i, 2.1, 1.57 + h / 2), mat(c, 0.7, kind='paper'), rot=(0, 0, 0.0), bevel=0.003)
# second shelf: boxes
B('shelf2', (0.9, 0.3, 0.035), (-1.95, 2.08, 1.15), wood_m, bevel=0.008)
for i, (c, w, h) in enumerate((('#c9a24a', 0.22, 0.14), ('#2a62c9', 0.18, 0.18), ('#d9d4c4', 0.2, 0.1))):
    B('box_s', (w, 0.2, h), (-2.3 + 0.28 * i, 2.1, 1.17 + h / 2), mat(c, 0.7, kind='paper'), rot=(0, 0, 0.05 * i), bevel=0.006)
# the flag-ish patch: a flat blue disc and a red stripe on the wall by the door
cyl('patch', 0.14, 0.012, (-2.485, -0.1 + 0.0, 2.25), mat(ACC, 0.7, kind='fabric'), rot=(0, math.pi / 2, 0))

# ---------------------------------------------------------------- floor: rug, chairs, lamp, cases, cables
B('rug', (2.4, 1.7, 0.012), (0.55, 0.05, 0.006), rug_m, rot=(0, 0, 0.12), bevel=0.004)
B('rug_edge', (2.4, 0.04, 0.014), (0.6, 0.9, 0.007), mat(ACC, 0.9, kind='fabric'), rot=(0, 0, 0.12), bevel=0.003)
# chair at the console, pushed back and turned
chair(-0.35, 0.95, 0.42, m=fabric_d)
# a second chair pulled out near the middle
chair(1.35, -0.1, -2.2, m=fabric_b)
# floor lamp (warm), right side, back of the open space
B('lamp_f_base', (0.26, 0.26, 0.025), (2.25, 1.1, 0.0125), black, bevel=0.006)
cyl('lamp_f_pole', 0.012, 1.55, (2.25, 1.1, 0.8), black)
cyl('lamp_f_shade', 0.14, 0.2, (2.25, 1.1, 1.62), mat('#f2dcc0', 0.9, emit=2.5), r2=0.1)
ball('lamp_f_bulb', 0.04, (2.25, 1.1, 1.62), warm_bulb)
light('POINT', 'floor_lamp', (2.2, 1.0, 1.3), '#ff9a50', 300, shadow_soft_size=0.06)
# flight cases at the left wall, one open
B('case1', (0.5, 0.36, 0.3), (-2.15, 0.15, 0.15), mat('#252c38', 0.5, kind='plastic'), rot=(0, 0, 0.1), bevel=0.012)
B('case1_lid', (0.5, 0.36, 0.02), (-2.15, 0.15, 0.31), dmetal, rot=(0, 0, 0.1), bevel=0.006)
for cxo in (-0.2, 0.2):
    B('case_corner', (0.04, 0.38, 0.32), (-2.15 + cxo, 0.15, 0.16), metal, rot=(0, 0, 0.1), bevel=0.004)
B('case_handle', (0.14, 0.02, 0.025), (-2.15, -0.04, 0.2), black, rot=(0, 0, 0.1), bevel=0.006)
B('case2', (0.46, 0.34, 0.26), (-2.12, 0.55, 0.13), mat('#2a3a5c', 0.5, kind='plastic'), rot=(0, 0, -0.06), bevel=0.012)
B('case2_lid', (0.46, 0.34, 0.02), (-2.12, 0.55, 0.27), dmetal, rot=(0, 0, -0.06), bevel=0.006)
B('case3', (0.42, 0.3, 0.2), (-2.1, 0.5, 0.38), mat('#e4e6ea', 0.5, kind='plastic'), rot=(0, 0, 0.3), bevel=0.012)
for ox in (-0.14, 0.0, 0.14):
    B('latch', (0.03, 0.01, 0.03), (-2.12 + ox, 0.37, 0.14), metal, bevel=0.003)
# a helmet bag / duffel and a water bottle
ball('duffel', 0.17, (-1.3, 0.35, 0.17), mat('#1c2c52', 0.9, kind='fabric'), scale=(1.4, 0.9, 0.9), rot=(0, 0, 0.5))
tube('duffel_strap', [(-1.42, 0.28, 0.2), (-1.3, 0.3, 0.34), (-1.18, 0.4, 0.2)], 0.012, black, res=5)
B('duffel_zip', (0.3, 0.012, 0.012), (-1.3, 0.35, 0.3), metal, rot=(0, 0, 0.5), bevel=0.003)
cyl('bottle', 0.035, 0.22, (-1.0, 0.1, 0.11), mat('#2f8ad6', 0.2))
# bin
cyl('bin', 0.15, 0.32, (0.95, 1.2, 0.16), black, r2=0.17)
cyl('bin_rim', 0.175, 0.025, (0.95, 1.2, 0.325), mat('#2a2f3a', 0.5, kind='plastic'))
cyl('bin_band', 0.162, 0.02, (0.95, 1.2, 0.2), dmetal)
# waste on the floor: crumpled paper
for i in range(3):
    ball('crumple', 0.045, (0.85 + 0.12 * i, 1.0 - 0.05 * i, 0.04), paper_m, scale=(1, 0.9, 0.8), rot=(i, 0.4 * i, 0.2))
# floor cables
tube('cab3', [(0.9, 1.4, 0.012), (1.0, 0.8, 0.012), (0.7, 0.2, 0.012), (0.9, -0.5, 0.012), (1.5, -0.9, 0.012)], 0.011, cable_k, res=6)
tube('cab4', [(1.6, 1.3, 0.012), (1.8, 0.6, 0.012), (1.65, 0.1, 0.012), (1.2, -0.3, 0.012)], 0.01, cable_b, res=6)
# low table and a bean stool, left of the rug
cyl('ct_top', 0.32, 0.04, (-0.95, -0.7, 0.4), wood_m, bevel=0.01)
for k in range(3):
    a = k * 2.094 + 0.4
    rod('ct_leg', (-0.95 + 0.2 * math.cos(a), -0.7 + 0.2 * math.sin(a), 0.0), (-0.95 + 0.26 * math.cos(a), -0.7 + 0.26 * math.sin(a), 0.4), 0.014, dmetal)
mug(-0.85, -0.65, 0.42, mug_b)
B('ct_book', (0.2, 0.27, 0.03), (-1.05, -0.78, 0.435), mat('#2f5fc4', 0.7, kind='paper'), rot=(0, 0, 0.5), bevel=0.004)
B('ct_book2', (0.18, 0.24, 0.025), (-1.04, -0.77, 0.462), mat('#d9d4c4', 0.7, kind='paper'), rot=(0, 0, 0.3), bevel=0.004)
ball('stool', 0.2, (-0.3, -1.2, 0.16), mat('#a8362a', 0.9, kind='fabric'), scale=(1, 1, 0.8))
cyl('stool_cap', 0.05, 0.02, (-0.3, -1.2, 0.315), mat('#6e1f18', 0.9, kind='fabric'))
cyl('stool_seam', 0.205, 0.01, (-0.3, -1.2, 0.16), mat('#6e1f18', 0.9, kind='fabric'))
cyl('plant_pot2', 0.1, 0.22, (2.15, -0.7, 0.11), pot_m, r2=0.08)
for i in range(9):
    a = i * 0.7
    ball('leaf2', 0.09, (2.15 + 0.1 * math.cos(a), -0.7 + 0.1 * math.sin(a), 0.4 + 0.07 * (i % 4)), plant_g, scale=(0.6, 0.4, 1.8), rot=(0.4 * math.cos(a), 0.4 * math.sin(a), a))
# a small side table front right with a laptop (low, so it never hides the console)
B('side_top', (0.5, 0.4, 0.03), (1.5, -1.45, 0.48), desk_top, bevel=0.01)
for sx in (-0.2, 0.2):
    for sy in (-0.15, 0.15):
        rod('side_leg', (1.5 + sx, -1.45 + sy, 0.0), (1.5 + sx, -1.45 + sy, 0.47), 0.013, dmetal)
B('lap_base', (0.32, 0.22, 0.015), (1.5, -1.42, 0.5), dmetal, rot=(0, 0, 0.4), bevel=0.006)
lap_lid = B('lap_lid', (0.32, 0.012, 0.21), (1.5, -1.3, 0.62), black, rot=(-0.1, 0, 0.4), bevel=0.006)
mug(1.7, -1.55, 0.495, mug_c)

# ---------------------------------------------------------------- lights
light('AREA', 'fill', (0.0, 0.2, 2.75), '#7088d8', 90, aim=(0.1, 0.0, -1.0), shape='RECTANGLE', size=3.5, size_y=3.0)
light('POINT', 'strip_glow', (0.0, 1.6, 0.6), ACC, 90, shadow_soft_size=0.3)
light('POINT', 'door_glow', (-2.3, -1.2, 2.3), '#43e08c', 6, shadow_soft_size=0.1)
light('SPOT', 'key', (3.0, -2.6, 2.6), '#7f95c8', 60, aim=(-0.65, 0.55, -0.55), spot_size=math.radians(70), spot_blend=0.8, shadow_soft_size=0.4)

R.bake_room('mission', focus=(0.0, 0.8, 1.0), exposure=float(os.environ.get('ROOM_EXPO', '1.35')),
              look='AgX - Punchy', sat=1.1, edge_tint='#4a5aa0', edge=0.7)
