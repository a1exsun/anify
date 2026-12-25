"""Brass counterbalanced arm and rolling desk chair."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out))
from desk import *
def swing():
    p=V((-1.316,10.941,.77))
    lathe('Swing • foot',p,[(.119,0),(.121,.011),(.113,.023),(.042,.037),(.027,.046),(.027,.121)],metal,26,jade)
    pts=[p+V(t) for t in [(0,0,.113),(-.158,-.042,.492),(.123,.143,.71)]]
    for a,b in zip(pts,pts[1:]):
        for s in [-1,1]:
            d=Y*.026*s
            tube('Arm',[a+d,b+d],.008,metal,8,iron)
        tube('Tension spring',[a,a.lerp(b,.52)],[.011,.011],gold,10)
        tube('Rod',[a,b],.004,gold,7)
    for a in pts:tube('Hinge',[a-.042*Y,a+.042*Y],.022,gold,16)
    q=Q(Y,-.44)@Q(X,.45)
    loc=pts[2]-q@Z*.224
    for name,prof,material,tex in [('Enamel',[(.149,0),(.15,.005),(.142,.024),(.083,.125),(.049,.146),(.042,.151),(.039,.226)],metal,jade),('Inner',[(.097,-.019),(.137,-.008),(.145,.001)],lamp,plain),('Binding',[(.143,-.005),(.149,-.003),(.152,.004),(.144,.009)],gold,plain)]:
        a=lathe(name,(0,0,0),prof,material,28,tex,cap=name!='Binding')
        for v in a.data.vertices:v.co=loc+q @ v.co
def chair():
    p=V((-.4,11.99,.0175))
    lathe('Column',p,[(.057,.066),(.057,.139),(.042,.144),(.042,.282),(.031,.285),(.031,.396),(.119,.409)],metal,22,iron)
    for k in range(5):
        t=tau*k/5;d=V((cos(t),sin(t),0));a=d.cross(Z)
        o=p+d*.256
        tube('Spoke',[p+Z*.116,o-d*.021+Z*.075,o+Z*.072,o+Z*.043],[.032,.021,.017,.014],metal,9,iron)
        for s in [-1,1]:
            c=o+Z*.034
            tube('Caster',[c+a*.004*s,c+a*.024*s],.034,oak,16,black)
    panel('Bentwood • base',p+.399*Z,.58,.504,.048,oak,.108,.014,wood,n=4)
    panel('Pad • base',p+.462*Z,.603,.528,.111,oak,.136,.044,wool,n=5)
    for h in [.448,.488]:
        loop=[p+V((x,y,h)) for x,y in rounded(.3015,.264,.136,6)]
        tube('Welting',loop+[loop[0]],.0032,oak,5,jade,False)
    for s in [-1,1]:
        t=p+X*.197*s
        tube('Yoke',[t+.134*Y+.389*Z,t+.278*Y+.402*Z,t+.30*Y+.612*Z,t+.28*Y+.86*Z],.016,metal,10,iron)
        tube('Armrest',[p+X*.257*s+.358*Z,p+X*.313*s+.378*Z,p+X*.313*s+.632*Z],.013,gold,8)
        panel('Rest',p+X*.295*s+.645*Z,.065,.302,.036,oak,.027,.01,wood,n=3)
    for h,d,offset,uv,n in [(.592,.056,.262,wood,'Bentwood • shell'),(.565,.079,.209,wool,'Pad • back')]:
        o=panel(n,(0,0,0),.584,h,d,oak,.121,.017,uv,n=5)
        for v in o.data.vertices:
            x,z,b=v.co;v.co=p+V((x,offset-b+.13*z-.92*x*x,.791+z))
        o.data.update()
swing();chair()
save(out,'Drafting')
if '--preview' in sys.argv:
    studio((-.4,11.21,.87),1.04)
    photo(out/'front.png',(.628,13.528,1.965),(-.41,11.1,.889),lens=32,res=(1104,864),samples=12)
    photo(out/'plan.png',(.112,11.687,1.416),(.197,11.144,.831),lens=40,res=(1124,811),samples=11)
    photo(out/'rear.png',(-1.73,9.144,1.386),(-.345,11.095,.861),lens=30,res=(1104,936),samples=10)

