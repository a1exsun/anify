"""Pearl. Walnut vanity with a scallop tessera and a gathered stool."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Pearl')
tex=out/'T_SolaceS9Nacre.png'
m=material('MI_S9Nacre',rough=.54,texture=tex)
glaze=material('MI_S9NacreGlaze',rough=.26,texture=tex)
g=material('MI_Brass',(.78,.59,.29),.32,1)
mirror=material('M_SolacePearl',(.84,.89,.87),.09,1)
emit=material('MI_LampGlow',(1,.85,.63),glow=(1,.78,.54,.78))
shell=sprite(0,256,480,480)
linen=sprite(512,256,480,224)
stone=sprite(0,0,992,224)
label=sprite(512,512,224,224)
note=sprite(768,512,224,224)
green,deep,white,wood,peach,ginger,satin,rose=[sprite(k%4*256,768+k//4*128,224,96) for k in range(8)]
cx,cy=4.015,8.48
panel('Plinth',(cx,cy,.057),.448,2.118,.114,m,.03,.003,wood)
panel('Inlay',(cx,cy,.083),.45,2.12,.01,g,.03,.001)
panel('Case',(cx,cy,.423),.526,2.21,.646,m,.024,.007,deep)
panel('Reveal',(cx,cy,.745),.556,2.236,.014,g,.032,.002)
panel('DresserTop',(cx+.001,cy,.776),.588,2.26,.048,glaze,.047,.007,lambda u,v:stone(1-v,u))
# Local X -> -Y, local Y -> -Z, normal +X. Rotate the patch so the shell hinge is at the bottom.
turn=Q(Z,-pi/2)@Q(X,-pi/2)
for j in range(4):
    y=cy+(j-1.5)*.545
    panel('Cabinet leaf',(4.284,y,.423),.537,.602,.036,m,.016,.004,green,turn,n=2)
    panel('Inlaid shell',(4.303,y,.423),.493,.557,.008,m,.011,.003,lambda u,v:shell(u,1-v),turn,deep,n=2)
    tube('Pull knob',( (4.305,y,.205),(4.322,y,.205),(4.328,y,.205),(4.333,y,.205)),[.01,.009,.019,.017],g,14)
origin=V((3.8305,8.49,1.649))
def circle(name,profile,ma,uv=plain,n=80):
    ob=lathe(name,(0,0,0),profile,ma,n,uv)
    for v in ob.data.vertices:
        p=v.co.copy();v.co=origin+V((p.z,p.x,p.y))
    ob.data.update()
    return ob
circle('Bevelled mount',[(.65,-.1106),(.674,-.077),(.674,-.037),(.663,-.022),(.662,-.015),(.648,-.007),(.627,-.005)],m,wood)
circle('Bullion',[(.661,-.021),(.665,-.018),(.665,-.011),(.652,-.008),(.650,-.005),(.641,-.004),(.635,.007),(.625,.005),(.624,-.001)],g)
vs=[origin+V((0,.625*cos(i*tau/80),.625*sin(i*tau/80))) for i in range(80)]
mesh('Pearl mirror',vs,[tuple(range(80))],[(p.y,p.z) for p in vs],mirror,False)
def lamp(x,y):
    p=(x,y,.8)
    lathe('Jade foot',p,[(.082,0),(.089,.003),(.089,.016),(.081,.019)],g,24)
    lathe('Melon',p,[(.066,.019),(.082,.042),(.092,.076),(.09,.118),(.076,.149),(.048,.183),(.035,.204),(.034,.234)],glaze,40,green,lambda i,a:.006*sin(i*pi/7)*cos(a*10))
    lathe('Collar',p,[(.04,.23),(.04,.245),(.014,.247),(.014,.359)],g,18)
    shade=[(.182,.3),(.18,.312),(.124,.492),(.123,.502)]
    lathe('Pleats',p,shade,emit,64,plain,lambda i,a:.007*cos(32*a),cap=False)
    for r,z in (shade[0],shade[-1]):lathe('Braid',p,[(r+.008,z-.005),(r+.008,z+.006),(r-.008,z+.006),(r-.008,z-.005),(r+.008,z-.005)],g,40,cap=False)
    for j in range(3):
        a=tau*j/3
        tube('Spider',[(x,y,1.146),(x+.179*cos(a),y+.179*sin(a),1.101)],.003,g)
    tube('Chain',[(x,y,1.14),(x+.01,y+.068,1.126),(x+.013,y+.068,1.047)],.0025,g)
    lathe('Tassel',(x+.013,y+.068,1.048),[(.008,-.024),(.009,-.014),(.005,0)],m,12,peach)
lamp(4.022,7.628)
# Fitted cosmetic tray and lid
panel('Tray',(4.042,9.109,.811),.346,.651,.022,m,.072,.004,wood)
panel('Tray edge',(4.042,9.109,.822),.342,.647,.009,g,.071,.001)
panel('Tray lining',(4.042,9.109,.827),.322,.626,.006,m,.068,.002,satin)
for i,(x,y,w,h,c) in enumerate([(3.979,9.288,.138,.181,ginger),(3.981,9.086,.104,.135,peach),(4.136,8.91,.071,.103,green)]):
    panel('Scent',(x,y,.83+h*.5),w*.76,w,h,glaze,w*.209,.012,c)
    artcard('Écume',(x+w*.38+.0003,y,.83+h*.45),w*.54,w*.54,m,label,Q(Z,-pi/2))
    lathe('Atomiser',(x,y,.83+h),[(.027,-.001),(.027,.009),(.022,.012),(.022,.023),(.026,.023),(.026,.051)],g,16)
    if i==0:panel('Stopper',(x,y,.83+h+.055),.06,.082,.054,glaze,.012,.006,deep)
for x,y,r,h,c in [(4.134,9.232,.066,.083,white),(4.109,9.053,.058,.052,rose),(3.965,8.909,.058,.088,green)]:
    p=(x,y,.83)
    lathe('Pomade',p,[(r*.89,0),(r,.008),(r,h-.008),(r*.95,h)],glaze,22,c)
    lathe('Chased lid',p,[(r,h-.005),(r+.002,h),(r+.002,h+.013),(r-.004,h+.018)],g,22)
    roundtop('Enamel',p,[(r-.01,h+.018),(r-.014,h+.021)],m,22,shell)
# Folded note and hand-cut boxwood teeth
panel('Correspondence',(4.059,8.455,.8025),.18,.186,.005,m,.004,.0005,note,Q(Z,-1.39),white,1)
panel('Comb',(4.161,8.134,.804),.028,.21,.008,glaze,.011,.002,wood,Q(Z,.16))
for i in range(21):
    p=V((4.161,8.134,.804))+Q(Z,.16)@V((-.03,(i-10)*.009,0))
    box('Tooth',p,(.05,.004,.006),glaze,wood,Q(Z,.16))
p=(4.68,8.477,0)
lathe('Stool foot',p,[(.207,0),(.213,.008),(.212,.063),(.197,.081)],m,36,wood)
lathe('Hem',p,[(.223,.052),(.238,.061),(.238,.079),(.229,.083)],g,36)
lathe('Gather',p,[(.232,.072),(.244,.096),(.246,.172),(.248,.278),(.245,.344),(.236,.367)],m,72,linen,lambda i,a:.007*cos(18*a))
lathe('Piping',p,[(.237,.358),(.25,.369),(.25,.378),(.235,.389)],m,40,rose)
roundtop('Seat',p,[(.236,.373),(.261,.394),(.267,.423),(.262,.455),(.239,.476),(.167,.481),(.134,.487),(.046,.49),(.018,.48),(.012,.474)],m,40,peach,peach)
lathe('Button',p,[(.011,.474),(.015,.478),(.014,.485),(.01,.488)],m,18,rose)
save(out,'Pearl')
if '--preview' in sys.argv:
    studio((4,8.5,1))
    photo(out/'overall.png',(7.76,8.82,1.85),(4,8.48,1.12),49,(794,794),10)
    photo(out/'tray.png',(4.72,9.34,1.28),(4.045,9.114,.914),39,(830,610),9)

