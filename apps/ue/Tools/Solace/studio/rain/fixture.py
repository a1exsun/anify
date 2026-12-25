"""Rain | counterpoised wall fixtures, articulated wand, segmented rim and reed screen."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path[:0]=[str(out.parent),str(out)]
from ceramicwall import *
group('Rain')
wall()
steel=material('MI_KitchenSteel',(.70,.71,.72),.36,1)
rubber=material('MI_BlackMetal',(.095,.112,.115),.46,.52)
def rosette(name,o,vec,profile,mat,n=20,uv=plain,cap=True):
    return tube(name,[o+vec*h for r,h in profile],[r for r,h in profile],mat,n,uv,cap)
f=Q(Z,pi/2)
# Avoid overlapping the independent south wall, the two alcoves and window sill.
box('Screen',(14.245,11.835,1.162),(1.501,.084,2.312),body,stone,bevel=.008)
for x in (13.505,14.982):
    box('Edge post',(x,11.835,1.171),(.03,.109,2.329),g,bevel=.004)
box('Coping',(14.242,11.835,2.326),(1.504,.105,.027),g,bevel=.004)
for sign in (-1,1):
    for z in (.063,1.48,2.243):
        box('Cross rail',(14.244,11.835+.046*sign,z),(1.462,.011,.026),g,bevel=.002)
    for i in range(23):
        x=13.521+(i+.5)*(1.445/23)
        box('Reeding',(x,11.835+sign*.0465,1.864),(.0598,.014,.727),glaze,jade if i%2 else moss,bevel=.005)
    # A slender botanical inlay in a cut stone field
    for i in range(3):
        x=13.521+(i+.5)*1.445/3
        box('Panel',(x,11.835+sign*.044,.77),(.478,.009,1.379),glaze,lambda u,v:stone(v,i/3+u/3),bevel=.002)
# Curved feed from ceramic wall. Mixer discs and centreline aligned with former valve centres.
base=V((14.997,12.92,1.117))
for i in (-1,0,1):
    p=base+.164*i*Y
    rosette('Collar',p,-X,[(.073,0),(.074,.008),(.072,.016),(.069,.019)],g,30)
    rosette('Fascia',p,-X,[(.063,.018),(.06,.023),(.045,.024),(.037,.034),(.035,.049)],glaze,24,bone)
    rosette('Tap',p,-X,[(.027,.044),(.027,.076),(.034,.082),(.036,.085),(.038,.096),(.036,.105)],g,24)
    rosette('Inlay',p,-X,[(.029,.104),(.026,.108)],glaze,22,[jade,bone,rust][i+1])
    w=(Z*.88+i*.42*Y).normalized()
    tube('Grip',[p-.094*X+w*r for r in (.02,.043,.075,.079)],[.009,.008,.012,.011],g,10)
    for j in (-2,-1,1,2):
        a=.54*j
        r=Z*cos(a)+Y*sin(a)
        tube('Division',[p-.020*X+r*.054,p-.026*X+r*.059],.0026,body,5,moss)
for z in (1.279,2.146):
    t=V((14.997,12.92,z))
    rosette('Joint',t,-X,[(.045,0),(.045,.011),(.039,.015),(.013,.026),(.013,.059)],g,22)
    lathe('Sleeve',t-X*.056,[(.023,-.032),(.026,-.027),(.026,.027),(.023,.031)],g,16)
centre=V((14.333,12.92,2.244))
path=[(14.941,12.92,1.122),(14.941,12.92,2.209)]
path+=[(14.847+.094*cos(t),12.92,2.209+.094*sin(t)) for t in [pi*i/20 for i in range(1,11)]]
path+=[(14.373,12.92,2.303)]
path+=[(14.373-.04*sin(t),12.92,2.263+.040*cos(t)) for t in [pi*i/14 for i in range(1,8)]]
tube('Swan neck',path,.016,g,16)
lathe('Rose',centre,[(.192,-.018),(.198,-.012),(.197,.002),(.192,.008),(.174,.011),(.094,.017),(.041,.021),(.029,.029),(.023,.038)],g,56)
lathe('Welt',centre,[(.191,-.012),(.199,-.008),(.199,-.004),(.194,0)],glaze,56,jade,cap=False)
lathe('Spray plate',centre,[(.18,-.023),(.184,-.022),(.184,-.016)],steel,48)
lathe('Stem',centre,[(.021,.026),(.021,.045),(.019,.048)],g,20)
for r in (.074,.136,.174):
    lathe('Zone',centre,[(r-.0016,-.0225),(r,-.0245),(r+.0016,-.0225)],g,48,cap=False)
def jets(o,e1,e2,normal,counts):
    vs=[];fs=[];st=[]
    for j,(r,count,w) in enumerate(counts):
        for i in range(count):
            a=tau*i/count+j*.24
            p=o+r*(cos(a)*e1+sin(a)*e2)
            k=len(vs)
            for h,z in ((1.,-.0005),(.76,.004)):
                for l in range(6):
                    t=tau*l/6
                    vs.append(p+z*normal+w*h*(cos(t)*e1+sin(t)*e2))
            for l in range(6):
                b=k+(l+1)%6
                fs.append((k+l,b,b+6,k+l+6));st.append([(0,0),(1,0),(1,1),(0,1)])
            fs.append(tuple(k+6+l for l in range(6)));st.append([(.5+.48*cos(tau*l/6),.5+.48*sin(tau*l/6)) for l in range(6)])
    mesh('Silicone jets',vs,fs,st,rubber,False,True)
jets(centre-.023*Z,X,-Y,-Z,[(.022,6,.0046),(.052,12,.0045),(.091,18,.0045),(.118,24,.0041),(.154,30,.0048)])
# Handset with strain relief and a hanging hose. No animation.
tap=V((14.997,13.251,1.015))
rosette('Union',tap,-X,[(.038,0),(.038,.009),(.022,.023),(.021,.085),(.018,.095)],g,20)
u=V((14.997,13.353,1.573))
rosette('Cradle',u,-X,[(.045,0),(.046,.014),(.026,.025),(.024,.127)],g,18)
pole=u-X*.132
lathe('Bracket',pole,[(.022,-.041),(.028,-.024),(.029,.023),(.026,.032)],g,18)
lathe('Grip',pole,[(.017,-.103),(.018,-.084),(.018,.082),(.026,.128),(.018,.148)],glaze,18,bone)
lathe('Ferrule',pole,[(.016,-.131),(.022,-.104),(.022,-.079)],g,18)
p=pole+.166*Z
d=(-X*.91-Z*.32).normalized()
rosette('Handset',p,d,[(.022,-.024),(.051,-.012),(.073,.001),(.075,.018),(.073,.026)],g,36)
rosette('Inset',p,d,[(.064,.025),(.062,.029)],steel,30)
jets(p+d*.029,Y,d.cross(Y),d,[(.017,5,.003),(.045,11,.0039)])
a=tap-.076*X;b=pole-.128*Z
c=a-Z*.999-Y*.124-X*.031
e=b-Z*1.519+Y*.15-X*.075
hose=[(1-t)**3*a+3*(1-t)**2*t*c+3*(1-t)*t*t*e+t**3*b for t in [i/46 for i in range(47)]]
tube('Hose',hose,.010,steel,8)
lathe('Sleeve',a,[(.013,-.065),(.018,-.056),(.018,0)],g,14)
for i in (1,2,43,44):
    u,v=hose[i:i+2];tube('Coupling',[u,u.lerp(v,.18)],.012,g,10)
# Position the corner shelf against the actual wall. Two pump tops and soap.
for y in (12.162,12.341):
    box('Bracket',(14.982,y,1.332),(.029,.025,.192),g,bevel=.003)
    tube('Truss',[(14.98,y,1.272),(14.669,y,1.417),(14.98,y,1.417)],.009,g,8)
panel('RainShelf',(14.75,12.25,1.438),.494,.244,.046,glaze,.036,.005,stone)
for i,(x,r,h,uv,mark) in enumerate([(14.876,.066,.216,bone,salt),(14.715,.061,.188,jade,brine)]):
    p=V((x,12.266,1.461))
    panel('Flacon',p+.5*Z*h,r*2,r*1.93,h,glaze,.021,.009,uv,n=3)
    artcard('Monogram',p-X*(r+.0004)+Z*h*.471,.075,.111,body,mark,f)
    lathe('Pump',p,[(.037,h),(.037,h+.009),(.026,h+.015),(.012,h+.016),(.011,h+.052)],g,16)
    tube('Spout',[p+(h+.051)*Z,p+(h+.051)*Z-X*.057,p+(h+.032)*Z-X*.067],.007,g,10)
panel('Soap',(14.573,12.255,1.481),.086,.115,.04,body,.025,.012,rust)
# Grate on the retained floor tile. Keep drainage slots wide enough to survive the low setting.
p=V((14.451,12.92,.006))
box('Drain',p+Z*.003,(.111,.687,.006),rubber,bevel=.001)
for s in (-1,1):
    box('Channel',p+Z*.007+X*.051*s,(.009,.687,.01),steel,bevel=.001)
    box('Stop end',p+Z*.007+Y*.339*s,(.095,.009,.01),steel,bevel=.001)
for i in range(20):
    q=p+Z*.009+Y*((i-9.5)*.033)
    box('Grate',q,(.095,.018,.006),steel,turn=Q(Z,.12*(-1)**i),bevel=.001)
save(out,'Rain')
if '--preview' in sys.argv:
    studio((14.5,12.873,1.26),1.26)
    photo(out/'cloud.png',(12.422,12.46,1.546),(14.811,12.832,1.461),34,(787,790),18)
    photo(out/'head.png',(13.785,12.96,1.327),(14.353,12.92,2.231),48,(666,528),12)

