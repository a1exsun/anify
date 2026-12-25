"""Four travel posters. Morning train, karst island, summit by balloon, and glasshouse."""
from pathlib import Path
root=Path(__file__).resolve().parent
exec((root.parent/'paintbox.py').read_text())
sunset='#e19241';dark='#24334a';dusk='#774655';mist='#b0d4c6';cloud='#fae7bc';mountain='#4c7282';salmon='#dd6135'
def start(w,h,b):
    field(w,h)
    pen(w,h,b)
def final(x0,y0):
    c=np.array(im.resize(x.shape[::-1],Image.Resampling.LANCZOS),dtype=float)
    c+=(4*noise(431,336)+2*noise(360,37)+2*noise(47,250))[...,None]
    save(x0,y0,c)
def wave(a,b,r,col):
    for k in range(7):
        y1=k*r*.4
        draw([(i+a,b+y1+r*.15*sin(.07*i+.42*k)) for i in range(0,470,4)],col,1.8)
def cloudline(a,b,length,scale,col):
    for k in range(12):
        t=k/11;w=length*rng.uniform(.059,.24)*(1-(t-.5)**2*2.6)
        h=scale*(1-abs(t-.5)*1.63)*rng.uniform(.38,1.8)
        ellipse(a+t*length,b-h*.49,w,h*.68,col)
def line(x0,y0,x1,y1,col,w=2):
    draw([(x0,y0),(x1,y1)],col,w)
def gull(cx,cy,s,c):
    paint([(cx+a*s,cy+b*s) for a,b in [(-23,-4),(-6,-4),(0,0),(10,-7),(21,-8),(18,-6),(9,-4),(1,4),(-6,-1)]],c)
def arch(x0,b,w,h,c):
    ellipse(x0,b-h,w/2,w/2,c)
    box(x0-w/2,b-h,w,h,c)
def buoy(x0,y0,r,c1,c2):
    box(x0-r*.16,y0+r*1.42,r*.32,r*.27,dark)
    for s in [-1,1]:
        line(x0+r*.13*s,y0+r*1.41,x0+r*.64*s,y0+r*.61,dark,.042*r)
    for i in range(3):
        size=[1,.65,.235][i];c=c2 if i==1 else c1
        q=[(x0+r*size*cos(pi*t/30),y0-r*sin(pi*t/30)) for t in range(31)]
        q+=[(x0-r*size*cos(pi*t/30),y0+r*(sin(pi*t/30)+.214*sin(pi*t/30)**17)) for t in range(31)]
        paint(q,c)
    box(x0-r*.185,y0+r*1.12,r*.37,r*.121,c2)
start(416,512,'#6595a0')
ellipse(153,159,111,111,'#ffd891')
cloudline(169,106,291,22,ivory);cloudline(-56,163,184,9,cloud)
for i in [0,1,2]:gull(72+32*i,104-11*i+(i==2)*14,.64,dark)
paint([(-10,224),(112,245),(249,136),(317,212),(419,165),(419,350),(-10,350)],mountain)
paint([(-10,200),(101,250),(150,218),(267,289),(419,213),(419,480),(-10,480)],pine)
# A tapering stone arcade
def tr(x0,y0):return (x0,y0+(208-x0)*.23)
def strip(a,b,c):
    paint([tr(-10,a),tr(425,a),tr(425,b),tr(-10,b)],c)
strip(357,381,dusk)
strip(381,479,'#ad5938')
for k in range(6):
    x0=k*81-10
    arch(x0,508,57,68+(x0-208)*.23,dark)
    arch(x0+4,508,53,64+(x0-208)*.23,navy)
strip(337,358,dark);strip(330,339,lemon)
for i in range(3):
    a=164*i-98;b=a+155
    def wagon(x1,x2,top,bot,c):paint([tr(x1,top),tr(x2,top),tr(x2,bot),tr(x1,bot)],c)
    wagon(a,b,230,327,lemon)
    wagon(a,b,280,307,salmon)
    wagon(a-4,b+4,232,246,dark)
    wagon(a+17,b-19,222,232,ivory)
    for j in range(6):
        wagon(a+6+j*24,a+26+j*24,252,279,dark)
        wagon(a+6+j*24,a+26+j*24,256,259,ash)
    for j in [0,1]:wagon(a+14+j*98,a+38+j*98,316,330,dark)
for j in [-40,111,281,449]:
    draw([tr(j,230),tr(j-23,205),tr(j,181)],dark,4)
