# Kit's guitar, Sol's bass, Dex's drums and Rue's microphone. Run in Blender: gear.py -- <out.bin> [picture]
# Here x runs along the neck, y up across the strings, z out of the front.
import bpy,bmesh,sys,json,struct,gzip,numpy as np
from math import pi,cos,sin
from mathutils import Matrix,Vector
bpy.ops.wm.read_factory_settings(use_empty=True)
hx=lambda s:tuple(int(s[i:i+2],16) for i in(0,2,4))
MAT=dict(red=('c8202c',.28,0),dark=('17161b',.35,0),black=('0e0e12',.5,0),cream=('f3e6c8',.45,0),gold=('d9a53a',.25,1),chrome=('c9ced6',.16,1),maple=('c98d4e',.5,0),wood=('3c2219',.55,0),teal=('0f4a47',.25,0),mint=('8fd0ae',.35,0),orange=('f27a1a',.28,0),skin=('f2efe6',.6,0),brass=('dca94a',.22,1),violet=('4a1668',.3,0),grey=('5a5d66',.5,0),string=('e6e6ea',.3,1),yellow=('f6c52f',.35,0))
PART={}; cur=None
def add(bm,mat,smooth=35):
    me=bpy.data.meshes.new('m'); bmesh.ops.triangulate(bm,faces=bm.faces); bm.to_mesh(me); bm.free(); me.polygons.foreach_set('use_smooth',[True]*len(me.polygons)); me.set_sharp_from_angle(angle=smooth*pi/180)
    n=len(me.loops); co=np.zeros(len(me.vertices)*3); me.vertices.foreach_get('co',co); vi=np.zeros(n,int); me.loops.foreach_get('vertex_index',vi); nr=np.array([c.vector[:] for c in me.corner_normals])
    c,r,m=MAT[mat]; PART.setdefault(cur,[]).append((co.reshape(-1,3)[vi],nr,np.tile([*hx(c),0,int(r*255),int(m*255),0,0],(n,1))))
def spline(pts,k=8,closed=True):
    # a corner is a point with a third value; the rest is a smooth curve through the points
    out=[]; n=len(pts)
    for i in range(n if closed else n-1):
        p=[np.array(pts[(i+d)%n][:2],float) for d in(-1,0,1,2)]; a=p[1]*0 if len(pts[i])>2 else (p[2]-p[0])*.5; b=p[1]*0 if len(pts[(i+1)%n])>2 else (p[3]-p[1])*.5
        for t in np.arange(k)/k: h=(2*t**3-3*t*t+1,t**3-2*t*t+t,-2*t**3+3*t*t,t**3-t*t); out.append(h[0]*p[1]+h[1]*a+h[2]*p[2]+h[3]*b)
    return out
def plate(out,z0,z1,mat,bev=.006,seg=2,ang=35):
    bm=bmesh.new(); vs=[bm.verts.new((x,y,z0)) for x,y in out]; f=bm.faces.new(vs); 
    if f.normal.z>0 or sum(a[0]*b[1]-b[0]*a[1] for a,b in zip(out,out[1:]+out[:1]))>0: f.normal_flip()
    r=bmesh.ops.extrude_face_region(bm,geom=[f]); bmesh.ops.translate(bm,verts=[v for v in r['geom'] if isinstance(v,bmesh.types.BMVert)],vec=(0,0,z1-z0)); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if bev: e=[e for e in bm.edges if len(e.link_faces)==2 and abs(e.verts[0].co.z-e.verts[1].co.z)<1e-6]; bmesh.ops.bevel(bm,geom=e,offset=bev,segments=seg,profile=.6,affect='EDGES',clamp_overlap=True)
    add(bm,mat,ang)
def box(c,s,mat,bev=.003,rot=None):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=s,verts=bm.verts)
    if bev: bmesh.ops.bevel(bm,geom=bm.edges[:],offset=bev,segments=2,profile=.6,affect='EDGES',clamp_overlap=True)
    if rot: bm.transform(rot)
    bmesh.ops.translate(bm,vec=c,verts=bm.verts); add(bm,mat)
