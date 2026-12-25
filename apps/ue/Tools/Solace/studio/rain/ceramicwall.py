from porcelain import *
def wall():
    xmin=15.;y0=9.635;y1=14.53;z0=.091;z1=2.735
    rng=random.Random(8143)
    box('Almond grout',(xmin-.0007,(y0+y1)*.5,(z0+z1)*.5),(.001,y1-y0,z1-z0),body,moss)
    vs=[];fs=[];st=[]
    for j in range(9):
        for i in range(32):
            a=y0+(y1-y0)*i/32+.0015;b=y0+(y1-y0)*(i+1)/32-.0015
            c=z0+(z1-z0)*j/9+.0015;d=z0+(z1-z0)*(j+1)/9-.0015
            xdepth=.0036+rng.uniform(-.00032,.00032)
            k=len(vs)
            cell=rng.randrange(12)
            if i and cell==prior:cell=(cell+2)%12
            prior=cell
            for e,h in [(0,.001),(.0038,xdepth)]:
                for u,v in [(0,0),(1,0),(1,1),(0,1)]:
                    vs.append((xmin-h,b-e-(b-a-2*e)*u,c+e+(d-c-2*e)*v))
                    st.append(slip((cell%6+.013+e*4+(.974-8*e)*u)/6,(cell//6+.009+e*3+(.982-6*e)*v)/2))
            fs.append((k+4,k+5,k+6,k+7))
            for r in range(4):fs.append((k+r,k+(r+1)%4,k+4+(r+1)%4,k+4+r))
    mesh('Pressed slip',vs,fs,st,body,False)
