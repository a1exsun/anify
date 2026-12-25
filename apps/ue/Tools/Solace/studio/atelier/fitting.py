"""Verify garment-to-garment, floor and support clearances after decimation."""
import bpy,sys,itertools
from pathlib import Path
from mathutils.bvhtree import BVHTree
from collections import Counter
out=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(out/'Atelier.blend'))
def tree(o):
    return BVHTree.FromPolygons([v.co for v in o.data.vertices],[tuple(p.vertices) for p in o.data.loop_triangles],all_triangles=True)
parts=['Jacket','Shoulder','Sleeve','Placket','Button','Neck','Collar point','Binding','Overlock','Seam','Hem','Hook']
def kind(o):return o.name.split('.')[0]
def key(o):
    t=o.name.split('.')
    return (int(t[1]) if len(t)>1 else 0)//{'Button':4,'Sleeve':2,'Seam':2,'Binding':2}.get(t[0],1)
objs=[o for o in bpy.context.scene.objects if kind(o) in parts+['Rod','Divider','AtelierShelf']]
trees={o:tree(o) for o in objs}
hits=Counter()
for a,b in itertools.combinations([o for o in objs if kind(o) in parts and kind(o)!='Collar point'],2):
    if key(a)!=key(b) and trees[a].overlap(trees[b]):hits[a.name,b.name]+=1
print('Intersecting garments',len(hits),hits.most_common(6))
for a in objs:
    if kind(a) not in parts:continue
    rod=False
    for b in objs:
        if kind(b) in parts or not trees[a].overlap(trees[b]):continue
        if kind(a)=='Hook' and kind(b)=='Rod':rod=True
        else:print('Clips',a.name,b.name)
    if kind(a)=='Hook':print(a.name,'touches rail',rod)
    if kind(a)=='Jacket':
        ts=[set(t.vertices) for t in a.data.loop_triangles]
        count=sum(1 for i,j in trees[a].overlap(trees[a]) if i<j and not ts[i]&ts[j])
        print(a.name,'self intersections',count,'min z',round(min(v.co.z for v in a.data.vertices),4))

