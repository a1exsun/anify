"""Solace S9 | metre-scale mesh primitives. Authored in Blender 5.3."""
import bpy, math, json, random, os
from mathutils import Vector as V, Quaternion as Q
from math import sin,cos,pi,tau,sqrt,exp,radians
from pathlib import Path
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
bpy.context.preferences.filepaths.save_version=0
specs={}
root=Path(__file__).resolve().parents[1]
pigments=json.loads((root/'studio/pigments.json').read_text())
def linear(x):
    return x/12.92 if x<.04045 else ((x+.055)/1.055)**2.4
def material(name,rgb=(1,1,1),rough=.6,metal=0,texture=None,dual=False,glow=None):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    b=m.node_tree.nodes.get("Principled BSDF")
    b.inputs['Roughness'].default_value=rough
    b.inputs['Metallic'].default_value=metal
    b.inputs['Base Color'].default_value=(*map(linear,rgb),1.)
    m.diffuse_color=b.inputs['Base Color'].default_value
    s=dict(tint=rgb,rough=rough)
    if metal:s["metal"]=metal
    if dual:s["two_sided"]=True
    if texture:
        t=m.node_tree.nodes.new("ShaderNodeTexImage")
        t.location=(-490,315)
        # The canonical picture. Studio folders and Models/<Asset> have the same depth, so the relative path holds in both.
        picture=root/pigments.get(texture.resolve().relative_to(root).as_posix(),texture)
        t.image=bpy.data.images.load(str(picture),check_existing=True)
        m.node_tree.links.new(t.outputs[0],b.inputs['Base Color'])
        s['tex']=texture.stem.removeprefix('T_Solace')
    if glow:
        s['glow']=glow
        b.inputs['Emission Color'].default_value=(*map(linear,glow[:3]),1)
        b.inputs['Emission Strength'].default_value=glow[3]
    if name.startswith('MI_S9'):specs[name]=s
    return m
def group(name):
    global active
    active=bpy.data.collections.new('S9_'+name)
    scene.collection.children.link(active)
    return active
def mesh(name,vertices,faces,uv,mat,smooth=True,faceuv=False):
    me=bpy.data.meshes.new(name)
    me.from_pydata(vertices,[],faces)
    me.update()
    me.materials.append(mat)
    if me.validate():raise RuntimeError('invalid mesh '+name)
    layer=me.uv_layers.new(name='UVMap')
    for f in me.polygons:
        f.use_smooth=smooth
        for i,k in enumerate(f.loop_indices):
            layer.data[k].uv=uv[f.index][i] if faceuv else uv[me.loops[k].vertex_index]
    ob=bpy.data.objects.new(name,me)
    active.objects.link(ob)
    return ob
def rings(name,rows,mat,uv=lambda u,v:(u,v),vcoord=None,cap=True):
    n=len(rows[0]);vtx=[p for r in rows for p in r]
    faces=[];coords=[]
    for i in range(len(rows)-1):
        for j in range(n):
            a=i*n+j;b=i*n+(j+1)%n
            faces.append((a,b,b+n,a+n))
            coords.append([uv(x/n,vcoord[y] if vcoord is not None else y/(len(rows)-1)) for x,y in ((j,i),(j+1,i),(j+1,i+1),(j,i+1))])
    if cap:
        for k in [0,len(rows)-1]:
            idx=list(range(n)) if k else list(reversed(range(n)))
            faces.append(tuple(k*n+j for j in idx))
            coords.append([uv(.5+.47*cos(tau*j/n),.5+.47*sin(tau*j/n)) for j in idx])
    ob=mesh(name,vtx,faces,coords,mat,True,True)
    if cap:
        for p in list(ob.data.polygons)[-2:]:p.use_smooth=False
    return ob
def lathe(name,base,profile,mat,n=32,uv=lambda u,v:(u,v),relief=None,vcoord=None,cap=True):
    rows=[]
    for i,(r,z) in enumerate(profile):
        row=[]
        for j in range(n):
            t=tau*j/n
            radius=r+(relief(i,t) if relief else 0)
            row.append(V(base)+V((radius*cos(t),radius*sin(t),z)))
        rows.append(row)
    return rings(name,rows,mat,uv,vcoord,cap)
def tube(name,path,radii,mat,n=6,uv=lambda u,v:(u,v),cap=True):
    rows=[]
    for i,p in enumerate(path):
        axis=(V(path[min(len(path)-1,i+1)])-V(path[max(0,i-1)])).normalized()
        if i==0: s=axis.orthogonal().normalized()
        else:s=(s-axis*s.dot(axis)).normalized()
        t=axis.cross(s)
        r=radii[i] if isinstance(radii,(tuple,list)) else radii
        rows.append([V(p)+r*(s*cos(tau*k/n)+t*sin(tau*k/n)) for k in range(n)])
    return rings(name,rows,mat,uv,cap=cap)
def save(out,name):
    bpy.context.view_layer.update()
    for c in scene.collection.children:
        pts=[o.matrix_world @ v.co for o in c.objects for v in o.data.vertices]
        print(c.name,len(c.objects),'objects',sum(len(o.data.loop_triangles) for o in c.objects),'tris',[[round(f(p[i] for p in pts),4) for i in range(3)] for f in (min,max)])
    for o in scene.objects:
        assert len(o.data.uv_layers)==1
        assert all(f.area>1e-11 for f in o.data.polygons),o.name
    (out/'materials.json').write_text(json.dumps(specs,indent=2)+'\n')
    bpy.ops.wm.save_as_mainfile(filepath=str((out/(name+'.blend')).resolve()),compress=True)
def aim(o,point):
    o.rotation_euler=(V(point)-o.location).to_track_quat('-Z','Y').to_euler()
def photo(file,eye,at,lens=54,res=(920,930),samples=10,ortho=None,bounces=4):
    bpy.ops.object.camera_add(location=eye)
    cam=bpy.context.object;cam.data.lens=lens;aim(cam,at)
    if ortho:cam.data.type='ORTHO';cam.data.ortho_scale=ortho
    scene.camera=cam
    scene.render.engine="CYCLES"
    scene.render.threads_mode="FIXED";scene.render.threads=5
    scene.cycles.samples=samples;scene.cycles.use_denoising=True
    scene.cycles.max_bounces=bounces
    scene.render.resolution_x,scene.render.resolution_y=res
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG'
    scene.render.filepath=str(file.resolve())
    bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam,do_unlink=True)
def light(eye,at,watts,size,color=(1,.9,.75)):
    bpy.ops.object.light_add(type='AREA',location=eye)
    ob=bpy.context.object;ob.data.energy=watts;ob.data.shape='DISK';ob.data.size=size;ob.data.color=color;aim(ob,at)
def studio(at,scale=1):
    a=V(at)
    bpy.ops.mesh.primitive_plane_add(size=140,location=(a.x,a.y,0))
    bpy.context.object.data.materials.append(material("Screen",(.79,.77,.71)))
    scene.world=bpy.data.worlds.new('Fill')
    scene.world.color=(.33,.38,.4)
    light(a+scale*V((-2.6,1.5,2.2)),at,290*scale**2,2.6*scale,(1,.97,.88))
    light(a+scale*V((2.6,-1.2,1.9)),at,180*scale**2,1.7*scale,(1,.92,.79))
    light(a+scale*V((.7,2,.4)),at,55*scale**2,2.7*scale,(.81,.85,1))

