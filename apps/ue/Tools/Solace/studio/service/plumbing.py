"""The Breakfast Collection • Vol. 1. Undermount bowl, deck hardware, induction hob, cocotte."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Service')
img=out/'T_SolaceBreakfast.png'
kiln=material('MI_S9Breakfast',rough=.385,texture=img)
screen=material('MI_S9DarkGlass',rough=.65,texture=img)
matte=material('MI_S9Twill',rough=.84,texture=img,dual=True)
steel=material('MI_KitchenSteel',(.725,.735,.72),.36,1.)
brass=material('MI_Brass',(.86,.66,.30),.28,1.)
black=material('MI_BlackMetal',(.084,.08,.06),.35,.6)
walnut=material('MI_WalnutDark',(.31,.18,.12),.68)
sage=material('MI_SageWall',(.35,.54,.46),.8)
tape=material('MI_LampGlow',(1,.86,.62),glow=(1,.86,.62,2.196))
oven=sprite(0,256,736,416)
red=sprite(768,256,224,416)
wave=sprite(0,704,352,288)
napkin=sprite(384,704,288,288)
label=[sprite(256*i,0,224,224) for i in range(4)]
citrus=sprite(704,704,288,96)
leaf=sprite(704,832,288,48)
oak=sprite(704,912,288,80)
def bone(u,v):return wave(u,.32+.12*v)
def blue(u,v):return wave(u,.954+.04*v)
def maple(u,v):return oak(v,u)
def orient(u,v):return oven(v,u)
def chip(name,p,r,t,h,m,uv=plain,count=24):
    return lathe(name,p,[(r,t),(r,t+h)],m,count,uv)
def swept(name,o,plane,profile,m,n=16,cap=True):
    # lathed metalwork aligned with the given axis
    T=Z.rotation_difference(V(plane).normalized())
    return rings(name,[[V(o)+T@V((r*cos(tau*i/n),r*sin(tau*i/n),z)) for i in range(n)] for r,z in profile],m,cap=cap)
def plumbing():
    # Roll a steel flange out over the cutout on a single continuous surface.
    origin=V((1.82,-2.163,.9315))
    profile=[(.266,.144,-.176,.052),(.284,.158,-.163,.04),(.297,.178,-.013,.036),(.30,.18,0,.027),(.314,.194,0,.022),(.314,.194,.003,.022),(.311,.191,.006,.022),(.292,.172,.006,.035),(.289,.169,.003,.035),(.281,.16,-.116,.038),(.275,.154,-.145,.045),(.265,.144,-.157,.048),(.247,.126,-.163,.054)]
    rows=[[origin+V((x,y,z)) for x,y in rounded(a,b,r,6)] for a,b,z,r in profile]
    rings('Basin • folded steel',rows,steel)
    p=origin+.051*X-.041*Y-.163*Z
    lathe('Basin • collar',p,[(.049,-.0006),(.049,.0004),(.042,.002),(.032,.002),(.029,.0005)],steel,28)
    chip('Basin • strainer shadow',p,.029,.00038,.00064,black)
    chip('Basin • strainer',p,.019,.0009,.0014,steel)
    for j in range(8):
        angle=j*pi/4
        box('Basin • slots',p+.024*V((cos(angle),sin(angle),0))+.0012*Z,(.011,.003,.0015),steel,turn=Q(Z,angle))
    t=V((1.82,-2.4,.9315))
    lathe('Basin • mixer',t,[(.033,0),(.033,.004),(.031,.01),(.024,.015),(.024,.115),(.021,.119),(.021,.13),(.017,.131)],brass,24)
    arc=[t+V((0,0,.13)),t+V((0,0,.265))]+[t+V((0,.099-.099*cos(i*pi/16),.273+.099*sin(i*pi/16))) for i in range(17)]+[t+V((0,.198,.253))]
    tube('Basin • swan',arc,.013,brass,12)
    q=arc[-1]
    lathe('Basin • spout',q,[(.016,-.048),(.017,-.046),(.017,-.002),(.015,.005)],brass,16)
    chip('Basin • aerator',q,.014,-.05,.006,steel,plain,16)
    chip('Basin • nozzle',q,.010,-.0505,.001,black,plain,14)
    swept('Basin • junction',t+Z*.075,X,[(.021,0),(.021,.035),(.017,.038),(.016,.05),(.021,.051),(.021,.065),(.019,.068)],brass)
    tube('Basin • lever',[t+V((.057,.004,.087)),t+V((.057,.052,.171)),t+V((.057,.053,.175))],[.005,.0065,.005],brass,10)
    # Salt glaze pump bottle
    p=V((2.216,-2.365,.9315))
    lathe('Basin • pump flask',p,[(.038,0),(.042,.005),(.042,.081),(.038,.093),(.017,.113),(.015,.118)],kiln,18,wave)
    lathe('Basin • plunger',p,[(.016,.116),(.016,.133),(.006,.133),(.006,.145),(.015,.146),(.014,.152)],brass,14)
    tube('Basin • dispense',[p+Z*.149,p+Y*.042+Z*.149,p+Y*.045+Z*.145],.004,brass,6)
def hob():
    # dot ceramic plate, machined brass rim, handles with light slots
    p=V((3.266,-.878,.9315))
    panel('Hob • inset',p+.0067*Z,.45,.762,.0134,black,.028,.0025,n=5)
    panel('Hob • induction',p+.014*Z,.444,.755,.002,screen,.026,.0007,orient,n=5)
    o=p+V((.023,.18,.015))
    lathe('Hob • marmalade',o,[(.09,0),(.102,.002),(.111,.008),(.118,.021),(.122,.054),(.124,.108),(.127,.12),(.127,.127)],kiln,40,red)
    lathe('Hob • seating',o,[(.127,.126),(.128,.127),(.128,.13),(.126,.133)],black,36)
    lathe('Hob • lid',o,[(.126,.132),(.13,.133),(.130,.138),(.127,.142),(.117,.144),(.114,.15),(.098,.156),(.091,.155),(.086,.159),(.079,.159),(.074,.164),(.06,.167),(.028,.17)],kiln,40,lambda u,v:red(u,.53+.4*v))
    lathe('Hob • knob',o,[(.022,.169),(.022,.173),(.015,.175),(.012,.19),(.024,.2),(.025,.205),(.024,.209),(.021,.21)],brass,20)
    for sign in [-1,1]:
        s=sign*V((.41,.912,0))
        a=V((s.y,-s.x,0))
        path=[o+s*z+a*h+Z*w for z,h,w in [(.108,-.036,.097),(.15,-.043,.112),(.166,-.04,.115),(.17,-.033,.116),(.17,.033,.116),(.166,.040,.115),(.15,.043,.112),(.108,.036,.097)]]
        tube('Hob • lug',path,[.012,.011,.01,.01,.01,.01,.011,.012],kiln,8,lambda u,v:red(u,.38+v*.33))
plumbing()
hob()

