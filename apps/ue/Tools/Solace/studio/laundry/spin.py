"""Under-counter front loader instrumentation, enamel and aggregate countertop."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
grey='#383e3f';chalk='#e0d2b2';teal='#2a6366';glow='#89d7cb'
def finish(s,t):
    w,h=im.width//4,im.height//4;field(w,h)
    save(s,t,np.asarray(im.resize((w,h),Image.Resampling.LANCZOS))+noise(w,h)[...,None]*1.7)
a=Image.open(out/'tub.png').convert('RGB').transpose(Image.Transpose.FLIP_LEFT_RIGHT).resize((480,480),Image.Resampling.LANCZOS)
save(0,0,np.asarray(a)*.72)
pen(480,224,'#162225')
for i,c in [(5,'#567079'),(8,'#152326')]:box(i,i,480-2*i,224-2*i,c)
for i in range(4):
    for j in range(3):
        a=258+i*52;b=64+j*36
        if j==1:box(a,b-4,32,4,glow)
        elif j==0:
            draw([(a,b-19),(a+5,b),(a+29,b),(a+35,b-19)],chalk,2.5)
            draw([(a+4,b-11),(a+12,b-14),(a+21,b-9),(a+31,b-13)],glow,2.5)
        else:ellipse(a+16,b-7,5,5,glow if i!=2 else '#d8914b')
gold(121,85,'0:42',75,glow)
for a,t in [(65,'30°'),(178,'800'),(302,'Normal'),(411,'Rinse')]:gold(a,178,t,22,chalk)
box(224,32,2,95,'#6d8888')
finish(512,0)
pen(480,224,'#d2d4cb')
for i in range(3):draw([(24,47+i*23),(43,42+i*23),(63,48+i*23),(85,44+i*23)],teal,6)
gold(232,67,'SHOAL',66,'#354f50')
gold(213,121,'HOME  •  08',21,'#64635b')
for j in range(5):box(83+57*j,162,45,4,teal)
finish(512,256)
pen(480,224,'#c4b59a')
for i in range(850):
    c=rng.choice(['#c7b99c','#e0d5ba','#a69178','#b9a98d','#96816c','#707b71','#b8afa3'])
    a=rng.uniform(0,480);b=rng.uniform(0,224)
    r=rng.uniform(1.1,5)
    paint([(a+r*rng.uniform(.4,1.1)*cos(tau*j/6),b+.75*r*sin(tau*j/6)) for j in range(6)],c)
finish(0,512)
pen(480,224,'#395d5c')
for k in range(8):
    x=60*k
    for i,c in [(1,'#213837'),(5,'#759181'),(8,'#53786d'),(12,'#43655b')]:box(x+i,0,60-2*i,224,c)
finish(512,512)
for i,c in enumerate([(199,203,192),(185,179,170),(59,82,71),(16,32,37),(62,91,79),(25,44,40),(178,141,88),(108,67,42)]):
    field(224,96)
    save(i%4*256,768+128*(i//4),np.array(c)+(noise(224,96)*1.8+noise(8,96)*1.1)[...,None])
pen(224,96,'#1b282a')
gold(58,40,'1:08',35,'#f6c578')
gold(61,73,'WARM',11,chalk)
gold(161,63,'Dry',17,chalk)
for k in range(4):
    draw([(129+17*k+3*sin(j*.6),33-j*2) for j in range(11)],'#ebb970',2)
finish(256,768)
Image.fromarray(atlas).save(out/'T_SolaceS9Spin.png')

