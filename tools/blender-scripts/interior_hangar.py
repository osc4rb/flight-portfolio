"""interior_hangar.py - the hangar workroom (door 'hangar'): the flight-line room at the airfield, baked (room_bake pipeline).

    bash tools/blender-scripts/room_run.sh interior_hangar.py [draft]

Writes world/rooms/hangar/room.glb + baked.webp and .claude/shots/rooms/hangar-blender.png.
One story: the flight-planning room beside the hangar. A planning table with a sectional chart, course line, plotter,
E6B and headset; the delta-wing logger drone on its stand; a flight helmet on a shelf above the parts bins; an ADS-B
receiver rack; the GPS-free navigation receiver on a tripod; the board of the project pages on the wall.
Light: one soft warm key (ceiling panel), daylight from the window onto the apron, one desk lamp. No coloured pools.
Palette: cream walls, one ochre accent wall, light wood, grey steel, one ochre accent on props.
Nodes: Thing_board (printouts on the wall board), Thing_drone, Thing_helmet, Thing_rack, Thing_receiver, Exit (left wall),
Focus, Static, Screen_site-hangar / Screen_airfield / Screen_site-lab (board; the garage poster was replaced by a plain sheet), Screen_island (rack laptop).
References (airfield context, no interior photo of the room was found to download or view):
  https://www.usafa.af.mil/About-Us/Flight-Operations/   https://www.usafa.af.mil/US-Air-Force-Academy-News/News-View/Article/2719588/academy-cadets-soar-through-summer/
  Layout pattern: interior_garage.py (e300165) and world/rooms/myroom.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R                                                          # noqa: E402

R.reset()
X0, X1, Y0, Y1, H = -2.5, 2.5, -2.25, 2.25, 2.85
WT = 0.16
pi = math.pi
_bg = bpy.context.scene.world.node_tree.nodes['Background']
_bg.inputs[0].default_value = R.lin('#f3e2c8')
_bg.inputs[1].default_value = float(os.environ.get('HANGAR_FILL', '0.3'))
_turn = R.turn


def _tn(objs, rz, pivot=(0, 0, 0)):
    bpy.context.view_layer.update()
    return _turn(objs, rz, pivot)


R.turn = _tn
M = R.mat


# ------------------------------------------------------------------------------------------------ helpers
def bx(name, size, loc, m, rot=(0, 0, 0), bev=None, segs=2):
    if bev is None:
        bev = min(0.012, min(size) * 0.3)
    return R.box(name, size, loc, m, rot, bev, segs)


def cy(name, r, d, loc, m, rot=(0, 0, 0), verts=20, bev=None, r2=None):
    if bev is None:
        bev = min(0.004, r * 0.3, d * 0.3)
    return R.cyl(name, r, d, loc, m, rot, verts, bev, r2)


AX = (0, pi / 2, 0)     # a cylinder lying along X
AY = (pi / 2, 0, 0)     # along Y


class Thing:
    """with Thing('Thing_x') as t: ... ; t.objs are the new objects, all marked as that group."""
    def __init__(s, key):
        s.key = key

    def __enter__(s):
        s.b = set(bpy.context.scene.objects)
        return s

    def __exit__(s, *a):
        s.objs = [o for o in bpy.context.scene.objects if o not in s.b]
        if s.key:
            for o in s.objs:
                if not o.get('screen'):
                    o['grp'] = s.key


def xform(objs, mat):
    for o in objs:
        o.matrix_world = mat @ o.matrix_world


def spin(o, ang, pivot, axis='X'):
    xform([o], Matrix.Translation(pivot) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-Vector(pivot)))


def slab_poly(name, pts, thick, m, loc=(0, 0, 0), bev=0.004):
    """A flat polygon (x, y list) thickened to a solid, centred on z = loc.z."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, y, 0) for x, y in pts], [], [tuple(range(len(pts)))]); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.location = loc
    s = o.modifiers.new('sol', 'SOLIDIFY'); s.thickness = thick; s.offset = 0
    b = o.modifiers.new('bev', 'BEVEL'); b.width = bev; b.segments = 2; b.limit_method = 'ANGLE'
    R.paint(o, m)
    return o


def wire(name, pts, r, m, res=3):
    return R.tube(name, pts, r, m, res=res)


def torus(name, R1, r, loc, m, rot=(0, 0, 0), seg=24):
    bpy.ops.mesh.primitive_torus_add(location=loc, rotation=rot, major_radius=R1, minor_radius=r, major_segments=seg, minor_segments=8)
    return R._finish(bpy.context.active_object, m, name, 0, 1)


def led(c, k=3.0):
    return M(c, 0.3, emit=k, emit_color=c)


