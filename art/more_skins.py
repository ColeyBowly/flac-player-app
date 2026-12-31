"""Startup 2000, Aquarium, Arcade, Robot helmet, Haunted TV and Lava lamp. Runs inside make_skins.py and shares everything in it.
The crests are layers on one 420x190 canvas; the page moves them, and draws live pictures behind the holes left in some."""
from mathutils import Quaternion
CR = dict(w=420, h=190, scale=3, cy=1.7)
def rad(a): return math.radians(a)
def nodes(name, emit_only=False):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    if emit_only: nt.nodes.clear()
    return m, nt, nt.nodes.new, nt.links.new
def ramp(nt, stops, src):
    r = nt.nodes.new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position, e[0].color = stops[0][0], (*stops[0][1], 1); e[1].position, e[1].color = stops[-1][0], (*stops[-1][1], 1)
    for p, c in stops[1:-1]: x = e.new(p); x.color = (*c, 1)
    nt.links.new(src, r.inputs[0]); return r.outputs[0]
def noise(nt, scale, detail=5, dist=0., stretch=(1, 1, 1)):
    g, mp, n = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeMapping'), nt.nodes.new('ShaderNodeTexNoise'); mp.inputs['Scale'].default_value = stretch
    n.inputs['Scale'].default_value = scale; n.inputs['Detail'].default_value = detail; n.inputs['Distortion'].default_value = dist; nt.links.new(g.outputs['Position'], mp.inputs[0]); nt.links.new(mp.outputs[0], n.inputs[0]); return n.outputs[0]
def axis(nt, i, lo, hi):
    g, s, r = nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeSeparateXYZ'), nt.nodes.new('ShaderNodeMapRange'); nt.links.new(g.outputs['Position'], s.inputs[0]); nt.links.new(s.outputs[i], r.inputs[0]); r.inputs[1].default_value = lo; r.inputs[2].default_value = hi; return r.outputs[0]
def blend(nt, kind, a, b, k=1.):
    n = nt.nodes.new('ShaderNodeMix'); n.data_type = 'RGBA'; n.blend_type = kind
    for i, v in ((0, k), (6, a), (7, b)):
        if isinstance(v, (int, float)): n.inputs[i].default_value = v
        elif isinstance(v, tuple): n.inputs[i].default_value = (*v, 1)
        else: nt.links.new(v, n.inputs[i])
    return n.outputs[2]
def glowmat(name, build, strength=1.):
    m, nt, N, L = nodes(name, True); e, o = N('ShaderNodeEmission'), N('ShaderNodeOutputMaterial'); L(build(nt), e.inputs[0]); e.inputs[1].default_value = strength; L(e.outputs[0], o.inputs[0]); return m
def paint(name, build, rough=.5, bump=0., bscale=3., coat=0., metal=0.):
    if name in MATS: return MATS[name]
    m, nt, N, L = nodes(name); b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough; b.inputs['Coat Weight'].default_value = coat; b.inputs['Metallic'].default_value = metal; L(build(nt), b.inputs['Base Color'])
    if bump: p = N('ShaderNodeBump'); p.inputs['Strength'].default_value = bump; p.inputs['Distance'].default_value = .2; L(noise(nt, bscale), p.inputs['Height']); L(p.outputs[0], b.inputs['Normal'])
    MATS[name] = m; return m
def wood(name, a, b, along=0, scale=.5, rough=.45, coat=.2):
    s = [9., 9., 9.]; s[along] = .6
    return paint(name, lambda nt: ramp(nt, [(.32, a), (.5, tuple((x + y) / 2 for x, y in zip(a, b))), (.68, b)], noise(nt, scale, 6, 1.2, tuple(s))), rough, .12, 2, coat)
