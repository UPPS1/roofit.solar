#!/usr/bin/env python3
"""Spike tool (BE-0.2): check Land Board LOD2 building model coverage for the
test addresses and summarise the roof geometry of each match. Not production code.

Usage:
  python3 spikes/roof-data/lod2_coverage.py apps/api/test-data/addresses.json DIR_WITH_GML [--extract OUT_DIR]

DIR_WITH_GML holds the per-municipality CityGML files (hooned_lod2-<omavalitsus>.gml)
from https://geoportaal.maaruum.ee/eng/spatial-data/geo3d/download-3d-data-p837.html.
Buildings are matched by EHR code (ehitisregistri kood) taken from addresses.json.

Notes on the data (observed 2026-11):
- Surfaces are an untyped lod2MultiSurface (no RoofSurface/WallSurface), so roof
  surfaces are separated from walls and ground by their normal vector.
- posList axis order is northing, easting, height (EPSG:3301 as N,E).
"""
import json
import math
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

NS = {
    "gml": "http://www.opengis.net/gml",
    "core": "http://www.opengis.net/citygml/2.0",
    "bldg": "http://www.opengis.net/citygml/building/2.0",
    "gen": "http://www.opengis.net/citygml/generics/2.0",
}
BLDG = "{%s}Building" % NS["bldg"]


def ring_coords(text):
    v = [float(t) for t in text.split()]
    # N, E, H -> x=E, y=N, z=H
    return [(v[i + 1], v[i], v[i + 2]) for i in range(0, len(v), 3)]


def newell(pts):
    nx = ny = nz = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1, z1 = pts[i]
        x2, y2, z2 = pts[(i + 1) % n]
        nx += (y1 - y2) * (z1 + z2)
        ny += (z1 - z2) * (x1 + x2)
        nz += (x1 - x2) * (y1 + y2)
    return nx, ny, nz


def plan_area(pts):
    a = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1, _ = pts[i]
        x2, y2, _ = pts[(i + 1) % n]
        a += x1 * y2 - x2 * y1
    return abs(a) / 2


def surface_stats(pts):
    nx, ny, nz = newell(pts)
    length = math.sqrt(nx * nx + ny * ny + nz * nz)
    if length == 0:
        return None
    nx, ny, nz = nx / length, ny / length, nz / length
    if nz < 0:  # orient upwards
        nx, ny, nz = -nx, -ny, -nz
    pitch = math.degrees(math.acos(max(-1.0, min(1.0, nz))))
    # downslope direction = horizontal component of the upward normal
    azimuth = (math.degrees(math.atan2(nx, ny)) + 360) % 360 if pitch > 0.5 else None
    return pitch, azimuth, length / 2  # Newell length/2 = true (sloped) area


def classify(pts):
    s = surface_stats(pts)
    if s is None:
        return None
    pitch, azimuth, area = s
    zs = [p[2] for p in pts]
    if pitch > 80:
        kind = "wall"
    else:
        kind = "roof_or_ground"
    return {"kind": kind, "pitch": pitch, "azimuth": azimuth, "area": area, "planArea": plan_area(pts), "zmin": min(zs), "zmax": max(zs), "nVertices": len(pts) - 1}


def facets(roofs):
    """Group roof polygons into facets by orientation (pitch 3°, azimuth 15°)."""
    groups = []
    for r in roofs:
        for g in groups:
            same_pitch = abs(g["pitch"] - r["pitch"]) < 3
            if r["pitch"] < 5 and g["pitch"] < 5:
                same_az = True
            elif r["azimuth"] is None or g["azimuth"] is None:
                same_az = False
            else:
                d = abs(g["azimuth"] - r["azimuth"]) % 360
                same_az = min(d, 360 - d) < 15
            if same_pitch and same_az:
                g["planArea"] += r["planArea"]
                g["area"] += r["area"]
                g["n"] += 1
                break
        else:
            groups.append({"pitch": r["pitch"], "azimuth": r["azimuth"], "planArea": r["planArea"], "area": r["area"], "n": 1})
    return groups


