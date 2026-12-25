from plumbing import *
def stamp(name,o,direction,w,h,index,rad):
    angle=math.atan2(direction.y,direction.x)
    vs=[];uv=[];faces=[]
    step=tau/22
    start=angle+.5*w/rad
    end=angle-.5*w/rad
    angles=[start]+[a*step for a in range(20,-22,-1) if end+.0001<a*step<start-.0001]+[end]
    cols=len(angles)-1
    for j,a in enumerate(angles):
        u=(start-a)/(start-end)
        rd=rad*cos(step*.5)/cos(a%step-step*.5)+.00039
        for v in (0,1):
            vs.append(o+V((rd*cos(a),rd*sin(a),(v-.5)*h)))
            uv.append(label[index](u,v))
        k=2*j
        if j<cols:faces.append([k,k+1,k+3,k+2])
    return mesh(name,vs,faces,uv,kiln)
def jar(p,r,h,n,a=0):
    d=-X*cos(a)-Y*sin(a)
    lathe('Caddy • '+str(n),p,[(r*.89,0),(r,.006),(r,h-.032),(.94*r,h-.021),(.86*r,h-.019),(.86*r,h-.012)],kiln,22,[blue,bone,red,blue][n])
    stamp('Seal • '+str(n),p+.43*h*Z,d,r*1.45,r*1.35,n,r)
    lathe('Caddy • lid',p,[(r*.97,h-.018),(r,h-.016),(r,h-.002),(r*.97,h),(r*.24,h)],matte,22,oak)
    chip('Caddy • bead',p,.84*r,h-.023,.005,brass,plain,18)
    lathe('Caddy • pull',p,[(.011,h-.001),(.008,h+.006),(.017,h+.013),(.013,h+.018)],brass,12)
def cup(p,z,r,t,handle=True,material=wave,n=22,fill=0):
    lathe('Drinkware',p,[(r*.65,0),(r*.69,.006),(r*.88,z*.19),(r*.95,z*.42),(r,z*.968),(r*.98,z),(r*.92,z),(r*.90,z*.97),(r*.81,z*.21),(r*.56,z*.13)],kiln,n,material)
    if handle:
        s=V((cos(t),sin(t),0))
        path=[p+s*(.89*r+.031*sin(i*pi/9))+Z*z*(.558+.286*cos(pi*i/9)) for i in range(10)]
        tube('Drinkware • ear',path,.005,kiln,7,bone)
    if fill:chip('Drinkware • tea',p,r*.896,z*fill,.001,walnut)
def dish(p,r,h,n,glaze=bone,res=20):
    # Nested foot fits just inside the profile of the preceding plate
    for i in range(n):
        q=p+Z*(h*.39*i)
        lathe('Saucers',q,[(r*.44,0),(r*.5,h*.2),(r*.72,h*.31),(r*.967,h*.74),(r,h*.904),(r*.98,h),(r*.93,h*.97),(r*.69,h*.51),(r*.52,h*.43)],kiln,res,glaze)
