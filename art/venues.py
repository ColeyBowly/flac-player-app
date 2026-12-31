"""Concert plates. Run with art/render.ps1 -Scenes venues.
Front elevation in Blender units (10 px per unit), camera at +Z.
Place the risers and animated props in screen coordinates so their pivots stay
registered even when the canvas is scaled. The audience covers the apron.
"""
import os, sys, runpy, math, random
from contextlib import contextmanager
from math import sin, cos, pi, tau
import numpy as np
import bpy
from mathutils import Matrix

out, *selected = sys.argv[sys.argv.index('--') + 1:]
os.environ.setdefault('SKIN_CPU', '4')
os.environ.setdefault('SKIN_SAMPLES', '5')
# An empty parts list loads the skin library without rendering any skins.
sys.argv = ['blender', '--', 'machine', out, '']
lib = runpy.run_path(os.path.join(os.path.dirname(__file__), 'make_skins.py'))
for name in 'reset shoot mat paint wood noise ramp glowmat axis box cyl ball ring pipe M bolt star label place'.split():
    globals()[name] = lib[name]

# Background gradient, two practical lights, bodywork.
palette = {
    'machine':  '070c10 57242a ff3522 ffbb75 566c65',
    'tabby':    '4c1b2a f28953 ffa03e ffe6a4 a53d29',
    'space':    '040721 564180 48aaff f68834 617896',
    'dash':     '061008 2b6818 97ff0b dfff51 2e4930',
    'startup':  '040b31 518aff 4a91ff 65ffcc 29468d',
    'aquarium': '159dcc 031434 42eaff ff763f 175268',
    'arcade':   '1b062b 502270 ff3287 26edff 421c77',
    'helmet':   '100b10 583226 ffbd36 ff3719 342d28',
    'haunted':  '071215 516854 98ffcb ff3822 395047',
    'lava':     '390f29 a94b1b ff4413 ffb120 802927',
    'cassette': '1c1016 723927 ff8125 32dabb 574747',
    'pinball':  '0b1435 374d92 ff2039 ffcd18 1a3990',
    'submarine':'004c58 021132 12ffbf ff9d27 18575a',
    'jukebox':  '250c2c 812955 ff318b 31ffcd 632358',
    'neon':     '0c1042 ed2b99 ff127b 1fcbff 251854',
    'wizard':   '150932 673590 b750ff ffa530 502663'
}
def rgb(s):
    return tuple((int(s[i:i+2], 16)/255)**2.2 for i in (0,2,4))

def paintchip(s, metal=.15, rough=.34, emit=0, bump=0):
    return mat(str((s,metal,rough,emit,bump)), rgb(s), metal, rough, bump, 2., emit=emit)

@contextmanager
def at(x, y, z=0, angle=0, tilt=0, turn=0, scale=1):
    old = M[0]
    M[0] = place(x, y, z, (tilt, turn, angle), (scale,)*3)
    yield
    M[0] = old

def orbit(r,n,offset=0):
    for i in range(n):
        a = tau*i/n + offset*pi/180
        with at(r*cos(a),r*sin(a),0,360*i/n+offset):
            yield i

def backdrop():
    sky = glowmat('sky', lambda nt: ramp(nt, [(0,rgb(horizon)),(1,rgb(zenith))], axis(nt,1,-6,37)), .67)
    box(0,0,-83,160,90,1,sky,0)

def disc(r,z,m,h=.6):
    cyl(0,0,z,r,h,m,min(h*.22,.24),n=80)

def strips(x,y,z,w,h,m):
    box(x,y,z,w,h,.32,m,min(.14,h*.4,w*.4))

def risers(name):
    for x,y in [(-52,6),(51,7.5)]:
        if name=='aquarium':
            reef(x,y)
            continue
        if name in ('tabby','lava','jukebox','wizard'):
            with at(x,y,-4,tilt=-76):
                fabric=paintchip('92204c' if name!='tabby' else 'af3921',.04,.63,.05,.29)
                for i in range(4):
                    disc(12.4-i*.22,-3-i*3.8,fabric,4)
                    ring(0,0,-1-i*3.8,12.2-i*.22,.24,gold)
                    for j in orbit(12.45-i*.22,20,9*(i%2)): ball(0,0,-3-i*3.8,.51,.51,.51,gold)
                disc(12.8,-.52,walnut,1.4)
                ring(0,0,-.24,12.7,.23,bulb)
            continue
        with at(x,y,-4,tilt=-76):
            for r,z,h,m in [(12.6,-9,15,body),(13,-1.4,1,edge),(13.2,-.88,.34,light),(13.3,-.37,.68,trim),(12.65,0,.25,dark)]:
                disc(r,z,m,h)
            ring(0,0,.15,11.8,.09,bulb)
            for i in orbit(12.7,32):
                box(0,0,-8,1.2,1.6,11,trim,.24)
                if i%2==0: box(.68,0,-5,.2,.47,4,light,.09)
            for r in (12.9,13.2): ring(0,0,-13,r,.26,edge)

