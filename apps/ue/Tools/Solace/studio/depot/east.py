"""The observatory line. Two painted projection shells, looking east from the gallery."""
import sys
from pathlib import Path
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent/'harbour'))
import quay
quay.out=root
from quay import *
cam.rotation_euler=X.to_track_quat('-Z','Y').to_euler()
cam.name='East projection'
far.name='I | Blue mountains'
near.name='II | The observatory line'
mat.name='East • Atmosphere'
def polar(a,r,z):return V((cos(radians(a))*r,sin(radians(a))*r,z))
def panorama():
    m=Mass('Morning • south blue')
    def sky(h,a):
        v=clamp(h/36)
        return mix(mix('ffeac6','9ed4ed',clamp(h/18)**.56),'397db7',v*.68+clamp((h-35)/55)*.28)
    def dome(a,e,r):return polar(a,r*cos(radians(e)),r*sin(radians(e)))
    for a in range(-100,100,5):
        for h in range(-92,92,2):
            pts=[(a,h),(a+5,h),(a+5,h+2),(a,h+2)]
            m.face([dome(u,v,2010) for u,v in pts],[sky(v,u) for u,v in pts])
    m.finish()
    for i,(a,e,w,h) in enumerate([(-85,12,25,18),(-48,10,21,11),(-36,30,15,5),(-8,7,22,6),(36,9,16,18),(63,12,19,10),(85,29,9,6),(7,47,23,11)]):
        m=Mass('Billows %02d'%i)
        for k in range(61):
            dx=R(-1,1)
            y=(1-dx*dx)*(.62+.21*cos(8*dx+.3)+.14*sin(dx*14-.45))
            p=dome(a+w*dx,e+h*R(.2,1)*y,1550+R(-60,60))
            width=R(.14,.35)*w*23
            j=h*23*R(.18,.4)*y+9
            for d in range(3):
                f=1 if d==0 else R(.27,.6)
                t=p+V((R(-.4,.4)*width,R(-.75,.75)*width,R(-.58,.4)*j))*(d>0)
                m.mound(t,(width*f,width*f,j*f),mix('c4d9ea','fbf8ef',y*.82),'fffced',11,6,.042)
        m.finish()
    for i in range(5):
        m=Mass('Foothills '+str(i))
        r=1100-156*i
        for k in range(641):
            a=-100+k*5/16
            h=(.204-.031*i+.04*noise(.33*a+31*i)+.01*noise(a*1.8+i)+.055*sin(.142*a+1.5*i)+R(0,.003))*r
            c=mix('abc4da','466f89',.18*i+.04*noise(.19*k))
            P,Q=polar(a,r,h),polar(a,r,-90)
            base=mix('fbe6ca','95c8c7',i*.19)
            if k:m.face([p,q,Q,P],[b,base,base,c])
            p,q,b=P,Q,c
        m.finish()
    m=Mass('Valley floor')
    m.quad(V((-20,-1050,-15.6)),X*1200,Y*2100,'8ca099')
    m.finish()
def suburb():
    random.seed(432)
    for t in range(3):
        m=Mass('Shops and tenements %d'%t,far,.68-.154*t)
        for i in range(77-16*t):
            a=-93+i*186/(76-16*t)
            r=(254-86*t)*R(.94,1.08)
            p=polar(a,r,-15.5)
            height=R(12,41)-t*4
            if abs(a-9)<8:height*=.56
            w=R(7,16);dep=R(7,13)
            tone=C(['dbac8b','eedbc3','cc8c6f','b4b8b7','eab798','778e9c','b37c6c','cbb9aa'])
            m.box(p,dep,w,height,tone,-a)
            ax=polar(a,1,0)
            side=polar(a+90,1,0)
            e=p-ax*(dep*.5+.04)
            m.box(p+Z*height,dep+.3,w+.3,.41,C(['9c6551','758b99','9a7771','eed8b9']),-a)
            m.box(p+Z*(height+.41),dep*.51,w*.61,R(.5,2),tone,-a)
            for j in range(1,int(height/3.3)):
                m.quad(e+Z*(j*3.3)+side*(-w*.46),side*(w*.92),Z*1.65,C(['537389','6c8896','878f95']))
            for s in range(1,6):
                m.quad(e+Z*3+side*((s/6-.5)*w)-ax*.05,side*.45,Z*(height-3.1),tone)
        m.finish()
