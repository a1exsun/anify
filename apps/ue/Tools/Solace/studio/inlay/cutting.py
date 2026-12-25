"""Evening tide | cut a book-matched six-leaf screen from dyed veneers.
Horizontal u points to screen right from the hall. Every colour change is a cut line.
"""
from pathlib import Path
from math import cos,sin,tau,pi
from shapely import Polygon,LineString,Point,box,union_all,constrained_delaunay_triangles as cdt,set_precision
from shapely.affinity import scale,rotate,translate
import json,random
out=Path(__file__).resolve().parent
parts=[]
W=4.44;H=1.56
def part(col,shape):
    if type(shape)==list:shape=Polygon(shape)
    if not shape.is_valid:shape=shape.buffer(0)
    parts.append((col,set_precision(shape,.0005)))
def curve(p,n=10):
    a,b,c,d=p
    return [tuple((1-t)**3*A+3*t*(1-t)**2*B+3*t*t*(1-t)*C+t**3*D for A,B,C,D in zip(a,b,c,d)) for t in (i/n for i in range(n+1))]
def scallops(a,*rows,N=9):
    points=[a]
    for r in rows:
        points.extend(curve((points[-1],*r),N)[1:])
    return points
def strip(col,pts,width):
    part(col,LineString(pts).buffer(width/2,quad_segs=3))
def roundel(x,y,r,k=14):return Point(x,y).buffer(r,quad_segs=k)
def disk(col,x,y,r,k=14):part(col,roundel(x,y,r,k))
def bend(col,x,y,l,w):
    strip(col,[(x,y),(x+l,y)],w)
def wave(col,pts):
    a=scallops(*pts)
    part(col,a+[(a[-1][0],-.1),(-.1,-.1)])
    return a
part('blue',box(-.1,-.1,W+.1,H+.1))
sun=(2.83,1.025)
disk('flax',*sun,.459)
disk('blue',*sun,.443)
disk('saddle',*sun,.405)
# Two narrow stepped ribbons of evening mist
for x,y,l in [(-.11,1.112,1.11),(.43,1.06,.74),(2.182,.91,.77),(2.451,.963,.379),(2.969,1.156,.582),(3.49,1.105,1.08),(1.441,1.366,.242)]:
    bend('flax',x,y,l,.021 if l<.8 else .036)
# Wind-bent mountains with a saddle passing into the setting sun
part('sky',[(-.1,.704),(.484,.804),(.848,.628),(1.131,.678),(1.397,.559),(1.561,.586),(1.923,.456),(2.281,.552),(2.535,.535),(3.03,.765),(3.184,.693),(3.533,.821),(3.691,.806),(3.959,.951),(4.633,.829),(4.644,.215),(-.1,.25)])
part('buff',[(3.641,.807),(3.959,.951),(4.312,.889),(4.108,.862),(4.065,.825),(3.946,.88),(3.891,.841),(3.837,.87)])
ridge=wave('viridian',[(-.1,.77),((.59,1.17),(.935,.336),(1.748,.45)),((2.06,.499),(2.432,.209),(2.874,.487)),((3.549,.847),(3.882,.54),(4.56,.97))])
strip('flax',ridge,.015)
bank=wave('blue',[(-.1,.584),((.59,.906),(.718,.268),(1.715,.372)),((2.522,.524),(2.342,.167),(3.249,.494)),((3.846,.751),(4.16,.503),(4.54,.785))])
# Four bands rather than dozens of subpixel hairlines
sea=wave('viridian',[(-.1,.276),((.614,.036),(.789,.472),(1.585,.248)),((2.34,.023),(2.863,.45),(3.594,.243)),((4.057,.12),(4.32,.361),(4.56,.338))])
strip('buff',sea,.014)
for d in (.066,.175):
    strip('blue',[(x,y-d) for x,y in sea],.022 if d>.1 else .037)
for x,y,l in [(.98,.31,.306),(1.892,.283,.37),(2.31,.32,.22),(3.105,.38,.437),(3.599,.414,.4)]:bend('sky',x,y,l,.013)
# A lateen boat under the copper sun
for x,y,s in [(2.748,.311,.80),(2.038,.251,.46)]:
    def boat(col,pts):part(col,[(x+u*s,y+v*s) for u,v in pts])
    boat('ebony',[(-.255,.058),(-.19,0),(.111,-.011),(.237,.055),(.018,.036)])
    boat('linen',[(-.187,.101),(.009,.408),(-.021,.079)])
    boat('flax',[(.043,.314),(.185,.096),(.024,.081)])
    strip('flax',[(x,y+.06*s),(x+.029*s,y+.448*s)],.01)
