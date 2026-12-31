"""Renders the sculpted theme artwork with Blender. Run through art/render.ps1.
blender -b --factory-startup -P make_skins.py -- <scene> <outdir> <part,part>
One Blender unit is ten interface pixels. Every camera looks straight down."""
import bpy, bmesh, sys, math, random, os
from mathutils import Matrix, Vector
SCENE, OUT, PARTS = sys.argv[sys.argv.index('--') + 1:][:3]
PARTS = PARTS.split(',')
rnd = random.Random(7)
M = [Matrix()]  # current transform, so an edge can be built once and placed four times

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = int(os.environ.get('SKIN_SAMPLES', 80)); s.cycles.use_denoising = True
    s.render.film_transparent = True; s.view_settings.view_transform = 'Standard'; s.render.image_settings.color_mode = 'RGBA'
    p = bpy.context.preferences.addons['cycles'].preferences
    for kind in ('OPTIX', 'CUDA'):
        try: p.compute_device_type = kind; p.get_devices(); break
        except TypeError: pass
    for d in p.devices: d.use = d.type != 'CPU'
    s.cycles.device = 'GPU'
    if os.environ.get('SKIN_CPU'): s.cycles.device = 'CPU'; s.render.threads_mode = 'FIXED'; s.render.threads = int(os.environ['SKIN_CPU'])  # leaves the graphics card to whoever is playing
    M[0] = Matrix(); MATS.clear()

def shoot(name, w, h, scale, cx=0, cy=0, key=1.0, fill=.35, keycol=(1, .97, .92), fillcol=(.6, .75, 1), world=1.):
    world_k = world; s = bpy.context.scene; cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam)
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(w, h) / 10; cam.data.clip_end = 500; cam.location = (cx, cy, 100); s.camera = cam
    if getattr(shoot, 'camera', None): pos, at, lens = shoot.camera; cam.data.type = 'PERSP'; cam.data.lens = lens; cam.location = pos; cam.rotation_euler = (Vector(at) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    def sun(rot, e, col, ang):
        l = bpy.data.lights.new('sun', 'SUN'); l.energy = e; l.color = col; l.angle = ang
        o = bpy.data.objects.new('sun', l); o.rotation_euler = rot; s.collection.objects.link(o)
    sun((math.radians(-42), math.radians(-30), 0), 3.6 * key, keycol, .15); sun((math.radians(50), math.radians(42), 0), 1.6 * fill / .35, fillcol, .5)
    world = bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True
    nt = world.node_tree; bg = nt.nodes['Background']; bg.inputs[1].default_value = world_k
    # A soft studio gradient, so metal has something to reflect.
    tc = nt.nodes.new('ShaderNodeTexCoord'); wv = nt.nodes.new('ShaderNodeTexNoise'); wv.inputs['Scale'].default_value = 2.2
    r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.elements[0].position = .42; r.color_ramp.elements[0].color = (.03, .035, .04, 1); r.color_ramp.elements[1].position = .62; r.color_ramp.elements[1].color = (.75, .78, .8, 1)
    nt.links.new(tc.outputs['Generated'], wv.inputs[0]); nt.links.new(wv.outputs[0], r.inputs[0]); nt.links.new(r.outputs[0], bg.inputs[0])
    s.render.resolution_x = int(w * scale); s.render.resolution_y = int(h * scale); s.render.resolution_percentage = int(os.environ.get('SKIN_PERCENT', 100)); s.render.filepath = f'{OUT}/{name}.png'
    bpy.ops.render.render(write_still=True); print('RENDERED', name, flush=True)

# ---- Materials ----
MATS = {}
def mat(name, col, metal=0., rough=.5, bump=0., bscale=3., wear=None, emit=0., grime=.0, coat=0.):
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; L = nt.links.new
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat
    if emit: b.inputs['Emission Color'].default_value = (*col, 1); b.inputs['Emission Strength'].default_value = emit
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    if bump or grime:
        n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = bscale; n.inputs['Detail'].default_value = 6; L(geo.outputs['Position'], n.inputs['Vector'])
        bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; bp.inputs['Distance'].default_value = .2; L(n.outputs[0], bp.inputs['Height']); L(bp.outputs[0], b.inputs['Normal'])
    if wear:
        base = nt.nodes.new('ShaderNodeMix'); base.data_type = 'RGBA'; base.inputs[6].default_value = (*[c * (1 - grime) for c in col], 1); base.inputs[7].default_value = (*col, 1); L(n.outputs[0], base.inputs[0])
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = 1.2; ao.samples = 8
        dark = nt.nodes.new('ShaderNodeMix'); dark.data_type = 'RGBA'; dark.blend_type = 'MULTIPLY'; dark.inputs[0].default_value = .85; L(base.outputs[2], dark.inputs[6]); L(ao.outputs[0], dark.inputs[7])
        bev = nt.nodes.new('ShaderNodeBevel'); bev.inputs[0].default_value = .16
        dot = nt.nodes.new('ShaderNodeVectorMath'); dot.operation = 'DOT_PRODUCT'; L(bev.outputs[0], dot.inputs[0]); L(geo.outputs['Normal'], dot.inputs[1])
        rmp = nt.nodes.new('ShaderNodeMapRange'); rmp.inputs[1].default_value = .995; rmp.inputs[2].default_value = .93; L(dot.outputs['Value'], rmp.inputs[0])
        w = nt.nodes.new('ShaderNodeMix'); w.data_type = 'RGBA'; w.inputs[7].default_value = (*wear, 1); L(rmp.outputs[0], w.inputs[0]); L(dark.outputs[2], w.inputs[6]); L(w.outputs[2], b.inputs['Base Color'])
    MATS[name] = m; return m
def holdout():
    if 'hold' not in MATS:
        m = bpy.data.materials.new('hold'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); h = nt.nodes.new('ShaderNodeHoldout'); nt.links.new(h.outputs[0], o.inputs[0]); MATS['hold'] = m
    return MATS['hold']

# ---- Shapes ----
def add(bm, m, bevel=0, seg=3, smooth=True):
    me = bpy.data.meshes.new('m'); bm.to_mesh(me); bm.free()
    if smooth: me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new('o', me); bpy.context.scene.collection.objects.link(o)
    if m: me.materials.append(m)
    if bevel: b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'ANGLE'; b.harden_normals = True
    return o
def place(x, y, z, rot=(0, 0, 0), s=(1, 1, 1)):
    r = Matrix.Rotation(math.radians(rot[2]), 4, 'Z') @ Matrix.Rotation(math.radians(rot[1]), 4, 'Y') @ Matrix.Rotation(math.radians(rot[0]), 4, 'X')
    return M[0] @ Matrix.Translation((x, y, z)) @ r @ Matrix.Diagonal((*s, 1))
def box(x, y, z, w, h, d, m, bevel=.15, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts); bm.transform(place(x, y, z, rot)); return add(bm, m, bevel)
def cyl(x, y, z, r, d, m, bevel=.1, rot=(0, 0, 0), n=48, r2=None):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=d); bm.transform(place(x, y, z, rot)); return add(bm, m, bevel)
def ball(x, y, z, rx, ry, rz, m, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=1); bm.transform(place(x, y, z, rot, (rx, ry, rz))); return add(bm, m)
def ring(x, y, z, R, r, m, rot=(0, 0, 0), arc=360, start=0):
    n = max(8, int(56 * arc / 360)); return pipe([(R * math.cos(math.radians(start + arc * i / n)), R * math.sin(math.radians(start + arc * i / n)), 0) for i in range(n + (arc < 360))], r, m, arc >= 360, (x, y, z), rot)