def balloons():
    m=Mass('Festival')
    for i,(a,h,r,d) in enumerate([(10,16,168,6.7),(16,13,229,4.2),(-31,18,188,3.2),(53,22,160,6.8)]):
        p=polar(a,r,r*math.tan(radians(h)))
        for j in range(28):
            for k in range(9):
                def point(t,s):
                    q=pi*(s/9)
                    return p+polar(t*360/28,d*sin(q)*(.89-.16*cos(q)),d*(1.11*cos(q)-.34*(s/9)**7))
                c=['d0624e','4d9790','a47b98','e99842'][i]
                if j%4<2:c='fff1c8'
                if k in [5,7]:c=['fbd281','de9453'][k==7]
                m.face([point(j,k),point(j+1,k),point(j+1,k+1),point(j,k+1)],c,.81+.17*sin(tau*j/28-.6)+.13*(1-k/9))
        for s in (-1,1):m.bar(p+Y*d*.35*s-Z*d*1.13,p+Y*d*.1*s-Z*d*1.63,.052,'85694b')
        m.box(p-Z*d*1.84,d*.26,d*.26,d*.26,'995e45')
    m.finish()
def clock(m,p,r,axis=-X,tan=Y):
    def pt(t,d,offset=0):
        return p+(Z*cos(t)+tan*sin(t))*d*r+axis*offset
    for i in range(72):
        a=tau*i/72;b=tau*(i+1)/72
        for u,v,c in [(0,.81,'ffeecd'),(.81,.86,'5b4740'),(.86,.94,'c08642'),(.94,1,'ffe2a2')]:
            face=[pt(a,u),pt(a,v),pt(b,v)]
            if u:face.append(pt(b,u))
            m.face(face,c)
        if i%6!=0:continue
        m.bar(pt(a,.59,.04),pt(a,.77,.04),.057,'423e41')
    for theta,f in ((-pi*.36,.51),(pi/3,.72)):
        m.bar(p+axis*.12,pt(theta,f,.12),.095,'3c3740')
    m.mound(p+axis*.19,(.18,.18,.18),'a76b39','fcd993')
def pavilion():
    m=Mass('Meridian • clock and cupola',near,.075)
    cy=-7.25;cx=39
    p=V((cx,cy,0))
    ochre='d79b63';terra='b2684d';cream='f6d7a8';green='4b948a'
    m.box(p-Z*15.5,6.55,6.55,24.2,ochre)
    for z,w,h,c in [(-3,7,.36,cream),(.8,7,.41,terra),(1.2,7,.46,cream),(7.52,6.85,.22,terra),(7.81,7.06,.41,cream),(8.2,7.34,.3,'745044'),(8.5,7.6,.22,green)]:
        m.box(p+Z*z,w,w,h,c)
    for side,front in [(Y,-X),(X,Y),(X,-Y)]:
        base=p+front*3.323
        for x in (-2.81,2.81):
            m.box(base+side*x-Z*9,.48,.48,16.81,cream)
            m.box(base+side*x+Z*7.28,.64,.64,.47,terra)
        for j in [-1,0,1]:
            o=base+side*(j*1.42)
            m.quad(o-side*.54-Z*2.54,side*1.08,Z*3.03,'535662')
            for k in range(1,7):
                m.quad(o-side*.54-Z*2.6+Z*(k*.42)+front*.025,side*1.08,Z*.094,'955f43')
        clock(m,base+Z*4.66,2.53,front,side)
    prof=[(4.3,8.69),(3.2,9.11),(2.87,9.8),(2.8,10.57),(2.5,11.5),(1.88,12.3),(.8,12.97),(.75,13.31),(.69,14.32),(.94,14.47),(.07,15.73)]
    def rim(i,k):
        r,z=prof[i];return p+polar(k*15,r,z)
    for j in range(24):
        for i in range(len(prof)-1):
            c=green if i!=7 else '433e42'
            m.face([rim(i,j),rim(i+1,j),rim(i+1,j+1),rim(i,j+1)],c,.81-.25*cos(radians(j*15+.2)+.64))
            if j%2==0:m.bar(rim(i,j),rim(i+1,j),.056,'afd3ad' if i<6 else 'dfa658')
    m.bar(p+Z*15.5,p+Z*17,.075,'6b523a')
    m.mound(p+Z*16.32,(.32,.32,.32),'dc8f38','ffe0a5')
    m.finish()


