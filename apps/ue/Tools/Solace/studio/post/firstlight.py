"""A linocut of two waxeyes among oranges. Hall runner woven in shell and cedar tones."""
from pathlib import Path
root=Path(__file__).resolve().parent
exec((root.parent/'paintbox.py').read_text())
field(608,608)
ochre='#eb913a';pecan='#924930';bark='#6e3624';spice='#c84824';rust='#b24e2a'
pen(608,608,'#f6e0af')
ellipse(294,310,263,259,'#efb253')
ellipse(298,304,232,230,'#f8c86c')
ellipse(326,245,152,152,'#fbe9c5')
for i in range(90):
    a=rng.uniform(-.1,3.5)
    r=rng.uniform(233,260)
    t=rng.uniform(.009,.112)
    draw([(294+r*cos(a+t*j/5),310+r*sin(a+t*j/5)) for j in range(6)],'#f8d99b',rng.uniform(.69,2.9))
def frond(x,y,a,w,h,c1,c2):
    def P(s,t):return (x+s*cos(a)-t*sin(a),y+s*sin(a)+t*cos(a))
    spine=[P(w*i/24,-h*.21*sin(i*pi/24)) for i in range(25)]
    for s,c in [(1,c1),(-1,c2)]:
        paint(spine+[P(w*i/24,h*(s-.21)*sin(i*pi/24)**.84) for i in range(24,-1,-1)],c)
        for k in range(3,18,3):
            t=k/21
            draw([P(w*t,-h*.21*sin(pi*t)),P(w*(t+.17),h*(s*.74-.21)*sin(pi*(t+.16)))],ash if s>0 else mint,1.4)
def orange(x,y,r):
    ellipse(x,y,r,r*.986,rust)
    ellipse(x-2,y-4,r-1.4,r*.89,spice)
    ellipse(x-6,y-8,r*.89,r*.807,'#ea6924')
    for i in range(80):
        a=rng.uniform(0,tau);d1=sqrt(rng.random())*.84*r
        ellipse(x-5+d1*cos(a),y-6+d1*sin(a),rng.uniform(.61,1.62),rng.uniform(.58,2.06),rng.choice([pecan,spice,ochre]))
    draw([(x-4-r*.792*cos(j*.081),y-5-r*.779*sin(j*.081)) for j in range(6,15)],'#f9ac51',4)
    ellipse(x-1,y-r*.924,.18*r,.12*r,pine)
    draw([(x-2,y-r*.92),(x+2,y-r*1.3)],bark,r*.078)
for i in range(37):
    a=rng.uniform(0,tau)
    x0,y0=294+187*cos(a),310+190*sin(a)
    if 180<x0<378 and y0<210:continue
    frond(x0,y0,a+rng.uniform(-1.1,1.1),rng.uniform(65,111),rng.uniform(13,34),pine,rng.choice([navy,mint,moss]))
for l,w in [([(27,546),(143,426),(248,393),(362,336),(509,209),(543,129)],14), ([(348,344),(458,355),(535,312)],9), ([(169,416),(154,267),(112,184)],8), ([(195,405),(280,445),(398,464),(522,536)],13), ([(480,231),(482,139),(402,69)],8)]:
    draw(l,bark,w)
    draw([(a-1,b-3) for a,b in l],pecan,w*.39)
def bird(x,y,s,direction):
    def P(a,b):return x+a*s*direction,y+b*s
    def pol(points,c):paint([P(*p) for p in points],c)
    def arc(points,c,w):draw([P(*p) for p in points],c,w*s)
    def spot(a,b,w,h,c):ellipse(*P(a,b),s*w,s*h,c)
    for a in (-15,13):
        arc([(a,-29),(a+6,-4),(a+14,-2)],bark,4)
        arc([(a-5,0),(a+6,-4),(a+11,2)],bark,3)
    pol([(-31,-74),(-171,49),(-136,40),(-44,-5),(16,-28)],navy)
    pol([(-43,-65),(-146,25),(-118,17),(-32,-32)],mint)
    spot(-6,-60,69,45,ivory)
    pol([(-93,-40),(0,-114),(45,-94),(71,-60),(38,-42)],moss)
    spot(39,-94,37,37,'#80973e')
    pol([(29,-68),(59,-99),(74,-94),(68,-60),(36,-29),(7,-29)],'#ebad33')
    pol([(-105,-25),(-44,-84),(-13,-97),(21,-90),(22,-74),(-9,-47),(-60,-29)],pine)
    for i in range(6):
        k=i*4
        arc([(-90+i*11,-34-k*.18),(-50+i*11,-54-k*.41),(-30+i*9,-75-k*.43)],ash if i<3 else mint,3)
    pol([(49,-97),(73,-98),(94,-83),(68,-85),(49,-90)],navy)
    spot(51,-99,13,13,ivory);spot(51,-99,8.1,8.1,navy);spot(54,-102,2,2,ivory)
    arc([(24,-122),(53,-123),(69,-113)],light,4)
