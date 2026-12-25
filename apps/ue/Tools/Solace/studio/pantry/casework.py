"""Kitchen • Reed cabinet bank / limestone top / celadon glaze"""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Pantry')
src=out/'T_SolaceReed.png'
tile=material('MI_S9Reed',texture=src,rough=.45)
glass=material('MI_S9Flute',texture=src,rough=.275)
sage=material('MI_KitchenSage',(.45,.60,.52),.46)
bronze=material('MI_Brass',(.86,.66,.3),.28,1.)
dark=material('MI_WalnutDark',(.29,.18,.11),.72)
tape=material('MI_LampGlow',(1,.86,.62),.4,glow=(1,.86,.62,2.196))
reed=[sprite(320*i,0,288,608) for i in range(2)]
ash=sprite(640,0,352,608)
bisque=sprite(0,640,640,352)
stone=sprite(672,640,320,352)
def cross(u,v):return ash(v,u)
def granite(u,v):return stone(.006+.988*u,.02+.67*v)
# Both sides of the quartz break are actual horizontal surfaces, with fully modelled returns.
def Work():
    carved('Countertop_trough',[
        (.70,3.58,-2.5,-1.856,.8885),(.70,3.58,-2.5,-1.856,.9275),
        (.703,3.577,-2.499,-1.859,.9315),(1.517,2.123,-2.347,-1.979,.9315),
        (1.519,2.121,-2.345,-1.981,.9295),(1.519,2.121,-2.345,-1.981,.8865),
        (.702,3.578,-2.500,-1.858,.8865)],tile,granite)
    extent('ReturnTop_mitre',(2.968,-1.854,.8865),(3.58,.686,.9315),tile,lambda u,v:granite(v,1-u),.003)
    extent('Countertop_backstop',(.70,-2.483,.9315),(3.56,-2.449,.99),tile,stone,.003)
    extent('ReturnTop_backstop',(3.544,-2.449,.9315),(3.58,.028,.99),tile,stone,.003)
    extent('ReturnTop_oak lip',(2.99,-1.855,.861),(3.58,.68,.8865),tile,cross,.002)
    # Keep the sink cut open in the sublayer as well
    carved('Countertop_oak edge',[(.70,3.58,-2.49,-1.876,.861),(.70,3.58,-2.49,-1.876,.8865),
        (1.51,2.13,-2.356,-1.97,.8865),(1.51,2.13,-2.356,-1.97,.861)],tile,cross)
def TileWall():
    extent('Splash_grout',(.688,-2.497,.932),(3.57,-2.469,1.582),dark)
    extent('Splash_grout return',(3.568,-2.476,.932),(3.591,.026,1.586),dark)
    for i in range(3):
        a,b=.689+.96*i,.689+.96*(i+1)
        v=(lambda s,t:bisque(1-s,t)) if i==1 else bisque
        artcard('Splash_back '+str(i),((a+b)*.5,-2.466,1.282),b-a,.604,tile,v)
        a,b=-2.467+.832*i,-2.467+.832*(i+1)
        artcard('Splash_return '+str(i),(3.564,(a+b)*.5,1.282),b-a,.604,tile,v,horizontal)
    extent('Splash_nib',(.684,-2.489,.931),(.693,-2.463,1.58),bronze,bevel=.001)
    extent('Splash_cornice',(.688,-2.49,1.564),(3.56,-2.455,1.592),tile,cross,.002)
def pull(o,q,vertical=False,width=.145):
    far=Z if vertical else X
    def P(x,y):return o+q@(x*far+y*Y)
    for s in [-1,1]:
        x=s*width/2
        tube('Cast escutcheon',[P(x,-.0003),P(x,.003),P(x,.006),P(x,.009)],[.016,.016,.012,.008],bronze,10)
    points=[(-width/2,.005),(-width/2,.017),(-width/2+.003,.024),(-width/2+.009,.03),(-width/2+.018,.0315),
        (width/2-.018,.0315),(width/2-.009,.03),(width/2-.003,.024),(width/2,.017),(width/2,.005)]
    tube('Bow pull',[P(x,y) for x,y in points],[.0065,.0065,.006,.006,.0075,.0075,.006,.006,.0065,.0065],bronze,8)