# ------------------------------------------------------------------------------------------------ materials
floor_m = M('#c9ab80', 0.7, kind='plastic')
seam = M('#9c7e57', 0.8)
wall_b = M('#e6d6b6', 0.9, kind='plaster', scale=1.0)
wall_l = M('#d4aa4a', 0.9, kind='plaster', scale=1.0)                       # the one accent wall: ochre
skirt = M('#f4ece0', 0.6)
trim = M('#2b2d31', 0.6)
cream = M('#ece4d4', 0.55, kind='plastic')
cream_d = M('#d8cdb6', 0.6, kind='plastic')
steel = M('#a5acb4', 0.45, kind='metal')
steel_d = M('#5d636b', 0.5, kind='metal')
dark = M('#26282c', 0.55)
black = M('#16171a', 0.5, kind='plastic')
birch = M('#dcb27a', 0.6, kind='wood', scale=1.2)
birch_d = M('#b98b55', 0.65, kind='wood', scale=1.2)
acc = M('#e0a82e', 0.5, kind='plastic')                                      # the prop accent
acc_d = M('#c18f22', 0.5, kind='plastic')
white = M('#f1eee6', 0.45, kind='plastic')
paper = M('#f4efe2', 0.9, kind='paper')
cork = M('#bf8a52', 0.95, kind='plaster', scale=3.0)
green_pcb = M('#1f8a55', 0.4)
gold = M('#e0bd62', 0.35)
grey_c = M('#8d949c', 0.5, kind='plastic')

# ------------------------------------------------------------------------------------------------ shell
bx('floor', (5.0, 4.5, 0.12), (0, 0, -0.06), floor_m, bev=0.012)
for k in range(1, 18):
    bx('plank', (5.0, 0.008, 0.002), (0, Y0 + k * 4.5 / 18, 0.001), seam, bev=0)
    for j in range(4):
        bx('plankend', (0.008, 4.5 / 18, 0.002), (-2.2 + ((j + k * 2) % 5) * 1.0 + 0.3, Y0 + (k - 0.5) * 4.5 / 18, 0.001), seam, bev=0)
WY0, WY1, WZ0, WZ1 = 0.4, 2.2, 0.9, 2.3                                      # window in the back wall
bx('wallB', (WY0 - X0 + WT, WT, H), ((X0 - WT + WY0) / 2, Y1 + WT / 2, H / 2), wall_b, bev=0.01)
bx('wallB', (X1 - WY1, WT, H), ((WY1 + X1) / 2, Y1 + WT / 2, H / 2), wall_b, bev=0.01)
bx('wallB', (WY1 - WY0, WT, WZ0), ((WY0 + WY1) / 2, Y1 + WT / 2, WZ0 / 2), wall_b, bev=0.01)
bx('wallB', (WY1 - WY0, WT, H - WZ1), ((WY0 + WY1) / 2, Y1 + WT / 2, (WZ1 + H) / 2), wall_b, bev=0.01)
bx('wallL', (WT, 4.5 + WT, H), (X0 - WT / 2, WT / 2, H / 2), wall_l, bev=0.01)
bx('baseB', (5.0, 0.02, 0.09), (0, Y1 - 0.01, 0.045), skirt, bev=0.004)
bx('baseL', (0.02, 4.5, 0.09), (X0 + 0.01, 0, 0.045), skirt, bev=0.004)
bx('__ceil', (5.1, 4.6, 0.05), (0, 0, H + 0.03), M('#efe6d6', 0.9), bev=0)
# window: casing, sill, one mullion, the airfield outside (kept below the wall top)
for x in (WY0 + 0.02, WY1 - 0.02):
    bx('casing', (0.05, 0.1, WZ1 - WZ0), (x, Y1 - 0.03, (WZ0 + WZ1) / 2), cream, bev=0.005)
bx('casinghead', (WY1 - WY0, 0.1, 0.05), ((WY0 + WY1) / 2, Y1 - 0.03, WZ1 - 0.02), cream, bev=0.005)
bx('mullion', (0.05, 0.08, WZ1 - WZ0), ((WY0 + WY1) / 2, Y1 + 0.02, (WZ0 + WZ1) / 2), cream, bev=0.005)
bx('transom', (WY1 - WY0, 0.08, 0.04), ((WY0 + WY1) / 2, Y1 + 0.02, 1.7), cream, bev=0.005)
bx('sill', (WY1 - WY0 + 0.1, 0.26, 0.04), ((WY0 + WY1) / 2, Y1 - 0.0, WZ0 + 0.01), birch_d, bev=0.008)
R.wall_plane('sky', WY1 - WY0 - 0.05, WZ1 - 1.45, ((WY0 + WY1) / 2, Y1 + WT + 0.1, (1.45 + WZ1) / 2), '-Y',
             M('#bcd8ee', 0.5, emit=1.3, emit_color='#d6e8f4'))
R.wall_plane('apron', WY1 - WY0 - 0.05, 1.45 - WZ0, ((WY0 + WY1) / 2, Y1 + WT + 0.1, (1.45 + WZ0) / 2), '-Y',
             M('#8f948f', 0.8, emit=0.9, emit_color='#a8aca6'))
bx('farhangar', (0.8, 0.05, 0.2), (0.9, Y1 + WT + 0.08, 1.45 + 0.1), M('#c9c3b3', 0.8, emit=0.6, emit_color='#d6d0c0'), bev=0.002)
bx('farstripe', (1.6, 0.03, 0.02), (1.3, Y1 + WT + 0.08, 1.2), M('#e8e6dd', 0.8, emit=0.7, emit_color='#f0eee4'), bev=0)

