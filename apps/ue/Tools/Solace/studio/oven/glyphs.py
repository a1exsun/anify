"""Small enamel fascia with a two-colour segmented timer, mode and temperature scales."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
atlas=np.zeros((256,512,3),np.uint8)
ink='#142323';line='#dfd3b6';amber='#ffb354';warm='#ffe0a1'
def output(x,y,w,h):
    save(x,y,np.asarray(im.resize((w,h),Image.Resampling.LANCZOS)).astype(float))
pen(480,112,ink)
for y in range(112):
    glow=math.exp(-((y-32)/32)**2)
    draw([(0,y),(480,y)],tuple(int(c+glow*6) for c in (12,25,29)),1)
seg=[(0,0,35,0),(37,2,37,34),(37,39,37,71),(0,73,35,73),(-2,39,-2,71),(-2,2,-2,34),(0,36.5,35,36.5)]
def digit(x,n):
    for j,(a,b,c,e) in enumerate(seg):
        tint=warm if j in n else '#1b3132'
        draw([(x+a,19+b),(x+c,19+e)],tint,7)
for i,r in enumerate([[1,2],[0,1,2,3,4,5],[0,5,6,2,3],[0,1,2,3,4,5]]):digit(126+56*i+(24 if i>=2 else 0),r)
for y in [38,72]:ellipse(240,y,5,5,amber)
ellipse(56,56,31,31,amber);ellipse(56,56,27,27,ink)
for k in range(4):
    a=k*tau/4
    paint([(56+r*sin(a+t),56+r*cos(a+t)) for r,t in [(2,0),(9,-.15),(17,-.04),(22,.32),(22,.75),(20,1.08),(17,1.21),(13,1.13),(11,.78),(8,.58)]],amber)
ellipse(56,56,4,4,amber)
for y in (48,64):draw([(397,y),(433,y)],line,4)
draw([(415,30),(415,57)],line,4)
draw([(396,85),(434,85)],line,4)
output(0,0,480,112)
# brushed metal background
pen(480,80,'#918d83')
for j in range(320):
    t=round(152+12*cos(j/139)+rng.uniform(-15,15))
    d.line([(0,j),(1919,j)],(t+4,t+3,t+1))
for k in [66,414]:
    for i in range(-4,5):
        a=i*.53
        r=34
        draw([(k+m*sin(a),40-m*cos(a)) for m in (29,r)],ink,2)
    ellipse(k,40,26,26,'#302d28')
for x in [13,467]:
    ellipse(x,40,5,5,ink);ellipse(x,40,3.5,3.5,'#e3d1a0')
    draw([(x-2,42),(x+2,38)],ink,1)
output(0,144,480,80)
Image.fromarray(atlas).save(out/'T_SolaceS9Enamel.png',optimize=True)

