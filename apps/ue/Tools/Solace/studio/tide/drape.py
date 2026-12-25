"""Drape a closed down-filled quilt in Blender. Bake a reproducible frame series to numerical mesh coordinates."""
from pathlib import Path
import sys,numpy as np, time
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group("Drape")
m=material("Cotton",(.83,.77,.69))
a=sys.argv[sys.argv.index('--')+1:]
dest=out/a[0];dest.mkdir(exist_ok=True)
nx,ny=int(a[1]),int(a[2])
pressure=float(a[3]);bend=float(a[4]);extend=float(a[5])
scene.render.threads_mode='FIXED';scene.render.threads=3
scene.render.fps=30
floor=box("Floor",(6.91,13.43,-.037),(3.99,3.99,.1),m)
matt=panel('Mattress',(6.91,13.43,.480),2.09,1.96,.360,m,.113,.039,n=7)
for ob in (floor,matt):
    ob.modifiers.new('Support','COLLISION')
    ob.collision.thickness_outer=.006;ob.collision.thickness_inner=.013;ob.collision.cloth_friction=12.
vs=[];fs=[];st=[]
def index(f,i,j):return (f*(ny+1)+j)*(nx+1)+i
for f in [0,1]:
    for j in range(ny+1):
        for i in range(nx+1):
            u=i/nx;v=j/ny
            # An already slightly gathered blanket with a pinched hem
            x=6.91+(u-.5)*2.74+.011*sin(v*9)+.016*cos(v*3.1)
            y=12.11+1.964*v+.008*cos(u*6)+.009*sin(17*u)
            if '--fitted' in a:
                # Trim the foot corners on a 45-degree grain before the drop. Preserve a little flutter.
                dx,dy=(u-.5)*2.656,(v-.5)*1.847
                inset=max(0,abs(dx)+abs(dy)-2.003)
                dx-=math.copysign(inset*.266,dx);dy-=math.copysign(inset*.266,dy)
                x=6.91+dx+.004*sin(v*11)+.004*cos(v*3.1)
                y=13.181+dy+.012*cos(u*6)+.009*sin(17*u)
            msk=min(1,7*min(u,1-u,v,1-v))
            z=.807+.014*sin(x*11+v*6)+.008*sin(x*7-y*19)+.007*sin(x*28-y*9)+.0022*sin(x*79+y*25)
            if '--fitted' in a:
                z=.817+.022*sin(x*10+y*2.5)+.017*sin(x*4.7-y*13)+.007*sin(x*24-y*11)+.002*sin(x*48+y*15)
            z+=(2*f-1)*(.010+.022*msk)
            vs.append(V((x,y,z)));st.append((u,v))
            if i*j:
                p=index(f,i,j);face=(p-nx-2,p-nx-1,p,p-1)
                fs.append(face if f else face[::-1])
border=[index(0,i,0) for i in range(nx)]+[index(0,nx,j) for j in range(ny)]+[index(0,i,ny) for i in range(nx,0,-1)]+[index(0,0,j) for j in range(ny,0,-1)]
for k,p in enumerate(border):
    q=border[(k+1)%len(border)]
    fs.append((p,q,q+len(vs)//2,p+len(vs)//2))
sheet=mesh('Quilt',vs,fs,st,m)
c=sheet.modifiers.new('Drape','CLOTH')
s=c.settings;s.quality=8;s.mass=.16;s.air_damping=2.5
s.tension_stiffness=54.;s.compression_stiffness=25.;s.shear_stiffness=18.
s.bending_stiffness=bend;s.bending_damping=.86
s.shrink_min=extend
if '--baffles' in a:
    s.use_internal_springs=True
    s.internal_spring_max_length=.091
    s.internal_spring_max_diversion=.113
    s.internal_tension_stiffness=13.
    s.internal_compression_stiffness=11.
    s.internal_spring_normal_check=True
s.use_pressure=True;s.uniform_pressure_force=pressure
s.effector_weights.gravity=.68
coll=c.collision_settings;coll.use_collision=True;coll.distance_min=.006
coll.collision_quality=5;coll.use_self_collision=True;coll.self_distance_min=.007;coll.self_friction=5.
c.point_cache.frame_end=96
scene.frame_end=96
bpy.context.view_layer.objects.active=sheet
sheet.select_set(True)
bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Drape.blend'),compress=True)
t0=time.time()
last=None
for frame in range(1,int(a[6])+1):
    scene.frame_set(frame)
    g=bpy.context.evaluated_depsgraph_get()
    d=sheet.evaluated_get(g).data
    pos=np.empty(3*len(vs),'f')
    d.vertices.foreach_get('co',pos)
    xyz=pos.reshape(2,ny+1,nx+1,3)
    assert np.isfinite(pos).all() and np.max(abs(pos))<25
    if frame%4==0 or frame==1:
        print(frame,'dt',round(time.time()-t0,2),'bounds',np.round(np.stack([xyz.min(axis=(0,1,2)),xyz.max(axis=(0,1,2))]),3).tolist(),'core',xyz[1,ny//2,nx//2,2],'speed P99',np.percentile(np.linalg.norm(last-xyz,axis=-1),99) if last is not None else None,flush=True)
        np.save(dest/('q%03d.npy'%frame),xyz)
    last=xyz.copy()

