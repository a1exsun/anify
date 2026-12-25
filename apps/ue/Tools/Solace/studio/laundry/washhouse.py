"""Shoal • flush wash and dry pair, folding station and slop sink."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Laundry')
img=out/'T_SolaceS9Spin.png'
m=material('MI_S9Spin',rough=.54,texture=img)
glass=material('MI_S9SpinGloss',rough=.26,texture=img)
steel=material('MI_KitchenSteel',(.72,.74,.73),.36,1)
brass=material('MI_Brass',(.80,.61,.36),.32,1)
drum=sprite(0,0,480,480)
display=sprite(512,0,480,224)
brand=sprite(512,256,480,224)
stone=sprite(0,512,480,224)
flute=sprite(512,512,480,224)
milk,dryer,sage,black,teal,night,straw,wood=[sprite(i%4*256,768+i//4*128,224,96) for i in range(8)]
up=Q(X,-pi/2)
def loader(x,dry):
    # Coordinate frame X,Z face the room at +Y
    def P(a,y,z):return V((x+a,-1.82+y,z))
    def drumturn(name,a,h,profile,ma,uv=plain,n=48,top=None,cap=True):
        if cap:o=roundtop(name,(0,0,0),profile,ma,n,uv,top=top)
        else:o=lathe(name,(0,0,0),profile,ma,n,uv,cap=False)
        for v in o.data.vertices:v.co=P(a,0,h)+up @ v.co
        o.data.update()
        return o
    for i in (-1,1):
        for j in (0,.501):
            lathe('Rubber foot',P(.261*i,-.073-j,.006),[(.036,0),(.036,.036)],m,10,black)
    panel('Wash housing',P(0,-.318,.456),.69,.636,.86,m,.027,.012,milk,n=4)
    panel('Control fascia',P(0,.006,.772),.686,.183,.021,m,.019,.006,milk,up,n=3)
    panel('Plinth',P(0,.002,.082),.679,.077,.019,m,.009,.004,milk,up,n=2)
    panel('Panel',P(.176,.017,.776),.29,.131,.014,glass,.015,.003,lambda u,v:(dryer if dry else display)(u,1-v),up,black,n=3)
    panel('Soap drawer',P(-.241,.017,.774),.166,.096,.017,m,.01,.005,lambda u,v:brand(u,1-v),up,milk,n=3)
    box('Drawer reveal',P(-.241,.019,.715),(.155,.013,.009),m,black,bevel=.002)
    drumturn('Dial',-.068,.775,[(.069,.016),(.068,.024),(.058,.029),(.057,.047),(.054,.051)],steel,n=26)
    drumturn('Dial top',-.068,.775,[(.051,.05),(.049,.055)],m,milk if dry else black,26)
    for i in range(9):
        a=(-4+i)*pi/6
        box('Dial detent',P(-.068+.078*sin(a),.0168,.775+.078*cos(a)),(.005,.0024,.009),m,black,Q(Y,a))
    box('Pointer',P(-.068,.056,.81),(.004,.003,.018),m,black if dry else milk)
    # Neutral bezel with deep rolled black rubber, concavity and actual latch break.
    drumturn('Bezel',0,.40,[(.259,-.006),(.264,.012),(.26,.024),(.245,.044),(.217,.047),(.215,.02),(.234,.011),(.24,-.004),(.259,-.006)],steel,cap=False)
    drumturn('Seal',0,.40,[(.228,.019),(.225,.046),(.219,.053),(.205,.054),(.183,.035),(.167,.036),(.163,.012),(.166,.003),(.228,.019)],m,black,cap=False)
    drumturn('Glass',0,.40,[(.184,.012),(.178,.034),(.177,.039)],glass,lambda u,v:drum(1-u if dry else u,1-v),48)
    drumturn('Chamfer',0,.40,[(.229,.044),(.226,.049),(.223,.047)],brass,cap=False)
    panel('Handle',P(.234,.048,.40),.033,.134,.023,glass,.015,.006,black,up,n=3)
    if not dry:drumturn('Service hatch',.256,.17,[(.06,-.005),(.06,.006),(.058,.007)],m,milk,20)
    else:
        for i in range(4):box('Air slot',P(.227,.011,.064+i*.012),(.172,.004,.005),m,night)
loader(9.845,False)
loader(10.542,True)
# Continuous deck and a dropped utility sink
carved('LaundryTop',[(9.476,12.395,-2.498,-1.77,.895),(9.476,12.395,-2.498,-1.77,.945),(9.481,12.39,-2.493,-1.775,.95),(11.206,12.064,-2.345,-1.929,.95),(11.21,12.06,-2.341,-1.933,.946),(11.21,12.06,-2.341,-1.933,.89),(9.481,12.39,-2.493,-1.775,.89)],m,stone)
extent('Upstand',(9.48,-2.499,.95),(12.39,-2.47,1.028),m,stone,.005)
p=V((11.635,-2.137,.95))
prof=[(.386,.165,-.204,.049),(.414,.19,-.179,.035),(.424,.201,-.0001,.024),(.445,.223,-.0001,.015),(.445,.223,.007,.015),(.44,.218,.011,.015),(.421,.201,.011,.024),(.414,.195,.004,.027),(.401,.184,-.15,.04),(.386,.168,-.185,.055),(.353,.147,-.193,.066)]
rings('LaundryBasin',[[p+V((x,y,z)) for x,y in rounded(a,b,r,5)] for a,b,z,r in prof],steel)
o=p+V((-.093,-.023,-.193))
lathe('Collar',o,[(.051,-.0002),(.05,.001),(.033,.003),(.032,.001)],steel,24)
lathe('Drain',o,[(.031,.0008),(.031,.0012)],m,24,black)
lathe('Stopper',o,[(.023,.0011),(.022,.0032)],steel,20)
o=V((11.592,-2.413,.95))
lathe('Faucet',o,[(.042,0),(.042,.009),(.031,.014),(.029,.143),(.02,.148)],brass,22)
tube('Spout',[o+.14*Z,o+.27*Z]+[o+Y*(.098-.098*cos(pi*j/12))+Z*(.27+.098*sin(pi*j/12)) for j in range(1,13)]+[o+.196*Y+.247*Z],.017,brass,14)
lathe('Aerator',o+.196*Y,[(.021,.205),(.022,.247),(.018,.254)],steel,16)
tube('Mixer',[o+.09*Z,o+.066*X+.09*Z],.019,steel,16)
tube('Lever',[o+.057*X+.09*Z,o+.057*X+.159*Z+.06*Y],.009,steel,12)
# An end cheek transfers load down to tile past the skirting.
box('Support',(9.491,-2.129,.487),(.011,.67,.807),m,wood)
box('End shim',(9.491,-2.129,.046),(.011,.67,.08),m,wood)
# Recess under basin
extent('Recess',(10.955,-2.448,.006),(12.34,-1.829,.111),m,wood)
extent('Base',(10.91,-2.46,.1),(12.383,-1.805,.716),m,night)
for x in (10.936,12.356):
    box('Gable',(x,-2.133,.8),(.052,.651,.181),m,wood)
for i in range(3):
    x=11.153+.493*i
    panel('Leaf panel',(x,-1.795,.494),.486,.78,.044,m,.016,.003,sage,up,n=2)
    panel('Reed panel',(x,-1.772,.494),.421,.71,.009,m,.009,.002,flute,up,night,n=2)
    tube('Cup pull',[(x+a,-1.769+d,.775) for a,d in [(-.078,-.004),(-.078,.029),(-.069,.038),(.069,.038),(.078,.029),(.078,-.004)]],.008,brass,8)
extent('Tower • foot',(11.86,-1.71,.006),(12.34,.39,.1),m,wood)
extent('Tower • body',(11.844,-1.756,.088),(12.382,.444,2.65),m,night,.006)
extent('Tower • cap',(11.807,-1.757,2.648),(12.38,.447,2.7),m,wood,.007)
face=Q(Z,pi/2)@up
for i in range(4):
    y=-1.478+.548*i
    for z,d,uv in [(1.012,1.815,sage),(2.288,.713,flute)]:
        panel('Tower • frame',(11.831,y,z),.54,d,.047,m,.012,.003,teal,face,n=2)
        panel('Tower • inset',(11.805,y,z),.463,d-.078,.012,m,.006,.002,uv,face,night,n=2)
    tube('Handle',[(11.813-x,y+(.182 if i%2==0 else -.182),1.09+h) for x,h in [(0,-.125),(.031,-.125),(.042,-.11),(.042,.11),(.031,.125),(0,.125)]],.01,brass,9)
# Continental shelf with housed diffuser, support braces and counter-clearance
extent('LaundryShelf',(9.487,-2.494,1.918),(12.289,-2.094,1.9845),m,wood,.008)
extent('Channel',(9.56,-2.235,1.907),(12.108,-2.18,1.92),steel,plain,.003)
glow=material('MI_LampGlow',(1,.86,.62),glow=(1,.86,.62,2.196))
extent('Strip',(9.573,-2.226,1.899),(12.091,-2.192,1.909),glow,plain,.002)
for x in (9.631,10.902,12.035):
    tube('Bracket',[(x,-2.491,1.919),(x,-2.482,1.685),(x,-2.256,1.917)],.014,brass,9)
    box('Wall shoe',(x,-2.488,1.781),(.055,.025,.276),m,wood,bevel=.005)
save(out,'Laundry')
if '--preview' in sys.argv:
    studio((10.85,-2,1),1.18)
    light((10.4,-.5,1.95),(10.5,-2,.75),72,1)
    photo(out/'load.png',(10.94,1.36,1.606),(10.923,-2,1.118),32,(826,665),9)
    photo(out/'dial.png',(10.09,-.92,.883),(10.365,-1.79,.544),35,(775,693),11)