def deck():
    # The top of the downstage apron crosses the guitarists' feet at y=500.
    with at(0,-13,13,tilt=-76):
        box(0,0,-2,154,51,4,body,.55)
        for i in range(-6,7):
            for j in range(-2,3):
                box(i*11,j*10,0,10.9,9.86,.65,floor,.22)
        for y in (-19,-18,16,19,22):
            strips(0,y,.35,136,.32,light if y!=19 else edge)
        for x in (-32,32):
            for r,m in [(12,edge),(11.45,bulb),(10.8,trim)]:
                ring(x,0,.43,r,.13,m)
        for i in range(-12,13):
            box(i*5.5,25,-1.8,4.6,1,2,trim,.3)
            box(i*5.5,25.55,-1.8,3.2,.2,.5,bulb,.09)

def can(x,y,z,m,tilt=64):
    with at(x,y,z,tilt=tilt):
        cyl(0,0,0,2.6,5,dark,.3,r2=3)
        for h in (-1.6,-.9,1.9,2.52): ring(0,0,h,2.95,.21,trim)
        disc(2.6,2.45,m)
        for i in orbit(1.7,7): ball(0,0,2.8,.69,.69,.25,m)

def truss():
    for s in (-1,1):
        with at(44*s,34,-6,angle=s*6):
            for y in (-1.45,1.45): pipe([(-30,y,0),(30,y,0)],.42,trim)
            pipe([(i*3,(-1)**i*1.45,0) for i in range(-10,11)],.26,edge)
            for i in (-2,-1,0,1,2): can(i*10,-3.6,0,light if i%2 else bulb)

def cassette():
    box(0,13,-48,133,65,6,walnut,2)
    box(0,14,-42,121,43,6,dark,2)
    box(0,14,-39,117,40,3,cream,1.4)
    for i,m in enumerate((red,light,bulb)):
        strips(0,11-2*i,-37.2,114,2,m)
    box(0,18,-36,92,26,3,body,1.45)
    box(0,18,-34,90,24,2,dark,.95)
    for s in (-1,1):
        with at(s*32,18,-32):
            disc(11.8,0,trim)
            disc(11.3,.5,dark)
            for i in range(15): ring(0,0,1,6+i*.334,.08,body)
            for r,m,z in [(8,edge,1),(7.5,light,1.5),(7.2,dark,2),(3.8,trim,2.4),(2.45,dark,2.8)]: disc(r,z,m)
        for y in (30,-2): bolt(s*55,y,-37,1.05,trim,dark)
        with at(s*37,1,-22):
            box(0,0,0,32,18,4,dark,1)
            box(0,0,2,30,15,2,trim,.8)
            box(0,0,3,28,13,1,paintchip('ffad42',emit=.44),.45)
            with at(0,-9,4):
                ring(0,0,0,12,.12,dark,arc=108,start=36)
                for i in range(-10,11):
                    with at(0,0,0,angle=i*5):
                        strips(0,12.6,0,.22,2 if i%5==0 else 1,red if i<-6 else dark)
                label('VU',0,8,0,2.4,dark)
        for i in range(5):
            x=s*(4+3.5*i)
            box(x,-4,-20,3.2,9,4,trim,.5)
            strips(x,-2,-17.95,2.7,.58,bulb if i%2 else light)
    truss()

def grade(name):
    # A soft bloom in display space, with room for the live lights on top.
    im = bpy.data.images.load(os.path.join(out,name+'.png'),check_existing=False)
    w,h = im.size
    im.colorspace_settings.name = 'Non-Color'
    a = np.empty((h,w,4),dtype=np.float32)
    im.pixels.foreach_get(a.ravel())
    c = a[:,:,:3]
    bright = np.maximum(c-.5,0)
    for size, k in [(5,.65),(21,.7),(54,.9)]:
        d = bright
        for axis in (0,1,0,1):
            pad = [(0,0)]*3
            pad[axis] = (size+1,size)
            b = np.cumsum(np.pad(d,pad,'edge'),axis=axis)
            d = (b[2*size+1:]-b[:-2*size-1]) if axis==0 else (b[:,2*size+1:]-b[:,:-2*size-1])
            d /= 2*size+1
        c += d*k
    y,x = np.mgrid[0:h,0:w]
    x,y = (x/w-.5)*2, 1-y/h
    vignette = (1-.38*x**6) * np.clip((.98-y)*3, .13,1) * (1-.22*np.exp(-y*22))
    vignette *= 1-.29*np.exp(-((abs(x)-.8)**2/.018+(y-.26)**2/.024))
    c[:] = np.minimum(c,1)*vignette[:,:,None]*.85
    im.pixels.foreach_set(a.ravel())
    im.save()

