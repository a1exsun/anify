"""Profiled joinery, generic UV unfolding helpers for S9."""
from form import *
def sprite(x,y,w,h,pad=16,size=1024):
    return lambda u,v: ((x+pad+u*w)/size,1-(y+pad+(1-v)*h)/size)
def plain(u,v):return (u,v)
def taper(box,f=.8):
    return lambda u,v: box(.5+f*(u-.5),.5+f*(v-.5))
def rounded(a,b,r,n=4):
    r=min(r,.98*a,.98*b)
    return [(dx*(a-r)+r*cos(pi*(k+i/n)*.5),dy*(b-r)+r*sin(pi*(k+i/n)*.5)) for k,(dx,dy) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))) for i in range(n+1)]
def unwrap(st):
    dist=[0.]
    for a,b in zip(st,st[1:]):
        dist.append(dist[-1]+(V(b)-V(a)).length)
    return [t/dist[-1] for t in dist]
def panel(name,pos,w,d,h,mat,r=.002,e=.001,uv=plain,rot=None,side=None,n=4,top=None):
    # Centre in all three directions
    q=rot or Q()
    e=min(w*.35,d*.35,h*.39,e)
    r=max(e*1.15,min(w*.49,d*.49,r))
    layers=[(e,-h*.5),(.24*e,-h*.5+.26*e),(0,-h*.5+e),(0,h*.5-e),(.24*e,h*.5-.26*e),(e,h*.5)]
    rows=[[V(pos)+q@V((x,y,z)) for x,y in rounded(w*.5-rim,d*.5-rim,r-rim,n)] for rim,z in layers]
    o=rings(name,rows,mat,side or uv,vcoord=unwrap(layers))
    me=o.data;coords=me.uv_layers.active.data
    if top and top!=mat:me.materials.append(top)
    for k in [-2,-1]:
        f=me.polygons[k]
        if k==-1 and top and top!=mat:f.material_index=1
        for idx in f.loop_indices:
            p=q.inverted()@(me.vertices[me.loops[idx].vertex_index].co-V(pos))
            coords[idx].uv=uv(.5+p.x/w,.5+p.y/d)
    return o
def roundtop(name,p,profile,mat,n,uv=plain,side=None,top=None,shape=None):
    rows=[]
    for i,(r,z) in enumerate(profile):
        ring=[]
        for j in range(n):
            t=tau*j/n
            a=shape(t,r,i) if shape else r
            ring.append(V(p)+V((cos(t)*a,sin(t)*a,z)))
        rows.append(ring)
    o=rings(name,rows,mat,side or uv,vcoord=unwrap(profile))
    me=o.data;coords=me.uv_layers.active.data
    if top and top!=mat:me.materials.append(top)
    for k in [-2,-1]:
        f=me.polygons[k]
        if k==-1 and top and top!=mat:f.material_index=1
        for idx in f.loop_indices:
            q=me.vertices[me.loops[idx].vertex_index].co-V(p)
            coords[idx].uv=uv(.5+.499*q.x/profile[0 if k==-2 else -1][0],.5+.499*q.y/profile[0 if k==-2 else -1][0])
    return o
def rail(name,p,w,h,prof,mat,uv=plain,turn=None):
    # Clockwise when viewed from the room, centre of wall frame p, normal +Y.
    rows=[]
    for inset,z in prof:
        rows.append([V(p)+(turn or Q())@V((a,z,b)) for a,b in [(w*.5-inset,-h*.5+inset),(-w*.5+inset,-h*.5+inset),(-w*.5+inset,h*.5-inset),(w*.5-inset,h*.5-inset)]])
    vs=[v for r in rows for v in r];fs=[];st=[]
    d=unwrap(prof+[prof[0]])
    for i in range(len(rows)):
        for j in range(4):
            a=i*4+j;b=i*4+(j+1)%4
            fs.append((a,b,(b+4)%len(vs),(a+4)%len(vs)))
            st.append([uv(0,d[i]),uv(1,d[i]),uv(1,d[i+1]),uv(0,d[i+1])])
    return mesh(name,vs,fs,st,mat,False,True)
def artcard(name,c,w,h,m,uv,turn=None):
    vs=[];st=[]
    for u,v in [(0,0),(0,1),(1,1),(1,0)]:
        vs.append(V(c)+(turn or Q())@V(((u-.5)*w,0,(v-.5)*h)))
        st.append(uv(u,v))
    return mesh(name,vs,[(0,1,2,3)],st,m,False)

