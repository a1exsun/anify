from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def weave(x0,y0,amount):
    w,h=im.width//4,im.height//4
    field(w,h)
    tex=np.asarray(im.resize((w,h),Image.Resampling.LANCZOS))
    thread=noise(w,h)*.6+noise(w//2,h//7)*.55+noise(w//12,h//11)*.24+.7*np.sin(x*2)+.42*np.cos(y*2)
    save(x0,y0,tex+thread[:,:,None]*amount)
# Warm sand and aubergine rug, broken arches like the lines of a score
pen(672,672,'#675144')
for i,c in enumerate(['#693a2d','#c69064','#865037','#d5ae86','#d2b38d']):
    k=[4,12,14,22,30][i];box(k,k,672-2*k,672-2*k,c)
for x in range(29,654,28):
    for y in [18,654]:
        paint([(x-4,y),(x,y-4),(x+4,y),(x,y+4)],'#d7bf98')
        paint([(y,x-4),(y-4,x),(y,x+4),(y+4,x)],'#d7bf98')
for s in [-1,1]:
    p,q=336+144*s,336+36*s
    for i in range(8):
        r=59+13*i
        d.arc([pt(p-r,q-r),pt(p+r,q+r)],start=0 if s>0 else 180,end=180 if s>0 else 360,fill=['#b85c3a','#b87349','#b58251','#b38050'][i%4],width=17)
        for j in [-1,1]:draw([(p+j*r,q),(p+j*r,336-s*125)],'#b17a50',4)
    ellipse(p,q-114*s,38,38,'#97503b')
    ellipse(p,q-114*s,31,31,'#e0be90')
    paint([(p-17,q-114*s),(p,q-147*s),(p+17,q-114*s),(p,q-81*s)],'#915334')
    for i in range(18):
        paint([(p-15,91+i*26),(p,82+i*26),(p+15,91+i*26),(p,98+i*26)],'#c19a6d') if 255<91+i*26<424 else None
weave(0,0,9)
# Saddle-faded velvet, pile and fibres
field(288,672)
t=.43+.05*noise(22,31)+.025*noise(8,6)+.047*noise(177,96)+.047*noise(288,672)+.05*np.cos(704*u)
save(704,0,pigment([18,57,54],[95,144,114],t))
pen(288,288,'#182d3a')
for j in range(11):
    ellipse(144,141,118-j*10,118-j*10,[pine,'#142e39'][j%2])
for j in range(8):
    pts=[]
    for i in range(16):
        a=(i+j)*pi/8
        r=25 if (i%2) else 94
        pts.append((144+r*cos(a),142+r*sin(a)))
    if j in (0,1):paint(pts,ivory if j==0 else '#cc863d')
for j in range(8):
    a=j*pi/4
    ellipse(144+101*cos(a),142+101*sin(a),4,4,ivory)
ellipse(144,142,18,18,'#b04b2a')
weave(0,704,7.3)
pen(288,288,'#c18147')
for i in range(5):
    for j in [-1,1]:
        y=145+j*(84+i*8)
        draw([(x,y+7*sin(x/17)) for x in range(289)],ivory if i%2 else '#9a502b',2 if i%2 else 4)
for x in range(30,285,38):
    paint([(x-15,144),(x,90),(x+15,144),(x,196)],'#ac552e')
    ellipse(x,144,5,5,ivory)
weave(320,704,8)
field(352,168);t=.38+.09*noise(12,23)+.076*noise(345,110)+.096*noise(46,83)+.058*np.cos(221*v+.069*x+noise(6,7))
save(640,704,pigment([48,17,19],[147,72,41],t))
for i,c in enumerate([(143,93,41),(26,53,46),(185,152,104)]):
    field(96,88)
    save(640+128*i,904,np.array(c)+noise(63,46)[:,:,None]*7)
Image.fromarray(atlas).save(out/'T_SolaceS9Chamber.png')

