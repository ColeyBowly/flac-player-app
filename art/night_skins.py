"""Six scenes for make_skins.py. Each moving piece keeps its pivot on the crest canvas."""
from math import sin, cos, pi

def studio():
    reset()
    global black, steel, gold, ivory, red, amber, ice, plum
    black = mat('bakelite', (.009,.008,.014), .22, .37)
    steel = mat('nickel', (.46,.52,.6), .91, .22)
    gold = mat('brass', (.73,.39,.097), .84, .27, .045, 4)
    ivory = mat('cream', (.8,.68,.44), .1, .34, coat=.25)
    red = mat('cherry', (.65,.016,.023), .22,.24, coat=.6)
    amber = mat('lamp', (1,.31,.025), .22,.18, emit=.85, coat=.5)
    ice = mat('mint', (.02,.87,.75), .15,.23, emit=.8, coat=.4)
    plum = mat('berry', (.72,.012,.25), .32,.25, emit=.7, coat=.45)

def label(text, x,y,z,h,m):
    c=bpy.data.curves.new('type','FONT'); c.body=text; c.size=h; c.align_x='CENTER'; c.align_y='CENTER'; c.extrude=.012
    o=bpy.data.objects.new('type',c); bpy.context.scene.collection.objects.link(o); o.matrix_world=place(x,y,z); c.materials.append(m)

def radial(x,y,z,r,count,draw,offset=0):
    base=M[0]
    for i in range(count):
        a=offset+i*360/count; M[0]=base @ Matrix.Translation((x+r*cos(rad(a)),y+r*sin(rad(a)),z)) @ Matrix.Rotation(rad(a),4,'Z'); draw(i)
    M[0]=base

def star(x,y,z,r,m,n=5):
    bm=bmesh.new(); p=[]
    for i in range(2*n):
        a=i*pi/n; d=r*(.445 if i%2 else 1); p.append(bm.verts.new((-d*sin(a),d*cos(a),0)))
    for i in range(2*n):
        if not i: c=bm.verts.new((0,0,.23*r))
        bm.faces.new((c,p[i],p[(i+1)%(2*n)]))
    bm.transform(place(x,y,z)); add(bm,m,smooth=False)

def rail(L,y,z,r,m): pipe([(-L/2,y,z),(L/2,y,z)],r,m)
def keycap(base,trim,face,r=.85):
    slab(0,0,0,5.86,4.46,1.05,r,base,.24); slab(0,0,.48,5.43,4.03,.68,r*.83,trim,.17)
    slab(0,0,.85,4.94,3.54,.65,r*.7,face,.23)
def night(parts, light={}):
    for part in PARTS:
        rnd.seed(7); studio(); parts(part)
        if part=='frame': shoot(part,800,512,2,**light)
        elif part=='bg': shoot(part,1920,1080,1,key=.58,fill=.22,world=.48)
        elif part=='thumb': shoot(part,30,30,5,**light)
        elif part=='key': shoot(part,60,46,4,**light)
        else: shoot(part,**CR,**light)