def arches(m,x,y,z,r,w,col,height=0,n=24,half=True):
    p=V((x,y,z))
    for j in range(n):
        a=pi*j/n;b=pi*(j+1)/n
        d=Y*cos(a)+Z*sin(a);e=Y*cos(b)+Z*sin(b)
        if height>0:
            m.face([p+d*r,p+e*r,p+Y*(e.y*r)+Z*height,p+Y*(d.y*r)+Z*height],col)
        else:
            m.face([p+d*r,p+e*r,p+e*(r+w),p+d*(r+w)],rgb(col)*(.92 if j%2 else 1))
def arcade():
    m=Mass('Terminus • ochre stone',near,.126)
    c='c77a4d';g='387979';j='ffe1b0';b='795341'
    m.box(V((43,0,-15.53)),12,71,12.02,c)
    for k in range(-7,8):
        y=-7.25+k*4.78
        if y<-35:continue
        p=V((36.97,y,-6.72))
        m.quad(p-Y*1.3-5*Z,Y*2.6,6.3*Z,'4b6271')
        for v in [-1,1]:
            m.box(p+Y*v*1.38-Z*5,.15,.22,5.3,j)
            m.box(p+Y*v*2.3-Z*8.74,.49,.51,11.93,j)
            m.box(p+Y*v*2.3+Z*2.97,.61,.75,.6,b)
            m.bar(p+Y*v*.43-X*.12-Z*4.96,p+Y*v*.43-X*.12+Z*1.13,.043,'be9160')
        arches(m,36.93,y,-6.72,1.30,.27,c,1.47)
        arches(m,36.91,y,-6.72,1.30,.29,j)
        m.box(p-Z*5.1,.3,3.35,.32,j)
        m.box(p-X*.24-Z*.2,.58,3.23,.16,j)
        for v in (-1,0,1):
            m.box(p+Y*v*1.13+Z*1.92,.063,.98,.62,b)
    for z,w,h,col in [(-4.2,.83,.19,j),(-3.7,.92,.27,b),(-3.42,1.17,.17,j),(-3.25,1.25,.13,g)]:
        m.box(V((37,0,z)),w,71.6,h,col)
    m.finish()
    m=Mass('Finch Street • iron and glass vault',near,.153)
    for k in range(2):
        y=6.6+k*13.3
        p=V((37.06,y,-3.13))
        for i in range(18):
            a=pi*i/18;h=pi*(i+1)/18
            u=(Y*cos(a)+Z*sin(a))*6.66;v=(Y*cos(h)+Z*sin(h))*6.66
            d=p+u;e=p+v
            m.face([p,d,e],mix('4a737e','c1dee0',.6*sin(h)))
            m.face([d,e,e+X*22,d+X*22],mix('6ca0ab','cef1ea',sin(a+.4)))
            for t in range(7):
                m.bar(d+X*t*3.5,e+X*t*3.5,.083,g)
            m.bar(p-X*.09,d-X*.09,.079,g)
            m.bar(d,d+X*22,.093,g)
        for i in [1,2,3,4,5]:
            w=sqrt(6.65**2-i*i)
            m.bar(p-X*.15-Y*w+Z*i,p-X*.15+Y*w+Z*i,.048,'b8cbb5')
        arches(m,36.80,y,-3.13,6.34,.37,'d0b27c')
        arches(m,36.76,y,-3.13,2.55,.16,g)
        for side in (-1,1):
            m.box(p+Y*6.46*side-Z*.4,.97,.42,1.11,g)
            m.bar(p+Y*6.46*side,p+Y*6.46*side+Z*2,.063,'674437')
    m.finish()
    m=Mass('Finials • red slate',near,.12)
    for y in [-30,-20,31]:
        p=V((41,y,-3.21))
        m.box(p,7.8,9.7,2.38,'edb171')
        for s in (-1,1):
            for u in range(4):
                q=p+Y*(u*2.3-3.48)+X*s*3.92
                m.box(q,.1,1.98,1.71,'406376')
                m.box(q+Z*1.71,.2,2.22,.17,j)
            m.box(p+Y*s*4.48,8.36,.52,2.68,j)
        for s in (-1,1):
            q=p+Z*2.42+Y*s*5.27
            m.face([q-X*4.38,q+X*4.38,p+X*2.79+Z*6,p-X*2.79+Z*6],'d47b50' if s>0 else '9b4735')
            q=p+Z*2.42-X*4.38*s
            m.face([q-Y*5.27,q+Y*5.27,p-X*s*2.79+Z*6],'ca6940')
        m.bar(p-X*3.2+Z*6,p+X*3.2+Z*6,.146,b)
    m.finish()
