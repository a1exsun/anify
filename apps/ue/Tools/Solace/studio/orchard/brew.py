from buffet import *
def gauge(p):
    # top circular cap oriented to +Y; arc and lettering upright
    lathe_name='Coffee • pressure'
    q=Q(X,-pi*.5)
    rows=[[p+q@V((cos(tau*i/32)*r,sin(tau*i/32)*r,z)) for i in range(32)] for r,z in [(.043,0),(.043,.012),(.04,.015),(.037,.016)]]
    ob=rings(lathe_name,rows,brass)
    me=ob.data;me.materials.append(wood);f=me.polygons[-1];f.material_index=1
    for i in f.loop_indices:
        v=me.vertices[me.loops[i].vertex_index].co-p
        me.uv_layers[0].data[i].uv=dial(.5+v.x/.074,.5+v.z/.074)
def brewer():
    p=V((2.475,2.853,.93))
    x,y,z=.54,.402,.43
    for u in [-1,1]:
        for v in [-1,1]:
            lathe('Coffee • foot',p+V((.20*u,.143*v,0)),[(.024,0),(.029,.015),(.027,.024)],dark,10)
    panel('Coffee • base',p+.045*Z,.552,.426,.054,kiln,.041,.005,teal,n=4)
    panel('Coffee • trunk',p-.120*Y+.247*Z,.542,.181,.384,kiln,.037,.007,teal,n=4)
    panel('Coffee • splash',p-.025*Y+.195*Z,.456,.226,.012,steel,.027,.003,plain,Q(X,-pi/2),n=4)
    box('Coffee • tray shadow',p+V((0,.091,.074)),(.484,.196,.01),dark,bevel=.002)
    for k in range(20):
        box('Coffee • wire grate',p+V(((k-9.5)*.0235,.09,.081)),(.013,.19,.007),steel,bevel=.0016)
    panel('Coffee • dome',p+V((0,0,.367)),.56,.402,.145,kiln,.048,.018,teal,n=4)
    panel('Coffee • guard',p+V((0,-.02,.438)),.529,.348,.016,steel,.041,.004,n=4)
    for d in [-1,1]:
        q=p+V((d*.169,.105,.289))
        lathe('Coffee • brew',q,[(.024,-.04),(.026,-.03),(.048,-.026),(.052,-.015),(.051,.015)],steel,18)
        lathe('Coffee • spout',q,[(.008,-.061),(.012,-.06),(.012,-.034)],brass,14)
        q=p+V((d*.169,.201,.362))
        tube('Coffee • controls',[q+Y*t for t in [-.002,.009,.012,.028,.033]],[.036,.038,.034,.033,.027],brass,22)
        tube('Coffee • selector',[q+Y*.032,q+Y*.036],.026,dark,18)
        box('Coffee • notch',q+V((0,.036,.014)),(.004,.003,.014),brass)
        c=p+V((d*.167,.105,.0844))
        lathe('Coffee • cup',c,[(.035,0),(.035,.004),(.046,.023),(.05,.07),(.049,.08),(.043,.080),(.041,.071),(.037,.029)],kiln,18,white)
        tube('Coffee • ear',[c+V((d*(.042+.022*sin(pi*i/7)),0,.042+.023*cos(pi*i/7))) for i in range(8)],.004,kiln,7,white)
        # two small upside-down cups on the warming shelf
        c=p+V((d*.084,-.023,.446))
        lathe('Coffee • top cup',c,[(.041,0),(.041,.012),(.039,.047),(.028,.062),(.029,.068)],kiln,18,white)
        tube('Coffee • ear',[c+V((d*(.036+.022*sin(pi*i/7)),0,.03+.018*cos(pi*i/7))) for i in range(8)],.004,kiln,7,white)
    gauge(p+Y*.20+Z*.365)
    box('Coffee • bezel',p+V((0,-.0134,.183)),(.182,.013,.081),brass,bevel=.003)
    artcard('Coffee • Luna',p+V((0,-.0066,.183)),.174,.074,wood,stamp)
    tube('Coffee • frother',[p+V((x,y,z)) for x,y,z in [(-.223,.176,.303),(-.240,.202,.278),(-.255,.203,.159),(-.248,.195,.119)]],.006,steel,9)
    # Grinder
    t=V((2.978,2.862,.93))
    panel('Grinder • base',t+Z*.017,.206,.294,.034,dark,.03,.003,n=3)
    panel('Grinder • body',t+Z*.153-Y*.051,.15,.163,.261,kiln,.036,.004,glaze,n=4)
    lathe('Grinder • mill',t-Y*.051,[(.048,.279),(.061,.306),(.089,.389),(.09,.408)],wood,24,bark)
    lathe('Grinder • top',t-Y*.051,[(.091,.407),(.095,.411),(.094,.419),(.054,.424)],brass,24)
    lathe('Grinder • jar',t+Y*.09,[(.049,.034),(.054,.038),(.055,.122),(.059,.128),(.052,.129)],steel,20)
    tube('Grinder • neck',[t+Z*.22,t+Z*.205+Y*.086,t+Z*.17+Y*.09],[.028,.018,.016],steel,10)
    t=V((3.303,2.852,.93))
    lathe('Coffee • tin',t,[(.084,0),(.091,.009),(.091,.179),(.088,.218)],kiln,26,blue)
    lathe('Coffee • tin lid',t,[(.091,.211),(.095,.216),(.094,.23),(.034,.235)],wood,24,bark)
    lathe('Coffee • pull',t,[(.016,.234),(.012,.245),(.017,.251),(.013,.258)],brass,14)
brewer()

