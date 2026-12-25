"""An original two-part screen print for the salon. Artwork and book-cloth emblems."""
import math,random
import numpy as np
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from math import cos,sin,pi,tau
out=Path(__file__).resolve().parent
W=1100;H=692;K=4
rng=random.Random(783)
np_rng=np.random.default_rng(938)
paper='#efe2c5';ink='#183a44';sea='#2a6669';aqua='#79a99c';frost='#cee0ca'
brick='#b95c38';orange='#d77d44';gold='#d5a158';cream='#f9eccc'
def xy(ps):return [(round(K*x),round(K*y)) for x,y in ps]
def line(ps,c,w=1):
    draw.line(xy(ps),fill=c,width=round(K*w),joint='curve')
def rect(x,y,w,h,c):
    draw.rectangle(xy([(x,y),(x+w,y+h)]),fill=c)
def poly(ps,c):draw.polygon(xy(ps),fill=c)
def dot(x,y,r,c,s=None):
    s=r if s is None else s
    draw.ellipse(xy([(x-r,y-s),(x+r,y+s)]),fill=c)
def strip(c,d,h):
    arr=np.arange(h)[:,None]/max(h-1,1)
    return np.uint8(np.round((1-arr)*np.array(c)+arr*np.array(d)))[:,None,:]
def curve(p0,p1,p2,p3):
    out=[]
    for n in range(61):
        t=n/60;q=1-t
        out.append(tuple(q**3*a+3*t*q*q*b+3*t*t*q*c+t**3*d for a,b,c,d in zip(p0,p1,p2,p3)))
    return out
def fill(x,c):
    poly(x+[(x[-1][0],H),(x[0][0],H)],c)
# Gently grained paper, aged with offset passes at the two coastal ridges.
art=Image.fromarray(strip((222,205,168),(255,240,202),H*K)).resize((W*K,H*K))
draw=ImageDraw.Draw(art)
dot(270,207,146,brick)
dot(267,203,145,'#dd8346')
for j in range(10):
    y=237+j*8
    w=2*math.sqrt(145**2-(y-203)**2)
    rect(267-w*.5,y,w,1+.3*j,'#df9b57')
for x,y,w in [(114,178,180),(70,216,202),(398,142,141),(456,118,116),(641,166,158),(811,243,204),(1023,230,116)]:
    a=x-w/2
    for i in range(6):
        wid=w*rng.uniform(.18,.56)
        start=a+rng.random()*(w-wid)
        dot(start+wid*.5,y-rng.random()*6,wid*.5,cream,rng.uniform(1,8))
    line([(a,y+1),(a+w,y+1)],cream,1.4)
ridge=curve((-8,273),(92,201),(164,338),(306,302))+curve((306,302),(429,237),(481,246),(607,282))+curve((607,282),(738,345),(830,292),(1140,116))
fill(ridge,'#afbd9e')
ridge=curve((-12,241),(163,295),(194,402),(364,333))+curve((364,333),(551,301),(590,397),(756,317))+curve((756,317),(850,291),(896,237),(1111,228))
fill(ridge,'#7fa195')
# The far shore
for i in range(48):
    x=rng.uniform(79,953)
    w=rng.uniform(6,18);h=rng.uniform(10,31)
    rect(x,365-h,w,h,'#577e74')
    if i%5==0:
        rect(x+w*.35,350-h,2,18,'#577e74')
rect(0,363,W,H-363,'#99c2ad')
for i in range(114):
    x=rng.uniform(6,W-4);y=rng.uniform(366,626)
    line([(x,y),(x+rng.uniform(12,133),y)],rng.choice(['#a4ceb8','#73a59a','#bfd2b8']),rng.uniform(.5,3))
for i in range(31):
    y=369+4*i+rng.uniform(-1,2)
    x=268+rng.uniform(-65,69)
    line([(x-15,y),(x+rng.uniform(5,57),y)],cream if i%3 else gold,rng.uniform(.7,4))
