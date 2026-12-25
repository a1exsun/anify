from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from marquetry import *
def tableware(s):
    q=Q(Z,0 if s<0 else pi)
    origin=V((0,5.5+s*.37,.770))
    def P(x,y,z):return origin+q@V((x,y,z))
    lathe('Place mat',origin,[(.177,0),(.182,.001),(.182,.003),(.18,.004)],oak,38,lambda u,v:honey(u,.51+v*.12))
    # Ring plaited placemat, hand-thrown breakfast service
    for rad in (.17,.174):
        lathe('Braid',origin,[(rad-.002,.003),(rad,.005),(rad+.002,.003)],oak,38,matgold,cap=False)
    roundtop('Supper • charger',P(0,0,.004),[(.073,0),(.076,.004),(.094,.008),(.130,.016),(.144,.024),(.143,.029),(.132,.027),(.107,.019),(.089,.011)],glaze,36,porcelain,side=milk)
    roundtop('Supper • soup',P(0,0,.015),[(.054,0),(.055,.006),(.078,.012),(.097,.034),(.10,.047),(.098,.05),(.094,.049),(.088,.033),(.069,.019),(.057,.011)],glaze,32,milk,enamel)
    # Strip of linen, brass napkin ring, a matching soup spoon and a slim dessert fork
    panel('Supper • fold',P(-.262,0,.0045),.085,.202,.009,oak,.009,.002,milk,q,n=2)
    panel('Supper • hem',P(-.266,.003,.011),.068,.209,.006,oak,.009,.002,milk,q,n=2)
    for t in [.074,.082]:
        box('Supper • weft',P(-.266,t,.0144),(.064,.004,.001),oak,jade,q)
    rings('Supper • napkin ring',[[P(-.264+cos(i*tau/18)*r,y,.011+sin(i*tau/18)*h) for i in reversed(range(18))] for y,r,h in [(-.013,.052,.0105),(-.01,.052,.0107),(.01,.052,.0107),(.013,.052,.0105)]],trim,cap=False)
    for side in (-1,1):
        x=side*(.197 if side==-1 else .219)
        tube('Supper • handle',[P(x,y,z-(.00035 if side<0 else 0)) for y,z in [(-.105,.0047),(-.1,.006),(-.076,.008),(.015,.01),(.049,.011)]],[.0047,.0059,.0058,.0037,.0045],trim,6)
        if side<0:
            panel('Supper • bolster',P(x,.051,.0055),.024,.018,.011,trim,.007,.0009,rot=q,n=2)
            for dx in [-.009,-.003,.003,.009]:
                tube('Supper • tine',[P(x+dx,.056,.009),P(x+dx,.095,.012)],.0016,trim,5)
        else:
            pts=[]
            for r,z in [(.34,0),(.68,.002),(.92,.006),(1,.01),(.95,.012),(.80,.008),(.44,.002)]:
                pts.append([P(x+.021*r*cos(tau*k/14),.077+.032*r*sin(tau*k/14),z) for k in range(14)])
            rings('Supper • spoon',pts,trim)
    x=.326
    lathe('Supper • mug',P(x,.108,0),[(.033,0),(.034,.005),(.046,.014),(.049,.079),(.048,.089),(.045,.091),(.043,.089),(.042,.081),(.04,.069)],glaze,20,enamel)
    lathe('Supper • tea',P(x,.108,.0685),[(.041,0),(.042,.005),(.041,.007)],dark,20)
    tube('Supper • cup handle',[P(x+(.044+.031*sin(pi*i/8)),.108,.048+.027*cos(pi*i/8)) for i in range(9)],.005,glaze,6,milk)
def service():
    for s in [-1,1]:tableware(s)
    p=V((.86,5.5,.7795))
    # Enamel vacuum jug with thumb rest, sloped spout, strainer basket
    lathe('Service • pot',p,[(.068,0),(.073,.006),(.095,.041),(.098,.077),(.085,.141),(.052,.176),(.053,.18)],glaze,28,enamel)
    lathe('Service • lid',p,[(.057,.179),(.058,.185),(.041,.195),(.016,.2)],glaze,24,jade)
    lathe('Service • stud',p,[(.014,.199),(.012,.205),(.018,.214),(.016,.218)],trim,12)
    tube('Service • neck',[p+V((-.073,.001,.06)),p+V((-.109,.003,.079)),p+V((-.127,.004,.113)),p+V((-.143,.006,.155)),p+V((-.165,.006,.166))],[.029,.023,.018,.016,.019],glaze,10,milk)
    tube('Service • grip',[p+V((x,0,z)) for x,z in [(.056,.16),(.126,.179),(.155,.147),(.156,.095),(.135,.063),(.09,.05)]],.012,oak,8,timber)
    # Wooden board with baked buns and a ramekin on the long runner
    o=V((-.792,5.50,.7795))
    panel('Service • board',o+.009*Z,.568,.271,.018,oak,.084,.004,strip,n=4)
    roundtop('Service • dish',o+V((.179,0,.018)),[(.046,0),(.058,.014),(.068,.05),(.066,.055),(.062,.055),(.052,.03)],glaze,20,milk,jade)
    lathe('Service • jam',o+V((.179,0,.048)),[(.052,.0),(.058,.01)],glaze,20,cherry)
    for i in range(4):
        r=.059 if i%3 else .062
        z=.076+.004*(i%2)
        p=o+V((-.14+.14*(i//2),-.063+.127*(i%2),.018))
        prof=[(r*f,z*h) for f,h in [(.71,0),(.91,.10),(1,.34),(.93,.66),(.72,.884),(.36,.986),(.09,1)]]
        lathe('Service • milk bun',p,prof,oak,20,crust,lambda i,a:.002*sin(6*a))
        for t in [-.34,.11,.46]:
            h=.052*(1-t*t*.73)
            path=[]
            for j in range(-3,4):
                x=j*.169
                rad=sqrt(t*t+x*x)
                path.append(p+V((r*x,r*t,z*(1-.264*rad*rad))))
            tube('Service • scoring',path,[.001,.002,.0026,.003,.0025,.002,.001],oak,5,matgold)
service()
save(out,'Supper')
if '--preview' in sys.argv:
    studio((0,5.50,1.11),1.33)
    light((0,5.44,1.89),(0,5.5,.7795),22,.74)
    photo(out/'all.png',(3.29,1.95,1.75),(.17,5.5,1.234),lens=38,res=(1280,910),samples=14)
    photo(out/'place.png',(1.456,3.965,1.442),(.235,5.50,.755),lens=48,res=(1140,868),samples=12)
    photo(out/'bread.png',(-1.424,4.655,1.25),(-.795,5.5,.792),lens=54,res=(981,770),samples=12)

