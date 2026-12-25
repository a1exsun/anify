"""Surface and support audit. Distances and penetrations in mm. Ground and global intersections checked separately."""
import bpy,sys,numpy as np
from mathutils import Vector as V
from mathutils.bvhtree import BVHTree
from pathlib import Path
out=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(out/'Tide.blend'))
tree={};box={};meshes={}
for o in bpy.context.scene.objects:
    pts=[v.co for v in o.data.vertices]
    faces=[tuple(t.vertices) for t in o.data.loop_triangles]
    mesh=BVHTree.FromPolygons(pts,faces,all_triangles=True)
    tree[o.name]=mesh;box[o.name]=np.array(pts)
    bad=[(i,j) for i,j in mesh.overlap(mesh) if i<j and not set(faces[i])&set(faces[j])]
    if bad:print('self-overlaps',o.name,len(bad),box[o.name][[faces[b[0]] for b in bad]].min(axis=(0,1)),box[o.name][[faces[b[0]] for b in bad]].max(axis=(0,1)))
    meshes[o.name]=faces
def scan(key,support,depth=False,pitch=.003):
    pts=box[key]
    origin=V((0,12.89,0)) if depth else V((0,0,1.6))
    d=V((0,1,0)) if depth else V((0,0,-1))
    def rangeof(i):return np.arange(pts[:,i].min(),pts[:,i].max(),pitch)
    D=[]
    for x in rangeof(0):
        for a in rangeof(2 if depth else 1):
            p=origin+V((x,0,a) if depth else (x,a,0))
            h=tree[key].ray_cast(p+d*2,-d)[0]
            if h is None:continue
            hits=[tree[ob].ray_cast(p,d)[0] for ob in support]
            hits=[v for v in hits if v is not None]
            if hits:D.append(max((h-v).dot(d)*1000 for v in hits))
    print(key,'vs',support,'evaluated',len(D),'contact cm²',round(sum(v>0 for v in D)*pitch**2*10000,2),'P95,max mm',np.percentile(D,[95,100]))
for k in ['','.001']:
    scan('Lagoon'+k,['Duvet','Mattress'])
    scan('Sleep'+k,['Duvet','Mattress'])
    scan('Lagoon'+k,['Sleep'+k],True)
# Side edges drape vertically. Measure signed local clearance instead of casting vertically through both faces.
arr=box['Coverlet'].reshape((2,-1,3))
for side in [0,1]:
    sd=[]
    for p in arr[side]:
        pos,n,tri,dist=tree['Duvet'].find_nearest(p)
        sd.append((V(p)-pos).dot(n)*1000)
    print('Throw',side,'nearest surface signed mm',np.percentile(sd,[0,5,50,95,100]))
# Check only outer throw faces for exposed through-crossings.
hits=tree['Coverlet'].overlap(tree['Duvet'])
outer=[a for a,b in hits if all(i>=len(box['Coverlet'])//2 for i in meshes['Coverlet'][a])]
print('Exposed crossings',len(set(outer)),outer[:8])

