"""Hang two cotton towels on a wall rod, initialised over shape to prevent cloth tunnelling."""
import sys,numpy as np
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Drape')
scene.render.threads_mode='FIXED';scene.render.threads=3;scene.render.fps=60
a=sys.argv[sys.argv.index('--')+1:]
key=a[0];dest=out/key;dest.mkdir(exist_ok=True)
mat=material('Cotton',(.68,.71,.64))
rail=tube('Hanger',[(10.321,y,1.341) for y in (12.52,13.45)],.017,mat,28)
for ob in (rail,box('Tile',(10.181,12.96,1),(.086,1.4,2),mat)):
    ob.modifiers.new('Surface','COLLISION');ob.collision.thickness_outer=.0025;ob.collision.thickness_inner=.004;ob.collision.cloth_friction=36
nx=32;ny=98
obs=[]
for side in (0,1):
    vs=[];fs=[];st=[]
    w=.352 if side==0 else .321
    for j in range(ny+1):
        s=j-ny//2
        for i in range(nx+1):
            u=i/nx
            # Arc length parameterized at 24 mm centreline radius. Extra material on the near side.
            h=abs(s)*(.0126 if s>=0 else .0108)
            h*=1-.117*side
            phase=3*side
            b=min(h/.024,pi/2)
            drop=max(0,h-pi*.012)
            slack=min(1,drop*11)
            y=12.721+.497*side+w*(u-.5)
            x=.024*sin(b)+drop*.054+slack*(.0058*sin(u*5*pi+phase+drop*3.7)+.003*sin(u*16+phase))
            z=.024*cos(b)-drop+slack*(.007*cos(4*u-3.5*drop+.77*side)-.005*sin(13*u+drop))
            vs.append((10.321+(x if s>=0 else -x),y,1.341+z))
            st.append((1-u,1-j/ny))
            if i*j:
                k=j*(nx+1)+i;fs.append((k-nx-2,k-1,k,k-nx-1))
    sheet=mesh('Sheet',vs,fs,st,mat);obs.append(sheet)
    pins=sheet.vertex_groups.new(name='Under fold')
    pins.add([i+(ny//2)*(nx+1) for i in range(nx+1)],.94,'REPLACE')
    c=sheet.modifiers.new('Drape','CLOTH')
    s=c.settings;s.quality=10;s.mass=.21;s.air_damping=3.9
    s.tension_stiffness=69;s.compression_stiffness=61;s.shear_stiffness=29
    s.bending_stiffness=float(a[1]);s.bending_damping=.67;s.vertex_group_mass=pins.name
    s.effector_weights.gravity=.55
    cc=c.collision_settings;cc.use_collision=True;cc.distance_min=.0025;cc.collision_quality=7;cc.use_self_collision=True;cc.self_distance_min=.002
    c.point_cache.frame_end=220
scene.frame_end=220
bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Drape.blend'),compress=True)
for j in range(1,211):
    scene.frame_set(j);dg=bpy.context.evaluated_depsgraph_get()
    p=np.empty((len(obs),len(vs),3),'f')
    for l,ob in enumerate(obs):ob.evaluated_get(dg).data.vertices.foreach_get('co',p[l].ravel())
    if j%15==0:
        d=np.linalg.norm(p-previous,axis=2)
        r=np.linalg.norm(p[:,:,[0,2]]-np.array([10.321,1.341]),axis=2)
        print(j,'ranges',p.min((0,1)),p.max((0,1)),'clearance',np.min(r)-.017,'d99',np.percentile(d,99),flush=True)
        np.save(dest/('both%03d.npy'%j),p.reshape(2,ny+1,nx+1,3))
    previous=p.copy()

