"""Renders the stage band for the game. Run through art/render.ps1 -Scenes band.
blender -b --factory-startup -P band.py -- <who> <outdir> <all|look|heads>
Every musician is modelled whole in a resting pose, y up and z towards the audience, then photographed one body part at a time.
The other parts stay in the scene unseen, so contact shadows are real. A second pass holds only the brightness of the light from behind, which the game tints with the stage lights."""
import json, os, re, numpy as np
ONLY = os.environ.get('BAND_ONLY')  # a pattern of part names to render again; the others are reused
HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(HERE + '/make_skins.py', encoding='utf8').read().split('# ======== Hive machine')[0])  # materials and shapes
V = Vector
def rad(a): return math.radians(a)

# ---- Parts: whatever is built inside `with part(...)` is one picture ----
PART = {}
class part:
    def __init__(s, name, a, b=None, cast=True, lit=False): s.name, s.a, s.b, s.cast, s.lit = name, a, b, cast, lit  # cast: throws shadow on the others; lit: takes none, because it lies on top and moves
    def __enter__(s): s.old = set(bpy.data.objects); return s
    def __exit__(s, *e): s.objs = [o for o in bpy.data.objects if o not in s.old]; PART[s.name] = s

# ---- Shapes ----
def spline(pts, n):
    """n + 1 points on a smooth curve through tuples of any length."""
    P = [np.array(p, float) for p in pts]; out = []
    for i in range(n + 1):
        f = i / n * (len(P) - 1); k = min(int(f), len(P) - 2); t = f - k; b, c = P[k], P[k + 1]; a = P[k - 1] if k else 2 * b - c; d = P[k + 2] if k + 2 < len(P) else 2 * c - b
        out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out
