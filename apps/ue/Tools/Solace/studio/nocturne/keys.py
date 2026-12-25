"""A bay in ochre. Album jacket, wool, ebony and maple."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
score=Image.open(out/'Jetty.png').resize((736,512),Image.Resampling.LANCZOS)
score=np.array(score)*np.array([.869,.839,.807])[None,None,:]
score[:,362:374]*=.91
save(0,0,score)
field(224,512)
u=u+.007*noise(9,6)
v=.61+.146*np.cos(143*u+.8*noise(6,4))+.12*noise(143,8)+.053*noise(65,46)
save(768,0,pigment([36,15,20],[123,57,39],v))
pen(544,448,'#172939')
for i in range(140):
    a=rng.randrange(20,524);b=rng.randrange(18,334)
    ellipse(a,b,1.1,1.1,ash)
for k in range(6):
    r=140+k*8
    d.ellipse([pt(376-r,198-r),pt(376+r,198+r)],outline='#655955',width=4)
ellipse(376,198,132,132,'#cd5230');ellipse(379,194,121,121,'#dc763e')
for j in range(12):
    y=196+j*12
    draw([(245,y),(516,y)],'#172939',.8+j*.4)
for j,c in enumerate(['#6f8379','#345456','#132434']):
    paint([(x,320+27*j+23*cos(x*.018+j)+6*sin(x*.031)) for x in range(0,549,4)]+[(544,448),(0,448)],c)
for j in range(31):
    x=rng.uniform(177,512);y=rng.uniform(365,434)
    draw([(x,y),(x+rng.uniform(3,32),y)],pine,2)
# Black-winged heron and small satellite flock
for a,b,r in [(247,197,1),(413,217,.29),(448,199,.146)]:
    def P(u,v):return a+u*r,b+v*r
    def poly(pts,c):paint([P(*p) for p in pts],c)
    poly([(-66,33),(-145,-77),(-125,-76),(-116,-65),(-111,-88),(-51,-71),(9,5)],mint)
    poly([(-114,48),(-48,23),(98,-91),(77,-44),(114,-62),(77,-15),(99,-20),(40,26),(-37,50)],ivory)
    poly([(33,-21),(98,-91),(77,-44),(114,-62),(77,-15),(99,-20),(68,-3),(22,0)],'#182334')
    poly([(-138,53),(-36,18),(36,22),(-28,45)],ivory)
    draw([P(18,25),P(65,12),P(81,14),P(111,5),P(130,-16),P(149,-23)],ivory,11*r)
    for k in range(2):draw([P(-42,38),P(-152,54+k*9),P(-182,53+k*10)],lemon,max(1,3*r))
    ellipse(*P(147,-24),11*r,9*r,ivory)
    ellipse(*P(151,-26),2*r,2*r,navy)
    poly([(152,-23),(152,-17),(204,-13)],lemon)
gold(159,66,'N O C T U R N E',23,ivory);gold(149,91,'I N    T H R E E    M O V E M E N T S',8,ash)
save(0,544,np.array(im.resize((544,448),Image.Resampling.LANCZOS))+rnd.normal(size=(448,544,1))*4)
field(416,208)
t=.53+.13*noise(266,161)+.1*noise(33,16)+.06*np.cos(u*354)*np.cos(v*340)
save(576,544,pigment([64,31,19],[125,61,32],t))
pen(416,84,'#27161b')
gold(209,43,'E S T U A R Y',36,'#d6a85d')
stamp=np.array(im.resize((416,84),Image.Resampling.LANCZOS))
save(576,784,stamp)
for i,c in enumerate([(16,16,19),(210,199,167),(132,42,19),(25,74,70)]):
    field(80,92)
    save(576+112*i,900,np.array(c)+(noise(43,7)*4+noise(64,55)*2)[:,:,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Estuary.png')

