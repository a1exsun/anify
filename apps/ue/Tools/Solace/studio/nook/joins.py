"""Against room components after the exact removal of the S8 window seat and fabric."""
from pathlib import Path
import sys,bpy
from mathutils.bvhtree import BVHTree as B
from collections import Counter
root=Path(__file__).resolve().parents[2]
bpy.ops.wm.open_mainfile(filepath=str(root/'studio/nook/Nook.blend'))
obs=list(bpy.context.scene.objects)
with bpy.data.libraries.load(str(root/'handoff/Home/S8.blend')) as (src,dst):
    dst.objects=['shell.DoorsAndBays','shell.Walls']
def geo(o):
    verts=[o.matrix_world @ v.co for v in o.data.vertices]
    tris=[]
    for f in o.data.loop_triangles:
        if o.data.materials[f.material_index].name=='MI_CurtainSage' and all(verts[i].x>14.73 for i in f.vertices):continue
        tris.append(list(f.vertices))
    return B.FromPolygons(verts,tris,all_triangles=True)
forest={o.name:geo(o) for o in obs}
for ob in dst.objects:
    geom=geo(ob)
    for n,t in forest.items():
        hit=t.overlap(geom)
        if hit:print('Contact',n,ob.name,len(hit))
for n,t in forest.items():
    if n.startswith('Fixing'):
        print('Ring',n,len(t.overlap(forest['Pole'])),sum(len(t.overlap(v)) for k,v in forest.items() if k.startswith('Drape')))
    if n in ('Swallow','Light'):
        o=bpy.data.objects[n];pts=[o.matrix_world @ v.co for v in o.data.vertices]
        z=[p.z-a.z for p in pts if (a:=forest['Seat'].ray_cast((p.x,p.y,.84),(0,0,-1))[0])]
        print(n,'max compression',round(-min(z)*1000,2),'mm; touching vertices',sum(a<=0 for a in z))