# Branches of an old maritime pine
def pine(x,y,s,flip):
    def shift(u,v):return x+u*s*flip,y+v*s
    def twig(pts,w):strip('ebony',[shift(*p) for p in pts],w*s)
    twig([(-.04,-.15),(.02,.24),(.234,.515),(.196,.763),(.313,.917),(.397,1.17)],.066)
    twig([(.224,.524),(.513,.61),(.623,.811),(.692,.875)],.031)
    twig([(.252,.854),(.138,.933),(-.149,1.024)],.039)
    twig([(.616,.78),(.807,.736),(.942,.81)],.026)
    twig([(.36,1.095),(.617,1.25)],.022)
    for u,v,r in [(.478,1.21,.395),(.02,1.03,.313),(.669,.901,.234),(.937,.809,.21),(.292,.732,.17)]:
        pts=[(-1,.016),(-.92,.159),(-.68,.28),(-.45,.30),(-.29,.437),(-.04,.519),(.34,.491),(.63,.348),(.66,.27),(.9,.221),(1,.055),(.67,.071),(.57,-.013),(.178,.041),(.043,-.04),(-.29,.058),(-.47,-.027)]
        summits=[shift(u+a*r,v+b*r) for a,b in pts]
        part('ebony',summits)
        strip('flax',summits[:12],.013)
pine(.084,.032,1.031,1)
pine(4.457,-.019,.86,-1)
# Paired white birds, the lead bird gliding and its companion climbing
def bird(x,y,s,angle):
    def emit(col,points):
        p=Polygon(points)
        p=translate(rotate(scale(p,xfact=s,yfact=s,origin=(0,0)),angle,origin=(0,0)),x,y)
        part(col,p)
    emit('sky',[(-.183,.015),(-.414,.269),(-.522,.32),(-.418,.336),(-.282,.276),(-.101,.139),(.029,.019)])
    emit('buff',[(-.182,.003),(-.022,-.214),(.128,-.28),(.068,-.196),(.184,-.232),(.113,-.139),(.213,-.155),(.151,-.042),(.028,.045)])
    emit('linen',scallops((-.445,.015),((-.269,.009),(-.128,.131),(.044,.074)),((.165,.032),(.263,.041),(.344,.099)),((.405,.151),(.448,.127),(.461,.082)),((.338,.026),(.285,-.037),(.125,-.031)),((-.102,-.084),(-.173,-.009),(-.445,-.039)),N=6))
    emit('flax',[(.439,.109),(.672,.066),(.44,.074)])
    emit('linen',[(-.143,.037),(-.056,.133),(.113,.239),(.33,.458),(.318,.351),(.218,.221),(.344,.316),(.291,.216),(.199,.167),(.342,.209),(.239,.121),(.111,.09),(.236,.081),(.105,.035),(-.01,.012)])
    emit('saddle',[(.348,.102),(.383,.137),(.432,.125),(.457,.105),(.406,.11)])
    emit('ebony',[(.389,.099),(.409,.105),(.413,.089),(.401,.082),(.388,.087)])
bird(1.727,.990,.934,6)
bird(1.173,.651,.489,8)
# Each piece has a single plane and is mutually exclusive with its neighbours.
def split(piece):
    if piece.is_empty:return
    if piece.geom_type=='Polygon':yield piece
    elif hasattr(piece,'geoms'):
        for p in piece.geoms:yield from split(p)
result=[];total=0
for i in range(6):
    u0=W*i/6+.006;u1=W*(i+1)/6-.006
    cut=box(u0,0,u1,H)
    for col,shape in reversed(parts):
        partx=shape.intersection(cut)
        if partx.is_empty:continue
        cut=cut.difference(shape)
        for poly in split(partx):
            if poly.area<.000008:continue
            tri=[]
            for p in cdt(poly).geoms:
                if p.area>1.e-7:tri.append([(round(x,5),round(y,5)) for x,y in list(p.exterior.coords)[:3]])
            result.append([i,col,tri])
            total+=sum(Polygon(f).area for f in tri)
print(len(result),'chips',sum(len(f) for i,c,f in result),'triangles','covered',total,'of',(W-.072)*H)
(out/'cuts.json').write_text(json.dumps(result))