def cassette(p):
    shell=mat('graphite',(.039,.044,.049),.57,.34,.09,4)
    rust=mat('tangerine',(.84,.094,.009),.2,.33)
    teal=mat('pool',(.012,.29,.27),.26,.33)
    def hub():
        cyl(0,0,0,1.33,.5,black); ring(0,0,.24,1.08,.21,ivory)
        radial(0,0,.33,.82,6,lambda i: box(0,0,0,.48,.29,.3,ivory,.06))
        cyl(0,0,.32,.42,.3,steel); cyl(0,0,.46,.25,.1,black,.02)
    def screw(x,y,z,r):
        cyl(x,y,z,r,.2,steel,.05); box(x,y,z+.1,r*1.65,r*.34,.08,black,.02,(0,0,42))
    if p=='crest':
        slab(0,1.25,0,36,10.6,2.2,.8,shell,.42)
        for s in (-1,1):
            x=s*13.8
            slab(x,1.25,1.05,7.45,9.6,.55,.55,black)
            slab(x,2.95,1.35,6.86,5.18,.46,.46,steel)
            slab(x,2.95,1.59,6.37,4.64,.32,.32,mat('vu',(1,.61,.2),.1,.46,emit=.42))
            for i in range(21):
                a=rad(40+5*i); box(x+3.38*cos(a),1.1+3.38*sin(a),1.78,.62 if i%4==0 else .29,.097,.05,red if i<6 else black,.01,(0,0,40+5*i))
            ring(x,1.1,1.78,3.01,.054,black,arc=100,start=40); label('VU',x,2.56,1.78,.74,black)
            for j in range(4): box(x,-.58-j*.72,1.38,5.8,.31,.29,steel if j==0 else shell,.11)
            for i in range(5): box(x-2.35+1.18*i,-.58,1.59,.7,.23,.08,amber if i<4 else red,.03)
            for y in (5.98,-3.48): screw(x+s*3.52,y,1.27,.25)
        slab(0,1.65,1.22,19.8,12.42,1.6,.8,black,.35); slab(0,1.65,2,19.36,11.95,.43,.64,shell)
        slab(0,2.38,2.23,18.39,9.18,.3,.6,ivory)
        for j,m in enumerate((rust,amber,teal)): box(0,3.25-j*.86,2.41,18.33,.88,.1,m,.025)
        slab(0,2.2,2.59,14.87,5.97,.39,2.7,black)
        slab(0,2.2,2.8,14.14,5.28,.13,2.52,mat('window',(.17,.112,.074),.65,.32))
        for s in (-1,1):
            for y in (-3.83,7.1): screw(s*9,y,2.48,.29)
            cyl(s*7.91,-1.33,2.47,.46,.13,black,.05)
        for i in range(11): box((i-5)*.32,2.2,2.94,.07,.55 if i%5==0 else .25,.1,ivory,.015)
        label('A',-7.88,5.96,2.46,1.55,black); label('C  9 0',7.17,5.96,2.46,1.01,black)
        for y in (5.61,6.24): box(-.42,y,2.42,12.05,.074,.044,shell,.01)
        slab(0,-2.97,2.5,13.72,2.85,.66,.44,black); slab(0,-2.97,2.86,13.3,2.47,.32,.4,shell)
        for i in range(33): box((i-16)*.35,-2.98,3.05,.15,1.96,.12,black,.04)
        for x in (-5,-2.6,2.6,5): cyl(x,-3.08,3.15,.64,.17,steel,.06); cyl(x,-3.08,3.26,.45,.18,black,.06)
    if p in ('hub','thumb'): hub()
    if p=='key':
        keycap(black,steel,mat('key',(.052,.059,.065),.26,.44),.48)
        for i in range(3): box(0,-1.33+i*.13,1.18,3.95,.064,.06,shell,.014)
        box(0,1.39,1.2,3.94,.14,.08,rust,.02)
    if p=='frame':
        def side(L,i):
            box(0,3.2,0,L,6.1,1.4,shell,0); rail(L,.39,.68,.32,steel); rail(L,5.91,.72,.45,black)
            for j,c in enumerate((teal,amber,rust)): box(0,4.3+j*.36,.76,L,.37,.15,c,0)
        def module(i):
            slab(0,2.47,.71,9.42,3.07,.42,.29,black)
            for j in range(10): box((j-4.5)*.85,2.46,.93,.49,2.82,.63,shell,.13)
        def corner():
            slab(0,0,.24,6.38,6.38,1.9,.74,shell,.36); cyl(0,0,1.17,2.47,.46,black)
            for i,m in enumerate((rust,amber,teal)): ring(0,0,1.42,2.06-i*.32,.14,m)
            screw(0,0,1.43,1.09)
        edges(side,module,corner)
    if p=='bg':
        plane(wood('walnut',(.026,.009,.005),(.17,.062,.027),0,.068),-3)
        for i in (-1,1):
            M[0]=Matrix()
            M[0]=place(i*71,i*22,-2,(0,0,22),(9,9,9)); cyl(0,0,0,4.8,.15,black)
            for j in range(30): ring(0,0,.09,1.49+j*.11,.054,shell if j%6 else black)
            hub()
        M[0]=Matrix()
        for i,m in enumerate((teal,amber,rust)): pipe([(-105,46-i*4,15),(-21,46-i*4,15),(6,13-i*4,15),(37,-43-i*4,15),(105,-43-i*4,15)],1.9,m,smooth=True)

MORE['cassette']=lambda: night(cassette)

