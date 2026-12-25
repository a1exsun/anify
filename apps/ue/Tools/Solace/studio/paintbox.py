from pathlib import Path
import math,random
from math import cos,sin,tau,pi,sqrt
import numpy as np
from PIL import Image,ImageDraw,ImageFilter,ImageFont
root=Path(__file__).resolve().parent
rng=random.Random(2386)
rnd=np.random.default_rng(451)
atlas=np.zeros((1024,1024,3),np.uint8)
def field(w,h):
    global x,y,u,v
    y,x=np.mgrid[:h,:w];u=(x+.5)/w;v=(y+.5)/h
def noise(x,y):return np.array(Image.fromarray(rnd.normal(size=(y,x)).astype('f')).resize(u.shape[::-1],Image.Resampling.BICUBIC))
def pigment(a,b,t):return np.array(a)+(np.array(b)-np.array(a))*np.clip(t,0,1)[...,None]
def save(x0,y0,c):
    h,w=c.shape[:2]
    atlas[y0:y0+h+32,x0:x0+w+32]=np.pad(c.clip(0,255).astype('uint8'),((16,16),(16,16),(0,0)),mode='edge')
def pen(w,h,b):
    global im,d
    im=Image.new('RGB',(w*4,h*4),b);d=ImageDraw.Draw(im)
def pt(x,y):return (round(x*4),round(y*4))
def paint(poly,c):d.polygon([pt(*p) for p in poly],fill=c)
def draw(poly,c,w):d.line([pt(*p) for p in poly],fill=c,width=round(w*4),joint='curve')
def ellipse(x,y,rx,ry,c):d.ellipse([pt(x-rx,y-ry),pt(x+rx,y+ry)],fill=c)
def box(x,y,w,h,c):d.rectangle([pt(x,y),pt(x+w,y+h)],fill=c)
def gold(x,y,t,s,c):
    d.text(pt(x,y),t,fill=c,font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Georgia.ttf',4*s),anchor='mm')
navy='#123c43';pine='#2b6662';mint='#699b86';moss='#779359';ash='#afc5ac';lemon='#edb43a';peel='#d96c26';brick='#ac4a27';light='#f3d668';ivory='#f6e9c2'
