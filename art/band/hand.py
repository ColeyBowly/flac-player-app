# Builds clean hands for the four musicians: every finger on its own, with three joints, in place of the melted-together ones on the models.
# A hand's own space: x towards the thumb, y towards the fingertips, z out through the palm; 0 is the wrist, 1 the tip of the middle finger.
import numpy as np
from skimage.measure import marching_cubes
def st(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def nz(v): v=np.array(v,float); return v/np.linalg.norm(v)
def smin(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b*(1-h)+a*h-k*h*(1-h)
def cone(p,a,b,ra,rb):
    d=b-a; t=np.clip((p-a)@d/(d@d),0,1); return np.linalg.norm(p-a-t[...,None]*d,axis=-1)-(ra+(rb-ra)*t)
def blob(p,c,r): q=(p-np.array(c))/np.array(r); l=np.linalg.norm(q,axis=-1); return (l-1)*min(r)*np.where(l<1,1,.9)
# thick: how stout the fingers are; wide: across the knuckles; long: the fingers
WHO={'Kit':dict(thick=.94,wide=.98,long=1,glove=True,nail=(.55,.9)),'Sol':dict(thick=.94,wide=1,long=1.03,nail=(.55,.95)),'Dex':dict(thick=1.16,wide=1.14,long=.96,nail=(.55,.9)),'Rue':dict(thick=.80,wide=.90,long=1.02,nail=(.56,2.0),rings=True)}
def skeleton(o):
    w,l=o['wide'],o['long']; F=[]
    for x,y,z,a,L in((.158,.475,-.004,5.5,(.205,.122,.085)),(.052,.492,-.020,1.2,(.222,.138,.092)),(-.054,.470,-.014,-3,(.205,.128,.090)),(-.148,.425,.006,-8.5,(.160,.092,.078))):
        m=np.array([x*w,y,z]); d=nz((np.sin(np.radians(a)),np.cos(np.radians(a)),.02)); j=[m]; [j.append(j[-1]+d*q*l) for q in L]; F.append(j)
    T=[np.array(v)*[w,1,1] for v in((.085,.095,.035),(.215,.265,.085),(.268,.400,.110),(.290,.495,.118))]
    return F,T
R=[(.053,.047,.041,.034),(.055,.049,.043,.035),(.052,.046,.040,.033),(.045,.039,.034,.029)]; RT=(.080,.060,.054,.040)
def fields(p,o,wr):
    F,T=skeleton(o); k=o['thick']; w=o['wide']
    fd=[]
    for j,r in zip(F,R):
        r=[v*k for v in r]; d=np.minimum(cone(p,j[0],j[1],r[0],r[1]),np.minimum(cone(p,j[1],j[2],r[1],r[2]),cone(p,j[2],j[3]-nz(j[3]-j[2])*r[3],r[2],r[3])))
        for q,rr in((1,r[1]),(2,r[2])): d=smin(d,np.linalg.norm(p-j[q]-[0,0,-rr*.28],axis=-1)-rr*.84,.02)     # knuckles on the back
        for a,b,rr in((0,1,r[1]),(1,2,r[1]),(2,3,r[2])): c=j[a]*.45+j[b]*.55; d=smin(d,np.linalg.norm(p-c-[0,0,rr*.30],axis=-1)-rr*.86,.03)   # soft pads inside
        fd.append(d)
    r=[v*k**.7 for v in RT]; td=np.minimum(cone(p,T[0],T[1],r[0],r[1]),np.minimum(cone(p,T[1],T[2],r[1],r[2]),cone(p,T[2],T[3]-nz(T[3]-T[2])*r[3],r[2],r[3]))); td=smin(td,np.linalg.norm(p-(T[2]*.4+T[3]*.6)-nz((-.5,0,.6))*r[2]*.22,axis=-1)-r[2]*.88,.03)
    # the palm: a bone to each knuckle, filled in, a ball under the thumb and a long pad under the little finger
    kk=k**.6; pd=None
    for j,r0 in zip(F,(.066,.066,.063,.058)):
        c=cone(p,np.array([j[0][0]*.50,.13,.0]),j[0]+[0,-.01,.006],.070*kk,r0*kk); pd=c if pd is None else smin(pd,c,.05)
    pd=smin(pd,blob(p,(.105*w,.20,.045),(.085*w,.15,.062*kk)),.06); pd=smin(pd,blob(p,(-.110*w,.21,.040),(.062*w,.17,.055*kk)),.06); pd=smin(pd,blob(p,(.02,.40,.030),(.16*w,.07,.045*kk)),.05)
    # the wrist, as thick as the arm it comes out of
    q=(p-[wr[2],0,wr[3]])[...,[0,2]]/np.array([wr[0],wr[1]]); e=(np.linalg.norm(q,axis=-1)-1)*min(wr[0],wr[1]); e=e+np.clip(p[...,1]-.10,0,1)*.55+np.clip(-.01-p[...,1],0,1)*.45; e=np.maximum(e,-.16-p[...,1]); pd=smin(pd,e,.085)
    return pd,fd,td
def whole(p,o,wr):
    pd,fd,td=fields(p,o,wr); d=np.min([smin(pd,f,.045) for f in fd],axis=0); return smin(d,td,.05) if False else np.minimum(d,smin(pd,td,.055))
def surface(f,h=.0160,pad=((-.30,.45),(-.24,1.08),(-.24,.28))):
    ax=[np.arange(a,b,h) for a,b in pad]; g=np.stack(np.meshgrid(*ax,indexing='ij'),-1); v=f(g); V,T,_,_=marching_cubes(v,0); V=V*h+[a for a,_ in pad]
    for _ in range(2):   # exactly onto the surface
        n=grad(f,V); V=V-n*f(V)[:,None]
    n=grad(f,V); fl=np.einsum('ij,ij->i',np.cross(V[T[:,1]]-V[T[:,0]],V[T[:,2]]-V[T[:,0]]),n[T[:,0]]).sum()<0
    return V,(T[:,::-1] if fl else T).copy(),n
def grad(f,V,e=.003):
    n=np.stack([f(V+np.eye(3)[i]*e)-f(V-np.eye(3)[i]*e) for i in range(3)],1); return n/np.maximum(np.linalg.norm(n,axis=1),1e-9)[:,None]
BONES=['hand']+[f'{f}{i}' for f in('in','mi','ri','li') for i in(1,2,3)]+['th1','th2','th3']
def weigh(p,o,wr):
    F,T=skeleton(o); pd,fd,td=fields(p,o,wr); W=np.zeros((len(p),len(BONES))); D=np.stack(fd+[td],1); m=D.min(1); soft=np.exp(-(D-m[:,None])/.010); soft[:,4]*=1; soft/=soft.sum(1,keepdims=True)
    for i,j in enumerate(F):
        d=nz(j[1]-j[0]); y=(p-j[0])@d; c=st(p[:,2],-.02,.05)*.075; a=st(y-c,-.055,.055); L=[np.linalg.norm(j[q+1]-j[q]) for q in range(3)]; b=st(y-L[0],-.036,.036); e=st(y-L[0]-L[1],-.030,.030)
        W[:,1+3*i]=soft[:,i]*a*(1-b); W[:,2+3*i]=soft[:,i]*a*b*(1-e); W[:,3+3*i]=soft[:,i]*a*b*e
    d=[nz(T[i+1]-T[i]) for i in range(3)]; a=st((p-T[0])@d[0],-.01,.13)*st(D[:,:4].min(1)-td,-.03,.05)*st(p[:,0],.02*o['wide'],.14*o['wide']); b=st((p-T[1])@nz(d[0]+d[1]),-.045,.045)*(td<pd+.03); e=st((p-T[2])@nz(d[1]+d[2]),-.036,.036)*(td<pd+.03)
    W[:,1:13]*=(1-a)[:,None]; W[:,13]=a*(1-b); W[:,14]=a*b*(1-e); W[:,15]=a*b*e; W[:,0]=np.clip(1-W[:,1:].sum(1),0,1); return W
def one(who,wr):
    """Points, normals, triangles, weights, paint (0 skin, 1 nail, 2 glove, 3 gold) and shade (0 dark, 1 open)."""
    o=WHO[who]; F,T=skeleton(o); k=o['thick']; f=lambda p:whole(p,o,wr); parts=[]
    V,t,n=surface(f); parts.append((V,n,t,weigh(V,o,wr),0))
    if o.get('glove'):
        def cuts(p):   # everything past half of the first finger bones is bare, and so is a round window on the back
            _,fd,td=fields(p,o,wr); D=np.stack(fd+[td],-1); i=D.argmin(-1); c=np.stack([(p-(j[0]*.40+j[1]*.60))@nz(j[1]-j[0]) for j in F]+[(p-(T[1]*.10+T[2]*.90))@nz(T[2]-T[1])],-1); return np.take_along_axis(c,i[...,None],-1)[...,0]
        g=lambda p:np.maximum(np.maximum(f(p)-.013,cuts(p)),np.where(p[...,2]<0,.066-np.hypot(p[...,0],p[...,1]-.27),-1)); V2,t2,n2=surface(g,.0150); hid=(cuts(V)<-.03)&((V[:,2]>0)|(np.hypot(V[:,0],V[:,1]-.27)>.095)); t=t[~hid[t].all(1)]; u=np.unique(t); mp=np.full(len(V),-1); mp[u]=np.arange(len(u)); parts[0]=(V[u],n[u],mp[t],parts[0][3][u],0); parts.append((V2,n2,t2,weigh(V2,o,wr),2))
    def nail(j,r,back,bone,ln):
        d=nz(j[3]-j[2]); s=nz(np.cross(d,back)); c=j[3]-d*r*1.75; L=r*(1.55 if ln<1.5 else 3.0); u,v=np.meshgrid(np.linspace(-1,1,9),np.linspace(0,1,11),indexing='ij'); pt=ln>1.5
        wd=np.sqrt(np.clip(1-(np.clip(.30-v,0,1)/.34)**2,0,1))*(np.sqrt(np.clip(1-(np.clip(v-.72,0,1)/.30)**2,0,1)) if not pt else 1-.86*st(v,.40,1.0)); wd=np.maximum(wd,.05); a=u*wd*.92; rr=r*(1.06 if not pt else 1.08)+.004
        P=c+d*(v*L)[...,None]+s*(np.sin(a)*rr*.90)[...,None]+nz(back)*(np.cos(a)*rr*(1 if not pt else 1)-(r*.16 if not pt else r*.10)*0-np.abs(u)**6*r*.22-(v**3*r*(.30 if not pt else .45)))[...,None]
        P=P.reshape(-1,3); q=[]; [q.extend([(i*11+m,(i+1)*11+m,(i+1)*11+m+1),(i*11+m,(i+1)*11+m+1,i*11+m+1)]) for i in range(8) for m in range(10)]; q=np.array(q); N=np.zeros_like(P); fn=np.cross(P[q[:,1]]-P[q[:,0]],P[q[:,2]]-P[q[:,0]]); [np.add.at(N,q[:,i],fn) for i in range(3)]; N/=np.maximum(np.linalg.norm(N,axis=1),1e-9)[:,None]
        if (N@nz(back)).mean()<0: N=-N; q=q[:,::-1]
        W=np.zeros((len(P),len(BONES))); W[:,bone]=1; 
        if pt: q=np.r_[q,q[:,::-1]+len(P)]; P=np.r_[P,P-nz(back)*.006]; N=np.r_[N,-N]; W=np.r_[W,W]
        parts.append((P,N,q,W,1))
    for i,j in enumerate(F): nail(j,R[i][3]*k*1.03,np.array([0,0,-1.]),3+3*i,o['nail'][1])
    nail(T,RT[3]*k**.7*1.05,nz((.50,-.1,-.62)),15,o['nail'][1])
    if o.get('rings'):
        for i,j in enumerate(F):
            d=nz(j[1]-j[0]); c=j[0]*.42+j[1]*.58; r=(R[i][0]*.42+R[i][1]*.58)*k+.004; s=nz(np.cross(d,(0,0,1))); z=np.cross(s,d); a,b=np.meshgrid(np.linspace(0,2*np.pi,24,endpoint=False),np.linspace(0,2*np.pi,8,endpoint=False),indexing='ij'); rad=s*np.cos(a)[...,None]+z*(np.sin(a)*1.04)[...,None]; N=rad*np.cos(b)[...,None]+d*np.sin(b)[...,None]; P=c+rad*r+N*np.array(.0125); q=[]
            for x in range(24):
                for y in range(8): A,B,C,D=x*8+y,(x+1)%24*8+y,(x+1)%24*8+(y+1)%8,x*8+(y+1)%8; q+=[(A,B,C),(A,C,D)]
            P,N,q=P.reshape(-1,3),N.reshape(-1,3),np.array(q); 
            if np.einsum('ij,ij->i',np.cross(P[q[:,1]]-P[q[:,0]],P[q[:,2]]-P[q[:,0]]),N[q[:,0]]).sum()<0: q=q[:,::-1]
            W=np.zeros((len(P),len(BONES))); W[:,1+3*i]=1; parts.append((P,N,q,W,3))
    V=np.concatenate([p[0] for p in parts]); N=np.concatenate([p[1] for p in parts]); W=np.concatenate([p[3] for p in parts]); M=np.concatenate([np.full(len(p[0]),p[4]) for p in parts]); off=np.cumsum([0]+[len(p[0]) for p in parts]); t=np.concatenate([p[2]+off[i] for i,p in enumerate(parts)])
    shade=np.clip(np.mean([np.clip(f(V+N*q)/q,0,1) for q in(.02,.045,.08)],0),0,1); shade[M==1]=.9; return V,N,t,W/W.sum(1,keepdims=True),M,shade
if __name__=='__main__':
    for w in WHO: V,N,t,W,M,s=one(w,(.15,.115,0,0)); print(w,len(V),'points',len(t),'triangles',V.min(0).round(2),V.max(0).round(2),'shade',s.min().round(2),s.mean().round(2),'influences',int((W>.01).sum(1).max()))
