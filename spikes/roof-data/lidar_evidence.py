#!/usr/bin/env python3
"""Spike tool (BE-0.5): compare a measured roof (contract RoofMeasurement JSON) with an ALS crop (LAZ).
Not production code: a feasibility check for BE-5.10 (alignment, plane check, notches, overhangs).

Usage:
  python spikes/roof-data/lidar_evidence.py MEASUREMENT.json CROP.laz [--offset dx,dy]

MEASUREMENT.json  e.g. packages/contracts/fixtures/measurements/pilliroo-11.json (WGS84 + heights above ground)
CROP.laz          building crop, e.g. apps/api/test-data/raw/maaamet-lidar/pilliroo-11.laz

Steps (pitched facets only, pitch >= 5 deg):
1. ground z = median of class 2 in a 1-6 m ring around the footprint; heights above ground = z - ground.
2. xy offset: grid search +-1.5 m, step 0.1 m, maximising points inside the shifted facet polygons that lie
   within 0.15 m of the shifted LOD2 plane (classes 1 and 6).
3. LiDAR plane per facet: least squares on points inside the facet shrunk by 0.4 m, 2 iterations with 0.08 m.
4. Per outer edge (eave/rake): plane inliers (0.12 m) beyond the edge, up to 1.5 m, inside the edge's span.
   Overhang = 90th percentile of the continuous run (gap < 2 x point spacing).
5. Notches: facet bounding rectangle in facet axes (along ridge, downslope) minus polygon; plane inlier
   density there vs inside the facet.
6. Classes of plane inliers inside vs outside the footprint.

Requires: laspy[lazrs], numpy, pyproj.
"""
import json
import math
import sys

import laspy
import numpy as np
from pyproj import Transformer

T = Transformer.from_crs(4326, 3301, always_xy=True)


def to3301(ring):
    return np.array([T.transform(lon, lat) for lon, lat in ring])


def inside(px, py, poly):
    """Vectorised even-odd point-in-polygon (poly: (n,2), closed or open)."""
    res = np.zeros(px.shape, dtype=bool)
    x, y = poly[:, 0], poly[:, 1]
    j = len(poly) - 1
    for i in range(len(poly)):
        cond = ((y[i] > py) != (y[j] > py)) & (px < (x[j] - x[i]) * (py - y[i]) / (y[j] - y[i] + 1e-12) + x[i])
        res ^= cond
        j = i
    return res


def dist_to_boundary(px, py, poly):
    d = np.full(px.shape, np.inf)
    for i in range(len(poly) - 1):
        a, b = poly[i], poly[i + 1]
        ab = b - a
        if ab @ ab < 1e-12:
            continue  # duplicate vertex
        t = np.clip(((px - a[0]) * ab[0] + (py - a[1]) * ab[1]) / (ab @ ab), 0, 1)
        d = np.minimum(d, np.hypot(px - (a[0] + t * ab[0]), py - (a[1] + t * ab[1])))
    return d


def plane_from_vertices(xy, h):
    A = np.c_[xy, np.ones(len(xy))]
    coef, *_ = np.linalg.lstsq(A, h, rcond=None)
    return coef  # z = a x + b y + c (centred coordinates)


def plane_eval(coef, x, y):
    return coef[0] * x + coef[1] * y + coef[2]


def pitch_az(coef):
    a, b = coef[0], coef[1]
    pitch = math.degrees(math.atan(math.hypot(a, b)))
    az = (math.degrees(math.atan2(-a, -b)) + 360) % 360  # downslope, 0 = north, clockwise
    return pitch, az


def fit(x, y, z):
    A = np.c_[x, y, np.ones(len(x))]
    coef, *_ = np.linalg.lstsq(A, z, rcond=None)
    return coef


