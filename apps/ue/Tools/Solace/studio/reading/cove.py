"""A bentwood reading chair, topographic rug and pleated lamp."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from stuffing import *
group('Reading')
img=out/'T_SolaceS9Soundings.png'
cloth=material('MI_S9Soundings',rough=.85,texture=img)
carpet=material('MI_S9StudyRug',rough=.93,texture=img)
shade=material('MI_S9SoundingsLight',rough=.72,texture=img,glow=[1,.89,.65,.52],dual=True)
brass=material('MI_Brass',(.82,.55,.30),.28,1)
hessian=sprite(640,0,352,544);pile=sprite(0,0,608,544);compass=sprite(0,576,416,416)
wood=sprite(448,576,544,160);linen=sprite(448,768,256,224);celadon=sprite(736,768,256,224)
def dark(u,v):return celadon(u,.12+.21*v)
def stem(u,v):return wood(v,.22+.35*u)
panel('Soundings • rug',(-.26,11.561,.00875),3.82,3.412,.0175,carpet,.064,.003,pile,n=4)
# Local +Y points toward reader, local +X toward next room
p=V((2.68,11.98,0));q=Q(Z,pi*.5)
def P(x,y,z):return p+q@V((x,y,z))
def chair():
    for s in [-1,1]:
        for t in [-1,1]:
            lathe('Chair • pin',P(.393*s,.34*t,0),[(.037,0),(.039,.08),(.056,.219)],cloth,12,stem)
            lathe('Chair • tip',P(.393*s,.34*t,0),[(.038,0),(.04,.028)],brass,12)
        box('Sled',P(.389*s,0,.221),(.094,.839,.094),cloth,wood,q,.017)
        # Arched arm rails bend upward into the backrest
        path=[P(.45*s,y,z) for y,z in [(.285,.237),(.322,.366),(.384,.532),(.372,.593),(.309,.632),(.255,.644),(.059,.651),(-.15,.659),(-.318,.686),(-.417,.723),(-.438,.81)]]
        tube('Loop arm',path,[.038,.036,.033,.035,.042,.041,.041,.04,.037,.038,.033],cloth,10,wood)
        tube('Brass cuff',path[1:3],[.037,.034],brass,10)
        tube('Return support',[P(.45*s,-.29,.212),P(.45*s,-.31,.706)],.033,cloth,10,wood)
        tube('Rail', [P(.336*s,-.389,.215),P(.346*s,-.475,.531),P(.34*s,-.492,.921)],.034,cloth,10,wood)
        panel('Elbow',P(.45*s,.049,.691),.146,.504,.076,cloth,.061,.029,hessian,q@Q(X,-.044),n=3)
    panel('Chair • base',P(0,.026,.239),.966,.81,.049,cloth,.116,.012,wood,q,n=3)
    # Sculpt crown and a welt just below its edge
    def cover(name,centre,width,depth,r,profile,rot):
        rows=[]
        for i,(a,h) in enumerate(profile):
            pts=rounded(width*.5-a,depth*.5-a,max(.018,r-a),6)
            rows.append([centre+rot@V((x,y,h)) for x,y in pts])
        o=rings(name,rows,cloth,hessian)
        for f in list(o.data.polygons)[4*len(rows[0]):]:
            f.use_smooth=True
            for k in f.loop_indices:
                v=rot.inverted()@(o.data.vertices[o.data.loops[k].vertex_index].co-centre)
                o.data.uv_layers.active.data[k].uv=hessian(.5+v.x/width,.5+v.y/depth)
        tube(name+' • piping',rows[4]+[rows[4][0]],.0042,cloth,6,dark,False)
        return o
    s=cover('Chair • cushion',P(0,.053,.366),.859,.855,.105,[(.084,-.106),(.024,-.091),(.006,-.059),(0,-.014),(.001,.032),(.006,.071),(.026,.093),(.061,.107),(.16,.12),(.295,.122)],q)
    b=cover('Chair • pillow back',P(0,-.366,.709),.888,.628,.132,[(.102,-.097),(.037,-.079),(.008,-.055),(0,-.017),(.002,.021),(.012,.056),(.033,.085),(.105,.105),(.223,.119)],q@Q(X,-1.437))
    for a in b.data.vertices:
        v=q.inverted()@(a.co-p)
        a.co+=q@Y*(.28*v.x*v.x)
    b.data.update()
    pts,fs,st,path=pillows('Windrose',.456,.437,.113,[20,-14,-13],compass,154)
    seat=bvh([s]);back=bvh([b])
    pos=P(.046,-.122,.696)
    for a in pts:
        a.rotate(q);a+=pos
        t=seat.ray_cast((a.x,a.y,1.20),-Z)[0]
        if t and a.z<t.z+.014:
            dx=a.z-t.z+.005
            a.z+=.5*(sqrt(dx*dx+.009**2)-dx)+.1*min(dx,0)
        v=back.ray_cast((2.112,a.y,a.z),X)[0]
        if v and a.x>v.x-.016:
            dx=v.x-a.x+.006
            a.x-=.5*(sqrt(dx*dx+.008**2)-dx)+.12*min(dx,0)
    mesh('Windrose',pts,fs,st,cloth)
    piping('Windrose • edge',[pts[j] for j in path],cloth,.0035,celadon)
def lamp():
    t=V((2.65,10.99,0))
    for i in range(3):
        d=V((cos(tau*i/3),sin(tau*i/3),0))
        tube('Leg',[t+.192*d+.022*Z,t+.082*d+.587*Z],[.022,.038],cloth,9,stem)
        lathe('Leg cap',t+.192*d,[(.022,0),(.023,.033)],brass,10)
    roundtop('Tray',t,[(.228,.561),(.252,.568),(.261,.595),(.264,.617),(.262,.62),(.241,.62)],cloth,36,wood)
    lathe('Moulding',t,[(.264,.61),(.2645,.617),(.262,.6202)],brass,32,cap=False)
    lathe('Celadon',t,[(.079,.62),(.08,.633),(.104,.684),(.108,.739),(.09,.785),(.042,.846),(.029,.864),(.029,.899)],cloth,28,celadon)
    lathe('Neck',t,[(.033,.894),(.029,.91),(.012,.915),(.012,1.113)],brass,18)
    for j in range(3):
        d=V((cos(tau*j/3),sin(tau*j/3),0))
        tube('Spider',[t+1.067*Z,t+1.141*Z+.107*d],.004,brass,6)
    lathe('Pleats',t,[(.191,.935),(.103,1.143)],shade,64,linen,lambda i,a:.007*cos(a*32),cap=False)
    for z,r in [(.934,.197),(1.142,.11)]:
        lathe('Rolled band',t,[(r-.016,z-.006),(r,z-.005),(r,z+.005),(r-.016,z+.006)],cloth,40,dark,cap=False)
    lathe('Diffuser',t,[(.071,.943),(.099,.958),(.084,1.021),(.04,1.055)],shade,22,linen)
chair();lamp()
save(out,'Reading')
if '--preview' in sys.argv:
    studio((2.63,11.58,.54),.886)
    photo(out/'rest.png',(.183,12.24,1.27),(2.619,11.545,.54),lens=37,res=(1048,813),samples=14)
    photo(out/'wind.png',(1.471,11.493,1.342),(2.715,11.974,.564),lens=49,res=(988,965),samples=10)

