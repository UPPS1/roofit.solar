#!/usr/bin/env python3
"""Spike tool (BE-0.3): extract roof planes for one building from the Land Board
ALS point cloud (LAZ) and compare them with the LOD2 building model. Not production code.

Usage:
  python3 spikes/roof-data/lidar_roof.py ADDRESS_ID LOD2_GML LAZ [--save-crop OUT.laz] [--buffer M]
  python3 spikes/roof-data/lidar_roof.py --outside LOD2_GML LAZ OUT.json [--buffer M]
  python3 spikes/roof-data/lidar_roof.py --ground LOD2_GML LAZ OUT.json [--buffer M]

--outside writes points that sit outside the building outline (class 1 and 6 only).
--ground writes the ground points (class 2) around the outline: the plot's slope at each wall (CC-15).
z in the file is height above the LOD2 ground, metres. Default buffer is 6 m.

ADDRESS_ID  id from apps/api/test-data/addresses.json (only used in the report)
LOD2_GML    one building extracted with lod2_coverage.py --extract
LAZ         1 km² tile from https://geoportaal.maaruum.ee (Raw LiDAR data, map sheet 1:2000)
            sheet number = f"{northing_km - 6000}{easting_km}", e.g. N 6473202, E 659242 -> 473659

Method (deliberately simple, to show feasibility):
1. Roof outline = LOD2 roof polygons projected to the plane (non-wall, non-ground surfaces).
2. Points inside the outline, excluding ground (2) and noise (7, 18).
3. Iterative RANSAC planes (inlier distance 0.10 m), each split into connected parts on a 0.5 m grid.
4. Per plane: pitch, azimuth (downslope, 0 = north, clockwise), plan area (occupied 0.5 m cells), RMS.

Requires: laspy, lazrs, numpy, scipy.
"""
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

import laspy
import numpy as np
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).parent))
from lod2_coverage import NS, classify, facets, ring_coords  # noqa: E402

CELL = 0.5  # m, grid for connectivity and area; widened for sparse point clouds in main()
INLIER = 0.10  # m
MIN_POINTS = 25
rng = np.random.default_rng(42)


def lod2_roofs(gml_path):
    root = ET.parse(gml_path).getroot()
    polys = []
    for pl in root.iter("{%s}posList" % NS["gml"]):
        pts = ring_coords(pl.text)
        c = classify(pts)
        if c:
            polys.append((pts, c))
    ground_z = min(c["zmin"] for _, c in polys)
    roofs = [(p, c) for p, c in polys if c["kind"] != "wall" and not (c["pitch"] < 1 and c["zmax"] - ground_z < 0.5)]
    return roofs, ground_z


def inside(px, py, poly):
    """Vectorised even-odd point-in-polygon test (xy)."""
    x = np.array([p[0] for p in poly])
    y = np.array([p[1] for p in poly])
    res = np.zeros(px.shape, dtype=bool)
    j = len(x) - 1
    for i in range(len(x)):
        cond = ((y[i] > py) != (y[j] > py)) & (px < (x[j] - x[i]) * (py - y[i]) / (y[j] - y[i] + 1e-12) + x[i])
        res ^= cond
        j = i
    return res


def fit_plane(p):
    """Least squares z = a x + b y + c."""
    A = np.c_[p[:, 0], p[:, 1], np.ones(len(p))]
    coef, *_ = np.linalg.lstsq(A, p[:, 2], rcond=None)
    return coef


def plane_dist(p, coef):
    a, b, c = coef
    return np.abs(a * p[:, 0] + b * p[:, 1] + c - p[:, 2]) / math.sqrt(a * a + b * b + 1)


def ransac(p, iters=400):
    best = None
    n = len(p)
    for _ in range(iters):
        s = p[rng.choice(n, 3, replace=False)]
        try:
            coef = fit_plane(s)
        except np.linalg.LinAlgError:
            continue
        if not np.all(np.isfinite(coef)) or math.hypot(coef[0], coef[1]) > 3:  # > ~72°: walls
            continue
        mask = plane_dist(p, coef) < INLIER
        if best is None or mask.sum() > best.sum():
            best = mask
    if best is None:
        return None, None
    coef = fit_plane(p[best])
    mask = plane_dist(p, coef) < INLIER
    return coef, mask


