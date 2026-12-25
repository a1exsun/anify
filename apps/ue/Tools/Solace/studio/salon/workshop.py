"""Solace S9. The western salon. Material atlases in original Blender UV convention."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from joinery import *
group('Salon')
printmap=out/'T_SolaceBayPrint.png'
glaze=out/'T_SolaceShoal.png'
paper=material('MI_S9BayPrint',texture=printmap,rough=.87)
rug=material('MI_S9Shoal',texture=glaze,rough=.96)
kiln=material('MI_S9Kiln',texture=glaze,rough=.53)
foil=material('MI_Brass',(.78,.55,.25),.33,.91)
walnut=material('MI_WalnutDark',(.29,.16,.08),.64)
matte=material('MI_CreamPlaster',(.892,.86,.766),.89)
left,right=[sprite(512*i,0,480,692) for i in range(2)]
sienna,teal=[sprite(392*i,724,360,268) for i in range(2)]
pages=sprite(784,724,208,268)
carpet=sprite(0,0,992,608)
marble=sprite(0,640,352,352)
celadon=sprite(384,640,352,352)
wood=sprite(768,640,224,96)
bloom=sprite(768,768,224,80)
leaf=sprite(768,880,224,56)
tea=sprite(768,968,224,24)
X=V((1,0,0));Y=V((0,1,0));Z=V((0,0,1))
rand=random.Random(723)
# Recessed paper in paired shadow boxes
for k,x in enumerate((-1.45,-.63)):
    at=V((x,-2.491,1.687))
    ref=['Morning','Crossing'][k]
    rail(ref+' mount',at,.755,1.07,[(.003,0),(0,.002),(0,.062),(.002,.064),(.021,.064),(.026,.059),(.026,.046),(.032,.041),(.02,0)],kiln,wood)
    rail(ref+' gold leaf',at,.755,1.07,[(.018,.063),(.018,.065),(.021,.065),(.022,.063)],foil)
    panel(ref+' backing',at+Y*.023,.724,1.04,.017,walnut,.004,.0006,plain,Q(X,-pi/2),n=2)
    rail(ref+' mat',at,.714,1.029,[(0,.029),(0,.042),(.041,.042),(.047,.039),(.047,.028)],matte)
    # Slight overlap beneath mat. Correct orientation in engine.
    panel(ref+' linen',at+Y*.0341,.638,.952,.0059,matte,.002,.0007,lambda u,v:[left,right][k](u,1-v),Q(X,-pi/2),side=plain,n=2,top=paper)
# Firm rounded rug edge, height matching existing sofa feet.
def trim(u,v):return carpet(u,.008+.006*v)
panel('Shoal',(-1.02,-1.36,.0115),3.18,2.05,.023,rug,.04,.006,carpet,None,trim,n=6)
for k in range(2):
    s=k*2-1
    def border(u,v):return carpet(.014+.005*v,u)
    for i in range(64):
        x=-1.02+s*1.58
        y=-2.32+(i+.5)*.03
        wobble=.012*sin(i*1.92)+rand.uniform(-.004,.004)
        p=V((x,y,.013));q=V((s,0,0))
        tuft=[p,p+q*.019+V((0,.002,.001)),p+q*.028+V((0,.003,-.001)),p+q*(.059+wobble)+V((0,.005*sin(i*.78),-.006))]
        knot=tube('Knot %s %02d'%(k,i),tuft,[.006,.006,.005,.0062],rug,4,border if i%7==0 else (lambda u,v:carpet(.27+.02*u,.048+.005*v)))
        # Follow pile to floor while preserving a slight curl. Each end has a contact ridge.
        low=min(v.co.z for v in list(knot.data.vertices)[12:])
        for v in knot.data.vertices:
            v.co.z-=max(low-.00010,0)*[0,0,.56,1][v.index//4]
# Two sizes, a lower open fluted drum and a glazed flared pedestal
big=V((-1.15,-.79,0));small=V((-.54,-.91,0))
def turnband(name,p,z,r,h,m=foil):
    return lathe(name,p,[(r-.003,z),(r,z+.001),(r,z+h-.001),(r-.003,z+h)],m,40,cap=False)
def bevelring(name,p,z,r,h,ma,uv=plain):
    return roundtop(name,p,[(r-.008,z),(r-.002,z+.002),(r,z+.005),(r,z+h-.004),(r-.003,z+h-.001),(r-.006,z+h)],ma,56,uv)
bevelring('Plinth ring',big,.022,.247,.033,kiln,wood)
turnband('Sabot ring',big,.035,.248,.006)
# Smooth, slightly waisted drum. Dark recessed flutes.
lathe('Smoked oak drum',big,[(.222,.049),(.215,.081),(.186,.204),(.188,.285),(.212,.342)],walnut,42)
for j in range(36):
    t=tau*j/36
    tangent=V((-sin(t),cos(t),0))
    radial=V((cos(t),sin(t),0))
    prof=[(.218,.051),(.209,.095),(.193,.176),(.187,.226),(.19,.278),(.213,.334)]
    rows=[]
    for i,(r,z) in enumerate(prof):
        origin=big+Z*z+radial*r
        a=t+.04*sin(z*7)
        rows.append([origin+radial*dx+tangent*dy for dx,dy in rounded(.016,.011,.006,1)])
    rings('Reed %02d'%j,rows,kiln,lambda u,v:wood(.05+.66*(j%11)/11+.25*u,.04+.92*v))
bevelring('Drum collar',big,.318,.292,.028,kiln,wood)
turnband('Drum glint',big,.329,.293,.006)
roundtop('Travertine',big,[(.405,.338),(.42,.344),(.428,.355),(.43,.367),(.428,.383),(.424,.389),(.417,.392)],kiln,72,marble,lambda u,v:marble(u,.26+.06*v))
# Smaller tea table is on the other side of the lapped stone
lathe('Lacquer pedestal',small,[(.14,.022),(.161,.028),(.167,.037),(.167,.052),(.159,.067),(.142,.076),(.137,.112),(.108,.214),(.094,.294),(.094,.32),(.105,.354),(.136,.397),(.16,.425),(.16,.437)],kiln,48,wood)
turnband('Lacquer foot rim',small,.041,.168,.007)
turnband('Lacquer collar',small,.411,.153,.011)
roundtop('Lacquer',small,[(.224,.418),(.242,.423),(.251,.432),(.258,.449),(.262,.465),(.262,.475),(.26,.479),(.252,.479)],kiln,64,wood,lambda u,v:wood(u,.16+.74*v))
turnband('Tray gilt',small,.465,.2628,.006)
def makebook(tag,p,w,d,th,t,c):
    q=Q(Z,radians(t))
    def at(x,y,z):return p+q@V((x,y,z))
    tint=lambda u,v:c(.006+.013*v,.07+.84*u)
    def coverpart(name,z,tex):
        return panel(name,at(0,0,z),w,d,.004,paper,.004,.00075,tex,q,tint,3)
    coverpart(tag+' rear',.002,c)
    panel(tag+' leaves',at(.0002,0,.5*th),w-.006,d-.005,th-.007,paper,.002,.0008,pages,q,pages,2)
    coverpart(tag+' front',th-.002,lambda u,v:c(u,1-v))
    panel(tag+' spine',at(0,-.5*d+.001,.5*th),w-.004,.006,th-.001,paper,.002,.001,tint,q,tint,2)
    for j in (-.411,.411):
        panel(tag+' foil',at(w*j,-.5*d-.002,.5*th),.003,.0018,th-.004,foil,.0007,.00045,plain,q,n=1)
makebook('Quay',big+V((-.093,.056,.392)),.305,.222,.032,-9,teal)
makebook('Orchard',big+V((-.105,.054,.424)),.272,.202,.027,4,sienna)
def finish():
    save(out,'Salon')
    studio((-.98,-.92,.73))
    photo(out/'service.png',(-.02,.3,1.31),(-.881,-.807,.44),55,(1110,830),18)
    photo(out/'pair.png',(-1.16,.42,1.81),(-1.04,-2.429,1.69),51,(1070,690),10)
    # Load neighbouring authored pieces only for composition review
    for folder in ('Sofa','Conservatory','Origami'):
        base=out.parents[1]/'revision'/folder
        if not base.exists():base=out.parents[1]/'Models'/folder
        with bpy.data.libraries.load(str(base/(folder+'.blend'))) as (src,tar):
            tar.objects=list(src.objects)
        for ob in tar.objects:
            if not any(k in ob.name for k in ('Cord','Shade','Collar','Dawn','Noon','Dusk')):
                scene.collection.objects.link(ob)
    photo(out/'interior.png',(.87,2.73,1.86),(-1.09,-1.821,1.1),50,(1380,990),16)
if __name__=='__main__':finish()
