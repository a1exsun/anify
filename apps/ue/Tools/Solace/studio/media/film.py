"""Night Ferry • photographer's collection and stepped cabinet."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Media')
image=out/'T_SolaceS9Ferry.png'
board=material('MI_S9Ferry',rough=.68,texture=image)
lens=material('MI_S9FerryGlass',rough=.30,texture=image)
brass=material('MI_Brass',(.77,.52,.20),.31,1)
glow=material('MI_LampGlow',(1,.88,.58),glow=[1,.8,.5,.6])
elm=sprite(448,0,544,512)
fern=sprite(608,544,384,224)
red,ink,ochre,bone,sea,black=[sprite(608+i%3*128,800+i//3*112,96,80) for i in range(6)]
poster=sprite(0,0,416,512);optic=sprite(0,816,176,176);sign=sprite(224,816,352,176)
spines=[sprite(i%2*304,544+i//2*68,272,36) for i in range(8)]
rot=Q(Z,pi)
def grain(u,v):return elm(v,u)
def rift(u,v):return elm(.02+.085*v,u)
def front(o,uv):
    me=o.data;f=min(me.polygons,key=lambda f:f.normal.y)
    co=[me.vertices[k].co for k in f.vertices]
    x0,x1=min(v.x for v in co),max(v.x for v in co);z0,z1=min(v.z for v in co),max(v.z for v in co)
    for k,p in zip(f.loop_indices,co):
        me.uv_layers.active.data[k].uv=uv((x1-p.x)/(x1-x0),(p.z-z0)/(z1-z0))
    return o
def stock(tag,pos,dims,s,bevel=.001):
    return box(tag,pos,dims,board,s,bevel=bevel)
def carousel():
    stock('Recessed foot',(-.9,2.3,.052),(2.14,.287,.104),black)
    for h in [.116,.554]:stock('Smoked elm slab',(-.9,2.294,h),(2.38,.398,.032),grain,.004)
    for x in [-2.077,.277]:stock('Mitre return',(x,2.294,.335),(.026,.398,.412),elm,.003)
    stock('Back rail',(-.9,2.479,.335),(2.328,.028,.407),grain)
    for x in [-1.605,-.195]:stock('Bookcase pier',(x,2.290,.335),(.018,.356,.406),elm)
    for i,x in enumerate([-1.841,.041]):
        stock('Green lacquer side',(x,2.096,.335),(.44,.04,.40),fern,.006)
        for a in [-.141,.141]:stock('Hinge',(x,2.121,.335+a),(.465,.019,.027),black,0)
        reveal('Bead',(x,2.076,.335),.388,.35,[(0,-.001,.046),(0,.003,.046),(.003,.005,.043),(.008,.002,.038),(.008,-.001,.038)],board,grain,rot)
        tube('Cup pull',[(x,2.077,.433),(x,2.071,.433)],.014,brass,14)
    for j,x in enumerate([-1.244,-.556]):
        for z in [.235,.435]:
            stock('Photo drawer',(x,2.098,z),(.68,.043,.193),fern,.004)
            stock('Drawer carcass',(x,2.293,z),(.641,.349,.14),black,0)
            rail('Label moulding',(x,2.077,z),.151,.062,[(0,0),(0,.004),(.006,.004),(.007,0)],brass,turn=rot)
            front(stock('Paper label',(x,2.075,z),(.14,.004,.05),bone,0),spines[j+(0 if z>.3 else 2)])
    for z in [1.263,1.843]:
        stock('Gallery shelf',(-.93,2.37,z-.023),(2.34,.245,.046),grain,.004)
        for x in [-1.88,-.08]:
            stock('Socket',(x,2.480,z-.099),(.042,.042,.108),black)
            tube('Brace',[(x,2.465,z-.14),(x,2.292,z-.044)],.01,brass,8)
        box('Light',(-.93,2.327,z-.049),(2.21,.016,.009),glow)
def folio(x,y,z,ids,flat=False):
    for i,j in enumerate(ids):
        s=spines[j%8]
        h=.238+.019*(j*7%6)
        w=.036+.005*(j*3%4)
        d=.168+.013*(j*7%3)
        paper=(sea,ochre,bone,red,fern,bone,red,ink)[j%8]
        c=V((x-w*.5,y,z+h/2) if not flat else (x,y,z+w/2))
        dims=lambda a,b,c:(a,b,c) if not flat else (c,b,a)
        ax=X if not flat else Z
        stock('Laid pages',c+Y*.003,dims(w-.005,d-.01,h-.008),bone,0)
        for k in [-1,1]:stock('Cloth board',c+k*ax*(w*.5-.0015),dims(.003,d,h),paper,0)
        front(stock('Title',c-Y*(d*.5-.004),dims(w,.008,h),paper,.001),s if flat else lambda a,b:s(1-b,a))
        if flat:z+=w
        else:x-=w+.003
def bezel(p,r,depth,mat,uv,face=None,n=24):
    # optical axis in -Y
    o=roundtop('Barrel',(0,0,0),[(r*.957,0),(r,.001),(r,depth-.001),(r*.961,depth)],mat,n,face or uv,uv)
    for a in o.data.vertices:
        x,y,z=a.co;a.co=V(p)+V((x,-z,y))
    return o
def camera(x,y,z,twin=False):
    bodyH=.214 if twin else .13
    stock('Leatherette',(x,y,z+bodyH/2),(.158 if twin else .24,.087,bodyH-.002),ink,.009)
    for h in [.006,bodyH-.006]:
        stock('Polished trim',(x,y,z+h),(.16 if twin else .241,.088,.012),bone,.002)
    if not twin:
        stock('Rangefinder',(x+.059,y,z+bodyH+.011),(.066,.076,.025),ink,.004)
        stock('Window',(x+.059,y-.038,z+bodyH+.011),(.032,.005,.013),sea,.001)
    for h in ([.058,.153] if twin else [.063]):
        p=V((x,y-.043,z+h))
        bezel(p,.046,.014,board,black)
        bezel(p-.014*Y,.043,.004,brass,plain)
        bezel(p-.018*Y,.041,.03,board,ink)
        bezel(p-.0479*Y,.034,.0031,lens,ink,optic)
    lathe('Rewind',(x-.058,y,z+bodyH),[(.016,-.001),(.016,.012)],brass,16)
    if twin:
        stock('Hood',(x,y,z+bodyH+.011),(.081,.078,.022),ink,.004)
    else:
        bezel((x-.085,y-.043,z+bodyH-.032),.012,.003,board,red,n=12)
def frame():
    p=V((-1.422,2.422,1.523))
    stock('Broadside mount',p,(.426,.028,.54),black,.001)
    rail('Carved surround',p,.426,.52,[(0,-.012),(0,.023),(.004,.026),(.016,.026),(.021,.016),(.021,-.012)],board,rift,rot)
    artcard('Night Ferry',p-.0148*Y,.391,.487,board,poster,rot)
    rail('Slip',p,.388,.484,[(0,.014),(0,.018),(.003,.018),(.003,.014)],brass,turn=rot)

