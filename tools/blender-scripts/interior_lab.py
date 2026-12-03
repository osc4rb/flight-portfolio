"""interior_lab.py - the RF lab (door 'lab'): a university RF research bench for ADS-B and satellite navigation.

    bash tools/blender-scripts/room_run.sh interior_lab.py [draft]

Writes world/rooms/lab/room.glb + baked.webp through room_bake.py.
One story: a receive bench. The monitor on the back-wall bench shows the lab page; two SDR receivers with a 1090 MHz
filter and an LNA sit beside it, their coax running up to an ADS-B collinear antenna in the window. A small open
equipment rack on the left wall holds the ADS-B receiver chain (filter, LNA, SDR, Raspberry Pi, switch). A whiteboard
holds the satellite-navigation work (four satellites, one receiver, range lines). A second table has a GNSS patch
antenna, a laptop, a handheld analyser and a tray of SMA filters and attenuators.
Light: one soft warm key (ceiling panel), daylight through the window, one desk lamp. No coloured pools.
Nodes: Thing_monitor (bench, monitor), Thing_rack (rack chain), Thing_board (whiteboard), Exit (door, left wall),
Focus, Screen_site-lab (monitor), Screen_site-research (laptop), Static.
References (setups; no photo was viewed, props follow these descriptions of the real ADS-B receiver chain):
  https://web.stanford.edu/~pauly/ee179/Lab7.html  (RTL-SDR ADS-B lab bench: dongle, antenna, host computer)
  https://www.ideals.illinois.edu/items/47640/bitstreams/139976/data.pdf  (1090 MHz receive chain: filter, LNA, receiver)
  https://digikogu.taltech.ee/en/Download/d7d63adf-0154-4b88-b3aa-4d191e0c29d5  (SDR board ADS-B receiver)
"""
import bpy, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R  # noqa: E402

PI = math.pi
R.reset()
_bg = bpy.context.scene.world.node_tree.nodes['Background']
_bg.inputs[0].default_value = R.lin('#f3e2c8')
_bg.inputs[1].default_value = float(os.environ.get('LAB_FILL', '0.3'))
_turn = R.turn


def _tn(objs, rz, pivot=(0, 0, 0)):
    bpy.context.view_layer.update()
    return _turn(objs, rz, pivot)


R.turn = _tn
M = R.mat

# ---------------------------------------------------------------- materials (no metal: the bake has no glossy pass)
wall_b = M('#eadcc0', 0.9, kind='plaster', scale=1.0)
wall_l = M('#c8785c', 0.9, kind='plaster', scale=1.0)
cap_m = M('#f1e9da', 0.8)
slab_m = M('#cfc6b4', 0.9, kind='concrete', scale=0.8)
floor_m = M('#d6ab74', 0.7, kind='plastic')
seam = M('#a98350', 0.8)
skirt = M('#f4ece0', 0.6)
desk_m = M('#dcb27a', 0.6, kind='wood', scale=1.3)
desk_d = M('#b98b55', 0.65, kind='wood', scale=1.3)
steel = M('#b4bac1', 0.45)
steel_d = M('#6c727a', 0.5)
black = M('#1e2024', 0.5, kind='plastic')
cream = M('#ece4d4', 0.55, kind='plastic')
white = M('#f2efe7', 0.45, kind='plastic')
grey_pl = M('#8a8f96', 0.5, kind='plastic')
paper = M('#f4efe2', 0.9, kind='paper')
wb_m = M('#f7f6f1', 0.3, kind='plastic')
frame_m = M('#9a9ea4', 0.5)
coax = M('#25272b', 0.5, kind='plastic')
coax_w = M('#e5dfd0', 0.5, kind='plastic')
gold = M('#e0bd62', 0.35)
pcb = M('#1f8a55', 0.4)
rack_m = M('#c9cdd2', 0.5)
alu = M('#cfd3d8', 0.4)
orange = M('#f0792a', 0.5)
blue = M('#3e73b8', 0.5, kind='plastic')
ink_b = M('#2a5fb0', 0.4)
ink_r = M('#c8402e', 0.4)
ink_k = M('#26282c', 0.4)
green_led = M('#5cff6b', 0.4, emit=5.0)
amber_led = M('#ffae3a', 0.4, emit=5.0)
sky = M('#cfe3ee', 1.0, emit=2.2, emit_color='#cfe3ee')
roofs = M('#b98a68', 1.0, emit=0.9, emit_color='#b98a68')
roofs2 = M('#e0d3bb', 1.0, emit=1.4, emit_color='#e0d3bb')
fab = M('#8f9a8a', 0.98, kind='fabric')