# ------------------------------------------------------------------------------------------------ exit: personnel door, left wall
EY0, EY1, EH = 0.05, 0.92, 2.1
ey = (EY0 + EY1) / 2
ew = EY1 - EY0
with Thing('Exit') as ex:
    bx('doorleaf', (0.05, ew, 2.0), (X0 + 0.045, ey, 1.02), cream, bev=0.01)
    bx('doorpanel', (0.012, ew - 0.24, 0.78), (X0 + 0.075, ey, 1.5), cream_d, bev=0.006)
    bx('doorpanel', (0.012, ew - 0.24, 0.78), (X0 + 0.075, ey, 0.55), cream_d, bev=0.006)
    bx('doorbar', (0.03, 0.5, 0.05), (X0 + 0.1, ey - 0.15, 1.0), steel, bev=0.012)
    bx('kick', (0.012, ew - 0.1, 0.2), (X0 + 0.076, ey, 0.11), steel, bev=0.003)
    for z in (0.35, 1.0, 1.7):
        cy('hinge', 0.018, 0.1, (X0 + 0.07, EY0 + 0.02, z), dark, verts=10)
bx('framev', (0.07, 0.06, 2.1), (X0 + 0.04, EY0 - 0.04, 1.05), trim, bev=0.005)
bx('framev', (0.07, 0.06, 2.1), (X0 + 0.04, EY1 + 0.04, 1.05), trim, bev=0.005)
bx('frameh', (0.07, ew + 0.14, 0.07), (X0 + 0.04, ey, 2.1), trim, bev=0.005)
bx('mat', (0.7, 0.9, 0.018), (X0 + 0.5, ey, 0.009), M('#5b4a3a', 0.95, kind='carpet', scale=1.0), bev=0.006)

# ------------------------------------------------------------------------------------------------ the board of printouts (left wall)
BY, BZ0, BZ1, BW = -1.25, 0.82, 2.04, 1.62
BXc = X0 + 0.05
with Thing('Thing_board') as bd:
    bx('boardback', (0.035, BW, BZ1 - BZ0), (BXc, BY, (BZ0 + BZ1) / 2), cork, bev=0.006)
    for dy in (-BW / 2, BW / 2):
        bx('frameV', (0.05, 0.04, BZ1 - BZ0 + 0.04), (BXc, BY + dy, (BZ0 + BZ1) / 2), birch_d, bev=0.006)
    for z in (BZ0 - 0.02, BZ1 + 0.02):
        bx('frameH', (0.05, BW + 0.08, 0.04), (BXc, BY, z), birch_d, bev=0.006)
    bx('ledge', (0.1, BW, 0.025), (BXc + 0.03, BY, BZ0 - 0.03), birch_d, bev=0.004)
    for k, c in enumerate(('#e0a82e', '#e4e3dc', '#3a3d44')):                  # pencils on the ledge
        cy('pen', 0.007, 0.13, (BXc + 0.06, BY - 0.5 + k * 0.05, BZ0), M(c, 0.4, kind='plastic'), rot=AY, verts=8, bev=0)
    prints = [('site-hangar', -0.4, 1.66, 0.72, 0.45, 0.012), ('airfield', 0.4, 1.66, 0.72, 0.405, -0.014),
              (None, -0.4, 1.13, 0.72, 0.45, -0.01), ('site-lab', 0.4, 1.13, 0.72, 0.45, 0.016)]   # None: a plain sheet, no picture
    for i, (key, dy, z, w, h, tilt) in enumerate(prints):
        if key is None:
            o = bx('sheet', (0.006, w, h), (X0 + 0.072, BY + dy, z), M('#efeadb', 0.9, kind='paper'), bev=0.001)
        else:
            o = R.screen(key, w, h, (X0 + 0.074, BY + dy, z), '+X', glow=0.35)
        spin(o, tilt, (X0 + 0.074, BY + dy, z), 'X')
        for sx in (-1, 1):
            cy('pin', 0.011, 0.012, (X0 + 0.085, BY + dy + sx * (w / 2 - 0.03), z + h / 2 - 0.03), (acc, white, acc, white)[i], rot=AX, verts=12, bev=0.002)
    for (dy, z, c) in ((0.0, 1.42, '#f0d86a'), (-0.72, 1.9, '#f2e8c0'), (0.73, 0.98, '#f0d86a')):
        bx('note', (0.01, 0.07, 0.07), (X0 + 0.08, BY + dy, z), M(c, 0.8, kind='paper'), rot=(0.1, 0, 0), bev=0.001)

