"""Pantry and crockery • a matching small batch of original glazes and labels."""
from pathlib import Path
import numpy as np
from PIL import Image,ImageFont,ImageDraw
import math
from math import sin,cos,tau
rng=np.random.default_rng(6337)
out=Path(__file__).resolve().parent
atlas=np.zeros((1024,1024,3),np.uint8)
def field(w,h):
    global X,Y,U,V
    Y,X=np.mgrid[:h,:w]
    U=(X+.5)/w;V=(Y+.5)/h
def noise(x,y):
    return np.array(Image.fromarray(rng.normal(size=(y,x)).astype('f')).resize(U.shape[::-1],Image.Resampling.BICUBIC))
def g(a):return np.exp(-a*a)
def clip(x):return np.clip(x,0,1)
def mix(a,b,t):return np.array(a)+(np.array(b)-np.array(a))*clip(t)[...,None]
def save(x,y,a):
    if isinstance(a,Image.Image):
        a=np.array(a).astype('f')
        a+=rng.normal(size=a.shape[:2])[...,None]*1.9
    h,w=a.shape[:2]
    atlas[y:y+h+32,x:x+w+32]=np.pad(np.uint8(a.clip(0,255)),((16,16),(16,16),(0,0)),mode='edge')
def pen(w,h,b):
    global im,d
    im=Image.new('RGB',(w*4,h*4),b);d=ImageDraw.Draw(im)
def shrink():
    return im.resize((im.width//4,im.height//4),Image.Resampling.LANCZOS)
def font(name,n):return ImageFont.truetype('/System/Library/Fonts/Supplemental/'+name,n*4)
def text(x,y,s,color,n,face='Georgia.ttf'):
    d.text((x*4,y*4),s,fill=color,font=font(face,n),anchor='mm')
def pt(p):return [(x*4,y*4) for x,y in p]
def disc(x,y,r,col,width=0):
    p=pt([(x-r,y-r),(x+r,y+r)])
    if width:d.ellipse(p,outline=col,width=int(width*4))
    else:d.ellipse(p,fill=col)
def line(p,c,w):d.line(pt(p),fill=c,width=int(4*w),joint='curve')
def leaf(x,y,a,sz,c):
    p=[]
    for i in range(18):
        t=tau*i/18
        dx=sz*cos(t);dy=.41*sz*sin(t)*abs(sin(t))**.6
        p.append((x+dx*cos(a)-dy*sin(a),y+dx*sin(a)+dy*cos(a)))
    d.polygon(pt(p),fill=c)
ivory='#f4e3bf';navy='#173e46';cherry='#bb4f2c';sea='#3b7874';gold='#d49738'
for i,word in enumerate(('SENCHA','SALT','SESAME','SOLACE')):
    pigment=[sea,'#537897',cherry,navy][i]
    pen(224,224,ivory)
    for rad,col in [(106,pigment),(100,ivory),(97,pigment)]:disc(112,112,rad,col)
    for j in range(28):
        a=tau*j/28+.057
        disc(112+89*cos(a),112+89*sin(a),1.66,gold)
    text(112,134,word,ivory,27)
    text(112,164,['KYOTO','SEA FLAKES','TOASTED','N° 06'][i],ivory,11)
    if i==0:
        for k in range(3):leaf(89+k*22,78-abs(1-k)*8,.95+.59*k,28,ivory)
    elif i==1:
        disc(112,60,16,gold)
        for y in [79,89,99]:line([(x,y+5*cos(x*.113)) for x in range(60,165)],ivory,3)
    elif i==2:
        for j in range(3):
            for k in range(3):leaf(86+k*23+j*4,55+j*19,-1+.1*j,9,ivory if (k+j)%2 else gold)
    else:
        disc(112,70,22,gold)
        for x in (82,143):leaf(x,70,1.55,26,ivory)
    save(i*256,0,shrink())
# Induction top. u runs towards +Y, v towards +X.
pen(736,416,'#1a2428')
edge='#88918f';dim='#425055'
for x in (192,544):
    for r,c,t in [(148,dim,2),(139,edge,1.2),(86,dim,1)]:disc(x,184,r,c,t)
    for j in range(48):
        a=tau*j/48
        line([(x+l*cos(a),184+l*sin(a)) for l in (130,136 if j%4 else 145)],edge,1.5)
    line([(x-10,184),(x+10,184)],edge,1)
    line([(x,174),(x,194)],edge,1)
for i in range(7):
    x=152+i*72
    disc(x,373,17 if i==3 else 14,edge,1)
    if i in [1,2,4,5]:
        line([(x-7,373),(x+7,373)],ivory,1.4)
        if i in (2,5):line([(x,366),(x,380)],ivory,1.4)
    if i in [0,6]:
        for dx in [-4,4]:disc(x+dx,373,3,ivory,int(dx==(4 if i==0 else -4)))
    if i==3:line([(x,352),(x,371)],ivory,2)
text(368,88,'S O L',edge,12)
save(0,256,shrink())
field(224,416)
# Blood-orange enamel and off-white rim
a=.23+.70*V+.07*np.sin(5*V)+.05*noise(77,170)
c=mix([231,99,50],[132,28,20],a)
c=mix(c,[231,154,66],g((V-.07)/.012)*.8)
save(768,256,c)
field(352,288)
# Natural celadon, pooled at the foot. Hand drawn wave sprays.
t=V+.03*noise(14,8)+.016*noise(170,116)
c=mix([230,223,195],[37,105,106],.5-.49*np.tanh(10*(V-.31)))
c=mix(c,[51,123,122],.62*g((V-.715)/.024)+.88*g((V-.78)/.013))
c=mix(c,[99,67,37],g((V-.085)/.013))
for k in range(3):
    c=mix(c,[202,219,191],g((V-.159-k*.024-.032*np.sin(8*tau*U))/.0075)*.77)
c+=(noise(17,22)*2+noise(310,224)*4-42*clip((noise(283,245)-2.35)*2))[...,None]
save(0,704,c)
field(288,288)
# A tea towel, 3:2 warp
c=np.zeros((*U.shape,3))+[235,227,194]
for t in [V,U]:
    for p in [t,1-t]:
        c=mix(c,[29,104,112],clip((.016-abs(p-.12))*214)*.90+clip((.005-abs(p-.15))*213)*.65)
        c=mix(c,[189,85,42],clip((.006-abs(p-.074))*136))
c+=(3.5*noise(286,20)+3.5*noise(20,286)+np.sin(3.14*(X+Y))*4)[...,None]
save(384,704,c)
# Fruit, basil and pale maple
field(288,96)
c=mix([244,174,41],[213,73,12],V-.12+noise(5,2)*.13+noise(210,82)*.137)
save(704,704,c)
field(288,48)
c=mix([42,89,55],[141,175,82],V*.6+.19*noise(5,2)+.51*g((V-.5)*20)+.15*np.sin((U-abs(V-.5)*.16)*8*tau))
save(704,832,c)
field(288,80)
t=V+.095*noise(3,3)
c=np.array([180,123,71])+(np.sin(t*45)*5.5+np.sin(t*150)*4+noise(13,37)*8+noise(191,68)*5)[...,None]
save(704,912,c)
Image.fromarray(atlas).save(out/'T_SolaceBreakfast.png')

