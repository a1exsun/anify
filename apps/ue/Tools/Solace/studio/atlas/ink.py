"""Windward • bay entrance, aerial hydrography and a celestial globe."""
import sys
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def letter(x,y,t,s,c):
    d.text(pt(x,y),t,fill=c,font=ImageFont.truetype('/System/Library/Fonts/Supplemental/Georgia Italic.ttf',4*s),anchor='mm')
def stamp(x,y,w,h):
    a=np.asarray(im.resize((w,h),Image.Resampling.LANCZOS)).astype(float)
    save(x,y,a+rnd.normal(size=(h,w,1))*3.7)
pen(992,560,'#194458')
def shorepoly(pts,style=1):
    def mid(a,b):
        x,y=a;u,v=b
        l=math.hypot(x-u,y-v)
        if l<4:return [a]
        c=((x+u)/2+rng.uniform(-.217,.217)*l,(y+v)/2+rng.uniform(-.213,.213)*l)
        return mid(a,c)+mid(c,b)
    path=[]
    for i,a in enumerate(pts):path+=mid(a,pts[(i+1)%len(pts)])
    for w,c in [(64,'#215169'),(41,'#266978'),(24,'#3b7e83'),(10,'#84ae9e'),(4,'#ebc685')]:
        draw(path+[path[0]],c,w)
    paint(path,'#bcb48b' if style else '#8fa383')
for p in [[(-100,-100),(417,-72),(493,13),(377,64),(436,91),(408,116),(319,151),(351,198),(306,240),(191,177),(183,214),(98,175),(62,231),(-70,274)],[(766,569),(773,464),(693,417),(720,359),(868,293),(840,243),(921,216),(981,184),(1129,83),(1192,793)],[(139,620),(92,496),(146,398),(202,421),(259,378),(320,387),(384,477),(474,431),(456,522),(524,553),(470,652)]]:shorepoly(p)
for j in range(24):
    x=rng.uniform(372,761);y=362-.51*(x-372)+rng.uniform(-49,47)
    l=rng.uniform(5,26)
    shorepoly([(x+l*cos(tau*i/9),y+.52*l*sin(tau*i/9)) for i in range(9)],0)
for i in range(19):
    xx=50*i+43
    draw([(xx,14),(xx,546)],'#548687',.49)
for i in range(11):
    yy=50*i+30
    draw([(14,yy),(978,yy)],'#548687',.48)
for x,y,n in [(205,78,41),(298,479,25),(881,443,27)]:
    for i in range(n):
        a=rng.uniform(x-89,x+88);b=rng.uniform(y-42,y+41);r=rng.uniform(4,15)
        paint([(a-r,b+3),(a,b-r),(a+r,b+3)],'#617b5d')
        paint([(a-r,b+3),(a,b-r),(a-r*.24,b-r*.28)],'#e7dcaf')
def chart(x,y,n):
    for r in [50,68,74]:
        d.ellipse([pt(x-r,y-r),pt(x+r,y+r)],outline=ash,width=4)
    for i in range(16):
        t=tau*i/16
        p=lambda r,a:(x+r*cos(a),y+r*sin(a))
        r=79 if i%4==0 else 45 if i%2==0 else 24
        paint([p(13,t-.21),p(r,t),p(13,t+.21)],ivory)
        paint([p(13,t-.21),p(r,t),p(7,t)],peel)
    ellipse(x,y,10,10,lemon);letter(x,y-89,'N',14,ivory)
chart(854,118,1)
for i,(x,y) in enumerate([(128,211),(123,315),(188,370),(356,286),(593,374),(794,276),(614,116)]):
    ellipse(x,y,4,4,light)
    for j in range(4):draw([(x,y),(x+570*cos(tau*j/4+.48),y+570*sin(tau*j/4+.48))],ash,.5)
for x,y,t in [(223,132,'North Head'),(310,532,'Helm Ridge'),(868,503,'Coral Banks'),(469,69,'Outer Sound'),(206,311,'Blue Harbour'),(691,291,'South Pass'),(560,463,'Westhaven')]:
    letter(x,y,t,14,ivory if x in [469,206,691,560] else navy)
box(451,106,286,86,navy)
for margin in [0,6]:
    d.rectangle([pt(451+margin,106+margin),pt(737-margin,192-margin)],outline=light,width=4)
gold(594,139,'WINDWARD',30,ivory);gold(594,170,'S U R V E Y    •    P L A T E   0 4',11,light)
for i in [6,13]:
    d.rectangle([pt(i,i),pt(992-i,560-i)],outline=ivory,width=6)
stamp(0,0,992,560)
pen(544,272,'#205565')
for j in range(3):
    for i in range(6):
        xx=47+i*87+rng.uniform(-24,24);yy=j*69+65+rng.uniform(-25,25)
        r=rng.uniform(9,48)
        p=[]
        for k in range(48):
            a=tau*k/48
            w=r*(.78+.15*sin(a*5+j)+.16*cos(7*a+i)+rng.random()*.26)
            p.append((xx+cos(a)*w,yy+sin(a)*w*.7))
        paint(p,'#c7ad74')
for j in range(16):draw([(j*34,0),(j*34,272)],mint,.7)
for j in range(8):draw([(0,j*34),(544,j*34)],mint,.7)
stamp(0,592,544,272)
field(416,400)
a=v+.043*noise(6,4)+.012*noise(12,16)
save(576,592,pigment([51,32,17],[176,99,50],.57+.11*np.cos(184*a)+.14*noise(3,211)+.05*noise(57,206)))
field(256,96)
save(0,896,pigment([120,85,48],[229,205,157],.85+.084*noise(31,85)+.064*noise(102,35)))
field(256,96)
save(288,896,pigment([15,41,48],[82,148,112],.48+.043*noise(5,12)+.042*noise(88,54)))
Image.fromarray(atlas).save(out/'T_SolaceS9Windward.png')
