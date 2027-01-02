# Reads a finished model straight from its file and splits long edges, keeping normals and texture positions.
import json,struct,io,sys,numpy as np
from PIL import Image
def load(p):
    b=open(p,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n]); bn=b[28+n:]
    def acc(i):
        a=j['accessors'][i]; v=j['bufferViews'][a['bufferView']]; t={5126:'<f4',5125:'<u4',5123:'<u2'}[a['componentType']]; k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]; return np.frombuffer(bn,t,a['count']*k,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,k)
    pr=j['meshes'][0]['primitives'][0]; A=pr['attributes']; z=lambda v:np.stack([v[:,0],-v[:,2],v[:,1]],1).astype(float)
    im={}
    for k in j['images']: v=j['bufferViews'][k['bufferView']]; im[k['name'].split('_')[-1]]=Image.open(io.BytesIO(bn[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])).convert('RGB')
    return z(acc(A['POSITION'])),z(acc(A['NORMAL'])),acc(A['TEXCOORD_0']).astype(float),acc(pr['indices']).reshape(-1,3).astype(int),im,[x.get('rotation') or x.get('scale') or x.get('matrix') for x in j['nodes']]
def split(P,N,U,T,lim):
    e=np.sort(np.concatenate([T[:,[0,1]],T[:,[1,2]],T[:,[2,0]]]),1); u,inv=np.unique(e,axis=0,return_inverse=True); inv=inv.ravel().reshape(3,-1).T; L=np.linalg.norm(P[u[:,0]]-P[u[:,1]],axis=1); k=L>lim; id=np.full(len(u),-1); id[k]=len(P)+np.arange(k.sum()); a,b=u[k].T
    nn=N[a]+N[b]; nn/=np.linalg.norm(nn,axis=1)[:,None]; P=np.r_[P,(P[a]+P[b])/2]; N=np.r_[N,nn]; U=np.r_[U,(U[a]+U[b])/2]; out=[]
    M=id[inv]
    for t,m in zip(T,M):
        c=(m>=0).sum()
        if c==0: out.append(t)
        elif c==3: out+=[(t[0],m[0],m[2]),(m[0],t[1],m[1]),(m[2],m[1],t[2]),(m[0],m[1],m[2])]
        elif c==1:
            r=int(np.argmax(m>=0)); x,y,z=np.roll(t,-r); q=m[r]; out+=[(x,q,z),(q,y,z)]
        else:
            r=int(np.argmin(m>=0)); x,y,z=np.roll(t,-r); q,s=m[(r+1)%3],m[(r+2)%3]; out+=[(x,y,q),(x,q,s),(s,q,z)]
    return P,N,U,np.array(out),k.sum()
if __name__=='__main__':
    for w in('Kit','Sol','Dex','Rue'):
        P,N,U,T,im,nd=load(f'{sys.argv[1]}/{w}.glb'); a=len(T)
        for lim in (.05,.036,.028): P,N,U,T,k=split(P,N,U,T,lim)
        q,inv=np.unique(P.round(5),axis=0,return_inverse=True); inv=inv.ravel(); im['color'].save(f'{w}-color.png',compress_level=1); im['orm'].save(f'{w}-orm.png',compress_level=1); im['normal'].save(f'{w}-normal.png',compress_level=1)
        px=np.asarray(im['color'])/255.; H=px.shape[0]; c=px[(U[:,1]*H).astype(int)%H,(U[:,0]*H).astype(int)%H]; C=np.zeros((len(q),3)); n=np.zeros(len(q)); np.add.at(C,inv,c); np.add.at(n,inv,1)
        W=inv[T]; ok=(W[:,0]!=W[:,1])&(W[:,1]!=W[:,2])&(W[:,0]!=W[:,2]); T=T[ok]; W=W[ok]
        np.savez(f'{w}.npz',P=q,T=W,C=C/n[:,None],rp=P,rn=N,ru=U,rt=T,inv=inv); print(w,a,'->',len(T),'points',len(P),'nodes',nd,q.min(0).round(2),q.max(0).round(2))