def turn(a,b,prof,mat,n=28,ang=35):
    # a turned shape: profile of (how far along a to b, radius)
    a,b=Vector(a),Vector(b); d=b-a; q=d.to_track_quat('Z','Y').to_matrix().to_4x4(); L=d.length; bm=bmesh.new(); R=[]
    for t,r in prof: R.append([bm.verts.new((r*cos(2*pi*i/n),r*sin(2*pi*i/n),t*L)) for i in range(n)] if r>1e-5 else [bm.verts.new((0,0,t*L))])
    for p,q_ in zip(R,R[1:]):
        for i in range(n):
            j=(i+1)%n; v=[p[i%len(p)],p[j%len(p)],q_[j%len(q_)],q_[i%len(q_)]]; u=[]; [u.append(x) for x in v if x not in u]
            if len(u)>2: bm.faces.new(u)
    for e in(R[0],R[-1]):
        if len(e)>1: bm.faces.new(e)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.transform(Matrix.Translation(a)@q); add(bm,mat,ang)
def rod(a,b,r,mat,n=10): turn(a,b,[(0,r),(1,r)],mat,n)
def strings(x0,x1,n,gap0,gap1,z0,z1,r):
    for i in range(n): k=i-(n-1)/2; rod((x0,k*gap0,z0),(x1,k*gap1,z1),r,'string',5)
def neck(x0,x1,w0,w1,z,mat,board,frets,dots):
    bm=bmesh.new(); S=[]
    for x,w in((x0,w0),(x1,w1)): S.append([bm.verts.new((x,w/2*cos(t),z-.004-.024*sin(t))) for t in np.linspace(0,pi,9)])
    for i in range(8): bm.faces.new((S[0][i],S[0][i+1],S[1][i+1],S[1][i]))
    for s in S: bm.faces.new(s)
    bm.faces.new((S[0][0],S[1][0],S[1][-1],S[0][-1])); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); add(bm,mat,50)
    plate([np.array(p) for p in((x0,-w0/2),(x1,-w1/2),(x1,w1/2),(x0,w0/2))],z-.005,z+.004,board,.0015,1)
    L=x1-BR
    for i in range(1,frets+1):
        x=x1-L*(1-2**(-i/12)); w=w0+(w1-w0)*(x-x0)/(x1-x0)
        if x>x0+.005: box((x,0,z+.0045),(.0035,w*.96,.003),'chrome',0)
        if i in(3,5,7,9,15,17): xm=x1-L*(1-2**(-(i-.5)/12)); plate([np.array((xm+.007*cos(t),.007*sin(t))) for t in np.linspace(0,2*pi,12)[:-1]],z+.003,z+.0055,dots,0)
