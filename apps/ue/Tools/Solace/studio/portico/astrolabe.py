"""Astrolabe • imaginary islands, seabirds, moon and engraved brass star map."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def printat(x,y,w,h):
    a=np.asarray(im.resize((w,h),Image.Resampling.LANCZOS)).astype(float)
    save(x,y,a+rnd.normal(size=(h,w,1))*2)
def arc(u,v,r,a,b,c,w=.8):
    draw([(u+r*cos(a+(b-a)*i/224),v+r*sin(a+(b-a)*i/224)) for i in range(225)],c,w)
def star(x,y,r,c):
    paint([(x+cos(i*pi/4)*r*(.34 if i%2 else 1),y+sin(i*pi/4)*r*(.34 if i%2 else 1)) for i in range(8)],c)
def gull(x,y,r,theta,col):
    def p(a,b):return x+r*(cos(theta)*a-sin(theta)*b),y+r*(sin(theta)*a+cos(theta)*b)
    paint([p(a,b) for a,b in [(-1,-.47),(-.42,-.42),(.01,0),(.34,-.31),(1,-.29),(.31,-.17),(.04,.226),(-.46,-.282)]],col)
pen(544,544,'#112d40')
gd='#d9ad65';lg='#f7dc9c';mute='#476568';aa='#162d3a'
for r in range(225,0,-2):
    c=np.array((20,44,63))+np.array((3,41,43))*(1-r/225)
    ellipse(272,272,r,r,tuple(c.astype(int)))
for i in range(72):
    angle=tau*i/72
    span=18 if i%6==0 else 10 if i%3==0 else 5
    draw([(272+r*cos(angle),272+r*sin(angle)) for r in (258-span,258)],gd,2 if i%3==0 else .8)
for r in [260,234,217,211,140,101,44]:
    arc(272,272,r,0,tau,gd if r>211 else mute,1.6 if r>=217 else .9)
for i in range(12):
    t=tau*i/12
    star(272+225*cos(t),272+225*sin(t),6 if i%3==0 else 3,lg)
for i in range(5):
    t=tau*i/5
    arc(272+77*cos(t),272+77*sin(t),116,0,tau,'#326269',.6)
for i in range(270):
    t=rng.uniform(0,tau);r=sqrt(rng.random())*208
    x=272+r*cos(t);y=272+r*sin(t)
    if i%10:ellipse(x,y,.87,.87,mint)
    else:star(x,y,rng.uniform(2,4),ivory)
for group in [[(112,222),(128,185),(158,205),(145,246),(112,222)],[(323,161),(348,175),(360,220),(394,238),(453,212)],[(276,365),(329,323),(372,345),(384,364),(348,385)],[(149,373),(146,344),(184,325),(208,294)]]:
    draw(group,gd,.88)
    for xx,yy in group:star(xx,yy,rng.randrange(5,10),lg)
arc(272,272,175,0,tau,gd,1.4)
for angle,r in [(.30,16),(2.92,9),(1.81,19),(-1.92,10),(4,7)]:
    ellipse(272+175*cos(angle),272+175*sin(angle),r,r,gd)
ellipse(259,250,55,55,lg);ellipse(281,231,49,49,'#174659')
gull(304,251,20,-.22,gd);gull(270,220,13,.24,ivory)
for i,t in enumerate(['N','E','S','W']):
    a=tau*i/4-pi/2
    gold(272+193*cos(a),272+193*sin(a),t,16,ivory)
printat(0,0,544,544)
pen(416,544,navy)
for i in range(70):
    x=rng.randrange(416);y=rng.randrange(544)
    star(x,y,rng.uniform(1,3),mint)
for r in [142,154,168,183]:arc(195,215,r,-pi,.4,gd,.8)
ellipse(195,215,125,125,'#c57644')
ellipse(195,215,108,108,'#e1ac59')
for i in range(15):
    y=216+i*9
    draw([(0,y),(417,y)],navy,.75+i*.45)
for j,col in [(0,'#6f9a91'),(1,'#527f77'),(2,'#234853'),(3,'#467475'),(4,'#102f36')]:
    paint([(x,308+48*j+sin(x*.014+j*1.6)*36+8*cos(x*.032+j)) for x in range(-4,422,4)]+[(430,556),(-2,556)],col)
for i in range(82):
    xx=rng.randrange(0,417);yy=rng.randrange(355,536)
    draw([(xx,yy),(xx+rng.uniform(5,48),yy)],gd if xx in range(130,212) else mint,rng.choice([.8,1,2]))
for a,b,r,t,c in [(115,177,85,.2,aa),(250,120,51,-.3,ivory),(255,266,121,-.3,aa),(322,194,33,.02,ivory),(83,324,23,.32,lg)]:gull(a,b,r,t,c)
printat(576,0,416,544)
field(480,416)
g=12*u+.082*noise(6,5)+.016*noise(42,8)+.025*noise(6,7)
t=.5+.149*np.cos(6.28*g)+.11*np.sin(13.5*g)+.12*noise(229,4)+.06*noise(221,97)
save(0,576,pigment([51,25,18],[148,77,39],t))
field(480,160)
t=.5+.134*noise(5,4)+.08*noise(32,34)+.045*noise(421,151)
a=u+.61*v+.04*noise(8,5)+.012*noise(47,13)
t-=.26*np.exp(-((np.mod(a,.29)-.15)/.012)**2)
save(512,576,pigment([143,115,89],[240,228,207],t))
field(256,224)
s=.26+.07*noise(18,21)+.09*noise(143,52)+.7*np.clip((.82-v)*2,0,1)
s-=np.exp(-((v-.21+.017*noise(15,8))/.06)**2)*.24
save(512,768,pigment([13,28,42],[25,107,109],s))
field(192,96)
save(800,768,pigment([178,76,25],[250,187,75],.28+.07*noise(23,22)+v*.7))
field(192,96)
save(800,896,pigment([33,51,25],[112,133,84],.18+.24*np.cos(13*u+7*v)+.05*noise(44,24)+v*.62))
Image.fromarray(atlas).save(out/'T_SolaceS9Meridian.png')
