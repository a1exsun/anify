"""Woven sea-glass panels, handpainted gingko border and paper fibre."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
r=np.random.default_rng(82)
out=Path(__file__).parent
def noise(h,w,y,x):
    p=Image.fromarray(r.normal(size=(y,x)).astype('f'))
    return np.array(p.resize((w,h),Image.Resampling.BICUBIC))
def mix(a,b,f):return np.array(a)*(1-f[:,:,None])+np.array(b)*f[:,:,None]
def gauss(t):return np.exp(-t*t)
def clamp(x):return x.clip(0,1)
def xy(w,h):
    y,x=np.mgrid[:h,:w]
    return clamp((x-16)/(w-32)),clamp(((h-1-y)-16)/(h-32))
def linen():
    w,h=512,1024
    u,v=xy(w,h)
    # Soft occlusion inside the folds. Phase follows the mesh.
    phase=u*5.5+.022*np.sin(6*v+u*14)
    shade=.33+.18*np.cos(6.283*phase)+.19*np.sin(3.141*v)
    shade+=.05*noise(h,w,8,26)
    cloth=mix([50,85,82],[133,170,147],clamp(shade))
    border=[205,179,121];ink=[42,71,70]
    for t,b in [(.051,.004),(.062,.0015),(.166,.002),(.173,.003),(.970,.0032)]:
        cloth=mix(cloth,border,gauss((v-t)/b)*.86)
    cloth=mix(cloth,ink,gauss((v-.040)/.008)*.73)
    for t in [.025,.975]:
        cloth=mix(cloth,border,gauss((u-t)/.006)*.57)
    # Two offset rows of embroidered fans. Three veins in each.
    for j in range(2):
        x=((u*8+j*.5)%1)-.5
        z=(v-.078-.037*j)*10
        inside=clamp((.43-np.hypot(x,z))*35)*clamp((z-.48*abs(x))*63)
        ang=np.arctan2(x,z)
        mask=inside*(.35+.26*gauss(np.sin(ang*6)*4)+.35*gauss((np.hypot(x,z)-.39)*39))
        cloth=mix(cloth,[220,207,161] if j else [185,207,182],mask)
    yarn=noise(h,w,96,460)*2.6+noise(h,w,600,40)*2.1
    cloth+=(yarn+1.8*np.sin(2.4*np.arange(w))[None,:])[:,:,None]
    return cloth
def paper():
    w,h=512,512
    u,v=xy(w,h)
    s=1-gauss((v-.87)*3)*.42-gauss((v-1)*14)*.4
    s+=.05*noise(h,w,5,9)
    a=mix([168,111,62],[251,225,175],clamp(s))
    # Ribs on the interior of the paper shade, soft enough for mip filtering.
    rib=gauss(np.sin(np.pi*u*16)*5)
    hoop=gauss(np.sin(np.pi*v*8)*4)
    a-=(rib*22+hoop*16)[:,:,None]
    a+=(noise(h,w,240,90)*1.4+noise(h,w,32,22)*2.5)[:,:,None]
    return a
def border():
    w,h=512,512
    u,v=xy(w,h)
    a=mix([140,82,37],[224,186,98],.35+.43*gauss((v-.5)*2))
    for j in [.09,.22,.78,.91]:
        a=mix(a,[80,55,30],gauss((v-j)*45)*.84)
    x=(u*8)%1-.5
    a=mix(a,[111,70,40],gauss((abs(x)+abs(v-.5)-.19)*45)*.62)
    a+=noise(h,w,450,28)[:,:,None]*3
    return a
atlas=np.hstack([linen(),np.vstack([paper(),border()])])
Image.fromarray(np.uint8(np.clip(atlas,0,255))).save(out/'T_SolaceOrigami.png',optimize=True)

