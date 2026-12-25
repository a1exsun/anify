"""Spring • paired hand-thrown bowls, wall spouts and a glazed tile field."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Spring')
tex=out/'T_SolaceS9Celadon.png'
body=material('MI_S9Celadon',rough=.46,texture=tex)
glaze=material('MI_S9CeladonGlaze',rough=.294,texture=tex)
g=material('MI_Brass',(.78,.57,.29),.32,1)
mirror=material('M_SolaceMirror',(.80,.84,.83),.10,1)
slip=sprite(0,0,992,480);stone=sprite(0,512,480,224);wood=sprite(512,512,480,224)
brine=sprite(0,768,160,224);salt=sprite(192,768,160,224);lotus=sprite(384,768,224,224)
bone,jade,deep,honey,moss,rust=[sprite(640+i%3*128,768+i//3*128,96,96) for i in range(6)]
facing=Q(Z,-pi/2)@Q(X,-pi/2)
def wall():
    xmin=10.22;y0=9.635;y1=14.53;z0=.091;z1=2.735
    rng=random.Random(2140)
    box('Almond grout',(xmin+.0007,(y0+y1)*.5,(z0+z1)*.5),(.001,y1-y0,z1-z0),body,moss)
    vs=[];fs=[];st=[]
    for j in range(9):
        for i in range(32):
            a=y0+(y1-y0)*i/32+.0015;b=y0+(y1-y0)*(i+1)/32-.0015
            c=z0+(z1-z0)*j/9+.0015;d=z0+(z1-z0)*(j+1)/9-.0015
            xdepth=.0036+rng.uniform(-.00032,.00032)
            k=len(vs)
            cell=rng.randrange(12)
            if i and cell==prior:cell=(cell+2)%12
            prior=cell
            for e,h in [(0,.001),(.0038,xdepth)]:
                for u,v in [(0,0),(1,0),(1,1),(0,1)]:
                    vs.append((xmin+h,a+e+(b-a-2*e)*u,c+e+(d-c-2*e)*v))
                    st.append(slip((cell%6+.013+e*4+(.974-8*e)*u)/6,(cell//6+.009+e*3+(.982-6*e)*v)/2))
            fs.append((k+4,k+5,k+6,k+7))
            for r in range(4):fs.append((k+r,k+(r+1)%4,k+4+(r+1)%4,k+4+r))
    mesh('Pressed slip',vs,fs,st,body,False)
wall()
panel('Plinth',(10.528,10.90,.058),.486,2.405,.104,body,.022,.003,deep)
panel('Dovetail',(10.529,10.90,.476),.521,2.515,.762,body,.011,.004,deep)
panel('Ledge',(10.534,10.90,.849),.583,2.536,.031,body,.021,.004,wood)
panel('Fillet',(10.532,10.9,.862),.59,2.54,.009,g,.025,.003)
panel('SpringTop',(10.532,10.90,.892),.616,2.554,.056,glaze,.045,.008,lambda u,v:stone(v,u))
for j in range(4):
    y=9.652+(j+.5)*.624
    for z,h in [(.286,.352),(.655,.357)]:
        panel('Drawer',(10.806,y,z),.617,h,.043,body,.014,.004,wood,facing,n=2)
        panel('Drawer reveal',(10.828,y,z),.567,h-.047,.008,body,.01,.002,deep,facing,n=2)
        panel('Heartwood',(10.831,y,z),.553,h-.06,.01,body,.007,.002,lambda u,v:wood(u,j*.154+.37*v),facing,n=2)
        tube('Bow',[(10.829+e,y+k,z+.052) for k,e in [(-.097,0),(-.097,.028),(-.086,.035),(.086,.035),(.097,.028),(.097,0)]],.009,g,8)
def disk(name,p,profile,m,uv=plain,n=48):
    return rings(name,[[V(p)+V((d,r*cos(tau*i/n),r*sin(tau*i/n))) for i in range(n)] for r,d in profile],m,uv)
for y in (10.261,11.523):
    o=V((10.3205,y,1.889))
    disk('Escutcheon',o,[(.568,-.097),(.578,-.058),(.578,-.036),(.568,-.019),(.551,-.016)],body,deep,72)
    disk('Mirror lip',o,[(.57,-.031),(.579,-.022),(.575,-.012),(.558,-.005),(.552,.005),(.545,.004),(.544,-.004)],g,n=72)
    vs=[o+V((0,.546*cos(tau*i/72),.546*sin(tau*i/72))) for i in range(72)]
    mesh('Mirror',vs,[tuple(range(72))],[(v.y,v.z) for v in vs],mirror,False)
    p=V((10.576,y,.92))
    profile=[(.117,0),(.119,.012),(.148,.019),(.178,.034),(.207,.07),(.225,.114),(.228,.137),(.225,.141),(.219,.14),(.214,.115),(.199,.078),(.168,.051),(.121,.03),(.034,.025)]
    bowl=roundtop('SpringBasin',p,profile,glaze,42,bone)
    lathe('Reeded foot',p,[(.115,.002),(.124,.005),(.123,.012)],g,40,cap=False)
    lathe('Lip',p,[(.226,.128),(.229,.131),(.229,.135),(.226,.135)],g,42,cap=False)
    lathe('Stopper',p,[(.033,.0249),(.031,.026),(.027,.031),(.019,.032)],g,28)
    o=V((10.223,y,1.233))
    disk('Shroud',o,[(.053,-.001),(.053,.009),(.046,.013),(.041,.028)],g,n=28)
    tube('Wall spout',[o+.013*X,o+.214*X]+[o+(.214+.061*sin(pi*i/16))*X-.061*(1-cos(pi*i/16))*Z for i in range(1,9)],.018,g,14)
    lathe('Aerator',o+X*.275,[(.022,-.081),(.022,-.058),(.018,-.054)],g,18)
    for side in (-1,1):
        t=o+Y*(side*.153)
        disk('Valve',t,[(.046,-.001),(.046,.009),(.032,.014),(.029,.019),(.029,.047),(.033,.053)],g,n=18)
        disk('Ivory',t,[(.023,.053),(.023,.057)],glaze,rust if side==1 else jade,n=18)
        tube('Tap', [t+X*.04,t+X*.04+Z*.068],.007,g,8)
# Hand rinse and salt. Labels sit on flat faces of rounded bottles.
for y,w,h,uv,stamp in [(10.921,.115,.183,jade,brine),(11.098,.107,.141,bone,salt)]:
    p=V((10.473,y,.92))
    panel('Hand wash',p+Z*h*.5,w,w*1.16,h,glaze,w*.195,.014,uv)
    artcard('Bath mark',p+X*(w*.5+.00035)+Z*(h*.48),w*.70,w*.94,body,stamp,Q(Z,-pi/2))
    lathe('Pump',p,[(.029,h),(.03,h+.006),(.022,h+.02),(.009,h+.021),(.009,h+.053)],g,16)
    tube('Nozzle',[p+Z*(h+.052),p+X*.057+Z*(h+.051),p+X*.066+Z*(h+.033)],.006,g,8)
p=V((10.644,10.724,.92))
roundtop('Dish',p,[(.058,0),(.062,.003),(.087,.019),(.091,.028),(.084,.032)],glaze,32,lotus,bone)
panel('Bar',p+Z*.047,.069,.099,.032,glaze,.014,.008,bone,Q(Z,.26))
p=V((10.507,9.812,.92))
lathe('Brush cup',p,[(.051,0),(.057,.013),(.062,.132),(.058,.138),(.052,.136),(.049,.022)],glaze,24,jade)
for i in (-1,1):
    tip=p+.041*Y*i+.21*Z
    tube('Bamboo',[p+.02*Z,p+.017*Y*i+.108*Z,tip],.006,body,8,wood)
    panel('Brush',tip+.014*Z,.017,.015,.042,body,.004,.002,honey,Q(X,-.22*i),n=2)
    for j in range(4):box('Tuft',tip+V((.011,i*.002*j,.003+.007*j)),(.014,.012,.005),body,bone)
save(out,'Spring')
if '--preview' in sys.argv:
    studio((10.55,10.9,1.4),1.4)
    photo(out/'twins.png',(14.08,11.194,1.745),(10.31,10.89,1.37),41,(842,713),14)
    photo(out/'spout.png',(11.412,10.158,1.51),(10.428,10.263,1.115),43,(690,581),11)

