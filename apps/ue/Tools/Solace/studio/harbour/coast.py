import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent))
from quay import *
def sky():
    m=Mass("Sky • Light from the north")
    def skycolor(el,az):
        h=sin(radians(el))
        c=mix('fff0d7','a9d8eb',max(h*3.9,0)**.82)
        c=mix(c,'5595c0',clamp((h-.25)*1.55)**.85)
        glow=exp(-((az-25)/30)**2-((el-19)/25)**2)
        return mix(c,'fff6d6',glow*.45)
    for a in range(-100,100,4):
        for e in range(-95,95,3):
            d=[(a,e),(a+4,e),(a+4,e+3),(a,e+3)]
            m.face([at(u,1500*cos(radians(v)),1500*sin(radians(v))) for u,v in d],[skycolor(v,u) for u,v in d])
    m.finish()
    m=Mass('High cirrus')
    for j in range(29):
        a=R(-92,92);e=R(6,60);size=R(2,19);h=R(.04,.36)
        if j<2:a,e,size,h=-51+j*.5,33+j*.95,11+2*j,.15
        for k in range(8):
            d=[]
            for q,sign in [(k,-1),(k+1,-1),(k+1,1),(k,1)]:
                u=a+size*q/8
                v=e+sin(pi*q/8)*h*sign+.15*noise(q*.41)+.065*q
                d.append((u,v,q/8))
            m.face([at(u,1260*cos(radians(v)),1260*sin(radians(v))) for u,v,s in d],[mix(skycolor(v,u),'fff6ed',.65*sin(pi*s)) for u,v,s in d])
    m.finish()
    for j,(az,el,w,h) in enumerate([(-92,8,24,21),(-67,11,15,13),(-45,27,24,8),(-22,6,27,14),(10,5,12,3),(37,9,22,27),(62,7,18,14),(96,19,26,5),(-16,42,13,3)]):
        m=Mass('Cumulus %02d'%j)
        r0=R(720,950)
        for k in range(60):
            x=R(-1,1)
            amp=clamp(.9-abs(x+.23)*.82+.14*sin(8*x+az)+.09*cos(16*x))
            dz=h*amp*(R(.07,.82) if k>=11 else .75)
            rise=min(dz+1.5,h*.31)*(1-x*x*.79)*R(.5,1)
            span=(w*.21+rise*.44)*R(.7,1.22)
            rd=r0+R(-56,45)
            radius=rd*pi/180
            p=at(az+x*w,rd,rd*math.tan(radians(el+dz)))
            s=(radius*(span*.82),radius*span,radius*rise)
            mist=mix('c1d4ea','fffbe9',clamp((dz/h-.31)*1.2))
            m.mound(p,s,mist,'fffbed',14,8,.021)
            for q in range(3):
                offset=V((R(-.9,.84)*s[0],R(-.85,.9)*s[1],R(-.62,.7)*s[2]))
                f=R(.20,.59)
                m.mound(p+offset,tuple(v*f for v in s),mist,'fffcef',9,6,.041)
        for k in range(12):
            x=R(-.91,.93)
            p=at(az+x*w,r0-95,(r0-95)*math.tan(radians(el+R(-.5,1))))
            m.mound(p,(45.,R(47,118),R(2,9)),'d0dfec','f1f3ee',11,6,.05)
        m.finish()
def ridges():
    for j in range(4):
        r=730-j*101.
        m=Mass('Foothills %d'%j)
        pairs=[]
        for k in range(405):
            a=-101+k*.5
            h=(.056-j*.018+.036*noise(11*j+a*.41)+.012*noise(a*2)+.04*cos(a*.15-j)+R(0,.003))*r
            c=mix('b3cdd9','759ab3',.2*j+.12*noise(k))
            pairs.append((at(a,r,h),at(a,r,-24),c))
            if k:
                p,q,s=pairs[-2];P,Q,S=pairs[-1]
                m.face([p,q,Q,P],[s,rgb('dbe4dd'),rgb('dbe4dd'),S])
        m.finish()
