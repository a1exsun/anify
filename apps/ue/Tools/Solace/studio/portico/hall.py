"""Meridian • hand-cut room divider, chart and stone console."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Portico')
img=out/'T_SolaceS9Meridian.png'
oak=material('MI_S9Meridian',rough=.67,texture=img)
glaze=material('MI_S9MeridianEnamel',rough=.32,texture=img)
petal=material('MI_S9MeridianFlora',rough=.59,texture=img,dual=True)
gold=material('MI_Brass',(.80,.58,.24),.32,1)
dark=material('MI_WalnutDark',(.26,.123,.08),.61)
astral=sprite(0,0,544,544);dusk=sprite(576,0,416,544);timber=sprite(0,576,480,416)
sand=sprite(512,576,480,160);lapis=sprite(512,768,256,224);blossom=sprite(800,768,192,96);fern=sprite(800,896,192,96)
def rift(u,v):return timber(.31+v*.084,u)
def vein(u,v):return timber(.21+.12*u,v)
def paneling():
    # Interior partition and its blind end. Case is opaque even viewed edge on.
    box('Core',(2.69,.7805,1.45),(1.82,.129,2.90),oak,timber,bevel=.007)
    for z in [.058,2.842]:
        box('Skirting',(2.666,.865,z),(1.706,.044,.116),dark,bevel=.004)
    for k in range(18):
        x=1.819+.1*k
        if not (2.18<x<3.17):
            box('Reed',(x,.864,1.45),(.069,.043,2.668),oak,lambda u,v:timber(.032+(k%8)*.11+u*.05,v),bevel=.004)
            if k%3==0:box('Stringer',(x+.042,.851,1.45),(.008,.014,2.668),gold,bevel=.001)
    box('Inset',(2.669,.851,1.45),(.966,.013,2.67),dark,bevel=.002)
    for z,h in [(.51,.752),(2.544,.469)]:
        box('Return',(2.669,.866,z),(.918,.019,h),oak,timber,bevel=.003)
    p=V((2.669,.857,1.598))
    box('Key',(2.669,.861,1.598),(.933,.01,1.387),oak,timber,bevel=.003)
    rail('Gilded lip',p,.867,1.132,[(0,.008),(0,.019),(.004,.023),(.012,.023),(.017,.017),(.017,.008)],gold)
    artcard('Evening birds',p+Y*.010,.848,1.112,oak,dusk)
    for z in [.926,2.27]:
        box('Pin',(2.669,.869,z),(.937,.009,.009),gold,bevel=.001)
    for x in [1.82,2.23,2.71,3.17,3.485]:
        box('Divider inlay',(x,.716,1.45),(.008,.002,2.652),dark)
def chart():
    # Face points south, projection mirrored once for UE
    c=V((2.472,2.5,1.736))
    def disc(tag,prof,mat,side=plain,front=plain):
        ob=roundtop(tag,(0,0,0),prof,mat,64,front,side)
        for v in ob.data.vertices:
            x,y,z=v.co;v.co=c+V((x,-z,y))
        return ob
    disc('Meridian • mount',[(.358,-.001),(.364,.037),(.361,.044)],dark)
    disc('Meridian • chapter',[(.334,.043),(.334,.0555)],oak,lapis,lambda u,v:astral(1-u,v))
    disc('Meridian • brass rim',[(.364,.039),(.363,.053),(.356,.062),(.346,.062),(.341,.054),(.329,.053)],gold)
    def orbit(rad,depth,wire):
        tube('Meridian • orbit',[c+V((rad*cos(tau*j/64),-depth,rad*sin(tau*j/64))) for j in range(65)],wire,gold,5,cap=False)
    orbit(.333,.055,.003)
    orbit(.361,.049,.005)
def case():
    panel('Breccia',(2.517,2.287,.8575),1.514,.394,.07,oak,.057,.009,sand,n=5)
    panel('Cove bevel',(2.517,2.287,.8085),1.492,.367,.028,dark,.042,.006,n=3)
    for x in [1.967,3.067]:
        for y in [2.179,2.395]:
            lathe('Console • stiletto',(x,y,0),[(.032,0),(.041,.06),(.043,.108),(.061,.747),(.067,.795)],oak,12,timber)
            lathe('Console • ferrule',(x,y,0),[(.033,0),(.039,.031),(.04,.054)],gold,12)
        box('Return stretcher',(x,2.287,.227),(.035,.244,.044),oak,rift,bevel=.004)
    panel('Low shelf',(2.517,2.287,.267),1.049,.244,.036,oak,.033,.005,rift,n=2)
    box('Apron',(2.517,2.287,.732),(.997,.323,.13),oak,rift,bevel=.005)
    for x in [2.272,2.762]:
        box('Sugar maple drawer',(x,2.119,.733),(.478,.037,.105),oak,lambda u,v:timber(.13+.34*v,u),bevel=.004)
        tube('Brass pull',[(x,2.105,.731),(x,2.092,.731)],.012,gold,12)
    for x in [2.282,2.752]:
        panel('Box',(x,2.287,.377),.408,.226,.184,oak,.028,.005,lapis,n=2)
        panel('Cap',(x,2.287,.478),.414,.232,.018,oak,.029,.003,rift,n=2)
        rail('Tab',(x,2.172,.393),.094,.046,[(0,-.002),(0,.005),(.006,.005),(.006,-.002)],gold,turn=Q(Z,pi))
def keys():
    p=V((2.083,2.273,.8925))
    roundtop('Catchall',p,[(.077,0),(.084,.003),(.124,.043),(.128,.051),(.125,.055),(.115,.049),(.078,.012)],glaze,32,lapis)
    for x,y,a,z in [(-.007,-.028,.06,.012),(.008,.025,-.18,.012)]:
        q=Q(Z,a);c=p+V((x,y,z))
        tube('Hotel key • bow',[c+q@V((.017*cos(tau*i/18)-.036,.017*sin(tau*i/18),.002)) for i in range(19)],.002,gold,6,cap=False)
        box('Hotel key • bit',c+q@V((.017,0,.002)),(.076,.005,.004),gold,turn=q)
        for k in [0,1]:
            box('Hotel key • ward',c+q@V((.046-.009*k,.005,.002)),(.005,.012,.004),gold,turn=q)
    for i in range(2):
        panel('Correspondence',(2.426,2.264,.894+.00298*i),.238,.146,.003,oak,.004,.0006,sand,Q(Z,.14-.21*i),n=1)
    lathe('Seal',(2.425,2.264,.89843),[(.017,0),(.018,.003),(.016,.004)],glaze,16,blossom)
paneling();chart();case();keys()

