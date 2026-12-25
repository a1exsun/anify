"""Camellia and afternoon tea. Physical solids with a recessed glaze and a clear liquid meniscus."""
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parent))
from workshop import *
def stripe(uv,c,h):
    return lambda u,v:uv(u,c+(v-.5)*h)
def tea_set():
    at=big+V((.171,.104,.392))
    saucer=[(.039,0),(.047,.0005),(.048,.002),(.05,.004),(.066,.006),(.081,.011),(.087,.017),(.086,.019),(.08,.0188),(.062,.011),(.049,.009),(.042,.0072),(.037,.007)]
    lathe('Saucer',at,saucer,kiln,36,stripe(celadon,.735,.16))
    turnband('Saucer lip',at,.016,.0874,.0027)
    cup=at+V((0,0,.007))
    prof=[(.024,0),(.028,.001),(.029,.005),(.028,.009),(.036,.013),(.042,.024),(.047,.041),(.049,.069),(.049,.074),(.048,.075),(.046,.075),(.045,.074),(.044,.045),(.032,.019),(.022,.014)]
    lathe('Café',cup,prof,kiln,36,celadon,vcoord=[0,.03,.056,.105,.155,.24,.55,.77,.83,.87,.90,.93,.95,.98,1])
    turnband('Rim',cup,.071,.0495,.0028)
    lathe('Espresso',cup,[(.045,.061),(.045,.065),(.043,.064),(.042,.0635)],kiln,32,tea)
    a=V((.608,.794,0));t=[]
    for i in range(12):
        phi=pi*i/11
        t.append(cup+a*(.045-.008*i/11+.026*sin(phi)**.81)+Z*(.042+.019*cos(phi)))
    tube('Loop',t,.005,kiln,8,stripe(celadon,.72,.14))
tea_set()
# Carved neck, narrow foot, turned lip, pale buff interior
foot=small+V((-.023,.011,.479))
vessel=[(.049,0),(.056,.003),(.057,.012),(.059,.019),(.067,.025),(.08,.051),(.085,.082),(.083,.109),(.077,.123),(.061,.14),(.036,.154),(.028,.17),(.028,.202),(.034,.208),(.034,.211),(.027,.214),(.024,.21),(.023,.172),(.022,.144)]
lathe('Koi vase',foot,vessel,kiln,42,celadon,vcoord=[0,.014,.051,.067,.11,.23,.387,.525,.58,.665,.743,.81,.892,.92,.94,.96,.97,.982,1])
turnband('Lustre',foot,.207,.0341,.003)
def foliage(name,base,tip,side,w,sag):
    pts=[];fs=[];tc=[]
    tangent=(tip-base).normalized()
    side=side-tangent*side.dot(tangent);side.normalize()
    normal=tangent.cross(side)
    if normal.z<0:side.negate();normal.negate()
    for j in range(7):
        t=j/6
        axis=base.lerp(tip,t)+Z*(sag*sin(pi*t))
        for i in range(3):
            f=i-1
            v=axis+side*(w*f*(.032+.95*sin(pi*t)**.75)*(1.18-.27*t))+normal*(w*.25*abs(f)*sin(pi*t))
            pts.append(v);tc.append(leaf(.49*f+.5,t))
    for j in range(6):
        for i in range(2):
            k=j*3+i
            fs.append((k,k+3,k+4,k+1))
    ob=mesh(name,pts,fs,tc,kiln)
    bpy.context.view_layer.objects.active=ob
    md=ob.modifiers.new('Lamina','SOLIDIFY');md.offset=-.5;md.thickness=.001
    bpy.ops.object.modifier_apply(modifier=md.name)
    # Thin rim is a separate contiguous colour, avoiding degenerate atlas coordinates
    uv=ob.data.uv_layers.active.data
    for f in list(ob.data.polygons)[24:]:
        for k,(u,v) in zip(f.loop_indices,[(.25,.25),(.27,.25),(.27,.65),(.25,.65)]):uv[k].uv=leaf(u,v)
