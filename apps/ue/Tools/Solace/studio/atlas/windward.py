"""The chartmaker's archive and globe."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Atlas')
img=out/'T_SolaceS9Windward.png'
oak=material('MI_S9Windward',rough=.63,texture=img)
brass=material('MI_Brass',(.835,.531,.24),.33,1)
dark=material('MI_WalnutDark',(.25,.118,.071),.65)
chart=sprite(0,0,992,560);ocean=sprite(0,592,544,272)
wood=sprite(576,592,416,400);paper=sprite(0,896,256,96);pine=sprite(288,896,256,96)
def stock(n,p,d,s,e=.002):return box(n,p,d,oak,s,bevel=e)
def rift(u,v):return wood(.11+v*.22,u)
def stand():
    box('Plinth',(-1.05,8.744,.054),(3.04,.316,.108),dark,bevel=.002)
    stock('Archive • carcase',(-1.05,8.714,.424),(3.206,.38,.659),wood,.005)
    panel('Archive • stone',(-1.05,8.736,.771),3.26,.428,.058,oak,.024,.006,wood,n=3)
    for j in range(3):
        x=-1.05+1.055*(j-1)
        if j!=1:
            for s in [-1,1]:
                stock('Cupboard',(x+.259*s,8.919,.426),(.512,.043,.606),pine,.004)
                reveal('Inset',(x+.259*s,8.939,.426),.452,.547,[(0,0,.052),(0,.007,.052),(.011,.007,.041),(.019,0,.035)],oak,wood)
                tube('Handle',[(x+.087*s,8.933,.52),(x+.087*s,8.949,.52)],.016,brass,12)
        else:
            for n in range(5):
                z=.185+n*.12
                stock('Flat file',(x,8.92,z),(1.023,.033,.113),wood,.002)
                for t in [-1,1]:
                    tube('Pull',[(x+t*.318+dx,8.936+y,z) for dx,y in [(-.058,-.001),(-.051,.012),(.051,.012),(.058,-.001)]],.004,brass,6)
                rail('Title',(x,8.935,z),.144,.051,[(0,0),(0,.005),(.005,.005),(.005,0)],brass)
                stock('Pasteboard',(x,8.937,z),(.138,.004,.044),paper,0)
    p=V((-1.,8.523,1.789))
    stock('Map • backing',p+.027*Y,(2.222,.064,1.375),paper)
    rail('Map • oak frame',p,2.24,1.386,[(0,0),(0,.066),(.005,.073),(.035,.073),(.05,.063),(.052,.042),(.052,.001)],oak,rift)
    rail('Map • bevel',p,2.146,1.294,[(0,.057),(0,.065),(.005,.066),(.009,.059)],brass)
    stock('Windward',p+.060*Y,(2.086,.0021,1.225),chart,0)
def globe():
    c=V((-2.368,8.735,.8))
    lathe('Atlas • stand',c,[(.123,0),(.127,.017),(.108,.026),(.036,.041),(.029,.083),(.036,.104),(.021,.13)],oak,28,wood)
    a=c+.309*Z
    t=Q(Y,.37)
    o=lathe('Atlas • sphere',(0,0,0),[(.167*cos(pi*k/22),.167*sin(pi*k/22)) for k in range(-10,11)],oak,36,lambda u,v:ocean(1-u,v))
    for v in o.data.vertices:v.co=a+t @ v.co
    tube('Bearing',[a+t@Z*r for r in [-.209,.209]],.006,brass,10)
    for s in [-1,1]:
        tube('Collar',[a+t@Z*(s*z) for z in [.162,.177]],.018,brass,14)
    tube('Meridian',[a+t@V((.19*cos(tau*i/56),0,.19*sin(tau*i/56))) for i in range(57)],.008,brass,7,cap=False)
    tube('Latitude',[a+t@V((.168*cos(tau*i/56),.168*sin(tau*i/56),0)) for i in range(57)],.0022,brass,5,cap=False)
def documents():
    s=V((.318,8.716,.8))
    lathe('Stand',s,[(.114,0),(.114,.163),(.106,.163),(.106,.012)],oak,28,pine)
    for i in range(5):
        d=V((cos(tau*i/5),sin(tau*i/5),0))
        u=s+.055*d+.01570*Z
        q=Z.rotation_difference((Z+.124*d).normalized())
        h=.324+.065*sin(i*4.3)
        ob=lathe('Scroll',(0,0,0),[(.031,0),(.031,h),(.025,h),(.025,.003)],oak,15,paper)
        for v in ob.data.vertices:v.co=u+q @ v.co
        tube('Seal',[u+q@(Z*z) for z in [.188,.203]],.032,brass,14)
    for j in range(3):
        panel('Portfolio',(-.168,8.74,.821+.042*j),.38-.017*j,.269,.042,oak,.014,.004,[pine,paper,wood][j],Q(Z,sin(j*6)*.16),n=2)
    for s in [-1,1]:
        x=-1.831+.08*s
        lathe('Ink',(x,8.79,.8),[(.039,0),(.046,.021),(.046,.075),(.039,.083),(.025,.086),(.025,.102)],oak,14,pine)
        lathe('Lid',(x,8.79,.899),[(.031,0),(.031,.014)],brass,14)
stand();globe();documents()
save(out,'Atlas')
if '--preview' in sys.argv:
    studio((-1.44,9.1,1.08),1.29)
    photo(out/'chart.png',(-2.001,12.336,1.539),(-1.024,8.654,1.239),lens=36,res=(1216,895),samples=13)
    photo(out/'globe.png',(-2.105,9.642,1.369),(-2.232,8.711,1.04),lens=36,res=(887,787),samples=11)

