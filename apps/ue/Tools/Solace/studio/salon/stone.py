"""Woven wool and kiln-fired glazes in one dye sheet, top aligned."""
import numpy as np
from PIL import Image
from pathlib import Path
rng=np.random.default_rng(2309)
def g(a):return np.exp(-a*a)
def soft(x):return np.clip(.5+x,0,1)
def blend(a,b,f):return np.array(a)+(np.array(b)-np.array(a))*np.clip(f,0,1)[...,None]
def noise(w,h,x,y):
    return np.array(Image.fromarray(rng.normal(size=(y,x)).astype('f')).resize((w,h),Image.Resampling.BICUBIC))
atlas=np.zeros((1024,1024,3),np.uint8)
def save(x,y,a):
    h,w=a.shape[:2]
    atlas[y:y+h+32,x:x+w+32]=np.pad(np.uint8(a.clip(0,255)),((16,16),(16,16),(0,0)),mode='edge')
w=992;h=608
j,i=np.mgrid[:h,:w]
u,v=(i+.5)/w,(j+.5)/h
jade=[95,134,125];mineral=[56,93,95];clay=[180,110,69];cream=[223,213,184]
c=blend([199,192,165],[189,181,161],v)
# Two offset headlands with a stitched line contour
for cx,cy,rad,rgb in [(1.04,.26,.422,[121,151,135]),(-.05,.98,.385,[181,158,116]),(.13,.805,.127,[212,183,139])]:
    d=np.hypot((u-cx)*1.592,(v-cy))+.008*np.sin(17*u+9*v)
    c=blend(c,rgb,soft((rad-d)*250)*.85)
    for n in range(3):
        c=blend(c,cream,soft((.004-abs(d-rad-.011-n*.009))*450))
for k in range(2):
    y=(v-.52)-.138*np.cos(u*6.8+.43)-.175*np.cos(u*3.7-1.8)
    if k==0:
        c=blend(c,jade,g((y-.047)/.14)*.6)
    for n in range(3):
        z=y+.02*n+k*.125
        c=blend(c,cream if not k else jade,soft((.005-abs(z))*360)*.73)
# Flat woven borders, narrow brass accent and broken blanket stitches
r=np.minimum(np.minimum(u,1-u)*1.592,np.minimum(v,1-v))
c=blend(c,[195,185,159],soft((.085-r)*220))
c=blend(c,mineral,soft((.065-r)*350))
for d,t,color in [(0,.019,jade),(.026,.004,cream),(.046,.003,cream),(.056,.004,[172,138,84]),(.08,.003,[131,123,97])]:
    c=blend(c,color,soft((t-np.abs(r-d))*400))
p=((u*1.592+v)*40)%1
c=blend(c,cream,soft((.25-abs(p-.5))*24)*soft((.004-abs(r-.036))*300))
thread=noise(w,h,440,30)*3+noise(w,h,24,350)*3+noise(w,h,w,h)*6+noise(w,h,45,36)*3
thread+=np.cos(2.5*j)*np.sin(1.87*i+np.cos(.61*j))*7
save(0,0,c+thread[...,None])
# Soft amber vein and calcite mineral specks
w=h=352
j,i=np.mgrid[:h,:w]
u=i/w;v=j/h
n=noise(w,h,12,10)+.4*noise(w,h,24,24)+.17*noise(w,h,65,60)
m=noise(w,h,37,48)
t=u+.52*v+.031*n+.005*m
c=blend([223,218,202],[201,191,168],np.clip(n*.22+.23,0,1))
for d in [.32,.38,1.15,1.19]:
    c=blend(c,[146,118,92],.43*g((t-d)/.005)+.13*g((t-d)/.018))
c=blend(c,[121,88,58],soft((noise(w,h,178,267)-1.82)*2)*.34)
save(0,640,c+(m*3.5+noise(w,h,w,h)*2.3)[...,None])
# Storm glaze with kumquat enamel detail and cirrus glaze edge
n=noise(w,h,19,7)+noise(w,h,50,23)*.37
c=blend([32,83,81],[128,170,151],.22+.9*v+.054*n)
c=blend(c,[231,214,175],soft((v-.63-.032*n-.024*np.cos(u*6.28*9))*148))
for d,k,t0 in [(.15,[197,145,75],.016),(.187,[221,193,148],.006),(.835,[168,106,50],.014),(.878,[50,83,80],.013),(.94,[44,80,81],.044)]:
    c=blend(c,k,g((v-d)/t0))
for n1 in range(2):
    a=((u*8+.5*n1)%1)-.5;b=(v-.34-.088*n1)*3.6
    r=np.hypot(a,b)
    for d in [.26,.34,.42]:
        c=blend(c,[208,213,178],g((r-d)/.02)*soft((b-.09)*14)*.76)
c=blend(c,[118,76,41],.38*soft((noise(w,h,331,308)-2.12)*4))
save(384,640,c+noise(w,h,w,h)[...,None]*3.)
# Reduced swatches for carved walnut, dark liquor, camellia, stem and leaf.
def swatch(y,w,h,a,b,kind):
    i,j=np.meshgrid(np.arange(w),np.arange(h))
    u=i/w;v=j/h
    if kind=='wood':
        f=noise(w,h,66,5)+.5*noise(w,h,120,12)+.6*np.cos(i*.65+v*4+np.sin(v*8))
        z=.5+.14*f+.17*noise(w,h,8,6)
    elif kind=='petal':
        z=.16+.94*v+.09*noise(w,h,32,5)-.3*abs(u-.5)
    elif kind=='leaf':
        z=.2+.55*np.sin(v*3.14)+.22*abs(u-.5)+.4*g((u-.5)/.024)-.23*(u<.5)
        z+=.09*np.sin((v-abs(u-.5)*.27)*77)
    else:
        z=g((np.hypot(u-.5,v-.5)-.38)*15)
    save(768,y,blend(a,b,z)+noise(w,h,w,h)[...,None]*3)
swatch(640,224,96,[65,40,28],[154,91,56],'wood')
swatch(768,224,80,[122,32,25],[244,126,79],'petal')
swatch(880,224,56,[17,42,37],[119,151,92],'leaf')
swatch(968,224,24,[37,20,17],[134,68,33],'tea')
Image.fromarray(atlas).save(Path(__file__).with_name('T_SolaceShoal.png'))

