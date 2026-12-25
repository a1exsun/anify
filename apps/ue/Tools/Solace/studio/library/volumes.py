"""Field guide series. Thirty-two original designs and blind-stamped brass cartouches."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def stamp(x,y,w,h,scale=2):
    a=np.asarray(im.resize((w,h),Image.Resampling.LANCZOS)).astype(float)
    save(x,y,a+rnd.normal(size=(h,w,1))*scale)
titles=['Icefields','TIDES','Moorings','Harbours','Beacons','Soundings','West Pier','Seagrass','NOCTURNE','THISTLE','Petrels','Moss','Coral','Banksia','Olive','Laurel','Moonrise','Nimbus','CIRRUS','Rain','Cloud Atlas','Westerlies','Polaris','Solstice','CINEMA','Jazz','Concertos','Adagio','Still Life','Pastels','Ceramics','Gouache']
covers=['#163e4b','#27626a','#c68538','#bd592d','#efe1be','#577973','#812f26','#392633']
for k,title in enumerate(titles):
    idx=(k%8+3*(k//8))%8
    col=covers[idx];typecol=navy if idx in [2,4] else ivory
    pen(224,40,col)
    edge=typecol if idx in (2,4) else '#d4a459'
    for h in [0,3,34,39]:draw([(0,h),(224,h)],'#2a2422' if h==39 else col,1)
    if k%4==0:
        box(34,4,140,32,typecol);typecol=col
    if k%4==1:
        box(4,4,24,32,edge)
    for x in [31,178,209]:box(x,1,1.3,37,edge)
    if k%2==0:box(213,1,2,37,edge)
    gold(104,20,title,16 if len(title)>8 else 19,typecol)
    gold(193,20,str(k+1).zfill(2),13,edge)
    ellipse(16,20,8,8,col if k%4==1 else edge)
    if k%2:ellipse(19,17,6,6,edge if k%4==1 else col)
    stamp(k%4*256,k//4*72,224,40)
field(416,416)
g=u+.013*noise(5,5)+.004*noise(9,13)
save(0,576,pigment([66,25,17],[150,83,47],.6+.109*np.cos(g*137)+.085*np.sin(g*272)+.09*noise(166,3)+.03*noise(326,136)))
field(224,224)
t=.61+.034*noise(111,12)+.029*noise(123,121)+.033*np.cos(325*v)
save(448,576,pigment([19,37,39],[87,129,115],t))
field(288,224)
s=.5+.05*noise(49,96)+.04*noise(120,122)
g=np.mod(13*v+1.6*(u-.5)**2,1.)
s-=.43*(g<.12)
s-=.46*(np.mod(7*u,1.)<.03)
save(704,576,pigment([100,64,36],[235,216,161],s))
field(224,160)
save(448,832,pigment([143,111,75],[246,225,188],.72+.069*noise(4,85)+.044*noise(191,56)))
for i,c in enumerate([(144,55,27),(22,39,48),(60,33,24),(181,123,43),(180,188,157),(115,144,124)]):
    field(72,64)
    save(704+i%3*106,832+i//3*96,np.array(c)+(2*noise(43,52)+3*noise(12,11))[...,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Volumes.png')
