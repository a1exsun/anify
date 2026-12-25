import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from sofa import *
def bvh(objects):
    vs=[];faces=[]
    for ob in objects:
        off=len(vs);vs.extend([v.co for v in ob.data.vertices])
        faces.extend([tuple(off+i for i in p.vertices) for p in ob.data.loop_triangles])
    return BVHTree.FromPolygons(vs,faces,all_triangles=True)
def piping(name,path,mat,r,uv):
    # Continuous 5-face rolled piping, smoothed through all four turned corners
    for _ in range(2):
        path=[(path[i-1]+p*2+path[(i+1)%len(path)])*.25 for i,p in enumerate(path)]
    rows=[]
    for i,p in enumerate(path):
        tangent=(path[(i+1)%len(path)]-path[i-1]).normalized()
        a=tangent.cross(V((0,1,0))).normalized();b=tangent.cross(a)
        rows.append([p+r*(a*cos(tau*j/5)+b*sin(tau*j/5)) for j in range(5)])
    vs=[v for row in rows for v in row];fs=[];st=[]
    for i in range(len(path)):
        for j in range(5):
            a=i*5+j;b=i*5+(j+1)%5
            fs.append((a,b,(b+5)%len(vs),(a+5)%len(vs)))
            st.append([uv(x/5,y/len(path)) for x,y in [(j,i),(j+1,i),(j+1,i+1),(j,i+1)]])
    return mesh(name,vs,fs,st,mat,True,True)
def pillows(name,x,w,h,depth,turn,swatch,seed,forward=.0):
    rand=random.Random(seed)
    nx=18;nz=16
    q=Euler(tuple(radians(v) for v in turn)).to_quaternion()
    creases=[(rand.choice([-1,1]),rand.uniform(-.85,.85),rand.uniform(-.6,.6),rand.uniform(.004,.014),rand.uniform(.07,.20)) for i in range(18)]
    pts=[];faces=[];uvs=[];coord=[];idx={}
    def p(u,v,side):
        a,b=abs(u),abs(v)
        # Slightly pinched corners with loose tucks below the seam
        xx=w*.5*u*(1-.076*(1-v*v)-.052*(v**12))+.006*sin(v*4+seed)
        zz=.5*h*v*(1-.075*(1-u*u)-.045*u**12)+.006*cos(4*u+seed)            +.008*sin(9*u+seed)*v**4-.006*max(v,0)**5*exp(-((u-.19)/.32)**2)
        yy=.012*sin(3*u+seed+.9*v)+.010*sin(4*v+1.7*u+seed)
        f=max(0,(1-u*u)*(1-v*v))
        t=depth*f**.445*(1-.04*v)
        for i,(s,c,slope,k,r) in enumerate(creases):
            d=(1-s*v) if i%2==0 else (1-s*u)
            e=(u if i%2==0 else v)-c+d*slope
            t-=k*exp(-d/(r+.14))*(exp(-(e/(.055+.16*d))**2)-.47*exp(-((e-.10)/.09)**2))*min(1,f*9)
        t-=.014*exp(-((u+.25)/.53)**2-((v-.27)/.35)**2)*f
        return q@V((xx,yy+t*side,zz))
    def point(i,j,s):
        tag=(i,j,0 if i in (0,nx) or j in (0,nz) else s)
        if tag not in idx:
            idx[tag]=len(pts)
            # Corners use a tighter grid
            u=sin((i/nx-.5)*pi);v=sin((j/nz-.5)*pi)
            pts.append(p(u,v,tag[-1]))
            coord.append(swatch(.5+.5*u,.5+.5*v))
        return idx[tag]
    for s in (1,-1):
        for j in range(nz):
            for i in range(nx):
                f=[point(i,j,s),point(i,j+1,s),point(i+1,j+1,s),point(i+1,j,s)]
                if s<0:f.reverse()
                faces.append(f)
    path=[point(i,0,1) for i in range(nx)]+[point(nx,j,1) for j in range(nz)]+[point(i,nz,1) for i in range(nx,0,-1)]+[point(0,j,1) for j in range(nz,0,-1)]
    pos=V((x,-1.868,.76))
    for _ in range(4):
        for axis,base,start,vec,push in [(2,bvh(seats),1.5,V((0,0,-1)),-.009),(1,bvh(backs),-.5,V((0,-1,0)),-.007+forward)]:
            gaps=[]
            for pt in pts:
                origin=pos+pt;origin[axis]=start
                hit=base.ray_cast(origin,vec)[0]
                if hit is not None:gaps.append((pos+pt)[axis]-hit[axis])
            if gaps:pos[axis]+=push-min(gaps)
    # Settle onto the actual crown, displace stuffing outward in each loaded corner.
    floor=bvh(seats);support=bvh(backs)
    pos.z-=.039 if name!='Honey' else .024
    pos.y-=.011
    settled=[]
    for p0 in pts:
        pt=p0+pos
        hit=floor.ray_cast((pt.x,pt.y,1.3),(0,0,-1))[0]
        if hit is not None:
            dz=pt.z-hit.z+.005
            push=(sqrt(dz*dz+.009**2)-dz)*.5
            pt.y+=min(1.,push*23)*.016*sin(8*p0.x+seed+2.)
            pt.z+=push+.16*min(0.,dz)
        hit=support.ray_cast((pt.x,-1,pt.z),(0,-1,0))[0]
        if hit is not None:
            dy=pt.y-hit.y+.006
            pt.y+=(sqrt(dy*dy+.009**2)-dy)*.5+.10*min(0.,dy)
        settled.append(pt)
    pts=settled
    ob=mesh(name,pts,faces,coord,cloth)
    trim=[pts[i] for i in path]
    piping(name+' edge',trim,cloth,.0033,pale if swatch in (fern,moss) else dark)
    print(name,list(pos))
    return ob
pillows('Myrtle',-1.852,.443,.427,.112,[16,7,-12],moss,58)
pillows('Honey',-1.402,.467,.309,.102,[18,-7,6],amber,24,.0)
pillows('Sumi',-.256,.452,.47,.113,[16,-11,15],fern,69)
if __name__=="__main__":finish()

