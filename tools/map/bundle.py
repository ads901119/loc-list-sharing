import os,json,gzip,struct,glob,shutil,hashlib
import mapbox_vector_tile as mvt
from multiprocessing import Pool
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../public/map')
def layers(b):  # cheap layer names scan of protobuf
    i=0;L=[]
    def vi(b,i):
        r=s=0
        while 1:
            c=b[i];i+=1;r|=(c&127)<<s;s+=7
            if c<128:return r,i
    while i<len(b):
        t,i=vi(b,i);n,i=vi(b,i);e=i+n;j=i;nm='';nf=0
        while j<e:
            k,j=vi(b,j)
            if k&7==2:
                m,j=vi(b,j)
                if k>>3==1:nm=b[j:j+m].decode()
                elif k>>3==2:nf+=1
                j+=m
            else:_,j=vi(b,j)
        L.append((nm,nf));i=e
    return L
def ocean(b):
    if len(b)>400: return False
    if [x[0] for x in layers(b)]!=['water']: return False
    d=mvt.decode(b)['water']; ex=d['extent']
    import shapely.geometry as g, shapely
    u=shapely.unary_union([shapely.make_valid(g.shape(f['geometry'])) for f in d['features'] if f['properties'].get('k')=='ocean'])
    return u.contains(g.box(0,0,ex,ex))
def grp(a):
    name,tiles=a; idx={};buf=[];p=0;no=0
    for k in tiles:
        b=open('t/'+k+'.pbf','rb').read()
        if ocean(b): idx[k]=0;no+=1;continue
        idx[k]=[p,len(b)];p+=len(b);buf.append(b)
    if not buf: return name,0
    h=json.dumps(idx,separators=(',',':')).encode()
    raw=struct.pack('<I',len(h))+h+b''.join(buf)
    z=gzip.compress(raw,9,mtime=0); open(f'{OUT}/v{name}.bin','wb').write(z); return name,len(z)
if __name__=='__main__':
    [os.remove(f) for f in glob.glob(OUT+'/v*.bin')+glob.glob(OUT+'/h*.webp')]
    G={}
    for f in glob.glob('t/*/*/*.pbf'):
        z,x,y=map(int,f[2:-4].split('/'))
        n='base' if z<8 else (f'{x>>(z-8)}-{y>>(z-8)}' if z<11 else f'w{x>>(z-9)}-{y>>(z-9)}')
        G.setdefault(n,[]).append((z,x,y))
    with Pool(4) as p: r=p.map(grp,[(n,[f'{a}/{b}/{c}' for a,b,c in sorted(v)]) for n,v in G.items()],chunksize=4)
    hill=[]
    for f in os.listdir('hill'): shutil.copy('hill/'+f,OUT+'/h'+f); hill.append(f[:-5])
    man={'v':[n for n,s in r if s and n!='base'],'o':[n for n,s in r if not s],'h':hill}
    json.dump(man,open(OUT+'/index.json','w'),separators=(',',':'))
    s=[s for n,s in r if s]; print(len(s),sum(s)/1e6,max(s)/1e6,len(man['o']),len(hill))
