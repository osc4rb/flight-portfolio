"""bake_places.py - the project places on the island, each with a door that opens (Room.js, Portal.js).

Run (Blender 4.5 LTS portable, unpacked in tools/blender/):
    tools/blender/blender-4.5.17-windows-x64/blender.exe -b --factory-startup -P tools/blender-scripts/bake_places.py -- world/models [lab garage mission studio]

Writes world/models/place-<name>.glb. Same method as bake_models.py (its helpers are imported): primitives in code,
bevelled, densified, Cycles AO baked into COLOR_0, which Look.js multiplies in.
Blender is Z up and each place's door faces -Y (glTF +Z). The origin is the middle of the footprint on the ground.
Nodes Room.js uses:
  Panel     the door leaf, its origin on the hinge (the left jamb), closed; it swings open about Z (glTF Y), negative
            angles outward. The knob is its child.
  Inside    the dark doorway behind the leaf
  Glow*     parts drawn unlit and bright (lit windows, screens, the beacon)
  Dish, Prop*, Sock, Beacon   small animations (the dish tracks, the props spin, the sock sways)
The sizes Room.js builds colliders from are printed as PLACE lines.
"""
import bpy, math, os, sys

HERE = os.path.dirname(os.path.abspath(__file__)) if '__file__' in globals() else os.path.abspath('tools/blender-scripts')
sys.path.insert(0, HERE)
# bake_models builds every model it knows at import unless the names after the output folder match none of them
_argv = sys.argv
_out = _argv[_argv.index('--') + 1] if '--' in _argv else 'world/models'
sys.argv = [_argv[0], '--', _out, '__none__']
import bake_models as B                                                    # noqa: E402
sys.argv = _argv
from bake_models import box, cyl, sphere, join, densify, ground, bake_ao, export, slab, reset   # noqa: E402

OUT = os.path.abspath(_out)
B.OUT = OUT


def parent(child, par):
    child.parent = par
    child.matrix_parent_inverse = par.matrix_world.inverted()
    return child


def rod(name, a, b, r, color, verts=8):
    """A cylinder from point a to point b."""
    ax, ay, az = a; bx, by, bz = b
    dx, dy, dz = bx - ax, by - ay, bz - az
    L = math.sqrt(dx * dx + dy * dy + dz * dz)
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=L, vertices=verts, location=((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2))
    o = bpy.context.active_object
    o.rotation_euler = (0, math.acos(max(-1, min(1, dz / L))), math.atan2(dy, dx))
    return B.finish(o, color, name, 0, smooth=0.6)


def door(x, yf, w, h, frame, leaf, knob='#f2c94c', z0=0.0):
    """A door in the wall face at y = yf (the face toward -Y): jambs and a head proud of the wall, a dark doorway,
    and the leaf hinged on its left jamb (origin on the hinge, closed). z0: the floor the door stands on."""
    objs0 = set(bpy.context.scene.objects)
    box('jamb', (0.12, 0.16, h + 0.08), (x - w / 2 - 0.06, yf - 0.06, (h + 0.08) / 2), frame, 0.02)
    box('jamb', (0.12, 0.16, h + 0.08), (x + w / 2 + 0.06, yf - 0.06, (h + 0.08) / 2), frame, 0.02)
    box('head', (w + 0.36, 0.18, 0.14), (x, yf - 0.07, h + 0.12), frame, 0.02)
    box('sill', (w + 0.5, 0.5, 0.06), (x, yf - 0.25, 0.03), '#8e8a83', 0.015)
    box('Inside', (w - 0.02, 0.03, h - 0.02), (x, yf - 0.012, h / 2), '#141210', 0)
    p = box('Panel', (w - 0.04, 0.06, h - 0.04), (x, yf - 0.06, h / 2 + 0.01), leaf, 0.015)
    for z in (h * 0.28, h * 0.72):                                            # two raised panels on the leaf
        box('leafpanel', (w * 0.62, 0.012, h * 0.3), (x, yf - 0.095, z), leaf, 0.006)
    k = sphere('knob', 0.045, (x + w / 2 - 0.13, yf - 0.11, h * 0.47), knob)
    leaf_parts = [o for o in bpy.context.scene.objects if o.name.startswith('leafpanel')]
    p = join([p] + leaf_parts, 'Panel')
    for o in set(bpy.context.scene.objects) - objs0:
        o.location.z += z0
    bpy.context.scene.cursor.location = (x - w / 2 + 0.02, yf - 0.06, z0)
    bpy.context.view_layer.objects.active = p; p.select_set(True)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); p.select_set(False)
    bpy.context.scene.cursor.location = (0, 0, 0)
    parent(k, p)
    return p


