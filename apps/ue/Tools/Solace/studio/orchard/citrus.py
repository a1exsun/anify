import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from brew import *
rand=random.Random(1413)
def lemonleaf(p,d,l,w,sag,roll):
    dx=d.normalized()
    dy=Q(dx,roll)@dx.cross(Z).normalized()
    dz=dy.cross(dx)
    vs=[];uv=[];f=[]
    for k in range(6):
        t=k/5
        b=max(.035,(sin(pi*t)**.84)*(.82+t*.34))
        centre=p+dx*(l*t)-Z*(sag*t*t)+dy*sin(pi*t)*w*.17
        for j in [-1,0,1]:
            vs.append(centre+dy*j*w*b+dz*abs(j)*b*w*.26)
            uv.append(foliage(t,.5+.485*j*b))
        if k:
            a=3*k
            f.extend([(a-3,a-2,a+1,a),(a-2,a-1,a+2,a+1)])
    mesh('Citrus • leaf',vs,f,uv,vine)
def orange(p,r):
    o=p-Z*(r*1.77)
    lathe('Citrus • fruit',o,[(r*a,r*z) for a,z in [(.15,0),(.55,.093),(.89,.47),(1,.903),(.94,1.288),(.653,1.627),(.388,1.782),(.118,1.767)]],kiln,11,fruit)
    lathe('Citrus • calyx',p,[(r*.351,-.002),(r*.108,.007),(r*.056,.013)],vine,5,stemuv)
def tree():
    o=V((-2.95,3.47,0))
    lathe('Citrus • terracotta',o,[(.166,0),(.168,.027),(.174,.036),(.178,.042),(.223,.325),(.221,.365),(.23,.374),(.232,.405),(.223,.418),(.206,.418),(.201,.366)],kiln,30,blue)
    lathe('Citrus • compost',o,[(.202,.373),(.204,.38),(.176,.387)],dark,22)
    trunk=[o+V(p) for p in [(0,0,.38),(.013,-.008,.572),(-.027,.004,.784),(-.021,.051,.97),(.027,.026,1.135),(.076,.01,1.237),(.043,.017,1.418),(.077,-.016,1.572)]]
    tube('Citrus • trunk',trunk,[.031,.028,.021,.018,.013,.012,.008,.003],wood,9,railuv)
    # Staggered crown openings leave a view out of the bay.
    for k in range(13):
        n=[2,2,3,3,4,4,4,5,5,6,6,6,7][k]
        a=2.39996*k+.52
        p=trunk[n]
        axis=V((cos(a),sin(a),0))
        cross=Z.cross(axis)
        l=.304-.024*(n-2)
        z=.224 if n<6 else .071
        b=p+Z*z*.61+axis*.086
        c=p+Z*z+axis*l*.65+cross*.03
        e=p+Z*z*1.06+axis*l
        tube('Citrus • bough',[p,b,c,e],[.011,.007,.0045,.002],wood,6,railuv)
        for t in [0,.5,1]:
            q=b.lerp(c,2*t) if t<=.5 else e
            branch=q+Z*(.089+.047*rand.random())+cross*(.072 if t!=.5 else -.074)
            tube('Citrus • stem',[q,branch],[.003,.0018],wood,5,railuv)
            for j in range(3):
                azimuth=a+j*2.15+rand.uniform(-.41,.25)
                direction=V((cos(azimuth),sin(azimuth),rand.uniform(.02,.94)))
                width=rand.uniform(.027,.047)
                lemonleaf(q.lerp(branch,(.56+.22*j)),direction,rand.uniform(.108,.166),width,rand.uniform(.021,.097),rand.uniform(-.78,.78))
        if k in [0,1,3,4,6,7,8,10,11]:
            v=e+axis*.022-Z*.039
            tube('Citrus • stalk',[e,v],.0031,vine,6,stemuv)
            orange(v,rand.uniform(.034,.051))
    # A narrow vase with mimosa on the credenza, lighter silhouette at art height.
    o=V((.322,8.092,.92))
    lathe('Still life • vase',o,[(.078,0),(.084,.012),(.102,.047),(.123,.136),(.111,.172),(.069,.207),(.044,.276),(.048,.298),(.043,.305),(.039,.301),(.04,.264)],kiln,24,blue)
    for j,(x,y,z) in enumerate([(-.064,.126,.522),(.173,-.033,.583),(-.157,-.08,.485),(.017,-.035,.690),(-.096,.038,.596)]):
        end=o+V((x,y,z))
        foot=o+.206*Z
        nodes=[foot,foot.lerp(o+Z*.32,.76),o+Z*.305,(o+Z*.305).lerp(end,.49),end]
        tube('Still life • stem',nodes,[.004,.004,.003,.002,.0015],vine,6,stemuv)
        for i in range(4):
            a=i*2.33+j
            q=nodes[2].lerp(end,.26+.23*i)
            d=V((cos(a),sin(a),.685))
            lemonleaf(q,d,.105,.023,.035,.145)
        for k in range(4):
            a=2.51*k+1.135*j
            off=V((.029*cos(a),.029*sin(a),.016*k-.032))
            c=end+off
            tube('Mimosa • rachis',[end-.029*Z,c],.0017,vine,5,stemuv)
            lathe('Mimosa • florets',c,[(.007,-.015),(.019,-.005),(.017,.012),(.008,.018)],kiln,8,fruit)
tree()
from arbor import guide
guide(scene.objects)
save(out,'Orchard')
if '--preview' in sys.argv:
    studio((-.81,7.612,1.34),1.32)
    light((2.11,4.15,2.923),(2.38,2.83,1.18),108,2.24,(.91,.983,1))
    light((-1.6,3.22,2.64),(-2.95,3.47,1.05),95,2.28)
    photo(out/'trio.png',(-1.20,4.321,1.532),(-1.,8.111,1.38),lens=36,res=(1300,960),samples=12)
    photo(out/'console.png',(1.932,5.124,1.703),(2.786,2.91,.956),lens=42,res=(1128,991),samples=14)
    photo(out/'zest.png',(-1.022,4.23,1.381),(-2.95,3.47,.94),lens=36,res=(794,1024),samples=14)

