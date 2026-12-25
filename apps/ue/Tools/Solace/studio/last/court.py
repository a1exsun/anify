"""Cordovan • the last curves from welt through toe spring into a lined shoe opening."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from cordovan import *
from mathutils.bvhtree import BVHTree
face=Q(Z,pi*.5)
group('Last')
def shoe(centre,hand,angle,kind,shade,trim,scale=1):
    q=Q(Z,angle)
    def P(x,y,z):return V(centre)+q@V((x*scale,y*scale,z*scale))
    def pieces(name,rows,uv,mat=hide):
        return rings(name,rows,mat,uv)
    num=18
    phases=[j*tau/num for j in range(num)]
    boot=kind=='boot'
    runner=kind=='sport'
    # Asymmetric medial waist, turned-up toe, heel breast under the arch
    def sole(t,w,z):
        a=cos(t);b=sin(t)
        x=(-.009+.143*a)*w
        y=.0513*b*(1-.076*a+.24*a*a-.135*exp(-((a-.19)/.33)**2))*(1-.095*hand*b*exp(-((a-.17)/.4)**2))
        y+=hand*(.004*a*a-.0027)
        bend=.012*(max(0,-a-.42)/.58)**2
        arch=(.014 if runner else .032)*max(0,min(1,(a+.2)*1.6))
        return P(x,y*w,bend+arch+z)
    solebase=.028 if runner else .017
    soleuv=linen if runner else coffee
    outsole=pieces('Outsole',[[sole(t,w,z) for t in phases] for w,z in [(.93,0),(1,.0035),(1.0,solebase-.004),(.972,solebase)]],soleuv,m)
    # Bring lowest forepart to the shelf. Lateral sole shape does not affect the support height.
    heel=.014 if runner else .032
    panel('Heel',P(.084,hand*.001,heel*.53),.092*scale,.070*scale,heel*1.06*scale,m,.017,.003,ebony if not runner else cork,q,n=2)
    def throat(t,s=1):
        return (.066+.061*s*cos(t),.038*s*sin(t),.107+.008*cos(2*t)-.006*cos(t))
    rows=[]
    for k in (0.,.16,.37,.62,.85,1.):
        r=[]
        for t in phases:
            a,b,c=throat(t);v=sole(t,.953-.018*k,solebase-.002)
            p=v.lerp(P(a,b,c),k*k*(1.65-.65*k))
            p+=q@V((-.015*max(0,-cos(t))**2,.006*sin(t),.007+.009*max(0,-cos(t))))*sin(pi*k)*scale
            r.append(p)
        rows.append(r)
    if boot:
        for x,z,rr in [(.065,.128,.932),(.069,.161,.923),(.067,.193,1.04),(.069,.232,1.075),(.070,.243,1.09)]:
            rows.append([P(x+rr*.058*cos(t),rr*.042*sin(t),z+.005*cos(t*2)) for t in phases])
    rim=rows[-1]
    ctr=P(.067,0,.23 if boot else .09)
    inner=[v.lerp(ctr,.137)+Z*.002 for v in rim]
    rows.extend([inner,[v-Z*.011 for v in inner],[v.lerp(ctr,.17)-Z*(.126 if boot else .042) for v in inner]])
    o=pieces('Upper',rows,shade)
    me=o.data
    me.materials.append(m)
    for poly in list(me.polygons)[-num*2-2:]:
        if poly.index==len(me.polygons)-2:continue
        poly.material_index=1
        for k in poly.loop_indices:
            loop=me.uv_layers.active.data[k];loop.uv=coffee(loop.uv[0],loop.uv[1])
    tube('Piping',rim+[rim[0]],.0029*scale,m,4,trim,cap=False)
    tree=BVHTree.FromPolygons([v.co for v in me.vertices],[tuple(p.vertices) for p in me.loop_triangles],all_triangles=True)
    def at(x,y,z):
        h=tree.ray_cast(P(x,y,.36),-Z,1)[0]
        if h is None:raise RuntimeError((x,y))
        return h+Z*z
    if boot:
        p=P(.071,hand*.044,.17)
        box('Gusset',p,(.048,.008,.113),m,ebony,q,.003)
        box('Pull',P(.131,0,.242),(.014,.024,.05),m,trim,q,.004)
        tube('Ankle',[P(.067+.060*cos(t),.044*sin(t),.136+.002*cos(t)) for t in phases+[tau]],.004,m,5,trim,cap=False)
    if runner or kind=='oxford':
        for j in range(4):
            x=-.055+j*.015
            ys=[-.025,-.013,0,.013,.025]
            lace=[at(x+.004*(1 if j%2 else -1)*y/.025,y,.0016 if abs(y)<.02 else -.0007) for y in ys]
            tube('Lace',lace,.0027 if runner else .0021,m,5,trim)
    if kind=='slip':
        solepath=[at(-.043,y,.00098 if abs(y)<.034 else -.0006) for y in (-.039,-.026,-.01,0,.01,.026,.039)]
        tube('Strap',solepath,.008,m,6,trim)
        p=at(-.043,0,.007)
        tube('Clasp',[p+q@V((0,y,z)) for y,z in ((-.022,-.004),(-.013,.002),(.013,.002),(.022,-.004))],.003,g,6)
    if not boot:
        path=[at(-.085-.014*(y/.031)**2,y,.0004) for y in [-.031,-.022,-.012,0,.012,.022,.031]]
        tube('Toe seam',path,.00145,m,4,trim)
# Full-height walnut cabinets on each side of a deep, arched display niche
base=V((14.72,8.18,0))
def box0(name,delta,size,uv=wood,mat=m,b=.003):
    return box(name,base+V(delta),size,mat,uv,bevel=b)
vertical=lambda u,v:wood(v,u)
box0('Kick',(.032,0,.055),(.446,2.501,.11),coffee)
box0('Back',(.25,0,1.378),(.048,2.566,2.55),vertical)
for z in (.148,.687,2.72):
    box0('ShoeShelf',(.006,0,z-.0275),(.53,2.622,.055),lambda u,v:wood(v,u))
for s in (-1,1):
    y=s*.994
    box0('Linen closet',(.014,y,1.4),(.471,.615,2.538),coffee)
    for h,z in [(1.533,1.46),(.419,2.451)]:
        box0('Door',(-.229,y,z),(.042,.607,h),vertical)
        if h>1:
            panel('Border',base+V((-.251,y,z)),.519,1.422,.011,g,.014,.003,plain,face@Q(X,-pi/2),n=2)
            artcard('Palm',base+V((-.257,y,z)),.505,1.407,m,paneldecor,face)
            spindle('Vertical bail',base+V((-.246,y-.278*s,1.37)),0,.29,.0075,face)
        else:
            spindle('Bail',base+V((-.246,y,z)),.15,0,.008,face)
    box0('Pier',(-.007,s*.663,1.676),(.50,.041,1.977),vertical)
    box0('Stile',(-.255,s*.665,1.676),(.022,.014,1.977),plain,g)
    for y0 in (.327,.978):
        box0('Bottom drawer',(.007,s*y0,.387),(.446,.64,.469),coffee)
        box0('Front',(-.23,s*y0,.387),(.045,.64,.467),wood)
        box0('Recess',(-.254,s*y0,.387),(.008,.571,.399),viridian)
        spindle('Bail',base+V((-.256,s*y0,.482)),.158,0,.007,face)
# Built-up arch to the spandrel. The opening is real.
pts=[(-.642,1.964),(-.642,2.664),(.642,2.664),(.642,1.964)]
pts+=[(.635*cos(a),1.964+.615*sin(a)) for a in [pi*i/26 for i in range(27)]]
vs=[];fs=[];st=[]
for x in (-.255,-.194):
    for y,z in pts:
        vs.append(base+V((x,y,z)))
        st.append(wood((y+.65)/1.31,(z-1.96)/.71))
n=len(pts)
faces=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]
uvs=[st[:n],st[n:][::-1]]
for i in range(n):
    j=(i+1)%n
    faces.append((i,i+n,j+n,j))
    uvs.append([coffee(0,0),coffee(0,1),coffee(1,1),coffee(1,0)])
mesh('Spandrel',vs,faces,uvs,m,False,True)
tube('Arch',[base+V((-.254,y,z)) for y,z in pts[4:]],.009,g,7)
for z in (1.061,1.327,1.61,1.953):
    box0('ShoeShelf',(-.003,0,z-.017),(.47,1.287,.034),lambda u,v:wood(v,u))
    box0('Band',(-.239,0,z-.016),(.008,1.282,.008),plain,g)
    box0('Housing',(-.197,0,z-.044),(.027,1.248,.023),coffee)
    box0('Strip',(-.197,0,z-.055),(.02,1.231,.009),plain,lightstrip,b=.001)
for y in (-.412,0,.412):
    box0('Crown pleat',(.194,y,2.277),(.064,.014,.652),oak)
def pair(z,y,style,uv,edge,scale,a=0):
    for s in (-1,1):
        shoe((14.667,8.18+y+.073*s,z),s,a+s*.061,style,uv,edge,scale)
def carton(z,y,w,h,ink,idx,depth=.368,offset=.0):
    p=V((14.727+offset,8.18+y,z))
    box('Case',p+Z*((h-.026)*.5),(depth,w,h-.026),m,ink,bevel=.005)
    box('Lid',p+Z*(h-.014),(depth+.018,w+.014,.028),m,ink,bevel=.004)
    artcard('Label',p-X*(depth*.5+.00045)+Z*(h*.4),.106,.088,m,labels[idx],face)
    box('Tab',p-X*(depth*.5+.013)+Z*(h-.017),(.014,.052,.011),g,bevel=.002)
pair(.687,-.417,'boot',coffee,saddle,1.09)
pair(.687,-.076,'boot',oak,coffee,1,.034)
carton(.687,.376,.358,.138,blue,0)
carton(.825,.388,.335,.147,buff,1,.322,.018)
pair(1.061,-.427,'sport',sky,linen,.978,.04)
pair(1.061,-.091,'sport',linen,viridian,.948)
carton(1.061,.358,.425,.18,coral,0)
carton(1.327,-.411,.335,.173,flax,1)
pair(1.327,.02,'oxford',saddle,coffee,.955,.088)
pair(1.327,.418,'slip',viridian,flax,1.034,-.043)
pair(1.61,-.427,'slip',coffee,cork,1.05)
carton(1.61,-.023,.359,.137,viridian,2)
carton(1.747,-.028,.358,.12,buff,0,.374,.016)
pair(1.61,.404,'oxford',blue,linen,.971,.035)
carton(1.953,-.046,.553,.254,cork,1)
carton(2.207,-.053,.456,.191,ebony,2,.32)
save(out,'Last')
if '--preview' in sys.argv:
    studio((14.68,8.18,1.402),1.43)
    photo(out/'last.png',(11.60,8.410,1.69),(14.618,8.17,1.339),36,(861,870),16)
    photo(out/'pair.png',(13.971,7.977,1.628),(14.611,8.187,1.387),39,(734,571),19)

