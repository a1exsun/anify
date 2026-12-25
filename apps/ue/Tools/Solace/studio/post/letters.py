"""Mail console with sloping letter rack, postmark, keys and winter berries."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Post')
g=material('MI_Brass',(.78,.57,.29),.32,1)
tex=out/'T_SolaceS9Mail.png'
m=material('MI_S9Mail',rough=.56,texture=tex)
rug=material('MI_S9MailRunner',rough=.85,texture=tex)
w=material('MI_S9Cedar',rough=.49,texture=out.parent/'threshold'/'T_SolaceS9Cedar.png')
specs.pop(w.name)
veneer=sprite(0,0,480,992)
wood=sprite(512,0,224,992)
jade=sprite(768,0,224,480)
card=sprite(0,0,608,608);weave=sprite(640,0,352,608)
envelope=sprite(0,640,352,224);label=sprite(0,896,352,96)
ivory,blue,red,cherry,honey,leaf=[sprite(384+(i%2)*320,640+128*(i//2),288,96) for i in range(6)]
q=Q(Z,pi)
def printed(name,center,size,turn,image,binding=ivory):
    o=box(name,center,size,m,binding,turn,.001)
    d=o.data
    for f in d.polygons:
        if f.normal.dot(turn@Y)<.999:continue
        for i in f.loop_indices:
            a=turn.inverted()@(d.vertices[d.loops[i].vertex_index].co-center)
            d.uv_layers.active.data[i].uv=image(.5+a.x/(size[0]-.002),.5+a.z/(size[2]-.002))
    return o
def joinery():
    box('Rebate',(10.645,3.339,.062),(2.112,.389,.124),w,wood,bevel=.007)
    box('Cabinet',(10.645,3.353,.464),(2.172,.444,.689),w,wood,bevel=.005)
    box('Gold line',(10.645,3.34,.806),(2.205,.484,.018),g,bevel=.004)
    panel('PostTop',(10.645,3.34,.835),2.223,.497,.05,m,.031,.006,ivory,n=4)
    for i in range(4):
        x=10.645+.545*(i-1.5)
        box('Painted door',(x,3.113,.462),(.538,.042,.661),w,jade,bevel=.004)
        rail('Moulding',(x,3.095,.462),.483,.61,[(0,0),(0,.012),(.014,.012),(.022,.005),(.022,0)],w,wood,q)
        box('Matched panel',(x,3.091,.462),(.438,.005,.564),w,veneer,bevel=.001)
        x+=.151 if i%2==0 else -.151
        tube('Grip',[(x,y,z) for y,z in [(3.096,.638),(3.063,.638),(3.057,.644),(3.057,.73),(3.063,.736),(3.096,.736)]],.008,g,7)
    o=V((10.635,3.5692,1.795))
    box('Frame back',o,(1.45,.062,1.32),w,wood,bevel=.003)
    rail('Ebonised frame',o,1.469,1.34,[(0,-.021),(0,.05),(.006,.056),(.032,.056),(.043,.043),(.046,.029),(.046,-.021)],w,wood,q)
    rail('Mat window',o,1.395,1.26,[(0,.041),(.016,.041),(.016,.029),(0,.029)],g,plain,q)
    box('Rag paper',o-Y*.033,(1.363,.008,1.226),m,ivory)
    printed('First light',o-Y*.03775,(1.247,.0026,1.153),q,card)
    panel('HallRunner',(13.702,-.137,.00875),1.74,2.61,.0175,rug,.026,.004,weave,n=3)
    for s in [-1,1]:
        pts=[V((12.86+1.684*i/22,-.137+1.299*s,.0143)) for i in range(23)]
        tube('Binding',pts,.0036,rug,5,honey)
def bureau():
    p=V((10.57,3.344,.86))
    def P(x,y,z):return p+V((x,y,z))
    panel('LetterBase',P(0,0,.019),.532,.303,.038,w,.024,.005,wood)
    for i in range(3):
        y=[-.115,.011,.128][i]
        h=[.102,.172,.242][i]
        box('Divider',P(0,y,h/2+.037),(.491,.017,h),w,jade,bevel=.004)
        box('Edge',P(0,y,h+.037),(.493,.02,.005),g,bevel=.001)
    printed('Letters',P(0,-.1245,.087),(.253,.0025,.069),q,label,blue)
    for s in (-1,1):
        box('Return',P(s*.246,.009,.084),(.024,.261,.102),w,wood,bevel=.004)
        box('Back step',P(s*.246,.071,.169),(.024,.134,.08),w,wood,bevel=.003)
        for t in (-1,1):
            tube('Rivet',[P(.19*s,-.122,.086+t*.024),P(.19*s,-.129,.086+t*.024)],.006,g,8)
    for i in range(3):
        x,delta,t,wid,hi=[(-.051,0,.225,.344,.24),(.04,.008,.225,.344,.211),(-.019,0,.268,.361,.19)][i]
        r=q@Q(X,t)
        z=.038+.5*hi*cos(t)+.003*sin(t)
        if i<2:
            y=.1195-.004*cos(t)-(.5*hi-.001)*sin(t)-delta/cos(t)
            if i:y-=(.24-hi)*sin(t)
        else:y=.0025-.004/cos(t)-(.209-z)*math.tan(t)
        printed('Envelope',P(x,y,z),(wid,.008,hi),r,envelope)
    p=V((11.249,3.333,.86))
    rows=[(.208,.124,.00),(.234,.142,.011),(.241,.149,.031),(.241,.149,.039),(.233,.141,.0395),(.226,.134,.032),(.203,.113,.013)]
    rings('Key dish',[[P(x,y,z) for x,y in rounded(w1,d,.068,7)] for w1,d,z in rows],m,cherry)
    for z in [.026,.033]:
        pp=[P(x,y,z) for x,y in rounded(.237+(z-.026)*.6,.146+(z-.026)*.6,.067,7)]
        tube('Binding',pp+[pp[0]],.0021,g,5,cap=False)
    p+=Z*.016
    tube('Key ring',[P(.029*cos(i*pi/15),.029*sin(i*pi/15),0) for i in range(31)],.003,g,6,cap=False)
    for i,t in enumerate([-.8,.07,.82]):
        a=Q(Z,t)
        k=p+a@V((.038,0,0))
        lathe('Bow',k-Z*.003,[(.017,0),(.019,.002),(.017,.006)],g,16)
        box('Key',k+a@(X*.042),(.067,.012,.006),g,plain,a,.001)
        for j in range(3):
            box('Bit',k+a@V((.051+j*.009,-.008,0)),(.005,.012,.006),g,plain,a,.001)
    panel('Fob',P(-.08,-.005,.002),.115,.059,.01,m,.017,.003,red,Q(Z,.122),n=3)
    lathe('Rivet',P(-.038,0,.006),[(.008,0),(.007,.004)],g,14)
def lemons():
    p=V((9.909,3.338,.86))
    roundtop('Glaze foot',p,[(.068,0),(.083,.004),(.084,.016),(.074,.019)],g,28)
    prof=[(.076,.017),(.099,.044),(.115,.102),(.118,.168),(.107,.232),(.066,.261),(.058,.272),(.057,.302),(.061,.309),(.061,.314),(.051,.314),(.050,.275),(.06,.15)]
    roundtop('Flagon',p,prof,m,36,blue,shape=lambda t,r,i:r+.002*cos(t*12))
    for z,r in [(.291,.0565),(.30,.0567),(.313,.06)]:
        tube('Gilt lip',[p+V((r*cos(i*tau/36),r*sin(i*tau/36),z)) for i in range(37)],.002,g,5,cap=False)
    rng=random.Random(871)
    for j in range(6):
        a=j*2.4
        d=V((cos(a),sin(a)*.8,0))
        u=V((-sin(a),cos(a),0))
        def point(t):
            return p+d*((.18+.044*cos(a*3))*t**1.15)+Z*(.199+(.516+.135*sin(2*a+.24))*t)
        tube('Branch',[point(i/8) for i in range(9)],[.005-.0028*i/8 for i in range(9)],m,6,cherry)
        for i in range(5):
            t=.36+.127*i
            b=point(t)
            s=(-1)**i
            direction=(u*s*.73+d*.31+Z*rng.uniform(.12,1.12)).normalized()
            h=direction.cross(V((0,-1,.45))).normalized()
            r=rng.uniform(.042,.068)
            rows=[]
            for w in (0,.20,.54,.87,1):
                rows.append([b+direction*w*r*2+h*(.046+.42*sin(w*pi))*r*cos(k*tau/6)+direction.cross(h)*r*(.044*sin(k*tau/6)+w*w*.26) for k in range(6)])
            rings('Myrtle',rows,m,leaf)
        for i in range(4):
            c=point(1)+V((.011*cos(i*2.4),.011*sin(i*2.4),.011*i-.003))
            lathe('Berry',c-Z*.012,[(.005,0),(.012,.005),(.013,.014),(.01,.019),(.004,.023)],m,7,red)
joinery()
bureau()
lemons()
save(out,'Post')
if '--preview' in sys.argv:
    studio((10.645,3.38,1.25))
    photo(out/'console.png',(10.26,.45,1.53),(10.645,3.32,1.25),38,(790,880),6)
    photo(out/'rack.png',(10.74,2.63,1.35),(10.764,3.336,.985),27,(840,565),9)

