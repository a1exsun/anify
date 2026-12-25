"""Lacquer pond • composite a paired carp print, two jacquard hems, a book jacket and jar band."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def finish(a,b,amt):
    w,h=im.width//4,im.height//4
    field(w,h)
    paper=noise(w,h)*amt+noise(w//5,h//6)*amt*.43
    save(a,b,np.asarray(im.resize((w,h),Image.Resampling.LANCZOS))+paper[...,None])
def ripple(cx,cy,r,paintcol,n):
    for k in range(n):
        a=r+9*k
        for b in (rng.uniform(0,.4),3.36+rng.random()*.4):
            l=2.41*rng.uniform(.68,1.11)
            draw([(cx+a*cos(q),cy+.72*a*sin(q)) for q in np.linspace(b,b+l,69)],paintcol,1.7)
def pad(cx,cy,r,t,c):
    def p(a,m=1):
        return cx+r*m*cos(a+t),cy+.84*r*m*sin(a+t)
    paint([(cx,cy)]+[p(a,1+.033*cos(9*a)) for a in np.linspace(.26,6.07,102)],c)
    for a in np.linspace(.38,5.99,13):
        draw([(cx,cy),p(a,.22),p(a+.09,.55),p(a,.87)],'#bfd191',1.4)
def flower(cx,cy,r):
    for j in range(3):
        for i in range(7):
            a=i*tau/7+j*.47
            s=r*(1-j*.24)
            pts=np.linspace(0,1,26)
            def p(v,z):
                return (cx+s*v*cos(a)-z*s*sin(a),cy+.81*s*(v*sin(a)+z*cos(a)))
            paint([p(v,.194*sin(v*pi)) for v in pts]+[p(v,-.194*sin(v*pi)) for v in pts[::-1]],['#c78572','#ffd4a2','#ffedbe'][j])
            draw([p(.25,.02),p(.8,0)],'#d39568',1)
    ellipse(cx,cy,r*.21,r*.17,lemon)
def carp(cx,cy,t,scale,base,other,flip):
    def p(a,b):
        y=flip*(b+28*sin((a-9)*.023)+.003*(a-80)**2-19)
        return (cx+scale*(a*cos(t)-y*sin(t)),cy+scale*(a*sin(t)+y*cos(t)))
    def poly(path,c):
        paint([p(a,b) for a,b in path],c)
    def line(path,c,w):
        draw([p(a,b) for a,b in path],c,w)
    def width(a):
        return 44*sqrt(max(0,1-((a-10)/123)**2))*(1.06-.005*(a+16))
    for side in (-1,1):
        for path in [[(117,0),(150,10),(170,28),(195,36),(214,34),(198,23),(173,1),(147,-3)], [(-52,27),(-48,44),(-25,69),(9,66),(-10,34)],[(34,20),(41,38),(75,49),(60,21)]]:
            poly([(x,y*side) for x,y in path],base)
            for b in [.3,.6,.87]:
                x0,y0=path[0];x1,y1=path[2];x2,y2=path[3]
                line([(x0,side*y0),((x1+x0)*.5,side*(y0+(y1-y0)*b*.55)),(x1+(x2-x1)*.35,side*(y0+(y1-y0)*b))],other,1.35)
    r=list(np.linspace(-113,131,91))
    poly([(x,width(x)) for x in r]+[(x,-width(x)) for x in r[::-1]],base)
    for a,b in [(-102,-58),(-38,3),(21,55),(70,94)]:
        sign=(-1 if a>0 else 1)
        h=list(np.linspace(a,b,39))
        poly([(x,(width(x)-.1)*sign) for x in h]+[(x,sign*width(x)*(.99-1.58*sin((x-a)*pi/(b-a))+.105*sin(x*.57))) for x in h[::-1]],other)
    for x in range(-52,98,9):
        for y in range(-36,43,10):
            b=y+(5 if x%2 else 0)
            if abs(b)+9<width(x):line([(x+5*cos(z),b+5*sin(z)) for z in np.linspace(-1.44,1.44,9)],'#bf853d',1.15)
    for s in [-1,1]:
        line([(-104,9*s),(-128,14*s),(-138,24*s)],ivory,1.8)
        a,b=p(-86,s*24)
        ellipse(a,b,6*scale,6*scale,'#e6aa47');ellipse(a,b,4.4*scale,4.4*scale,navy)
        ellipse(a+1,b-1,1.4,1.4,ivory)
        line([(-78,12*s),(-66,22*s),(-63,35*s)],'#ae6339',2)
pen(992,480,'#143e47')
for i in range(46):
    a=rng.randint(-450,865);b=rng.randint(0,480)
    draw([(a+k,b+31*sin(.014*(a+k+6*i))+57*sin(k*.0036)) for k in range(0,780,5)],rng.choice(['#225357','#275650','#1f5052']),rng.uniform(2,13))
for x0,y0 in [(92,167),(689,395),(426,-60),(810,147),(287,330)]:
    ripple(x0,y0,102,'#70a490',4)
for a in [(99,130,85,.5,mint),(8,2,105,1.2,pine),(229,28,91,1.78,'#758553'),(941,327,124,-1.99,mint),(821,455,83,-2.17,'#648363'),(18,436,92,.1,pine),(889,29,65,2.8,pine)]:
    pad(*a)
for e in [(154,96,61),(880,382,51),(43,362,43)]:
    flower(*e)
carp(421,181,-.38,1.29,ivory,'#d75524',1)
carp(618,303,2.73,1.05,'#ed8c32','#f4da93',-1)
carp(740,126,2.25,.58,'#cd4c25','#f4a149',1)
for i in range(86):
    a=rng.uniform(0,992);b=rng.uniform(0,480)
    if 255<a<776 and 40<b<432:continue
    ellipse(a,b,3.3,1.8,'#dfb86e')
finish(0,0,6)
for j,(main,edge,piping) in enumerate([('#518e89',ivory,'#275252'),('#e5d9bc',pine,'#bd844b')]):
    pen(224,480,main)
    for i in range(0,225,5):draw([(i,0),(i,480)],piping,.33)
    for f in (0,1):
        def height(a):return a if f else 480-a
        for e,b in [(5,3),(11,2),(24,7),(69,2),(74,4),(82,1)]:
            draw([(0,height(e)),(224,height(e))],edge,b)
        for i in range(8):
            a=14+28*i
            paint([(a,height(30)),(a+13,height(47)),(a,height(65)),(a-13,height(47))],edge)
            paint([(a,height(41)),(a+5,height(47)),(a,height(53)),(a-5,height(47))],piping)
    finish(256*j,512,9)
pen(288,352,'#c68349')
for i in range(9):draw([(i*4+9,0),(i*4+9,352)],'#ab6239',1.2)
ripple(189,238,43,ivory,5)
pad(165,187,70,-2.4,pine)
flower(116,201,50)
gold(162,62,'I R I S',37,ivory)
gold(162,98,'THE FLOATING GARDEN',12,ivory)
gold(162,315,'M.   P A R K',12,ivory)
finish(512,512,4)
pen(160,352,'#f0debe')
for i in (7,15):draw([(i,i),(160-i,i),(160-i,352-i),(i,352-i),(i,i)],'#915538',2.1)
flower(80,115,45)
gold(80,201,'MIST',28,navy)
gold(80,256,'BATH  SALT',14,pine)
finish(832,512,3)
field(480,96)
save(512,896,pigment([124,72,41],[198,142,87],.58+.18*noise(4,63)+.073*noise(53,91)))
Image.fromarray(atlas).save(out/'T_SolaceS9Koi.png')