def lattice(x, y, h, side, color, step=0.7):
    """A three-legged lattice mast."""
    pts = [(x + side * math.cos(a), y + side * math.sin(a)) for a in (math.pi / 2, math.pi / 2 + 2.094, math.pi / 2 + 4.189)]
    for px, py in pts:
        rod('leg', (px, py, 0), (px, py, h), 0.035, color)
    z = step
    while z < h:
        for i in range(3):
            a, b = pts[i], pts[(i + 1) % 3]
            rod('brace', (a[0], a[1], z), (b[0], b[1], z), 0.015, color, 6)
            rod('brace', (a[0], a[1], z - step), (b[0], b[1], z), 0.012, color, 6)
        z += step


def bake(name, ao=1.2, step=0.35):
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and not o.name.startswith('__'):
            densify(o, step)
    ground()
    bake_ao(ao, 0.45)
    export('place-' + name)


# ------------------------------------------------------------------------------------------------ the RF lab (lab)
def lab():
    """A small white lab with a flat roof: a dish on the roof that slowly tracks, a lattice mast with a whip antenna
    and a red beacon, lit windows, and the cabinet and cable tray of the receivers."""
    reset()
    wall, band, roof, trim, steel = '#dedbd2', '#8f8b84', '#9a9690', '#4a4f57', '#a7abb0'
    W, D, H = 5.0, 4.0, 2.9
    box('plinth', (W + 0.3, D + 0.3, 0.2), (0, 0, 0.1), band, 0.03)
    box('walls', (W, D, H), (0, 0, H / 2 + 0.2), wall, 0.04)
    box('band', (W + 0.02, D + 0.02, 0.35), (0, 0, 0.38), band, 0.02)
    box('parapet', (W + 0.16, D + 0.16, 0.22), (0, 0, H + 0.31), roof, 0.03)
    box('roof', (W - 0.1, D - 0.1, 0.06), (0, 0, H + 0.4), '#6f6c67', 0.01)
    yf = -D / 2
    door(-1.3, yf, 1.0, 2.15, trim, '#5fb3cf', z0=0.2)
    for x in (0.55, 1.75):                                                  # lit windows right of the door
        box('winframe', (0.95, 0.1, 0.85), (x, yf - 0.02, 1.75), trim, 0.02)
        box('GlowWin', (0.8, 0.04, 0.7), (x, yf - 0.06, 1.75), '#bfe4ff', 0)
    box('vent', (0.7, 0.1, 0.35), (-1.3, yf - 0.03, 2.75), trim, 0.02)
    # the roof dish: a mount, then the dish itself (a shallow cone) tilted up, with its feed on three struts
    cyl('mount', 0.12, 0.5, (0.6, 0.4, H + 0.68), steel, verts=16)
    dish = cyl('Dish', 0.12, 0.24, (0.6, 0.4, H + 1.05), '#f1efe9', verts=36, r2=0.8)
    feed = cyl('feed', 0.06, 0.18, (0.6, 0.4, H + 1.6), trim, verts=12)
    struts = [rod('strut', (0.6 + 0.62 * math.cos(a), 0.4 + 0.62 * math.sin(a), H + 1.16), (0.6, 0.4, H + 1.55), 0.012, steel, 6) for a in (0.3, 2.4, 4.5)]
    bpy.context.scene.cursor.location = (0.6, 0.4, H + 0.9)
    bpy.context.view_layer.objects.active = dish; dish.select_set(True)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); dish.select_set(False)
    bpy.context.scene.cursor.location = (0, 0, 0)
    for o in [feed] + struts:
        parent(o, dish)
    dish.rotation_euler = (math.radians(-38), 0, math.radians(20))          # aimed up toward the south sky
    # the mast with the ADS-B whip and the beacon, the receiver cabinet, the cable tray to the wall
    MX, MY, MH = W / 2 + 1.0, 1.0, 6.4
    lattice(MX, MY, MH, 0.22, '#c8443b')
    rod('whip', (MX, MY, MH), (MX, MY, MH + 1.1), 0.018, '#2a2d33')
    for z in (MH + 0.35, MH + 0.7):
        rod('radial', (MX - 0.25, MY, z), (MX + 0.25, MY, z), 0.008, '#2a2d33', 6)
    sphere('GlowBeacon', 0.07, (MX, MY, MH + 1.16), '#ff3b2f')
    box('cabinet', (0.6, 0.45, 1.1), (MX - 0.1, MY - 0.9, 0.55), '#cfd2d6', 0.03)
    box('cabinetdoor', (0.5, 0.02, 0.95), (MX - 0.1, MY - 1.13, 0.58), '#bfc3c8', 0.01)
    box('tray', (1.0, 0.12, 0.06), (W / 2 + 0.5, MY, 2.3), trim, 0.01)
    box('ac', (0.8, 0.5, 0.45), (-1.4, 0.8, H + 0.65), '#b9bcc0', 0.03)
    print('PLACE lab body', W + 0.3, H + 0.5, D + 0.3, 'door x -1.3 front', D / 2, 'top', H + 0.6)
    bake('lab', 1.2)