def railset():
    extent('Shelves • liner',(3.546,-2.452,1.372),(3.582,.012,2.572),sage,bevel=.0025)
    for y in [-2.443,.003]:extent('Shelves • jamb',(3.532,y-.009,1.373),(3.546,y+.009,2.58),matte,maple,.0015)
    extent('Shelves • top',(3.525,-2.453,2.569),(3.577,.012,2.587),matte,maple,.0025)
    for z in [1.617,2.066]:
        extent('Shelves • ledge',(3.257,-2.46,z-.044),(3.548,.01,z),matte,maple,.004)
        extent('Shelves • dark reveal',(3.252,-2.456,z-.030),(3.259,.006,z-.025),walnut,bevel=.001)
        extent('Strip • channel',(3.349,-2.417,z-.052),(3.383,-.022,z-.043),brass,bevel=.001)
        extent('Strip • light',(3.356,-2.405,z-.055),(3.376,-.045,z-.051),tape)
        for y in [-2.233,-1.14,-.14]:
            extent('Shelves • posts',(3.526,y-.015,z-.211),(3.548,y+.015,z-.043),brass,bevel=.002)
            tube('Shelves • brace',[(3.534,y,z-.191),(3.456,y,z-.169),(3.369,y,z-.104),(3.326,y,z-.042)],.008,brass,8)
    for n,(y,r,h,a) in enumerate([(-1.96,.072,.19,.18),(-1.731,.079,.235,-.12),(-1.527,.065,.161,.09)]):
        jar(V((3.404,y,1.617)),r,h,n,a)
    dish(V((3.403,-.385,1.617)),.126,.032,6,bone)
    dish(V((3.403,-.782,1.617)),.106,.034,4,blue)
    dish(V((3.403,-.782,1.617+.034*.39*4)),.069,.061,1,wave)
    # Neutral oval bread box with rolled wooden lid
    p=V((3.404,-.455,2.066))
    panel('Bread tin • pressed body',p+Z*.098,.246,.476,.196,kiln,.049,.009,blue,n=5)
    panel('Bread tin • gasket',p+Z*.196,.248,.477,.009,walnut,.05,.001,n=4)
    panel('Bread tin • elm',p+Z*.21,.254,.485,.021,matte,.051,.004,maple,n=4)
    tube('Bread tin • grip',[p+V((0,k,z)) for k,z in [(-.058,.218),(-.058,.241),(-.049,.247),(.049,.247),(.058,.241),(.058,.218)]],.0065,brass,8)
    box('Bread tin • stamp',p-X*.124,(.007,.128,.036),brass,bevel=.002)
    for i,(y,r) in enumerate([(-1.92,.089),(-1.560,.127),(-1.209,.083)]):
        q=V((3.40+.024*(i-1),y,2.066))
        low=len(scene.objects)
        lathe('Pitcher '+str(i),q,[(r*.44,0),(r*.46,.009),(r*.83,.048),(r,.10),(r*.96,.151),(r*.70,.181),(r*.54,.201),(r*.46,.225),(r*.51,.242),(r*.48,.247),(r*.42,.243),(r*.36,.220),(r*.56,.177)],kiln,21,[wave,bone,blue][i])
        tube('Pitcher ear',[q+V((0,-r*f,h)) for f,h in [(.43,.22),(.86,.223),(1.30,.203),(1.38,.165),(1.29,.13),(.94,.10)]],.011,kiln,7,[bone,blue,bone][i])
        for obj in list(scene.objects)[low:]:
            for vert in obj.data.vertices:
                delta=vert.co-q
                delta.z*=[.79,1.17,.94][i]
                vert.co=q+Q(Z,[-.35,.61,2.85][i])@delta
def hooks():
    for y in (-2.038,-1.30):
        swept('Hooks • stud',V((3.55,y,1.448)),-X,[(.027,0),(.027,.011),(.013,.016),(.013,.080)],brass,12)
    tube('Hooks • rail',[(3.47,-2.077,1.448),(3.47,-1.26,1.448)],.009,steel,12)
    for i,y in enumerate([-1.932,-1.806,-1.682,-1.444]):
        p=V((3.47,y,1.448))
        hook=[p+V((.016*cos(t),0,.016*sin(t)-.0039)) for t in [-.59,0,.68,1.53,2.31,3.14,3.7]]
        hook.extend([p+V((a,0,b)) for a,b in [(-.021,-.027),(-.03,-.035),(-.047,-.034),(-.051,-.022)]])
        tube('Hooks • hook',hook,.0036,brass,7)
        q=p-X*.036-Z*.026
        tube('Hooks • eye',[q+V((0,.012*cos(j*pi/6),.012*sin(j*pi/6))) for j in range(13)],.0037,brass,6,cap=False)
        tube('Utensils • stem',[q-Z*.01,q-Z*.027,q-Z*.143,q-Z*.182],[.008,.011,.008,.01],matte,7,maple)
        q-=Z*.16
        if i==3:
            swept('Utensils • ladle',q-Z*.072,-X,[(.05,-.018),(.068,-.012),(.08,.018),(.081,.026),(.077,.026),(.071,.017),(.062,.002),(.048,-.006)],black,24)
            swept('Utensils • steel',q-Z*.072,-X,[(.082,.019),(.082,.024),(.078,.027),(.077,.024)],steel,20,False)
        if i==2:
            box('Utensils • spatula',q-Z*.07,(.009,.061,.10),matte,maple,Q(Y,-.1),.003)
        if i in (0,1):
            vs=[];cs=[]
            for a,b in [(0,.009),(.023,.024),(.053,.036),(.088,.032),(.106,.017),(.112,.006)]:
                vs.append([q+V((.014*cos(tau*k/10)-.009-.028*sin(tau*k/10)**2,b*sin(tau*k/10)*(1 if i else .73),-a*(1 if i else .72))) for k in reversed(range(10))])
                cs.append(a/.112)
            rings('Utensils • spoon',vs,matte,oak,vcoord=cs)
railset()
hooks()

