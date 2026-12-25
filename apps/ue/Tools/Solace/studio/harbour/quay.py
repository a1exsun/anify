"""West-facing 180 degree dioramas. Bake two equirectangular half-domes with Cycles.
+Y is image right in Blender and screen left on the UE west window.
Coordinates here are metres relative to (-3.6, 3.0, 1.60) in the suite."""
import bpy,sys,os,random,math,numpy as np
from math import sin,cos,radians,pi,tau,exp,sqrt,atan2
from mathutils import Vector as V
from pathlib import Path
from functools import lru_cache
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version=0
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.render.engine='CYCLES'
scene.render.threads_mode='FIXED'
scene.render.threads=5
scene.cycles.max_bounces=0
scene.cycles.use_denoising=False
scene.cycles.use_adaptive_sampling=False
scene.view_settings.view_transform='Standard'
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.render.image_settings.color_depth='8'
scene.render.film_transparent=True
scene.render.resolution_percentage=100
scene.render.dither_intensity=.55
scene.cycles.pixel_filter_type='BLACKMAN_HARRIS'
scene.cycles.filter_width=1.6
def rgb(c):
    if type(c)==str:return color(c)
    return V(c)
@lru_cache(None)
def color(c):
    return V(tuple(int(c[j:j+2],16)/255. for j in (0,2,4)))
def mix(a,b,f):return rgb(a).lerp(rgb(b),max(0,min(1,f)))
def linear(s):return s/12.92 if s<.04045 else ((s+.055)/1.055)**2.4
def unit(a):return V((-cos(radians(a)),sin(radians(a)),0))
def normal(a):return V((sin(radians(a)),cos(radians(a)),0))
def at(a,r,z):return unit(a)*r+Z*z
def noise(i):return sin(i*.672)*.32+sin(i*1.912)*.11+cos(i*.188)*.48
def clamp(t):return max(0,min(1,t))
X=V((1,0,0));Y=V((0,1,0));Z=V((0,0,1))
sun=V((-.63,.39,.68)).normalized()
random.seed(290)
R=random.uniform
C=random.choice
I=random.randint
def layer(name):
    c=bpy.data.collections.new(name)
    scene.collection.children.link(c)
    return c