class cap:
    def __enter__(self):
        self.before = set(bpy.context.scene.objects); self.objs = []; return self

    def __exit__(self, *a):
        self.objs = [o for o in bpy.context.scene.objects if o not in self.before and o.type == 'MESH']


def B(size, loc, m, rot=(0, 0, 0), bev=0.008):
    return R.box('b', size, loc, m, rot, bevel=min(bev, min(size) * 0.45), segs=2)


def C(r, d, loc, m, rot=(0, 0, 0), v=20, bev=0.003, r2=None):
    return R.cyl('c', r, d, loc, m, rot, v, bevel=min(bev, r * 0.4), r2=r2)


XR = (0, PI / 2, 0)
YR = (PI / 2, 0, 0)

# ---------------------------------------------------------------- shell
X0, X1, Y0, Y1, T, H = -2.5, 2.5, -2.25, 2.25, 0.15, 2.8
B((X1 - X0 + T + 0.04, Y1 - Y0 + T + 0.04, 0.13), ((X0 - T + X1) / 2, (Y0 + Y1 + T) / 2, -0.065), slab_m, bev=0.012)
B((X1 - X0 - 0.02, Y1 - Y0 - 0.02, 0.02), (0, 0, 0.0), floor_m, bev=0.002)
for k in range(1, 18):
    B((5.0, 0.008, 0.002), (0, Y0 + k * 4.5 / 18, 0.021), seam, bev=0)
WX0, WX1, WZ0, WZ1 = 1.2, 2.3, 1.0, 2.2
DY0, DY1, DH = -1.7, -0.75, 2.05
for a, b, z0, z1 in [(X0 - T, WX0, 0, H), (WX1, X1, 0, H), (WX0, WX1, 0, WZ0), (WX0, WX1, WZ1, H)]:
    B((b - a, T, z1 - z0), ((a + b) / 2, Y1 + T / 2, (z0 + z1) / 2), wall_b, bev=0.004)
    B((b - a - 0.01, 0.02, z1 - z0 - 0.01), ((a + b) / 2, Y1 - 0.008, (z0 + z1) / 2), wall_b, bev=0.002)
for a, b, z0, z1 in [(Y0, DY0, 0, H), (DY1, Y1, 0, H), (DY0, DY1, DH, H)]:
    B((T, b - a, z1 - z0), (X0 - T / 2, (a + b) / 2, (z0 + z1) / 2), wall_l, bev=0.004)
    B((0.02, b - a - 0.01, z1 - z0 - 0.01), (X0 + 0.008, (a + b) / 2, (z0 + z1) / 2), wall_l, bev=0.002)
B((X1 - X0 + T + 0.02, T + 0.02, 0.035), ((X0 - T + X1) / 2, Y1 + T / 2, H + 0.0175), cap_m, bev=0.006)
B((T + 0.02, Y1 - Y0, 0.035), (X0 - T / 2, (Y0 + Y1) / 2, H + 0.0175), cap_m, bev=0.006)
B((X1 - X0, 0.018, 0.09), (0, Y1 - 0.009, 0.065), skirt, bev=0.003)
for a, b in ((Y0, DY0), (DY1, Y1)):
    B((0.018, b - a, 0.09), (X0 + 0.009, (a + b) / 2, 0.065), skirt, bev=0.003)
