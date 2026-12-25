"""Field guide library. Furniture remains inside the original built-in footprint."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Library')
img=out/'T_SolaceS9Volumes.png'
oak=material('MI_S9Volumes',rough=.68,texture=img)
gold=material('MI_Brass',(.77,.52,.22),.33,1)
lamp=material('MI_LampGlow',(1,.88,.65),glow=[1,.86,.7,.8])
cloth=material('MI_S9Canvas',rough=.87,texture=img,dual=True)
timber=sprite(0,576,416,416);moss=sprite(448,576,224,224)
canvas=sprite(704,576,288,224);paper=sprite(448,832,224,160)
rust,ink,bark,leather,ivory,sage=[sprite(704+i%3*106,832+i//3*96,72,64) for i in range(6)]
spines=[sprite(i%4*256,i//4*72,224,40) for i in range(32)]
palette=[ink,moss,leather,rust,paper,sage,rust,bark]
turn=Q(Z,pi)
def grain(u,v):return timber(.08+.83*v,u)
def rift(u,v):return timber(.217+.14*v,u)
xs=[-2.96+.974*i for i in range(7)]
levels=[.1605+.431*i for i in range(7)]
R=random.Random(733)
cx=xs[3];cy=14.462
def stock(name,p,d,uv,bev=.0015):
    return box(name,p,d,oak,uv,bevel=bev)
def casework():
    stock('Toe',(cx,14.464,.0665),(5.786,.19,.133),bark,0)
    stock('Lining',(cx,14.633,.5*(2.753+.131)),(5.877,.034,2.753-.131),moss,0)
    for j,z in enumerate(levels):
        limits=[(-2.979,2.903)] if j not in [3,4,5] else [(-2.979,xs[2]),(xs[4],2.903)]
        for a,b in limits:
            p=(a+b)/2
            stock('Shelf %d'%j,(p,14.464,z-.0175),(b-a,.303,.035),rift,.002)
            if j>1:
                box('Museum strip',(p,14.359,z-.038),(b-a-.062,.014,.007),lamp)
    for i,x in enumerate(xs):
        stock('Standard %d'%i,(x,14.464,1.437 if i!=3 else .567),(.039,.304,2.612 if i!=3 else .876),timber,.0015)
        if i!=3:stock('Inlay',(x,14.313,1.435),(.013,.005,2.59),leather,.0007)
    for i in range(6):
        x=xs[i]+.487
        for s in [-1,1]:
            stock('Sideboard door',(x+s*.231,14.339,.358),(.458,.037,.38),moss if i not in (2,3) else grain,.004)
            for z in (.216,.498):stock('Hinge',(x+s*.458,14.369,z),(.037,.035,.025),bark,0)
            rail('Surround',(x+s*.231,14.323,.358),.427,.353,[(0,-.001),(0,.01),(.006,.01),(.013,.003),(.013,-.001)],oak,grain,turn)
            tube('Latch',[(x+s*.083,14.328,.428),(x+s*.083,14.312,.428)],.015,gold,10)
    stock('Crown',(cx,14.475,2.754),(5.86,.308,.026),grain,.002)
    # Bowed inner trim evokes a curved ceiling without reducing headroom
    def arch(t):
        return V((cx+.959*cos(pi*t),14.435,2.157+.531*sin(pi*t)))
    tube('Brass spring line',[arch(i/48) for i in range(49)],.012,gold,6)
    for i in range(49):
        if i%4==0:
            p=arch(i/48)
            tube('Arch • peg',[p,p+Y*.19],.006,gold,6)
    for s in [-1,1]:
        stock('Upright',(cx+s*.953,14.444,1.59),(.023,.035,1.137),timber)
def volume(p,h,d,w,j,flat=False):
    # Each spine is a separate UV island within a closed hardcover.
    q=Q(Y,pi*.5) if flat else Q()
    cover=palette[(j%8+3*(j//8))%8]
    ob=box('Volume %02d'%(j+1),p,(w,d,h),oak,cover,q)
    for f in ob.data.polygons:
        normal=q.inverted()@f.normal
        if abs(normal.x)>.5: continue
        for i in f.loop_indices:
            v=q.inverted()@(ob.data.vertices[ob.data.loops[i].vertex_index].co-V(p))
            u=.5-v.x/w;b=.5+v.z/h
            if f.normal.y<-.5:uv=spines[j](1-b,u)
            elif abs(normal.z)>.5:uv=paper(.5+v.y/d,u)
            else:uv=cover(u,b)
            ob.data.uv_layers.active.data[i].uv=uv
def rank(x,z,count,first,pitch=.052):
    for j in range(count):
        h=.226+R.uniform(-.013,.02)+(j//4*3+first)%5*.018
        w=R.uniform(.76,.98)*pitch
        d=.165+.115*h+R.uniform(-.014,.023)
        volume((x+pitch*(j+.5),14.597-d*.5-R.random()*.049,z+.5*h),h,d,w,(j+first)%32)
def stack(x,z,n,start):
    for k in range(n):
        w=R.uniform(.037,.058)
        volume((x+R.uniform(-.013,.013),14.459,z+w/2),.339-k*.018,.206,w,(start+k)%32,True)
        z+=w
def archive(x,z,c,number):
    stock('Cedar • box',(x,cy,z+.119),(.387,.273,.238),c,.004)
    stock('Cedar • lid',(x,cy,z+.246),(.397,.284,.023),grain,.003)
    stock('Cedar • plate',(x,14.325,z+.13),(.171,.011,.066),bark,0)
    ob=stock('Cedar • ex libris',(x,14.3194,z+.13),(.153,.0014,.043),paper,0)
    for f in ob.data.polygons:
        if f.normal.y<-.5:
            for k in f.loop_indices:
                v=ob.data.vertices[ob.data.loops[k].vertex_index].co
                ob.data.uv_layers.active.data[k].uv=spines[number](.5-(v.x-x)/.153,.5+(v.z-z-.13)/.043)
def cabinet():
    casework()
    for j in range(1,6):
        for i in range(6):
            if i in (2,3) and j>1:continue
            z=levels[j];x=xs[i]+.487
            style=[[2,3,0,1,0,3],[3,1,0,0,2,0],[1,0,0,0,3,2],[0,2,0,0,1,3],[2,0,0,0,0,1]][j-1][i]
            first=(i*8+j*5)%32
            if style==0:rank(x-.436,z,16,first)
            elif style==1:
                archive(x-.22,z,sage,first);archive(x+.21,z,bark,(first+1)%32)
            elif style==2:
                rank(x-.446,z,9,first);stack(x+.245,z,4,(first+3)%32)
            else:
                archive(x-.23,z,moss,first);rank(x+.025,z,7,(first+11)%32)
cabinet()

