"""Bower. Bentwood daybed, runner and woven panel, Strelitzia in a shallow footed pot."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from stuffing import *
group('Bower')
tex=out/'T_SolaceS9Flight.png'
cloth=material('MI_S9Flight',rough=.81,texture=tex)
leaf=material('MI_S9FlightLeaf',rough=.68,texture=tex,dual=True)
g=material('MI_Brass',(.78,.59,.29),.32,1)
tapestry=sprite(0,0,672,528);bird=sprite(704,0,288,288);flock=sprite(704,320,288,288)
hessian=sprite(0,560,672,288);blade=sprite(704,640,288,352)
wood,clay,fringe,dark,oak=[sprite(i*140,880,108,112) for i in range(5)]
p=V((9.545,10.435,0));q=Q(Z,pi*.5)
def P(x,y,z):return p+q@V((x,y,z))
# Sections of steam bent timber in frontal elevation.
for sign in (-1,1):
    for side in (-1,1):
        a=P(.875*sign,.418*side,0)
        if a.y>10.96 and a.x<9.18:a+=Z*.0175
        b=P(.819*sign,.39*side,.203)
        for name,f,r1,r2,ma,uv in [('Splayed leg',1,.034,.051,cloth,wood),('Shoe',.18,.036,.039,g,plain)]:
            rows=[[c+V((r*cos(tau*i/14),r*sin(tau*i/14),0)) for i in range(14)] for c,r in [(a,r1),(a.lerp(b,f),r2)]]
            rings(name,rows,ma,uv)
    tube('Rear brace',[P(.818*sign,-.405,.182),P(.817*sign,-.467,.457),P(.819*sign,-.486,.769)],.043,cloth,10,wood)
panel('Bower • platform',P(0,0,.201),1.945,1.014,.099,cloth,.173,.018,wood,q,n=5)
panel('Bower • stringer',P(0,.004,.216),1.949,1.017,.011,g,.174,.002,plain,q,n=5)
def soft(name,centre,w,d,r,layers,rot,bend):
    rows=[]
    for k,(inset,z) in enumerate(layers):
        row=[]
        for x,y in rounded(w*.5-inset,d*.5-inset,max(.02,r-inset),6):
            v=centre+rot@V((x,y,z))
            row.append(bend(v,x,y))
        rows.append(row)
    o=rings(name,rows,cloth,hessian,vcoord=unwrap(layers))
    me=o.data
    for f in me.polygons:
        if f.index<4*len(rows[0]) or f.index==len(me.polygons)-2:continue
        f.use_smooth=True
        for k in f.loop_indices:
            v=rot.inverted()@(me.vertices[me.loops[k].vertex_index].co-centre)
            me.uv_layers.active.data[k].uv=hessian(.5+.88*v.x/w,.5+.83*v.y/d)
    tube(name+' • roll',rows[4]+rows[4][:1],.005,cloth,6,dark,False)
    return o
s=soft('Bower • seat',P(0,.074,.357),1.986,.916,.18,[(.084,-.111),(.032,-.10),(.008,-.057),(.001,-.014),(0,.029),(.01,.068),(.031,.092),(.087,.109),(.195,.12),(.346,.124)],q,lambda v,x,y:v+Z*(.003*cos(7*x)-.007*exp(-((x+.56)/.22)**2)))
def bend(v,x,y):
    v+=q@Y*(.172*x*x+.034*exp(-((x+.806)/.23)**2))
    v+=Z*(.067*cos(2.82*x+1.74)-.025*x)
    return v
b=soft('Bower • crest',P(0,-.401,.614),2.012,.62,.213,[(.082,-.101),(.038,-.091),(.007,-.066),(0,-.03),(.001,.026),(.008,.065),(.042,.091),(.106,.111),(.199,.115)],q@Q(X,-1.474),bend)
seat=bvh([s]);back=bvh([b])
for i,(a,ang,swatch) in enumerate([(-.49,[15,-10,12],bird),(.573,[22,6,-8],flock)]):
    pts,fs,st,path=pillows('Slip',.462,.44,.121,ang,swatch,49+i)
    for v in pts:
        v.rotate(q);v+=P(a,-.118,.641)
        t=seat.ray_cast((v.x,v.y,1.20),-Z)[0]
        if t and v.z<t.z+.012:
            dx=v.z-t.z+.005
            v.z+=.5*(sqrt(dx*dx+.012**2)-dx)+.052*min(dx,0)
        k=back.ray_cast((8.68,v.y,v.z),X)[0]
        if k and v.x>k.x-.017:
            dx=k.x-v.x+.006
            v.x-=.5*(sqrt(dx*dx+.008**2)-dx)+.069*min(dx,0)
    mesh('Nest',pts,fs,st,cloth)
    piping('Herringbone',[pts[j] for j in path],cloth,.004,fringe)
# Roll on one end, keeper loops tuck down to the timber frame.
for j in [-1,1]:
    x=-.866
    tube('Bolster band support',[P(x,.135+j*.183,.192),P(x-.128,.135+j*.183,.396),P(x-.13,.135+j*.183,.511),P(x-.008,.135+j*.183,.562)],.024,cloth,8,wood)
path=[P(-.868,y,.589) for y in (-.119,-.11,-.067,.362,.396,.408)]
tube('Bolster',path,[.07,.105,.12,.12,.108,.066],cloth,28,clay)
for y in [-.067,.362]:tube('Welt',[P(-.868,y,.589),P(-.868,y+.012,.589)],.122,cloth,28,fringe)
# Woven wall hanging. UV0 left is +Y when viewed from the bedroom.
tube('Finial rail',[(3.78,y,2.214) for y in [10.566,10.59,10.618,12.466,12.494,12.518]],[.032,.045,.025,.025,.045,.032],cloth,14,wood)
for y in [10.644,12.441]:tube('Cleat',[(3.719,y,2.214),(3.783,y,2.214)],.025,g,12)
def hang(u,v):
    return V((3.786+.013*sin(8*tau*u+.8*v)+.003*cos(14*tau*u-v),12.432-1.78*u,1.012+1.19*v-.014*sin(pi*u)**2))
vs=[];fs=[];st=[]
for j in range(10):
    for i in range(49):
        vs.append(hang(i/48,j/9));st.append(tapestry(i/48,j/9))
        if i*j:
            k=j*49+i
            fs.append((k-50,k-1,k,k-49))
mesh('The Crossing',vs,fs,st,leaf)
for i in range(96):
    u=(i+.5)/96
    p0=hang(u,.003)
    p1=p0+V((.009*sin(17*u),.004*sin(i),-.063-.074*(1-cos(6*tau*u))*.5-.012*sin(i*1.71)))
    tube('Twist',[p0,p0.lerp(p1,.4)+.004*X,p1],[.009,.007,.005],cloth,5,fringe if i%4 else clay)
# Strelitzia. Broad sculpted leaves turning along their midribs.
base=V((9.429,14.036,0))
lathe('Pot',base,[(.142,0),(.145,.025),(.183,.043),(.205,.094),(.219,.398),(.23,.446),(.229,.465),(.208,.465),(.197,.398)],cloth,32,clay)
lathe('Soil',base,[(.201,.389),(.201,.413)],cloth,30,wood)
lathe('Glazed band',base,[(.217,.357),(.222,.389)],cloth,32,dark,cap=False)
for i in range(13):
    a=i*2.4
    D=V((cos(a),sin(a),0));N=Z.cross(D)
    h=.084*i+.61;lenx=.39-.009*i
    if D.y>.3 or D.x>.83:lenx*=.63
    petiole=.08+.17*(1-i/13)
    if D.y>.2:petiole*=.65
    start=base+D*petiole+h*Z
    tube('Petiole',[base+.06*D+.398*Z,base+.54*petiole*D+(.415+.48*(h-.415))*Z,start],[.015,.011,.008],leaf,7,dark)
    vs=[];fs=[];st=[];spine=[]
    for j in range(11):
        t=j/10;r=.009+(.112+.025*sin(i*5))*sin(pi*t)**.72
        c=start+D*lenx*t+Z*(.24*sin(pi*.77*t)+(.038*i-.324)*t*t)
        spin=Q((D+.28*Z).normalized(),.43*sin(i*5+.85*t))
        spine.append(c)
        for k in range(5):
            u=(k-2)*.5
            vs.append(c+spin@(N*(r*u)+Z*(.3*abs(u)*r+.007*cos(j*1.86+i)*u*u)))
            st.append(blade(k/4,1-t))
            if j*k:
                n=j*5+k;fs.append((n-6,n-1,n,n-5))
    mesh('Leaf',vs,fs,st,leaf)
    tube('Midrib',spine[:9],[.007*(1-j/12) for j in range(9)],leaf,4,blade)
save(out,'Bower')
if '--preview' in sys.argv:
    studio((9.33,10.46,.68),1.1)
    light((7.46,12,2.3),(9.5,14,1),170,1.57)
    photo(out/'sofa.png',(6.63,11.63,1.39),(9.53,10.39,.54),43,(860,520),12)
    photo(out/'leaf.png',(7.23,13.77,1.53),(9.46,14.03,1.005),31,(580,690),10)
    photo(out/'hang.png',(6.8,11.68,1.54),(3.77,11.5,1.59),46,(720,550),9)

