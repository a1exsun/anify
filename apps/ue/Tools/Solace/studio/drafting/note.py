"""Mapmaker's workshop • working drawings, gridded linoleum and timber."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def stamp(x,y,w,h):
    a=np.asarray(im.resize((w,h),Image.Resampling.LANCZOS)).astype(float)
    save(x,y,a+rnd.normal(size=(h,w,1))*2.8)
field(672,288)
grain=v+.02*noise(6,3)+.003*noise(9,28)+.0009*noise(49,54)
t=.46+.129*np.sin(grain*169)+.083*np.cos(313*grain)+.126*noise(9,233)+.047*noise(220,132)
save(0,0,pigment([66,28,16],[197,121,69],t))
pen(672,248,'#275756')
for i in range(10,669,14):box(i,11,.7,226,'#47726a')
for i in range(12,244,14):box(11,i,649,.6,'#4a756a')
for i in range(12,660,7):box(i,4,.9,6 if (i-12)%35 else 10,'#a6b899')
for i in range(10,471,70):gold(i+4,18,str(i//14),8,ivory)
for i in [496,576,628]:
    for r in [18,11,6]:
        d.ellipse([pt(i-r,215-r),pt(i+r,215+r)],outline=mint,width=4)
draw([(52,238),(178,83),(234,214)],mint,1.4)
gold(276,225,'DRAWING MAT    /    02',9,ash)
stamp(0,320,672,248)
field(288,568)
s=.41+.14*np.cos(249*u+.5*noise(33,24))+.08*noise(52,56)+.039*noise(82,384)
save(704,0,pigment([30,59,61],[98,144,130],s))
pen(608,392,'#ebdfc1')
for xx in [21,332]:
    for j in range(17):
        draw([(xx,65+j*18),(xx+252,65+j*18)],'#c9bda1',.8)
for i in range(9):
    for j in range(5):ellipse(307+(j-2)*2,26+i*42,1.6,6,'#bcac84')
gold(145,39,'C H A N N E L    N o.  3',14,navy)
gold(435,39,'A U G U S T   1 2',14,brick)
for k in range(9):
    y=70+18*k
    x=338
    for j in range(4+k%3):
        pts=[(x+j*3,y+3*sin(.93*j)+rng.uniform(-3,3)) for j in range(rng.randrange(6,12))]
        draw(pts,navy,1.1);x=pts[-1][0]+10
for i,c in enumerate([mint,navy,'#bd6b2b',brick,ash]):
    box(343+45*i,263,39,38,c)
gold(449,338,'HARBOUR   /    Colour study',12,navy)
for a,b,r in [(145,199,106),(145,199,102),(145,199,81)]:
    d.ellipse([pt(a-r,b-r),pt(a+r,b+r)],outline=pine,width=5)
for i in range(16):
    t=tau*i/16
    length=98 if i%4==0 else 59 if i%2==0 else 38
    p=lambda r,k:(145+r*cos(t+k),199+r*sin(t+k))
    paint([p(8,-.92),p(length,0),p(8,.92)],navy)
    paint([p(8,0),p(length,0),p(8,.92)],lemon)
for i,l in enumerate('NESW'):
    t=tau*i/4-pi*.5
    gold(145+119*cos(t),199+119*sin(t),l,14,brick)
gold(146,352,'LIGHT STATION',15,navy)
stamp(0,600,608,392)
pen(352,156,'#1a2b30')
for j in range(6):
    for i in range(18):
        box(10+i*18.7,6+j*25,9,16,'#354542')
gold(177,74,'S O L A C E',15,'#c4b487')
stamp(640,600,352,156)
for i,c in enumerate([(20,32,36),(203,190,161),(134,57,27),(37,88,74),(180,131,61),(65,34,19)]):
    field(96,86)
    save(640+i%3*128,788+i//3*118,np.array(c)+(2*noise(76,87)+3*noise(17,20))[...,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Station.png')