def viaduct():
    m=Mass('Market railway • bridges',near,.091)
    m.box(V((24.4,0,-7.23)),4.6,174,.81,'5d6769')
    for k in range(-10,11):
        p=V((22.06,8.41*k,-11.44))
        m.box(p+Y*4.22+X*2.24-Z*4.1,4.5,1.02,8.42,'b1694f')
        for x in [0,4.5]:
            arches(m,p.x+x,p.y,p.z,3.7,.4,'b66945',4.32)
            arches(m,p.x+x-.03,p.y,p.z,3.69,.425,'e4b488')
        for j in range(16):
            a=pi*j/16;b=pi*(j+1)/16
            u=p+3.69*(Y*cos(a)+Z*sin(a));v=p+3.69*(Y*cos(b)+Z*sin(b))
            m.face([u,v,v+4.51*X,u+4.51*X],'6a5554')
        m.box(p+Y*4.22+X*2.15-Z*.31,4.88,1.49,.3,'edd1a6')
        m.box(p+Y*4.22+X*2.15-Z*4.12,4.88,1.45,.68,'996143')
    for y in (-1,1):
        m.box(V((24.4+.7*y,0,-6.42)),.14,174,.19,'6e6158')
    for k in range(-5,6):
        p=V((25.99,16.82*k+1.23,-6.44))
        m.bar(p,p+Z*5.6,.098,'415666')
        m.bar(p+Z*5.4,p-X*2.39+Z*5.4,.074,'415666')
        m.bar(p+Z*4.22,p-X*1.87+Z*5.39,.053,'415666')
        m.bar(p+Z*5.15-X*1.59,p+Z*5.15-X*1.59+Y*16.82,.033,'534c48')
        for i in range(16):
            def rope(v):return p+Z*(5.5-.34*sin(v*pi/16))+Y*v*16.82-X*1.59
            m.bar(rope(i),rope(i+1),.022,'514c49')
    m.finish()
    for k in range(3):
        p=V((24.4,-18+11.81*k,-6.21))
        m=Mass('Marigold line • coach '+str(k+1),near,.064)
        m.box(p+Z*.38,2.82,11.46,2.03,'e4a036')
        m.box(p+Z*2.04,2.78,11.41,1.39,'f7ddad')
        m.box(p+Z*3.43,2.81,11.52,.21,'426864')
        m.box(p+Z*3.64,2.55,11.19,.17,'94a698')
        m.box(p+Z*3.81,1.19,4.65,.24,'7f9696')
        for j in [-1,1]:
            m.box(p+Y*j*4.1-Z*.031,2.41,1.82,.49,'33383d')
            m.box(p+Y*j*5.717+Z*2.07,2.36,.105,1.13,'385868')
            m.box(p+Y*j*5.76+Z*2.05,.16,.12,1.27,'e7bc65')
            m.box(p+X*j*1.4+Z*1.3,.054,11.43,.21,'43615a')
            for t in range(-4,5):
                o=p+X*j*1.39+Y*1.239*t
                if abs(t)==3:m.box(o+Z*.5,.1,1.15,2.79,'51857e')
                m.box(o+X*j*.06+Z*2.024,.028,1.08,1.11,'264552')
                m.box(o+X*j*.08+Z*2.14,.028,.96,.85,C(['7798a3','63808b','436c78']))
                if abs(t)==3:m.box(o+X*j*.115+Z*.46,.04,.067,2.89,'242e36')
        if k==2:
            for sign in [-1,1]:
                d=p+Z*3.88+Y*2+X*sign*.52
                m.bar(d,d+.89*Y+Z*.63,.056,'453e3f')
                m.bar(d+.89*Y+Z*.63,d+Z*1.27,.056,'453e3f')
            m.bar(p+Z*5.15+Y*1.73-X,p+Z*5.15+Y*1.73+X,.069,'322f32')
        m.finish()

