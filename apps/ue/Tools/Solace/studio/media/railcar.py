"""An original two-bogie scale tram to accompany the ferry print."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from film import *
def tram(x,y,z):
    c=V((x,y,z))
    def part(name,p,d,sw,e=.001):return stock('Bayline • '+name,c+V(p),d,sw,e)
    part('base',(0,0,.013),(.845,.211,.026),black,.004)
    part('inlay',(0,0,.028),(.82,.186,.004),grain)
    for s in [-1,1]:
        box('Polished track',c+V((0,s*.047,.033)),(.79,.006,.006),brass)
        part('bogie',(s*.24,0,.067),(.155,.078,.038),ink)
        for ax in [-.044,.044]:
            p=c+V((s*.24+ax,.053,.061))
            bezel(p,.025,.106,board,ink,n=16)
            bezel(p-Y*.106,.013,.003,brass,plain,n=12)
    part('wainscot',(0,0,.12),(.718,.164,.083),red,.008)
    part('belt line',(0,0,.16),(.724,.169,.013),ochre)
    part('clerestory',(0,0,.209),(.709,.154,.085),sea,.006)
    for s in [-1,1]:
        for k in range(-5,6):
            part('post',(.069*k,s*.077,.208),(.011,.009,.085),bone)
        part('boarding door',(s*.276,-.083,.159),(.074,.006,.168),ochre)
        for k in [-1,1]:part('door glass',(s*.276+.016*k,-.086,.205),(.023,.005,.065),ink)
        part('window post',(s*.354,0,.209),(.009,.01,.085),bone)
        tube('Headlamp',[c+V((s*.357,0,.123)),c+V((s*.366,0,.123))],.014,brass,12)
        part('fender',(s*.36,0,.091),(.026,.176,.018),ink,.003)
        for k in (-1,1):
            tube('Pantograph',[c+V((a,.036*k,h)) for a,h in [(0,.289),(.066*s,.335),(0,.377)]],.003,board,5,ink)
    part('cornice',(0,0,.255),(.732,.179,.012),bone)
    part('roof',(0,0,.269),(.724,.172,.019),fern,.007)
    part('monitor',(0,0,.283),(.437,.126,.016),fern,.004)
    part('collector',(0,0,.378),(.032,.113,.005),ink)
    front(part('fleet number',(0,-.083,.122),(.107,.005,.056),ochre),sign)
def album(x,y,z,w,h,d):
    stock('Negative box',(x,y,z+.5*h),(w,d,h),sea,.004)
    stock('Lid',(x,y,z+h+.009),(w+.009,d+.009,.018),fern,.002)
    front(stock('Embossed label',(x,y-.5*d,z+h/2),(.174,.007,.047),bone,.002),spines[7])
def filmroll(x,y,z):
    p=V((x,y,z))
    lathe('Film spool',p,[(.03,0),(.03,.078)],board,16,ochre)
    for h in [0,.074]:
        lathe('Cap',p,[(.032,h),(.032,h+.005)],board,16,ink)
    box('Emulsion tab',p+V((.038,0,.039)),(.022,.005,.06),board,black)
def arrange():
    carousel()
    frame()
    tram(-.967,2.371,1.843)
    folio(-1.58,2.366,1.843,[3,1,4,0,6,2,7,5])
    folio(.051,2.366,1.843,[4,1,6],True)
    folio(-.12,2.363,1.263,[7,4,3,2,5,6])
    for k in [-1,1]:
        x=-.931+.146*k
        camera(x,2.386,1.263,k==1)
    for x in [-.604,-.521]:filmroll(x,2.32,1.263)
    folio(-1.707,2.266,.57,[6,5,1,4],True)
    album(-.199,2.281,.57,.566,.196,.311)
    album(-.933,2.30,.57,.404,.118,.276)
    album(-.933,2.30,.706,.353,.09,.251)
    for i in range(2):filmroll(-1.494+i*.087,2.175,.57)
arrange()
save(out,'Media')
if '--preview' in sys.argv:
    studio((-.9,2.2,1.1),1.32)
    light((-.012,.369,2.5),(-.96,2.253,1.12),180,1.91,(1,.94,.83))
    photo(out/'ferry.png',(.05,-.82,1.571),(-.918,2.293,1.15),lens=37,res=(1060,952),samples=12)
    photo(out/'bay.png',(-1.206,1.319,1.95),(-1.066,2.299,1.726),lens=31,res=(1060,914),samples=13)

