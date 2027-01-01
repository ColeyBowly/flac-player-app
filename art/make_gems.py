"""Renders the game's notes and fret buttons as one sheet: five colours across, one kind to a row. Run through art/render.ps1 -Scenes gems.
blender -b --factory-startup -P make_gems.py -- <out.png> <pixels per cell>
Every piece is one unit in radius, standing on the neck and seen from TILT degrees above it, the same way the game looks at its own neck."""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix
OUT, CELL = sys.argv[sys.argv.index('--') + 1:][:2]; CELL = int(CELL); TILT = 47; W, H = 2.4, 2.0
COLS = [(40, 205, 90), (238, 40, 46), (252, 200, 20), (38, 112, 250), (252, 122, 14)]
lin = lambda c: tuple(((v / 255 + .055) / 1.055) ** 2.4 for v in c)
bpy.ops.wm.read_factory_settings(use_empty=True); s = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.samples = 128; s.cycles.use_denoising = True; s.render.film_transparent = True
s.view_settings.view_transform = 'Standard'; s.render.image_settings.color_mode = 'RGBA'; p = bpy.context.preferences.addons['cycles'].preferences
for kind in ('OPTIX', 'CUDA'):
    try: p.compute_device_type = kind; p.get_devices(); break
    except TypeError: pass
for d in p.devices: d.use = d.type != 'CPU'
s.cycles.device = 'GPU'
def mat(name, col, metal=0., rough=.4, coat=0., emit=0.):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; i = b.inputs
    i['Base Color'].default_value = (*col, 1); i['Metallic'].default_value = metal; i['Roughness'].default_value = rough; i['Coat Weight'].default_value = coat; i['Coat Roughness'].default_value = .06
    if emit: i['Emission Color'].default_value = (*col, 1); i['Emission Strength'].default_value = emit
    return m
CHROME = mat('chrome', (.82, .84, .87), 1, .16); STEEL = mat('steel', (.17, .18, .2), 1, .34); BLACK = mat('black', (.012, .012, .014), 0, .28, .6); WHITE = mat('white', (.86, .88, .9), 0, .22, 1); LIT = mat('lit', (1, 1, 1), 0, .25, 1, .32)
UP = Vector((0, math.sin(math.radians(TILT)), math.cos(math.radians(TILT))))  # up on the picture
M = [Matrix()]
def solid(bm, m, smooth=True):
    me = bpy.data.meshes.new('p'); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('p', me); o.matrix_world = M[0]; me.materials.append(m); s.collection.objects.link(o)
    if m not in (CHROME, STEEL, BLACK): o.visible_glossy = o.visible_diffuse = False  # or each piece would show up in its neighbours' chrome
    if smooth:
        for f in me.polygons: f.use_smooth = True
    return o
def lathe(profile, m):
    """Spins (radius, height) points around the middle. Sharp corners are rounded by doubling points."""
    bm = bmesh.new(); n = 128; rings = []
    for r, z in profile: rings.append([bm.verts.new((r * math.cos(a), r * math.sin(a), z)) for a in (2 * math.pi * k / n for k in range(n))] if r > 1e-5 else [bm.verts.new((0, 0, z))])
    for a, b in zip(rings, rings[1:]):
        for k in range(n):
            j = (k + 1) % n
            if len(a) == 1: bm.faces.new((a[0], b[k], b[j]))
            elif len(b) == 1: bm.faces.new((a[k], a[j], b[0]))
            else: bm.faces.new((a[k], a[j], b[j], b[k]))
    return solid(bm, m)
def arc(r0, z0, r1, z1, bulge=1., n=8):
    """A rounded shoulder from (r0, z0) up and in to (r1, z1)."""
    return [(r1 + (r0 - r1) * math.cos(a) ** bulge, z0 + (z1 - z0) * math.sin(a)) for a in (math.pi / 2 * k / n for k in range(n + 1))]
def star(outer, inner, z0, z1, m, round_=.09):
    bm = bmesh.new(); pts = [((outer if k % 2 == 0 else inner) * math.sin(math.pi * k / 5), (outer if k % 2 == 0 else inner) * math.cos(math.pi * k / 5)) for k in range(10)]
    low = [bm.verts.new((x, y, z0)) for x, y in pts]; high = [bm.verts.new((x, y, z1)) for x, y in pts]; bm.faces.new(low); bm.faces.new(high)
    for k in range(10): bm.faces.new((low[k], low[(k + 1) % 10], high[(k + 1) % 10], high[k]))
    o = solid(bm, m, False); b = o.modifiers.new('b', 'BEVEL'); b.width = round_; b.segments = 5; b.limit_method = 'ANGLE'; o.modifiers.new('n', 'WEIGHTED_NORMAL')
    for f in o.data.polygons: f.use_smooth = True
