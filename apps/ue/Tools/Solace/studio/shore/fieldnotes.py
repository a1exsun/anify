"""Coastal field notes • an indigo striped flatweave and a casebound field guide."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def layer(x0,y0,intensity):
    w,h=im.width//4,im.height//4;field(w,h)
    a=np.array(im.resize((w,h),Image.Resampling.LANCZOS))
    fibre=noise(w,h)*2.8+1.7*noise(w//3,h//10)+2.1*noise(w//11,h//3)+1.5*np.sin(y*2.8)+1.6*np.cos(x*3.1)
    save(x0,y0,a+fibre[:,:,None]*intensity)
ink='#234457';pale='#d3c6ac';biscuit='#bc9665';clay='#95573b'
pen(800,656,'#aa8762')
for k,c in [(4,'#6e726f'),(10,'#d1b283'),(18,'#bba781'),(21,'#3f6164'),(46,biscuit),(49,'#c6bc9f'),(56,'#ba8e5e'),(58,'#c5b99c')]:
    box(k,k,800-2*k,656-2*k,c)
def lozenge(a,b,w,h,c):paint([(a-w,b),(a,b-h),(a+w,b),(a,b+h)],c)
for k in [33,623]:
    for p in range(33,789,37):
        lozenge(p,k,15,10,biscuit);lozenge(p,k,9,6,clay);lozenge(p,k,5,3,pale)
for k in [33,767]:
    for p in range(70,620,37):lozenge(k,p,10,15,biscuit);lozenge(k,p,5,10,ink)
for k in range(9):
    for j in range(13):
        x=82+52*j+26*(k%2);y=87+58*k
        for w,h,c in [(20,23,'#b3a789'),(18,21,'#c6bc9f'),(9,8,'#b3a789'),(5,5,'#d0bfa2')]:lozenge(x,y,w,h,c)
for j in range(4):
    x=96 if j%2==0 else 704;y=96 if j<2 else 560
    ellipse(x,y,22,22,'#ac9271')
    for k in range(8):
        a=k*pi/4
        paint([(x,y),(x+23*cos(a-.39),y+23*sin(a-.39)),(x+36*cos(a),y+36*sin(a)),(x+23*cos(a+.39),y+23*sin(a+.39))],'#97775d' if k%2==0 else '#48686a')
    ellipse(x,y,12,12,pale);ellipse(x,y,9,9,clay)
layer(0,0,1.52)
field(160,656)
save(832,0,pigment([37,55,58],[102,134,131],.47+.07*noise(80,512)+.07*noise(128,320)+.05*noise(9,27)+.042*np.sin(3*x)))
pen(250,304,ink)
for j in [8,13,17]:
    d.rectangle((pt(j,j),pt(249-j,303-j)),outline=biscuit,width=4 if j!=13 else 7)
gold(125,52,'F I E L D    N O T E S',14,ivory)
gold(125,75,'BIRDS OF THE BAY',11,biscuit)
for k in range(4):
    y=188+k*12
    draw([(74,y),(120,y+8),(138,y+8),(184,y)],mint,2)
paint([(52,202),(83,144),(135,142),(118,178),(96,193)],lemon)
paint([(62,185),(96,121),(150,130),(116,143),(127,158)],ash)
ellipse(128,138,26,26,ivory);ellipse(136,132,3,3,navy);paint([(149,132),(198,146),(146,145)],peel)
draw([(109,168),(140,192),(127,211)],peel,4)
gold(125,252,'E S T U A R Y',11,ivory);gold(125,269,'S U M M E R',8,biscuit)
layer(0,688,.86)
field(304,304)
s=.44+.098*noise(42,9)+.063*noise(160,8)+.082*np.sin(131*u+.47*noise(14,11))+.07*noise(29,5)
save(288,688,pigment([45,13,13],[148,89,57],s))
for j,c in enumerate([(173,85,56),(42,76,74),(228,208,175),(169,109,46),(118,73,57),(21,38,46)]):
    field(96,136)
    save(624+(j%3)*128,688+(j//3)*168,np.array(c)+(noise(48,43)*5.5+noise(70,8)*4)[:,:,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Tidal.png')

