"""Controlled settling over a woven basket rim. Preserve pattern coordinates as the fabric moves."""
from pathlib import Path
import sys, numpy as np
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('LaundryDrape')
scene.render.threads_mode='FIXED';scene.render.threads=3;scene.render.fps=60
base=V((10.078,-2.292,1.9845))
mat=material('Cotton',(.91,.88,.79))
a=sys.argv[sys.argv.index('--')+1:]
name=a[0];stiff=float(a[1]);friction=float(a[2]);length=float(a[3])
dest=out/name;dest.mkdir(exist_ok=True)
for ob in [box('Basket',base+Z*.125,(.572,.325,.251),mat)]:
    ob.modifiers.new('Surface','COLLISION');ob.collision.thickness_outer=.0028;ob.collision.thickness_inner=.007;ob.collision.cloth_friction=friction
nx=36;ny=48;vs=[];fs=[];st=[]
for j in range(ny+1):
    for i in range(nx+1):
        u=i/nx;v=j/ny
        x=.033+.383*(u-.5)+.012*sin(7*v)+.041*v
        s=length*v
        bend=max(0,s-.287)
        a=min(1.441,bend/.057)
        y=-.15+min(s,.287)+.057*sin(a)+max(0,bend-.057*1.441)*cos(a)+.003*cos(5*u)
        z=.264-.057*(1-cos(a))-max(0,bend-.057*1.441)*sin(a)+.0035*sin(13*u+2*v)+.0017*cos(23*v-15*u)
        y+=min(1,max(0,bend/.12))*(.005*sin(24*u)+.003*cos(7*u+3*v))
        vs.append(base+V((x,y,z)));st.append((u,v))
        if i*j:
            t=j*(nx+1)+i;fs.append((t-nx-2,t-nx-1,t,t-1))
sheet=mesh('Towel',vs,fs,st,mat)
pins=sheet.vertex_groups.new(name='Under folded lip')
pins.add(list(range(5*(nx+1))),1,'REPLACE')
sheet.data.update()
c=sheet.modifiers.new('Drape','CLOTH')
s=c.settings;s.quality=10;s.mass=.32;s.air_damping=2.2
s.tension_stiffness=66;s.compression_stiffness=42;s.shear_stiffness=25
s.bending_stiffness=stiff;s.bending_damping=.68;s.vertex_group_mass=pins.name
s.effector_weights.gravity=.68
coll=c.collision_settings;coll.use_collision=True;coll.distance_min=.0028;coll.collision_quality=7;coll.use_self_collision=False;coll.self_distance_min=.004
scene.frame_end=c.point_cache.frame_end=123
bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Towel.blend'),compress=True)
for i in range(1,121):
    scene.frame_set(i)
    dg=bpy.context.evaluated_depsgraph_get()
    pos=np.array([v.co for v in sheet.evaluated_get(dg).data.vertices])
    if i%10==0:
        print(i,'bounds',np.round(pos.min(0),4),np.round(pos.max(0),4),'delta',np.percentile(np.linalg.norm(pos-last,axis=1),98),flush=True)
        np.save(dest/('t%03d.npy'%i),pos.reshape(ny+1,nx+1,3))
    last=pos