hid = M('#efe6d6', 0.9)
B((5.4, 4.9, 0.05), (0, 0, H + 0.05), hid).name = '__ceil'
B((0.05, 4.9, H), (X1 + 0.05, 0, H / 2), hid).name = '__side'
B((5.4, 0.05, H), (0, Y0 - 0.05, H / 2), hid).name = '__front'

# ---------------------------------------------------------------- window (daylight), frame, sill
cx, cz = (WX0 + WX1) / 2, (WZ0 + WZ1) / 2
R.wall_plane('sky', WX1 - WX0, WZ1 - WZ0, (cx, Y1 + 0.06, cz), '-Y', sky)
R.wall_plane('roof', WX1 - WX0, 0.14, (cx, Y1 + 0.059, WZ0 + 0.08), '-Y', roofs)
R.wall_plane('roof', 0.5, 0.2, (cx - 0.2, Y1 + 0.059, WZ0 + 0.1), '-Y', roofs2)
for sz, lo in (((WX1 - WX0 + 0.1, 0.07, 0.05), (cx, Y1 - 0.03, WZ1 + 0.015)), ((WX1 - WX0 + 0.1, 0.07, 0.05), (cx, Y1 - 0.03, WZ0 - 0.005)),
               ((0.05, 0.07, WZ1 - WZ0), (WX0, Y1 - 0.03, cz)), ((0.05, 0.07, WZ1 - WZ0), (WX1, Y1 - 0.03, cz)),
               ((0.035, 0.05, WZ1 - WZ0), (cx, Y1 - 0.02, cz))):
    B(sz, lo, white, bev=0.004)
B((WX1 - WX0 + 0.22, 0.2, 0.04), (cx, Y1 - 0.09, WZ0 - 0.03), desk_d, bev=0.006)
# ADS-B collinear antenna on the sill, coax lead up the wall to the roof
AX, AY = 1.5, Y1 - 0.1
with cap():
    C(0.04, 0.05, (AX, AY, WZ0 + 0.045), steel_d, v=16)
    C(0.014, 0.5, (AX, AY, WZ0 + 0.32), white, v=14)
    C(0.016, 0.03, (AX, AY, WZ0 + 0.58), white, v=14, r2=0.008)
    R.tube('lead', [(AX, AY, WZ0 + 0.07), (AX + 0.1, AY - 0.1, WZ0 + 0.02), (1.1, 2.1, 0.9), (0.95, 2.19, 0.9)], 0.0045, coax)
    R.tube('lead2', [(AX + 0.1, AY - 0.1, WZ0 + 0.03), (1.45, 2.18, 0.4), (1.28, 2.2, 0.0)], 0.0045, coax)

# ---------------------------------------------------------------- the door (left wall)
dc = (DY0 + DY1) / 2
for y in (DY0 - 0.035, DY1 + 0.035):
    B((T + 0.03, 0.07, DH + 0.04), (X0 - T / 2, y, (DH + 0.04) / 2), white, bev=0.004)
B((T + 0.03, DY1 - DY0 + 0.14, 0.07), (X0 - T / 2, dc, DH + 0.035), white, bev=0.004)
B((0.14, DY1 - DY0 - 0.01, 0.02), (X0 - 0.05, dc, 0.01), desk_d, bev=0.003)
R.wall_plane('dark', DY1 - DY0, DH, (X0 - T + 0.03, dc, DH / 2), '+X', M('#6e5a4a', 1.0))
with cap() as door:
    B((0.045, DY1 - DY0 - 0.012, DH - 0.012), (X0 + 0.0, dc, DH / 2 + 0.002), cream, bev=0.006)
    B((0.012, DY1 - DY0 - 0.22, DH - 0.4), (X0 + 0.027, dc, DH / 2 + 0.02), M('#ddd3c0', 0.55, kind='plastic'), bev=0.004)
    C(0.022, 0.07, (X0 + 0.06, DY1 - 0.07, 1.0), steel, rot=XR, v=14)
    C(0.01, 0.12, (X0 + 0.09, DY1 - 0.07, 1.0), steel, rot=YR, v=10)
