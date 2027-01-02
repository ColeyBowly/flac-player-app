# finds each finger on the right-hand-side (+x) and left hand from the mesh alone
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components as cc
def comps(n,T,keep):
    t=T[keep[T].all(1)]; g=coo_matrix((np.ones(len(t)*3),(t.ravel(),np.roll(t,1,1).ravel())),(n,n)); l=cc(g,False)[1]; u=np.unique(t); return l,u
def fingers(P,T,wrist,elbow,side):
    ax=wrist-elbow; ax/=np.linalg.norm(ax); rel=P-wrist; s=rel@ax; hand=(s>0)&(P[:,0]*side>.315)&(np.linalg.norm(rel,axis=1)<.32)
    top=s[hand].max(); best=[]; found={}
    # every blob that ever stands alone when the hand is cut across, kept at its longest
    alive=[]
    for thr in np.arange(top-.008,.02,-.004):
        l,u=comps(len(P),T,hand&(s>thr)); new=[]
        for i in np.unique(l[u]):
            m=u[l[u]==i]
            if len(m)<12: continue
            kids=[a for a in alive if a[0][0] in set(m.tolist())]
            if len(kids)>1:
                big=[k for k in kids if s[k[0]].max()-k[1]>.022]
                if len(big)>1: best+=[k for k in big if k[2]==1]; new.append((m,thr,2)); continue
                k=max(kids,key=lambda k:s[k[0]].max()); new.append((m,thr,k[2])); continue
            new.append((m,thr,kids[0][2] if kids else 1))
        alive=new
    return hand,s,best
if __name__=='__main__':
    from joints import J
    for w in J:
        d=np.load(w+'.npz'); P,T=d['P'],d['T']
        for side in (1,-1):
            f=np.array([side,1,1]); h,s,b=fingers(P,T,np.array(J[w]['wrist'])*f,np.array(J[w]['elbow'])*f,side)
            print(w,side,'hand len',s[h].max().round(3)); [print('   ',len(m),'base',round(t,3),'tip',P[m][np.argmax(s[m])].round(3),'root',P[m][s[m]<t+.012].mean(0).round(3)) for m,t,_ in b]