# ------------------------------------------------------------------------------------------------ the rack (back wall)
RX, RY = -0.65, 1.78
with Thing('Thing_rack') as rk:
    def P(x, y, z):
        return (RX + x, RY + y, z)
    for sx in (-0.28, 0.28):
        for sy in (-0.24, 0.24):
            bx('post', (0.045, 0.045, 1.72), P(sx, sy, 0.92), steel_d, bev=0.006)
    bx('plinth', (0.64, 0.58, 0.08), P(0, 0, 0.04), steel_d, bev=0.01)
    bx('topplate', (0.64, 0.58, 0.03), P(0, 0, 1.79), steel_d, bev=0.01)
    for sx in (-0.255, 0.255):
        bx('rail', (0.03, 0.02, 1.6), P(sx, -0.255, 0.9), steel, bev=0.003)
    rows = [(0.16, 0.06, '#3a3d44', 'pdu'), (0.27, 0.12, '#2c2e34', 'ups'), (0.40, 0.045, '#9aa0a8', 'switch'),
            (0.48, 0.045, '#5d636b', 'patch'), (0.60, 0.09, '#2c2e34', 'radio'), (0.72, 0.09, '#d8cdb6', 'radio'),
            (0.84, 0.09, '#2c2e34', 'radio'), (0.96, 0.09, '#3a3d44', 'radio'), (1.08, 0.045, '#5d636b', 'patch'),
            (1.17, 0.07, '#9aa0a8', 'fan'), (1.27, 0.09, '#2c2e34', 'radio')]
    for z, h, c, kind in rows:
        bx('unit', (0.46, 0.38, h), P(0, -0.04, z), M(c, 0.5, kind='plastic'), bev=0.004)
        bx('faceplate', (0.5, 0.012, h + 0.004), P(0, -0.245, z), M(c, 0.4, kind='plastic'), bev=0.002)
        if kind == 'radio':
            for dx in (-0.17, -0.09, 0.17):
                cy('knob', 0.016, 0.02, P(dx, -0.262, z), M('#e8e2d2', 0.4, kind='plastic'), rot=AY, verts=14)
            bx('display', (0.12, 0.006, 0.03), P(0.04, -0.254, z + 0.012), led('#ffb040' if z in (0.60, 0.84) else '#7ee0a8', 2.5), bev=0.001)
            bx('slot', (0.06, 0.006, 0.012), P(0.04, -0.254, z - 0.022), black, bev=0.001)
        elif kind in ('switch', 'patch'):
            for k in range(12):
                bx('port', (0.022, 0.008, 0.016), P(-0.19 + k * 0.034, -0.254, z), black, bev=0.001)
        elif kind == 'fan':
            for dx in (-0.14, 0, 0.14):
                cy('fan', 0.028, 0.008, P(dx, -0.254, z), black, rot=AY, verts=18, bev=0)
        elif kind == 'ups':
            bx('led', (0.04, 0.006, 0.012), P(0.15, -0.254, z + 0.03), led('#7ee0a8', 2.5), bev=0.001)
            bx('vent', (0.3, 0.006, 0.05), P(-0.06, -0.254, z - 0.01), black, bev=0.001)
        elif kind == 'pdu':
            for k in range(7):
                bx('outlet', (0.03, 0.008, 0.03), P(-0.17 + k * 0.058, -0.254, z), black, bev=0.001)
    bx('tray', (0.5, 0.34, 0.012), P(0, -0.38, 1.4), steel, bev=0.002)            # a laptop with a real render
    bx('laptopbase', (0.34, 0.23, 0.02), P(0, -0.38, 1.416), M('#b7bcc4', 0.35, kind='plastic'), bev=0.006)
    bx('keys', (0.29, 0.13, 0.004), P(0, -0.35, 1.428), black, bev=0.001)
    lid = bx('lidback', (0.34, 0.012, 0.22), P(0, -0.275, 1.54), M('#b7bcc4', 0.35, kind='plastic'), bev=0.004)
    scr = R.screen('island', 0.3, 0.19, P(0, -0.283, 1.54), '-Y', glow=1.4)
    spin(scr, -0.2, P(0, -0.28, 1.43)); spin(lid, -0.2, P(0, -0.28, 1.43))
    bx('clamp', (0.08, 0.08, 0.05), P(0.2, 0.05, 1.835), steel_d, bev=0.006)       # ADS-B antenna mast
    cy('mast', 0.016, 0.62, P(0.2, 0.05, 2.15), white, verts=14)
    cy('mastcap', 0.02, 0.05, P(0.2, 0.05, 2.48), steel, verts=14)
    for k in range(3):
        cy('mastband', 0.018, 0.012, P(0.2, 0.05, 1.95 + k * 0.2), black, verts=14, bev=0)
    cy('puck', 0.045, 0.03, P(-0.15, 0.05, 1.82), cream, verts=18)
    wire('coax', [P(0.2, 0.05, 1.85), P(0.3, 0.1, 1.5), P(0.31, 0.0, 1.0), P(0.3, -0.2, 0.62)], 0.006, black)
    for k, c in enumerate(('#3a3d44', '#e0a82e', '#8d949c', '#e4e3dc')):
        wire('patch', [P(-0.15 + k * 0.05, -0.26, 0.48), P(-0.18 + k * 0.05, -0.34, 0.44), P(-0.2 + k * 0.05, -0.33, 0.42), P(-0.17 + k * 0.05, -0.26, 0.4)], 0.005, M(c, 0.4, kind='plastic'))
    wire('feed', [P(0.1, -0.24, 0.16), P(0.15, -0.5, 0.03), P(0.3, -0.8, 0.012), P(0.0, -1.0, 0.012)], 0.012, black)
R.turn(rk.objs, 0.3, (RX, RY, 0))