def plane_trees():
    random.seed(5027)
    m=Mass('Avenue • bluestone',near,.076)
    m.box(V((32,0,-16.57)),73,370,1.02,'b7ac98')
    m.box(V((10,0,-15.58)),9,370,.06,'75767b')
    for j in range(-32,33):
        m.box(V((10,4*j,-15.514)),.085,2.38,.007,'ffefd6')
    for side in [-1,1]:
        m.box(V((10+4.31*side,0,-15.51)),.123,370,.007,'fff0d3')
        m.box(V((10+4.59*side,0,-15.58)),.25,370,.194,'e6d3be')
        m.box(V((10+6.97*side,0,-15.58)),4.53,370,.18,'cbbeaa')
    for j in range(-7,8):
        p=V((16.24,j*5.84,-15.41))
        m.box(p,2.19,4.48,.39,'e0d3b6')
        m.box(p+Z*.39,2.0,4.3,.018,'4d6256')
        for k in range(7):
            m.mound(p+V((R(-.53,.54),R(-1.55,1.55),.51)),(.52,.81,.61),'396557','a9bf5a',8,4,.15)
    m.finish()
    for j,(x,y,h,r,t) in enumerate([(16.3,-16,14,4,0),(17,14,13,5.42,1),(16.65,3.59,7.39,3.79,1),(16,-6.28,6.8,3.55,0),(28,32,16,7,1),(32,21,17,5,0),(9,34,20,7,0),(6,-32,17,6,1),(28,-33,19,7,0),(8,-22,14,5,0),(4.46,-7.8,10,3.11,1),(4.08,12.36,12,4,0)]):
        p=V((x,y,-15.43));m=Mass('Avenue • '+('plane','flowering cherry')[t]+' %02d'%j,near,.074)
        m.bar(p,p+Z*(h*.71),r*.066,'6d5143',7)
        for k in range(16):
            a=k*2.4
            s=sqrt(k/16)
            q=p+Z*(h-r*s*s*.86)+V((cos(a),sin(a),0))*s*r*.81
            m.bar(p+Z*(h*.48),q,r*.026,'52443c',5)
            c1,c2=C([('244d48','93b75a'),('3a6350','bdcf74'),('295954','80ad72')]) if not t else C([('a86770','ffd2c7'),('a4666b','efa5a2'),('a98284','ffd6cd')])
            for i in range(7):
                a1=R(0,tau);v=r*R(.14,.32)
                delta=V((cos(a1),sin(a1),R(-.62,.62)))*r*R(.04,.34)
                m.mound(q+delta,(v,v,v*.9),c1,c2,9,5,.29)
        m.finish()
def run():
    panorama();suburb();balloons()
    pavilion();arcade();viaduct();plane_trees()
    sys.path.insert(0,str(root))
    import market,sunlight
    scene['Projection']='O=(15,4.925,1.6) relative, east +X, u increases towards +Y after encode. R=32 m.'
    finish('Depot',*map(int,sys.argv[sys.argv.index('--')+1:]))
run()
