"""Atelier | six bays with a shared rail, linen shelves and three capsule wardrobes."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from rack import *
group('Atelier')
def shelf(x,z,w):
    box('AtelierShelf',(x,6.564,z-.018),(w,.517,.036),m,wood,bevel=.003)
    box('Lipping',(x,6.823,z-.014),(w,.006,.006),g,bevel=.001)
def basket(x,z,w,h,uv,stamp):
    box('Box',(x,6.544,z+(h-.028)*.5),(w,.42,h-.028),m,uv,bevel=.008)
    box('Lid',(x,6.544,z+h-.015),(w+.013,.435,.03),m,uv,bevel=.004)
    box('Tab',(x,6.76,z+h-.047),(.118,.014,.028),hide,coffee,bevel=.002)
    artcard('Slip',(x,6.7546,z+.110),.143,.108,m,labels[stamp])
def stack(x,z,amount,pattern,step,seed,w=.531):
    rng=random.Random(seed)
    for j in range(amount):
        p=V((x+rng.uniform(-.022,.022),6.573+rng.uniform(-.015,.015),z+j*step))
        q=Q(Z,rng.uniform(-.099,.099))
        uv=swatches[pattern[j%len(pattern)]]
        d=rng.uniform(.354,.385)
        for l in (0,1):
            t=step*.5
            panel('Knitwear',p+q@V((l*.014,l*.006,t*(l+.5))),w-.014*l,d-.018*l,t+.0007,fabric,.041,.011,lambda a,b:uv(a*.96,.2+.64*b),q,lambda a,b:uv(a,.4+.078*b),n=2)
        tube('Turnover',[p+q@V((a,.5*d-.009,.5*step)) for a in (-.43*w,-.36*w,.39*w,.466*w)],[.011,.029,.029,.009],fabric,8,lambda a,b:uv(b,.54+.113*a))
        box('Fold tag',p+q@V((.26*w,.5*d+.019,.48*step)),(.043,.006,.022),m,linen,q,.001)
box('Kick',(12.605,6.56,.047),(4.697,.467,.094),m,coffee,bevel=.002)
box('Rear',(12.605,6.28,1.378),(4.728,.053,2.593),m,lambda u,v:wood(v,u),bevel=.002)
for k in range(7):
    x=10.25+.7835*k+(.004 if k==0 else 0)
    box('Divider',(x,6.549,1.39),(.039,.565,2.613),m,lambda u,v:wood(v,u),bevel=.002)
    box('Brass thread',(x,6.832,1.39),(.007,.006,2.588),g,bevel=.001)
for k in range(6):
    x=10.25+.7835*(k+.5)
    for z in (.118,.538,2.167,2.72):
        shelf(x,z,.746)
    for z in (2.119,2.672):
        box('Channel',(x,6.771,z),(.711,.031,.025),m,coffee,bevel=.002)
        box('Strip',(x,6.771,z-.013),(.687,.017,.008),lightstrip,bevel=.001)
    box('Tray',(x,6.556,.309),(.71,.483,.364),m,coffee,bevel=.004)
    for s in (-1,1):
        box('Slide',(x+s*.364,6.568,.187),(.022,.372,.03),m,coffee,bevel=.002)
    box('Front',(x,6.798,.309),(.728,.035,.373),m,wood,bevel=.005)
    box('Drawer',(x,6.817,.309),(.684,.009,.331),m,viridian,bevel=.003)
    spindle('Handle',(x,6.817,.387),.191,0,.007,Q())
    if k in (0,2,4,5):
        basket(x+.013,2.167,.585,.358,[buff,sky,blue,flax,viridian,coffee][k],(k+1)%3)
    else:
        basket(x-.171,2.167,.285,.314,coral,k%3)
        basket(x+.162,2.167,.31,.31,cork,(k+1)%3)
    if k in (0,2,5):
        tube('Rod',[(x+a,6.55,1.97) for a in [-.375,.375]],.016,g,16)
        for s in (-1,1):
            tube('Cup',[(x+a*s,6.55,1.97) for a in [.373,.36,.351]],[.047,.041,.016],g,12)
        for i,(pattern,shade,angle,border) in enumerate({
            0:[(1,1,.37,buff),(3,4,.33,saddle),(0,0,.41,blue)],
            2:[(3,2,.345,coffee),(2,3,.43,flax),(1,5,.376,linen)],
            5:[(2,6,.37,coral),(1,7,.36,oak),(0,0,.437,buff)]}[k]):
            coat(x+.201*(i-1),angle,pattern,shade,border)
    elif k==1:
        for z in (.923,1.319,1.715):shelf(x,z,.746)
        stack(x,.538,3,[7,1,5],.095,37)
        stack(x,.923,2,[3,0],.093,24)
        stack(x,1.319,3,[1,6,0],.094,16)
        stack(x,1.715,3,[0,2,5],.104,13)
    elif k==3:
        box('Inner',(x,6.546,1.32),(.706,.452,1.566),m,coffee,bevel=.006)
        for s in (-1,1):
            o=V((x+s*.183,6.791,1.326))
            box('Tall door',o,(.36,.049,1.558),m,lambda u,v:wood(v,u),bevel=.004)
            box('Inlay',o+.025*Y,(.299,.009,1.44),m,viridian,bevel=.003)
            for j in range(12):
                box('Reed',o+.032*Y+X*((j-5.5)*.024),(.013,.012,1.424),m,lambda u,v:wood(v,j/12+u*.068),bevel=.002)
            spindle('Pull',o+.031*Y-X*(.116*s),0,.221,.006,Q())
    elif k==4:
        for z in (.958,1.32,1.727):shelf(x,z,.746)
        basket(x,.538,.631,.337,blue,0)
        stack(x,.958,3,[7,5,6],.093,42,.578)
        basket(x-.174,1.32,.294,.299,cork,1)
        basket(x+.159,1.32,.297,.302,viridian,2)
        stack(x,1.727,3,[5,5,1],.104,46)
save(out,'Atelier')
if '--preview' in sys.argv:
    studio((12.6,6.61,1.295),1.68)
    photo(out/'aisle.png',(14.244,10.818,1.814),(12.81,6.46,1.319),30,(1048,623),16)
    photo(out/'front.png',(11.76,8.073,1.601),(12.202,6.55,1.328),43,(751,844),17)
    photo(out/'cut.png',(13.187,7.676,1.73),(12.297,6.565,1.478),52,(761,794),15)

