# Gives each character bones and decides which bone moves each point. Everything is worked out from the mesh.
import sys,json,numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components as cc, dijkstra
from scipy.spatial import cKDTree
from joints import J
from hands import fingers
from hand import one,skeleton,WHO,R,RT,BONES
def st(x,a,b): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def nz(v): return v/np.linalg.norm(v)
class Rig:
    def __init__(s,w):
        d=np.load(w+'.npz'); s.w=w; s.P,s.T,s.C=d['P'],d['T'],d['C']; s.n=len(s.P); s.B=[]; s.W={}
        t=s.T; e=np.concatenate([t[:,[0,1]],t[:,[1,2]],t[:,[2,0]]]); s.E=e; L=np.linalg.norm(s.P[e[:,0]]-s.P[e[:,1]],axis=1); s.G=coo_matrix((L,(e[:,0],e[:,1])),(s.n,s.n)).tocsr()
        q={k:np.array(v,float) for k,v in J[w].items() if k not in('pit','cap','crotch')}; s.q=q; s.x,s.y,s.z=s.P.T
    def bone(s,name,parent,a,b): s.B.append(dict(name=name,parent=parent,head=np.array(a,float).tolist(),tail=np.array(b,float).tolist()))
    def flood(s,seed,keep):
        k=keep[s.E].all(1); e=s.E[k]; l=cc(coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),(s.n,s.n)),False)[1]; out=np.zeros(s.n,bool)
        for i in np.unique(l[seed&keep]): out|=l==i
        return out&keep
    def spread(s,m,r):
        # soft edge, r wide, measured along the surface
        a=dijkstra(s.G,False,np.flatnonzero(m),min_only=True,limit=r*1.5); b=dijkstra(s.G,False,np.flatnonzero(~m),min_only=True,limit=r*1.5)
        a[~np.isfinite(a)]=9; b[~np.isfinite(b)]=9; return st(b-a,-r,r)
