"""Travel gallery. The balloon print is echoed by a desktop brass model."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Promenade')
tex=out/'T_SolaceS9Railway.png'
m=material('MI_S9Railway',rough=.61,texture=tex)
g=material('MI_Brass',(.78,.57,.29),.32,1)
bulb=material('MI_LampGlow',(.99,.91,.711),glow=(1,.73,.47,2.4))
w=material('MI_S9Cedar',rough=.49,texture=out.parent/'threshold'/'T_SolaceS9Cedar.png')
runner=material('MI_S9Walkway',rough=.85,texture=out.parent/'nook'/'T_SolaceS9Kite.png')
specs.pop(w.name)
veneer=sprite(0,0,480,992)
wood=sprite(512,0,224,992)
jade=sprite(768,0,224,480)
plates=[sprite(0,0,416,512),sprite(448,0,352,432),sprite(448,464,544,368),sprite(0,544,416,272)]
paper,pond,brick=[sprite(200*i,848,168,128) for i in range(3)]
travel=sprite(600,848,392,128)
shade=sprite(800,0,192,432)
rug=sprite(384,576,608,416)
def exhibition():
    for j,(x,y,z,a,h) in enumerate([(4.44,3.72,1.612,1.364,1.644),(8.553,3.72,1.612,1.05,1.27),(10.72,3.72,1.612,1.61,1.12),(8.56,6.13,1.801,1.92,1.24)]):
        q=Q(Z,pi if j==3 else 0)
        def point(u,d,v):return V((x,y,z))+q@V((u,d,v))
        box('Frame',point(0,.03,0),(a,.0605,h),w,wood,q,.004)
        rail('Outer oak',point(0,.06,0),a,h,[(0,-.018),(0,.012),(.006,.017),(.026,.017),(.038,.008),(.038,-.005)],w,wood,q)
        rail('Slip',point(0,.064,0),a-.068,h-.068,[(0,0),(0,.009),(.008,.009),(.013,0)],g,plain,q)
        box('Backing',point(0,.063,0),(a-.076,.007,h-.076),m,paper,q,.001)
        pw=a-.155;ph=h-.155
        plate=box('Giclée',point(0,.0671,0),(pw,.002,ph),m,paper,q,.00065)
        me=plate.data
        for f in me.polygons:
            if f.normal.dot(q@Y)<.9999:continue
            for l in f.loop_indices:
                p=q.inverted()@(me.vertices[me.loops[l].vertex_index].co-point(0,.0671,0))
                me.uv_layers.active.data[l].uv=plates[j](.5+p.x/pw,.5+p.z/ph)
        if j<3:
            for s in [-1,1]:
                t=V((x+s*.317,y,2.553))
                tube('Collar',[t-Y*.001,t+Y*.017],.036,g,16)
                tube('Swing arm',[t,t+Y*.092,t+Y*.132-Z*.012,t+Y*.174-Z*.044],.011,g,8)
            o=V((x,y+.179,2.505))
            tube('Picture light',[o+X*.442,o-X*.442],.032,g,16)
            tube('Diffuser',[o+X*.41-Z*.028,o-X*.41-Z*.028],.009,bulb,7)
            for s in [-1,1]:tube('Ferrule',[o+s*X*t for t in [.422,.426,.443,.448]],[.033,.037,.037,.03],g,14)
def cabinet():
    box('Plinth',(8.59,5.904,.057),(2.293,.319,.114),w,wood,bevel=.005)
    box('Carcase',(8.59,5.912,.427),(2.414,.383,.64),w,wood,bevel=.006)
    box('Edge',(8.59,5.895,.742),(2.459,.417,.016),g,bevel=.0035)
    panel('GalleryTop',(8.59,5.9,.773),2.478,.438,.054,m,.022,.005,paper)
    for j in range(5):
        x=8.59+.482*(j-2)
        box('Cabinet door',(x,5.706,.423),(.474,.035,.608),w,jade,bevel=.004)
        rail('Decorative lip',(x,5.693,.423),.421,.567,[(0,0),(0,.012),(.013,.012),(.021,0)],w,wood,Q(Z,pi))
        box('Bookmatch',(x,5.689,.423),(.378,.006,.522),w,veneer,bevel=.002)
        tube('Handle',[(x,5.689,.592),(x,5.652,.592)],.013,g,9)
        tube('Grip',[(x-.084,5.654,.592),(x+.084,5.654,.592)],.015,g,9)
    # One continuous runner
    # Split UV0 at the five repeat boundaries, keep the woven top continuous.
    w0=8.41/5
    rows=[]
    for y0,z0 in [(-.564,0),(-.565,.012),(-.56,.0175),(.56,.0175),(.565,.012),(.564,0)]:
        rows.append([V((4.735+i*w0,4.72+y0,z0)) for i in range(6)])
    faces=[];uvs=[]
    for j in range(6):
        for k in range(5):
            a=j*6+k
            faces.append([a,a+1,(a+7)%36,(a+6)%36])
            v0,v1=([0,.014,.021,.979,.986,1.0,0][j:j+2])
            uvs.append([rug(0,v0),rug(1,v0),rug(1,v1),rug(0,v1)])
    for k in [0,5]:
        ids=[k+6*j for j in range(6)]
        faces.append(ids[::-1] if k else ids)
        uvs.append([rug(.5+.45*cos(tau*j/6),.5+.45*sin(tau*j/6)) for j in range(6)])
    mesh('Walkway',[v for r in rows for v in r],faces,uvs,runner,False,True)
def model():
    p=V((9.372,5.879,.8))
    roundtop('Plinth round',p,[(.155,0),(.161,.009),(.161,.021),(.146,.031),(.14,.05)],w,28,wood)
    roundtop('Brass plate',p,[(.146,.024),(.147,.034),(.142,.038)],g,28)
    roundtop('Dais',p,[(.071,.049),(.071,.062),(.039,.074),(.022,.098),(.013,.118),(.009,.196)],g,16)
    panel('Gondola',p+Z*.192,.082,.077,.065,w,.016,.005,wood,n=3)
    for z in (.168,.217):
        pts=[p+V((x,y,z)) for x,y in rounded(.041,.038,.017,3)]
        tube('Basket detail',pts+[pts[0]],.0037,g,5,cap=False)
    for j in range(6):
        d=X*cos(tau*j/6)+Y*sin(tau*j/6)
        tube('Flying wires',[p+d*.038+Z*.202,p+d*.081+Z*.376],.0028,g,5)
    k=48
    def P(a,v):return p+(X*cos(a)+Y*sin(a))*(.137+.006*sin(a*12))*sin(v)+Z*(.459+.16*cos(v)-.038*max(0,-cos(v))**6)
    pts=[[P(tau*j/k,pi*(1-(i+1)/18)) for j in range(k)] for i in range(17)]
    o=rings('Envelope',pts,m,paper)
    for f in list(o.data.polygons)[:-2]:
        for l in f.loop_indices:
            uv=brick if (f.index%k)//4%2 else paper
            o.data.uv_layers.active.data[l].uv=uv(.5+.32*cos(tau*l/4),.5+.32*sin(tau*l/4))
    for j in range(12):
        tube('Seam',[row[j*4] for row in pts],.0021,g,5)
    for i in (1,5):
        tube('Trim',pts[i]+[pts[i][0]],.0027,g,5,cap=False)
    lathe('Top disc',p+Z*.614,[(.029,0),(.028,.007),(.012,.013)],g,16)
    lathe('Burner',p+Z*.249,[(.024,0),(.031,.007),(.028,.034)],g,16)
def tablelamp():
    o=V((7.663,5.876,.8))
    roundtop('Base',o,[(.114,0),(.12,.006),(.12,.016),(.107,.021)],g,28)
    roundtop('Ceramic lamp',o,[(.084,.019),(.092,.031),(.107,.102),(.096,.149),(.04,.193),(.037,.219)],m,32,pond,shape=lambda t,r,i:r*(1-.035*sin(12*t)))
    lathe('Harp',o,[(.046,.217),(.045,.223),(.02,.237),(.012,.25),(.012,.38)],g,16)
    lathe('Bulb',o,[(.019,.331),(.039,.349),(.04,.399),(.028,.421),(.014,.428)],bulb,16)
    lathe('Pleats',o,[(.177,.319),(.115,.51),(.107,.51),(.169,.319),(.177,.319)],m,80,shade,relief=lambda j,t:.006*cos(40*t),cap=False)
    for h,r in [(.318,.175),(.509,.114)]:
        v=[o+V((r*cos(i*tau/48),r*sin(i*tau/48),h)) for i in range(49)]
        tube('Edge',v,.005,g,6,cap=False)
    for j in range(3):
        d=V((cos(j*tau/3),sin(j*tau/3),0))
        tube('Harp arm',[o+Z*.299,o+Z*.319+d*.176],.003,g,6)
def catalogues():
    o=V((8.594,5.884,.80))
    for i,ang in enumerate([.114,-.031,.203]):
        t=Q(Z,ang)
        for z,c in [(0,pond),(.0425,brick)]:
            p=o+Z*z
            panel('Cover',p+Z*.003,.323,.211,.006,m,.009,.001,c,t,n=2)
            panel('Pages',p+Z*.021,.313,.205,.031,m,.005,.001,paper,t,n=2)
            panel('Upper cover',p+Z*.0395,.323,.211,.006,m,.009,.001,c,t,n=2)
            box('Spine',p+t@V((.159,0,.021)),(.009,.206,.038),m,c,t,.002)
        o+=Z*.085
    box('Travel',o+Z*.001,(.286,.108,.0021),m,lambda u,v:travel(1-u,v),Q(Z,.203),.0003)
exhibition()
cabinet()
model()
tablelamp()
catalogues()
save(out,'Promenade')
if '--preview' in sys.argv:
    studio((8.55,5.82,1.33))
    for o in list(scene.objects):
        if o.type=='MESH' and o.name!='Plane' and all(v.co.y<4.121 for v in o.data.vertices):o.hide_render=True
    photo(out/'balloon.png',(8.353,2.472,1.523),(8.59,5.91,1.258),37,(774,710),6)