def render(name):
    global zenith,horizon,light,bulb,body,trim,dark,edge,floor,walnut,cream,red,gold,steel,rand
    reset()
    rand = random.Random(61)
    zenith,horizon,l,b,base = palette[name].split()
    light,bulb = [paintchip(c,.12,.21,1.32) for c in (l,b)]
    body,trim,dark = paintchip(base,.42,.34,0,.06),paintchip('414151',.76,.29),paintchip('0e0b19',.3,.29)
    floor = paintchip(base,.52,.28,0,.11)
    walnut = wood('walnut',rgb('311425'),rgb('b3592c'))
    cream,red = paintchip('f5cd8f'),paintchip('dd1327',.21,.23)
    gold,steel = paintchip('f4a339',.79,.24),paintchip('98b4cc',.84,.21)
    edge = gold if name in 'tabby helmet lava submarine jukebox wizard cassette'.split() else steel
    backdrop()
    globals()[name]()
    risers(name)
    if name in ("tabby","lava","wizard","jukebox"): floor=walnut
    deck()
    scene = bpy.context.scene
    scene.cycles.max_bounces = 2
    scene.cycles.sample_clamp_indirect = 2
    scene.cycles.use_adaptive_sampling = False
    key = tuple(.34+.66*v for v in rgb(l))
    fill = tuple(.12+.88*v for v in rgb(b))
    shoot(name,1280,720,1,key=.64,fill=.25,keycol=key,fillcol=fill,world=.22)
    grade(name)



def machine():
    shell = paintchip('84928a',.63,.33,0,.18)
    for s in (-1,1):
        for i in range(11):
            for j in range(6):
                x,y = s*(2+i*6),-6+j*8
                box(x,y,-57,5.8,7.8,rand.uniform(1,8),body,.42)
                strips(x,y,-52,3.7,.42,trim)
        for i in range(5):
            path = [(s*(58-i*2.2),-8,-32),(s*(60-i*2.5),24,-35),(s*(42-i*2),38,-21),(s*(22-i*2),29,-20),(s*19,9,-25)]
            pipe(path,1.16,trim,smooth=True)
            pipe([(x,y,z+1.1) for x,y,z in path],.23,light if i%2 else shell,smooth=True)
        with at(33*s,18,-20):
            for i in orbit(11.8,32):
                box(0,0,0,5.2,1.8,2.4,shell,.42)
                if not i%4: bolt(1.2,0,1.4,.67,trim,dark)
            for r,m in [(10,trim),(9,light),(8.4,dark),(5,body)]: ring(0,0,1,r,.56,m)
            for i in orbit(5,18):
                box(0,0,0,7.6,1,.8,trim,.22,(0,0,32))
            ball(0,0,2,5.5,6.2,3,shell)
            ball(0,2.7,2,5.2,5.8,3.2,shell)
            for d in (-1,1):
                ball(2.4*d,.05,4.9,2.03,1.42,.8,dark,(0,0,21*d))
                ball(2.4*d,.05,5.6,1.32,.53,.43,light,(0,0,21*d))
                pipe([(4*d,-2,3),(8*d,-3,5),(6*d,-9,6),(3*d,-11,5)],.93,shell,smooth=True,taper=lambda t:1.5-1.42*t)
                for j in range(3):
                    pipe([((4+j)*d,2,2),((9+j)*d,7,4),((8+j)*d,10,3),((5+j)*d,12,3)],.59,body,smooth=True)
            for j in range(-3,4): box(j*.9,-4.5,4,.79,3,.96,shell,.3)
        for i in range(4): can(s*(12+i*12),33,-4,light)
        for i in range(8): box(s*(9+6*i),.5,-21,5.6,7,2,trim,.44,(0,0,13*s))