R.group(door.objs, 'Exit')

# ---------------------------------------------------------------- back-wall bench with the monitor
DXA, DXB, DYA, DZ = -0.95, 1.05, 1.62, 0.75
dkx = (DXA + DXB) / 2
B((DXB - DXA, Y1 - DYA, 0.04), (dkx, (DYA + Y1) / 2, DZ - 0.02), desk_m, bev=0.008)
for x in (DXA + 0.05, DXB - 0.05):
    B((0.05, Y1 - DYA - 0.08, DZ - 0.04), (x, (DYA + Y1) / 2, (DZ - 0.04) / 2), steel_d, bev=0.006)
B((DXB - DXA - 0.1, 0.03, 0.3), (dkx, Y1 - 0.06, DZ - 0.19), desk_d, bev=0.004)
MX, MY = 0.12, 1.98
with cap() as mon:
    B((0.66, 0.035, 0.42), (MX, MY, DZ + 0.36), black, rot=(-0.05, 0, 0.0), bev=0.012)
    B((0.07, 0.05, 0.25), (MX, MY + 0.05, DZ + 0.15), steel_d, bev=0.01)
    B((0.28, 0.2, 0.014), (MX, MY, DZ + 0.008), steel_d, bev=0.006)
    B((0.44, 0.15, 0.022), (MX - 0.03, 1.78, DZ + 0.012), white, rot=(0, 0, 0.05), bev=0.008)
    for r in range(4):
        for c in range(14):
            B((0.026, 0.026, 0.006), (MX - 0.03 - 0.2 + c * 0.031 + 0.01 * r, 1.78 + 0.049 - r * 0.031, DZ + 0.026), grey_pl, bev=0.002)
    R.ball('mouse', 0.035, (MX + 0.32, 1.8, DZ + 0.02), white, scale=(0.75, 1.2, 0.55))
    sc = R.screen('site-lab', 0.6, 0.375, (MX, MY - 0.0195, DZ + 0.36), '-Y', glow=2.2)
    sc.rotation_euler = (PI / 2 - 0.05, 0, 0)
    # two SDR receivers, a 1090 MHz bandpass filter and an LNA beside the monitor, coax between them and up to the window
    for k, (sx, col) in enumerate(((0.46, orange), (0.58, steel))):
        B((0.1, 0.07, 0.025), (sx, 1.9, DZ + 0.0125 + 0.0), col, rot=(0, 0, 0.1 * (k - 0.5)), bev=0.006)
        C(0.007, 0.02, (sx - 0.055, 1.9, DZ + 0.018), gold, rot=XR, v=8, bev=0)
    B((0.07, 0.04, 0.03), (0.72, 1.9, DZ + 0.015), alu, bev=0.005)
    B((0.07, 0.04, 0.03), (0.86, 1.92, DZ + 0.015), steel, bev=0.005)
    for xx in (0.72, 0.86):
        C(0.006, 0.025, (xx - 0.045, 1.9, DZ + 0.02), gold, rot=XR, v=8, bev=0)
    R.tube('c1', [(0.72, 1.9, DZ + 0.02), (0.8, 1.84, DZ + 0.01), (0.86, 1.92, DZ + 0.02)], 0.003, coax)
    R.tube('c2', [(0.86, 1.94, DZ + 0.02), (0.9, 2.05, DZ + 0.1), (1.05, 2.15, 0.9), (AX + 0.1, AY - 0.1, WZ0 + 0.03)], 0.003, coax)
    R.tube('c3', [(0.4, 1.9, DZ + 0.02), (0.5, 1.82, DZ + 0.01), (0.68, 1.9, DZ + 0.02)], 0.003, coax_w)