def pinball(p):
    blue=mat('cobalt',(.015,.052,.21),.45,.24,coat=.6)
    lemon=mat('sun',(.95,.57,.027),.1,.26,emit=.45)
    def bumper(x,y,z,m):
        cyl(x,y,z,2.13,.85,black,.2); ring(x,y,z+.43,1.83,.24,steel); cyl(x,y,z+.66,1.67,.73,m,.23)
        ring(x,y,z+1.02,1.34,.13,ivory); ball(x,y,z+1,.99,.99,.23,red); star(x,y,z+1.24,.88,lemon)
    def bulb(x,y,z):
        cyl(x,y,z,.52,.4,gold); ball(x,y,z+.24,.39,.39,.4,lemon)
    def arrow(x,y,z,d,m):
        for i in (-1,1): box(x+i*.47,y,z,1.25,.41,.3,m,.09,(0,0,-i*31*d))
    if p=='crest':
        slab(0,1.56,0,29.6,11.72,1.9,3.4,red,.5); slab(0,1.56,.89,28.96,11.09,1,3.12,steel,.32)
        slab(0,1.56,1.41,27.66,9.97,.52,2.8,blue,.15)
        for s in (-1,1):
            for j in range(2):
                r=2.48-j*.91; x=s*10.65; y=3.28
                ring(x,y,1.9,r,.22,steel,arc=180,start=0)
                for t in (-1,1): pipe([(x+t*r,y,1.9),(x+t*r,-1.17,1.9),(x+t*r-s*1.4,-2.5,1.9)],.21,steel,smooth=True)
            for j in range(3): arrow(x,2.98-j*1.37,1.89,1,lemon if j==0 else red)
            for j in range(3): star(s*(2.96+1.3*j),5.55,1.77,.61,lemon)
            for i in range(4):
                x=s*(15+i*.96); y=3.6-i*1.25
                box(x,y,0,2.1,5.2,.95,red,.34,(0,0,-s*47))
                bulb(x+s*1.2,y+1.08,.6)
            bumper(s*5.72,2.28,2,red)
            for i in range(3): bulb(s*(7.97+i*.94),-2.68,2)
        bumper(0,4.66,2,lemon)
        for i in range(3): arrow(0,1.41-i*1.43,1.83,1,ice)
    if p in ('batl','batr'):
        s=-1 if p=='batl' else 1
        M[0]=place(5.83*s,-1.18,0,(0,0,s*25))
        for z,r,m in [(0,.93,red),(.47,.7,ivory)]:
            pipe([(0,0,z),(-s*4.47,0,z)],r,m,taper=lambda t:1-.39*t)
            for x,f in [(0,1),(-s*4.47,.61)]: ball(x,0,z,r*f,r*f,r*f,m)
        cyl(0,0,1.14,.43,.24,steel); cyl(0,0,1.28,.19,.08,black,.02)
    if p=='marble': ball(0,0,0,.78,.78,.78,steel); ball(-.25,.33,.64,.22,.15,.07,ivory)
    if p=='frame':
        def side(L,i):
            box(0,3.2,.12,L,6.13,1.1,blue,0)
            for y,r,m in [(.46,.43,steel),(1.12,.26,red),(5.08,.3,red),(5.86,.5,steel)]: rail(L,y,.71,r,m)
        def module(i):
            for s in (-1,1):
                bulb(s*3.95,3.08,.88)
                for j in range(2):
                    for d in (-1,1): box(s*(1.67+j*1.22),3.1+d*.75,.77,.62,1.97,.43,lemon if j else red,.13,(0,0,d*s*35))
            star(0,3.06,.8,1.39,ivory)
        def corner():
            slab(0,0,0,6.4,6.4,2,1.34,red,.36); ring(0,0,.98,2.79,.21,steel); bumper(0,0,1.1,lemon)
        edges(side,module,corner)
    if p=='key':
        keycap(blue,red,mat('insert',(.93,.61,.11),.13,.34,coat=.3),1.24)
        for s in (-1,1): star(2.16*s,0,1.18,.26,red)
    if p=='thumb': M[0]=place(0,0,0,s=(.66,)*3); bumper(0,0,0,red)
    if p=='bg':
        plane(blue,-3)
        for i in range(160):
            x,y=rnd.uniform(-100,100),rnd.uniform(-55,55)
            star(x,y,-2.85,rnd.uniform(.3,2.4),ivory if i%3 else lemon,4)
        for s in (-1,1):
            for i,c in enumerate((red,ivory,blue,lemon,red)): ring(s*78,s*48,0,32+i*4,2,c)
            M[0]=place(s*78,s*48,0,s=(8,)*3); bumper(0,0,0,red); M[0]=Matrix()

MORE['pinball']=lambda: night(pinball)