def dash():
    for i in range(-11,12):
        for j in range(-2,7):
            x,y=6*i,7*(j+.5*(i%2))
            cyl(x,y,-62,3.87,rand.uniform(2,8),body,.2,n=6)
    core = paint('plasma',lambda nt:ramp(nt,[(.32,rgb('183904')),(.47,rgb('5dc505')),(.54,rgb('ddff12')),(.7,rgb('318605'))],noise(nt,.27,4,1.1)),.17,coat=.5)
    sh=core.node_tree.nodes['Principled BSDF']
    core.node_tree.links.new(sh.inputs['Base Color'].links[0].from_socket,sh.inputs['Emission Color'])
    sh.inputs['Emission Strength'].default_value=.53
    for s in (-1,1):
        with at(s*31,19,-31):
            for j in range(4):
                for d in (-1,1):
                    pts=[(s*4,d*(4+j*2),0),(s*14,d*(4+j*2),1),(s*18,d*(8+j*2),1),(s*36,d*(8+j*2),1)]
                    pipe(pts,1,trim,smooth=True)
                    pipe([(x,y,z+1) for x,y,z in pts],.26,light,smooth=True)
            for r,z,w,m in [(15,0,.6,body),(14,0,.25,light),(12,0,1.6,dark),(10,1,.52,steel),(9,1,.32,bulb)]:
                ring(0,0,z,r,w,m)
            for i in orbit(12,24):
                box(0,0,1,3.6,2.1,2,body,.36)
                strips(0,0,2.1,1.7,.51,light)
            ball(0,0,0,8.7,8.7,8.7,core)
        for i in range(4):
            with at(s*(22+i*10),0,-24):
                box(0,0,0,8,6,4,dark,.7)
                for j in range(3): strips(0,-1.6+j*1.5,2.1,6,.63,light)

def submarine():
    for s in (-1,1):
        for i in range(6):
            x=s*(6+i*11)
            box(x,14,-55,10.86,53,4,body,.31)
            for j in range(7): bolt(x-4,32-j*6,-52,.42,edge,dark)
            pipe([(x,38,-48),(x,31,-48),(x+s*2,28,-48),(x+s*2,0,-48)],.88,gold if i%2 else trim)
        for j in range(3): pipe([(0,30+j*2.2,-43),(s*66,30+j*2.2,-43)],.96,trim if j==1 else edge)
        with at(s*32,18,-34):
            for r,z,m in [(14,0,dark),(13.5,1,gold),(11,2,trim),(10,3,dark)]: disc(r,z,m,1)
            for i in orbit(12.3,16): bolt(0,0,1.6,.64,steel,dark)
            ring(0,0,3.4,10.5,.32,edge)
            if s<0:
                for r in (2.3,4.6,6.9,9.2): ring(0,0,3.45,r,.065,light)
                for i in orbit(8.7,36): strips(.72,0,3.45,1,.105,light)
                for a in (0,90): box(0,0,3.5,19,.14,.14,light,.05,(0,0,a))
            else:
                water=glowmat('water',lambda nt:ramp(nt,[(0,rgb('002342')),(1,rgb('22aec3'))],axis(nt,1,9,28)))
                disc(9.83,3.4,water,.24)
                for i in range(7):
                    with at(rand.uniform(-6,6),rand.uniform(-5,5),4):
                        ball(0,0,0,1.23,.46,.23,body)
                        box(-1.41,0,0,.9,.9,.3,body,.12,(0,0,45))
        can(s*49,32,-17,bulb,49)
        for i in range(3):
            with at(s*(23+8*i),.3,-22):
                disc(3.73,0,gold)
                disc(3.31,.5,cream)
                for j in orbit(2.6,16): strips(0,0,1,.69,.16,dark)
                box(0,0,1.25,4,.24,.2,red,.09,(0,0,rand.uniform(-75,75)))
                disc(.41,1.41,dark)

def helmet():
    for s in (-1,1):
        for i in range(8):
            for j in range(6):
                with at(s*(5+i*8),j*7,-45):
                    cyl(0,0,0,4.3,1,trim,.35,(0,0,90 if j%2 else -90),n=3)
                    ring(0,0,1,.62,.11,light if (i+j)%3 else bulb)
        with at(s*33,4,-28):
            for j in range(10):
                w=16-j*1.6
                box(0,j*2.8,0,w*2,2.8,3,dark,.22)
                strips(0,j*2.8-1.15,1.6,w*2,.28,light)
                for i in range(j-9,10-j,2): strips(i*1.6,j*2.8,1.65,.21,2.7,gold)
            for d in (-1,1):
                pipe([(0,28,2),(d*17,-2,2)],.41,light)
                pipe([(0,28,2),(d*8,-2,2)],.17,bulb)
            with at(0,10,4):
                ball(0,0,0,6.2,6.6,4,gold)
                box(0,.14,2,11.8,6.1,6,dark,2.2)
                for i in range(-4,5): strips(i,0,5,.46,1.4+1.2*sin(i*4),light)
                for d in (-1,1): box(6*d,0,1,1.65,5.4,3,gold,.73)
    truss()