def seat(r=1.): lathe([(0, 0), (r, 0), *arc(r, .02, r - .08, .13), (0, .13)], STEEL); lathe([(r - .13, .1), (r - .07, .11), *arc(r - .07, .11, r - .15, .2), (r - .2, .16)], CHROME)
def cap(z, slur):
    if slur: lathe([(.6, z - .06), *arc(.6, z - .02, .44, z + .1), (.2, z + .13), (0, z + .135)], LIT); return
    lathe([(.56, z - .06), *arc(.56, z - .02, .5, z + .05), (.44, z + .05), (.44, z - .02), (0, z - .02)], BLACK); lathe([(.43, z - .04), *arc(.43, z + .04, .3, z + .15), (.15, z + .175), (0, z + .18)], WHITE)
def gem(m, slur): seat(); lathe([(.88, .1), (.89, .19), *arc(.89, .2, .66, .36), (.5, .38), (0, .38)], m); cap(.38, slur)
def starred(m, slur): star(1.08, .64, 0, .13, STEEL, .03); star(1.03, .6, .1, .2, CHROME, .04); star(.98, .57, .14, .46, m, .1); M[0] = M[0] @ Matrix.Diagonal((.86, .86, 1, 1)); cap(.46, slur)
def button(m, glow, down):
    """A coloured ring around a chrome one. At rest the middle is a dark hollow; held down it fills with light around a white heart."""
    lathe([(0, -.02), (1.07, -.02), *arc(1.07, .04, 1.0, .12), (.96, .1)], STEEL); lathe([(1.0, .06), *arc(1.0, .1, .9, .25), *reversed(arc(.72, .12, .82, .25)), (.72, .04)], glow if down else m); lathe([(.74, .02), (.73, .14), *arc(.73, .15, .68, .2), *reversed(arc(.57, .08, .63, .2)), (.57, 0)], CHROME)
    if not down: lathe([(.58, .07), (.5, .02), (.3, 0), (0, 0)], BLACK); return
    lathe([(.58, .02), (.57, .12), *arc(.57, .12, .42, .26), (0, .28)], glow); lathe([(.34, .24), *arc(.34, .28, .24, .35), (0, .37)], LIT)
def dull(): g = mat('grey', (.1, .105, .115), 0, .5); seat(); lathe([(.86, .1), (.87, .26), *arc(.87, .28, .66, .44), (0, .46)], g); lathe([(.43, .4), *arc(.43, .5, .3, .6), (0, .63)], mat('grey2', (.25, .26, .27), 0, .5))
ROWS = 7
for c, col in enumerate(COLS):
    k = lin(col); body = mat(f'body{c}', k, 0, .2, 1, .18); glow = mat(f'glow{c}', tuple(v * .82 + .02 for v in k), 0, .3, .5, 1.5); dark = mat(f'dark{c}', tuple(v * .55 for v in k), 0, .28, 1, .12)
    for r, make in enumerate((lambda: gem(body, False), lambda: gem(body, True), lambda: starred(body, False), lambda: starred(body, True), lambda: button(dark, glow, False), lambda: button(dark, glow, True), dull)):
        if r == 6 and c: continue
        M[0] = Matrix.Translation(Vector(((c - 2) * W, 0, 0)) + UP * ((ROWS - 1) / 2 - r) * H); make()
def sun(rot, e, ang, col=(1, 1, 1)):
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = e; l.angle = ang; l.color = col; o = bpy.data.objects.new('sun', l); o.rotation_euler = [math.radians(v) for v in rot]; s.collection.objects.link(o); l.use_shadow = True
sun((18, -28, 0), 2.6, .3, (1, .98, .95)); sun((-62, 12, 0), 1.6, .5, (.75, .85, 1))
# A studio in the reflections: dark room, a broad soft light above and a strip behind.
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; nt = w.node_tree; tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Generated'], sep.inputs[0])
def band(axis, stops):
    r = nt.nodes.new('ShaderNodeValToRGB'); r.color_ramp.interpolation = 'EASE'; mr = nt.nodes.new('ShaderNodeMapRange'); mr.inputs[1].default_value = -1; nt.links.new(sep.outputs[axis], mr.inputs[0]); nt.links.new(mr.outputs[0], r.inputs[0]); e = r.color_ramp.elements
    while len(e) < len(stops): e.new(.5)
    for q, (pos, v) in zip(e, stops): q.position = pos; q.color = (v, v, v * 1.04, 1)
    return r.outputs[0]
add = nt.nodes.new('ShaderNodeMix'); add.data_type = 'RGBA'; add.blend_type = 'ADD'; add.inputs[0].default_value = 1; nt.links.new(band('Z', [(0, .02), (.52, .1), (.7, .3), (.93, .42), (1, 1.1)]), add.inputs[6]); nt.links.new(band('Y', [(0, .05), (.6, 0), (.8, .1), (.88, 1.6), (.96, .2)]), add.inputs[7]); nt.links.new(add.outputs[2], nt.nodes['Background'].inputs[0])
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(5 * W, ROWS * H); cam.data.clip_end = 200
a = math.radians(TILT); cam.rotation_euler = (math.pi / 2 - a, 0, 0); cam.location = Vector((0, -math.cos(a), math.sin(a))) * 60; s.camera = cam
s.render.resolution_x = round(5 * CELL); s.render.resolution_y = round(ROWS * CELL * H / W); s.render.filepath = OUT; bpy.ops.render.render(write_still=True)
