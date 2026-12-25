"""Set each leaf angle on its petiole, avoiding collisions with neighbouring laminae or citrus."""
from mathutils.bvhtree import BVHTree
from mathutils import Vector as V,Quaternion as Q
from math import radians
def guide(collection):
    def tree(o,vs):
        return BVHTree.FromPolygons(vs,[tuple(t.vertices) for t in o.data.loop_triangles],all_triangles=True,epsilon=.00022)
    fixed=[];leaves=[]
    for o in collection:
        if o.name.startswith('Citrus • leaf'):leaves.append(o)
        elif o.name.startswith(('Citrus • fruit','Citrus • calyx','Citrus • bough','Citrus • trunk','Still life • vase')):
            fixed.append(tree(o,[v.co for v in o.data.vertices]))
    changed=0
    leaves.sort(key=lambda o:sum(f.area for f in o.data.polygons),reverse=True)
    for ob in leaves:
        old=[v.co.copy() for v in ob.data.vertices]
        p=old[1];d=old[-2]-old[1]
        normal=d.cross(V((0.,0.,1.))).normalized()
        success=False
        for deg in [0,5,-5,12,-12,22,-22,33,-33,48,-48,65,-65,83,-83,103,-103,145,-145,177]:
            for el in [0,6,-6,13,-13,21,-21,32,-32]:
                rot=Q((0,0,1),radians(deg))@Q(normal,radians(el))
                pts=[p+rot@(v-p) for v in old]
                if min(v.x for v in pts)<-3.53 or max(v.y for v in pts)>8.37:continue
                b=tree(ob,pts)
                if any(b.overlap(c) for c in fixed):continue
                for vert,r in zip(ob.data.vertices,pts):vert.co=r
                ob.data.update();fixed.append(b)
                if deg or el:changed+=1
                success=True;break
            if success:break
        if not success:print("Unresolved leaf",ob.name)
    print("Guided",changed,"of",len(leaves))

