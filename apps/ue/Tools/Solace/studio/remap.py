"""Retain positions, normals, seams and topology while allocating UVs to previously low-density loops."""
import bpy,sys,math
from pathlib import Path
from mathutils import Vector as V
import hashlib
root=Path(__file__).resolve().parents[1]
def checksum():
    h=hashlib.sha256()
    for obj in sorted(bpy.context.scene.objects,key=lambda p:p.name):
        h.update(obj.name.encode())
        h.update(str([tuple(v.co) for v in obj.data.vertices]).encode())
        h.update(str([tuple(f.vertices) for f in obj.data.loop_triangles]).encode())
    return h.hexdigest()
def area(tri,uv):
    a,b,c=[uv[j].uv for j in tri.loops]
    return abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x))*524288
for name in ['Sofa','Conservatory']:
    bpy.ops.wm.open_mainfile(filepath=str(root/'Models'/name/(name+'.blend')))
    bpy.context.preferences.filepaths.save_version=0
    old=checksum()
    for ob in bpy.context.scene.objects:
        if not ob.data.materials[0].name.startswith('MI_S9'):continue
        me=ob.data;uv=me.uv_layers.active.data
        flats=[t.index for t in me.loop_triangles if area(t,uv)<.00005]
        for f in me.polygons:
            if 'Glazed vessel' in ob.name and len(f.vertices)==4:
                if max(uv[k].uv.y for k in f.loop_indices)-min(uv[k].uv.y for k in f.loop_indices)<1.e-6:
                    for k in list(f.loop_indices)[-2:]:uv[k].uv.y-=10./1024
            if ob.name=='Tidepool throw' and f.index>=2048:
                s=(f.index-2048)%16
                for i,k in enumerate(f.loop_indices):
                    uv[k].uv=((848.+(s+(i in (1,2)))*10.)/1024,(444.+32.*(i>1))/1024)
            if ob.name.startswith(('Wing ','Plinth','Spine')) and 'cord' not in ob.name and len(f.vertices)==4:
                # Independent folded repeats across the perimeter. Maximise density on long spans only.
                i,j,a,b=f.loop_indices
                d=(me.vertices[me.loops[i].vertex_index].co-me.vertices[me.loops[j].vertex_index].co).length
                if ob.name in ['Wing 0','Wing 1']:
                    # Lay out the strip in metres, with a repeat only at the seam behind the arm.
                    N=44
                    q=f.index%N
                    index=f.index//N
                    lengths=[(me.vertices[4*N+(k+1)%N].co-me.vertices[4*N+k].co).length for k in range(N)]
                    v_lengths=[(me.vertices[(k+1)*N+9].co-me.vertices[k*N+9].co).length for k in range(9)]
                    p0=sum(lengths[:q])
                    p1=p0+lengths[q]
                    tile=math.floor(3*(p0+p1)*.5/sum(lengths))
                    def tex(p,z):
                        u=3*p/sum(lengths)-tile
                        if tile%2==1:u=1-u
                        return ((256+(u-.5)*371)/1024,(280+208*sum(v_lengths[:z])/sum(v_lengths))/1024)
                    for k,pos,z in [(i,p0,index),(j,p1,index),(a,p1,index+1),(b,p0,index+1)]:
                        uv[k].uv=tex(pos,z)
                    continue
                desired=min(.448,d*(.86 if ob.name=='Plinth' else 1.38))
                current=abs(uv[i].uv.x-uv[j].uv.x)
                if current<desired:
                    for k,u in [(i,-1),(j,1),(a,1),(b,-1)]:
                        if ob.name=='Spine':uv[k].uv.x=(928.+u*min(76,desired*512))/1024
                        else:uv[k].uv.x=.25+u*desired*.5
            if not flats or len(f.vertices)<8: continue
            flatpolys={me.loop_triangles[j].polygon_index for j in flats}
            if f.index in flatpolys:
                # Soft convex blend on the cap to unfold collinear contour runs.
                avg=sum((uv[k].uv.copy() for k in f.loop_indices),V((0,0)))/len(f.vertices)
                for k in f.loop_indices:
                    dp=uv[k].uv-avg
                    uv[k].uv=avg+dp*(.954+.046*.135/max(.0001,dp.length))
        left=[t.index for t in me.loop_triangles if area(t,uv)<.00005]
        if flats or left:print(ob.name,len(flats),'->',len(left))
    assert old==checksum()
    path=root/'revision'/name/(name+'.blend')
    bpy.ops.wm.save_as_mainfile(filepath=str(path),compress=True)
    bpy.ops.wm.open_mainfile(filepath=str(path))
    assert old==checksum()
    print(name,'geometry unchanged',old)

