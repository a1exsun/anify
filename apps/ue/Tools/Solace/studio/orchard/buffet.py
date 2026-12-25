"""Citrus promenade | bowed console, rotating tambour panels, counter lamp and triptych."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Orchard')
image=out/'T_SolaceS9Orchard.png'
wood=material('MI_S9Orchard',rough=.73,texture=image)
kiln=material('MI_S9OrchardCeramic',rough=.37,texture=image)
vine=material('MI_S9OrchardLeaf',rough=.68,texture=image,dual=True)
lamp=material('MI_S9OrchardLamp',rough=.8,texture=image,glow=[1,.92,.78,.63])
brass=material('MI_Brass',(.86,.66,.30),.28,1)
dark=material('MI_WalnutDark',(.317,.19,.098),.68)
steel=material('MI_KitchenSteel',(.72,.71,.70),.37,1)
paint=material('MI_KitchenSage',(.42,.57,.45),.42)
porcelain=material('MI_CreamPlaster',(.90,.863,.758),.86)
bark=sprite(0,576,352,416);prints=[sprite(i*336,0,304,544) for i in range(3)]
foliage=sprite(384,576,288,128);fruit=sprite(384,736,288,96);blue=sprite(384,864,288,128)
stamp=sprite(704,576,288,116);dial=sprite(704,724,148,148);teal=sprite(884,724,108,148)
linen=sprite(704,904,288,88)
def glaze(u,v):return blue(u,.008+.14*v)
def white(u,v):return blue(u,.824+.134*v)
def grain(u,v):return bark(v,u)
def trim(u,v):return bark(.07+.081*v,u)
def railuv(u,v):return bark(.12+.25*u,v)
def sienna(u,v):return fruit(u,.81+v*.14)
def stemuv(u,v):return foliage(u,.24+v*.15)
def horizontalrail(name,p,w,h,mat,rot,uv,prof=None):
    return rail(name,p,w,h,prof or [(0,0),(0,.048),(.002,.052),(.017,.052),(.022,.047),(.025,0)],mat,uv,rot)
def press():
    turn=Q(Z,pi)
    for k,x in enumerate([-.09,-1,-1.91]):
        q=V((x,8.398,1.87))
        horizontalrail('Etching • oak frame',q,.806,1.314,wood,turn,trim)
        horizontalrail('Etching • filet',q,.806,1.314,brass,turn,plain,[(.018,.047),(.018,.052),(.021,.052),(.021,.046)])
        box('Etching • mount',q-Y*.022,(.781,.026,1.264),porcelain)
        # Inside wall stand-off and chamfer on the mount
        horizontalrail('Etching • mat',q,.769,1.282,porcelain,turn,plain,[(0,.029),(0,.045),(.047,.045),(.053,.038),(.053,.029)])
        artcard('Etching • print %d'%k,q-Y*.036,.675,1.182,wood,prints[k],turn)
def body(loc,tw,depth,top,s,n):
    # loc is horizontal centre; local front is +Y.
    turn=Q(Z,0 if s>0 else pi)
    def C(x,y,z):return loc+turn@V((x,y,z))
    for i in [-1,1]:
        for j in [-1,1]:
            p=C(i*(tw*.5-.165),j*(depth*.5-.10),0)
            lathe('Credenza • foot',p,[(.038,0),(.041,.033),(.058,.163)],dark,10)
            lathe('Credenza • tip',p,[(.039,0),(.041,.022)],brass,10)
    if tw>2:
        for j in [-1,1]:lathe('Credenza • support',C(0,j*(depth*.5-.11),0),[(.04,0),(.051,.16)],dark,8)
    panel('Credenza • shadow line',C(0,0,.149),tw-.116,depth-.082,.073,dark,.073,.004,n=4)
    panel('Credenza • case',C(0,-.019,top*.5+.06),tw-.024,depth-.061,top-.224,wood,.067,.004,grain,turn,strip,n=5)
    panel('Credenza • plinth',C(0,0,.18),tw-.013,depth-.014,.046,wood,.057,.004,grain,turn,strip,n=4)
    panel('Credenza • reveal',C(0,0,top-.059),tw-.051,depth-.035,.025,brass,.046,.003,n=4)
    panel('BuffetTop' if s<0 else 'TeaTop',C(0,0,top-.025),tw,depth,.05,wood,.058,.005,grain,turn,strip,n=5)
    pitch=(tw-.135)/n
    for j in range(n):
        x=(j+.5-n*.5)*pitch
        h=top-.278
        p=C(x,depth*.5-.041,.207+h*.5)
        w=pitch-.008
        box('Credenza • shadow',p-turn@Y*.006,(w+.006,.019,h+.007),dark,turn=turn)
        # Two tambour doors flank satin fronts. Keep a low-amplitude roundover in the silhouette
        if j in (0,n-1):
            box('Credenza • backing',p+turn@Y*.011,(w,.032,h),wood,bark,turn,.002)
            vs=[];fs=[];st=[]
            for i in range(16):
                left=(i-8)*w/16
                d=w/16
                for l in range(5):
                    a=pi*l/4
                    u=left+.5*d*(1-cos(a))
                    for v in [-.5,.5]:
                        vs.append(p+turn@V((u,.025+.013*sin(a),h*v)))
                    if l==4:continue
                    k=len(vs)-2
                    fs.append((k,k+1,k+3,k+2))
                    st.append([bark((i+(l+vx)*.25)/16,vy) for vx,vy in [(0,0),(0,1),(1,1),(1,0)]])
            mesh('Credenza • fluted door',vs,fs,st,wood,True,True)
            z=.036
        else:
            box('Credenza • face',p+turn@Y*.017,(w,.036,h),paint,plain,turn,.005)
            z=.035
        pillar=1 if j%2==0 else -1
        if n%2 and j==n//2:pillar=0
        handle=p+turn@V((pillar*(w*.5-.054),z,.101))
        tube('Credenza • rose',[handle+turn@(Y*t) for t in [-.01,.003,.013,.016,.021]],[.019,.019,.010,.023,.023],brass,14)
def strip(u,v):return bark(.052+v*.1,u)
def books():
    pos=V((-1.832,8.15,.92))
    for i,(m,uv,a) in enumerate([(wood,teal,-.14),(wood,sienna,-.06),(wood,glaze,.15)]):
        q=Q(Z,a)
        l=.352-.021*i
        b=.231-.014*i
        loc=pos+V((i*.008,-i*.01,i*.041))
        for z in [.002,.039]:
            panel('Journal • cover',loc+Z*z,l,b,.004,m,.006,.0008,uv,q,n=2)
        box('Journal • pages',loc+.020*Z,(l-.018,b-.008,.035),porcelain,turn=q,bevel=.002)
        box('Journal • spine',loc+q@V((0,-b/2+.004,.021)),(l,.01,.037),m,uv,q,.002)
        for k in [-1,1]:
            box('Journal • gold leaf',loc+q@V((k*(l*.5-.029),-b*.5-.0008,.02)),(.007,.002,.034),brass,turn=q)
    # Bronze fruit bookend, not a loose floating item
    loc=pos+Z*.123
    lathe('Journal • weight',loc,[(.051,0),(.052,.007),(.041,.014),(.035,.02),(.01,.024)],brass,18)
    lathe('Journal • bead',loc,[(.015,.02),(.027,.042),(.022,.058),(.012,.067),(.008,.069)],kiln,18,sienna)
def lamplight():
    o=V((-2.29,8.12,.92))
    lathe('Table lamp • pedestal',o,[(.081,0),(.093,.006),(.094,.021),(.09,.037),(.058,.043)],brass,26)
    lathe('Table lamp • urn',o,[(.067,.04),(.091,.072),(.103,.113),(.097,.171),(.067,.202),(.044,.221),(.027,.253),(.031,.265)],kiln,32,blue,lambda i,t:.0034*cos(16*t))
    lathe('Table lamp • post',o,[(.032,.264),(.016,.274),(.010,.4),(.02,.418)],brass,16)
    # Turned shade and folded rim, with top/rear inspection fully enclosed
    lathe('Table lamp • gossamer',o,[(.183,.319),(.179,.334),(.132,.499),(.13,.504)],lamp,72,linen,lambda i,t:.005*cos(36*t))
    for r,z in [(.128,.504),(.182,.319)]:
        lathe('Table lamp • edge',o,[(r+.001,z-.004),(r+.005,z),(r+.005,z+.004),(r,z+.007)],brass,32,cap=False)
    lathe('Table lamp • button',o,[(.026,.501),(.026,.509),(.011,.523),(.007,.54)],brass,14)
press()
body(V((-1.015,8.13,0)),3.410,.54,.92,-1,6)
body(V((2.76,2.87,0)),1.54,.50,.93,1,3)
books()
lamplight()