def water():
    m=Mass('Water and reflected light')
    for j in range(70):
        r1=0 if j==0 else 1.104**j;r2=1.104**(j+1)
        for i in range(-96,96,3):
            p=[(i,r1),(i+3,r1),(i+3,r2),(i,r2)]
            def tint(a,r):
                c=mix('519799','aed8da',r/161)
                c=mix(c,'f5e8ca',.52*exp(-((a-24)/11)**2))
                return mix(c,'d7dedc',clamp((r-130)/50))
            m.face([at(a,r,-17) for a,r in p],[tint(a,r) for a,r in p])
    m.finish()
    m=Mass('Ripples')
    for i in range(2890):
        a=R(-91,91) if i<2390 else R(16,35)
        r=R(28,191)
        p=at(a,r,-16.975)
        w=R(.2,2.5)
        m.quad(p,normal(a)*w+unit(a)*R(-.14,.14),unit(a)*R(.06,.3),C(['faf0cd','ffffff']) if 14<a<34 else C(['8abbc6','6fabb6','bfdada','96c4cd','b4d7d5']))
    m.finish()
def highrise(m,pos,ang,height,width,depth,paint,glass,nfloors,fins,style=0):
    p=V(pos);side=normal(ang);forward=-unit(ang)
    m.box(p,depth,width,height,paint,ang)
    front=p+forward*(depth/2+.02)
    step=height/nfloors
    line=width/fins
    # Glass is slightly warmer close to the skyline.
    for j in range(nfloors):
        base=front-side*(width*.47)+Z*(step*(.18+j))
        a=side*width*.94;b=Z*(step*.69)
        tone=mix(glass,'aecfde',.4*j/nfloors)
        m.quad(base,a,b,[tone,tone,tone*.84,tone*.84])
        if style==0 and j%2==0:
            m.quad(base+forward*.04,a,Z*(.1*step),paint)
        if style==2 and j%3==0:
            m.box(base+side*(width*.47)+forward*.16,.49,width*.97,.27,paint,ang)
        for k in range(fins):
            if random.random()<.19:
                g=base+side*line*(k+.02)+forward*.059
                m.quad(g,side*(line*.85),b*(.77 if k%2 else .99),mix(glass,C(['fef5d5','87b3c9','ffcea9','d2e4e9']),R(.22,.75)))
    for k in range(1,fins):
        s=(k/fins-.5)*width
        m.quad(front+side*s+forward*.12,side*line*(.25 if style==1 else .084),Z*height,paint)
    m.box(p+Z*height,depth+.35,width+.35,.45,paint,ang)
    m.box(p+Z*(height+.4),depth*R(.32,.75),width*R(.25,.8),R(1.2,3.4),paint,ang)
    if height>48:
        m.bar(p+Z*height,p+Z*(height+R(5,14)),.14,paint)
def city():
    for j,(dist,haze,base,count) in enumerate([(310,.71,54,49),(240,.49,39,34),(174,.30,21,24)]):
        m=Mass('City • tier %d'%j,haze=haze)
        for k in range(count):
            a=-94+(k+.5)*188/count+R(-1.2,1.2)
            w=R(.56,1.03)*dist*3.14159/count
            h=base*R(.24,1.36)*(1+.67*exp(-((a+28)/14)**2)+.44*exp(-((a-51)/11)**2))
            if abs(a-20)<13:h*=.51
            pos=at(a,dist+R(-17,14),-16)
            highrise(m,pos,a+R(-26,26),h,w,w*R(.61,1.1),C(['f4e9cd','e8e5da','d4e1e7','eadaca','dfdbcd']),C(['507c9a','6b8998','517395','7fa3ad']),int(h/3)+1,I(3,8),k%3)
        m.finish()
    m=Mass('Signal • double fin tower',haze=.36)
    for d,h in [(-2,97),(2,81)]:
        pos=at(-28+d,210,-16)
        highrise(m,pos,-12,h,13,14,'ecf1ef','568ca7',int(h/3),6,1)
        for side in (-1,1):
            p=pos+normal(-12)*(side*6.5)
            m.box(p+Z*(h-.5),14,.42,6 if side<0 else 2.5,'faede0',-12)
        m.box(pos+Z*(h+2),8,6,6,'76a4b5',-12)
    m.finish()
    m=Mass('Tree line across the quay',haze=.43)
    for k in range(77):
        a=k*2.5-95
        m.box(at(a,155,-17),4,7.,2.4,'afb0ac',a)
        for h in range(2):
            m.mound(at(a+R(-1,1),R(154,161),-14),(5.,4.,R(2,7)),'408088','86a989',7,4,.17)
    m.finish()
