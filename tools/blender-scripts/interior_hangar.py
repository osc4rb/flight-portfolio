"""interior_hangar.py - the hangar's back room, baked (room_bake pipeline).

Run:  bash tools/blender-scripts/room_run.sh interior_hangar.py [draft]
Writes world/rooms/hangar/room.glb + baked.webp and .claude/shots/rooms/hangar-blender.png.

Corner workshop, 5.0 x 4.5 m, accent #f2c230. Things (clickable groups):
  Thing_drone     delta-wing flight-data logger aircraft on a stand (front right)
  Thing_rack      ADS-B receiver rack with radios and an antenna mast (back wall)
  Thing_receiver  GPS-free navigation receiver: SDR box, helical + patch antennas on a tripod (left)
  Thing_helmet    spacesuit helmet with an AR visor on a stand (centre)
  Thing_board     steel board of real printouts, left wall (site-hangar, airfield, site-garage, site-lab)
  Exit            the personnel door in the left wall
Light: a warm work light and a ceiling strip, a cool daylight gap in the hangar door, cyan visor and LED practicals.
Sources: all geometry is built in code here; the printouts are the project's own renders and pages.
"""
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
import room_bake as R                                                          # noqa: E402

R.reset()
X0, X1, Y0, Y1, H = -2.5, 2.5, -2.25, 2.25, 2.85
YEL = '#f5b21a'
pi = math.pi


# ------------------------------------------------------------------------------------------------ helpers
def M(h, kind=None, rough=0.6, **kw):
    return R.mat(h, rough, 0.0, kind, **kw)                                    # metal stays 0: the bake has no glossy pass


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


def aim_matrix(pos, aim):
    q = Vector((0, -1, 0)).rotation_difference(Vector(aim).normalized())
    return Matrix.Translation(pos) @ q.to_matrix().to_4x4()


def spin(o, ang, pivot, axis='X'):
    xform([o], Matrix.Translation(pivot) @ Matrix.Rotation(ang, 4, axis) @ Matrix.Translation(-Vector(pivot)))


def corr(name, mapper, u0, u1, v0, v1, m, period=0.12, amp=0.016, back=0.1):
    """Corrugated steel sheet as a closed solid. mapper(u, t, v): t > 0 is toward the room."""
    n = max(1, round((u1 - u0) / period)); p = (u1 - u0) / n
    cyc = [(0, 0), (0.2, 1), (0.5, 1), (0.7, 0)]
    prof = [(u0 + (i + f) * p, h * amp) for i in range(n) for f, h in cyc] + [(u1, 0.0), (u1, -back), (u0, -back)]
    bm = bmesh.new()
    lo = [bm.verts.new(mapper(u, t, v0)) for u, t in prof]
    hi = [bm.verts.new(mapper(u, t, v1)) for u, t in prof]
    k = len(prof)
    for i in range(k):
        j = (i + 1) % k
        bm.faces.new((lo[i], lo[j], hi[j], hi[i]))
    bm.faces.new(lo[::-1]); bm.faces.new(hi)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    R.paint(o, m)
    return o