def plane(m, z, w=280, h=170): bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=1); bm.transform(Matrix.Translation((0, 0, z)) @ Matrix.Diagonal((w / 2, h / 2, 1, 1))); return add(bm, m, smooth=False)
def spike(p, n, r, h, m, tip=.05):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=r, radius2=tip, depth=h); q = Vector(n).to_track_quat('Z', 'Y'); bm.transform(M[0] @ Matrix.Translation(Vector(p) + Vector(n).normalized() * h * .45) @ q.to_matrix().to_4x4()); return add(bm, m)
def lathe(x, y, z, prof, m, n=64):
    """Turns a list of (radius, height) around a vertical axis on screen."""
    bm = bmesh.new(); rows = [[bm.verts.new((x + r * math.cos(2 * math.pi * i / n), y + h, z + r * math.sin(2 * math.pi * i / n))) for i in range(n)] for r, h in prof]
    for a, b in zip(rows, rows[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bm.faces.new(rows[0]); bm.faces.new(rows[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.transform(M[0]); return add(bm, m)
def look(name, pos, at, lens, w=2560, h=1440, key=1., keycol=(1, 1, 1)):
    """A normal camera, for backdrops with depth."""
    shoot.camera = (pos, at, lens); shoot(name, w, h, 1, key=key, keycol=keycol, fill=.15); shoot.camera = None

# ======== Startup 2000: towers in blue fog ========
def startup():
    BK = lambda: mat('bk', (.010, .011, .016), .1, .30, .05, 2, (.075, .085, .13), grime=.3, coat=.5)
    RB = lambda: mat('rib', (.020, .022, .032), .15, .34, .04, 2, (.10, .12, .19), grime=.3, coat=.3)
    BL = lambda: mat('bl', (.05, .26, 1), 0, .3, emit=3.2)
    CU = lambda: mat('cube', (.035, .10, .42), .25, .12, .04, 1, (.42, .72, 1), grime=.35, coat=1, emit=.0)
    if 'frame' in PARTS:
        reset()
        def side(L, i):
            box(0, 3.1, -.2, L, 6.2, .8, BK(), 0)
            for k in range(4): box(0, .7 + k * 1.12, .55, L, .62, 1.4 + .15 * k, RB(), 0)
            box(0, 5.15, .4, L, .3, .3, BL(), 0); box(0, 6.0, .6, L, .75, 1.7, BK(), 0)
        def module(i): box(0, 2.35, .8, 1.5, 4.5, 1.75, BK(), .12); box(0, 2.35, 1.72, .22, 3.0, .1, BL(), .02)
        def corner():
            box(0, 0, .3, B, B, 2.0, BK(), .3)
            for k in range(4): box(-.2, -2.5 + k * 1.12, 1.3, 5.4, .5, .3, RB(), .06)
            box(0, 0, 1.4, 3.7, 3.7, .4, BL(), .1); M[0] = M[0] @ Matrix.Rotation(rad(24), 4, 'X') @ Matrix.Rotation(rad(-24), 4, 'Y'); box(0, 0, 2.6, 2.9, 2.9, 2.9, CU(), .16)
        edges(side, module, corner); shoot('frame', 800, 512, 2, key=1.1, keycol=(.85, .92, 1), fillcol=(.3, .5, 1), fill=.6)
    if 'tower' in PARTS:
        reset(); M[0] = Matrix.Rotation(rad(24), 4, 'X') @ Matrix.Rotation(rad(36), 4, 'Y'); m = paint('ice', lambda nt: blend(nt, 'ADD', ramp(nt, [(.0, (.008, .02, .10)), (.72, (.03, .11, .46)), (1, (.16, .45, 1))], axis(nt, 1, -8, 6)), ramp(nt, [(.45, (0, 0, 0)), (.75, (.03, .09, .3))], noise(nt, .5, 4, 1))), .1, coat=1)
        nt = m.node_tree; p = nt.nodes['Principled BSDF']; bv, g, d, r = nt.nodes.new('ShaderNodeBevel'), nt.nodes.new('ShaderNodeNewGeometry'), nt.nodes.new('ShaderNodeVectorMath'), nt.nodes.new('ShaderNodeMapRange'); bv.inputs[0].default_value = .13; d.operation = 'DOT_PRODUCT'
        nt.links.new(bv.outputs[0], d.inputs[0]); nt.links.new(g.outputs['Normal'], d.inputs[1]); nt.links.new(d.outputs['Value'], r.inputs[0]); r.inputs[1].default_value = .998; r.inputs[2].default_value = .9; r.inputs[4].default_value = 2.4; nt.links.new(r.outputs[0], p.inputs['Emission Strength']); p.inputs['Emission Color'].default_value = (.35, .66, 1, 1)
        box(0, -.7, 0, 3.3, 13.2, 3.3, m, 0); shoot('tower', 60, 150, 3, key=.9, keycol=(.8, .9, 1), fillcol=(.3, .5, 1))
    if 'crest' in PARTS:
        # The plinth the towers rise out of.
        reset(); box(0, -2.2, 0, 27, 3.4, 3, BK(), .4)
        for k in range(3): box(0, -3.1 + k * .95, 1.5, 26.2, .5, .5, RB(), .08)
        box(0, -.35, 1.5, 25.4, .22, .3, BL(), .04)
        for s in (-1, 1): box(s * 14.6, -2.5, -.2, 3.6, 2.4, 2.4, BK(), .35); box(s * 14.6, -2.5, 1.0, 2.0, .3, .2, BL(), .05)
        shoot('crest', **CR, key=1.1, keycol=(.85, .92, 1), fillcol=(.3, .5, 1))
    if 'key' in PARTS: reset(); box(0, 0, 0, 5.8, 4.4, 1.2, BK(), .5); box(0, 0, .35, 5.35, 3.95, .8, BL(), .45); box(0, 0, .75, 4.95, 3.55, .9, RB(), .4); shoot('key', 60, 46, 4, key=.95, fillcol=(.3, .5, 1))
    if 'thumb' in PARTS: reset(); M[0] = Matrix.Rotation(rad(28), 4, 'X') @ Matrix.Rotation(rad(-32), 4, 'Y'); box(0, 0, 0, 1.75, 1.75, 1.75, paint('bead', lambda nt: ramp(nt, [(0, (.02, .10, .5)), (1, (.25, .62, 1))], axis(nt, 1, -1.4, 1.4)), .1, coat=1), .16); shoot('thumb', 30, 30, 5, key=1.3)
    if 'bg' in PARTS:
        reset(); m, nt, N, L = nodes('fogged', True); o, mix, em, p, cam, mr = N('ShaderNodeOutputMaterial'), N('ShaderNodeMixShader'), N('ShaderNodeEmission'), N('ShaderNodeBsdfPrincipled'), N('ShaderNodeCameraData'), N('ShaderNodeMapRange')
        p.inputs['Roughness'].default_value = .2; p.inputs['Coat Weight'].default_value = .6; L(ramp(nt, [(0, (.010, .022, .10)), (1, (.05, .16, .52))], axis(nt, 2, -20, 46)), p.inputs['Base Color'])
        mr.inputs[1].default_value = 40; mr.inputs[2].default_value = 128; L(cam.outputs['View Z Depth'], mr.inputs[0]); L(mr.outputs[0], mix.inputs[0]); L(p.outputs[0], mix.inputs[1]); L(em.outputs[0], mix.inputs[2]); L(mix.outputs[0], o.inputs[0])
        L(ramp(nt, [(.25, (.002, .005, .026)), (.6, (.008, .030, .15)), (.85, (.02, .085, .34))], noise(nt, .012, 3, .4)), em.inputs[0]); plane(m, -30, 900, 900)
        for x in range(-17, 18):
            for y in range(-11, 15):
                if rnd.random() < .34: continue
                h = 14 + 52 * rnd.random() ** 2.2; box(x * 8.4, y * 8.4, -30 + h / 2, 5.6, 5.6, h, m, .12)
        for i, c in enumerate([(.2, .55, 1), (1, .32, .42), (.35, 1, .6), (1, .8, .35), (.6, .4, 1)] * 2):
            pts = [(rnd.uniform(-70, 70) + 10 * math.sin(k * .8 + i), rnd.uniform(-36, 46) * .3 + (i - 5) * 8 + k * 2.2, 30 + 4 * math.sin(k + i)) for k in range(1)]; x, y, z = pts[0]; pts = [(x + k * 1.9, y + 3.4 * math.sin(k * .55 + i), z + k * .5) for k in range(10)]
            g = mat(f'orb{i}', tuple(v * v for v in c), emit=1.1); pipe(pts, .42, g, smooth=True, taper=lambda t: .06 + .94 * t * t); ball(*pts[-1], .8, .8, .8, mat(f'orbh{i}', tuple(.25 + .75 * v * v for v in c), emit=1.4))
        look('bg', (0, -34, 98), (0, 4, 0), 26, key=.75, keycol=(.6, .78, 1))

# ======== Aquarium ========
def aquarium():
    RK = lambda: paint('rock', lambda nt: ramp(nt, [(.3, (.035, .065, .085)), (.5, (.12, .16, .17)), (.7, (.36, .34, .27))], noise(nt, .55, 8, .6)), .8, .9, 1.6)
    SA = lambda: paint('sand', lambda nt: ramp(nt, [(.35, (.45, .31, .16)), (.65, (.85, .67, .42))], noise(nt, 1.6, 8)), .9, .5, 7)
    C1 = lambda: mat('coral', (.95, .16, .20), 0, .45, .4, 6, (1, .55, .5), grime=.3, coat=.2)
    C2 = lambda: mat('coral2', (.98, .42, .06), 0, .45, .4, 6, (1, .78, .4), grime=.3, coat=.2)
    C3 = lambda: mat('coral3', (.48, .15, .75), 0, .45, .4, 6, (.8, .55, 1), grime=.3, coat=.2)
    GR = lambda: mat('weed', (.05, .42, .13), 0, .4, .3, 3, (.35, .85, .3), grime=.4, coat=.3)
    def branch(x, y, z, a, L, r, m, n=0):
        e = (x + L * math.cos(rad(a)), y + L * math.sin(rad(a)), z + L * .12); pipe([(x, y, z), ((x + e[0]) / 2 + rnd.uniform(-.1, .1) * L, (y + e[1]) / 2, (z + e[2]) / 2), e], r, m, smooth=True); ball(*e, r * 1.08, r * 1.08, r * 1.08, m)
        if n: branch(*e, a + rnd.uniform(18, 42), L * .72, r * .8, m, n - 1); branch(*e, a - rnd.uniform(18, 42), L * .72, r * .8, m, n - 1)
    def star(x, y, z, R, m, a0=0):
        for k in range(5): a = rad(a0 + 72 * k); pipe([(x, y, z), (x + R * .55 * math.cos(a), y + R * .55 * math.sin(a), z + .12), (x + R * math.cos(a), y + R * math.sin(a), z - .05)], R * .2, m, smooth=True, taper=lambda t: 1.35 - .95 * t)
        ball(x, y, z + .05, R * .32, R * .32, R * .24, m)
    def anem(x, y, z, r, m, tip):
        for k in range(16): a = rad(k * 137.5); q = r * math.sqrt(k / 16); p = (x + q * math.cos(a), y + q * math.sin(a), z); e = (x + 1.7 * q * math.cos(a), y + 1.7 * q * math.sin(a), z + r * 1.1); pipe([p, e], r * .14, m); ball(*e, r * .2, r * .2, r * .2, tip)
    if 'frame' in PARTS:
        reset()
        def side(L, i):
            box(0, 3.1, -.6, L, 5.9, .8, SA(), 0); n = int(L / 1.5)
            for row, (y, r) in enumerate([(1.3, 1.25), (3.2, 1.15), (5.1, 1.0)]):
                for k in range(n + 1):
                    q = r * rnd.uniform(.75, 1.15); ball(-L / 2 + k * L / n + (row % 2) * .7, y + rnd.uniform(-.25, .25), rnd.uniform(-.1, .5), q * rnd.uniform(1, 1.35), q, q, RK() if rnd.random() < .8 else SA(), (0, 0, rnd.uniform(-30, 30)))
        def module(i):
            k = rnd.random(); s = rnd.choice((-1, 1))
            if k < .30:
                for j in range(3): branch(s * 1.2 + (j - 1) * .5, 3.6, 1.0, 270 + (j - 1) * 34, 1.25, .26, rnd.choice((C1, C2))(), 1)
            elif k < .55: anem(s * 1.0, 3.0, 1.2, 1.25, C3(), mat('tip', (1, .72, .95), 0, .3, emit=.35))
            elif k < .78: star(s * 1.3, 3.1, 1.6, 1.75, rnd.choice((C2, C1))(), rnd.uniform(0, 72))
            else:
                for j in range(4): ring(s * .8 + (j % 2) * 1.5, 2.2 + (j // 2) * 1.5, 1.4, .45, .24, C3()); ball(s * .8 + (j % 2) * 1.5, 2.2 + (j // 2) * 1.5, 1.2, .4, .4, .3, mat('hole', (.05, .01, .08), 0, .9))
            for j in range(3): b = rnd.uniform(.16, .34); ball(-s * rnd.uniform(1.5, 3.6), rnd.uniform(1.6, 4.8), 1.7, b, b, b, mat('pearl', (.80, .90, .95), .1, .12, coat=1))
        def corner():
            for k in range(26): r = rnd.uniform(.9, 1.6); ball(rnd.uniform(-2.3, 2.3), rnd.uniform(-2.3, 2.3), rnd.uniform(-.2, .5), r * 1.2, r, r, RK() if k % 4 else SA(), (0, 0, rnd.uniform(0, 90)))
            for j, a in enumerate((200, 225, 250)): branch(1.6 - j * .2, 1.6 - (2 - j) * .2, 1.0, a, 1.7, .36, C1(), 2)
            star(.9, .9, 2.4, 2.1, C2(), 20)
        edges(side, module, corner); shoot('frame', 800, 512, 2, key=1.0, fill=.6, fillcol=(.4, .8, 1))
    lit = dict(key=1.1, fill=.5, fillcol=(.4, .8, 1))
    if 'crest' in PARTS:
        reset(); skin = paint('puff', lambda nt: blend(nt, 'MIX', blend(nt, 'MULTIPLY', ramp(nt, [(.18, (1, .90, .70)), (.42, (1, .62, .13)), (.9, (.90, .30, .02))], axis(nt, 1, -3, 9)), ramp(nt, [(.60, (1, 1, 1)), (.66, (.42, .16, .06))], noise(nt, .62, 1))), (1, .93, .78), 0.), .35, .15, 5, coat=.45)
        c, R = Vector((0, 2.9, 0)), 5.2; ball(*c, R * 1.06, R * .97, R, skin); sp = mat('spine', (1, .80, .42), 0, .4)
        for k in range(150):
            z = 1 - 2 * (k + .5) / 150; a = k * 2.39996; q = math.sqrt(1 - z * z); n = Vector((q * math.cos(a), q * math.sin(a), z))
            if z < -.25 or (z > .25 and abs(n.x) < .74 and -.42 < n.y < .56): continue
            spike(c + Vector((n.x * 1.06, n.y * .97, n.z)) * R * .97, n, .28, .95, sp)
        for s in (-1, 1): ball(s * 2.15, 4.2, 3.7, 1.55, 1.6, 1.5, mat('white', (.97, .98, 1), 0, .1, coat=1)); ring(s * 2.15, 4.2, 4.15, 1.5, .16, mat('rimo', (.72, .22, .02), 0, .4)); ball(s * 3.45, 1.9, 3.6, .75, .45, .3, mat('blush', (1, .28, .22), 0, .6))
        ring(0, 1.35, 5.05, .72, .33, mat('lip', (1, .42, .36), 0, .25, coat=.8)); ball(0, 1.35, 4.8, .7, .6, .3, mat('gape', (.10, .01, .02), 0, .8))
        for k in range(5): pipe([((k - 2) * .55, 7.4, 1), ((k - 2) * .85, 8.6 + .35 * (2 - abs(k - 2)), .6)], .26, C2(), taper=lambda t: 1.2 - .7 * t)
        shoot('crest', **CR, **lit)
    for part, s in (('finl', -1), ('finr', 1)):
        if part not in PARTS: continue
        reset(); web = mat('web', (.98, .50, .06), 0, .4, coat=.3); fuse([pipe([(s * 4.4, 2.6, .5), (s * (8.4 - abs(k - 2) * .5), 5.0 - k * 1.25, 1.1)], .6, None) for k in range(5)], .12, 3, m=web)
        for k in range(5): pipe([(s * 4.6, 2.6, 1.0), (s * (8.5 - abs(k - 2) * .5), 5.0 - k * 1.25, 1.7)], .16, mat('ray', (1, .78, .35), 0, .4), taper=lambda t: 1.3 - .8 * t)
        shoot(part, **CR, **lit)
    if 'reef' in PARTS:
        reset()
        for s in (-1, 1):
            for k in range(20): r = rnd.uniform(.9, 1.9); ball(s * rnd.uniform(6.5, 19), rnd.uniform(-3.4, -1.8), rnd.uniform(-1, 1), r * 1.4, r, r, RK() if k % 4 else SA())
            branch(s * 9.6, -2.0, .8, 90 - s * 4, 2.3, .55, C1(), 3); branch(s * 15.6, -2.2, .6, 90 - s * 12, 1.7, .5, C2(), 3); anem(s * 12.6, -1.4, 1.6, 1.6, C3(), mat('tip', (1, .72, .95), 0, .3, emit=.35)); star(s * 17.8, -1.9, 2.0, 1.6, C2(), 12)
        shoot('reef', **CR, **lit)
    if 'weed' in PARTS:
        reset()
        for x, h in [(-18.4, 7), (-17.2, 9.4), (-12.4, 6.4), (-7.4, 5.2), (7.6, 6), (11.6, 5), (13.6, 8), (18.6, 8.8), (17.4, 6.2)]:
            pts = [(x + .7 * math.sin(k * 1.1 + x), -3 + h * k / 6, -1) for k in range(7)]; pipe(pts, .2, GR(), smooth=True, taper=lambda t: 1.2 - .8 * t)
            for k in range(1, 7):
                for q in (-1, 1): ball(pts[k][0] + q * .55, pts[k][1] + .15, -1, .62, .24, .12, GR(), (0, 0, q * 38))
        shoot('weed', **CR, **lit)
    if 'fish' in PARTS:
        reset(); bl = paint('tang', lambda nt: ramp(nt, [(.2, (.95, .85, .2)), (.36, (.02, .16, .85)), (.8, (.05, .42, 1))], axis(nt, 1, -2, 2)), .3, coat=.6); ye = mat('yel', (1, .72, .04), 0, .4, coat=.3); ball(.4, 0, 0, 2.5, 1.5, .8, bl); ball(-.2, .2, .75, 1.2, .42, .2, mat('ink', (.01, .02, .10), 0, .4), (0, 0, -14))
        fuse([pipe([(-1.9, 0, 0), (-3.6, q, 0)], .34, None) for q in (-1.4, -.7, .7, 1.4)], .1, 2, m=ye); ball(.2, 1.45, 0, 1.5, .5, .15, bl, (0, 0, -8)); ball(0, -1.4, 0, 1.0, .4, .15, ye, (0, 0, 14)); ball(1.95, .3, .55, .36, .36, .3, mat('white', (.97, .98, 1), 0, .1, coat=1)); ball(2.08, .32, .8, .19, .2, .12, mat('ink', (.01, .02, .10), 0, .4)); pipe([(.5, -.3, .8), (-.4, -.75, 1.1)], .24, ye); shoot('fish', 90, 50, 3, **lit)
    if 'key' in PARTS: reset(); fuse([box(0, 0, 0, 5.4, 4.0, 1.4, None, .9)], .1, 5, m=SA()); ball(0, 0, .55, 2.45, 1.65, .55, mat('shell', (.95, .82, .66), 0, .3, .12, 3, (1, .95, .85), grime=.15, coat=.5)); shoot('key', 60, 46, 4, key=.95)
    if 'thumb' in PARTS:
        reset(); ball(0, 0, 0, 1.35, 1.35, 1.2, paint('bub', lambda nt: ramp(nt, [(0, (.05, .32, .55)), (.6, (.25, .72, .92)), (1, (.9, 1, 1))], axis(nt, 1, -1.3, 1.3)), .08, coat=1)); ring(0, 0, .5, 1.22, .1, mat('rimb', (.85, .98, 1), 0, .2, emit=.4)); ball(-.42, .48, 1.1, .3, .2, .1, mat('hi', (1, 1, 1), emit=1.5), (0, 0, 35)); shoot('thumb', 30, 30, 5)
    if 'bg' in PARTS:
        reset(); water = glowmat('water', lambda nt: blend(nt, 'ADD', ramp(nt, [(0, (.002, .020, .060)), (.45, (.004, .075, .16)), (1, (.02, .30, .42))], axis(nt, 1, -72, 78)), blend(nt, 'MULTIPLY', ramp(nt, [(.48, (0, 0, 0)), (.72, (.10, .34, .36))], noise(nt, .05, 2, .2, (1, .13, 1))), ramp(nt, [(.25, (0, 0, 0)), (1, (1, 1, 1))], axis(nt, 1, -60, 78))))); plane(water, -60)
        for d, (z, y0, col) in enumerate([(-45, -48, (.006, .075, .13)), (-32, -58, (.004, .045, .085)), (-18, -68, (.003, .024, .05))]):
            far = mat(f'far{d}', col, 0, 1.)
            for k in range(46): r = rnd.uniform(4, 11); ball(rnd.uniform(-135, 135), y0 + rnd.uniform(-10, 3) + 11 * math.cos(k), z, r * 1.5, r, 3, far)
            for k in range(9):
                x = rnd.uniform(-125, 125)
                if d < 2: branch(x, y0 + 5, z + 2, 90 + rnd.uniform(-8, 8), 9 - d, 1.7 - d * .3, far, 3)
                else:
                    h = rnd.uniform(26, 52); pts = [(x + 3 * math.sin(j * .9 + k), y0 + h * j / 7, z + 2) for j in range(8)]; pipe(pts, .8, far, smooth=True, taper=lambda t: 1.2 - .9 * t)
                    for j in range(1, 8):
                        for q in (-1, 1): ball(pts[j][0] + q * 2.2, pts[j][1], z + 2, 2.6, .9, .3, far, (0, 0, q * 36))
        bb = mat('bubble', (.45, .85, .95), 0, .1, emit=.25)
        for k in range(70): x = rnd.choice((-96, -30, 58, 104)) + rnd.gauss(0, 5); y = rnd.uniform(-60, 74); r = rnd.uniform(.35, 1.5); ring(x, y, -8, r, r * .13, bb); ball(x - r * .35, y + r * .4, -7, r * .2, r * .2, .1, mat('hi', (1, 1, 1), emit=1.2))
        for k in range(16): x, y, q = rnd.uniform(-60, 90), rnd.gauss(26, 9), rnd.uniform(1.2, 2.2); f = mat('school', (.02, .15, .22), 0, 1.); ball(x, y, -40, 2.2 * q, .8 * q, .4, f); spike((x - 2.1 * q, y, -40), (-1, 0, 0), .1, 1.4 * q, f, 1.0 * q)
        shoot('bg', 2560, 1440, 1, key=.8, fill=.4, fillcol=(.3, .8, 1))

# ======== Arcade ========
CRIT = ["X..........X", "XX........XX", "XXXXXXXXXXXX", "XX..XXXX..XX", "XX.XXXXXX.XX", "XXXXX..XXXXX", ".XXXXXXXXXX.", "..XX....XX.."], ["............", "XX........XX", "XXXXXXXXXXXX", "XXXXXXXXXXXX", "XX..XXXX..XX", "XXXXX..XXXXX", ".XXX.XX.XXX.", ".XX......XX."]
def arcade():
    BK = lambda: mat('cab', (.012, .010, .020), .1, .25, .04, 2, (.10, .08, .16), grime=.3, coat=.7)
    CH = lambda: mat('trim', (.55, .56, .62), .95, .2, .05, 2, (.9, .9, .95), grime=.25)
    PK, CY, YE = (lambda: mat('pink', (1, .02, .30), 0, .3, emit=1.25)), (lambda: mat('cyan', (.01, .55, 1), 0, .3, emit=1.25)), (lambda: mat('amber', (1, .58, .04), 0, .3, emit=1.6))
    if 'frame' in PARTS:
        reset()
        def side(L, i):
            box(0, 3.1, -.1, L, 6.0, .9, BK(), 0); pipe([(-L / 2, .55, .3), (L / 2, .55, .3)], .55, CH()); pipe([(-L / 2, 5.95, .5), (L / 2, 5.95, .5)], .42, CH())
            pipe([(-L / 2, 1.75, .95), (L / 2, 1.75, .95)], .27, PK()); pipe([(-L / 2, 4.75, .95), (L / 2, 4.75, .95)], .27, CY())
        def module(i):
            for k in range(6): x = (k - 2.5) * P / 6; M0 = M[0]; box(x, 3.25, .42, .5, 1.9, .2, YE() if k % 2 else mat('plum', (.20, .02, .45), 0, .3, coat=.5), .04, (0, 0, -32)); M[0] = M0
            for y in (1.75, 4.75): cyl(0, y, 1.0, .42, .5, CH(), .06, (0, 90, 0))
        def corner():
            box(0, 0, .2, B, B, 1.9, BK(), .6); ring(0, 0, 1.15, 2.6, .22, PK()); cyl(0, 0, 1.3, 2.2, .7, CH(), .2); cyl(0, 0, 1.75, 1.75, .7, mat('btn', (1, .02, .04), 0, .12, coat=1, emit=.2), .3); ball(0, 0, 1.95, 1.5, 1.5, .5, mat('btn', (1, .02, .04), 0, .12, coat=1, emit=.2))
            for sx in (-1, 1):
                for sy in (-1, 1): bolt(sx * 2.6, sy * 2.6, 1.15, .3, CH(), BK())
        edges(side, module, corner); shoot('frame', 800, 512, 2, key=.95, fill=.5, fillcol=(.8, .4, 1))
    lit = dict(key=1.05, fill=.5, fillcol=(.8, .4, 1))
    if 'crest' in PARTS:
        # A lit sign. Its window stays open: the page runs the song's name through it.
        reset(); slab(0, 2.6, 0, 27.0, 8.2, 2.4, 1.0, BK(), .3); slab(0, 2.6, 1.0, 25.9, 7.1, .8, .8, CH(), .2); slab(0, 2.6, 1.3, 24.9, 6.1, .6, .6, BK(), .1); slab(0, 2.6, 2.0, 22.6, 4.0, .3, .3, holdout(), 0)
        n = 26
        for k in range(n):
            for y in (5.15, .05): ball(-11.9 + 23.8 * k / (n - 1), y, 1.75, .27, .27, .25, YE() if (k + (y > 1)) % 2 else mat('warm', (1, .90, .62), 0, .3, emit=2.2))
        for k in range(1, 5):
            for x in (-11.9, 11.9): ball(x, .05 + 5.1 * k / 5, 1.75, .27, .27, .25, YE() if k % 2 else mat('warm', (1, .90, .62), 0, .3, emit=2.2))
        for s in (-1, 1): box(s * 8, -2.3, -.6, 2.2, 2.6, 1.4, CH(), .2); pipe([(s * 13.7, -.9, .4), (s * 13.7, 6.1, .4)], .3, PK())
        pipe([(-12.6, 6.95, .5), (12.6, 6.95, .5)], .3, CY()); shoot('crest', **CR, **lit)
    for part, grid in zip(('crita', 'critb'), CRIT):
        if part not in PARTS: continue
        reset(); u = .43
        for s, m in ((-1, mat('green', (.12, 1, .28), 0, .35, emit=.75)), (1, mat('violet', (.75, .22, 1), 0, .35, emit=.85))):
            for r, row in enumerate(grid):
                for c, v in enumerate(row):
                    if v == 'X': box(s * 17.6 + (c - 5.5) * u, 3.2 - r * u, .5, u * .95, u * .95, 1.1, m, .06)
        shoot(part, **CR, **lit)
    if 'key' in PARTS: reset(); slab(0, 0, 0, 5.8, 4.4, 1.0, 1.3, BK()); slab(0, 0, .4, 5.4, 4.0, .8, 1.15, CH(), .2); slab(0, 0, .9, 4.8, 3.4, .9, 1.0, mat('face', (1, .66, .05), 0, .2, coat=1), .35); shoot('key', 60, 46, 4, key=1.0)
    if 'thumb' in PARTS: reset(); cyl(0, 0, -.4, 1.35, .5, BK(), .1); cyl(0, 0, 0, 1.12, .4, CH(), .1); ball(0, 0, .8, 1.02, 1.02, 1.0, mat('ball', (1, .03, .05), 0, .1, coat=1)); ball(-.34, .4, 1.68, .24, .17, .08, mat('hi', (1, 1, 1), emit=2), (0, 0, 35)); shoot('thumb', 30, 30, 5)
    if 'bg' in PARTS:
        # The carpet every arcade had, under black light.
        reset(); plane(paint('pile', lambda nt: ramp(nt, [(.35, (.004, .003, .014)), (.65, (.022, .012, .055))], noise(nt, 1.3, 8)), 1, 1, 2.2), -1)
        neon = [glowmat(f'n{i}', lambda nt, c=c: blend(nt, 'MULTIPLY', c, ramp(nt, [(.30, (.25, .25, .25)), (.62, (1, 1, 1))], noise(nt, 1.6, 6))), .52) for i, c in enumerate([(1, .03, .42), (.02, .62, 1), (1, .55, .02), (.18, 1, .22), (.52, .10, 1)])]
        for gx in range(-9, 10):
            for gy in range(-5, 6):
                x, y, m, k, a = gx * 15 + rnd.uniform(-4, 4) + (gy % 2) * 7, gy * 15 + rnd.uniform(-4, 4), rnd.choice(neon), rnd.random(), rnd.uniform(0, 360); M[0] = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(rad(a), 4, 'Z')
                if k < .32: pipe([(-7 + 2 * j, 2.2 * (1 if j % 2 else -1), 0) for j in range(8)], .5, m, smooth=rnd.random() < .6)
                elif k < .5: ring(0, 0, 0, 3.6, .42, m); ring(0, 0, 0, 2.2, .3, rnd.choice(neon))
                elif k < .66: pipe([(4 * math.cos(rad(j * 120)), 4 * math.sin(rad(j * 120)), 0) for j in range(3)], .45, m, True)
                elif k < .8: pipe([(q * math.cos(rad(j * 36)), q * math.sin(rad(j * 36)), 0) for j in range(10) for q in [4.2 if j % 2 else 1.8]], .4, m, True)
                else: pipe([(j * .28 * math.cos(j * .55), j * .28 * math.sin(j * .55), 0) for j in range(2, 18)], .45, m, smooth=True)
                for j in range(4): M[0] = Matrix.Translation((x + rnd.uniform(-8, 8), y + rnd.uniform(-8, 8), 0)) @ Matrix.Rotation(rad(rnd.uniform(0, 360)), 4, 'Z'); box(0, 0, 0, rnd.uniform(1, 2.2), .5, .1, rnd.choice(neon), 0)
        M[0] = Matrix(); shoot('bg', 2560, 1440, 1, key=.35, fill=.2)

# ======== Robot helmet ========
def helmet():
    CH = lambda: mat('chrome', (.80, .81, .84), 1, .10, .02, 1, (1, 1, 1), grime=.08)
    ST = lambda: mat('steel', (.30, .31, .34), 1, .30, .06, 3, (.7, .72, .75), grime=.3)
    GO = lambda: mat('gold', (1, .58, .16), 1, .16, .03, 1, (1, .85, .5), grime=.12)
    BK = lambda: mat('gloss', (.008, .008, .010), 0, .06, coat=1)
    RU = lambda: mat('rubber', (.02, .02, .023), 0, .55, .1, 4, (.08, .08, .09), grime=.2)
    def led(i, e=2.4): h = [(1, .06, .03), (1, .35, .02), (1, .8, .05), (.15, 1, .2), (.05, .7, 1), (.45, .15, 1)][i % 6]; return mat(f'led{i % 6}{e}', h, 0, .3, emit=e)
    if 'frame' in PARTS:
        reset()
        def side(L, i): box(0, 3.1, -.1, L, 6.0, .8, RU(), 0); pipe([(-L / 2, 1.05, .4), (L / 2, 1.05, .4)], .95, CH()); box(0, 3.5, .45, L, 2.3, .5, BK(), 0); pipe([(-L / 2, 5.55, .4), (L / 2, 5.55, .4)], .78, CH())
        def module(i):
            for k in range(8): x = (k - 3.5) * P / 8; slab(x, 3.5, .8, .72, 1.35, .3, .25, led(k), .05)
            for s in (-1, 1): box(s * P / 2, 3.3, .7, .34, 5.4, 1.5, GO(), .1)
        def corner():
            box(0, 0, .1, B, B, 1.6, ST(), .7); cyl(0, 0, 1.0, 2.75, .8, CH(), .3); cyl(0, 0, 1.4, 2.1, .6, BK(), .1); ring(0, 0, 1.75, 1.75, .2, GO()); cyl(0, 0, 1.7, 1.1, .6, GO(), .25)
            for a in range(0, 360, 60): cyl(1.42 * math.cos(rad(a)), 1.42 * math.sin(rad(a)), 1.7, .2, .25, led(a // 60), .04)
        edges(side, module, corner); shoot('frame', 800, 512, 2, key=1.0, fill=.45)
    if 'crest' in PARTS:
        reset(); c = mat('shell', (.66, .68, .73), .85, .24, .004, 1, (.72, .74, .79), coat=.6); fuse([ball(0, 3.5, 0, 5.1, 5.1, 5.0, None), ball(0, .6, .3, 4.5, 3.7, 4.4, None), ball(0, -1.4, 1.2, 3.2, 1.9, 3.2, None)], .1, 14, m=c)
        # Visor: black glass with an open window for the lights behind it.
        pipe([(5.2 * math.sin(rad(a)), 3.3, 5.0 * math.cos(rad(a)) + .15) for a in range(-78, 79, 6)], .3, GO()).scale = (1, 1, 1)
        slab(0, 3.35, 4.7, 9.7, 4.0, 1.4, 1.7, BK(), .35); slab(0, 3.35, 5.6, 8.7, 3.0, .3, 1.3, holdout(), 0)
        for y in (5.45, 1.25): pipe([(5.0 * math.sin(rad(a)), y, 5.1 * math.cos(rad(a))) for a in range(-66, 67, 6)], .17, GO(), smooth=True)
        for k in range(5): box((k - 2) * .72, -.9, 4.35, .3, 1.7, .5, RU(), .1)
        box(0, 7.4, 2.9, 1.1, 2.6, 1.4, GO(), .35, (-48, 0, 0))
        for s in (-1, 1):
            cyl(s * 5.2, 2.6, .4, 2.25, 1.7, ST(), .3, (0, 90, 0)); ball(s * 6.0, 2.6, .5, .8, 1.75, 1.75, GO()); ball(s * 6.55, 2.6, .8, .4, .8, .8, BK()); pipe([(s * 5.7, 4.6, .4), (s * 5.0, 7.8, 0), (0, 9.4, -.6)], .5, RU(), smooth=True)
        shoot('crest', **CR, key=1.05, fill=.5)
    if 'body' in PARTS:
        reset()
        for s in (-1, 1):
            for j in range(3): pipe([(s * 3.5, -1.6 - j * .9, -2), (s * 8, .3 - j * 1.1, -.6), (s * 13 - s * j, -.2 - j * 1.1, -.2), (s * (19 - j * 1.6), -3.2 - j * .4, -.6)], .95 - j * .12, CH() if j != 1 else GO(), smooth=True)
            for k in range(7): box(s * (8.2 + k * 1.15), .95 - ((k - 1.6) * .19) ** 2 * 1.6 - .06 * k, .6, .7, .34, .3, led(k), .06, (0, 0, -s * k * 3.2))
        shoot('body', **CR, key=1.05, fill=.5)
    if 'key' in PARTS: reset(); slab(0, 0, 0, 5.8, 4.4, 1.1, 1.2, RU()); slab(0, 0, .45, 5.4, 4.0, .9, 1.1, CH(), .3); slab(0, 0, .95, 4.5, 3.1, .4, .8, mat('pad', (.86, .87, .89), .9, .34, .03, 5), .15); shoot('key', 60, 46, 4, key=1.0)
    if 'thumb' in PARTS: reset(); cyl(0, 0, 0, 1.38, 1, CH(), .3); cyl(0, 0, .5, 1.05, .5, BK(), .1); cyl(0, 0, .7, .78, .6, GO(), .25); shoot('thumb', 30, 30, 5)
    if 'bg' in PARTS:
        reset(); s, h = 22, 22 * math.sqrt(3) / 2; tint = lambda x: led(int((x + 140) / 280 * 6) % 6, 1.1)
        plane(mat('void', (.003, .003, .004), 0, .6), -6)
        for r in range(-5, 5):
            for k in range(-15, 16):
                up = (k + r) % 2 == 0; cx, cy = k * s / 2, (r + .5) * h; a = 0 if up else 180; cyc = cy + (-h / 6 if up else h / 6); t = rnd.random()
                bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=3, radius1=s * .53, radius2=s * .49, depth=2.4); bm.transform(Matrix.Translation((cx, cyc, rnd.uniform(-2.4, .2))) @ Matrix.Rotation(rad(rnd.uniform(-7, 7)), 4, 'X') @ Matrix.Rotation(rad(rnd.uniform(-7, 7)), 4, 'Y') @ Matrix.Rotation(rad(a), 4, 'Z')); add(bm, mat('panel', (.035, .036, .042), .9, .24, .04, .6, (.35, .36, .4), grime=.3) if t < .82 else mat('panelc', (.55, .56, .6), 1, .2), .25, smooth=False)
                if t < .16: ring(cx, cyc, 1.6, 2.6, .35, tint(cx)); cyl(cx, cyc, 1.4, 1.5, .5, BK(), .1)
        for r in range(-5, 6):
            pipe([(-150, r * h, -2.6), (150, r * h, -2.6)], .28, led(r + 6, 1.0))
        shoot('bg', 2560, 1440, 1, key=.5, fill=.25)

# ======== Haunted TV ========
def haunted():
    WD = lambda v=0: wood(f'rot{v}', (.020, .013, .009), (.115, .075, .048), v, .5, .75, 0)
    DK = lambda: mat('soot', (.012, .011, .012), 0, .7, .4, 3, (.05, .05, .05), grime=.4)
    RS = lambda: mat('rust', (.20, .075, .025), .6, .7, .7, 3, (.42, .22, .10), grime=.6)
    WE = lambda: mat('web', (.62, .66, .66), 0, .6)
    def web(x, y, z, a0, a1, R, n=6):
        A = [a0 + (a1 - a0) * i / (n - 1) for i in range(n)]
        for a in A: pipe([(x, y, z), (x + R * math.cos(rad(a)), y + R * math.sin(rad(a)), z + .1)], .035, WE())
        for q in (.25, .42, .6, .78, .94):
            for a, b in zip(A, A[1:]): m = (a + b) / 2; pipe([(x + R * q * math.cos(rad(a)), y + R * q * math.sin(rad(a)), z + .1), (x + R * q * .86 * math.cos(rad(m)), y + R * q * .86 * math.sin(rad(m)), z + .1), (x + R * q * math.cos(rad(b)), y + R * q * math.sin(rad(b)), z + .1)], .028, WE(), smooth=True)
    if 'frame' in PARTS:
        reset()
        def side(L, i):
            v = 1 if i > 1 else 0; box(0, 3.1, -.3, L, 6.0, .8, DK(), 0); y = 0
            for h, z in ((1.9, .6), (1.6, .35), (1.45, .5)): box(0, .25 + y + h / 2, z * .7, L, h - .12, 1.2, WD(v), .0); y += h + .06
            box(0, 5.95, .7, L, .7, 1.7, WD(v), 0)
        def module(i):
            v = 1 if i > 1 else 0; x = rnd.uniform(-3, 3)
            for y in (1.2, 2.95, 4.5): bolt(x + rnd.uniform(-.2, .2), y, 1.05, .22, RS(), DK())
            for j in range(3): a = rnd.uniform(-4, 4); y = rnd.uniform(.6, 5); pipe([(a, y, 1.02), (a + rnd.uniform(.8, 2.4), y + rnd.uniform(-.2, .2), 1.05)], .06, DK())
            if rnd.random() < .4: box(rnd.uniform(-2, 2), 2.9, 1.15, 1.3, 5.2, .5, WD(1 - v), .1, (0, 0, rnd.uniform(-9, 9)))
        def corner(): box(0, 0, .3, B, B, 1.8, WD(), .3); box(0, 0, 1.3, 4.6, 4.6, .5, RS(), .25); [bolt(sx * 1.7, sy * 1.7, 1.65, .36, DK(), RS()) for sx in (-1, 1) for sy in (-1, 1)]; web(-2.9, -2.9, 1.9, 2, 88, 5.6)
        edges(side, module, corner); shoot('frame', 800, 512, 2, key=.95, keycol=(.85, .95, 1), fill=.4, fillcol=(.45, .6, .75))
    lit = dict(key=1.05, keycol=(.9, .97, 1), fill=.45, fillcol=(.45, .6, .8))
    if 'crest' in PARTS:
        # An old set. The screen is open; the page draws what is on.
        reset(); W2 = wood('case', (.055, .020, .009), (.26, .105, .042), 0, .45, .4, .3); slab(0, 2.2, 0, 17.6, 10.0, 4, 1.1, W2, .4); slab(0, 2.2, 1.9, 16.4, 8.8, .5, .7, DK(), .15); M0 = M[0]
        slab(-1.9, 2.2, 2.2, 11.2, 8.0, 1.0, 1.9, mat('mask', (.30, .28, .23), 0, .4, .1, 3, (.5, .47, .4), grime=.4), .4); slab(-1.9, 2.2, 2.9, 9.8, 6.7, .4, 1.7, DK(), .1); slab(-1.9, 2.2, 3.4, 9.3, 6.2, .3, 1.6, holdout(), 0)
        for y in (4.7, 2.2): cyl(5.9, y, 2.6, 1.15, .9, mat('knob', (.45, .42, .36), .5, .35, .1, 3, (.8, .76, .66), grime=.4), .2); box(5.9, y, 3.2, .3, 1.9, .5, DK(), .08, (0, 0, 28 if y > 3 else -50)); ring(5.9, y, 2.4, 1.45, .1, RS())
        for k in range(5): box(5.9, .1 - k * .45, 2.3, 2.7, .2, .3, mat('grill', (.32, .25, .14), .4, .5), .04)
        for s in (-1, 1): box(s * 6.6, -3.5, -.4, 1.0, 1.8, 1.4, W2, .2, (0, 0, s * 9))
        cyl(0, 7.35, 0, 1.5, 1.0, DK(), .2, (90, 0, 0)); web(8.7, 7.1, 2.2, 180, 268, 4.2, 5); shoot('crest', **CR, **lit)
    if 'ears' in PARTS:
        reset(); st = mat('rod', (.5, .5, .5), 1, .3, .1, 4, (.8, .8, .8), grime=.5); pipe([(-.5, 7.4, 0), (-8.6, 9.0, 0)], .13, st); ball(-8.6, 9.0, 0, .3, .3, .3, st); pipe([(.5, 7.4, 0), (4.6, 8.4, 0), (9.6, 8.1, 0)], .13, st); ball(9.6, 8.1, 0, .3, .3, .3, st); ball(-4.3, 8.15, .1, .75, .5, .5, mat('foil', (.6, .6, .62), 1, .3, 1.0, 5), (0, 0, 12)); shoot('ears', **CR, **lit)
    if 'key' in PARTS: reset(); box(0, 0, 0, 5.8, 4.4, 1.2, DK(), .35); box(0, 0, .5, 5.3, 3.9, 1.0, WD(), .35); box(0, 0, .95, 4.6, 3.2, .4, mat('bone', (.36, .33, .25), 0, .55, .35, 3, (.55, .52, .42), grime=.45), .3); shoot('key', 60, 46, 4, key=1.0)
    if 'thumb' in PARTS:
        # A bloodshot eye.
        reset(); ball(0, 0, 0, 1.35, 1.35, 1.2, mat('sclera', (.88, .84, .74), 0, .12, .1, 3, coat=1)); cyl(0, 0, 1.05, .74, .3, mat('iris', (.16, .42, .30), 0, .2, .5, 5, coat=1), .1); cyl(0, 0, 1.2, .36, .2, mat('pupil', (.002, .002, .002), 0, .1, coat=1), .05); ball(-.25, .3, 1.35, .16, .13, .06, mat('hi', (1, 1, 1), emit=2))
        for k in range(9): a = rad(k * 40 + 11); pipe([(1.3 * math.cos(a), 1.3 * math.sin(a), .35), (1.08 * math.cos(a + .16), 1.08 * math.sin(a + .16), .75), (.86 * math.cos(a), .86 * math.sin(a), 1.02)], .04, mat('vein', (.62, .02, .02), 0, .4), smooth=True)
        shoot('thumb', 30, 30, 5)
    if 'bg' in PARTS:
        reset(); pap = paint('paper', lambda nt: blend(nt, 'MULTIPLY', blend(nt, 'MIX', (.095, .125, .095), (.070, .095, .075), ramp(nt, [(.49, (0, 0, 0)), (.51, (1, 1, 1))], (lambda s: (nt.links.new(axis(nt, 0, -140, 140), s.inputs[0]), s.inputs.__getitem__(1).__setattr__('default_value', 40.), s.outputs[0])[2])((lambda n: (setattr(n, 'operation', 'PINGPONG'), n)[1])(nt.nodes.new('ShaderNodeMath'))))), ramp(nt, [(.28, (.12, .10, .07)), (.5, (.62, .58, .48)), (.7, (1, 1, 1))], noise(nt, .022, 8, .8))), .9, .25, 1.2); plane(pap, -4)
        dam = mat('damask', (.125, .155, .105), .1, .6, .4, 2, (.2, .24, .17), grime=.65)
        for gx in range(-9, 10):
            for gy in range(-4, 6):
                x, y = gx * 15.5, gy * 19 + (gx % 2) * 9.5 + 2
                if rnd.random() < .08: continue
                M[0] = Matrix.Translation((x, y, -3.9)); ball(0, 0, 0, 1.0, 3.2, .25, dam); ball(0, 4.6, 0, .7, 1.3, .25, dam); ball(0, -4.2, 0, .8, .8, .25, dam)
                for s in (-1, 1): ball(s * 2.2, 1.2, 0, .7, 2.6, .22, dam, (0, 0, s * -34)); ball(s * 2.4, -2.0, 0, .6, 2.0, .22, dam, (0, 0, s * 40)); pipe([(0, -5, 0), (s * 3, -5.6, 0), (s * 4.4, -3.4, 0), (s * 3.4, -2.4, 0)], .3, dam, smooth=True)
        M[0] = Matrix(); wa = wood('wains', (.012, .008, .006), (.060, .038, .026), 1, .16, .7, 0)
        for k in range(-13, 14): box(k * 11, -62, -2.5, 10.6, 26, 2, wa, .4)
        box(0, -48, -1.6, 290, 3, 3.4, wa, .4); box(0, -45.4, -1.2, 290, 1.2, 4.2, wa, .3)
        def portrait(x, y, w, h, a, kind):
            M[0] = Matrix.Translation((x, y, -2)) @ Matrix.Rotation(rad(a), 4, 'Z'); f = mat('gilt', (.20, .13, .045), .8, .5, .5, 2, (.42, .30, .12), grime=.6)
            for sx, sy, bw, bh in ((0, 1, w + 3, 3), (0, -1, w + 3, 3), (1, 0, 3, h), (-1, 0, 3, h)): box(sx * w / 2, sy * h / 2, 0, bw, bh, 2.6, f, .8)
            box(0, 0, -.8, w, h, .6, mat('canvas', (.022, .020, .018), 0, .5, .3, 2, coat=.2), 0); g = mat('sitter', (.052, .050, .046), 0, .8); ball(0, -h * .42, -.4, w * .36, h * .3, .3, g); ball(0, h * .08, -.3, w * .17, h * .19, .35, g)
            for s in (-1, 1): ball(s * w * .065, h * .11, .1, w * .022, w * .026, .1, mat('stare', (.72, .85, .66), emit=.55))
            M[0] = Matrix()
        portrait(-84, 22, 26, 34, 4, 0); portrait(92, 10, 32, 40, -7, 1); portrait(-34, -14, 17, 22, -11, 0)
        l = bpy.data.lights.new('tv', 'POINT'); l.energy = 90000; l.color = (.55, .85, 1); l.shadow_soft_size = 6; o = bpy.data.objects.new('tv', l); o.location = (8, 34, 34); bpy.context.scene.collection.objects.link(o); shoot('bg', 2560, 1440, 1, key=.10, fill=.03, fillcol=(.4, .6, .9), world=.12)

# ======== Lava lamp ========
def lava():
    WA = lambda v=0: wood(f'walnut{v}', (.075, .026, .009), (.30, .125, .045), v, .42, .32, .5)
    BR = lambda: mat('brass', (.95, .58, .20), 1, .2, .04, 2, (1, .86, .5), grime=.2)
    flat = lambda n, c: mat(n, c, 0, .28, coat=.6)
    OR2, MU, CRM, RD = (lambda: flat('orange', (.95, .22, .02))), (lambda: flat('mustard', (.95, .50, .03))), (lambda: flat('cream', (.95, .80, .55))), (lambda: flat('tomato', (.70, .055, .02)))
    if 'frame' in PARTS:
        reset()
        def side(L, i):
            v = 1 if i > 1 else 0; box(0, 3.1, 0, L, 6.0, 1.2, WA(v), 0); pipe([(-L / 2, .6, .55), (L / 2, .6, .55)], .62, WA(v)); pipe([(-L / 2, 5.95, .6), (L / 2, 5.95, .6)], .42, BR())
            for k, m in enumerate((RD(), OR2(), MU(), CRM())): box(0, 1.95 + k * .78, .62, L, .74, .22, m, 0)
        def module(i): cyl(0, 3.1, .72, 1.75, .3, WA(), .1); cyl(0, 3.1, .85, 1.45, .3, OR2(), .1); cyl(0, 3.1, .98, .98, .3, CRM(), .1); cyl(0, 3.1, 1.1, .5, .3, RD(), .1)
        def corner():
            for k in range(13): a = 180 + k * 7.5; box(3.2 + 3.3 * math.cos(rad(a)), 3.2 + 3.3 * math.sin(rad(a)), 0, 6.0, .95, 1.2, WA(), 0, (0, 0, a))
            ring(3.2, 3.2, .55, 5.8, .62, WA(), arc=90, start=180); ring(3.2, 3.2, .6, .45, .42, BR(), arc=90, start=180)
            for k, m in enumerate((RD(), OR2(), MU(), CRM())):
                for j in range(12): a = 180 + (j + .5) * 7.5; R = 4.45 - k * .78; box(3.2 + R * math.cos(rad(a)), 3.2 + R * math.sin(rad(a)), .62, .74, R * .134, .22, m, 0, (0, 0, a))
            cyl(-.1, -.1, 1.0, 1.25, .8, BR(), .3); ball(-.1, -.1, 1.45, .8, .8, .4, BR())
        edges(side, module, corner); shoot('frame', 800, 512, 2, key=1.05, fill=.55, fillcol=(1, .75, .5))
    if 'crest' in PARTS:
        # Three lamps with their glass left open; the page draws the wax.
        reset(); lit = dict(key=1.05, fill=.55, fillcol=(1, .75, .5))
        for x, y, s in ((0, -2.9, 1.0), (-9.4, -2.9, .74), (9.4, -2.9, .74)):
            q = lambda pr: [(r * s, h * s) for r, h in pr]; b = BR() if x == 0 else mat('alu', (.75, .75, .77), 1, .2, .04, 2, (1, 1, 1), grime=.15)
            lathe(x, y, 0, q([(2.2, -.4), (2.3, -.1), (1.35, 1.7), (1.3, 1.9), (2.05, 3.4), (2.15, 3.6)]), b); lathe(x, y, 0, q([(2.1, 3.6), (2.12, 4.2), (1.98, 5.4), (1.7, 7.4), (1.32, 9.6), (1.24, 10.2)]), holdout()); lathe(x, y, 0, q([(1.36, 10.15), (1.36, 10.4), (.86, 11.7), (.7, 11.85), (.1, 11.95)]), b); ring(x, y + 3.62 * s, 0, 2.14 * s, .12 * s, b, (90, 0, 0)); ring(x, y + 10.2 * s, 0, 1.33 * s, .1 * s, b, (90, 0, 0))
        slab(0, -3.9, -.5, 27, 1.7, 5, .6, WA(), .3); pipe([(-13.1, -3.2, 2.1), (13.1, -3.2, 2.1)], .16, BR()); shoot('crest', **CR, **lit)
    if 'key' in PARTS: reset(); slab(0, 0, 0, 5.8, 4.4, 1.1, 1.5, WA(), .2); slab(0, 0, .5, 5.2, 3.8, .9, 1.3, OR2(), .3); slab(0, 0, .95, 4.6, 3.2, .7, 1.15, CRM(), .3); shoot('key', 60, 46, 4, key=.95)
    if 'thumb' in PARTS: reset(); cyl(0, 0, 0, 1.38, 1, BR(), .25); cyl(0, 0, .5, 1.1, .6, OR2(), .25); ball(0, 0, .75, .62, .62, .35, CRM()); shoot('thumb', 30, 30, 5)
    if 'bg' in PARTS:
        reset()
        for k in range(-11, 12): box(k * 13 + rnd.uniform(-.2, .2), 0, -4, 12.7, 170, 2, [wood(f'wall{j}', tuple(c * (.7 + .16 * j) for c in (.050, .017, .006)), tuple(c * (.7 + .16 * j) for c in (.20, .080, .028)), 1, .13, .4, .25) for j in range(4)][rnd.randrange(4)], .35)
        # A painted sunburst, the way every rec room had one.
        def band(cx, cy, r0, r1, a0, a1, m, z):
            n = max(6, int((a1 - a0) / 3)); bm = bmesh.new(); A = [rad(a0 + (a1 - a0) * i / n) for i in range(n + 1)]; p = [bm.verts.new((cx + r0 * math.cos(a), cy + r0 * math.sin(a), z)) for a in A]; q = [bm.verts.new((cx + r1 * math.cos(a), cy + r1 * math.sin(a), z)) for a in A]
            for i in range(n): bm.faces.new((p[i], q[i], q[i + 1], p[i + 1]))
            add(bm, m, smooth=False)
        def strip(x0, y0, x1, y1, m): bm = bmesh.new(); bm.faces.new([bm.verts.new((x, y, -2.8)) for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1))]); add(bm, m, smooth=False)
        dull = [paint(f'p{i}', lambda nt, c=c: blend(nt, 'MULTIPLY', c, ramp(nt, [(.3, (.62, .58, .55)), (.6, (1, 1, 1))], noise(nt, .13, 6, 1, (9, .6, 9)))), .5, .1, 2) for i, c in enumerate([(.27, .020, .010), (.50, .085, .010), (.54, .22, .015), (.52, .38, .20)])]
        for k, m in enumerate(dull): r = 30 + k * 11; band(66, -20, r, r + 10.2, 90, 270, m, -2.8); strip(66, -20 + r, 186, -20 + r + 10.2, m); strip(66, -20 - r - 10.2, 186, -20 - r, m)
        for k, m in enumerate(dull): r = 16 + k * 8; band(-140, 74, r, r + 7.3, -92, 2, m, -2.8)
        cyl(74, -20, -2.4, 18, 1.2, dull[3], .3); cyl(74, -20, -1.9, 13, 1.2, dull[1], .3); cyl(74, -20, -1.4, 7, 1.2, dull[2], .3); shoot('bg', 2560, 1440, 1, key=.62, fill=.4, fillcol=(1, .7, .45))

MORE = {'startup': startup, 'aquarium': aquarium, 'arcade': arcade, 'helmet': helmet, 'haunted': haunted, 'lava': lava}
