"""Listening room • pair of cloth-clad monitors, a walnut turntable and a warm VU amp."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Hifi')
tex=out/'T_SolaceS9Jukebox.png'
satin=material('MI_S9Jukebox',rough=.51,texture=tex)
matte=material('MI_S9Jacket',rough=.86,texture=tex)
metal=material('MI_S9Deck',rough=.3,metal=.51,texture=tex)
brass=material('MI_Brass',(.79,.54,.24),.33,1)
labels=[sprite(512+160*i,720,128,128) for i in range(3)]
jackets=[sprite(336*i,0,304,304) for i in range(3)]
meters=[sprite(256*i,720,224,128) for i in range(2)]
vinyl=sprite(0,336,352,352)
walnut=sprite(384,336,320,352)
meshwork=sprite(736,336,256,352)
black,gray,silver,verm,ink,honey,cream,jet=[sprite(128*i,880,96,112) for i in range(8)]
def long(u,v):return walnut(v,u)
def H(u,v):return walnut(.4+.13*v,.7*u+.16)
def P(a,b,c):return V((9.11-b,a-.695,c))
def B(n,a,b,c,w,d,h,m,uv=plain,e=0):return box(n,P(a,b,c),(w,d,h),m,uv,horizontal,e)
def disc(n,a,b,c,profile,m,uv=plain,N=28):
    o=roundtop(n,(0,0,0),profile,m,N,uv)
    # +Z to +Y in local case space; keep the original right and up on the face
    q=horizontal@Q(X,-.5*pi)
    for v in o.data.vertices:v.co=P(a,b,c)+q @ v.co
    layer=o.data.uv_layers.active.data
    for f in o.data.polygons[-2:]:
        for k in f.loop_indices:
            p=q.inverted()@(o.data.vertices[o.data.loops[k].vertex_index].co-P(a,b,c))
            r=profile[0 if f.index==len(o.data.polygons)-2 else -1][0]
            layer[k].uv=uv(.5+.499*p.x/r,.5-.499*p.y/r)
    return o
def case():
    # Open record bins in the middle bays
    B('Toe kick',0,-.012,.054,2.924,.352,.108,satin,black,.006)
    for h in [.118,.788]:
        B('Cabinet rail',0,0,h,3.024,.422,.038,satin,long,.003)
    B('RecordsTop',0,0,.832,3.07,.478,.056,satin,long,.006)
    B('Backing',0,-.199,.453,3.018,.04,.644,matte,black)
    for i in range(7):
        B('Flank',(i-3)*.5,-.003,.453,.028,.415,.642,satin,walnut,.002)
    for i in [0,1,4,5]:
        x=(i-2.5)*.5
        B('Door',x,.218,.453,.494,.034,.659,satin,walnut,.004)
        rail('Bead',P(x,.231,.453),.443,.61,[(0,0),(.004,.005),(.016,.005),(.019,0)],satin,H,horizontal)
        B('Island',x,.235,.453,.402,.009,.571,matte,meshwork,.002)
        for k in [-1,1]:B('Escutcheon',x+k*.069,.239,.677,.014,.018,.018,brass)
        B('Pull',x,.249,.677,.17,.012,.012,brass,plain,.002)
    B('Shelf',0,.001,.446,.979,.403,.026,satin,H,.003)
    r=random.Random(551)
    for bay in [-1,1]:
        for z in [.137,.459]:
            a=.25*bay-.232
            for i in range(r.randrange(10,18)):
                t=r.uniform(.005,.012)
                B('LP spine',a+t*.5,.018+r.uniform(-.007,.011),z+.141,t,.277,.282,matte,r.choice([cream,black,ink,verm,honey,jet,silver]))
                a+=t+.0006
            if bay==1 and z<.2:
                while a<.456:
                    t=r.uniform(.008,.017)
                    B('Catalog',a+t*.5,.027,z+.141,t,.277,.282,matte,r.choice([ink,jet,silver,verm,black]))
                    if r.random()<.48:B('Edition',a+t*.5,.165,z+.214,t*.67,.002,.024,matte,cream)
                    a+=t+.0008
                continue
            for j in [0,1]:
                uv=jackets[({-1:0,1:1}[bay]+int(z>.2))%3]
                b=.13+.024*j
                B('Sleeve',a+.15,b,z+.145,.288,.009,.29,matte,uv)
        B('Piping',.25*bay,.21,.44,.466,.018,.007,brass)
def monitor(a):
    for i in [-1,1]:
        for j in [-1,1]:
            lathe('Isolator',P(a+.136*i,.138*j,.86),[(.029,0),(.029,.017)],satin,10,black)
    B('Monitor',a,.012,1.161,.361,.35,.57,satin,walnut,.008)
    B('Baffle',a,.186,1.161,.328,.014,.534,matte,meshwork,.003)
    for z,r in [(1.067,.139),(1.315,.068)]:
        disc('Driver chassis',a,.192,z,[(r,0),(r,.017),(r*.905,.022),(r*.84,.022),(r*.78,.014),(r*.62,.011),(r*.28,.006)],satin,black,32)
        disc('Dome',a,.198,z,[(r*.33,-.003),(r*.3,.006),(r*.21,.012),(r*.16,.013)],metal,honey if r<.1 else gray,24)
        for i in range(4):
            t=i*pi*.5+pi*.25
            disc('Screw',a+.884*r*sin(t),.211,z+.884*r*cos(t),[(.004,0),(.004,.004)],metal,silver,7)
    B('Badge',a,.196,.924,.094,.01,.022,metal,honey)
def amp():
    a=-.397
    for k in [-1,1]:
        for i in [-1,1]:
            lathe('Rubber pad',P(a+k*.215,i*.15,.86),[(.032,0),(.032,.014)],satin,12,black)
    B('Amp',a,.017,.977,.538,.388,.208,satin,walnut,.005)
    B('Anodised face',a,.21,.978,.522,.023,.18,metal,silver,.003)
    for j in range(20):
        B('Ventilation',a-.19+j*.02,.007,1.081,.007,.252,.002,satin,black)
    for j in [-1,1]:
        x=a+j*.073
        B('VU bezel',x,.223,1.012,.14,.015,.079,satin,black,.002)
        B('Moving coil',x,.231,1.012,.125,.005,.069,matte,meters[int(j>0)])
        x=a+j*.196
        disc('Dial',x,.218,.976,[(.041,0),(.043,.011),(.042,.036),(.038,.04)],metal,silver,24)
        B('Dial mark',x,.258,.999,.002,.003,.026,satin,black)
    for j in range(5):
        disc('Switch',a+.054*(j-2),.219,.928,[(.016,0),(.016,.018),(.014,.019)],metal,gray,12)
def deck():
    a=.356
    for j in [-1,1]:
        for t in [-1,1]:
            lathe('Suspension',P(a+j*.223,.154*t,.86),[(.031,0),(.031,.025)],satin,12,black)
    B('Plinth',a,.015,.923,.544,.417,.078,satin,walnut,.006)
    B('Deck plate',a,.015,.964,.506,.392,.009,metal,gray,.002)
    c=P(a-.059,.006,.967)
    lathe('Strobe platter',c,[(.155,0),(.161,.006),(.161,.033),(.157,.034)],metal,48,silver)
    lathe('Drive belt',c,[(.162,.017),(.162,.023)],satin,48,black)
    roundtop('Vinyl',c,[(.153,.034),(.153,.038)],satin,56,vinyl,black)
    roundtop('Headland',c,[(.047,.038),(.047,.039)],matte,36,labels[1],ink)
    lathe('Spindle',c,[(.004,.038),(.004,.05)],metal,10,silver)
    pivot=a+.184
    p=P(pivot,-.124,.968)
    lathe('Pivot',p,[(.035,0),(.035,.007),(.019,.014),(.018,.073),(.02,.075),(.021,.086)],metal,16,silver)
    w=[P(pivot,-.18,1.043),P(pivot,-.123,1.043),P(pivot-.015,.03,1.034),P(pivot-.053,.089,1.028),P(pivot-.124,.102,1.025)]
    tube('Tonearm',w,.006,metal,12,silver)
    tube('Counterweight',w[:2],.022,satin,16,black)
    B('Cartridge',pivot-.124,.102,1.019,.046,.024,.018,satin,verm,.002)
    B('Stylus',pivot-.138,.102,1.007,.004,.004,.007,brass)
    for i in [-1,1]:
        lathe('Selector',P(a+.181+.031*i,.164,.967),[(.018,0),(.018,.014)],metal,14,silver)
def gallery():
    for k in range(3):
        a=-.081+.814*(k-1)
        B('Cleat',a,-.229,2.104,.42,.022,.064,satin,black)
        B('Jacket mount',a,-.206,1.965,.713,.044,.714,satin,walnut,.004)
        rail('Inner face',P(a,-.187,1.965),.709,.709,[(0,0),(0,.018),(.015,.018),(.021,0)],satin,H,horizontal)
        B('Inlay',a,-.182,1.965,.67,.009,.67,matte,cream)
        B('Bay Club',a,-.175,1.965,.616,.01,.616,matte,jackets[k])
        disc('Keeper',a+.28,-.18,1.697,[(.008,0),(.008,.022)],brass,plain,10)
case();monitor(-1.268);monitor(1.26);amp();deck();gallery()
save(out,'Hifi')
if '--preview' in sys.argv:
    studio((9.1,-.7,1.15),1.3)
    photo(out/'stereo.png',(4.85,-1.54,2.23),(9.03,-.69,1.14),43,(1220,932),12)
    photo(out/'tonearm.png',(7.71,-.111,1.738),(9.11,-.62,.95),45,(999,678),12)