def pipe(pts, r, m, closed=False, at=(0, 0, 0), rot=(0, 0, 0), taper=None, smooth=False):
    c = bpy.data.curves.new('c', 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = 5; c.resolution_u = 10; c.use_fill_caps = True
    s = c.splines.new('NURBS' if smooth else 'POLY'); s.points.add(len(pts) - 1); P = place(*at, rot)
    for i, p in enumerate(pts): s.points[i].co = (*(P @ Vector(p)), 1); s.points[i].radius = taper(i / max(1, len(pts) - 1)) if taper else 1
    s.use_cyclic_u = closed
    if smooth: s.use_endpoint_u = True; s.order_u = 4
    s.use_smooth = True; o = bpy.data.objects.new('p', c); bpy.context.scene.collection.objects.link(o); c.materials.append(m); return o
def bolt(x, y, z, r, m, dark): cyl(x, y, z, r, .3, m, .06, n=6); cyl(x, y, z + .16, r * .45, .12, dark, .02)
def fuse(objs, voxel=.14, smooth=8, cut=(), m=None):
    """Melts shapes into one organic lump, carving out `cut`."""
    dg = bpy.context.evaluated_depsgraph_get(); bm = bmesh.new()
    for o in objs: me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world); bm.from_mesh(me); bpy.data.objects.remove(o)
    o = add(bm, m); r = o.modifiers.new('r', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; r.use_smooth_shade = True
    for c in cut: b = o.modifiers.new('x', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.object = c; b.solver = 'EXACT' if bpy.app.version >= (5, 0) else 'FAST'; c.hide_render = True
    if cut: r = o.modifiers.new('r2', 'REMESH'); r.mode = 'VOXEL'; r.voxel_size = voxel; r.use_smooth_shade = True
    sm = o.modifiers.new('s', 'SMOOTH'); sm.iterations = smooth; sm.factor = .5
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); o.modifiers.clear(); o.data = me
    me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.materials.clear(); me.materials.append(m); return o

W, H, B, P = 80, 51.2, 6.4, 9.6
def edges(side, module, corner):
    """`side(length)` runs in the direction of an edge, y going from the outer rim (0) to the glass (B)."""
    base = Matrix()
    for i, (cx, cy, a, L) in enumerate([(0, H / 2, 180, W - 2 * B), (0, -H / 2, 0, W - 2 * B), (-W / 2, 0, -90, H - 2 * B), (W / 2, 0, 90, H - 2 * B)]):
        M[0] = Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(math.radians(a), 4, 'Z'); side(L + .02, i)
        n = round(L / P)
        for k in range(n):
            M[0] = Matrix.Translation((cx, cy, 0)) @ Matrix.Rotation(math.radians(a), 4, 'Z') @ Matrix.Translation(((k - (n - 1) / 2) * P, 0, 0)); module(i)
    for sx, sy, a in [(-1, -1, 0), (1, -1, 90), (1, 1, 180), (-1, 1, 270)]:
        M[0] = Matrix.Translation((sx * (W / 2 - B / 2), sy * (H / 2 - B / 2), 0)) @ Matrix.Rotation(math.radians(a), 4, 'Z'); corner()
    M[0] = base

# ======== Hive machine ========
def machine():
    G = lambda: mat('gun', (.20, .245, .215), .85, .42, .35, 1.6, (.62, .70, .63), grime=.55)
    D = lambda: mat('dark', (.035, .042, .038), .7, .5, .3, 3, (.16, .19, .17), grime=.4)
    LT = lambda: mat('light', (.36, .42, .375), .85, .35, .3, 2.2, (.75, .82, .74), grime=.5)
    R = lambda: mat('red', (.55, .045, .03), .0, .12, coat=1, emit=.55)
    if 'frame' in PARTS:
        reset()
        def side(L, i):
            box(0, 3.1, 0, L, 5.8, 1.2, G(), .0); box(0, 6.05, .5, L, .7, 1.6, LT(), .0); box(0, 5.35, .62, L, .28, .3, R(), .0)
            pipe([(-L / 2, .75, .7), (L / 2, .75, .7)], .62, LT()); pipe([(-L / 2, 3.5, .7), (L / 2, 3.5, .7)], .72, D())
        def module(i):
            for k in range(12):
                x = (k - 5.5) * P / 12
                if abs(x) > 1.3: ring(x, 3.5, .7, .82, .2, G(), (0, 90, 0))
            box(0, 3, .75, 2.1, 5.3, 1.5, G(), .3); box(0, 3.4, 1.5, 1.1, 2.6, .5, LT(), .2); bolt(0, 1.1, 1.6, .42, LT(), D()); box(0, 3.4, 1.75, .35, 1.7, .25, R(), .08)
            for s in (-1, 1):
                pipe([(s * 1.0, 5.6, .9), (s * 2.0, 5.3, 1.7), (s * 2.6, 3.6, 1.9), (s * 2.3, 1.9, 1.2)], .34, LT(), smooth=True, taper=lambda t: 1.15 - .85 * t)
                for j in range(3): box(s * (3.1 + j * .55), 1.95, .62, .24, .75, .2, D(), .05)
        def corner():
            box(0, 0, .2, B, B, 1.7, G(), .55); cyl(0, 0, 1.2, 2.75, .8, LT(), .22); cyl(0, 0, 1.6, 2.25, .5, D(), .1); ring(0, 0, 1.85, 1.75, .3, G()); cyl(0, 0, 1.9, 1.05, .6, LT(), .2); ball(0, 0, 2.1, .72, .72, .5, R())
            for a in range(0, 360, 30): box(2.45 * math.cos(math.radians(a)), 2.45 * math.sin(math.radians(a)), 1.7, .5, .22, .3, G(), .06, (0, 0, a))
            for sx, sy in [(-1, -1), (1, -1), (-1, 1)]: bolt(sx * 2.65, sy * 2.65, 1.1, .36, LT(), D())
        edges(side, module, corner); shoot('frame', 800, 512, 2, key=1.1)
    # The crests are layers on one canvas, so the page can move the jaw, paws, eyelids and arm on their own.
    for part in [p for p in ('crest', 'jaw') if p in PARTS]:
        reset(); g = LT(); jaw = part == 'jaw'
        sk = [ball(0, 3.4, 0, 3.6, 4.4, 3.4, None), ball(0, .6, .5, 3.0, 2.5, 2.9, None), ball(0, -2.6, .6, 1.75, 2.3, 2.0, None), ball(0, 1.0, 2.6, .55, 1.6, .9, None)]
        for s in (-1, 1): sk += [ball(s * 2.35, -.4, 1.4, 1.25, .8, 1.3, None, (0, 0, s * 25)), ball(s * 1.5, 2.15, 2.5, 1.75, .5, .9, None, (0, 0, s * 24)), ball(s * 1.25, -3.6, .7, .7, 1.5, 1.2, None, (0, 0, s * -14))]
        cuts = [ball(s * 1.42, .95, 3.3, 1.12, .72, 1.5, None, (0, 0, s * 24)) for s in (-1, 1)] + [ball(s * .28, -1.15, 3.0, .2, .5, .9, None, (0, 0, s * -14)) for s in (-1, 1)] + [ball(0, -3.0, 2.7, 1.2, .55, .7, None)] + [box(0, 7.0 if jaw else -13.0, 0, 40, 20, 40, None, 0)]
        bone = mat('bone', (.40, .43, .37), .5, .5, .35, 2.4, (.8, .82, .72), grime=.6); fuse(sk, .11, 5, cuts, bone)
        if not jaw:
            for s in (-1, 1): ball(s * 1.42, .95, 2.55, .82, .46, .5, holdout(), (0, 0, s * 24))
            box(0, -3.5, -.1, 2.7, 2.2, 1.2, mat('throat', (.012, .008, .008), 0, .9), .5)
        for i in range(7):
            x = (i - 3) * .32
            if jaw: ball(x, -3.2 + abs(x) * .05, 2.25, .13, .4, .2, bone)
            else: ball(x, -2.75 - abs(x) * .05, 2.35, .14, .42, .2, bone)
        if jaw: shoot('jaw', 420, 190, 3, cy=1.7, key=1.15); continue
        for i in range(6): pipe([(-.95 + abs(i - 2.5) * .06, 3.0 + i * .78, 3.75 - i * .3), (0, 3.25 + i * .78, 4.1 - i * .34), (.95 - abs(i - 2.5) * .06, 3.0 + i * .78, 3.75 - i * .3)], .2, g, smooth=True)
        for s in (-1, 1):
            for j in range(4):
                pipe([(s * (2.6 + j * .1), 3.6 - j * 1.3, .6), (s * (5.2 + j * .3), 5.0 - j * 1.7, 1.6), (s * (9 + j * .2), 3.4 - j * 1.6, 1.1), (s * (13 - j * .4), .6 - j * .9, .6), (s * 16.5, -2.6 - j * .3, 0)], .52 - j * .05, G() if j % 2 else g, smooth=True)
            for t in range(9): ring(s * (5.4 + t * .85), 4.1 - (t * .23) ** 2 * .9 - .1 * t, 1.5 - t * .06, .66, .15, D(), (0, 90, s * (-8 - t * 5)))
            box(s * 14.2, -2.5, -.2, 6.5, 3.2, 1.8, G(), .5, (0, 0, s * -7)); box(s * 14.2, -2.4, .8, 3.6, 1.2, .5, D(), .12, (0, 0, s * -7))
            for j in range(4): box(s * (12.9 + j * .85), -2.4 - j * .1, 1.05, .45, .8, .3, R(), .08, (0, 0, s * -7))
            pipe([(s * 2.8, 5.6, 0), (s * 4.6, 8.0, .8), (s * 7.2, 8.2, 1.3), (s * 9.0, 6.6, 1.2)], .62, bone, smooth=True, taper=lambda t: 1.2 - 1.12 * t)
        box(0, -5.2, -1, 12, 2.2, 1.6, G(), .4); shoot('crest', 420, 190, 3, cy=1.7, key=1.15)
    if 'key' in PARTS:
        reset(); box(0, 0, 0, 5.8, 4.4, 1.2, D(), .7); box(0, 0, .5, 5.2, 3.8, 1.2, G(), .75); box(0, 0, .95, 3.9, 2.6, .5, mat('pad', (.10, .055, .05), .3, .35, .2, 3, (.32, .2, .18), grime=.3), .5)
        for sx in (-1, 1):
            for sy in (-1, 1): bolt(sx * 2.2, sy * 1.5, 1.15, .2, LT(), D())
        shoot('key', 60, 46, 4)
    if 'thumb' in PARTS:
        reset(); cyl(0, 0, 0, 1.35, 1, D(), .2); cyl(0, 0, .6, 1.15, .7, LT(), .18); cyl(0, 0, 1, .72, .4, D(), .08); ball(0, 0, 1.15, .5, .5, .35, R())
        for a in range(0, 360, 45): box(1.0 * math.cos(math.radians(a)), 1.0 * math.sin(math.radians(a)), .98, .3, .16, .2, G(), .04, (0, 0, a))
        shoot('thumb', 30, 30, 5)
    if 'bg' in PARTS:
        reset(); box(0, 0, -3, 270, 160, 1, D(), 0)
        for x in range(-13, 14):
            for y in range(-8, 9):
                w, h = rnd.choice([(9.2, 9.2), (9.2, 9.2), (9.2, 4.3), (4.3, 9.2)]); z = rnd.uniform(-1.4, -.4); box(x * 10 + rnd.uniform(-.2, .2), y * 10, z - 1, w, h, 2, G(), .4)
                k = rnd.random()
                if k < .25:
                    for j in range(5): box(x * 10 - 1.8 + j * .9, y * 10, z, .4, 3, .3, D(), .1)
                elif k < .4: cyl(x * 10, y * 10, z, 2.2, .7, LT(), .2); cyl(x * 10, y * 10, z + .3, 1.5, .5, D(), .1)
                elif k < .7:
                    for sx, sy in [(-1, -1), (1, 1), (1, -1), (-1, 1)]: bolt(x * 10 + sx * w * .4, y * 10 + sy * h * .4, z + .1, .35, LT(), D())
        for i in range(11):
            y = rnd.uniform(-70, 70); x = rnd.uniform(-120, 60); pts = [(x, y, .3)]
            for j in range(4): x += rnd.uniform(12, 25); pts.append((x, y, .3)); y += rnd.choice([-8, 8, 0]); x += 4; pts.append((x, y, .3))
            pipe(pts, .7, rnd.choice([G(), D(), LT()]), smooth=True)
        shoot('bg', 2560, 1440, 1, key=.62, fill=.2)

# ======== Lazy tabby ========
def furmat(name, expr, a, b):
    """Two-colour fur. `expr` is a list of (axis x, axis y, wavelength, phase, wobble) sine stripes."""
    if name in MATS: return MATS[name]
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; p = nt.nodes['Principled BSDF']; L = nt.links.new
    p.inputs['Roughness'].default_value = .6; p.inputs['Specular IOR Level'].default_value = .25
    geo = nt.nodes.new('ShaderNodeNewGeometry'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], sep.inputs[0])
    def op(k, x, y=0.):
        n = nt.nodes.new('ShaderNodeMath'); n.operation = k
        for i, v in enumerate((x, y)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L(v, n.inputs[i])
        return n.outputs[0]
    out = 0.
    for ax, ay, wl, ph, wob in expr:
        along = op('ADD', op('MULTIPLY', sep.outputs[0], ax), op('MULTIPLY', sep.outputs[1], ay)); across = op('ADD', op('MULTIPLY', sep.outputs[0], ay), op('MULTIPLY', sep.outputs[1], ax))
        v = op('ADD', op('MULTIPLY', along, 2 * math.pi / wl), op('ADD', op('MULTIPLY', op('SINE', op('MULTIPLY', across, 1.1)), wob), ph)); out = op('MAXIMUM', out, op('SINE', v))
    mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value = .35; mr.inputs[2].default_value = .75
    if isinstance(out, float): mr.inputs[0].default_value = 0
    else: L(out, mr.inputs[0])
    n = nt.nodes.new('ShaderNodeTexNoise'); n.inputs['Scale'].default_value = 1.4; L(geo.outputs['Position'], n.inputs[0])
    mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = (*a, 1); mx.inputs[7].default_value = (*b, 1); L(mr.outputs[0], mx.inputs[0])
    hv = nt.nodes.new('ShaderNodeHueSaturation'); L(mx.outputs[2], hv.inputs['Color']); L(op('ADD', op('MULTIPLY', n.outputs[0], .7), .65), hv.inputs['Value']); L(hv.outputs[0], p.inputs['Base Color']); MATS[name] = m; return m
def fur(o, count, length, comb=(0, 0, 0), m=None):
    if m: o.data.materials.clear(); o.data.materials.append(m)
    ps = o.modifiers.new('fur', 'PARTICLE_SYSTEM').particle_system.settings; ps.type = 'HAIR'; ps.count = count; ps.hair_length = 4; ps.hair_step = 4; ps.render_step = 4; ps.use_advanced_hair = True
    ps.normal_factor = length * .25; ps.object_align_factor = tuple(c * length * .25 for c in comb); ps.factor_random = length * .06; ps.length_random = .4
    ps.root_radius = 1.0; ps.tip_radius = .15; ps.radius_scale = .045; ps.child_type = 'SIMPLE'; ps.child_percent = 10; ps.rendered_child_count = 12; ps.child_radius = .35; ps.roughness_2 = .06; ps.clump_factor = .35
OR, DK, CR = (.95, .37, .055), (.34, .085, .014), (1, .82, .60)
def tabby():
    pink = lambda: mat('pink', (.72, .22, .2), 0, .35, .15, 3, coat=.4)
    if 'frame' in PARTS:
        reset()
        def side(L, i):
            o = cyl(0, 3.2, 0, 2.55, L + .4, None, 0, (0, 90, 0)); v = i > 1
            fur(o, 16000 if not v else 9500, .85, (0, -.5, 0), furmat(f'edge{v}', [(0 if v else 1, 1 if v else 0, 4.8, math.pi / 2 if v else 0, .5)], OR, DK))
        def corner(): fur(ball(0, 0, 0, 3.1, 3.1, 2.7, None), 5000, .85, (0, -.4, 0), furmat('plain', [], OR, DK))
        edges(side, lambda i: None, corner); shoot('frame', 800, 512, 2, key=1.05, fill=.5, fillcol=(1, .8, .6))
    if 'crest' in PARTS:
        reset()
        head = fuse([ball(0, 2.4, 0, 6.0, 4.5, 3.8, None), ball(-3.0, .7, .6, 2.9, 2.6, 3.0, None), ball(3.0, .7, .6, 2.9, 2.6, 3.0, None), ball(0, 4.3, .3, 4.3, 3.0, 3.1, None)] +
                    [cyl(s * 4.0, 6.5, -.3, 2.0, 4.4, None, 0, (-90, 0, s * -20), r2=.25) for s in (-1, 1)], .2, 7, m=None)
        # Forehead stripes run up the head, cheek stripes run across.
        fur(head, 26000, .75, (0, -.5, .1), furmat('head', [(1, 0, 2.6, math.pi / 2, .35)], OR, DK))
        for s in (-1, 1):
            cone = cyl(s * 4.05, 6.2, 1.25, 1.05, 2.6, pink(), 0, (-90, 0, s * -20), r2=.1); cone.scale.z = 1
            fur(ball(s * 1.35, -.25, 3.2, 1.75, 1.35, 1.2, None), 5000, .5, (s * .3, -.4, .2), furmat('cream', [], CR, CR))
            ball(s * 2.35, 2.6, 3.5, 1.6, 1.5, 1.5, holdout())
            # Half-closed lid and a soft lower lid: this cat is not impressed.
            lid = ball(s * 2.35, 3.75, 3.7, 1.85, 1.15, 1.6, None, (0, 0, s * -7)); fur(lid, 3500, .35, (0, -.6, .1), furmat('lid', [], (.86, .29, .04), DK))
            fur(ball(s * 2.35, 1.2, 3.2, 1.6, .5, 1.1, None), 1800, .3, (0, -.4, .1), furmat('lid', [], OR, DK))
            for j in range(3): pipe([(s * 2.2, -.1 - j * .38, 4.1), (s * 6, .5 - j * .75, 5.2), (s * 9.6, .2 - j * 1.35, 4.6)], .045, mat('whisk', (.95, .92, .86), 0, .3), smooth=True, taper=lambda t: 1.3 - t)
        fur(ball(0, -1.55, 2.7, 1.3, .8, 1.0, None), 2200, .4, (0, -.5, .1), furmat('cream', [], CR, CR))
        n = fuse([ball(-.38, .95, 4.4, .55, .36, .4, None), ball(.38, .95, 4.4, .55, .36, .4, None), ball(0, .62, 4.45, .38, .36, .4, None)], .06, 3, m=pink())
        for s in (-1, 1): pipe([(0, .4, 4.85), (0, -.35, 4.85), (s * .6, -.8, 4.75), (s * 1.25, -.62, 4.55)], .07, mat('mouth', (.08, .02, .01), 0, .6), smooth=True)
        shoot('crest', 420, 190, 3, cy=2.3, key=1.05, fill=.5, fillcol=(1, .8, .6))
    for part, s in (('pawl', -1), ('pawr', 1)):
        if part not in PARTS: continue
        reset()
        x = s * 11.2
        arm = fuse([ball(x, -1.0, .6, 2.5, 3.2, 1.9, None), ball(x, -3.6, 1.0, 2.65, 1.9, 1.9, None)] + [ball(x + k * 1.35, -4.8, 1.6, .85, 1.05, 1.2, None) for k in (-1, 0, 1)], .18, 5, m=None)
        fur(arm, 11000, .6, (0, -.6, 0), furmat('arm', [(0, 1, 2.5, -.6, .4)], OR, DK))
        for k in (-1, 0, 1): fur(ball(x + k * 1.35, -4.95, 2.35, .72, .85, .6, None), 1300, .35, (0, -.6, .1), furmat('cream', [], CR, CR))
        shoot(part, 420, 190, 3, cy=2.3, key=1.05, fill=.5, fillcol=(1, .8, .6))
    if 'lids' in PARTS:
        reset()
        for s in (-1, 1):
            fur(ball(s * 2.35, 2.55, 3.6, 1.8, 1.6, 1.5, None, (0, 0, s * -7)), 6500, .35, (0, -.6, .1), furmat('lid', [], (.86, .29, .04), DK))
            pipe([(s * 2.35 + x, 1.75 + .3 * abs(x) ** 1.6, 6.2 - .3 * abs(x)) for x in (-1.4, -.7, 0, .7, 1.4)], .17, mat('lash', (.07, .018, .008), 0, .7), smooth=True)
        shoot('lids', 420, 190, 3, cy=2.3, key=1.05, fill=.5, fillcol=(1, .8, .6))
    if 'tail' in PARTS:
        reset(); o = pipe([(0, 11, 0), (.6, 6, 0), (-1.6, 1, 0), (-.8, -5, .3), (2.4, -8, .6), (3.6, -5.4, .8)], 1.35, None, smooth=True, taper=lambda t: 1.1 - .28 * t)
        fur(fuse([o], .2, 2, m=None), 15000, .95, (0, -.5, 0), furmat('tail', [(0, 1, 3.2, 0, .5)], OR, DK)); shoot('tail', 120, 240, 2, cx=.8, key=1.05, fill=.5, fillcol=(1, .8, .6))
    if 'key' in PARTS:
        reset(); box(0, 0, 0, 5.7, 4.3, 1.8, mat('clay', (.84, .27, .04), 0, .42, .12, 2, coat=.25), 1.0); box(0, 0, .8, 4.5, 3.1, .5, mat('cream2', (.80, .52, .26), 0, .45, .1, 2, coat=.2), .75); shoot('key', 60, 46, 4, key=.95)
    if 'thumb' in PARTS:
        reset(); pasta, sauce, cheese = mat('pasta', (.90, .62, .22), 0, .45, .2, 3), mat('sauce', (.62, .03, .01), 0, .25, .9, 4, coat=.6), mat('cheese', (1, .60, .14), 0, .35, .3, 2.5, coat=.4)
        # Three bold bands: it has to read as lasagna at 28 pixels.
        for y in (-1.15, .05): box(0, y, .2, 2.6, .5, 1.8, pasta, .14)
        box(0, -.55, .3, 2.75, .75, 1.9, sauce, .25)
        fuse([box(0, 1.0, .3, 2.75, 1.1, 2, None, .35)] + [ball(x, .5 - d, 1.0, .36, d + .3, .35, None) for x, d in [(-.85, .55), (.75, .3)]], .07, 4, m=cheese); ball(.2, 1.25, 1.2, .55, .32, .4, mat('basil', (.05, .3, .03), 0, .5), (0, 0, 25))
        shoot('thumb', 30, 30, 5)
    if 'bg' in PARTS:
        reset(); bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=60, y_segments=34, size=1); bmesh.ops.scale(bm, vec=(134, 76, 1), verts=bm.verts)
        for v in bm.verts: v.co.z = 1.5 * math.sin(v.co.x * .06) * math.cos(v.co.y * .08)
        fur(add(bm, None), 110000, 2.6, (.25, -1.0, 0), furmat('back', [(1, .22, 34, 0, .25)], (.76, .24, .035), (.42, .10, .012))); s = bpy.context.scene
        bpy.data.particles[0].radius_scale = .09; bpy.data.particles[0].child_radius = .9; shoot('bg', 2560, 1440, 1, key=.8, fill=.6, fillcol=(1, .8, .6))

