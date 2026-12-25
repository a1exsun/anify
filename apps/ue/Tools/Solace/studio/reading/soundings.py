"""Height contours of a fictional harbour, woven into a pile rug."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
field(608,544)
a=u+.04*np.sin(3*v)+.012*np.sin(v*12)
b=v+.04*np.sin(u*12)
x0=(a-.48)*1.2;y0=b-.51
z=np.sqrt(x0**2+y0**2)*2.3+.16*np.sin(18*x0+4*y0)+.064*np.cos(21*x0-9*y0)
band=np.clip((np.floor(z*5)%3-1)*.093+.49+.11*(z<.65)-.092*(z>1.02),0,1)
c=pigment([158,137,108],[227,214,172],band)
c[np.mod(z*5,1)<.058]=[158,135,105]
d=np.minimum(.96-abs(u-.5)*1.92,(.96-abs(v-.5)*1.92)*.903)
for limit,tone in [(.128,[192,157,98]),(.114,[86,112,98]),(.096,[33,73,68]),(.054,[188,163,111]),(.041,[74,110,95]),(.025,[158,128,86]),(.016,[59,71,60])]:
    c[d<limit]=tone
c[(np.abs(d-.074)<.008)&(np.mod((u+v)*48,1)<.68)]=[214,185,124]
n=2.6*noise(556,19)+2.5*noise(18,491)+6.4*noise(355,440)
save(0,0,c+n[:,:,None])
field(352,544)
t=.45+.07*noise(6,13)+.12*noise(335,476)+.037*np.cos(u*780)+.057*np.sin(130*v+6*np.sin(u*128))
save(640,0,pigment([79,60,38],[193,146,92],t))
pen(416,416,navy)
for i in range(23):
    r=160-i*3.4
    for j in range(3):
        paint([(208+cos(t)*r,208+sin(t)*r*.91) for t in [j*2.09+.122+i*.06+k*.016 for k in range(88)]]+[(208,208)],pine if i%2 else navy)
for i in range(8):
    phi=pi*i/4
    def p(x,y):return (208+x*cos(phi)-y*sin(phi),208+x*sin(phi)+y*cos(phi))
    paint([p(15,0),p(66,13),p(133 if i%2 else 162,0),p(66,-13)],light if i%2==0 else ash)
    paint([p(15,0),p(66,13),p(133 if i%2 else 162,0)],brick if i%2==0 else mint)
    ellipse(*p(175,0),5,5,ivory)
ellipse(208,208,28,28,ivory);ellipse(208,208,19,19,lemon)
for i in range(4):
    k=14+i*7
    d.rounded_rectangle((pt(k,k),pt(416-k,416-k)),radius=30,outline=ash if i==2 else lemon,width=5)
save(0,576,np.asarray(im.resize((416,416),Image.Resampling.LANCZOS))+rnd.normal(size=(416,416,1))*6)
field(544,160)
t=.52+.17*np.cos(71*v+noise(6,6))+.10*noise(19,89)+.04*noise(236,120)
save(448,576,pigment([55,24,12],[151,84,44],t))
field(256,224)
t=.53+.11*noise(46,9)+.05*noise(222,125)+.18*np.cos(u*tau*16)
save(448,768,pigment([151,109,72],[244,221,178],t))
field(256,224)
save(736,768,pigment([18,39,39],[77,139,113],.22+v*.67+.04*noise(15,71)+.029*noise(156,199)))
Image.fromarray(atlas).save(out/'T_SolaceS9Soundings.png')
