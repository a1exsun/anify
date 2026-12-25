"""Solace • morning service. Separate handles, rolled rims, a linen drape and mandarin leaves."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from checkpoint import *
def cuttingboards():
    # End grain block with two grooves, two heading boards with through-holes for hanging.
    p=V((1.174,-2.363,.9315))
    panel('Tray • stand',p+.013*Z,.479,.132,.026,walnut,.012,.003,n=2)
    for j in (-1,0,1):
        panel('Tray • rail',p+Z*.044+Y*.05*j,.459,.016,.039,walnut,.007,.003,n=2)
    for j in [0,1]:
        o=p+Z*.02595+X*(-.103 if not j else .119)+Y*(-.0214 if not j else .0214)
        hh=[.30,.22][j]
        turn=Q(X,pi/2)
        m=matte if not j else walnut
        panel('Tray • peel',o+Z*(hh/2),[.209,.178][j],hh,.026,m,.044,.004,maple,turn,n=5)
        # Local vertical axis follows Z, face normal +Y. Maintain the ring in the handle.
        q=o+Z*(hh+.051)
        profile=[(.038,-.067,-.012),(.038,-.067,.012),(.035,-.067,.014),(.015,-.006,.014),(.013,-.006,.012),(.013,-.006,-.012),(.015,-.006,-.014),(.036,-.067,-.014)]
        rows=[]
        for r,lo,y in profile:
            rows.append([q+V((r*cos(tau*a/20),y,(r if sin(tau*a/20)>0 else -lo)*sin(tau*a/20))) for a in range(20)])
        rows=rows+[rows[0]]
        rings('Tray • eye',[list(reversed(r)) for r in rows],m,oak,cap=False)
    # Ash tray, ceramic filter set, coffee tin and a cup.
    o=V((1.084,-2.106,.9315))
    panel('Tray • breakfast',o+Z*.008,.533,.312,.016,matte,.044,.004,oak,n=4)
    profile=[(.2665,.156,.007,.044),(.265,.155,.024,.043),(.26,.15,.027,.04),(.255,.145,.024,.036),(.251,.141,.015,.035)]
    rings('Tray • turned lip',[[o+V((x,y,h)) for x,y in rounded(w,d,r,3)] for w,d,h,r in profile],matte,oak,cap=False)
    jar(o+V((-.17,-.048,.016)),.057,.136,3,-pi*.5+.24)
    a=o+V((.003,.003,.016))
    lathe('Tray • server',a,[(.05,0),(.064,.007),(.069,.03),(.062,.066),(.044,.114),(.04,.132),(.049,.139),(.049,.144),(.044,.144),(.036,.135)],kiln,26,wave)
    tube('Tray • server ear',[a+V((x,0,z)) for x,z in [(-.041,.121),(-.082,.129),(-.10,.114),(-.104,.073),(-.086,.053),(-.06,.049)]],.0066,matte,8,oak)
    tube('Tray • lip',[a+V((x,0,z)) for x,z in [(.047,.09),(.063,.123),(.075,.133)]],[.018,.014,.009],kiln,10,bone)
    panel('Tray • cone foot',a+Z*.149,.126,.106,.01,kiln,.016,.002,bone,n=3)
    def rib(i,t):return .0025*cos(16*t) if 1<=i<=3 else 0
    lathe('Tray • spiral dripper',a,[(.022,.154),(.027,.16),(.052,.215),(.065,.249),(.066,.253),(.065,.257),(.062,.257),(.059,.25),(.018,.17)],kiln,48,bone,rib)
    tube('Tray • dripper grip',[a+V((.015,-x,z)) for x,z in [(.051,.234),(.08,.235),(.083,.22),(.062,.186),(.033,.187)]],.0045,kiln,7,blue)
    cup(o+V((.145,.042,.016)),.082,.041,.4,True,wave,22,.839)
def fruit(n,o,r,az):
    g=Q(Z,az)
    profile=[(.29,0),(.69,.08),(.923,.378),(1,.801),(.94,1.214),(.7,1.49),(.39,1.665),(.18,1.651),(.072,1.572)]
    lathe('Mandarin '+str(n),o,[(a*r,b*r) for a,b in profile],matte,16,citrus,lambda i,t:r*.016*cos(6*t))
    a=o+Z*r*1.62
    lathe('Sepal '+str(n),a,[(.01,-.003),(.007,.003),(.002,.005),(.002,.012)],matte,7,leaf)
    if n in [1,3,4,6,7,8]:
        f=g@X;b=g@Y
        pts=[];st=[];fs=[]
        for j in range(7):
            v=j/6
            w=.0007+.021*sin(pi*v)**.72
            for k in [-1,0,1]:
                pts.append(a+f*v*.087+b*k*w+Z*(.007+.02*sin(pi*v)+.019*v+.006*abs(k)*sin(v*pi)))
                st.append(leaf(v,.5+.49*k))
            if j<6:
                t=j*3
                fs.extend([(t,t+3,t+4,t+1),(t+1,t+4,t+5,t+2)])
        mesh('Calamondin '+str(n),pts,fs,st,matte)
def towel():
    # Cloth draped across the front edge. Cut a modest bias ripple in the two selvages.
    o=V((2.732,-1.856,.9315))
    vs=[];fs=[];st=[]
    profile=[(-.406,.004),(-.348,.006),(-.29,.004),(-.228,.005),(-.166,.006),(-.099,.006),(-.05,.005),(-.011,.005),(-.004,.004),(.003,.001),(.006,-.006),(.010,-.026),(.012,-.072),(.014,-.148),(.017,-.202),(.022,-.254),(.021,-.263)]
    uv=unwrap(profile)
    for i,(y,h) in enumerate(profile):
        fall=max(0,-h/.26)
        for j in range(19):
            t=j/18
            s=.5+.31*sin(4*pi*t-.32*i)+.183*sin(9*pi*t-.217*i)
            x=(t-.5)*.23-.08*min(y,0)+.018*fall
            z=(.00061+.015*max(0,s-.21) if i<9 else h+.009*fall*sin(t*tau)+.002)
            dy=y+(.028*min(1,fall*4)+.013*s if i>9 else 0)
            vs.append(o+V((x,dy,z)))
            st.append(napkin(t,uv[i]))
            k=i*19+j
            if i and j:fs.append([k-20,k-19,k,k-1])
    mesh('Tray • tea towel',vs,fs,st,matte)
def bowl():
    # Chased stoneware foot, sloping sides. Preserve a hand-width working area before the corner.
    q=V((2.431,-2.144,.9315))
    lathe('Tray • compote',q,[(.074,0),(.076,.008),(.084,.017),(.134,.047),(.159,.078),(.166,.095),(.164,.10),(.158,.098),(.151,.08),(.125,.056),(.088,.031),(.072,.025)],kiln,32,wave)
    fruit(0,q+.024*Z,.045,.32)
    for n in range(6):
        a=n*tau/6+.3
        r=[.041,.044,.046,.04,.045,.039][n]
        fruit(n+1,q+V((.090*cos(a),.09*sin(a),.039)),r,a)
    fruit(7,q+V((-.042,-.025,.101)),.046,2.26)
    fruit(8,q+V((.041,.023,.095)),.045,.07)
def season():
    # Stoneware crock on the free side of the hob, with basil at useful height.
    o=V((3.249,-1.713,.9315))
    lathe('Herb • cachepot',o,[(.048,0),(.052,.004),(.066,.1),(.071,.105),(.071,.116),(.062,.118),(.061,.107)],kiln,18,bone)
    chip('Herb • earth',o,.06165,.108,.002,walnut,plain,18)
    rng=random.Random(9842)
    for i in range(7):
        a=2.40*i+.09
        f=V((cos(a),sin(a),0))
        h=.268-.067*(i%3)/3+.023*rng.random()
        r=.019+i*.010
        start=o+f*.014+Z*.109
        finish=o+r*f+h*Z
        tube('Herb • cutting',[start,start.lerp(finish,.66)-f*.009,finish],.0021,matte,5,leaf)
        for level in [0,1]:
            for side in [0,1]:
                b=Q(Z,side*pi+level*1.245+.43)@f
                c=Z.cross(b)
                root=start.lerp(finish,1-level*.201)
                length=rng.uniform(.048,.064)
                vs=[];st=[];fs=[]
                for j in range(5):
                    v=j/4
                    w=.001+.021*sin(pi*v)
                    for k in [-1,0,1]:
                        vs.append(root+b*v*length+c*k*w+Z*(.037*v+.012*sin(pi*v)-w*abs(k)*.36))
                        st.append(leaf(v,.5+.485*k))
                    if j<4:
                        k=j*3;fs.extend([(k,k+3,k+4,k+1),(k+1,k+4,k+5,k+2)])
                mesh('Herb • basil',vs,fs,st,matte)
cuttingboards();towel();bowl();season()
save(out,'Service')
if '--preview' in sys.argv:review()