# ======== Deep space ========
def space():
    HU = lambda: mat('hull', (.62, .64, .67), .15, .38, .06, 1.2, (.85, .86, .88), grime=.28)
    DG = lambda: mat('grey', (.10, .115, .14), .6, .4, .1, 2, (.35, .38, .42), grime=.3)
    OG = lambda: mat('org', (.85, .20, .02), 0, .4, .05, 2, coat=.3)
    BL = lambda: mat('lamp', (.25, .75, 1), 0, .3, emit=3)
    if 'frame' in PARTS:
        reset()
        def side(L, i): box(0, 3, 0, L, 5.6, 1.4, DG(), 0); box(0, 5.9, .4, L, 1.0, 1.6, HU(), 0); box(0, 6.3, 1.0, L, .16, .5, BL(), 0); box(0, .55, .3, L, 1.0, 1.6, HU(), 0)
        def module(i):
            box(-2.35, 3.2, .55, 4.4, 3.9, 1.1, HU(), .28); box(2.35, 3.2, .45, 4.4, 3.9, 1.1, HU(), .28)
            for sx in (-4.1, -.65):
                for sy in (1.75, 4.65): cyl(sx, sy, 1.12, .15, .16, DG(), .04)
            box(-2.35, 3.2, 1.1, 2.2, 1.3, .2, DG(), .12)
            for j in range(4): box(-3.05 + j * .47, 3.2, 1.2, .2, 1.0, .2, HU(), .05)
            box(2.35, 4.35, 1.05, 3.2, .5, .12, OG(), .04); pipe([(.9, 2.5, 1.0), (1.2, 2.5, 1.9), (3.5, 2.5, 1.9), (3.8, 2.5, 1.0)], .2, DG())
        def corner():
            box(0, 0, .2, B, B, 1.9, HU(), .9); cyl(0, 0, 1.2, 2.3, .5, DG(), .15); ring(0, 0, 1.5, 1.85, .28, HU()); cyl(0, 0, 1.5, .95, .5, OG(), .18); cyl(0, 0, 1.8, .4, .3, HU(), .08)
            for a in range(0, 360, 45): cyl(1.4 * math.cos(math.radians(a)), 1.4 * math.sin(math.radians(a)), 1.5, .14, .2, HU(), .04)
        edges(side, module, corner); shoot('frame', 800, 512, 2, key=.95)
    for part in [p for p in ('crest', 'arm') if p in PARTS]:
        reset(); suit = mat('suit', (.80, .81, .83), 0, .6, .35, 1.8, (.92, .92, .93), grime=.18); gold = mat('gold', (.95, .55, .13), 1, .22)
        M[0] = Matrix.Translation((0, 1.2, 0)) @ Matrix.Rotation(math.radians(-24), 4, 'Z')
        def limb(s, pts):
            fuse([pipe(pts, 1.05, None, smooth=True)], .14, 4, m=suit); e = pts[-1]; ball(*e, 1.05, 1.15, 1.0, DG()); d = Vector(e) - Vector(pts[1]); ring(*(Vector(e) - d.normalized() * .95), .98, .24, OG(), (0, 90, math.degrees(math.atan2(d.y, d.x))))
        if part == 'arm': limb(-1, [(-1.6, .3, .4), (-4.6, 1.1, 1.0), (-6.2, 4.4, 1.6)]); M[0] = Matrix(); shoot('arm', 420, 200, 3, cy=-.2); continue
        box(.2, -1.3, -1.4, 5.2, 5.6, 2.4, HU(), .6); fuse([ball(0, -1.4, .3, 2.2, 2.7, 1.9, None), ball(0, -3.6, .3, 1.9, 1.5, 1.7, None)], .15, 6, m=suit)
        cyl(0, 2.6, .3, 2.75, 1, HU(), .3, (90, 0, 0)); ball(0, 3.4, .5, 3.0, 2.8, 2.8, suit); ball(0, 3.35, 1.7, 2.35, 1.95, 2.0, gold); ring(0, 3.35, 2.2, 2.2, .24, DG()).scale = (1, 1, 1)
        limb(1, [(1.6, .3, .4), (4.4, -1.2, 1.2), (7.4, -.6, 1.4)])
        for s, pts in [(-1, [(-.95, -3.8, .3), (-2.1, -6.6, 1.0), (-4.7, -7.4, .6)]), (1, [(.95, -3.8, .3), (1.6, -7.2, .9), (3.2, -9.4, .5)])]:
            fuse([pipe(pts, 1.15, None, smooth=True)], .14, 4, m=suit); e = pts[-1]; d = Vector(e) - Vector(pts[1]); a = math.degrees(math.atan2(d.y, d.x)); ball(*e, 1.35, 1.15, 1.2, DG(), (0, 0, a)); ring(*(Vector(e) - d.normalized() * 1.2), 1.1, .24, OG(), (0, 90, a))
        box(0, -1.1, 2.1, 2.3, 1.5, .5, HU(), .2)
        for j, m in enumerate([OG(), BL(), DG()]): cyl(-.65 + j * .65, -.9, 2.4, .2, .2, m, .04)
        box(0, -1.5, 2.4, 1.5, .25, .15, DG(), .05); M[0] = Matrix()
        pipe([(1.5, -1, -2), (5, -5.5, -1), (9, -6.5, 0), (13, -1.5, .4), (17.5, -4.2, .2), (20.2, -7.4, 0)], .22, OG(), smooth=True); shoot('crest', 420, 200, 3, cy=-.2)
    if 'key' in PARTS: reset(); box(0, 0, 0, 5.7, 4.3, 1.2, DG(), .8); box(0, 0, .5, 5.0, 3.6, 1.2, HU(), .8); box(0, 0, .95, 4.0, 2.6, .5, mat('kp', (.70, .72, .75), .1, .35), .55); shoot('key', 60, 46, 4, key=.9)
    if 'thumb' in PARTS:
        reset(); fuse([ball(0, .2, 0, .72, 1.35, .72, None), cyl(0, -.7, 0, .5, .8, None, 0, (90, 0, 0))], .06, 3, m=HU()); ball(0, 1.05, .12, .5, .6, .55, OG()); ring(0, .35, .62, .3, .09, DG()); ball(0, .35, .6, .26, .26, .18, BL())
        for s in (-1, 1): box(s * .75, -.85, 0, .5, .95, .3, OG(), .1, (0, 0, s * -22))
        shoot('thumb', 30, 30, 5)
    if 'bg' in PARTS:
        reset(); m = bpy.data.materials.new('sky'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); L = nt.links.new; N = nt.nodes.new
        out, em, geo = N('ShaderNodeOutputMaterial'), N('ShaderNodeEmission'), N('ShaderNodeNewGeometry'); L(em.outputs[0], out.inputs[0])
        def noise(scale, detail, dist, lo, hi, a, b):
            n, r = N('ShaderNodeTexNoise'), N('ShaderNodeValToRGB'); n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Distortion'].default_value = dist; L(geo.outputs['Position'], n.inputs[0]); L(n.outputs[0], r.inputs[0])
            r.color_ramp.elements[0].position = lo; r.color_ramp.elements[0].color = (*a, 1); r.color_ramp.elements[1].position = hi; r.color_ramp.elements[1].color = (*b, 1); return r.outputs[0]
        def plus(x, y): n = N('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = 'ADD'; n.inputs[0].default_value = 1; L(x, n.inputs[6]); L(y, n.inputs[7]); return n.outputs[2]
        neb = plus(noise(.016, 9, .6, .47, .80, (.003, .005, .016), (.05, .10, .32)), noise(.021, 10, 1.1, .54, .82, (0, 0, 0), (.30, .06, .20))); L(neb, em.inputs[0])
        bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=140); bm.transform(Matrix.Translation((0, 0, -60))); add(bm, m, smooth=False)
        for i in range(1500):
            k = rnd.random() ** 6; c = rnd.choice([(1, 1, 1), (.7, .82, 1), (1, .85, .65)]); r = .05 + k * .16; bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=r); bm.transform(Matrix.Translation((rnd.uniform(-128, 128), rnd.uniform(-72, 72), -50))); add(bm, mat('st' + str(c) + str(int(k * 4)), c, emit=.5 + 3 * k))
        pm = bpy.data.materials.new('planet'); pm.use_nodes = True; nt = pm.node_tree; L = nt.links.new; N = nt.nodes.new; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .9; tc, mp, n, r = N('ShaderNodeTexCoord'), N('ShaderNodeMapping'), N('ShaderNodeTexNoise'), N('ShaderNodeValToRGB')
        mp.inputs['Scale'].default_value = (.25, .25, 7); n.inputs['Scale'].default_value = 1.6; n.inputs['Detail'].default_value = 8; n.inputs['Distortion'].default_value = .25; L(tc.outputs['Object'], mp.inputs[0]); L(mp.outputs[0], n.inputs[0]); L(n.outputs[0], r.inputs[0])
        e = r.color_ramp.elements; e[0].position = .3; e[0].color = (.10, .045, .09, 1); e[1].position = .7; e[1].color = (.80, .46, .25, 1); x = e.new(.5); x.color = (.42, .17, .13, 1); L(r.outputs[0], b.inputs['Base Color'])
        o = ball(0, 0, 0, 1, 1, 1, pm); o.scale = (34, 34, 34); o.location = (82, 34, -30); o.rotation_euler = (math.radians(68), math.radians(22), 0)
        for R, w in [(45, 1.8), (50, 2.6), (56.5, 3.2), (62, .8)]:
            q = ring(0, 0, 0, R, 1, mat(f'rg{R}', (.55, .42, .34), 0, .8)); q.data.bevel_depth = 0; q.data.extrude = 0; q.data.offset = 0
            bm = bmesh.new(); c = [(math.cos(2 * math.pi * i / 180), math.sin(2 * math.pi * i / 180)) for i in range(180)]; a = [bm.verts.new((x * (R - w), y * (R - w), 0)) for x, y in c]; d = [bm.verts.new((x * (R + w), y * (R + w), 0)) for x, y in c]
            for i in range(180): bm.faces.new((a[i], d[i], d[(i + 1) % 180], a[(i + 1) % 180]))
            g = add(bm, MATS[f'rg{R}'], smooth=False); g.location = (82, 34, -30); g.rotation_euler = (math.radians(68), math.radians(22), 0); bpy.data.objects.remove(q)
        ball(-92, -48, -30, 9, 9, 9, mat('moon', (.30, .31, .34), 0, .95, .9, .5)); s = bpy.context.scene; shoot('bg', 2560, 1440, 1, key=1.0, fill=.02)