def loft(path, m, n=24, k=20, wide=1., deep=1., folds=0., ridges=0, ridge=.0, cap=True, seed=0, twist=0.):
    """A tube through (x, y, z, radius) points with round ends. `folds` creases it like cloth, `ridges` combs it like hair."""
    P = spline(path, n); bm = bmesh.new(); uv = bm.loops.layers.uv.new('uv'); rings = []; pts = [V(p[:3]) for p in P]; R = [max(.01, p[3]) for p in P]; r2 = random.Random(seed); ph = [r2.random() * 6.28 for _ in range(4)]
    tang = [(pts[min(i + 1, n)] - pts[max(i - 1, 0)]).normalized() for i in range(n + 1)]
    rows = [(pts[i], R[i], tang[i], i / n) for i in range(n + 1)]
    if cap:
        rows = [(pts[0] - tang[0] * R[0] * math.sin(a) * .9, R[0] * math.cos(a), tang[0], 0) for a in (1.5, 1.2, .8, .4)] + rows + [(pts[-1] + tang[-1] * R[-1] * math.sin(a) * .9, R[-1] * math.cos(a), tang[-1], 1) for a in (.4, .8, 1.2, 1.5)]
    side = None
    for p, r, t, v in rows:
        s = t.cross(V((0, 0, 1))) if abs(t.z) < .85 else (side or t.cross(V((0, 1, 0))))
        if side and ridges: s = side
        s = (s - t * s.dot(t)).normalized(); f = s.cross(t).normalized()
        if side and s.dot(side) < 0 and not ridges: s = -s; f = -f
        side = s; ring_ = []
        for j in range(k):
            a = 2 * math.pi * j / k; q = r
            if folds: q *= 1 + folds * (math.sin(v * 26 + 2.2 * math.sin(a + ph[0]) + ph[1]) * .6 + math.sin(v * 47 + 3 * math.sin(a * 2 + ph[2])) * .4)
            if ridge: q *= 1 + ridge * math.cos(a * ridges + v * twist)
            ring_.append(bm.verts.new(M[0] @ (p + s * (math.cos(a) * q * wide) + f * (math.sin(a) * q * deep))))
        rings.append((ring_, v))
    for (A, va), (B_, vb) in zip(rings, rings[1:]):
        for j in range(k):
            fc = bm.faces.new((A[j], A[(j + 1) % k], B_[(j + 1) % k], B_[j]))
            for l, w in zip(fc.loops, ((j, va), (j + 1, va), (j + 1, vb), (j, vb))): l[uv].uv = (w[0] / k, w[1])
    bm.faces.new(rings[0][0][::-1]); bm.faces.new(rings[-1][0]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.calc_volume(signed=True) < 0 and bmesh.ops.reverse_faces(bm, faces=bm.faces); return add(bm, m)
def shell(rows, m, thick=.2, n=30, k=44, folds=0., seed=1):
    """Open cloth round a body: rows of (y, half width, half depth, centre z, opening right, opening left), angles from the front."""
    bm = bmesh.new(); r2 = random.Random(seed); ph = r2.random() * 6; last = None
    for i, (y, rx, rz, cz, o1, o2) in enumerate(spline(rows, n)):
        row = []
        for j in range(k + 1):
            a = rad(o1 + (360 - o1 - o2) * j / k); q = 1 + folds * (math.sin(a * 5 + y * .8 + ph) * .6 + math.sin(y * 2.3 + math.sin(a * 2) * 2) * .5)
            row.append(bm.verts.new(M[0] @ V((rx * math.sin(a) * q, y, cz + rz * math.cos(a) * q))))
        if last:
            for j in range(k): bm.faces.new((last[j], last[j + 1], row[j + 1], row[j]))
        last = row
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = add(bm, m); s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = thick; s.offset = 1; return o
def slabby(pts, z, d, m, bevel=.18, seg=3):
    """A flat shape cut from a board, with soft edges."""
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, y, z)) for x, y in pts]); r = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, d), verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.transform(M[0]); return add(bm, m, bevel, seg)
def lids(x, y, z, r, frm, to, m, wide=82):
    """Part of a ball round the x axis, from one height to another: an eyelid."""
    bm = bmesh.new(); g = [[bm.verts.new(M[0] @ V((x + r * math.sin(rad(b)), y + r * math.cos(rad(b)) * math.sin(rad(frm + (to - frm) * i / 12)), z + r * .8 * math.cos(rad(b)) * math.cos(rad(frm + (to - frm) * i / 12))))) for b in range(-wide, wide + 1, 8)] for i in range(13)]
    for A, B_ in zip(g, g[1:]):
        for j in range(len(A) - 1): bm.faces.new((A[j], A[j + 1], B_[j + 1], B_[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); o = add(bm, m); s = o.modifiers.new('s', 'SOLIDIFY'); s.thickness = .07; s.offset = 0; return o

# ---- Materials ----
def skinmat(name, col, sss=.12):
    m = mat(name, col, 0, .48, .04, 3); b = m.node_tree.nodes['Principled BSDF']; b.inputs['Subsurface Weight'].default_value = sss; b.inputs['Subsurface Radius'].default_value = (.6, .25, .15); return m
def cloth(name, col, rough=.85, bump=.12, scale=5): m = mat(name, col, 0, rough, bump, scale); m.node_tree.nodes['Principled BSDF'].inputs['Sheen Weight'].default_value = .25; return m
def leather(name, col): return mat(name, col, .0, .36, .16, 3.4, coat=.25)
def metalish(name, col, rough=.24): return mat(name, col, .95, rough)
def stripes(name, a, b, count, share=.5, along=False, rough=.6):
    m = mat(name, a, 0, rough); nt = m.node_tree; L = nt.links.new; uv = nt.nodes.new('ShaderNodeUVMap'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L(uv.outputs[0], sep.inputs[0])
    mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = count; L(sep.outputs[1 if along else 0], mul.inputs[0]); fr = nt.nodes.new('ShaderNodeMath'); fr.operation = 'FRACT'; L(mul.outputs[0], fr.inputs[0])
    gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = share; L(fr.outputs[0], gt.inputs[0]); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = (*a, 1); mx.inputs[7].default_value = (*b, 1); L(gt.outputs[0], mx.inputs[0]); L(mx.outputs[2], nt.nodes['Principled BSDF'].inputs['Base Color']); return m
def hairmat(name, a, b, rough=.42):
    """Colour runs from root to tip, with darker valleys between the strands."""
    m = mat(name, a, 0, rough); nt = m.node_tree; L = nt.links.new; uv = nt.nodes.new('ShaderNodeUVMap'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L(uv.outputs[0], sep.inputs[0]); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = (*a, 1); mx.inputs[7].default_value = (*b, 1); L(sep.outputs[1], mx.inputs[0])
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.inputs['Distance'].default_value = .5; ao.samples = 6; dk = nt.nodes.new('ShaderNodeMix'); dk.data_type = 'RGBA'; dk.blend_type = 'MULTIPLY'; dk.inputs[0].default_value = .8; L(mx.outputs[2], dk.inputs[6]); L(ao.outputs[0], dk.inputs[7]); L(dk.outputs[2], nt.nodes['Principled BSDF'].inputs['Base Color'])
    nt.nodes['Principled BSDF'].inputs['Anisotropic'].default_value = .5; return m

# ---- Heads ----
EZ = .24  # how deep the eyes sit
def face(skin, eye, brow, liner, width=1., jaw=1., nose=1., lid=22, browtilt=0., browfat=1., chin=1., cheek=1.):
    """A face with its middle at the origin. Returns the pieces that expressions swap: {name: objects}."""
    f = [ball(0, .75, -.25, 2.62 * width, 2.75, 2.75, None), ball(0, -1.35, .35, 2.02 * jaw * width, 1.85, 2.0, None), ball(0, -2.7, 1.25, .95 * jaw, .62 * chin, .75, None)]
    for s in (-1, 1): f += [ball(s * 1.45 * width, -.85, 1.15, .8 * cheek, .66 * cheek, .72 * cheek, None), ball(s * 1.12, .98, 2.0, 1.0, .36, .55, None, (0, 0, s * 6)), ball(s * 2.62 * width, -.1, -.25, .34, .72, .5, None, (0, 0, s * -8))]
    fuse(f, .11, 6, m=skin)
    fuse([loft([(0, .75, 2.25, .24), (0, .1, 2.62, .26), (0, -.42, 2.95 + .1 * nose, .36 * nose)], None, 10, 14), ball(-.34 * nose, -.52, 2.62, .27 * nose, .24, .3, None), ball(.34 * nose, -.52, 2.62, .27 * nose, .24, .3, None)], .06, 6, m=skin)
    white, dark = mat('eyewhite', (.86, .84, .8), 0, .18, coat=.6), mat('pupil', (.004, .004, .006), 0, .15, coat=.8)
    for s in (-1, 1):
        x = s * 1.12; ball(x, .12, 1.98 - EZ, .8, .74, .66, white)
        loft([(x - s * .75, 1.02 - browtilt * .5, 2.42, .12 * browfat), (x, 1.24, 2.62, .24 * browfat), (x + s * .85, 1.08 + browtilt, 2.2, .07 * browfat)], brow, 12, 12, 1, .7)
        lids(x, .12, 1.95 - EZ, .84, -100, -46, skin)
    def look(dx, dy, up, liner_=True):
        for s in (-1, 1):
            x = s * 1.12; ix, iy = x - s * .06 + dx, .12 + dy; ball(ix, iy, 2.52 - EZ, .4, .4, .14, eye); ball(ix, iy, 2.61 - EZ, .2, .21, .08, dark); ball(ix + .13, iy + .16, 2.68 - EZ, .075, .075, .05, mat('glint', (1, 1, 1), 0, .2, emit=1.4))
            lids(x, .12, 1.98 - EZ, .88, up, 125, skin); rim(x, up, s)
    def rim(x, up, s, r=.075): loft([(x + .93 * math.sin(rad(b)), .12 + .93 * math.cos(rad(b)) * math.sin(rad(up)) - abs(math.sin(rad(b))) ** 3 * .05, 1.98 - EZ + .93 * .8 * math.cos(rad(b)) * math.cos(rad(up)), r * (1.5 if b * s > 30 else 1)) for b in range(-78, 79, 26)], liner, 14, 8)
    ex = {}
    def group(name, build): old = set(bpy.data.objects); build(); ex[name] = [o for o in bpy.data.objects if o not in old]
    group('eyes', lambda: look(0, 0, lid)); group('wide', lambda: look(-.1, -.12, 52))
    def shut():
        for s in (-1, 1): lids(s * 1.12, .12, 1.98 - EZ, .88, -22, 125, skin); rim(s * 1.12, -24, s, .1)
    group('shut', shut); return ex
def mouths(ex, lip, shapes):
    """Mouths by name: (half width, half height, y, tilt). A height of 0 is a closed mouth."""
    hole, teeth, tongue = mat('hole', (.03, .004, .008), 0, .6), mat('teeth', (.85, .82, .74), 0, .25, coat=.5), mat('tongue', (.55, .08, .09), 0, .4)
    for name, (w, h, y, tilt) in shapes.items():
        old = set(bpy.data.objects); at = lambda u, v: (u * w, y + v + tilt * u, 2.32 - .42 * (u * w) ** 2 * .5 - .12 * v)
        if not h: loft([(*at(u, .16 * u * u if tilt >= 0 else 0), .12 * (1.15 - abs(u) * .7)) for u in (-1, -.5, 0, .5, 1)], lip, 14, 10); loft([(*at(u * .55, -.17), .13 * (1.1 - abs(u) * .7)) for u in (-1, 0, 1)], lip, 10, 10)
        else:
            ball(0, y, 2.12, w * .96, h, .32, hole, (8, 0, tilt * 30)); loft([(*at(math.cos(a), math.sin(a) * h), .125) for a in np.linspace(0, 6.283, 17)], lip, 32, 10)
            loft([(*[c + d for c, d in zip(at(u * .72, h * .62), (0, 0, .0))], .16) for u in (-1, 0, 1)], teeth, 10, 10, 1.1, .6)
            if h > .45: ball(0, y - h * .5, 2.28, w * .55, h * .36, .16, tongue)
        ex[name] = [o for o in bpy.data.objects if o not in old]
class Head:
    """Photographed at several angles, because a head that only slides and tilts does not look like it is nodding. Hair grows again for every angle so it always hangs down."""
    def __init__(s, at, neck, build, grow, size=1.12): s.at, s.neck, s.grow, s.size = V(at), V(neck), grow, size; old = set(bpy.data.objects); s.ex = build(); s.objs = [o for o in bpy.data.objects if o not in old]; s.hair = []
    def pose(s, pitch, yaw, roll, show, fling=0.):
        for o in s.hair: bpy.data.objects.remove(o)
        H_ = Matrix.Translation(s.neck) @ Matrix.Rotation(rad(roll), 4, 'Z') @ Matrix.Rotation(rad(pitch), 4, 'X') @ Matrix.Rotation(rad(yaw), 4, 'Y') @ Matrix.Translation(s.at - s.neck) @ Matrix.Scale(s.size, 4)
        for o in s.objs: o.matrix_world = H_
        for k, v in s.ex.items():
            for o in v: o.hide_render = k not in show; o.hide_viewport = o.hide_render
        old = set(bpy.data.objects); s.grow(H_, fling); s.hair = [o for o in bpy.data.objects if o not in old]; return s.objs + s.hair
def lock(H_, root, d, length, r, m, stiff=.75, pull=.34, seed=0, n=9, out=1.02, tip=.05, wide=1.3, deep=.75, fling=0., curl=0.):
    """One lock of hair: leaves the head at `root` towards `d`, bends with gravity and slides over the skull instead of through it."""
    r2 = random.Random(seed); C = H_ @ V((0, .55, -.2)); p = H_ @ V(root); v = (H_.to_3x3() @ V(d)).normalized(); g = V((0, -1 + fling, .0)); path = [(*p, r * .7)]; Hi = H_.inverted()
    for i in range(n):
        v = (v * stiff + g * pull + V((r2.uniform(-1, 1), r2.uniform(-1, 1), r2.uniform(-1, 1))) * .09 + V((math.sin(i * 1.5 + seed), 0, math.cos(i * 1.5 + seed))) * curl).normalized(); p = p + v * (length / n)
        q = Hi @ p - V((0, .55, -.2)); e = math.sqrt((q.x / 2.85) ** 2 + (q.y / 3.0) ** 2 + (q.z / 3.0) ** 2)
        if e < out: p = H_ @ (q * (out / max(e, .01)) + V((0, .55, -.2)))
        t = (i + 1) / n; path.append((*p, r * (math.sin(min(1, t * 2.4 + .35) * 1.57) * (1 - t ** 2.2) + tip * t)))
    return loft(path, m, 16, 15, wide, deep, ridges=5, ridge=.13, seed=seed, twist=1.5)

# ---- Limbs and hands ----
def fist(at, d, skin, grip=0., glove=None, s=1., curl=1., z=0.):
    """A closed hand whose fingers run across the direction `d`, in the plane of the picture. `s` -1 puts the thumb on the other side."""
    a = math.atan2(d[1], d[0]); base = M[0]; M[0] = base @ Matrix.Translation((*at, z)) @ Matrix.Rotation(a, 4, 'Z')
    p = [loft([(-.5, 0, 0, .62), (.5, 0, 0, .86), (1.25, 0, .05, .8)], None, 10, 16, 1, .72)]
    fuse(p, .09, 5, m=glove or skin)
    for i in range(4):
        y = (.66 - i * .44) * s; L = (1, 1.08, 1.0, .85)[i]; loft([(1.25, y, .25, .29), (1.95 * L ** .4, y, .55, .29), (1.95 * L ** .4 - .1, y * .96, 1.1, .27), (1.2, y * .92, 1.18, .25)] if curl else [(1.25, y, .2, .29), (2.0 * L, y, .4, .27), (2.55 * L, y * .9, .75, .22)], skin, 14, 12)
        if glove: loft([(1.1, y, .2, .33), (1.6, y, .42, .335)], glove, 6, 12)
    loft([(.3, .62 * s, .35, .34), (1.05, .95 * s, .75, .3), (1.6, .55 * s, 1.2, .24)], skin, 12, 12); M[0] = base

# ---- Photographs ----
def studio(rim):
    s = bpy.context.scene
    for o in list(bpy.data.objects):
        if o.type == 'LIGHT': bpy.data.objects.remove(o)
    def sun(d, e, ang, col=(1, 1, 1)): l = bpy.data.lights.new('sun', 'SUN'); l.energy = e; l.color = col; l.angle = ang; o = bpy.data.objects.new('sun', l); o.rotation_euler = V(d).to_track_quat('-Z', 'Y').to_euler(); s.collection.objects.link(o)
    world = bpy.data.worlds.get('w') or bpy.data.worlds.new('w'); s.world = world; world.use_nodes = True; bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    if rim: sun((.7, -.3, .74), 11, .1); sun((-.7, -.34, .74), 11, .1); sun((0, -.85, .6), 3, .2); bg.inputs[1].default_value = 0; return
    sun((.55, -.72, -.75), 3.3, .22, (1, .97, .93)); sun((-.8, -.1, -.6), .95, .8, (.8, .88, 1)); bg.inputs[0].default_value = (.62, .68, .8, 1); bg.inputs[1].default_value = .42
def frame(box_, scale):
    """Looks at a box given as x0, y0, x1, y1."""
    s = bpy.context.scene; x0, y0, x1, y1 = box_; w, h = max(4, math.ceil((x1 - x0) * scale)), max(4, math.ceil((y1 - y0) * scale))
    if not s.camera: s.camera = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(s.camera); s.camera.data.type = 'ORTHO'; s.camera.data.clip_end = 500
    s.camera.location = (x0 + w / scale / 2, y1 - h / scale / 2, 200); s.camera.data.ortho_scale = max(w, h) / scale; s.camera.data.sensor_fit = 'AUTO'; s.render.resolution_x = w; s.render.resolution_y = h; s.render.resolution_percentage = 100; return w, h
def bounds(objs, pad):
    dg = bpy.context.evaluated_depsgraph_get(); lo, hi = V((1e9, 1e9)), V((-1e9, -1e9))
    for o in objs:
        if o.hide_render or o.type == 'LIGHT': continue
        e = o.evaluated_get(dg); me = e.to_mesh()
        co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); W_ = np.array(o.matrix_world); q = co.reshape(-1, 3) @ W_[:2, :3].T + W_[:2, 3]
        if len(q): a, b = q.min(0), q.max(0); lo.x = min(lo.x, a[0]); lo.y = min(lo.y, a[1]); hi.x = max(hi.x, b[0]); hi.y = max(hi.y, b[1])
        e.to_mesh_clear()
    return float(lo.x - pad), float(lo.y - pad), float(hi.x + pad), float(hi.y + pad)
def pixels(path):
    i = bpy.data.images.load(path, check_existing=False); i.colorspace_settings.name = 'Non-Color'; a = np.empty(len(i.pixels), 'f4'); i.pixels.foreach_get(a); a = a.reshape(i.size[1], i.size[0], 4)[::-1].copy(); bpy.data.images.remove(i); return a
def save(a, path):
    i = bpy.data.images.new('x', a.shape[1], a.shape[0], alpha=True); i.colorspace_settings.name = 'Non-Color'; i.alpha_mode = 'STRAIGHT'; i.pixels.foreach_set(a[::-1].astype('f4').ravel()); i.filepath_raw = path; i.file_format = 'PNG'; i.save(); bpy.data.images.remove(i)
def nearby(name):
    """The rest of the limb: it keeps light from behind off the joints, which would glow through a knee otherwise."""
    for kinds in (('uarm', 'farm', 'hand'), ('fuarm', 'ffarm', 'palm'), ('suarm', 'sfarm', 'hand'), ('thigh', 'shin', 'foot')):
        for side in ('L', 'R', ''):
            if name in [k + side for k in kinds]: return [o for k in kinds if k + side != name and k + side in PART for o in PART[k + side].objs] + (PART['torso'].objs if name[:5] == 'thigh' or 'uarm' in name else [])
    return []
def photo(objs, scale, casters, tag):
    """Both passes of one part, with everything else unseen but still casting shadow."""
    s = bpy.context.scene; keep = set(objs); hidden = []; near = nearby(tag); casters = [o for o in casters if tag[:5] != 'thigh' or o not in PART['torso'].objs]
    for o in bpy.data.objects:
        if o.type in ('LIGHT', 'CAMERA'): continue
        o.visible_camera = o in keep
        if o not in keep and o not in casters and o not in near and not o.hide_render: o.hide_render = True; hidden.append(o)
    b = bounds(objs, 1.6 / scale); frame(b, scale); out = []
    for rim in (0, 1):
        studio(rim); gone = []
        for o in casters + near:
            if o not in keep and (o not in near if rim else o not in casters) and not o.hide_render: o.hide_render = True; gone.append(o)
        s.render.filepath = f'{OUT}/{SCENE}-{tag}{rim}.png'; (ONLY and not re.match(ONLY, tag) and os.path.exists(s.render.filepath)) or bpy.ops.render.render(write_still=True); out.append(pixels(s.render.filepath))
        for o in gone: o.hide_render = False
    for o in hidden: o.hide_render = False
    return b, out
def pack(items, width):
    """Shelves, tallest first. items: name -> (w, h). Returns places and the height."""
    x = y = shelf = 0; at = {}
    for n, (w, h) in sorted(items.items(), key=lambda i: -i[1][1]):
        if x + w > width: x = 0; y += shelf; shelf = 0
        at[n] = (x, y); x += w; shelf = max(shelf, h)
    return at, y + shelf
def shootall(scale, width, heads=None, frames=()):
    """Every part, then the head at every angle, on one sheet. The table of places goes into band.ts."""
    pics, info = {}, {}; cast = [o for p in PART.values() if p.cast for o in p.objs]
    def keep(name, objs, a, b, shadows):
        bx, (base, rim) = photo(objs, scale, shadows, name); pics[name] = (base, rim); info[name] = [(a[0] - bx[0]) * scale, (bx[3] - a[1]) * scale, a[0], -a[1]] + ([math.hypot(b[0] - a[0], b[1] - a[1]), -math.atan2(b[1] - a[1], b[0] - a[0])] if b else [])
    if heads:
        for o in heads.objs + heads.hair: o.hide_render = True
    for n, p in PART.items(): keep(n, p.objs, p.a, p.b, [] if p.lit else cast)
    if heads:
        for o in heads.objs: o.hide_render = False
    for i, f in enumerate(frames): objs = heads.pose(*f); keep(f'head{i}', [o for o in objs if not o.hide_render], heads.neck, None, [])
    at, h = pack({n: (p[0].shape[1] + 2, p[0].shape[0] + 2) for n, p in pics.items()}, width); h = (h + 7) // 8 * 8; sheets = [np.zeros((h, width, 4), 'f4'), np.zeros((h, width, 4), 'f4')]; sheets[1][..., 3] = 1; table = {}
    for n, (base, rim) in pics.items():
        x, y = at[n]; H_, W_ = base.shape[:2]; a = base[..., 3:]; c = base[..., :3].copy(); w = a.copy()
        for _ in range(3):  # colour runs on past the edge, so squeezing the picture cannot pull a dark or light fringe into it
            acc = sum(np.roll(np.roll(c * (w > .02), dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)); cnt = sum(np.roll(np.roll((w > .02) * 1., dy, 0), dx, 1) for dy in (-1, 0, 1) for dx in (-1, 0, 1)); new = (w <= .02) & (cnt > 0); c = np.where(new, acc / np.maximum(cnt, 1), c); w = np.where(new, 1, w)
        sheets[0][y:y + H_, x:x + W_, :3] = c; sheets[0][y:y + H_, x:x + W_, 3:] = a; g = rim[..., :3].mean(2, keepdims=True); g = g / (1 + .45 * g) * rim[..., 3:] * (.12 if n == 'riser' else .4 if n in ('crashL', 'crashR', 'hat', 'sthat', 'snare', 'tomL', 'tomR', 'floor') else .5 if SCENE == 'bassist' and n[:4] in ('thig', 'shin') else .85); sheets[1][y:y + H_, x:x + W_, :3] = np.clip(g, 0, 1); table[n] = [x, y, W_, H_] + [round(float(v), 3) for v in info[n]]
    save(sheets[0], f'{OUT}/{SCENE}.png'); save(sheets[1], f'{OUT}/{SCENE}-rim.png'); json.dump({'scale': scale, 'size': [width, h], 'parts': table}, open(f'{OUT}/{SCENE}.json', 'w')); write(); print('SHEET', SCENE, width, h, flush=True)
def write():
    """Puts this musician's table into ui/src/band.ts, between the marks."""
    ts = HERE + '/../ui/src/band.ts'; d = json.load(open(f'{OUT}/{SCENE}.json')); row = f"  {SCENE}: {{ scale: {d['scale']}, parts: {{ " + ', '.join(f"{k}: [{', '.join(str(round(x, 2 if i < 8 else 3)).removesuffix('.0') for i, x in enumerate(v))}]" for k, v in d['parts'].items()) + ' } },\n'
    s = open(ts, encoding='utf8').read(); s = re.sub(rf'  {SCENE}: \{{ scale.*\n', '', s).replace('};\n// end of parts', row + '};\n// end of parts'); open(ts, 'w', encoding='utf8', newline='\n').write(s)
def lookat(scale=24, name='look', box_=None):
    s = bpy.context.scene; objs = [o for o in bpy.data.objects if o.type not in ('LIGHT', 'CAMERA')]; frame(box_ or bounds(objs, .5), scale); studio(0); s.render.filepath = f'{OUT}/{SCENE}-{name}.png'
    def sun(d, e, col): l = bpy.data.lights.new('sun', 'SUN'); l.energy = e; l.color = col; l.angle = .12; o = bpy.data.objects.new('sun', l); o.rotation_euler = V(d).to_track_quat('-Z', 'Y').to_euler(); s.collection.objects.link(o)
    sun((.92, -.45, .52), 5, (1, .3, .6)); sun((-.92, -.5, .5), 5, (.2, .6, 1)); s.render.film_transparent = False; bpy.ops.render.render(write_still=True); s.render.film_transparent = True

# ---- What they play ----
def blade(tips, ctrl, k=1.):
    """An outline of sharp tips joined by hollow curves."""
    out = []
    for i, a in enumerate(tips):
        b, c = tips[(i + 1) % len(tips)], ctrl[i]
        for j in range(9): t = j / 9; out.append((k * ((1 - t) ** 2 * a[0] + 2 * t * (1 - t) * c[0] + t * t * b[0]), k * ((1 - t) ** 2 * a[1] + 2 * t * (1 - t) * c[1] + t * t * b[1])))
    return out
def strung(shape, body, trim, guard, neck, board, strings, reach, head, pegs, guardshape, inlay):
    """A guitar with the neck along x, its bridge at -1.6. Returns nothing; the caller sets the place."""
    gold = MATS['gold']; slabby(shape(1), 0, .75, trim, .16); slabby(shape(.93), .45, .65, body, .2); slabby(guardshape, 1.08, .1, guard, .04)
    w = lambda x: .52 + .16 * (1 - x / reach)
    slabby([(1.2, -w(1)), (reach, -w(reach)), (reach, w(reach)), (1.2, w(1))], .7, .75, neck, .12); slabby([(1.4, -w(1)), (reach, -w(reach)), (reach, w(reach)), (1.4, w(1))], 1.4, .14, board, .03)
    scale = reach + 1.6
    for f in range(1, 20):
        x = reach - (scale - scale / 2 ** (f / 12))
        if x > 1.5: box(x, 0, 1.56, .07, 2 * w(x), .05, gold, 0)
        if f in (3, 5, 7, 9, 12, 15): x2 = x + scale / 2 ** (f / 12) * .03; slabby([(x2, .3), (x2 + .16, 0), (x2, -.3), (x2 - .16, 0)], 1.53, .03, inlay, 0)
    slabby(head, .75, .55, body, .1); slabby([(p[0] * .97 + .35, p[1] * .8) for p in head], 1.28, .06, guard, .02); box(reach, 0, 1.55, .18, 1.0, .2, MATS['bone'], .04)
    for x, y in pegs: cyl(x, y, 1.42, .17, .3, gold, .04, n=16); box(x, y + (.75 if y > 0 else -.75), 1.05, .38, .5, .2, gold, .08); cyl(x, y + (.4 if y > 0 else -.4), 1.05, .07, .6, gold, 0, (90, 0, 0), 10)
    for i in range(strings): y = (i / (strings - 1) - .5); pipe([(-1.9, y * .95, 1.62), (reach, y * .72, 1.66), (reach + .9 + i * .25, y * 1.1, 1.45)], .03 + .012 * (i if strings == 4 else i * .5), MATS['string'])
    box(-1.75, 0, 1.4, .75, 1.35, .45, gold, .08); [box(x, 0, 1.32, .72, 1.35, .3, MATS['black'], .07) for x in (-.35, 1.0)]
def neckhand(skin, glove, u, spread=.62, press=(1, 1, 1, 1)):
    """The hand on the neck in two layers: palm and thumb go behind the guitar, fingers in front."""
    def palm(): fuse([loft([(u - 1.0, -1.15, .2, .62), (u + .9, -1.1, .2, .66)], None, 8, 14, 1, .9), loft([(u, -2.3, -.1, .68), (u, -1.2, .1, .9)], None, 8, 14, 1, .8)], .09, 5, m=glove or skin); loft([(u - .7, -.4, 0, .34), (u - .5, .5, .3, .33), (u - .3, 1.0, .95, .26)], skin, 10, 12)
    def fingers():
        for i in range(4):
            x = u + (1.5 - i) * spread; q = press[i]; loft([(x * .5 + u * .5, -1.3, .5, .33), (x, -1.15, 1.5, .33), (x, -.55, 2.15 + .3 * (1 - q), .31), (x, .05 + .14 * (i % 2) - .3 * (1 - q), 1.95 + .35 * (1 - q), .24)], skin, 16, 12)
            if glove: loft([(x * .5 + u * .5, -1.32, .5, .36), (x, -1.18, 1.4, .37)], glove, 8, 12)
    return palm, fingers
def flap(pts, m, deep=.16, seed=0):
    """A hanging strip of cloth."""
    loft(pts, m, 22, 22, 1, deep, folds=.07, seed=seed)
def studs(pts, r, m):
    for p in pts: ball(*p, r, r, r * .7, m)
def common():
    metalish('gold', (.83, .55, .16)); metalish('chrome', (.72, .74, .78), .18); mat('black', (.02, .02, .025), 0, .4); mat('bone', (.8, .75, .62), 0, .3); metalish('string', (.75, .72, .65), .3); leather('leather', (.022, .02, .026)); mat('sole', (.05, .045, .05), 0, .7); mat('lip', (.36, .1, .09), 0, .4)
def leg(name, hip, knee, ankle, m, r=(1.75, 1.3, 1.2, .95), wide=1.05, seed=0, boot=None, fold=.045):
    """Thigh, shin with the boot shaft, and a foot that can stay flat on the ground."""
    h, k, a = V(hip), V(knee), V(ankle)
    with part('thigh' + name, hip[:2], knee[:2], False): loft([(*h, r[0]), (*h.lerp(k, .5), (r[0] + r[1]) * .52), (*k, r[1])], m, 22, 30, wide, 1, folds=fold, seed=seed)
    with part('shin' + name, knee[:2], ankle[:2], False):
        loft([(*k, r[1]), (*k.lerp(a, .35), r[2] * 1.02), (*a, r[3])], m, 22, 30, wide, 1, folds=fold, seed=seed + 1); boot and boot(k, a, 0)
    with part('foot' + name, ankle[:2], None, False): boot(k, a, 1)
def rockboot(skin, trim, sole, heel=1.):
    def build(k, a, foot):
        s = 1 if a.x > 0 else -1; d = (a - k).normalized()
        if not foot: loft([(*k.lerp(a, .52), 1.32), (*k.lerp(a, .75), 1.2), (*a, 1.02)], skin, 14, 26, 1, 1, folds=.03, seed=3); loft([(*k.lerp(a, .5), 1.42), (*k.lerp(a, .57), 1.4)], trim, 6, 26, cap=True); [loft([(*k.lerp(a, t), 1.27 - t * .12), (*k.lerp(a, t + .035), 1.27 - t * .12)], trim, 4, 26) for t in (.72, .88)]; return
        fuse([ball(a.x, a.y - .05, a.z, 1.05, 1.1, 1.1, None), loft([(a.x - s * .15, a.y - .4, a.z - .3, .92), (a.x + s * 1.3, a.y - .45, a.z + 1.0, 1.0), (a.x + s * 2.7, a.y - .85, a.z + 1.7, .72)], None, 14, 20, 1.05, 1)], .12, 5, m=skin)
        loft([(a.x - s * .5, .34, a.z - .2, .42), (a.x + s * 1.3, .34, a.z + 1.1, .42), (a.x + s * 3.0, .4, a.z + 1.8, .36)], sole, 14, 20, 1.0, 2.0); loft([(a.x + s * .3, a.y + .55, a.z + 1.0, .3), (a.x + s * .75, a.y - .1, a.z + 1.75, .34), (a.x + s * .8, a.y - .9, a.z + 1.75, .3)], trim, 10, 14, 1.1, .5)
    return build
def edging(rows, side, r, m, lo=0, hi=1, out=.12):
    pts = [];
    for y, rx, rz, cz, o1, o2 in spline(rows, 24)[int(lo * 24):int(hi * 24) + 1]: a = rad(o1 if side > 0 else -o2); pts.append((rx * math.sin(a) + side * out * .3, y, cz + rz * math.cos(a) + out))
    pipe(pts, r, m)

# ======== The guitarist: crimson tailcoat, a mane of pale hair and a white four-pointed guitar, played left-handed so the neck stays clear of the highway ========
def guitarist():
    common(); skin = skinmat('skinG', (.62, .33, .2)); red = cloth('coat', (.5, .016, .035), .6, .14, 3.5); redin = cloth('coatin', (.2, .008, .05), .5); gold = MATS['gold']; tr = stripes('stripe', (.02, .02, .028), (.62, .58, .54), 13, .62); hair = hairmat('mane', (.62, .44, .26), (.98, .9, .72)); liner = mat('liner', (.012, .006, .012), 0, .4); boot = rockboot(leather('bootred', (.3, .012, .02)), gold, MATS['sole']); blk = leather('leather', 0)
    base = Matrix(); gu = lambda: Matrix.Translation((.9, 15.3, 3.1)) @ Matrix.Diagonal((-1, 1, 1, 1)) @ Matrix.Rotation(rad(24), 4, 'Z')
    # behind everything
    with part('mane', (0, 27.6), cast=False):
        H_ = Matrix.Translation((0, 27.2, 0))
        for i in range(34): a = rad(-108 + 216 * i / 33); rr = random.Random(i); lock(H_, (2.2 * math.sin(a), .9 + 1.6 * math.cos(a) * rr.uniform(.5, 1.1), -1.4), (math.sin(a) * 1.25, .55 * math.cos(a) + .25, -.75), rr.uniform(8, 12), rr.uniform(.6, .85), hair, .8, .22, i, 10, curl=.12)
    for n, s in (('L', -1), ('R', 1)):
        with part('tail' + n, (s * 1.3, 13.4), cast=False):
            flap([(s * 1.1, 14.2, -1.6, 1.5), (s * 2.0, 10.5, -2.2, 1.95), (s * 3.2, 6.5, -2.6, 2.1), (s * 4.3, 3.0, -2.4, .5)], red, seed=5 + s); pipe([(s * 2.65, 13.4, -1.4), (s * 4.0, 10.2, -1.85), (s * 5.25, 6.6, -2.2), (s * 4.7, 2.9, -2.2)], .13, gold, smooth=True); pipe([(s * -.35, 13.4, -1.4), (s * .08, 10.3, -1.85), (s * 1.1, 6.4, -2.2), (s * 4.3, 2.8, -2.2)], .13, gold, smooth=True)
            studs([(s * (3.3 + .32 * i), 12.4 - i * 1.7, -1.75 - .1 * i) for i in range(4)], .24, gold)
    for n, s in (('L', -1), ('R', 1)): leg(n, (s * 1.55, 13.0, 0), (s * 3.7, 7.3, 1.0), (s * 4.5, 1.75, .1), tr, seed=20 + s, boot=boot)
    rows = [(22.9, 1.9, 1.5, -.3, 62, 62), (22.1, 3.3, 2.0, -.1, 40, 40), (20.9, 3.85, 2.5, 0, 30, 30), (18.8, 3.75, 2.75, .1, 27, 27), (16.4, 3.05, 2.5, .1, 30, 30), (14.2, 2.95, 2.4, .1, 42, 42), (12.4, 3.35, 2.55, 0, 62, 62)]
    with part('torso', (0, 13.0), (0, 22.6)):
        fuse([loft([(0, 14.6, 0, 1.5), (0, 15.4, 0, 1.75), (0, 17, .1, 1.95), (0, 19.6, .15, 2.35), (0, 21.3, 0, 2.2), (0, 22.4, -.1, 1.2)], None, 22, 30, 1.36, .98), loft([(-3.3, 21.5, 0, .9), (0, 22.7, -.2, 1.1), (3.3, 21.5, 0, .9)], None, 14, 20), ball(-1.35, 19.9, 1.65, 1.45, 1.05, .75, None), ball(1.35, 19.9, 1.65, 1.45, 1.05, .75, None), loft([(0, 21.8, -.2, 1.2), (0, 24.6, .1, 1.08)], None, 8, 20)], .16, 5, m=skin)
        shell([(18.6, 3.3, 2.5, .1, 22, 22), (16.4, 2.75, 2.3, .1, 5, 5), (14.2, 2.7, 2.2, .1, 0, 0), (12.6, 2.8, 2.3, .1, 0, 0)], cloth('vest', (.035, .03, .05), .5), .12, folds=.02); loft([(0, 14.2, 0, 1.7), (0, 13, .05, 1.95), (0, 12.3, .1, 1.7)], tr, 14, 40, 1.62, 1)
        studs([(0, 17.6 - i * 1.1, 2.62) for i in range(4)], .2, gold)
        shell(rows, red, .22, folds=.018); [edging(rows, s, .15, gold, .1, 1) for s in (-1, 1)]
        for s in (-1, 1): slabby([(s * 1.15, 22.2), (s * 3.15, 21.4), (s * 3.5, 19.9), (s * 2.55, 19.6), (s * 2.9, 18.8), (s * 1.75, 16.6)], 2.35, .28, redin, .12); pipe([(s * 3.15, 21.35, 2.66), (s * 3.45, 19.9, 2.66), (s * 2.6, 19.55, 2.68), (s * 2.88, 18.8, 2.68), (s * 1.75, 16.7, 2.72)], .07, gold); M[0] = Matrix.Rotation(rad(s * -20), 4, 'Z'); M[0] = base; loft([(s * 1.0, 22.6, 1.4, .5), (s * 1.9, 23.4, .2, .8), (s * 1.6, 23.5, -1.2, .7)], red, 12, 16, 1, .3)
        pts = [(2.9 * math.sin(a), 13.5 - .25 * math.cos(a), .1 + 2.45 * math.cos(a)) for a in np.linspace(-1.7, 1.7, 15)]; loft([(*p, .42) for p in pts], blk, 28, 14, 1, .5); studs([(p[0], p[1], p[2] + .22) for p in pts[1:-1]], .19, gold)
        pipe([(-1.3, 22.4, 1.1), (-.9, 20.9, 2.35), (0, 19.8, 2.6), (.9, 20.9, 2.35), (1.3, 22.4, 1.1)], .1, gold, smooth=True); slabby([(0, 20.5), (.45, 19.8), (0, 18.6), (-.45, 19.8)], 2.55, .25, gold, .08)
        loft([(3.3, 21.9, 1.7, .5), (.6, 19.2, 3.1, .5), (-2.7, 16.2, 3.0, .5)], blk, 20, 14, 1, .25); studs([(3.0 - i * .95, 21.55 - i * .97, 2.25 + .85 * math.sin(i * .55)) for i in range(6)], .17, gold)
    M[0] = gu()
    with part('guitar', (.9, 15.3)):
        strung(lambda k: blade([(4.9, 4.1), (-5.2, 3.7), (-6.0, -4.5), (3.9, -3.4)], [(0, 1.5), (-2.7, -.3), (-.4, -1.7), (2.2, .2)], k), mat('cream', (.8, .76, .66), 0, .2, coat=.8), MATS['gold'], mat('guard', (.35, .01, .02), 0, .2, coat=.8), mat('maple', (.4, .19, .07), 0, .35, coat=.4), mat('rosewood', (.045, .02, .015), 0, .45), 6, 11.4, [(11.3, -.62), (11.9, -1.25), (14.4, -1.5), (13.6, -.2), (15.4, 1.3), (12.2, 1.35), (11.3, .62)], [(12.2, .75), (12.95, .8), (13.7, .85), (12.2, -.75), (12.9, -.8), (13.6, -.9)], [(3.6, 2.4), (.2, 1.5), (-1.2, 1.45), (-1.2, -1.5), (-3.7, -2.7), (-.3, -1.95), (3.0, -2.4), (2.6, 0)], MATS['bone'])
        [cyl(x, y, 1.35, .34, .35, MATS['gold'], .08, n=20) for x, y in ((-3.0, -2.35), (-3.9, -2.85), (-4.6, 2.75))]; pipe([(-2.0, -.6, 1.6), (-1.6, -1.2, 2.3), (.2, -1.75, 2.5)], .09, MATS['chrome'], smooth=True)
    for name, pr in (('0', (1, 1, 1, 1)), ('1', (1, 0, .2, 0))):
        palm, fingers = neckhand(skin, blk, 6.2, press=pr); w = gu() @ V((6.2, 0, 0))
        if name == '0':
            with part('palm', w.xy[:], None, False, True): palm()
        with part('fingers' + name, w.xy[:], None, False, True): fingers()
    M[0] = base
    def sleeve(a, b, m, s, z): a, b = V((*a, z)), V((*b, z)); loft([(*a, 1.3), (*a.lerp(b, .45), 1.12), (*b, 1.0)], m, 22, 28, folds=.05, seed=9 + s); loft([(*a.lerp(b, .84), 1.2), (*a.lerp(b, 1.0), 1.22)], gold, 6, 26); fuse([ball(a.x + s * .1, a.y + .35, a.z, 1.55, 1.15, 1.5, None, (0, 0, s * -22))], .12, 4, m=red); [spike_(V((a.x + s * (.2 + .55 * i) - s * .35, a.y + 1.2 - .42 * i, a.z + .9)), V((s * (.3 + .4 * i), 1, .5)), .26, .85, gold) for i in range(3)]
    def spike_(p, d, r, h, m): d = d.normalized(); loft([(*p, r), (*(p + d * h * .5), r * .55), (*(p + d * h), .03)], m, 8, 12)
    with part('fuarm', (-3.9, 21.2), (-6.6, 16.7), cast=False, lit=True): sleeve((-3.9, 21.2), (-6.6, 16.7), red, -1, .2)
    with part('ffarm', (-6.6, 16.7), (-6.6, 11.7), cast=False, lit=True): loft([(-6.6, 16.7, .4, .95), (-6.65, 14.9, .4, 1.0), (-6.6, 11.7, .4, .68)], skin, 18, 24); loft([(-6.62, 13.3, .4, .86), (-6.6, 12.2, .4, .8)], blk, 8, 24); studs([(-6.62 + x, 12.75, 1.22 - abs(x) * .4) for x in (-.5, 0, .5)], .15, gold)
    with part('suarm', (3.9, 21.2), (7.2, 17.0), cast=False, lit=True): sleeve((3.9, 21.2), (7.2, 17.0), red, 1, 1.2)
    d = V((-4.6, -1.7)).normalized()
    with part('sfarm', (7.2, 17.0), (2.6, 15.3), cast=False, lit=True):
        w = V((7.2, 17.0)) + d * 3.6; loft([(7.2, 17.0, 5.0, .95), (*(V((7.2, 17.0)) + d * 1.6), 5.2, 1.02), (*w, 5.5, .66)], skin, 18, 24); loft([(*(V((7.2, 17.0)) + d * 2.3), 5.35, .9), (*(V((7.2, 17.0)) + d * 3.35), 5.45, .78)], blk, 8, 24); studs([(*(V((7.2, 17.0)) + d * 2.8 + V((0, y))), 6.2 - abs(y) * .5) for y in (-.45, .1, .6)], .15, gold)
    with part('hand', tuple(V((7.2, 17.0)) + d * 3.6), cast=False, lit=True):
        fist(tuple(w + d * .5), d, skin, glove=blk, s=-1, z=5.7); a = w + d * 2.4; slabby([(a.x + .3, a.y - .1), (a.x - .55, a.y - .15), (a.x - .1, a.y - 1.0)], 7.0, .1, mat('pick', (.9, .55, .05), 0, .3), .03)
    def build():
        ex = face(skin, mat('irisG', (.05, .32, .3), 0, .2, coat=.6), mat('browG', (.25, .13, .06), 0, .6), liner, .97, .92, .95, 24, .08); mouths(ex, MATS['lip'], {'smirk': (.85, 0, -1.75, .13), 'wail': (.98, .8, -1.8, .05), 'oops': (.42, .3, -1.85, -.2)})
        loft([(3.02 * math.sin(a), 1.95 + .1 * math.cos(a), -.25 + 2.95 * math.cos(a), .4) for a in np.linspace(-1.9, 1.9, 13)], cloth('band', (.55, .02, .04), .6), 30, 14, 1, .4)
        for s in (-1, 1): ball(s * 2.7, -.95, .1, .2, .34, .2, gold)
        return ex
    def grow(H_, fling):
        n = 150
        for i in range(n):
            y = 1 - 2 * (i + .5) / n; a = i * 2.39996; r = math.sqrt(1 - y * y); q = V((r * math.sin(a), y, r * math.cos(a))); rr = random.Random(100 + i); root = (q.x * 2.75, .55 + q.y * 2.85, -.2 + q.z * 2.8)
            if q.y < -.15 or (q.z > .3 and q.y < .52) or q.z < -.8: continue
            front = q.z > .3 and abs(q.x) < .55; lock(H_, root, (q.x * 1.35 + (.5 if q.x > 0 else -.5) * (q.z > 0), q.y * .9 + (.55 if not front else .8), q.z * .7 + .1), rr.uniform(3.4, 5.0) if front else rr.uniform(5.5, 9.5), rr.uniform(.4, .66), hair, .8, .24, i, 10, 1.08 + .1 * rr.random(), curl=.1, fling=fling)
    return Head((0, 27.0, .3), (0, 23.7, -.3), build, grow)

def spiked(p, d, r, h, m): d = V(d).normalized(); p = V(p); loft([(*p, r), (*(p + d * h * .5), r * .55), (*(p + d * h), .03)], m, 8, 12)
def closed(pts, k=1.): return [(p[0] * k, p[1] * k) for p in spline([*pts, pts[0]], 72)[:-1]]
def barearm(names, sh, el, wr, m, z0, z1, r=(1.35, 1.0, 1.02, .66), top=None, band=None):
    """A bare upper arm with shoulder and biceps, and a forearm ending at the wrist."""
    a, b, c = V((*sh, z0)), V((*el, z0 + .3)), V((*wr, z1))
    with part(names[0], sh, el, cast=False, lit=True): loft([(*a, r[0]), (*a.lerp(b, .5), r[0] * .86), (*b, r[1])], m, 20, 28); top and top(a, b)
    with part(names[1], el, wr, cast=False, lit=True): loft([(*b, r[1]), (*b.lerp(c, .32), r[2]), (*c, r[3])], m, 18, 26); band and band(b, c)

# ======== The bassist: a calm giant with long locks under a mustard cap, amber glasses and a teal waistcoat ========
def bassist():
    common(); skin = skinmat('skinB', (.27, .115, .06), .06); gold = MATS['gold']; teal = cloth('teal', (.015, .27, .27), .7, .14, 3.5); tealin = cloth('tealin', (.75, .42, .06), .6); jeans = cloth('ochre', (.6, .3, .04), .85, .2, 4); hair = hairmat('locks', (.035, .02, .018), (.2, .085, .035), .6); liner = mat('liner', (.01, .006, .006), 0, .5); white = cloth('tee', (.72, .7, .66), .9)
    def shoe(k, a, foot):
        s = 1 if a.x > 0 else -1; m = mat('shoe', (.75, .72, .68), 0, .5)
        if not foot: loft([(*k.lerp(a, .3), 1.2), (*k.lerp(a, .68), 1.42), (a.x, a.y - .55, a.z, 1.98)], jeans, 18, 36, folds=.03, seed=4, cap=False); loft([(a.x, a.y - .45, a.z, 2.0), (a.x, a.y - .6, a.z, 2.0)], tealin, 4, 36, cap=False); return
        fuse([ball(a.x, a.y - .35, a.z, 1.0, 1.0, 1.1, None), loft([(a.x, a.y - .5, a.z - .4, .9), (a.x + s * 1.6, a.y - .7, a.z + 1.6, .95), (a.x + s * 3.0, a.y - .9, a.z + 2.4, .75)], None, 14, 20, 1.1, .8)], .12, 5, m=m); loft([(a.x, .3, a.z - .6, .4), (a.x + s * 1.6, .3, a.z + 1.6, .4), (a.x + s * 3.3, .34, a.z + 2.5, .34)], mat('red', (.6, .05, .02), 0, .5), 14, 20, 1.0, 2.4)
    with part('mane', (0, 27.4), cast=False):
        for i in range(20): a = rad(-100 + 200 * i / 19); rr = random.Random(i + 40); lock(Matrix.Translation((0, 27.0, 0)), (2.2 * math.sin(a), .3 + 1.2 * math.cos(a), -1.5), (math.sin(a) * 1.0, .1, -.6), rr.uniform(9, 11.5), .5, hair, .7, .4, i, 10, 1.02, .22, 1, 1, curl=.1)
    for n, s in (('L', -1), ('R', 1)):
        with part('tail' + n, (s * 1.6, 13.6), cast=False): flap([(s * 1.9, 14.4, -1.3, 1.5), (s * 2.5, 11.5, -1.5, 1.7), (s * 3.1, 8.6, -1.6, 1.8), (s * 3.3, 7.2, -1.6, 1.6)], teal, seed=2 + s); pipe([(s * 1.75, 7.0, -1.3), (s * 3.3, 6.75, -1.25), (s * 4.8, 7.1, -1.3)], .16, gold, smooth=True)
    for n, s in (('L', -1), ('R', 1)): leg(n, (s * 1.5, 13.6, 0), (s * 2.7, 7.7, .8), (s * 3.2, 1.7, .1), jeans, (1.7, 1.2, 1.2, 1.35), seed=30 + s, boot=shoe, fold=.02)
    rows = [(22.9, 2.6, 1.5, -.3, 60, 60), (22.0, 3.3, 2.0, -.1, 42, 42), (20.6, 3.35, 2.45, 0, 36, 36), (18.4, 3.2, 2.6, .1, 34, 34), (15.8, 3.1, 2.5, .1, 36, 36), (13.6, 3.35, 2.5, .1, 44, 44), (12.0, 3.6, 2.6, 0, 54, 54)]
    with part('torso', (0, 13.4), (0, 22.8)):
        fuse([loft([(-3.4, 21.6, 0, .95), (0, 22.9, -.2, 1.15), (3.4, 21.6, 0, .95)], None, 14, 20), loft([(0, 21.9, -.2, 1.2), (0, 24.8, .1, 1.1)], None, 8, 20), ball(0, 21.2, .3, 2.6, 1.2, 1.3, None)], .16, 5, m=skin)
        loft([(0, 13.0, .1, 1.75), (0, 15, .1, 1.8), (0, 18, .1, 2.05), (0, 20.2, .15, 2.25), (0, 21.0, .1, 2.0)], white, 24, 34, 1.33, 1, folds=.03); loft([(-1.5, 13.3, 0, 1.75), (0, 13.1, .1, 1.8), (1.5, 13.3, 0, 1.75)], jeans, 14, 30)
        shell(rows, teal, .24, folds=.02); [edging(rows, s, .16, gold, .06, 1) for s in (-1, 1)]; [slabby([(s * 1.9, 18.4), (s * 3.1, 18.4), (s * 3.1, 17.0), (s * 2.5, 16.6), (s * 1.9, 17.0)], 2.35, .3, tealin, .1) for s in (-1, 1)]
        for j, (dz, y0) in enumerate(((2.35, 19.3), (2.55, 18.2))): pipe([(-1.5, 22.6, .9), (-1.0, 20.8, 2.1), (0, y0, dz), (1.0, 20.8, 2.1), (1.5, 22.6, .9)], .12, (gold, mat('beads', (.55, .1, .03), 0, .3))[j], smooth=True)
        ball(0, 18.0, 2.75, .45, .45, .2, gold); loft([(-3.1, 21.9, 1.6, .5), (-.5, 19.2, 3.0, .5), (2.7, 16.2, 3.0, .5)], MATS['leather'], 20, 14, 1, .25)
    base = Matrix(); M[0] = Matrix.Translation((-1.3, 15.2, 3.1)) @ Matrix.Rotation(rad(22), 4, 'Z'); gm = M[0].copy(); c = gm @ V((-1, 0, 1))
    burst = mat('burst', (.8, .3, .03), 0, .18, coat=.9); nt = burst.node_tree; geo = nt.nodes.new('ShaderNodeNewGeometry'); ds = nt.nodes.new('ShaderNodeVectorMath'); ds.operation = 'DISTANCE'; ds.inputs[1].default_value = c; rp = nt.nodes.new('ShaderNodeValToRGB'); mp = nt.nodes.new('ShaderNodeMapRange'); mp.inputs[1].default_value = 1.5; mp.inputs[2].default_value = 6; nt.links.new(geo.outputs['Position'], ds.inputs[0]); nt.links.new(ds.outputs['Value'], mp.inputs[0]); nt.links.new(mp.outputs[0], rp.inputs[0]); e = rp.color_ramp.elements; e[0].color = (.95, .5, .06, 1); e[1].color = (.03, .008, .005, 1); x = rp.color_ramp.elements.new(.5); x.color = (.55, .07, .01, 1); nt.links.new(rp.outputs[0], nt.nodes['Principled BSDF'].inputs['Base Color'])
    with part('guitar', (-1.3, 15.2)):
        strung(lambda k: closed([(2.5, .9), (4.3, 2.3), (5.2, 3.5), (4.0, 4.0), (1.0, 2.9), (-2, 3.3), (-5.0, 3.5), (-6.7, .8), (-6.1, -2.8), (-3, -3.8), (0, -2.7), (2.2, -3.3), (3.7, -2.9), (2.5, -.9)], k), burst, mat('ink', (.02, .015, .015), 0, .25, coat=.6), mat('shell', (.75, .7, .6), 0, .25, coat=.6), mat('maple', (.45, .24, .1), 0, .35, coat=.4), mat('rosewood', (.05, .025, .018), 0, .45), 4, 14, [(13.9, -.62), (14.4, -1.0), (17.2, -.9), (17.6, .1), (16.9, 1.1), (15.0, 1.0), (13.9, .62)], [(14.9, .55), (15.8, .6), (15.2, -.5), (16.2, -.5)], closed([(2.2, .8), (.8, 1.7), (-1.6, 1.7), (-2.6, -.4), (-3.4, -2.6), (-1.2, -2.4), (.8, -1.9), (2.2, -.8)]), MATS['bone'])
        [cyl(x, y, 1.3, .36, .35, gold, .08, n=20) for x, y in ((-3.6, -2.0), (-4.5, -1.6), (-5.1, -.8))]
    for name, pr in (('0', (1, 1, 1, 1)), ('1', (0, 1, .3, 1))):
        palm, fingers = neckhand(skin, None, 7.2, .68, pr); w = gm @ V((7.2, 0, 0))
        if name == '0':
            with part('palm', w.xy[:], None, False, True): palm()
        with part('fingers' + name, w.xy[:], None, False, True): fingers()
    M[0] = base; wood = lambda b, c: [loft([(*b.lerp(c, t), 1.02 - t * .28), (*b.lerp(c, t + .05), 1.0 - t * .28)], k, 5, 24) for t, k in ((.72, gold), (.8, MATS['beads']), (.88, gold))]
    ink = lambda a, b: loft([(*a.lerp(b, .55), 1.17), (*a.lerp(b, .63), 1.15)], MATS['beads'], 5, 26)
    barearm(('fuarm', 'ffarm'), (3.9, 21.4), (6.7, 16.9), (6.7, 11.7), skin, .2, .4, band=wood, top=ink); barearm(('suarm', 'sfarm'), (-3.9, 21.4), (-7.2, 17.0), (-3.8, 15.8), skin, 1.2, 5.4, band=wood, top=ink)
    d = V((3.4, -1.2)).normalized()
    with part('hand', (-3.8, 15.8), cast=False, lit=True): fist((-3.8 + d.x * .5, 15.8 + d.y * .5), d, skin, s=1, curl=0, z=5.6)
    def build():
        ex = face(skin, mat('irisB', (.12, .05, .02), 0, .2, coat=.6), mat('browB', (.02, .012, .01), 0, .7), liner, 1.0, 1.05, 1.25, 12, -.06, 1.2); mouths(ex, mat('lipB', (.2, .06, .05), 0, .4), {'smirk': (.95, 0, -1.7, .08), 'ooh': (.5, .3, -1.8, 0)}); beard = mat('beard', (.02, .012, .01), 0, .85, .5, 9)
        loft([(2.15 * math.sin(a), -1.75 - .95 * math.cos(a), .15 + 1.95 * math.cos(a), .42 + .25 * math.cos(a)) for a in np.linspace(-1.5, 1.5, 13)], beard, 26, 14); loft([(-.8, -1.35, 2.35, .1), (0, -1.15, 2.6, .17), (.8, -1.35, 2.35, .1)], beard, 12, 10)
        for s in (-1, 1): ring(s * 1.13, .1, 2.95, .98, .11, gold); cyl(s * 1.13, .1, 2.95, .93, .06, glass(), 0, n=40); pipe([(s * 2.1, .2, 2.9), (s * 2.6, .2, 1.2), (s * 2.75, .15, -.2)], .08, gold)
        pipe([(-.2, .25, 3.0), (0, .35, 3.05), (.2, .25, 3.0)], .09, gold); cap = cloth('cap', (.72, .38, .03), .9, .3, 6)
        fuse([ball(0, 2.05, -.45, 2.95, 1.75, 3.0, None), ball(0, 2.9, -1.4, 2.7, 1.5, 2.3, None)], .13, 6, m=cap); loft([(3.0 * math.sin(a), 1.65 - .22 * math.cos(a), -.3 + 3.02 * math.cos(a), .42) for a in np.linspace(-3.14, 3.14, 29)], cap, 56, 14, 1, .5, ridges=0); return ex
    def grow(H_, fling):
        for i in range(26): a = rad(-128 + 256 * i / 25); rr = random.Random(i + 70); (abs(math.degrees(a)) > 46) and lock(H_, (2.75 * math.sin(a), 1.25, -.2 + 2.6 * math.cos(a)), (math.sin(a) * 1.0, -.15, math.cos(a) * .4), rr.uniform(6.5, 9.5), rr.uniform(.4, .52), hair, .72, .42, i, 10, 1.05, .25, 1, 1, curl=.08, fling=fling)
    return Head((0, 27.0, .3), (0, 23.8, -.3), build, grow)
def glass():
    if 'glass' not in MATS:
        m = mat('glass', (.95, .4, .04), 0, .05, coat=1); m.node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .5
    return MATS['glass']

# ======== The drummer: a red beard behind a teal sparkle kit ========
def cymbal(at, r, tilt, m):
    """A thin shaped disc, tipped so its face shows."""
    bm = bmesh.new(); prof = [(0, .75), (.12, .74), (.2, .55), (.26, .42), (.6, .2), (1, 0), (1, -.06), (.6, .12), (.25, .34), (0, .6)]; g = [[bm.verts.new((x * r * math.cos(2 * math.pi * j / 56), y * r * .34, x * r * math.sin(2 * math.pi * j / 56))) for j in range(56)] for x, y in prof if x]
    for A, B_ in zip(g, g[1:]):
        for j in range(56): bm.faces.new((A[j], A[(j + 1) % 56], B_[(j + 1) % 56], B_[j]))
    bm.faces.new(g[0]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.transform(M[0] @ Matrix.Translation(at) @ Matrix.Rotation(rad(tilt[1]), 4, 'Z') @ Matrix.Rotation(rad(tilt[0]), 4, 'X')); add(bm, m); ball(at[0], at[1] + r * .27, at[2] + .1, .25, .2, .25, MATS['black'])
def drum(x, y, z, r, h, m, tilt=0, lugs=8):
    """An upright drum whose top is at y."""
    b = M[0]; M[0] = b @ Matrix.Translation((x, y, z)) @ Matrix.Rotation(rad(-90 + tilt), 4, 'X'); cyl(0, 0, -h / 2, r, h, m, 0, n=64); cyl(0, 0, -.04, r * .97, .12, mat('skinhead', (.82, .8, .76), 0, .5), 0, n=64)
    for z2 in (0, -h): ring(0, 0, z2, r + .06, .17, MATS['chrome'])
    for i in range(lugs): a = 6.283 * (i + .5) / lugs; pipe([((r + .16) * math.cos(a), (r + .16) * math.sin(a), 0), ((r + .16) * math.cos(a), (r + .16) * math.sin(a), -h)], .07, MATS['chrome']); box((r + .18) * math.cos(a), (r + .18) * math.sin(a), -h / 2, .36, .36, min(1.4, h * .4), MATS['chrome'], .08, (0, 0, math.degrees(a)))
    M[0] = b
def stand(x, y, z, top, spread=2.2):
    pipe([(x, y, z), (x, top, z)], .16, MATS['chrome']); pipe([(x, y + 2.4, z), (x, y + 3.2, z)], .26, MATS['chrome']); [pipe([(x, y + 2.6, z), (x + dx * spread, y, z + dz)], .13, MATS['chrome']) for dx, dz in ((-1, .6), (1, .6), (0, -1))]
def platform(w, d, h, at=(0, 0, 0)):
    x, y, z = at; blk = mat('deck', (.022, .022, .028), 0, .8, .1, 2); blk.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value = .12; box(x, y - h / 2, z, w, h, d, blk, .12); box(x, y - .15, z + d / 2, w + .3, .34, .3, MATS['chrome'], .08)
    for i in range(int(w / 2)): X = x - w / 2 + 1 + (w - 2) * i / max(1, int(w / 2) - 1); box(X, y - h * .56, z + d / 2 + .05, .95, .34, .12, mat('led', (1, .95, .85), 0, .3, emit=1.1), .05)
def drummer():
    common(); skin = skinmat('skinD', (.72, .4, .27)); gold = MATS['gold']; hair = hairmat('ginger', (.36, .075, .012), (.85, .27, .05)); top = cloth('tank', (.045, .045, .06), .8); teal = mat('sparkle', (.01, .3, .33), .55, .28, .25, 14, coat=1.); brass = mat('cymbal', (.9, .6, .2), 1, .26, .06, 1.5); band = cloth('wrist', (.55, .02, .04), .8); tilt = Matrix.Rotation(rad(13), 4, 'X')
    M[0] = tilt
    with part('riser', (0, 0)): platform(32, 13, 2.2, (0, 0, 3))
    for n, x, y, r, tl in (('crashL', -9.6, 17.6, 3.6, (14, -10)), ('crashR', 9.8, 18.4, 3.8, (14, 10))):
        with part('st' + n, (x, 0)): stand(x, 0, 0, y)
        with part(n, (tilt @ V((x, y, 0))).xy[:]): cymbal((x, y, 0), r, tl, brass)
    with part('sthat', (9.4, 0)): stand(9.4, 0, 4, 12.2); cymbal((9.4, 10.75, 4), 2.5, (6, 0), brass)
    with part('hat', (tilt @ V((9.4, 11.4, 4))).xy[:]): cymbal((9.4, 11.3, 4), 2.55, (6, 0), brass)
    with part('floor', (tilt @ V((6.9, 7.6, 3))).xy[:]): drum(6.9, 7.6, 3, 2.9, 4.8, teal); [pipe([(6.9 + dx, 6, 3 + dz), (6.9 + dx * 1.1, 0, 3 + dz * 1.1)], .13, MATS['chrome']) for dx, dz in ((-2.9, .8), (2.9, .8), (0, 3))]
    with part('snare', (tilt @ V((-6.4, 9.0, 4.6))).xy[:]): stand(-6.4, 0, 4.6, 7.4, 1.8); drum(-6.4, 9.0, 4.6, 2.5, 1.7, mat('snare', (.62, .6, .58), .8, .25, coat=.4))
    with part('kick', (tilt @ V((0, 5.1, 6))).xy[:]):
        b = M[0]; M[0] = b @ Matrix.Translation((0, 5.1, 4)); cyl(0, 0, 0, 4.7, 5, teal, 0, n=80); cyl(0, 0, 2.55, 4.45, .15, mat('front', (.03, .028, .04), 0, .35, coat=.5), 0, n=80); [ring(0, 0, z, 4.75, .28, gold) for z in (2.5, -2.5)]
        slabby(blade([(3.6 * math.sin(a), 3.6 * math.cos(a)) for a in [k * 6.2832 / 8 for k in range(8)]], [(1.0 * math.sin(a + .39), 1.0 * math.cos(a + .39)) for a in [k * 6.2832 / 8 for k in range(8)]]), 2.62, .1, gold, .02); slabby(blade([(2.5 * math.sin(a), 2.5 * math.cos(a)) for a in [k * 6.2832 / 8 + .39 for k in range(8)]], [(.8 * math.sin(a + .39), .8 * math.cos(a + .39)) for a in [k * 6.2832 / 8 + .39 for k in range(8)]]), 2.68, .1, mat('flare', (.85, .06, .05), 0, .3, coat=.6), .02); ball(0, 0, 2.8, .7, .7, .22, MATS['bone'])
        for i in range(10): a = 6.283 * (i + .5) / 10; box(5.0 * math.cos(a), 5.0 * math.sin(a), 2.45, .7, .4, .8, MATS['chrome'], .1, (0, 0, math.degrees(a)))
        [pipe([(s * 3.6, -3.4, 1.5), (s * 5.4, -5.0, 2.6)], .16, MATS['chrome']) for s in (-1, 1)]; M[0] = b
    for n, x in (('tomL', -2.55), ('tomR', 2.55)):
        with part(n, (tilt @ V((x, 12.6, 4))).xy[:]): drum(x, 12.6, 4, 2.25, 2.7, teal, 10); pipe([(x * .5, 9.4, 3.6), (x * .7, 10.8, 3.6)], .22, MATS['chrome'])
    M[0] = Matrix()
    with part('knee', (-4.2, 8), cast=False): loft([(-1.8, 8.6, .5, 1.7), (-4.4, 8.2, 3.5, 1.5)], cloth('shorts', (.12, .13, .1), .9), 16, 26, folds=.06); loft([(-4.4, 8.2, 3.6, 1.2), (-4.5, 3, 3.2, .9)], skin, 14, 24); loft([(-4.5, 3.4, 3.2, 1.0), (-4.6, .8, 3.3, .9)], MATS['leather'], 10, 22)
    with part('torso', (0, 8.6), (0, 18)):
        fuse([loft([(-3.4, 17.3, 0, 1.2), (0, 18.6, -.2, 1.4), (3.4, 17.3, 0, 1.2)], None, 14, 20), loft([(0, 17.6, -.1, 1.5), (0, 20.6, .2, 1.4)], None, 8, 20), ball(0, 16.8, .7, 3.3, 1.4, 1.7, None)], .16, 5, m=skin)
        fuse([loft([(0, 8.4, .2, 2.5), (0, 11, .5, 2.6), (0, 14, .4, 2.7), (0, 16.2, .2, 2.45), (0, 16.6, 0, 2.1)], None, 26, 34, 1.3, 1), *[loft([(s * 1.9, 15.8, .9, .6), (s * 2.2, 17.8, .9, .5), (s * 2.2, 18.3, -.5, .5)], None, 10, 14, 1, .5) for s in (-1, 1)]], .14, 4, m=top)
        slabby([(-.2, 14.6), (1.1, 14.6), (.25, 13.1), (1.0, 13.1), (-1.0, 10.6), (-.35, 12.3), (-1.1, 12.3)], 3.0, .16, gold, .05)
    def cuff(b, c): loft([(*b.lerp(c, .7), 1.0), (*b.lerp(c, .97), .92)], band, 8, 26)
    def tattoo(a, b): [loft([(*a.lerp(b, t), 1.42 - t * .2), (*a.lerp(b, t + .06), 1.41 - t * .2)], mat('tattoo', (.08, .16, .2), 0, .5), 5, 28, 1, 1) for t in (.42, .56)]
    for n, s in (('L', -1), ('R', 1)):
        barearm(('uarm' + n, 'farm' + n), (s * 3.7, 17.0), (s * 6.4, 13.2), (s * 5.2, 9.0), skin, 1, 3.5, (1.65, 1.2, 1.3, .85), tattoo, cuff)
        with part('hand' + n, (s * 5.2, 9.0), cast=False, lit=True): fist((s * 5.2, 8.5), (0, -1), skin, s=-s, z=3.9)
    with part('stick', (-10, 0), (-3, 0), cast=False, lit=True): loft([(-10.9, 0, 5, .27), (-6, 0, 5, .27), (-3.7, 0, 5, .17), (-3.1, 0, 5, .27), (-2.9, 0, 5, .2)], mat('hickory', (.85, .6, .33), 0, .4), 24, 12)
    def build():
        ex = face(skin, mat('irisD', (.08, .3, .12), 0, .2, coat=.6), mat('browD', (.35, .08, .015), 0, .7), mat('linerD', (.12, .04, .02), 0, .5), 1.08, 1.15, 1.35, 30, .2, 1.7, cheek=.85); mouths(ex, MATS['lip'], {'smirk': (.8, 0, -1.7, .05), 'wail': (.85, .5, -1.85, 0)})
        for s in (-1, 1): ring(s * 1.15, 2.35, 2.35, .95, .2, MATS['leather'], (-28, 0, 0)); ball(s * 1.15, 2.35, 2.32, .85, .8, .3, mat('goggle', (.9, .35, .03), .2, .08, coat=1), (-28, 0, 0))
        loft([(3.05 * math.sin(a), 2.0 + .3 * math.cos(a), -.2 + 2.75 * math.cos(a), .32) for a in np.linspace(-2.0, 2.0, 13)], MATS['leather'], 30, 14, 1, .4); return ex
    def grow(H_, fling):
        for i in range(120):
            y = 1 - 2 * (i + .5) / 120; a = i * 2.39996; r = math.sqrt(1 - y * y); q = V((r * math.sin(a), y, r * math.cos(a))); rr = random.Random(i + 9)
            if q.y > .12 and not (q.z > .15 and q.y < .72): lock(H_, (q.x * 2.8, .55 + q.y * 2.8, -.2 + q.z * 2.8), (q.x + .5, q.y * 1.2 + .3, q.z * .6 - .1), rr.uniform(1.8, 3.2), rr.uniform(.42, .6), hair, .85, .2, i, 7, 1.05, fling=fling)
        for i in range(46):
            u = (i % 12) / 11 * 2 - 1; row = i // 12; rr = random.Random(i + 300); a = u * (1.45 - row * .2); lock(H_, (2.15 * math.sin(a), -1.75 - row * .32 - .5 * math.cos(a), .5 + 1.75 * math.cos(a)), (math.sin(a) * .5, -1, .55 * math.cos(a) + .1), rr.uniform(1.8, 2.6) + 1.9 * math.cos(a), rr.uniform(.4, .55), hair, .8, .2, i, 7, .5, fling=fling)
        for s in (-1, 1): [lock(H_, (s * (.15 + .3 * j), -1.15 - .05 * j, 2.75 - .1 * j), (s, -.35, .1), 1.7 - j * .3, .3, hair, .8, .3, j, 6, .5, fling=0) for j in range(3)]
    return Head((0, 22.6, .6), (0, 19.2, 0), build, grow)

# ======== The singer: magenta crest, spiked jacket, tartan kilt, and a scarf on the microphone stand ========
def singer():
    common(); skin = skinmat('skinS', (.8, .5, .38)); gold = MATS['gold']; blk = MATS['leather']; jacket = leather('jacket', (.035, .032, .042)); hair = hairmat('crest', (.4, .008, .16), (1, .1, .42), .4); white = cloth('tee', (.8, .78, .74), .9); lining = cloth('lining', (.5, .02, .2), .6); tights = stripes('tights', (.02, .02, .028), (.42, .02, .16), 9, .55, True)
    tart = mat('tartan', (.5, .02, .03), 0, .8); nt = tart.node_tree; L = nt.links.new; geo = nt.nodes.new('ShaderNodeNewGeometry'); acc = None
    for ax, k, o, col in (('X', 1.1, 0, (.03, .03, .05)), ('Y', 1.1, .3, (.03, .03, .05)), ('X', 1.1, .32, (.8, .65, .2)), ('Y', 1.1, .62, (.8, .65, .2))):
        sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L(geo.outputs['Position'], sep.inputs[0]); a = nt.nodes.new('ShaderNodeMath'); a.operation = 'MULTIPLY_ADD'; a.inputs[1].default_value = k; a.inputs[2].default_value = o + 20; L(sep.outputs[ax], a.inputs[0]); f_ = nt.nodes.new('ShaderNodeMath'); f_.operation = 'FRACT'; L(a.outputs[0], f_.inputs[0]); l_ = nt.nodes.new('ShaderNodeMath'); l_.operation = 'LESS_THAN'; l_.inputs[1].default_value = .4 if col[0] < .1 else .1; L(f_.outputs[0], l_.inputs[0]); s_ = nt.nodes.new('ShaderNodeMath'); s_.operation = 'MULTIPLY'; s_.inputs[1].default_value = .6 if col[0] < .1 else .9; L(l_.outputs[0], s_.inputs[0])
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = (.55, .02, .035, 1); mx.inputs[7].default_value = (*col, 1); L(s_.outputs[0], mx.inputs[0]); acc and L(acc, mx.inputs[6]); acc = mx.outputs[2]
    L(acc, nt.nodes['Principled BSDF'].inputs['Base Color']); boot = rockboot(blk, MATS['chrome'], MATS['sole'])
    M[0] = Matrix.Rotation(rad(12), 4, 'X')
    with part('riser', (0, 0)): platform(15, 8, 1.6, (0, 0, 1))
    M[0] = Matrix()
    for n, s in (('L', -1), ('R', 1)): leg(n, (s * 1.3, 13.2, 0), (s * 2.4, 7.6, .8), (s * 2.7, 1.75, .1), tights, (1.5, 1.08, 1.05, .8), seed=50 + s, boot=boot)
    rows = [(22.6, 2.0, 1.4, -.3, 58, 58), (21.8, 2.9, 1.8, -.1, 40, 40), (20.4, 3.15, 2.35, 0, 36, 36), (18.2, 2.95, 2.4, .1, 36, 36), (16.2, 2.6, 2.2, .1, 38, 38), (15.2, 2.65, 2.2, .1, 40, 40)]
    with part('torso', (0, 13.2), (0, 22.2)):
        fuse([loft([(-2.8, 21.2, 0, .8), (0, 22.2, -.2, 1.0), (2.8, 21.2, 0, .8)], None, 14, 20), loft([(0, 21.4, -.2, 1.05), (0, 24.6, .1, .95)], None, 8, 20), ball(0, 20.8, .5, 2.2, 1.1, 1.3, None)], .15, 5, m=skin)
        loft([(0, 14.0, .1, 1.5), (0, 15.4, .1, 1.5), (0, 18, .1, 1.75), (0, 20, .15, 1.9), (0, 21, -.1, 1.6)], white, 24, 34, 1.3, 1.05, folds=.035); slabby(blade([(1.1 * math.sin(k * 1.2566), 18.3 + 1.1 * math.cos(k * 1.2566)) for k in range(5)], [(.35 * math.sin(k * 1.2566 + .628), 18.3 + .35 * math.cos(k * 1.2566 + .628)) for k in range(5)]), 1.95, .12, lining, .03)
        shell([(14.6, 2.15, 1.75, 0, 0, 0), (13, 2.75, 2.15, .05, 0, 0), (11, 3.5, 2.6, .1, 0, 0), (9.4, 4.0, 2.9, .1, 0, 0)], tart, .14, 20, 90, folds=.05); loft([(2.3 * math.sin(a), 14.5, .05 + 1.9 * math.cos(a), .36) for a in np.linspace(-1.8, 1.8, 13)], blk, 26, 14, 1, .5); studs([(2.35 * math.sin(a), 14.5, .15 + 2.0 * math.cos(a)) for a in np.linspace(-1.3, 1.3, 9)], .17, MATS['chrome'])
        shell(rows, jacket, .24, folds=.02); [edging(rows, s, .11, MATS['chrome'], .1, 1) for s in (-1, 1)]
        for s in (-1, 1): slabby([(s * 1.2, 21.9), (s * 2.9, 21.0), (s * 3.05, 19.6), (s * 1.7, 17.6)], 2.0, .28, lining, .1); studs([(s * (1.6 + .42 * i), 21.5 - .23 * i, 2.35) for i in range(4)], .13, MATS['chrome']); loft([(s * .9, 22.3, 1.3, .4), (s * 1.7, 23.0, .1, .65), (s * 1.4, 23.1, -1.1, .6)], jacket, 12, 16, 1, .3)
        loft([(1.2 * math.sin(a), 23.2, .0 + 1.2 * math.cos(a), .26) for a in np.linspace(-3.14, 3.14, 17)], blk, 30, 12); [spiked((1.35 * math.sin(a), 23.2, 1.35 * math.cos(a)), (math.sin(a), 0, math.cos(a) + .15), .14, .45, MATS['chrome']) for a in np.linspace(-1.4, 1.4, 7)]
    def arm(names, sh, el, wr, z0, z1, s):
        a, b, c = V((*sh, z0)), V((*el, z0 + .4)), V((*wr, z1))
        with part(names[0], sh, el, cast=False, lit=True): loft([(*a, 1.15), (*a.lerp(b, .5), .98), (*b, .88)], jacket, 22, 28, folds=.05, seed=s); [spiked((a.x + s * (.1 + .4 * i), a.y + 1.0 - .3 * i, a.z + .5), (s * (.4 + .4 * i), 1, .4), .2, .75, MATS['chrome']) for i in range(3)]
        with part(names[1], el, wr, cast=False, lit=True): loft([(*b, .88), (*b.lerp(c, .4), .9), (*b.lerp(c, .8), .74)], jacket, 18, 26, folds=.05, seed=s + 2); loft([(*b.lerp(c, .72), .84), (*b.lerp(c, .82), .82)], MATS['chrome'], 5, 24); loft([(*b.lerp(c, .8), .55), (*c, .5)], skin, 8, 18)
        d = (c - b).to_2d().normalized()
        with part(names[2], wr, cast=False, lit=True): fist((wr[0] + d.x * .4, wr[1] + d.y * .4), d, skin, s=s, z=z1 + .2)
    arm(('uarmL', 'farmL', 'handL'), (-3.2, 20.9), (-5.6, 17.0), (-1.7, 18.6), 1.0, 3.6, -1); arm(('uarmR', 'farmR', 'handR'), (3.2, 20.9), (6.0, 17.2), (3.4, 14.6), 1.0, 3.6, 1)
    with part('stand', (0, 0), (0, 21.6), cast=False):
        cyl(0, .25, 4.5, 2.0, .4, MATS['black'], .1, (90, 0, 0)); [pipe([(0, .4, 4.5), (0, 12.6, 4.5)], .2, MATS['chrome']), pipe([(0, 12.4, 4.5), (0, 20.7, 4.5)], .14, MATS['chrome'])]; cyl(0, 12.5, 4.5, .33, 1.1, MATS['black'], .08, (90, 0, 0)); loft([(0, 20.0, 4.5, .28), (0, 21.6, 4.5, .4)], MATS['black'], 8, 18); ball(0, 22.1, 4.5, .66, .74, .66, mat('grille', (.5, .5, .54), .9, .35, .8, 14)); ring(0, 22.0, 4.5, .66, .1, MATS['chrome'], (90, 0, 0))
    scarf = cloth('scarf', (.95, .62, .05), .6); scarf2 = cloth('scarf2', (.05, .5, .55), .6)
    with part('scarf', (0, 16.4), cast=False, lit=True): [flap([(.05, 16.6, 4.9, .3), (dx * .5, 14.6, 5.0, .5), (dx, 11.6, 5.0, .62), (dx * 1.25, y1, 5.0, .3)], m_, seed=i) for i, (dx, y1, m_) in enumerate(((-.9, 8.6, scarf), (.7, 7.6, scarf2), (.1, 9.6, scarf)))]; ball(0, 16.5, 4.8, .5, .42, .5, scarf)
    def build():
        ex = face(skin, mat('irisS', (.25, .1, .45), 0, .2, coat=.6), mat('browS', (.3, .01, .12), 0, .6), mat('liner', (.012, .006, .012), 0, .4), .95, .86, .8, 26, .12, .9, cheek=.72); mouths(ex, mat('lipS', (.55, .02, .12), 0, .3, coat=.4), {'shut_': (.75, 0, -1.8, .05), 'm1': (.5, .24, -1.8, 0), 'm2': (.68, .52, -1.85, 0), 'm3': (.86, .82, -1.85, .02)})
        for s in (-1, 1): [ring(s * 2.68, -.55 - .32 * j, .0, .2, .055, MATS['chrome'], (0, 20, 0)) for j in range(3)]
        fuse([ball(0, .95, -.35, 2.66, 2.68, 2.72, None)], .12, 3, m=mat('stubble', (.13, .03, .06), 0, .8)).location.y = 0
        return ex
    def grow(H_, fling):
        for j in range(3):
            for i in range(15): a = rad(-22 + 165 * i / 14); rr = random.Random(i * 3 + j); sx = (j - 1) * .5; lock(H_, (sx, .75 + 2.7 * math.sin(a), -.3 + 2.75 * math.cos(a) * 1.0) if a > .6 else (sx, .75 + 2.7 * math.sin(max(a, .55)), -.3 + 2.75 * math.cos(max(a, .55))), (sx * .75 + rr.uniform(-.15, .15), math.sin(a) + .55, math.cos(a) * .85), rr.uniform(3.6, 4.9), rr.uniform(.5, .66), hair, .95, .05, i + j, 8, .9, .02, 1.2, .8, fling=fling)
        for s in (-1, 1): [lock(H_, (s * (1.2 + .25 * j), 1.9 - j * .25, 1.9 - j * .5), (s * .7, -.35, .6), 2.6 + j * .5, .36, hair, .8, .25, j, 7, 1.03, fling=fling) for j in range(2 + (s > 0) * 2)]
    return Head((0, 26.6, .3), (0, 23.4, -.3), build, grow, 1.08)

HEADS = {'bassist': [(p, -10 + p * .15, r_, (e_, 'smirk' if p > -10 else 'ooh'), 0) for p, r_, e_ in ((-14, -4, 'shut'), (-4, -2, 'eyes'), (5, 0, 'eyes'), (14, 2, 'eyes'), (23, 3, 'shut'), (32, 4, 'shut'))],
    'drummer': [(p, -8, r_, (e_, m_), 0) for p, r_, e_, m_ in ((-20, -3, 'shut', 'wail'), (-8, -2, 'eyes', 'wail'), (3, 0, 'eyes', 'smirk'), (14, 2, 'eyes', 'smirk'), (25, 3, 'shut', 'smirk'))],
    'singer': [(-2, 14, -3, ('eyes', 'shut_'), 0), (-3, 14, -3, ('eyes', 'm1'), 0), (-6, 14, -4, ('eyes', 'm2'), 0), (-10, 13, -5, ('shut', 'm3'), 0), (-19, 12, -7, ('shut', 'm3'), 0), (9, 13, -1, ('eyes', 'shut_'), 0), (20, 10, 1, ('shut', 'shut_'), 0)],
    'guitarist': [(-34, 14, 4, ('shut', 'wail'), 0), (-22, 12, 3, ('shut', 'wail'), 0), (-10, 14, 0, ('eyes', 'smirk'), 0), (2, 14, 0, ('eyes', 'smirk'), 0), (13, 12, -1, ('eyes', 'smirk'), 0), (24, 9, -2, ('shut', 'smirk'), .3), (35, 6, -3, ('shut', 'smirk'), .5), (46, 3, -4, ('shut', 'smirk'), .7), (17, -26, -8, ('wide', 'oops'), 0)]}
SIZES = {'guitarist': (20, 1400), 'bassist': (18, 1240), 'drummer': (15, 1240), 'singer': (15, 1000)}  # pixels to a unit, and how wide the sheet is
reset(); bpy.context.scene.render.use_persistent_data = True; bpy.context.scene.cycles.samples = int(os.environ.get('SKIN_SAMPLES', 48)); hd = globals()[SCENE]()
f = HEADS[SCENE]
if 'look' in PARTS or 'heads' in PARTS:
    if 'look' in PARTS: hd.pose(*f[int(os.environ.get('POSE', 3))]); [setattr(o, 'hide_render', True) for o in PART['fingers1'].objs] if 'fingers1' in PART else 0; lookat(float(os.environ.get('ZOOM', 24)))
    if 'heads' in PARTS:
        for p in PART.values():
            for o in p.objs: o.hide_render = True
        for i, h in enumerate(f): objs = hd.pose(*h); lookat(28, f'head{i}', (-7.5, 19, 7.5, 34.5))
else: shootall(*SIZES[SCENE], hd, f)
