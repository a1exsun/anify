"""Focaccia • tall oven and appliance tower. Cabinet centred on the original door probe."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Oven')
reed=material('MI_S9Reed',texture=out.parent/'pantry/T_SolaceReed.png',rough=.45)
del specs['MI_S9Reed']
enamel=material('MI_S9Enamel',texture=out/'T_SolaceS9Enamel.png',rough=.375,metal=.16)
bronze=material('MI_Brass',(.86,.66,.3),.28,1.)
steel=material('MI_KitchenSteel',(.71,.74,.74),.28,.79)
black=material('MI_BlackMetal',(.094,.125,.135),.37,.61)
glass=material('M_SolaceOven',(.235,.297,.317),.15,.77)
dark=material('MI_WalnutDark',(.29,.18,.11),.72)
wood=sprite(640,0,352,608)
cross=lambda u,v:wood(v,u)
def strip(x,y,w,h):
    return lambda u,v:((x+16+u*w)/512,1-(y+16+(1-v)*h)/256)
# Full splash return is retained. The existing workstone top is the support.
c=.355
extent('Cabinet_back',(3.00,.058,.9315),(3.574,.652,2.692),dark,bevel=.0017)
for a in (.040,.651):extent('Cabinet_cheek',(2.985,a,.9315),(3.575,a+.018,2.70),reed,wood,.0015)
extent('Crown',(2.961,.039,2.691),(3.575,.669,2.713),reed,cross,.002)
for lo,hi,direction in [(.942,1.149,-1),(1.781,2.684,1)]:
    p=(2.999,c,(lo+hi)/2)
    w=.602;h=hi-lo
    box('Walnut_panel',(2.993,c,p[2]),(.017,w-.046,h-.046),reed,wood,bevel=.003)
    reveal('Double_ogee',p,w,h,[(0,-.002,.008),(0,.029,.008),(.0023,.032,.008),
           (.027,.032,.013),(.031,.029,.013),(.033,.022,.015),(.04,.016,.013),(.044,.016,.012),(.044,-.002,.012)],reed,wood,horizontal)
    height=lo+.024 if direction==1 else hi-.024
    for s in (-1,1):
        y=c+s*.073
        tube('Socket',[(a,y,height) for a in (2.968,2.962,2.96,2.942,2.937)],[.013,.013,.007,.006,.007],bronze,12)
    tube('Pull',[(2.938,c+m,height) for m in (-.094,-.091,-.084,.084,.091,.094)],[.005,.007,.0075,.0075,.007,.005],bronze,12)
# Carcass, full-width reveal, actual vent gaps and a separate front-facing glass plane.
box('Cabinet_inner',(2.982,c,1.463),(.049,.6,.616),black,bevel=.003)
for y in [.065,.645]:
    box('Folded_edge',(2.958,y,1.463),(.030,.016,.599),steel,bevel=.002)
for i in range(5):
    box('Vent_fin',(2.954,c,1.171+.0147*i),(.027,.555,.0064),steel,turn=Q(Y,-.16),bevel=.0012)
reveal('Door_apron',(2.96,c,1.425),.566,.402,[(0,-.004,.008),(0,.013,.008),(.003,.016,.007),
    (.017,.016,.006),(.02,.014,.006),(.0245,.009,.004),(.0245,-.003,.004)],black,turn=horizontal)
box('Insulated_pane',(2.956,c,1.425),(.005,.520,.356),black)
d=artcard('OvenPane',(2.952,c,1.425),.517,.353,glass,lambda u,v:(.0965+.517*u,1.2485+.353*v),horizontal)
assert d.data.polygons[0].normal.x<-.9999
for l in d.data.loops:
    v=d.data.vertices[l.vertex_index].co
    assert (d.data.uv_layers.active.data[l.index].uv-V((v.y,v.z))).length<.000001
box('Toprail',(2.952,c,1.65),(.022,.562,.049),black,bevel=.003)
# Controls and clock
box('Spandrel',(2.951,c,1.718),(.021,.561,.087),steel,bevel=.002)
artcard('Scale',(2.9402,c,1.718),.555,.082,enamel,strip(0,144,480,80),horizontal)
box('Timer_back',(2.9385,c,1.718),(.006,.207,.065),black,bevel=.002)
timer=box('Timer',(2.9347,c,1.718),(.0021,.196,.046),enamel,strip(0,0,480,112),bevel=.00026)
timer.data.materials.append(black)
for f in timer.data.polygons:
    if f.normal.x>-.999:f.material_index=1
for s in (-1,1):
    y=c+s*.2012;z=1.718
    tube('Dial_foot',[(x,y,z) for x in (2.942,2.937,2.935,2.933)],[.028,.028,.026,.026],black,28)
    # shallow radial corrugations machined into the rim
    rows=[]
    for x,r in ((2.935,.024),(2.932,.026),(2.914,.026),(2.912,.024),(2.912,.022),(2.914,.021)):
        rows.append([(x,y+(r+(.00065*(-1)**j if r==.026 else 0))*cos(tau*j/48),z-(r+(.00065*(-1)**j if r==.026 else 0))*sin(tau*j/48)) for j in range(48)])
    rings('Knurl',rows,bronze)
    tube('Dial_inset',[(x,y,z) for x in (2.915,2.913,2.911)],[.0202,.0202,.0188],black,24)
    a=s*.53
    box('Needle',(2.9107,y-.013*sin(a),z+.013*cos(a)),(.0018,.0024,.016),bronze,turn=Q(X,a))
# Insulated walnut grip and brass ferrules, original minimum X retained.
for s in (-1,1):
    y=c+s*.214
    tube('Bushing',[(x,y,1.641) for x in (2.945,2.939,2.934,2.909,2.898)],[.016,.016,.012,.011,.012],bronze,16)
    tube('Ferrule',[(2.899,c+s*m,1.641) for m in (.196,.2,.228,.230)],[.014,.016,.016,.013],bronze,20)
tube('Grip',[(2.899,c+a,1.641) for a in (-.202,-.193,.193,.202)],[.012,.014,.014,.012],reed,20,wood)
save(out,'Oven')
if '--preview' in sys.argv:
    studio((2.984,c,1.55),.92)
    photo(out/'front.png',(1.91,.074,1.714),(2.965,c,1.449),55,(732,964),14)
    photo(out/'dials.png',(2.495,.612,1.828),(2.932,.411,1.71),48,(830,406),16)

