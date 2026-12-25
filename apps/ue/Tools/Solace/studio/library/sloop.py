"""Channel packet, hand-shaped lofted hull, spinnaker and jib."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from chapters import *
base=V((cx,14.47,levels[2]))
def P(x,y,z):return base+V((x,y,z))
stock('Channel • walnut plinth',P(0,0,.026),(1.09,.252,.052),grain,.006)
stock('Channel • foot',P(0,0,.066),(.998,.207,.029),bark,.002)
for s in [-1,1]:
    lathe('Davit',P(.297*s,0,.08),[(.046,0),(.032,.021),(.017,.028),(.017,.118),(.031,.131)],gold,12)
    box('Chock',P(.297*s,0,.203),(.097,.085,.039),oak,bark,bevel=.006)
# Hull with carved waterlines, narrow at bow and transom wider at stern.
def station(s,r,level):
    x=-.67+1.299*s
    breadth=.108*(.05+sin(pi*s)**.68+.43*s**6)
    z=.182+level*.199+.16*(s-.47)**2+.09*(1-s)**9
    return P((x+.01)*(.66+.34*level**.63),breadth*r,z)
vs=[];fs=[];uv=[]
N=21
profile=[(0,0),(.57,.26),(.98,.78),(1,.87),(1,1),(-1,1),(-1,.87),(-.98,.78),(-.57,.26)]
# Winding along local X
for i in range(N):
    for r,l in profile:vs.append(station(i/(N-1),r,l))
for i in range(N-1):
    for j in range(9):
        a=9*i+j;b=9*i+(j+1)%9
        fs.append((a,b,b+9,a+9))
        tex=[rust,ink,leather,ink,rift,ink,leather,ink,rust][j]
        uv.append([tex(t/(N-1),v) for t,v in [(i,0),(i,1),(i+1,1),(i+1,0)]])
for i in (0,N-1):
    ids=list(range(9)) if i else list(reversed(range(9)))
    fs.append(tuple(9*i+k for k in ids))
    uv.append([bark(.5+profile[k][0]*.45,profile[k][1]) for k in ids])
hull=mesh('Channel • hull',vs,fs,uv,oak,True,True)
for p in hull.data.polygons:
    if p.index%9==4 or p.index>=180:p.use_smooth=False
for r in [-1,1]:
    tube('Gunwale',[station(i/(N-1),r,1) for i in range(N)],.008,gold,5)
for s in [-1,1]:
    for j in range(8):
        a=.23+j*.076
        p=station(a,s*.91,.66)
        tube('Port',[p-.011*Y*s,p+.007*Y*s],.012,gold,10)
        tube('Glass',[p+.006*Y*s,p+.009*Y*s],.007,oak,10,ink)
stock('Channel • cabin',P(.24,0,.423),(.239,.136,.091),paper,.004)
stock('Channel • coaming',P(.24,0,.470),(.259,.159,.023),bark,.002)
for j in range(4):stock('Cabin light',P(.156+.056*j,-.068,.427),(.039,.004,.041),ink,0)
for x,top in [(-.073,1.39),(.404,1.103)]:
    tube('Mast',[P(x,0,.36),P(x+.032,0,top)],[.016,.008],oak,9,grain)
    tube('Gaff',[P(x,-.007,top-.155),P(x+.28,-.007,top-.316)],.007,oak,6,grain)
    tube('Boom',[P(x,-.012,.51),P(x+.327,-.012,.51)],.009,oak,7,grain)
    tube('Stays',[P(x-.15,-.079,.39),P(x+.029,0,top-.21),P(x+.105,.08,.39)],.0022,oak,5,ink)
    vs=[P(x+.032,0,top),P(x+.203,.021,top-.037),P(x+.032,0,top-.073)]
    mesh('Pennant',vs,[(0,1,2)],[rust(0,1),rust(1,.5),rust(0,0)],cloth,False)
tube('Bowsprit',[P(-.523,0,.372),P(-.811,0,.469)],.009,oak,8,bark)
tube('Forestay',[P(-.782,0,.46),P(-.042,0,1.341),P(.433,0,1.078),P(.627,0,.413)],.0023,oak,4,ink)
def sail(name,p0,p1,p2,p3,depth,uv):
    v=[];fs=[];st=[]
    for j in range(10):
        t=j/9
        for i in range(8):
            u=i/7
            q=p0.lerp(p1,u).lerp(p3.lerp(p2,u),t)
            q.y-=depth*(.73+.27*sin(t*pi))*sin(pi*u)
            q.z+=.018*sin(pi*u)*(1-t)
            v.append(q);st.append(uv(u,t))
            if i and j:
                k=j*8+i
                fs.append((k-9,k-8,k,k-1))
    mesh(name,v,fs,st,cloth)
    for ix in [list(range(8)),list(range(72,80)),list(range(7,80,8))]:
        tube('Bolt rope',[v[i] for i in ix],.003,oak,4,paper)
sail('Mainsail',P(-.065,-.017,.51),P(.254,-.017,.51),P(.203,-.014,1.074),P(-.047,-.014,1.235),.078,canvas)
sail('Mizzen',P(.412,-.017,.51),P(.731,-.017,.51),P(.681,-.014,.791),P(.424,-.014,.948),.064,canvas)
sail('Storm jib',P(-.755,-.003,.491),P(-.105,-.009,.576),P(-.095,-.009,1.249),P(-.118,-.002,1.244),.092,paper)
tube('Clew',[P(-.105,-.008,.576),P(-.063,0,.461)],.003,oak,4,bark)
# Window has a blind slat protruding as far as 14.57485 and a sill at 14.567.
# Use a shallower built-in. Front datum stays intact and hardware is unchanged in height.
for ob in scene.objects:
    for v in ob.data.vertices:
        v.co.y=14.31+.75*(v.co.y-14.31)
    ob.data.update()
save(out,'Library')
if '--preview' in sys.argv:
    studio((cx,13.73,1.2),1.88)
    light((2.4,10.3,2.3),(-1.74,14.22,1.31),271,2.2,(1,.935,.85))
    photo(out/'full.png',(1.34,8.84,1.655),(cx,14.409,1.398),lens=32,res=(1512,801),samples=10)
    photo(out/'red.png',(-.595,12.35,1.883),(cx,14.481,1.729),lens=40,res=(1000,944),samples=12)
    photo(out/'shelf.png',(1.10,13.215,1.456),(1.908,14.356,1.675),lens=40,res=(904,855),samples=12)

