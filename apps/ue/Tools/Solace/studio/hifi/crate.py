"""Split reed fronts, kumiko mesh, jacket art, VU meters and radial vinyl."""
from pathlib import Path
import sys
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def finish(x0,y0):
    w,h=im.size[0]//4,im.size[1]//4
    save(x0,y0,np.asarray(im.resize((w,h),Image.Resampling.LANCZOS))+rnd.normal(size=(h,w,1))*2.7)
col=['#142938','#193e39','#b55531']
for index,title in enumerate(['O C E A N   /   V I E W','H E A D L A N D','S U N    S E T S']):
    pen(304,304,col[index])
    if index==0:
        for i in range(53):ellipse(rng.randrange(12,287),rng.randrange(16,181),1,1,ash)
        ellipse(95,102,48,48,ivory)
        for k in range(4):
            a=173+k*18
            paint([(x,a+20*sin(x*.018+2*k)-8*cos(x*.051)) for x in range(-4,311,2)]+[(320,310),(-2,310)],[ash,mint,pine,navy][k])
        for j in range(64):
            x,y=rng.uniform(50,139),rng.uniform(159,248)
            draw([(x,y),(x+rng.uniform(2,18),y)],lemon,.9)
        draw([(199,131),(199,204)],brick,2)
        paint([(195,137),(151,192),(195,190)],ivory)
        paint([(203,159),(227,191),(203,189)],lemon)
        paint([(146,198),(235,194),(223,205),(160,208)],col[0])
    elif index==1:
        for j in range(11):
            r=12+j*10.5
            d.ellipse([pt(165-r,152-r),pt(165+r,152+r)],outline='#d9ab55',width=10)
        paint([(0,151),(43,153),(60,165),(101,165),(133,188),(155,202),(304,204),(304,304),(0,304)],'#17252f')
        for j in range(8):draw([(j*23,192+j*9),(290,215+j*9)],mint,.8)
        for j in range(6):
            y=65+j*16; w=12+j*1.45
            paint([(88-w,y+16),(88+w,y+16),(90+w,y),(86-w,y)],[ivory,brick][j%2])
        box(74,59,28,8,navy);box(80,45,16,14,light)
        paint([(73,45),(102,45),(88,32)],ivory)
        paint([(96,50),(300,31),(300,68)],light)
        for j in range(5):draw([(160+j*17,94+9*sin(j)),(165+j*17,98+9*sin(j)),(169+j*17,93+9*sin(j))],ivory,2)
    else:
        ellipse(192,139,94,94,lemon)
        for j in range(7):draw([(68,140+j*13),(302,140+j*13)],col[2],2+j)
        for j in range(14):
            a=j*22;h=rng.randrange(40,123)
            box(a,277-h,24,h,navy);box(a+7,268-h,9,9,navy)
            for z in range(0,h-31,13):
                for k in range(2):
                    if rng.random()<.37:box(a+k*8+5,284-h+z,4,6,light)
        paint([(0,282),(304,223),(304,310),(0,310)],'#162433')
    box(0,254,304,50,col[index]);gold(152,270,title,16,ivory);gold(152,290,'T H E   B A Y    •    V O L . 0 '+str(index+1),7,ash)
    finish(336*index,0)
# Lacquer grain, thinning grooves and highlights fan out relative to the spindle.
field(352,352)
r=np.hypot(u-.5,v-.5)
a=np.arctan2(v-.5,u-.5)
t=.1+.16*np.sin(r*452)**2+.25*np.cos(a*2)**10+.12*np.cos(a*2+1)**34+.02*noise(64,70)
for m in [.14,.194,.22,.31,.37,.42,.475,.489]:t[abs(r-m)<.003]*=.26
save(0,336,pigment([9,10,15],[76,90,99],t))
field(320,352)
phase=u+.012*noise(5,4)+.006*noise(1,14)
shade=.62+.09*np.cos(200*phase)+.059*noise(223,14)+.102*noise(71,7)+.081*noise(18,4)
save(384,336,pigment([23,8,6],[153,89,55],shade))
field(256,352)
weave=(.12*np.cos(67*pi*u)+.18*np.cos(102*pi*v)+.08*np.cos(48*pi*(u+v)))
save(736,336,pigment([56,29,14],[196,159,103],.55+weave+.063*noise(122,170)))
for j in range(2):
    pen(224,128,'#e09e48')
    for i in range(17):
        t=.98+i*.074
        def C(r):return 112-r*cos(t),171-r*sin(t)
        draw([C(131 if i%4==0 else 123),C(116)],brick if i>12 else '#321c19',2)
        if i%4==0:gold(*C(144),['-20','-10','-5','0','+3'][i//4],11,navy)
    t=1.55+.17*j;gold(110,99,'V U',21,navy);draw([C(40),C(136)],'#802c15',3)
    finish(256*j,720)
for k,c in enumerate([lemon,pine,brick]):
    pen(128,128,c)
    for i in range(2):d.ellipse([pt(3+i*4,3+i*4),pt(125-i*4,125-i*4)],outline=ivory,width=4)
    gold(64,36,['OCEAN','HEADLAND','SUN SETS'][k],11,ivory);gold(64,88,'B A Y   C L U B',8,ivory)
    ellipse(64,64,4,4,col[0])
    finish(512+k*160,720)
for j,rgb in enumerate([(22,23,26),(60,66,63),(174,164,136),(146,55,36),(34,68,64),(211,154,64),(190,178,153),(94,47,36)]):
    field(96,112)
    save(128*j,880,np.array(rgb)+(noise(81,26)*4)[:,:,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Jukebox.png')

