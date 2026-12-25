"""Tidal street. All foreground geometry is rendered from the ground-relative camera."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from quay import *
def tree(m,p,h,seed=0):
    bark='77635a';f=h/7
    s=p+V((.13,-.29,.57*h))
    m.bar(p,s,.16*f,bark)
    shade,shine=[('437774','abcd6b'),('4e7970','d4d880'),('387478','93c785'),('397669','9ecb71')][seed%4]
    for i in range(9):
        a=47*i+seed*8
        branch=s+at(a,f*R(1.1,2.5)*(1-.61*i/7),(.11+.24*i/7)*h)
        m.bar(s-Z*.19,branch,.074*f,bark)
        m.mound(branch,(1.46*f,1.34*f,1.12*f),shade,shine,9,6,.19)
        for j in range(9):
            size=R(.26,.83)*f
            crown=branch+at(j*46,R(.51,1.61)*f,R(-.56,1.08)*f)
            m.mound(crown,(size*1.24,size,size*.87),shade,mix(shine,'ffe5a3',R(.04,.28)),7,4,.17)
            for k in range(5):
                pnt=crown+at(R(0,360),R(.4,1.29)*size,R(.18,.86)*size)
                m.mound(pnt,(.38*size,.36*size,.29*size),mix(shade,shine,.41),shine,5,3,.3)
def cafe(m,p,a,w,h,clay,body):
    s=normal(a);n=-unit(a);D=7.9
    m.box(p,D,w,h,body,a)
    f=p+n*(D/2)
    rows=round(h/3.04);sp=h/rows
    cols=round(w/3.6);bay=w/cols
    m.box(f-Z*.08,.33,w+.15,.7,'928a7c',a)
    for j in range(rows):
        for k in range(cols):
            b=f+s*((k+.5)*bay-w/2)+Z*(j*sp+.52)
            rw=bay*.67
            glass=C(['668ea4','86a4b2','78a1b6','6c899c'])
            m.box(b,.14,rw+.19,2.05,'c7c3a6',a)
            m.quad(b+n*.081-s*rw/2+Z*.08,s*rw,Z*1.81,[rgb('a8c4c9'),rgb(glass),rgb('55768c'),rgb('7596a5')])
            if R(0,1)>.38:m.quad(b+n*.089-s*rw*.47+Z*.09,s*(rw*R(.15,.43)),Z*1.81,'d9d3bf')
            m.box(b+n*.087,.045,.061,1.91,'eadcc0',a)
            m.box(b+n*.099+Z*.166,.13,rw+.06,.101,'ecdfc4',a)
            m.box(b+n*.105+Z*1.475,.14,rw+.09,.071,'e4debe',a)
            m.box(b+n*.101+Z*1.97,.31,rw+.25,.18,'ffebc6',a)
            if j==0 or j==rows-1:
                canopy=b+Z*2.1+s*(rw*.55)+n*.11
                for r in range(7):
                    m.quad(canopy-s*(rw*1.10*r/7),-s*(rw*1.10/7),n*.93-Z*.45,clay if r%2==0 else 'fff2ce')
                    m.quad(canopy-s*(rw*1.10*r/7)+n*.93-Z*.45,-s*(rw*1.10/7),-Z*.13,clay if r%2==0 else 'ded8b9')
            if j>0 and (j+k)%2==0:
                m.box(b+n*.51-Z*.38,1.05,rw+.36,.19,'dfdbc6',a)
                v=b+n*1.01-Z*.18
                m.box(v,.055,rw+.29,.64,'7b9998',a)
                m.box(v+Z*.65,.085,rw+.36,.084,'efe0bf',a)
                for l in [-1,1]:
                    m.box(v+s*l*(rw*.5+.12),.1,.097,.69,'607481',a)
                    m.mound(v+s*l*(rw*.4)+Z*.68,(.34,.43,.28),'397063','aec67d',8,5,.27)
        m.box(f+Z*(sp*j-.12),.42,w+.18,.17,'f8e5bd',a)
    # Roof hipped on both street faces, with warm seams and vent stacks.
    z=p+Z*h
    m.box(z,.35+D,w+.7,.26,'937968',a)
    for side in (-1,1):
        base=z+n*(D/2+.29)*side+Z*.27
        rise=Z*1.85-n*(D/2+.29)*side
        m.quad(base-s*(w/2+.3),s*(w+.6),rise,clay)
        for k in range(int(w*3.3)):
            e=base+s*(k/3.3-w*.5)
            m.bar(e,e+rise,.046,mix(clay,'ffd79a',.4),4)
        q=z+Z*.255+s*side*w/2
        m.face([q+n*D/2,q-n*D/2,q+Z*1.85],body)
    m.bar(z+Z*2.16-s*w*.56,z+Z*2.16+s*w*.56,.14,'f4c090')
    for k in [-1,1]:
        c=z+Z*1.12+s*(k*w*.26)+n*.74
        m.box(c,.61,.73,1.89,body,a)
        m.box(c+Z*1.91,.77,.86,.24,'ac8066',a)
def street():
    random.seed(94)
    m=Mass('Esplanade • paving',near,.14)
    for i,(start,stop,tint) in enumerate([(-54,-29,'c7bead'),(-29,-25,'d5baa1'),(-25,-20,'c6bc9f'),(-20,-17,'a1b59b'),(-17,-8,'72808b'),(-8,-7,'bbaa94'),(-7,8,'b2aca0')]):
        if not i:start=-35
        m.quad(V((start,-85,-15.5)),Y*170,X*(stop-start),tint)
        m.box(V((start,0,-15.48)),.18,170,.05,'f7e9bc')
    for k in range(-31,32):
        m.box(V((-12.5,k*3,-15.48)),.081,1.57,.04,'f8da82')
    for k in range(10):
        m.box(V((-16.45+k*.89,4,-15.46)),.46,3.56,.05,'eeeccf')
    for r in (-24.25,-22.85):
        m.box(V((r,0,-15.46)),.115,170,.05,'576974')
    for k in range(-40,41):
        m.bar(V((-34.8,2*k,-15.5)),V((-34.8,k*2,-14.25)),.064,'576a73')
    for z in [-14.24,-14.89]:
        m.bar(V((-34.8,-82,z)),V((-34.8,82,z)),.066,'f7e4c6')
    for y in range(-55,54,11):
        p=V((-18.4,y,-15.45))
        m.bar(p,p+Z*6.6,.085,'455b6b')
        m.bar(p+Z*6.55,p+Z*6.79+X*2.53,.091,'536773')
        m.box(p+Z*6.57+X*2.3,.76,.37,.27,'e9e8cd')
    m.finish()
    for a,d,w,h,clay,body in [(-83,20,13,21,'617690','eee2cf'),(-55,25,12,15.8,'cb7653','ffd7a2'),(-36,33,8,8.5,'577a86','f2dfc5'),(48,33,12,11.6,'c77355','f7e6c7'),(72,25,11,19,'708490','ffeecc'),(95,18,10,20,'aa866e','ede2bd')]:
        m=Mass('Bay house • %d'%a,near,.16)
        cafe(m,at(a,d,-15.56),a+12,w,h,clay,body);m.finish()
    m=Mass('Shore • trees',near,.12)
    for j,(x,y,h) in enumerate([(-18,8,7),(-19,13,9),(-18,16,7),(-20,-15,9),(-19,-9.6,6),(-19,-5,6.7),(-31,-14,9),(-33,11,7.1),(-30,15,7.5),(-5.5,7.5,10.1),(-6,-8.5,9.1),(-6,-15,10.8),(-7,15,9.6)]):
        tree(m,V((x,y,-15.5)),h,j)
    m.finish()
def tram():
    m=Mass('Tram 07',near,.11)
    b=V((-23.5,1.1,-15.28))
    m.box(b,2.32,10.1,2.92,'d86848')
    m.box(b+Z*.95,2.4,10.14,1.6,'f9dea9')
    for j in range(8):
        c=b+X*1.21+Y*((j-3.5)*1.245)
        m.box(c+Z*1.18,.078,1.045,1.19,'476075')
        m.box(c+Z*1.19,.086,.055,1.19,'ebb78c')
    for d in (-1,1):
        m.box(b+Y*d*5.085+Z*1.18,1.94,.079,1.16,'456877')
    m.box(b+Z*2.71,2.52,10.4,.24,'efdcb3')
    m.box(b+Z*2.97,1.27,6.78,.27,'9d9e8b')
    for dy in (-2,2):m.box(b+Z*3.24+Y*dy,1.07,1.27,.172,'e8ded0')
    for dy in (-1,1):
        m.bar(b+Y*dy+Z*3.21,b+Z*4.17,.06,'485970')
    m.bar(b+Z*4.21-X,b+Z*4.21+X,.075,'516079')
    m.bar(b+Z*4.21-Y*18,b+Z*4.21+Y*18,.035,'495870')
    for dy in (-17,17):
        c=b+Y*dy+X*2.45
        m.bar(c-Z*.25,c+Z*4.65,.093,'415973')
        m.bar(c+Z*4.53,c+Z*4.21-X*3,.063,'6b7784')
    m.finish()
street();tram()
if '--test' in sys.argv:render(near,'Shore',1024,6)

