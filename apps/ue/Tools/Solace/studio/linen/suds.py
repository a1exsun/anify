"""Laundry label, palm weave and an assortment of hand towels."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
teal='#335751';cream='#efe3bd';ocean='#24475a';ochre='#cd803c'
def finish(x0,y0):
    w,h=im.width//4,im.height//4;field(w,h)
    b=np.array(im.resize((w,h),Image.Resampling.LANCZOS))
    save(x0,y0,b+(noise(w,h)*4+noise(w//3,h//3)*3+np.cos(x*2.4)+np.sin(y*2.5))[...,None])
for j,(bg,title,detail,c) in enumerate([(cream,'FOAM','LAUNDRY  ·  1 L',teal),(teal,'PEEL','SOFTENER',cream),('#b45b33','ZEST','CITRUS SOAP',cream)]):
    pen(288,320,bg)
    for k in [8,16]:draw([(k,k),(288-k,k),(288-k,320-k),(k,320-k),(k,k)],c,1.3)
    gold(144,66,title,52,c)
    if j==0:
        for i in range(4):
            draw([(56+k*3,141+20*i+7*sin(k*.24)) for k in range(60)],c,9)
    else:
        ellipse(144,169,64,64,ochre if j==1 else cream)
        for i in range(8):
            a=i*tau/8
            paint([(144,169),(144+60*cos(a),169+60*sin(a)),(144+60*cos(a+.07),169+60*sin(a+.07))],bg)
        ellipse(144,169,9,9,bg)
    gold(144,268,detail,23,c)
    finish(320*j,0)
field(992,160)
U=u*64;V=v*10
a=U%1;b=V%1
warp=np.mod(np.floor(U)+np.floor(V),2)==0
shine=np.where(warp,np.sin(pi*a)**.36*.83+.06*np.sin(pi*b),.06*np.sin(pi*a)+.91*np.sin(pi*b)**.37)
shine+=np.where(warp,np.sin(31*a),np.sin(31*b))*.04+noise(64,10)*.063+noise(992,160)*.03
save(0,352,pigment([65,28,20],[181,129,77],shine))
for j,(base,line) in enumerate([('#92a38a',teal),('#dccda9',ochre),('#4c7183',cream)]):
    pen(288,208,base)
    for k in [12,276]:
        box(k,0,3,208,line)
    for k in [16,31,174,189]:box(0,k,288,4,line)
    for x in range(10,288,18):
        for y in (25,182):ellipse(x,y,3,3,line)
    finish(j*320,544)
pen(608,208,'#dbcda7')
for i in range(19):
    x=16+i*32
    box(x-8,0,5,208,'#c4b793')
    for y in (20,63,110,153,195):
        paint([(x-9,y),(x,y-13),(x+9,y),(x,y+13)],teal if y>130 else '#8a9f87')
for y in [131,178,201]:box(0,y,608,5,teal)
finish(0,784)
for i,c in enumerate(([111,134,117],[63,88,86],[170,81,41],[227,209,173])):
    field(160,88)
    save(640+i%2*192,784+120*(i//2),np.array(c)+(noise(160,88)*3.1)[...,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Suds.png')