far=layer('01 | Outer bay')
near=layer('02 | Neighbourhood')
camdata=bpy.data.cameras.new('Equidistant 180')
cam=bpy.data.objects.new('West projection',camdata)
scene.collection.objects.link(cam)
camdata.type='PANO';camdata.panorama_type='EQUIRECTANGULAR'
camdata.longitude_min=-pi/2;camdata.longitude_max=pi/2
camdata.latitude_min=-pi/2;camdata.latitude_max=pi/2
camdata.clip_end=5000.
cam.rotation_euler=(-X).to_track_quat('-Z','Y').to_euler()
scene.camera=cam
mat=bpy.data.materials.new('Harbour | painted light')
mat.use_nodes=True
nt=mat.node_tree;nt.nodes.clear()
c=nt.nodes.new('ShaderNodeVertexColor');c.layer_name='Atmosphere';c.location=(-310,20)
e=nt.nodes.new('ShaderNodeEmission')
e.inputs[1].default_value=1.
output=nt.nodes.new('ShaderNodeOutputMaterial');output.location=(230,0)
nt.links.new(c.outputs['Color'],e.inputs['Color']);nt.links.new(e.outputs[0],output.inputs[0])
mat.cycles.emission_sampling='NONE'
class Mass:
    def __init__(self,name,col=far,haze=.0):
        self.name=name;self.col=col;self.vs=[];self.faces=[];self.colors=[];self.haze=haze
    def face(self,pts,col,shade=1):
        n=len(self.vs)
        self.faces.append(tuple(range(n,n+len(pts))))
        self.vs.extend(pts)
        cs=col if isinstance(col,list) else [rgb(col)]*len(pts)
        for cc in cs:
            x=rgb(cc)*shade
            if self.haze:x=mix(x,'c1d5dd',self.haze)
            self.colors.append((linear(x.x),linear(x.y),linear(x.z),1.))
    def quad(self,o,a,b,col):
        self.face([o,o+a,o+a+b,o+b],col)
    def box(self,o,dx,dy,dz,col,ang=0,light=1,base=.87):
        a=-unit(ang)*(dx*.5);b=normal(ang)*(dy*.5)
        p=[V(o)-a-b,V(o)+a-b,V(o)+a+b,V(o)-a+b]
        q=[v+Z*dz for v in p]
        for j in range(4):
            u=p[j];v=p[(j+1)%4]
            n=(v-u).cross(Z).normalized()
            f=clamp(n.dot(sun)*1.8)
            tint=mix(mix(col,'5485a3',.21)*.83,rgb(col)*1.063+V((.055,.024,-.012)),f)
            low=mix(tint*base,'6586a4',.07)
            self.face([u,v,v+Z*dz,u+Z*dz],[low,low,tint,tint],light)
        self.face(q,mix(col,'ffe4c5',.27),1.10*light)
        self.face(p[::-1],mix(col,'678298',.29),.64*light)
    def bar(self,p,q,r,col,k=5):
        d=(q-p).normalized()
        a=d.orthogonal().normalized()*r
        b=d.cross(a)
        ring=[a*cos(tau*i/k)+b*sin(tau*i/k) for i in range(k)]
        for j in range(k):
            x=ring[j-1];y=ring[j]
            self.face([p+x,p+y,q+y,q+x],col,.84+.18*(x+y).normalized().dot(sun))
    def mound(self,p,s,c1,c2,n=9,h=5,jitter=.05):
        rows=[]
        for j in range(h+1):
            t=pi*(j/h-.5)
            row=[]
            for i in range(n):
                a=tau*(i+(j%2)*.5)/n
                N=V((cos(t)*cos(a),cos(t)*sin(a),sin(t)))
                q=p+V(tuple(a*b for a,b in zip(N,s)))*R(1-jitter,1+jitter)
                row.append((q,mix(c1,c2,clamp((N.dot(sun)*.56+N.z*.76)*1.5+.5))))
            rows.append(row)
        for j in range(h):
            for i in range(n):
                A=rows[j][i-1];B=rows[j][i];D=rows[j+1][i-1];E=rows[j+1][i]
                if j:self.face([A[0],B[0],E[0]],[A[1],B[1],E[1]])
                if j+1<h:self.face([A[0],E[0],D[0]],[A[1],E[1],D[1]])
    def finish(self):
        m=bpy.data.meshes.new(self.name)
        m.from_pydata(self.vs,[],self.faces)
        m.materials.append(mat)
        att=m.color_attributes.new(name="Atmosphere",type='BYTE_COLOR',domain='POINT')
        att.data.foreach_set('color',np.asarray(self.colors,dtype=np.float32).reshape(-1))
        o=bpy.data.objects.new(self.name,m)
        self.col.objects.link(o)
        self.vs.clear();self.faces.clear();self.colors.clear()
        return o
def render(layer,name,size,quality):
    far.hide_render=layer!=far;near.hide_render=layer!=near
    scene.cycles.samples=quality
    scene.render.resolution_x=scene.render.resolution_y=size
    scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
def finish(tag='Harbour',size=1024,quality=5):
    bpy.context.view_layer.update()
    print('Source geometry',len(scene.objects),'objects',sum(len(o.data.loop_triangles) for o in scene.objects if o.type=='MESH'),'triangles',flush=True)
    far.hide_render=near.hide_render=False
    scene.cycles.samples=quality;scene.render.resolution_x=scene.render.resolution_y=size
    scene.render.filepath='//'+tag
    bpy.ops.wm.save_as_mainfile(filepath=str(out/(tag+'.blend')),compress=True)
    render(far,tag+'Far',size,quality);render(near,tag+'Near',size,quality)

