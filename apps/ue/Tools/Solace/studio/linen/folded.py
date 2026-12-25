"""Laundry on the airer. Stored Blender cloth result, wicker basket, bath towels and sundries."""
from pathlib import Path
import sys, numpy as np
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group("Linen")
tex=out/'T_SolaceS9Suds.png'
cot=material('MI_S9BathCotton',rough=.86,texture=tex,dual=True)
gloss=material('MI_S9Suds',rough=.40,texture=tex)
brass=material('MI_Brass',(.75,.53,.23),.31,1)
wicker=sprite(0,352,992,160)
flax=sprite(0,784,608,208)
labels=[sprite(i*320,0,288,320) for i in range(3)]
terry=[sprite(i*320,544,288,208) for i in range(3)]
sage,pine,red,cream=[sprite(640+i%2*192,784+120*(i//2),160,88) for i in range(4)]
floor=1.9845
base=V((10.078,-2.292,floor))
panel('Hamper base',base+.018*Z,.502,.262,.036,cot,.049,.007,sage,n=3)
# Graduated weave length. The long and short faces share one uninterrupted UV strip.
prof=[(.242,.128,.019),(.267,.144,.084),(.281,.161,.227),(.284,.161,.246)]
rows=[[base+V((x,y,z)) for x,y in rounded(a,b,.045,4)] for a,b,z in prof]
ob=rings('Basket',rows,cot,wicker)
for f in list(ob.data.polygons)[:-2]:
    for i in f.loop_indices:
        t=ob.data.loops[i].vertex_index
        row=t//len(rows[0]);j=t%len(rows[0])
        s=unwrap(rows[row]+rows[row][:1])
        if j==0 and f.index%len(rows[0])==len(rows[0])-1:j=len(rows[0])
        ob.data.uv_layers.active.data[i].uv=wicker(s[j],(prof[row][-1]-.019)/.227)
panel('Bound rim',base+.242*Z,.573,.327,.027,cot,.046,.006,cream,n=5)
panel('Hemmed liner',base+.246*Z,.553,.305,.024,cot,.037,.009,terry[0],n=4)
for side in (-1,1):
    tube('Leather handle',[base+V((side*.279,y,z)) for y,z in [(-.071,.205),(-.056,.183),(.056,.183),(.071,.205)]],.009,cot,8,red)
xyz=np.load(out/'C/t120.npy')[::2,::2,:]
vs=[];fs=[];st=[]
for j,row in enumerate(xyz):
    for i,p in enumerate(row):
        u=i/(len(row)-1);v=j/(len(xyz)-1)
        vs.append(p);st.append(flax(1-u,1-v))
        if j*i:
            k=j*len(row)+i
            fs.append((k-len(row)-1,k-len(row),k,k-1))
mesh('Sundry • drape',vs,fs,st,cot)
for path in (xyz[:,-1],xyz[:,0],xyz[-1]):
    tube('Turned hem',[V(p) for p in path],.003,cot,5,pine)
# Four separately folded towels; actual rounded fold and double-layer ends.
for j,(x,y,z,a) in enumerate([(9.98,-2.148,.95,-.038),(9.976,-2.155,1.031,.017),(9.966,-2.153,1.112,.071),(9.952,-2.155,1.193,.017)]):
    uv=terry[[0,1,2,1][j]]
    q=Q(Z,a)
    def f(p):return V((x,y,z))+q@V(p)
    for i in range(2):
        panel('Towelling',f((.002*i,.007*i,.021+.04*i)),.544-i*.01,.382-i*.015,.042,cot,.037,.014,uv,q,uv,n=4)
    end=(-1 if j==2 else 1)
    tube('Fold',[f((end*.257,a,.04)) for a in [-.164,-.148,.151,.168]],[.019,.037,.037,.019],cot,14,uv)
    # A second band of embroidery on the most visible edge.
    for dx in (-.187,.187):
        panel('Woven corner',f((dx,.186,.061)),.018,.014,.032,cot,.006,.003,pine if j%2 else cream,q,n=1)

# Cylindrical laundry powder tin with two cork lids, and a dosing cup
for j,(x,y,z,w,h) in enumerate([(10.775,-2.294,floor,.214,.359),(11.094,-2.31,floor,.192,.298),(11.106,-2.353,.95,.104,.148)]):
    p=V((x,y,z));bcol=[cream,pine,sage][j]
    panel('Flacon',p+.41*h*Z,w,w*.77,h*.82,gloss,.3*w,.055*h,bcol,n=5)
    # Project the paper strip onto the same five-segment corner as the bottle.
    from mathutils.bvhtree import BVHTree
    bottle=bpy.context.scene.collection.children['S9_Linen'].objects[-1]
    tree=BVHTree.FromPolygons([v.co for v in bottle.data.vertices],[q.vertices[:] for q in bottle.data.loop_triangles],all_triangles=True)
    pts=[];faces=[];st=[]
    for dx in [-.3135,-.2-.3*sin(pi/10),-.2,0,.2,.2+.3*sin(pi/10),.3135]:
        for l in [0,1]:
            c=tree.ray_cast(p+X*(dx*w)+Y*w+Z*(h*(.115+.51*l)),-Y)[0]
            assert c
            pts.append(c+.0004*Y);st.append(labels[j](.5+dx/.627,l))
        n=len(pts)
        if n>2:faces.append((n-4,n-3,n-1,n-2))
    mesh('Transfer',pts,faces,st,gloss)
    lathe('Neck',p,[(w*.372,.779*h),(w*.325,.859*h),(w*.231,.88*h),(w*.211,.96*h)],gloss,24,bcol)
    lathe('Ring',p,[(w*.236,.909*h),(w*.236,.934*h)],brass,20)
    if j==2:
        lathe('Pump',p,[(w*.22,.93*h),(w*.231,.976*h),(w*.06,.99*h),(w*.06,h*1.16)],brass,16)
        tube('Head',[p+Z*h*1.155,p+.043*X+Z*h*1.153,p+.051*X+Z*h*1.135],.006,brass,8)
    else:
        lathe('Cap',p,[(w*.244,.934*h),(w*.25,.94*h),(w*.25,1.01*h),(w*.21,1.02*h)],gloss,24,[sage,red][j])
        tube('Eyelet',[p+w*t*X+Z*h*s for t,s in [(0,.904),(.425,.894),(.585,.82),(.585,.637),(.389,.59)]],.069*w,gloss,9,bcol)
p=V((11.413,-2.281,floor))
lathe('Tin',p,[(.106,0),(.119,.013),(.119,.19),(.111,.201)],gloss,26,cream)
lathe('Biscuit top',p,[(.122,.192),(.124,.199),(.122,.215),(.107,.225)],gloss,26,red)
lathe('Knob',p,[(.01,.225),(.015,.24),(.027,.247),(.023,.263)],brass,14)
p=V((10.709,-2.203,.95))
lathe('Measure',p,[(.053,0),(.064,.09),(.064,.097),(.058,.098),(.049,.009)],gloss,22,cream)
tube('Handle',[p+X*x+Z*z for x,z in [(.059,.079),(.12,.087),(.12,.079),(.068,.062)]],.007,gloss,7,red)
save(out,'Linen')
if '--preview' in sys.argv:
    studio((10.5,-2,1.4))
    light((10,-1,2.57),(10,-2,1.53),69,1.23)
    photo(out/'basket.png',(9.667,-1.254,2.45),(10.075,-2.292,2.11),49,(730,514),12)
    photo(out/'detergent.png',(11.208,-1.29,2.264),(11.082,-2.31,2.14),37,(740,480),12)
    photo(out/'stack.png',(10.45,-1.095,1.35),(9.98,-2.16,1.084),48,(745,511),12)

