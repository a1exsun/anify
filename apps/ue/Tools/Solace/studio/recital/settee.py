"""Wave-backed two seat settee in a tapered mahogany frame."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from stuffing import *
group('Recital')
tex=out/'T_SolaceS9Chamber.png'
cloth=material('MI_S9Chamber',rough=.85,texture=tex)
rug=material('MI_S9RecitalRug',rough=.94,texture=tex)
timber=material('MI_S9ChamberFrame',rough=.46,texture=tex)
brass=material('MI_Brass',(.72,.52,.28),.28,1)
jazz=sprite(0,0,672,672)
bottle=sprite(704,0,288,672)
star=sprite(0,704,288,288);ginger=sprite(320,704,288,288)
plank=sprite(640,704,352,168)
wheat,dark,seam=[sprite(640+i*128,904,96,88) for i in range(3)]
panel('RecitalRug',(6.64,-.46,.00875),3.39,3.39,.0175,rug,.058,.004,jazz,n=5)
o=V((7.37,-.865,0));q=Q(Z,-pi/2)
def P(x,y,z):return o+q@V((x,y,z))
def U(p):return q.inverted()@(p-o)
def welt(tag,path,v=.004):
    return tube(tag,path,v,cloth,6,dark,False)
def base():
    for s in [-1,1]:
        for t in [-1,1]:
            tube('Flared leg',[P(.861*s,.374*t,.047),P(.811*s,.335*t,.225)],[.026,.046],timber,12,plank)
            lathe('Ferrule',P(.861*s,.374*t,.0175),[(.026,0),(.03,.043)],brass,12)
    panel('Reveal',P(0,-.009,.211),1.93,.91,.076,timber,.158,.012,plank,q,n=6)
    panel('Belt',P(0,-.007,.241),1.93,.914,.008,brass,.158,.002,rot=q,n=6)
    panel('Webbing',P(0,-.018,.272),1.913,.908,.057,cloth,.145,.014,bottle,q,n=5)
def body():
    # Wrap the sculpted back into two lower arms
    spine=[]
    def add(x,y,nx,ny,peak,t):
        spine.append((x,y,nx,ny,peak,t))
    for j in range(9):
        f=j/8
        add(-.911,.41-.616*f,1,0,.648+.084*f**2,.082*(f**.28)+.014)
    for j in range(1,9):
        t=j*pi/16
        add(-.701-.210*cos(t),-.206-.210*sin(t),cos(t),sin(t),.732+.203*sin(t)**1.3,.096+.006*sin(t))
    for j in range(1,57):
        t=j/56
        add((2*t-1)*.701,-.416,-.023*sin(t*tau),1,.935+.061*sin(pi*t)**2,.102)
    for x,y,m,n,h,r in spine[15::-1]:add(-x,y,-m,n,h,r)
    assert len(spine)==89
    # Cross cadence is in metres. The last row closes the cloth around the underside.
    profile=[(-.43,0),(-.86,.012),(-1,.07),(-1,.29),(-.99,.64),(-.965,.89),(-.919,.95),(-.79,.985),(-.52,.997),(0,1),(.50,.997),(.76,.98),(.91,.944),(.99,.86),(1,.73),(1,.54),(.989,.31),(.965,.15),(.914,.051),(.751,.012),(.45,0)]
    rows=[];dist=[0]
    for i,(x,y,m,n,h,r) in enumerate(spine):
        ring=[]
        if i>0:dist.append(dist[-1]+math.hypot(x-spine[i-1][0],y-spine[i-1][1]))
        for j,(k,v) in enumerate(profile):
            w=max(0,min(1,(i-12)/4,(76-i)/4))
            # Recover the broad cushion between channels and shallow tucks at the welt
            channel=.018*(1-cos(tau*(i-16)/8))**.68-.011*max(0,cos(tau*(i-16)/8))**3
            rr=k*r+w*max(0,k)**.66*(channel*((sin(pi*v))**.28+.27)-.053*v+.047)
            dz=.253+(h-.253)*v+channel*w*v**9*.226
            ring.append(P(x+m*rr,y+n*rr,dz))
        rows.append(ring[::-1])
    a=rings('Channelled back',rows,cloth,bottle,vcoord=[v/dist[-1] for v in dist])
    for j in (7,11):
        welt('Back welt',[row[j] for row in rows],.0032)
    for i in range(16,73,8):
        welt('Tailored dart',[rows[i][-j-1] for j in range(2,7)],.0028)
    edge=[row[-4] for row in rows]
    tube('Sculpted rail',edge,.014,timber,9,plank)
    for i in (16,32,56,72):
        path=[rows[i][-j-1] for j in range(1,4)]
        path.insert(0,path[0]-.024*Z)
        tube('Stile',path,[.016,.014,.014,.013],timber,9,plank)
    # Narrow timber spines accent the taper on each arm
    for s in (-1,1):
        path=[P(s*.914,.416,.26),P(s*.914,.417,.531),P(s*.914,.406,.609)]
        tube('End rib',path,[.018,.013,.008],timber,9,plank)
    return a
def cushion():
    rows=[]
    profile=[(.084,.295),(.038,.303),(.016,.321),(.003,.348),(0,.385),(.007,.417),(.023,.438),(.05,.457),(.092,.468),(.155,.477),(.236,.479),(.308,.482)]
    for j,(r,h) in enumerate(profile):
        ring=[]
        for x,y in rounded(.817-r,.404-r,max(.018,.179-r*.84),7):
            zz=h-.015*exp(-((abs(x)-.424)/.268)**2)*exp(-(.18+y)**2/.106)*max(0,(h-.41)/.068)
            if j>=6:zz+=.0023*sin(17*x+4*y)
            ring.append(P(x,.108+y,zz))
        rows.append(ring)
    ob=rings('RecitalSeat',rows,cloth,bottle,vcoord=unwrap(profile))
    welt('Edge piping',rows[5]+[rows[5][0]])
    st=ob.data.uv_layers.active.data
    for f in list(ob.data.polygons)[7*len(rows[0]):-2]+[ob.data.polygons[-1]]:
        for k in f.loop_indices:
            v=U(ob.data.vertices[ob.data.loops[k].vertex_index].co)
            st[k].uv=bottle(.5+(v.y-.108)/.811,.5+v.x/1.64)
    return ob
def scatter(x,uv,angle,seed):
    pts,fs,st,edge=pillows('Echo',.434,.421,.109,[17,angle,angle],uv,seed)
    for p in pts:
        p.rotate(q);p+=P(x,-.179 if x<0 else -.158,.664)
        a=seat.ray_cast((p.x,p.y,1.25),-Z)[0]
        if a:
            d=p.z-a.z+.004
            p.z+=.5*(sqrt(d*d+.008**2)-d)+.12*min(d,0)
        b=back.ray_cast((7.68,p.y,p.z),-X)[0]
        if b:
            d=p.x-b.x+.004
            p.x+=.5*(sqrt(d*d+.01**2)-d)+.10*min(d,0)
    mesh('Scatter',pts,fs,st,cloth)
    path=[pts[k] for k in edge]
    for _ in range(2):path=[.25*(path[i-1]+2*a+path[(i+1)%len(path)]) for i,a in enumerate(path)]
    tube('Cord',path+[path[0]],.004,cloth,6,seam,False)
base();back=bvh([body()]);seat=bvh([cushion()])
scatter(-.495,ginger,9,273);scatter(.502,star,-12,254)
save(out,'Recital')
if '--preview' in sys.argv:
    studio((7.35,-.865,.42),1.63)
    photo(out/'velvet.png',(10.86,-2.23,1.48),(7.32,-.866,.51),59,(1060,696),15)
    photo(out/'rear.png',(4.66,-.396,1.46),(7.31,-.89,.56),47,(994,698),10)