def slab_poly(name, pts, thick, m, loc=(0, 0, 0), bev=0.004):
    """A flat polygon (x, y list, counter-clockwise from above) thickened to a solid, centred on z = loc.z."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, y, 0) for x, y in pts], [], [tuple(range(len(pts)))]); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.location = loc
    s = o.modifiers.new('sol', 'SOLIDIFY'); s.thickness = thick; s.offset = 0
    b = o.modifiers.new('bev', 'BEVEL'); b.width = bev; b.segments = 2; b.limit_method = 'ANGLE'
    R.paint(o, m)
    return o


def wire(name, pts, r, m, res=3):
    return R.tube(name, pts, r, m, res=res)


# ------------------------------------------------------------------------------------------------ materials
epoxy = M('#2b333f', 'concrete', 0.3, scale=0.9)
slabm = M('#555a66', 'concrete', 0.9)
wallm = M('#2f4a7c', 'plastic', 0.5)
wallm2 = M('#293f69', 'plastic', 0.5)
steel = M('#8190aa', 'metal', 0.35)
steel2 = M('#3a4558', 'metal', 0.4)
dark = M('#23272d', 'plastic', 0.5)
black = M('#121417', 'plastic', 0.5)
yel = M(YEL, 'plastic', 0.45)
yel2 = M('#d9a91c', 'plastic', 0.5)
white = M('#d6d5cc', 'plastic', 0.4)
red = M('#b3302a', 'plastic', 0.4)
blue = M('#2f66b8', 'plastic', 0.5)
green = M('#2f8a52', 'plastic', 0.5)
orange = M('#e0701c', 'plastic', 0.5)
olive = M('#59623a', 'plastic', 0.55)
wood = M('#b08a58', 'wood', 0.6)
paintY = M(YEL, None, 0.35)
paintW = M('#e4e3dc', None, 0.4)


def led(c, k=6.0):
    return M(c, None, 0.3, emit=k)


# ------------------------------------------------------------------------------------------------ room shell
bx('slab', (5.2, 4.7, 0.12), (-0.1, 0.1, -0.06), slabm, bev=0.012)
bx('floor', (5.0, 4.5, 0.012), (0, 0, 0.0), epoxy, bev=0.002)

# back wall (+Y): sheet metal, with a 2.0 m opening for the hangar door at X 0.3..2.3
bw = lambda u, t, v: (u, Y1 - t, v)
lw = lambda u, t, v: (X0 + t, u, v)
corr('wallB', bw, -2.6, 0.3, 0.0, H, wallm)
corr('wallB', bw, 2.3, 2.5, 0.0, H, wallm)
corr('wallB', bw, 0.3, 2.3, 2.5, H, wallm)
corr('wallL', lw, Y0, 2.35, 0.0, H, wallm2)
bx('capB', (5.2, 0.16, 0.05), (-0.05, Y1 + 0.03, H + 0.025), dark, bev=0.005)
bx('capL', (0.16, 4.7, 0.05), (X0 - 0.03, 0.05, H + 0.025), dark, bev=0.005)
bx('skirtB', (5.0, 0.03, 0.12), (0, Y1 - 0.015, 0.06), steel2, bev=0.004)
bx('skirtL', (0.03, 4.5, 0.12), (X0 + 0.015, 0, 0.06), steel2, bev=0.004)
bx('bandB', (2.9, 0.03, 0.08), (-1.15, Y1 - 0.03, 1.08), yel, bev=0.003)         # painted band, back wall
bx('bandL', (0.03, 4.5, 0.08), (X0 + 0.03, 0, 1.08), yel, bev=0.003)
for z in (0.6, 1.9):                                                              # wall stiffeners
    bx('rail', (0.03, 4.5, 0.05), (X0 + 0.035, 0, z), steel2, bev=0.004)

# hangar-door opening: frame, sill, daylight behind it, and the leaf slid part way across
bx('jambL', (0.1, 0.09, 2.52), (0.3, Y1 - 0.045, 1.26), steel2, bev=0.008)
bx('jambR', (0.1, 0.09, 2.52), (2.3, Y1 - 0.045, 1.26), steel2, bev=0.008)
bx('head', (2.1, 0.1, 0.12), (1.3, Y1 - 0.05, 2.56), steel2, bev=0.008)
bx('sill', (2.0, 0.34, 0.03), (1.3, Y1 - 0.02, 0.015), steel, bev=0.004)
for k in range(8):
    bx('hz', (0.13, 0.2, 0.006), (0.4 + k * 0.26, Y1 - 0.34, 0.01), yel if k % 2 == 0 else black, rot=(0, 0, 0.7), bev=0.0005)
R.wall_plane('sky', 2.3, 1.62, (1.15, Y1 + 0.3, 1.76), '-Y', M('#9fc2ff', None, 0.5, emit=2.4))
R.wall_plane('apron', 2.3, 0.95, (1.15, Y1 + 0.3, 0.475), '-Y', M('#59616a', 'concrete', 0.8, emit=0.45, emit_color='#6a8ab8'))
bx('farhangar', (1.1, 0.05, 0.55), (0.75, Y1 + 0.27, 1.2), M('#3a4048', None, 0.8, emit=0.15, emit_color='#5a78a8'), bev=0.002)
LEAF_X0, LEAF_X1 = 0.2, 1.5
LW = LEAF_X1 - LEAF_X0
corr('leaf', lambda u, t, v: (u, Y1 - 0.075 - t, v), LEAF_X0 + 0.06, LEAF_X1 - 0.06, 0.07, 2.52, M('#b4c2cc', 'plastic', 0.5), amp=0.03, back=0.03)
for z in (0.05, 2.54):
    bx('leafrail', (LW, 0.09, 0.07), ((LEAF_X0 + LEAF_X1) / 2, Y1 - 0.095, z), yel, bev=0.006)
for x in (LEAF_X0 + 0.03, LEAF_X1 - 0.03):
    bx('leafstile', (0.07, 0.09, 2.52), (x, Y1 - 0.095, 1.27), yel, bev=0.006)
bx('leafmid', (LW, 0.09, 0.06), ((LEAF_X0 + LEAF_X1) / 2, Y1 - 0.095, 1.25), yel, bev=0.006)
for k in range(7):                                                                # yellow-black chevrons on the foot
    bx('chev', (0.1, 0.01, 0.2), (LEAF_X0 + 0.12 + k * 0.17, Y1 - 0.15, 0.2), yel if k % 2 == 0 else black, rot=(0, 0.6, 0), bev=0.001)
bx('pull', (0.04, 0.05, 0.35), (LEAF_X1 - 0.12, Y1 - 0.16, 1.1), black, bev=0.01)
bx('topTrack', (2.6, 0.1, 0.07), (1.05, Y1 - 0.14, 2.66), steel2, bev=0.006)
for x in (0.45, 1.25):
    cy('roller', 0.05, 0.05, (x, Y1 - 0.14, 2.6), black, rot=AY, verts=14)
bx('stop', (0.1, 0.12, 0.2), (2.15, Y1 - 0.14, 2.6), yel, bev=0.01)
bx('floorguide', (0.05, 0.05, 0.03), (1.9, Y1 - 0.12, 0.02), yel2, bev=0.005)

# left wall: the exit door (leaf is the Exit group), hung on the wall plane
EY0, EY1, EH = 0.05, 0.92, 2.1
ey = (EY0 + EY1) / 2
bx('exitFrameT', (0.07, EY1 - EY0 + 0.16, 0.08), (X0 + 0.035, ey, EH + 0.04), yel2, bev=0.008)
bx('exitFrameA', (0.07, 0.08, EH + 0.04), (X0 + 0.035, EY0 - 0.04, (EH + 0.04) / 2), yel2, bev=0.008)
bx('exitFrameB', (0.07, 0.08, EH + 0.04), (X0 + 0.035, EY1 + 0.04, (EH + 0.04) / 2), yel2, bev=0.008)
with Thing('Exit') as ex:
    bx('leaf', (0.05, EY1 - EY0, EH), (X0 + 0.06, ey, EH / 2), M('#c99a1e', 'plastic', 0.45), bev=0.006)
    bx('kick', (0.012, EY1 - EY0 - 0.1, 0.25), (X0 + 0.09, ey, 0.17), steel2, bev=0.003)
    bx('window', (0.012, 0.22, 0.5), (X0 + 0.088, ey, 1.55), M('#1b2a38', None, 0.2, emit=0.5, emit_color='#7fb2e8'), bev=0.003)
    bx('lever', (0.05, 0.14, 0.03), (X0 + 0.12, EY1 - 0.12, 1.02), steel, bev=0.008)
    bx('hinge', (0.012, 0.04, 0.14), (X0 + 0.09, EY0 + 0.02, 0.4), black, bev=0.002)
    bx('hinge', (0.012, 0.04, 0.14), (X0 + 0.09, EY0 + 0.02, 1.7), black, bev=0.002)
    bx('closer', (0.06, 0.28, 0.07), (X0 + 0.12, ey + 0.1, EH - 0.09), steel2, bev=0.012)
bx('exitSign', (0.05, 0.34, 0.14), (X0 + 0.05, ey, EH + 0.25), M('#d9d8d2', 'plastic', 0.5), bev=0.006)
bx('exitGlow', (0.01, 0.3, 0.1), (X0 + 0.08, ey, EH + 0.25), led('#2fdc7a', 4.0), bev=0.002)
R.light('POINT', '__exit', (X0 + 0.3, ey, EH + 0.2), '#3adf86', 4, shadow_soft_size=0.1)

# conduit and cable tray along the top of both walls
bx('tray', (5.0, 0.3, 0.012), (0, Y1 - 0.24, 2.62), steel2, bev=0.002)
for y in (Y1 - 0.39, Y1 - 0.09):
    bx('trayside', (5.0, 0.012, 0.07), (0, y, 2.65), steel2, bev=0.002)
for k, (c, dy) in enumerate((('#14161a', 0), ('#2f6fd0', 0.05), ('#e0b020', 0.1), ('#14161a', 0.15), ('#b3302a', 0.2))):
    yy = Y1 - 0.4 + dy + 0.08
    wire('traywire', [(-2.35, yy, 2.64), (-0.8, yy, 2.64), (1.2, yy, 2.64), (2.35, yy, 2.64)], 0.008, M(c, 'plastic', 0.4))
cy('conduit', 0.022, 4.4, (X0 + 0.04, 0, 2.55), steel2, rot=AY, verts=12)
cy('conduit', 0.022, 4.4, (X0 + 0.04, 0, 2.43), steel2, rot=AY, verts=12)
for y in (-1.8, -0.4, 1.0, 2.1):
    bx('clamp', (0.04, 0.04, 0.2), (X0 + 0.04, y, 2.49), steel2, bev=0.004)


# floor paint
def pline(x0, y0, x1, y1, w=0.07, m=None):
    L = math.hypot(x1 - x0, y1 - y0)
    return bx('paint', (L, w, 0.004), ((x0 + x1) / 2, (y0 + y1) / 2, 0.008), m or paintY, rot=(0, 0, math.atan2(y1 - y0, x1 - x0)), bev=0.0006)


def prect(x0, y0, x1, y1, w=0.07, m=None):
    pline(x0 - w / 2, y0, x1 + w / 2, y0, w, m); pline(x0 - w / 2, y1, x1 + w / 2, y1, w, m)
    pline(x0, y0, x0, y1, w, m); pline(x1, y0, x1, y1, w, m)


prect(0.95, -1.5, 2.4, -0.25, 0.07)                                              # drone zone
prect(-1.9, -1.2, -0.35, 0.3, 0.05, paintW)                                      # receiver zone, white
pline(-0.9, 2.2, 0.2, 2.2, 0.07)
for k in range(5):
    pline(0.15 + k * 0.5, -2.2, 0.35 + k * 0.5, -2.2, 0.07, paintW)
# rubber mat in front of the rack, with a yellow edge
bx('mat', (1.1, 0.7, 0.014), (-0.5, 1.15, 0.012), M('#1b1d20', 'plastic', 0.9), bev=0.004)
for dy in (-0.35, 0.35):
    bx('matedge', (1.1, 0.03, 0.016), (-0.5, 1.15 + dy, 0.012), yel, bev=0.003)

# ------------------------------------------------------------------------------------------------ the rack
RX, RY = -0.55, 1.78
with Thing('Thing_rack') as rk:
    def P(x, y, z):
        return (RX + x, RY + y, z)
    for sx in (-0.28, 0.28):
        for sy in (-0.24, 0.24):
            bx('post', (0.045, 0.045, 1.72), P(sx, sy, 0.92), dark, bev=0.006)
    bx('plinth', (0.64, 0.58, 0.08), P(0, 0, 0.04), dark, bev=0.01)
    bx('topplate', (0.64, 0.58, 0.03), P(0, 0, 1.79), dark, bev=0.01)
    for sx in (-0.255, 0.255):                                                    # rack ears: front rails
        bx('rail', (0.03, 0.02, 1.6), P(sx, -0.255, 0.9), steel, bev=0.003)
    rows = [  # (z centre, height, colour, kind)
        (0.16, 0.06, '#26292e', 'pdu'), (0.27, 0.12, '#1c1e22', 'ups'), (0.40, 0.045, '#8a9199', 'switch'),
        (0.48, 0.045, '#3a3f45', 'patch'), (0.60, 0.09, '#17191c', 'radio'), (0.72, 0.09, '#1d3a2a', 'radio'),
        (0.84, 0.09, '#17191c', 'radio'), (0.96, 0.09, '#2a2420', 'radio'), (1.08, 0.045, '#3a3f45', 'patch'),
        (1.17, 0.07, '#8a9199', 'fan'), (1.27, 0.09, '#17191c', 'radio')]
    for z, h, c, kind in rows:
        bx('unit', (0.46, 0.38, h), P(0, -0.04, z), M(c, 'plastic', 0.5), bev=0.004)
        bx('faceplate', (0.5, 0.012, h + 0.004), P(0, -0.245, z), M(c, 'metal', 0.4) if kind in ('switch', 'fan') else M(c, 'plastic', 0.4), bev=0.002)
        if kind == 'radio':
            for dx in (-0.17, -0.09, 0.17):
                cy('knob', 0.016, 0.02, P(dx, -0.262, z), M('#cfd3d8', 'plastic', 0.4), rot=AY, verts=14)
            bx('display', (0.12, 0.006, 0.03), P(0.04, -0.254, z + 0.012), led('#ffb040' if z in (0.60, 0.84) else '#4af0a0', 5.0), bev=0.001)
            bx('slot', (0.06, 0.006, 0.012), P(0.04, -0.254, z - 0.022), black, bev=0.001)
            cy('led', 0.005, 0.006, P(0.2, -0.254, z + 0.025), led('#45ff7a', 7.0), rot=AY, verts=8, bev=0)
        elif kind in ('switch', 'patch'):
            for k in range(12):
                bx('port', (0.022, 0.008, 0.016), P(-0.19 + k * 0.034, -0.254, z), black, bev=0.001)
                if kind == 'switch':
                    cy('led', 0.003, 0.004, P(-0.19 + k * 0.034, -0.254, z + 0.014), led('#45ff7a' if k % 3 else '#ffb040', 6.0), rot=AY, verts=6, bev=0)
        elif kind == 'fan':
            for dx in (-0.14, 0, 0.14):
                cy('fan', 0.028, 0.008, P(dx, -0.254, z), black, rot=AY, verts=18, bev=0)
        elif kind == 'ups':
            bx('led', (0.04, 0.006, 0.012), P(0.15, -0.254, z + 0.03), led('#45ff7a', 6.0), bev=0.001)
            bx('vent', (0.3, 0.006, 0.05), P(-0.06, -0.254, z - 0.01), black, bev=0.001)
        elif kind == 'pdu':
            for k in range(7):
                bx('outlet', (0.03, 0.008, 0.03), P(-0.17 + k * 0.058, -0.254, z), black, bev=0.001)
    # a tray with a laptop that shows a real render
    bx('tray', (0.5, 0.34, 0.012), P(0, -0.38, 1.4), steel, bev=0.002)
    bx('laptopbase', (0.34, 0.23, 0.02), P(0, -0.38, 1.416), M('#2a2d33', 'plastic', 0.4), bev=0.006)
    bx('keys', (0.29, 0.13, 0.004), P(0, -0.35, 1.428), black, bev=0.001)
    lid = bx('lidback', (0.34, 0.012, 0.22), P(0, -0.275, 1.54), M('#2a2d33', 'plastic', 0.4), bev=0.004)
    scr = R.screen('island', 0.3, 0.19, P(0, -0.283, 1.54), '-Y', glow=1.4)
    spin(scr, -0.2, P(0, -0.28, 1.43)); spin(lid, -0.2, P(0, -0.28, 1.43))
    # the antenna: a mast clamp on the top plate, a fibreglass colinear and a GPS puck
    bx('clamp', (0.08, 0.08, 0.05), P(0.2, 0.05, 1.835), steel2, bev=0.006)
    cy('mast', 0.016, 0.7, P(0.2, 0.05, 2.2), white, verts=14)
    cy('mastcap', 0.02, 0.05, P(0.2, 0.05, 2.56), steel, verts=14)
    for k in range(3):
        cy('mastband', 0.018, 0.012, P(0.2, 0.05, 1.95 + k * 0.2), black, verts=14, bev=0)
    cy('puck', 0.045, 0.03, P(-0.15, 0.05, 1.82), M('#d9d8d2', 'plastic', 0.4), verts=18)
    # cabling: down the right side, patch leads on the front, a bundle out of the bottom
    wire('coax', [P(0.2, 0.05, 1.85), P(0.3, 0.1, 1.5), P(0.31, 0.0, 1.0), P(0.3, -0.2, 0.62)], 0.006, black)
    for k, c in enumerate(('#2f66b8', '#e0b020', '#b3302a', '#2f8a52')):
        wire('patch', [P(-0.15 + k * 0.05, -0.26, 0.48), P(-0.18 + k * 0.05, -0.34, 0.44), P(-0.2 + k * 0.05, -0.33, 0.42), P(-0.17 + k * 0.05, -0.26, 0.4)], 0.005, M(c, 'plastic', 0.4))
    wire('feed', [P(0.1, -0.24, 0.16), P(0.15, -0.5, 0.03), P(0.3, -0.8, 0.012), P(0.0, -1.2, 0.012)], 0.012, black)
    wire('feed2', [P(0.0, -0.24, 0.27), P(0.05, -0.55, 0.03), P(-0.1, -0.9, 0.012), P(-0.4, -1.4, 0.012)], 0.007, M('#2f66b8', 'plastic', 0.4))
R.turn(rk.objs, 0.3, (RX, RY, 0))

# ------------------------------------------------------------------------------------------------ the receiver on a tripod
TX, TY = -1.25, -0.5
with Thing('Thing_receiver') as rc:
    top = 1.25
    for a in (0.5, 0.5 + 2.094, 0.5 + 4.188):
        foot = (TX + 0.55 * math.cos(a), TY + 0.55 * math.sin(a), 0.02)
        R.rod('leg', foot, (TX + 0.04 * math.cos(a), TY + 0.04 * math.sin(a), top - 0.08), 0.014, steel, 10)
        bx('foot', (0.07, 0.05, 0.02), foot, black, rot=(0, 0, a), bev=0.005)
        mid = (TX + 0.3 * math.cos(a), TY + 0.3 * math.sin(a), 0.5)
        bx('collar', (0.03, 0.03, 0.09), mid, yel, rot=(0, 0, a), bev=0.004)
    cy('head', 0.045, 0.1, (TX, TY, top - 0.05), steel2, verts=16)
    cy('column', 0.016, 0.28, (TX, TY, top + 0.1), steel, verts=12)
    cy('plate', 0.17, 0.015, (TX, TY, top + 0.245), steel2, verts=28)               # ground plane
    cy('plateEdge', 0.172, 0.006, (TX, TY, top + 0.255), yel, verts=28, bev=0)
    # patch antenna: ceramic square on the ground plane
    bx('patch', (0.1, 0.1, 0.012), (TX + 0.08, TY - 0.03, top + 0.268), M('#d8d0bc', 'plastic', 0.5), bev=0.003)
    bx('patchtop', (0.09, 0.09, 0.004), (TX + 0.08, TY - 0.03, top + 0.276), M('#c19a40', None, 0.4), bev=0.001)
    # quadrifilar helix: radome tube, four wires
    cy('radome', 0.075, 0.3, (TX - 0.06, TY + 0.03, top + 0.4), M('#e8e7e1', 'plastic', 0.35), verts=22)
    cy('radcap', 0.077, 0.03, (TX - 0.06, TY + 0.03, top + 0.55), M('#2a2d33', 'plastic', 0.4), verts=22)
    for q in range(4):
        pts = []
        for i in range(10):
            ang = q * pi / 2 + i * 0.45
            pts.append((TX - 0.06 + 0.082 * math.cos(ang), TY + 0.03 + 0.082 * math.sin(ang), top + 0.265 + i * 0.026))
        wire('helix', pts, 0.0045, M('#c19a40', None, 0.4), res=2)
    # the SDR box and a battery in an open case under the tripod
    bx('case', (0.44, 0.3, 0.14), (TX + 0.02, TY + 0.02, 0.09), olive, rot=(0, 0, 0.4), bev=0.014)
    bx('caseLid', (0.44, 0.3, 0.012), (TX + 0.02, TY + 0.02, 0.166), M('#475030', 'plastic', 0.5), rot=(0, 0, 0.4), bev=0.004)
    bx('sdr', (0.2, 0.13, 0.05), (TX + 0.02, TY + 0.02, 0.2), M('#2f66b8', 'metal', 0.4), rot=(0, 0, 0.4), bev=0.008)
    for k in range(7):
        d = (k - 3) * 0.016
        bx('fin', (0.18, 0.006, 0.012), (TX + 0.02 - d * math.sin(0.4), TY + 0.02 + d * math.cos(0.4), 0.232), M('#2f66b8', 'metal', 0.4), rot=(0, 0, 0.4), bev=0.0015)
    bx('sdrled', (0.012, 0.012, 0.006), (TX + 0.075, TY - 0.03, 0.228), led('#45ff7a', 7.0), bev=0.001)
    for dy in (-0.045, 0.0, 0.045):
        cy('sma', 0.007, 0.03, (TX + 0.02 + 0.1 * math.cos(0.4) - dy * math.sin(0.4), TY + 0.02 + 0.1 * math.sin(0.4) + dy * math.cos(0.4), 0.2), yel2, rot=(0, pi / 2, 0.4), verts=8, bev=0)
    bx('battery', (0.14, 0.07, 0.07), (TX - 0.13, TY + 0.1, 0.205), yel, rot=(0, 0, 0.9), bev=0.008)
    wire('coax1', [(TX + 0.12, TY + 0.0, 0.2), (TX + 0.3, TY + 0.1, 0.3), (TX + 0.2, TY + 0.2, 0.7), (TX + 0.03, TY + 0.03, top + 0.26)], 0.006, black)
    wire('coax2', [(TX + 0.1, TY + 0.1, 0.2), (TX + 0.25, TY + 0.25, 0.3), (TX - 0.1, TY + 0.2, 0.8), (TX - 0.06, TY + 0.03, top + 0.28)], 0.006, M('#2f66b8', 'plastic', 0.4))
    wire('usb', [(TX - 0.1, TY - 0.05, 0.2), (TX - 0.35, TY - 0.2, 0.03), (TX - 0.6, TY - 0.4, 0.012), (TX - 0.9, TY - 0.5, 0.012)], 0.006, black)

# ------------------------------------------------------------------------------------------------ the helmet on its stand
HX, HY = 0.15, -0.4
with Thing('Thing_helmet') as hm:
    for k in range(3):
        a = 0.3 + k * 2.094
        bx('standleg', (0.3, 0.035, 0.03), (HX + 0.15 * math.cos(a), HY + 0.15 * math.sin(a), 0.03), steel2, rot=(0, 0, a), bev=0.006)
    cy('hub', 0.05, 0.05, (HX, HY, 0.05), dark, verts=16)
    cy('post', 0.022, 0.95, (HX, HY, 0.52), steel, verts=14)
    cy('postband', 0.026, 0.05, (HX, HY, 0.4), yel, verts=14, bev=0.002)
    cy('neck', 0.075, 0.06, (HX, HY, 1.0), steel2, verts=20)
    cy('yoke', 0.13, 0.03, (HX, HY, 1.045), yel, verts=26)
    R.ball('shell', 0.175, (HX, HY, 1.24), M('#ecebe4', 'plastic', 0.35), scale=(1.0, 1.05, 1.02), segs=28, rings=16)
    cy('collar', 0.14, 0.06, (HX, HY, 1.085), M('#c9c8c0', 'plastic', 0.4), verts=24)
    bx('crest', (0.04, 0.3, 0.02), (HX, HY, 1.415), yel, bev=0.006)
    # visor: dark glass with a teal AR glow
    R.ball('visor', 0.15, (HX, HY - 0.07, 1.235), M('#0c1d2a', None, 0.1, emit=0.9, emit_color='#1fb5d8'), scale=(0.98, 0.9, 0.8), segs=26, rings=14)
    bx('hudbar', (0.1, 0.006, 0.012), (HX, HY - 0.208, 1.205), led('#4fe6ff', 8.0), bev=0.002)
    bx('hudbar', (0.05, 0.006, 0.012), (HX + 0.045, HY - 0.208, 1.255), led('#4fe6ff', 8.0), bev=0.002)
    cy('hudring', 0.026, 0.006, (HX - 0.04, HY - 0.208, 1.25), led('#4fe6ff', 6.0), rot=AY, verts=20, bev=0)
    # sensors and the AR module on the brow, ear caps, lamps, a hose
    bx('brow', (0.12, 0.06, 0.04), (HX, HY - 0.17, 1.37), dark, bev=0.01)
    cy('lens', 0.014, 0.02, (HX + 0.03, HY - 0.205, 1.37), black, rot=AY, verts=12, bev=0)
    cy('lens', 0.014, 0.02, (HX - 0.03, HY - 0.205, 1.37), black, rot=AY, verts=12, bev=0)
    cy('ledrec', 0.006, 0.01, (HX, HY - 0.2, 1.37), led('#ff3a2a', 8.0), rot=AY, verts=8, bev=0)
    for sx in (-1, 1):
        cy('ear', 0.055, 0.05, (HX + sx * 0.175, HY + 0.01, 1.24), M('#b8b7af', 'plastic', 0.4), rot=AX, verts=18)
        cy('earring', 0.058, 0.012, (HX + sx * 0.2, HY + 0.01, 1.24), yel, rot=AX, verts=18, bev=0.001)
        bx('lamp', (0.05, 0.05, 0.035), (HX + sx * 0.12, HY - 0.1, 1.39), dark, bev=0.008)
    cy('port', 0.04, 0.05, (HX, HY + 0.17, 1.2), steel2, rot=AY, verts=14)
    wire('hose', [(HX, HY + 0.2, 1.2), (HX + 0.1, HY + 0.4, 1.0), (HX + 0.2, HY + 0.45, 0.4), (HX + 0.35, HY + 0.35, 0.012)], 0.016, M('#e0e0d8', 'plastic', 0.5))
    wire('comms', [(HX - 0.17, HY, 1.2), (HX - 0.3, HY + 0.1, 0.9), (HX - 0.28, HY + 0.15, 0.3), (HX - 0.4, HY + 0.1, 0.012)], 0.007, black)
xform(hm.objs, Matrix.Translation((HX, HY, 0)) @ Matrix.Scale(1.25, 4) @ Matrix.Translation((-HX, -HY, 0)))
R.turn(hm.objs, pi / 4, (HX, HY, 0))
R.light('POINT', '__visor', (HX + 0.38, HY - 0.38, 1.4), '#38d8ff', 45, shadow_soft_size=0.06)

# ------------------------------------------------------------------------------------------------ the delta-wing logger on its stand
DX, DY = 1.72, -0.88
STZ = 0.78
with Thing('Thing_drone') as dr:
    for sx in (-0.4, 0.4):
        for sy in (-0.25, 0.25):
            bx('leg', (0.04, 0.04, STZ), (DX + sx, DY + sy, STZ / 2), yel, bev=0.006)
    bx('top', (0.92, 0.6, 0.035), (DX, DY, STZ - 0.01), M('#2b3037', 'plastic', 0.5), bev=0.006)
    bx('shelf', (0.84, 0.52, 0.02), (DX, DY, 0.3), steel2, bev=0.004)
    bx('toprim', (0.94, 0.62, 0.012), (DX, DY, STZ + 0.01), yel, bev=0.003)
    bx('tub', (0.34, 0.26, 0.14), (DX - 0.2, DY + 0.02, 0.38), orange, bev=0.012)
    bx('tubLid', (0.34, 0.26, 0.02), (DX - 0.2, DY + 0.02, 0.46), M('#2b3037', 'plastic', 0.5), bev=0.006)
    bx('charger', (0.16, 0.1, 0.045), (DX + 0.22, DY - 0.05, 0.33), black, bev=0.008)
    bx('cradle', (0.1, 0.5, 0.07), (DX - 0.12, DY, STZ + 0.055), black, bev=0.012)
    bx('cradle', (0.1, 0.5, 0.07), (DX + 0.2, DY, STZ + 0.055), black, bev=0.012)
    # airframe built about the origin (nose +Y, up +Z), then pitched, yawed and moved
    A = []
    wing = [(0, 0.3), (-0.5, -0.1), (-0.5, -0.16), (0, -0.1), (0.5, -0.16), (0.5, -0.1)]
    A.append(slab_poly('wing', wing, 0.03, M('#ecebe4', 'plastic', 0.45), bev=0.006))
    for sx in (-1, 1):
        A.append(bx('leadtape', (0.62, 0.016, 0.034), (sx * 0.25, 0.1, 0), yel, rot=(0, 0, sx * -math.atan2(0.4, 0.5)), bev=0.002))
        A.append(bx('elevon', (0.22, 0.07, 0.016), (sx * 0.38, -0.14, -0.002), orange, bev=0.003))
        A.append(bx('winglet', (0.012, 0.09, 0.07), (sx * 0.5, -0.14, 0.03), M('#ecebe4', 'plastic', 0.45), bev=0.003))
        A.append(R.ball('navled', 0.007, (sx * 0.5, -0.1, 0.07), led('#ff2a2a' if sx < 0 else '#35ff6a', 9.0), segs=8, rings=5))
    A.append(R.ball('pod', 0.07, (0, 0.0, 0.025), M('#26292e', 'plastic', 0.4), scale=(0.7, 2.0, 0.55), segs=18, rings=10))
    A.append(bx('hatch', (0.09, 0.14, 0.006), (0, 0.04, 0.056), yel, bev=0.002))
    A.append(bx('pcb', (0.07, 0.1, 0.004), (0, 0.04, 0.063), M('#1f7a46', 'plastic', 0.4), bev=0.0008))
    A.append(bx('chip', (0.025, 0.025, 0.006), (0.0, 0.06, 0.068), black, bev=0.001))
    A.append(bx('sd', (0.02, 0.026, 0.003), (0.02, 0.01, 0.067), M('#c19a40', None, 0.4), bev=0.0005))
    A.append(bx('lipo', (0.04, 0.08, 0.016), (0, -0.12, 0.034), blue, bev=0.004))
    A.append(cy('gps', 0.022, 0.012, (0, 0.2, 0.027), M('#d9d8d2', 'plastic', 0.4), verts=14))
    A.append(R.rod('pitot', (0, 0.3, 0.0), (0, 0.5, 0.0), 0.004, steel, 8))
    A.append(cy('motor', 0.026, 0.05, (0, -0.2, 0.0), M('#8d939b', 'metal', 0.4), rot=AY, verts=14))
    A.append(cy('spinner', 0.022, 0.03, (0, -0.24, 0.0), red, rot=AY, verts=14, r2=0.006))
    A.append(bx('prop', (0.3, 0.008, 0.026), (0, -0.265, 0.0), black, rot=(0, 0.9, 0), bev=0.002))
    A.append(wire('lead', [(0.02, -0.12, 0.04), (0.07, -0.18, 0.08), (0.09, -0.25, 0.04)], 0.003, M('#b3302a', 'plastic', 0.4)))
    xform(A, Matrix.Translation((DX + 0.04, DY, STZ + 0.16)) @ Matrix.Rotation(2.65, 4, 'Z') @ Matrix.Rotation(0.14, 4, 'X') @ Matrix.Scale(1.22, 4))
    bx('spareprop', (0.22, 0.02, 0.006), (DX + 0.33, DY + 0.2, STZ + 0.022), black, rot=(0, 0, 0.5), bev=0.002)
    wire('usb', [(DX + 0.15, DY - 0.1, STZ + 0.1), (DX + 0.1, DY - 0.28, STZ + 0.04), (DX + 0.22, DY - 0.2, 0.33)], 0.005, black)

# ------------------------------------------------------------------------------------------------ the board of printouts
BY, BZ0, BZ1, BW = -1.25, 0.82, 2.04, 1.62
BXc = X0 + 0.05
with Thing('Thing_board') as bd:
    bx('boardback', (0.035, BW, BZ1 - BZ0), (BXc, BY, (BZ0 + BZ1) / 2), M('#2c333b', 'plastic', 0.6), bev=0.006)
    for dy in (-BW / 2, BW / 2):
        bx('frameV', (0.05, 0.04, BZ1 - BZ0 + 0.04), (BXc, BY + dy, (BZ0 + BZ1) / 2), yel, bev=0.006)
    for z in (BZ0 - 0.02, BZ1 + 0.02):
        bx('frameH', (0.05, BW + 0.08, 0.04), (BXc, BY, z), yel, bev=0.006)
    bx('ledge', (0.1, BW, 0.025), (BXc + 0.03, BY, BZ0 - 0.03), steel2, bev=0.004)
    for k, c in enumerate(('#e0b020', '#e4e3dc', '#b3302a')):                      # pens on the ledge
        cy('pen', 0.007, 0.13, (BXc + 0.06, BY - 0.5 + k * 0.05, BZ0 - 0.0), M(c, 'plastic', 0.4), rot=AY, verts=8, bev=0)
    prints = [('site-hangar', -0.4, 1.66, 0.72, 0.45, 0.012), ('airfield', 0.4, 1.66, 0.72, 0.405, -0.014),
              ('site-garage', -0.4, 1.13, 0.72, 0.45, -0.01), ('site-lab', 0.4, 1.13, 0.72, 0.45, 0.016)]
    mags = [red, blue, yel2, green]
    for i, (key, dy, z, w, h, tilt) in enumerate(prints):
        o = R.screen(key, w, h, (X0 + 0.074, BY + dy, z), '+X', glow=0.35)
        spin(o, tilt, (X0 + 0.074, BY + dy, z), 'X')
        for sx in (-1, 1):
            cy('magnet', 0.014, 0.012, (X0 + 0.085, BY + dy + sx * (w / 2 - 0.03), z + h / 2 - 0.03), mags[i], rot=AX, verts=12, bev=0.002)
    for (dy, z, c) in ((0.0, 1.42, '#f0d040'), (-0.72, 1.9, '#f08a30'), (0.73, 0.98, '#f0d040')):
        bx('note', (0.01, 0.07, 0.07), (X0 + 0.08, BY + dy, z), M(c, 'paper', 0.8), rot=(0.1, 0, 0), bev=0.001)
    bx('stub', (0.008, 0.13, 0.16), (X0 + 0.078, BY + 0.0, 1.9), M('#e4e3dc', 'paper', 0.8), rot=(0.03, 0, 0), bev=0.001)
R.light('AREA', '__boardlight', (X0 + 0.25, BY, 2.18), '#ffc070', 50, aim=(-0.4, 0, -1), shape='RECTANGLE', size=0.15, size_y=1.4, spread=pi * 0.8)
bx('boardlamp', (0.08, BW - 0.2, 0.05), (X0 + 0.1, BY, 2.17), steel2, bev=0.01)
bx('boardlampglow', (0.02, BW - 0.3, 0.012), (X0 + 0.12, BY, 2.145), led('#ffe0b0', 3.0), bev=0.002)


# ------------------------------------------------------------------------------------------------ dressing
def case(name, x, y, z, w, d, h, col, rot=0.0, latch=True):
    c = M(col, 'plastic', 0.5)
    bx(name, (w, d, h), (x, y, z + h / 2), c, rot=(0, 0, rot), bev=0.022, segs=4)
    bx(name + 'seam', (w + 0.004, d + 0.004, 0.008), (x, y, z + h * 0.62), black, rot=(0, 0, rot), bev=0.001)
    c_, s_ = math.cos(rot), math.sin(rot)
    bx(name + 'hdl', (w * 0.34, 0.03, 0.02), (x, y, z + h + 0.008), black, rot=(0, 0, rot), bev=0.008, segs=3)
    for sx in (-1, 1):
        for sy in (-1, 1):
            ox, oy = sx * (w / 2 - 0.02), sy * (d / 2 - 0.02)
            bx(name + 'cap', (0.05, 0.05, 0.05), (x + ox * c_ - oy * s_, y + ox * s_ + oy * c_, z + 0.025), steel2, rot=(0, 0, rot), bev=0.01, segs=2)
    if latch:
        for s in (-1, 1):
            ox, oy = s * w * 0.28, -d / 2 - 0.005
            bx(name + 'latch', (0.05, 0.012, 0.035), (x + ox * c_ - oy * s_, y + ox * s_ + oy * c_, z + h * 0.62), steel, rot=(0, 0, rot), bev=0.003)


# shelving against the left wall, Y 1.2..2.15
SY0, SY1, SD = 1.2, 2.15, 0.4
SX = X0 + SD / 2 + 0.03
for sy in (SY0, SY1):
    for sx in (-SD / 2, SD / 2):
        bx('shelfpost', (0.04, 0.04, 2.1), (SX + sx, sy, 1.05), M('#2f5f9a', 'plastic', 0.5), bev=0.005)
for z in (0.12, 0.62, 1.12, 1.62, 2.08):
    bx('plank', (SD, SY1 - SY0 + 0.04, 0.03), (SX, (SY0 + SY1) / 2, z), M('#8d949b', 'metal', 0.4), bev=0.004)
    bx('lip', (0.015, SY1 - SY0 + 0.04, 0.05), (SX + SD / 2, (SY0 + SY1) / 2, z + 0.03), yel, bev=0.002)
case('c1', SX, 1.4, 0.135, 0.34, 0.4, 0.3, '#c8791c', 0.0)
case('c2', SX, 1.85, 0.135, 0.34, 0.38, 0.22, '#2b3037', 0.0)
case('c3', SX, 1.4, 0.635, 0.34, 0.4, 0.18, '#59623a', 0.05)
bx('box', (0.3, 0.3, 0.32), (SX, 1.88, 0.8), M('#b08a58', 'paper', 0.8), rot=(0, 0, 0.1), bev=0.006)
bx('bin', (0.3, 0.26, 0.22), (SX, 1.4, 1.245), yel, bev=0.03, segs=4)
bx('bin', (0.3, 0.26, 0.22), (SX, 1.72, 1.245), blue, bev=0.03, segs=4)
bx('bin', (0.3, 0.26, 0.22), (SX, 2.04, 1.245), red, bev=0.03, segs=4)
for yy in (1.4, 1.72, 2.04):
    bx('binslot', (0.012, 0.12, 0.03), (SX + 0.15, yy, 1.3), black, bev=0.004)
    bx('binlabel', (0.008, 0.08, 0.05), (SX + 0.153, yy, 1.2), white, bev=0.001)
case('c4', SX, 1.55, 1.635, 0.36, 0.5, 0.26, '#2b3037', 0.0)
cy('cablecoil', 0.14, 0.12, (SX, 2.0, 1.7), M('#e0b020', 'plastic', 0.5), verts=20)
cy('cablecoil', 0.14, 0.12, (SX, 2.0, 1.82), M('#14161a', 'plastic', 0.5), verts=20)
case('c5', SX, 1.6, 2.095, 0.36, 0.55, 0.14, '#e0701c', 0.0)
for k in range(3):
    cy('can', 0.04, 0.12, (SX + 0.1, 1.9 + k * 0.08, 0.2), [red, white, blue][k], verts=14)

# tool chest on the back wall, beside the shelves
CX, CY = -1.55, 1.93
bx('chestBody', (0.72, 0.46, 0.62), (CX, CY, 0.4), M('#b3302a', 'plastic', 0.45), bev=0.012)
bx('chestTop', (0.72, 0.46, 0.25), (CX, CY, 0.835), M('#c53a32', 'plastic', 0.45), bev=0.012)
bx('chestLid', (0.74, 0.48, 0.03), (CX, CY, 0.975), M('#8d2620', 'plastic', 0.45), bev=0.008)
for k in range(5):
    z = 0.14 + k * 0.115
    bx('drawer', (0.62, 0.02, 0.095), (CX, CY - 0.235, z + 0.045), M('#a82a24', 'plastic', 0.45), bev=0.006, segs=3)
    bx('handle', (0.34, 0.03, 0.016), (CX, CY - 0.25, z + 0.03), steel, bev=0.006)
for dx in (-0.31, 0.31):
    for dy in (-0.17, 0.17):
        cy('wheel', 0.05, 0.04, (CX + dx, CY + dy, 0.06), black, rot=AX, verts=14, bev=0.002)
bx('chestStripe', (0.72, 0.012, 0.03), (CX, CY - 0.235, 0.74), yel, bev=0.002)
bx('toolbox', (0.34, 0.16, 0.14), (CX - 0.1, CY - 0.05, 1.06), yel, rot=(0, 0, 0.12), bev=0.012)
bx('toolboxhandle', (0.2, 0.02, 0.03), (CX - 0.1, CY - 0.05, 1.14), black, rot=(0, 0, 0.12), bev=0.006)
cy('mug', 0.04, 0.09, (CX + 0.24, CY - 0.12, 1.04), white, verts=16)
bx('solder', (0.14, 0.06, 0.03), (CX + 0.22, CY + 0.08, 1.005), black, bev=0.006)
cy('spray', 0.032, 0.17, (CX + 0.3, CY, 1.075), blue, verts=14)
# pegboard above it, tools hung on it
bx('peg', (1.0, 0.025, 0.8), (CX + 0.1, Y1 - 0.04, 1.62), M('#3a4047', 'plastic', 0.7), bev=0.004)
for k in range(9):
    L = 0.28 - k * 0.018
    bx('wrench', (0.03, 0.01, L), (CX - 0.28 + k * 0.07, Y1 - 0.06, 1.88 - L / 2), steel, bev=0.003)
for k, c in enumerate(('#b3302a', '#e0b020', '#2f66b8', '#b3302a', '#e0b020')):
    R.rod('driver', (CX + 0.4 + k * 0.05, Y1 - 0.065, 1.88), (CX + 0.4 + k * 0.05, Y1 - 0.065, 1.7), 0.01, M(c, 'plastic', 0.4), 8)
bx('hammerh', (0.012, 0.012, 0.3), (CX + 0.34, Y1 - 0.065, 1.4), M('#8a6a3e', 'wood', 0.6), bev=0.003)
bx('hammerhead', (0.1, 0.03, 0.04), (CX + 0.34, Y1 - 0.065, 1.56), steel2, bev=0.005)
for k in range(2):
    cy('tape', 0.045, 0.03, (CX + 0.55 + k * 0.1, Y1 - 0.07, 1.4), [red, white][k], rot=AY, verts=16)
# clock and sign on the back wall
cy('clock', 0.17, 0.04, (-0.1, Y1 - 0.05, 2.4), black, rot=AY, verts=26)
cy('clockface', 0.15, 0.006, (-0.1, Y1 - 0.075, 2.4), M('#e4e3dc', None, 0.5), rot=AY, verts=26, bev=0)
bx('hand', (0.008, 0.004, 0.11), (-0.1, Y1 - 0.082, 2.44), black, bev=0)
bx('hand', (0.08, 0.004, 0.008), (-0.06, Y1 - 0.082, 2.4), black, bev=0)
bx('warnsign', (0.4, 0.015, 0.4), (-1.0, Y1 - 0.045, 2.15), yel, rot=(0, math.radians(45), 0), bev=0.006)
bx('warnglyph', (0.05, 0.016, 0.22), (-1.0, Y1 - 0.052, 2.15), black, bev=0.0)
bx('warndot', (0.05, 0.016, 0.05), (-1.0, Y1 - 0.052, 2.0), black, bev=0.0)
# extinguisher and its sign on the left wall
cy('ext', 0.075, 0.45, (X0 + 0.14, -0.24, 0.3), red, verts=18)
cy('extneck', 0.03, 0.08, (X0 + 0.14, -0.24, 0.57), steel, verts=12)
bx('extlever', (0.04, 0.12, 0.02), (X0 + 0.14, -0.24, 0.62), black, bev=0.004)
bx('extstrap', (0.02, 0.17, 0.04), (X0 + 0.06, -0.24, 0.4), steel2, bev=0.004)
bx('extsign', (0.012, 0.28, 0.28), (X0 + 0.04, -0.24, 1.4), red, bev=0.003)
cy('extsignmark', 0.07, 0.006, (X0 + 0.05, -0.24, 1.4), white, rot=AX, verts=18, bev=0)


# cable reels, a stool, bollard, cones, loose items
def reel(x, y, r=0.27):
    for dy in (-0.11, 0.11):
        cy('flange', r, 0.025, (x, y + dy, r + 0.02), yel2, rot=AY, verts=26, bev=0.003)
    cy('drum', 0.1, 0.2, (x, y, r + 0.02), M('#5b4f38', 'wood', 0.7), rot=AY, verts=16)
    cy('cord', 0.15, 0.18, (x, y, r + 0.02), M('#e0701c', 'plastic', 0.5), rot=AY, verts=22)
    bx('rim', (0.06, 0.25, 0.04), (x, y, 0.02), yel2, bev=0.006)
    wire('lead', [(x, y - 0.1, r + 0.17), (x + 0.15, y - 0.3, 0.1), (x + 0.5, y - 0.45, 0.012)], 0.01, M('#e0701c', 'plastic', 0.5))


reel(2.0, 0.65)
reel(-0.35, -1.75, r=0.22)
SSX, SSY = -1.05, 0.85                                                           # stool pushed out from the rack mat
cy('seat', 0.15, 0.06, (SSX, SSY, 0.5), M('#3a4560', 'fabric', 0.8), verts=26, bev=0.02)
cy('stem', 0.025, 0.3, (SSX, SSY, 0.3), steel, verts=10)
for k in range(5):
    a = k * 1.2566 + 0.2
    R.rod('star', (SSX, SSY, 0.1), (SSX + 0.22 * math.cos(a), SSY + 0.22 * math.sin(a), 0.045), 0.012, black, 8)
    cy('caster', 0.025, 0.03, (SSX + 0.22 * math.cos(a), SSY + 0.22 * math.sin(a), 0.03), black, rot=AX, verts=10, bev=0)
cy('bollard', 0.09, 0.8, (2.38, 1.5, 0.4), yel, verts=16)                       # bollard and a cone at the threshold
for k in range(3):
    cy('bollband', 0.092, 0.07, (2.38, 1.5, 0.25 + k * 0.17), black, verts=16, bev=0)
cy('cone', 0.1, 0.45, (1.15, 1.7, 0.225), M('#e8531a', 'plastic', 0.5), verts=18, r2=0.025)
bx('conebase', (0.26, 0.26, 0.025), (1.15, 1.7, 0.012), M('#e8531a', 'plastic', 0.5), bev=0.004)
cy('conestripe', 0.062, 0.06, (1.15, 1.7, 0.26), white, verts=18, bev=0, r2=0.052)

# a parts trolley and a case at the front left
TCX, TCY = -1.6, -1.65
for dx in (-0.3, 0.3):
    for dy in (-0.2, 0.2):
        bx('trpost', (0.03, 0.03, 0.82), (TCX + dx, TCY + dy, 0.45), steel2, bev=0.004)
        cy('trwheel', 0.04, 0.03, (TCX + dx, TCY + dy, 0.04), black, rot=AX, verts=12, bev=0.002)
for z in (0.2, 0.86):
    bx('trshelf', (0.68, 0.46, 0.03), (TCX, TCY, z), M('#2b3037', 'plastic', 0.5), bev=0.006)
    bx('trlip', (0.68, 0.02, 0.05), (TCX, TCY - 0.23, z + 0.03), yel, bev=0.003)
R.ball('trbag', 0.2, (TCX - 0.1, TCY, 0.31), blue, scale=(1.0, 0.55, 0.45), segs=24, rings=14)
for dx in (-0.09, 0.09):
    bx('trstrap', (0.025, 0.22, 0.2), (TCX - 0.1 + dx, TCY, 0.32), black, bev=0.008, segs=3)
bx('trzip', (0.3, 0.012, 0.012), (TCX - 0.1, TCY, 0.4), steel, bev=0.003)
bx('trlap', (0.3, 0.21, 0.02), (TCX - 0.08, TCY, 0.885), M('#2a2d33', 'plastic', 0.4), rot=(0, 0, -0.15), bev=0.005)
bx('trcharger', (0.16, 0.1, 0.06), (TCX + 0.2, TCY + 0.1, 0.91), yel, bev=0.01)
cy('trmug', 0.035, 0.08, (TCX + 0.22, TCY - 0.1, 0.92), white, verts=14)
case('floorcase', -0.95, -1.95, 0.0, 0.5, 0.34, 0.24, '#c8791c', 0.25)
# work light on a tripod in front of the hangar door, aimed at the rack and helmet
WX, WY = 0.95, 1.35
for a in (0.3, 0.3 + 2.094, 0.3 + 4.188):
    R.rod('wlleg', (WX + 0.4 * math.cos(a), WY + 0.4 * math.sin(a), 0.02), (WX, WY, 1.2), 0.012, black, 8)
cy('wlpole', 0.02, 0.5, (WX, WY, 1.4), steel, verts=10)
cy('wlcollar', 0.028, 0.06, (WX, WY, 1.15), yel, verts=12)
aim = Vector((-1.45, 0.1, -0.78)).normalized()
hp = (WX, WY, 1.78)
with Thing(None) as wl:
    bx('wlbody', (0.34, 0.07, 0.24), (0, 0.03, 0), yel, bev=0.02)
    bx('wlframe', (0.36, 0.02, 0.26), (0, -0.04, 0), black, bev=0.008)
    bx('wllens', (0.3, 0.012, 0.2), (0, -0.056, 0), led('#ffb060', 18.0), bev=0.004)
    bx('wlhandle', (0.2, 0.03, 0.03), (0, 0.075, 0.1), black, bev=0.01)
    R.rod('wlarm', (-0.2, 0.03, 0), (-0.2, 0.03, -0.06), 0.012, black, 8)
    R.rod('wlarm', (0.2, 0.03, 0), (0.2, 0.03, -0.06), 0.012, black, 8)
xform(wl.objs, aim_matrix(hp, aim))
cy('wlyoke', 0.02, 0.1, (WX, WY, 1.67), steel2, verts=10)
R.light('SPOT', '__worklamp', (hp[0] + aim.x * 0.1, hp[1] + aim.y * 0.1, hp[2] + aim.z * 0.1), '#ff9428', 1500, aim=aim,
        spot_size=math.radians(85), spot_blend=0.7, shadow_soft_size=0.12)
wire('wlcord', [(WX, WY, 1.6), (WX + 0.1, WY + 0.2, 0.5), (WX + 0.2, WY + 0.5, 0.012), (WX + 0.15, WY + 0.9, 0.012)], 0.007, black)
# on the floor: the RC transmitter in its tray, cable protector, rag, cans, a parts crate
bx('txcase', (0.42, 0.28, 0.1), (1.0, -0.62, 0.05), black, rot=(0, 0, 0.4), bev=0.012)
bx('txfoam', (0.38, 0.24, 0.02), (1.0, -0.62, 0.105), M('#2b3037', 'fabric', 0.9), rot=(0, 0, 0.4), bev=0.004)
bx('tx', (0.2, 0.12, 0.05), (1.0, -0.62, 0.135), M('#2f66b8', 'plastic', 0.4), rot=(0, 0, 0.4), bev=0.012)
case('crateA', 2.28, 1.0, 0.0, 0.42, 0.5, 0.26, '#2b3037', 0.1)
case('crateB', 2.28, 1.0, 0.26, 0.4, 0.46, 0.2, '#e0701c', -0.05)
bx('cprot', (0.1, 0.7, 0.025), (-0.7, -0.32, 0.016), yel, rot=(0, 0, 0.5), bev=0.006)
cy('bin', 0.16, 0.38, (-2.2, 0.25, 0.19), M('#3a4047', 'plastic', 0.6), verts=20, r2=0.19)
bx('rag', (0.24, 0.16, 0.012), (-0.2, -0.2, 0.012), M('#b3302a', 'fabric', 0.9), rot=(0, 0, 0.7), bev=0.003)
cy('can2', 0.045, 0.14, (-0.25, -0.85, 0.07), M('#2f66b8', 'plastic', 0.5), verts=14)
cy('oilcan', 0.05, 0.16, (-0.9, 1.45, 0.08), yel2, verts=14)

# ------------------------------------------------------------------------------------------------ lights
bx('__ceil', (5.8, 5.2, 0.05), (-0.1, 0.1, 2.93), M('#101010'), bev=0)
R.light('AREA', '__strip', (0.2, 0.1, 2.78), '#ffc070', 40, aim=(0, 0, -1), shape='RECTANGLE', size=2.6, size_y=0.35)
R.light('AREA', '__daylight', (1.45, Y1 + 0.2, 1.2), '#6a98ff', 380, aim=(0, -1, -0.1), shape='RECTANGLE', size=0.9, size_y=2.2)
R.light('AREA', '__fill', (3.6, -3.4, 2.0), '#5a6cc0', 70, aim=(-1, 1, -0.45), shape='RECTANGLE', size=3.0, size_y=2.0)
R.light('AREA', '__washback', (-1.0, Y1 - 0.25, 2.55), '#ff8a30', 110, aim=(0, 1, -0.45), shape='RECTANGLE', size=2.4, size_y=0.12)
R.light('POINT', '__rack', (-0.2, 1.3, 1.0), '#45ff9a', 14, shadow_soft_size=0.1)
R.light('POINT', '__recv', (TX + 0.03, TY + 0.03, 0.3), '#7aff9a', 5, shadow_soft_size=0.08)

R.bake_room('hangar', focus=(0.05, 0.3, 0.95), exposure=float(os.environ.get('HANGAR_EXPO', '0.85')), sat=1.12, look='AgX - Punchy', edge_tint='#6a78b8', edge=0.7)