# ---- Kit: a lightning-cut guitar
cur='guitar'; BR=-.09
body=spline([(-.27,.035),(-.335,.15,1),(-.20,.125),(-.07,.095),(.02,.13),(.17,.215,1),(.125,.10),(.115,.03),(.118,-.035),(.13,-.09),(.205,-.165,1),(.05,-.135),(-.07,-.115),(-.20,-.17),(-.37,-.235,1),(-.30,-.06)],9)
body=[np.array(p) for p in body]; c=np.array((-.08,-.01)); plate(body,-.030,.018,'red',.010,3); plate([c+(p-c)*.90 for p in body],.014,.0205,'cream',.002,1); plate([c+(p-c)*.84 for p in body],.016,.0225,'red',.002,1)
plate([np.array(p) for p in spline([(-.16,-.10),(-.02,-.085),(.10,-.07,1),(.115,-.026,1),(-.03,-.03),(-.14,-.035,1)],6)],.02,.0255,'dark',.0015,1)
neck(.04,.60,.056,.044,.036,'maple','wood',21,'cream')
plate([np.array(p) for p in spline([(.595,-.021,1),(.595,.021,1),(.64,.047),(.78,.078,1),(.745,.03),(.83,-.012,1),(.70,-.035),(.64,-.032)],6)],.006,.030,'red',.004,2); box((.598,0,.042),(.006,.046,.006),'cream',.001)
for i in range(6): x=.645+i*.021; y=.040+i*.0055; turn((x,y-.018,.03),(x,y-.018,.043),[(0,.006),(.8,.005),(1,.003)],'chrome',12); box((x,y+.012+i*.0015,.018),(.011,.02,.008),'chrome',.003)
for x in(-.045,.035): box((x,0,.027),(.032,.078,.012),'dark',.003); [box((x+d,0,.0335),(.006,.066,.003),'gold',.001) for d in(-.007,.007)]
box((BR,0,.029),(.022,.082,.012),'gold',.003); box((BR-.045,0,.027),(.016,.088,.010),'gold',.003); strings(BR-.045,.60,6,.0115,.0072,.036,.0455,.0011)
for p in((-.165,-.085),(-.215,-.105),(-.258,-.13)): turn((*p,.02),(*p,.04),[(0,.014),(.7,.013),(1,.010)],'gold',16)
rod((-.12,.07,.022),(-.19,-.01,.046),.0028,'chrome')
# ---- Sol: a long deco bass
cur='bass'; BR=-.14
body=spline([(-.36,.0),(-.33,.12),(-.20,.155),(-.08,.118),(.03,.135),(.17,.20),(.20,.165),(.13,.085),(.105,.03),(.105,-.03),(.12,-.08),(.155,-.13),(.11,-.165),(.02,-.135),(-.08,-.12),(-.20,-.16),(-.33,-.125)],8)
body=[np.array(p) for p in body]; c=np.array((-.09,0)); plate(body,-.030,.018,'gold',.010,3); plate([c+(p-c)*.93 for p in body],-.0305,.0215,'teal',.003,2)
for k in range(5):
    a=pi*(.60+.20*k); q=np.array((cos(a),sin(a))); n_=np.array((-q[1],q[0])); o=np.array((-.15,-.005)); plate([o+q*.055+n_*.003,o+q*.055-n_*.003,o+q*.13-n_*.007,o+q*.13+n_*.007],.02,.0235,'gold',.001,1)