# ------------------------------------------------------------------------------------------------ the drone garage (garage)
def garage():
    """A corrugated garage with a low gable roof, a closed roll-up door and a side door, a landing pad in front with
    the quadcopter on it (its props spin), and a windsock."""
    reset()
    wall, rib, roof, trim, slat = '#7c8b99', '#6c7a87', '#4b5560', '#3a4048', '#c9ced4'
    W, D, H, RH = 6.0, 4.6, 2.8, 0.85
    box('slab', (W + 0.6, D + 0.6, 0.16), (0, 0, 0.08), '#8d8d88', 0.03)
    box('walls', (W, D, H), (0, 0, H / 2 + 0.16), wall, 0.03)
    yf = -D / 2
    for i in range(int(W / 0.3) + 1):                                       # corrugation ribs on the front and back
        x = -W / 2 + i * 0.3
        for y in (yf - 0.02, -yf + 0.02):
            if y < 0 and (-2.4 < x < -1.1 or -0.45 < x < 2.65):              # not over the doors
                continue
            box('rib', (0.06, 0.05, H - 0.1), (x, y, H / 2 + 0.16), rib, 0)
    for i in range(int(D / 0.3) + 1):
        y = -D / 2 + i * 0.3
        for x in (-W / 2 - 0.02, W / 2 + 0.02):
            box('rib', (0.05, 0.06, H - 0.1), (x, y, H / 2 + 0.16), rib, 0)
    for s in (-1, 1):                                                       # gables and the roof
        slab('gable', [(-W / 2, s * D / 2, H + 0.16), (W / 2, s * D / 2, H + 0.16), (0, s * D / 2, H + 0.16 + RH)], 0.1, wall)
        r = box('roof', (W / 2 + 0.35, D + 0.5, 0.1), (s * W / 4, 0, H + 0.16 + RH / 2 + 0.05), roof, 0.02)
        r.rotation_euler.y = s * math.atan2(RH, W / 2)
        B.finish(r, roof)
    box('ridge', (0.2, D + 0.55, 0.14), (0, 0, H + 0.16 + RH + 0.06), trim, 0.02)
    # the roll-up door (closed), its housing and guides; the side door the visitor uses
    RX, RW, RHT = 1.1, 2.8, 2.35
    box('guides', (RW + 0.24, 0.12, RHT + 0.1), (RX, yf - 0.05, (RHT + 0.1) / 2 + 0.16), trim, 0.01)
    for k in range(12):
        box('slat', (RW, 0.06, RHT / 12 - 0.015), (RX, yf - 0.1, 0.16 + (k + 0.5) * RHT / 12), slat, 0.006)
    box('housing', (RW + 0.3, 0.32, 0.3), (RX, yf - 0.16, RHT + 0.32), trim, 0.03)
    box('stripe', (RW, 0.07, 0.1), (RX, yf - 0.14, 0.22), '#f2c94c', 0.005)
    door(-1.75, yf, 1.0, 2.15, trim, '#ef8a6f', z0=0.16)
    box('GlowLamp', (0.3, 0.12, 0.1), (-1.75, yf - 0.12, 2.55), '#ffe2a8', 0)
    # the landing pad and the quadcopter on it (about 1 m across, so it reads from the play camera)
    PX, PY, K = 2.0, -4.0, 1.7
    cyl('pad', 1.3, 0.06, (PX, PY, 0.03), '#2b2f33', verts=40, bevel=0.01)
    bpy.ops.mesh.primitive_torus_add(major_radius=1.08, minor_radius=0.04, major_segments=48, minor_segments=6, location=(PX, PY, 0.065))
    B.finish(bpy.context.active_object, '#f2c94c', 'padring', smooth=1.2)
    for a in (0.785, -0.785):                                               # a cross in the ring
        box('padmark', (1.4, 0.08, 0.01), (PX, PY, 0.065), '#e8e2d4', 0).rotation_euler.z = a
    DZ = 0.07 + 0.13 * K
    box('drone', (0.22 * K, 0.22 * K, 0.07 * K), (PX, PY, DZ), '#1f2226', 0.02)
    box('battery', (0.12 * K, 0.18 * K, 0.05 * K), (PX, PY, DZ + 0.06 * K), '#3d5a73', 0.01)
    box('pi', (0.08 * K, 0.06 * K, 0.02 * K), (PX, PY + 0.07 * K, DZ - 0.045 * K), '#4a9a4a', 0.004)  # the logger board under the frame
    sphere('gps', 0.035 * K, (PX, PY - 0.06 * K, DZ + 0.1 * K), '#e8e2d4')
    for i, a in enumerate((0.785, 2.356, 3.927, 5.498)):
        mx, my = PX + 0.3 * K * math.cos(a), PY + 0.3 * K * math.sin(a)
        rod('arm', (PX, PY, DZ), (mx, my, DZ), 0.014 * K, '#1f2226', 8)
        cyl('motor', 0.03 * K, 0.05 * K, (mx, my, DZ + 0.03 * K), '#5b5f66', verts=12)
        rod('leg', (mx, my, DZ - 0.01), (mx, my, 0.065), 0.008 * K, '#1f2226', 6)
        p = box('Prop', (0.26 * K, 0.025 * K, 0.006 * K), (mx, my, DZ + 0.065 * K), '#e8e2d4' if i % 2 else '#c8443b', 0.002)
        p.rotation_euler.z = a * 1.7
        B.finish(p, '#e8e2d4' if i % 2 else '#c8443b')
    # the windsock on its pole
    rod('pole', (-W / 2 - 0.8, -D / 2 - 0.6, 0), (-W / 2 - 0.8, -D / 2 - 0.6, 3.4), 0.04, '#d8d8d8')
    sock = cyl('Sock', 0.16, 0.9, (-W / 2 - 0.35, -D / 2 - 0.6, 3.3), '#ff7b1c', rot=(0, math.pi / 2, 0), verts=16, r2=0.07)
    bpy.context.scene.cursor.location = (-W / 2 - 0.8, -D / 2 - 0.6, 3.3)
    bpy.context.view_layer.objects.active = sock; sock.select_set(True)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); sock.select_set(False)
    bpy.context.scene.cursor.location = (0, 0, 0)
    for k in (0.25, 0.6):
        r = cyl('sockband', 0.165 - k * 0.1, 0.12, (-W / 2 - 0.8 + k * 0.9, -D / 2 - 0.6, 3.3), '#f4f0e6', rot=(0, math.pi / 2, 0), verts=16)
        parent(r, sock)
    box('workbench', (1.6, 0.6, 0.9), (-2.1, D / 2 + 0.5, 0.45), '#84543c', 0.03)
    box('toolbox', (0.5, 0.25, 0.25), (-2.3, D / 2 + 0.5, 1.03), '#c8443b', 0.02)
    print('PLACE garage body', W + 0.2, H + RH + 0.3, D + 0.2, 'door x -1.75 front', D / 2, 'top', H + RH + 0.5)
    bake('garage', 1.2)


