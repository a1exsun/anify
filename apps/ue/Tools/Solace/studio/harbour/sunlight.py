"""Late morning direct light and bounce tint for front layer."""
from quay import *
def sunlit():
    sunMat=mat.copy()
    sunMat.name='En plein air'
    nt=sunMat.node_tree
    node=nt.nodes
    def add(kind,x,y):
        ob=node.new(kind);ob.location=(x,y)
        return ob
    def wire(fr,to):nt.links.new(fr,to)
    src=node['Color Attribute']
    src.location=(-970,100)
    to=node['Material Output'];to.location=(500,100)
    glow=node['Emission']
    glow.location=(20,-110)
    glow.inputs[1].default_value=.65
    ambient=add('ShaderNodeAmbientOcclusion',-960,-180)
    ambient.samples=3;ambient.inputs['Distance'].default_value=1.28
    grime=add('ShaderNodeMixRGB',-565,-110)
    grime.blend_type='MULTIPLY';grime.inputs[0].default_value=.52
    wire(src.outputs[0],grime.inputs[1]);wire(ambient.outputs['Color'],grime.inputs[2])
    cool=add('ShaderNodeMixRGB',-310,-110)
    cool.blend_type='MULTIPLY';cool.inputs[0].default_value=1.
    cool.inputs[2].default_value=(.85,.96,1.16,1)
    wire(grime.outputs[0],cool.inputs[1]);wire(cool.outputs[0],glow.inputs[0])
    direct=add("ShaderNodeBsdfDiffuse",0,160)
    wire(src.outputs[0],direct.inputs['Color'])
    final=add('ShaderNodeAddShader',254,60)
    wire(glow.outputs[0],final.inputs[1]);wire(direct.outputs[0],final.inputs[0])
    wire(final.outputs[0],to.inputs[0])
    for ob in near.objects:
        ob.data.materials[0]=sunMat
    light=bpy.data.lights.new('Daylight',type='SUN')
    light.energy=2.45;light.color=(1.,.918,.775);light.angle=radians(2.2)
    dl=bpy.data.objects.new("Daylight",light)
    near.objects.link(dl)
    dl.location=sun*50
    dl.rotation_euler=(-sun).to_track_quat('-Z','Y').to_euler()
sunlit()

