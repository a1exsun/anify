"""Shared materials for the shoe wall, cases and wardrobe carcass."""
from mill import *
tex=Path(__file__).resolve().parent/'last'/'T_SolaceS9Cordovan.png'
m=material('MI_S9Cordovan',rough=.52,texture=tex)
hide=material('MI_S9Grain',rough=.375,texture=tex)
g=material('MI_Brass',(.78,.57,.29),.32,1)
lightstrip=material('MI_LampGlow',(.99,.91,.711),glow=(1,.73,.47,2.4))
wood=sprite(0,0,992,320);paneldecor=sprite(0,352,288,640)
buff,flax,saddle,coffee,ebony,viridian,sky,coral,blue,oak,cork,linen=[sprite(320+i%4*176,352+160*(i//4),144,128) for i in range(12)]
labels=[sprite(320+224*i,832,192,160) for i in range(3)]
def existing():
    specs.pop(m.name)
    specs.pop(hide.name)
def spindle(name,p,w,h,r,t,mat=g):
    # t transforms +Y-facing cabinetry onto other walls.
    return tube(name,[V(p)+t@V((x,y,z)) for x,y,z in [(-w/2,0,-h/2),(-w/2,.026,-h/2),(-w*.43,.031,-h*.43),(w*.43,.031,h*.43),(w/2,.026,h/2),(w/2,0,h/2)]],r,mat,8)

