# 底圖怎麼做的

平常不需要重做。底圖檔案已經在 `public/map/`。

```sh
pip install pyarrow shapely numpy pillow mapbox-vector-tile opencc-python-reimplemented
# 另外需要 tippecanoe：https://github.com/felt/tippecanoe
python3 probe.py                                          # 地名
for k in water seg bnd; do python3 ext.py $k; done        # 水域、道路鐵路、界線
python3 hill.py                                           # 地形陰影
tippecanoe -e t -Z4 -z12 --no-tile-compression -r1 --coalesce --reorder --simplification=6 \
  --drop-smallest-as-needed --maximum-tile-bytes=400000 --clip-bounding-box=122,20,154.5,46 -P \
  -L'{"file":"water.ndjson","layer":"water"}' -L'{"file":"seg.ndjson","layer":"road"}' -L'{"file":"bnd.ndjson","layer":"bnd"}'
python3 bundle.py                                         # 寫進 public/map/
python3 places.py
```

Overture 的版本寫在 `probe.py` 和 `ext.py`（`release/2026-12-16.0`）。舊版會下架，重做時請換成當時的版本。
