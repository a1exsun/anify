"""S9 flat stock, profiled joinery and milling helpers."""
from joinery import *
X=V((1,0,0));Y=V((0,1,0));Z=V((0,0,1))
horizontal=Q(Z,pi*.5)
def box(name,center,dims,mat,uv=plain,turn=None,bevel=0):
    """Face mapped casework. With a bevel, chamfered and mitered faces."""
    q=turn or Q()
    d=[x*.5 for x in dims]
    v=[];f=[];st=[];idx={}
    e=min(*d,bevel)
    def add(vv,uu,normal):
        a,b,c=map(V,vv[:3])
        if (b-a).cross(c-b).dot(normal)<0:vv=vv[::-1];uu=uu[::-1]
        ids=[]
        for pos in vv:
            k=tuple(pos)
            if k not in idx:
                idx[k]=len(v)
                v.append(V(center)+q@V(pos))
            ids.append(idx[k])
        f.append(ids);st.append([uv(*p) for p in uu])
    basis=[X,Y,Z]
    def point(order,signs):
        return [s*(a-(e if j!=order else 0)) for j,(a,s) in enumerate(zip(d,signs))]
    for axis in range(3):
        u,w=[a for a in range(3) if a!=axis]
        for side in (-1,1):
            corners=[];pixels=[]
            for a,b in ((-1,-1),(-1,1),(1,1),(1,-1)):
                signs=[1]*3;signs[axis]=side;signs[u]=a;signs[w]=b
                pt=point(axis,signs)
                corners.append(pt)
                pixels.append((.5+pt[u]/dims[u],.5+pt[w]/dims[w]))
            add(corners,pixels,side*basis[axis])
    if e:
        for axis in range(3):
            u,w=[a for a in range(3) if a!=axis]
            for a in (-1,1):
                for b in (-1,1):
                    corners=[]
                    for side,order in ((-1,u),(1,u),(1,w),(-1,w)):
                        signs=[1]*3;signs[axis]=side;signs[u]=a;signs[w]=b
                        corners.append(point(order,signs))
                    t=min(.5,e/dims[axis])
                    add(corners,[(0,.5),(1,.5),(1,.5+t),(0,.5+t)],a*basis[u]+b*basis[w])
        for a in (-1,1):
            for b in (-1,1):
                for c in (-1,1):
                    signs=(a,b,c)
                    add([point(j,signs) for j in range(3)],[(.5,.5),(.54,.5),(.55,.56)],V(signs))
    return mesh(name,v,f,st,mat,False,True)
def extent(name,lo,hi,mat,uv=plain,bevel=0):
    return box(name,(V(lo)+V(hi))*.5,V(hi)-V(lo),mat,uv,bevel=bevel)
def reveal(name,p,width,height,prof,mat,uv=plain,turn=None):
    """Inside corner radius can vary from layer to layer. Normal towards +Y."""
    turn=turn or Q()
    rows=[]
    for d,y,r in prof:
        contour=rounded(width/2-d,height/2-d,r,4)
        rows.append([V(p)+turn@V((x,y,z)) for x,z in reversed(contour)])
    f=[];st=[]
    count=len(rows[0]);vs=[a for row in rows for a in row]
    for i in range(len(rows)):
        for j in range(count):
            a=i*count+j;b=i*count+(j+1)%count
            ring=[a,b,(b+count)%len(vs),(a+count)%len(vs)]
            f.append(ring)
            if abs(prof[i][0]-prof[(i+1)%len(prof)][0])<.00002:
                st.append([uv(0,.08),uv(1,.08),uv(1,.13),uv(0,.13)])
            else:
                v=[turn.inverted()@(vs[a]-V(p)) for a in ring]
                st.append([uv(.5+k.x/width,.5+k.z/height) for k in v])
    return mesh(name,vs,f,st,mat,False,True)
def carved(name,profile,material,uv=plain):
    """Closed countertop rings (left, right, back, front, z) transitioning from outer rim to a true hole."""
    vs=[];fs=[];st=[]
    for x0,x1,y0,y1,z in profile:vs.extend([(x0,y0,z),(x1,y0,z),(x1,y1,z),(x0,y1,z)])
    (xmin,xmax,ymin,ymax,_)=profile[0]
    for i in range(len(profile)):
        for j in range(4):
            a=i*4+j;b=i*4+(j+1)%4
            f=(a,b,(b+4)%len(vs),(a+4)%len(vs));fs.append(f)
            if abs(vs[f[0]][2]-vs[f[2]][2])<.00001:
                st.append([uv((vs[idx][0]-xmin)/(xmax-xmin),(vs[idx][1]-ymin)/(ymax-ymin)) for idx in f])
            else:
                st.append([uv(0,.25),uv(1,.25),uv(1,.30),uv(0,.30)])
    return mesh(name,vs,fs,st,material,False,True)