R.group(mon.objs, 'Thing_monitor')
# desk lamp (the one practical)
with cap():
    B((0.14, 0.14, 0.02), (DXA + 0.2, 1.98, DZ + 0.01), steel_d)
    R.rod('arm1', (DXA + 0.2, 1.98, DZ + 0.02), (DXA + 0.28, 1.9, DZ + 0.32), 0.008, steel_d, verts=8)
    R.rod('arm2', (DXA + 0.28, 1.9, DZ + 0.32), (DXA + 0.36, 1.78, DZ + 0.4), 0.008, steel_d, verts=8)
    C(0.06, 0.09, (DXA + 0.39, 1.74, DZ + 0.37), cream, rot=(0.9, 0, 0.5), r2=0.025)
    R.ball('bulb', 0.025, (DXA + 0.38, 1.75, DZ + 0.35), M('#ffd9a0', 0.4, emit=10.0, emit_color='#ffcf90'))
# notebook, pencil cup
B((0.21, 0.3, 0.02), (-0.5, 1.8, DZ + 0.01), M('#3e73b8', 0.8, kind='paper'), rot=(0, 0, 0.12))
B((0.19, 0.28, 0.008), (-0.5, 1.8, DZ + 0.024), paper, rot=(0, 0, 0.12))
C(0.035, 0.1, (-0.8, 1.75, DZ + 0.05), white, v=16)
for k in range(3):
    R.rod('pen', (-0.8 + 0.01 * k, 1.75, DZ + 0.09), (-0.8 + 0.03 * k - 0.03, 1.75 + 0.02 * k - 0.02, DZ + 0.19), 0.004, (ink_b, ink_r, ink_k)[k], verts=6)
# chair (cream, pushed out)
CHX, CHY, CHR = 0.05, 0.95, 0.9
with cap():
    for k in range(5):
        a = k * 2 * PI / 5 + CHR
        R.rod('leg', (CHX, CHY, 0.1), (CHX + 0.26 * math.cos(a), CHY + 0.26 * math.sin(a), 0.055), 0.017, steel_d, verts=8)
        C(0.025, 0.04, (CHX + 0.27 * math.cos(a), CHY + 0.27 * math.sin(a), 0.03), black, v=12)
    C(0.03, 0.34, (CHX, CHY, 0.27), steel_d, v=14)
    R.box('seat', (0.46, 0.46, 0.09), (CHX, CHY, 0.48), fab, (0, 0, CHR + 0.4), bevel=0.04, segs=5)
    R.box('back', (0.44, 0.08, 0.5), (CHX - 0.23 * math.sin(CHR + 0.4) * 1, CHY + 0.23 * math.cos(CHR + 0.4), 0.8), fab, (0.12, 0, CHR + 0.4), bevel=0.04, segs=5)

