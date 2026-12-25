"""Lagoon | a soaking bath with rolled lip, enamel foot, caddy, print, cloth and reading corner."""
import sys,numpy as np
from pathlib import Path
out=Path(__file__).resolve().parent
sys.path.insert(0,str(out.parent))
from porcelain import *
group('Lagoon')
tex=out/'T_SolaceS9Koi.png'
m=material('MI_S9Koi',rough=.56,texture=tex)
cloth=material('MI_S9KoiCloth',rough=.85,texture=tex,dual=True)
pond=sprite(0,0,992,480);cover=sprite(512,512,288,352);label=sprite(832,512,160,352)
cedar=sprite(512,896,480,96)
turn=Q(Z,pi)
def hull(name,p,profile,mat,uv,n=64,cap=True):
    def power(x):return math.copysign(abs(x)**.83,x)
    rows=[[V(p)+V((a*power(cos(t)),b*power(sin(t)),z)) for t in [tau*i/n for i in range(n)]] for a,b,z in profile]
    return rings(name,rows,mat,uv,unwrap(profile),cap=cap)
o=(11.65,13.93,0)
hull('Foot',o,[(.708,.288,.006),(.731,.30,.011),(.733,.305,.046),(.721,.303,.052)],glaze,jade)
hull('Reveal',o,[(.729,.301,.029),(.736,.307,.033),(.737,.307,.044),(.73,.303,.046)],g,plain,cap=False)
hull('Bath',o,[(.717,.282,.041),(.75,.305,.044),(.798,.337,.052),(.833,.354,.068),(.884,.38,.134),(.962,.445,.351),(1.009,.478,.535),(1.023,.493,.60),(1.026,.495,.611),(1.022,.492,.617)],glaze,jade)
hull('Lip',o,[(1.006,.476,.598),(1.036,.501,.603),(1.041,.502,.614),(1.041,.502,.627),(1.033,.497,.637),(1.022,.491,.64),(.996,.475,.64),(.98,.458,.629),(.971,.451,.612),(.959,.441,.539),(.904,.403,.368),(.84,.342,.247),(.781,.302,.175),(.698,.258,.134),(.529,.17,.12),(.23,.087,.12)],glaze,bone)
hull('Edge',o,[(1.023,.49,.583),(1.029,.497,.592),(1.030,.498,.604),(1.024,.494,.607)],g,plain,cap=False)
# Top surfaces on bottom and outside shells must not seal the basin.
import bmesh
for ob,index in [('Bath',-1),('Lip',-2)]:
    me=bpy.data.objects[ob].data
    bm=bmesh.new();bm.from_mesh(me);bm.faces.ensure_lookup_table()
    bm.faces.remove(bm.faces[index]);bm.to_mesh(me);bm.free();me.update()
lathe('Waste',(11.65,13.93,.12),[(.055,0),(.055,.004),(.046,.005),(.042,.003),(.039,.008),(.033,.009)],g,28)
p=V((12.578,13.445,.006))
lathe('Riser',p,[(.079,0),(.081,.008),(.079,.032),(.07,.038),(.05,.043),(.036,.06),(.029,.073),(.028,.729),(.036,.74),(.036,.81),(.029,.818),(.028,.835)],g,32)
v=V((-.51,.86,0)).normalized()
path=[p+.829*Z,p+.878*Z]+[p+Z*(.88+.064*sin(t))+.064*(1-cos(t))*v for t in np.linspace(.11,pi/2,8)]
path+=[p+.944*Z+v*.329]+[p+Z*(.90+.044*cos(t))+v*(.33+.044*sin(t)) for t in np.linspace(.16,pi/2,7)]+[p+.82*Z+.374*v]
tube('Filler',path,.028,g,16)
lathe('Aerator',path[-1],[(.019,-.015),(.03,-.01),(.031,.016),(.029,.021)],g,18)
tube('Mixer',[p+.778*Z,p+.778*Z+.064*X],.027,g,16)
tube('Lever',[p+.778*Z+.059*X,p+.803*Z+.070*X,p+.889*Z+.103*X],.009,g,10)
for sign in (-1,1):
    for xoff in (-.101,.101):
        x0=11.135+xoff
        y0=13.93+sign*.483*(1-(abs(x0-11.65)/1.009)**(2/.83))**(.83/2)
        box('Rubber pad',(x0,y0,.643),(.046,.028,.0062),body,deep,bevel=.001)
        box('Caddy foot',(x0,y0,.653),(.095,.055,.0144),m,cedar,bevel=.002)
for i in range(6):
    box('Caddy',(11.135+(i-2.5)*.049,13.93,.671),(.043,1.033,.022),m,lambda u,v:cedar(v,u),bevel=.003)
for y in (13.431,14.429):
    box('Caddy end',(11.135,y,.691),(.30,.034,.026),m,cedar,bevel=.003)