def main():
    args = sys.argv[1:]
    offset = None
    if "--offset" in args:
        i = args.index("--offset")
        offset = tuple(float(v) for v in args[i + 1].split(","))
        del args[i : i + 2]
    meas_path, laz_path = args
    m = json.load(open(meas_path, encoding="utf8"))

    fp = to3301(m["building"]["footprint"]["coordinates"][0])
    origin = fp.mean(axis=0)
    fp = fp - origin
    facets = []
    for f in m["facets"]:
        poly = to3301(f["polygon"]["coordinates"][0]) - origin
        h = np.array(f["vertexHeightsM"], dtype=float)
        facets.append({"id": f["id"], "poly": poly, "h": h, "pitch": f["pitchDeg"], "az": f["azimuthDeg"],
                       "plane": plane_from_vertices(poly, h)})
    pitched = [f for f in facets if f["pitch"] >= 5]

    las = laspy.read(laz_path)
    x = np.asarray(las.x) - origin[0]
    y = np.asarray(las.y) - origin[1]
    z = np.asarray(las.z)
    cls = np.asarray(las.classification)
    year = las.header.creation_date.year if las.header.creation_date else None

    d_fp = dist_to_boundary(x, y, fp)
    in_fp = inside(x, y, fp)
    ring = (cls == 2) & ~in_fp & (d_fp > 1) & (d_fp < 6)
    ground = float(np.median(z[ring]))
    hag = z - ground
    cand = np.isin(cls, [1, 6]) & (hag > 1.5)
    cx, cy, ch = x[cand], y[cand], hag[cand]

    # 2. xy offset search
    def score(dx, dy, tol=0.15):
        s = 0
        for f in pitched:
            k = inside(cx - dx, cy - dy, f["poly"])
            s += int((np.abs(ch[k] - plane_eval(f["plane"], cx[k] - dx, cy[k] - dy)) < tol).sum())
        return s

    grid = np.round(np.arange(-1.5, 1.5001, 0.1), 2)
    scores = np.array([[score(dx, dy) for dx in grid] for dy in grid])
    iy, ix = np.unravel_index(scores.argmax(), scores.shape)
    best = (float(grid[ix]), float(grid[iy]))
    s0 = score(0.0, 0.0)
    off = offset if offset else best
    dx, dy = off

    report = {
        "measurement": meas_path,
        "laz": laz_path,
        "lidarYear": year,
        "cropPoints": int(len(x)),
        "groundZ": round(ground, 2),
        "classesInCrop": {int(k): int(v) for k, v in zip(*np.unique(cls, return_counts=True))},
        "offset": {"bestM": best, "usedM": off, "inliersAtBest": int(scores.max()), "inliersAtZero": s0,
                   "gainPct": round(100 * (scores.max() - s0) / max(s0, 1), 1)},
        "facets": [],
    }

    fp_s = fp + np.array(off)
    in_fp_s = inside(x, y, fp_s)
    pts_all = np.isin(cls, [1, 5, 6]) & (hag > 1.5)

    planes = {}
    for f in pitched:
        poly = f["poly"] + np.array(off)
        # 3. LiDAR plane on the facet interior
        k = inside(cx, cy, poly) & (dist_to_boundary(cx, cy, poly) > 0.4)
        k &= np.abs(ch - plane_eval(f["plane"], cx - dx, cy - dy)) < 0.3
        px, py, ph = cx[k], cy[k], ch[k]
        coef = fit(px, py, ph)
        for _ in range(2):
            r = np.abs(ph - plane_eval(coef, px, py)) * math.cos(math.atan(math.hypot(coef[0], coef[1])))
            keep = r < 0.08
            coef = fit(px[keep], py[keep], ph[keep])
        rms = float(np.sqrt(np.mean((ph[keep] - plane_eval(coef, px[keep], py[keep])) ** 2)))
        pitch, az = pitch_az(coef)
        planes[f["id"]] = coef
        # plan area of the shrunk interior (Monte Carlo on a 0.1 m grid)
        gx, gy = np.meshgrid(np.arange(poly[:, 0].min(), poly[:, 0].max(), 0.1),
                             np.arange(poly[:, 1].min(), poly[:, 1].max(), 0.1))
        gx, gy = gx.ravel(), gy.ravel()
        gi = inside(gx, gy, poly) & (dist_to_boundary(gx, gy, poly) > 0.4)
        interior_area = gi.sum() * 0.01
        density = keep.sum() / interior_area
        spacing = 1 / math.sqrt(density)

        # facet axes: v = downslope (LiDAR azimuth), u = along the ridge
        down = np.array([math.sin(math.radians(az)), math.cos(math.radians(az))])
        along = np.array([down[1], -down[0]])
        cos_p = math.cos(math.radians(pitch))
        allx, ally, allh = x[pts_all], y[pts_all], hag[pts_all]
        dist_plane = np.abs(allh - plane_eval(coef, allx, ally)) * cos_p
        on_plane = dist_plane < 0.12
        ox_, oy_, oh_ = allx[on_plane], ally[on_plane], allh[on_plane]
        ocls = cls[pts_all][on_plane]
        oin_fp = in_fp_s[pts_all][on_plane]
        in_poly = inside(ox_, oy_, poly)

        # 4. overhang beyond each outer edge
        edges = []
        n = len(poly) - 1
        centroid = poly[:-1].mean(axis=0)
        for i in range(n):
            a, b = poly[i], poly[i + 1]
            ha, hb = f["h"][i], f["h"][i + 1]
            L = float(np.linalg.norm(b - a))
            if L < 1.0:
                continue
            t_ = (b - a) / L
            nrm = np.array([t_[1], -t_[0]])
            if (centroid - a) @ nrm > 0:
                nrm = -nrm  # outward
            kind = "ridge" if min(ha, hb) > f["h"].max() - 0.05 else (
                "eave" if abs(ha - hb) < 0.3 else "rake")
            if kind == "ridge":
                continue
            rel = np.c_[ox_, oy_] - a
            s = rel @ t_
            dout = rel @ nrm
            span = (s > 0.5) & (s < L - 0.5)
            beyond = span & (dout > 0) & (dout < 1.5)
            inner = span & (dout <= 0) & (dout > -1.0)
            ds = np.sort(dout[beyond])
            # continuous run from the edge outwards
            run = []
            last = 0.0
            for v in ds:
                if v - last > 2 * spacing:
                    break
                run.append(v)
                last = v
            run = np.array(run)
            edges.append({
                "edge": f"{i}-{i + 1}",
                "kind": kind,
                "lengthPlanM": round(L, 2),
                "heightsM": [round(float(ha), 2), round(float(hb), 2)],
                "pointsInner1m": int(inner.sum()),
                "pointsBeyond": int(beyond.sum()),
                "overhangP90M": round(float(np.percentile(run, 90)), 2) if len(run) >= 3 else 0.0,
                "overhangMaxM": round(float(run.max()), 2) if len(run) else 0.0,
                "classesBeyond": {int(k): int(v) for k, v in zip(*np.unique(ocls[beyond], return_counts=True))},
            })

        # 5. notch: bounding rectangle in facet axes minus polygon
        uv = np.c_[poly @ along, poly @ down]
        umin, umax = uv[:, 0].min(), uv[:, 0].max()
        vmin, vmax = uv[:, 1].min(), uv[:, 1].max()
        pu, pv = np.c_[ox_, oy_] @ along, np.c_[ox_, oy_] @ down
        in_rect = (pu > umin + 0.15) & (pu < umax - 0.15) & (pv > vmin + 0.15) & (pv < vmax - 0.15)
        gu, gv = np.c_[gx, gy] @ along, np.c_[gx, gy] @ down
        g_rect = (gu > umin + 0.15) & (gu < umax - 0.15) & (gv > vmin + 0.15) & (gv < vmax - 0.15)
        notch_area = float((g_rect & ~inside(gx, gy, poly)).sum() * 0.01)
        notch_pts = in_rect & ~in_poly & (dist_to_boundary(ox_, oy_, poly) > 0.15)
        notch = None
        if notch_area > 0.5:
            notch = {
                "areaPlanM2": round(notch_area, 2),
                "planePoints": int(notch_pts.sum()),
                "densityPerM2": round(notch_pts.sum() / notch_area, 1),
                "densityRatio": round((notch_pts.sum() / notch_area) / density, 2),
                "classes": {int(k): int(v) for k, v in zip(*np.unique(ocls[notch_pts], return_counts=True))},
            }

        # roof edge positions from LiDAR: downslope extent and eave height of the plane
        v_in = pv[in_poly | notch_pts]
        report["facets"].append({
            "id": f["id"],
            "lod2": {"pitchDeg": round(f["pitch"], 2), "azimuthDeg": round(f["az"], 1),
                     "heightsM": [round(float(v), 2) for v in f["h"]]},
            "lidar": {
                "points": int(keep.sum()),
                "densityPerM2": round(density, 1),
                "spacingM": round(spacing, 2),
                "pitchDeg": round(pitch, 2),
                "azimuthDeg": round(az, 1),
                "rmsM": round(rms, 3),
            },
            "planeInliers": {
                "insideFootprint": {int(k): int(v) for k, v in zip(*np.unique(ocls[oin_fp], return_counts=True))},
                "outsideFootprint": {int(k): int(v) for k, v in zip(*np.unique(ocls[~oin_fp], return_counts=True))},
            },
            "edges": edges,
            "notch": notch,
            "_axes": {"along": along.tolist(), "down": down.tolist(), "vRangePoly": [round(vmin, 2), round(vmax, 2)],
                      "vRangeLidarP1P99": [round(float(np.percentile(v_in, 1)), 2), round(float(np.percentile(v_in, 99)), 2)]},
        })

    # ridge from the two largest pitched planes
    if len(pitched) >= 2:
        def area(p):
            return abs(np.dot(p[:-1, 0], p[1:, 1]) - np.dot(p[1:, 0], p[:-1, 1])) / 2

        f1, f2 = sorted(pitched, key=lambda f: -area(f["poly"]))[:2]
        c1, c2 = planes[f1["id"]], planes[f2["id"]]
        ridge = []
        for f in (f1, f2):
            hmax = f["h"].max()
            for (vx, vy), hv in zip(f["poly"] + np.array(off), f["h"]):
                if hv > hmax - 0.05:
                    # project the LOD2 ridge vertex onto the LiDAR ridge line (intersection of the planes)
                    dn = np.array([c1[0] - c2[0], c1[1] - c2[1]])
                    t = (c2[2] - c1[2] - dn @ np.array([vx, vy])) / (dn @ dn)
                    p = np.array([vx, vy]) + t * dn
                    ridge.append({"lod2HeightM": round(float(hv), 2), "lidarHeightM": round(float(plane_eval(c1, *p)), 2),
                                  "planShiftM": round(float(abs(t) * math.sqrt(dn @ dn)), 2)})
        report["ridge"] = ridge

    json.dump(report, sys.stdout, ensure_ascii=False, indent=1)
    print()


if __name__ == "__main__":
    main()
