"""The citrus promenade • Three original relief prints and colour studies.
Master dimensions 960 x 544 incl the imagined space between picture frames.
"""
from pathlib import Path
import math,random
from math import cos,sin,tau,pi,sqrt
import numpy as np
from PIL import Image,ImageDraw,ImageFilter,ImageFont
root=Path(__file__).resolve().parent
rng=random.Random(2386)
rnd=np.random.default_rng(451)
atlas=np.zeros((1024,1024,3),np.uint8)
def field(w,h):
    global x,y,u,v
    y,x=np.mgrid[:h,:w];u=(x+.5)/w;v=(y+.5)/h
def noise(x,y):return np.array(Image.fromarray(rnd.normal(size=(y,x)).astype('f')).resize(u.shape[::-1],Image.Resampling.BICUBIC))
def pigment(a,b,t):return np.array(a)+(np.array(b)-np.array(a))*np.clip(t,0,1)[...,None]
def save(x0,y0,c):
    h,w=c.shape[:2]
    atlas[y0:y0+h+32,x0:x0+w+32]=np.pad(c.clip(0,255).astype('uint8'),((16,16),(16,16),(0,0)),mode='edge')
def pen(w,h,b):
    global im,d
    im=Image.new('RGB',(w*4,h*4),b);d=ImageDraw.Draw(im)
