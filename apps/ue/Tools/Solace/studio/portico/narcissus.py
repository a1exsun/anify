"""Paperwhites, every flower develops from a split spathe."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from hall import *
c=V((2.941,2.308,.8925))
lathe('Balance',c,[(.074,0),(.08,.008),(.108,.069),(.112,.121),(.093,.163),(.046,.217),(.044,.239),(.039,.239),(.04,.213),(.081,.16),(.097,.092),(.066,.009)],glaze,28,lapis)
lathe('Balance • water',c,[(.093,.069),(.098,.080)],glaze,18,lapis)
lathe('Balance • neck',c,[(.045,.232),(.046,.24),(.038,.24)],gold,24,cap=False)
def flower(origin,d,tangent,r):
    d=d.normalized()
    a=d.orthogonal().normalized()
    b=d.cross(a)
    for j in range(6):
        angle=tangent+tau*j/6
        ra=a*cos(angle)+b*sin(angle);rb=d.cross(ra)
        vert=[];uv=[];fs=[]
        for i in range(6):
            t=i/5
            l=r*t
            half=r*(.035+.247*sin(pi*t)**.65)
            for k in [-1,0,1]:
                vert.append(origin+ra*(r*.09+l)+rb*k*half+d*(r*(.28*sin(pi*t*.94)+.09*k*k+.11*(j%2)+.034*k)))
                uv.append(sand(.09+.41*t,.29+k*.13))
            if i:
                for k in [0,1]:
                    idx=(i-1)*3+k
                    fs.append((idx,idx+3,idx+4,idx+1))
        mesh('Narcissus • tepal',vert,fs,uv,petal)
    tube('Corona',[origin+v*d*r for v in [0,.36,.55,.55,.28]],[.18*r,.21*r,.30*r,.24*r,.17*r],petal,10,blossom,cap=False)
    tube('Ovary',[origin-d*r*.39,origin+d*r*.15],[.10*r,.235*r],glaze,8,fern)
for i,(x,y,h,rot) in enumerate([(-.108,-.042,.463,-.62),(.038,.021,.628,.075),(.145,-.04,.524,1.15),(-.006,-.127,.404,.418),(.107,.061,.58,1.29)]):
    d=V((sin(rot),-cos(rot),.35+i*.114)).normalized()
    p=c+V((x,y,h))
    q=c+V((.12*x,.11*y,.225))
    pts=[q-.2161*Z,q,q.lerp(p,.57)-d*.034,p-.03*d,p]
    tube('Narcissus • stem',pts,.0036,oak,6,fern)
    flower(p,d,i*1.65,.058-i*.0022)
for i in range(10):
    t=i*2.39996
    axis=V((cos(t),sin(t),0))
    k=Z.cross(axis);vert=[];uv=[];fs=[]
    for j in range(10):
        a=j/9
        p=c+Z*(.172+(.186+.017*(i%4))*sin(1.9*a))+axis*(.015+.159*a**2)
        for b in [-1,0,1]:
            vert.append(p+k*(.003+.011*sin(pi*a))*b+axis*.005*abs(b))
            uv.append(fern(.46+.26*b,a))
        if j:
            for v in [0,1]:
                u=(j-1)*3+v;fs.append((u,u+1,u+4,u+3))
    mesh('Narcissus • leaf',vert,fs,uv,petal)
    tube('Leaf base',[vert[1],vert[1]-.104*Z],.0023,oak,5,fern)
save(out,'Portico')
if '--preview' in sys.argv:
    for o in list(scene.objects):
        if max(v.co.y for v in o.data.vertices)<1:o.hide_render=True
    studio((2.5,2.24,1.15),1.14)
    light((3.294,.085,2.2),(2.513,2.304,1.393),103,1.6,(.9,.96,1))
    photo(out/'meridian.png',(2.64,-.686,1.391),(2.536,2.291,1.114),lens=44,res=(983,1062),samples=12)
    photo(out/'paperwhite.png',(2.611,1.572,1.619),(2.95,2.347,1.261),lens=37,res=(790,978),samples=12)
    for o in list(scene.objects):
        if o.type=='MESH' and o.data.materials[0].name!='Screen':
            o.hide_render=min(v.co.y for v in o.data.vertices)>1
    photo(out/'coast.png',(1.40,4.248,1.64),(2.69,.832,1.443),lens=40,res=(902,1154),samples=12)

