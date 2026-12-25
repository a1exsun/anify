"""Bias | hanging cloth, cedar shoulders, piping, seams and cuff curves."""
from pathlib import Path
import sys,numpy as np
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from cordovan import *
existing()
fabric=material('MI_S9Bias',rough=.79,texture=out/'T_SolaceS9Bias.png',dual=True)
swatches=[sprite(i%4*256,i//4*512,224,480) for i in range(8)]
toiles=np.load(out/'weighted'/'garment180.npy')
def coat(x,angle,pattern,shade,border):
    q=Q(Z,angle)
    o=V((x,6.55,0))
    def pos(v):return o+q@V(v)
    pick=swatches[shade]
    tube('Hook',[pos((0,0,1.874)),pos((0,0,1.924)),pos((0,-.013,1.937))]+[pos((0,-.023*cos(t),1.96655+.023*sin(t))) for t in [pi*j/13 for j in range(-2,16)]],.0039,g,6)
    tube('Shoulder',[pos((0,d,h)) for d,h in [(-.195,1.799),(-.176,1.82),(-.076,1.852),(-.035,1.871),(0,1.879),(.035,1.871),(.076,1.852),(.176,1.82),(.195,1.799)]],[.012,.019,.012,.016,.018,.016,.012,.019,.012],m,7,oak)
    rows=toiles[pattern,::-4,::2]
    front=[[pos(v) for v in row] for row in rows]
    # Place image seam at the back, repeating only the fabric itself
    shift=lambda loop:list(loop[12:])+list(loop[:12])
    wr=[shift(row) for row in front]
    garment=rings('Jacket',wr,fabric,pick,cap=False)
    # Lay out the circumferential seam by length. This avoids compressing the print around the side seam.
    me=garment.data
    dist=unwrap(wr[5]+[wr[5][0]])
    for j,f in enumerate(me.polygons):
        k=j%24;l=j//24
        for id,a,b in zip(f.loop_indices,[k,k+1,k+1,k],[l,l,l+1,l+1]):
            me.uv_layers.active.data[id].uv=pick(dist[a],b/12)
    ring=front[-1]
    collar=[[pos((.048*cos(t),.080*sin(t),z-.015*cos(t))) for t in [i*tau/24 for i in range(24)]] for z in (1.887,1.898 if pattern==2 else 1.911)]
    rings('Neck', [ring]+collar,fabric,lambda u,v:pick(u,.84+.145*v),cap=False)
    if pattern in (0,1):
        for sign in (-1,1):
            vs=[pos(v) for v in [(.04,sign*.009,1.895),(.018,sign*.081,1.897),(.054,sign*.098,1.802),(.072,sign*.038,1.836)]]
            mesh('Collar point',vs,[(0,1,2,3)],[pick(u,v) for u,v in ((.20,.978),(.29,.967),(.31,.85),(.21,.897))],fabric,False)
            tube('Facing',vs[1:],.002,m,4,border)
    tube('Overlock',collar[-1]+[collar[-1][0]],.003,m,4,border,cap=False)
    tube('Hem',front[0]+[front[0][0]],.003,m,4,border,cap=False)
    tube('Placket',[row[0]+q@X*.0018 for row in front[:-1]],.0048,m,5,border)
    for k in [4,6,8,10]:
        p=front[k][0]
        tube('Button',[p,p+q@X*.008],.0075,g,7)
    # Taper the sleeve axis with the side seam instead of hanging a straight cylinder.
    for s in (-1,1):
        sleeve=[]
        length=(.481,.54,.229,.48)[pattern]
        for i in range(9):
            a=i/8
            z=1.80-length*a+.024*(s<0)*sin(pi*a)
            y=(.19 if pattern==2 else .20)+.021*sin(pi*a*.92)
            r=.038+.020*(1-a)+.005*sin(a*pi*3+shade)
            cx=.017*sin(a*pi*.8+s*.32)+.009*a
            pts=[]
            for j in range(10):
                t=j*tau/10
                pts.append(pos((cx+r*cos(t),s*y+r*.63*sin(t),z-.021*s*sin(t)+.004*cos(3*t+a*8))))
            sleeve.append(pts)
        top=[pos((.0,.168*s,1.841))+q@V((.028*cos(t),.028*sin(t),-.011*s*sin(t))) for t in [j*tau/10 for j in range(10)]]
        mid=[v.lerp(w,.42)+s*Y*.006+.005*Z for v,w in zip(sleeve[0],top)]
        sleeve[0]=[v.lerp(w,.24) for v,w in zip(sleeve[0],sleeve[1])]
        rows2=sleeve[8::-1]+[mid,top]
        rings('Sleeve',rows2,fabric,lambda u,v:pick(u*.372,v*length*1.14))
        cuff=rows2[0]
        tube('Binding',cuff+[cuff[0]],.0039,m,4,border,cap=False)
        side=[row[2 if s==1 else 7] for row in rows2]
        tube('Seam',side,.00165,m,4,border)
    return garment

