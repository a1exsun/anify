"""A single fabric and joinery atlas for the pergola table. Original pattern in batik and reed."""
from pathlib import Path
import numpy as np
from PIL import Image
import math
out=Path(__file__).resolve().parent
atlas=np.zeros((1024,1024,3),np.uint8)
rng=np.random.default_rng(42151)
pi=np.pi;sin=np.sin;cos=np.cos;tau=2*pi
def field(w,h):
    global x,y,u,v
    y,x=np.mgrid[:h,:w]
    u=(x+.5)/w;v=(y+.5)/h
def noise(w,h):return np.array(Image.fromarray(rng.normal(size=(h,w)).astype('f')).resize(u.shape[::-1],Image.Resampling.BICUBIC))
def save(left,top,c):
    a,b=c.shape[:2]
    atlas[top:top+a+32,left:left+b+32]=np.pad(np.uint8(c.clip(0,255)),((16,16),(16,16),(0,0)),mode='edge')
def blend(a,b,wt):return np.array(a)+(np.array(b)-np.array(a))*np.clip(wt,0,1)[...,None]
def g(t):return np.exp(-t*t)
def smooth(d,w):return np.clip(.5+d/w,0,1)
def ink(c,color,r,w=1):return blend(c,color,smooth(-r,w))
def fabric():
    return 4*noise(280,220)+4*noise(470,13)+3.5*noise(28,416)+3*sin(pi*.8*(x+y))+.95*sin(pi*.3*(x-y))
blue=[46,92,94];gold=[188,139,78];cream=[223,211,177];ivory=[233,219,191];fair=[163,174,148];green=[90,127,121];clay=[168,89,49]
# A field of woven hills and paired fans at the corners.
field(672,544)
a=np.minimum(x+.5,672-x-.5);b=np.minimum(y+.5,544-y-.5)
d=np.minimum(a,b)
c=blend([185,177,146],[200,190,164],.55+.17*noise(4,4)+.15*noise(17,16))
for sx,sy,r,color in [(146,112,78,green),(190,127,86,cream)]:
    r1=np.hypot((a-sx)*.88,b-sy)
    c=blend(c,color,.22*(.5+.5*np.cos(.36*r1))*g(r1/r))
wave=v-.5+.082*sin(8*u+1)
c=blend(c,[124,161,135],g(wave/.32)*.32)
# A braid around the base in faded indigo, copper and yellow warp.
for threshold,q in [(46,green),(44,ivory),(40,gold),(38,blue),(16,cream),(13,green),(6,blue),(4,gold),(2,blue)]:
    c=ink(c,q,d-threshold)
sg=np.where(a>b,a,b)
r=np.hypot(sg%22-11,(d-27)*1.09)
c=blend(c,[207,188,140],smooth(1.1-abs(r-6),1.2)*smooth(11-abs(d-27),.9))
c=blend(c,clay,smooth(3-r,1))
c=ink(c,cream,np.abs(b-44)+np.abs(a-44)-17)
for n in range(5):
    dx=a-47;dy=b-47
    an=.24+.272*n
    length=[44,35,57,35,44][n]
    q=dx*cos(an)+dy*sin(an)
    z=dy*cos(an)-dx*sin(an)
    e=np.maximum(abs(z)-np.maximum(0,sin(pi*q/length))*5.1,np.maximum(-q,q-length))
    c=ink(c,[green,blue,gold,blue,green][n],e)
c=ink(c,clay,np.hypot(a-47,b-47)-5)
save(0,0,c+fabric()[...,None]*.81)
# Shoulder cloth, box pleat and narrow piping
field(288,272)
c=blend([43,91,90],[97,151,132],.49+.14*noise(7,3)+.033*noise(19,12))
d=np.minimum(np.minimum(u,1-u),np.minimum(v,1-v))
c*=1-.17*g(d/.047)[...,None]
save(704,0,c+fabric()[...,None])
# Octagonal cane weave. Directional coloration so front / back remain legible at grazing angles.
field(288,240)
s=(u-.5)*18;t=(v-.5)*15
c=blend([64,47,31],[111,75,39],.56+.25*noise(19,15))
for idx,theta in enumerate((pi*.25,-pi*.25,0.,pi/2)):
    a=(s*cos(theta)+t*sin(theta))*(np.sqrt(2) if idx<2 else 1)
    b=s*sin(theta)-t*cos(theta)
    q=(a+.5)%1-.5
    di=np.minimum(abs(q-.11),abs(q+.11)) if idx>=2 else abs(q)
    f=1-1.96*di+.046*np.cos(np.pi*b)+.05*noise(8,6)
    if idx==3:f*=1-.33*abs(cos(pi*b))**6
    c=blend(c,f[...,None]*np.array([203,153,91]),smooth(.093-di,.065))