def reef(x,y):
    coral = [paintchip(s,.04,.58,.23,.18) for s in ('ff4725','ffac43','a736ac','30c98f')]
    with at(x,y,-4):
        for i in range(32):
            ball(rand.uniform(-10,10),rand.uniform(-17,-5),rand.uniform(-4,5),rand.uniform(2,5),rand.uniform(2,5),3,body)
        if y>5:
            with at(0,0,0,tilt=-76):
                disc(12.9,-1.7,body,3.6)
                for r in (11.8,12.5): ring(0,0,0,r,.17,light)
        for i in range(9):
            with at(i*3-12,-14+rand.uniform(-2,2),9,angle=rand.uniform(-22,22)):
                m=coral[i%4]
                h=rand.uniform(4,10)
                pipe([(0,0,0),(.55,h*.4,0),(-.46,h*.76,0),(0,h,.3)],.56,m,smooth=True)
                for d in (-1,1):
                    pipe([(0,h*.33,0),(d*2,h*.45,.45),(d*1.5,h*.8,1)],.43,m,smooth=True)
                    ball(d*1.5,h*.8,1,.45,.52,.44,m)
                ball(0,h,.3,.58,.64,.58,m)
        for i in range(8):
            with at(rand.uniform(-11,11),rand.uniform(-16,-12),11,angle=rand.uniform(-40,40)):
                star(0,0,0,1.85,coral[i%4])

def aquarium():
    for j in range(2):
        for i in range(21):
            x=i*6.4-64
            h=rand.uniform(2,18)
            z=-60+22*j
            ball(x,-8,z,rand.uniform(6,12),h,7,body)
            if i%2:
                for k in range(5):
                    pipe([(x,-5,z+7),(x+rand.uniform(-3,3),4,z+7),(x+rand.uniform(-6,6),h*.8,z+7),(x+rand.uniform(-5,5),h+rand.uniform(2,9),z+7)],.59,paintchip('1b9378',emit=.09),smooth=True,taper=lambda t:1.7-t*1.68)
    for s in (-1,1):
        for i in range(3):
            with at(s*(21+i*13),32+rand.uniform(-3,3),-40,angle=s*(i-1)*18):
                ball(0,0,0,3.9,2.8,2.1,paintchip('36aede',emit=.4))
                ball(0,-1,0,3.92,1.33,2.18,light)
                for j in range(6):
                    pipe([(j-2.5+sin(k*2+j)*.54,-1-k,.22) for k in range(rand.randint(6,14))],.17,light,smooth=True,taper=lambda t:1-t*.91)
        reef(s*33,4)