# ------------------------------------------------------------------------------------------------ the receiver on a tripod
TX, TY = -1.15, 0.7
with Thing('Thing_receiver') as rc:
    top = 1.25
    for a in (0.5, 0.5 + 2.094, 0.5 + 4.188):
        foot = (TX + 0.5 * math.cos(a), TY + 0.5 * math.sin(a), 0.02)
        R.rod('leg', foot, (TX + 0.04 * math.cos(a), TY + 0.04 * math.sin(a), top - 0.08), 0.014, steel_d, 10)
        bx('foot', (0.07, 0.05, 0.02), foot, black, rot=(0, 0, a), bev=0.005)
        bx('collar', (0.03, 0.03, 0.09), (TX + 0.27 * math.cos(a), TY + 0.27 * math.sin(a), 0.5), acc, rot=(0, 0, a), bev=0.004)
    cy('head', 0.045, 0.1, (TX, TY, top - 0.05), steel_d, verts=16)
    cy('column', 0.016, 0.28, (TX, TY, top + 0.1), steel, verts=12)
    cy('plate', 0.17, 0.015, (TX, TY, top + 0.245), steel_d, verts=28)
    cy('plateEdge', 0.172, 0.006, (TX, TY, top + 0.255), acc, verts=28, bev=0)
    bx('patch', (0.1, 0.1, 0.012), (TX + 0.08, TY - 0.03, top + 0.268), cream_d, bev=0.003)
    bx('patchtop', (0.09, 0.09, 0.004), (TX + 0.08, TY - 0.03, top + 0.276), M('#c19a40', 0.4), bev=0.001)
    cy('radome', 0.075, 0.3, (TX - 0.06, TY + 0.03, top + 0.4), white, verts=22)
    cy('radcap', 0.077, 0.03, (TX - 0.06, TY + 0.03, top + 0.55), dark, verts=22)
    for q in range(4):
        pts = []
        for i in range(10):
            ang = q * pi / 2 + i * 0.45
            pts.append((TX - 0.06 + 0.082 * math.cos(ang), TY + 0.03 + 0.082 * math.sin(ang), top + 0.265 + i * 0.026))
        wire('helix', pts, 0.0045, M('#c19a40', 0.4), res=2)
    bx('case', (0.44, 0.3, 0.14), (TX + 0.02, TY + 0.02, 0.09), grey_c, rot=(0, 0, 0.4), bev=0.014)
    bx('caseLid', (0.44, 0.3, 0.012), (TX + 0.02, TY + 0.02, 0.166), M('#6c737b', 0.5, kind='plastic'), rot=(0, 0, 0.4), bev=0.004)
    bx('sdr', (0.2, 0.13, 0.05), (TX + 0.02, TY + 0.02, 0.2), cream, rot=(0, 0, 0.4), bev=0.008)
    for k in range(7):
        d = (k - 3) * 0.016
        bx('fin', (0.18, 0.006, 0.012), (TX + 0.02 - d * math.sin(0.4), TY + 0.02 + d * math.cos(0.4), 0.232), cream_d, rot=(0, 0, 0.4), bev=0.0015)
    bx('sdrled', (0.012, 0.012, 0.006), (TX + 0.075, TY - 0.03, 0.228), led('#7ee0a8', 3.0), bev=0.001)
    bx('battery', (0.14, 0.07, 0.07), (TX - 0.13, TY + 0.1, 0.205), acc, rot=(0, 0, 0.9), bev=0.008)
    wire('coax1', [(TX + 0.12, TY + 0.0, 0.2), (TX + 0.3, TY + 0.1, 0.3), (TX + 0.2, TY + 0.2, 0.7), (TX + 0.03, TY + 0.03, top + 0.26)], 0.006, black)
    wire('coax2', [(TX + 0.1, TY + 0.1, 0.2), (TX + 0.25, TY + 0.25, 0.3), (TX - 0.1, TY + 0.2, 0.8), (TX - 0.06, TY + 0.03, top + 0.28)], 0.006, steel_d)

# ------------------------------------------------------------------------------------------------ shelf unit (back-left): parts bins and the helmet
SX0, SX1, SY0, SY1 = X0 + 0.05, X0 + 1.1, Y1 - 0.42, Y1 - 0.02
sxm, sym = (SX0 + SX1) / 2, (SY0 + SY1) / 2
lv = [0.12, 0.62, 1.12, 1.82]
with Thing('Static') as st:
    for x in (SX0 + 0.02, SX1 - 0.02):
        bx('upright', (0.04, SY1 - SY0, 1.84), (x, sym, 0.92), birch_d, bev=0.006)
    for z in lv:
        bx('shelf', (SX1 - SX0, SY1 - SY0, 0.03), (sxm, sym, z), birch, bev=0.006)
    bx('shelfback', (SX1 - SX0, 0.012, 1.84), (sxm, SY1 - 0.006, 0.92), cream_d, bev=0.002)
    for k, c in enumerate((acc, cream, acc)):                                  # parts bins
        bx('bin', (0.28, 0.34, 0.2), (SX0 + 0.19 + k * 0.32, sym, lv[0] + 0.115), c, bev=0.014)
        bx('binlabel', (0.12, 0.004, 0.04), (SX0 + 0.19 + k * 0.32, SY0 - 0.003, lv[0] + 0.14), paper, bev=0)
    for k in range(3):
        bx('bin', (0.28, 0.34, 0.16), (SX0 + 0.19 + k * 0.32, sym, lv[1] + 0.095), (cream, acc, cream)[k], bev=0.014)
        bx('binlabel', (0.12, 0.004, 0.04), (SX0 + 0.19 + k * 0.32, SY0 - 0.003, lv[1] + 0.1), paper, bev=0)
    bx('flightbag', (0.4, 0.26, 0.3), (SX0 + 0.3, sym, lv[3] + 0.165), M('#4a4e57', 0.8, kind='fabric'), bev=0.04, segs=3)
    bx('flightbagzip', (0.4, 0.012, 0.02), (SX0 + 0.3, sym - 0.12, lv[3] + 0.25), acc, bev=0.003)
    for k in range(4):
        bx('logbook', (0.03, 0.22, 0.28), (SX0 + 0.62 + k * 0.035, sym, lv[3] + 0.165), (cream_d, acc_d, cream, steel_d)[k], bev=0.003)

