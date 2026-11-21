"""BE-0.5: cut the Pilliroo tn 11 surroundings (building + 3 m) out of Maa- ja Ruumiamet ALS tiles.

Usage: python lidar_crop_pilliroo.py <tile.laz> <out.laz>
Needs: pip install laspy lazrs pyproj numpy
Footprint comes from the contracts fixture (WGS84, converted to EPSG:3301).
"""
import json, sys
import numpy as np, laspy
from pyproj import Transformer

FIX = "packages/contracts/fixtures/requests/measured-pilliroo-11.json"
d = json.load(open(FIX, encoding="utf-8"))
ring = d["measurement"]["building"]["footprint"]["coordinates"][0]
tr = Transformer.from_crs(4326, 3301, always_xy=True)
xy = np.array([tr.transform(lon, lat) for lon, lat in ring])
for f in d["measurement"]["facets"]:
    pts = np.array([tr.transform(lon, lat) for lon, lat in f["polygon"]["coordinates"][0]])
    xy = np.vstack([xy, pts])
M = 3.0
x0, y0 = xy.min(0) - M
x1, y1 = xy.max(0) + M
print(f"bbox E {x0:.2f}..{x1:.2f} N {y0:.2f}..{y1:.2f}")

src, dst = sys.argv[1], sys.argv[2]
out = None
with laspy.open(src) as r:
    hdr = r.header
    out = laspy.open(dst, mode="w", header=hdr)
    n = 0
    for chunk in r.chunk_iterator(2_000_000):
        m = (chunk.x >= x0) & (chunk.x <= x1) & (chunk.y >= y0) & (chunk.y <= y1)
        if m.any():
            out.write_points(chunk[m]); n += int(m.sum())
    out.close()
print("points", n)
