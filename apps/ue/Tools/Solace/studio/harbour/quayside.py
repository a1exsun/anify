"""Small scale waterfront details for low viewing angles."""
from quay import *
def promenade():
    random.seed(117)
    m=Mass('Linear park',near,.11)
    for j in range(-18,18):
        for k in range(6):
            x=-6.4+k*1.25;y=j*1.18+(.59 if k%2 else 0)
            m.quad(V((x,y,-15.483)),X*1.233,Y*1.159,C(['d7ceba','cbc6b4','d4cbb8','cdc7b9']))
    for j in range(-5,6):
        y=4.32*j
        if 0<j<2:continue
        m.box(V((-6.85,y,-15.46)),1.53,3.56,.31,'faf1d4')
        m.box(V((-6.85,y,-15.15)),1.36,3.39,.04,'506060')
        for i in range(10):
            p=V((-6.85+R(-.35,.35),y-1.43+.307*i,-15.11))
            m.mound(p,(.44,.41,R(.21,.63)),'3f6a65','98bf76',8,4,.23)
            if j%2:
                for k in range(4):
                    m.mound(p+V((R(-.26,.26),R(-.22,.22),R(.16,.57))),(.14,.13,.11),'ba6d68','f59972',6,4,.13)
        if j%2==0:
            p=V((-5.32,y,-15.4))
            for s in (-1,1):
                m.box(p+s*Y*.82,.55,.14,.43,'516779')
                m.box(p+s*Y*.82+X*.195,.087,.1,.85,'516779')
            for n in range(5):
                m.box(p+X*(-.24+n*.112)+Z*.405,.102,2.05,.072,'bb7750')
            for n in range(2):
                m.box(p+X*.205+Z*(.614+.15*n),.087,2.06,.14,'d48d56')
    for j in [-15,-9,-3,3,9,15]:
        m.box(V((-3.8,j,-15.462)),.46,.46,.022,'988b7d')
        for k in range(3):
            m.box(V((-3.8,j+(k-1)*.112,-15.438)),.41,.039,.02,'d0c0b8')
    m.finish()
def streetcar():
    m=Mass('Tram • electric',near,.13)
    b=V((-23.5,1.1,-15.28))
    for z in (.73,2.55):
        m.box(b+Z*z,2.43,10.2,.067,'fcd479')
    for y in [-3.76,3.76]:
        p=b+X*1.26+Y*y
        m.box(p,.06,1.11,2.56,'8b433b')
        for k in (-1,1):
            m.box(p+X*.047+Y*.269*k+Z*.22,.042,.48,2.29,'cfc79e')
            m.box(p+X*.093+Y*.269*k+Z*1.16,.023,.41,1.13,'50657a')
    for y in (-2.52,0,2.52):
        m.box(b+Y*y+Z*3.17,1.11,1.,.26,'d5c5ac')
    for i in range(-10,10):
        m.box(V((-22.7,i*.87,-15.44)),.33,.136,.07,'89887e')
        m.box(V((-24.39,i*.87,-15.44)),.33,.136,.07,'89887e')
    m.finish()
def seats():
    m=Mass('Terrace',near,.105)
    for j,(x,y) in enumerate([(-27,-7),(-29.7,-4),(-27,10),(-28,6.8)]):
        o=V((x,y,-15.49))
        m.bar(o,o+Z*2.93,.045,'be8054')
        m.bar(o+Z*.73,o+Z*.81,.66,'ffeecc',14)
        for k in range(4):
            b=o+unit(90*k+17)*.93
            m.bar(b,b+Z*.46,.189,'6d8593')
            m.bar(b+Z*.46,b+Z*.50,.228,'ffcc91')
        for k in range(10):
            a=o+Z*2.15+unit(36*k)*1.39
            b=o+Z*2.15+unit(36*k+36)*1.39
            c=o+Z*2.90
            tone='fff0d1' if k%2 else ['db895c','5daca4','df8e53','76a3ac'][j]
            m.face([a,c,b],tone)
            m.quad(a,b-a,-Z*.14,mix(tone,'734c3f',.17))
    m.finish()
promenade();streetcar();seats()

