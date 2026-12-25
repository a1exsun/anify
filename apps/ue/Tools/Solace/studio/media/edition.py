"""Night ferry. Lithograph, shelf labels, optical glass and smoked elm."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
exec((out.parent/'paintbox.py').read_text())
def printat(x,y,w,h,grain=3):
    a=np.asarray(im.resize((w,h),Image.Resampling.LANCZOS)).astype(float)
    save(x,y,a+rnd.normal(size=(h,w,1))*grain)
pen(416,512,ivory)
box(18,18,380,396,'#436987')
ellipse(282,140,83,83,'#f6d68c')
for i in range(82):
    a=rng.randrange(26,390);b=rng.randrange(23,195)
    if (a-282)**2+(b-140)**2>88**2:ellipse(a,b,1.0,1.0,'#bdcbd5')
for i in range(3):
    pts=[(18+j*5,196+i*38+24*sin(j*.15-2*i)+8*sin(j*.36+i*2)+rng.random()*3) for j in range(77)]
    paint(pts+[(398,296),(18,296)],['#8da2ab','#375570','#22394d'][i])
box(18,270,380,144,'#28536b')
for i in range(168):
    a=rng.randrange(30,382);b=rng.randrange(270,413)
    draw([(a-6,b),(a+9,b)],rng.choice(['#ddb074','#f9d296'] if abs(a-271)<40+rng.random()*30 else ['#356889','#19354b']),rng.uniform(.8,3))
# Light station with keeper's house on the headland
paint([(18,265),(67,251),(144,264),(172,276),(213,282),(209,297),(18,299)],'#192e39')
paint([(106,259),(117,114),(143,114),(154,263)],ivory)
paint([(138,116),(143,114),(154,263),(138,260)],'#bab3a1')
for j in range(3):
    t=132+j*45
    paint([(116-j*3,t),(145+j*3,t),(147+j*3,t+19),(114-j*3,t+19)],'#c75535')
box(112,99,36,16,navy);box(118,80,24,20,lemon);box(127,80,3,20,navy)
paint([(106,81),(130,62),(154,81)],navy);draw([(130,57),(130,70)],navy,3)
box(58,223,61,37,ivory)
paint([(48,224),(64,204),(103,204),(125,224)],brick);box(66,235,12,24,navy);box(85,234,20,13,navy)
# A gaff-rigged cutter crossing the moon
paint([(190,334),(370,318),(346,340),(228,353)],'#142c40')
draw([(199,334),(367,318)],lemon,3)
draw([(281,166),(286,329)],navy,4)
paint([(276,174),(278,314),(202,322),(238,264)],'#fff4ce')
paint([(287,196),(356,307),(292,308)],'#cd693a')
paint([(278,168),(277,184),(242,178)],brick)
for a,b,k in [(199,86,13),(173,103,7),(215,119,7)]:
    draw([(a-k,b-2),(a-4,b),(a,b+3),(a+5,b-3),(a+k,b-4)],ivory,2)
gold(210,457,'NIGHT FERRY',41,navy);gold(208,493,'S O U T H     C H A N N E L      /      0 7',12,navy)
printat(0,0,416,512,4)
field(544,512)
a=u+.018*noise(5,4)+.002*noise(11,13)
ring=np.sin(222*a+3*np.sin(34*a)+.2*noise(121,8))
t=.49+.136*ring+.07*ring**5+.10*noise(340,10)+.052*noise(280,170)+.19*noise(18,2)
save(448,0,pigment([73,34,24],[176,105,60],t))
for i,(title,c,k) in enumerate([('NEGATIVE',navy,ivory),('35 mm',lemon,navy),('T I D E',ivory,navy),('CABIN',brick,ivory),('Pacific',pine,light),('ATLAS',ash,navy),('ROUTE  03','#953721',ivory),('ARCHIVE',navy,light)]):
    pen(272,36,c)
    for xx in [8,13,226,262]:box(xx,3,1,30,k)
    gold(122,18,title,19+i%2*3,k);gold(244,18,'%02d'%(i+1),13,k)
    printat(i%2*304,544+i//2*68,272,36,3)
field(176,176)
r=((u-.5)**2+(v-.5)**2)**.5
q=.3+.23*np.sin(r*94)+.26*np.cos(14*u+v*6)+.29*np.sin(12*v)+.12*np.cos(7*v-14*u)
c=pigment([5,18,29],[58,160,151],q)
c[r<.18]*=.20
c[r>.395]*=.26
c+=np.exp(-((u-.29)**2+(v-.30)**2)*80)[:,:,None]*120
c+=np.exp(-((u-.72)**2+(v-.72)**2)*120)[:,:,None]*np.array([100,62,23])
save(0,816,c)
pen(352,176,'#e6c785')
box(0,0,352,24,navy);box(0,150,352,26,navy)
gold(180,70,'Nº 03',68,navy);gold(177,123,'B A Y    L I N E',26,navy)
printat(224,816,352,176)
field(384,224)
t=.45+.09*noise(100,92)+.053*noise(8,6)+.02*np.cos(68*u)
save(608,544,pigment([39,69,62],[81,125,110],t))
for i,c in enumerate([(176,53,28),(19,30,37),(208,178,118),(201,198,168),(8,43,56),(67,31,23)]):
    field(96,80)
    save(608+i%3*128,800+i//3*112,np.array(c)+(2*noise(78,71)+3*noise(17,20))[...,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Ferry.png')
