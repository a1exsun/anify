"""Hang four garments from a curved pinned neckline.
Blender dynamic patterns used as design references and source meshes only."""
from pathlib import Path
import sys, time,numpy as np
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
args=sys.argv[sys.argv.index('--')+1:]
dest=out/args[0];dest.mkdir(exist_ok=True)
group('Hanging pattern')
mat=material('Sizing',(.83,.86,.85))
scene.render.threads_mode='FIXED';scene.render.threads=3;scene.render.fps=60
cols=48; rows=48
pieces=[]
for i,(length,stiff,width) in enumerate([(.777,.12,.20),(1.132,.34,.206),(.926,.12,.189),(.672,.61,.21)]):
    vv=[];fs=[];st=[]
    a=1.13*i if i!=2 or len(args)<5 else float(args[4])
    for j in range(rows+1):
        h=j/rows
        fall=1-exp(-17*h)
        hem=h**2
        for k in range(cols):
            t=k*tau/cols
            folds=(.004+.006*fall)*sin(6*t+a+.56*sin(4*h))+.0023*sin(11*t+.45*cos(9*h)+a)
            x=.0375*cos(t)*(1+.43*(i in (1,3))+.131*sin(5*h))+.006*h*sin(5*t+2*a)+folds*abs(cos(t))
            y=sin(t)*(width+.006*sin(3*h)-.026*fall+hem*[.015,.042,float(args[3]),.006][i])
            z=1.892-.073*abs(sin(t))**1.55-(length-.073*abs(sin(t))**1.55)*h
            z+=h*(.012*sin(4*t+5*h+a)-.008*sin(7*t))
            vv.append((i+x,y,z));st.append((k/cols,1-h))
            if j:
                n=j*cols+k;d=j*cols+(k+1)%cols
                fs.append((n,d,d-cols,n-cols))
    shell=mesh('Garment',vv,fs,st,mat)
    pin=shell.vertex_groups.new(name='Shoulder')
    pin.add(list(range(cols)),1,'REPLACE')
    c=shell.modifiers.new('Settle','CLOTH')
    s=c.settings;s.mass=.208;s.quality=12;s.air_damping=7.5;s.vertex_group_mass=pin.name
    s.tension_stiffness=97;s.compression_stiffness=62;s.shear_stiffness=38
    s.bending_stiffness=stiff*float(args[1]);s.bending_damping=.74
    s.effector_weights.gravity=.32
    cc=c.collision_settings;cc.use_self_collision=True;cc.self_distance_min=float(args[2]);cc.self_friction=2;cc.collision_quality=5
    c.point_cache.frame_end=180
    pieces.append(shell)
scene.frame_end=180
bpy.ops.wm.save_as_mainfile(filepath=str(dest/'Toile.blend'),compress=True)
start=time.time()
for frame in range(1,181):
    scene.frame_set(frame);dg=bpy.context.evaluated_depsgraph_get()
    p=np.empty((len(pieces),rows+1,cols,3),'f')
    for i,obj in enumerate(pieces):
        obj.evaluated_get(dg).data.vertices.foreach_get('co',p[i].ravel())
        p[i,:,:,0]-=i
    if frame%15==0 or frame==1:
        print('Frame',frame,'t',round(time.time()-start,2),'bounds',np.round(p.min((0,1,2)),4),np.round(p.max((0,1,2)),4),'d99',np.round(np.percentile(np.linalg.norm(p-last,axis=3),99),5) if frame>1 else 0,flush=True)
        np.save(dest/('garment%03d.npy'%frame),p)
    last=p

