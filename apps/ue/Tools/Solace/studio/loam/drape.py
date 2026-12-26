"""A folded throw that follows the edited seat rather than a flat proxy."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from style import *
fabric=bvh(seats+[bpy.data.objects['Plinth']])
def wrap(u,v):
    x=-.594+.43*(u-.5)+.062*sin(v*3.2-1.3)+.007*sin(v*6+7*u)
    phase=tau*(3.2*u+.10*sin(3*v+4*u)+.062*cos(8*v+u))
    # Open pleats, lower edge is unevenly folded
    height=(.004+.009*(1+cos(phase))+.002*sin(2*phase))*(.65+.62*v)
    height+=.0046*exp(-((v-.605)/.167)**2)+.011*exp(-((u-.32-.1*v)/.125)**2)+.007*(1-u)*sin(v*pi)
    l=v*.75+.065*(u-.5)+.014*cos(phase)*v*v+.015*sin(8*u)*v*v
    y=-1.94+l
    if l<.32:
        z=max(fabric.ray_cast((x+offset,y,1.24),(0,0,-1))[0].z for offset in (-.069,-.033,0,.033,.069))
        return V((x,y,z+height))
    if l<.495:
        an=(l-.32)*pi/.35
        aim=V((0,sin(an),cos(an)))
        p=V((x,-1.62,.45))
        hits=[fabric.ray_cast(V((x+off,-1.62,.45))+aim*1.1,-aim)[0] for off in (-.069,-.033,0,.033,.069)]
        dist=max((hit-p).dot(aim) for hit in hits if hit is not None)
        return p+aim*(dist+height)
    k=l-.495
    return V((x,-1.505+.011*sin(min(k*12,1.55))+height*(1-.42*min(k*8,1)),.45-k))
n=32;m=32
vs=[wrap(i/n,j/m) for j in range(m+1) for i in range(n+1)]
st=[cover(i/n,1-j/m) for j in range(m+1) for i in range(n+1)]
fs=[]
for j in range(m):
    for i in range(n):
        a=j*(n+1)+i
        fs.append((a,a+1,a+n+2,a+n+1))
ob=mesh('Tidepool throw',vs,fs,st,cloth)
bpy.context.view_layer.objects.active=ob
md=ob.modifiers.new('Blanket stitch','SOLIDIFY');md.thickness=.005;md.offset=-1
bpy.ops.object.modifier_apply(modifier=md.name)
for i in range(19):
    u=(i+.5)/19
    end=wrap(u,1)
    p=end+V((0,-.003,.009))
    d=.048+.013*sin(i*2.9)
    q=end+V((.003*sin(i),.002,-.008))
    s=end+V((.009*sin(i*.72),.003*sin(2*i),-d))
    tube('Fringe %02d'%i,[p,q,(q*.78+s*.22),s],[.003,.005,.0035,.006],cloth,5,pale if i%3 else moss)
for k in (0,n):
    tube('Whip stitch '+str(k),[vs[j*(n+1)+k] for j in range(m+1)],.003,cloth,5,pale)
save(out,'Sofa')