plate([np.array((-.02+.085*cos(t),-.045+.062*sin(t))) for t in np.linspace(0,2*pi,40)[:-1]],.02,.0245,'mint',.0015,1)
neck(.03,.78,.060,.044,.036,'wood','dark',20,'mint')
plate([np.array(p) for p in spline([(.775,-.021,1),(.775,.021,1),(.82,.046),(.90,.052),(.965,.03),(.985,0),(.965,-.03),(.90,-.052),(.82,-.046)],6)],.004,.030,'teal',.004,2); plate([np.array((.885+.055*cos(t),.024*sin(t))) for t in np.linspace(0,2*pi,30)[:-1]],.029,.0325,'gold',.001,1); box((.778,0,.042),(.007,.046,.006),'cream',.001)
for i,(x,s) in enumerate(((.835,1),(.905,1),(.835,-1),(.905,-1))): turn((x,.03*s,.03),(x,.03*s,.046),[(0,.008),(.8,.007),(1,.004)],'gold',12); turn((x,.046*s,.016),(x,.085*s,.016),[(0,.004),(.5,.004),(.55,.015),(1,.013)],'gold',12)
for x in(-.055,.03): box((x,0,.028),(.030,.084,.014),'dark',.004); [turn((x,y,.034),(x,y,.0365),[(0,.005),(1,.004)],'chrome',10) for y in(-.027,-.009,.009,.027)]
box((BR,0,.029),(.045,.086,.014),'gold',.004); strings(BR,.78,4,.0185,.0105,.037,.0455,.0019)
for p in((-.20,-.095),(-.25,-.09),(-.295,-.07)): turn((*p,.02),(*p,.042),[(0,.015),(.7,.014),(1,.011)],'gold',16)
# ---- drums: y up, z to the crowd; the drummer sits behind them, at 0
def shell(name,c,r,h,axis,col,skinback=True,lugs=8):
    global cur; cur=name; c=np.array(c,float); ax=np.array(axis,float); ax/=np.linalg.norm(ax); a,b=c-ax*h/2,c+ax*h/2; turn(a,b,[(0,r*.97),(.02,r),(.98,r),(1,r*.97)],col,44)
    for p,s in((a,-1),(b,1)): turn(p-ax*.004*s,p+ax*.022*s*-1,[(0,r*1.0),(.05,r*1.045),(.95,r*1.045),(1,r*1.0)],'chrome',44); turn(p-ax*.002*s,p+ax*.005*s,[(0,r*.985),(1,r*.975)],'skin',44)
    u=np.cross(ax,(0,0,1) if abs(ax[2])<.9 else (0,1,0)); u/=np.linalg.norm(u); v=np.cross(ax,u)
    for i in range(lugs): t=2*pi*(i+.5)/lugs; o=(u*cos(t)+v*sin(t))*(r*1.03); rod(a+o+ax*.01,b+o-ax*.01,.004,'chrome',6); turn(c+o-ax*h*.16,c+o+ax*h*.16,[(0,.005),(.2,.012),(.8,.012),(1,.005)],'chrome',8)
shell('kick',(0,.29,.66),.285,.34,(0,0,1),'orange'); turn((0,.29,.827),(0,.29,.836),[(0,.287),(.3,.305),(.7,.305),(1,.287)],'dark',48); turn((0,.29,.834),(0,.29,.837),[(0,.262),(1,.262)],'dark',48)
# the front of the big drum: a cream ring and a bolt
ring=[np.array((.215*cos(t),.215*sin(t))) for t in np.linspace(0,2*pi,49)[:-1]]
def face(pts,z,mat):
    global cur; bm=bmesh.new(); vs=[bm.verts.new((p[0],p[1]+.29,z)) for p in pts]; f=bm.faces.new(vs); bm.normal_update()
    if f.normal.z<0: f.normal_flip()
    add(bm,mat)
face(ring,.8375,'yellow'); face([p*.93 for p in ring],.8385,'dark'); face([np.array(p)*1.25 for p in((.035,.145),(-.085,-.02),(-.012,-.02),(-.04,-.145),(.085,.03),(.012,.03))],.8395,'orange')
for s in(-1,1): rod((s*.27,.16,.74),(s*.36,.005,.86),.009,'chrome'); 
shell('snare',(-.24,.60,.40),.165,.11,(.04,1,-.10),'chrome'); cur='snare'; rod((-.24,.54,.40),(-.24,.25,.40),.011,'chrome'); [rod((-.24,.28,.40),(-.24+.19*cos(t),.0,.40+.19*sin(t)),.008,'chrome') for t in(.5,2.6,4.7)]
shell('tomL',(-.165,.745,.60),.135,.16,(.10,1,-.34),'orange',lugs=6); shell('tomR',(.17,.745,.60),.145,.17,(-.10,1,-.34),'orange',lugs=6)
cur='stands'; [rod((x,.70,.62),(0,.57,.66),.010,'chrome') for x in(-.12,.12)]
shell('floor',(.43,.46,.24),.20,.33,(-.04,1,-.05),'orange'); cur='floor'; [rod((.43+.215*cos(t),.55,.24+.215*sin(t)),(.43+.225*cos(t),.0,.24+.225*sin(t)),.008,'chrome') for t in(.4,2.5,4.6)]
def cymbal(name,c,r,tilt,top=.0):
    global cur; cur=name; c=np.array(c,float); n=np.array((tilt[0],1,tilt[1]),float); n/=np.linalg.norm(n); turn(c-n*.02,c+n*.03,[(0,r),(.06,r),(.34,r*.55),(.44,r*.22),(.66,r*.17),(.86,r*.09),(1,.006)],'brass',48,60)
