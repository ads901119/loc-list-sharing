import pyarrow.dataset as ds, pyarrow.fs as fs, os, time, pyarrow.compute as pc
from urllib.parse import urlparse
def S3():
    return fs.S3FileSystem(anonymous=True,region='us-west-2')
if __name__=='__main__':
    t=time.time()
    d=ds.dataset('overturemaps-us-west-2/release/2026-12-16.0/theme=divisions/type=division/',filesystem=S3(),format='parquet')
    print(d.schema.names,time.time()-t)
    b=pc.field
    f=(b('country')=='JP')&(b('bbox','xmin')>122)&(b('bbox','xmax')<154.5)&(b('bbox','ymin')>20)&(b('bbox','ymax')<46)
    x=d.to_table(columns=['subtype','class','names','population','geometry'],filter=f)
    print(x.num_rows,time.time()-t); import collections
    print(collections.Counter(zip(x['subtype'].to_pylist(),x['class'].to_pylist())))
    import pyarrow.parquet as pq; pq.write_table(x,'division.parquet')
