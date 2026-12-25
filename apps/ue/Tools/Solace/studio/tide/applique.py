"""Tide linens • a washed damask quilt, wool jacquard runner and two hand-blocked shams."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
blue='#23465a';lake='#385e74';slate='#789497';ochre='#c97935';rice='#d6c7a9';saffron='#d49a4c'
def finish(x0,y0,bump=1):
    w,h=im.width//4,im.height//4;field(w,h)
    thread=1.5*np.sin(x*2)+1.2*np.sin(y*3)+noise(w,h)*2.6+noise(w//3,9)*1.6+noise(13,h//3)*1.5+noise(w//4,h//4)*1.4
    canvas=np.asarray(im.resize((w,h),Image.Resampling.LANCZOS))
    save(x0,y0,canvas+thread[:,:,None]*bump)
def border(x,y,w,h,k,tint,thickness):
    d.rectangle([pt(x+k,y+k),pt(x+w-k,y+h-k)],outline=tint,width=round(thickness*4))
def stitch(a,b,c,d,col,w=1.2):
    n=int(math.hypot(c-a,d-b)/5.5)
    for i in range(n):
        p=lambda k:(a+(c-a)*k/n,b+(d-b)*k/n)
        draw([p(i),p(i+.68)],col,w)
def ripple(x,y,r,c,t):
    d.arc([pt(x-r,y-r),pt(x+r,y+r)],194,346,fill=c,width=round(t*4))
def herb(cx,cy,r,theta,c):
    def point(x,y):return (cx+r*(x*cos(theta)-y*sin(theta)),cy+r*(x*sin(theta)+y*cos(theta)))
    for side in [1,-1]:
        paint([point(t/25,side*.25*sin(pi*t/25)+.12*(t/25)**2) for t in range(26)],c)
pen(672,480,'#d6c9b7')
for j in range(14):
    for k in range(11):
        x=67*k+33*(j%2);y=25+40*j
        for i in range(3):ripple(x,y,33-6*i,'#c9bda8',1.36)
        herb(x,y-4,10,-pi/2,'#c9bda8')
for j in range(1,8):stitch(14,j*60,658,j*60,'#bbac9b',.85)
for i in range(1,12):stitch(56*i,12,56*i,468,'#bbac9b',.85)
for j,c,w in [(3,'#c3aa91',2),(7,'#b19d87',1.5),(11,'#ecdccc',1)]:border(0,0,672,480,j,c,w)
finish(0,0,.88)
pen(288,480,'#cdbfaa')
for i in range(48):
    x=i*6
    draw([(x,0),(x,480)],'#c2b099',1.55)
for x in [11,21,264,274]:draw([(x,1),(x,478)],'#977447',2)
finish(704,0)
# A brass and indigo runner edged in fine cream yarn
pen(736,216,'#214054')
for k in range(13):
    a=k*68-41
    for j in range(6):ripple(a+37,132,36-j*4,'#769996',1.45)
    for j in range(6):ripple(a+71,139,30-j*4,'#a8b29d',1.45)
    ellipse(a+37,96,5,5,saffron)
    for f in [-1,1]:herb(a+37,90,22,-pi*.5+f*.85,saffron)
    herb(a+37,90,28,-pi*.5,'#e6ba76')
    for j in range(5):ripple(a+37,179,36-j*4,lake,2.3)
for s in [-1,1]:
    for j,c,h in [(65,saffron,1.5),(76,rice,6),(87,ochre,10),(99,saffron,4)]:
        draw([(0,108+j*s),(736,108+j*s)],c,h)
    stitch(0,108+s*87,735,108+s*87,ivory,1.5)
finish(0,512,1.5)
field(224,216)
save(768,512,pigment([49,26,19],[135,82,46],.42+.16*noise(81,7)+.092*np.cos(u*171+noise(6,3))+.06*noise(96,110)))
for k in range(2):
    pen(352,232,[blue,'#b5583b'][k])
    border(0,0,352,232,12,rice,1.1)
    border(0,0,352,232,19,ochre,2.8)
    if k==0:
        ellipse(212,99,57,57,saffron)
        for i in range(40):
            x=rng.randint(29,316);y=rng.randint(135,192)
            draw([(x,y),(x+12,y)],slate,1.8)
        for i in range(5):
            x=94+i*37;y=137-(2-i)*10
            draw([(x-19,y-6),(x-7,y-5),(x,y+1),(x+6,y-9),(x+19,y-13)],ivory,3)
    else:
        for a in range(47,344,51):
            for l in range(4):
                paint([(a-21+4*l,116),(a,37+15*l),(a+21-4*l,116),(a,195-15*l)],['#f0cc8e','#a74d32','#ef9f4a','#903a2c'][l])
            ellipse(a,116,4,4,ivory)
    finish(k*384,760,1.4)
field(224,128)
save(768,760,pigment([33,50,64],[82,108,113],.42+.09*noise(128,89)+.06*noise(38,31)+.04*np.cos(426*u)))
field(224,72)
save(768,920,pigment([120,64,25],[218,151,70],.57+.084*noise(116,19)))
Image.fromarray(atlas).save(out/'T_SolaceS9Lagoon.png')

