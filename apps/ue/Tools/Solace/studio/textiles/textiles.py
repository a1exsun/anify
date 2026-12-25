"""Lanterns and tied woven panels. Local space as in S8 export."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from form import *
sheet=out/'T_SolaceOrigami.png'
cloth=material("MI_S9SeaLinen",texture=sheet,rough=.9,dual=True)
paper=material("MI_S9RicePaper",texture=sheet,rough=.92,glow=(1.,.78,.49,.42))
oak=material('MI_WalnutDark',(.295,.185,.106),.51)
metal=material("MI_Brass",(.8,.57,.28),.33,.83)
cord=material("MI_BlackMetal",(.12,.11,.092),.52,.55)
lightbulb=material("MI_LampGlow",(.95,.83,.59),.49,glow=(1,.85,.58,2))
def uvpaper(u,v):return ((528+480*u)/1024,(528+480*v)/1024)
def uvband(u,v):return ((528+480*u)/1024,(16+480*v)/1024)
def uvcloth(u,v):return ((16+480*u)/1024,(16+992*v)/1024)
def bead(name,c,r,z,h,mat,n=28):
    lathe(name,c,[(r-h*.29,z),(r,z+h*.25),(r,z+h*.72),(r-h*.3,z+h)],mat,n)
group('Pendant')
# A cluster of three different silk forms on individual turned brass suspensions.
for i,(x,y,z,r,h,shape) in enumerate([
 (-1.55,-.83,2.055,.187,.095,.29),(-1.10,-.83,2.33,.248,.121,.14),(-.70,-.83,2.10,.151,.113,-.10)]):
    p=V((x,y,z))
    name=['Dawn','Noon','Dusk'][i]
    bead(name+' Rose',p,.062,2.862-z,.038,oak)
    bead(name+' Collar',p,.029,2.849-z,.014,metal,16)
    top=h*.955
    lathe(name+' Cord',p,[(.0055,top+.063),(.0055,2.85-z)],cord,8)
    lathe(name+' Socket',p,[(r*.246,top-.018),(r*.25,top-.013),(r*.239,top+.004),(.029,top+.009),(.021,top+.022),(.018,top+.058),(.015,top+.068),(.009,top+.071)],metal,24)
    lathe(name+' Turned cap',p,[(.023,top+.012),(.026,top+.015),(.021,top+.05),(.017,top+.053)],oak,16)
    # Contracted hoops with alternating tight and loose ribs.
    steps=[-1.24,-1.12,-.89,-.62,-.36,-.08,.21,.46,.72,.98,1.19,1.37]
    profile=[(r*cos(t)*(1-shape*sin(t)),h*sin(t)) for t in steps]
    lathe(name+' Shade',p,profile,paper,48,uvpaper,lambda k,t: -.0021*cos(16*t)*sin(pi*k/(len(steps)-1)),
          [(t-steps[0])/(steps[-1]-steps[0]) for t in steps])
    def belt(t,w,mat,tag):
        a=r*cos(t)*(1-shape*sin(t))+.003
        b=h*sin(t)
        lathe(name+' '+tag,p,[(a-.007,b-w),(a,b-w*.64),(a,b+w*.62),(a-.006,b+w)],mat,40,cap=False)
    t=[-.21,-.08,.10][i]
    belt(t,.007,oak,'Equator')
    bead(name+' Bottom ring',p,profile[0][0]+.006,-h*.963,.013,metal)
    lathe(name+' Opal',p,[(.011,-h-.004),(profile[0][0]*.81,-h+.001),(profile[0][0]*.99,-h*.941)],lightbulb,28)
group('Curtains')
# The opening bows towards a woven tie. The hem clears the stone sill.
for j,S in enumerate((-1,1)):
    prefix=['North','South'][j]
    z0=.019;z1=2.839
    def point(u,v):
        a=exp(-((v-.362)/(.228 if v>.362 else .185))**2)
        stack=.75+.072*j-.40*a+.028*cos(pi*v*2)
        phase=u*5.5+.022*sin(6*v+u*14)
        y=2.402-stack*u-.038*a
        radius=(.049+.006*sin(5*u+6*v+j))*(1-.42*a)
        hem=exp(-(v/.089)**2)
        x=-3.338+.031*hem+.007*sin(4*pi*v+u*2)+radius*(1-.38*hem)*cos(tau*phase)
        z=z0+(z1-z0)*v+(.006+.006*cos(13*u+pi*j)+.004*sin(5*u))*hem
        z-=.019*sin(5.5*pi*u)**2*exp(-((v-.98)/.044)**2)
        return V((x,y*S,z))
    def surface(name,voff,delta,mapping,width=44,offset=.0):
        vs=[];uv=[];fs=[]
        for k,v in enumerate(voff):
            for i in range(width+1):
                u=i/width
                vs.append(point(u,v)+V((offset,0,0)))
                uv.append(mapping(u,delta[k]))
                if i and k:
                    idx=k*(width+1)+i
                    face=(idx-width-2,idx-width-1,idx,idx-1)
                    fs.append(face if S<0 else face[::-1])
        return mesh(prefix+' '+name,vs,fs,uv,cloth)
    vv=[0,.026,.062,.12,.19,.24,.284,.325,.344,.347,.361,.374,.378,.401,.447,.515,.61,.725,.84,.93,.965,.985,1]
    panel=surface('Drape',vv,vv,uvcloth)
    for poly in panel.data.polygons:
        if 8<=poly.index//44<12:
            for k in poly.loop_indices:
                row,col=divmod(panel.data.loops[k].vertex_index,45)
                panel.data.uv_layers.active.data[k].uv=uvband(col/44,(vv[row]-.344)/.034)
    for v in panel.data.vertices:
        if 8<v.index//45<12:v.co.x+=.003
    # Runner and woven loops at the header.
    cen=V((-3.337,S*1.98,2.873))
    tube(prefix+' Rail',[cen+V((0,-.451,0)),cen+V((0,.451,0))],.013,metal,10)
    for n in range(6):
        at=point((n+.25)/5.5,1.)
        tube(prefix+' Runner '+str(n),[at-V((0,0,.016)),at+V((0,0,.003)),V((cen.x,at.y,2.88))],.009,metal,6)
    for y in [1.59,2.38]:
        tube(prefix+' fixing',[(-3.337,y*S,2.873),(-3.337,y*S,2.9)],.017,metal,8)
save(out,'Origami')
if '--portrait' in sys.argv:
    for o in bpy.data.collections['S9_Curtains'].objects:o.hide_render=True
    studio((-1.12,-.83,2.3))
    photo(out.parent.parent/'review'/'pendant.png',(-1.2,1.23,1.68),(-1.12,-.83,2.36),49,(1040,720),14)
    for o in bpy.data.collections['S9_Curtains'].objects:o.hide_render=False
    for o in bpy.data.collections['S9_Pendant'].objects:o.hide_render=True
    photo(out.parent.parent/'review'/'curtain.png',(.27,-1.55,1.35),(-3.36,-2.0,1.45),36,(530,930),10)