# Long viaduct with belvederes, seen behind a sloping foreground
for x in range(322,1030,43):
    rect(x,358,6,26,sea)
    rect(x,380,9,5,sea)
for x in (391,743):
    rect(x-5,252,9,121,sea);rect(x-6,245,11,11,brick)
    rect(x-10,373,18,16,sea)
    for d in [-1,1]:
        for j in range(6):
            line([(x+d*3,260+9*j),(x+d*(130-14*j),355)],sea,1.4)
rect(306,353,753,7,sea);rect(310,353,738,1,cream)
# Masts and asymmetrical sails
for x,y,s in [(196,445,1.15),(338,485,.75),(702,419,.63),(823,443,.9),(762,456,.54)]:
    def sail(points,c):poly([(x+i*s,y+j*s) for i,j in points],c)
    sail([(-23,0),(25,0),(13,6),(-15,6)],ink)
    sail([(-4,-4),(-24,-4),(-4,-47)],cream)
    sail([(1,-4),(19,-4),(1,-36)],brick if x==338 else cream)
    line([(x-1,y),(x-1,y-55*s)],ink,1)
    line([(x-46*s,y+7*s),(x+13*s,y+7*s)],cream,2)
# Harbour garden and studio on the hill
for x,y,w,h,col,roof in [(85,395,114,76,cream,brick),(18,355,88,89,gold,ink),(909,371,113,109,cream,brick),(1014,324,92,129,'#b6c0a9',sea),(985,397,86,103,gold,brick)]:
    rect(x,y,w,h,col)
    poly([(x-9,y),(x+w*.32,y-28),(x+w+10,y-1)],roof)
    rect(x+9,y-27,8,22,roof)
    for i in range(1,5):
        rect(x+w*(i-.5)/4,y+10,7,17,sea)
        rect(x+w*(i-.5)/4,y+44,7,17,sea)
fill(curve((-12,383),(121,385),(260,525),(522,567))+curve((522,567),(904,574),(951,378),(1109,351)),sea)
fill(curve((-41,422),(200,418),(250,578),(590,586))+curve((590,586),(831,567),(935,492),(1122,450)),ink)
for i in range(8):
    p=curve((575,595+i*8),(764,594+i*7),(908,504+i*12),(1138,492+i*10))
    line(p,'#336768',1)
# A streetcar climbing uphill
def tram(x,y,a):
    def X(i,j):return (x+i*cos(a)-j*sin(a),y+i*sin(a)+j*cos(a))
    def box(l,t,r,b,c):poly([X(l,t),X(r,t),X(r,b),X(l,b)],c)
    for yy in (3,6):line([X(-229,yy),X(289,yy)],aqua,1.1)
    box(-55,-39,62,-3,brick);box(-55,-39,61,-17,cream);box(-58,-44,65,-39,gold)
    for i in range(10):
        box(i*11-52,-36,i*11-44,-20,ink)
    for i in [-36,37]:dot(*X(i,-2),3.6,ink)
    line([X(-26,-44),X(3,-69),X(28,-44)],gold,2.2)
    line([X(-200,-69),X(237,-69)],gold,.8)
tram(804,553,-.28)
def leafstem(x,y,angle,length,br,col):
    def T(u,v):return (x+length*(u*cos(angle)-v*sin(angle)),y+length*(u*sin(angle)+v*cos(angle)))
    line([T(0,0),T(1,0)],col,max(.5,br*.06))
    for i in range(5):
        for side in (1,-1):
            begin=.22+i*.133+.025*side
            width=br/length
            p=T(begin,0);q=T(begin+.19,side*width*(1-i*.095))
            arc=curve(p,T(begin+.02,side*.59*width),T(begin+.083,side*.8*width),q)
            poly(arc+curve(q,T(begin+.21,side*.56*width),T(begin+.08,side*.09*width),p),col)
for j in range(23):
    x=rng.uniform(-34,179)
    leafstem(x,rng.uniform(663,751),rng.uniform(-2.08,-.38),rng.uniform(119,263),rng.uniform(26,53),rng.choice([sea,'#71947a',gold,'#315456']))
