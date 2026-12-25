# Hillshade tiles (z5-9 of 512px) from public terrarium tiles
import numpy as np, io, os, math, sys, urllib.request
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import threading
def ll2t(lon,lat,z):
    n=2**z; return int((lon+180)/360*n), int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n)
C={}
def dem(z,x,y):
    p=f'dem/{z}_{x}_{y}.png'
    if not os.path.exists(p):
        for a in range(4):
            try:
                d=urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',timeout=30).read(); q=p+str(threading.get_ident()); open(q,'wb').write(d); os.replace(q,p); break
            except Exception as e: err=e
        else: raise err
    a=np.asarray(Image.open(p).convert('RGB')).astype(np.float32)
    return a[...,0]*256+a[...,1]+a[...,2]/256-32768
def make(z,x,y):
    o=f'hill/{z}-{x}-{y}.webp'
    if os.path.exists(o): return 0
    # 512px output tile z = four dem tiles z+1, plus 1 tile border sample
    try:
        big=np.zeros((1024,1024),np.float32); Z=z+1
        for i in range(-1,3):
            for j in range(-1,3):
                big[(j+1)*256:(j+2)*256,(i+1)*256:(i+2)*256]=dem(Z,2*x+i,2*y+j)
    except Exception as e: return str(e)
    core=big[256:768,256:768]
    if core.max()<=1: return 0
    big=np.maximum(big,0)
    lat=math.degrees(math.atan(math.sinh(math.pi*(1-2*(y+.5)/2**z))))
    res=156543.03*math.cos(math.radians(lat))/2**(z+1)
    ex={5:9,6:6.5,7:4.5,8:3.2,9:2.3}[z]
    gy,gx=np.gradient(big,res); gx=gx*ex; gy=gy*ex
    az=math.radians(315); al=math.radians(45)
    lx,ly,lz=math.sin(az)*math.cos(al),math.cos(az)*math.cos(al),math.sin(al)
    nz=1/np.sqrt(gx*gx+gy*gy+1); s=(-gx*lx+gy*ly+lz)*nz
    s=s[256:768,256:768]
    flat=lz; d=np.clip((flat-s)/flat,0,1.3); l=np.clip((s-flat)/(1-flat),0,1)
    A=np.zeros((512,512,4),np.uint8)
    sh=d>=l*0.6
    A[...,:3]=np.where(sh[...,None],np.array([38,50,56],np.uint8),255)
    A[...,3]=np.where(sh,np.clip(d*150,0,170),np.clip(l*120,0,130)).astype(np.uint8)
    A[...,3]//=6; A[...,3]*=6
    Image.fromarray(A).save(o,quality=55,alpha_quality=60,method=4)
    return os.path.getsize(o)
os.makedirs('dem',exist_ok=True); os.makedirs('hill',exist_ok=True)
jobs=[]
boxes=[(128.4,30.0,132.2,34.9),(130.8,31.0,135.2,35.8),(134,33.3,142.2,41.7),(139.2,41.2,146,45.6),(122.8,24,125.6,25.1),(126.5,26,131.4,30.1),(139,32.3,140.1,35),(141.9,26.4,142.4,27.8)]
for z in range(5,10):
    S=set()
    for w,s,e,n in boxes:
        x0,y0=ll2t(w,n,z);x1,y1=ll2t(e,s,z)
        S|={(z,x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)}
    jobs+=sorted(S)
print(len(jobs),flush=True)
with ThreadPoolExecutor(12) as ex: r=list(ex.map(lambda j:make(*j),jobs))
print('err',[x for x in r if isinstance(x,str)][:5],'bytes',sum(x for x in r if not isinstance(x,str)),'n',len(os.listdir('hill')))