# ---------------------------------------------------------------- the rack (left wall): the ADS-B receiver chain
RX, RY, RW, RD, RHH = -2.18, 0.72, 0.62, 0.58, 1.5
with cap() as rk:
    for sy in (-1, 1):
        for sx in (-1, 1):
            B((0.04, 0.04, RHH), (RX + sx * (RD / 2 - 0.02), RY + sy * (RW / 2 - 0.02), RHH / 2), rack_m, bev=0.004)
    B((RD, RW, 0.04), (RX, RY, 0.11), rack_m, bev=0.004)
    B((RD, RW, 0.03), (RX, RY, RHH - 0.015), rack_m, bev=0.004)
    FX = RX + RD / 2 + 0.012

    def panel(z, h, m_, w=RW - 0.075, y=RY):
        B((0.02, w, h - 0.004), (FX, y, z + h / 2), m_, bev=0.003)
        return z + h
    z = 0.16
    # power strip + UPS brick
    panel(z, 0.2, black); C(0.07, 0.012, (FX + 0.012, RY - 0.1, z + 0.1), M('#101214', 0.6), rot=XR, v=24)
    B((0.012, 0.012, 0.012), (FX + 0.014, RY + 0.1, z + 0.14), green_led)
    z += 0.22
    # network switch
    panel(z, 0.044, grey_pl)
    for k in range(8):
        B((0.012, 0.022, 0.014), (FX + 0.012, RY - 0.19 + k * 0.048, z + 0.022), black)
        if k % 2:
            B((0.01, 0.006, 0.006), (FX + 0.016, RY - 0.19 + k * 0.048, z + 0.035), green_led)
    z += 0.05
    # shelf: Raspberry Pi in a case, SDR receiver, LNA, bandpass filter
    SHZ = z + 0.02
    B((0.5, RW - 0.07, 0.02), (RX + 0.02, RY, SHZ), steel, bev=0.003)
    B((0.1, 0.07, 0.03), (RX + 0.1, RY - 0.2, SHZ + 0.025), white, bev=0.008)
    B((0.012, 0.01, 0.006), (RX + 0.16, RY - 0.2, SHZ + 0.03), green_led)
    B((0.12, 0.09, 0.03), (RX + 0.1, RY - 0.06, SHZ + 0.025), orange, bev=0.008)
    C(0.008, 0.02, (RX + 0.17, RY - 0.06, SHZ + 0.028), gold, rot=XR, v=8, bev=0)
    B((0.1, 0.06, 0.035), (RX + 0.1, RY + 0.08, SHZ + 0.028), alu, bev=0.005)
    B((0.12, 0.05, 0.03), (RX + 0.1, RY + 0.2, SHZ + 0.025), steel, bev=0.005)
    for yy in (0.08, 0.2):
        C(0.007, 0.03, (RX + 0.165, RY + yy, SHZ + 0.03), gold, rot=XR, v=8, bev=0)
    R.tube('cx1', [(RX + 0.17, RY + 0.2, SHZ + 0.03), (RX + 0.22, RY + 0.14, SHZ + 0.08), (RX + 0.2, RY + 0.08, SHZ + 0.03)], 0.0035, coax)
    R.tube('cx2', [(RX + 0.17, RY + 0.08, SHZ + 0.03), (RX + 0.24, RY + 0.0, SHZ + 0.1), (RX + 0.18, RY - 0.06, SHZ + 0.03)], 0.0035, coax_w)
    R.tube('usb', [(RX + 0.05, RY - 0.06, SHZ + 0.04), (RX + 0.04, RY - 0.13, SHZ + 0.06), (RX + 0.05, RY - 0.2, SHZ + 0.04)], 0.003, black)
    # lead from the window antenna coming down to the filter
    R.tube('ant', [(RX + 0.05, RY + 0.2, SHZ + 0.04), (RX + 0.06, RY + 0.34, SHZ + 0.4), (RX + 0.05, RY + 0.33, RHH - 0.02), (RX + 0.1, RY + 0.3, RHH + 0.05)], 0.0045, coax)
    z += 0.24
    # the receiver front panels: two 1U boxes and a blank
    panel(z, 0.088, cream)
    B((0.01, 0.14, 0.04), (FX + 0.014, RY - 0.1, z + 0.044), M('#2a2f36', 0.4), bev=0.002)
    for k in range(4):
        C(0.011, 0.018, (FX + 0.016, RY + 0.06 + 0.04 * k, z + 0.044), alu, rot=XR, v=10, bev=0.0)
    z += 0.092
    panel(z, 0.044, grey_pl)
    z += 0.046
    panel(z, 0.088, white)
    C(0.025, 0.01, (FX + 0.015, RY + 0.12, z + 0.044), M('#c9c9c2', 0.5), rot=XR, v=18)
    z += 0.09
    panel(z, 0.088, cream)
    for k in range(6):
        B((0.01, 0.014, 0.014), (FX + 0.014, RY - 0.12 + k * 0.045, z + 0.044), green_led if k % 3 else amber_led)
R.group(rk.objs, 'Thing_rack')
# coax spool on the floor by the rack
with cap():
    for dz in (0.0, 0.14):
        C(0.18, 0.012, (-1.62, 0.1, 0.07 + dz), steel_d, v=28)
    C(0.165, 0.14, (-1.62, 0.1, 0.14), coax, v=28, bev=0.0)
    C(0.04, 0.16, (-1.62, 0.1, 0.14), steel, v=12)
    R.tube('tail', [(-1.62 + 0.16, 0.1, 0.1), (-1.4, -0.1, 0.015), (-1.1, -0.3, 0.012)], 0.005, coax)

