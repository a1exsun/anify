"""Cabana • slatted teak linen cupboard, bath rolls, water closet and reed diffuser."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from porcelain import *
group('Cabana')
fabric=material('MI_S9KoiCloth',rough=.85,texture=out.parent/'lagoon'/'T_SolaceS9Koi.png',dual=True)
specs.pop(fabric.name)
towel=[sprite(i*256,512,224,480) for i in [0,1]]
turn=Q(Z,pi/2)
# Facing -X, +Y goes right when viewed in game.
p=V((14.79,11.215,0))
def cabinet(name,v,d,uv=wood,mat=body,b=.003):
    box(name,p+V(v),d,mat,uv,bevel=b)
cabinet('Kick',(.021,0,.058),(.31,.826,.104),deep)
cabinet('Crown',(0,0,2.422),(.396,.944,.056))
cabinet('Back',(.19,0,1.251),(.025,.88,2.293),deep)
for s in (1,-1):
    cabinet('Upright',(.002,s*.452,1.249),(.388,.036,2.305),lambda u,v:wood(v,u))
    cabinet('Trim',(-.193,s*.452,1.249),(.009,.015,2.305),plain,g)
    cabinet('Base door',(-.139,s*.216,.557),(.047,.421,.83),jade)
    cabinet('Recess',(-.165,s*.216,.557),(.009,.378,.78),deep)
    for j in range(10):
        cabinet('Slat',(-.172,s*.216+(j-4.5)*.037,.557),(.012,.03,.765),lambda u,v:wood(v,(j+u)*.095),b=.002)
    u=p+s*.056*Y+.787*Z-X*.172
    tube('Bail',[u+V((a,0,h)) for a,h in [(0,-.066),(-.018,-.065),(-.022,-.057),(-.022,.057),(-.018,.065),(0,.066)]],.007,g,8)
    for z in (.285,.86):
        cabinet('Concealed hinge',(-.113,s*.432,z),(.052,.047,.072),deep)
for z in (.138,1.018,1.438,1.83,2.146):
    cabinet('CabanaShelf',(-.001,0,z-.019),(.38,.874,.038),lambda u,v:wood(v,u))
    if z>1.01:cabinet('Lip',(-.191,0,z-.022),(.007,.872,.005),plain,g,b=.001)
cabinet('Stile',(.002,0,1.232),(.364,.028,.436),wood)
rng=random.Random(167)
for side in (1,-1):
    levels=3 if side==1 else 4
    for j in range(levels):
        o=p+V((rng.uniform(-.012,.009)-.005,.221*side+rng.uniform(-.014,.014),1.018+.086*j))
        q=Q(Z,rng.uniform(-.06,.06))
        uv=towel[(j+int(side==1))%2]
        for i in (0,1):
            u=o+(.022+.043*i)*Z+.004*i*Y
            panel('Folded terry',u,.311-i*.008,.364-i*.012,.044,fabric,.031,.014,lambda u,v:uv(v,.15+.68*u),q,lambda u,v:uv(u,.32+.043*v),n=2)
        tube('Turn',[o+q@V((.139*side,y,.043)) for y in [-.164,-.152,.14,.158]],[.023,.039,.039,.021],fabric,10,lambda u,v:uv(v,.3*u+.45))
def roll(y,z,r,j):
    p=V((14.644,y,z+r))
    uv=towel[j%2]
    lat=16
    tube('Bale',[p+X*a for a in (-.004,.007,.229,.263,.268)],[r*.88,r,r,.97*r,.94*r],fabric,lat,lambda u,v:uv(u,.179+.794*v))
    path=[]
    for i in range(42):
        a=4.17*pi*i/41+.29*j
        k=r*(.053+.776*i/41)
        path.append(p+V((-.004,k*cos(a),k*sin(a))))
    tube('Rolled seam',path,.005,body,4,moss if j%2 else honey)
for j in range(4):roll(10.924+.194*j,1.438,.092,j)
for j in range(3):roll(11.021+.194*j,1.5895,.092,j+1)
# Two lidded boxes in a recessed upper niche
for z,yy,w,uv in [(1.83,10.994,.372,wood),(1.83,11.421,.402,jade),(2.146,11.203,.718,wood)]:
    u=V((14.791,yy,z))
    panel('Cane',u+Z*.094,.31,w,.188,body,.034,.01,uv,n=2)
    panel('Cane lid',u+Z*.202,.325,w+.013,.038,body,.031,.009,uv,n=2)
    for s in (-1,1):
        box('Strap',u+V((-.156,s*(w*.5-.057),.09)),(.006,.017,.18),body,deep,bevel=.002)
    panel('Brass pull',u+V((-.16,0,.115)),.027,.080,.019,g,.009,.003,n=2)
# Flared foot and smooth shroud. Dry surface, closed seat, no water or movable parts.
p=V((14.545,10.225,0))
def vessel(name,profile,uv,n=42):
    rows=[]
    for xo,w,d,z in profile:
        def sp(a):return math.copysign(abs(a)**.78,a)
        rows.append([p+V((xo+w*sp(cos(t)),d*sp(sin(t))*(1-.062*cos(t)),z)) for t in [tau*j/n for j in range(n)]])
    return rings(name,rows,glaze,uv,unwrap(profile))
vessel('Boot',[(.092,.216,.159,.006),(.092,.234,.166,.019),(.088,.235,.17,.099),(.076,.235,.166,.169),(.047,.24,.157,.243),(.015,.277,.178,.30),(-.006,.294,.195,.375),(-.007,.301,.202,.41),(-.006,.309,.206,.419),(-.006,.309,.206,.443),(-.006,.302,.202,.449)],bone)
vessel('Seat buffer',[(-.009,.293,.192,.446),(-.009,.294,.192,.454)],deep)
vessel('Oval',[(-.013,.293,.19,.451),(-.013,.297,.197,.455),(-.013,.296,.196,.47),(-.013,.295,.195,.472)],bone)
vessel('Lid cushion',[(-.015,.285,.192,.471),(-.015,.285,.192,.476)],moss)
vessel('Soft close',[(-.016,.296,.196,.475),(-.016,.305,.201,.479),(-.016,.306,.2,.495),(-.016,.302,.199,.501),(-.016,.28,.19,.505),(-.016,.166,.11,.509)],bone)
u=V((14.912,10.225,0))
panel('Tank',u+.408*Z,.16,.449,.804,glaze,.039,.023,bone,n=6)
panel('Gasket',u+.809*Z,.163,.448,.006,body,.032,.002,moss)
panel('Tank cap',u+.83*Z,.166,.464,.036,glaze,.042,.012,bone,n=6)
for i in (-1,1):
    t=u+.848*Z+(i*.027-.103)*Y
    lathe('Button',t,[(.026,0),(.026,.005),(.021,.007)],g,20)
    t=u-.088*X+.127*i*Y+.465*Z
    tube('Hinge',[t-.025*Y,t+.025*Y],.024,g,14)
t=u+.119*Y+.848*Z
lathe('Reed bottle',t,[(.041,0),(.05,.009),(.05,.083),(.042,.092),(.02,.1),(.019,.127)],glaze,20,jade)
lathe('Foil',t,[(.021,.106),(.024,.119),(.025,.133)],g,16)
for i in range(-3,4):
    tube('Reed',[t+.129*Z,t+V((.052*sin(i*2.7),i*.032,.326+rng.random()*.048))],.0029,body,6,honey)
# Wall paper roll and escutcheons placed toward the outer cupboard side
base=V((14.884,10.708,.671))
tube('Wall plate',[base+Y*.038,base+Y*.02],.04,g,20)
tube('Spindle',[base+.027*Y,base-.043*Y,base-.044*Y-.01*X,base-.044*Y-.173*X],.009,g,10)
p=base-Y*.044-X*.092
tube('Paper',[p-X*.061,p+X*.061],.066,glaze,24,bone)
tube('Core',[p-X*.064,p-X*.06],.023,body,18,deep)
save(out,'Cabana')
if '--preview' in sys.argv:
    studio((14.746,10.875,1.08),1.24)
    photo(out/'cabana.png',(11.966,10.368,1.645),(14.712,10.925,1.221),37,(590,817),14)