# ------------------------------------------------------------------------------------------------ mission control (mission)
def mission():
    """A low white control building: a band of lit screens across the front, a radome and a yagi mast on the roof,
    a beacon on the mast."""
    reset()
    wall, band, trim, roof = '#eceae4', '#2d3a4f', '#3a4048', '#b5b2ab'
    W, D, H = 6.0, 4.4, 3.0
    box('plinth', (W + 0.3, D + 0.3, 0.2), (0, 0, 0.1), '#9a968f', 0.03)
    box('walls', (W, D, H), (0, 0, H / 2 + 0.2), wall, 0.05)
    box('band', (W + 0.03, D + 0.03, 0.5), (0, 0, H - 0.15), band, 0.02)
    box('roof', (W + 0.2, D + 0.2, 0.18), (0, 0, H + 0.29), roof, 0.03)
    yf = -D / 2
    door(-1.9, yf, 1.0, 2.15, trim, '#b9a6ff', z0=0.2)
    box('screenframe', (3.4, 0.12, 1.15), (1.2, yf - 0.03, 1.55), trim, 0.03)
    for k, x in enumerate((0.15, 1.2, 2.25)):                               # three screens behind the glass
        box('GlowScreen', (0.95, 0.05, 0.9), (x, yf - 0.08, 1.55), ('#6fc3ff', '#8fe6c8', '#6fc3ff')[k], 0)
    box('ledge', (3.5, 0.3, 0.06), (1.2, yf - 0.15, 0.95), trim, 0.01)
    # the radome on its drum, the yagi mast and its beacon
    cyl('drum', 0.75, 0.5, (1.5, 0.6, H + 0.63), '#cfd2d6', verts=32)
    sphere('radome', 0.95, (1.5, 0.6, H + 1.45), '#f6f4ee')
    MX, MY, MH = -1.8, 0.9, 3.4
    rod('mast', (MX, MY, H + 0.38), (MX, MY, H + 0.38 + MH), 0.05, '#a7abb0')
    for k in range(3):
        z = H + 0.38 + MH - 0.3 - k * 0.75
        rod('boom', (MX, MY - 0.7, z), (MX, MY + 0.7, z), 0.015, '#2a2d33', 6)
        for j in range(6):
            yy = MY - 0.6 + j * 0.24
            rod('element', (MX - 0.32 + j * 0.03, yy, z), (MX + 0.32 - j * 0.03, yy, z), 0.006, '#2a2d33', 6)
    sphere('GlowBeacon', 0.07, (MX, MY, H + 0.45 + MH), '#ff3b2f')
    print('PLACE mission body', W + 0.3, H + 0.4, D + 0.3, 'door x -1.9 front', D / 2, 'top', H + 1.0)
    bake('mission', 1.3)


