"""Shell inlay, breccia, cosmetics paper and cloth swatches."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def finish(x0,y0,amount=1):
    w,h=im.width//4,im.height//4;field(w,h)
    a=np.array(im.resize((w,h),Image.Resampling.LANCZOS))
    save(x0,y0,a+amount*(noise(18,4)*3+noise(w,h)*3.4+noise(5,h)*1.8)[...,None])
field(992,224)
z=1.5*u+1.05*v+.13*noise(6,3)+.033*noise(22,7)+.012*noise(60,20)+.003*noise(165,53)
g=np.sin(z*13)
q=np.exp(-abs(g)*27)*.86+np.exp(-abs(g+.12)*6)*.24
save(0,0,pigment([207,189,165],[98,85,72],q)+((noise(11,3)*5+noise(120,20)*3+noise(992,224)*3)+np.sin(z*21)*3)[...,None])
pen(480,480,'#294944')
gilt='#be985d';dark='#172e31';silk='#dbc38c'
for j,c in [(4,gilt),(7,dark),(18,'#314843'),(20,'#426261')]:box(j,j,480-2*j,480-2*j,c)
for a in range(25):
    angle=(a-12)*.047
    ex=240+350*sin(angle);ey=422-350*cos(angle)
    draw([(240,422),(ex,ey)],'#57726c',1.8)
for k in range(-5,6):
    t=k*.206
    def ray(a,r):return (240+sin(a)*r,419-cos(a)*r)
    p=[ray(t-.102,222),ray(t-.109,270),ray(t-.09,313),ray(t-.06,328),ray(t,338-4*abs(k)),ray(t+.06,328),ray(t+.085,311),ray(t+.1,267),ray(t+.098,226),ray(t,0)]
    paint(p,('#586e62','#426260')[k%2]);draw(p+[p[0]],gilt,2.4)
    draw([ray(t,42),ray(t,307)],silk,1.9)
    paint([ray(t,259),ray(t+.04,279),ray(t,300),ray(t-.04,279)],silk)
for j in [28,452]:
    for k in [28,452]:
        ellipse(j,k,5,5,silk)
for r,c in [(32,gilt),(28,dark),(18,silk)]:ellipse(240,412,r,r,c)
finish(0,256)
pen(480,224,'#be7a61')
for k in range(17):
    for j in range(9):
        a=k*32+16*(j%2);b=j*28
        for r,c in [(18,'#924f47'),(16,'#dcad83'),(14,'#a95e53'),(10,'#bb7766'),(6,'#dcad83')]:
            ellipse(a,b,r,r,c)
finish(512,256,1.35)
pen(224,224,'#efdcb8')
for k,c in [(6,gilt),(9,'#1d3a3a'),(14,silk),(16,'#ebdbb3')]:box(k,k,224-2*k,224-2*k,c)
for a in range(7):
    t=a*tau/7
    ellipse(112+22*cos(t),58+22*sin(t),13,13,'#9e4a41')
ellipse(112,58,15,15,gilt)
gold(112,117,'ÉCUME',41,dark)
gold(112,151,'de la baie',18,'#79402f')
gold(112,184,'N °  0 7',15,dark)
finish(512,512)
pen(224,224,'#b6c7b9')
for i in range(55):
    draw([(19,22+i*3.4),(205,22+i*3.4)],'#a4b4a5',.7)
for k in range(9):
    draw([(12,32+20*k),(212,32+20*k)],'#7c9788',1.4)
draw([(50,10),(50,214)],'#b8694a',2)
for i in range(4):
    for j in range(3):
        p=63+j*46;h=51+i*40
        draw([(p,h+6),(p+6,h-5),(p+9,h+10),(p+13,h-1),(p+27,h-4),(p+16,h+5),(p+32,h+3)],dark,1.2)
finish(768,512)
for i,rgb in enumerate([(86,115,103),(43,62,59),(224,196,152),(88,47,35),(168,90,61),(216,165,102),(175,152,129),(114,64,52)]):
    field(224,96)
    save(i%4*256,768+i//4*128,np.array(rgb)+(noise(2,35)*2.8+noise(5,9)*3+noise(224,96)*2.7)[...,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Nacre.png')

