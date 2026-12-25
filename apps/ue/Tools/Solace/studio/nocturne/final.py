"""A quiet room for a nocturne."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from upright import *

def poster():
    box('Nocturne mount',(5.58,-2.474,2.01),(1.192,.05,1.057),pages,bone,bevel=.002)
    rail('Reeded frame',(5.58,-2.495,2.01),1.21,1.08,[(0,0),(0,.061),(.008,.069),(.02,.065),(.026,.049),(.028,0)],wood,grain)
    rail('Fine gilt border',(5.58,-2.447,2.01),1.082,.902,[(0,-.004),(0,.001),(.005,.002),(.007,-.004)],brass)
    artcard('Nocturne',(5.58,-2.4466,2.01),1.073,.893,pages,printuv)
def lightstand():
    x,y,z=4.68,-2.274,1.255
    p=V((x,y,z))
    def L(a,b,c):return p+V((a,b,c))
    lathe('Lamp shoe',p,[(.089,0),(.096,.008),(.094,.015),(.079,.02),(.073,.03),(.049,.039),(.033,.048),(.02,.063),(.016,.08),(.013,.166),(.016,.177),(.021,.182),(.021,.202)],brass,24)
    for side in [-1,1]:
        tube('Yoke',[L(0,0,.194),L(.12*side,0,.204),L(.15*side,0,.216),L(.163*side,.013,.241),L(.163*side,.03,.32)],.0068,brass,10)
        tube('Pivot',[L(.132*side,.03,.32),L(.175*side,.03,.32)],.012,brass,14)
    # Rolled, glazed reading shade. Map along the curved glass.
    q=Q(X,.24)
    def U(a,b,c):return L(0,.03,.32)+q@V((a,b,c))
    rows=[]
    for radius,a in [(.87,-.147),(.99,-.143),(1,-.133),(1,.133),(.99,.143),(.87,.147)]:
        rows.append([U(a,.091*radius*cos(pi*k/16),-.041+.112*radius*sin(pi*k/16)) for k in range(17)])
    rings('Jade hood',rows,wood,pine)
    box('Milk glass',U(0,0,-.042),(.266,.16,.008),lamp,plain,q,.003)
    for s in [-1,1]:
        tube('Gilt rim',[U(-.135,.09*s,-.041),U(.135,.09*s,-.041)],.003,brass,6)
    tube('Pull chain',[U(-.091,.061,-.04),U(-.091,.043,-.134)],.0019,brass,6)
    lathe('Pull',U(-.091,.043,-.143),[(.004,0),(.007,.007),(.004,.012)],brass,10)
def metronome():
    x,y,z=6.206,-2.225,1.255
    for i in [-1,1]:
        for j in [-1,1]:
            lathe('Pad',(x+.056*i,y+.063*j,z),[(.014,0),(.015,.01)],wood,10,ebony)
    stock('Plinth',(x,y,z+.022),(.164,.175,.027),teak,.003)
    rows=[]
    for h,r in [(.031,.078),(.071,.078),(.279,.036),(.281,.032)]:
        rows.append([(x+a*r,y+b*r,z+h) for a,b in [(-1,-1),(1,-1),(1,1),(-1,1)]])
    shell=rings('Mahogany metronome',rows,wood,teak)
    for f in shell.data.polygons:f.use_smooth=False
    q=Q(X,.199)
    base=V((x,y+.079,z+.072))
    def A(a,b,h):return base+q@V((a,b,h))
    box('Scale',A(0,.001,.11),(.046,.004,.186),pages,bone,q)
    for i in range(13):
        box('Line',A(0,.0035,.032+.013*i),(.032 if i%3==0 else .024,.002,.0018),wood,ebony,q)
    tube('Pendulum',[A(0,.009,0),A(.034,.009,.202)],.0036,brass,8)
    tube('Winding pin',[A(0,-.006,0),A(0,.014,0)],.009,brass,10)
    box('Weight',A(.021,.01,.125),(.028,.013,.017),brass,plain,q@Q(Y,.17),.002)
poster();lightstand();metronome()
save(out,'Nocturne')
if '--preview' in sys.argv:
    studio((5.42,-2,1.23),1.42)
    photo(out/'show.png',(4.53,2.52,1.843),(5.48,-2.,1.272),47,(992,1040),12)
    photo(out/'music.png',(5.645,-1.02,1.485),(5.457,-1.96,1.008),61,(1060,800),12)