def submarine(p):
    hull=mat('enamel',(.84,.32,.018),.44,.32,.095,2.8,coat=.36)
    sea=mat('patina',(.021,.117,.118),.62,.36,.17,2.6)
    port=mat('depth',(.003,.09,.145),.32,.17,emit=.2,coat=.42)
    def hatch(x,y,z,r):
        cyl(x,y,z,r,.83,sea,.15); ring(x,y,z+.44,r*.82,r*.164,gold)
        radial(x,y,z+.44+r*.15,r*.82,12,lambda i: cyl(0,0,0,.076*r,.19,steel,.04,n=6))
        ball(x,y,z+.48,r*.68,r*.68,r*.31,port)
        ring(x,y,z+.5+r*.175,r*.491,r*.038,ice,arc=43,start=98)
    def dial(x):
        y=.5
        cyl(x,y,3,2.31,.95,black); ring(x,y,3.54,1.99,.26,gold); cyl(x,y,3.55,1.78,.2,ivory)
        ring(x,y,3.68,1.37,.16,red,arc=52,start=-20)
        for j in range(17):
            a=rad(220-j*16.25); box(x+1.34*cos(a),y+1.34*sin(a),3.74,.47 if j%4==0 else .21,.107,.08,black,.02,(0,0,220-j*16.25))
        label('m' if x<0 else 'bar',x,-.36,3.71,.52,black)
    if p=='crest':
        ball(0,.38,-.26,14.6,4.73,3.13,hull)
        for s in (-1,1):
            for j in range(2):
                x=s*(10.45+j*.68)
                ring(x,.42,0,3.23-j*.26,.14,gold,(0,90,0))
            for j in range(6): ball(s*(4.55+j*.86),2.89-.016*j*j,2.18,.17,.17,.15,steel)
            dial(s*7.14)
            pipe([(s*3.1,3.44,-.22),(s*3.45,5.48,-.4),(s*7,5.42,-.47),(s*8.2,3.54,-.4)],.21,gold,smooth=True)
            for y in (-1.83,-1.38,-.93): box(s*10.17,y,2.21,1.39,.21,.24,black,.09)
        for s in (-1,1): box(-13.09,1.76*s+.39,-.6,2.13,4.6,1.18,sea,.45,(0,0,s*28))
        pipe([(-16.45,.42,0),(-12,.42,0)],.43,gold)
        for y in (-1.24,2.09): ball(-15.48,y,0,.57,1.6,.63,gold,(0,0,-15))
        cyl(-15.47,.42,.45,.75,.8,sea); bolt(-15.47,.42,.89,.47,gold,black)
        for i in range(3): ball(12.25+i*.65,.65,1.65-i*.42,.24,.24,.23,ice)
        lathe(0,4.04,0,[(2.92,0),(2.82,.54),(1.46,1.3),(1.28,1.42),(1.23,1.81)],sea)
        lathe(0,5.48,0,[(1.45,0),(1.49,.22),(1.4,.51),(.76,.51),(.72,2.13)],gold)
        ball(0,7.58,0,.81,.79,.82,gold)
        hatch(0,.51,3.16,4.15)
    if p=='scope':
        pipe([(0,7.55,0),(2.69,7.55,0)],.72,gold)
        cyl(2.04,7.55,.12,1.23,1.39,sea,.17,(0,69,0))
        ring(2.69,7.55,.47,1.05,.17,gold,(0,60,0)); ball(2.79,7.55,.53,.97,.97,.52,ice,(0,60,0))
    if p=='thumb': hatch(0,0,0,1.39)
    if p=='key':
        keycap(sea,gold,mat('gauge',(.74,.61,.35),.15,.45),1.17)
        for s in (-1,1):
            for t in (-1,1): bolt(s*2.06,t*1.31,1.15,.157,gold,sea)
    if p=='frame':
        def side(L,i):
            box(0,3.19,0,L,6.13,.82,sea,0)
            for y,r,c in [(.6,.48,gold),(1.78,.39,steel),(3.34,.95,hull),(4.93,.41,gold),(5.89,.32,black)]: rail(L,y,.6,r,c)
        def module(i):
            slab(0,3.17,1.19,1.89,5.84,1.62,.46,sea,.29)
            for y in (1.18,5.03): bolt(0,y,2,.49,gold,black)
            for s in (-1,1): ring(s*1.64,3.34,.6,1,.18,gold,(0,90,0))
            ball(0,3.17,2,.44,.44,.26,ice)
        def corner(): slab(0,0,.31,6.4,6.4,2.11,.89,sea); hatch(0,0,1.4,3.03)
        edges(side,module,corner)
    if p=='bg':
        plane(glowmat('water',lambda nt:blend(nt,'MULTIPLY',ramp(nt,[(0,(.002,.009,.013)),(.61,(.003,.048,.073)),(1,(.017,.27,.28))],axis(nt,1,-54,54)),ramp(nt,[(.29,(.23,.3,.31)),(.68,(1,1,1))],noise(nt,.054,3,.3,(1,.17,1))))),-6)
        for i in range(47):
            x,y=rnd.uniform(-102,105),rnd.uniform(-18,46)
            r=rnd.uniform(.31,2.19)
            ring(x,y,0,r,.061,steel); ring(x,y,0,r*.78,.073,ice,arc=43,start=97)
        for i in range(64):
            x=rnd.uniform(-99,99); y=rnd.uniform(-62,-55); h=rnd.uniform(14,37)
            pipe([(x+sin(j)*2,y+h*j/6,1) for j in range(7)],rnd.uniform(.4,1.46),sea,smooth=True,taper=lambda t:1.08-t)

MORE['submarine']=lambda: night(submarine,dict(fillcol=(.31,.92,1)))


