"""Voyage | a travel chest in malachite hide, a hat, trinket dish and an inlaid mountain panel."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from cordovan import *
existing()
group('Voyage')
rev=Q(Z,pi)
facing=rev@Q(X,-pi/2)
box('Plinth',(11.09,9.247,.058),(1.593,.408,.116),m,coffee,bevel=.006)
box('Carcass',(11.09,9.265,.503),(1.676,.466,.807),m,wood,bevel=.006)
box('Edge',(11.09,9.235,.911),(1.697,.502,.021),g,bevel=.003)
panel('VoyageTop',(11.09,9.235,.943),1.734,.524,.054,m,.022,.005,wood)
for j in range(3):
    x=11.09+.563*(j-1)
    for i in (0,1):
        z=.309+.391*i
        box('Drawer',(x,9.021,z),(.552,.041,.377),m,viridian,bevel=.004)
        box('Field',(x,8.999,z),(.488,.008,.315),m,wood,bevel=.002)
        box('Handle',(x,8.986,z+.051),(.179,.021,.032),g,bevel=.004)
        for s in (1,-1):
            box('Inset',(x+.25*s,8.999,z),(.006,.006,.331),g,bevel=.001)
# Curved, piped case. Each interior band follows the exact profile of the lid.
o=V((10.647,9.233,.970))
p=Q(Z,-.048)
def P(x,y,z):return o+p@V((x,y,z))
for x in (-.23,.23):
    for y in (-.13,.13):
        lathe('Foot',P(x,y,0),[(.021,0),(.021,.012),(.016,.02)],g,12)
profile=[(.271,.162,.014),(.291,.179,.022),(.301,.183,.051),(.306,.182,.171),(.305,.180,.213),(.303,.179,.218),(.301,.18,.232),(.295,.169,.268),(.282,.147,.298),(.276,.104,.324),(.263,.06,.336),(.26,.017,.343)]
rings('Portmanteau',[[P(x,y,z) for x,y in rounded(w,d,min(.048,d*.52),5)] for w,d,z in profile],hide,viridian)
for i in (2,4,6):
    w,d,z=profile[i]
    pts=[P(x,y,z) for x,y in rounded(w,d,.048,6)]
    tube('Welt',pts+[pts[0]],.0058,hide,5,coffee,cap=False)
for s in (-1,1):
    x=s*.168
    pts=[(y*sign,z) for sign in (-1,1) for w,y,z in (profile if sign==-1 else profile[::-1])]
    tube('Leather wraps',[P(x,y,z) for y,z in pts],.014,hide,8,oak)
    for delta in (-.014,.014):
        tube('Gilt thread',[P(x+delta,y,z) for y,z in pts],.002,m,4,buff)
    for z in (.176,.234):
        panel('Latch',P(x,-.196,z),.061,.051,.012,g,.009,.002,plain,p@facing,n=2)
    box('Bridle',P(x,-.207,.218),(.036,.018,.069),g,plain,p,.005)
    box('Eye',P(x,-.217,.21),(.016,.006,.021),hide,coffee,p,.002)
    box('Corner',P(s*.285,-.161,.048),(.039,.038,.060),hide,coffee,p,.006)
    tube('Stud',[P(s*.285,-.181,.043),P(s*.285,-.186,.043)],.007,g,10)
    tube('Handle lug',[P(.105*s,0,.336),P(.105*s,0,.367)],.017,g,10)
tube('Carry',[P(x,0,z) for x,z in [(-.11,.357),(-.094,.409),(-.076,.424),(.076,.424),(.094,.409),(.11,.357)]],[.011,.013,.017,.017,.013,.011],hide,10,coffee)
box('Pocket',P(0,-.189,.136),(.16,.019,.129),hide,coffee,p,.006)
box('Frame',P(0,-.199,.136),(.141,.007,.105),g,plain,p,.002)
artcard('ISLE',P(0,-.203,.136),.128,.093,m,labels[2],p@rev)
# A warm felt cloche with a rolled brim, grosgrain hatband and asymmetrical bow.
a=V((11.218,9.245,.97))
def hat(name,prof,uv):
    rows=[]
    for r,z in prof:
        def v(t):
            dz=(.012*cos(2*t)+.006*sin(t))*(r/.215)**6
            return a+V((r*cos(t),r*.865*sin(t),z+dz))
        rows.append([v(tau*j/40) for j in range(40)])
    return rings(name,rows,m,uv)
hat('Crown',[(.069,0),(.134,.003),(.212,.022),(.218,.031),(.205,.037),(.135,.026),(.121,.027),(.116,.119),(.102,.16),(.086,.173),(.049,.161)],buff)
hat('Grosgrain',[(.122,.031),(.124,.037),(.122,.066),(.119,.068)],saddle)
for s in (-1,1):
    panel('Ribbon',a+V((-.07+s*.033,-.089-.021*s,.052)),.062,.044,.019,hide,.012,.004,saddle,Q(Z,-.57)@Q(Y,s*.246),n=2)
# jewellery
d=V((11.667,9.199,.97))
roundtop('Dish',d,[(.081,0),(.092,.006),(.146,.024),(.164,.045),(.158,.052),(.143,.031),(.09,.014),(.068,.011)],hide,36,sky)
lathe('Lip',d,[(.161,.042),(.166,.048),(.156,.051)],g,36,cap=False)
for s in (1,-1):
    o2=d+X*.035*s
    path=[o2+V((.026*cos(t),.026*sin(t),.0169)) for t in [tau*i/24 for i in range(25)]]
    tube('Hoop',path,.005,g,7,cap=False)
    lathe('Pearl',o2+Y*.029,[(.007,.011),(.012,.021),(.006,.03)],hide,12,linen)
# Layered marquetry silhouette at elevation 1.96 m. Negative Y face.
c=V((11.09,9.4986,1.947))
panel('Relief',c-Y*.026,1.422,.791,.055,m,.082,.009,coffee,facing)
panel('Keyline',c-Y*.056,1.366,.73,.012,g,.074,.003,plain,facing)
panel('Daybreak',c-Y*.061,1.343,.71,.013,m,.068,.004,sky,facing)
def panelpart(name,verts,z,uv):
    # coordinates run left to right in UE
    pts=[c+V((-x,-z,h)) for x,h in verts]
    tex=[uv(.5+x/1.347,.5+h/.712) for x,h in verts]
    face=tuple(range(len(pts)))
    if sum(a*b1-b*a1 for (a,b),(a1,b1) in zip(verts,verts[1:]+verts[:1]))>0:face=face[::-1]
    n=len(pts)
    back=[v+Y*(z-.06725) for v in pts]
    surfaces=[face]
    coords=[[tex[idx] for idx in face]]
    for i,j in zip(face,face[1:]+face[:1]):
        surfaces.append((j,i,i+n,j+n))
        coords.append([uv(1,.12),uv(.03,.12),uv(.03,.21),uv(1,.21)])
    return mesh(name,pts+back,surfaces,coords,m,False,True)
panelpart('Sun',[(-.327+.135*cos(i*tau/42),.149+.135*sin(i*tau/42)) for i in range(42)],.069,flax)
for j,(uv,profile) in enumerate([
    (blue,[(-.63,.027),(-.438,.116),(-.239,.034),(-.078,.123),(.012,.084),(.236,.239),(.314,.126),(.416,.191),(.63,.051)]),
    (viridian,[(-.63,-.034),(-.445,.038),(-.32,-.04),(-.055,.024),(.07,-.048),(.426,.093),(.63,-.022)]),
    (coffee,[(-.63,-.075),(-.412,-.019),(-.245,-.115),(-.089,-.055),(.098,-.132),(.479,-.053),(.63,-.081)]),
    (oak,[(-.63,-.106),(-.345,-.186),(-.218,-.152),(-.041,-.201),(.143,-.15),(.426,-.119),(.63,-.164)])]):
    panelpart('Peak',profile+[(.63,-.256),(-.63,-.256)],.070+j*.0017,uv)
panelpart('Snow',[(.115,.155),(.236,.239),(.314,.126),(.261,.168),(.241,.149),(.203,.194),(.166,.152)],.072,linen)
for j in range(6):
    t=c+V((.052+j*.078,-.079,-.242))
    h=.198+.082*sin(j*2.1)
    box('Trunk',t+.063*Z,(.01,.01,.126),m,coffee)
    for i in range(3):
        x=-.052-j*.078;v=-.17+.041*i;r=.057-.01*i
        panelpart('Cedar',[(x-r,v),(x,v+h*(.61-.084*i)),(x+r,v)],.082+i*.0016+j*.00051,ebony)
save(out,'Voyage')
if '--preview' in sys.argv:
    studio((11.02,9.28,1.257),1.17)
    photo(out/'voyage.png',(11.458,6.173,1.791),(11.038,9.271,1.304),38,(741,812),17)
    photo(out/'case.png',(11.127,8.146,1.641),(10.689,9.209,1.141),49,(737,584),14)

