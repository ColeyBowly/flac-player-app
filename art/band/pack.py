# Packs the four musicians for the game: y up, feet on 0, facing +z. One gzipped file each, plus pictures.
import json,struct,gzip,sys,os,numpy as np
from PIL import Image,ImageDraw
out=sys.argv[1]; os.makedirs(out,exist_ok=True)
for w in('Kit','Sol','Dex','Rue'):
    d=np.load(w+'.npz'); k=np.load(w+'-w.npz'); B=json.load(open(w+'-bones.json')); base=d['P'][:,2].min(); t=lambda v:np.stack([v[...,0],v[...,2],-v[...,1]],-1)
    P=t(d['rp']+k['tuck'][d['inv']]-[0,0,base]); N=t(d['rn']); U=d['ru']; I=d['rt']; inv=d['inv']; idx=k['idx'][inv]; val=k['val'][inv]
    # the old hands go; the new ones come with four small patches of paint, put where the picture has room
    I=I[~k['gone'][inv][I].all(1)]; used=np.unique(I); mp=np.full(len(P),-1); mp[used]=np.arange(len(used)); P,N,U,idx,val=P[used],N[used],U[used],idx[used],val[used]; I=mp[I]
    col,nor,orm=[np.array(Image.open(f'{w}-{a}.png').resize((1024,1024),3)) for a in('color','normal','orm')]; im=Image.new('L',(1024,1024)); dr=ImageDraw.Draw(im); [dr.polygon([tuple(x) for x in t_],fill=255,outline=255) for t_ in (U[I]*1024).tolist()]
    busy=(np.asarray(im)>0).astype(int).cumsum(0).cumsum(1); busy=np.pad(busy,((1,0),(1,0))); side=next((z for z in range(168,40,-4) if (busy[z:,z:]-busy[:-z,z:]-busy[z:,:-z]+busy[:-z,:-z]==0).any()),None); e=busy[side:,side:]-busy[:-side,side:]-busy[side:,:-side]+busy[:-side,:-side]; yy,xx=np.argwhere(e==0)[0]
    skin=k['skin']; nail=np.array([.27,.07,.36]) if w=='Rue' else np.clip(skin*1.10+.05,0,1); M_=k['hm']; mats=np.unique(M_); row=side/len(mats); print(w,'paint patch',side,'at',xx,yy,'skin',skin.round(2)); ramp=np.linspace(0,1,side)[None,:,None]
    for r_,m in enumerate(mats):
        c=[skin,nail,np.array([.045,.045,.055]),np.array([.86,.62,.18])][m]; a,b=int(yy+r_*row),int(yy+(r_+1)*row); dark=np.array([.60,.42,.38]) if m==0 else np.array([.55]*3); col[a:b,xx:xx+side]=np.clip(c*(dark+(1-dark)*ramp),0,1)*255; nor[a:b,xx:xx+side]=(128,128,255); orm[a:b,xx:xx+side]=np.concatenate([(.35+.65*ramp)*255,np.full_like(ramp,[150,70,135,70][m]),np.full_like(ramp,[0,0,0,255][m])],-1)
    at=np.searchsorted(mats,M_); pad=6; hu=np.stack([(xx+pad+k['hs']*(side-2*pad))/1024,(yy+(at+.5)*row)/1024],1); I=np.r_[I,k['ht']+len(P)]; P=np.r_[P,t(k['hp']-[0,0,base])]; N=np.r_[N,t(k['hn'])]; U=np.r_[U,hu]; idx=np.r_[idx,k['hi']]; val=np.r_[val,k['hv']]
    # order triangles and points for the graphics card's cache by walking the texture
    lo,hi=P.min(0),P.max(0); q=np.round((P-lo)/(hi-lo)*65535).astype('<u2'); n8=np.round(N*127).astype('i1'); u=np.round(np.clip(U,0,1)*65535).astype('<u2'); W=np.floor(val*255+.5).astype(int); W[:,0]+=255-W.sum(1); assert W.min()>=0 and len(P)<65536
    V=np.zeros(len(P),dtype=[('p','<u2',3),('o','<u2'),('n','i1',3),('m','i1'),('u','<u2',2),('j','u1',4),('w','u1',4)]); V['p']=q; V['n']=n8; V['u']=u; V['j']=idx; V['w']=W
    nm={b['name']:i for i,b in enumerate(B)}; f=lambda v:[round(float(x),4) for x in t(np.array(v)-[0,0,base])]; g=lambda v:[round(float(x),4) for x in t(np.array(v))]
    hands={b['name'][-1]:{**{a:g(v) for a,v in b['hand'].items()},'round':[[round(v,4) for v in r_] for r_ in b['round']]} for b in B if 'hand' in b}
    J=dict(name=w,points=len(P),tris=len(I),lo=lo.round(5).tolist(),size=(hi-lo).round(5).tolist(),bones=[[b['name'],nm[b['parent']] if b['parent'] else -1,f(b['head']),f(b['tail'])] for b in B],hands=hands)
    h=json.dumps(J,separators=(',',':')).encode(); h+=b' '*(-len(h)%4); raw=struct.pack('<I',len(h))+h+V.tobytes()+I.astype('<u2').tobytes()
    open(f'{out}/{w.lower()}.bin','wb').write(gzip.compress(raw,9,mtime=0))
    Image.fromarray(col).save(f'{out}/{w.lower()}.webp',quality=86,method=6)
    # bumps in red and green; roughness in blue; metal as its own small grey picture
    n,o=nor,orm; print(w,len(P),len(I),'bones',len(B),'metal is 0/1',float(np.mean((o[...,2]>40)&(o[...,2]<215)).round(3)),'ao',o[...,0].min(),o[...,0].mean().round())
    Image.fromarray(np.dstack([n[...,0],n[...,1],o[...,1]])).save(f'{out}/{w.lower()}-n.webp',quality=88,method=6); Image.fromarray(np.dstack([o[...,2],o[...,0],o[...,2]*0])).resize((512,512),3).save(f'{out}/{w.lower()}-m.webp',quality=80,method=6)