q=Q(Z,-.12)
for z,w,d,h,mat,uv in [(.684,.192,.238,.004,body,rust),(.695,.185,.226,.018,body,bone),(.706,.192,.238,.004,m,lambda u,v:cover(1-u,v))]:
    panel('Iris',(11.137,13.848,z),w,d,h,mat,.003,.0007,uv,q,n=2,side=rust if mat==body else cedar)
box('Binding',V((11.137,13.848,.695))+q@X*.092,(.009,.235,.022),body,rust,q,.002)
roundtop('Saucer',(11.14,14.185,.682),[(.072,0),(.104,.017),(.11,.032),(.105,.035),(.095,.024),(.063,.009)],glaze,30,lotus,bone)
for x,z,r,uv in [(0,.6906,.049,moss),(.004,.7316,.037,jade),(-.003,.7625,.027,honey)]:
    lathe('Pebble',(11.14+x,14.185,z),[(r*a,r*b) for a,b in [(.47,0),(.95,.22),(1,.47),(.88,.66),(.51,.839)]],glaze,16,uv)
# Chamfered framed print against solid wall.
box('Frame',(11.645,14.565,1.846),(1.48,.058,.781),body,deep,bevel=.006)
box('Mat board',(11.645,14.530,1.846),(1.417,.014,.724),body,bone,bevel=.002)
box('Gilt filet',(11.645,14.521,1.846),(1.348,.007,.658),g,bevel=.002)
artcard('The long pool',(11.645,14.5171,1.846),1.334,.646,m,pond,turn)
panel('BathShelf',(11.70,14.497,1.173),1.844,.195,.046,glaze,.022,.005,stone)
for x in (10.907,12.365):
    box('Shelf back',(x,14.58,1.071),(.031,.031,.172),g,bevel=.004)
    tube('Brace',[(x,14.58,1.022),(x,14.43,1.149),(x,14.58,1.149)],.009,g,8)
def vessel(x,z,r,h,uv):
    p=V((x,14.492,z))
    lathe('Apothecary',p,[(r*.86,0),(r,.006),(r,h*.83),(r*.89,h*.86),(.8*r,h*.89),(.8*r,h)],glaze,24,uv)
    lathe('Cork',p,[(r*.85,h-.006),(r*.87,h-.004),(r*.86,h+.023),(r*.80,h+.026)],body,24,honey)
    vs=[];st=[];fs=[]
    for j in range(2):
        for i in range(9):
            a=1.34*(i/8-.5)
            vs.append(p+V((-(r+.00056)*sin(a),-(r+.00056)*cos(a),h*(.118+.6*j))))
            st.append(label(i/8,j))
            if i*j:fs.append((i-1,i,i+9,i+8))
    # +u goes toward -X viewed from -Y, use outward -Y.
    mesh('Bath salt',vs,[f[::-1] for f in fs],st,m)
vessel(11.03,1.196,.069,.229,jade)
vessel(11.213,1.196,.058,.156,rust)
for x,h in [(12.093,.089),(12.316,.162),(12.466,.122)]:
    p=V((x,14.489,1.196))
    lathe('Candle',p,[(.051,0),(.057,.008),(.057,h),(.054,h+.004),(.052,h-.014)],glaze,20,bone)
    tube('Wick',[p+Z*(h-.015),p+Z*(h+.004)],.003,body,6,deep)
# Cloth solved with a cylindrical collision proxy. Preserve all rows around tight bend.
tube('Bar',[(10.321,y,1.341) for y in (12.52,13.45)],.0216,g,28)
for y in (12.526,13.446):
    tube('Anchor',[(x,y,1.341) for x in (10.223,10.234,10.239,10.24,10.321)], [.041,.041,.03,.014,.014],g,18)
p=np.load(out/'relaxed'/'both210.npy')
v=p[:,:,:,[0,2]]-[10.321,1.341]
r=np.linalg.norm(v,axis=3,keepdims=True)
p[:,:,:,[0,2]]+=[1,1]*v*(.02182/r-1)*np.clip((.028-r)/.003,0,1)
jj=sorted(set(range(0,99,2))|set(range(43,56)))
for side in (0,1):
    vs=[];fs=[];st=[]
    tow=sprite(256*side,512,224,480)
    for j,row in enumerate(jj):
        for i in range(17):
            vs.append(p[side,row,2*i])
            st.append(tow(1-i/16,1-row/98))
            if i*j:
                k=j*17+i;fs.append((k-18,k-1,k,k-17))
    mesh('Pool towel',vs,fs,st,cloth)
    for row in (0,98):
        tube('Hemming',p[side,row,::2].tolist(),.0022,body,5,deep if side else bone)
save(out,'Lagoon')
if '--preview' in sys.argv:
    studio((11.65,13.92,1.2),1.37)
    photo(out/'lagoon.png',(12.359,10.517,1.732),(11.598,13.92,1.18),39,(886,814),14)
    photo(out/'pool.png',(11.867,12.476,1.568),(11.475,13.865,.6),44,(807,658),14)