def jukebox(p):
    oak=wood('oxblood',(.022,.003,.01),(.19,.022,.052),1,.38,.31,.54)
    violet=mat('blacklight',(.36,.068,1),.18,.28,emit=.76)
    spirit=mat('spirit',(.3,.89,.68),.11,.32,emit=.36,coat=.24)
    def skull(x,y,z,r):
        base=M[0]; M[0]=place(x,y,z,s=(r,)*3)
        ball(0,.17,0,.93,.86,.59,ivory); ball(0,-.46,0,.66,.41,.41,ivory)
        for s in (-1,1):
            ball(s*.395,.14,.49,.304,.34,.092,black,(0,0,-s*21)); ball(s*.374,.12,.576,.107,.128,.05,ice)
            ball(s*.075,-.285,.433,.065,.13,.03,black,(0,0,s*16))
        for j in range(4): box((j-1.5)*.26,-.78,.22,.21,.37,.26,ivory,.076)
        M[0]=base
    def disc():
        cyl(0,0,0,3.74,.4,black); ring(0,0,.2,3.67,.052,steel)
        for j in range(8): ring(0,0,.21,1.47+j*.26,.043,mat('groove',(.048,.027,.069),.65,.25))
        for a in (19,199):
            for j in range(4): ring(0,0,.28,2.43+j*.25,.045,steel,arc=29,start=a)
        cyl(0,0,.22,1.39,.18,plum); ring(0,0,.32,1.13,.051,ivory); star(0,0,.33,.94,gold); cyl(0,0,.56,.247,.16,black)
    if p=='crest':
        for s in (-1,1):
            for j in range(4):
                x=s*(8.49+j*1.92); y=.85-j*.89
                slab(x,y,0,2.34,9.66-j*1.74,1.7,1.15,oak,.46)
                for k in (-1,1): box(x+k*.84,y,.89,.19,7.6-j*1.78,.26,gold,.078)
                for k in range(2): ring(x,y+3.6-j*.87-k*.53,1.09,.76,.109,gold,arc=180)
                pipe([(x,y-3.31+j*.86,1.02),(x,y+2.63-j*.86,1.02)],.47,ice if j%2==0 else violet)
                for k in (-1,1): cyl(x,y-.34+k*(3.02-j*.85),1,.68,.52,gold,.1,(90,0,0))
            for j in range(3): slab(s*(10.95-j*.1),-3.45-j*.39,1.2,9.66-j*.37,.48,.62,.22,gold if j==1 else black,.15)
        for j,(r,m) in enumerate([(7.5,oak),(6.82,gold),(6.35,violet),(5.73,black),(5.41,ice),(4.77,gold),(4.45,black)]):
            z=j*.28; cyl(0,1.02,z,r,.74,m,.25); box(0,-1.54,z+.025,r*2,5.12,.74,m,.22)
        for s in (-1,1):
            for j in range(4): ring(s*6.36,-2.19+j*.47,2.25,.76,.11,gold,arc=180)
            skull(s*6.38,.73,2.59,1.22)
        slab(0,-3.58,2.12,14.93,2.53,1.26,.54,oak,.22); slab(0,-3.48,2.8,13.98,1.85,.45,.53,gold)
        for j in range(17): box((j-8)*.76,-3.48,3.12,.666,1.26,.54,ivory if j%4 else plum,.14)
        for s in (-1,1):
            for j in range(3): ball(s*(1.63+j*.85),7.21-j*.32,2,.23,.23,.21,ivory)
        star(0,7.54,2.14,1.33,gold,4)
        box(0,-7.82,1.87,16,6,1,holdout(),0)
    if p=='record': M[0]=place(0,1.48,0); disc()
    if p=='hand':
        # Wisps trail off a floating hand reaching down to pinch the record by its rim.
        M[0]=place(0,0,0,(0,0,-17))
        ball(0,0,0,1.39,1.66,.62,spirit)
        for j in range(4):
            x=(j-1.5)*.61; h=2.66-abs(j-1)*.32
            pipe([(x*.88,-.58,0),(x*1.19,-1.67,.17),(x*1.08,-h,.38),(x*.86,-h,.72)],.34,spirit,smooth=True,taper=lambda t:1.12-.48*t)
            ball(x*.86,-h,.72,.22,.23,.22,spirit)
        pipe([(-.7,.31,0),(-1.94,-.48,.26),(-1.99,-1.4,.86),(-1.28,-1.74,.92)],.42,spirit,smooth=True,taper=lambda t:1.1-.49*t)
        for j in range(3):
            x=(j-1)*.69
            pipe([(x,.6,0),(x+.32,1.69,0),(x-.61,2.29,0),(x+.33,3.53-abs(x),0)],.65,spirit,smooth=True,taper=lambda t:1.1-t)
        ring(0,1.26,.11,1.14,.21,gold,(72,0,0)); ball(0,1.07,1.26,.48,.38,.25,plum)
    if p=='frame':
        def side(L,i):
            box(0,3.26,0,L,6.1,1.26,oak,0)
            for y,r,m in ((.48,.41,black),(1.12,.22,gold),(2.34,.66,violet),(3.98,.7,ice),(5.19,.23,gold),(5.83,.39,black)): rail(L,y,.79,r,m)
        def module(i):
            for j in (-1,1): ring(j*1.09,3.17,.64,1.77,.23,gold,(0,90,0))
            slab(0,3.2,1.23,1.91,5.81,1.31,.86,oak,.32)
            for y in (1.33,4.98): ball(0,y,1.92,.42,.42,.24,gold)
            star(0,3.17,1.89,1.09,ivory,4)
        def corner():
            slab(0,0,.44,6.4,6.4,1.86,1.43,oak,.36); cyl(0,0,1.43,2.75,.7,black)
            ring(0,0,1.76,2.56,.21,gold); ring(0,0,1.74,2.11,.14,violet); skull(0,0,2.21,1.82)
        edges(side,module,corner)
    if p=='key': keycap(oak,gold,mat('milk',(.52,.86,.71),.12,.32,coat=.4),1.39)
    if p=='thumb': M[0]=place(0,0,0,s=(.37,)*3); disc()
    if p=='bg':
        plane(wood('velvet',(.008,.002,.016),(.087,.009,.085),1,.022,.91,0),-3)
        for ix in range(-5,6):
            for iy in range(-3,4):
                x,y=ix*22,iy*23+(ix%2)*11.5
                for s in (-1,1): pipe([(x,y-11,-1),(x+s*4,y-3,-1),(x+s*12,y,-1),(x+s*4,y+3,-1),(x,y+11,-1)],.29,oak,smooth=True)
                star(x,y,0,2.49,gold,4)
        for s in (-1,1):
            M[0]=place(s*82,-s*42,1,(0,0,s*18),(7,)*3); disc(); M[0]=Matrix()

