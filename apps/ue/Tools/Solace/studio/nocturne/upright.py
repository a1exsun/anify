"""Estuary upright. Eighty-eight keys, three pedals, brass lamps and a bound score."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Nocturne')
img=out/'T_SolaceS9Estuary.png'
wood=material('MI_S9Estuary',rough=.43,texture=img)
pages=material('MI_S9EstuaryMatte',rough=.8,texture=img,dual=True)
brass=material('MI_Brass',(.79,.54,.24),.33,1)
lamp=material('MI_LampGlow',(.89,.76,.61),glow=[1,.89,.71,1.55])
score=sprite(0,0,736,512);teak=sprite(768,0,224,512);printuv=sprite(0,544,544,448)
cognac=sprite(576,544,416,208);title=sprite(576,784,416,84)
ebony,bone,red,pine=[sprite(576+i*112,900,80,92) for i in range(4)]
def stripe(u,v):return teak(.162+.124*v,u)
def grain(u,v):return teak(v,u)
def stock(tag,p,d,uv,b=.002):return box(tag,p,d,wood,uv,bevel=b)
cx=5.466
def instrument():
    stock('Body',(cx,-2.265,.654),(2.083,.412,1.139),teak,.007)
    for s in [-1,1]:
        x=cx+s*.988
        stock('Skid',(x,-2.285,.06),(.123,.242,.089),ebony,.005)
        for y in [-2.331,-2.208]:
            lathe('Trolley',(x,y,0),[(.039,0),(.039,.022)],brass,14)
        stock('Cheek',(x,-2.24,.700),(.103,.426,1.065),teak,.011)
        stock('End cheek',(x,-1.906,.768),(.151,.24,.121),teak,.011)
        z=.0175 if s>0 else 0.
        lathe('Toe cap',(x,-1.885,z),[(.056,0),(.063,.012),(.059,.062)],brass,16)
        lathe('Console leg',(x,-1.885,0),[(.048,z+.059),(.063,.094),(.063,.131),(.051,.168),(.041,.414),(.06,.562),(.071,.613),(.069,.677)],wood,14,teak)
        for h,r in [(.125,.064),(.597,.072)]:
            lathe('Foot ring',(x,-1.885,h),[(r,0),(r+.001,.009),(r,.014)],brass,16)
        # Sinuous cheek brackets
        tube('Curved bracket',[(x,-1.885,.47),(x,-1.923,.548),(x,-2.032,.602),(x,-2.122,.644)],.037,wood,10,stripe)
        for h in [.327,1.064]:
            w=.295 if h>1 else .756
            xmid=cx+s*(.761 if h>1 else .512)
            rail('Inset',(xmid,-2.061,h),w,.265 if h>1 else .345,[(0,0),(0,.011),(.009,.016),(.019,.015),(.025,.001)],wood,stripe)
    panel('PianoTop',(cx,-2.262,1.235),2.152,.454,.040,wood,.027,.006,grain,n=3)
    stock('Key bed',(cx,-1.974,.703),(2.164,.388,.067),grain,.006)
    stock('Fallboard',(cx,-2.036,.856),(1.87,.041,.103),grain,.004)
    box('Hinge',(cx,-2.012,.903),(1.716,.009,.012),brass)
    box('Estuary',(cx,-2.015,.862),(.322,.004,.065),wood,title)
    stock('Felt',(cx,-2.020,.785),(1.42,.023,.059),red,.001)
    width=.0263;left=cx-26*width
    nw=nb=0
    for pitch in range(21,109):
        if pitch%12 in (1,3,6,8,10):
            dx={1:-.0027,3:.0027,6:-.003,8:0,10:.003}[pitch%12]
            stock('Black key %02d'%pitch,(left+nw*width+dx,-1.948,.807),(.0155,.125,.032),ebony,.0016)
            nb+=1
        else:
            stock('Ivory %02d'%pitch,(left+(nw+.5)*width,-1.903,.764),(width-.0013,.214,.055),bone,.0012)
            nw+=1
    assert (nw,nb)==(52,36)
    for s in [-1,1]:
        stock('Key stop',(cx+s*.801,-1.91,.777),(.228,.246,.083),teak,.007)
        box('Cheek bead',(cx+s*.801,-1.924,.819),(.162,.012,.005),brass)
    stock('Pedal chest',(cx,-2.041,.161),(.53,.121,.139),teak,.004)
    rail('Toe panel',(cx,-1.982,.161),.473,.11,[(0,0),(0,.004),(.008,.004),(.009,0)],brass)
    for k in range(3):
        x=cx+(k-1)*.128
        tube('Pedal arm',[(x,-2.015,.117),(x,-1.95,.128),(x,-1.906,.109),(x,-1.835,.11)],.016,brass,9)
        panel('Pedal',(x,-1.85,.114),.056,.126,.019,brass,.024,.003,n=3)
def book():
    panel('Music rail',(cx,-1.994,.933),.654,.144,.028,wood,.012,.004,grain,n=3)
    q=Q(X,.187)
    c=V((cx,-1.981,1.085))
    def P(x,y,z):return c+q@V((x,y,z))
    box('Folio',P(0,-.006,0),(.469,.016,.285),wood,pine,q,.004)
    for side in [-1,1]:
        box('Leaves',P(.112*side,.011,0),(.221,.019,.278),pages,bone,q,.001)
        vs=[];fs=[];uv=[]
        for i in range(11):
            t=i/10
            for v in [0,1]:
                vs.append(P(.222*t*side,.0194+.013*sin(pi*t)**.85,(v-.5)*.276))
                uv.append(score(.5+side*.5*t,v))
            if i:
                k=i*2
                f=(k-2,k-1,k+1,k)
                fs.append(f if side>0 else f[::-1])
        mesh('Score',vs,fs,uv,pages)
        tube('Clip',[P(side*.208,.036,-.139),P(side*.181,.039,-.08),P(side*.168,.029,-.073)],.0028,brass,7)
        tube('Clip pin',[P(side*.208,.036,-.139),P(side*.208,.032,-.163),P(side*.208,.009,-.163)],.004,brass,7)
def bench():
    y=-1.235
    for s in [-1,1]:
        for t in [-1,1]:
            p=(5.47+.388*s,y+t*.14,.0175)
            lathe('Bench shoe',p,[(.035,0),(.036,.031)],brass,12)
            lathe('Bench leg',p,[(.034,.026),(.04,.247),(.036,.263),(.047,.285),(.048,.358)],wood,12,teak)
    panel('Bench rail',(5.47,y,.356),.925,.41,.081,wood,.042,.007,grain,n=3)
    panel('Padded seat',(5.47,y,.439),.94,.43,.102,pages,.064,.029,cognac,n=4)
    for i in range(5):
        for j in [-1,1]:
            lathe('Stud',(5.47+.168*(i-2),y+.08*j,.489),[(.01,0),(.008,.004)],wood,10,teak)
    for j in [-1,1]:
        x=5.47+.456*j
        tube('Height dial',[(x,y,.358),(x+.013*j,y,.358)],.032,brass,16)
instrument();book();bench()