line(0,227,416,132,dark,3)
box(0,449,416,64,dark);gold(208,478,'M E R I D I A N',30,ivory)
final(0,0)
start(352,432,'#94c1ba')
ellipse(223,187,96,96,salmon)
cloudline(-35,72,231,21,ivory)
cloudline(183,114,203,4,cloud)
box(0,254,352,230,'#448483')
wave(3,276,21,mist)
for j in range(9):
    y0=265+12*j
    line(197-j*4,y0,266+j*3,y0,lemon,4)
paint([(-6,267),(41,223),(100,201),(126,141),(144,177),(151,225),(256,286),(286,321),(342,407),(-6,402)],pine)
paint([(-6,230),(72,224),(123,152),(99,242),(161,244),(273,323),(179,315),(221,352),(-6,384)],navy)
paint([(88,186),(109,91),(139,91),(154,178)],dark)
paint([(88,186),(109,91),(124,91),(123,164)],ivory)
paint([(102,121),(126,121),(125,141),(97,141)],salmon)
box(103,72,42,22,dark);box(108,77,31,14,lemon)
box(119,75,5,20,dark)
paint([(93,73),(124,49),(154,73)],dark)
line(124,43,124,64,dark,3)
for j in range(6):
    x0=117-8*j
    paint([(x0,202-j*4),(x0+13,248+j*7),(x0-18,286+j*11)],'#132e3c')
for i in [0,1,2]:gull(188+42*i,146+11*i,.72,dark)
paint([(253,307),(289,304),(277,313),(257,313)],dark)
paint([(263,301),(279,251),(278,299)],ivory)
box(0,364,352,68,navy);gold(176,398,'S E A   S T A C K S',22,ivory)
final(448,0)
start(544,368,dusk)
ellipse(109,193,112,112,sunset)
cloudline(150,87,156,9,'#d69a83')
cloudline(-56,151,231,12,'#fad9a7')
for q,c in enumerate(['#b96054','#834c51','#345267',dark]):
    paint([(x0,183+q*36-38*cos(x0*.032+q*.35)-57*abs(sin(.006*x0+q*.97))-11*cos(.126*x0+q*4)) for x0 in range(0,550,6)]+[(557,388),(0,388)],c)
buoy(384,106,71,salmon,ivory)
buoy(274,156,31,dark,cloud)
buoy(459,210,18,lemon,ivory)
for i in range(19):
    x1=i*35-25;h=rng.uniform(34,120)
    paint([(x1,330-h),(x1+31,332),(x1-32,332)],'#122a3a')
box(0,310,544,58,'#122a3a');gold(272,338,'B R O N Z E   P E A K',27,cloud)
final(448,464)
start(416,272,'#e9b358')
ellipse(318,88,58,58,ivory)
for x0,k,h in [(101,74,116),(315,74,116),(208,90,129)]:
    arch(x0,249,k*2,h,navy);arch(x0,249,k*2-8,h,pine)
    for j in range(1,6):
        r=(k-4)*j/6
        draw([(x0+r*cos(pi*i/32),249-h-(k-4)*sin(pi*i/32)) for i in range(33)],ash,1.7)
        for s in (-1,1):line(x0+s*r,249-h,x0+s*r,249,ash,1.7)
    for j in range(4):
        line(x0-k,249-h+j*24,x0+k,249-h+j*24,navy,3)
    for j in range(3):
        line(x0-6,248-h-(k-4)*.25*j,x0+6,248-h-(k-4)*.25*j,navy,3)
for j in range(20):
    x0=j*23-15
    for k in range(3):
        y0=rng.uniform(133,221)+k*14
        ellipse(x0,y0,22-k*3,18, [moss,mint,navy][k]);box(x0-11,y0,22,133,navy)
for i in range(14):
    x0=rng.uniform(0,416)
    y0=rng.uniform(126,217)
    paint([(x0,228),(x0-8,y0+23),(x0+9,y0-16),(x0+13,y0+21)],pine)
    for j in range(3):
        ellipse(x0+(j-1)*12,y0+7*cos(j*3),9,9,salmon)
box(0,224,416,55,navy);gold(208,248,'G L A S S H O U S E',23,ivory)
final(0,544)
for j,c in enumerate([ivory,'#1b4d50',salmon]):
    field(168,128);pen(168,128,c);final(200*j,848)
start(392,128,'#e4c297')
gold(196,62,'T R A V E L',39,navy)
for y1 in [12,114]:line(20,y1,372,y1,navy,4)
final(600,848)
field(192,432)
c=pigment((188,119,39),(255,226,145),.81+.12*np.sin(x*.49)+.05*noise(120,220))
save(800,0,c)
Image.fromarray(atlas).save(root/'T_SolaceS9Railway.png')

