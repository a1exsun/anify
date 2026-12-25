import bpy,sys
from pathlib import Path
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
import numpy as np
base=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(base/'Recital.blend'))
def tree(key):
    o=bpy.data.objects[key]
    return BVHTree.FromPolygons([v.co for v in o.data.vertices],[p.vertices[:] for p in o.data.loop_triangles],all_triangles=True)
for k in ['Scatter','Scatter.001']:
    o=bpy.data.objects[k]
    pts=np.asarray([v.co for v in o.data.vertices])
    for mode,key in enumerate(['RecitalSeat','Channelled back']):
        t=tree(key);u=tree(k);axes=(0,1) if not mode else (1,2)
        d=V((0,0,-1)) if not mode else V((-1,0,0))
        def extent(i):return np.arange(pts[:,i].min(),pts[:,i].max(),.003)
        deltas=[]
        for x in extent(axes[0]):
            for y in extent(axes[1]):
                p=V((x,y,0)) if not mode else V((0,x,y))
                a=t.ray_cast(p-d*10,d)[0];b=u.ray_cast(p,d*-1)[0]
                if a is not None and b is not None:deltas.append((b-a).dot(d)*1000)
        print(k,key, 'rays with contact, area cm2, maximum compression mm',sum(v>0 for v in deltas),round(sum(v>0 for v in deltas)*.09,1),round(max(deltas),2))

