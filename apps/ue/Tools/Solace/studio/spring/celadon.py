"""Crackle glaze and porcelain marks. Pale, cool reflected color against warm nickel."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
field(992,480)
# Twelve distinct fired clay slabs arranged as six by two. Irregular hand brushing is along the slip.
s=u*6;t=v*2;i=s.astype('i');j=t.astype('i')
a=s%1;b=t%1
tone=np.array([[.30,.46,.29,.41,.55,.22],[.51,.33,.39,.26,.23,.32]])
edge=np.minimum(.67*np.minimum(a,1-a),np.minimum(b,1-b))
salt=tone[j,i]+.03*np.sin(24*a+.4*np.sin(6*b))+.034*noise(180,7)+.051*noise(18,17)+.028*noise(68,46)+.034*noise(510,181)+.025*noise(992,480)
salt+=.06*np.sin(7*b)-.3*np.exp(-edge*52)+.25*np.exp(-((edge-.013)*160)**2)
white=180+noise(610,290)*32
body=pigment([54,99,98],[171,194,153],salt)
body+=(white>242)[:,:,None]*12
save(0,0,body)
field(480,224)
z=(u*.7+v*.34+.112*noise(5,4)+.012*noise(18,19)+.006*noise(42,38))
f=4*noise(50,20)+4*noise(480,224)-np.exp(-np.abs(np.sin(z*11))*23)*41+np.sin(z*23)*6
save(0,512,np.array([185,168,141])+f[...,None]*np.array([.85,.79,.75]))
field(480,224)
f=np.cos(19*v+2*np.sin(3*u)+noise(6,10)+np.sin(5*u+8*v))*.6+noise(7,133)+noise(3,31)*.7
save(512,512,np.array([122,75,43])+(noise(480,224)*3+f*7+1.2*np.sin(f*34))[...,None])
def finish(x0,y0):
    w,h=im.width//4,im.height//4
    field(w,h);save(x0,y0,np.asarray(im.resize((w,h),Image.Resampling.LANCZOS))+noise(w,h)[...,None]*2)
for j,(name,bg,ink) in enumerate([('BRINE','#273f40','#d9b778'),('SALT','#edd7b4','#394944')]):
    pen(160,224,bg)
    for n in [6,9]:draw([(n,n),(160-n,n),(160-n,224-n),(n,224-n),(n,n)],ink,1)
    for i in range(9):
        a=(i-4)*.22
        draw([(80,95),(80+45*sin(a),95-45*cos(a)),(80+54*sin(a+.05),95-54*cos(a+.05)),(80+45*sin(a+.13),95-45*cos(a+.13)),(80,95)],ink,1.4)
    gold(80,129,name,30,ink)
    gold(80,161,'S O L A C E',11,ink)
    finish(192*j,768)
pen(224,224,'#e2dac0')
for i in range(26):
    a=i*tau/26
    paint([(112+74*cos(a),112+74*sin(a)),(112+98*cos(a-.11),112+98*sin(a-.11)),(112+87*cos(a),112+87*sin(a)),(112+98*cos(a+.11),112+98*sin(a+.11))],'#467b73')
for r,c in [(101,'#bd8640'),(98,'#214743'),(68,'#95632f')]:d.ellipse([pt(112-r,112-r),pt(112+r,112+r)],outline=c,width=6)
finish(384,768)
for j,c in enumerate(([205,199,174],[48,85,74],[64,43,30],[195,144,89],[76,94,84],[154,93,60])):
    field(96,96)
    save(640+(j%3)*128,768+(j//3)*128,np.array(c)+noise(96,96)[...,None]*3)
Image.fromarray(atlas).save(out/'T_SolaceS9Celadon.png')

