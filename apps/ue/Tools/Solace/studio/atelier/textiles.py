"""Weft, wool, block print and summer cotton for the wardrobe."""
from pathlib import Path
out=Path(__file__).resolve().parent
exec((out.parent/'paintbox.py').read_text())
for i,bg in enumerate(['#d5c9af','#2e4f67','#b15d3f','#316359','#c28c41','#83978b','#d5a198','#473936']):
    pen(224,480,bg)
    if i==0:
        for k in range(14):
            draw([(k*16+4,0),(k*16+4,480)],'#697781',2)
            draw([(k*16+8,0),(k*16+8,480)],'#82a0a9',1)
    if i in (1,5):
        a,b=('#243b4a','#829d9b') if i==1 else ('#6b7e75','#aebcac')
        for j in range(5):
            for k in [10,24]:
                x0=j*48+k
                draw([(x0,0),(x0,480)],a,7)
                draw([(x0+4,0),(x0+4,480)],b,1.4)
        for j in range(10):
            y0=j*54+12
            draw([(0,y0),(224,y0)],a,11)
            draw([(0,y0+8),(224,y0+8)],b,1.7)
    if i in (2,3,4):
        for j in range(2):
            for k in range(28):
                x0=k*8+4
                y0=444+j*17
                paint([(x0,y0-4),(x0-4,y0),(x0,y0+4),(x0+4,y0)],'#ead2a4')
        draw([(0,432),(224,432)],'#cda377',2)
    if i in (3,6):
        for j in range(12):
            for k in range(6):
                p0=k*41+16*(j%2);p1=j*39
                if p1>418:continue
                for a in range(5):
                    b=a*2*pi/5+.08*j
                    r=4.82
                    paint([(p0,p1),(p0+r*cos(b-.6),p1+r*sin(b-.6)),(p0+r*2*cos(b),p1+r*2*sin(b)),(p0+r*cos(b+.6),p1+r*sin(b+.6))],'#d48353' if i==3 else '#954631')
                ellipse(p0,p1,2.9,2.9,'#f9d8a8')
    if i==7:
        for x0 in range(4,224,8):draw([(x0,0),(x0,480)],'#694f45',2.2)
    field(224,480)
    c=np.asarray(im.resize((224,480),Image.Resampling.LANCZOS))
    warp=noise(224,5)+noise(9,480)+.33*noise(6,12)
    cloth=warp*1.9+noise(224,480)*5+np.cos(.9*x+y*2.91)*2.6
    save(i%4*256,i//4*512,c+cloth[...,None])
Image.fromarray(atlas).save(out/'T_SolaceS9Bias.png')

