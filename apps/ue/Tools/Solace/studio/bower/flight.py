"""Evening migration • hand woven gradients and decorative angular birds."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
ink='#213e43';blue='#22505c';brown='#723932';mist='#93a596';peach='#dc9757';leaf='#557966';linen='#efd8a0';rust='#b05134'
def threads(x0,y0):
    w,h=im.width//4,im.height//4;field(w,h)
    a=np.array(im.resize((w,h),Image.Resampling.LANCZOS))
    i=np.mod(y//3,2)
    a=a*.72+np.roll(a,1,1)*.28
    a=a*.67+a[np.minimum(h-1,y//3*3),np.minimum(w-1,x//4*4+i.astype('i'))]*.33
    save(x0,y0,a+(3.5*noise(w,h)+noise(8,h)*4+noise(w,9)*3+np.where(y%3==0,-10,3)+2.2*np.sin(x*1.92))[...,None])
def crane(a,b,k,d=1):
    def shape(pts,c):paint([(a+k*d*x,b+k*y) for x,y in pts],c)
    shape([(-70,2),(-45,-12),(4,-20),(42,-2),(25,5),(-24,6),(-104,-2)],ink)
    shape([(-3,-9),(-75,-70),(-115,-106),(-70,-98),(-15,-60),(12,-8)],ink)
    shape([(-80,3),(-9,-16),(22,-13),(33,-12),(57,-44),(74,-47),(97,-36),(65,-37),(52,-6),(25,6),(-28,9)],linen)
    shape([(70,-46),(82,-45),(96,-36),(76,-41)],rust)
    shape([(-5,1),(-17,-62),(-2,-100),(42,-130),(19,-91),(13,-30),(21,-7)],'#f6e5b7')
    shape([(42,-130),(17,-95),(-7,-67),(2,-103)],ink)
    shape([(-17,6),(-77,10),(-122,4),(-59,6)],ink)
pen(672,528,'#c87447')
for l,c in [(6,blue),(14,peach),(19,rust),(29,linen),(33,'#c76e45')]:box(l,l,672-2*l,528-2*l,c)
for i in range(20):
    x=49+i*30
    for y in [24,504]:paint([(x-10,y),(x,y-5),(x+10,y),(x,y+5)],linen)
ellipse(427,204,139,139,'#edaa51')
ellipse(427,204,116,116,'#f2c16a')
for j in range(20):
    x=rng.uniform(42,545);y=rng.uniform(63,313)
    box(x,y,rng.uniform(42,89),rng.uniform(1,5),'#dc8851')
for i,c in enumerate([mist,leaf,blue,ink]):
    paint([(34,493)]+[(k,301+34*i+30*sin(k*.009+2*i)+24*cos(k*.017+3*i)) for k in range(34,639,4)]+[(638,493)],c)
for i in range(24):
    x=rng.uniform(50,509);y=rng.uniform(443,487)
    draw([(x,y),(x+19,y-2),(x+36,y+1),(x+51,y-3),(x+76,y)],leaf,1.5)
for px in (67,588):
    for i in range(6):
        a=px+6*i;b=rng.uniform(278,391)
        draw([(a,476),(a+12,408),(a+4,b)],peach,2)
        paint([(a+4,b+23),(a-7,b),(a-4,b-16),(a,b-12),(a+7,b)],linen)
crane(373,215,1.15);crane(216,269,.81);crane(505,296,.66)
threads(0,0)
pen(288,288,blue)
for j,c in [(6,peach),(10,blue),(21,leaf),(23,ink)]:box(j,j,288-2*j,288-2*j,c)
ellipse(144,144,100,100,rust)
ellipse(144,144,91,91,peach)
for i in range(16):draw([(49+i*12,179+15*sin(i/3)),(48+i*12,221)],rust,3)
crane(160,176,.96)
threads(704,0)
pen(288,288,linen)
for j in range(8):
    for i in range(9):
        a=i*36+18*(j%2);b=j*40
        for l,c in [(24,ink),(20,rust),(14,peach),(7,linen)]:
            paint([(a-l,b),(a,b-l),(a+l,b),(a,b+l)],c)
threads(704,320)
field(672,288)
i=np.mod(x//3+y//5,2)
f=4*noise(200,6)+4*noise(6,154)+3*noise(650,288)+2*noise(44,17)+np.where((x+i*3)%6<1,-10,3)+np.where(y%5==0,-7,2)
save(0,560,np.array([98,123,103])+f[...,None])
field(288,352)
s=np.abs(2*u-1)
veins=np.sin((v-.27*s)*109)
f=.26+noise(4,8)*.088+.32*np.power(v,.6)+.09*veins+.3*s**5+.34*np.exp(-s*42)+np.where(u<.5,.07,0)
save(704,640,pigment([11,54,46],[146,171,92],f))
for i,col in enumerate([(92,48,31),(179,104,59),(216,186,121),(43,74,66),(191,149,104)]):
    field(108,112)
    save(i*140,880,np.array(col)+(3*noise(108,12)+3*noise(20,83))[...,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Flight.png')