def upper():
    # Tall painted surrounds, radiused interior cut-outs and a dark reveal.
    extent('Carcase_wall',(.706,-2.492,1.569),(2.986,-2.119,2.708),dark,bevel=.002)
    extent('Gable_west',(.691,-2.49,1.57),(.709,-2.094,2.712),tile,ash,.0025)
    extent('Gable_east',(2.985,-2.49,1.57),(3.005,-2.094,2.712),tile,ash,.0025)
    extent('Cornice_crown',(.685,-2.484,2.7),(3.01,-2.069,2.729),tile,cross,.003)
    extent('Cornice_bead',(.69,-2.482,2.725),(3.006,-2.079,2.744),sage,bevel=.002)
    extent('Strip_rail',(.69,-2.455,1.557),(3,-2.09,1.578),tile,cross,.002)
    extent('Strip_brass',(.705,-2.191,1.549),(2.99,-2.13,1.562),bronze,bevel=.001)
    for i in range(4):
        x=.995+.57*i
        p=V((x,-2.1194,2.14))
        extent('Strip_light '+str(i),(x-.280,-2.176,1.548),(x+.280,-2.144,1.554),tape)
        center=i in (1,2)
        ref='Nori '+str(i)
        reveal(ref+' frame',p,.562,1.113,[(0,0,.006),(0,.028,.006),(.004,.032,.006),(.042,.032,.077),(.046,.029,.08),(.051,.020,.082),(.055,.019,.085),(.055,.013,.085),(.055,0,.085)],sage)
        # A smaller dark return, kept inside the filleted opening
        box(ref+' core',p+.006*Y,(.495,.014,1.061),sage,bevel=.001)
        if center:
            artcard(ref+' ribbed',p+.0135*Y,.475,1.02,glass,reed[i-1])
            reveal(ref+' inlay',p,.562,1.113,[(.051,.015,.082),(.051,.019,.082),(.054,.020,.084),(.058,.018,.084),(.058,.013,.084)],tile,cross)
        else:
            reveal(ref+' reed',p,.562,1.113,[(.056,.011,.085),(.056,.021,.085),(.067,.025,.077),(.071,.02,.072),(.071,.01,.072)],sage)
        pull(p+.032*Y+X*(.259 if i%2==0 else -.259)-Z*.358,Q(),True,.182)
def lower(p,w,h,turn,wood,pullX=0,pullZ=None):
    ma=tile if wood else sage
    st=ash if wood else plain
    if h>.24:
        reveal('Lower rail',p,w,h,[(0,0,.004),(0,.024,.004),(.003,.027,.005),(.038,.027,.017),(.047,.019,.023),(.048,0,.024)],ma,st,turn)
        box('Raised panel',p+turn@(.008*Y),(w-.067,.020,h-.067),ma,st,turn,.002)
    else:
        box('Shallow drawer',p+turn@(.013*Y),(w,.028,h),ma,cross if wood else plain,turn,.002)
    pull(p+turn@(X*pullX+Y*.027+Z*((h*.5-.022 if h>.24 else 0) if pullZ==None else pullZ)),turn,abs(pullX)>.01,.17)
def frames():
    extent('Plinth',(.755,-2.45,0),(3.522,-1.99,.11),dark)
    extent('Plinth_side',(3.1245,-2.,0),(3.5515,.67,.11),dark)
    extent('Cabinet_sink',(.72,-2.488,.1),(3.55,-1.90,.734),dark)
    extent('Cabinet_rail',(.72,-1.949,.73),(3.55,-1.901,.869),dark)
    extent('Cabinet_side',(2.995,-1.9,.10),(3.585,.683,.87),dark)
    extent('Cabinet_endcap',(.701,-2.477,.094),(.725,-1.876,.866),tile,ash,.002)
    extent('Cabinet_sidecap',(2.965,.668,.096),(3.575,.685,.866),tile,ash,.002)
    for i in range(4):
        x=.999+.559*i
        if i in (1,2):
            lower(V((x,-1.901,.4805)),.553,.751,Q(),False,.255 if i==1 else -.255,.226)
        else:
            for a,b in [(.105,.392),(.398,.679),(.685,.856)]:lower(V((x,-1.901,(a+b)/2)),.553,b-a,Q(),False)
    for i in range(4):
        y=-1.535+.631*i
        if i in (1,2):
            for a,b in [(.105,.431),(.437,.701),(.707,.856)]:lower(V((2.996,y,(a+b)/2)),.622,b-a,horizontal,True)
        else:lower(V((2.996,y,.4805)),.622,.751,horizontal,True)
Work()
TileWall()
upper()
frames()
save(out,'Pantry')
if '--preview' in sys.argv:
    studio((2,-2,1.4),1)
    light((1.75,-2.11,1.54),(1.79,-2.28,.924),8,.9)
    photo(out/'pantry.png',(-1.1,3.9,2.36),(2.01,-1.53,1.398),lens=56,res=(1056,844),samples=10)
    photo(out/'reed.png',(1.55,-.10,1.937),(1.81,-2.11,2.015),lens=46,res=(1140,898),samples=10)