# ------------------------------------------------------------------------------------------------ the studio (studio)
def studio():
    """A dark studio with a glass front and a sawtooth roof."""
    reset()
    wall, trim, glass = '#2a2d34', '#17191d', '#4fd2e0'
    W, D, H = 5.0, 4.4, 3.0
    box('plinth', (W + 0.3, D + 0.3, 0.2), (0, 0, 0.1), '#5a5d63', 0.03)
    box('walls', (W, D, H), (0, 0, H / 2 + 0.2), wall, 0.04)
    yf = -D / 2
    door(-1.55, yf, 1.0, 2.2, trim, '#9fe0b7', z0=0.2)
    # the glass front right of the door: mullions over a lit pane
    box('GlowGlass', (2.9, 0.04, 2.3), (0.85, yf - 0.03, 1.45), glass, 0)
    for x in (-0.6, 0.85 - 0.48, 0.85 + 0.48, 2.3):
        box('mullion', (0.08, 0.1, 2.4), (x, yf - 0.06, 1.45), trim, 0.01)
    for z in (0.3, 2.6):
        box('transom', (3.0, 0.1, 0.08), (0.85, yf - 0.06, z), trim, 0.01)
    # two sawtooth teeth on the roof, their glass facing back
    for k in range(2):
        y0 = -D / 2 + k * D / 2
        slab('tooth', [(-W / 2, y0, H + 0.2), (W / 2, y0, H + 0.2), (W / 2, y0 + D / 2, H + 0.2 + 0.9), (-W / 2, y0 + D / 2, H + 0.2 + 0.9)], 0.1, '#3a3e46')
        box('northlight', (W - 0.1, 0.06, 0.8), (0, y0 + D / 2 - 0.04, H + 0.2 + 0.45), '#7fa6b5', 0)
        for x in (-W / 2 + 0.05, W / 2 - 0.05):                                # the tooth's ends
            slab('toothend', [(x, y0, H + 0.2), (x, y0 + D / 2, H + 0.2), (x, y0 + D / 2, H + 0.2 + 0.9)], 0.1, wall)
    box('planter', (1.2, 0.4, 0.4), (1.2, yf - 0.6, 0.2), '#5a5d63', 0.03)
    sphere('shrub', 0.32, (0.9, yf - 0.6, 0.55), '#3f7d2a', (1.4, 0.8, 0.8))
    sphere('shrub', 0.28, (1.5, yf - 0.6, 0.5), '#4a8f32', (1.2, 0.8, 0.8))
    print('PLACE studio body', W + 0.3, H + 1.1, D + 0.3, 'door x -1.55 front', D / 2, 'top', H + 1.1)
    bake('studio', 1.2)