# ---------------------------------------------------------------- whiteboard (back wall, left): satellite navigation
BX, BZ, BW, BHT = -1.75, 1.6, 1.3, 0.9
PY = Y1 - 0.03
with cap() as bd:
    B((BW + 0.06, 0.03, BHT + 0.06), (BX, Y1 - 0.015, BZ), frame_m, bev=0.008)
    B((BW, 0.012, BHT), (BX, Y1 - 0.034, BZ), wb_m, bev=0.002)
    B((BW * 0.8, 0.04, 0.025), (BX, Y1 - 0.05, BZ - BHT / 2 - 0.02), frame_m, bev=0.004)
    for k, (c_, dx) in enumerate(((ink_b, -0.2), (ink_r, -0.1), (ink_k, 0.0))):
        C(0.007, 0.1, (BX + dx, Y1 - 0.06, BZ - BHT / 2 - 0.03), c_, rot=XR if False else (0, PI / 2, 0.3 * k), v=8, bev=0)
    ty = PY - 0.036

    def line(a, b, m_, r=0.0022):
        R.rod('ink', (a[0], ty, a[1]), (b[0], ty, b[1]), r, m_, verts=6)
    rcv = (BX + 0.05, BZ - 0.3)
    sats = [(BX - 0.4, BZ + 0.3), (BX - 0.05, BZ + 0.36), (BX + 0.3, BZ + 0.28), (BX + 0.52, BZ + 0.12)]
    for s_ in sats:                                              # satellites (small squares) and range lines to the receiver
        B((0.035, 0.004, 0.02), (s_[0], ty, s_[1]), ink_b, bev=0)
        B((0.016, 0.004, 0.02), (s_[0] - 0.03, ty, s_[1]), ink_b, bev=0)
        B((0.016, 0.004, 0.02), (s_[0] + 0.03, ty, s_[1]), ink_b, bev=0)
        line(s_, rcv, ink_r)
    C(0.012, 0.005, (rcv[0], ty, rcv[1]), ink_k, rot=YR, v=12, bev=0)
    line((BX - 0.5, rcv[1] - 0.02), (BX + 0.58, rcv[1] - 0.02), ink_k, 0.003)
    for k in range(6):                                           # a column of working, as bars
        line((BX - 0.55, BZ - 0.1 - 0.05 * k + 0.0), (BX - 0.55 + 0.22 - 0.02 * (k % 3), BZ - 0.1 - 0.05 * k), ink_k, 0.0018)
    # a printout held by a magnet
    B((0.2, 0.004, 0.28), (BX + 0.5, Y1 - 0.043, BZ - 0.16), paper, rot=(0, 0, 0.05), bev=0)
    C(0.012, 0.01, (BX + 0.5, Y1 - 0.05, BZ - 0.05), ink_r, rot=YR, v=10, bev=0)
R.group(bd.objs, 'Thing_board')

# ---------------------------------------------------------------- second table (right front): GNSS and test gear
TXC, TYC, TZT = 1.55, 0.15, 0.74
B((0.7, 1.15, 0.045), (TXC, TYC, TZT), desk_m, bev=0.008)
for sx in (-1, 1):
    for sy in (-1, 1):
        B((0.05, 0.05, 0.72), (TXC + sx * 0.3, TYC + sy * 0.52, 0.36), steel_d, bev=0.004)