def components(p, origin):
    ij = np.floor((p[:, :2] - origin) / CELL).astype(int)
    shape = ij.max(axis=0) + 1
    grid = np.zeros(shape, dtype=bool)
    grid[ij[:, 0], ij[:, 1]] = True
    grid = ndimage.binary_closing(grid, iterations=1)
    lab, n = ndimage.label(grid, structure=np.ones((3, 3)))
    return lab[ij[:, 0], ij[:, 1]], n


def plane_stats(p, coef, origin):
    a, b, _ = coef
    pitch = math.degrees(math.atan(math.hypot(a, b)))
    azimuth = (math.degrees(math.atan2(-a, -b)) + 360) % 360 if pitch > 0.5 else None
    cells = {tuple(c) for c in np.floor((p[:, :2] - origin) / CELL).astype(int)}
    rms = float(np.sqrt(np.mean(plane_dist(p, coef) ** 2)))
    return {
        "points": int(len(p)),
        "pitch": round(pitch, 1),
        "azimuth": None if azimuth is None else round(azimuth),
        "planAreaM2": round(len(cells) * CELL * CELL, 1),
        "rmsM": round(rms, 3),
        "zMean": round(float(p[:, 2].mean()), 2),
    }


def footprint_and_ground(gml_path):
    """Non-wall rings and the ground height. The ground ring is the ETAK outline."""
    root = ET.parse(gml_path).getroot()
    polys = []
    for pl in root.iter("{%s}posList" % NS["gml"]):
        pts = ring_coords(pl.text)
        c = classify(pts)
        if c and c["kind"] != "wall":
            polys.append((pts, c))
    if not polys:
        return [], 0.0
    ground_z = min(c["zmin"] for _, c in polys)
    ground = [p for p, c in polys if c["pitch"] < 1 and c["zmax"] - ground_z < 0.5]
    rings = ground or [p for p, _ in polys]
    return rings, ground_z


def write_outside(gml, laz, out_path, buffer, classes=(1, 6)):
    """Points of `classes` in `buffer` metres of the outline that are not inside it."""
    rings, ground_z = footprint_and_ground(gml)
    if not rings:
        Path(out_path).write_text(json.dumps({"groundZ": ground_z, "points": []}), encoding="utf-8")
        return
    xs = [q[0] for ring in rings for q in ring]
    ys = [q[1] for ring in rings for q in ring]
    bbox = (min(xs) - buffer, min(ys) - buffer, max(xs) + buffer, max(ys) + buffer)
    las = laspy.read(laz)
    x, y, z = np.asarray(las.x), np.asarray(las.y), np.asarray(las.z)
    cls = np.asarray(las.classification)
    sel = (x >= bbox[0]) & (x <= bbox[2]) & (y >= bbox[1]) & (y <= bbox[3])
    sel &= np.isin(cls, list(classes))
    cx, cy, cz, cc = x[sel], y[sel], z[sel], cls[sel]
    inside_any = np.zeros(len(cx), dtype=bool)
    for ring in rings:
        inside_any |= inside(cx, cy, ring)
    keep = ~inside_any
    points = [
        {
            "x": round(float(px), 3),
            "y": round(float(py), 3),
            "z": round(float(pz - ground_z), 3),
            "classification": int(pc),
        }
        for px, py, pz, pc in zip(cx[keep], cy[keep], cz[keep], cc[keep])
    ]
    Path(out_path).parent.mkdir(parents=True, exist_ok=True)
    Path(out_path).write_text(
        json.dumps({"groundZ": round(float(ground_z), 3), "points": points}),
        encoding="utf-8",
    )
    print(json.dumps({"outsidePoints": len(points), "groundZ": round(float(ground_z), 3), "out": str(out_path)}))