def flag(x, y, h, color):
    """A flagpole with its flag (Sock: it sways about the pole)."""
    rod('pole', (x, y, 0), (x, y, h), 0.045, '#d8d8d8')
    sphere('finial', 0.07, (x, y, h + 0.04), '#f2c94c')
    f = box('Sock', (0.95, 0.03, 0.6), (x + 0.5, y, h - 0.4), color, 0.005)
    bpy.context.scene.cursor.location = (x, y, h - 0.4)
    bpy.context.view_layer.objects.active = f; f.select_set(True)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR'); f.select_set(False)
    bpy.context.scene.cursor.location = (0, 0, 0)


def gable(cx, W, D, H, RH, wall, roof, z0=0.2):
    """A gabled block: walls, the two gable ends and a roof of two planes meeting at the ridge."""
    box('walls', (W, D, H), (cx, 0, H / 2 + z0), wall, 0.04)
    L = math.hypot(W / 2, RH) + 0.3
    for s in (-1, 1):
        slab('gable', [(cx - W / 2, s * D / 2, H + z0), (cx + W / 2, s * D / 2, H + z0), (cx, s * D / 2, H + z0 + RH)], 0.1, wall)
        r = box('roof', (L, D + 0.4, 0.1), (cx + s * W / 4, 0, H + z0 + RH / 2 + 0.05), roof, 0.02)
        r.rotation_euler.y = s * math.atan2(RH, W / 2)
        B.finish(r, roof)
    box('ridge', (0.16, D + 0.45, 0.12), (cx, 0, H + z0 + RH + 0.06), roof, 0.02)


