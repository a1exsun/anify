"""Cove three-seat sofa, Solace lounge. Blender XYZ metres, view from +Y."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from form import *
from mathutils.bvhtree import BVHTree
from mathutils import Euler
group('Sofa')
cloth=material("MI_S9Loam",texture=out/"T_SolaceLoam.png",rough=.91)
oak=material('MI_WalnutDark',(.325,.21,.13),.56)
metal=material("MI_Brass",(.78,.55,.28),.44,.83)
def uvbox(x0,y0,w,h):
    return lambda u,v: ((x0+16+(w-32)*u)/1024,(y0+16+(h-32)*v)/1024)
wool=uvbox(0,512,512,512)
fern=uvbox(512,512,512,512)
amber=uvbox(0,0,512,256)
sage=uvbox(0,256,512,256)
cover=uvbox(512,0,320,512)
moss=uvbox(832,0,192,320)
pale=uvbox(832,320,192,96)
dark=uvbox(832,416,192,96)
def outline(x,y,r,c=4,s=2):
    r=min(r,.98*x,.98*y)
    pts=[]
    for q in range(4):
        dx,dy=[(1,1),(-1,1),(-1,-1),(1,-1)][q]
        ox=(x-r)*dx;oy=(y-r)*dy
        for k in range(c+1):
            a=pi*.5*(q+k/c)
            pts.append((ox+r*cos(a),oy+r*sin(a)))
        for k in range(s):
            f=1-2*(k+1)/(s+1)
            pts.append((ox*f,y*dy) if q%2==0 else (x*dx,oy*f))
    return pts
def short(name,x,y,a,b,r,p,mat,uv=sage,warp=lambda x,y,z:(x,y,z),c=4,s=1):
    rows=[]
    for d,h in p:
        rows.append([(x+i,y+j,z) for i,j,z in [warp(i,j,h) for i,j in outline(a-d,b-d,max(.007,r-d),c,s)]])
    if 'cord' in name:
        n=len(rows[0])
        coords=[]; quads=[]
        for k in range(len(rows)):
            for j in range(n):
                kp=(k+1)%len(rows)
                a=k*n+j;b=k*n+(j+1)%n
                quads.append((a,b,kp*n+(j+1)%n,kp*n+j))
                coords.append([uv(xx/n,yy/len(rows)) for xx,yy in ((j,k),(j+1,k),(j+1,k+1),(j,k+1))])
        return mesh(name,[p for r in rows for p in r],quads,coords,mat,True,True)
    ob=rings(name,rows,mat,uv)
    if mat==cloth:
        layer=ob.data.uv_layers.active
        for face in ob.data.polygons:
            if face.index >= len(ob.data.polygons)-2:
                face.use_smooth=True
                for idx in face.loop_indices:
                    pos=ob.data.vertices[ob.data.loops[idx].vertex_index].co
                    layer.data[idx].uv=uv(.5+.44*(pos.x-x)/a,.5+.42*(pos.y-y)/b)
                continue
            for idx in face.loop_indices:
                original=layer.data[idx].uv.copy()
                lo,hi=uv(0,0),uv(1,1)
                u=(original.x-lo[0])/(hi[0]-lo[0]);v=(original.y-lo[1])/(hi[1]-lo[1])
                # Use whole repeats within one atlas tile, reverse at edges
                cycles=(8 if name=='Plinth' else 4)
                layer.data[idx].uv=uv(.1+.8*(1-abs((cycles*u)%2-1)),.12+.76*v)
    return ob
cx=-1.04
for i,x in enumerate([cx-1.075,cx+1.075]):
    for j,y in enumerate([-2.28,-1.65]):
        tag=str(2*i+j)
        foot=[(.035,.034),(.037,.044),(.05,.112),(.061,.13),(.062,.153),(.067,.159),(.067,.176)]
        lathe('Turned ash '+tag,(x,y,0),foot,oak,16)
        lathe('Foot cap '+tag,(x,y,0),[(.03,.022),(.034,.023),(.036,.026),(.037,.047),(.034,.05)],metal,16)
short('Floating rail',cx,-1.966,1.245,.418,.094,[(.022,.157),(.005,.166),(0,.181),(0,.207),(.012,.217)],oak)
short('Reveal',cx,-1.966,1.248,.422,.102,[(.006,.186),(0,.188),(0,.194),(.003,.195)],metal)
short('Plinth',cx,-1.96,1.315,.464,.112,[(.076,.194),(.032,.203),(.009,.224),(0,.257),(0,.31),(.007,.347),(.03,.365),(.06,.373)],cloth,sage)
short('Spine',cx,-2.369,1.20,.081,.058,[(.02,.309),(0,.366),(0,.78),(.006,.842),(.023,.867),(.055,.874)],cloth,moss)
for i,sign in enumerate([-1,1]):
    # Rolled arm, rising at the back. Vertical silhouette narrows at mid-height.
    def armwarp(x,y,z):
        t=(z-.255)/(.765-.255)
        return x+sign*(.01*sin(t*3)+.006*t),y,z+t*(-.038*y+.119*max(0,(-y+.17)/.66)**3)
    short('Wing '+str(i),cx+sign*1.205,-1.962,.129,.489,.124,[(.015,.256),(0,.34),(.01,.5),(.002,.64),(0,.695),(.005,.72),(.011,.731),(.027,.748),(.054,.763),(.092,.772)],cloth,sage,armwarp,6,4)
    short('Wing cord '+str(i),cx+sign*1.205,-1.962,.129,.489,.124,[(.014,.712),(.002,.716),(.002,.72),(.014,.724)],cloth,dark,armwarp,6,4)
def pillowform(name,origin,w,d,h,turn,seed,back=False):
    # A single continuous padded surface. Double return profile captures the rolled binding in grazing light.
    mat=cloth
    r=.077 if back else .067
    shape=[(1.58,-1),(1.31,-.996),(.065,-.959),(.031,-.88),(.011,-.68),(.003,-.43),(0,-.08),(.003,.31),(.009,.47),(.003,.50),(.003,.558),(.012,.58),(.018,.673),(.035,.82),(.066,.935),(1.33,1.015),(1.53,1.096),(1.72,1.134),(1.91,1.138)]
    rows=[]
    for k,(e,f) in enumerate(shape):
        dx=w*(e-1) if e>1 else e
        dy=d*(e-1) if e>1 else e
        r1=max(.015,r-.54*dx)
        points=[]
        for x,y in outline(w-dx,d-dy,r1,4,5):
            u,v=x/w,y/d
            phase=seed*6.81
            z=h*f
            zz=max(f,0)
            # Loose stuffing at corners and compressed centre at the back of each seat
            z+=zz*(.003*sin(3*u+phase)*cos(4*v)+.003*cos(3*v+phase/2))
            if back:
                z+=max(f,0)*(.006*v-.006*u*u)
                z-=max(f,0)*.010*exp(-((v-.56)/.34)**2)+.016*exp(-((v-.04)/.21)**2)*exp(-((abs(u)-.435)/.18)**2)
                y+=.005*cos(2*u+phase)*v+.002*sin(8*u+phase)+.009*max(0,-v)*(1-u*u)
                x*=1-.013*max(-v,0)
            else:
                z-=max(f,0)*.005*exp(-((v+.52)/.5)**2)
                y+=.003*cos(3*u+phase)*v
            rip=.0044*sin(12*u+3*f+phase)+.0027*sin(21*v+2*u+phase)
            z+=rip*(abs(v*u)**1.3)*max(0,f)
            z+=.002*sin(7*u+phase)*abs(v)**4
            x*=1-.006*cos(4*v+phase)*abs(u)**3
            points.append(V(origin)+turn@V((x,y,z)))
        rows.append(points)
    # Map top using planar XY, side faces around the perimeter with a narrow tinted piping band.
    vs=[p for row in rows for p in row]
    n=len(rows[0])
    def top(a):
        p=turn.inverted()@(vs[a]-V(origin))
        return wool(.5+.491*p.x/w,.5+.49*p.y/d)
    faces=[];tex=[]
    for k in range(len(rows)-1):
        for j in range(n):
            a=k*n+j;b=k*n+(j+1)%n
            f=(a,b,b+n,a+n)
            faces.append(f)
            if k>=12 or k<=3:tex.append([top(e) for e in f])
            else:
                st=pale if k in (8,9,10) else wool
                tex.append([st(1-abs((jj/(n/4))%2-1),.17+.66*(kk-3)/10) for jj,kk in ((j,k),(j+1,k),(j+1,k+1),(j,k+1))])
    for face in [tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))]:
        faces.append(face);tex.append([top(e) for e in face])
    ob=mesh(name,vs,faces,tex,mat,True,True)
    return ob
seats=[];backs=[]
for i in range(3):
    x=cx+(i-1)*.72
    seats.append(pillowform('Seat.'+str(i),(x,-1.919,.456),.3567,.414,.091,Q((1,0,0),.006),i))
    backs.append(pillowform('Back.'+str(i),(x,-2.163,.818+(.004,-.003,.002)[i]),.357,.282,.119,Q((1,0,0),radians(-79+i)),i+.4,True))
def finish():
    save(out,'Sofa')
    studio((cx,-1.96,.54))
    bpy.context.object
    bpy.data.objects['Plane'].location.z=.0219
    photo(out/'loam.png',(cx-1.79,2.32,2.04),(cx,-1.96,.56),52,(1380,775),12)
    photo(out/'detail.png',(cx+1.63,-.28,1.17),(cx+.8,-1.84,.685),59,(900,820),12)