def main():
    args = sys.argv[1:]
    save_crop = None
    buffer = 6.0
    for mode, classes in (("--outside", (1, 6)), ("--ground", (2,))):
        if mode in args:
            i = args.index(mode)
            del args[i]
            if "--buffer" in args:
                b = args.index("--buffer")
                buffer = float(args[b + 1])
                del args[b : b + 2]
            gml, laz, out_path = args
            write_outside(gml, laz, out_path, buffer, classes)
            return
    if "--save-crop" in args:
        i = args.index("--save-crop")
        save_crop = Path(args[i + 1])
        del args[i : i + 2]
    if "--buffer" in args:
        i = args.index("--buffer")
        buffer = float(args[i + 1])
        del args[i : i + 2]
    address_id, gml, laz = args

    roofs, ground_z = lod2_roofs(gml)
    xs = [q[0] for p, _ in roofs for q in p]
    ys = [q[1] for p, _ in roofs for q in p]
    bbox = (min(xs) - buffer, min(ys) - buffer, max(xs) + buffer, max(ys) + buffer)

    las = laspy.read(laz)
    x, y = np.asarray(las.x), np.asarray(las.y)
    sel = (x >= bbox[0]) & (x <= bbox[2]) & (y >= bbox[1]) & (y <= bbox[3])
    crop = las.points[sel]
    if save_crop:
        out = laspy.LasData(las.header)
        out.points = crop
        save_crop.parent.mkdir(parents=True, exist_ok=True)
        out.write(save_crop)

    cx, cy, cz = np.asarray(crop.x), np.asarray(crop.y), np.asarray(crop.z)
    cls = np.asarray(crop.classification)
    in_roof = np.zeros(len(cx), dtype=bool)
    for poly, _ in roofs:
        in_roof |= inside(cx, cy, poly)
    keep = in_roof & ~np.isin(cls, [2, 7, 18]) & (cz > ground_z + 1.5)
    pts = np.c_[cx[keep], cy[keep], cz[keep]]
    # centre coordinates: EPSG:3301 values (~6.5e6 m) make 3-point plane fits ill-conditioned
    pts = pts - np.r_[pts[:, :2].mean(axis=0), 0.0]
    origin = pts[:, :2].min(axis=0)

    lod2_plan = sum(c["planArea"] for _, c in roofs)
    # sparse clouds (~2.5 pts/m² outside towns) leave most 0.5 m cells empty: use ~2 points per cell
    global CELL
    density = len(pts) / lod2_plan if lod2_plan else 0
    if density:
        CELL = max(0.5, round(math.sqrt(2.0 / density), 2))
    planes = []
    rest = pts
    while len(rest) >= MIN_POINTS and len(planes) < 40:
        coef, mask = ransac(rest)
        if coef is None or mask.sum() < MIN_POINTS:
            break
        inl = rest[mask]
        lab, n = components(inl, origin)
        for k in range(1, n + 1):
            part = inl[lab == k]
            if len(part) >= MIN_POINTS:
                planes.append(plane_stats(part, fit_plane(part), origin))
        rest = rest[~mask]

    lod2_facets = facets([c for _, c in roofs])
    report = {
        "id": address_id,
        "laz": Path(laz).name,
        "cropPoints": int(len(cx)),
        "roofPoints": int(len(pts)),
        "pointDensityPerM2": round(density, 1),
        "gridCellM": CELL,
        "classesInRoof": {int(k): int(v) for k, v in zip(*np.unique(cls[keep], return_counts=True))},
        "unassignedPoints": int(len(rest)),
        "lidarPlanes": sorted(planes, key=lambda p: -p["planAreaM2"]),
        "lod2": {
            "planAreaM2": round(lod2_plan, 1),
            "facets": [
                {"pitch": round(f["pitch"], 1), "azimuth": None if f["azimuth"] is None else round(f["azimuth"]), "planAreaM2": round(f["planArea"], 1)}
                for f in sorted(lod2_facets, key=lambda f: -f["planArea"])
            ],
        },
    }
    json.dump(report, sys.stdout, ensure_ascii=False, indent=1)
    print()


if __name__ == "__main__":
    main()
