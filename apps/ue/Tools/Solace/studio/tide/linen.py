"""Lagoon. Dress a spindle frame with a down quilt from Blender's offline cloth solver."""
from pathlib import Path
import sys, numpy as np
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from stuffing import *
group('Tide')
img=out/'T_SolaceS9Lagoon.png'
fabric=material('MI_S9Lagoon',rough=.905,texture=img)
timber=material('MI_S9LagoonFrame',rough=.486,texture=img)
brass=material('MI_Brass',(.79,.54,.24),.38,1)
linen=sprite(0,0,672,480);percale=sprite(704,0,288,480)
blue=sprite(0,512,736,216);walnut=sprite(768,512,224,216)
bird=sprite(0,760,352,232);braid=sprite(384,760,352,232)
twill=sprite(768,760,224,128);gold=sprite(768,920,224,72)
def plainCotton(u,v):return percale(.11+u*.78,.16+.78*v)
def W(u,v):return walnut(.13+.68*v,u)
def frame():
    for a in [-1,1]:
        for y in (12.574,14.287):
            p=(6.91+a*.919,y,.0175)
            lathe('BedFoot',p,[(.044,0),(.045,.042),(.06,.057),(.06,.08),(.078,.13),(.078,.155)],timber,14,walnut)
            lathe('Cuff',p,[(.045,0),(.046,.037),(.044,.044)],brass,14)
    panel('Joinery',(6.91,13.424,.165),2.04,1.953,.078,timber,.109,.007,W,n=4)
    panel('Inlay',(6.91,13.424,.19),2.042,1.955,.007,brass,.109,.002,n=4)
    panel('Platform',(6.91,13.421,.264),2.147,1.978,.171,fabric,.097,.032,twill,n=5)
    return panel('Mattress',(6.91,13.43,.503),2.09,1.96,.34,fabric,.113,.039,plainCotton,n=7)
