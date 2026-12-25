"""A bake stage for two doors. Refracting moulded glass in front of domestic crockery.
Only the resulting opaque albedo tiles go into the PWA.
"""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from joinery import *
group('GlassStage')
oak=material('Elm',(.56,.32,.19),.59)
jade=material('Hakuji',(.91,.903,.78),.21)
tin=material('Oribe',(.28,.51,.5),.23)
leaf=material('Tea',(.18,.32,.34),.32)
amber=material('Amber',(.84,.49,.25),.42)
paper=material('Labels',(.95,.84,.61),.85)
brass=material('Brass',(.75,.45,.14),.38,.85)
for side in (-1,1):panel('Gable',(.465*side,-.18,0),.016,.36,1.06,oak)
panel('Back',(0,-.358,0),.93,.01,1.06,oak)
for h in [-.51,-.195,.14,.51]:
    panel('Rack',(0,-.178,h),.916,.306,.018,oak)
    panel('Rail',(0,-.025,h),.92,.014,.01,brass)
def kettle(x,y,z,scale,m):
    p=V((x,y,z))
    def S(x,y,z):return p+V((x,y,z))*scale
    lathe('Tea urn',p,[(a*scale,b*scale) for a,b in [(.06,0),(.074,.012),(.084,.074),(.079,.12),(.069,.15),(.049,.172),(.052,.18)]],m,36)
    lathe('Finial',p,[(a*scale,b*scale) for a,b in [(.056,.18),(.058,.19),(.042,.2),(.017,.205),(.013,.208),(.016,.223),(.013,.232)]],m)
    tube('Spout',[S(-.065,0,.083),S(-.115,0,.104),S(-.135,0,.153),S(-.156,0,.164)],[.032*scale,.023*scale,.015*scale,.017*scale],m,16)
    tube('Ear',[S(.072+.05*sin(pi*i/14),0,.098+.062*cos(pi*i/14)) for i in range(15)],.009*scale,m,10)
def stack(x,y,z,m,n,plate=False):
    for i in range(n):
        r=.093 if not plate else .115
        h=(.076 if not plate else .027)
        lathe('Dish',(x,y,z+i*(.027 if not plate else .013)),[(r*a,h*b) for a,b in [(.4,0),(.43,.08),(.45,.16),(.7,.34),(.9,.64),(1,1),(.955,1),(.71,.45),(.4,.24)]],m,40)
def jar(x,y,z,r,h,m):
    lathe('Preserves',(x,y,z),[(r*.9,0),(r,.009),(r,h-.035),(r*.8,h-.023),(r*.8,h)],m,28)
    lathe('Cork',(x,y,z),[(r*.88,h-.021),(r*.89,h),(r*.86,h+.003)],oak,28)
    panel('Label',(x,y+r,z+.46*h),1.17*r,.002,h*.26,paper)
    panel('Logo',(x,y+r+.001,z+.49*h),.76*r,.002,h*.05,oak)
kettle(-.286,-.163,-.501,1.05,jade)
stack(-.08,-.136,-.501,tin,3)
stack(.135,-.163,-.501,jade,7,True)
stack(.335,-.165,-.501,leaf,4)
jar(-.36,-.167,-.186,.068,.17,tin)
jar(-.205,-.155,-.186,.072,.235,jade)
jar(-.063,-.176,-.186,.059,.193,amber)
kettle(.166,-.153,-.186,.93,leaf)
jar(.353,-.126,-.186,.067,.142,jade)
stack(-.327,-.16,.149,leaf,5,True)
stack(-.116,-.159,.149,jade,4)
stack(.132,-.184,.149,tin,2)
jar(.33,-.152,.149,.073,.235,amber)
glass=material('Pulled glass',(.935,.986,.984),.165)
b=glass.node_tree.nodes.get('Principled BSDF')
b.inputs['Transmission Weight'].default_value=1
b.inputs['IOR'].default_value=1.475
rows=[]
for i in range(48*14+1):
    x=i/(48*14)-.5
    rows.extend([(x,-.007,-.54),(x,-.007,.54),(x,-.002+.00087*cos(tau*i/14),.54),(x,-.002+.00087*cos(tau*i/14),-.54)])
o=mesh('Fluting',rows,[((k+1)*4+j,(k+1)*4+(j+1)%4,k*4+(j+1)%4,k*4+j) for k in range(len(rows)//4-1) for j in range(4)],[(0,0)]*len(rows),glass,False)
# The front faces must point towards the positive Y axis. Smooth only the glass.
for poly in o.data.polygons:
    if poly.index%4==2:poly.use_smooth=True
for e in o.data.edges:
    if abs(e.vertices[1]-e.vertices[0])==4:e.use_edge_sharp=True
scene.world=bpy.data.worlds.new('Dawn')
scene.world.color=(.26,.35,.41)
for z in [-.24,.09,.45]:
    light((0,-.046,z),(0,-.24,z-.1),1.1,.65,(1,.89,.71))
light((1.2,1.9,0),(0,0,0),46,1.54,(.96,.99,1))
light((-1,.45,1.2),(0,0,0),60,.6,(1,.87,.67))
# Sample unobstructed single cabinet in front elevation
scene.cycles.transparent_max_bounces=8
scene.cycles.transmission_bounces=6
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.view_settings.exposure=.5
bpy.ops.wm.save_as_mainfile(filepath=str(out/'ReedStage.blend'),compress=True)
photo(out/'frost.png',(0,1.46,0),(0,0,0),res=(832,904),samples=24,ortho=1.02)

