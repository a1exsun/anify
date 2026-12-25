"""Vault shops, waiting platforms and the old street."""
from quay import *
def shops():
    random.seed(571)
    m=Mass('Arcade • arches 1–13',near,.081)
    for k in range(-6,7):
        if k in [-4,3]:continue
        y=k*8.41
        p=V((22.84,y,-15.49))
        tone=C(['234c4d','e59437','347066','ac4942','567897','dc773e'])
        m.box(p+X*.4,1.2,7.38,4.25,'7c5b46')
        for j in (-1,0,1):
            q=p+Y*(j*2.26)-X*.239
            m.box(q,.1,2.24,.56,'40615e')
            m.box(q+Z*.56,.076,2.18,2.57,'35586a')
            for s in [-1,1]:
                m.box(q+Y*s*1.068-X*.079,.152,.083,3.04,'f4e2b4')
            for i in range(6):
                x=(i-2.5)*.332
                m.box(q+Y*x-X*.061+Z*1.07,.052,.28,R(.21,.72),C(['d07d56','d6ba93','87a374','ffdfa5','819eb5']))
        for i in range(17):
            q=p+Z*3.89+Y*((i-8.5)*.386)
            c='ffeab6' if i%2 else tone
            m.quad(q,-X*1.57-Z*.54,Y*.386,c)
            m.quad(q-X*1.57-Z*.54,-Z*.21,Y*.386,c)
        for i in [-1,1]:
            m.bar(p+Y*3.15*i+Z*2.4,p+Y*3.15*i+Z*3.32-X*1.52,.05,'554b46')
            m.box(p+Y*i*2.33-X*2.02,1.22,1.62,.62,'b78a58')
            for j in range(8):
                m.mound(p+Y*(i*2.33+R(-.62,.68))-X*R(1.6,2.43)+Z*.73,(.22,.27,R(.25,.64)),'43635a','9cb654',7,4,.27)
    m.finish()
    m=Mass('Guard rail • catenary and carriage trim',near,.063)
    m.box(V((22.09,0,-6.7)),.15,171,.185,'f0cf9b')
    for i in range(-86,87):
        m.bar(V((22.098,i*.94,-6.62)),V((22.098,i*.94,-5.67)),.044,'345355')
    for h in [-5.67,-6.12]:
        m.bar(V((22.098,-81,h)),V((22.098,81,h)),.046,'37545a')
    for i in range(3):
        p=V((22.917,-18+11.81*i,-6.21))
        for j in range(-4,5):
            q=p+Y*j*1.239
            if abs(j)==3:continue
            m.box(q+Z*2.705,.077,1.105,.043,'efcb8d')
            m.box(q+Z*1.74,.076,1.235,.046,'fae5b9')
            m.box(q+Z*3.21,.077,1.22,.04,'9d5932')
            if j==0:
                m.mound(q+Z*1.0,(.077,.268,.272),'2b514d','448375',12,8,0)
                m.box(q+Z*.972-X*.07,.034,.33,.064,'ffc959')
        for j in [-1,1]:
            q=p+Y*j*5.715+X*1.48
            for k in [-1,1]:
                m.mound(q+X*k*.94+Z*1.6,(.16,.084,.16),'a36e44','ffdfac',7,4,.02)
            m.bar(q-X*1.3+Z*.63,q+X*1.3+Z*.63,.097,'405961')
        if i<2:m.box(p+X*1.48+Y*5.9+Z*.42,2.31,.42,2.81,'3e494d')
    m.finish()
def street():
    m=Mass('Avenue • lamps and paving',near,.059)
    for i in range(-15,16):
        y=i*1.77+.41
        for x in (6.43,15.23):
            m.box(V((x,y,-15.404)),3.36,.022,.014,'9a9085')
    for i in range(-4,5):
        p=V((14.96,2.54+9.64*i,-15.393))
        c='335953'
        m.bar(p,p+Z*5.81,.077,c,8)
        m.bar(p,p+Z*.91,.158,c,8)
        for j in [-1,1]:
            m.bar(p+Z*5.44,p+Z*5.44+Y*.71*j,.063,c)
            m.bar(p+Z*4.83,p+Z*5.44+Y*.66*j,.057,c)
            m.mound(p+Z*5.76+Y*.66*j,(.276,.276,.374),'edbb71','fff9db',10,6,.021)
        m.mound(p+Z*6.17,(.338,.338,.396),'edbb71','fff9db',11,7,.016)
    for j in range(-5,6):
        for s in (-1,1):
            m.box(V((10+j*.703,s*8.1,-15.496)),.314,2.25,.012,'f9e8cb')
    m.finish()
    m=Mass('Traffic • compact taxis',near,.094)
    for x,y,c in [(11.97,-14.55,'274e69'),(8.14,2.6,'c84f3b'),(8.14,-23.4,'daa449'),(12.27,26.37,'4a8587'),(8.,17.63,'819a9a')]:
        p=V((x,y,-15.51))
        m.box(p+Z*.246,1.86,4.02,.646,c)
        m.box(p+Z*.881,1.67,2.43,.55,'405a6a')
        m.box(p+Z*1.436,1.68,2.19,.103,'fde7c1')
        for s in [-1,1]:
            m.box(p+Y*s*1.603+Z*.892,1.67,.76,.105,c)
            m.box(p+X*s*.84+Z*.872,.064,.11,.62,c)
            for k in [-1,1]:
                m.mound(p+X*s*.86+Y*1.31*k+Z*.308,(.163,.325,.308),'2b2f39','424145',10,6,.02)
                m.bar(p+X*s*.852+Y*k*1.433+Z*.882,p+X*s*.84+Y*k*1.06+Z*1.52,.061,c)
                m.box(p+X*s*.71+Y*k*2.01+Z*.63,.27,.09,.12,'fff2d9' if k>0 else 'b13c2b')
    m.finish()
shops()
street()