def close(name,xyz,uv,trim):
    L,h,w,_=xyz.shape;assert L==2
    fs=[];st=[]
    n=w*h
    for f in range(2):
        for j in range(1,h):
            for i in range(1,w):
                p=f*n+j*w+i
                face=(p-w-1,p-w,p,p-1)
                face=face if f else face[::-1];fs.append(face)
                st.append([uv((p%w)/(w-1),((p//w)%h)/(h-1)) for p in face])
    edge=list(range(w-1))+list(range(w-1,n-1,w))+list(range(n-1,n-w,-1))+list(range(n-w,0,-w))
    for r,p in enumerate(edge):
        q=edge[(r+1)%len(edge)];fs.append((p,q,q+n,p+n))
        st.append([trim(.01+((r+u)%32)*.03,v) for u,v in [(0,0),(1,0),(1,1),(0,1)]])
    return mesh(name,xyz.reshape(-1,3).tolist(),fs,st,fabric,True,True)
def simplify(ob,target):
    raw=len(ob.data.loop_triangles)
    bpy.context.view_layer.objects.active=ob
    ob.select_set(True)
    dec=ob.modifiers.new('Retain the hem','DECIMATE')
    dec.ratio=target/raw;dec.use_collapse_triangulate=True
    bpy.ops.object.modifier_apply(modifier=dec.name)
    print(ob.name,'triangles',raw,'to',len(ob.data.loop_triangles),flush=True)
def quilt():
    grid=np.load(out/'quiltJ/q088.npy')
    low,high=grid
    # Relax the trapped hem on the right edge, preserving the simulated layers.
    for _ in range(4):
        strip=grid[:,44:,-8:].copy()
        f=np.linspace(0,1,strip.shape[1])[:,None]*np.linspace(0,1,strip.shape[2])[None,:]
        mean=.5*(np.roll(strip,-1,axis=1)+np.roll(strip,1,axis=1));mean[:, -1]=strip[:, -1]
        strip+=(mean-strip)*f[None,:,:,None]*.85
        mid=(strip[0]+strip[1])*.5
        stretch=f[...,None]**1.6
        for l in [0,1]:
            strip[l]+=(mid+(2*l-1)*np.array([.012,0.,.0002])-strip[l])*stretch*.8
        grid[:,44:,-8:]=strip
    w,h=high.shape[1],high.shape[0]
    y,x=np.mgrid[:h,:w];u=x/(w-1);v=y/(h-1)
    # Hand-finish the turned-back head and the raised down pockets with one set of matching top stitches.
    n=np.cross(np.gradient(high,axis=1),np.gradient(high,axis=0))
    n/=np.linalg.norm(n,axis=-1,keepdims=True).clip(.000001)
    seams=.0072*np.sin(12*pi*u)**2*np.sin(8*pi*v)**2
    plump=.023*np.clip(np.minimum.reduce([u,1-u,v,1-v])*10,0,1)
    plump+=.033*np.exp(-((v-.946)/.040)**2)
    high+=n*(plump+seams)[:,:,None]*np.clip(n[:,:,2:3]+.26,.12,1.)
    ob=close('Duvet',grid,linen,plainCotton)
    simplify(ob,8500)
    return ob,high
def runner(duvet,high):
    # Measure actual simplified fabric, crossing the turned edge with a rotating projection.
    h,w=high.shape[:2];L=16
    grid=np.zeros((2,L+1,w,3),float)
    t=bvh([duvet]);miss=0
    for y in range(L+1):
        for i in range(w):
            u=i/(w-1);v=y/L
            j=10.3+14.96*v+1.6*u+.62*sin(u*6.14)+.42*sin(u*7+v*5)
            r=int(j);a=j-r
            p=V(high[r,i])*(1-a)+V(high[r+1,i])*a
            tangent=V(high[r,min(i+1,w-1)])-V(high[r,max(0,i-1)])
            n=tangent.cross(V(high[r+1,i])-V(high[r-1,i])).normalized()
            hit=t.ray_cast(p+n*.1,-n,.17)[0]
            if hit is None:
                if 2<=i<w-2:miss+=1
                hit=p
            crease=.0027*sin(46*u+20*v)+.006*cos(22*u-1.6*v)+.002*sin(82*u+11*v)
            crease+=.012*exp(-((v-.68+.07*cos(6*u))/.125)**2)
            grid[0,y,i]=hit-n*.002
            grid[1,y,i]=hit+n*(.019+crease)
    print('Throw misses',miss,flush=True)
    # Shorten to show a narrow hem at each end
    grid=grid[:,:,2:w-2,:]
    return close('Coverlet',grid,blue,twill)
mattress=frame()
duvet,high=quilt()
throw=runner(duvet,high)
def sham(name,centre,dims,rot,tex,roll,seed,lower,upper):
    vs,fs,st,edge=pillows(name,*dims,rot,tex,seed)
    # headboard at y=14.417. Camera faces +Y.
    rest=V(centre)
    for p in vs:
        p.rotate(Q(Z,pi));p+=rest
        b=lower.ray_cast((p.x,p.y,1.4),-Z)[0]
        if b:
            d=p.z-b.z+.004
            p.z+=.5*(sqrt(d*d+.008**2)-d)+.051*min(0,d)
        limit=14.415
        if upper:
            prev=upper.ray_cast((p.x,13.55,p.z),Y)[0]
            if prev:limit=min(limit,prev.y+.004)
        d=limit-p.y
        p.y-=.5*(sqrt(d*d+.009**2)-d)+.051*min(0,d)
    ob=mesh(name,vs,fs,st,fabric)
    piping(name+' roll',[vs[k] for k in edge],fabric,.00305,roll)
    return ob
under=bvh([mattress,duvet])
for i,s in enumerate([-1,1]):
    back=sham('Sleep',(6.91+s*.485,14.263,.906),(.958,.544,.15),(16,4*s,2*s),percale,gold,449+i,under,None)
    front=sham('Lagoon',(6.91+s*.45,13.989,.924),(.686,.427,.13),(17,-4*s,3*s),(bird,braid)[i],gold,657+i,under,bvh([back]))
save(out,'Tide')
if '--preview' in sys.argv:
    studio((6.91,13.39,.489),1.73)
    photo(out/'deck.png',(4.871,9.89,2.228),(6.91,13.328,.54),43,(1178,860),16)
    photo(out/'edge.png',(7.72,11.06,1.188),(6.923,12.984,.65),47,(1112,734),13)
    photo(out/'side.png',(4.56,13.28,1.281),(6.52,13.59,.694),43,(983,801),11)