# the helmet on the third shelf
HX, HY = sxm, sym - 0.02
HB = lv[2] + 0.015
with Thing('Thing_helmet') as hm:
    cy('base', 0.1, 0.03, (HX, HY, HB + 0.015), birch_d, verts=22)
    cy('yoke', 0.09, 0.03, (HX, HY, HB + 0.045), acc, verts=24)
    cy('collar', 0.13, 0.06, (HX, HY, HB + 0.09), M('#c9c8c0', 0.4, kind='plastic'), verts=24)
    R.ball('shell', 0.175, (HX, HY, HB + 0.25), M('#ecebe4', 0.35, kind='plastic'), scale=(1.0, 1.05, 1.02), segs=28, rings=16)
    bx('crest', (0.04, 0.3, 0.02), (HX, HY, HB + 0.425), acc, bev=0.006)
    R.ball('visor', 0.15, (HX, HY - 0.07, HB + 0.245), M('#2a3a46', 0.1), scale=(0.98, 0.9, 0.8), segs=26, rings=14)
    bx('brow', (0.12, 0.06, 0.04), (HX, HY - 0.17, HB + 0.38), dark, bev=0.01)
    cy('lens', 0.014, 0.02, (HX + 0.03, HY - 0.205, HB + 0.38), black, rot=AY, verts=12, bev=0)
    cy('lens', 0.014, 0.02, (HX - 0.03, HY - 0.205, HB + 0.38), black, rot=AY, verts=12, bev=0)
    for sx in (-1, 1):
        cy('ear', 0.055, 0.05, (HX + sx * 0.175, HY + 0.01, HB + 0.25), M('#b8b7af', 0.4, kind='plastic'), rot=AX, verts=18)
        cy('earring', 0.058, 0.012, (HX + sx * 0.2, HY + 0.01, HB + 0.25), acc, rot=AX, verts=18, bev=0.001)
    cy('port', 0.04, 0.05, (HX, HY + 0.17, HB + 0.21), steel_d, rot=AY, verts=14)
xform(hm.objs, Matrix.Translation((HX, HY, HB)) @ Matrix.Scale(1.2, 4) @ Matrix.Translation((-HX, -HY, -HB)))
R.turn(hm.objs, pi / 5, (HX, HY, 0))

# ------------------------------------------------------------------------------------------------ the delta-wing logger on its stand
DX, DY = 1.72, -0.88
STZ = 0.78
with Thing('Thing_drone') as dr:
    for sx in (-0.4, 0.4):
        for sy in (-0.25, 0.25):
            bx('leg', (0.04, 0.04, STZ), (DX + sx, DY + sy, STZ / 2), steel_d, bev=0.006)
    bx('top', (0.92, 0.6, 0.035), (DX, DY, STZ - 0.01), birch, bev=0.006)
    bx('shelf', (0.84, 0.52, 0.02), (DX, DY, 0.3), birch_d, bev=0.004)
    bx('toprim', (0.94, 0.62, 0.012), (DX, DY, STZ + 0.01), acc, bev=0.003)
    bx('tub', (0.34, 0.26, 0.14), (DX - 0.2, DY + 0.02, 0.38), grey_c, bev=0.012)
    bx('tubLid', (0.34, 0.26, 0.02), (DX - 0.2, DY + 0.02, 0.46), M('#6c737b', 0.5, kind='plastic'), bev=0.006)
    bx('charger', (0.16, 0.1, 0.045), (DX + 0.22, DY - 0.05, 0.33), black, bev=0.008)
    bx('cradle', (0.1, 0.5, 0.07), (DX - 0.12, DY, STZ + 0.055), cream_d, bev=0.012)
    bx('cradle', (0.1, 0.5, 0.07), (DX + 0.2, DY, STZ + 0.055), cream_d, bev=0.012)
    A = []
    wing = [(0, 0.3), (-0.5, -0.1), (-0.5, -0.16), (0, -0.1), (0.5, -0.16), (0.5, -0.1)]
    A.append(slab_poly('wing', wing, 0.03, M('#f4f2ec', 0.45, kind='plastic'), bev=0.006))
    for sx in (-1, 1):
        A.append(bx('leadtape', (0.62, 0.016, 0.034), (sx * 0.25, 0.1, 0), acc, rot=(0, 0, sx * -math.atan2(0.4, 0.5)), bev=0.002))
        A.append(bx('elevon', (0.22, 0.07, 0.016), (sx * 0.38, -0.14, -0.002), acc, bev=0.003))
        A.append(bx('winglet', (0.012, 0.09, 0.07), (sx * 0.5, -0.14, 0.03), M('#f4f2ec', 0.45, kind='plastic'), bev=0.003))
    A.append(R.ball('pod', 0.07, (0, 0.0, 0.025), M('#3a3d44', 0.4, kind='plastic'), scale=(0.7, 2.0, 0.55), segs=18, rings=10))
    A.append(bx('hatch', (0.09, 0.14, 0.006), (0, 0.04, 0.056), acc, bev=0.002))
    A.append(bx('pcb', (0.07, 0.1, 0.004), (0, 0.04, 0.063), green_pcb, bev=0.0008))
    A.append(bx('chip', (0.025, 0.025, 0.006), (0.0, 0.06, 0.068), black, bev=0.001))
    A.append(bx('lipo', (0.04, 0.08, 0.016), (0, -0.12, 0.034), M('#3e73b8', 0.5, kind='plastic'), bev=0.004))
    A.append(cy('gps', 0.022, 0.012, (0, 0.2, 0.027), cream, verts=14))
    A.append(R.rod('pitot', (0, 0.3, 0.0), (0, 0.5, 0.0), 0.004, steel, 8))
    A.append(cy('motor', 0.026, 0.05, (0, -0.2, 0.0), steel_d, rot=AY, verts=14))
    A.append(cy('spinner', 0.022, 0.03, (0, -0.24, 0.0), acc, rot=AY, verts=14, r2=0.006))
    A.append(bx('prop', (0.3, 0.008, 0.026), (0, -0.265, 0.0), black, rot=(0, 0.9, 0), bev=0.002))
    xform(A, Matrix.Translation((DX + 0.04, DY, STZ + 0.16)) @ Matrix.Rotation(2.65, 4, 'Z') @ Matrix.Rotation(0.14, 4, 'X') @ Matrix.Scale(1.22, 4))
    bx('spareprop', (0.22, 0.02, 0.006), (DX + 0.33, DY + 0.2, STZ + 0.022), black, rot=(0, 0, 0.5), bev=0.002)
    wire('usb', [(DX + 0.15, DY - 0.1, STZ + 0.1), (DX + 0.1, DY - 0.28, STZ + 0.04), (DX + 0.22, DY - 0.2, 0.33)], 0.005, black)