MORE['jukebox']=lambda: night(jukebox,dict(key=.85,fillcol=(.31,1,.84)))


def neon(p):
    indigo=mat('steel blue',(.014,.021,.076),.57,.33)
    lilac=mat('uv',(.218,.047,.84),.34,.24,emit=.7)
    pink=mat('pink',(.93,.013,.168),.09,.24,emit=1.1)
    mint=mat('cyan',(.01,.51,.83),.24,.24,emit=1)
    def saturn(x,y,z,r):
        ball(x,y,z,r*.73,r*.73,r*.73,plum)
        ring(x,y,z+.22,r,.079*r,ice,(66,0,24))
        ring(x,y,z+.21,r*1.25,.046*r,ice,(66,0,24))
        ring(x,y,z+.63*r,.52*r,.062*r,ivory,arc=49,start=84)
    def skyline(back):
        for j in range(-6,7):
            x=j*3+(-1 if back else .42); y=-2.34; h=(6.6,8.1,9.3,10.35,7.88,5.3,4.1,5.3,8.67,7.37,10.28,8.12,6.45)[j+6]-(0 if back else rnd.uniform(1.7,3.85))
            z=-.42 if back else 1.1; w=rnd.uniform(2.79,3.28); m=rnd.choice((mint,lilac,pink,amber))
            box(x,y+h*.5,z,w,h,1.39,indigo if back else black,.18)
            box(x,y+h,z,w*.76,.62,.92,indigo,.1)
            if j%3:
                pipe([(x-.58,y+h,z),(x-.58,y+h+1.28,z)],.066,steel)
                ball(x-.58,y+h+1.28,z,.146,.15,.14,pink)
            box(x-w*.43,y+h*.5,z+.7,.113,h-.21,.14,m,.033)
            for k in range(int(h/.73)-1):
                for l in range(3):
                    if rnd.random()>.36: box(x+(l-1)*.64,y+h-.64-k*.73,z+.72,.42,.32,.093,m if rnd.random()>.13 else ivory,.03)
    if p=='crest':
        cyl(0,4.44,-2.6,4.4,.22,glowmat('sunset',lambda nt:ramp(nt,[(0,(.51,.002,.4)),(.47,(1,.019,.165)),(1,(1,.54,.081))],axis(nt,1,0,9))))
        for j in range(6): box(0,1+j*.815,-2.41,2*math.sqrt(4.4**2-(3.44-j*.815)**2),.43-j*.061,.1,black,0)
        skyline(True); skyline(False)
        for s in (-1,1):
            x=s*10.64
            slab(x,2.63,2.34,5.49,7.34,.83,.65,lilac if s>0 else pink)
            slab(x,2.63,2.75,5.12,6.93,.46,.55,indigo)
            if s<0:
                saturn(x,3.41,3.11,1.91)
                for k in range(3): star(x+(k-1)*1.25,.48,3.08,.44,ice,4)
            else:
                for k,c in enumerate('LUX'): label(c,x,4.74-k*2.09,3.1,2.72,ice if k!=1 else pink)
                for k in (-1,1): box(x+k*1.84,2.63,3.1,.122,5.87,.1,pink,.037)
            for k in range(3):
                pipe([(x+s*1.76,5.21+k*.37,1),(x+s*4.71,1.8+k*.32,1),(x+s*7.4,4.28+k*.37,1)],.083,black,smooth=True)
        slab(0,-2.93,2.32,40.8,2.18,1.44,.71,indigo,.32)
        for y in (-2.25,-3.59): rail(39.92,y,3.14,.113,mint)
        for j in range(-12,13): box(j*1.54,-2.94,3.08,1.17,.39,.23,black if j%4 else pink,.068)
    if p=='train':
        slab(0,-.7,0,10.83,2.17,1.54,.88,steel,.42)
        slab(0,-.54,.83,10.35,1.35,.36,.58,indigo)
        for j in range(8): slab(-4.26+j*1.08,-.56,1.09,.83,.71,.21,.2,ice,.065)
        slab(4.46,-.59,1.03,1.22,.76,.26,.35,ivory)
        box(0,-1.39,.81,9.83,.19,.16,pink,.04)
        for x in (-3.94,3.94): cyl(x,-1.76,0,.46,.35,black)
    if p=='thumb': saturn(0,0,0,1.21)
    if p=='key':
        keycap(indigo,mint,mat('panel',(.026,.014,.071),.42,.41),.64)
        for s in (-1,1): box(s*1.33,-1.39,1.16,1.41,.089,.1,pink,.04)
    if p=='frame':
        def side(L,i):
            box(0,3.23,0,L,5.98,1.29,indigo,0)
            for y,r,m in ((.52,.33,black),(1.07,.13,mint),(4.93,.18,pink),(5.73,.42,black)): rail(L,y,.73,r,m)
        def module(i):
            slab(0,3.06,.89,9.36,3.09,1.1,.42,black)
            for j in range(3):
                for t in (-1,1): box(-2.97+j*1.58,3.06+t*.54,1.49,.47,1.62,.18,lilac if j==0 else pink,.09,(0,0,t*42))
            for j in range(5): box(1.65+j*.54,3.06,1.49,.28,2.08,.19,mint if j%2 else indigo,.08)
        def corner():
            slab(0,0,.12,6.4,6.4,1.8,1.1,indigo,.29); cyl(0,0,1.1,2.86,.44,black)
            ring(0,0,1.31,2.66,.13,lilac); saturn(0,0,1.52,2.05)
        edges(side,module,corner)
    if p=='bg':
        plane(glowmat('dusk',lambda nt:ramp(nt,[(0,(.009,.008,.049)),(.55,(.13,.012,.18)),(1,(.002,.01,.03))],axis(nt,1,-54,54))),-18)
        cyl(-54,15,-15,31,.6,plum)
        for j in range(9):
            y=-6+j*3.3; box(-54,y,-14,2*math.sqrt(31**2-(y-15)**2),2.75-.26*j,.1,indigo,0)
        for i in range(2):
            M[0]=place(i*6,-37-i*14,0,s=(5.65,8.47,2)); skyline(i==0); M[0]=Matrix()
        for j in range(260):
            x,y=rnd.uniform(-100,100),rnd.uniform(-54,54)
            pipe([(x,y,8),(x+.61,y+2.17,8)],.046,mint if j%4 else pink)

