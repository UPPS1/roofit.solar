"""BE-0.5: Pilliroo tn 11 lidar evidence (classes, notch, eaves, LOD2 height check). Run from the repo root; reads the crops in apps/api/test-data/raw/maaamet-lidar. Needs: pip install laspy lazrs pyproj shapely numpy."""
import json, numpy as np, laspy
from pyproj import Transformer
from shapely.geometry import Polygon
from shapely import contains_xy
d=json.load(open("packages/contracts/fixtures/requests/measured-pilliroo-11.json",encoding="utf-8"))
tr=Transformer.from_crs(4326,3301,always_xy=True)
m=d["measurement"]
fp=Polygon([tr.transform(*p) for p in m["building"]["footprint"]["coordinates"][0]])
F={}
for f in m["facets"]:
    F[f["id"]]=Polygon([tr.transform(*p) for p in f["polygon"]["coordinates"][0]])
L=laspy.read("apps/api/test-data/raw/maaamet-lidar/pilliroo-11.laz")
x,y,z,c=map(np.array,(L.x,L.y,L.z,L.classification))
print("flight time range",L.gps_time.min(),L.gps_time.max())
# plane fit per facet from class 6 inside the facet (shrunk 0.3m)
res={}
for fid,P in F.items():
    s=(c==6)&contains_xy(P.buffer(-0.3),x,y)
    A=np.c_[x[s]-x[s].mean(),y[s]-y[s].mean(),np.ones(s.sum())]
    co,*_=np.linalg.lstsq(A,z[s],rcond=None)
    pred=A@co; rms=np.sqrt(np.mean((pred-z[s])**2))
    tilt=np.degrees(np.arctan(np.hypot(co[0],co[1])))
    az=(np.degrees(np.arctan2(-co[0],-co[1]))+360)%360
    res[fid]=(co,x[s].mean(),y[s].mean(),tilt,az)
    print(fid,"n",s.sum(),"tilt %.1f az %.1f rms %.3f dens %.1f/m2 area %.1f"%(tilt,az,rms,s.sum()/P.buffer(-0.3).area,P.area))
def zpl(fid,xx,yy):
    co,mx,my,*_=res[fid]; return co[0]*(xx-mx)+co[1]*(yy-my)+co[2]
# points outside footprint, within 1.5 m, on a facet plane (|dz|<0.15), class 1/6
out=~contains_xy(fp,x,y)
dist=np.array([fp.exterior.distance(__import__('shapely').geometry.Point(a,b)) for a,b in zip(x[out],y[out])]) if False else None
from shapely import distance, points
pts=points(x,y)
dd=distance(fp,pts)
for fid in F:
    on=(np.abs(z-zpl(fid,x,y))<0.15)&np.isin(c,[1,6])
    near=F[fid].buffer(1.5)
    sel=on&out&(dd<=1.5)&contains_xy(near,x,y)&(dd>0)
    # exclude points near other facets' plane belonging inside other facets? keep simple
    print(fid,"outside-footprint on-plane pts (<=1.5m):",int(sel.sum()),"max dist %.2f p90 %.2f"%((dd[sel].max(),np.percentile(dd[sel],90)) if sel.any() else (0,0)))
# notch on F1: bounding rectangle minus polygon
for fid in F:
    mrr=F[fid].minimum_rotated_rectangle
    diff=mrr.difference(F[fid])
    print(fid,"mrr %.1f poly %.1f notch %.2f m2 (%.1f%%)"%(mrr.area,F[fid].area,diff.area,100*diff.area/mrr.area))
    if diff.area>1:
        s=contains_xy(diff,x,y)
        on=(np.abs(z-zpl(fid,x,y))<0.15)&np.isin(c,[1,6])&s
        low=s&(z<zpl(fid,x,y)-0.5)
        print("   points in notch:",int(s.sum()),"on plane:",int(on.sum()),"density %.1f/m2"%(on.sum()/diff.area),"classes",dict(zip(*np.unique(c[s],return_counts=True))), "below plane (>0.5m):",int(low.sum()))
        print("   z range of notch pts:",z[s].min().round(2),z[s].max().round(2),"plane z mean",zpl(fid,x[s],y[s]).mean().round(2))

print("---- per footprint edge ----")
from shapely.geometry import LineString, Point
coords=list(fp.exterior.coords)
if not fp.exterior.is_ccw: coords=coords[::-1]
for i in range(len(coords)-1):
    a=np.array(coords[i]);b=np.array(coords[i+1]);L_=np.linalg.norm(b-a)
    if L_<3: continue
    t=(b-a)/L_; n=np.array([t[1],-t[0]])  # outward for ccw
    mid=(a+b)/2
    # owning facet = one whose polygon is nearest to mid
    fid=min(F,key=lambda k:F[k].distance(Point(*mid)))
    rel=np.c_[x-a[0],y-a[1]]; u=rel@t; v=rel@n
    strip=(u>0.3)&(u<L_-0.3)&(v>-0.0)&(v<1.6)
    on=strip&(np.abs(z-zpl(fid,x,y))<0.15)&np.isin(c,[1,6])
    # continuous run: sort by v, take max v such that gap<2*spacing(0.3m)
    vs=np.sort(v[on]); run=0.0
    if len(vs):
        run=vs[0]
        for q in vs[1:]:
            if q-run>0.3*2: break
            run=q
    ezz=zpl(fid,*(mid))
    az=(np.degrees(np.arctan2(n[0],n[1]))+360)%360
    print(f"[wall az {az:5.1f}] edge {i} len {L_:5.1f} facet {fid} eave z {ezz:6.2f} pts_on_plane {int(on.sum()):4d} overhang(continuous max) {run:4.2f} p90 {np.percentile(v[on],90) if on.any() else 0:4.2f}")

print("---- LOD2 vertex heights vs lidar plane ----")
for f in m["facets"]:
    ring=f["polygon"]["coordinates"][0][:-1]; h=f.get("vertexHeightsM")
    if not h: print(f["id"],"no vertexHeightsM", list(f.keys())); continue
    for q,hz in zip(ring,h):
        X,Y=tr.transform(*q)
        print(f["id"],"(%.2f,%.2f) lod2 z %.2f lidar-plane z %.2f diff %+.2f"%(X,Y,hz,zpl(f["id"],X,Y),hz-zpl(f["id"],X,Y)))
