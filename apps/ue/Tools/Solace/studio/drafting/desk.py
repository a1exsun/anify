"""Drafting • a writing bureau for the harbour surveyor."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Drafting')
img=out/'T_SolaceS9Station.png'
oak=material('MI_S9Station',rough=.69,texture=img)
metal=material('MI_S9StationShell',rough=.42,metal=.28,texture=img)
gold=material('MI_Brass',(.79,.54,.26),.34,1)
screen=material('M_SolaceDisplay',(.10,.17,.19),.24)
lamp=material('MI_LampGlow',(1,.87,.62),glow=[1,.9,.72,1.6])
wood=sprite(0,0,672,288);mat=sprite(0,320,672,248);wool=sprite(704,0,288,568)
notes=sprite(0,600,608,392);vent=sprite(640,600,352,156)
iron,paper,amber,jade,ochre,black=[sprite(640+i%3*128,788+i//3*118,96,86) for i in range(6)]
def grain(u,v):return wood(v,.46+.38*u)
def stock(n,c,d,uv,e=.001):
    return box(n,c,d,oak,uv,bevel=e)
def table():
    for x in [-1.368,.568]:
        for y in [10.784,11.409]:
            lathe('Bureau • foot',(x,y,.0175),[(.043,0),(.036,.029),(.047,.597),(.062,.631),(.062,.694)],oak,10,grain)
            lathe('Brass socket',(x,y,.0175),[(.0435,0),(.044,.043),(.041,.052)],gold,10)
        stock('Bureau • elbow',(x,11.096,.677),(.136,.779,.076),wood,.007)
    stock('Bearing',(-.40,11.006,.684),(2.11,.381,.065),wood,.003)
    panel('Desk',(-.40,11.095,.7415),2.44,.91,.057,oak,.069,.008,wood,n=4)
    for i in range(3):
        x=-.4+(i-1)*.558
        stock('Pen drawer',(x,11.297,.6545),(.55,.324,.118),wood,.006)
        tube('Finger pull',[(x-.061,11.459,.652),(x-.055,11.475,.652),(x+.055,11.475,.652),(x+.061,11.459,.652)],.005,gold,6)
    panel('Blotter',(-.435,11.349,.773),.976,.356,.006,oak,.022,.001,lambda u,v:mat(u,1-v),n=3,side=jade)
def monitor():
    panel('Foot • display',(-.40,10.924,.781),.371,.223,.022,metal,.036,.004,iron,n=3)
    panel('Strut • display',(-.4,10.883,.969),.081,.05,.364,metal,.015,.005,iron,n=2)
    tube('Pivot',[(-.475,10.904,1.149),(-.325,10.904,1.149)],.029,gold,14)
    box('Backpack',(-.40,10.929,1.173),(.452,.041,.216),metal,iron,bevel=.008)
    artcard('Vents',(-.40,10.908,1.173),.416,.169,oak,vent,Q(Z,pi))
    box('Backplate',(-.40,10.963,1.239),(1.044,.031,.576),metal,jade,bevel=.007)
    box('Bezel',(-.40,10.994,1.239),(1.054,.036,.585),metal,iron,bevel=.005)
    rail('Display • edge',(-.40,11.0118,1.239),1.038,.557,[(0,0),(0,.0025),(.006,.0025),(.007,0)],metal,iron)
    card=artcard('Display',(-.40,11.013,1.239),1.027,.546,screen,lambda u,v:(-.9135+u*1.027,.966+v*.546))
    for v in card.data.vertices:
        assert abs(v.co.y-11.013)<1e-5
    box('Standby',(.065,11.012, .957),(.019,.003,.004),lamp)
    # Retain a continuous wire from rear panel to the cable gland
    tube('Braid',[(-.265,10.918,1.091),(-.271,10.89,1.074),(-.287,10.869,1.013),(-.317,10.845,.861),(-.334,10.791,.82),(-.357,10.762,.796),(-.357,10.753,.773)],.004,oak,8,iron)
    lathe('Gland',(-.357,10.753,.77),[(.031,0),(.031,.004),(.024,.007),(.021,.007),(.019,.001)],metal,16,iron)
def input():
    panel('Type • shell',(-.422,11.353,.785),.448,.163,.018,metal,.016,.003,iron,n=2)
    for row,n in enumerate([15,14,14,13,12,8]):
        widths=[1.]*n
        if row==5:widths[3]=5
        widths[0]+=max(0,(15-sum(widths))*.6)
        widths[-1]+=15-sum(widths)
        x=-.632
        for i,w in enumerate(widths):
            tone=amber if (row,i) in [(0,0),(3,12)] else jade if i in (0,n-1) or row==5 else paper
            stock('Keycap',(x+w*.014,11.290+row*.025,.799),(.028*w-.002,.022,.010),tone,0)
            x+=.028*w
    c=V((-.097,11.353,.776))
    rows=[]
    for z,x,y in [(0,.03,.053),(.006,.035,.061),(.016,.035,.062),(.027,.031,.054),(.035,.022,.039),(.037,.011,.023)]:
        rows.append([c+V((x*cos(tau*i/16),y*sin(tau*i/16)+z*.4,z)) for i in range(16)])
    rings('Mouse',rows,oak,paper)
    tube('Scroll',[c+V((0,-.024,.032)),c+V((0,-.007,.036))],.005,oak,8,iron)
def diary():
    q=Q(Z,.116)
    c=V((.361,11.24,.77))
    P=lambda x,y,z:c+q@V((x,y,z))
    panel('Journal',P(0,0,.003),.404,.268,.006,oak,.012,.001,amber,q,n=2)
    for side in [-1,1]:
        p=P(.097*side,0,.009)
        panel('Leaves',p,.193,.248,.01,oak,.005,.001,paper,q,n=2)
        v=[];f=[];st=[]
        for i in range(10):
            t=i/9;u=.5+side*.5*t
            for j in [0,1]:
                v.append(P(.193*t*side,(j-.5)*.248,.01356+.01*sin(pi*t)**.63+.006*exp(-12*t)))
                st.append(notes(u,1-j))
            if i:
                a=2*i
                face=(a-2,a,a+1,a-1)
                f.append(face if side>0 else face[::-1])
        mesh('Chart',v,f,st,oak)
    tube('Ink pen',[P(.132,.033,.02965),P(.143,-.11,.0277)],.007,oak,9,iron)
    tube('Pen cap',[P(.131,.065,.03034),P(.135,.018,.03014)],.008,gold,9)
    p=V((.633,10.892,.77))
    lathe('Stationery',p,[(.055,0),(.063,.012),(.056,.123),(.054,.133),(.048,.133),(.047,.021)],oak,18,wool)
    for i in range(5):
        a=1.256637*i
        d=V((cos(a),sin(a),0))
        tip=p+d*.061+Z*(.229+i*.008)
        tube('Pencil',[p+Z*.021+d*.006,tip],.006,oak,6,[iron,amber,jade,ochre,black][i])
        tube('Pencil tip',[tip,tip+Z*.018+d*.003],[.006,.001],oak,6,paper)
table();monitor();input();diary()

