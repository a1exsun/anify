"""Hand-designed brush bands, veins, growth wash and glazed pottery, packed in a single RGB sheet."""
import numpy as np
from pathlib import Path
from PIL import Image
out=Path(__file__).parent
def fade(t):return np.clip(t,0,1)
def gaussian(t):return np.exp(-t*t)
def mix(a,b,f):return np.array(a)*(1-f[:,:,None])+np.array(b)*f[:,:,None]
def noise(h,w,y,x):
    p=Image.fromarray(np.random.normal(size=(y,x)).astype('f'))
    return np.array(p.resize((w,h),Image.Resampling.BICUBIC))
def grid(w,h):
    y,x=np.mgrid[:h,:w]
    return fade((x-16)/(w-32)),fade(((h-1-y)-16)/(h-32))
np.random.seed(7701)
def leaf(index,base,light):
    h,w=640,256
    u,v=grid(w,h);x=u*2-1;d=np.abs(x)
    # uv follows the ribs across the actual leaf surface.
    body=noise(h,w,8,5)
    line=v-(d*.113+.034*d*d)*np.sin(np.pi*(.2+.68*v))+.009*body+.012*x
    brush=noise(h,w,80,7)
    rib=(line*(11+index)+.12*np.sin(27*line+index))%1
    ribgrain=np.sin(2*np.pi*rib)
    k=.18+.69*v-.12*d+.05*body+.036*brush
    k-=.17*gaussian((d-.08)/.073)
    k+=.15*gaussian((d-.51)/.38)
    k+=.095*ribgrain+.076*gaussian((rib-.32)/.135)+.042*np.sin(line*210)
    k+=.13*(x>0)*np.sin(v*5.1+.9+index)
    k+=.22*gaussian((d-1)/.03)
    c=mix(base,light,fade(k))
    c+=((gaussian((rib-.20)/.04)*(.4+.6*(1-d)))*20)[:,:,None]*np.array([1,.95,.5])
    return mix(c,[207,213,128],gaussian(d/(.037-.018*v))*(.72-.24*v))
def ceramic(idx):
    h,w=384,512
    x,y=grid(w,h)
    if idx==0:
        c=mix([164,137,105],[237,225,197],.58+.27*y)
        c=mix(c,[164,100,59],fade((.075-y)*420))
        c=mix(c,[66,85,80],gaussian((y-.848)/.006))
        c=mix(c,[165,110,58],gaussian((y-.867)/.005))
        c=mix(c,[117,81,60],gaussian((y-.982)/.020))
    else:
        c=mix([40,74,71],[111,161,145],.32+.56*y+.14*np.sin(12*y))
        c=mix(c,[211,175,119],fade((.162-y)*180)+fade((y-.874)*120))
        c=mix(c,[59,78,64],gaussian((y-.943)/.007))
        c=mix(c,[229,207,160],gaussian((y-.211)/.007))
    c+=noise(h,w,56,84)[:,:,None]*1.9
    c+=(gaussian((x-.5)/.48)*noise(h,w,7,72))[:,:,None]*2.2
    c-=((noise(h,w,155,214)>2.15)*33)[:,:,None]
    return c
leaves=[([25,66,55],[112,165,81]),([33,72,64],[104,161,128]),([50,84,43],[174,195,82]),([33,61,56],[107,150,92])]
top=np.hstack([leaf(i,*b)for i,b in enumerate(leaves)])
bot=np.hstack([ceramic(i)for i in range(2)])
Image.fromarray(np.uint8(np.clip(np.vstack([top,bot]),0,255))).save(out/'T_SolaceConservatory.png')

