"""Conservatory | folded strelitzia and ficus elastica. Units: metres."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from form import *
rng=random.Random(79)
Y=V((0,1,0));Z=V((0,0,1))
sheet=out/'T_SolaceConservatory.png'
foliage=material('MI_S9Conservatory',texture=sheet,dual=True,rough=.59)
stone=material('MI_S9SaltGlaze',texture=sheet,rough=.42)
soil=material('MI_WalnutDark',(.24,.16,.11))
def leafuv(i,u,v):
    return ((256*i+16+224*u)/1024,(400+608*v)/1024)
def bark(u,v):return leafuv(0,.44+.09*u,.1+.59*v)
def pot(x,y,i):
    foot=V((x,y,0))
    def glaze(u,v):return ((512*i+16+480*u)/1024,(16+352*v)/1024)
    if not i:
        # recessed foot, rolled collar, downturned inner lip.
        prof=[(.141,0),(.151,.004),(.151,.022),(.145,.026),(.15,.038),(.158,.052),(.181,.083),(.201,.154),(.213,.283),(.211,.345),(.207,.374),(.202,.395),(.204,.406),(.21,.410),(.211,.418),(.208,.422),(.195,.422),(.192,.417),(.192,.38)]
    else:
        prof=[(.112,0),(.119,.004),(.119,.018),(.129,.024),(.148,.044),(.167,.095),(.174,.175),(.171,.222),(.158,.264),(.151,.270),(.151,.277),(.155,.283),(.154,.289),(.150,.292),(.139,.292),(.136,.287),(.136,.253)]
    def flutes(k,t):
        if i or k<5 or k>11:return 0
        return .0038*cos(t*22)*sin(pi*(k-5)/6)
    lathe(('Ash','Bay')[i]+' Glazed vessel',foot,prof,stone,88 if not i else 44,glaze,flutes,[z/max(q[1] for q in prof) for r,z in prof])
    r,h=prof[-1]
    lathe("Substrate",foot,[(.99*r,h+.0005),(.88*r,h+.01),(.44*r,h+.014)],soil,32)
    return foot+Z*(h+.008)
def vec(a):
    return V((cos(radians(a)),sin(radians(a)),0))
def blade(name,start,axis,length,width,tilt,sweep,bank,twist,idx,small=False,notch=0):
    vtx=[];faces=[];uv=[]
    steps=7 if small else 13
    across=(-1,-.53,0,.53,1) if small else (-1,-.71,-.34,0,.34,.71,1)
    cols=len(across)
    phase=rng.uniform(0,tau)
    side=Z.cross(axis)
    # The arclength parameter follows the primary vein from the sheath to its tip.
    for j in range(steps+1):
        t=j/steps
        alpha=radians(tilt-sweep*t)
        a0=radians(tilt)
        c=start+(axis*(sin(a0)-sin(alpha))+Z*(cos(alpha)-cos(a0)))*(length/radians(sweep))
        c+=side*length*.052*sin(t*pi)*sin(phase)
        tangent=Z*sin(alpha)+axis*cos(alpha)
        right=Q(tangent,radians(bank+twist*(t-.5)))@side
        normal=tangent.cross(right)
        for k,w in enumerate(across):
            edge=abs(w)
            envelope=sin(pi*t)**(.57 if small else .61)*(.84+.34*t)
            w0=width*(.035+.965*envelope)
            r=w*w0*(1+.046*sin(12*t+phase+w)+.035*cos(21*t+phase))
            if notch and j==abs(notch) and w*notch>0:r*=1-.53*edge**6
            curl=(.22*edge-.44*edge**3+.11*sin(14*t+phase+1.4*w)*edge**2)
            p=c+right*r+normal*w0*curl
            vtx.append(p);uv.append(leafuv(idx,(w+1)/2,t))
            if j and k:
                m=j*cols+k
                faces.append((m-cols-1,m-1,m,m-cols))
    return mesh(name,vtx,faces,uv,foliage)
group('Fern')
root=pot(-2.86,-1.805,0)
# azimuth, blade start height above soil, stem spread, blade length, half width,
# start elevation, curvature, bank, twist, palette, leading-edge nick
leaves=[
 (65, .802,.041,.606,.132,87,24,21,-28,2,0),
 (166,.731,.129,.536,.127,78,35,-55,31,1,-7),
 (299,.670,.095,.59,.123,75,43,-56,28,0,0),
 (20,.56,.123,.579,.134,70,69,9,-48,1,9),
 (107,.55,.145,.53,.121,65,60,24,37,0,-6),
 (228,.46,.148,.512,.125,59,62,40,-35,2,0),
 (322,.36,.15,.45,.12,61,65,-22,45,3,6),
 (60,.316,.133,.463,.107,55,88,-12,-39,2,0),
 (147,.265,.081,.402,.10,59,104,22,-21,1,0),
 (270,.22,.097,.37,.085,42,83,-37,40,3,-4),
 (3,.15,.105,.36,.08,48,82,18,30,0,0),
 (186,.121,.070,.32,.088,45,102,-18,30,2,0)]
for j,(az,h,off,L,w,pitch,bend,bank,twist,idx,cut) in enumerate(leaves):
    ax=vec(az)
    start=root+ax*(.019+j*.004)-Z*.019
    end=root+Z*h+ax*off
    pts=[start.lerp(end,t)-ax*min(.043,h*.095)*sin(pi*t) for t in (0,.3,.56,.82,1)]
    tube('Crane | Petiole %02d'%j,pts,[.015,.012,.008,.006,.004],foliage,6,bark)
    blade('Crane | Fold %02d'%j,end,ax,L,w,pitch,bend,bank,twist,idx,False,cut)
group('Pot')
root=pot(-2.76,2.02,1)
for j,(a,h,dist,count) in enumerate([(300,.77,.084,9),(79,.49,.17,6),(190,.56,.112,7)]):
    side=vec(a)
    def stem(t):return root+Z*(t*h-.02)+side*(.016+t*t*dist)+Z.cross(side)*(.026*sin(5*t+j))
    tube('Fig | Stem %d'%j,[stem(t/9*1.02) for t in range(10)],[.012-.007*t/9 for t in range(10)],soil,7)
    for k in range(count):
        t=.29+.73*k/(count-1)
        ax=vec(a+133*k+31*j+{(0,1):-74,(2,3):62}.get((j,k),0))
        s=stem(t)
        tip=s+ax*.036+Z*.022
        tube('Fig | Spur %d.%d'%(j,k),[s,tip],[.0045,.003],foliage,5,bark)
        blade('Fig | Leaf %d.%d'%(j,k),tip,ax,.185+.059*sin(t*pi),.054+.013*sin(k*8+j),28+47*t**3,66-38*t**3,18*sin(k*2),26*cos(2*j+k),2 if k==count-1 else (3,0,1)[k%3],True)
save(out,'Conservatory')
if '--portrait' in sys.argv:
    for o in bpy.data.collections['S9_Fern'].objects:o.location+=V((2.35,1.805,0))
    for o in bpy.data.collections['S9_Pot'].objects:o.location+=V((3.36,-2.02,0))
    studio((0,0,.81))
    photo(out.parent.parent/'review'/'garden.png',(.69,4.2,1.72),(0,0,.866),58,(1080,940),10)

