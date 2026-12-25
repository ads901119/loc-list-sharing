import sys,json,time,re
import pyarrow.dataset as ds, pyarrow.compute as pc, shapely
from probe import S3
kind=sys.argv[1]; t=time.time()
R='overturemaps-us-west-2/release/2026-12-16.0/'
b=pc.field
bb=(b('bbox','xmax')>122)&(b('bbox','xmin')<154.5)&(b('bbox','ymax')>20)&(b('bbox','ymin')<46)
P={'water':'theme=base/type=water','seg':'theme=transportation/type=segment','bnd':'theme=divisions/type=division_boundary'}[kind]
d=ds.dataset(R+P,filesystem=S3(),format='parquet')
cols={'water':['subtype','class','names','geometry'],'seg':['subtype','class','names','geometry'],'bnd':['subtype','class','geometry','country']}[kind]
f=bb
if kind=='seg':
    f=bb&(((b('subtype')=='road')&b('class').isin(['motorway','trunk','primary','secondary','tertiary']))|((b('subtype')=='rail')&b('class').isin(['standard_gauge','narrow_gauge','subway','light_rail','monorail','funicular','tram','broad_gauge'])))
if kind=='water':
    f=bb&b('subtype').isin(['ocean','lake','river','reservoir','canal','water','sea','bay'])
if kind=='bnd': f=bb&b('subtype').isin(['country','region'])
def foreign(x,y): return (x<129.15 and y>34.75) or (x<129.0 and y>33.9 and x>125.5) or y>45.6 or (x<137.5 and y>41) or (x<130.7 and y>35.3) or (x<122.8) or (x<123.0 and y<24)
out=open(kind+'.ndjson','w'); n=0
import collections; C=collections.Counter()
for batch in d.to_batches(columns=cols,filter=f,batch_readahead=8,fragment_readahead=16,use_threads=True):
    if not batch.num_rows: continue
    g=shapely.from_wkb(batch['geometry'].to_numpy(zero_copy_only=False)); c=shapely.centroid(g); X=shapely.get_x(c);Y=shapely.get_y(c)
    st=batch['subtype'].to_pylist(); cl=batch['class'].to_pylist(); nm=batch['names'].to_pylist() if 'names' in cols else [None]*len(st)
    ty=shapely.get_type_id(g)
    for i in range(len(g)):
        s,k=st[i],cl[i]
        if kind!='water' or s!='ocean':
            if foreign(X[i],Y[i]): continue
        p={'k':k or s}
        if kind=='water':
            p={'k':s}
            if s!='ocean':
                if ty[i] in(3,6):
                    if shapely.area(g[i])<2e-6: continue
                elif ty[i] in(1,5):
                    if s not in('river','canal') or not nm[i]: continue
                    p={'k':'line'}
                else: continue
            elif ty[i] not in (3,6): continue
        elif kind=='seg': p={'k':'rail' if s=='rail' else k}
        else: p={'k':s}
        name=(nm[i] or {}).get('primary') if nm[i] else None
        if name and kind=='water' and s in('lake','reservoir','river'): p['n']=name
        C[p['k']]+=1
        gj=shapely.to_geojson(g[i])
        z={'motorway':5,'trunk':7,'primary':8,'secondary':10,'tertiary':11,'rail':7,'line':9}.get(p['k'])
        tc=',"tippecanoe":{"minzoom":%d}'%z if z else ''
        out.write('{"type":"Feature"%s,"properties":%s,"geometry":%s}\n'%(tc,json.dumps(p,ensure_ascii=False),gj)); n+=1
print(kind,n,C,time.time()-t)
