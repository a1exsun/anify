import bpy,sys
from pathlib import Path
from mathutils import Vector
base=Path(__file__).resolve().parents[1]
def read(folder):
    bpy.ops.wm.open_mainfile(filepath=str(base/folder/'Salon'/'Salon.blend'))
    return {o.name:[tuple(v.co) for v in o.data.vertices] for o in bpy.context.scene.objects}
a=read("Models");b=read("revision")
assert set(a)==set(b)
print("changed objects",sum(a[k]!=b[k] for k in a))
assert all(k.startswith('Knot') or a[k]==b[k] for k in a)
assert all(a[k][:8]==b[k][:8] for k in a if k.startswith('Knot'))
for f in [a,b]:
    h=[min(p[2] for p in v) for k,v in f.items() if k.startswith('Knot')]
    print(len(h),min(h)*1000,max(h)*1000)
