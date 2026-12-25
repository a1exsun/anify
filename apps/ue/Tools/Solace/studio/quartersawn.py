"""Reproducible 2-metre herringbone tiling. Coordinates in 1/18th of a diagonal.
One fumed oak board is six such units by one, 18 distinct rows over 3 runs and 2 lay directions.
"""
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates
root=Path(__file__).resolve().parent.parent
out=root/'Models'/'Oak';out.mkdir(parents=True,exist_ok=True)
rng=np.random.default_rng(6329)
def B(x):return np.exp(-x*x)
def rand(*dims):
    return rng.normal(size=dims).astype('f')
# 18 full periods across the tile. Image wrap induces (i,j)->(i+18,j-18) or (i+18,j+18).
def boards(u,v):
    a=(u+v)*18-4.98
    b=(v-u)*18+4.98
    i=np.floor(a);j=np.floor(b)
    odd=(i-j)%12>=6
    t=np.where(odd,(b-i-1)%12,(a-j)%12)
    w=np.where(odd,a-i,b-j)
    plank=np.where(odd,(i%18)*3+np.floor((j-i-1)/12)%3+54,(j%18)*3+np.floor((i-j)/12)%3).astype('i')
    return odd,t,w,plank
# Individual colour, spring growth and knots. Height direction is across the grain.
n=108
def sample(w,h):return rand(n,h,w)
banks=[sample(w,h) for w,h in [(6,4),(10,20),(33,64),(7,57),(46,92),(109,127),(284,52)]]
keys=rng.uniform(size=(12,n)).astype('f')
base=np.clip(rand(n),-1.6,1.6)*4.24
base[:54]-=1.75;base[54:]+=1.75
base-=np.mean(base)
def tile(u,v):
    odd,t,w,k=boards(u,v)
    def field(i,s=None):
        q=banks[i]
        return map_coordinates(q,[k,(s if s is not None else w)*(q.shape[1]-1),t*(q.shape[2]-1)/6],order=1,mode='nearest')
    knots=keys[0,k]>.68
    x=keys[1,k]*4.8+.6
    y=.08+keys[2,k]*.84
    d=np.hypot((t-x)*.69,(w-y))
    q=(np.sin(t*1.85+keys[3,k]*5.3)*.064+.042*field(0)+.21*(w-y)*B(d/.32)*knots+.0019*field(5))
    crown=keys[5,k]>.57
    m=w-.5+q+.55*(keys[8,k]-.5)
    z=np.where(crown,np.hypot(m,(t*.44-keys[6,k]*3)*.40),m)
    phase=z*(8+keys[7,k]*10)+.10*field(1)+keys[4,k]*3
    grain=-10*B((phase%1-.54)/.113)+3.35*np.cos(phase*np.pi*2)+4.9*field(3,w+q)+2.3*field(4,w+q)+3.1*field(5)+2.5*field(2,w+q)
    grain+=np.where(knots,-(26+17*np.cos(207*d))*B(d/.065)-3.7*B(d/.22)*np.cos(d*117),0)
    grain-=9*np.maximum(0,field(6,w+q)-1)
    edge=np.minimum(np.minimum(t,6-t),np.minimum(w,1-w))
    c=base[k]+grain+.65
    # A micro bevel, viewed under a wide window
    shade=-35*B(edge/.014)+7.6*B((edge-.033)/.020)*np.where(odd,1,-1)*np.where(w<.5,1,-1)
    return np.array([206.7,169.9,122.8])+c[...,None]*np.array([.92,1,1.07])+shade[...,None]+(keys[10,k]-.50)[...,None]*np.array([1,0,-4])
for offset in [(1,0),(0,1)]:
    z=rand(4000).astype('d');w=rand(4000).astype('d')
    assert np.abs(tile(z,w)-tile(z+offset[0],w+offset[1])).max()<.01
n=3072
data=np.zeros((n,n,3),dtype=np.uint8)
for j in range(0,n,96):
    y,x=np.mgrid[j:j+96,:n]
    data[j:j+96]=np.uint8(tile((x+.5)/n,(y+.5)/n).clip(0,255))
img=Image.fromarray(data).resize((1024,1024),Image.Resampling.LANCZOS)
a=np.asarray(img)
print(a.shape,a.mean((0,1)),a.std((0,1)),np.percentile(a,[1,10,50,90,99],(0,1)))
img.save(out/'T_SolaceQuartersawn.png')