def tabby():
    cloth=paintchip('a92835',.03,.72,0,.31)
    for x in range(-65,66,5):
        box(x,14,-59,4.92,54,2,walnut,.12)
    for s in (-1,1):
        with at(s*32,11,-41):
            box(0,0,0,64,23,8,cloth,3.8)
            box(0,-11,5,59,9,12,cloth,3.65)
            box(23*s,-3,3,12,22,17,cloth,5.1)
            for i in range(-4,5):
                for j in range(2): ball(i*6,j*7,4,.75,.75,.44,gold)
            # Tufted cat cushion.
            with at(0,6,10,angle=s*11):
                ball(0,0,0,10,8.4,5.63,paintchip('e37b2c',bump=.31))
                for d in (-1,1):
                    cyl(d*6,6.8,0,4.42,7,paintchip('e37b2c'),.31,(-90,0,-d*18),n=16,r2=.41)
                    cyl(d*6,6.9,2,2.69,4.92,cloth,.25,(-90,0,-d*18),n=12,r2=.19)
                    ball(3.31*d,-1.7,5.1,3.4,2.33,.98,cream)
                    ring(3.6*d,1.55,5.4,1.5,.31,dark,arc=145,start=198)
                    for k in range(3): pipe([(5*d,-1.45,6),(d*10,-2.4+k*1.32,6)],.097,cream)
                    for k in range(2): ball(d*(1.2+k*2.3),5.5,4,.85,2.44,.49,cloth,(0,0,d*-17))
                ball(0,-.88,6.2,1.24,.85,.77,cloth)
        with at(s*49,31,-19):
            pipe([(0,0,0),(0,9,0)],.34,gold)
            cyl(0,0,0,4.8,6,cream,.21,(-90,0,0),n=12,r2=2.5)
            ball(0,-2.85,0,2,1.5,2,bulb)
        yarn=paintchip('da3853' if s<0 else '369cab',emit=.16,bump=.4)
        with at(s*31,1,-15):
            ball(0,0,0,6,6,6,yarn)
            for i in range(26):
                ring(0,0,0,6,.36,yarn,(0,80+(i%9-4)*6,(i//9)*60))
            pipe([(0,-5,3),(s*4,-6,3),(s*9,-6,4),(s*10,-2,4)],.4,yarn,smooth=True)

def lava():
    box(0,12,-64,135,60,3,walnut,.32)
    for s in (-1,1):
        for j,m in enumerate((red,light,gold,bulb,cream)):
            ring(s*48,13,-60,12+j*2,.91,m)
        with at(s*32,15,-26):
            for y,r,r2,h,m in [(-17,10,6,9,gold),(-9,6,9,7,trim),(-4,9,9.5,3,gold),(6,9.3,5,17,paintchip('7e1727',.24,.16,.32)),(16.5,5,4.2,4,gold)]:
                cyl(0,y,0,r,h,m,.31,(-90,0,0),r2=r2)
            for y,r in [(-2.45,9.5),(14.5,5.2),(-14,7.8)]: ring(0,y,0,r,.32,bulb,(-90,0,0))
            for d in (-1,1): pipe([(8.42*d,-2,4),(4.6*d,14.4,2.3)],.19,cream)
        for x in range(4):
            ball(s*(12+x*14),33,-19,2.5,2.5,2.5,bulb)
        for k in range(10):
            box(s*(7+k*6),-1,-38,5.98,15,6,paintchip('cb4727',bump=.14),2)

def space():
    stars = [paintchip(s,emit=1.2) for s in ('647ebd','88b2ed','ffe6bd')]
    for i in range(430):
        r = rand.uniform(.037,.18)
        ball(rand.uniform(-65,65),rand.uniform(-6,37),-65,r,r,r,rand.choice(stars))
    gas=paint('bands',lambda nt:ramp(nt,[(.24,rgb('352553')),(.38,rgb('a64250')),(.47,rgb('ed894b')),(.51,rgb('ffcc95')),(.56,rgb('d35832')),(.7,rgb('311d53'))],noise(nt,.13,4,.19,(.36,5,.36))),.55)
    with at(-32,19,-38,angle=17):
        ball(0,0,0,12,12,12,gas)
        for j in range(14): ring(0,0,0,14+j*.46,.21,cream if j%3 else gold,(-77,0,0))
    with at(32,19,-32,angle=-18):
        ball(0,0,-18,10,10,10,paintchip('7591c4',bump=.74))
        for d in (-1,1):
            box(d*12,0,0,16,.79,.9,steel)
            for i in range(3):
                box(d*(8+i*5),0,1,4.96,11.4,1,steel)
                for j in range(4): box(d*(8+i*5),j*2.73-4.1,1.58,4.5,2.52,.32,paintchip('184592',.54,.15,.21))
        cyl(0,0,0,4.6,13,cream,.68,(90,0,0))
        for y in (-5,-3,3,5): ring(0,y,0,4.6,.42,trim,(90,0,0))
        ball(0,5,1,3.95,4.7,4,steel)
        disc(3,4,trim)
        disc(2.5,4.5,light)
    for s in (-1,1):
        for i in range(4):
            box(s*(12+i*13),-2,-31,12.9,9,4,body,.51)
            for k in range(4): strips(s*(8+i*13+k*2.8),-.4,-28,1.94,.97,light if k%3 else bulb)
        for k in range(3):
            pipe([(s*(43+k*1.5),37,-12),(s*(60+k*1.5),18,-12),(s*(60+k*1.5),0,-12)],.64,steel if k!=1 else light)

def startup():
    for j in range(3):
        for i in range(25):
            x=(i-12)*5.8+rand.uniform(-2.2,2.2)
            y=rand.uniform(0,33)-j*6
            z=-67+j*17
            w=rand.uniform(3,6)
            with at(x,y,z,turn=34,tilt=-13):
                box(0,-21,0,w,42,w,body,.12)
                box(0,-.19,0,w,.36,w,light,.09)
                if j==2:
                    box(0,-9,w*.51,.45,17,.19,light,.08)
                    for k in range(3): box(0,k*4+3,0,w*.54,w*.54,w*.54,steel if k%2 else body,.12)
    for s in (-1,1):
        with at(s*31,20,-14,tilt=-24,turn=41):
            box(0,0,0,11,11,11,body,.33)
            for d in (-1,1):
                for k in (-1,1):
                    for a in range(3):
                        size=[.32]*3
                        pos=[d*5.5,k*5.5]
                        pos.insert(a,0)
                        size[a]=11
                        box(*pos,*size,bulb,.12)
            box(0,0,5.6,6.8,6.8,.4,light,.12)
            box(-5.6,0,0,.4,6.8,6.8,light,.12)
            box(0,5.6,0,6.8,.4,6.8,light,.12)
        for i in range(3): can(s*(19+i*15),35,-5,light)



def televisions(scary):
    for s in (-1,1):
        for j in range(4):
            for i in range(3):
                with at(s*(9+i*23),-7+j*17,-48):
                    box(0,0,0,22.88,16.96,7,walnut if scary else body,1.12)
                    box(-1.6,0,3,17.62,14.82,5,trim,2.3)
                    box(-1.6,0,4,16.63,13.7,5,dark,2.3)
                    strips(8.83,4,4,1.38,.43,bulb)
                    for k in range(4): strips(8.8,-5+k,4,2.9,.24,dark)
        with at(s*32,18,-30):
            if scary:
                for d in (-1,1):
                    pipe([(0,8,0),(d*7,16,0)],.16,steel)
                    ball(d*7,16,0,.5,.5,.5,steel)
            box(0,0,0,31,22,7,walnut if scary else trim,2.3)
            box(-s*2,0,2,24.8,20.4,6,gold if scary else light,2.22)
            box(-s*2,0,3,24,19.8,6,dark,2.22)
            box(-s*2,0,4,22.6,18.3,5.7,paintchip('30443e' if scary else '150d45',.22,.22,.17),2.12)
            for y in (5,.5):
                cyl(s*12.3,y,4,2,2,steel,.24)
                box(s*12.3,y,5,3.6,.58,.41,dark,.18,(0,0,rand.uniform(0,100)))
            for i in range(5): strips(s*12.3,-3.3-i,4,3.78,.36,dark)
            strips(s*12.3,8.4,4,1.42,.6,bulb)
        if scary:
            for i in range(5):
                pipe([(s*60,37,-11),(s*(45-i),22+i*4,-12),(s*(27+i),27-i,-11),(s*13,39,-12)],.23,dark,smooth=True)
            can(s*47,33,-13,light)
            for x in (15,44,61):
                with at(s*x,31,-15):
                    for i in range(7):
                        pipe([(0,0,0),(9*cos(i*pi/3),9*sin(i*pi/3),0)],.047,steel)
                    for j in (2,4.2,7):
                        pipe([(j*cos(i*pi/3),j*sin(i*pi/3),0) for i in range(6)],.052,steel,closed=True)
        else:
            with at(s*31,-1,-19,angle=s*-24):
                cyl(0,2,0,1.16,9,steel,.27,(90,0,0))
                ball(0,6,0,3.4,3.4,3.4,red)
                ring(0,-1,0,4,.61,bulb,(76,0,0))
            for i in range(3):
                cyl(s*(10+4*i),-3,-19,1.93,2,light if i%2 else bulb,.46,(65,0,0))

def haunted(): televisions(True)
def arcade():
    televisions(False)
    truss()
    for s in (-1,1):
        for i in range(29):
            x,y=rand.uniform(1,64)*s,rand.uniform(-16,-9)
            with at(x,y,14-(y+13)*4.02,tilt=-76):
                if i%2: star(0,0,0,1.23,bulb if i%3 else light)
                else: ring(0,0,0,1.35,.14,light if i%3 else bulb)

def pinball():
    box(0,13,-62,150,60,2,body)
    for i in range(100): star(rand.uniform(-65,65),rand.uniform(-7,36),-58,rand.uniform(.3,1.5),cream,4)
    for s in (-1,1):
        for j,m in enumerate((red,light,cream,bulb,steel)):
            pipe([(s*(60-j*1.9),-8,-51),(s*(60-j*1.9),28,-51),(s*35,34-j*1.1,-51),(s*8,32-j*1.1,-51)],.84,m,smooth=True)
        for x,y,r in [(32,18,1),(16,7,.55),(51,30,.52)]:
            with at(s*x,y,-32,scale=r):
                for i,(a,m) in enumerate([(11,trim),(10.6,bulb),(10,red),(9.2,cream),(8.4,red),(7.2,light),(6.6,red)]):
                    disc(a,i*.53,m,1.21)
                star(0,0,4,5.42,bulb)
                for i in orbit(9.7,18): ball(0,0,2,.38,.38,.36,light)
        with at(s*38,4,-21,angle=s*22):
            cyl(-8*s,0,0,3.4,16,red,.5,(0,-90*s,0),r2=1.64)
            ball(0,0,0,3.4,3.4,3.4,red)
            ball(-16*s,0,0,1.64,1.64,1.64,red)
            pipe([(0,0,3.15),(-16*s,0,1.59)],1,cream)
            disc(1.7,3.9,steel)
        ball(s*23,9,-18,3.5,3.5,3.5,paintchip('eeeeff',.93,.12))
        for i in range(4): can(s*(9+i*9),34,-6,bulb)

def neon():
    with at(-31,23,-74):
        disc(11,0,paintchip('ff5361',emit=1.8))
        for i in range(9): strips(0,-i*1.22,.62,23,.2+.118*i,paintchip('591c58',emit=.64))
    windows=[light,bulb,paintchip('ffad43',emit=1.4),paintchip('7566cf',emit=.68)]
    for j in range(3):
        for i in range(-9,10):
            x=7.5*i+rand.uniform(-2,2)
            z=-67+j*16
            y=rand.uniform(10,31)-j*6
            if abs(x+31)<14: y-=10
            w=rand.uniform(6,10)
            with at(x,y,z):
                box(0,-21,0,w,42,5,body if not j else dark,.12)
                box(0,0,0,w*.62,2.5,4,trim,.17)
                if i%2:
                    strips(.8,2,1,.19,6,steel)
                    strips(.8,5,1,.33,.35,light)
                m=rand.choice(windows)
                if j: strips(-w*.47,-17,2.9,.24,34,m)
                for k in range(15):
                    for h in range(3):
                        if rand.random()<.43: strips((h-1)*1.89,-2-k*2.04,2.74,1.15,.84,m)
    with at(33,16,-23):
        box(0,0,0,17,30,4,dark,.8)
        for d in (-1,1):
            strips(d*7.9,0,2.3,.37,29,light)
            strips(0,d*14.4,2.3,16,.37,light)
        ring(0,6,2.6,4.68,.38,bulb)
        pipe([(-6,3,3),(-3,3,3),(0,9,3),(2,6,3),(6,6,3)],.31,light)
        for i in range(3): pipe([(-5,-1-i*3,3),(0,-5-i*3,3),(5,-1-i*3,3)],.42,bulb)
    for y,m in ((5,trim),(4,bulb),(2,dark),(1,light)):
        box(0,y,-16,139,1.16,2,m,.12)
    for i in range(17): box((i-8)*8,3,-15,7.9,.68,.38,trim,.06,(0,0,20))

def wizard():
    books=[paintchip(c,.08,.55,0,.16) for c in ('743725','942638','2d4559','2b7963','644587','bd6931')]
    for s in (-1,1):
        for j in range(5):
            for i in range(28):
                x=s*(i*2.34+1)
                h=rand.uniform(4.5,8)
                y=-5+j*9
                with at(x,y,-51):
                    box(0,h*.5,0,2.26,h,3,rand.choice(books),.41)
                    for k in (.52,h-.54): strips(0,k,1.59,1.91,.22,gold)
            box(32*s,-5+j*9,-50,65,1,5,walnut,.16)
        for x in (11,51):
            with at(x*s,0,-44):
                cyl(0,13,0,3.34,53,walnut,.32,(90,0,0),n=12)
                for y in (1,3,22,23,33,35): ring(0,y,0,3.42,.51,gold,(90,0,0))
        with at(s*31,18,-34):
            ring(0,0,0,14,.88,gold)
            disc(13.7,0,dark)
            for i in orbit(12.6,24):
                star(0,0,1,.74,gold,4)
            for r in (10.8,11.42,5.5): ring(0,0,1,r,.15,light)
            for i in orbit(9,8):
                pipe([(0,0,1),(-6.5,4.6,1),(-6.5,-4.6,1)],.14,gold,closed=True)
            ball(0,0,1,4.72,4.72,4.72,paintchip('9634d5',.25,.13,.24,.24))
            star(0,0,5.65,2.28,bulb,4)
        for i in range(5):
            box(s*34,-4+i*1.22,-18,14,1.24,4,rand.choice(books),.34,(0,rand.uniform(-24,24),0))

def jukebox():
    velvet=paintchip('671640',.12,.59,.04,.2)
    for i in range(-17,18): cyl(i*4,13,-57,2.59,57,velvet,.14,(90,0,0))
    for s in (-1,1):
        with at(s*32,17,-31):
            box(0,-9,0,30,24,4,walnut,1)
            disc(15,0,walnut,4)
            for j,m in enumerate((gold,light,cream,bulb,gold)):
                r=14.42-1.18*j
                ring(0,0,2.72,r,.61,m,arc=180)
                for d in (-1,1): pipe([(d*r,0,2.72),(d*r,-23,2.72)],.61,m)
            disc(9.1,2.6,dark)
            for i in range(11): ring(0,0,3,4+i*.41,.12,trim)
            disc(3.43,3.16,light)
            star(0,0,3.7,2.24,gold)
            for i in range(-5,6):
                box(i*1.6,-14,3,1.38,8,1,gold,.37)
                strips(i*1.6,-14,3.6,.56,6,bulb)
            box(0,-8.7,4,26,3,3,gold,.71)
            for i in range(-6,7): ball(i*1.76,-8.7,5.6,.63,.63,.58,bulb if i%2 else light)
        with at(s*51,31,-22):
            for i in range(7):
                a=(i-3)*1.66
                pipe([(0,7,0),(a,0,0),(a,-2,0)],.19,gold)
                ball(a,-2,0,.51,1.13,.54,bulb)

for name in selected or palette: render(name)