bird(295,374,1.47,1)
draw([(415,223),(448,223),(470,222),(496,222)],bark,8)
draw([(416,220),(461,219),(493,220)],pecan,2)
bird(456,223,.93,-1)
for ax,ay,r in [(136,255,54),(491,374,65),(350,515,47),(117,466,39),(474,160,28),(226,503,33)]:
    orange(ax,ay,r)
    frond(ax,ay-r*1.04,-.48,r*.94,r*.315,pine,moss)
for x1,y1,a,l,h in [(158,298,2.64,103,32),(135,209,3.5,116,31),(145,186,-1.34,119,28),(492,322,-.7,81,32),(472,373,1.77,107,24),(403,469,3.63,89,21),(167,426,1.61,138,29),(457,465,.42,125,36),(393,107,3.23,86,18)]:
    frond(x1,y1,a,l,h,navy,pine)
for x1,y1 in [(194,174),(221,134),(412,422),(117,370),(484,481),(396,123),(416,307)]:
    for i in range(5):
        a=tau*i/5
        ellipse(x1+12*cos(a),y1+12*sin(a),10,10,'#fff1d5')
    ellipse(x1,y1,7,7,lemon)
c=np.array(im.resize((608,608),Image.Resampling.LANCZOS)).astype(float)
c+=(5*noise(540,530)+2.5*noise(160,71)+3.1*noise(72,155))[...,None]
save(0,0,c)
field(352,608)
pen(352,608,navy)
for j,c in enumerate([mint,navy,ochre,pine,navy,light,pine]):
    x0=[0,4,12,17,32,38,42][j]
    box(x0,x0,352-2*x0,608-2*x0,c)
for i in range(17):
    for x0 in (24,328):
        y0=48+i*32;paint([(x0-6,y0),(x0,y0-10),(x0+6,y0),(x0,y0+10)],light if i%2 else pecan)
for x0 in (73,279,176):
    for k in range(-2,3):
        y0=304+k*103
        if x0==176 and abs(k)!=2:continue
        for a in range(4):
            b=pi*a/2
            paint([(x0+r*cos(b+t),y0+r*sin(b+t)) for r,t in [(0,0),(18,.37),(29,0),(18,-.37)]],mint if a%2 else ash)
for r,c in [(116,ochre),(108,bark),(102,spice),(87,ivory),(82,pine),(70,navy),(62,lemon),(58,ochre),(37,navy)]:
    paint([(176+r*cos(i*pi/8)*(1 if i%2 else .84),304+r*1.41*sin(i*pi/8)*(1 if i%2 else .84)) for i in range(16)],c)
for a in range(8):
    t=a*tau/8
    draw([(176,304),(176+23*cos(t),304+36*sin(t))],light,3.2)
c=np.array(im.resize((352,608),Image.Resampling.LANCZOS)).astype(float)
c+=(5*noise(310,541)+4*np.cos(y*3)+7*noise(11,443))[...,None]
save(640,0,c)
# A letter from the terminal, with a cancellation mark
field(352,224);pen(352,224,ivory)
for i in range(29):
    for s in [-1,1]:draw([(12*i-3,112+s*112),(12*i+3,112+s*103)],navy if i%2 else spice,5)
box(273,21,60,62,'#fffdf1');box(278,26,50,52,pine);ellipse(303,44,14,14,lemon)
paint([(278,60),(291,49),(310,63),(328,53),(328,78),(278,78)],navy)
gold(303,68,'BAY',12,ivory)
for i in range(4):
    draw([(210+j,51+7*i+3*sin(j*.12)) for j in range(79)],'#6e685d',1.9)
for i in range(3):
    draw([(87+j,117+i*27+3*sin(j*.44)+2*cos(j*.71)+rng.random()) for j in range(137-i*18)],navy,2)
save(0,640,np.asarray(im.resize((352,224),Image.Resampling.LANCZOS)))
field(352,96)
pen(352,96,navy);gold(176,45,'L E T T E R S',36,light)
save(0,896,np.asarray(im.resize((352,96),Image.Resampling.LANCZOS)))
for i,(lo,hi) in enumerate([((194,177,141),(253,243,204)),((17,65,64),(54,120,105)),((108,33,16),(235,114,49)),((82,50,42),(155,98,64)),((137,106,58),(213,167,76)),((32,72,53),(82,123,76))]):
    field(288,96)
    c=pigment(lo,hi,.61+.089*noise(180,72)+.101*noise(11,5)+.098*np.cos(.159*y+noise(3,4)))
    save(384+(i%2)*320,640+(i//2)*128,c)
Image.fromarray(atlas).save(root/'T_SolaceS9Mail.png')

