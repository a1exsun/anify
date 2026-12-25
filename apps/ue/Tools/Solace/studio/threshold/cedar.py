from pathlib import Path
root=Path(__file__).resolve().parent
exec((root.parent/'paintbox.py').read_text())
def cut(p,q):
    w=.015*np.sin(q*12+p*2)+.004*np.cos(17*q+2*p)+.006*noise(7,6)
    a=p+w
    b=a+.037*np.sin(a*9+q*3)+.002*noise(42,10)
    cracks=np.power((np.cos(94*b)+1)*.5,5)
    pores=np.maximum(noise(110,14)-1.2,0)
    return np.clip(.53+.12*np.sin(12*a+5*q)+.05*np.sin(58*b)-.18*cracks-.074*pores+.046*noise(220,39)+.04*noise(32,7)+.023*noise(390,290),0,1)
field(480,992)
# Matched veneers, two opposed leaf cuts across a narrow junction line.
p=np.abs(u-.5)
q=v+p*.30
grain=cut(q*3.53,p*.86-v*.29)
grain+=.056*(np.floor(q*8)%2)-.051*(u<.5)-.197*((q*8)%1<.009)
c=pigment((63,37,31),(176,104,61),grain)
c*=1-.285*np.exp(-np.minimum.reduce([x,y,479-x,991-y])[...,None]/12)
save(0,0,c)
field(224,992)
c=pigment((63,30,22),(181,119,76),cut(u,v))
save(512,0,c)
field(224,480)
c=pigment((11,42,49),(44,110,102),.38*cut(u,v)+.29+.08*np.cos(3*u)+.04*noise(180,410))
save(768,0,c)
field(224,224)
weave=.48+.13*np.cos(x*2.05)+.11*np.cos(y*2.11)+.09*noise(128,128)+.12*noise(21,4)+.08*np.sin(y*.38)
c=pigment((123,50,23),(248,178,91),weave)
for i in range(4):
    d=np.abs(y-i*58-24)
    c[d<3]=(105,46,28)
    c[d<2]=(228,171,99)
save(768,512,c)
p=.39+.07*noise(180,210)+.1*noise(15,18)+.08*noise(8,3)
save(768,768,pigment((60,24,18),(199,95,56),p))
Image.fromarray(atlas).save(root/'T_SolaceS9Cedar.png')

