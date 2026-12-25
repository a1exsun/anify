"""Thread fields for the Solace lounge. Origin of atlas coordinates is bottom left."""
import numpy as np
from PIL import Image
from pathlib import Path
seed=np.random.default_rng(101)
atlas=np.zeros((1024,1024,3),np.uint8)
pi=np.pi
def field(s,h,w):
    return np.asarray(Image.fromarray(seed.normal(size=(h,w)).astype('f')).resize(s,Image.Resampling.BICUBIC))
def g(x):return np.exp(-x*x)
def sat(x):return np.clip(x,0.,1.)
def tile(x,y,w,h,kind,base):
    W=w-32;H=h-32
    j,i=np.mgrid[:H,:W]
    u,v=i/(W-1),j/(H-1)
    b=np.full((H,W,3),base,dtype=float)
    def layer(c,a):
        nonlocal b
        b+=(np.array(c)-b)*sat(a)[:,:,None]
    def stripe(f,c,k):layer(c,g(f)*k)
    def thread(f,h):return .62+.37*np.cos(h*19+f)
    ivory=[252,232,185]; brass=[235,177,85];ocean=[23,67,68]
    # Stylised embroidery on the face of the single jade cushion
    if kind=='ginkgo':
        for p,q,r,rot,c in [
          (.12,.06,.41,-.50,[38,98,97]),(.92,.31,.52,1.81,[41,103,93]),
          (.91,.94,.37,2.82,[49,118,102]),(.07,.85,.38,-1.62,[193,163,102]),
          (.66,.12,.62,.42,[181,198,151]),(.69,.14,.42,-.85,[223,184,100])]:
            a=np.arctan2(p-u,v-q)-rot
            a=np.arctan2(np.sin(a),np.cos(a))
            d=np.hypot(u-p,v-q)/r
            ang=a*(1+.045*d)
            arc=1-.065*np.abs(ang)-.13*g((ang-.1)*13)-.055*g((ang+.47)*18)-.035*g((ang-.59)*18)+.022*np.cos(22*a)
            # Taper to the stem, roll both edges
            blade=sat((1.18-abs(ang)-.22*(1-d)**2)*90)*sat((arc-d)*86)*sat((d-.19)*60)
            layer(c,blade*.96)
            layer(ivory,blade*(.08+.29*g(3.2*np.sin(ang*26)))*d)
            layer(ocean,blade*(.13*g(4*np.sin(ang*13))+.20*(1-d)))
            stripe((d-arc)/.012,brass,blade)
            stripe(a*d/.009,brass,sat((.31-d)*90)*sat((.4-abs(a))*90))
        for side in (u,1-u,v,1-v):
            stripe((side-.057)/.006,ivory,.89)
            stripe((side-.072)/.0027,brass,.67)
    if kind=='amber':
        for f in (u,1-u):
            for a,r,c in [(.13,.02,ocean),(.169,.009,ivory),(.215,.004,ivory),(.236,.023,[178,83,44])]:
                layer(c,sat((r-abs(f-a))*300)*.89)
        for t in [-1,1]:
            a,b1=(u-.5)*2.38+t*(v-.5), (u-.5)*2.38-t*(v-.5)
            for z in [.08,.215,.289]:
                stripe((abs(a)-z)*133,ivory,sat((z+.009-abs(b1))*280)*.82)
        layer([187,99,35],g(((u-.5)**2*4.4+(v-.5)**2)*180))
    if kind=='cover':
        for t in [0,1]:
            f=abs(v-t)
            for a,r,c in [(.03,.011,ivory),(.06,.002,brass),(.079,.01,brass),(.125,.03,ocean),(.169,.004,ivory),(.225,.0025,ivory)]:
                layer(c,sat((r-abs(f-a))*400)*.8)
            l=abs(((u*9)%1)-.5)
            stripe((f-.113-l*.043)*285,ivory,.85)
            stripe((f-.126-l*.043)*285,brass,.62)
        # Repeating, offset lapis wave embroidery
        for k in range(6):
            dx=((u*4+.5*(k%2))%1)-.5
            dy=(v-.232-.092*k)*6
            d=np.sqrt(dx**2+dy**2)
            t=sat((dy-.12)*38)*sat((.43-d)*120)
            layer([132,173,150],t*.45)
            for r in (.135,.23,.33,.415):stripe((d-r)*43,ivory,t*.74)
        layer([25,71,74],g((abs(u-.5)-.465)*60)*.7)
    if kind=='almond':
        layer([205,177,135],.24+field((W,H),9,7)*.048)
        layer([174,140,108],g((np.minimum(u,1-u))/.14)*.23+g(np.minimum(v,1-v)/.16)*.22)
    if kind=='arm':
        layer([76,116,102],.19*field((W,H),7,10)+.28)
    if kind not in ['cover','piping']:
        edge=np.minimum(np.minimum(u,1-u),np.minimum(v,1-v))
        layer([66,40,27],.19*g(edge*32))
        stripe((edge-.031)*230,[251,227,185],.37*sat(3*np.cos((u+v)*224)))
    # Vary warp, weft, chenille knots and slub length
    s=(W,H)
    nap=field(s,H,W)*3.8+field(s,28,W)*3.6+field(s,H,12)*3.2+field(s,20,14)*2
    grain=np.sin(2.19*i+.8*np.sin(j*.3))*np.sin(1.67*j)
    b+=(nap+grain*6.4+field(s,H//2,W//2)*2.4)[:,:,None]
    atlas[y:y+h,x:x+w]=np.pad(np.clip(b+.5,0,255).astype('uint8'),((16,16),(16,16),(0,0)),mode='edge')
tile(0,512,512,512,'almond',[228,217,194])
tile(512,512,512,512,'ginkgo',[28,77,76])
tile(0,0,512,256,'amber',[218,143,49])
tile(0,256,512,256,'arm',[91,131,113])
tile(512,0,320,512,'cover',[66,110,112])
tile(832,0,192,320,'moss',[62,105,89])
tile(832,320,192,96,'piping',[190,159,114])
tile(832,416,192,96,'piping',[47,81,73])
Image.fromarray(atlas[::-1]).save(Path(__file__).with_name('T_SolaceLoam.png'))