B((0.6, 0.04, 0.05), (TXC, TYC - 0.52, 0.2), steel_d); B((0.6, 0.04, 0.05), (TXC, TYC + 0.52, 0.2), steel_d)
BZ0 = TZT + 0.0225
with cap():
    # GNSS patch antenna on a round ground plane, coax to the analyser
    C(0.07, 0.008, (TXC + 0.1, TYC + 0.4, BZ0 + 0.004), steel, v=28, bev=0.001)
    B((0.05, 0.05, 0.014), (TXC + 0.1, TYC + 0.4, BZ0 + 0.015), cream, bev=0.004)
    C(0.007, 0.02, (TXC + 0.1, TYC + 0.4 - 0.07, BZ0 + 0.01), gold, rot=YR, v=8, bev=0)
    R.tube('gcx', [(TXC + 0.1, TYC + 0.33, BZ0 + 0.01), (TXC + 0.0, TYC + 0.2, BZ0 + 0.004), (TXC - 0.08, TYC + 0.1, BZ0 + 0.012)], 0.0035, coax)
    # handheld spectrum analyser
    B((0.1, 0.19, 0.04), (TXC - 0.12, TYC + 0.0, BZ0 + 0.02), orange, rot=(0, 0, 0.3), bev=0.012)
    B((0.07, 0.07, 0.006), (TXC - 0.115, TYC + 0.03, BZ0 + 0.043), M('#2a2f36', 0.3), rot=(0, 0, 0.3), bev=0.001)
    # tray of SMA filters and attenuators
    B((0.3, 0.16, 0.025), (TXC + 0.06, TYC - 0.38, BZ0 + 0.0125), white, rot=(0, 0, 0.08), bev=0.006)
    for i in range(6):
        C(0.009, 0.045, (TXC - 0.05 + 0.04 * i, TYC - 0.38 + 0.015 * (i % 2), BZ0 + 0.035), (steel, gold, alu)[i % 3], rot=(0, PI / 2, 0.08), v=10, bev=0)
    # SDR dongle with its whip
    B((0.07, 0.025, 0.012), (TXC + 0.2, TYC - 0.15, BZ0 + 0.006), black)
    R.rod('whip', (TXC + 0.2, TYC - 0.15, BZ0 + 0.012), (TXC + 0.21, TYC - 0.12, BZ0 + 0.28), 0.003, steel, verts=6)
    # laptop showing the research page
    LX, LY = TXC + 0.0, TYC + 0.14
    B((0.3, 0.2, 0.014), (LX + 0.0, LY - 0.05, BZ0 + 0.007), steel, bev=0.005)
    B((0.3, 0.012, 0.2), (LX, LY + 0.08, BZ0 + 0.1), steel, rot=(-0.25, 0, 0), bev=0.005)
    ls = R.screen('site-research', 0.27, 0.17, (LX, LY + 0.067, BZ0 + 0.101), '-Y', glow=2.0)
    ls.rotation_euler = (PI / 2 - 0.25, 0, 0)
# stool at the second table
with cap():
    C(0.17, 0.04, (1.1, -0.65, 0.5), fab, v=20, bev=0.015)
    for k in range(3):
        a = k * 2 * PI / 3 + 0.4
        R.rod('sl', (1.1 + 0.1 * math.cos(a), -0.65 + 0.1 * math.sin(a), 0.48), (1.1 + 0.17 * math.cos(a), -0.65 + 0.17 * math.sin(a), 0.02), 0.014, steel_d, verts=8)

# ---------------------------------------------------------------- lights
R.light('AREA', 'key', (0.1, 0.0, 2.6), '#fff0dc', 65, aim=(0, 0, -1), shape='RECTANGLE', size=3.4, size_y=2.8)
R.light('AREA', 'window', (cx, Y1 - 0.2, cz), '#fff3e2', 110, aim=(0, -1, -0.35), shape='RECTANGLE', size=1.0, size_y=1.1)
R.light('SPOT', 'lamp', (DXA + 0.36, 1.76, DZ + 0.42), '#ffd9a0', 45, aim=(0.3, -0.5, -1.0), spot_size=math.radians(100), spot_blend=0.8, shadow_soft_size=0.06)
R.light('AREA', 'fill', (1.8, -1.6, 2.6), '#ffe6c8', 25, aim=(-0.4, 0.5, -1), shape='SQUARE', size=2.6)

R.bake_room('lab', focus=(-0.35, 0.9, 1.0), exposure=float(os.environ.get('ROOM_EXPO', '0.9')), sat=1.05, look='AgX - Base Contrast', edge_tint='#e0b89a', edge=0.6)
