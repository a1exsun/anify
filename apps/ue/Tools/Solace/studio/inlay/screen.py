"""Evening tide. Split veneers over six solid cabinet backs, with a recessed dado."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from cordovan import *
existing()
group('Inlay')
W,H=4.44,1.56
def pos(u,z,d):
    return V((12.605+W/2-u,6.2535-d,z))
def board(tag,u,z,d,w,h,t,uv=wood,b=.0017,metal=False):
    return box(tag,pos(u,z,d),(w,t,h),g if metal else m,uv,bevel=b)
for z,th in [(.137,.071),(.735,.056),(.789,.043),(2.439,.079),(2.593,.121)]:
    board('Matched rail',2.22,z,.013,4.688,th,.027,wood,.0028)
for z in [.185,.697,.817,2.392,2.504]:
    board('Gold filet',2.22,z,.013,4.681,.015,.028,plain,.0012,True)
for x in [-.074,4.514]:
    board('End grain',x,1.598,.014,.082,1.672,.029,lambda u,v:wood(v,u))
for i in range(6):
    cx=.37+i*.74
    r=.145*(i%3)
    def shade(u,v):return wood(1-v if i%2 else v,r+u*.52)
    board('Veneer stock',cx,1.608,.0094,.735,1.568,.0198,shade)
    board('Apron',cx,.443,.007,.732,.507,.015,shade)
    for sign in [-1,1]:
        board('Stile',cx+.31*sign,.441,.016,.023,.511,.018,shade)
    for z in (.237,.641):
        board('Raised moulding',cx,z,.015,.601,.022,.018,wood)
    board('Bookmatch',cx,.439,.0111,.577,.351,.009,wood)
    if i:
        board('Hinge',.74*i,1.608,.0105,.007,1.558,.022,plain,.001,True)
for i in [-.026,4.466]:
    board('Reveal',i,1.608,.011,.031,1.601,.023,coffee)
palette=dict(blue=blue,flax=flax,saddle=saddle,buff=buff,linen=linen,viridian=viridian,sky=sky,ebony=ebony)
cuts=json.loads((out/'cuts.json').read_text())
for part in range(6):
    verts=[];faces=[];uv=[];loc={}
    for j,(i,col,tris) in enumerate(cuts):
        if i!=part or not tris:continue
        keys={tuple(p) for tri in tris for p in tri}
        x0,z0=map(min,zip(*keys));x1,z1=map(max,zip(*keys))
        for tri in tris:
            ix=[]
            for a,b in tri:
                key=(j,a,b)
                if key not in loc:
                    loc[key]=len(verts)
                    verts.append(pos(a,.828+b,.01958))
                    uv.append(palette[col](.03+.94*(a-x0)/(x1-x0),.03+.94*(b-z0)/(z1-z0)))
                ix.append(loc[key])
            a,b,c=(verts[k] for k in ix)
            if (b-a).cross(c-a).y>0:ix.reverse()
            faces.append(ix)
    mesh('Tide leaf %02d'%(part+1),verts,faces,uv,m,False)
save(out,'Inlay')
if '--preview' in sys.argv:
    at=V((12.605,6.23,1.38))
    studio(at,1.85)
    light((13.10,3.11,2.55),at,470,3.81,(1,.94,.82))
    photo(out/'inlay.png',(12.605,-.05,1.423),at,44,(1320,771),13)
    photo(out/'detail.png',(12.982,3.81,1.532),(12.858,6.23,1.795),55,(896,648),13)

