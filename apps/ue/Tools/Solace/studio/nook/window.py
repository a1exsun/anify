"""Tied curtains framed by the original sill. Fitted seat with two stuffed, sewn pillows."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from stuffing import *
group('Nook')
g=material('MI_Brass',(.78,.57,.29),.32,1)
tex=out/'T_SolaceS9Kite.png'
m=material('MI_S9Kite',rough=.78,texture=tex)
f=material('MI_S9KiteDrape',rough=.8,texture=tex,dual=True)
w=material('MI_S9Cedar',rough=.49,texture=out.parent/'threshold'/'T_SolaceS9Cedar.png')
specs.pop(w.name)
veneer=sprite(0,0,480,992)
wood=sprite(512,0,224,992)
jade=sprite(768,0,224,480)
silk=sprite(0,0,352,992)
brocade=sprite(384,320,608,224)
patches=[sprite(384+i*320,0,288,288) for i in range(2)]
box('Foot',(14.563,4.925,.066),(.498,2.027,.132),w,wood,bevel=.004)
box('Body',(14.601,4.925,.319),(.621,2.089,.375),w,wood,bevel=.004)
box('Rim',(14.584,4.925,.505),(.648,2.096,.014),g,bevel=.003)
panel('BenchTop',(14.584,4.925,.534),.668,2.118,.052,w,.029,.007,wood)
for j in range(4):
    y0=4.925+.519*(j-1.5)
    box('Drawer',(14.277,y0,.319),(.039,.507,.365),w,jade,bevel=.005)
    rail('Moulding',(14.26,y0,.319),.464,.327,[(0,0),(0,.008),(.013,.014),(.019,.005),(.019,0)],w,wood,horizontal)
    box('Inset',(14.257,y0,.319),(.008,.424,.288),w,veneer,bevel=.002)
    tube('Pull',[(14.261,y0-.086,.382),(14.229,y0-.086,.382),(14.227,y0-.076,.373),(14.227,y0+.076,.373),(14.229,y0+.086,.382),(14.261,y0+.086,.382)],.009,g,8)
# Crown the central plateau and drop beneath the endpoints of the bolster seams
def height(x,y):
    edge=max(0,abs(y)-.891)**2*1.82+max(0,abs(x)-.239)**2*2.4
    return .674-.0033*cos(y*6.28)-edge-.008*exp(-((x-.01)/.155)**2)*exp(-((abs(y)-.654)/.199)**2)
def seat():
    o=V((14.583,4.925,0))
    rows=[]
    for margin,z in [(.03,.56),(.012,.567),(.002,.59),(0,.609),(.003,.634),(.012,.646),(.03,0),(.053,0),(.087,0),(.138,0),(.20,0),(.263,0)]:
        row=[]
        a=.314-margin;b=.997-margin;r=max(.017,.103-margin)
        for j in range(4):
            s,t=[(1,1),(-1,1),(-1,-1),(1,-1)][j]
            for k in range(5):
                x=s*(a-r)+r*cos((j+k/4)*pi*.5)
                y=t*(b-r)+r*sin((j+k/4)*pi*.5)
                row.append(o+V((x,y,z or height(x,y))))
            count=7 if j%2==0 else 26
            for k in range(1,count):
                u=1-2*k/count
                x,y=(s*(a-r)*u,t*b) if j%2==0 else (s*a,t*(b-r)*u)
                row.append(o+V((x,y,z or height(x,y))))
        rows.append(row)
    count=len(rows[0])
    vs=[p for row in rows for p in row]+[o+Z*.56,o+Z*height(0,0)]
    fs=[];uv=[]
    for i in range(len(rows)-1):
        for j in range(count):
            a=i*count+j;b=i*count+(j+1)%count
            fs.append((a,b,b+count,a+count))
            uv.append([brocade(u/count,v/(len(rows)-1)) for u,v in [(j,i),(j+1,i),(j+1,i+1),(j,i+1)]])
    for k in range(count):
        a=k;b=(k+1)%count;c=(len(rows)-1)*count
        for ids in [(b,a,len(vs)-2),(a+c,b+c,len(vs)-1)]:
            fs.append(ids)
            uv.append([brocade(.5+(vs[j].y-o.y)/2,.5+(vs[j].x-o.x)/.643) for j in ids])
    so=mesh('Seat',vs,fs,uv,m,True,True)
    me=so.data
    for fc in me.polygons:
        if fc.normal.z<.30:continue
        for j in fc.loop_indices:
            p=me.vertices[me.loops[j].vertex_index].co-o
            me.uv_layers.active.data[j].uv=brocade(.5+p.y/2,.5+p.x/.643)
    tube('Piping',rows[3]+[rows[3][0]],.0042,m,5,silk,False)
    return so
so=seat()
support=bvh([so])
for i,s in enumerate((-1,1)):
    ys=4.925+s*.667
    pts,faces,st,edge=pillows('Gusset',.49,.449,.119,[17,s*5,s*9],patches[i],2355+i)
    for v in pts:
        v.rotate(horizontal);v+=V((14.587,ys,.85))
        a=support.ray_cast((v.x,v.y,.85),(0,0,-1))[0]
        if a and v.z<a.z+.035:
            v.z=max(a.z-.002,v.z+.004*exp(-((v.z-a.z)/.018)**2))
    mesh('Swallow' if i==0 else 'Light',pts,faces,st,m)
    piping('Seam',[pts[j] for j in edge],m,.004,brocade)
# Height dependent pinch and gravity curve. Upper hems inset under the curtain rod.
def position(s,u,v):
    tight=exp(-((v-.363)/.163)**2)
    spread=.422+.112*v+.132*(1-v)**6-.312*tight
    phase=(u+.01*sin(6*u+5*v+s))*tau*5
    depth=.037+.005*sin(3*v)-.026*tight
    return V((14.772+depth*cos(phase)+.005*sin(u*17+3*v),4.925+s*(1.106-.046*tight-u*spread),.702+2.127*v+.011*sin(phase)*(1-v)**9-.023*sin(pi*u)*sin(v*2*pi)))
def curtain(s):
    vs=[];faces=[];st=[]
    N=42;H=20
    for i in range(H+1):
        v=i/H
        for j in range(N+1):
            u=j/N
            vs.append(position(s,u,v));st.append(silk(u,v))
            if i and j:
                a=i*(N+1)+j
                ids=[a-N-2,a-N-1,a,a-1]
                faces.append(ids if s>0 else ids[::-1])
    mesh('Drape',vs,faces,st,f)
    for j in range(6):
        p=position(s,j/5,1)
        tube('Fixing',[V((14.776+.038*cos(tau*i/20),p.y,2.835+.038*sin(tau*i/20))) for i in range(21)],.005,g,6,cap=False)
    z=1.461;y=4.925+s*.947
    for d in [-.019,0,.019]:
        tube('Cord',[(14.773+.029*cos(tau*i/29),y+.124*sin(tau*i/29),z+d+.014*cos(tau*i/29)) for i in range(30)],.011,m,7,brocade,False)
    p=V((14.745,y-s*.042,z))
    tube('Knot',[p,p-X*.024-Z*.027,p-X*.039-Z*.102],.009,m,6,brocade)
    lathe('Tassel',p-X*.039-Z*.241,[(.029,0),(.032,.011),(.02,.084),(.008,.118),(.017,.134),(.013,.147)],m,16,brocade,relief=lambda i,t:.002*sin(7*t))
    lathe('Ferrule',p-X*.039-Z*.142,[(.016,0),(.017,.006),(.013,.024)],g,16)
tube('Pole',[(14.776,y,2.852) for y in (3.781,6.059)],.017,g,12)
for s in [-1,1]:
    curtain(s)
    y=4.925+s*1.118
    tube('Bracket',[(14.775,y,z) for z in (2.852,2.875,2.9001)],[.021,.015,.031],g,12)
save(out,'Nook')
if '--preview' in sys.argv:
    studio((14.5,4.925,1.55))
    photo(out/'swags.png',(11.53,4.69,1.55),(14.61,4.925,1.46),34,(730,830),6)