MORE['neon']=lambda: night(neon,dict(key=.56,fill=.22,fillcol=(.48,.5,1),world=.51))


def wizard(p):
    timber=wood('rosewood',(.033,.008,.006),(.25,.076,.014),0,.28)
    berry=mat('leather',(.22,.012,.029),.1,.51,.22,3)
    nightblue=mat('binding',(.05,.023,.128),.17,.48,.11,4)
    feather=mat('down',(.278,.103,.028),.04,.76,.17,3)
    purple=mat('amethyst',(.271,.032,.49),.19,.24,coat=.62,emit=.34)
    mist=glowmat('ether',lambda nt:ramp(nt,[(.29,(.013,.003,.089)),(.46,(.076,.009,.34)),(.59,(.47,.09,.91)),(.73,(.27,.93,1))],noise(nt,.42,5,1.82)))
    def book(x,y,w,h,m):
        box(x,y,0,w,h,2.01,m,.28)
        for s in (-1,1):
            box(x,y+s*h*.41,0,w+.29,.19,2.24,m,.093)
            for j in range(2): box(x+s*(w*.5-.6-j*.32),y,1.02,.136,h*.78,.16,gold,.052)
        for j in range(-1,2): star(x+j*.96,y,1.03,.49 if j==0 else .29,gold,4)
    def candle(x,y):
        lathe(x,-3,0,[(1.28,0),(1.41,.22),(1.27,.56),(.6,.82),(.74,1.32),(1.06,1.47),(1.08,1.72)],gold)
        cyl(x,(y-1.43)/2,0,.81,y+1.43,ivory,.18,(90,0,0))
        for j in range(5):
            a=pi*(j+1)/6; h=rnd.uniform(.56,1.75); ball(x+.77*cos(a),y-h*.53,.77*sin(a),.184,h*.59,.23,ivory)
        pipe([(x,y,0),(x+.07,y+.62,0)],.086,black)
    if p=='crest':
        slab(0,-3.89,0,40.5,1.73,3.39,.79,timber,.46)
        for s in (-1,1):
            for y in (-3.55,-4.26): box(11*s,y,1.67,16.66,.11,.17,gold,.04)
            for i in range(4): star(s*(6+i*3.92),-3.89,1.83,.57,gold,4)
        book(-9.81,-2.21,9.44,1.52,berry); book(-10.34,-.64,8.97,1.53,nightblue)
        candle(-17.25,3.91); candle(17.21,2.44)
        lathe(0,-3.12,0,[(4.79,0),(4.85,.23),(4.46,.61),(3.23,.84),(2.72,1.23),(3.71,1.68),(4.15,2.21),(4.21,2.63)],gold)
        ball(0,2.65,0,4.91,4.91,4.91,mist)
        for s in (-1,1):
            pipe([(s*2.47,-2.54,2),(s*4.3,-1.49,2.99),(s*4.75,.12,2.63),(s*4.4,1.68,2.87)],.36,gold,smooth=True,taper=lambda t:1.2-t)
            ball(s*3.74,-1.39,3.05,.42,.52,.44,purple)
        ring(0,2.65,5.06,4.31,.115,ivory,arc=44,start=91)
        ball(-2.8,5.65,5.1,.51,.27,.1,ivory,(0,0,37)); star(3.42,5.49,5.1,.74,ice,4)
        book(10.58,-2.44,9.7,1.07,nightblue)
        slab(10.58,-1.05,.18,9.25,1.84,1.94,.41,ivory,.25)
        for y in (-1.51,-1.18): box(9.71,y,1.18,6.39,.06,.07,feather,.025)
        for x in (6.21,14.87): cyl(x,-1.04,1,.32,2.29,ivory,.11,(90,0,0))
    if p=='owl':
        M[0]=place(-10.24,.39,0)
        ball(0,2.48,0,2.87,2.78,1.94,feather); ball(0,1.96,1.32,2.08,1.93,1.26,ivory)
        for s in (-1,1):
            ball(s*2.58,2.27,.73,.97,2.24,1.07,feather,(0,0,s*19))
            for j in range(3): ball(s*(.77+.34*j),-.1,1.52,.21,.38,.39,gold)
        for row in range(3):
            for j in range(3-row%2): ball((j-1+row%2*.5)*.94,1+row*.57,2.53,.18,.31,.1,feather,(0,0,29))
        ball(0,5,0,3.29,2.56,2.05,feather)
        for s in (-1,1):
            spike((s*2.12,6,0),(s*.67,1,0),1.17,2.44,feather)
            ball(s*1.31,4.97,1.57,1.49,1.59,1,ivory)
            ring(s*1.31,4.99,2.58,1.27,.117,gold)
            ring(s*1.31,5.37,2.66,.86,.128,black,arc=124,start=208)
            for j in (-1,1): ball(s*(1.31+.76*j),5,2.66,.131,.151,.16,black)
            ball(s*1.39,4.18,2.42,.43,.18,.15,mat('rouge',(.83,.242,.113)))
        spike((0,4.71,2.65),(0,-1,.42),.46,1.17,amber)
    if p=='quill':
        M[0]=place(9,-.78,0,(0,0,-29))
        pipe([(0,0,0),(-.37,4.97,0),(.62,9.86,0)],.141,gold,smooth=True,taper=lambda t:1.04-.74*t)
        for s in (-1,1):
            for i in range(14):
                t=i/13; x=-.18+.68*t*t; y=2.36+t*6.94; w=(1-t)**.54*(1.26+sin(t*pi)*.64)
                pipe([(x,y,0),(x+s*w*.67,y+.32,0),(x+s*w,y+.88,0)],.29,ivory if i%5==0 else purple,smooth=True,taper=lambda t:1.12-t)
        spike((-.04,.93,0),(.05,-1,0),.29,1.27,gold)
    if p=='frame':
        def side(L,i):
            box(0,3.16,0,L,5.98,1.1,timber,0)
            for y,r,m in ((.53,.43,timber),(1.19,.14,gold),(5.01,.14,gold),(5.81,.49,timber)): rail(L,y,.62,r,m)
            box(0,3.09,.6,L,3.52,.39,nightblue,0)
        def module(i):
            star(0,3.11,.88,1.44,gold,4)
            for s in (-1,1):
                for j in range(2):
                    pipe([(s*.7,3.06,.87),(s*2.11,3.1+(-1)**j*1.51,.94),(s*3.68,3.12,.88)],.109,gold,smooth=True)
                ball(4.28*s,3.09,.94,.25,.25,.21,ivory)
        def corner():
            slab(0,0,.27,6.4,6.4,1.9,.92,timber,.25)
            star(0,0,1.38,3.09,gold,8); ring(0,0,1.93,1.69,.19,gold); ball(0,0,1.91,1.56,1.56,1,mist)
        edges(side,module,corner)
    if p=='key': keycap(timber,gold,wood('vellum',(.55,.33,.14),(.89,.72,.45),0,.56,.51),.79)
    if p=='thumb':
        cyl(0,0,0,1.34,.56,gold); ball(0,0,.22,1.17,1.17,.96,mist); star(-.52,.51,1.04,.37,ivory,4)
    if p=='bg':
        plane(wood('table',(.021,.005,.012),(.17,.044,.018),0,.056,.63),-5)
        for s in (-1,1):
            x,y=s*76,-s*38
            cyl(x,y,-4,32,.61,nightblue)
            for r in (19,23,28,30): ring(x,y,-3.3,r,.34,gold)
            radial(x,y,-3.13,25.5,20,lambda i: star(0,0,0,1.96,ivory,4))
            star(x,y,-3.01,21,gold,8); ball(x,y,.1,8,8,5,mist)
        for i in range(80): star(rnd.uniform(-95,95),rnd.uniform(-55,55),1,rnd.uniform(.3,1.45),gold,4)

MORE['wizard']=lambda: night(wizard,dict(keycol=(1,.83,.61),fillcol=(.67,.49,1)))
