"""Marsh lights • ash wall panels, mohair headboard, celadon shades, night clock and book."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Moon')
tex=out/'T_SolaceS9Mooring.png'
porcelain=material('MI_S9Mooring',rough=.44,texture=tex)
linen=material('MI_S9MooringLinen',rough=.82,texture=tex)
shade=material('MI_S9MooringShade',rough=.68,texture=tex,glow=[1,.72,.43,.67],dual=True)
brass=material('MI_Brass',(.8,.56,.26),.35,1)
lightbulb=material('MI_LampGlow',(.89,.76,.61),glow=[1,.89,.71,1.55])
painting=sprite(0,0,992,416)
wood=sprite(0,448,320,352);teal=sprite(352,448,320,352);ivory=sprite(704,448,288,352)
clock=sprite(0,832,160,160);celadon=sprite(192,832,288,160)
stone=sprite(512,832,224,160);rust=sprite(768,832,96,160);dark=sprite(896,832,96,160)
def H(u,v):return wood(v,u)
def W(u,v):return wood(.22+.11*v,u)
q=Q(Z,pi)
def wall():
    box('Wall',(6.91,14.551,1.39),(4.714,.028,2.746),porcelain,dark)
    for i in range(9):
        x=6.91+.52*(i-4)
        w=.514
        def rhythm(u,v,k=i):return wood(.51*(1-u if k%2 else u)+.073*(k%7),v)
        box('Marquetry',(x,14.527,1.395),(w,.026,2.746),porcelain,rhythm,bevel=.004)
        if 1<i<7:
            top=1.345+.102*sin(pi*(i-1)/6)
            panel('Padded arch',(x,14.465,(top+.0175)*.5),.513,top-.0175,.104,linen,.115,.035,teal,Q(X,pi/2),n=4)
            loop=[V((x+a,14.419,(top+.0175)*.5+b)) for a,b in rounded(.235,(top-.0175)/2-.022,.089,n=5)]
            tube('Welt',loop+[loop[0]],.004,linen,6,teal,False)
        else:
            box('Skirt',(x,14.499,.624),(.513,.032,.019),porcelain,H,bevel=.002)
            for j in range(10):
                box('Reed',(x+(j-4.5)*.051,14.501,1.693),(.032,.027,2.13),porcelain,wood,bevel=.005)
    for h in [1.495,2.746]:
        box('Crown',(6.91,14.476,h),(4.711,.066,.031),porcelain,W,bevel=.003)
        box('Inset LED',(6.91,14.470,h-.018),(4.687,.029,.006),lightbulb)
    box('Border',(6.91,14.492,2.106),(2.21,.049,1.017),linen,ivory,bevel=.005)
    box('Moonrise',(6.91,14.467,2.106),(2.018,.006,.847),linen,painting,q)
    rail('Ebony rail',(6.91,14.502,2.106),2.24,1.05,[(0,0),(0,.056),(.013,.064),(.03,.06),(.034,.00)],porcelain,dark,q)
    rail('Leaf',(6.91,14.47,2.106),2.054,.88,[(0,0),(0,.009),(.007,.012),(.009,0)],brass,turn=q)
def night(s):
    x=6.91+s*1.545;y=14.316
    for a in [-1,1]:
        for b in [-1,1]:
            lathe('Foot',(x+a*.236,y+b*.146,.0175),[(.019,0),(.028,.09),(.033,.124)],porcelain,10,wood)
            lathe('Metal tip',(x+a*.236,y+b*.146,.0175),[(.020,0),(.022,.027)],brass,10)
        box('Cheek',(x+a*.277,y,.321),(.037,.36,.407),porcelain,wood,bevel=.005)
    box('Deck',(x,y,.13),(.59,.361,.034),porcelain,H,bevel=.005)
    box('Backing',(x,14.494,.326),(.536,.023,.388),porcelain,dark)
    for i in [0,1]:
        z=.2395+i*.182
        box('Drawer',(x,y,z),(.516,.352,.174),porcelain,H,bevel=.005)
        rail('Recess',(x,14.143,z),.493,.157,[(0,0),(.004,.007),(.025,.007),(.029,-.002)],porcelain,W,q)
        for a in [-1,1]:
            box('Stem',(x+.068*a,14.132,z+.014),(.014,.025,.018),brass)
        box('Pull',(x,14.116,z+.014),(.174,.012,.013),brass,bevel=.002)
    panel('NightTop',(x,y,.538),.63,.378,.044,porcelain,.039,.005,stone,n=4)
    l=x+s*.057
    origin=(l,14.289,.56)
    lathe('Lamp base',origin,[(.092,0),(.092,.012),(.079,.018)],brass,24)
    lathe('Porcelain',origin,[(.071,.016),(.078,.023),(.087,.056),(.109,.135),(.109,.165),(.098,.201),(.07,.235),(.04,.245),(.038,.275),(.045,.289),(.046,.297)],porcelain,36,celadon,lambda i,t:.003*cos(t*12) if 1<i<8 else 0)
    lathe('Finial',origin,[(.04,.297),(.044,.31),(.025,.317),(.013,.33),(.011,.507),(.017,.516),(.014,.525)],brass,16)
    lathe('Pleat',origin,[(.183,.339),(.126,.493)],shade,64,ivory,lambda i,t:.005*cos(32*t),cap=False)
    for z,r in [(.339,.187),(.491,.131)]:
        lathe('Band',origin,[(r,z-.005),(r+.001,z+.005)],brass,32,cap=False)
    lathe('Diffuser',origin,[(.179,.341),(.175,.345)],lightbulb,24)
    for k in range(3):
        u=k*tau/3
        tube('Arm',[(l,14.289,1.044),(l+.128*cos(u),14.289+.128*sin(u),1.049)],.003,brass,6)
def alarm():
    # Face toward -Y, along the opening
    x,y=5.552,14.211
    for s in [-1,1]:
        tube('Clock foot',[(x+.052*s,y,.560),(x+.035*s,y,.6)],.009,brass,9)
    def bezel(name,cy,r,h,mat,uv):
        p=V((x,cy,.645));a=roundtop(name,(0,0,0),[(r,0),(r,h)],mat,32,uv)
        rot=q@Q(X,-pi/2)
        for v in a.data.vertices:v.co=p+rot @ v.co
        for k in a.data.polygons[-1].loop_indices:
            v=a.data.vertices[a.data.loops[k].vertex_index].co-p
            a.data.uv_layers.active.data[k].uv=uv(.5-.497*v.x/r,.5+.497*v.z/r)
    bezel('Dial rim',y+.044,.076,.076,brass,plain)
    bezel('Dial',y-.03,.071,.006,linen,clock)
    for a,h in [(-.99,.038),(1.13,.052)]:
        tube('Hand',[(x,y-.036,.645),(x+sin(a)*h,y-.039,.645+cos(a)*h)],.0027,brass,7)
    lathe('Bell',(x,y,.711),[(.009,0),(.01,.017),(.016,.02),(.014,.025)],brass,12)
def journal():
    p=V((8.266,14.245,.56));rot=Q(Z,.138)
    for h,b in [(0,porcelain),(.0249,linen)]:
        for z in [.002,.023]:box('Journal',p+Z*(z+h),(.156,.209,.004),b,rust if h else dark,rot,.0008)
        box('Leaves',p+Z*(.0125+h),(.147,.204,.018),linen,ivory,rot)
    tube('Pencil',[p+rot@V((-.048,-.078,.0548)),p+rot@V((.034,.069,.0548))],.005,brass,8)
wall();night(-1);night(1);alarm();journal()
save(out,'Moon')
if '--preview' in sys.argv:
    with bpy.data.libraries.load(str(out.parents[1]/'Models/Tide/Tide.blend')) as (a,b):b.objects=list(a.objects)
    for o in b.objects:scene.collection.objects.link(o)
    studio((6.91,13.79,.98),2.17)
    photo(out/'bedside.png',(6.27,7.153,2.293),(6.91,13.835,1.27),46,(1250,854),16)
    photo(out/'night.png',(6.288,12.885,1.38),(5.39,14.33,.833),58,(930,890),12)