def stand(c,foot,spread=.2):
    global cur; cur='stands'; x,y,z=c; fx,fz=foot; rod((x,y+.05,z),(fx,y-.25,fz),.007,'chrome'); rod((fx,y-.22,fz),(fx,.16,fz),.011,'chrome'); [rod((fx,.2,fz),(fx+spread*cos(t),.0,fz+spread*sin(t)),.008,'chrome') for t in(.7,2.8,4.9)]
cymbal('crashL',(-.56,1.10,.52),.235,(.22,-.12)); stand((-.56,1.10,.52),(-.62,.62)); cymbal('crashR',(.58,1.14,.56),.25,(-.22,-.12)); stand((.58,1.14,.56),(.66,.66)); cymbal('hat',(.50,.80,.50),.165,(-.03,-.04)); cur='hatlow'; turn((.50,.785,.50),(.50,.76,.50),[(0,.165),(.3,.10),(1,.02)],'brass',44,60); stand((.50,.84,.50),(.50,.50),.17)
cur='stool'; turn((0,.45,-.06),(0,.53,-.06),[(0,.15),(.25,.185),(.75,.185),(1,.15)],'dark',36); rod((0,.46,-.06),(0,.16,-.06),.02,'chrome'); [rod((0,.24,-.06),(.2*cos(t),0,-.06+.2*sin(t)),.011,'chrome') for t in(.5,2.6,4.7)]
# a stick: the hand holds it at 0, the tip is out along z
cur='stick'; turn((0,0,-.10),(0,0,.34),[(0,.006),(.02,.010),(.62,.0095),(.9,.005),(.93,.004),(.945,.0075),(.98,.0075),(1,.003)],'maple',12,60)
# a microphone: the hand holds it at 0, the head is out along z
cur='mic'; turn((0,0,-.085),(0,0,.095),[(0,.008),(.03,.013),(.5,.016),(.93,.021),(1,.021)],'violet',24,50); turn((0,0,.092),(0,0,.106),[(0,.026),(.2,.029),(.8,.029),(1,.026)],'gold',24); turn((0,0,.104),(0,0,.158),[(0,.026),(.25,.0305),(.55,.0295),(.82,.019),(1,.0)],'grey',24,60); turn((0,0,-.03),(0,0,-.018),[(0,.017),(.5,.0185),(1,.017)],'gold',20)
cur='micstand'; turn((0,.0,0),(0,.03,0),[(0,.15),(.4,.15),(.8,.10),(1,.02)],'gold',40); rod((0,.02,0),(0,1.30,0),.0115,'dark',14); turn((0,.78,0),(0,.90,0),[(0,.013),(.15,.019),(.85,.019),(1,.013)],'gold',18); rod((0,1.28,0),(0,1.36,.05),.012,'gold',12)
# ---- write
out=sys.argv[sys.argv.index('--')+1:]; J=[]; V=[]; n=0; total=0
for k,l in PART.items():
    P,N,M=[np.concatenate(x) for x in zip(*l)]; J.append([k,n,len(P)]); n+=len(P); a=np.zeros(len(P),dtype=[('p','<f4',3),('n','i1',3),('e','i1'),('c','u1',4),('r','u1',4)]); a['p']=P; a['n']=np.round(N*127); a['c']=M[:,:4]; a['r']=M[:,4:]; V.append(a)
h=json.dumps(dict(parts=J),separators=(',',':')).encode(); h+=b' '*(-len(h)%4); open(out[0],'wb').write(gzip.compress(struct.pack('<I',len(h))+h+np.concatenate(V).tobytes(),9,mtime=0)); print('##',n//3,'triangles',J)