# ======== Dash 2001 ========
def slab(x, y, z, w, h, d, r, m, bevel=.12):
    """A flat plate with properly round corners."""
    bm = bmesh.new(); pts = []
    for cx, cy, a in [(1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)]:
        for i in range(13): t = math.radians(a + i * 7.5); pts.append(bm.verts.new((cx * (w / 2 - r) + r * math.cos(t), cy * (h / 2 - r) + r * math.sin(t), -d / 2)))
    f = bm.faces.new(pts); e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, d), verts=[v for v in e['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.transform(place(x, y, z)); return add(bm, m, bevel)
def molten(name, scale=.42):
    """Glowing liquid: bright veins over deep green, brightest facing the camera."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N, L = nt.nodes.new, nt.links.new
    geo, n, r, lw, mx, em, out = N('ShaderNodeNewGeometry'), N('ShaderNodeTexNoise'), N('ShaderNodeValToRGB'), N('ShaderNodeLayerWeight'), N('ShaderNodeMix'), N('ShaderNodeEmission'), N('ShaderNodeOutputMaterial')
    n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = 5; n.inputs['Distortion'].default_value = 2.4; L(geo.outputs['Position'], n.inputs[0]); L(n.outputs[0], r.inputs[0])
    e = r.color_ramp.elements; e[0].position = .33; e[0].color = (.012, .13, .004, 1); e[1].position = .68; e[1].color = (.88, 1, .38, 1); q = e.new(.46); q.color = (.07, .46, .008, 1); q = e.new(.56); q.color = (.32, .92, .03, 1)
    mx.data_type = 'RGBA'; lw.inputs[0].default_value = .35; L(lw.outputs['Facing'], mx.inputs[0]); L(r.outputs[0], mx.inputs[6]); mx.inputs[7].default_value = (.015, .12, .004, 1); L(mx.outputs[2], em.inputs[0]); em.inputs[1].default_value = 1.05; L(em.outputs[0], out.inputs[0]); return m
def dash():
    SH = lambda: mat('shell', (.016, .030, .014), 0, .25, coat=.7)
    ME = lambda: mat('metal', (.075, .125, .065), .75, .36, .12, 2, (.36, .52, .28), grime=.4)
    LI = lambda: mat('lime', (.30, .92, .03), 0, .3, emit=1.0)
    DG = lambda: mat('deep', (.02, .075, .012), 0, .2, coat=1)
    if 'frame' in PARTS:
        reset()
        def side(L, i):
            box(0, 3.1, 0, L, 5.8, 1.0, ME(), 0); pipe([(-L / 2, 2.3, .9), (L / 2, 2.3, .9)], 1.6, SH()); pipe([(-L / 2, 4.8, .7), (L / 2, 4.8, .7)], .36, LI()); pipe([(-L / 2, 6.0, .5), (L / 2, 6.0, .5)], .4, SH())
        def module(i):
            for x in (-.75, 0, .75): ring(x, 2.3, .9, 1.68, .2, ME(), (0, 90, 0))
            for s in (-1, 1): ring(s * 1.5, 2.3, .9, 1.66, .13, LI(), (0, 90, 0)); slab(s * 1.2, 4.8, .7, .5, 1.0, 1.1, .2, ME())
            slab(0, 4.8, .7, 1.4, 1.3, .9, .3, SH())
        def corner():
            for k in range(13): a = math.radians(180 + k * 7.5); box(3.2 + 3.3 * math.cos(a), 3.2 + 3.3 * math.sin(a), 0, 5.8, .95, 1.0, ME(), 0, (0, 0, 180 + k * 7.5))
            ring(3.2, 3.2, .9, 4.1, 1.6, SH(), arc=90, start=180); ring(3.2, 3.2, .7, 1.6, .36, LI(), arc=90, start=180); ring(3.2, 3.2, .5, .4, .4, SH(), arc=90, start=180)
            cyl(.3, .3, 2.0, 1.75, 1.6, ME(), .3); ring(.3, .3, 2.8, 1.35, .2, SH()); ball(.3, .3, 2.8, 1.15, 1.15, .8, LI())
            for a in (45, 165, 285): c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); pipe([(.3 + 1.9 * c, .3 + 1.9 * s, 2.6), (.3 + 1.3 * c, .3 + 1.3 * s, 3.8), (.3 + .55 * c, .3 + .55 * s, 3.9)], .24, SH(), smooth=True, taper=lambda t: 1.2 - .8 * t)
        edges(side, module, corner); shoot('frame', 800, 512, 2, key=1.1, fillcol=(.6, 1, .5))
    if 'orb' in PARTS: reset(); ball(0, 2.6, 0, 4.5, 4.5, 4.5, molten('goo')); shoot('orb', 420, 190, 3, cy=1.7)
    if 'crest' in PARTS:
        reset()
        for j in range(3):
            for s in (-1, 1):
                pts = [(s * 4.4, 3.4 - j * 2.0, -1.5), (s * (7.4 + j * .3), 4.4 - j * 2.2, -.2), (s * (11 + j * .4), 2.6 - j * 1.9, .3), (s * (14.5 - j * .6), -1.6 - j * 1.1, .2), (s * (19.6 - j * 1.4), -4.3 - j * .5, -.4)]
                pipe(pts, .78 - j * .1, SH(), smooth=True); pipe([(x, y + .1, z + .78 - j * .1) for x, y, z in pts], .13, LI(), smooth=True)
        for s in (-1, 1): slab(s * 17.2, -4.9, .3, 5.6, 2.6, 2.0, 1.2, ME(), .3); slab(s * 17.2, -4.9, 1.2, 4.2, 1.1, .7, .5, LI(), .15)
        ring(0, 2.6, -1.2, 5.3, .75, SH()); ring(0, 2.6, -.4, 5.35, .16, LI())
        for a in range(0, 360, 15): c, q = math.cos(math.radians(a)), math.sin(math.radians(a)); box(5.35 * c, 2.6 + 5.35 * q, -.75, 1.0, .5, 1.4, ME(), .08, (0, 0, a))
        for a in (30, 90, 150, 210, 270, 330):
            c, q = math.cos(math.radians(a)), math.sin(math.radians(a)); P3 = lambda R, z: (R * c, 2.6 + R * q, z)
            pipe([P3(5.7, -1.6), P3(6.6, .6), P3(5.9, 3.2), P3(4.2, 4.9), P3(2.75, 5.2)], .62, ME(), smooth=True, taper=lambda t: 1.35 - 1.15 * t); ball(*P3(6.1, 1.2), .95, .95, .95, SH())
        # The middle stays open: the page draws the moving orb behind this layer.
        shoot('crest', 420, 190, 3, cy=1.7, key=1.25, fillcol=(.6, 1, .5))
    if 'key' in PARTS: reset(); slab(0, 0, 0, 5.8, 4.4, 1.0, 1.2, SH()); slab(0, 0, .4, 5.45, 4.05, .8, 1.08, LI(), .1); slab(0, 0, .7, 4.95, 3.55, .9, .9, mat('face', (.012, .075, .006), 0, .75), .3); shoot('key', 60, 46, 4, key=.9, fillcol=(.6, 1, .5))
    if 'thumb' in PARTS:
        reset(); cyl(0, 0, 0, 1.38, 1, SH(), .25); ring(0, 0, .5, 1.12, .09, LI()); ball(0, 0, .5, .92, .92, .8, molten('bead', 1.1))
        for a in (90, 210, 330): c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); pipe([(1.18 * c, 1.18 * s, .5), (1.0 * c, 1.05 * s, 1.4), (.42 * c, .42 * s, 1.6)], .2, ME(), smooth=True, taper=lambda t: 1.3 - .8 * t)
        shoot('thumb', 30, 30, 5)
    if 'bg' in PARTS:
        reset(); m = bpy.data.materials.new('haze'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N, L = nt.nodes.new, nt.links.new
        geo, n, r, em, out = N('ShaderNodeNewGeometry'), N('ShaderNodeTexNoise'), N('ShaderNodeValToRGB'), N('ShaderNodeEmission'), N('ShaderNodeOutputMaterial'); n.inputs['Scale'].default_value = .013; n.inputs['Detail'].default_value = 5; n.inputs['Distortion'].default_value = .8
        r.color_ramp.elements[0].position = .4; r.color_ramp.elements[0].color = (.002, .008, .002, 1); r.color_ramp.elements[1].position = .75; r.color_ramp.elements[1].color = (.012, .062, .005, 1); L(geo.outputs['Position'], n.inputs[0]); L(n.outputs[0], r.inputs[0]); L(r.outputs[0], em.inputs[0]); L(em.outputs[0], out.inputs[0])
        bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=140); bm.transform(Matrix.Translation((0, 0, -40))); add(bm, m, smooth=False)
        # A sagging membrane of cells, with the great orb's rings pushing up through it on the right.
        net = mat('net', (.012, .045, .008), .2, .5); R = 7.5; ox, oy = 66, 8
        lift = lambda x, y: (x, y, 3 * math.sin(x * .045) * math.cos(y * .06) - 9 * math.exp(-((x - ox) ** 2 + (y - oy) ** 2) / 900))
        for i in range(-13, 14):
            for j in range(-9, 10):
                cx, cy = i * R * 1.5, (j + (i % 2) * .5) * R * math.sqrt(3); V = [(cx + R * math.cos(math.radians(60 * k)), cy + R * math.sin(math.radians(60 * k))) for k in range(6)]
                if (cx - ox) ** 2 + (cy - oy) ** 2 < 24 ** 2: continue
                pipe([lift(*V[k]) for k in range(4)], .42, net)
        for q, w, mm in [(23, 2.0, SH()), (27, .5, LI()), (31, 1.4, SH()), (15, .9, SH()), (18.5, .35, LI())]: ring(ox, oy, 2, q, w, mm)
        for a in range(0, 360, 20): c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); box(ox + 27 * c, oy + 27 * s, 2, 6.5, 1.6, 2.4, ME(), .3, (0, 0, a))
        ball(ox, oy, -8, 12.5, 12.5, 12.5, molten('great', .13))
        for k, (y0, y1) in enumerate([(20, 42), (6, 12), (-6, -22), (-16, -52)]): pts = [(ox - 27, oy + y0 * .7, 2), (ox - 50, y0 + 5, 5), (ox - 80, y1, 4), (-150, y1 * 1.1, 0)]; pipe(pts, 1.7, SH(), smooth=True); pipe([(x, y, z + 1.65) for x, y, z in pts], .22, LI(), smooth=True)
        shoot('bg', 2560, 1440, 1, key=.55, fill=.3, fillcol=(.4, 1, .3))

here = os.path.dirname(os.path.abspath(__file__)); exec(compile(open(os.path.join(here, 'more_skins.py'), encoding='utf-8').read(), 'more_skins.py', 'exec'))
exec(compile(open(os.path.join(here, 'night_skins.py'), encoding='utf-8').read(), 'night_skins.py', 'exec'))
({'machine': machine, 'tabby': tabby, 'space': space, 'dash': dash} | MORE)[SCENE]()
