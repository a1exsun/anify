"""Shared Spring surfaces. The only published slot specs are in Spring."""
from mill import *
ceramic=Path(__file__).resolve().parent/'spring'/'T_SolaceS9Celadon.png'
body=material('MI_S9Celadon',rough=.46,texture=ceramic)
glaze=material('MI_S9CeladonGlaze',rough=.294,texture=ceramic)
specs.pop(body.name)
specs.pop(glaze.name)
g=material('MI_Brass',(.78,.57,.29),.32,1)
slip=sprite(0,0,992,480);stone=sprite(0,512,480,224);wood=sprite(512,512,480,224)
brine=sprite(0,768,160,224);salt=sprite(192,768,160,224);lotus=sprite(384,768,224,224)
bone,jade,deep,honey,moss,rust=[sprite(640+i%3*128,768+i//3*128,96,96) for i in range(6)]