# ------------------------------------------------------------------------------------------------ the planning table
PX, PY = -0.1, -1.2
PZ = 0.76
with Thing('Static') as pt:
    bx('tabletop', (1.6, 0.86, 0.045), (PX, PY, PZ - 0.0225), birch, bev=0.012, segs=3)
    bx('tableapron', (1.5, 0.76, 0.08), (PX, PY, PZ - 0.085), birch_d, bev=0.008)
    for sx in (-1, 1):
        for sy in (-1, 1):
            bx('tleg', (0.06, 0.06, PZ - 0.045), (PX + sx * 0.73, PY + sy * 0.37, (PZ - 0.045) / 2), steel_d, bev=0.01)
    # sectional chart, folded to a rectangle: colour fields, a grid, a plotted course
    bx('chart', (0.96, 0.66, 0.004), (PX - 0.1, PY + 0.02, PZ + 0.002), M('#ece3c8', 0.9, kind='paper'), rot=(0, 0, 0.06), bev=0.0005)
    for (cx, cyy, w, d, c) in ((-0.25, 0.1, 0.34, 0.26, '#c3d7e0'), (0.1, -0.12, 0.36, 0.3, '#c8d6ac'), (0.3, 0.14, 0.26, 0.2, '#dcc89a'),
                             (-0.3, -0.18, 0.28, 0.16, '#c8d6ac')):
        bx('chartfield', (w, d, 0.002), (PX - 0.1 + cx, PY + 0.02 + cyy, PZ + 0.0045), M(c, 0.9, kind='paper'), rot=(0, 0, 0.06), bev=0.0003)
    for k in range(-2, 3):
        bx('gridv', (0.002, 0.64, 0.001), (PX - 0.1 + k * 0.18, PY + 0.02, PZ + 0.0056), M('#b8a888', 0.9), rot=(0, 0, 0.06), bev=0)
        bx('gridh', (0.94, 0.002, 0.001), (PX - 0.1, PY + 0.02 + k * 0.14, PZ + 0.0056), M('#b8a888', 0.9), rot=(0, 0, 0.06), bev=0)
    wire('course', [(PX - 0.45, PY - 0.17, PZ + 0.008), (PX - 0.15, PY + 0.03, PZ + 0.008), (PX + 0.1, PY + 0.1, PZ + 0.008), (PX + 0.3, PY - 0.1, PZ + 0.008)],
         0.0025, M('#a9406e', 0.5))
    bx('plotter', (0.3, 0.05, 0.004), (PX - 0.05, PY - 0.2, PZ + 0.011), M('#dfe6ea', 0.3, kind='plastic'), rot=(0, 0, 0.45), bev=0.001)
    cy('e6b', 0.09, 0.008, (PX + 0.62, PY - 0.2, PZ + 0.004), M('#d8cdb6', 0.5), verts=28, bev=0.002)
    cy('e6bdial', 0.06, 0.004, (PX + 0.62, PY - 0.2, PZ + 0.01), acc, verts=24, bev=0)
    bx('pencil', (0.17, 0.008, 0.008), (PX + 0.4, PY - 0.3, PZ + 0.007), acc_d, rot=(0, 0, 0.3), bev=0.001)
    bx('kneeboard', (0.22, 0.3, 0.012), (PX + 0.63, PY + 0.15, PZ + 0.008), M('#4a4e57', 0.6, kind='plastic'), rot=(0, 0, 0.2), bev=0.004)
    bx('kneepaper', (0.17, 0.24, 0.002), (PX + 0.63, PY + 0.15, PZ + 0.0145), paper, rot=(0, 0, 0.2), bev=0)
    # headset: band, two cups, boom
    torus('hsband', 0.09, 0.008, (PX - 0.7, PY + 0.2, PZ + 0.09), black, rot=(0, 0, 0), seg=24)
    for sx in (-1, 1):
        cy('hscup', 0.045, 0.04, (PX - 0.7 + sx * 0.09, PY + 0.2, PZ + 0.04), M('#3a3d44', 0.5, kind='plastic'), rot=AX, verts=16, bev=0.006)
    cy('mug', 0.04, 0.1, (PX - 0.62, PY - 0.25, PZ + 0.05), white, verts=18)
    torus('mughandle', 0.025, 0.007, (PX - 0.57, PY - 0.25, PZ + 0.05), white, rot=(pi / 2, 0, 0), seg=12)
    # desk lamp
    lx, ly = PX + 0.7, PY + 0.34
    cy('lampbase', 0.06, 0.02, (lx, ly, PZ + 0.01), dark, verts=18)
    R.rod('lamparm1', (lx, ly, PZ + 0.02), (lx - 0.1, ly - 0.04, PZ + 0.32), 0.008, steel, 8)
    R.rod('lamparm2', (lx - 0.1, ly - 0.04, PZ + 0.32), (lx - 0.3, ly - 0.08, PZ + 0.38), 0.008, steel, 8)
    cy('shade', 0.08, 0.1, (lx - 0.33, ly - 0.085, PZ + 0.35), M('#e8e2d2', 0.4), rot=(0, pi / 2.3, 0), verts=22, r2=0.035)
    R.ball('bulb', 0.03, (lx - 0.33, ly - 0.085, PZ + 0.32), M('#ffe2b0', 0.3, emit=12.0, emit_color='#ffe2b0')).visible_shadow = False