# ------------------------------------------------------------------------------------------------ Falcon Bullets (bullets)
def bullets():
    """A brick records office: a flat roof behind a white cornice, a canopy over the door, a cork board of pinned
    cards on the front wall (the bullets), a mail drop and a flag."""
    reset()
    brick, trim, board = '#a9583f', '#e8e2d4', '#c49a6c'
    W, D, H = 5.6, 4.4, 3.0
    box('plinth', (W + 0.3, D + 0.3, 0.2), (0, 0, 0.1), '#8e8a83', 0.03)
    box('walls', (W, D, H), (0, 0, H / 2 + 0.2), brick, 0.04)
    for z in (0.75, 1.45, 2.15, 2.85):                                       # brick courses
        box('course', (W + 0.02, D + 0.02, 0.025), (0, 0, z), '#954a35', 0)
    box('cornice', (W + 0.26, D + 0.26, 0.3), (0, 0, H + 0.35), trim, 0.03)
    box('roof', (W - 0.1, D - 0.1, 0.06), (0, 0, H + 0.5), '#6f6c67', 0.01)
    yf = -D / 2
    door(-1.6, yf, 1.0, 2.15, trim, '#5fb3cf', z0=0.2)
    box('canopy', (1.8, 0.95, 0.1), (-1.6, yf - 0.47, 2.78), '#2d3a4f', 0.02)
    for x in (-2.4, -0.8):
        rod('bracket', (x, yf, 2.3), (x, yf - 0.85, 2.73), 0.02, '#2d3a4f', 6)
    # the board: a frame, the cork and four rows of pinned cards
    box('boardframe', (2.5, 0.1, 1.5), (1.15, yf - 0.03, 1.65), '#5a3b2a', 0.02)
    box('cork', (2.3, 0.04, 1.3), (1.15, yf - 0.08, 1.65), board, 0)
    cards = ('#f4f0e6', '#f2c94c', '#bfe4ff', '#f4f0e6', '#e8a0a0')
    k = 0
    for r in range(4):
        for c in range(5):
            if (r * 5 + c) % 7 == 3:
                continue
            x, z = 0.27 + c * 0.44, 1.12 + r * 0.31
            o = box('card', (0.34, 0.012, 0.22), (x, yf - 0.105, z), cards[k % len(cards)], 0)
            o.rotation_euler.y = ((k * 37) % 9 - 4) * 0.02
            B.finish(o, cards[k % len(cards)])
            k += 1
    for x in (-W / 2 - 0.03, W / 2 + 0.03):                                   # lit windows on the sides
        box('winframe', (0.1, 1.3, 0.95), (x, 0.4, 1.75), trim, 0.02)
        box('GlowWin', (0.04, 1.15, 0.8), (x * 1.008, 0.4, 1.75), '#ffe2a8', 0)
    box('maildrop', (0.5, 0.42, 0.85), (-0.35, yf - 0.55, 0.43), '#2d4f8a', 0.03)
    cyl('maildome', 0.25, 0.42, (-0.35, yf - 0.55, 0.86), '#2d4f8a', rot=(math.pi / 2, 0, 0), verts=20)
    box('mailslot', (0.3, 0.02, 0.05), (-0.35, yf - 0.77, 0.75), '#1d2a40', 0)
    flag(W / 2 + 0.7, yf - 0.5, 5.4, '#5fb3cf')
    box('ac', (0.8, 0.5, 0.45), (1.2, 0.9, H + 0.75), '#b9bcc0', 0.03)
    print('PLACE bullets body', W + 0.3, H + 0.55, D + 0.3, 'door x -1.6 front', D / 2, 'top', H + 1.0)
    bake('bullets', 1.2)


# ------------------------------------------------------------------------------------------------ the coaching matcher (matcher)
def matcher():
    """Two gabled cottages, a pair, joined by a glass link with the door in it; a bench in front of each."""
    reset()
    D, H, RH, CW, CX = 4.2, 2.6, 1.15, 2.6, 2.3
    box('plinth', (2 * CX + CW + 0.3, D + 0.3, 0.2), (0, 0, 0.1), '#8e8a83', 0.03)
    for cx, wall, roof in ((-CX, '#e9e4d8', '#4b5560'), (CX, '#d3e2d6', '#3f5a52')):
        gable(cx, CW, D, H, RH, wall, roof)
        box('winframe', (1.0, 0.1, 0.9), (cx, -D / 2 - 0.02, 1.55), '#3a4048', 0.02)
        box('GlowWin', (0.86, 0.04, 0.76), (cx, -D / 2 - 0.06, 1.55), '#ffe2a8', 0)
        box('sill', (1.1, 0.16, 0.06), (cx, -D / 2 - 0.1, 1.07), '#3a4048', 0.01)
        box('bench', (1.3, 0.42, 0.08), (cx, -D / 2 - 1.1, 0.45), '#84543c', 0.02)
        for dx in (-0.5, 0.5):
            box('benchleg', (0.08, 0.36, 0.42), (cx + dx, -D / 2 - 1.1, 0.21), '#3a4048', 0.01)
    # the link: set back 0.4 m, dark frame, lit glass either side of the door and over it
    LW, LD, LH = 2.0, D - 0.8, 2.75
    yf = -LD / 2
    box('link', (LW, LD, LH), (0, 0, LH / 2 + 0.2), '#2f3b3a', 0.02)
    box('linkroof', (LW + 0.2, LD + 0.2, 0.12), (0, 0, LH + 0.26), '#3a4048', 0.02)
    door(0, yf, 1.0, 2.15, '#3a4048', '#9fe0b7', z0=0.2)
    for x in (-0.78, 0.78):
        box('GlowGlass', (0.3, 0.04, 2.1), (x, yf - 0.03, 1.27), '#cfeee0', 0)
    box('GlowTransom', (1.9, 0.04, 0.32), (0, yf - 0.03, 2.62), '#cfeee0', 0)
    print('PLACE matcher body', 2 * CX + CW + 0.3, H + RH + 0.3, D + 0.3, 'door x 0 front', LD / 2, 'top', H + RH + 0.6)
    bake('matcher', 1.2)


