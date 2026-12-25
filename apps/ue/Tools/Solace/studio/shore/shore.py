"""Low upholstered seat at the foot of the bed with a field guide and a rolled bolster."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group("Shore")
img=out/'T_SolaceS9Tidal.png'
rug=material('MI_S9ShoreRug',rough=.9,texture=img)
cloth=material('MI_S9Shore',rough=.78,texture=img)
frame=material('MI_S9Tidal',rough=.47,texture=img)
brass=material('MI_Brass',(.78,.59,.29),.32,1)
weave=sprite(0,0,800,656);seat=sprite(832,0,160,656)
paper=sprite(0,688,250,304);grain=sprite(288,688,304,304)
clay,green,bone,camel,rust,ink=[sprite(624+128*(j%3),688+168*(j//3),96,136) for j in range(6)]
def S(u,v):return seat(v,u)
def dark(u,v):return grain(v,u)
# Return the rug before the sill. Feet rechecked against this receiving surface.
panel('ShoreRug',(6.91,12.755,.00875),4.54,3.59,.0175,rug,.067,.005,weave,Q(Z,pi),n=6)
for a in [-1,1]:
    for b in [-1,1]:
        x=6.91+.71*a;y=11.88+.207*b
        p=(x,y,.0175)
        lathe('BenchFoot',p,[(.031,0),(.036,.09),(.042,.156),(.049,.222),(.049,.271),(.044,.288),(.055,.305),(.055,.351)],frame,14,grain)
        lathe('Ferrule',p,[(.032,0),(.036,.065),(.037,.069)],brass,14)
        lathe('Collar',p,[(.049,.265),(.049,.274)],brass,14)
    box('Lattice rail',(6.91,11.88+a*.194,.172),(1.471,.045,.043),frame,dark,bevel=.005)
    box('End rail',(6.91+.72*a,11.88,.172),(.058,.437,.044),frame,grain,bevel=.005)
for i in range(23):
    panel('Slat',(6.91+(i-11)*.0597,11.88,.174),.039,.368,.012,frame,.007,.002,grain,n=1)
panel('BenchRail',(6.91,11.88,.334),1.803,.555,.075,frame,.079,.009,dark,n=4)
panel('Band',(6.91,11.88,.353),1.807,.557,.008,brass,.079,.002,n=4)
panel('BenchSeat',(6.91,11.88,.425),1.821,.558,.132,cloth,.089,.039,S,n=6)
for z in [.411,.448]:
    path=[V((6.91+i,11.88+j,z)) for i,j in rounded(.91,.279,.089,8)]
    tube('Piping',path+[path[0]],.0032,cloth,6,ink,False)
# Round bolster with piped caps, seated to one side of the bench
x=7.566;y=11.88;z=.578
def roll(n,r,l,mat,col):
    a=roundtop(n,(0,0,0),[(radius,h) for radius,h in zip(r,l)],mat,24,col)
    for k in a.data.vertices:k.co=V((x,y,z))+Q(X,-pi*.5)@k.co
roll('Bolster',[.073,.084,.091,.095,.101,.096,.091,.084,.072],[-.245,-.24,-.219,-.182,.01,.183,.22,.239,.245],cloth,clay)
for s in [-1,1]:
    roll('Tassel pin',[.015,.022,.015],[s*.246-.008,s*.246,s*.246+.008],cloth,camel)
    roll('Facing',[.094,.095],[s*.213-.005,s*.213+.005],cloth,bone)
    roll('Facing',[.096,.097],[s*.199-.003,s*.199+.003],cloth,camel)
# Stacked at the other end. First cover makes direct contact with the flat seat.
h=.491
for i,(dx,dy,r,color) in enumerate([(.188,.275,-.074,clay),(.172,.251,.132,green),(.161,.208,-.025,ink)]):
    p=V((6.583+.012*i,11.87-.006*i,h))
    q=Q(Z,pi+r)
    box('Book',p+Z*.002,(dx,dy,.004),cloth,color,q,.00085)
    box('Pages',p+Z*.015,(dx-.004,dy-.006,.022),cloth,bone,q)
    box('Birds of the bay' if i==2 else 'Book',p+Z*.028,(dx,dy,.004),cloth,(lambda u,v:paper(u,1-v)) if i==2 else color,q,.00085)
    box('Back',p+q@V((-.5*dx+.002,0,.015)),(.006,dy,.028),cloth,color,q,.001)
    h+=.02986
save(out,'Shore')
if '--preview' in sys.argv:
    for k in ['Tide','Moon']:
        with bpy.data.libraries.load(str(out.parents[1]/'Models'/k/(k+'.blend'))) as (a,b):b.objects=list(a.objects)
        for o in b.objects:scene.collection.objects.link(o)
    studio((6.91,13.888,.94),2.29)
    photo(out/'full.png',(6.731,6.119,2.236),(6.91,13.77,1.05),47,(1200,930),16)
    photo(out/'bench.png',(5.852,9.885,1.060),(6.91,11.894,.401),39,(1098,674),12)
    photo(out/'notes.png',(6.426,11.413,1.078),(6.64,11.91,.505),60,(1020,790),13)

