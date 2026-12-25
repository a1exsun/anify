"""A closed front loader. Light is traced through the rolled, smoked glass door onto a pressed stainless tub."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('TumblerStage')
smoke=material('Tinted glass',(.78,.859,.85),.045)
bs=smoke.node_tree.nodes.get('Principled BSDF')
bs.inputs['Transmission Weight'].default_value=1
bs.inputs['IOR'].default_value=1.48
steel=material('Brushed drum',(.67,.7,.72),.39,.89)
seal=material('Gasket',(.158,.19,.21),.49,.04)
enamel=material('Ivory powdercoat',(.858,.855,.81),.25,.45)
black=material('Hole',(.043,.049,.054),.47)
def turn(name,profile,ma):
    o=lathe(name,(0,0,0),profile,ma,128,cap=(ma!=seal))
    for a in o.data.vertices:
        a.co=Q(X,-pi/2)@a.co
    o.data.update()
turn('Drum',[(.216,-.395),(.217,-.32),(.221,-.079),(.205,-.045),(.203,-.061),(.216,-.097),(.208,-.354),(.202,-.365),(.182,-.372),(.164,-.372),(.156,-.365),(.125,-.367),(.094,-.354),(.07,-.359),(.039,-.343)],steel)
turn('Cap',[(.073,-.363),(.07,-.349),(.065,-.343),(.059,-.348),(.042,-.346),(.038,-.336),(.021,-.334)],steel)
for j in range(3):
    a=(j+.13)*tau/3
    v=V((cos(a),0,sin(a)))
    panel('Tumbler rib',.207*v-.231*Y,.069,.25,.064,enamel,.033,.022,rot=Q(Y,pi/2-a),n=8)
    for i in range(7):
        tube('Rib drain',[v*t-(.154+.028*i)*Y for t in (.174,.176)],.0038,black,12)
    tube('Swage',[v*t-.375*Y for t in (.044,.18)],[.023,.015],steel,18)
# Recessed drain pattern, emitted as one mesh to keep source editable at low object count.
vs=[];fs=[];st=[]
def vent(p,n,t,r):
    cross=n.cross(t).normalized()
    k=len(vs)
    for j in range(10):
        a=tau*j/10
        vs.append(p+r*(t*cos(a)+cross*sin(a)))
        st.append((.5+.5*cos(a),.5+.5*sin(a)))
    fs.append(tuple(range(k,k+10)))
for j in range(17):
    y=-.334+.014*j
    for i in range(85):
        a=(i+.5*(j%2))*tau/85
        d=V((cos(a),0,sin(a)))
        vent(d*(.207+(y+.354)*.03)+Y*y,-d,Y,.00335)
for k in range(7):
    r=.0795+.012*k
    for j in range(39+4*k):
        a=tau*(j+(k%2)*.5)/(39+4*k)
        vent(V((r*cos(a),-.352-(r-.08)*.12,r*sin(a))),Y,X,.0034)
mesh('Perforations',vs,fs,st,black,False)
turn('Gasket',[(.22,-.077),(.231,.005),(.183,.015),(.172,.009),(.17,-.005),(.167,-.008),(.162,-.012),(.171,-.033),(.163,-.04),(.159,-.057),(.162,-.069),(.192,-.078),(.22,-.077)],seal)
turn('Bowl',[(.072,-.09),(.096,-.088),(.119,-.082),(.133,-.069),(.141,-.05),(.155,-.012),(.163,-.002),(.187,.007),(.187,.013),(.166,.005),(.15,-.006),(.137,-.044),(.128,-.063),(.116,-.075),(.094,-.082),(.072,-.084)],smoke)
scene.world=bpy.data.worlds.new('Flag')
scene.world.color=(.15,.18,.23)
light((-.68,1.98,.56),(0,-.19,0),114,.82,(.77,.91,1))
light((.42,.94,.91),(0,0,0),38,.52,(1,.89,.78))
light((.13,.033,.116),(0,-.287,0),.43,.052,(.63,.89,.97))
light((-.153,-.108,.023),(0,-.187,.013),.14,.035)
scene.cycles.transmission_bounces=10
scene.cycles.max_bounces=13
bpy.ops.wm.save_as_mainfile(filepath=str(out/'TumblerStage.blend'),compress=True)
photo(out/'tub.png',(.086,1.83,.42),(0,-.02,-.005),res=(656,656),samples=128,ortho=.374,bounces=12)

