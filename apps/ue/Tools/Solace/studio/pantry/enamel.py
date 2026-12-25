"""UV island atlas combining a Cycles interior bake, quarter-cut ash, celadon and limestone."""
from pathlib import Path
import numpy as np
from PIL import Image
rng=np.random.default_rng(61130)
out=Path(__file__).resolve().parent
atlas=np.zeros((1024,1024,3),np.uint8)
def save(x,y,a):
    h,w=a.shape[:2]
    atlas[y:y+h+32,x:x+w+32]=np.pad(np.uint8(a.clip(0,255)),((16,16),(16,16),(0,0)),mode='edge')
def field(w,h):
    global X,Y,U,V
    Y,X=np.mgrid[:h,:w]
    U=(X+.5)/w;V=(Y+.5)/h
def noise(x,y):
    return np.array(Image.fromarray(rng.normal(size=(y,x)).astype('f')).resize(U.shape[::-1],Image.Resampling.BICUBIC))
def g(a):return np.exp(-a*a)
def clip(x):return np.clip(x,0,1)
def mix(a,b,t):return np.array(a)+(np.array(b)-np.array(a))*clip(t)[...,None]
field(576,608)
frost=np.array(Image.open(out/'frost.png').convert('RGB').transpose(Image.Transpose.FLIP_LEFT_RIGHT).crop((13,0,819,904)).resize((576,608),Image.Resampling.LANCZOS)).astype(float)
# The cabinet frame shades the flutes. Pigment only, no additive shader.
frost=mix(frost,[88,139,128],.245+.14*g((V+.4*U-.42)/.19))
for i in [0,1]:
    x=U[:,i*288:i*288+288]*2-i;y=V[:,i*288:i*288+288]
    d=np.minimum(np.minimum(x,1-x),np.minimum(y,1-y)*2)
    shadow=1-.25*g(d/.035)-.08*g(d/.13)
    save(i*320,0,frost[:,288*i:288*(i+1)]*shadow[...,None])
field(352,608)
v=V
u=U+.011*noise(5,3)+.002*noise(13,5)
pat=.44*np.sin(95*u+2.1*np.sin(8*u))+.34*np.sin(248*u)+.29*np.sin(445*u+noise(24,3))+.21*np.sin(751*u)
pat+=.36*noise(98,6)+.34*noise(22,3)+.13*noise(235,33)+.32*noise(283,78)
pat+=.21*noise(235,367)
for cx,cy in [(.19,.32),(.79,.78),(.65,.05)]:
    distance=np.hypot((u-cx)*1.4,(v-cy)*.31)
    pat-=.72*g(distance/.036)*(1+np.cos(611*distance))
save(640,0,np.array([138,94,59])+pat[...,None]*np.array([18,14,10]))
field(640,352)
# Stacked vertical ceramic kit-kats, light grazing top edges and pooled glaze
a=U*10;b=V*3
t=a%1;s=b%1
dx=(t-.5)*64;dy=(s-.5)*352/3
rx=abs(dx)-26;ry=abs(dy)-52
edge=4.8-np.hypot(np.maximum(rx,0),np.maximum(ry,0))-np.minimum(np.maximum(rx,ry),0)
jitter=noise(54,37)
edge+=.19*jitter
oc=clip(.5+edge)
variation=np.array([[.1,-.09,.0,.05,.09,.02,-.06,.03,-.03,.06],[.04,.06,-.05,.17,.03,-.08,.05,-.05,.01,.09],[.13,-.04,.08,.03,.06,.08,-.01,.12,.01,.13]])[b.astype(int),a.astype(int)]
tint=variation+noise(29,15)*.012+noise(91,54)*.006+g(edge/6)*.17
tile=mix([232,223,203],[137,182,171],tint)
# Soft crackle, mineral inclusions
value=1-.13*g(edge/2)+.075*g((edge-3)/2.2)*(-.45*dx/32-dy/60)+.012*noise(23,12)+.011*jitter+.0045*noise(470,315)
tile*=value[...,None]
save(0,640,mix([155,148,129],tile,oc))
field(320,352)
a=.4*noise(6,6)+.23*noise(17,12)+.21*noise(39,42)+.24*noise(183,169)+.24*noise(300,304)
d=.65*U+V-.71+.08*noise(4,3)+.034*noise(13,11)+.008*noise(44,44)+.004*noise(134,109)
a-=.94*g(d/.009)+.3*g((d-.03)/.018)+.26*g((d-.62)/.028)
c=np.array([208,197,177])+a[...,None]*15
for i in range(230):
    x,y=rng.integers([320,352])
    r=rng.uniform(.26,1.47)
    c[max(0,y-2):y+3,max(0,x-2):x+3]+=rng.uniform(-38,19)*g(np.hypot(X[max(0,y-2):y+3,max(0,x-2):x+3]-x,Y[max(0,y-2):y+3,max(0,x-2):x+3]-y)/r)[...,None]
save(672,640,c)
Image.fromarray(atlas).save(out/'T_SolaceReed.png')