def corolla(key,O,N,r):
    T=N.orthogonal().normalized();B=N.cross(T)
    # Sepals and receptacle support the overlapping petal bases.
    tube('Calyx '+str(key),[O+N*(r*k) for k in (-.18,-.075,.075,.21)],[r*.09,r*.20,r*.28,r*.14],kiln,12,lambda u,v:leaf(u,.23+.46*v))
    # Overlapping cupped petals, spiral progression
    for layer,(n,rad,height) in enumerate([(6,1.,.4),(5,.71,.68),(4,.42,.86)]):
        for j in range(n):
            a=(j/n)*tau+layer*2.04
            d=T*cos(a)+B*sin(a);e=N.cross(d)
            vs=[];fs=[];st=[]
            for y in range(4):
                t=y/3.
                for x in range(5):
                    u=(x-2)/2
                    rr=rad*(.12+.90*t)*(1-.185*abs(u)**2)
                    ww=rad*(.08+.46*sin(2.33*t))*(1+.08*u)
                    p=O+r*(d*rr+e*u*ww+N*(height*t**1.3+.14*u*u*t+.077*u+.05*sin(a)+.083*layer))
                    vs.append(p);st.append(bloom((u+1)*.5,.08+t*.89))
            for y in range(3):
                for x in range(4):
                    idx=5*y+x
                    fs.append((idx,idx+5,idx+6,idx+1))
            ob=mesh('Camellia %s %d.%02d'%(key,layer,j),vs,fs,st,kiln)
            bpy.context.view_layer.objects.active=ob
            md=ob.modifiers.new('Petal edge','SOLIDIFY');md.offset=0;md.thickness=.00068
            bpy.ops.object.modifier_apply(modifier=md.name)
            uv=ob.data.uv_layers.active.data
            for f in list(ob.data.polygons)[24:]:
                for k,(u,v) in zip(f.loop_indices,[(.15,.84),(.17,.84),(.17,.94),(.15,.94)]):uv[k].uv=bloom(u,v)
    for q in range(6):
        phi=tau*q/6
        tip=O+r*(N*(.84+.15*(q%2))+(.13+.03*(q%3))*(T*cos(phi)+B*sin(phi)))
        tube('Heart %d.%d'%(key,q),[O,tip-N*.005,tip],[.00075,.0023,.0018],foil,5)
def sprig(k,data):
    nodes=[foot+V(v) for v in data]
    tube('Stem '+str(k),nodes,[.0032,.0028,.0027,.002,.0017],kiln,6,lambda u,v:leaf(.12*u,v))
    for j,(i,angle,z) in enumerate([(1.83,112,.034),(2.26,-63,-.022),(2.69,33,.026),(3.14,-79,.014)]):
        t=int(i)
        p=nodes[t].lerp(nodes[t+1],i-t)
        a=radians(angle)+k*2.303
        direct=V((cos(a),sin(a),0))
        side=V((-sin(a),cos(a),-.43))
        foliage('Tea leaf %d.%d'%(k,j),p,p+direct*(.09-j*.010)+Z*z,side,.019-j*.001,.014)
    return nodes[-1]
p=sprig(0,[(-.009,0,.135),(-.008,.002,.215),(-.034,.006,.275),(-.071,.009,.317),(-.092,.032,.355)])
corolla(0,p,V((-.37,.88,.46)).normalized(),.047)
p=sprig(1,[(.002,0,.135),(.008,0,.21),(.017,-.021,.288),(.055,-.034,.39),(.061,-.02,.445)])
corolla(1,p,V((.26,.64,.73)).normalized(),.039)
p=sprig(2,[(.006,.007,.14),(.012,.012,.218),(.049,.027,.262),(.083,.038,.267),(.126,.04,.314)])
lathe('Camellia bud',p,[(.005,-.005),(.013,.003),(.014,.014),(.01,.022),(.004,.026)],kiln,12,bloom)
if '--preview' in sys.argv:finish()
else:save(out,'Salon')
