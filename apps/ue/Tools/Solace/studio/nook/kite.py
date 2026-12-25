from pathlib import Path
root=Path(__file__).resolve().parent
exec((root.parent/'paintbox.py').read_text())
field(352,992)
pen(352,992,'#28716c')
for i in range(8):
    xx=i*44+15
    draw([(xx,0),(xx,992)],'#337b71',4)
    for j in range(18):
        yy=j*57+(23 if i%2 else 0)
        paint([(xx-6,yy),(xx,yy-11),(xx+6,yy),(xx,yy+11)],'#448279')
for x0 in [10,342]:
    for s,w,c in [(0,13,navy),(0,8,'#a4794e'),(0,4,'#ebc176')]:
        draw([(x0+s,0),(x0+s,992)],c,w)
for y0 in [31,937,963]:
    box(0,y0,352,8,navy);box(0,y0+2,352,4,'#eabd6f')
def thread():
    c=np.asarray(im.resize((x.shape[1],x.shape[0]),Image.Resampling.LANCZOS)).astype(float)
    return c+(7*noise(x.shape[1],x.shape[0])+5*np.cos(x*2.72)+3.5*np.sin(y*2.45)+2.1*noise(68,11))[...,None]
save(0,0,thread())
for i in range(2):
    field(288,288)
    pen(288,288,[ivory,navy][i])
    for j in range(16):
        a=tau*j/16
        draw([(144+r*cos(a),144+r*sin(a)) for r in (98,113)],mint if i else lemon,4)
    ellipse(144,144,94,94,'#d98b42')
    ellipse(144,144,86,86,pine if not i else '#f6dc9e')
    if not i:
        for n in range(4):
            y0=156+12*n
            draw([(144+x0,y0+3*sin(.16*x0)) for x0 in range(-66,67)],'#b1bf95',3.3)
        paint([(90,142),(76,120),(101,128),(137,107),(189,107),(168,128),(135,138),(155,152),(211,149),(164,169),(120,143)],ivory)
        paint([(138,139),(177,135),(157,142)],lemon)
        ellipse(129,132,3,3,navy)
    else:
        for yy in [151,164,177]:
            draw([(144+x0,yy+3*cos(.11*x0)) for x0 in range(-53,54)],mint,3)
        paint([(129,121),(143,102),(160,121),(160,126),(129,126)],navy)
        box(135,127,19,13,peel)
        paint([(128,140),(159,140),(172,181),(116,181)],navy)
        paint([(126,147),(163,147),(167,159),(122,159)],ivory)
        paint([(132,130),(72,118),(72,147)],'#fff9d9')
        box(113,177,62,9,pine)
    save(384+i*320,0,thread())
field(608,224)
c=pigment((175,84,31),(245,185,93),.53+.07*noise(137,5)+.12*noise(20,60))
save(384,320,c+(7*noise(608,224)+4*np.cos(x*2)+3*np.sin(y*2.8))[...,None])
field(608,416)
pen(608,416,'#e6c798')
for k in (0,1):
    for i,c in enumerate([navy,navy,mint,pine,pine]):
        box(0,(406-i*8) if k else (i*8),608,8,c)
    for j in range(24):
        x0=608/24*j+12.5
        y0=[24,392][k]
        paint([(x0,y0-11),(x0+9,y0),(x0,y0+11),(x0-9,y0)],lemon if j%2 else ivory)
for j in range(6):
    x0=608/6*j+50.67
    for t in [-1,1]:
        for h in [0,29,58]:
            yy=208+t*(64+h)
            draw([(x0-52,yy+22*t),(x0,yy-18*t),(x0+52,yy+22*t)],(navy if j%2 else pine) if h!=29 else '#ab552e',7.1)
        paint([(x0-20,208),(x0,208+t*30),(x0+20,208)],'#c26d3d')
    ellipse(x0,208,8,8,pine)
save(384,576,thread())
Image.fromarray(atlas).save(root/'T_SolaceS9Kite.png')