def bridge():
    m=Mass('Westward viaduct',haze=.21)
    def b(y):return V((-99+.18*y,y,-7.2+1.2*exp(-((y-18)/53)**2)))
    for y in range(-129,172,7):
        p=b(y);q=b(y+7)
        m.quad(p,q-p,Z*1.12,'636478')
        m.quad(p+Z*1.12,q-p,-X*3.7,'f1dbc0')
        for z in [.16,.91,1.36]:
            m.bar(p+Z*z,q+Z*z,.107,'ffe3bc')
        if y%21==4 and (y<-25 or y>52):
            m.box(p-Z*15,3.2,1.5,15,'bac6c4')
        m.bar(p+Z,p+Z*2.95,.055,'a89b8e')
    for y in [-25,52]:
        p=b(y)
        m.box(p-Z*15,5.,3.0,16.5,'d8c8aa')
        foot=V((p.x,p.y,-17))
        m.box(foot,6.1,4.17,.99,'627d8a')
        m.box(foot+Z*.94,6.35,4.33,.33,'ecdecc')
        for k in range(32):
            c=foot+V((R(1,22),R(-3,.3),R(.021,.047)))
            m.quad(c,unit(y*.58)*R(.3,1.38),Y*R(.38,4.1),C(['7aa9b0','79abb5','b6d1c2','6899a7']))
        for o in [0,-3.25]:
            foot=p+X*o
            m.bar(foot,foot+Z*26,.69,'f1c49b',8)
            m.bar(foot+Z*26,foot+Z*27,.69,'d67159',8)
        for dy in [-1,1]:
            for i in range(1,10):
                m.bar(p+Z*(25-i*.89),b(y+dy*(4+i*3.5))+Z*1.09,.095,'fff1dc')
        m.bar(p+Z*24,p-X*3.25+Z*24,.58,'ffcc99')
    m.finish()
def boats():
    m=Mass('Water taxis and sails',haze=.13)
    for j,(a,r) in enumerate([(-78,55),(-35,89),(-11,54),(-5,75),(27,83),(65,54)]):
        p=at(a,r,-17)
        for h in range(9):
            c=p+unit(a)*(-.45*h)+Z*.015
            m.quad(c-normal(a)*1.18,normal(a)*R(1.,2.94),unit(a)*.33,C(['7daeb1','8bbdbc','74aaac']))
        # Tapered chine and two-tone toe rail with a short wake.
        q=normal(a)
        for i in range(10):
            a0=(i-5)/5;a1=(i-4)/5
            v0=p+q*2.42*a0;v1=p+q*2.42*a1
            h0=.86*(1-a0*a0);h1=.86*(1-a1*a1)
            for sign in (-1,1):
                c0=v0+unit(a)*sign*h0;c1=v1+unit(a)*sign*h1
                m.face([c0,c1,c1+Z*.41,c0+Z*.41],'ffffe3')
                m.face([c0+Z*.15,c1+Z*.15,c1+Z*.21,c0+Z*.21],C(['bd5f4c','7c98a7']))
                m.face([c0+Z*.41,c1+Z*.41,v1+Z*.41,v0+Z*.41],'d8ad87')
        m.box(p+Z*.415,.68,1.53,.23,'93bed1',a)
        m.bar(p+Z*.42,p+Z*4.95,.052,'e6d2aa')
        if j in (1,4):
            m.box(p+Z*.44,1.83,3.2,.65,'799cae',a)
            m.box(p+Z*1.08,1.88,3.4,.18,'fffbf0',a)
            continue
        m.face([p+Z*.73,p+Z*4.89,p+normal(a)*1.86+Z*.68],C(['fff9e9','fbf0df','de997c']))
        m.face([p+Z*4.37,p+normal(a)*.66+Z*4.6,p+Z*4.9],'e97649')
        m.bar(p+Z*.79,p+normal(a)*1.88+Z*.77,.044,'c98f69')
        m.face([p+Z*.73-normal(a)*.21,p+Z*4.10-normal(a)*.1,p-normal(a)*1.57+Z*.86],'f2e6d7')
        for d in (-1,1):
            m.bar(p-normal(a)*1.9+unit(a)*d*.5,p-normal(a)*6.3+unit(a)*d*1.3,.061,'dbf1e7')
    m.finish()
sky();ridges();water();city();bridge();boats()
if '--bay' in sys.argv:
    render(far,'Bay',1024,5)

