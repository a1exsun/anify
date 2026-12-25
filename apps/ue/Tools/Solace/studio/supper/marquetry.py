"""Supper | double trestles, six bent-rattan chairs, spun brass and scalloped porcelain."""
import sys,math
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from mill import *
group('Supper')
img=out/'T_SolaceS9Bistro.png'
rug=material('MI_S9SupperRug',rough=.95,texture=img)
oak=material('MI_S9Bistro',rough=.63,texture=img)
glaze=material('MI_S9BistroGlaze',rough=.38,texture=img)
trim=material('MI_Brass',(.86,.66,.30),.28,1)
dark=material('MI_WalnutDark',(.33,.20,.13),.70)
glow=material('MI_LampGlow',(1,.86,.62),.5,glow=(1,.86,.62,2.196))
jute=sprite(0,0,672,544);wale=sprite(704,0,288,272)
cane=sprite(704,304,288,240);sill=sprite(0,576,672,272)
batik=sprite(0,880,672,112);porcelain=sprite(704,576,288,272);honey=sprite(704,880,288,112)
def milk(u,v):return porcelain(.38+.24*u,.36+.28*v)
def piping(u,v):return wale(u,.276+.24*v)
def matgold(u,v):return honey(u,.58+.24*v)
def timber(u,v):return sill(.03+.82*v,.03+.17*u)
def strip(u,v):return sill(.01+.98*u,.13+.041*v)
def jade(u,v):return wale(.13+.67*u,.11+.57*v)
def cherry(u,v):return honey(u,.008+.025*v)
def crust(u,v):return honey(u,.08+.178*v)
def enamel(u,v):
    a=tau*u
    r=.445-.124*v
    return porcelain(.5+r*cos(a),.5+r*sin(a))
def beam(name,a,b,w0,w1,mat,uv,ns=7):
    return tube(name,[a,b],[w0,w1],mat,ns,uv)
def seat(name,pos,sign):
    # Local front faces the table, +Y. Rotate 180 upon crossing the table, preserving winding.
    angle=Q(Z,0 if sign<0 else pi)
    at=lambda p:V(pos)+angle@V(p)
    for side in [-1,1]:
        for end in [-1,1]:
            foot=V((side*.206,end*.214,.0175))
            head=V((side*.164,end*.146,.411))
            toe=foot.lerp(head,.063)
            # square to chamfered octagon
            lathe(name+' ferrule',at(foot),[(.012,0),(.014,.002),(.014,.020),(.012,.023)],trim,7)
            beam(name+' leg',at(foot.lerp(head,.045)),at(head),.014,.022,oak,timber,8)
        # Stool rails and rear horns, with the spine visible through a gap
        beam(name+' cross',at((-.17,.146*side,.379)),at((.17,.146*side,.379)),.014,.014,dark,plain,7)
        beam(name+' brace',at((.164*side,-.15,.379)),at((.164*side,.15,.379)),.014,.014,dark,plain,7)
        path=[at((x*side,y,z)) for x,y,z in [(.164,-.148,.383),(.19,-.195,.43),(.2,-.211,.515),(.205,-.217,.643),(.211,-.221,.773)]]
        tube(name+' horn',path,[.017,.020,.018,.016,.012],oak,8,timber)
    panel(name+' underrail',at((0,.036,.406)),.453,.422,.041,oak,.101,.006,sill,angle,n=3)
    # Upholstered seat: shaped side, piping, plump top
    contours=[(.196,.187,.417,.081),(.231,.208,.424,.098),(.24,.217,.437,.106),(.239,.216,.460,.097),(.223,.205,.479,.093),(.188,.174,.488,.087),(.102,.104,.491,.065)]
    rows=[[at((x*(1+.134*y),.038+y,z)) for x,y in rounded(a,b,r,4)] for a,b,z,r in contours]
    ob=rings(name+' cushion',rows,oak,piping)
    me=ob.data
    for k,f in enumerate(me.polygons):
        if k>=60:
            for i in f.loop_indices:
                p=angle.inverted()@(me.vertices[me.loops[i].vertex_index].co-V(pos))
                me.uv_layers[0].data[i].uv=wale(.5+p.x/.50,.5+(p.y-.038)/.462)
    band=[(.2395,.216,.441),(.242,.219,.443),(.2395,.216,.446)]
    rings(name+' welt',[[at((x*(1+.134*y),.038+y,z)) for x,y in rounded(a,b,.101,3)] for a,b,z in band],oak,lambda u,v:wale(u,v*.012),cap=False)
    # Curved cane back. End rails sweep forwards, crown arches gently.
    def bend(x,z,offset=0.):
        return at((x,-.252+.061*(x/.248)**2-.055*z+offset,.766+z-.046*(x/.248)**2))
    vs=[];fs=[];uv=[];n=18
    for k in range(n+1):
        u=k/n;x=(u-.5)*.477
        for y,z in [(-.007,-.088),(.007,-.088),(.007,.088),(-.007,.088)]:
            vs.append(bend(x,z,y))
        if k==n:break
        for l in range(4):
            a=k*4+l;b=k*4+(l+1)%4
            fs.append((a,b,b+4,a+4))
            uv.append([cane(v/n,z) for v,z in [(k,0),(k,1),(k+1,1),(k+1,0)]])
    fs.extend([(3,2,1,0),(4*n,4*n+1,4*n+2,4*n+3)])
    uv.extend([[cane(u,v) for u,v in [(0,0),(1,0),(1,1),(0,1)]]]*2)
    ob=mesh(name+' woven back',vs,fs,uv,oak,False,True)
    # Continuous rounded surround
    perimeter=rounded(.240,.089,.032,4)
    path=[]
    for i,(x,z) in enumerate(perimeter):
        x1,z1=perimeter[(i+1)%len(perimeter)]
        count=14 if abs(x-x1)>.3 else 1
        path.extend([bend(x+(x1-x)*k/count,z+(z1-z)*k/count) for k in range(count)])
    # Close the handrail on a shared cross-section with a seam only in the UV.
    loop=[]
    for k,centre in enumerate(path):
        tangent=(path[(k+1)%len(path)]-path[k-1]).normalized()
        b=tangent.cross(angle@Y).normalized()
        c=tangent.cross(b)
        loop.append([centre+.0157*(b*cos(j*tau/8)+c*sin(j*tau/8)) for j in range(8)])
    pts=[v for row in loop for v in row]
    fs=[];uv=[]
    length=unwrap(path+[path[0]])
    for k in range(len(path)):
        for l in range(8):
            a=k*8+l;b=k*8+(l+1)%8
            fs.append([a,b,(b+8)%len(pts),(a+8)%len(pts)])
            uv.append([sill(length[i],.22+.18*j/8) for i,j in [(k,l),(k,l+1),(k+1,l+1),(k+1,l)]])
    mesh(name+' curved stile',pts,fs,uv,oak,True,True)
    for side in [-1,1]:
        tube(name+' brass pin',[bend(side*.179,-.083,-.012),bend(side*.179,-.083,-.017)],.0068,trim,8)