def scan(gml_path, wanted, extract_dir):
    found = {}
    for _, el in ET.iterparse(gml_path, events=("end",)):
        if el.tag != BLDG:
            continue
        refs = {}
        for ref in el.findall("core:externalReference", NS):
            system = ref.findtext("core:informationSystem", default="", namespaces=NS)
            name = ref.findtext("core:externalObject/core:name", default="", namespaces=NS)
            refs[system] = name
        ehr = next((v for k, v in refs.items() if "ehr.ee" in k), None)
        if ehr in wanted:
            attrs = {a.get("name"): a.findtext("gen:value", namespaces=NS) for a in el.findall("gen:*", NS)}
            surfaces = []
            for pl in el.iter("{%s}posList" % NS["gml"]):
                c = classify(ring_coords(pl.text))
                if c:
                    surfaces.append(c)
            found.setdefault(ehr, []).append({
                "gmlId": el.get("{%s}id" % NS["gml"]),
                "refs": refs,
                "attrs": attrs,
                "measuredHeight": el.findtext("bldg:measuredHeight", namespaces=NS),
                "surfaces": surfaces,
            })
            if extract_dir:
                extract_dir.mkdir(parents=True, exist_ok=True)
                (extract_dir / f"{wanted[ehr]}.gml").write_bytes(ET.tostring(el))
        el.clear()
    return found


def summarise(entry, buildings):
    if not buildings:
        return {"id": entry["id"], "found": False}
    b = buildings[0]
    s = b["surfaces"]
    ground_z = min(x["zmin"] for x in s)
    # ground polygon: flat and at the lowest level; everything else non-wall is roof
    roofs = [x for x in s if x["kind"] == "roof_or_ground" and not (x["pitch"] < 1 and x["zmax"] - ground_z < 0.5)]
    walls = [x for x in s if x["kind"] == "wall"]
    fs = facets(roofs)
    return {
        "id": entry["id"],
        "found": True,
        "buildingsWithCode": len(buildings),
        "adsOidMatches": entry["ads"]["adsOid"] in b["refs"].values(),
        "alsYear": b["attrs"].get("als_aasta"),
        "lod2Modified": b["attrs"].get("lod2_muutmisaeg"),
        "type": b["attrs"].get("tyyp_tekst"),
        "measuredHeightM": float(b["measuredHeight"]) if b["measuredHeight"] else None,
        "surfaces": len(s),
        "roofPolygons": len(roofs),
        "wallPolygons": len(walls),
        "maxVerticesPerRoofPolygon": max((r["nVertices"] for r in roofs), default=0),
        "facets": len(fs),
        "roofPlanAreaM2": round(sum(r["planArea"] for r in roofs), 1),
        "roofSlopedAreaM2": round(sum(r["area"] for r in roofs), 1),
        "pitches": sorted({round(f["pitch"]) for f in fs}),
        "facetSummary": [
            {"pitch": round(f["pitch"], 1), "azimuth": None if f["azimuth"] is None else round(f["azimuth"]), "planAreaM2": round(f["planArea"], 1), "polygons": f["n"]}
            for f in sorted(fs, key=lambda f: -f["planArea"])
        ],
    }


def main():
    args = sys.argv[1:]
    extract_dir = None
    if "--extract" in args:
        i = args.index("--extract")
        extract_dir = Path(args[i + 1])
        del args[i : i + 2]
    addresses = json.load(open(args[0], encoding="utf-8"))["addresses"]
    gml_dir = Path(args[1])
    wanted = {a["ads"]["ehrCode"]: a["id"] for a in addresses}
    found = {}
    for gml in sorted(gml_dir.glob("*.gml")):
        print(f"scanning {gml.name}", file=sys.stderr)
        for k, v in scan(gml, wanted, extract_dir).items():
            found.setdefault(k, []).extend(v)
    out = [summarise(a, found.get(a["ads"]["ehrCode"], [])) for a in addresses]
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1)
    print()


if __name__ == "__main__":
    main()
