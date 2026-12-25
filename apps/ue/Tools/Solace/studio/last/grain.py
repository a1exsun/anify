"""Scored walnut, marquetry, pebble-grain leather and a travel archive."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
def finish(a,b,amount=5):
    w,h=im.width//4,im.height//4
    field(w,h)
    save(a,b,np.asarray(im.resize((w,h),Image.Resampling.LANCZOS))+(amount*(noise(w,h)+.44*noise(49,26)))[...,None])
# Quartersawn heartwood and rotated crown cut
field(992,320)
p=v+.028*np.sin(u*6+v*3)+.02*noise(4,5)
m=noise(4,62)*.088+noise(40,245)*.055+noise(417,288)*.039
a=.49+.085*np.cos(53*p)+.079*np.sin(107*p)+m+.086*noise(6,13)
for j in range(10):
    ang=.017*j
    q=np.abs(p-.56+ang)-.11*(u-.56)**2*5-.01*np.sin(u*12+j)
    a-=.14*np.exp(-np.square(q*192))
save(0,0,pigment([78,46,32],[181,120,74],a))
# Embossed door: outer ebony frame, interior rays and cast brass seed.
pen(288,640,'#214341')
for j in range(64):
    a=pi*j/48
    draw([(144,461),(144+528*cos(a),461-528*sin(a))],'#34574e',3)
for j in (11,15):draw([(j,j),(288-j,j),(288-j,640-j),(j,640-j),(j,j)],'#b89253',1.3)
def fan(c,b,s,n):
    for i in range(n):
        a=(i-(n-1)*.5)*.193
        length=s*(1-.275*abs(sin(a)))
        def P(k,g=0):
            return (c+k*length*sin(a)+g*length*cos(a),b-k*length*cos(a)+g*length*sin(a))
        paint([P(.16),P(.78,.055),P(1),P(.79,-.055)],'#719078' if i%2 else '#547864')
        draw([P(.04),P(1)],'#e3ba77',1.45)
    ellipse(c,b,.11*s,.11*s,'#c89451')
    ellipse(c,b,.078*s,.078*s,'#26423e')
fan(144,476,156,13)
for k in range(4):
    r=103-9*k
    d.arc([pt(144-r,151-r),pt(144+r,151+r)],180,360,fill='#d4ac65',width=6)
    for side in (-1,1):
        x=144+side*r;draw([(x,151),(x,255-10*k)],'#d4ac65',1.5)
        ellipse(x,255-10*k,2.5,2.5,'#dbab62')
for a in range(8):ellipse(144,111+25*a,6 if a!=4 else 11,6 if a!=4 else 11,'#bc9056')
finish(0,352,3)
colors=['#dccca6','#d69950','#a0472b','#45302a','#212322','#396f66','#82999c','#ca7256','#25354a','#865632','#b7a686','#eedfbf']
for j,bg in enumerate(colors):
    field(144,128)
    c=np.array(list(bytes.fromhex(bg[1:])))
    grain=noise(103,117)+.76*noise(137,78)
    if j in (3,4,8,9):grain+=.44*noise(9,15)
    h=c+((np.roll(grain,1,axis=1)-grain)*3.65+noise(57,42)*2.15+noise(19,16)*2.1+4.7*np.cos(5*u*v))[...,None]
    save(320+j%4*176,352+j//4*160,h)
for j,(txt,ink,bg) in enumerate([('PORT','#743829','#d6bd8a'),('CAPE','#ded1ab','#294e4f'),('ISLE','#ffe5be','#b85536')]):
    pen(192,160,bg)
    for n in [6,10]:draw([(n,n),(192-n,n),(192-n,160-n),(n,160-n),(n,n)],ink,1.5)
    gold(96,38,'S T U D I O    0'+str(j+1),13,ink)
    gold(96,89,txt,39,ink)
    draw([(59,117),(133,117)],ink,1.4)
    gold(96,132,'S O L A C E',12,ink)
    finish(320+224*j,832,3)
Image.fromarray(atlas).save(out/'T_SolaceS9Cordovan.png')