for j in range(10):
    leafstem(rng.uniform(951,1113),rng.uniform(658,735),rng.uniform(-2.63,-1.44),rng.uniform(133,205),rng.uniform(22,48),rng.choice([sea,cream,'#315456']))
# Swooping terns
for x,y,s,a in [(739,132,1.1,.02),(818,169,.8,.26),(670,202,.6,-.26),(344,193,.4,-.22),(304,216,.23,.04)]:
    def T(i,j):return (x+s*(i*cos(a)-j*sin(a)),y+s*(i*sin(a)+j*cos(a)))
    poly([T(i,j) for i,j in [(-65,-23),(-24,-27),(-2,-7),(10,-16),(37,-11),(12,-10),(0,3),(-7,8),(-5,0),(-27,-21)]],ink)
    poly([T(-3,1),T(13,-9),T(5,1),T(0,4)],cream)
# fine print registration
for x in [434,1051]:
    rect(x,621,25,35,brick)
    for j in range(3):line([(x+5,629+8*j),(x+20-j*2,629+8*j)],cream,1.7)
    line([(x+10,626),(x+10,651)],cream,1)
art=art.resize((W,H),Image.Resampling.LANCZOS)
def grain(img):
    a=np.array(img).astype('f');h,w=a.shape[:2]
    n=np_rng.normal(size=(h,w))*3.7
    for scale,weight in [(3,2.1),(12,2.7),(41,3.9)]:
        tex=np_rng.normal(size=(h//scale,w//scale)).astype('f')
        n+=weight*np.array(Image.fromarray(tex).resize((w,h),Image.Resampling.BICUBIC))
    return (a+n[:,:,None]).clip(0,255).astype('uint8')
A=np.zeros((1024,1024,3),np.uint8)
def tile(x,y,img):
    data=grain(img)
    h,w=data.shape[:2]
    A[y:y+h+32,x:x+w+32]=np.pad(data,((16,16),(16,16),(0,0)),mode='edge')
tile(0,0,art.crop((0,0,480,692)))
tile(512,0,art.crop((620,0,1100,692)))
# Original landscape monograph, jacket, gilt cloth board and patterned endpaper.
def imprint(kind):
    book=Image.new('RGB',(360*K,268*K),[brick,sea][kind])
    global draw
    draw=ImageDraw.Draw(book)
    for x in [13,18]:draw.rectangle(xy([(x,x),(360-x,268-x)]),outline=gold,width=K)
    if kind:
        for j in range(6):
            p=curve((65,161+j*4),(137,146+j*4),(215,206+j*4),(295,161+j*4))
            line(p,gold,1.2)
        dot(180,105,32,gold)
    else:
        for x in (63,297):
            line([(x,37),(x,233)],gold,.65)
        for t in range(8):
            a=t*tau/8
            dot(180+16*cos(a),72+16*sin(a),9,cream)
        dot(180,72,11,gold)
    p='/System/Library/Fonts/Supplemental/'
    for title,y,font,size in [(('THE ORCHARD','WEST QUAY')[kind],(145,213)[kind],'Baskerville.ttc',(26,25)[kind]),(('Botanical Studies','SOLACE')[kind],(181,43)[kind],'Futura.ttc',11)]:
        fn=ImageFont.truetype(p+font,size*K)
        draw.text((180*K,y*K),title,fill=cream,font=fn,anchor='mm')
    return book.resize((360,268),Image.Resampling.LANCZOS)
tile(0,724,imprint(0));tile(392,724,imprint(1))
block=Image.new('RGB',(208*K,268*K),paper);draw=ImageDraw.Draw(block)
for i in range(90):
    y=rng.randrange(267);line([(0,y),(209,y+rng.random())],rng.choice([cream,'#c2af8e','#c9bf9f']),rng.uniform(.3,1.6))
tile(784,724,block.resize((208,268),Image.Resampling.LANCZOS))
Image.fromarray(A).save(out/'T_SolaceBayPrint.png')

