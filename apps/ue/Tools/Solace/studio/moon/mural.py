"""Moonrise over the salt marsh • nocturnal panorama in four gradations of blue under a silver moon."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
pen(992,416,'#182743')
def rgb(x):return tuple(int(x[1+j*2:3+j*2],16) for j in range(3))
def fade(a,b,t):return tuple(int(i*(1-t)+j*t) for i,j in zip(rgb(a),rgb(b)))
for y in range(418):
    if y<260:c=fade('#15243f','#83a4a7',y/260)
    else:c=fade('#799fa6','#203e51',(y-260)/158)
    draw([(0,y),(992,y)],c,1.2)
for j in range(196):
    x=rng.randrange(0,992);y=rng.randint(3,195);r=rng.uniform(.36,1.4)
    ellipse(x,y,r,r,'#e6d7b4')
    if j%14==0:
        draw([(x,y-4),(x,y+4)],ivory,.7)
        draw([(x-3,y),(x+3,y)],ivory,.7)
for i in range(5):
    x=618;y=148;r=122-i*10
    d.ellipse([pt(x-r,y-r),pt(x+r,y+r)],outline='#97aaa6',width=2)
ellipse(618,148,78,78,'#e9cb84');ellipse(618,148,74,74,'#fee6b5')
for i in range(7):
    y=184+i*8
    draw([(548,y),(702,y)],'#90ada8',i*1.6+.5)
def hills(a,sc,c,phase):
    poly=[]
    for x in range(0,1000,4):
        y=a+sc*(sin(x*.0081+phase)+.42*cos(x*.024+phase)+.075*cos(x*.11+1)+.081*rng.random())
        poly.append((x,y))
    paint(poly+[(998,266),(0,266)],c)
hills(192,45,'#658699',1.93)
hills(219,29,'#42677a',3)
hills(243,14,'#314e65',.02)
for t in range(294):
    x=rng.randrange(1,995);y=rng.randrange(261,414)
    length=rng.uniform(3,49)
    draw([(x,y),(x+length,y)],rng.choice(['#638f91','#567e83','#81a096']),rng.uniform(.4,1.7))
for i in range(90):
    w=rng.uniform(3,43);x=rng.gauss(619,13+i*.26)
    y=266+i*1.67
    draw([(x-w,y),(x+w,y)],['#cfa667',ivory,'#c2ba92'][i%3],rng.uniform(.5,2.6))
# Thin line of warm windows and a moon gate
for x in [54,63,77,88,96,111,158,174,288,319,773,782,794,836,893,936]:
    w=rng.uniform(3,8)
    box(x,262,w,2,light)
    for y in [269,275,277]:box(x,y,w*.6,1,'#a5a592')
for x,h,w,c in [(338,97,84,'#162741'),(851,54,44,'#2c4557')]:
    for k in range(3):
        i=x-k*1.71;y=264-k*6
        draw([(i-w*.54,y-6),(i+w*.42,y-6),(i+w*.32,y),(i-w*.39,y)],c,3)
    draw([(x,250),(x,253-h)],c,2)
    paint([(x+3,253-h),(x+w*.49,239),(x+3,244)],ivory)
    paint([(x-4,275-h),(x-w*.43,239),(x-4,244)],'#bb7943')
# Steep promontory silhouettes
for i in [-1,1]:
    a=496+i*495
    b=[(a-i*x,260+x*.36+12*sin(x*.04+i)) for x in range(0,452 if i>0 else 501,12)]
    paint(b+[(a-i*459,420),(a,420)],'#192f40')
def blade(x,y,w,h,slant,c):
    pts=[(x+h*slant*t/16+w*sin(pi*t/16),y-h*t/16) for t in range(17)]
    pts.extend([(x+h*slant*t/16-w*.4*sin(pi*t/16),y-h*t/16) for t in range(16,-1,-1)])
    paint(pts,c)
for i in range(48):
    x=rng.uniform(1,410) if i%2==0 else rng.uniform(762,998)
    y=428
    h=rng.uniform(57,203)*(abs(x-535)/440)**1.5
    s=rng.uniform(-.45,.45)
    c=rng.choice(['#33576a','#416876','#284957','#9e7c50'])
    draw([(x,y),(x+h*s,y-h)],c,rng.uniform(1.5,3.3))
    for k in range(6):
        a=k*.116
        blade(x+a*h*s,y-h*a,5,h*.39,s+(-1)**k*.53,c)
    blade(x+h*s,y-h,5,29,s,'#c39864')
for i in range(13):
    x=110+i*27;y=69+sin(i*.51)*22+i*4
    w=8+4*cos(i*.46)
    draw([(x-w,y-5),(x-w*.5,y-4),(x,y+2),(x+w*.5,y-6),(x+w,y-7)],ivory,1.5)
save(0,0,np.asarray(im.resize((992,416),Image.Resampling.LANCZOS))+rnd.normal(size=(416,992,1))*4)
field(320,352)
x=u+.017*noise(7,8)
t=.49+.069*noise(129,9)+.057*noise(52,6)+.059*np.cos(216*x)+.092*np.cos(u*22+2.*np.sin(v*4))+.033*noise(187,71)
save(0,448,pigment([38,16,13],[166,86,52],t))
field(320,352)
t=.45+.085*noise(104,165)+.059*noise(234,215)+.04*noise(25,6)+.063*np.cos(v*304)*np.cos(u*399)
save(352,448,pigment([30,51,60],[108,149,144],t))
field(288,352)
t=.74+.127*noise(221,5)+.075*noise(144,110)+.076*np.cos(180*u)+.03*noise(5,24)
save(704,448,pigment([103,73,56],[237,216,169],t))
pen(160,160,'#253649')
for r,c in [(78,'#bd8953'),(75,'#f0d7a5'),(73,'#263d4b')]:ellipse(80,80,r,r,c)
for i in range(60):
    a=tau*i/60
    p=lambda r:(80+cos(a)*r,80+sin(a)*r)
    draw([p(69),p(60 if i%5==0 else 66)],ivory,2 if i%5==0 else 1)
    if i%15==0:gold(*p(49),['3','6','9','12'][i//15],16,ivory)
gold(80,57,'C O V E',7,'#d9aa70')
save(0,832,np.asarray(im.resize((160,160),Image.Resampling.LANCZOS)))
for offset,k,c,d in [(192,288,[24,58,61],[66,154,134]),(512,224,[140,114,91],[223,204,174]),(768,96,[75,46,30],[174,91,32]),(896,96,[25,19,22],[66,29,26])]:
    field(k,160)
    t=.58+.078*noise(k//2,110)+.12*noise(8,10)+.08*noise(34,17)+.09*noise(32,5)
    if offset==512:t+=.19*np.exp(-(np.sin(u*16+noise(6,5)+v*11)/.24)**2)
    save(offset,832,pigment(c,d,t))
Image.fromarray(atlas).save(out/'T_SolaceS9Mooring.png')