# stool at the table
sp = (0.55, -0.4)
cy('stoolseat', 0.18, 0.06, (sp[0], sp[1], 0.52), birch_d, verts=32, bev=0.025)
for k in range(3):
    a = k * 2 * pi / 3 + 0.4
    R.rod('stoolleg', (sp[0], sp[1], 0.5), (sp[0] + 0.19 * math.cos(a), sp[1] + 0.19 * math.sin(a), 0.01), 0.013, steel, 8)

# ------------------------------------------------------------------------------------------------ credenza under the window, clock
with Thing('Static') as cr:
    bx('credenza', (1.8, 0.36, 0.84), ((WY0 + WY1) / 2, Y1 - 0.2, 0.42), birch_d, bev=0.012, segs=3)
    bx('credtop', (1.84, 0.4, 0.04), ((WY0 + WY1) / 2, Y1 - 0.2, 0.86), birch, bev=0.01)
    for k in range(3):
        bx('credpanel', (0.54, 0.012, 0.66), (WY0 + 0.3 + k * 0.6, Y1 - 0.385, 0.42), birch, bev=0.006)
        bx('credpull', (0.1, 0.014, 0.02), (WY0 + 0.3 + k * 0.6, Y1 - 0.397, 0.66), steel, bev=0.006)
    for k in range(3):                                                       # logbooks
        bx('logbook', (0.22, 0.3, 0.035), (1.78, Y1 - 0.2, 0.9 + k * 0.037), (cream_d, acc_d, cream)[k], rot=(0, 0, 0.1 * k), bev=0.004)
    bx('hht', (0.06, 0.04, 0.16), (0.7, Y1 - 0.18, 0.96), black, bev=0.01)          # handheld radio
    R.rod('hhtant', (0.7, Y1 - 0.18, 1.04), (0.7, Y1 - 0.18, 1.2), 0.005, black, 6)
cy('clock', 0.17, 0.04, (-0.1, Y1 - 0.02, 2.4), dark, rot=AY, verts=26)
cy('clockface', 0.15, 0.006, (-0.1, Y1 - 0.045, 2.4), M('#f1eee6', 0.5), rot=AY, verts=26, bev=0)
bx('hand', (0.008, 0.004, 0.11), (-0.1, Y1 - 0.052, 2.44), black, bev=0)
bx('hand', (0.08, 0.004, 0.008), (-0.06, Y1 - 0.052, 2.4), black, bev=0)
# the chart tube leaning in the back corner
cy('charttube', 0.04, 0.8, (2.35, Y1 - 0.1, 0.4), cream_d, verts=16)
cy('charttube', 0.04, 0.8, (2.27, Y1 - 0.12, 0.4), acc, verts=16)

# ------------------------------------------------------------------------------------------------ light
tz = 2.62
K = float(os.environ.get('HANGAR_KEY', '0.5'))
R.light('AREA', 'key', (0.0, 0.0, tz - 0.05), '#fff0dc', 130 * K, aim=(0, 0, -1), shape='RECTANGLE', size=3.4, size_y=2.8)
R.light('AREA', 'tube', (PX, PY, tz - 0.06), '#fff0dc', 30 * K, aim=(0, 0, -1), shape='RECTANGLE', size=1.2, size_y=0.4)
R.light('AREA', 'window', (1.3, Y1 - 0.1, 1.7), '#fff3e2', 220 * K, aim=(0, -1, -0.25), shape='RECTANGLE', size=1.7, size_y=1.3)
R.light('SPOT', 'desklamp', (lx - 0.33, ly - 0.085, PZ + 0.3), '#ffd9a0', 90 * K, aim=(0, -0.3, -1.0), spot_size=math.radians(100), spot_blend=0.8, shadow_soft_size=0.06)
R.light('AREA', 'fill', (1.8, -1.6, 2.6), '#ffe6c8', 40 * K, aim=(-0.4, 0.5, -1), shape='SQUARE', size=2.6)

R.bake_room('hangar', focus=(0.05, 0.3, 0.95), exposure=float(os.environ.get('ROOM_EXPO', '0.9')), sat=1.05, look='AgX - Base Contrast', edge_tint='#e0b89a', edge=0.6)