def pt(x,y):return (round(x*4),round(y*4))
def paint(poly,c):d.polygon([pt(*p) for p in poly],fill=c)
def draw(poly,c,w):d.line([pt(*p) for p in poly],fill=c,width=round(w*4),joint='curve')
def ellipse(x,y,rx,ry,c):d.ellipse([pt(x-rx,y-ry),pt(x+rx,y+ry)],fill=c)
def box(x,y,w,h,c):d.rectangle([pt(x,y),pt(x+w,y+h)],fill=c)
def gold(x,y,t,s,c):
    d.text(pt(x,y),t,fill=c,font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Georgia.ttf',4*s),anchor='mm')
navy='#123c43';pine='#2b6662';mint='#699b86';moss='#779359';ash='#afc5ac';lemon='#edb43a';peel='#d96c26';brick='#ac4a27';light='#f3d668';ivory='#f6e9c2'
def leaf(x,y,t,r,col,vein):
    a,b=cos(t),sin(t)
    def p(s,k):return (x+a*s*r-b*k*r,y+b*s*r+a*k*r)
    curve=lambda s:.13*sin(pi*s)
    pts1=[p(i/14,curve(i/14)+.21*sin(pi*i/14)**.88) for i in range(15)]
    pts2=[p(i/14,curve(i/14)-.20*sin(pi*i/14)**1.31) for i in range(15)]
    paint(pts1+pts2[::-1],col)
    if vein:
        draw([p(s/20,curve(s/20)) for s in range(18)],vein,max(r*.018,.9))
        for s in [.21,.39,.55]:
            draw([p(s,curve(s)),p(s+.18,curve(s)+.117)],vein,1.0)
def mandarin(x,y,r,a):
    ellipse(x,y,r,r*.89,peel)
    ellipse(x-.067*r,y-.084*r,r*.92,r*.795,lemon)
    for j in range(34):
        b=rng.uniform(-.87,.87)
        ellipse(x+b*r,y+r*rng.uniform(.01,.62)*sqrt(1-b*b),r*.026,r*.018,peel)
    ellipse(x-r*.45,y-r*.40,.16*r,.076*r,light)
    draw([(x-.26*r,y-.87*r),(x,y-.73*r),(x+.23*r,y-.80*r)],pine,max(2,.083*r))
    draw([(x,y-.75*r),(x+a*.18*r,y-r*1.23)],pine,max(2,.069*r))
    leaf(x,y-.79*r,-.5 if a>0 else pi+.5,r*.97,navy,moss)
def swallow(x,y,s,t,col=navy):
    a,b=cos(t),sin(t)
    def P(u,v):return (x+s*(a*u-b*v),y+s*(b*u+a*v))
    for q in [[(-.31,.08),(-.53,-.43),(-.59,-.79),(-.19,-.37),(.18,-.01),(-.08,-.03),(-.17,.12)],[(-.21,.02),(.16,.04),(.51,-.10),(.57,-.23),(.67,-.24),(.88,-.16),(.67,-.083),(.45,.11),(.01,.17),(-.26,.12),(-.92,.63),(-.56,.14),(-1,.18)],[(-.18,.024),(-.52,-.086),(-1.04,-.66),(-.63,-.55),(-.2,-.339),(.245,.044)]]:
        paint([P(*q0) for q0 in q],col)
    paint([P(*p) for p in [(.18,.09),(.225,.049),(.565,-.057),(.36,.09)]],ivory)
    ellipse(*P(.608,-.172),.016*s,.016*s,ivory)
def branch(path,seed):
    for i,(p,q) in enumerate(zip(path,path[1:])):
        draw([p,q],navy,max(1,10-i*1.6))
        x,y=p;dx,dy=q[0]-x,q[1]-y
        t=math.atan2(dy,dx)
        for j in range(4):
            l=(j+.2)/4;f=(i*4+j+seed)%3
            leaf(x+dx*l,y+dy*l,t+(1 if j%2 else -1)*rng.uniform(.71,1.48),rng.uniform(48,105),[navy,pine,mint][f],[mint,moss,navy][f])
# 300 × 544 windows separated by 118 unprinted units
width=1140
pen(width,544,ivory)
ellipse(570,168,102,102,peel)
ellipse(561,169,92,99,'#e89637')
for j in range(5):
    x,y,w=[(16,105,208),(108,208,160),(489,171,83),(645,131,111),(914,173,274)][j]
    for k in range(11):
        dx=rng.random()
        ellipse(x+dx*w,y+rng.uniform(-2,2),rng.uniform(7,24),rng.uniform(1,6),['#e7dbb7',ivory][int(j in [2,3])])
for n,(y,ink) in enumerate([(242,ash),(284,mint),(362,pine),(429,navy)]):
    pts=[]
    for x in range(-1,width+5,3):
        h=y-44*sin(.009*x+n*2.1+.44)-24*sin(.021*x+n*4)-9*sin(.038*x+.77)-18*sin(x*.049+n)+rng.uniform(-1.6,1.6)
        if n==0:h=220+.205*(h-220)+12*sin(.036*x+3)+.91*max(0,h-228)
        pts.append((x,h))
    paint(pts+[(width,565),(-1,565)],ink)
# gap in the island ridges opens to a bay
for y,xc,w,col in [(334,570,204,'#aacabb'),(365,555,242,'#649d93'),(405,563,281,'#337675'),(482,578,375,navy)]:
    paint([(xc-w,y),(xc+w,y),(xc+w+166,566),(xc-w-126,566)],col)
    for i in range(65):
        a,b=rng.gauss(xc,32),rng.uniform(y,y+38)
        draw([(a,b),(a+rng.uniform(3,33),b)],rng.choice([ivory,ash,mint,lemon]),rng.uniform(.5,1.7))
for x,y,s in [(514,390,17),(631,430,33),(532,469,44)]:
    paint([(x,y),(x-.5*s,y),(x,y-s)],ivory)
    paint([(x+.1*s,y-.73*s),(x+.52*s,y),(x+.1*s,y)],light)
    paint([(x-.68*s,y+.09*s),(x+.64*s,y+.09*s),(x+.47*s,y+.25*s),(x-.5*s,y+.25*s)],navy)
for x,y,scale,tilt in [(159,89,45,-.33),(226,129,26,-.52),(545,159,25,.19),(622,224,19,.34),(934,85,37,-.49)]:swallow(x,y,scale,tilt)
branch([(-2,45),(28,129),(127,214),(144,280),(263,321),(285,357)],0)
branch([(314,555),(231,485),(159,437),(79,391),(-26,355)],1)
branch([(1154,32),(1104,80),(1088,125),(1008,201),(922,218),(842,261)],2)
branch([(886,548),(927,428),(1016,382),(1117,316),(1179,301)],1)
for x,y,r,a in [(80,242,37,-1),(205,355,59,1),(103,474,45,-1),(961,290,53,-1),(1051,229,34,1),(1024,458,51,-1),(1105,411,28,1)]:
    mandarin(x,y,r,a)
for x,y,s,t in [(511,316,17,.37),(458,288,36,-.49),(638,288,39,.24)]:swallow(x,y,s,t,navy)
for j in [0,2]:
    o=418*j
    for k in range(14):
        leaf(o+23*k,551,-pi/2+rng.uniform(-1,1),rng.uniform(42,105),rng.choice([pine,navy,mint]),ash)
box(670,484,17,33,brick)
for y in [492,508]:
    draw([(674,y+3),(681,y-5),(681,y+4),(675,y-4)],ivory,1)
field(304,544)
a=np.asarray(im.resize((width,544),Image.Resampling.LANCZOS))
sheets=[]
for n in range(3):
    piece=a[:,418*n:418*n+304].astype('f')
    wash=3*noise(6,8)+1.8*noise(46,63)+4.3*noise(281,481)
    piece+=wash[...,None]
    c=pigment(piece,[221,209,177],.029+.26*np.maximum(0,noise(281,273)-1.52))
    sheets.append(c)
    save([0,336,672][n],0,c)
allart=np.full((602,1068,3),[224,211,189],dtype=np.uint8)
for k,p in enumerate(sheets):
    x0=36+k*346
    allart[17:585,x0-12:x0+316]=[84,56,41]
    allart[21:581,x0-8:x0+312]=[247,240,213]
    allart[29:573,x0:x0+304]=p.clip(0,255)
Image.fromarray(allart).save(root/'promenade.png')
# end-grain elm with cross joints
sin=np.sin;cos=np.cos
field(352,416)
axis=(u+.014*noise(5,5)+.03*sin(v*4+u*tau))
q=.37*sin(382*axis)+.22*sin(712*axis)+.31*sin(143*axis)+noise(47,9)*.53+noise(181,26)*.39+noise(297,114)*.4
save(0,576,np.array([134,80,49])+q[...,None]*np.array([17,14,13]))
# Leaves and ripening oranges
field(288,128)
s=abs(v-.5)
c=pigment([29,73,50],[165,191,82],.13+u*.4+.11*noise(8,6)+.17*cos(7*tau*(u-s*.39))**5+.11*(v>.5))
c=pigment(c,[225,197,115],np.exp(-((v-.5)*87)**2)*.84)
save(384,576,c)
field(288,96)
save(384,736,pigment([241,160,43],[197,72,23],v*v+.13*noise(4,2)+.113*noise(260,89)))
field(288,128)
p=noise(67,5)*.024+noise(271,99)*.023
c=pigment([220,210,183],[42,116,115],.5+.52*np.tanh(9*(v-.44+p+.041*sin(9*tau*u))))
for yy in [.22,.294,.86]:
    c=pigment(c,[174,117,55],np.exp(-((v-yy)*79)**2))
save(384,864,c)
# Enamel coffee badge, gauge and percolator fittings
pen(288,116,navy)
for t in (5,8):
    draw([(t,t),(288-t,t),(288-t,116-t),(t,116-t),(t,t)],lemon,1.5)
gold(144,48,'L U N A',37,ivory);gold(144,85,'E S P R E S S O',15,lemon)
save(704,576,np.asarray(im.resize((288,116),Image.Resampling.LANCZOS)))
pen(148,148,ivory)
ellipse(74,74,72,72,navy);ellipse(74,74,68,68,ivory)
for i in range(21):
    a=-pi*1.2+i*pi*1.4/20
    draw([(74+cos(a)*r,74+sin(a)*r) for r in [43 if i%5==0 else 50,59]],brick if i>=16 else navy,3)
gold(74,98,'BAR',12,navy)
draw([(78,83),(61,29)],brick,5);ellipse(74,74,5,5,navy)
save(704,724,np.asarray(im.resize((148,148),Image.Resampling.LANCZOS)))
field(108,148)
c=pigment([34,62,61],[44,97,89],v+.067*noise(10,16))
save(884,724,c)
field(288,88)
c=pigment([220,165,94],[250,230,188],.78+.17*sin(30*tau*u)+.042*noise(99,9)-.36*(abs(v-.5)>.43))
save(704,904,c)
Image.fromarray(atlas).save(root/'T_SolaceS9Orchard.png')