def joinery():
    panel('SupperRug',(0,5.5,.00875),3.77,2.93,.0175,rug,.072,.005,jute,n=5,side=lambda u,v:jute(u,.012+.009*v))
    for s in [-1,1]:
        for i in range(3):seat('Chair %s %d'%('N' if s==1 else 'S',i+1),(i-1,5.5+s*.87,0),s)
    # Two split pedestal legs. The recessed feet keep the brass a glint.
    for x in [-.824,.824]:
        foot=V((x,5.5,0))
        panel('Shoe',foot+.04125*Z,.372,.666,.0475,dark,.169,.007,n=4)
        panel('Shoe trim',foot+.064*Z,.375,.670,.008,trim,.170,.002,n=4)
        panel('Shoe cap',foot+.085*Z,.374,.668,.037,oak,.171,.004,sill,n=4,side=strip)
        for s in (-1,1):
            rows=[]
            for h,y,w,d in [(.092,.144,.159,.125),(.146,.123,.127,.097),(.26,.081,.09,.051),(.397,.077,.083,.042),(.541,.123,.088,.042),(.676,.226,.108,.054),(.715,.284,.135,.07)]:
                rows.append([foot+V((x1,y1+y*s,h)) for x1,y1 in rounded(w,d,.032,3)])
            rings('Trestle',rows,oak,timber)
            tube('Trestle bead',[foot+V((0,s*y,h)) for h,y in [(.1,.268),(.146,.22),(.26,.132),(.397,.119),(.541,.165),(.676,.28),(.715,.354)]],.0038,trim,6)
        panel('Trestle cap',foot+.695*Z,.336,.852,.048,dark,.058,.004,n=3)
    panel('Table • architrave',(0,5.5,.708),2.625,1.03,.034,dark,.2,.006,n=4)
    panel('Table • wide planks',(0,5.50,.745),2.8,1.18,.05,oak,.172,.006,sill,side=strip,n=7)
    panel('Table • string',(0,5.5,.72),2.762,1.142,.009,trim,.162,.003,n=5)
    panel('Runner',(0,5.5,.77475),2.66,.32,.0095,oak,.009,.002,batik,n=2,side=piping)
def shade():
    for i,x in enumerate([-.96,0,.96]):
        o=V((x,5.50,0))
        tube('Canopy',[o+2.85*Z,o+2.89*Z,o+2.9*Z],[.052,.064,.064],trim,14)
        tube('Cable',[o+2.164*Z,o+2.862*Z],.005,dark,8)
        lathe('Pendant • cup',o,[(.054,2.176),(.053,2.23),(.034,2.253),(.014,2.256)],trim,18)
        # Fluted scallop. Add material folds to silhouette, no alpha.
        def scallop(i,a):return [.009,.008,.008,.005,.003,0,0][i]*cos(22*a)
        lathe('Pendant • reed',o,[(.304,2.008),(.303,2.031),(.259,2.08),(.18,2.145),(.103,2.187),(.072,2.194),(.047,2.197)],oak,88,lambda u,v:honey(u,.35+.64*v),scallop)
        lathe('Pendant • collar',o,[(.293,2.002),(.30,2.007),(.29,2.013)],trim,44)
        lathe('Pendant • opal',o,[(.205,1.972),(.256,1.981),(.28,2.004),(.269,2.008)],glow,32)
joinery()
shade()
if __name__=='__main__':
    save(out,'Supper')
    studio((0,5.50,1.11),1.33)
    photo(out/'shape.png',(2.92,2.032,1.676),(.05,5.5,1.184),lens=39,res=(1056,845),samples=8)
    photo(out/'chair.png',(-.07,3.126,.989),(-1.,4.63,.508),lens=51,res=(936,872),samples=8)