def seg(P,a,b): t=np.clip((P-a)@(b-a)/((b-a)@(b-a)),0,1); return np.linalg.norm(P-a-t[:,None]*(b-a),axis=1)
def along(P,a,b): d=b-a; L=np.linalg.norm(d); return (P-a)@d/L,L
def build(w):
    s=Rig(w); P,q,x,y,z,C=s.P,s.q,s.x,s.y,s.z,s.C; j=J[w]; n=s.n; W={}; lum=C.mean(1)
    s.bone('pelvis',None,q['pelvis'],q['spine']); s.bone('spine','pelvis',q['spine'],q['chest']); s.bone('chest','spine',q['chest'],q['neck']); s.bone('neck','chest',q['neck'],q['head']); s.bone('head','neck',q['head'],q['top'])
    # --- limbs
    cap,pit=np.array(j['cap']),np.array(j['pit']); d=cap-pit; nrm=np.array([d[1],-d[0]])/np.hypot(*d); arm=np.zeros(n); leg={}
    tail_all=np.zeros(n,bool)
    for sd,t in ((1,'L'),(-1,'R')):
        f=np.array([sd,1,1]); g=lambda k,f=f:q[k]*f; X=x*sd
        D=(X-pit[0])*nrm[0]+(z-pit[1])*nrm[1]; near=np.minimum(seg(P,g('shoulder'),g('elbow')),seg(P,g('elbow'),g('wrist')+(g('wrist')-g('elbow'))*1.2))<(.12 if w!='Dex' else .16); core=s.flood(np.linalg.norm(P-g('elbow'),axis=1)<.07,(D>-.035)&near); r=.05 if w!='Dex' else .065
        # the blend is measured from a cut tilted with the shoulder; below the armpit the flank never counts
        a=st(D,-.035,r)*core; arm+=a; s.bone('clav'+t,'chest',g('clav'),g('shoulder')); s.bone('arm'+t,'clav'+t,g('shoulder'),g('elbow')); s.bone('fore'+t,'arm'+t,g('elbow'),g('wrist'))
        hand,hs,bl=fingers(P,s.T,g('wrist'),g('elbow'),sd); ax=nz(g('wrist')-g('elbow')); H=hs[hand].max(); th=[b for b in bl if b[1]<.10 or (P[b[0]][:,1].mean()<P[hand&(hs>.1)][:,1].mean()-.03 and P[b[0]][:,0].mean()*sd<P[hand&(hs>.1)][:,0].mean()*sd-.03)]
        th=min(th,key=lambda b:P[b[0]][:,0].mean()*sd); tm=np.zeros(n,bool); tm[th[0]]=True; tipT=P[th[0]][np.argmax(hs[th[0]])]; low=P[th[0]][hs[th[0]]<th[1]+.014].mean(0)
        fwd=np.array([0,-1.,0]); acr=nz(fwd-ax*(fwd@ax)); pal=np.cross(ax,acr)*sd   # from the back of the hand out through the palm, either side
        # the hand itself is new (see hand.py): it starts inside the cuff, where the old one is cut off
        cut={'Kit':.022,'Sol':.018,'Dex':-.008,'Rue':.030}[w]; size=(H-cut)*1.05; near_=(np.abs(hs)<.3)&(x*sd>.3)&(np.linalg.norm(P-g('wrist'),axis=1)<.32)
        mine=near_&s.flood(np.linalg.norm(P-g('wrist')-ax*cut,axis=1)<.045,near_&(np.linalg.norm(P-g('wrist'),axis=1)<.3)); sec=mine&(np.abs(hs-cut-.010)<.010); u_,v_=(P[sec]-g('wrist'))@acr,(P[sec]-g('wrist'))@pal; u0,v0=(u_.max()+u_.min())/2,(v_.max()+v_.min())/2; wr=np.array([np.ptp(u_)/2,np.ptp(v_)/2,0,0])/size; wr[:2]+=(.0 if w!='Kit' else -.012); wr[:2]=np.minimum(wr[:2],(.168,.128)); O=g('wrist')+acr*u0+pal*v0+ax*cut
        V_,N_,T_,K_,M_,sh_=one(w,wr); F3=np.stack([acr,ax,pal]); put=lambda v:O+(np.asarray(v)*size)@F3
        if np.linalg.det(F3)<0: T_=T_[:,::-1]
        print('   ',w,t,'size',size.round(3),'wrist',(wr*size).round(3),'new points',len(V_),'cut',int((mine&(hs>cut)).sum()))
        FJ,TJ=skeleton(WHO[w]); par='hand'+t; mk=lambda v:g('elbow')*(1-v)+O*v; s.bone('tu'+t,'fore'+t,mk(.2),mk(.45)); s.bone('tv'+t,'fore'+t,mk(.45),mk(.7)); s.bone('tw'+t,'fore'+t,mk(.7),O); s.bone('hand'+t,'tw'+t,O,put((0,.48,0)))
        kk=WHO[w]['thick']; s.B[-1]['hand']=dict(ax=ax.tolist(),acr=acr.tolist(),pal=pal.tolist()); s.B[-1]['round']=[[float(v*kk*size) for v in r_] for r_ in R]+[[float(v*kk**.7*size) for v in RT]]
        for nm,J_ in zip(('in','mi','ri','li','th'),FJ+[TJ]):
            for i_ in range(3): s.bone(f'{nm}{i_+1}{t}',f'{nm}{i_}{t}' if i_ else 'hand'+t,put(J_[i_]),put(J_[i_+1]))
        s.new=getattr(s,'new',[])+[(put(V_),N_@F3,T_,K_,M_,sh_,t)]; s.gone=getattr(s,'gone',np.zeros(n,bool))|(mine&(hs>cut)); s.pull=getattr(s,'pull',np.zeros((n,3)))
        b_=mine&(hs>cut); rel_=P-O; c_=(rel_@ax); s.pull[b_]=(-np.outer(np.maximum(c_+.014,0),ax)-(rel_-np.outer(c_,ax))*.45)[b_]
        skinp=mine&(hs>H*.75); s.skin=C[skinp][C[skinp].mean(1)>np.median(C[skinp].mean(1))].mean(0)
        e1,_=along(P,g('shoulder'),g('elbow')); L1=np.linalg.norm(g('elbow')-g('shoulder')); bis=nz(nz(g('elbow')-g('shoulder'))+ax); be=st((P-g('elbow'))@bis,-.035,.035); L2=np.linalg.norm(g('wrist')-g('elbow')); fr=1+hs/L2; t1,t2,t3=[np.clip((fr-v)/.25,0,1) for v in(0,.25,.5)]
        W['arm'+t]=a*(1-be); W['fore'+t]=a*be*(1-t1); W['tu'+t]=a*be*(t1-t2); W['tv'+t]=a*be*(t2-t3); W['tw'+t]=a*be*t3
        # the collar bone carries the shoulder itself
        cl=st(X,.03,pit[0]+.01)*st(z,pit[1]+.02,pit[1]+.13)*(1-a); W['clav'+t]=cl
        leg[t]=(sd,g)
    # --- head: whatever hangs from it, found with the neck taken away
    hz=q['head'][2]; rad=.062 if w!='Dex' else .085; neckc=(np.hypot(x-q['neck'][0],y-(q['neck'][1]+(z-q['neck'][2])/(hz-q['neck'][2])*(q['head'][1]-q['neck'][1])))<rad)&(z<hz+.005)
    hs_=s.flood(z>hz+.06,(z>{'Kit':.60,'Sol':.655,'Dex':.672,'Rue':.63}[w])&~neckc&~((z<hz-.0)&(y>q['head'][1]+.02)&(np.abs(x)<.06)&(w in('Sol','Dex'))))
    if w=='Rue': tailp=s.flood((z>.3)&(z<.55)&(y>.05)&(x>.03),((y>.005)&(z>.27))|((z>.895))); tailp&=~((z<.62)&(y<.005)); hs_|=tailp
    nb=st((z-hz)+(y-q['head'][1])*.35,-.03,.03); up=st(z,q['neck'][2]-.02,q['neck'][2]+.035)
    skin_or_head=hs_.astype(float); H_=np.maximum(skin_or_head*(nb if w!='Kit' else np.maximum(nb,(~neckc).astype(float))),nb*(hs_|neckc)); H_[hs_&(z<hz)&~neckc]=1
    hd=smooth(s,hs_.astype(float),.02)
    for t in 'RL': W['clav'+t]=W['clav'+t]*(1-np.clip(hd*1.6,0,1))*(1-st(z,hz-.03,hz+.02))
    body=1-arm-W['clavR']-W['clavL']
    # collars stay with the chest, the neck inside them turns
    nk=up*neckc*(1-H_); 
    if w in('Kit','Dex'): nk*=(C[:,0]>.55)&(C[:,1]<.8*C[:,0]+.02)|(z>hz-.02)
    W['head']=body*H_; W['neck']=body*nk; rest=body*(1-H_)*(1-nk)
    # --- legs and coat
    lower=np.zeros(n); tails=np.zeros(n,bool)
    if w in('Sol','Rue'):
        big=s.flood((z<-.15)&(np.abs(x)<.30)&((np.abs(x)>.2)&(z>-.5) if w=='Sol' else (np.abs(x)>.2)&(z>-.6)),(z<0)&(np.abs(x)<.33)); tails=big.copy()
        # above the split the cloth is told from the trousers by colour
        if w=='Sol': coat=~((C[:,0]>.78)&(C[:,2]>.55))
        else: coat=(C[:,0]>.70)&(C[:,2]>.50); trs=(lum<.30)
        coat=(smooth(s,coat.astype(float),.03)>.5)&coat if w=='Sol' else coat
        zone=(z>=0)&(z<.26)&(np.abs(x)<.33)&(arm<.01); tree=cKDTree(P[tails]); far=tree.query(P,k=1)[0]
        tails|=zone&coat&(np.abs(x)>(.03 if w=='Rue' else .035))
        if w=='Sol': tails&=~((z>0)&(y<0)&(np.abs(x)<.07))
    for t,(sd,g) in leg.items():
        X=x*sd; hipz=g('hip')[2]; cz=j['crotch']; wide=.10 if w!='Dex' else .13
        line=z-(cz-.01+np.clip(X/.17,0,1)*.07); th_=(1-st(line,-.06,.06))*(1-arm>.5)*st(X,-.012,.012); th_[tails]=0
        for a_,b_,nm in (('hip','knee','thigh'),('knee','ankle','shin')): s.bone(nm+t,'pelvis' if nm=='thigh' else 'thigh'+t,g(a_),g(b_))
        s.bone('foot'+t,'shin'+t,g('ankle'),g('ball')); s.bone('toe'+t,'foot'+t,g('ball'),g('toe'))
        kb=1-st(z,g('knee')[2]-.05,g('knee')[2]+.05); az=g('ankle')[2]; ab_=1-st(z+(y-g('ankle')[1])*-.25,az-.03,az+.03); 
        if w=='Sol': ab_*=(lum<.35)        # the flares hang from the shin
        if w=='Dex': ab_*=(z<-.715)
        tb=1-st(y,g('ball')[1]-.02,g('ball')[1]+.02); tb*=ab_*(z<az); l=rest*th_; lower+=th_
        W['thigh'+t]=l*(1-kb); W['shin'+t]=l*kb*(1-ab_); W['foot'+t]=l*kb*ab_*(1-tb); W['toe'+t]=l*kb*ab_*tb
    up_=rest*(1-np.clip(lower,0,1)); sp=st(z,q['spine'][2]-.07,q['spine'][2]+.07); ch=st(z,q['chest'][2]-.07,q['chest'][2]+.07)
    W['pelvis']=up_*(1-sp); W['spine']=up_*sp*(1-ch); W['chest']=up_*sp*ch
    # --- cloth
    if tails.any():
        top=.20 if w=='Sol' else .19; bot=P[tails][:,2].min(); m=tails*st(-z,-top,-top+.10)*up_; cuts=np.linspace(top-.02,bot,4); names=[]
        if w=='Sol':
            ang=np.arctan2(y+.0,np.abs(x)+1e-6); ch_=[('cfR',1,0),('cfL',-1,0),('cbR',1,1),('cbL',-1,1)]; back=st(ang,-.1,.75)
        else: ch_=[('cfR',1,2),('cfL',-1,2)]
        print(w,'cloth',tails.sum(),(m>.5).sum(),(tails&(z<0)).sum(),(up_>.5).sum(),[(a,int((tails&(x*b>0)).sum())) for a,b,_ in ch_])
        for nm,sd,bk in ch_:
            side=st(x*sd,-.05,.05) if w=='Sol' else (x*sd>0).astype(float); k=m*side*((1-back) if bk==0 else back if bk==1 else 1); pts=[]
            for c0 in cuts:
                sel=tails&(np.abs(z-c0)<.045)&(k>.5*max(1e-6,m.max())) ; pts.append(P[sel].mean(0) if sel.sum()>4 else None)
            for i in range(4):
                if pts[i] is None: pts[i]=next(p for p in pts if p is not None)*[1,1,0]+[0,0,cuts[i]]
            pa='pelvis'; used=np.ones(n)
            for i in range(3):
                b=f'{nm}{i+1}'; s.bone(b,pa,pts[i],pts[i+1]); nx=st(-z,-cuts[i+1]-.05,-cuts[i+1]+.05) if i<2 else np.zeros(n); W[b]=k*used*(1-nx); used=used*nx; pa=b
        for b in('pelvis','spine'): W[b]=W[b]*(1-m/np.maximum(up_,1e-6)*(up_>1e-6))
    # --- hair
    def chain(mask,root,num,nm,par='head'):
        src=np.flatnonzero(mask)[np.argmin(np.linalg.norm(P[mask]-root,axis=1))]; k=mask[s.E].all(1); e=s.E[k]; L=np.linalg.norm(P[e[:,0]]-P[e[:,1]],axis=1); dd=dijkstra(coo_matrix((L,(e[:,0],e[:,1])),(n,n)).tocsr(),False,src); ok=mask&np.isfinite(dd); M=np.percentile(dd[ok],99); cut=np.linspace(0,M,num+1); pts=[np.array(root,float)]+[P[ok&(np.abs(dd-c)<M/num*.28)].mean(0) for c in cut[1:]]; pts[-1]=P[ok&(dd>M*.93)].mean(0); dd[~np.isfinite(dd)]=M
        left=W['head']*ok; W['head']=W['head']*(1-st(dd,0,.05)*ok); left=left*st(dd,0,.05)
        for i in range(num):
            b=f'{nm}{i+1}'; s.bone(b,par,pts[i],pts[i+1]); nx=st(dd,cut[i+1]-M/num*.4,cut[i+1]+M/num*.4) if i<num-1 else np.zeros(n); W[b]=left*(1-nx); left=left*nx; par=b
    if w=='Rue': chain(tailp,(0.0,-.005,.905),5,'hair')
    if w=='Kit':
        red=hs_&(C[:,0]>.4)&(C[:,1]<.35); 
        for nm,a0,b0,f_ in (('hair1',(-.03,-.06,.92),(-.14,-.08,.70),st(-x,.055,.15)*st(-z,-.90,-.74)*.8),('hair2',(0,.09,.88),(0,.14,.70),st(y,.03,.14)*st(-z,-.88,-.72)*.7)):
            s.bone(nm,'head',a0,b0); k=W['head']*f_*(hs_&~neckc)*((C[:,0]>.4)&((C[:,1]<.36)|((x<-.05)&(C[:,1]>.6)&(C[:,2]<.62)))); k=k*(np.linalg.norm(P-[0,-.02,.79],axis=1)>.085); W[nm]=k
        # smooth over small colour edges, then take it from the head
        for nm in('hair1','hair2'): W[nm]=np.minimum(smooth(s,W[nm],.018),W['head'])
        tot=W['hair1']+W['hair2']; W['head']=np.maximum(W['head']-tot,0)
    names=[b['name'] for b in s.B]; M=np.stack([np.clip(W.get(k,np.zeros(n)),0,None) for k in names],1)
    M=smooth(s,M,.010); sm=M.sum(1); bad=sm<.5
    M/=np.maximum(sm,1e-6)[:,None]; idx=np.argsort(-M,1)[:,:4]; V=np.take_along_axis(M,idx,1); V[V<.01]=0; V/=V.sum(1,keepdims=True); print(w,'bones',len(names),'loose points',int(bad.sum()),'lost by 4',float((1-np.take_along_axis(M,idx,1).sum(1)).max().round(3)))
    # the leg under a coat is made a little thinner, so it does not poke through when it moves
    tuck=np.zeros((n,3))
    if w in('Rue','Sol'):
        cl=sum(M[:,i] for i,nm in enumerate(names) if nm[:2] in('cf','cb')); lg=sum(M[:,i] for i,nm in enumerate(names) if nm[:3] in('thi','shi')); far=cKDTree(P[cl>.5]).query(P)[0]; k=smooth(s,((lg>.45)&(cl<.3)&(far<.035)&(z>-.45)).astype(float),.02)
        for sd,hp in((1,q['hip']),(-1,q['hip']*[-1,1,1])): kn=q['knee']*[sd,1,1]; t=np.clip((z-hp[2])/(kn[2]-hp[2]),0,1); ax=hp+t[:,None]*(kn-hp); d=P-ax; d[:,2]=0; m_=(x*sd>0); tuck[m_]=(-d/np.maximum(np.linalg.norm(d,axis=1),1e-6)[:,None]*(k*.034)[:,None])[m_]
        print('   tucked',int((k>.3).sum()))
    tuck+=s.pull; ni={nm:i for i,nm in enumerate(names)}; X=[]
    for V_,N_,T_,K_,M_,sh_,t in s.new:
        sd=1 if t=='L' else -1; O=np.array(s.B[ni['hand'+t]]['head']); y_=(V_-O)@np.array(s.B[ni['hand'+t]]['hand']['ax']); c=st(y_,-.008,.026); full=np.zeros((len(V_),len(names))); full[:,ni['tw'+t]]=K_[:,0]*(1-c); K2=K_.copy(); K2[:,0]*=c
        for q_,bn in enumerate(BONES): full[:,ni[bn+t]]+=K2[:,q_]
        i_=np.argsort(-full,1)[:,:4]; v_=np.take_along_axis(full,i_,1); v_/=v_.sum(1,keepdims=True); X.append((V_,N_,T_,i_,v_,M_,sh_))
    off=np.cumsum([0]+[len(x[0]) for x in X]); new={k_:np.concatenate([x[q_]+(off[i] if k_=='ht' else 0) for i,x in enumerate(X)]) for q_,k_ in enumerate(('hp','hn','ht','hi','hv','hm','hs'))}
    np.savez(w+'-w.npz',idx=idx,val=V,M=M,tuck=tuck,gone=s.gone,skin=s.skin,**new); json.dump(s.B,open(w+'-bones.json','w'))
def smooth(s,M,r):
    # average of the neighbours along the surface, a few rounds
    e=s.E; L=np.linalg.norm(s.P[e[:,0]]-s.P[e[:,1]],axis=1); g=np.exp(-(L/r)**2)+1e-3; A=coo_matrix((g,(e[:,0],e[:,1])),(s.n,s.n)).tocsr(); A=A+A.T; d=np.asarray(A.sum(1)).ravel(); one=M.ndim==1; M=M[:,None] if one else M
    for _ in range(4): M=.4*M+.6*((A@M)/d[:,None])
    return M[:,0] if one else M
for w in sys.argv[1:] or J: build(w)