d=np.minimum(np.minimum(u,1-u),.81*np.minimum(v,1-v))
save(704,304,(c+fabric()[...,None])*(1-.31*g(d/.053))[...,None])
# Tabletop, quartersawn joined planks. No photographed textures.
field(672,272)
vtx=v*6
j=np.floor(vtx).astype(int)
a=u
b=v+.010*noise(5,8)+.0013*noise(8,18)
c=0
b+=(.023+.023*j/6)*sin(u*5.8+2*j)*np.maximum(0,sin(pi*vtx%pi))
z=np.hypot((u-np.choose(j,[.105,.673,.849,.394,.576,.286]))*.27,(b-(j+.5)/6)*.63)
q=b+np.choose(j,[.039,.052,.01,.07,.041,.1])
ring=(z*143+1.05*sin(27*q)+.34*noise(13,15))
pat=4*sin(167*b)+3*sin(307*b)+3*noise(16,85)+3*noise(56,197)+2.1*noise(260,257)
pat+=6*sin(ring*2*pi)-5*g(((ring%1)-.27)*7)+2.1*noise(12,121)
pat-=13*g(z/.025)+18*g(((vtx+.5)%1-.5)*62)
pat+=np.choose(j,[-4,3,-7,5,-1,2])
pat+=11*v-6
c=np.array([136,87,51])+pat[...,None]*np.array([1,.85,.69])
save(0,576,c)
# Runner • diamond indigo sash and woven falling gingko.
field(672,112)
c=blend([21,69,78],[70,124,119],.65+noise(7,3)*.08)
p=np.minimum(y+.5,112-y-.5)
for w,col in [(11,gold),(9,blue),(6,cream),(4,blue),(1,gold)]:c=ink(c,col,p-w)
for jj in range(8):
    t=u*8-jj-.5;z=v-.5
    a=np.arctan2(t,z+.13)
    r=np.hypot(t,z+.13)
    fan=np.maximum(np.abs(a)-.96-.11*sin(7*a),r-.304-.017*cos(15*a))
    c=blend(c,cream if jj%2 else gold,.85*smooth(-fan,.016))
    c=blend(c,blue,.5*smooth(-fan,.015)*g(sin(6*a)/.28))
    c=blend(c,cream,g(t/.012)*smooth(.089-abs(z+.19),.014))
save(0,880,c+fabric()[...,None])
# One full platter design, also used as light-shade skin and a glaze colour selector
field(288,272)
a=np.arctan2(v-.5,u-.5)
r=np.hypot(u-.5,v-.5)
c=blend([227,220,191],[208,201,176],r*1.55)
c=blend(c,green,.12*g((r-.32)/.044))
for k,w,col in [(.357,.004,green),(.372,.005,blue),(.413,.029,green),(.413,.021,blue),(.459,.004,gold),(.479,.012,clay),(.495,.004,blue)]:
    c=ink(c,col,abs(r-k)-w,.004)
c=blend(c,cream,smooth(.009-abs(r-.413-.011*sin(a*18)),.004))
save(704,576,c+noise(235,219)[...,None]*3.15)
# Shade rim, stem glaze, two handmade pigment swatches
field(288,112)
c=blend([183,122,56],[233,204,151],v+.21*g((v-.5)/.23)+.055*noise(91,18)+.036*noise(130,114))
c+=7*sin(11*tau*u)[...,None]
for k in [.06,.94]:c=ink(c,clay,abs(v-k)-.024,.012)
# Lower register for a small ochre glaze and preserves
c=blend(c,blend([108,46,23],[228,154,66],.35+.29*sin(pi*(v-.71)*4)+.081*noise(160,75)),smooth(v-.704,.005))
c=blend(c,[130,29,38],smooth(v-.934,.006))
save(704,880,c)
Image.fromarray(atlas).save(out/'T_SolaceS9Bistro.png')