# ------------------------------------------------------------------------------------------------ the CS-37 ready room (cs37)
def cs37():
    """A two-storey squadron building: tan stucco, a dark band between the floors, a canopy on two posts over the
    door, a plain sign panel with the squadron's disc, lit windows, and a flag."""
    reset()
    wall, band, trim = '#cdb89a', '#6b4f3c', '#3a4048'
    W, D, H = 6.6, 4.8, 5.4
    box('plinth', (W + 0.3, D + 0.3, 0.2), (0, 0, 0.1), '#8e8a83', 0.03)
    box('walls', (W, D, H), (0, 0, H / 2 + 0.2), wall, 0.05)
    box('band', (W + 0.04, D + 0.04, 0.3), (0, 0, 2.95), band, 0.02)
    box('parapet', (W + 0.2, D + 0.2, 0.3), (0, 0, H + 0.35), band, 0.03)
    box('roof', (W - 0.1, D - 0.1, 0.06), (0, 0, H + 0.45), '#6f6c67', 0.01)
    yf = -D / 2
    door(0, yf, 1.0, 2.2, trim, '#ef8a6f', z0=0.2)
    box('canopy', (2.6, 1.5, 0.14), (0, yf - 0.75, 2.62), trim, 0.02)
    for x in (-1.15, 1.15):
        rod('post', (x, yf - 1.38, 0.2), (x, yf - 1.38, 2.56), 0.05, trim, 10)
    box('sign', (2.7, 0.08, 0.62), (0, yf - 0.05, 3.55), '#2d3a4f', 0.02)
    cyl('emblem', 0.24, 0.04, (-0.95, yf - 0.1, 3.55), '#ef8a6f', rot=(math.pi / 2, 0, 0), verts=28)
    for k in range(3):                                                        # three stripes beside the disc
        box('stripe', (1.5 - k * 0.3, 0.02, 0.08), (0.15 - k * 0.15, yf - 0.1, 3.72 - k * 0.17), '#e8e2d4', 0)
    for x in (-2.35, 2.35):                                                   # ground floor windows
        box('winframe', (1.3, 0.1, 1.05), (x, yf - 0.02, 1.55), trim, 0.02)
        box('GlowWin', (1.16, 0.04, 0.9), (x, yf - 0.06, 1.55), '#ffe2a8', 0)
    for x in (-2.4, 2.4):                                                     # upper floor windows
        box('winframe', (1.1, 0.1, 1.0), (x, yf - 0.02, 4.35), trim, 0.02)
        box('GlowWin', (0.96, 0.04, 0.86), (x, yf - 0.06, 4.35), '#ffe2a8', 0)
    for y in (-1.2, 1.2):                                                     # side windows, both floors
        for z in (1.55, 4.35):
            for x in (-W / 2 - 0.03, W / 2 + 0.03):
                box('winframe', (0.1, 1.1, 0.95), (x, y, z), trim, 0.02)
                box('GlowWin', (0.04, 0.96, 0.8), (x * 1.006, y, z), '#ffe2a8', 0)
    box('hvac', (1.2, 0.9, 0.6), (1.6, 0.8, H + 0.8), '#b9bcc0', 0.03)
    rod('antenna', (-2.2, 1.2, H + 0.5), (-2.2, 1.2, H + 2.4), 0.025, '#2a2d33', 6)
    sphere('GlowBeacon', 0.06, (-2.2, 1.2, H + 2.45), '#ff3b2f')
    flag(W / 2 + 0.9, yf - 0.6, 7.2, '#ef8a6f')
    print('PLACE cs37 body', W + 0.3, H + 0.6, D + 0.3, 'door x 0 front', D / 2, 'top', H + 1.1)
    bake('cs37', 1.3)

only = sys.argv[sys.argv.index('--') + 2:] if '--' in sys.argv else []
for fn in (lab, garage, mission, studio, bullets, matcher, cs37):
    if not only or fn.__name__ in only:
        fn()
