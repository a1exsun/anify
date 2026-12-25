"""East entrance, matched quartered cedar, teal fan medallion, luggage rails."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Threshold')
m=material('MI_S9Cedar',rough=.49,texture=out/'T_SolaceS9Cedar.png')
g=material('MI_Brass',(.78,.57,.29),.32,1)
b=material('MI_BlackMetal',(.115,.13,.134),.33,.71)
book=sprite(0,0,480,992)
wood=sprite(512,0,224,992)
jade=sprite(768,0,224,480)
cush=sprite(768,512,224,224)
hide=sprite(768,768,224,224)
def fluted(i=0):return lambda u,v:wood((i%5)*.106+.46*u,v)
def pin(n,o,d,prof,mat=g,k=16):
    q=V(d).to_track_quat('Z','Y')
    return rings(n,[[V(o)+q@V((r*cos(tau*j/k),r*sin(tau*j/k),z)) for j in range(k)] for r,z in prof],mat)
def door():
    q=Q(Z,pi/2)
    def P(u,n,z):return V((14.892-n,u-.23,z))
    def box1(name,x,n,z,w,d,h,ma=m,col=wood,r=.003):
        return box(name,P(x,n,z),(w,d,h),ma,col,q,r)
    box1('Stop',0,-.074,1.207,1.421,.064,2.414,b,plain)
    box1('Door',0,-.027,1.207,1.214,.054,2.36,m,wood,.004)
    # reveal the inner shadow line without leaving a gap to outside
    for s in (-1,1):
        box1('Jamb',s*.662,-.046,1.201,.09,.117,2.402)
        box1('Architrave',s*.666,.014,1.219,.082,.026,2.438,m,wood,.005)
        box1('Bead',s*.637,.028,1.219,.009,.008,2.438,g,plain,.0017)
        box1('Door stile',s*.569,.008,1.211,.066,.018,2.35)
    box1('Head',0,-.023,2.424,1.414,.135,.065)
    box1('Cap',0,-.009,2.464,1.457,.162,.024)
    box1('Underseal',0,-.022,.0225,1.214,.039,.015,b,plain,.001)
    box1('Threshold',0,-.025,.009,1.26,.159,.018,g,plain)
    for n in (0,.022,.044):box1('Groove',0,n,.018,1.213,.005,.002,b,plain,.0004)
    for j in range(3):
        pin('Knuckle',P(-.613,.008,.283+1.0*j),Z,[(.009,0),(.013,.004),(.013,.123),(.009,.127)])
    box1('Bookmatch',0,.005,1.21,1.08,.013,2.259,m,book,.002)
    rail('Bolection',P(0,.011,1.21),1.074,2.254,[(0,-.008),(0,.005),(.008,.013),(.023,.013),(.036,.004),(.038,-.006)],m,wood,q)
    rail('Inlay',P(0,.011,1.21),.944,2.125,[(0,-.002),(0,.002),(.007,.002),(.007,-.002)],g,plain,q)
    # enamel sunburst, with the entrance viewer as a functional centre
    pin('Medallion',P(0,.01,1.606),-X,[(.104,0),(.104,.007),(.10,.01)],g,40)
    panel('Enamel',P(0,.021,1.606),.191,.191,.005,m,.094,.001,jade,q@Q(X,-pi/2),n=9)
    for j in range(16):
        a=j*pi/8
        tube('Ray',[P(r*cos(a),.024,1.606+r*sin(a)) for r in (.043,.076 if j%2 else .091)],[.0018,.0033],g,5)
    pin('Lens rim',P(0,.021,1.606),-X,[(.041,0),(.041,.006),(.034,.009),(.032,.016),(.029,.018)],g,32)
    pin('Viewer',P(0,.038,1.606),-X,[(.021,0),(.019,.003),(.013,.004),(.004,.005)],b,24)
    panel('Lockplate',P(.427,.024,1.047),.104,.328,.025,b,.033,.004,plain,q@Q(X,-pi/2))
    for z in (.962,1.139):
        pin('Rosette',P(.427,.035,z),-X,[(.037,0),(.037,.008),(.031,.011),(.031,.017),(.027,.019)],g,24)
    box1('Thumb',.427,.062,.962,.019,.019,.046,b,plain,.004)
    pin('Shank',P(.427,.05,1.139),-X,[(.021,0),(.019,.009),(.016,.035),(.019,.047),(.015,.058)],g,20)
    tube('Handle',[P(x,n,1.139) for x,n in [(.427,.093),(.409,.10),(.373,.101),(.287,.101),(.265,.096),(.254,.08),(.254,.069)]],[.016,.015,.013,.014,.016,.014,.01],g,12)
    tube('Wrapped grip',[P(x,.101,1.139) for x in [.388,.384,.302,.299]],[.013,.016,.016,.013],m,12,hide)
    for z in (.91,1.182):
        pin('Fastener',P(.427,.036,z),-X,[(.004,0),(.004,.002),(.002,.003)],g,10)
def coats():
    box('Recess',(13.73,-2.19,.0525),(2.27,.49,.105),m,wood,bevel=.004)
    box('Closet',(13.73,-2.190,1.396),(2.395,.565,2.60),m,wood,bevel=.005)
    box('Cove',(13.753,-2.155,2.707),(2.328,.566,.04),m,wood,bevel=.003)
    box('Cornice',(13.76,-2.153,2.748),(2.345,.562,.044),m,wood,bevel=.005)
    for j in range(5):
        x=13.73+.479*(j-2)
        box('Tall door',(x,-1.891,1.105),(.47,.037,1.993),m,fluted(j),bevel=.003)
        rail('Stiles',(x,-1.877,1.105),.445,1.969,[(0,0),(0,.011),(.015,.013),(.022,.008),(.022,0)],m,wood)
        box('Painted field',(x,-1.871,1.105),(.397,.004,1.919),m,jade if j%2==1 else book,bevel=.0008)
        box('Top box',(x,-1.891,2.398),(.47,.037,.574),m,fluted(j),bevel=.003)
        rail('Top inner',(x,-1.875,2.398),.42,.526,[(0,0),(0,.009),(.018,.01),(.025,0)],m,wood)
        pin('Pull',(x,-1.876,2.203),Y,[(.013,0),(.013,.016),(.024,.02),(.024,.034),(.02,.036)],g,12)
        if j<4:
            for k in range(5):
                box('Flute',(x+(k-2)*.033,-1.865,.686),(.012,.009,.95),m,fluted(k),bevel=.003)
        t=x+(.136 if j%2==0 else -.136)
        tube('Latch',[(t,y,z) for y,z in [(-1.875,.963),(-1.839,.965),(-1.831,.974),(-1.831,1.226),(-1.839,1.235),(-1.875,1.237)]],.011,g,9)
def settee():
    box('Toe kick',(14.738,2.54,.055),(.38,1.69,.11),m,wood,bevel=.005)
    box('Case',(14.745,2.54,.302),(.479,1.814,.412),m,wood,bevel=.004)
    box('SeatTop',(14.732,2.54,.531),(.53,1.853,.058),m,wood,bevel=.006)
    for j in range(3):
        y=1.926+j*.614
        box('Basket',(14.49,y,.302),(.037,.601,.377),m,jade,bevel=.004)
        rail('Fillet',(14.474,y,.302),.549,.324,[(0,0),(0,.005),(.007,.005),(.007,0)],g,plain,horizontal)
        tube('Grip',[(14.473,y-.083,.364),(14.45,y-.083,.364),(14.445,y-.079,.364),(14.445,y+.079,.364),(14.45,y+.083,.364),(14.473,y+.083,.364)],.009,g,7)
    panel('Cushion',(14.697,2.54,.612),.45,1.772,.104,m,.082,.032,cush,n=6)
    pts=[V((14.697+x,2.54+y,.624)) for x,y in rounded(.225,.886,.082,6)]
    tube('Welt',pts+[pts[0]],.004,m,6,hide,False)
    for j in range(21):
        y=2.54+(j-10)*.083
        box('Reed',(14.96,y,1.67),(.071,.055,2.226),m,fluted(j),bevel=.007)
    box('Crown',(14.958,2.54,2.79),(.076,1.805,.054),m,wood,bevel=.003)
    box('Backing',(14.909,2.54,1.726),(.038,1.78,.157),m,jade,bevel=.004)
    for y in (1.95,2.54,3.13):
        pin('Peg',(14.896,y,1.726),-X,[(.044,0),(.044,.016),(.026,.022),(.017,.031),(.015,.083),(.033,.087),(.036,.099),(.03,.106)],g,18)
door()
coats()
settee()

def hooks():
    box('Back rail',(12.5472,-.52,1.597),(.055,1.136,.159),m,wood,bevel=.008)
    for y in (-.866,-.52,-.174):
        pin('Seat',(12.575,y,1.593),X,[(.039,0),(.041,.009),(.033,.017),(.021,.018)],g)
        tube('Hat hook',[(12.587,y,1.594),(12.62,y,1.564),(12.651,y,1.557),(12.676,y,1.567),(12.691,y,1.598),(12.691,y,1.616)],[.012,.012,.011,.011,.014,.012],g,9)
    # Strap rests on the low point of the hook
    o=V((12.631,-.866,.94))
    def P(x,y,z):return o+V((x,y,z))
    prof=[(.067,.161,0),(.081,.182,.014),(.092,.186,.044),(.095,.193,.126),(.089,.181,.199),(.073,.161,.275),(.057,.152,.299),(.039,.148,.311)]
    rings('Cross body',[[P(x,y,z) for x,y in rounded(w,h,min(.042,w*.6),4)] for w,h,z in prof],m,hide)
    for j in (1,5,7):
        w,h,z=prof[j]
        pts=[P(x,y,z) for x,y in rounded(w,h,min(.042,w*.6),4)]
        tube('Welt',pts+[pts[0]],.0036,m,6,jade,False)
    q=Q(Z,-pi/2)@Q(X,-pi/2)
    panel('Flap',P(.088,0,.211),.328,.176,.023,m,.038,.005,jade,q@Q(X,-.169))
    pin('Clasp',P(.092,0,.157),X,[(.03,0),(.029,.018),(.026,.021)],g,22)
    box('Clasp bar',P(.115,0,.157),(.006,.032,.012),b,plain,bevel=.0015)
    for s in (-1,1):
        tube('Loop',[P(0,s*(.174+.019*cos(tau*i/16)),.243+.026*sin(tau*i/16)) for i in range(17)],.004,g,6,cap=False)
    pts=[P(.021*cos(a),.178*sin(a),.259+.374*cos(a)) for a in [-pi/2+pi*k/32 for k in range(33)]]
    tube('Shoulder strap',pts,.008,m,8,hide)
    o=V((12.652,-.174,1.531))
    tube('Ring',[P(0,.039*cos(tau*i/27),.039*sin(tau*i/27)) for i in range(28)],.0035,g,6,cap=False)
    tube('Tag',[P(0,.013*cos(tau*i/17),.018*sin(tau*i/17)-.053) for i in range(18)],.003,g,6,cap=False)
    panel('Fob',P(0,0,-.101),.048,.091,.014,m,.013,.003,hide,q)
    pin('Stud',P(.006,0,-.085),X,[(.007,0),(.007,.004)],g)
    box('Key shank',P(-.008,.022,-.064),(.005,.013,.057),g,plain,bevel=.001)
    for i in range(3):
        box('Key bit',P(-.008,.03,-.089+.009*i),(.005,.013,.006),g,plain,bevel=.001)
hooks()
save(out,'Threshold')
if '--preview' in sys.argv:
    studio((13.7,-.24,1.35))
    photo(out/'door.png',(12.87,-.39,1.53),(14.9,-.23,1.29),23,(720,840),6)
    photo(out/'bag.png',(13.61,-.49,1.48),(12.6,-.615,1.28),28,(820,695),6)
