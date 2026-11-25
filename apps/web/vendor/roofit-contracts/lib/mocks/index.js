import {
  CONTRACT_VERSION
} from "../chunk-REIB37Z7.js";

// src/mocks/handlers.ts
import { delay, http, HttpResponse } from "msw";

// src/fixture-engine/geo.ts
import proj4 from "proj4";
var EPSG3301 = "+proj=lcc +lat_1=59.33333333333334 +lat_2=58 +lat_0=57.51755393055556 +lon_0=24 +x_0=500000 +y_0=6375000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs";
var transform = proj4("WGS84", EPSG3301);
var round = (n, digits = 3) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};
function toLonLat(p) {
  const [lon, lat] = transform.inverse([p[0], p[1]]);
  return [round(lon, 8), round(lat, 8)];
}
function toLocal(pos) {
  const [x, y] = transform.forward([pos[0], pos[1]]);
  return [x, y];
}
function polygon(pts) {
  const ring = pts.map(toLonLat);
  ring.push(ring[0]);
  return { type: "Polygon", coordinates: [ring] };
}
function pointInPolygon(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distPointSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// src/fixture-engine/layout.ts
var DEFAULT_SETBACKS = {
  eaveM: 0.3,
  ridgeM: 0.3,
  rakeM: 0.3,
  hipValleyM: 0.3,
  obstacleM: 0.3
};
var ORIENTATION_FACTORS = [
  [0, 1],
  [45, 0.95],
  [90, 0.8],
  [135, 0.62],
  [180, 0.55]
];
var PITCH_FACTORS = [
  [0, 0.87],
  [15, 0.95],
  [30, 1],
  [40, 1],
  [50, 0.97],
  [60, 0.91],
  [90, 0.7]
];
function interpolate(table, x) {
  if (x <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [x1, y1] = table[i];
    const [x0, y0] = table[i - 1];
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
  }
  return table[table.length - 1][1];
}
function specificYield(azimuthDeg, pitchDeg) {
  const deviation = Math.abs((azimuthDeg - 180 + 540) % 360 - 180);
  const orientation = pitchDeg < 5 ? 1 : interpolate(ORIENTATION_FACTORS, deviation);
  return 950 * orientation * interpolate(PITCH_FACTORS, pitchDeg);
}
var PRODUCTION_ASSUMPTIONS = "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS. (Mock: paigutus \xFCmber arvutatud l\xE4hendiga.)";
function setbackFor(type, s) {
  switch (type) {
    case "eave":
      return s.eaveM;
    case "ridge":
      return s.ridgeM;
    case "hip":
    case "valley":
      return s.hipValleyM;
    default:
      return s.rakeM;
  }
}
function rectOk(rect, poly, segs, obstacles, obstacleM) {
  if (!rect.every((c) => pointInPolygon(c, poly))) return false;
  const [s0, t0] = rect[0];
  const [s1, t1] = rect[2];
  const inRect = (p, pad = 0) => p[0] > s0 - pad && p[0] < s1 + pad && p[1] > t0 - pad && p[1] < t1 + pad;
  for (const { a, b, setback } of segs) {
    if (rect.some((c) => distPointSegment(c, a, b) < setback - 1e-9)) return false;
    if (inRect(a) || inRect(b)) return false;
  }
  for (const o of obstacles) {
    if (o.poly.some((p) => inRect(p, obstacleM))) return false;
    if (rect.some((c) => pointInPolygon(c, o.poly))) return false;
    for (let i = 0; i < o.poly.length; i++) {
      const a = o.poly[i];
      const b = o.poly[(i + 1) % o.poly.length];
      if (rect.some((c) => distPointSegment(c, a, b) < obstacleM - 1e-9)) return false;
    }
  }
  return true;
}
function layoutPanels(m, product, params, meta) {
  const setbacks = params.setbacks;
  const minArea = params.minFacetAreaM2 ?? 4;
  const along = (params.mounting ?? "along_slope") === "along_slope";
  const w = along ? product.widthM : product.lengthM;
  const h = along ? product.lengthM : product.widthM;
  const panels = [];
  const perFacet = [];
  for (const facet of m.facets) {
    const exclude = (reason) => perFacet.push({
      facetId: facet.id,
      included: false,
      panelCount: 0,
      kwp: 0,
      annualKwh: 0,
      excludedReason: reason
    });
    if (params.includeFacetIds && !params.includeFacetIds.includes(facet.id)) {
      exclude("EXCLUDED_BY_USER");
      continue;
    }
    if (!params.includeFacetIds) {
      if (["N", "NE", "NW"].includes(facet.orientation)) {
        exclude("NORTH_FACING");
        continue;
      }
      if (facet.pitchDeg > 60) {
        exclude("TOO_STEEP");
        continue;
      }
      if (facet.areaSlopedM2 < minArea) {
        exclude("TOO_SMALL");
        continue;
      }
    }
    const az = facet.azimuthDeg * Math.PI / 180;
    const d = [Math.sin(az), Math.cos(az)];
    const u = [d[1], -d[0]];
    const cosP = Math.cos(facet.pitchDeg * Math.PI / 180);
    const ring = facet.polygon.coordinates[0].slice(0, -1).map(toLocal);
    const origin = ring[0];
    const toST = (p) => {
      const x = p[0] - origin[0];
      const y = p[1] - origin[1];
      return [x * u[0] + y * u[1], -(x * d[0] + y * d[1]) / cosP];
    };
    const fromST = ([s, t]) => [
      origin[0] + s * u[0] - t * cosP * d[0],
      origin[1] + s * u[1] - t * cosP * d[1]
    ];
    const poly = ring.map(toST);
    const segs = ring.map((a, i) => {
      const b = ring[(i + 1) % ring.length];
      const edge = m.edges.find((e) => {
        if (!e.facetIds.includes(facet.id)) return false;
        const p = toLocal(e.line.coordinates[0]);
        const q = toLocal(e.line.coordinates[e.line.coordinates.length - 1]);
        const near = (x, y) => Math.hypot(x[0] - y[0], x[1] - y[1]) < 0.1;
        return near(p, a) && near(q, b) || near(p, b) && near(q, a);
      });
      return { a: toST(a), b: toST(b), setback: setbackFor(edge?.type ?? "rake", setbacks) };
    });
    const obstacles = m.obstacles.filter((o) => o.facetId === facet.id).map((o) => ({ poly: o.polygon.coordinates[0].slice(0, -1).map(toLocal).map(toST) }));
    const ss = poly.map((p) => p[0]);
    const ts = poly.map((p) => p[1]);
    const [smin, smax, tmin, tmax] = [Math.min(...ss), Math.max(...ss), Math.min(...ts), Math.max(...ts)];
    let best = [];
    for (let oi = 0; oi < 10; oi++) {
      for (let oj = 0; oj < 10; oj++) {
        const found = [];
        for (let s0 = smin + w * oi / 10; s0 + w <= smax + 1e-9; s0 += w) {
          for (let t0 = tmin + h * oj / 10; t0 + h <= tmax + 1e-9; t0 += h) {
            const rect = [
              [s0, t0],
              [s0 + w, t0],
              [s0 + w, t0 + h],
              [s0, t0 + h]
            ];
            if (rectOk(rect, poly, segs, obstacles, setbacks.obstacleM)) found.push(rect);
          }
        }
        if (found.length > best.length) best = found;
      }
    }
    for (const rect of best) {
      panels.push({ id: `P${panels.length + 1}`, facetId: facet.id, polygon: polygon(rect.map(fromST)) });
    }
    const kwp = best.length * product.powerWp / 1e3;
    perFacet.push({
      facetId: facet.id,
      included: true,
      panelCount: best.length,
      kwp: round(kwp),
      annualKwh: round(kwp * specificYield(facet.azimuthDeg, facet.pitchDeg), 1),
      excludedReason: null
    });
  }
  const panelCount = panels.length;
  return {
    id: meta.id,
    createdAt: meta.createdAt,
    productId: product.id,
    params,
    panels,
    perFacet,
    totals: {
      panelCount,
      kwp: round(panelCount * product.powerWp / 1e3),
      annualKwh: round(
        perFacet.reduce((s, f) => s + f.annualKwh, 0),
        1
      ),
      usableAreaM2: round(panelCount * w * h)
    },
    production: { method: "simple", assumptions: PRODUCTION_ASSUMPTIONS }
  };
}

// src/mocks/captures.ts
var KINDS = /* @__PURE__ */ new Set(["wall", "corner", "eave", "roof", "attic", "other"]);
var SOURCES = /* @__PURE__ */ new Set(["guide", "device", "customer"]);
var WARNINGS = /* @__PURE__ */ new Set(["blurry", "dark", "overexposed", "low_resolution"]);
var isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
var isNumber = (v) => typeof v === "number" && Number.isFinite(v);
var isDegrees = (v) => isNumber(v) && v >= 0 && v < 360;
var isPosition = (v) => Array.isArray(v) && v.length === 2 && isNumber(v[0]) && isNumber(v[1]) && Math.abs(v[0]) <= 180 && Math.abs(v[1]) <= 90;
function checkOne(raw, at, errors) {
  if (raw === null) return null;
  if (!isObject(raw)) {
    errors.push({ field: at, message: "Pildistamisinfo peab olema objekt v\xF5i null" });
    return null;
  }
  const bad = (field, message) => errors.push({ field: `${at}.${field}`, message });
  const before = errors.length;
  if (typeof raw.kind !== "string" || !KINDS.has(raw.kind)) bad("kind", "Tundmatu foto liik");
  if (raw.spotId !== void 0 && (typeof raw.spotId !== "string" || raw.spotId.length > 40))
    bad("spotId", "Kuni 40 m\xE4rki");
  if (raw.facingDeg !== void 0 && !isDegrees(raw.facingDeg))
    bad("facingDeg", "Suund 0 kuni alla 360 kraadi");
  if (raw.sideSource !== void 0 && (typeof raw.sideSource !== "string" || !SOURCES.has(raw.sideSource)))
    bad("sideSource", "Tundmatu allikas");
  if (raw.walls !== void 0) {
    if (!Array.isArray(raw.walls) || raw.walls.length > 2) bad("walls", "Kuni kaks seina");
    else
      raw.walls.forEach((w, i) => {
        const ok = isObject(w) && w.type === "LineString" && Array.isArray(w.coordinates) && w.coordinates.length >= 2 && w.coordinates.every(isPosition);
        if (!ok) bad(`walls[${i}]`, "Sein peab olema GeoJSON LineString [lon, lat]");
      });
  }
  if (raw.camera !== void 0) {
    const c = raw.camera;
    if (!isObject(c)) bad("camera", "Kaamera andmed peavad olema objekt");
    else {
      if (c.position !== void 0 && !isPosition(c.position)) bad("camera.position", "Asukoht [lon, lat]");
      if (c.accuracyM !== void 0 && !(isNumber(c.accuracyM) && c.accuracyM >= 0))
        bad("camera.accuracyM", "T\xE4psus \u2265 0 m");
      if (c.headingDeg !== void 0 && !isDegrees(c.headingDeg))
        bad("camera.headingDeg", "Suund 0 kuni alla 360 kraadi");
      if (c.pitchDeg !== void 0 && !(isNumber(c.pitchDeg) && c.pitchDeg >= -90 && c.pitchDeg <= 90))
        bad("camera.pitchDeg", "Kalle \u221290 kuni 90 kraadi");
    }
  }
  if (raw.qualityWarnings !== void 0) {
    const q = raw.qualityWarnings;
    if (!Array.isArray(q) || q.length > 4 || new Set(q).size !== q.length || !q.every((w) => typeof w === "string" && WARNINGS.has(w)))
      bad("qualityWarnings", "Tundmatu v\xF5i korduv hoiatus");
  }
  return errors.length === before ? raw : null;
}
async function readCaptures(form, photoCount) {
  const part = form?.get("captures");
  if (part === null || part === void 0) return { captures: [], errors: [] };
  const text = typeof part === "string" ? part : await part.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { captures: [], errors: [{ field: "captures", message: "Pildistamisinfo pole korrektne JSON" }] };
  }
  if (!Array.isArray(parsed) || parsed.length > 10 || parsed.length > photoCount)
    return {
      captures: [],
      errors: [{ field: "captures", message: "Massiiv, kuni \xFCks kirje iga foto kohta" }]
    };
  const errors = [];
  const captures = parsed.map((c, i) => checkOne(c, `captures[${i}]`, errors));
  return { captures, errors };
}

// fixtures/address-roofs.json
var address_roofs_default = {
  "fixture-addr-1": "gable-10x8-30",
  "fixture-addr-2": "hip-12x8-25",
  "fixture-addr-3": "l-shape-valley",
  "fixture-addr-4": "flat-15x10",
  "fixture-addr-5": "gable-chimney",
  "ads-3759881": "pilliroo-11"
};

// fixtures/addresses.json
var addresses_default = [
  {
    id: "fixture-addr-1",
    label: "Tamme tn 5, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.716
  },
  {
    id: "fixture-addr-2",
    label: "Kase tn 12, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.718
  },
  {
    id: "fixture-addr-3",
    label: "Vahtra tn 3, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.719
  },
  {
    id: "fixture-addr-4",
    label: "Lepa tn 20, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.721
  },
  {
    id: "fixture-addr-5",
    label: "P\xE4rna tn 7, Tartu linn, Tartu maakond",
    lat: 58.35,
    lng: 26.722
  },
  {
    id: "ads-3759881",
    label: "Pilliroo tn 11, Tammiste k\xFCla, Tori vald, P\xE4rnu maakond",
    lat: 58.365,
    lng: 24.572
  },
  {
    id: "fixture-addr-x1",
    label: "Tamme tn 5a, Tartu linn, Tartu maakond",
    lat: 58.353,
    lng: 26.727
  },
  {
    id: "fixture-addr-x2",
    label: "Tamme pst 10, Tallinn, Harju maakond",
    lat: 58.353,
    lng: 26.727
  },
  {
    id: "fixture-addr-x3",
    label: "Kase tn 1, P\xE4rnu linn, P\xE4rnu maakond",
    lat: 58.353,
    lng: 26.728
  },
  {
    id: "fixture-addr-x4",
    label: "Pilliroo tn 9, Tammiste k\xFCla, Tori vald, P\xE4rnu maakond",
    lat: 58.353,
    lng: 26.729
  }
];

// fixtures/buildings.json
var buildings_default = [
  {
    addressId: "fixture-addr-1",
    candidates: [
      {
        id: "fixture-bld-gable-10x8-30",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71633440535,
                58.35056706103
              ],
              [
                26.71650505726,
                58.35056342604
              ],
              [
                26.71651058917,
                58.35063519462
              ],
              [
                26.71633993691,
                58.35063882962
              ],
              [
                26.71633440535,
                58.35056706103
              ]
            ]
          ]
        },
        areaM2: 80,
        distanceM: 0,
        containsAddressPoint: true
      },
      {
        id: "fixture-bld-gable-10x8-30-shed",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71662001873,
                58.35050256944
              ],
              [
                26.71668827936,
                58.35050111532
              ],
              [
                26.71669035396,
                58.35052802854
              ],
              [
                26.71662209327,
                58.35052948266
              ],
              [
                26.71662001873,
                58.35050256944
              ]
            ]
          ]
        },
        areaM2: 12,
        distanceM: 14.2,
        containsAddressPoint: false
      },
      {
        id: "fixture-bld-gable-10x8-30-neighbour",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71597061469,
                58.35061524533
              ],
              [
                26.71612420166,
                58.35061197429
              ],
              [
                26.71612904141,
                58.35067477181
              ],
              [
                26.71597545416,
                58.35067804286
              ],
              [
                26.71597061469,
                58.35061524533
              ]
            ]
          ]
        },
        areaM2: 63,
        distanceM: 17.5,
        containsAddressPoint: false
      }
    ]
  },
  {
    addressId: "fixture-addr-2",
    candidates: [
      {
        id: "fixture-bld-hip-12x8-25",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71769961968,
                58.35053797471
              ],
              [
                26.71790440163,
                58.3505336105
              ],
              [
                26.71790993638,
                58.35060537902
              ],
              [
                26.71770515401,
                58.35060974324
              ],
              [
                26.71769961968,
                58.35053797471
              ]
            ]
          ]
        },
        areaM2: 96,
        distanceM: 0,
        containsAddressPoint: true
      },
      {
        id: "fixture-bld-hip-12x8-25-shed",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71800229545,
                58.35047311635
              ],
              [
                26.71807055597,
                58.35047166149
              ],
              [
                26.71807263162,
                58.35049857468
              ],
              [
                26.71800437105,
                58.35050002955
              ],
              [
                26.71800229545,
                58.35047311635
              ]
            ]
          ]
        },
        areaM2: 12,
        distanceM: 14.2,
        containsAddressPoint: false
      }
    ]
  },
  {
    addressId: "fixture-addr-3",
    candidates: [
      {
        id: "fixture-bld-l-shape-valley",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71906483175,
                58.35050887378
              ],
              [
                26.71909896202,
                58.35050814606
              ],
              [
                26.71909480916,
                58.35045431971
              ],
              [
                26.71923133003,
                58.35045140879
              ],
              [
                26.71924102055,
                58.35057700359
              ],
              [
                26.71907036886,
                58.35058064224
              ],
              [
                26.71906483175,
                58.35050887378
              ]
            ]
          ]
        },
        areaM2: 128,
        distanceM: 0,
        containsAddressPoint: true
      },
      {
        id: "fixture-bld-l-shape-valley-shed",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71933106722,
                58.35041483644
              ],
              [
                26.71939932757,
                58.35041338087
              ],
              [
                26.71940140423,
                58.35044029404
              ],
              [
                26.71933314383,
                58.35044174961
              ],
              [
                26.71933106722,
                58.35041483644
              ]
            ]
          ]
        },
        areaM2: 12,
        distanceM: 14.2,
        containsAddressPoint: false
      }
    ]
  },
  {
    addressId: "fixture-addr-4",
    candidates: [
      {
        id: "fixture-bld-flat-15x10",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72043004157,
                58.35047975824
              ],
              [
                26.72068601816,
                58.35047429745
              ],
              [
                26.72069294366,
                58.35056400795
              ],
              [
                26.72043696642,
                58.35056946875
              ],
              [
                26.72043004157,
                58.35047975824
              ]
            ]
          ]
        },
        areaM2: 150,
        distanceM: 0,
        containsAddressPoint: true
      },
      {
        id: "fixture-bld-flat-15x10-shed",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.720759002,
                58.35042331834
              ],
              [
                26.72082726231,
                58.350421862
              ],
              [
                26.72082934006,
                58.35044877515
              ],
              [
                26.7207610797,
                58.35045023149
              ],
              [
                26.720759002,
                58.35042331834
              ]
            ]
          ]
        },
        areaM2: 12,
        distanceM: 14.2,
        containsAddressPoint: false
      }
    ]
  },
  {
    addressId: "fixture-addr-5",
    candidates: [
      {
        id: "fixture-bld-gable-chimney",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72179524913,
                58.35045062809
              ],
              [
                26.72196589992,
                58.3504469858
              ],
              [
                26.72197144292,
                58.35051875414
              ],
              [
                26.72180079179,
                58.35052239644
              ],
              [
                26.72179524913,
                58.35045062809
              ]
            ]
          ]
        },
        areaM2: 80,
        distanceM: 0,
        containsAddressPoint: true
      },
      {
        id: "fixture-bld-gable-chimney-shed",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72208085158,
                58.35038612428
              ],
              [
                26.72214911176,
                58.35038466723
              ],
              [
                26.72215119052,
                58.35041158036
              ],
              [
                26.72208293029,
                58.35041303741
              ],
              [
                26.72208085158,
                58.35038612428
              ]
            ]
          ]
        },
        areaM2: 12,
        distanceM: 14.2,
        containsAddressPoint: false
      }
    ]
  },
  {
    addressId: "ads-3759881",
    candidates: [
      {
        id: "ehr-121388566",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57206244097,
                58.36548412721
              ],
              [
                24.57206515429,
                58.36548285802
              ],
              [
                24.57198387154,
                58.36543339019
              ],
              [
                24.57202695469,
                58.36541380303
              ],
              [
                24.57202453937,
                58.36541237725
              ],
              [
                24.57216346034,
                58.36534944209
              ],
              [
                24.57237935342,
                58.3654809108
              ],
              [
                24.57231489826,
                58.36551020118
              ],
              [
                24.57227468598,
                58.36548560011
              ],
              [
                24.57223974431,
                58.36550146957
              ],
              [
                24.57221230385,
                58.36548471253
              ],
              [
                24.57212698456,
                58.36552343423
              ],
              [
                24.57206244097,
                58.36548412721
              ]
            ]
          ]
        },
        areaM2: 224.139,
        distanceM: 0,
        containsAddressPoint: true
      },
      {
        id: "ehr-121413139",
        footprint: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57154340571,
                58.36579397447
              ],
              [
                24.5714295016,
                58.36572436037
              ],
              [
                24.57148921169,
                58.36569742617
              ],
              [
                24.57144123397,
                58.36566810087
              ],
              [
                24.57155980537,
                58.36561459537
              ],
              [
                24.57160484939,
                58.36564213802
              ],
              [
                24.57171748119,
                58.36559117303
              ],
              [
                24.5718343177,
                58.3656624797
              ],
              [
                24.57154340571,
                58.36579397447
              ]
            ]
          ]
        },
        areaM2: 271.113,
        distanceM: 31.9,
        containsAddressPoint: false
      }
    ]
  }
];

// fixtures/layouts/flat-15x10.json
var flat_15x10_default = {
  id: "a9d1843b-9c44-4eb9-9283-309d731b4668",
  createdAt: "2026-11-20T10:00:05.000Z",
  productId: "roofit-nuclick-180",
  params: {
    productId: "roofit-nuclick-180",
    setbacks: {
      eaveM: 0.3,
      ridgeM: 0.3,
      rakeM: 0.3,
      hipValleyM: 0.3,
      obstacleM: 0.3
    },
    mounting: "along_slope",
    includeFacetIds: null,
    minFacetAreaM2: 4
  },
  panels: [
    {
      id: "P1",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72043836312,
              58.35048326446
            ],
            [
              26.72044640079,
              58.350483093
            ],
            [
              26.72044782021,
              58.35050148142
            ],
            [
              26.72043978254,
              58.35050165288
            ],
            [
              26.72043836312,
              58.35048326446
            ]
          ]
        ]
      }
    },
    {
      id: "P2",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72043978254,
              58.35050165288
            ],
            [
              26.72044782021,
              58.35050148142
            ],
            [
              26.72044923964,
              58.35051986983
            ],
            [
              26.72044120197,
              58.35052004129
            ],
            [
              26.72043978254,
              58.35050165288
            ]
          ]
        ]
      }
    },
    {
      id: "P3",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72044120197,
              58.35052004129
            ],
            [
              26.72044923964,
              58.35051986983
            ],
            [
              26.72045065908,
              58.35053825825
            ],
            [
              26.7204426214,
              58.35053842971
            ],
            [
              26.72044120197,
              58.35052004129
            ]
          ]
        ]
      }
    },
    {
      id: "P4",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7204426214,
              58.35053842971
            ],
            [
              26.72045065908,
              58.35053825825
            ],
            [
              26.72045207851,
              58.35055664667
            ],
            [
              26.72044404082,
              58.35055681813
            ],
            [
              26.7204426214,
              58.35053842971
            ]
          ]
        ]
      }
    },
    {
      id: "P5",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72044640079,
              58.350483093
            ],
            [
              26.72045443845,
              58.35048292154
            ],
            [
              26.72045585789,
              58.35050130995
            ],
            [
              26.72044782021,
              58.35050148142
            ],
            [
              26.72044640079,
              58.350483093
            ]
          ]
        ]
      }
    },
    {
      id: "P6",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72044782021,
              58.35050148142
            ],
            [
              26.72045585789,
              58.35050130995
            ],
            [
              26.72045727732,
              58.35051969837
            ],
            [
              26.72044923964,
              58.35051986983
            ],
            [
              26.72044782021,
              58.35050148142
            ]
          ]
        ]
      }
    },
    {
      id: "P7",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72044923964,
              58.35051986983
            ],
            [
              26.72045727732,
              58.35051969837
            ],
            [
              26.72045869675,
              58.35053808679
            ],
            [
              26.72045065908,
              58.35053825825
            ],
            [
              26.72044923964,
              58.35051986983
            ]
          ]
        ]
      }
    },
    {
      id: "P8",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72045065908,
              58.35053825825
            ],
            [
              26.72045869675,
              58.35053808679
            ],
            [
              26.72046011619,
              58.3505564752
            ],
            [
              26.72045207851,
              58.35055664667
            ],
            [
              26.72045065908,
              58.35053825825
            ]
          ]
        ]
      }
    },
    {
      id: "P9",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72045443845,
              58.35048292154
            ],
            [
              26.72046247612,
              58.35048275007
            ],
            [
              26.72046389556,
              58.35050113849
            ],
            [
              26.72045585789,
              58.35050130995
            ],
            [
              26.72045443845,
              58.35048292154
            ]
          ]
        ]
      }
    },
    {
      id: "P10",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72045585789,
              58.35050130995
            ],
            [
              26.72046389556,
              58.35050113849
            ],
            [
              26.72046531499,
              58.35051952691
            ],
            [
              26.72045727732,
              58.35051969837
            ],
            [
              26.72045585789,
              58.35050130995
            ]
          ]
        ]
      }
    },
    {
      id: "P11",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72045727732,
              58.35051969837
            ],
            [
              26.72046531499,
              58.35051952691
            ],
            [
              26.72046673443,
              58.35053791532
            ],
            [
              26.72045869675,
              58.35053808679
            ],
            [
              26.72045727732,
              58.35051969837
            ]
          ]
        ]
      }
    },
    {
      id: "P12",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72045869675,
              58.35053808679
            ],
            [
              26.72046673443,
              58.35053791532
            ],
            [
              26.72046815387,
              58.35055630374
            ],
            [
              26.72046011619,
              58.3505564752
            ],
            [
              26.72045869675,
              58.35053808679
            ]
          ]
        ]
      }
    },
    {
      id: "P13",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72046247612,
              58.35048275007
            ],
            [
              26.72047051379,
              58.35048257861
            ],
            [
              26.72047193323,
              58.35050096703
            ],
            [
              26.72046389556,
              58.35050113849
            ],
            [
              26.72046247612,
              58.35048275007
            ]
          ]
        ]
      }
    },
    {
      id: "P14",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72046389556,
              58.35050113849
            ],
            [
              26.72047193323,
              58.35050096703
            ],
            [
              26.72047335267,
              58.35051935544
            ],
            [
              26.72046531499,
              58.35051952691
            ],
            [
              26.72046389556,
              58.35050113849
            ]
          ]
        ]
      }
    },
    {
      id: "P15",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72046531499,
              58.35051952691
            ],
            [
              26.72047335267,
              58.35051935544
            ],
            [
              26.72047477211,
              58.35053774386
            ],
            [
              26.72046673443,
              58.35053791532
            ],
            [
              26.72046531499,
              58.35051952691
            ]
          ]
        ]
      }
    },
    {
      id: "P16",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72046673443,
              58.35053791532
            ],
            [
              26.72047477211,
              58.35053774386
            ],
            [
              26.72047619156,
              58.35055613228
            ],
            [
              26.72046815387,
              58.35055630374
            ],
            [
              26.72046673443,
              58.35053791532
            ]
          ]
        ]
      }
    },
    {
      id: "P17",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72047051379,
              58.35048257861
            ],
            [
              26.72047855145,
              58.35048240715
            ],
            [
              26.7204799709,
              58.35050079556
            ],
            [
              26.72047193323,
              58.35050096703
            ],
            [
              26.72047051379,
              58.35048257861
            ]
          ]
        ]
      }
    },
    {
      id: "P18",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72047193323,
              58.35050096703
            ],
            [
              26.7204799709,
              58.35050079556
            ],
            [
              26.72048139034,
              58.35051918398
            ],
            [
              26.72047335267,
              58.35051935544
            ],
            [
              26.72047193323,
              58.35050096703
            ]
          ]
        ]
      }
    },
    {
      id: "P19",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72047335267,
              58.35051935544
            ],
            [
              26.72048139034,
              58.35051918398
            ],
            [
              26.72048280979,
              58.3505375724
            ],
            [
              26.72047477211,
              58.35053774386
            ],
            [
              26.72047335267,
              58.35051935544
            ]
          ]
        ]
      }
    },
    {
      id: "P20",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72047477211,
              58.35053774386
            ],
            [
              26.72048280979,
              58.3505375724
            ],
            [
              26.72048422924,
              58.35055596081
            ],
            [
              26.72047619156,
              58.35055613228
            ],
            [
              26.72047477211,
              58.35053774386
            ]
          ]
        ]
      }
    },
    {
      id: "P21",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72047855145,
              58.35048240715
            ],
            [
              26.72048658912,
              58.35048223568
            ],
            [
              26.72048800857,
              58.3505006241
            ],
            [
              26.7204799709,
              58.35050079556
            ],
            [
              26.72047855145,
              58.35048240715
            ]
          ]
        ]
      }
    },
    {
      id: "P22",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7204799709,
              58.35050079556
            ],
            [
              26.72048800857,
              58.3505006241
            ],
            [
              26.72048942802,
              58.35051901252
            ],
            [
              26.72048139034,
              58.35051918398
            ],
            [
              26.7204799709,
              58.35050079556
            ]
          ]
        ]
      }
    },
    {
      id: "P23",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72048139034,
              58.35051918398
            ],
            [
              26.72048942802,
              58.35051901252
            ],
            [
              26.72049084747,
              58.35053740093
            ],
            [
              26.72048280979,
              58.3505375724
            ],
            [
              26.72048139034,
              58.35051918398
            ]
          ]
        ]
      }
    },
    {
      id: "P24",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72048280979,
              58.3505375724
            ],
            [
              26.72049084747,
              58.35053740093
            ],
            [
              26.72049226692,
              58.35055578935
            ],
            [
              26.72048422924,
              58.35055596081
            ],
            [
              26.72048280979,
              58.3505375724
            ]
          ]
        ]
      }
    },
    {
      id: "P25",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72048658912,
              58.35048223568
            ],
            [
              26.72049462679,
              58.35048206422
            ],
            [
              26.72049604624,
              58.35050045263
            ],
            [
              26.72048800857,
              58.3505006241
            ],
            [
              26.72048658912,
              58.35048223568
            ]
          ]
        ]
      }
    },
    {
      id: "P26",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72048800857,
              58.3505006241
            ],
            [
              26.72049604624,
              58.35050045263
            ],
            [
              26.72049746569,
              58.35051884105
            ],
            [
              26.72048942802,
              58.35051901252
            ],
            [
              26.72048800857,
              58.3505006241
            ]
          ]
        ]
      }
    },
    {
      id: "P27",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72048942802,
              58.35051901252
            ],
            [
              26.72049746569,
              58.35051884105
            ],
            [
              26.72049888515,
              58.35053722947
            ],
            [
              26.72049084747,
              58.35053740093
            ],
            [
              26.72048942802,
              58.35051901252
            ]
          ]
        ]
      }
    },
    {
      id: "P28",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72049084747,
              58.35053740093
            ],
            [
              26.72049888515,
              58.35053722947
            ],
            [
              26.72050030461,
              58.35055561789
            ],
            [
              26.72049226692,
              58.35055578935
            ],
            [
              26.72049084747,
              58.35053740093
            ]
          ]
        ]
      }
    },
    {
      id: "P29",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72049462679,
              58.35048206422
            ],
            [
              26.72050266445,
              58.35048189275
            ],
            [
              26.72050408391,
              58.35050028117
            ],
            [
              26.72049604624,
              58.35050045263
            ],
            [
              26.72049462679,
              58.35048206422
            ]
          ]
        ]
      }
    },
    {
      id: "P30",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72049604624,
              58.35050045263
            ],
            [
              26.72050408391,
              58.35050028117
            ],
            [
              26.72050550337,
              58.35051866959
            ],
            [
              26.72049746569,
              58.35051884105
            ],
            [
              26.72049604624,
              58.35050045263
            ]
          ]
        ]
      }
    },
    {
      id: "P31",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72049746569,
              58.35051884105
            ],
            [
              26.72050550337,
              58.35051866959
            ],
            [
              26.72050692283,
              58.350537058
            ],
            [
              26.72049888515,
              58.35053722947
            ],
            [
              26.72049746569,
              58.35051884105
            ]
          ]
        ]
      }
    },
    {
      id: "P32",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72049888515,
              58.35053722947
            ],
            [
              26.72050692283,
              58.350537058
            ],
            [
              26.72050834229,
              58.35055544642
            ],
            [
              26.72050030461,
              58.35055561789
            ],
            [
              26.72049888515,
              58.35053722947
            ]
          ]
        ]
      }
    },
    {
      id: "P33",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72050266445,
              58.35048189275
            ],
            [
              26.72051070212,
              58.35048172129
            ],
            [
              26.72051212158,
              58.3505001097
            ],
            [
              26.72050408391,
              58.35050028117
            ],
            [
              26.72050266445,
              58.35048189275
            ]
          ]
        ]
      }
    },
    {
      id: "P34",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72050408391,
              58.35050028117
            ],
            [
              26.72051212158,
              58.3505001097
            ],
            [
              26.72051354104,
              58.35051849812
            ],
            [
              26.72050550337,
              58.35051866959
            ],
            [
              26.72050408391,
              58.35050028117
            ]
          ]
        ]
      }
    },
    {
      id: "P35",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72050550337,
              58.35051866959
            ],
            [
              26.72051354104,
              58.35051849812
            ],
            [
              26.72051496051,
              58.35053688654
            ],
            [
              26.72050692283,
              58.350537058
            ],
            [
              26.72050550337,
              58.35051866959
            ]
          ]
        ]
      }
    },
    {
      id: "P36",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72050692283,
              58.350537058
            ],
            [
              26.72051496051,
              58.35053688654
            ],
            [
              26.72051637997,
              58.35055527495
            ],
            [
              26.72050834229,
              58.35055544642
            ],
            [
              26.72050692283,
              58.350537058
            ]
          ]
        ]
      }
    },
    {
      id: "P37",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72051070212,
              58.35048172129
            ],
            [
              26.72051873979,
              58.35048154982
            ],
            [
              26.72052015925,
              58.35049993824
            ],
            [
              26.72051212158,
              58.3505001097
            ],
            [
              26.72051070212,
              58.35048172129
            ]
          ]
        ]
      }
    },
    {
      id: "P38",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72051212158,
              58.3505001097
            ],
            [
              26.72052015925,
              58.35049993824
            ],
            [
              26.72052157872,
              58.35051832665
            ],
            [
              26.72051354104,
              58.35051849812
            ],
            [
              26.72051212158,
              58.3505001097
            ]
          ]
        ]
      }
    },
    {
      id: "P39",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72051354104,
              58.35051849812
            ],
            [
              26.72052157872,
              58.35051832665
            ],
            [
              26.72052299819,
              58.35053671507
            ],
            [
              26.72051496051,
              58.35053688654
            ],
            [
              26.72051354104,
              58.35051849812
            ]
          ]
        ]
      }
    },
    {
      id: "P40",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72051496051,
              58.35053688654
            ],
            [
              26.72052299819,
              58.35053671507
            ],
            [
              26.72052441766,
              58.35055510349
            ],
            [
              26.72051637997,
              58.35055527495
            ],
            [
              26.72051496051,
              58.35053688654
            ]
          ]
        ]
      }
    },
    {
      id: "P41",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72051873979,
              58.35048154982
            ],
            [
              26.72052677745,
              58.35048137835
            ],
            [
              26.72052819692,
              58.35049976677
            ],
            [
              26.72052015925,
              58.35049993824
            ],
            [
              26.72051873979,
              58.35048154982
            ]
          ]
        ]
      }
    },
    {
      id: "P42",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72052015925,
              58.35049993824
            ],
            [
              26.72052819692,
              58.35049976677
            ],
            [
              26.72052961639,
              58.35051815519
            ],
            [
              26.72052157872,
              58.35051832665
            ],
            [
              26.72052015925,
              58.35049993824
            ]
          ]
        ]
      }
    },
    {
      id: "P43",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72052157872,
              58.35051832665
            ],
            [
              26.72052961639,
              58.35051815519
            ],
            [
              26.72053103587,
              58.3505365436
            ],
            [
              26.72052299819,
              58.35053671507
            ],
            [
              26.72052157872,
              58.35051832665
            ]
          ]
        ]
      }
    },
    {
      id: "P44",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72052299819,
              58.35053671507
            ],
            [
              26.72053103587,
              58.3505365436
            ],
            [
              26.72053245534,
              58.35055493202
            ],
            [
              26.72052441766,
              58.35055510349
            ],
            [
              26.72052299819,
              58.35053671507
            ]
          ]
        ]
      }
    },
    {
      id: "P45",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72052677745,
              58.35048137835
            ],
            [
              26.72053481512,
              58.35048120689
            ],
            [
              26.72053623459,
              58.3504995953
            ],
            [
              26.72052819692,
              58.35049976677
            ],
            [
              26.72052677745,
              58.35048137835
            ]
          ]
        ]
      }
    },
    {
      id: "P46",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72052819692,
              58.35049976677
            ],
            [
              26.72053623459,
              58.3504995953
            ],
            [
              26.72053765407,
              58.35051798372
            ],
            [
              26.72052961639,
              58.35051815519
            ],
            [
              26.72052819692,
              58.35049976677
            ]
          ]
        ]
      }
    },
    {
      id: "P47",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72052961639,
              58.35051815519
            ],
            [
              26.72053765407,
              58.35051798372
            ],
            [
              26.72053907354,
              58.35053637214
            ],
            [
              26.72053103587,
              58.3505365436
            ],
            [
              26.72052961639,
              58.35051815519
            ]
          ]
        ]
      }
    },
    {
      id: "P48",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72053103587,
              58.3505365436
            ],
            [
              26.72053907354,
              58.35053637214
            ],
            [
              26.72054049302,
              58.35055476055
            ],
            [
              26.72053245534,
              58.35055493202
            ],
            [
              26.72053103587,
              58.3505365436
            ]
          ]
        ]
      }
    },
    {
      id: "P49",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72053481512,
              58.35048120689
            ],
            [
              26.72054285278,
              58.35048103542
            ],
            [
              26.72054427226,
              58.35049942384
            ],
            [
              26.72053623459,
              58.3504995953
            ],
            [
              26.72053481512,
              58.35048120689
            ]
          ]
        ]
      }
    },
    {
      id: "P50",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72053623459,
              58.3504995953
            ],
            [
              26.72054427226,
              58.35049942384
            ],
            [
              26.72054569174,
              58.35051781225
            ],
            [
              26.72053765407,
              58.35051798372
            ],
            [
              26.72053623459,
              58.3504995953
            ]
          ]
        ]
      }
    },
    {
      id: "P51",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72053765407,
              58.35051798372
            ],
            [
              26.72054569174,
              58.35051781225
            ],
            [
              26.72054711122,
              58.35053620067
            ],
            [
              26.72053907354,
              58.35053637214
            ],
            [
              26.72053765407,
              58.35051798372
            ]
          ]
        ]
      }
    },
    {
      id: "P52",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72053907354,
              58.35053637214
            ],
            [
              26.72054711122,
              58.35053620067
            ],
            [
              26.72054853071,
              58.35055458909
            ],
            [
              26.72054049302,
              58.35055476055
            ],
            [
              26.72053907354,
              58.35053637214
            ]
          ]
        ]
      }
    },
    {
      id: "P53",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72054285278,
              58.35048103542
            ],
            [
              26.72055089045,
              58.35048086395
            ],
            [
              26.72055230993,
              58.35049925237
            ],
            [
              26.72054427226,
              58.35049942384
            ],
            [
              26.72054285278,
              58.35048103542
            ]
          ]
        ]
      }
    },
    {
      id: "P54",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72054427226,
              58.35049942384
            ],
            [
              26.72055230993,
              58.35049925237
            ],
            [
              26.72055372942,
              58.35051764078
            ],
            [
              26.72054569174,
              58.35051781225
            ],
            [
              26.72054427226,
              58.35049942384
            ]
          ]
        ]
      }
    },
    {
      id: "P55",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72054569174,
              58.35051781225
            ],
            [
              26.72055372942,
              58.35051764078
            ],
            [
              26.7205551489,
              58.3505360292
            ],
            [
              26.72054711122,
              58.35053620067
            ],
            [
              26.72054569174,
              58.35051781225
            ]
          ]
        ]
      }
    },
    {
      id: "P56",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72054711122,
              58.35053620067
            ],
            [
              26.7205551489,
              58.3505360292
            ],
            [
              26.72055656839,
              58.35055441762
            ],
            [
              26.72054853071,
              58.35055458909
            ],
            [
              26.72054711122,
              58.35053620067
            ]
          ]
        ]
      }
    },
    {
      id: "P57",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72055089045,
              58.35048086395
            ],
            [
              26.72055892812,
              58.35048069248
            ],
            [
              26.7205603476,
              58.3504990809
            ],
            [
              26.72055230993,
              58.35049925237
            ],
            [
              26.72055089045,
              58.35048086395
            ]
          ]
        ]
      }
    },
    {
      id: "P58",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72055230993,
              58.35049925237
            ],
            [
              26.7205603476,
              58.3504990809
            ],
            [
              26.72056176709,
              58.35051746932
            ],
            [
              26.72055372942,
              58.35051764078
            ],
            [
              26.72055230993,
              58.35049925237
            ]
          ]
        ]
      }
    },
    {
      id: "P59",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72055372942,
              58.35051764078
            ],
            [
              26.72056176709,
              58.35051746932
            ],
            [
              26.72056318658,
              58.35053585773
            ],
            [
              26.7205551489,
              58.3505360292
            ],
            [
              26.72055372942,
              58.35051764078
            ]
          ]
        ]
      }
    },
    {
      id: "P60",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7205551489,
              58.3505360292
            ],
            [
              26.72056318658,
              58.35053585773
            ],
            [
              26.72056460607,
              58.35055424615
            ],
            [
              26.72055656839,
              58.35055441762
            ],
            [
              26.7205551489,
              58.3505360292
            ]
          ]
        ]
      }
    },
    {
      id: "P61",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72055892812,
              58.35048069248
            ],
            [
              26.72056696578,
              58.35048052101
            ],
            [
              26.72056838527,
              58.35049890943
            ],
            [
              26.7205603476,
              58.3504990809
            ],
            [
              26.72055892812,
              58.35048069248
            ]
          ]
        ]
      }
    },
    {
      id: "P62",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7205603476,
              58.3504990809
            ],
            [
              26.72056838527,
              58.35049890943
            ],
            [
              26.72056980476,
              58.35051729785
            ],
            [
              26.72056176709,
              58.35051746932
            ],
            [
              26.7205603476,
              58.3504990809
            ]
          ]
        ]
      }
    },
    {
      id: "P63",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72056176709,
              58.35051746932
            ],
            [
              26.72056980476,
              58.35051729785
            ],
            [
              26.72057122426,
              58.35053568626
            ],
            [
              26.72056318658,
              58.35053585773
            ],
            [
              26.72056176709,
              58.35051746932
            ]
          ]
        ]
      }
    },
    {
      id: "P64",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72056318658,
              58.35053585773
            ],
            [
              26.72057122426,
              58.35053568626
            ],
            [
              26.72057264375,
              58.35055407468
            ],
            [
              26.72056460607,
              58.35055424615
            ],
            [
              26.72056318658,
              58.35053585773
            ]
          ]
        ]
      }
    },
    {
      id: "P65",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72056696578,
              58.35048052101
            ],
            [
              26.72057500345,
              58.35048034954
            ],
            [
              26.72057642294,
              58.35049873796
            ],
            [
              26.72056838527,
              58.35049890943
            ],
            [
              26.72056696578,
              58.35048052101
            ]
          ]
        ]
      }
    },
    {
      id: "P66",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72056838527,
              58.35049890943
            ],
            [
              26.72057642294,
              58.35049873796
            ],
            [
              26.72057784244,
              58.35051712638
            ],
            [
              26.72056980476,
              58.35051729785
            ],
            [
              26.72056838527,
              58.35049890943
            ]
          ]
        ]
      }
    },
    {
      id: "P67",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72056980476,
              58.35051729785
            ],
            [
              26.72057784244,
              58.35051712638
            ],
            [
              26.72057926194,
              58.35053551479
            ],
            [
              26.72057122426,
              58.35053568626
            ],
            [
              26.72056980476,
              58.35051729785
            ]
          ]
        ]
      }
    },
    {
      id: "P68",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72057122426,
              58.35053568626
            ],
            [
              26.72057926194,
              58.35053551479
            ],
            [
              26.72058068144,
              58.35055390321
            ],
            [
              26.72057264375,
              58.35055407468
            ],
            [
              26.72057122426,
              58.35053568626
            ]
          ]
        ]
      }
    },
    {
      id: "P69",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72057500345,
              58.35048034954
            ],
            [
              26.72058304111,
              58.35048017807
            ],
            [
              26.72058446061,
              58.35049856649
            ],
            [
              26.72057642294,
              58.35049873796
            ],
            [
              26.72057500345,
              58.35048034954
            ]
          ]
        ]
      }
    },
    {
      id: "P70",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72057642294,
              58.35049873796
            ],
            [
              26.72058446061,
              58.35049856649
            ],
            [
              26.72058588011,
              58.35051695491
            ],
            [
              26.72057784244,
              58.35051712638
            ],
            [
              26.72057642294,
              58.35049873796
            ]
          ]
        ]
      }
    },
    {
      id: "P71",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72057784244,
              58.35051712638
            ],
            [
              26.72058588011,
              58.35051695491
            ],
            [
              26.72058729961,
              58.35053534332
            ],
            [
              26.72057926194,
              58.35053551479
            ],
            [
              26.72057784244,
              58.35051712638
            ]
          ]
        ]
      }
    },
    {
      id: "P72",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72057926194,
              58.35053551479
            ],
            [
              26.72058729961,
              58.35053534332
            ],
            [
              26.72058871912,
              58.35055373174
            ],
            [
              26.72058068144,
              58.35055390321
            ],
            [
              26.72057926194,
              58.35053551479
            ]
          ]
        ]
      }
    },
    {
      id: "P73",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72058304111,
              58.35048017807
            ],
            [
              26.72059107878,
              58.3504800066
            ],
            [
              26.72059249828,
              58.35049839502
            ],
            [
              26.72058446061,
              58.35049856649
            ],
            [
              26.72058304111,
              58.35048017807
            ]
          ]
        ]
      }
    },
    {
      id: "P74",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72058446061,
              58.35049856649
            ],
            [
              26.72059249828,
              58.35049839502
            ],
            [
              26.72059391779,
              58.35051678344
            ],
            [
              26.72058588011,
              58.35051695491
            ],
            [
              26.72058446061,
              58.35049856649
            ]
          ]
        ]
      }
    },
    {
      id: "P75",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72058588011,
              58.35051695491
            ],
            [
              26.72059391779,
              58.35051678344
            ],
            [
              26.72059533729,
              58.35053517185
            ],
            [
              26.72058729961,
              58.35053534332
            ],
            [
              26.72058588011,
              58.35051695491
            ]
          ]
        ]
      }
    },
    {
      id: "P76",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72058729961,
              58.35053534332
            ],
            [
              26.72059533729,
              58.35053517185
            ],
            [
              26.7205967568,
              58.35055356027
            ],
            [
              26.72058871912,
              58.35055373174
            ],
            [
              26.72058729961,
              58.35053534332
            ]
          ]
        ]
      }
    },
    {
      id: "P77",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72059107878,
              58.3504800066
            ],
            [
              26.72059911644,
              58.35047983513
            ],
            [
              26.72060053595,
              58.35049822355
            ],
            [
              26.72059249828,
              58.35049839502
            ],
            [
              26.72059107878,
              58.3504800066
            ]
          ]
        ]
      }
    },
    {
      id: "P78",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72059249828,
              58.35049839502
            ],
            [
              26.72060053595,
              58.35049822355
            ],
            [
              26.72060195546,
              58.35051661196
            ],
            [
              26.72059391779,
              58.35051678344
            ],
            [
              26.72059249828,
              58.35049839502
            ]
          ]
        ]
      }
    },
    {
      id: "P79",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72059391779,
              58.35051678344
            ],
            [
              26.72060195546,
              58.35051661196
            ],
            [
              26.72060337497,
              58.35053500038
            ],
            [
              26.72059533729,
              58.35053517185
            ],
            [
              26.72059391779,
              58.35051678344
            ]
          ]
        ]
      }
    },
    {
      id: "P80",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72059533729,
              58.35053517185
            ],
            [
              26.72060337497,
              58.35053500038
            ],
            [
              26.72060479448,
              58.3505533888
            ],
            [
              26.7205967568,
              58.35055356027
            ],
            [
              26.72059533729,
              58.35053517185
            ]
          ]
        ]
      }
    },
    {
      id: "P81",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72059911644,
              58.35047983513
            ],
            [
              26.72060715411,
              58.35047966366
            ],
            [
              26.72060857362,
              58.35049805208
            ],
            [
              26.72060053595,
              58.35049822355
            ],
            [
              26.72059911644,
              58.35047983513
            ]
          ]
        ]
      }
    },
    {
      id: "P82",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72060053595,
              58.35049822355
            ],
            [
              26.72060857362,
              58.35049805208
            ],
            [
              26.72060999313,
              58.35051644049
            ],
            [
              26.72060195546,
              58.35051661196
            ],
            [
              26.72060053595,
              58.35049822355
            ]
          ]
        ]
      }
    },
    {
      id: "P83",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72060195546,
              58.35051661196
            ],
            [
              26.72060999313,
              58.35051644049
            ],
            [
              26.72061141265,
              58.35053482891
            ],
            [
              26.72060337497,
              58.35053500038
            ],
            [
              26.72060195546,
              58.35051661196
            ]
          ]
        ]
      }
    },
    {
      id: "P84",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72060337497,
              58.35053500038
            ],
            [
              26.72061141265,
              58.35053482891
            ],
            [
              26.72061283216,
              58.35055321732
            ],
            [
              26.72060479448,
              58.3505533888
            ],
            [
              26.72060337497,
              58.35053500038
            ]
          ]
        ]
      }
    },
    {
      id: "P85",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72060715411,
              58.35047966366
            ],
            [
              26.72061519177,
              58.35047949219
            ],
            [
              26.72061661129,
              58.3504978806
            ],
            [
              26.72060857362,
              58.35049805208
            ],
            [
              26.72060715411,
              58.35047966366
            ]
          ]
        ]
      }
    },
    {
      id: "P86",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72060857362,
              58.35049805208
            ],
            [
              26.72061661129,
              58.3504978806
            ],
            [
              26.72061803081,
              58.35051626902
            ],
            [
              26.72060999313,
              58.35051644049
            ],
            [
              26.72060857362,
              58.35049805208
            ]
          ]
        ]
      }
    },
    {
      id: "P87",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72060999313,
              58.35051644049
            ],
            [
              26.72061803081,
              58.35051626902
            ],
            [
              26.72061945033,
              58.35053465744
            ],
            [
              26.72061141265,
              58.35053482891
            ],
            [
              26.72060999313,
              58.35051644049
            ]
          ]
        ]
      }
    },
    {
      id: "P88",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72061141265,
              58.35053482891
            ],
            [
              26.72061945033,
              58.35053465744
            ],
            [
              26.72062086985,
              58.35055304585
            ],
            [
              26.72061283216,
              58.35055321732
            ],
            [
              26.72061141265,
              58.35053482891
            ]
          ]
        ]
      }
    },
    {
      id: "P89",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72061519177,
              58.35047949219
            ],
            [
              26.72062322944,
              58.35047932072
            ],
            [
              26.72062464896,
              58.35049770913
            ],
            [
              26.72061661129,
              58.3504978806
            ],
            [
              26.72061519177,
              58.35047949219
            ]
          ]
        ]
      }
    },
    {
      id: "P90",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72061661129,
              58.3504978806
            ],
            [
              26.72062464896,
              58.35049770913
            ],
            [
              26.72062606848,
              58.35051609755
            ],
            [
              26.72061803081,
              58.35051626902
            ],
            [
              26.72061661129,
              58.3504978806
            ]
          ]
        ]
      }
    },
    {
      id: "P91",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72061803081,
              58.35051626902
            ],
            [
              26.72062606848,
              58.35051609755
            ],
            [
              26.720627488,
              58.35053448596
            ],
            [
              26.72061945033,
              58.35053465744
            ],
            [
              26.72061803081,
              58.35051626902
            ]
          ]
        ]
      }
    },
    {
      id: "P92",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72061945033,
              58.35053465744
            ],
            [
              26.720627488,
              58.35053448596
            ],
            [
              26.72062890753,
              58.35055287438
            ],
            [
              26.72062086985,
              58.35055304585
            ],
            [
              26.72061945033,
              58.35053465744
            ]
          ]
        ]
      }
    },
    {
      id: "P93",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72062322944,
              58.35047932072
            ],
            [
              26.7206312671,
              58.35047914924
            ],
            [
              26.72063268663,
              58.35049753766
            ],
            [
              26.72062464896,
              58.35049770913
            ],
            [
              26.72062322944,
              58.35047932072
            ]
          ]
        ]
      }
    },
    {
      id: "P94",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72062464896,
              58.35049770913
            ],
            [
              26.72063268663,
              58.35049753766
            ],
            [
              26.72063410615,
              58.35051592607
            ],
            [
              26.72062606848,
              58.35051609755
            ],
            [
              26.72062464896,
              58.35049770913
            ]
          ]
        ]
      }
    },
    {
      id: "P95",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72062606848,
              58.35051609755
            ],
            [
              26.72063410615,
              58.35051592607
            ],
            [
              26.72063552568,
              58.35053431449
            ],
            [
              26.720627488,
              58.35053448596
            ],
            [
              26.72062606848,
              58.35051609755
            ]
          ]
        ]
      }
    },
    {
      id: "P96",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.720627488,
              58.35053448596
            ],
            [
              26.72063552568,
              58.35053431449
            ],
            [
              26.72063694521,
              58.3505527029
            ],
            [
              26.72062890753,
              58.35055287438
            ],
            [
              26.720627488,
              58.35053448596
            ]
          ]
        ]
      }
    },
    {
      id: "P97",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7206312671,
              58.35047914924
            ],
            [
              26.72063930477,
              58.35047897777
            ],
            [
              26.7206407243,
              58.35049736618
            ],
            [
              26.72063268663,
              58.35049753766
            ],
            [
              26.7206312671,
              58.35047914924
            ]
          ]
        ]
      }
    },
    {
      id: "P98",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72063268663,
              58.35049753766
            ],
            [
              26.7206407243,
              58.35049736618
            ],
            [
              26.72064214383,
              58.3505157546
            ],
            [
              26.72063410615,
              58.35051592607
            ],
            [
              26.72063268663,
              58.35049753766
            ]
          ]
        ]
      }
    },
    {
      id: "P99",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72063410615,
              58.35051592607
            ],
            [
              26.72064214383,
              58.3505157546
            ],
            [
              26.72064356336,
              58.35053414302
            ],
            [
              26.72063552568,
              58.35053431449
            ],
            [
              26.72063410615,
              58.35051592607
            ]
          ]
        ]
      }
    },
    {
      id: "P100",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72063552568,
              58.35053431449
            ],
            [
              26.72064356336,
              58.35053414302
            ],
            [
              26.72064498289,
              58.35055253143
            ],
            [
              26.72063694521,
              58.3505527029
            ],
            [
              26.72063552568,
              58.35053431449
            ]
          ]
        ]
      }
    },
    {
      id: "P101",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72063930477,
              58.35047897777
            ],
            [
              26.72064734243,
              58.3504788063
            ],
            [
              26.72064876197,
              58.35049719471
            ],
            [
              26.7206407243,
              58.35049736618
            ],
            [
              26.72063930477,
              58.35047897777
            ]
          ]
        ]
      }
    },
    {
      id: "P102",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7206407243,
              58.35049736618
            ],
            [
              26.72064876197,
              58.35049719471
            ],
            [
              26.7206501815,
              58.35051558313
            ],
            [
              26.72064214383,
              58.3505157546
            ],
            [
              26.7206407243,
              58.35049736618
            ]
          ]
        ]
      }
    },
    {
      id: "P103",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72064214383,
              58.3505157546
            ],
            [
              26.7206501815,
              58.35051558313
            ],
            [
              26.72065160104,
              58.35053397154
            ],
            [
              26.72064356336,
              58.35053414302
            ],
            [
              26.72064214383,
              58.3505157546
            ]
          ]
        ]
      }
    },
    {
      id: "P104",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72064356336,
              58.35053414302
            ],
            [
              26.72065160104,
              58.35053397154
            ],
            [
              26.72065302057,
              58.35055235996
            ],
            [
              26.72064498289,
              58.35055253143
            ],
            [
              26.72064356336,
              58.35053414302
            ]
          ]
        ]
      }
    },
    {
      id: "P105",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72064734243,
              58.3504788063
            ],
            [
              26.7206553801,
              58.35047863482
            ],
            [
              26.72065679964,
              58.35049702324
            ],
            [
              26.72064876197,
              58.35049719471
            ],
            [
              26.72064734243,
              58.3504788063
            ]
          ]
        ]
      }
    },
    {
      id: "P106",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72064876197,
              58.35049719471
            ],
            [
              26.72065679964,
              58.35049702324
            ],
            [
              26.72065821917,
              58.35051541165
            ],
            [
              26.7206501815,
              58.35051558313
            ],
            [
              26.72064876197,
              58.35049719471
            ]
          ]
        ]
      }
    },
    {
      id: "P107",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7206501815,
              58.35051558313
            ],
            [
              26.72065821917,
              58.35051541165
            ],
            [
              26.72065963871,
              58.35053380007
            ],
            [
              26.72065160104,
              58.35053397154
            ],
            [
              26.7206501815,
              58.35051558313
            ]
          ]
        ]
      }
    },
    {
      id: "P108",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72065160104,
              58.35053397154
            ],
            [
              26.72065963871,
              58.35053380007
            ],
            [
              26.72066105825,
              58.35055218848
            ],
            [
              26.72065302057,
              58.35055235996
            ],
            [
              26.72065160104,
              58.35053397154
            ]
          ]
        ]
      }
    },
    {
      id: "P109",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7206553801,
              58.35047863482
            ],
            [
              26.72066341776,
              58.35047846335
            ],
            [
              26.7206648373,
              58.35049685176
            ],
            [
              26.72065679964,
              58.35049702324
            ],
            [
              26.7206553801,
              58.35047863482
            ]
          ]
        ]
      }
    },
    {
      id: "P110",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72065679964,
              58.35049702324
            ],
            [
              26.7206648373,
              58.35049685176
            ],
            [
              26.72066625685,
              58.35051524018
            ],
            [
              26.72065821917,
              58.35051541165
            ],
            [
              26.72065679964,
              58.35049702324
            ]
          ]
        ]
      }
    },
    {
      id: "P111",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72065821917,
              58.35051541165
            ],
            [
              26.72066625685,
              58.35051524018
            ],
            [
              26.72066767639,
              58.35053362859
            ],
            [
              26.72065963871,
              58.35053380007
            ],
            [
              26.72065821917,
              58.35051541165
            ]
          ]
        ]
      }
    },
    {
      id: "P112",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72065963871,
              58.35053380007
            ],
            [
              26.72066767639,
              58.35053362859
            ],
            [
              26.72066909594,
              58.35055201701
            ],
            [
              26.72066105825,
              58.35055218848
            ],
            [
              26.72065963871,
              58.35053380007
            ]
          ]
        ]
      }
    },
    {
      id: "P113",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72066341776,
              58.35047846335
            ],
            [
              26.72067145543,
              58.35047829187
            ],
            [
              26.72067287497,
              58.35049668028
            ],
            [
              26.7206648373,
              58.35049685176
            ],
            [
              26.72066341776,
              58.35047846335
            ]
          ]
        ]
      }
    },
    {
      id: "P114",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7206648373,
              58.35049685176
            ],
            [
              26.72067287497,
              58.35049668028
            ],
            [
              26.72067429452,
              58.3505150687
            ],
            [
              26.72066625685,
              58.35051524018
            ],
            [
              26.7206648373,
              58.35049685176
            ]
          ]
        ]
      }
    },
    {
      id: "P115",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72066625685,
              58.35051524018
            ],
            [
              26.72067429452,
              58.3505150687
            ],
            [
              26.72067571407,
              58.35053345711
            ],
            [
              26.72066767639,
              58.35053362859
            ],
            [
              26.72066625685,
              58.35051524018
            ]
          ]
        ]
      }
    },
    {
      id: "P116",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72066767639,
              58.35053362859
            ],
            [
              26.72067571407,
              58.35053345711
            ],
            [
              26.72067713362,
              58.35055184553
            ],
            [
              26.72066909594,
              58.35055201701
            ],
            [
              26.72066767639,
              58.35053362859
            ]
          ]
        ]
      }
    },
    {
      id: "P117",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72067145543,
              58.35047829187
            ],
            [
              26.72067949309,
              58.35047812039
            ],
            [
              26.72068091264,
              58.35049650881
            ],
            [
              26.72067287497,
              58.35049668028
            ],
            [
              26.72067145543,
              58.35047829187
            ]
          ]
        ]
      }
    },
    {
      id: "P118",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72067287497,
              58.35049668028
            ],
            [
              26.72068091264,
              58.35049650881
            ],
            [
              26.72068233219,
              58.35051489722
            ],
            [
              26.72067429452,
              58.3505150687
            ],
            [
              26.72067287497,
              58.35049668028
            ]
          ]
        ]
      }
    },
    {
      id: "P119",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72067429452,
              58.3505150687
            ],
            [
              26.72068233219,
              58.35051489722
            ],
            [
              26.72068375175,
              58.35053328564
            ],
            [
              26.72067571407,
              58.35053345711
            ],
            [
              26.72067429452,
              58.3505150687
            ]
          ]
        ]
      }
    },
    {
      id: "P120",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72067571407,
              58.35053345711
            ],
            [
              26.72068375175,
              58.35053328564
            ],
            [
              26.7206851713,
              58.35055167405
            ],
            [
              26.72067713362,
              58.35055184553
            ],
            [
              26.72067571407,
              58.35053345711
            ]
          ]
        ]
      }
    }
  ],
  perFacet: [
    {
      facetId: "F1",
      included: true,
      panelCount: 120,
      kwp: 21.6,
      annualKwh: 18071.28,
      excludedReason: null
    }
  ],
  totals: {
    panelCount: 120,
    kwp: 21.6,
    annualKwh: 18071.28,
    usableAreaM2: 115.923
  },
  production: {
    method: "simple",
    assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
  }
};

// fixtures/layouts/gable-chimney.json
var gable_chimney_default = {
  id: "8287f2d5-a239-4fe3-9848-23a51377c25b",
  createdAt: "2026-11-20T10:00:05.000Z",
  productId: "roofit-nuclick-180",
  params: {
    productId: "roofit-nuclick-180",
    setbacks: {
      eaveM: 0.3,
      ridgeM: 0.3,
      rakeM: 0.3,
      hipValleyM: 0.3,
      obstacleM: 0.3
    },
    mounting: "along_slope",
    includeFacetIds: null,
    minFacetAreaM2: 4
  },
  panels: [
    {
      id: "P1",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72180451741,
              58.35046639107
            ],
            [
              26.72181255507,
              58.35046621953
            ],
            [
              26.72181378569,
              58.35048215406
            ],
            [
              26.72180574803,
              58.3504823256
            ],
            [
              26.72180451741,
              58.35046639107
            ]
          ]
        ]
      }
    },
    {
      id: "P2",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72181255507,
              58.35046621953
            ],
            [
              26.72182059272,
              58.35046604798
            ],
            [
              26.72182182335,
              58.35048198251
            ],
            [
              26.72181378569,
              58.35048215406
            ],
            [
              26.72181255507,
              58.35046621953
            ]
          ]
        ]
      }
    },
    {
      id: "P3",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72182059272,
              58.35046604798
            ],
            [
              26.72182863038,
              58.35046587643
            ],
            [
              26.72182986101,
              58.35048181096
            ],
            [
              26.72182182335,
              58.35048198251
            ],
            [
              26.72182059272,
              58.35046604798
            ]
          ]
        ]
      }
    },
    {
      id: "P4",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72182863038,
              58.35046587643
            ],
            [
              26.72183666803,
              58.35046570488
            ],
            [
              26.72183789867,
              58.35048163941
            ],
            [
              26.72182986101,
              58.35048181096
            ],
            [
              26.72182863038,
              58.35046587643
            ]
          ]
        ]
      }
    },
    {
      id: "P5",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.721860781,
              58.35046519023
            ],
            [
              26.72186881866,
              58.35046501868
            ],
            [
              26.72187004931,
              58.35048095321
            ],
            [
              26.72186201165,
              58.35048112476
            ],
            [
              26.721860781,
              58.35046519023
            ]
          ]
        ]
      }
    },
    {
      id: "P6",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72186881866,
              58.35046501868
            ],
            [
              26.72187685631,
              58.35046484713
            ],
            [
              26.72187808697,
              58.35048078166
            ],
            [
              26.72187004931,
              58.35048095321
            ],
            [
              26.72186881866,
              58.35046501868
            ]
          ]
        ]
      }
    },
    {
      id: "P7",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72187685631,
              58.35046484713
            ],
            [
              26.72188489397,
              58.35046467558
            ],
            [
              26.72188612463,
              58.35048061011
            ],
            [
              26.72187808697,
              58.35048078166
            ],
            [
              26.72187685631,
              58.35046484713
            ]
          ]
        ]
      }
    },
    {
      id: "P8",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72188489397,
              58.35046467558
            ],
            [
              26.72189293162,
              58.35046450402
            ],
            [
              26.72189416229,
              58.35048043855
            ],
            [
              26.72188612463,
              58.35048061011
            ],
            [
              26.72188489397,
              58.35046467558
            ]
          ]
        ]
      }
    },
    {
      id: "P9",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72189293162,
              58.35046450402
            ],
            [
              26.72190096928,
              58.35046433247
            ],
            [
              26.72190219995,
              58.350480267
            ],
            [
              26.72189416229,
              58.35048043855
            ],
            [
              26.72189293162,
              58.35046450402
            ]
          ]
        ]
      }
    },
    {
      id: "P10",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72190096928,
              58.35046433247
            ],
            [
              26.72190900694,
              58.35046416092
            ],
            [
              26.72191023761,
              58.35048009545
            ],
            [
              26.72190219995,
              58.350480267
            ],
            [
              26.72190096928,
              58.35046433247
            ]
          ]
        ]
      }
    },
    {
      id: "P11",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72190900694,
              58.35046416092
            ],
            [
              26.72191704459,
              58.35046398936
            ],
            [
              26.72191827527,
              58.35047992389
            ],
            [
              26.72191023761,
              58.35048009545
            ],
            [
              26.72190900694,
              58.35046416092
            ]
          ]
        ]
      }
    },
    {
      id: "P12",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72191704459,
              58.35046398936
            ],
            [
              26.72192508225,
              58.35046381781
            ],
            [
              26.72192631292,
              58.35047975234
            ],
            [
              26.72191827527,
              58.35047992389
            ],
            [
              26.72191704459,
              58.35046398936
            ]
          ]
        ]
      }
    },
    {
      id: "P13",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72192508225,
              58.35046381781
            ],
            [
              26.7219331199,
              58.35046364625
            ],
            [
              26.72193435058,
              58.35047958078
            ],
            [
              26.72192631292,
              58.35047975234
            ],
            [
              26.72192508225,
              58.35046381781
            ]
          ]
        ]
      }
    },
    {
      id: "P14",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7219331199,
              58.35046364625
            ],
            [
              26.72194115756,
              58.3504634747
            ],
            [
              26.72194238824,
              58.35047940923
            ],
            [
              26.72193435058,
              58.35047958078
            ],
            [
              26.7219331199,
              58.35046364625
            ]
          ]
        ]
      }
    },
    {
      id: "P15",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72194115756,
              58.3504634747
            ],
            [
              26.72194919521,
              58.35046330314
            ],
            [
              26.7219504259,
              58.35047923767
            ],
            [
              26.72194238824,
              58.35047940923
            ],
            [
              26.72194115756,
              58.3504634747
            ]
          ]
        ]
      }
    },
    {
      id: "P16",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72194919521,
              58.35046330314
            ],
            [
              26.72195723287,
              58.35046313158
            ],
            [
              26.72195846356,
              58.35047906611
            ],
            [
              26.7219504259,
              58.35047923767
            ],
            [
              26.72194919521,
              58.35046330314
            ]
          ]
        ]
      }
    }
  ],
  perFacet: [
    {
      facetId: "F1",
      included: true,
      panelCount: 16,
      kwp: 2.88,
      annualKwh: 2736,
      excludedReason: null
    },
    {
      facetId: "F2",
      included: false,
      panelCount: 0,
      kwp: 0,
      annualKwh: 0,
      excludedReason: "NORTH_FACING"
    }
  ],
  totals: {
    panelCount: 16,
    kwp: 2.88,
    annualKwh: 2736,
    usableAreaM2: 15.456
  },
  production: {
    method: "simple",
    assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
  }
};

// fixtures/layouts/gable-10x8-30.json
var gable_10x8_30_default = {
  id: "87edcc35-9859-4b43-b35b-0245f91c5a2b",
  createdAt: "2026-11-20T10:00:05.000Z",
  productId: "roofit-nuclick-180",
  params: {
    productId: "roofit-nuclick-180",
    setbacks: {
      eaveM: 0.3,
      ridgeM: 0.3,
      rakeM: 0.3,
      hipValleyM: 0.3,
      obstacleM: 0.3
    },
    mounting: "along_slope",
    includeFacetIds: null,
    minFacetAreaM2: 4
  },
  panels: [
    {
      id: "P1",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71634367121,
              58.35058282441
            ],
            [
              26.71635170892,
              58.35058265321
            ],
            [
              26.71635293709,
              58.35059858779
            ],
            [
              26.71634489937,
              58.35059875899
            ],
            [
              26.71634367121,
              58.35058282441
            ]
          ]
        ]
      }
    },
    {
      id: "P2",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71635170892,
              58.35058265321
            ],
            [
              26.71635974663,
              58.350582482
            ],
            [
              26.7163609748,
              58.35059841659
            ],
            [
              26.71635293709,
              58.35059858779
            ],
            [
              26.71635170892,
              58.35058265321
            ]
          ]
        ]
      }
    },
    {
      id: "P3",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71635974663,
              58.350582482
            ],
            [
              26.71636778434,
              58.3505823108
            ],
            [
              26.71636901251,
              58.35059824538
            ],
            [
              26.7163609748,
              58.35059841659
            ],
            [
              26.71635974663,
              58.350582482
            ]
          ]
        ]
      }
    },
    {
      id: "P4",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71636778434,
              58.3505823108
            ],
            [
              26.71637582205,
              58.35058213959
            ],
            [
              26.71637705022,
              58.35059807418
            ],
            [
              26.71636901251,
              58.35059824538
            ],
            [
              26.71636778434,
              58.3505823108
            ]
          ]
        ]
      }
    },
    {
      id: "P5",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71637582205,
              58.35058213959
            ],
            [
              26.71638385976,
              58.35058196839
            ],
            [
              26.71638508794,
              58.35059790297
            ],
            [
              26.71637705022,
              58.35059807418
            ],
            [
              26.71637582205,
              58.35058213959
            ]
          ]
        ]
      }
    },
    {
      id: "P6",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71638385976,
              58.35058196839
            ],
            [
              26.71639189747,
              58.35058179718
            ],
            [
              26.71639312565,
              58.35059773177
            ],
            [
              26.71638508794,
              58.35059790297
            ],
            [
              26.71638385976,
              58.35058196839
            ]
          ]
        ]
      }
    },
    {
      id: "P7",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71639189747,
              58.35058179718
            ],
            [
              26.71639993518,
              58.35058162598
            ],
            [
              26.71640116336,
              58.35059756056
            ],
            [
              26.71639312565,
              58.35059773177
            ],
            [
              26.71639189747,
              58.35058179718
            ]
          ]
        ]
      }
    },
    {
      id: "P8",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71639993518,
              58.35058162598
            ],
            [
              26.71640797289,
              58.35058145477
            ],
            [
              26.71640920108,
              58.35059738935
            ],
            [
              26.71640116336,
              58.35059756056
            ],
            [
              26.71639993518,
              58.35058162598
            ]
          ]
        ]
      }
    },
    {
      id: "P9",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71640797289,
              58.35058145477
            ],
            [
              26.7164160106,
              58.35058128356
            ],
            [
              26.71641723879,
              58.35059721814
            ],
            [
              26.71640920108,
              58.35059738935
            ],
            [
              26.71640797289,
              58.35058145477
            ]
          ]
        ]
      }
    },
    {
      id: "P10",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7164160106,
              58.35058128356
            ],
            [
              26.7164240483,
              58.35058111235
            ],
            [
              26.7164252765,
              58.35059704694
            ],
            [
              26.71641723879,
              58.35059721814
            ],
            [
              26.7164160106,
              58.35058128356
            ]
          ]
        ]
      }
    },
    {
      id: "P11",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7164240483,
              58.35058111235
            ],
            [
              26.71643208601,
              58.35058094114
            ],
            [
              26.71643331421,
              58.35059687573
            ],
            [
              26.7164252765,
              58.35059704694
            ],
            [
              26.7164240483,
              58.35058111235
            ]
          ]
        ]
      }
    },
    {
      id: "P12",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71643208601,
              58.35058094114
            ],
            [
              26.71644012372,
              58.35058076994
            ],
            [
              26.71644135192,
              58.35059670452
            ],
            [
              26.71643331421,
              58.35059687573
            ],
            [
              26.71643208601,
              58.35058094114
            ]
          ]
        ]
      }
    },
    {
      id: "P13",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71644012372,
              58.35058076994
            ],
            [
              26.71644816143,
              58.35058059873
            ],
            [
              26.71644938964,
              58.35059653331
            ],
            [
              26.71644135192,
              58.35059670452
            ],
            [
              26.71644012372,
              58.35058076994
            ]
          ]
        ]
      }
    },
    {
      id: "P14",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71644816143,
              58.35058059873
            ],
            [
              26.71645619914,
              58.35058042752
            ],
            [
              26.71645742735,
              58.3505963621
            ],
            [
              26.71644938964,
              58.35059653331
            ],
            [
              26.71644816143,
              58.35058059873
            ]
          ]
        ]
      }
    },
    {
      id: "P15",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71645619914,
              58.35058042752
            ],
            [
              26.71646423685,
              58.3505802563
            ],
            [
              26.71646546506,
              58.35059619089
            ],
            [
              26.71645742735,
              58.3505963621
            ],
            [
              26.71645619914,
              58.35058042752
            ]
          ]
        ]
      }
    },
    {
      id: "P16",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71646423685,
              58.3505802563
            ],
            [
              26.71647227456,
              58.35058008509
            ],
            [
              26.71647350277,
              58.35059601968
            ],
            [
              26.71646546506,
              58.35059619089
            ],
            [
              26.71646423685,
              58.3505802563
            ]
          ]
        ]
      }
    },
    {
      id: "P17",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71647227456,
              58.35058008509
            ],
            [
              26.71648031226,
              58.35057991388
            ],
            [
              26.71648154048,
              58.35059584846
            ],
            [
              26.71647350277,
              58.35059601968
            ],
            [
              26.71647227456,
              58.35058008509
            ]
          ]
        ]
      }
    },
    {
      id: "P18",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71648031226,
              58.35057991388
            ],
            [
              26.71648834997,
              58.35057974267
            ],
            [
              26.7164895782,
              58.35059567725
            ],
            [
              26.71648154048,
              58.35059584846
            ],
            [
              26.71648031226,
              58.35057991388
            ]
          ]
        ]
      }
    },
    {
      id: "P19",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71648834997,
              58.35057974267
            ],
            [
              26.71649638768,
              58.35057957146
            ],
            [
              26.71649761591,
              58.35059550604
            ],
            [
              26.7164895782,
              58.35059567725
            ],
            [
              26.71648834997,
              58.35057974267
            ]
          ]
        ]
      }
    }
  ],
  perFacet: [
    {
      facetId: "F1",
      included: true,
      panelCount: 19,
      kwp: 3.42,
      annualKwh: 3249,
      excludedReason: null
    },
    {
      facetId: "F2",
      included: false,
      panelCount: 0,
      kwp: 0,
      annualKwh: 0,
      excludedReason: "NORTH_FACING"
    }
  ],
  totals: {
    panelCount: 19,
    kwp: 3.42,
    annualKwh: 3249,
    usableAreaM2: 18.354
  },
  production: {
    method: "simple",
    assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
  }
};

// fixtures/layouts/hip-12x8-25.json
var hip_12x8_25_default = {
  id: "22ac7a6d-308a-48bb-bb9c-0df55f9d8239",
  createdAt: "2026-11-20T10:00:05.000Z",
  productId: "roofit-nuclick-180",
  params: {
    productId: "roofit-nuclick-180",
    setbacks: {
      eaveM: 0.3,
      ridgeM: 0.3,
      rakeM: 0.3,
      hipValleyM: 0.3,
      obstacleM: 0.3
    },
    mounting: "along_slope",
    includeFacetIds: null,
    minFacetAreaM2: 4
  },
  panels: [
    {
      id: "P1",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71774488794,
              58.35054035063
            ],
            [
              26.71775292564,
              58.35054017934
            ],
            [
              26.71775421159,
              58.35055685509
            ],
            [
              26.71774617389,
              58.35055702638
            ],
            [
              26.71774488794,
              58.35054035063
            ]
          ]
        ]
      }
    },
    {
      id: "P2",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71775292564,
              58.35054017934
            ],
            [
              26.71776096333,
              58.35054000805
            ],
            [
              26.71776224928,
              58.3505566838
            ],
            [
              26.71775421159,
              58.35055685509
            ],
            [
              26.71775292564,
              58.35054017934
            ]
          ]
        ]
      }
    },
    {
      id: "P3",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71776096333,
              58.35054000805
            ],
            [
              26.71776900102,
              58.35053983676
            ],
            [
              26.71777028698,
              58.35055651251
            ],
            [
              26.71776224928,
              58.3505566838
            ],
            [
              26.71776096333,
              58.35054000805
            ]
          ]
        ]
      }
    },
    {
      id: "P4",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71776900102,
              58.35053983676
            ],
            [
              26.71777703871,
              58.35053966546
            ],
            [
              26.71777832468,
              58.35055634121
            ],
            [
              26.71777028698,
              58.35055651251
            ],
            [
              26.71776900102,
              58.35053983676
            ]
          ]
        ]
      }
    },
    {
      id: "P5",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71777703871,
              58.35053966546
            ],
            [
              26.71778507641,
              58.35053949417
            ],
            [
              26.71778636237,
              58.35055616992
            ],
            [
              26.71777832468,
              58.35055634121
            ],
            [
              26.71777703871,
              58.35053966546
            ]
          ]
        ]
      }
    },
    {
      id: "P6",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71778507641,
              58.35053949417
            ],
            [
              26.7177931141,
              58.35053932287
            ],
            [
              26.71779440007,
              58.35055599862
            ],
            [
              26.71778636237,
              58.35055616992
            ],
            [
              26.71778507641,
              58.35053949417
            ]
          ]
        ]
      }
    },
    {
      id: "P7",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7177931141,
              58.35053932287
            ],
            [
              26.71780115179,
              58.35053915158
            ],
            [
              26.71780243777,
              58.35055582733
            ],
            [
              26.71779440007,
              58.35055599862
            ],
            [
              26.7177931141,
              58.35053932287
            ]
          ]
        ]
      }
    },
    {
      id: "P8",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71780115179,
              58.35053915158
            ],
            [
              26.71780918948,
              58.35053898028
            ],
            [
              26.71781047546,
              58.35055565603
            ],
            [
              26.71780243777,
              58.35055582733
            ],
            [
              26.71780115179,
              58.35053915158
            ]
          ]
        ]
      }
    },
    {
      id: "P9",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71780918948,
              58.35053898028
            ],
            [
              26.71781722718,
              58.35053880899
            ],
            [
              26.71781851316,
              58.35055548474
            ],
            [
              26.71781047546,
              58.35055565603
            ],
            [
              26.71780918948,
              58.35053898028
            ]
          ]
        ]
      }
    },
    {
      id: "P10",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71781722718,
              58.35053880899
            ],
            [
              26.71782526487,
              58.35053863769
            ],
            [
              26.71782655085,
              58.35055531344
            ],
            [
              26.71781851316,
              58.35055548474
            ],
            [
              26.71781722718,
              58.35053880899
            ]
          ]
        ]
      }
    },
    {
      id: "P11",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71782526487,
              58.35053863769
            ],
            [
              26.71783330256,
              58.35053846639
            ],
            [
              26.71783458855,
              58.35055514214
            ],
            [
              26.71782655085,
              58.35055531344
            ],
            [
              26.71782526487,
              58.35053863769
            ]
          ]
        ]
      }
    },
    {
      id: "P12",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71783330256,
              58.35053846639
            ],
            [
              26.71784134025,
              58.3505382951
            ],
            [
              26.71784262625,
              58.35055497085
            ],
            [
              26.71783458855,
              58.35055514214
            ],
            [
              26.71783330256,
              58.35053846639
            ]
          ]
        ]
      }
    },
    {
      id: "P13",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71784134025,
              58.3505382951
            ],
            [
              26.71784937795,
              58.3505381238
            ],
            [
              26.71785066394,
              58.35055479955
            ],
            [
              26.71784262625,
              58.35055497085
            ],
            [
              26.71784134025,
              58.3505382951
            ]
          ]
        ]
      }
    },
    {
      id: "P14",
      facetId: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71784937795,
              58.3505381238
            ],
            [
              26.71785741564,
              58.3505379525
            ],
            [
              26.71785870164,
              58.35055462825
            ],
            [
              26.71785066394,
              58.35055479955
            ],
            [
              26.71784937795,
              58.3505381238
            ]
          ]
        ]
      }
    },
    {
      id: "P15",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7179000125,
              58.35055909794
            ],
            [
              26.71790033836,
              58.35056332331
            ],
            [
              26.71786861697,
              58.35056399936
            ],
            [
              26.71786829112,
              58.35055977399
            ],
            [
              26.7179000125,
              58.35055909794
            ]
          ]
        ]
      }
    },
    {
      id: "P16",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71790033836,
              58.35056332331
            ],
            [
              26.71790066422,
              58.35056754868
            ],
            [
              26.71786894283,
              58.35056822473
            ],
            [
              26.71786861697,
              58.35056399936
            ],
            [
              26.71790033836,
              58.35056332331
            ]
          ]
        ]
      }
    },
    {
      id: "P17",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71790066422,
              58.35056754868
            ],
            [
              26.71790099007,
              58.35057177405
            ],
            [
              26.71786926868,
              58.3505724501
            ],
            [
              26.71786894283,
              58.35056822473
            ],
            [
              26.71790066422,
              58.35056754868
            ]
          ]
        ]
      }
    },
    {
      id: "P18",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71790099007,
              58.35057177405
            ],
            [
              26.71790131593,
              58.35057599943
            ],
            [
              26.71786959454,
              58.35057667548
            ],
            [
              26.71786926868,
              58.3505724501
            ],
            [
              26.71790099007,
              58.35057177405
            ]
          ]
        ]
      }
    },
    {
      id: "P19",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71790131593,
              58.35057599943
            ],
            [
              26.71790164179,
              58.3505802248
            ],
            [
              26.71786992039,
              58.35058090085
            ],
            [
              26.71786959454,
              58.35057667548
            ],
            [
              26.71790131593,
              58.35057599943
            ]
          ]
        ]
      }
    },
    {
      id: "P20",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71770954328,
              58.3505842558
            ],
            [
              26.71770921745,
              58.35058003043
            ],
            [
              26.71774093885,
              58.35057935442
            ],
            [
              26.71774126469,
              58.35058357979
            ],
            [
              26.71770954328,
              58.3505842558
            ]
          ]
        ]
      }
    },
    {
      id: "P21",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71770921745,
              58.35058003043
            ],
            [
              26.71770889161,
              58.35057580506
            ],
            [
              26.71774061301,
              58.35057512905
            ],
            [
              26.71774093885,
              58.35057935442
            ],
            [
              26.71770921745,
              58.35058003043
            ]
          ]
        ]
      }
    },
    {
      id: "P22",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71770889161,
              58.35057580506
            ],
            [
              26.71770856578,
              58.35057157969
            ],
            [
              26.71774028717,
              58.35057090368
            ],
            [
              26.71774061301,
              58.35057512905
            ],
            [
              26.71770889161,
              58.35057580506
            ]
          ]
        ]
      }
    },
    {
      id: "P23",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71770856578,
              58.35057157969
            ],
            [
              26.71770823994,
              58.35056735431
            ],
            [
              26.71773996134,
              58.3505666783
            ],
            [
              26.71774028717,
              58.35057090368
            ],
            [
              26.71770856578,
              58.35057157969
            ]
          ]
        ]
      }
    },
    {
      id: "P24",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71770823994,
              58.35056735431
            ],
            [
              26.71770791411,
              58.35056312894
            ],
            [
              26.7177396355,
              58.35056245293
            ],
            [
              26.71773996134,
              58.3505666783
            ],
            [
              26.71770823994,
              58.35056735431
            ]
          ]
        ]
      }
    }
  ],
  perFacet: [
    {
      facetId: "F1",
      included: true,
      panelCount: 14,
      kwp: 2.52,
      annualKwh: 2354.1,
      excludedReason: null
    },
    {
      facetId: "F2",
      included: true,
      panelCount: 5,
      kwp: 0.9,
      annualKwh: 672.6,
      excludedReason: null
    },
    {
      facetId: "F3",
      included: false,
      panelCount: 0,
      kwp: 0,
      annualKwh: 0,
      excludedReason: "NORTH_FACING"
    },
    {
      facetId: "F4",
      included: true,
      panelCount: 5,
      kwp: 0.9,
      annualKwh: 672.6,
      excludedReason: null
    }
  ],
  totals: {
    panelCount: 24,
    kwp: 4.32,
    annualKwh: 3699.3,
    usableAreaM2: 23.185
  },
  production: {
    method: "simple",
    assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
  }
};

// fixtures/layouts/l-shape-valley.json
var l_shape_valley_default = {
  id: "8cfb1fc2-2d5f-49c0-b373-bbbf7f1e55b4",
  createdAt: "2026-11-20T10:00:05.000Z",
  productId: "roofit-nuclick-180",
  params: {
    productId: "roofit-nuclick-180",
    setbacks: {
      eaveM: 0.3,
      ridgeM: 0.3,
      rakeM: 0.3,
      hipValleyM: 0.3,
      obstacleM: 0.3
    },
    mounting: "along_slope",
    includeFacetIds: null,
    minFacetAreaM2: 4
  },
  panels: [
    {
      id: "P1",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71907069069,
              58.35051176823
            ],
            [
              26.71907872837,
              58.35051159686
            ],
            [
              26.71907989123,
              58.35052666896
            ],
            [
              26.71907185354,
              58.35052684034
            ],
            [
              26.71907069069,
              58.35051176823
            ]
          ]
        ]
      }
    },
    {
      id: "P2",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71907185354,
              58.35052684034
            ],
            [
              26.71907989123,
              58.35052666896
            ],
            [
              26.71908105408,
              58.35054174107
            ],
            [
              26.71907301639,
              58.35054191244
            ],
            [
              26.71907185354,
              58.35052684034
            ]
          ]
        ]
      }
    },
    {
      id: "P3",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71907872837,
              58.35051159686
            ],
            [
              26.71908676605,
              58.35051142548
            ],
            [
              26.71908792891,
              58.35052649759
            ],
            [
              26.71907989123,
              58.35052666896
            ],
            [
              26.71907872837,
              58.35051159686
            ]
          ]
        ]
      }
    },
    {
      id: "P4",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71907989123,
              58.35052666896
            ],
            [
              26.71908792891,
              58.35052649759
            ],
            [
              26.71908909177,
              58.35054156969
            ],
            [
              26.71908105408,
              58.35054174107
            ],
            [
              26.71907989123,
              58.35052666896
            ]
          ]
        ]
      }
    },
    {
      id: "P5",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71908676605,
              58.35051142548
            ],
            [
              26.71909480373,
              58.35051125411
            ],
            [
              26.71909596659,
              58.35052632621
            ],
            [
              26.71908792891,
              58.35052649759
            ],
            [
              26.71908676605,
              58.35051142548
            ]
          ]
        ]
      }
    },
    {
      id: "P6",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71908792891,
              58.35052649759
            ],
            [
              26.71909596659,
              58.35052632621
            ],
            [
              26.71909712945,
              58.35054139831
            ],
            [
              26.71908909177,
              58.35054156969
            ],
            [
              26.71908792891,
              58.35052649759
            ]
          ]
        ]
      }
    },
    {
      id: "P7",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71909596659,
              58.35052632621
            ],
            [
              26.71910400428,
              58.35052615483
            ],
            [
              26.71910516714,
              58.35054122694
            ],
            [
              26.71909712945,
              58.35054139831
            ],
            [
              26.71909596659,
              58.35052632621
            ]
          ]
        ]
      }
    },
    {
      id: "P8",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910400428,
              58.35052615483
            ],
            [
              26.71911204196,
              58.35052598346
            ],
            [
              26.71911320483,
              58.35054105556
            ],
            [
              26.71910516714,
              58.35054122694
            ],
            [
              26.71910400428,
              58.35052615483
            ]
          ]
        ]
      }
    },
    {
      id: "P9",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71911204196,
              58.35052598346
            ],
            [
              26.71912007964,
              58.35052581208
            ],
            [
              26.71912124251,
              58.35054088418
            ],
            [
              26.71911320483,
              58.35054105556
            ],
            [
              26.71911204196,
              58.35052598346
            ]
          ]
        ]
      }
    },
    {
      id: "P10",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71912007964,
              58.35052581208
            ],
            [
              26.71912811733,
              58.3505256407
            ],
            [
              26.7191292802,
              58.3505407128
            ],
            [
              26.71912124251,
              58.35054088418
            ],
            [
              26.71912007964,
              58.35052581208
            ]
          ]
        ]
      }
    },
    {
      id: "P11",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71920961021,
              58.35052390309
            ],
            [
              26.71921764789,
              58.3505237317
            ],
            [
              26.71921881081,
              58.35053880381
            ],
            [
              26.71921077312,
              58.35053897519
            ],
            [
              26.71920961021,
              58.35052390309
            ]
          ]
        ]
      }
    },
    {
      id: "P12",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71921764789,
              58.3505237317
            ],
            [
              26.71922568558,
              58.35052356032
            ],
            [
              26.71922684849,
              58.35053863242
            ],
            [
              26.71921881081,
              58.35053880381
            ],
            [
              26.71921764789,
              58.3505237317
            ]
          ]
        ]
      }
    },
    {
      id: "P13",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913447299,
              58.35052174734
            ],
            [
              26.71913414698,
              58.35051752197
            ],
            [
              26.71916281779,
              58.35051691065
            ],
            [
              26.7191631438,
              58.35052113602
            ],
            [
              26.71913447299,
              58.35052174734
            ]
          ]
        ]
      }
    },
    {
      id: "P14",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913414698,
              58.35051752197
            ],
            [
              26.71913382098,
              58.35051329661
            ],
            [
              26.71916249179,
              58.35051268528
            ],
            [
              26.71916281779,
              58.35051691065
            ],
            [
              26.71913414698,
              58.35051752197
            ]
          ]
        ]
      }
    },
    {
      id: "P15",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913382098,
              58.35051329661
            ],
            [
              26.71913349497,
              58.35050907124
            ],
            [
              26.71916216578,
              58.35050845992
            ],
            [
              26.71916249179,
              58.35051268528
            ],
            [
              26.71913382098,
              58.35051329661
            ]
          ]
        ]
      }
    },
    {
      id: "P16",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913349497,
              58.35050907124
            ],
            [
              26.71913316897,
              58.35050484587
            ],
            [
              26.71916183977,
              58.35050423455
            ],
            [
              26.71916216578,
              58.35050845992
            ],
            [
              26.71913349497,
              58.35050907124
            ]
          ]
        ]
      }
    },
    {
      id: "P17",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910449816,
              58.35050545718
            ],
            [
              26.71910417216,
              58.35050123181
            ],
            [
              26.71913284296,
              58.3505006205
            ],
            [
              26.71913316897,
              58.35050484587
            ],
            [
              26.71910449816,
              58.35050545718
            ]
          ]
        ]
      }
    },
    {
      id: "P18",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913316897,
              58.35050484587
            ],
            [
              26.71913284296,
              58.3505006205
            ],
            [
              26.71916151376,
              58.35050000918
            ],
            [
              26.71916183977,
              58.35050423455
            ],
            [
              26.71913316897,
              58.35050484587
            ]
          ]
        ]
      }
    },
    {
      id: "P19",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910417216,
              58.35050123181
            ],
            [
              26.71910384616,
              58.35049700645
            ],
            [
              26.71913251696,
              58.35049639513
            ],
            [
              26.71913284296,
              58.3505006205
            ],
            [
              26.71910417216,
              58.35050123181
            ]
          ]
        ]
      }
    },
    {
      id: "P20",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913284296,
              58.3505006205
            ],
            [
              26.71913251696,
              58.35049639513
            ],
            [
              26.71916118775,
              58.35049578381
            ],
            [
              26.71916151376,
              58.35050000918
            ],
            [
              26.71913284296,
              58.3505006205
            ]
          ]
        ]
      }
    },
    {
      id: "P21",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910384616,
              58.35049700645
            ],
            [
              26.71910352016,
              58.35049278108
            ],
            [
              26.71913219095,
              58.35049216976
            ],
            [
              26.71913251696,
              58.35049639513
            ],
            [
              26.71910384616,
              58.35049700645
            ]
          ]
        ]
      }
    },
    {
      id: "P22",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913251696,
              58.35049639513
            ],
            [
              26.71913219095,
              58.35049216976
            ],
            [
              26.71916086175,
              58.35049155844
            ],
            [
              26.71916118775,
              58.35049578381
            ],
            [
              26.71913251696,
              58.35049639513
            ]
          ]
        ]
      }
    },
    {
      id: "P23",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910352016,
              58.35049278108
            ],
            [
              26.71910319416,
              58.35048855571
            ],
            [
              26.71913186495,
              58.35048794439
            ],
            [
              26.71913219095,
              58.35049216976
            ],
            [
              26.71910352016,
              58.35049278108
            ]
          ]
        ]
      }
    },
    {
      id: "P24",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913219095,
              58.35049216976
            ],
            [
              26.71913186495,
              58.35048794439
            ],
            [
              26.71916053574,
              58.35048733307
            ],
            [
              26.71916086175,
              58.35049155844
            ],
            [
              26.71913219095,
              58.35049216976
            ]
          ]
        ]
      }
    },
    {
      id: "P25",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910319416,
              58.35048855571
            ],
            [
              26.71910286816,
              58.35048433034
            ],
            [
              26.71913153894,
              58.35048371903
            ],
            [
              26.71913186495,
              58.35048794439
            ],
            [
              26.71910319416,
              58.35048855571
            ]
          ]
        ]
      }
    },
    {
      id: "P26",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913186495,
              58.35048794439
            ],
            [
              26.71913153894,
              58.35048371903
            ],
            [
              26.71916020973,
              58.35048310771
            ],
            [
              26.71916053574,
              58.35048733307
            ],
            [
              26.71913186495,
              58.35048794439
            ]
          ]
        ]
      }
    },
    {
      id: "P27",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910286816,
              58.35048433034
            ],
            [
              26.71910254215,
              58.35048010497
            ],
            [
              26.71913121294,
              58.35047949366
            ],
            [
              26.71913153894,
              58.35048371903
            ],
            [
              26.71910286816,
              58.35048433034
            ]
          ]
        ]
      }
    },
    {
      id: "P28",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913153894,
              58.35048371903
            ],
            [
              26.71913121294,
              58.35047949366
            ],
            [
              26.71915988372,
              58.35047888234
            ],
            [
              26.71916020973,
              58.35048310771
            ],
            [
              26.71913153894,
              58.35048371903
            ]
          ]
        ]
      }
    },
    {
      id: "P29",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910254215,
              58.35048010497
            ],
            [
              26.71910221615,
              58.3504758796
            ],
            [
              26.71913088694,
              58.35047526829
            ],
            [
              26.71913121294,
              58.35047949366
            ],
            [
              26.71910254215,
              58.35048010497
            ]
          ]
        ]
      }
    },
    {
      id: "P30",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913121294,
              58.35047949366
            ],
            [
              26.71913088694,
              58.35047526829
            ],
            [
              26.71915955772,
              58.35047465697
            ],
            [
              26.71915988372,
              58.35047888234
            ],
            [
              26.71913121294,
              58.35047949366
            ]
          ]
        ]
      }
    },
    {
      id: "P31",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910221615,
              58.3504758796
            ],
            [
              26.71910189015,
              58.35047165423
            ],
            [
              26.71913056093,
              58.35047104292
            ],
            [
              26.71913088694,
              58.35047526829
            ],
            [
              26.71910221615,
              58.3504758796
            ]
          ]
        ]
      }
    },
    {
      id: "P32",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913088694,
              58.35047526829
            ],
            [
              26.71913056093,
              58.35047104292
            ],
            [
              26.71915923171,
              58.3504704316
            ],
            [
              26.71915955772,
              58.35047465697
            ],
            [
              26.71913088694,
              58.35047526829
            ]
          ]
        ]
      }
    },
    {
      id: "P33",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910189015,
              58.35047165423
            ],
            [
              26.71910156415,
              58.35046742887
            ],
            [
              26.71913023493,
              58.35046681755
            ],
            [
              26.71913056093,
              58.35047104292
            ],
            [
              26.71910189015,
              58.35047165423
            ]
          ]
        ]
      }
    },
    {
      id: "P34",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913056093,
              58.35047104292
            ],
            [
              26.71913023493,
              58.35046681755
            ],
            [
              26.7191589057,
              58.35046620623
            ],
            [
              26.71915923171,
              58.3504704316
            ],
            [
              26.71913056093,
              58.35047104292
            ]
          ]
        ]
      }
    },
    {
      id: "P35",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910156415,
              58.35046742887
            ],
            [
              26.71910123815,
              58.3504632035
            ],
            [
              26.71912990892,
              58.35046259218
            ],
            [
              26.71913023493,
              58.35046681755
            ],
            [
              26.71910156415,
              58.35046742887
            ]
          ]
        ]
      }
    },
    {
      id: "P36",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71913023493,
              58.35046681755
            ],
            [
              26.71912990892,
              58.35046259218
            ],
            [
              26.71915857969,
              58.35046198086
            ],
            [
              26.7191589057,
              58.35046620623
            ],
            [
              26.71913023493,
              58.35046681755
            ]
          ]
        ]
      }
    },
    {
      id: "P37",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71910123815,
              58.3504632035
            ],
            [
              26.71910091215,
              58.35045897813
            ],
            [
              26.71912958292,
              58.35045836682
            ],
            [
              26.71912990892,
              58.35046259218
            ],
            [
              26.71910123815,
              58.3504632035
            ]
          ]
        ]
      }
    },
    {
      id: "P38",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71912990892,
              58.35046259218
            ],
            [
              26.71912958292,
              58.35045836682
            ],
            [
              26.71915825369,
              58.35045775549
            ],
            [
              26.71915857969,
              58.35046198086
            ],
            [
              26.71912990892,
              58.35046259218
            ]
          ]
        ]
      }
    },
    {
      id: "P39",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71922592189,
              58.35045575642
            ],
            [
              26.7192262479,
              58.35045998179
            ],
            [
              26.71919757714,
              58.35046059312
            ],
            [
              26.71919725112,
              58.35045636776
            ],
            [
              26.71922592189,
              58.35045575642
            ]
          ]
        ]
      }
    },
    {
      id: "P40",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71919725112,
              58.35045636776
            ],
            [
              26.71919757714,
              58.35046059312
            ],
            [
              26.71916890637,
              58.35046120445
            ],
            [
              26.71916858036,
              58.35045697909
            ],
            [
              26.71919725112,
              58.35045636776
            ]
          ]
        ]
      }
    },
    {
      id: "P41",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7192262479,
              58.35045998179
            ],
            [
              26.71922657392,
              58.35046420716
            ],
            [
              26.71919790315,
              58.35046481849
            ],
            [
              26.71919757714,
              58.35046059312
            ],
            [
              26.7192262479,
              58.35045998179
            ]
          ]
        ]
      }
    },
    {
      id: "P42",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71919757714,
              58.35046059312
            ],
            [
              26.71919790315,
              58.35046481849
            ],
            [
              26.71916923238,
              58.35046542982
            ],
            [
              26.71916890637,
              58.35046120445
            ],
            [
              26.71919757714,
              58.35046059312
            ]
          ]
        ]
      }
    },
    {
      id: "P43",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71922657392,
              58.35046420716
            ],
            [
              26.71922689993,
              58.35046843253
            ],
            [
              26.71919822916,
              58.35046904386
            ],
            [
              26.71919790315,
              58.35046481849
            ],
            [
              26.71922657392,
              58.35046420716
            ]
          ]
        ]
      }
    },
    {
      id: "P44",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71919790315,
              58.35046481849
            ],
            [
              26.71919822916,
              58.35046904386
            ],
            [
              26.71916955838,
              58.35046965519
            ],
            [
              26.71916923238,
              58.35046542982
            ],
            [
              26.71919790315,
              58.35046481849
            ]
          ]
        ]
      }
    },
    {
      id: "P45",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71922689993,
              58.35046843253
            ],
            [
              26.71922722595,
              58.35047265789
            ],
            [
              26.71919855517,
              58.35047326923
            ],
            [
              26.71919822916,
              58.35046904386
            ],
            [
              26.71922689993,
              58.35046843253
            ]
          ]
        ]
      }
    },
    {
      id: "P46",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71919822916,
              58.35046904386
            ],
            [
              26.71919855517,
              58.35047326923
            ],
            [
              26.71916988439,
              58.35047388056
            ],
            [
              26.71916955838,
              58.35046965519
            ],
            [
              26.71919822916,
              58.35046904386
            ]
          ]
        ]
      }
    },
    {
      id: "P47",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71922722595,
              58.35047265789
            ],
            [
              26.71922755197,
              58.35047688326
            ],
            [
              26.71919888118,
              58.3504774946
            ],
            [
              26.71919855517,
              58.35047326923
            ],
            [
              26.71922722595,
              58.35047265789
            ]
          ]
        ]
      }
    },
    {
      id: "P48",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71919855517,
              58.35047326923
            ],
            [
              26.71919888118,
              58.3504774946
            ],
            [
              26.7191702104,
              58.35047810593
            ],
            [
              26.71916988439,
              58.35047388056
            ],
            [
              26.71919855517,
              58.35047326923
            ]
          ]
        ]
      }
    },
    {
      id: "P49",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71922755197,
              58.35047688326
            ],
            [
              26.71922787798,
              58.35048110863
            ],
            [
              26.7191992072,
              58.35048171997
            ],
            [
              26.71919888118,
              58.3504774946
            ],
            [
              26.71922755197,
              58.35047688326
            ]
          ]
        ]
      }
    },
    {
      id: "P50",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71919888118,
              58.3504774946
            ],
            [
              26.7191992072,
              58.35048171997
            ],
            [
              26.71917053641,
              58.3504823313
            ],
            [
              26.7191702104,
              58.35047810593
            ],
            [
              26.71919888118,
              58.3504774946
            ]
          ]
        ]
      }
    },
    {
      id: "P51",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71922787798,
              58.35048110863
            ],
            [
              26.719228204,
              58.350485334
            ],
            [
              26.71919953321,
              58.35048594533
            ],
            [
              26.7191992072,
              58.35048171997
            ],
            [
              26.71922787798,
              58.35048110863
            ]
          ]
        ]
      }
    },
    {
      id: "P52",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7191992072,
              58.35048171997
            ],
            [
              26.71919953321,
              58.35048594533
            ],
            [
              26.71917086242,
              58.35048655666
            ],
            [
              26.71917053641,
              58.3504823313
            ],
            [
              26.7191992072,
              58.35048171997
            ]
          ]
        ]
      }
    },
    {
      id: "P53",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.719228204,
              58.350485334
            ],
            [
              26.71922853001,
              58.35048955937
            ],
            [
              26.71919985922,
              58.3504901707
            ],
            [
              26.71919953321,
              58.35048594533
            ],
            [
              26.719228204,
              58.350485334
            ]
          ]
        ]
      }
    },
    {
      id: "P54",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71919953321,
              58.35048594533
            ],
            [
              26.71919985922,
              58.3504901707
            ],
            [
              26.71917118843,
              58.35049078203
            ],
            [
              26.71917086242,
              58.35048655666
            ],
            [
              26.71919953321,
              58.35048594533
            ]
          ]
        ]
      }
    },
    {
      id: "P55",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71922853001,
              58.35048955937
            ],
            [
              26.71922885603,
              58.35049378474
            ],
            [
              26.71920018523,
              58.35049439607
            ],
            [
              26.71919985922,
              58.3504901707
            ],
            [
              26.71922853001,
              58.35048955937
            ]
          ]
        ]
      }
    },
    {
      id: "P56",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71919985922,
              58.3504901707
            ],
            [
              26.71920018523,
              58.35049439607
            ],
            [
              26.71917151444,
              58.3504950074
            ],
            [
              26.71917118843,
              58.35049078203
            ],
            [
              26.71919985922,
              58.3504901707
            ]
          ]
        ]
      }
    },
    {
      id: "P57",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71922885603,
              58.35049378474
            ],
            [
              26.71922918204,
              58.3504980101
            ],
            [
              26.71920051125,
              58.35049862144
            ],
            [
              26.71920018523,
              58.35049439607
            ],
            [
              26.71922885603,
              58.35049378474
            ]
          ]
        ]
      }
    },
    {
      id: "P58",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71920018523,
              58.35049439607
            ],
            [
              26.71920051125,
              58.35049862144
            ],
            [
              26.71917184045,
              58.35049923277
            ],
            [
              26.71917151444,
              58.3504950074
            ],
            [
              26.71920018523,
              58.35049439607
            ]
          ]
        ]
      }
    },
    {
      id: "P59",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71922918204,
              58.3504980101
            ],
            [
              26.71922950806,
              58.35050223547
            ],
            [
              26.71920083726,
              58.35050284681
            ],
            [
              26.71920051125,
              58.35049862144
            ],
            [
              26.71922918204,
              58.3504980101
            ]
          ]
        ]
      }
    },
    {
      id: "P60",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71920051125,
              58.35049862144
            ],
            [
              26.71920083726,
              58.35050284681
            ],
            [
              26.71917216646,
              58.35050345814
            ],
            [
              26.71917184045,
              58.35049923277
            ],
            [
              26.71920051125,
              58.35049862144
            ]
          ]
        ]
      }
    },
    {
      id: "P61",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71920083726,
              58.35050284681
            ],
            [
              26.71920116327,
              58.35050707218
            ],
            [
              26.71917249247,
              58.35050768351
            ],
            [
              26.71917216646,
              58.35050345814
            ],
            [
              26.71920083726,
              58.35050284681
            ]
          ]
        ]
      }
    },
    {
      id: "P62",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71920116327,
              58.35050707218
            ],
            [
              26.71920148928,
              58.35051129754
            ],
            [
              26.71917281848,
              58.35051190887
            ],
            [
              26.71917249247,
              58.35050768351
            ],
            [
              26.71920116327,
              58.35050707218
            ]
          ]
        ]
      }
    },
    {
      id: "P63",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71920148928,
              58.35051129754
            ],
            [
              26.7192018153,
              58.35051552291
            ],
            [
              26.71917314448,
              58.35051613424
            ],
            [
              26.71917281848,
              58.35051190887
            ],
            [
              26.71920148928,
              58.35051129754
            ]
          ]
        ]
      }
    },
    {
      id: "P64",
      facetId: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7192018153,
              58.35051552291
            ],
            [
              26.71920214131,
              58.35051974828
            ],
            [
              26.71917347049,
              58.35052035961
            ],
            [
              26.71917314448,
              58.35051613424
            ],
            [
              26.7192018153,
              58.35051552291
            ]
          ]
        ]
      }
    }
  ],
  perFacet: [
    {
      facetId: "F1",
      included: false,
      panelCount: 0,
      kwp: 0,
      annualKwh: 0,
      excludedReason: "NORTH_FACING"
    },
    {
      facetId: "F2",
      included: true,
      panelCount: 10,
      kwp: 1.8,
      annualKwh: 1710,
      excludedReason: null
    },
    {
      facetId: "F3",
      included: true,
      panelCount: 2,
      kwp: 0.36,
      annualKwh: 342,
      excludedReason: null
    },
    {
      facetId: "F4",
      included: true,
      panelCount: 26,
      kwp: 4.68,
      annualKwh: 3556.8,
      excludedReason: null
    },
    {
      facetId: "F5",
      included: true,
      panelCount: 26,
      kwp: 4.68,
      annualKwh: 3556.8,
      excludedReason: null
    }
  ],
  totals: {
    panelCount: 64,
    kwp: 11.52,
    annualKwh: 9165.6,
    usableAreaM2: 61.825
  },
  production: {
    method: "simple",
    assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
  }
};

// fixtures/layouts/pilliroo-11.json
var pilliroo_11_default = {
  id: "e9be3a6d-d6c2-4f2b-a382-1c053bc9fe9d",
  createdAt: "2026-11-20T10:00:05.000Z",
  productId: "roofit-nuclick-180",
  params: {
    productId: "roofit-nuclick-180",
    setbacks: {
      eaveM: 0.3,
      ridgeM: 0.3,
      rakeM: 0.3,
      hipValleyM: 0.3,
      obstacleM: 0.3
    },
    mounting: "along_slope",
    includeFacetIds: null,
    minFacetAreaM2: 4
  },
  panels: [
    {
      id: "P1",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57216797729,
              58.36534603182
            ],
            [
              24.57217323199,
              58.36534923476
            ],
            [
              24.57214879173,
              58.36536030624
            ],
            [
              24.57214353704,
              58.3653571033
            ],
            [
              24.57216797729,
              58.36534603182
            ]
          ]
        ]
      }
    },
    {
      id: "P2",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57214353704,
              58.3653571033
            ],
            [
              24.57214879173,
              58.36536030624
            ],
            [
              24.57212435146,
              58.36537137772
            ],
            [
              24.57211909677,
              58.36536817478
            ],
            [
              24.57214353704,
              58.3653571033
            ]
          ]
        ]
      }
    },
    {
      id: "P3",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57217323199,
              58.36534923476
            ],
            [
              24.57217848669,
              58.3653524377
            ],
            [
              24.57215404643,
              58.36536350918
            ],
            [
              24.57214879173,
              58.36536030624
            ],
            [
              24.57217323199,
              58.36534923476
            ]
          ]
        ]
      }
    },
    {
      id: "P4",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57214879173,
              58.36536030624
            ],
            [
              24.57215404643,
              58.36536350918
            ],
            [
              24.57212960616,
              58.36537458067
            ],
            [
              24.57212435146,
              58.36537137772
            ],
            [
              24.57214879173,
              58.36536030624
            ]
          ]
        ]
      }
    },
    {
      id: "P5",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57217848669,
              58.3653524377
            ],
            [
              24.57218374139,
              58.36535564064
            ],
            [
              24.57215930113,
              58.36536671212
            ],
            [
              24.57215404643,
              58.36536350918
            ],
            [
              24.57217848669,
              58.3653524377
            ]
          ]
        ]
      }
    },
    {
      id: "P6",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57215404643,
              58.36536350918
            ],
            [
              24.57215930113,
              58.36536671212
            ],
            [
              24.57213486086,
              58.36537778361
            ],
            [
              24.57212960616,
              58.36537458067
            ],
            [
              24.57215404643,
              58.36536350918
            ]
          ]
        ]
      }
    },
    {
      id: "P7",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57218374139,
              58.36535564064
            ],
            [
              24.57218899609,
              58.36535884358
            ],
            [
              24.57216455583,
              58.36536991507
            ],
            [
              24.57215930113,
              58.36536671212
            ],
            [
              24.57218374139,
              58.36535564064
            ]
          ]
        ]
      }
    },
    {
      id: "P8",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57215930113,
              58.36536671212
            ],
            [
              24.57216455583,
              58.36536991507
            ],
            [
              24.57214011556,
              58.36538098655
            ],
            [
              24.57213486086,
              58.36537778361
            ],
            [
              24.57215930113,
              58.36536671212
            ]
          ]
        ]
      }
    },
    {
      id: "P9",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57218899609,
              58.36535884358
            ],
            [
              24.57219425079,
              58.36536204652
            ],
            [
              24.57216981054,
              58.36537311801
            ],
            [
              24.57216455583,
              58.36536991507
            ],
            [
              24.57218899609,
              58.36535884358
            ]
          ]
        ]
      }
    },
    {
      id: "P10",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57216455583,
              58.36536991507
            ],
            [
              24.57216981054,
              58.36537311801
            ],
            [
              24.57214537026,
              58.36538418949
            ],
            [
              24.57214011556,
              58.36538098655
            ],
            [
              24.57216455583,
              58.36536991507
            ]
          ]
        ]
      }
    },
    {
      id: "P11",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57219425079,
              58.36536204652
            ],
            [
              24.5721995055,
              58.36536524946
            ],
            [
              24.57217506524,
              58.36537632095
            ],
            [
              24.57216981054,
              58.36537311801
            ],
            [
              24.57219425079,
              58.36536204652
            ]
          ]
        ]
      }
    },
    {
      id: "P12",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57216981054,
              58.36537311801
            ],
            [
              24.57217506524,
              58.36537632095
            ],
            [
              24.57215062496,
              58.36538739243
            ],
            [
              24.57214537026,
              58.36538418949
            ],
            [
              24.57216981054,
              58.36537311801
            ]
          ]
        ]
      }
    },
    {
      id: "P13",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.5721995055,
              58.36536524946
            ],
            [
              24.5722047602,
              58.36536845239
            ],
            [
              24.57218031994,
              58.36537952389
            ],
            [
              24.57217506524,
              58.36537632095
            ],
            [
              24.5721995055,
              58.36536524946
            ]
          ]
        ]
      }
    },
    {
      id: "P14",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57217506524,
              58.36537632095
            ],
            [
              24.57218031994,
              58.36537952389
            ],
            [
              24.57215587967,
              58.36539059537
            ],
            [
              24.57215062496,
              58.36538739243
            ],
            [
              24.57217506524,
              58.36537632095
            ]
          ]
        ]
      }
    },
    {
      id: "P15",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.5722047602,
              58.36536845239
            ],
            [
              24.57221001491,
              58.36537165533
            ],
            [
              24.57218557465,
              58.36538272683
            ],
            [
              24.57218031994,
              58.36537952389
            ],
            [
              24.5722047602,
              58.36536845239
            ]
          ]
        ]
      }
    },
    {
      id: "P16",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57218031994,
              58.36537952389
            ],
            [
              24.57218557465,
              58.36538272683
            ],
            [
              24.57216113437,
              58.36539379832
            ],
            [
              24.57215587967,
              58.36539059537
            ],
            [
              24.57218031994,
              58.36537952389
            ]
          ]
        ]
      }
    },
    {
      id: "P17",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57221001491,
              58.36537165533
            ],
            [
              24.57221526961,
              58.36537485827
            ],
            [
              24.57219082935,
              58.36538592977
            ],
            [
              24.57218557465,
              58.36538272683
            ],
            [
              24.57221001491,
              58.36537165533
            ]
          ]
        ]
      }
    },
    {
      id: "P18",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57218557465,
              58.36538272683
            ],
            [
              24.57219082935,
              58.36538592977
            ],
            [
              24.57216638907,
              58.36539700126
            ],
            [
              24.57216113437,
              58.36539379832
            ],
            [
              24.57218557465,
              58.36538272683
            ]
          ]
        ]
      }
    },
    {
      id: "P19",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57221526961,
              58.36537485827
            ],
            [
              24.57222052432,
              58.36537806121
            ],
            [
              24.57219608406,
              58.36538913271
            ],
            [
              24.57219082935,
              58.36538592977
            ],
            [
              24.57221526961,
              58.36537485827
            ]
          ]
        ]
      }
    },
    {
      id: "P20",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57219082935,
              58.36538592977
            ],
            [
              24.57219608406,
              58.36538913271
            ],
            [
              24.57217164378,
              58.3654002042
            ],
            [
              24.57216638907,
              58.36539700126
            ],
            [
              24.57219082935,
              58.36538592977
            ]
          ]
        ]
      }
    },
    {
      id: "P21",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57222052432,
              58.36537806121
            ],
            [
              24.57222577903,
              58.36538126415
            ],
            [
              24.57220133877,
              58.36539233565
            ],
            [
              24.57219608406,
              58.36538913271
            ],
            [
              24.57222052432,
              58.36537806121
            ]
          ]
        ]
      }
    },
    {
      id: "P22",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57219608406,
              58.36538913271
            ],
            [
              24.57220133877,
              58.36539233565
            ],
            [
              24.57217689849,
              58.36540340714
            ],
            [
              24.57217164378,
              58.3654002042
            ],
            [
              24.57219608406,
              58.36538913271
            ]
          ]
        ]
      }
    },
    {
      id: "P23",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57222577903,
              58.36538126415
            ],
            [
              24.57223103374,
              58.36538446709
            ],
            [
              24.57220659347,
              58.36539553858
            ],
            [
              24.57220133877,
              58.36539233565
            ],
            [
              24.57222577903,
              58.36538126415
            ]
          ]
        ]
      }
    },
    {
      id: "P24",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57220133877,
              58.36539233565
            ],
            [
              24.57220659347,
              58.36539553858
            ],
            [
              24.57218215319,
              58.36540661008
            ],
            [
              24.57217689849,
              58.36540340714
            ],
            [
              24.57220133877,
              58.36539233565
            ]
          ]
        ]
      }
    },
    {
      id: "P25",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57223103374,
              58.36538446709
            ],
            [
              24.57223628845,
              58.36538767003
            ],
            [
              24.57221184818,
              58.36539874152
            ],
            [
              24.57220659347,
              58.36539553858
            ],
            [
              24.57223103374,
              58.36538446709
            ]
          ]
        ]
      }
    },
    {
      id: "P26",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57220659347,
              58.36539553858
            ],
            [
              24.57221184818,
              58.36539874152
            ],
            [
              24.5721874079,
              58.36540981302
            ],
            [
              24.57218215319,
              58.36540661008
            ],
            [
              24.57220659347,
              58.36539553858
            ]
          ]
        ]
      }
    },
    {
      id: "P27",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57223628845,
              58.36538767003
            ],
            [
              24.57224154316,
              58.36539087296
            ],
            [
              24.57221710289,
              58.36540194446
            ],
            [
              24.57221184818,
              58.36539874152
            ],
            [
              24.57223628845,
              58.36538767003
            ]
          ]
        ]
      }
    },
    {
      id: "P28",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57221184818,
              58.36539874152
            ],
            [
              24.57221710289,
              58.36540194446
            ],
            [
              24.57219266261,
              58.36541301596
            ],
            [
              24.5721874079,
              58.36540981302
            ],
            [
              24.57221184818,
              58.36539874152
            ]
          ]
        ]
      }
    },
    {
      id: "P29",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57224154316,
              58.36539087296
            ],
            [
              24.57224679787,
              58.3653940759
            ],
            [
              24.5722223576,
              58.3654051474
            ],
            [
              24.57221710289,
              58.36540194446
            ],
            [
              24.57224154316,
              58.36539087296
            ]
          ]
        ]
      }
    },
    {
      id: "P30",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57221710289,
              58.36540194446
            ],
            [
              24.5722223576,
              58.3654051474
            ],
            [
              24.57219791732,
              58.3654162189
            ],
            [
              24.57219266261,
              58.36541301596
            ],
            [
              24.57221710289,
              58.36540194446
            ]
          ]
        ]
      }
    },
    {
      id: "P31",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57224679787,
              58.3653940759
            ],
            [
              24.57225205258,
              58.36539727884
            ],
            [
              24.57222761232,
              58.36540835034
            ],
            [
              24.5722223576,
              58.3654051474
            ],
            [
              24.57224679787,
              58.3653940759
            ]
          ]
        ]
      }
    },
    {
      id: "P32",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.5722223576,
              58.3654051474
            ],
            [
              24.57222761232,
              58.36540835034
            ],
            [
              24.57220317204,
              58.36541942184
            ],
            [
              24.57219791732,
              58.3654162189
            ],
            [
              24.5722223576,
              58.3654051474
            ]
          ]
        ]
      }
    },
    {
      id: "P33",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57225205258,
              58.36539727884
            ],
            [
              24.5722573073,
              58.36540048177
            ],
            [
              24.57223286703,
              58.36541155328
            ],
            [
              24.57222761232,
              58.36540835034
            ],
            [
              24.57225205258,
              58.36539727884
            ]
          ]
        ]
      }
    },
    {
      id: "P34",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57222761232,
              58.36540835034
            ],
            [
              24.57223286703,
              58.36541155328
            ],
            [
              24.57220842675,
              58.36542262477
            ],
            [
              24.57220317204,
              58.36541942184
            ],
            [
              24.57222761232,
              58.36540835034
            ]
          ]
        ]
      }
    },
    {
      id: "P35",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.5722573073,
              58.36540048177
            ],
            [
              24.57226256201,
              58.36540368471
            ],
            [
              24.57223812174,
              58.36541475621
            ],
            [
              24.57223286703,
              58.36541155328
            ],
            [
              24.5722573073,
              58.36540048177
            ]
          ]
        ]
      }
    },
    {
      id: "P36",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57223286703,
              58.36541155328
            ],
            [
              24.57223812174,
              58.36541475621
            ],
            [
              24.57221368146,
              58.36542582771
            ],
            [
              24.57220842675,
              58.36542262477
            ],
            [
              24.57223286703,
              58.36541155328
            ]
          ]
        ]
      }
    },
    {
      id: "P37",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57226256201,
              58.36540368471
            ],
            [
              24.57226781673,
              58.36540688765
            ],
            [
              24.57224337646,
              58.36541795915
            ],
            [
              24.57223812174,
              58.36541475621
            ],
            [
              24.57226256201,
              58.36540368471
            ]
          ]
        ]
      }
    },
    {
      id: "P38",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57223812174,
              58.36541475621
            ],
            [
              24.57224337646,
              58.36541795915
            ],
            [
              24.57221893618,
              58.36542903065
            ],
            [
              24.57221368146,
              58.36542582771
            ],
            [
              24.57223812174,
              58.36541475621
            ]
          ]
        ]
      }
    },
    {
      id: "P39",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57226781673,
              58.36540688765
            ],
            [
              24.57227307144,
              58.36541009058
            ],
            [
              24.57224863117,
              58.36542116209
            ],
            [
              24.57224337646,
              58.36541795915
            ],
            [
              24.57226781673,
              58.36540688765
            ]
          ]
        ]
      }
    },
    {
      id: "P40",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57224337646,
              58.36541795915
            ],
            [
              24.57224863117,
              58.36542116209
            ],
            [
              24.57222419089,
              58.36543223359
            ],
            [
              24.57221893618,
              58.36542903065
            ],
            [
              24.57224337646,
              58.36541795915
            ]
          ]
        ]
      }
    },
    {
      id: "P41",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57227307144,
              58.36541009058
            ],
            [
              24.57227832616,
              58.36541329352
            ],
            [
              24.57225388589,
              58.36542436503
            ],
            [
              24.57224863117,
              58.36542116209
            ],
            [
              24.57227307144,
              58.36541009058
            ]
          ]
        ]
      }
    },
    {
      id: "P42",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57224863117,
              58.36542116209
            ],
            [
              24.57225388589,
              58.36542436503
            ],
            [
              24.57222944561,
              58.36543543653
            ],
            [
              24.57222419089,
              58.36543223359
            ],
            [
              24.57224863117,
              58.36542116209
            ]
          ]
        ]
      }
    },
    {
      id: "P43",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57227832616,
              58.36541329352
            ],
            [
              24.57228358088,
              58.36541649646
            ],
            [
              24.57225914061,
              58.36542756796
            ],
            [
              24.57225388589,
              58.36542436503
            ],
            [
              24.57227832616,
              58.36541329352
            ]
          ]
        ]
      }
    },
    {
      id: "P44",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57225388589,
              58.36542436503
            ],
            [
              24.57225914061,
              58.36542756796
            ],
            [
              24.57223470032,
              58.36543863947
            ],
            [
              24.57222944561,
              58.36543543653
            ],
            [
              24.57225388589,
              58.36542436503
            ]
          ]
        ]
      }
    },
    {
      id: "P45",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57228358088,
              58.36541649646
            ],
            [
              24.5722888356,
              58.36541969939
            ],
            [
              24.57226439533,
              58.3654307709
            ],
            [
              24.57225914061,
              58.36542756796
            ],
            [
              24.57228358088,
              58.36541649646
            ]
          ]
        ]
      }
    },
    {
      id: "P46",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57225914061,
              58.36542756796
            ],
            [
              24.57226439533,
              58.3654307709
            ],
            [
              24.57223995504,
              58.3654418424
            ],
            [
              24.57223470032,
              58.36543863947
            ],
            [
              24.57225914061,
              58.36542756796
            ]
          ]
        ]
      }
    },
    {
      id: "P47",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.5722888356,
              58.36541969939
            ],
            [
              24.57229409032,
              58.36542290233
            ],
            [
              24.57226965005,
              58.36543397384
            ],
            [
              24.57226439533,
              58.3654307709
            ],
            [
              24.5722888356,
              58.36541969939
            ]
          ]
        ]
      }
    },
    {
      id: "P48",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57226439533,
              58.3654307709
            ],
            [
              24.57226965005,
              58.36543397384
            ],
            [
              24.57224520976,
              58.36544504534
            ],
            [
              24.57223995504,
              58.3654418424
            ],
            [
              24.57226439533,
              58.3654307709
            ]
          ]
        ]
      }
    },
    {
      id: "P49",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57229409032,
              58.36542290233
            ],
            [
              24.57229934504,
              58.36542610526
            ],
            [
              24.57227490477,
              58.36543717677
            ],
            [
              24.57226965005,
              58.36543397384
            ],
            [
              24.57229409032,
              58.36542290233
            ]
          ]
        ]
      }
    },
    {
      id: "P50",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57226965005,
              58.36543397384
            ],
            [
              24.57227490477,
              58.36543717677
            ],
            [
              24.57225046448,
              58.36544824828
            ],
            [
              24.57224520976,
              58.36544504534
            ],
            [
              24.57226965005,
              58.36543397384
            ]
          ]
        ]
      }
    },
    {
      id: "P51",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57229934504,
              58.36542610526
            ],
            [
              24.57230459976,
              58.3654293082
            ],
            [
              24.57228015949,
              58.36544037971
            ],
            [
              24.57227490477,
              58.36543717677
            ],
            [
              24.57229934504,
              58.36542610526
            ]
          ]
        ]
      }
    },
    {
      id: "P52",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57227490477,
              58.36543717677
            ],
            [
              24.57228015949,
              58.36544037971
            ],
            [
              24.5722557192,
              58.36545145122
            ],
            [
              24.57225046448,
              58.36544824828
            ],
            [
              24.57227490477,
              58.36543717677
            ]
          ]
        ]
      }
    },
    {
      id: "P53",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57230459976,
              58.3654293082
            ],
            [
              24.57230985448,
              58.36543251113
            ],
            [
              24.57228541421,
              58.36544358265
            ],
            [
              24.57228015949,
              58.36544037971
            ],
            [
              24.57230459976,
              58.3654293082
            ]
          ]
        ]
      }
    },
    {
      id: "P54",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57228015949,
              58.36544037971
            ],
            [
              24.57228541421,
              58.36544358265
            ],
            [
              24.57226097393,
              58.36545465415
            ],
            [
              24.5722557192,
              58.36545145122
            ],
            [
              24.57228015949,
              58.36544037971
            ]
          ]
        ]
      }
    },
    {
      id: "P55",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57230985448,
              58.36543251113
            ],
            [
              24.57231510921,
              58.36543571407
            ],
            [
              24.57229066894,
              58.36544678558
            ],
            [
              24.57228541421,
              58.36544358265
            ],
            [
              24.57230985448,
              58.36543251113
            ]
          ]
        ]
      }
    },
    {
      id: "P56",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57228541421,
              58.36544358265
            ],
            [
              24.57229066894,
              58.36544678558
            ],
            [
              24.57226622865,
              58.36545785709
            ],
            [
              24.57226097393,
              58.36545465415
            ],
            [
              24.57228541421,
              58.36544358265
            ]
          ]
        ]
      }
    },
    {
      id: "P57",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57231510921,
              58.36543571407
            ],
            [
              24.57232036393,
              58.365438917
            ],
            [
              24.57229592366,
              58.36544998852
            ],
            [
              24.57229066894,
              58.36544678558
            ],
            [
              24.57231510921,
              58.36543571407
            ]
          ]
        ]
      }
    },
    {
      id: "P58",
      facetId: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57229066894,
              58.36544678558
            ],
            [
              24.57229592366,
              58.36544998852
            ],
            [
              24.57227148337,
              58.36546106003
            ],
            [
              24.57226622865,
              58.36545785709
            ],
            [
              24.57229066894,
              58.36544678558
            ]
          ]
        ]
      }
    },
    {
      id: "P59",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57232794351,
              58.36544667084
            ],
            [
              24.57233340617,
              58.36544977623
            ],
            [
              24.57230767571,
              58.36546227405
            ],
            [
              24.57230221305,
              58.36545916865
            ],
            [
              24.57232794351,
              58.36544667084
            ]
          ]
        ]
      }
    },
    {
      id: "P60",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57233340617,
              58.36544977623
            ],
            [
              24.57233886883,
              58.36545288162
            ],
            [
              24.57231313838,
              58.36546537944
            ],
            [
              24.57230767571,
              58.36546227405
            ],
            [
              24.57233340617,
              58.36544977623
            ]
          ]
        ]
      }
    },
    {
      id: "P61",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57233886883,
              58.36545288162
            ],
            [
              24.57234433149,
              58.36545598701
            ],
            [
              24.57231860104,
              58.36546848483
            ],
            [
              24.57231313838,
              58.36546537944
            ],
            [
              24.57233886883,
              58.36545288162
            ]
          ]
        ]
      }
    },
    {
      id: "P62",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57231313838,
              58.36546537944
            ],
            [
              24.57231860104,
              58.36546848483
            ],
            [
              24.57229287056,
              58.36548098264
            ],
            [
              24.5722874079,
              58.36547787725
            ],
            [
              24.57231313838,
              58.36546537944
            ]
          ]
        ]
      }
    },
    {
      id: "P63",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57234433149,
              58.36545598701
            ],
            [
              24.57234979416,
              58.3654590924
            ],
            [
              24.5723240637,
              58.36547159022
            ],
            [
              24.57231860104,
              58.36546848483
            ],
            [
              24.57234433149,
              58.36545598701
            ]
          ]
        ]
      }
    },
    {
      id: "P64",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57231860104,
              58.36546848483
            ],
            [
              24.5723240637,
              58.36547159022
            ],
            [
              24.57229833323,
              58.36548408803
            ],
            [
              24.57229287056,
              58.36548098264
            ],
            [
              24.57231860104,
              58.36546848483
            ]
          ]
        ]
      }
    },
    {
      id: "P65",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57234979416,
              58.3654590924
            ],
            [
              24.57235525682,
              58.36546219779
            ],
            [
              24.57232952636,
              58.36547469561
            ],
            [
              24.5723240637,
              58.36547159022
            ],
            [
              24.57234979416,
              58.3654590924
            ]
          ]
        ]
      }
    },
    {
      id: "P66",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.5723240637,
              58.36547159022
            ],
            [
              24.57232952636,
              58.36547469561
            ],
            [
              24.57230379589,
              58.36548719343
            ],
            [
              24.57229833323,
              58.36548408803
            ],
            [
              24.5723240637,
              58.36547159022
            ]
          ]
        ]
      }
    },
    {
      id: "P67",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57235525682,
              58.36546219779
            ],
            [
              24.57236071949,
              58.36546530318
            ],
            [
              24.57233498903,
              58.365477801
            ],
            [
              24.57232952636,
              58.36547469561
            ],
            [
              24.57235525682,
              58.36546219779
            ]
          ]
        ]
      }
    },
    {
      id: "P68",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57232952636,
              58.36547469561
            ],
            [
              24.57233498903,
              58.365477801
            ],
            [
              24.57230925855,
              58.36549029882
            ],
            [
              24.57230379589,
              58.36548719343
            ],
            [
              24.57232952636,
              58.36547469561
            ]
          ]
        ]
      }
    },
    {
      id: "P69",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57236071949,
              58.36546530318
            ],
            [
              24.57236618215,
              58.36546840857
            ],
            [
              24.5723404517,
              58.36548090639
            ],
            [
              24.57233498903,
              58.365477801
            ],
            [
              24.57236071949,
              58.36546530318
            ]
          ]
        ]
      }
    },
    {
      id: "P70",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57233498903,
              58.365477801
            ],
            [
              24.5723404517,
              58.36548090639
            ],
            [
              24.57231472122,
              58.36549340421
            ],
            [
              24.57230925855,
              58.36549029882
            ],
            [
              24.57233498903,
              58.365477801
            ]
          ]
        ]
      }
    },
    {
      id: "P71",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57236618215,
              58.36546840857
            ],
            [
              24.57237164482,
              58.36547151396
            ],
            [
              24.57234591436,
              58.36548401178
            ],
            [
              24.5723404517,
              58.36548090639
            ],
            [
              24.57236618215,
              58.36546840857
            ]
          ]
        ]
      }
    },
    {
      id: "P72",
      facetId: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.5723404517,
              58.36548090639
            ],
            [
              24.57234591436,
              58.36548401178
            ],
            [
              24.57232018389,
              58.3654965096
            ],
            [
              24.57231472122,
              58.36549340421
            ],
            [
              24.5723404517,
              58.36548090639
            ]
          ]
        ]
      }
    },
    {
      id: "P73",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57209215313,
              58.3654854413
            ],
            [
              24.57209604272,
              58.36548173918
            ],
            [
              24.57212671793,
              58.36549063814
            ],
            [
              24.57212282835,
              58.36549434026
            ],
            [
              24.57209215313,
              58.3654854413
            ]
          ]
        ]
      }
    },
    {
      id: "P74",
      facetId: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57201957554,
              58.36544023381
            ],
            [
              24.57202346513,
              58.36543653169
            ],
            [
              24.57205414029,
              58.36544543067
            ],
            [
              24.5720502507,
              58.36544913278
            ],
            [
              24.57201957554,
              58.36544023381
            ]
          ]
        ]
      }
    }
  ],
  perFacet: [
    {
      facetId: "F1",
      included: false,
      panelCount: 0,
      kwp: 0,
      annualKwh: 0,
      excludedReason: "NORTH_FACING"
    },
    {
      facetId: "F2",
      included: true,
      panelCount: 58,
      kwp: 10.44,
      annualKwh: 9048.386,
      excludedReason: null
    },
    {
      facetId: "F3",
      included: true,
      panelCount: 14,
      kwp: 2.52,
      annualKwh: 2095.362,
      excludedReason: null
    },
    {
      facetId: "F4",
      included: true,
      panelCount: 2,
      kwp: 0.36,
      annualKwh: 299.254,
      excludedReason: null
    }
  ],
  totals: {
    panelCount: 74,
    kwp: 13.32,
    annualKwh: 11443.002,
    usableAreaM2: 71.486
  },
  production: {
    method: "simple",
    assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
  }
};

// fixtures/measurements/flat-15x10.json
var flat_15x10_default2 = {
  id: "7871fab7-8e1b-49a9-becb-1c516cc3f6e9",
  measuredAt: "2026-11-20T10:00:00.000Z",
  source: {
    provider: "fixture",
    quality: "high",
    capturedAt: null
  },
  building: {
    footprint: {
      type: "Polygon",
      coordinates: [
        [
          [
            26.72043004157,
            58.35047975824
          ],
          [
            26.72068601816,
            58.35047429745
          ],
          [
            26.72069294366,
            58.35056400795
          ],
          [
            26.72043696642,
            58.35056946875
          ],
          [
            26.72043004157,
            58.35047975824
          ]
        ]
      ]
    },
    eaveHeightM: 3,
    ridgeHeightM: 3.349,
    eaveHeightEstimated: false,
    overhangSource: "default"
  },
  facets: [
    {
      id: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72043004157,
              58.35047975824
            ],
            [
              26.72068601816,
              58.35047429745
            ],
            [
              26.72069294366,
              58.35056400795
            ],
            [
              26.72043696642,
              58.35056946875
            ],
            [
              26.72043004157,
              58.35047975824
            ]
          ]
        ]
      },
      pitchDeg: 2,
      azimuthDeg: 180,
      orientation: "FLAT",
      areaPlanM2: 150,
      areaSlopedM2: 150.091,
      vertexHeightsM: [
        3,
        3,
        3.34920769492,
        3.34920769492,
        3
      ]
    }
  ],
  edges: [
    {
      id: "E1",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72043004157,
            58.35047975824
          ],
          [
            26.72068601816,
            58.35047429745
          ]
        ]
      },
      lengthM: 15,
      facetIds: [
        "F1"
      ],
      overhangM: 0.15
    },
    {
      id: "E2",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72068601816,
            58.35047429745
          ],
          [
            26.72069294366,
            58.35056400795
          ]
        ]
      },
      lengthM: 10.006,
      facetIds: [
        "F1"
      ],
      overhangM: 0.15
    },
    {
      id: "E3",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72069294366,
            58.35056400795
          ],
          [
            26.72043696642,
            58.35056946875
          ]
        ]
      },
      lengthM: 15,
      facetIds: [
        "F1"
      ],
      overhangM: 0.15
    },
    {
      id: "E4",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72043696642,
            58.35056946875
          ],
          [
            26.72043004157,
            58.35047975824
          ]
        ]
      },
      lengthM: 10.006,
      facetIds: [
        "F1"
      ],
      overhangM: 0.15
    }
  ],
  obstacles: [],
  totals: {
    facetCount: 1,
    areaPlanM2: 150,
    areaSlopedM2: 150.091,
    edgeLengthsM: {
      ridge: 0,
      hip: 0,
      valley: 0,
      eave: 50.012,
      rake: 0,
      wall: 0
    }
  },
  drainage: {
    gutterLengthM: 50.012,
    gutterRuns: [
      {
        id: "G1",
        edgeIds: [
          "E1",
          "E2",
          "E3",
          "E4"
        ],
        lengthM: 50.012,
        closedLoop: true,
        downpipes: 6
      }
    ],
    insideCorners: 0,
    outsideCorners: 4,
    endCaps: 0,
    outlets: 6,
    downpipes: 6,
    downpipeLengthM: 18,
    rules: {
      maxGutterPerDownpipeM: 10,
      defaultEaveHeightM: 3
    }
  },
  warnings: [
    {
      code: "FLAT_ROOF",
      message: "Tahk on lame (kalle alla 5\xB0). \xC4ravool v\xF5ib olla sisemine.",
      facetId: "F1"
    }
  ]
};

// fixtures/measurements/gable-chimney.json
var gable_chimney_default2 = {
  id: "3a9f98f9-2e33-4c13-875a-b205f3f45cfc",
  measuredAt: "2026-11-20T10:00:00.000Z",
  source: {
    provider: "fixture",
    quality: "high",
    capturedAt: null
  },
  building: {
    footprint: {
      type: "Polygon",
      coordinates: [
        [
          [
            26.72179524913,
            58.35045062809
          ],
          [
            26.72196589992,
            58.3504469858
          ],
          [
            26.72197144292,
            58.35051875414
          ],
          [
            26.72180079179,
            58.35052239644
          ],
          [
            26.72179524913,
            58.35045062809
          ]
        ]
      ]
    },
    eaveHeightM: 3,
    ridgeHeightM: 5.309,
    eaveHeightEstimated: false,
    overhangSource: "default"
  },
  facets: [
    {
      id: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72179524913,
              58.35045062809
            ],
            [
              26.72196589992,
              58.3504469858
            ],
            [
              26.72196867142,
              58.35048286997
            ],
            [
              26.72179802046,
              58.35048651227
            ],
            [
              26.72179524913,
              58.35045062809
            ]
          ]
        ]
      },
      pitchDeg: 30,
      azimuthDeg: 180,
      orientation: "S",
      areaPlanM2: 40,
      areaSlopedM2: 46.188,
      vertexHeightsM: [
        3,
        3,
        5.30940107676,
        5.30940107676,
        3
      ]
    },
    {
      id: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72179802046,
              58.35048651227
            ],
            [
              26.72196867142,
              58.35048286997
            ],
            [
              26.72197144292,
              58.35051875414
            ],
            [
              26.72180079179,
              58.35052239644
            ],
            [
              26.72179802046,
              58.35048651227
            ]
          ]
        ]
      },
      pitchDeg: 30,
      azimuthDeg: 0,
      orientation: "N",
      areaPlanM2: 40,
      areaSlopedM2: 46.188,
      vertexHeightsM: [
        5.30940107676,
        5.30940107676,
        3,
        3,
        5.30940107676
      ]
    }
  ],
  edges: [
    {
      id: "E1",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72179524913,
            58.35045062809
          ],
          [
            26.72196589992,
            58.3504469858
          ]
        ]
      },
      lengthM: 10,
      facetIds: [
        "F1"
      ],
      overhangM: 0.5
    },
    {
      id: "E2",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72196589992,
            58.3504469858
          ],
          [
            26.72196867142,
            58.35048286997
          ]
        ]
      },
      lengthM: 4.619,
      facetIds: [
        "F1"
      ],
      overhangM: 0.3
    },
    {
      id: "E3",
      type: "ridge",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72196867142,
            58.35048286997
          ],
          [
            26.72179802046,
            58.35048651227
          ]
        ]
      },
      lengthM: 10,
      facetIds: [
        "F1",
        "F2"
      ]
    },
    {
      id: "E4",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72179802046,
            58.35048651227
          ],
          [
            26.72179524913,
            58.35045062809
          ]
        ]
      },
      lengthM: 4.619,
      facetIds: [
        "F1"
      ],
      overhangM: 0.3
    },
    {
      id: "E5",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72196867142,
            58.35048286997
          ],
          [
            26.72197144292,
            58.35051875414
          ]
        ]
      },
      lengthM: 4.619,
      facetIds: [
        "F2"
      ],
      overhangM: 0.3
    },
    {
      id: "E6",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72197144292,
            58.35051875414
          ],
          [
            26.72180079179,
            58.35052239644
          ]
        ]
      },
      lengthM: 10,
      facetIds: [
        "F2"
      ],
      overhangM: 0.5
    },
    {
      id: "E7",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.72180079179,
            58.35052239644
          ],
          [
            26.72179802046,
            58.35048651227
          ]
        ]
      },
      lengthM: 4.619,
      facetIds: [
        "F2"
      ],
      overhangM: 0.3
    }
  ],
  obstacles: [
    {
      id: "O1",
      type: "chimney",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72184250268,
              58.35046489547
            ],
            [
              26.72185274173,
              58.35046467693
            ],
            [
              26.72185315744,
              58.35047005956
            ],
            [
              26.72184291839,
              58.35047027809
            ],
            [
              26.72184250268,
              58.35046489547
            ]
          ]
        ]
      },
      facetId: "F1",
      heightM: 1
    }
  ],
  totals: {
    facetCount: 2,
    areaPlanM2: 80,
    areaSlopedM2: 92.376,
    edgeLengthsM: {
      ridge: 10,
      hip: 0,
      valley: 0,
      eave: 20,
      rake: 18.475,
      wall: 0
    }
  },
  drainage: {
    gutterLengthM: 20,
    gutterRuns: [
      {
        id: "G1",
        edgeIds: [
          "E1"
        ],
        lengthM: 10,
        closedLoop: false,
        downpipes: 1
      },
      {
        id: "G2",
        edgeIds: [
          "E6"
        ],
        lengthM: 10,
        closedLoop: false,
        downpipes: 1
      }
    ],
    insideCorners: 0,
    outsideCorners: 0,
    endCaps: 4,
    outlets: 2,
    downpipes: 2,
    downpipeLengthM: 6,
    rules: {
      maxGutterPerDownpipeM: 10,
      defaultEaveHeightM: 3
    }
  },
  warnings: []
};

// fixtures/measurements/gable-10x8-30.json
var gable_10x8_30_default2 = {
  id: "798c7099-a25d-4193-a2da-3f65830053f0",
  measuredAt: "2026-11-20T10:00:00.000Z",
  source: {
    provider: "fixture",
    quality: "high",
    capturedAt: null
  },
  building: {
    footprint: {
      type: "Polygon",
      coordinates: [
        [
          [
            26.71633440535,
            58.35056706103
          ],
          [
            26.71650505726,
            58.35056342604
          ],
          [
            26.71651058917,
            58.35063519462
          ],
          [
            26.71633993691,
            58.35063882962
          ],
          [
            26.71633440535,
            58.35056706103
          ]
        ]
      ]
    },
    eaveHeightM: 3,
    ridgeHeightM: 5.309,
    eaveHeightEstimated: false,
    overhangSource: "default"
  },
  facets: [
    {
      id: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71633440535,
              58.35056706103
            ],
            [
              26.71650505726,
              58.35056342604
            ],
            [
              26.71650782321,
              58.35059931033
            ],
            [
              26.71633717112,
              58.35060294533
            ],
            [
              26.71633440535,
              58.35056706103
            ]
          ]
        ]
      },
      pitchDeg: 30,
      azimuthDeg: 180,
      orientation: "S",
      areaPlanM2: 40,
      areaSlopedM2: 46.188,
      vertexHeightsM: [
        3,
        3,
        5.30940107676,
        5.30940107676,
        3
      ]
    },
    {
      id: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71633717112,
              58.35060294533
            ],
            [
              26.71650782321,
              58.35059931033
            ],
            [
              26.71651058917,
              58.35063519462
            ],
            [
              26.71633993691,
              58.35063882962
            ],
            [
              26.71633717112,
              58.35060294533
            ]
          ]
        ]
      },
      pitchDeg: 30,
      azimuthDeg: 0,
      orientation: "N",
      areaPlanM2: 40,
      areaSlopedM2: 46.188,
      vertexHeightsM: [
        5.30940107676,
        5.30940107676,
        3,
        3,
        5.30940107676
      ]
    }
  ],
  edges: [
    {
      id: "E1",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71633440535,
            58.35056706103
          ],
          [
            26.71650505726,
            58.35056342604
          ]
        ]
      },
      lengthM: 10,
      facetIds: [
        "F1"
      ],
      overhangM: 0.5
    },
    {
      id: "E2",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71650505726,
            58.35056342604
          ],
          [
            26.71650782321,
            58.35059931033
          ]
        ]
      },
      lengthM: 4.619,
      facetIds: [
        "F1"
      ],
      overhangM: 0.3
    },
    {
      id: "E3",
      type: "ridge",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71650782321,
            58.35059931033
          ],
          [
            26.71633717112,
            58.35060294533
          ]
        ]
      },
      lengthM: 10,
      facetIds: [
        "F1",
        "F2"
      ]
    },
    {
      id: "E4",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71633717112,
            58.35060294533
          ],
          [
            26.71633440535,
            58.35056706103
          ]
        ]
      },
      lengthM: 4.619,
      facetIds: [
        "F1"
      ],
      overhangM: 0.3
    },
    {
      id: "E5",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71650782321,
            58.35059931033
          ],
          [
            26.71651058917,
            58.35063519462
          ]
        ]
      },
      lengthM: 4.619,
      facetIds: [
        "F2"
      ],
      overhangM: 0.3
    },
    {
      id: "E6",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71651058917,
            58.35063519462
          ],
          [
            26.71633993691,
            58.35063882962
          ]
        ]
      },
      lengthM: 10,
      facetIds: [
        "F2"
      ],
      overhangM: 0.5
    },
    {
      id: "E7",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71633993691,
            58.35063882962
          ],
          [
            26.71633717112,
            58.35060294533
          ]
        ]
      },
      lengthM: 4.619,
      facetIds: [
        "F2"
      ],
      overhangM: 0.3
    }
  ],
  obstacles: [],
  totals: {
    facetCount: 2,
    areaPlanM2: 80,
    areaSlopedM2: 92.376,
    edgeLengthsM: {
      ridge: 10,
      hip: 0,
      valley: 0,
      eave: 20,
      rake: 18.475,
      wall: 0
    }
  },
  drainage: {
    gutterLengthM: 20,
    gutterRuns: [
      {
        id: "G1",
        edgeIds: [
          "E1"
        ],
        lengthM: 10,
        closedLoop: false,
        downpipes: 1
      },
      {
        id: "G2",
        edgeIds: [
          "E6"
        ],
        lengthM: 10,
        closedLoop: false,
        downpipes: 1
      }
    ],
    insideCorners: 0,
    outsideCorners: 0,
    endCaps: 4,
    outlets: 2,
    downpipes: 2,
    downpipeLengthM: 6,
    rules: {
      maxGutterPerDownpipeM: 10,
      defaultEaveHeightM: 3
    }
  },
  warnings: []
};

// fixtures/measurements/hip-12x8-25.json
var hip_12x8_25_default2 = {
  id: "5e24bb41-66dc-49ab-9f7c-623502b571fe",
  measuredAt: "2026-11-20T10:00:00.000Z",
  source: {
    provider: "fixture",
    quality: "high",
    capturedAt: null
  },
  building: {
    footprint: {
      type: "Polygon",
      coordinates: [
        [
          [
            26.71769961968,
            58.35053797471
          ],
          [
            26.71790440163,
            58.3505336105
          ],
          [
            26.71790993638,
            58.35060537902
          ],
          [
            26.71770515401,
            58.35060974324
          ],
          [
            26.71769961968,
            58.35053797471
          ]
        ]
      ]
    },
    eaveHeightM: 3,
    ridgeHeightM: 4.865,
    eaveHeightEstimated: false,
    overhangSource: "default"
  },
  facets: [
    {
      id: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71769961968,
              58.35053797471
            ],
            [
              26.71790440163,
              58.3505336105
            ],
            [
              26.71783890829,
              58.35057094953
            ],
            [
              26.71777064756,
              58.35057240427
            ],
            [
              26.71769961968,
              58.35053797471
            ]
          ]
        ]
      },
      pitchDeg: 25,
      azimuthDeg: 180,
      orientation: "S",
      areaPlanM2: 32,
      areaSlopedM2: 35.308,
      vertexHeightsM: [
        3,
        3,
        4.86523063262,
        4.86523063262,
        3
      ]
    },
    {
      id: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71790440163,
              58.3505336105
            ],
            [
              26.71790993638,
              58.35060537902
            ],
            [
              26.71783890829,
              58.35057094953
            ],
            [
              26.71790440163,
              58.3505336105
            ]
          ]
        ]
      },
      pitchDeg: 25,
      azimuthDeg: 90,
      orientation: "E",
      areaPlanM2: 16,
      areaSlopedM2: 17.654,
      vertexHeightsM: [
        3,
        3,
        4.86523063262,
        3
      ]
    },
    {
      id: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71790993638,
              58.35060537902
            ],
            [
              26.71770515401,
              58.35060974324
            ],
            [
              26.71777064756,
              58.35057240427
            ],
            [
              26.71783890829,
              58.35057094953
            ],
            [
              26.71790993638,
              58.35060537902
            ]
          ]
        ]
      },
      pitchDeg: 25,
      azimuthDeg: 0,
      orientation: "N",
      areaPlanM2: 32,
      areaSlopedM2: 35.308,
      vertexHeightsM: [
        3,
        3,
        4.86523063262,
        4.86523063262,
        3
      ]
    },
    {
      id: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71770515401,
              58.35060974324
            ],
            [
              26.71769961968,
              58.35053797471
            ],
            [
              26.71777064756,
              58.35057240427
            ],
            [
              26.71770515401,
              58.35060974324
            ]
          ]
        ]
      },
      pitchDeg: 25,
      azimuthDeg: 270,
      orientation: "W",
      areaPlanM2: 16,
      areaSlopedM2: 17.654,
      vertexHeightsM: [
        3,
        3,
        4.86523063262,
        3
      ]
    }
  ],
  edges: [
    {
      id: "E1",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71769961968,
            58.35053797471
          ],
          [
            26.71790440163,
            58.3505336105
          ]
        ]
      },
      lengthM: 12,
      facetIds: [
        "F1"
      ],
      overhangM: 0.5
    },
    {
      id: "E2",
      type: "hip",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71790440163,
            58.3505336105
          ],
          [
            26.71783890829,
            58.35057094953
          ]
        ]
      },
      lengthM: 5.956,
      facetIds: [
        "F1",
        "F2"
      ]
    },
    {
      id: "E3",
      type: "ridge",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71783890829,
            58.35057094953
          ],
          [
            26.71777064756,
            58.35057240427
          ]
        ]
      },
      lengthM: 4,
      facetIds: [
        "F1",
        "F3"
      ]
    },
    {
      id: "E4",
      type: "hip",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71777064756,
            58.35057240427
          ],
          [
            26.71769961968,
            58.35053797471
          ]
        ]
      },
      lengthM: 5.956,
      facetIds: [
        "F1",
        "F4"
      ]
    },
    {
      id: "E5",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71790440163,
            58.3505336105
          ],
          [
            26.71790993638,
            58.35060537902
          ]
        ]
      },
      lengthM: 8,
      facetIds: [
        "F2"
      ],
      overhangM: 0.5
    },
    {
      id: "E6",
      type: "hip",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71790993638,
            58.35060537902
          ],
          [
            26.71783890829,
            58.35057094953
          ]
        ]
      },
      lengthM: 5.956,
      facetIds: [
        "F2",
        "F3"
      ]
    },
    {
      id: "E7",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71790993638,
            58.35060537902
          ],
          [
            26.71770515401,
            58.35060974324
          ]
        ]
      },
      lengthM: 12,
      facetIds: [
        "F3"
      ],
      overhangM: 0.5
    },
    {
      id: "E8",
      type: "hip",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71770515401,
            58.35060974324
          ],
          [
            26.71777064756,
            58.35057240427
          ]
        ]
      },
      lengthM: 5.956,
      facetIds: [
        "F3",
        "F4"
      ]
    },
    {
      id: "E9",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71770515401,
            58.35060974324
          ],
          [
            26.71769961968,
            58.35053797471
          ]
        ]
      },
      lengthM: 8,
      facetIds: [
        "F4"
      ],
      overhangM: 0.5
    }
  ],
  obstacles: [],
  totals: {
    facetCount: 4,
    areaPlanM2: 96,
    areaSlopedM2: 105.924,
    edgeLengthsM: {
      ridge: 4,
      hip: 23.826,
      valley: 0,
      eave: 40,
      rake: 0,
      wall: 0
    }
  },
  drainage: {
    gutterLengthM: 40,
    gutterRuns: [
      {
        id: "G1",
        edgeIds: [
          "E1",
          "E5",
          "E7",
          "E9"
        ],
        lengthM: 40,
        closedLoop: true,
        downpipes: 4
      }
    ],
    insideCorners: 0,
    outsideCorners: 4,
    endCaps: 0,
    outlets: 4,
    downpipes: 4,
    downpipeLengthM: 12,
    rules: {
      maxGutterPerDownpipeM: 10,
      defaultEaveHeightM: 3
    }
  },
  warnings: []
};

// fixtures/measurements/l-shape-valley.json
var l_shape_valley_default2 = {
  id: "c19adc96-8f9b-4f30-a901-60617ac6e347",
  measuredAt: "2026-11-20T10:00:00.000Z",
  source: {
    provider: "fixture",
    quality: "high",
    capturedAt: null
  },
  building: {
    footprint: {
      type: "Polygon",
      coordinates: [
        [
          [
            26.71906483175,
            58.35050887378
          ],
          [
            26.71909896202,
            58.35050814606
          ],
          [
            26.71909480916,
            58.35045431971
          ],
          [
            26.71923133003,
            58.35045140879
          ],
          [
            26.71924102055,
            58.35057700359
          ],
          [
            26.71907036886,
            58.35058064224
          ],
          [
            26.71906483175,
            58.35050887378
          ]
        ]
      ]
    },
    eaveHeightM: 3,
    ridgeHeightM: 5.801,
    eaveHeightEstimated: false,
    overhangSource: "default"
  },
  facets: [
    {
      id: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7190676003,
              58.35054475801
            ],
            [
              26.71916999122,
              58.35054257485
            ],
            [
              26.71923825182,
              58.35054111936
            ],
            [
              26.71924102055,
              58.35057700359
            ],
            [
              26.71907036886,
              58.35058064224
            ],
            [
              26.7190676003,
              58.35054475801
            ]
          ]
        ]
      },
      pitchDeg: 35,
      azimuthDeg: 0,
      orientation: "N",
      areaPlanM2: 40,
      areaSlopedM2: 48.831,
      vertexHeightsM: [
        5.80083015284,
        5.80083015284,
        5.80083015284,
        3,
        3,
        5.80083015284
      ]
    },
    {
      id: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71906483175,
              58.35050887378
            ],
            [
              26.71909896202,
              58.35050814606
            ],
            [
              26.71916999122,
              58.35054257485
            ],
            [
              26.7190676003,
              58.35054475801
            ],
            [
              26.71906483175,
              58.35050887378
            ]
          ]
        ]
      },
      pitchDeg: 35,
      azimuthDeg: 180,
      orientation: "S",
      areaPlanM2: 16,
      areaSlopedM2: 19.532,
      vertexHeightsM: [
        3,
        3,
        5.80083015284,
        5.80083015284,
        3
      ]
    },
    {
      id: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.7192354831,
              58.35050523513
            ],
            [
              26.71923825182,
              58.35054111936
            ],
            [
              26.71916999122,
              58.35054257485
            ],
            [
              26.7192354831,
              58.35050523513
            ]
          ]
        ]
      },
      pitchDeg: 35,
      azimuthDeg: 180,
      orientation: "S",
      areaPlanM2: 8,
      areaSlopedM2: 9.766,
      vertexHeightsM: [
        3,
        5.80083015284,
        5.80083015284,
        3
      ]
    },
    {
      id: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71909480916,
              58.35045431971
            ],
            [
              26.71916306959,
              58.35045286427
            ],
            [
              26.71916999122,
              58.35054257485
            ],
            [
              26.71909896202,
              58.35050814606
            ],
            [
              26.71909480916,
              58.35045431971
            ]
          ]
        ]
      },
      pitchDeg: 35,
      azimuthDeg: 270,
      orientation: "W",
      areaPlanM2: 32,
      areaSlopedM2: 39.065,
      vertexHeightsM: [
        3,
        5.80083015284,
        5.80083015284,
        3,
        3
      ]
    },
    {
      id: "F5",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71916306959,
              58.35045286427
            ],
            [
              26.71923133003,
              58.35045140879
            ],
            [
              26.7192354831,
              58.35050523513
            ],
            [
              26.71916999122,
              58.35054257485
            ],
            [
              26.71916306959,
              58.35045286427
            ]
          ]
        ]
      },
      pitchDeg: 35,
      azimuthDeg: 90,
      orientation: "E",
      areaPlanM2: 32,
      areaSlopedM2: 39.065,
      vertexHeightsM: [
        5.80083015284,
        3,
        3,
        5.80083015284,
        5.80083015284
      ]
    }
  ],
  edges: [
    {
      id: "E1",
      type: "ridge",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.7190676003,
            58.35054475801
          ],
          [
            26.71916999122,
            58.35054257485
          ]
        ]
      },
      lengthM: 6,
      facetIds: [
        "F1",
        "F2"
      ]
    },
    {
      id: "E2",
      type: "ridge",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71916999122,
            58.35054257485
          ],
          [
            26.71923825182,
            58.35054111936
          ]
        ]
      },
      lengthM: 4,
      facetIds: [
        "F1",
        "F3"
      ]
    },
    {
      id: "E3",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71923825182,
            58.35054111936
          ],
          [
            26.71924102055,
            58.35057700359
          ]
        ]
      },
      lengthM: 4.883,
      facetIds: [
        "F1"
      ],
      overhangM: 0.3
    },
    {
      id: "E4",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71924102055,
            58.35057700359
          ],
          [
            26.71907036886,
            58.35058064224
          ]
        ]
      },
      lengthM: 10,
      facetIds: [
        "F1"
      ],
      overhangM: 0.5
    },
    {
      id: "E5",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71907036886,
            58.35058064224
          ],
          [
            26.7190676003,
            58.35054475801
          ]
        ]
      },
      lengthM: 4.883,
      facetIds: [
        "F1"
      ],
      overhangM: 0.3
    },
    {
      id: "E6",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71906483175,
            58.35050887378
          ],
          [
            26.71909896202,
            58.35050814606
          ]
        ]
      },
      lengthM: 2,
      facetIds: [
        "F2"
      ],
      overhangM: 0.5
    },
    {
      id: "E7",
      type: "valley",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71909896202,
            58.35050814606
          ],
          [
            26.71916999122,
            58.35054257485
          ]
        ]
      },
      lengthM: 6.312,
      facetIds: [
        "F2",
        "F4"
      ]
    },
    {
      id: "E8",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.7190676003,
            58.35054475801
          ],
          [
            26.71906483175,
            58.35050887378
          ]
        ]
      },
      lengthM: 4.883,
      facetIds: [
        "F2"
      ],
      overhangM: 0.3
    },
    {
      id: "E9",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.7192354831,
            58.35050523513
          ],
          [
            26.71923825182,
            58.35054111936
          ]
        ]
      },
      lengthM: 4.883,
      facetIds: [
        "F3"
      ],
      overhangM: 0.3
    },
    {
      id: "E10",
      type: "valley",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71916999122,
            58.35054257485
          ],
          [
            26.7192354831,
            58.35050523513
          ]
        ]
      },
      lengthM: 6.312,
      facetIds: [
        "F3",
        "F5"
      ]
    },
    {
      id: "E11",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71909480916,
            58.35045431971
          ],
          [
            26.71916306959,
            58.35045286427
          ]
        ]
      },
      lengthM: 4.883,
      facetIds: [
        "F4"
      ],
      overhangM: 0.3
    },
    {
      id: "E12",
      type: "ridge",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71916306959,
            58.35045286427
          ],
          [
            26.71916999122,
            58.35054257485
          ]
        ]
      },
      lengthM: 10,
      facetIds: [
        "F4",
        "F5"
      ]
    },
    {
      id: "E13",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71909896202,
            58.35050814606
          ],
          [
            26.71909480916,
            58.35045431971
          ]
        ]
      },
      lengthM: 6,
      facetIds: [
        "F4"
      ],
      overhangM: 0.5
    },
    {
      id: "E14",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71916306959,
            58.35045286427
          ],
          [
            26.71923133003,
            58.35045140879
          ]
        ]
      },
      lengthM: 4.883,
      facetIds: [
        "F5"
      ],
      overhangM: 0.3
    },
    {
      id: "E15",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            26.71923133003,
            58.35045140879
          ],
          [
            26.7192354831,
            58.35050523513
          ]
        ]
      },
      lengthM: 6,
      facetIds: [
        "F5"
      ],
      overhangM: 0.5
    }
  ],
  obstacles: [],
  totals: {
    facetCount: 5,
    areaPlanM2: 128,
    areaSlopedM2: 156.259,
    edgeLengthsM: {
      ridge: 20,
      hip: 0,
      valley: 12.625,
      eave: 24,
      rake: 29.299,
      wall: 0
    }
  },
  drainage: {
    gutterLengthM: 24,
    gutterRuns: [
      {
        id: "G1",
        edgeIds: [
          "E4"
        ],
        lengthM: 10,
        closedLoop: false,
        downpipes: 1
      },
      {
        id: "G2",
        edgeIds: [
          "E6",
          "E13"
        ],
        lengthM: 8,
        closedLoop: false,
        downpipes: 1
      },
      {
        id: "G3",
        edgeIds: [
          "E15"
        ],
        lengthM: 6,
        closedLoop: false,
        downpipes: 1
      }
    ],
    insideCorners: 1,
    outsideCorners: 0,
    endCaps: 6,
    outlets: 3,
    downpipes: 3,
    downpipeLengthM: 9,
    rules: {
      maxGutterPerDownpipeM: 10,
      defaultEaveHeightM: 3
    }
  },
  warnings: []
};

// fixtures/measurements/pilliroo-11.json
var pilliroo_11_default2 = {
  id: "a7b8eb81-f791-493b-a3cc-1b85371e899a",
  measuredAt: "2026-11-20T10:00:00.000Z",
  source: {
    provider: "lod2-ee",
    quality: "high",
    capturedAt: null
  },
  building: {
    footprint: {
      type: "Polygon",
      coordinates: [
        [
          [
            24.57221643246,
            58.36547589484
          ],
          [
            24.57213111319,
            58.36551461655
          ],
          [
            24.5719880002,
            58.36542457252
          ],
          [
            24.57216758894,
            58.36534062441
          ],
          [
            24.57238348199,
            58.36547209311
          ],
          [
            24.57231902685,
            58.36550138349
          ],
          [
            24.57227881457,
            58.36547678242
          ],
          [
            24.57224387292,
            58.36549265188
          ],
          [
            24.57221643246,
            58.36547589484
          ]
        ]
      ]
    },
    eaveHeightM: 3.76,
    ridgeHeightM: 8.24,
    eaveHeightEstimated: false,
    overhangSource: "default"
  },
  facets: [
    {
      id: "F1",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57201106201,
              58.36541369467
            ],
            [
              24.57209738154,
              58.36537344217
            ],
            [
              24.57225995023,
              58.36547255719
            ],
            [
              24.57223127492,
              58.36548498663
            ],
            [
              24.57221643246,
              58.36547589484
            ],
            [
              24.57215451964,
              58.36550391671
            ],
            [
              24.57201106201,
              58.36541369467
            ]
          ]
        ]
      },
      pitchDeg: 22.794,
      azimuthDeg: 310.238,
      orientation: "NW",
      areaPlanM2: 93.028,
      areaSlopedM2: 100.908,
      vertexHeightsM: [
        5.4,
        8.24,
        8.24,
        7.33,
        7.33,
        5.32,
        5.4
      ]
    },
    {
      id: "F2",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57209738154,
              58.36537344217
            ],
            [
              24.57216758894,
              58.36534062441
            ],
            [
              24.57233257301,
              58.36544116511
            ],
            [
              24.57225995023,
              58.36547255719
            ],
            [
              24.57209738154,
              58.36537344217
            ]
          ]
        ]
      },
      pitchDeg: 22.957,
      azimuthDeg: 130.275,
      orientation: "SE",
      areaPlanM2: 80.747,
      areaSlopedM2: 87.692,
      vertexHeightsM: [
        8.24,
        5.91,
        5.91,
        8.24,
        8.24
      ]
    },
    {
      id: "F3",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57223127492,
              58.36548498663
            ],
            [
              24.57233257301,
              58.36544116511
            ],
            [
              24.57238348199,
              58.36547209311
            ],
            [
              24.57231902685,
              58.36550138349
            ],
            [
              24.57227881457,
              58.36547678242
            ],
            [
              24.57224387292,
              58.36549265188
            ],
            [
              24.57223127492,
              58.36548498663
            ]
          ]
        ]
      },
      pitchDeg: 0.985,
      azimuthDeg: 132.26,
      orientation: "FLAT",
      areaPlanM2: 25.941,
      areaSlopedM2: 25.945,
      vertexHeightsM: [
        3.9,
        3.77,
        3.77,
        3.86,
        3.86,
        3.9,
        3.9
      ]
    },
    {
      id: "F4",
      polygon: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.5719880002,
              58.36542457252
            ],
            [
              24.57201106201,
              58.36541369467
            ],
            [
              24.57215451964,
              58.36550391671
            ],
            [
              24.57213111319,
              58.36551461655
            ],
            [
              24.5719880002,
              58.36542457252
            ]
          ]
        ]
      },
      pitchDeg: 0.94,
      azimuthDeg: 240.609,
      orientation: "FLAT",
      areaPlanM2: 23.728,
      areaSlopedM2: 23.731,
      vertexHeightsM: [
        3.76,
        3.77,
        3.97,
        3.96,
        3.76
      ]
    }
  ],
  edges: [
    {
      id: "E1",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57201106201,
            58.36541369467
          ],
          [
            24.57209738154,
            58.36537344217
          ]
        ]
      },
      lengthM: 7.327,
      facetIds: [
        "F1"
      ],
      overhangM: 0.3
    },
    {
      id: "E2",
      type: "ridge",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57209738154,
            58.36537344217
          ],
          [
            24.57225995023,
            58.36547255719
          ]
        ]
      },
      lengthM: 14.574,
      facetIds: [
        "F1",
        "F2"
      ]
    },
    {
      id: "E3",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57225995023,
            58.36547255719
          ],
          [
            24.57223127492,
            58.36548498663
          ]
        ]
      },
      lengthM: 2.358,
      facetIds: [
        "F1"
      ],
      overhangM: 0.3
    },
    {
      id: "E4",
      type: "wall",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57223127492,
            58.36548498663
          ],
          [
            24.57221643246,
            58.36547589484
          ]
        ]
      },
      lengthM: 1.334,
      facetIds: [
        "F1"
      ]
    },
    {
      id: "E5",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57221643246,
            58.36547589484
          ],
          [
            24.57215451964,
            58.36550391671
          ]
        ]
      },
      lengthM: 5.188,
      facetIds: [
        "F1"
      ],
      overhangM: 0.3
    },
    {
      id: "E6",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57215451964,
            58.36550391671
          ],
          [
            24.57201106201,
            58.36541369467
          ]
        ]
      },
      lengthM: 13.095,
      facetIds: [
        "F1"
      ],
      overhangM: 0.5
    },
    {
      id: "E7",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57209738154,
            58.36537344217
          ],
          [
            24.57216758894,
            58.36534062441
          ]
        ]
      },
      lengthM: 5.973,
      facetIds: [
        "F2"
      ],
      overhangM: 0.3
    },
    {
      id: "E8",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57216758894,
            58.36534062441
          ],
          [
            24.57233257301,
            58.36544116511
          ]
        ]
      },
      lengthM: 14.786,
      facetIds: [
        "F2"
      ],
      overhangM: 0.5
    },
    {
      id: "E9",
      type: "rake",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57233257301,
            58.36544116511
          ],
          [
            24.57225995023,
            58.36547255719
          ]
        ]
      },
      lengthM: 5.977,
      facetIds: [
        "F2"
      ],
      overhangM: 0.3
    },
    {
      id: "E10",
      type: "wall",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57223127492,
            58.36548498663
          ],
          [
            24.57233257301,
            58.36544116511
          ]
        ]
      },
      lengthM: 7.68,
      facetIds: [
        "F3"
      ]
    },
    {
      id: "E11",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57233257301,
            58.36544116511
          ],
          [
            24.57238348199,
            58.36547209311
          ]
        ]
      },
      lengthM: 4.554,
      facetIds: [
        "F3"
      ],
      overhangM: 0.15
    },
    {
      id: "E12",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57238348199,
            58.36547209311
          ],
          [
            24.57231902685,
            58.36550138349
          ]
        ]
      },
      lengthM: 4.988,
      facetIds: [
        "F3"
      ],
      overhangM: 0.15
    },
    {
      id: "E13",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57231902685,
            58.36550138349
          ],
          [
            24.57227881457,
            58.36547678242
          ]
        ]
      },
      lengthM: 3.612,
      facetIds: [
        "F3"
      ],
      overhangM: 0.15
    },
    {
      id: "E14",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57227881457,
            58.36547678242
          ],
          [
            24.57224387292,
            58.36549265188
          ]
        ]
      },
      lengthM: 2.703,
      facetIds: [
        "F3"
      ],
      overhangM: 0.15
    },
    {
      id: "E15",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57224387292,
            58.36549265188
          ],
          [
            24.57223127492,
            58.36548498663
          ]
        ]
      },
      lengthM: 1.128,
      facetIds: [
        "F3"
      ],
      overhangM: 0.15
    },
    {
      id: "E16",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.5719880002,
            58.36542457252
          ],
          [
            24.57201106201,
            58.36541369467
          ]
        ]
      },
      lengthM: 1.814,
      facetIds: [
        "F4"
      ],
      overhangM: 0.15
    },
    {
      id: "E17",
      type: "wall",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57201106201,
            58.36541369467
          ],
          [
            24.57215451964,
            58.36550391671
          ]
        ]
      },
      lengthM: 13.096,
      facetIds: [
        "F4"
      ]
    },
    {
      id: "E18",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57215451964,
            58.36550391671
          ],
          [
            24.57213111319,
            58.36551461655
          ]
        ]
      },
      lengthM: 1.816,
      facetIds: [
        "F4"
      ],
      overhangM: 0.15
    },
    {
      id: "E19",
      type: "eave",
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57213111319,
            58.36551461655
          ],
          [
            24.5719880002,
            58.36542457252
          ]
        ]
      },
      lengthM: 13.068,
      facetIds: [
        "F4"
      ],
      overhangM: 0.15
    }
  ],
  obstacles: [],
  totals: {
    facetCount: 4,
    areaPlanM2: 223.444,
    areaSlopedM2: 238.277,
    edgeLengthsM: {
      ridge: 14.574,
      hip: 0,
      valley: 0,
      eave: 61.565,
      rake: 26.822,
      wall: 22.111
    }
  },
  drainage: {
    gutterLengthM: 61.565,
    gutterRuns: [
      {
        id: "G1",
        edgeIds: [
          "E6"
        ],
        lengthM: 13.095,
        closedLoop: false,
        downpipes: 2
      },
      {
        id: "G2",
        edgeIds: [
          "E8",
          "E11",
          "E12",
          "E13",
          "E14",
          "E15"
        ],
        lengthM: 31.772,
        closedLoop: false,
        downpipes: 4
      },
      {
        id: "G3",
        edgeIds: [
          "E18",
          "E19",
          "E16"
        ],
        lengthM: 16.698,
        closedLoop: false,
        downpipes: 2
      }
    ],
    insideCorners: 1,
    outsideCorners: 5,
    endCaps: 6,
    outlets: 8,
    downpipes: 8,
    downpipeLengthM: 33.24,
    rules: {
      maxGutterPerDownpipeM: 10,
      defaultEaveHeightM: 3
    }
  },
  warnings: [
    {
      code: "FLAT_ROOF",
      message: "Tahk on lame (kalle alla 5\xB0). \xC4ravool v\xF5ib olla sisemine.",
      facetId: "F3"
    },
    {
      code: "FLAT_ROOF",
      message: "Tahk on lame (kalle alla 5\xB0). \xC4ravool v\xF5ib olla sisemine.",
      facetId: "F4"
    },
    {
      code: "OBSTACLES_UNKNOWN",
      message: "Andmeallikas ei anna takistusi (korstnad, katuseaknad). Need v\xF5ivad puududa."
    }
  ]
};

// fixtures/products.json
var products_default = [
  {
    id: "roofit-nuclick-180",
    name: "Roofit Solar NuClick 180 W (ajutine)",
    widthM: 0.471,
    lengthM: 2.051,
    powerWp: 180
  },
  {
    id: "roofit-nuclick-210",
    name: "Roofit Solar NuClick 210 W (ajutine)",
    widthM: 0.471,
    lengthM: 2.351,
    powerWp: 210
  }
];

// fixtures/refinements/pilliroo-11.json
var pilliroo_11_default3 = [
  {
    id: "2c52977a-f218-4c54-ad5f-d2211a31ad83",
    measurementId: "a7b8eb81-f791-493b-a3cc-1b85371e899a",
    status: "completed",
    createdAt: "2026-11-20T10:00:06.000Z",
    finishedAt: "2026-11-20T10:00:58.000Z",
    model: "claude-opus-5-5",
    imagery: "Maa- ja Ruumiamet, ortofoto (EESTIFOTO) ja k\xF5rgusmudel (nDSM)",
    summary: "Mudel vastab fotole \xFCldjoontes h\xE4sti, n\xE4htavaid korstnaid ega muid takistusi tahkudel ei leitud. Lame osa F3 ja F2 idanurk on idas kasvava k\xF5rge puu varjus. F4 loodek\xFCljel olev tume ala sinise ristk\xFClikuga on k\xF5rgusmudeli j\xE4rgi madal (maapind v\xF5i madal juurdeehitus) \u2013 kontrollida kohapeal.",
    confidence: 0.55,
    obstacles: [],
    facetFindings: [
      {
        facetId: "F3",
        kind: "shaded",
        confidence: 0.6,
        evidence: "Lame osa F3 on fotol tume ja t\xE4piline, idas k\xF5rge puu (k\xF5rgusmudelil 15\u201320 m) ja selle oksad varjutavad suure osa tahust."
      },
      {
        facetId: "F2",
        kind: "shaded",
        confidence: 0.35,
        evidence: "F2 idanurgas on puuokste varjujooned; puu v\xF5ra ulatub k\xF5rgusmudelil tahu idaservani. \xDClej\xE4\xE4nud F2 on p\xE4ikese k\xE4es."
      },
      {
        facetId: "F4",
        kind: "other",
        confidence: 0.3,
        evidence: "F4 loodeserva taga on fotol hele pikk riba ja tume ala sinise ristk\xFClikuga, kuid k\xF5rgusmudelil on see enamasti alla 2 m (maapind/vari), seega katuseosana ei raporteeri. Kontrollida kohapeal, kas tegu on madala juurdeehitusega."
      }
    ],
    layoutImpact: {
      panelCountBefore: 74,
      panelCountAfter: 74,
      kwpBefore: 13.32,
      kwpAfter: 13.32
    },
    costUsd: 0.16,
    error: null
  }
];

// fixtures/request-tokens.json
var request_tokens_default = {
  "435acb8b-8214-424d-a053-dd3ddaf5fb43": "fixture-token-measured-pilliroo-11",
  "a30fb243-634f-4075-a89c-a51d45769ce1": "fixture-token-measured-gable-10x8-30",
  "45f0f17f-c3b3-4859-9169-b6b16267de77": "fixture-token-measured-hip-12x8-25",
  "a1045ff0-f04c-419a-92ce-604b49756ce6": "fixture-token-measured-l-shape-valley",
  "91635295-7e20-4dc7-b37d-4a45ffd7c0a2": "fixture-token-measured-flat-15x10",
  "6fb56ccf-1ddf-4139-a379-a9d9569ad451": "fixture-token-measured-gable-chimney",
  "3f30e55c-9687-414a-8618-4349822445d7": "fixture-token-queued0000",
  "9ca74650-66ab-4672-9dbd-40af8bb6a430": "fixture-token-measuring0",
  "ba73ac2a-7fc6-4788-a3d9-4b1fb6addbc6": "fixture-token-needs-manual-review",
  "6435065c-7fe3-4b2a-8bbb-f94d8d8a834b": "fixture-token-failed0000"
};

// fixtures/requests/failed.json
var failed_default = {
  id: "6435065c-7fe3-4b2a-8bbb-f94d8d8a834b",
  address: {
    id: "fixture-addr-x3",
    label: "Kase tn 1, P\xE4rnu linn, P\xE4rnu maakond",
    lat: 58.353,
    lng: 26.728
  },
  buildingId: null,
  contact: {
    name: "Toomas Vaher",
    email: "toomas.vaher@example.ee",
    phone: null
  },
  notes: null,
  consent: {
    acceptedAt: "2026-11-13T09:19:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "failed",
  measurementError: {
    code: "PROVIDER_ERROR",
    message: "Andmeallikas ei vastanud p\xE4rast 3 katset."
  },
  salesStatus: "new",
  internalNotes: null,
  createdAt: "2026-11-13T09:19:00.000Z",
  updatedAt: "2026-11-13T09:19:00.000Z",
  measurement: null,
  layout: null
};

// fixtures/requests/measured-flat-15x10.json
var measured_flat_15x10_default = {
  id: "91635295-7e20-4dc7-b37d-4a45ffd7c0a2",
  address: {
    id: "fixture-addr-4",
    label: "Lepa tn 20, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.721
  },
  buildingId: "fixture-bld-flat-15x10",
  contact: {
    name: "Kati Saar",
    email: "kati.saar@example.ee",
    phone: "+372 5555 0105"
  },
  notes: null,
  consent: {
    acceptedAt: "2026-11-16T09:14:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "measured",
  measurementError: null,
  salesStatus: "closed",
  internalNotes: null,
  createdAt: "2026-11-16T09:14:00.000Z",
  updatedAt: "2026-11-16T09:14:00.000Z",
  measurement: {
    id: "7871fab7-8e1b-49a9-becb-1c516cc3f6e9",
    measuredAt: "2026-11-20T10:00:00.000Z",
    source: {
      provider: "fixture",
      quality: "high",
      capturedAt: null
    },
    building: {
      footprint: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72043004157,
              58.35047975824
            ],
            [
              26.72068601816,
              58.35047429745
            ],
            [
              26.72069294366,
              58.35056400795
            ],
            [
              26.72043696642,
              58.35056946875
            ],
            [
              26.72043004157,
              58.35047975824
            ]
          ]
        ]
      },
      eaveHeightM: 3,
      ridgeHeightM: 3.349,
      eaveHeightEstimated: false,
      overhangSource: "default"
    },
    facets: [
      {
        id: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72043004157,
                58.35047975824
              ],
              [
                26.72068601816,
                58.35047429745
              ],
              [
                26.72069294366,
                58.35056400795
              ],
              [
                26.72043696642,
                58.35056946875
              ],
              [
                26.72043004157,
                58.35047975824
              ]
            ]
          ]
        },
        pitchDeg: 2,
        azimuthDeg: 180,
        orientation: "FLAT",
        areaPlanM2: 150,
        areaSlopedM2: 150.091,
        vertexHeightsM: [
          3,
          3,
          3.34920769492,
          3.34920769492,
          3
        ]
      }
    ],
    edges: [
      {
        id: "E1",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72043004157,
              58.35047975824
            ],
            [
              26.72068601816,
              58.35047429745
            ]
          ]
        },
        lengthM: 15,
        facetIds: [
          "F1"
        ],
        overhangM: 0.15
      },
      {
        id: "E2",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72068601816,
              58.35047429745
            ],
            [
              26.72069294366,
              58.35056400795
            ]
          ]
        },
        lengthM: 10.006,
        facetIds: [
          "F1"
        ],
        overhangM: 0.15
      },
      {
        id: "E3",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72069294366,
              58.35056400795
            ],
            [
              26.72043696642,
              58.35056946875
            ]
          ]
        },
        lengthM: 15,
        facetIds: [
          "F1"
        ],
        overhangM: 0.15
      },
      {
        id: "E4",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72043696642,
              58.35056946875
            ],
            [
              26.72043004157,
              58.35047975824
            ]
          ]
        },
        lengthM: 10.006,
        facetIds: [
          "F1"
        ],
        overhangM: 0.15
      }
    ],
    obstacles: [],
    totals: {
      facetCount: 1,
      areaPlanM2: 150,
      areaSlopedM2: 150.091,
      edgeLengthsM: {
        ridge: 0,
        hip: 0,
        valley: 0,
        eave: 50.012,
        rake: 0,
        wall: 0
      }
    },
    drainage: {
      gutterLengthM: 50.012,
      gutterRuns: [
        {
          id: "G1",
          edgeIds: [
            "E1",
            "E2",
            "E3",
            "E4"
          ],
          lengthM: 50.012,
          closedLoop: true,
          downpipes: 6
        }
      ],
      insideCorners: 0,
      outsideCorners: 4,
      endCaps: 0,
      outlets: 6,
      downpipes: 6,
      downpipeLengthM: 18,
      rules: {
        maxGutterPerDownpipeM: 10,
        defaultEaveHeightM: 3
      }
    },
    warnings: [
      {
        code: "FLAT_ROOF",
        message: "Tahk on lame (kalle alla 5\xB0). \xC4ravool v\xF5ib olla sisemine.",
        facetId: "F1"
      }
    ]
  },
  layout: {
    id: "a9d1843b-9c44-4eb9-9283-309d731b4668",
    createdAt: "2026-11-20T10:00:05.000Z",
    productId: "roofit-nuclick-180",
    params: {
      productId: "roofit-nuclick-180",
      setbacks: {
        eaveM: 0.3,
        ridgeM: 0.3,
        rakeM: 0.3,
        hipValleyM: 0.3,
        obstacleM: 0.3
      },
      mounting: "along_slope",
      includeFacetIds: null,
      minFacetAreaM2: 4
    },
    panels: [
      {
        id: "P1",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72043836312,
                58.35048326446
              ],
              [
                26.72044640079,
                58.350483093
              ],
              [
                26.72044782021,
                58.35050148142
              ],
              [
                26.72043978254,
                58.35050165288
              ],
              [
                26.72043836312,
                58.35048326446
              ]
            ]
          ]
        }
      },
      {
        id: "P2",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72043978254,
                58.35050165288
              ],
              [
                26.72044782021,
                58.35050148142
              ],
              [
                26.72044923964,
                58.35051986983
              ],
              [
                26.72044120197,
                58.35052004129
              ],
              [
                26.72043978254,
                58.35050165288
              ]
            ]
          ]
        }
      },
      {
        id: "P3",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72044120197,
                58.35052004129
              ],
              [
                26.72044923964,
                58.35051986983
              ],
              [
                26.72045065908,
                58.35053825825
              ],
              [
                26.7204426214,
                58.35053842971
              ],
              [
                26.72044120197,
                58.35052004129
              ]
            ]
          ]
        }
      },
      {
        id: "P4",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7204426214,
                58.35053842971
              ],
              [
                26.72045065908,
                58.35053825825
              ],
              [
                26.72045207851,
                58.35055664667
              ],
              [
                26.72044404082,
                58.35055681813
              ],
              [
                26.7204426214,
                58.35053842971
              ]
            ]
          ]
        }
      },
      {
        id: "P5",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72044640079,
                58.350483093
              ],
              [
                26.72045443845,
                58.35048292154
              ],
              [
                26.72045585789,
                58.35050130995
              ],
              [
                26.72044782021,
                58.35050148142
              ],
              [
                26.72044640079,
                58.350483093
              ]
            ]
          ]
        }
      },
      {
        id: "P6",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72044782021,
                58.35050148142
              ],
              [
                26.72045585789,
                58.35050130995
              ],
              [
                26.72045727732,
                58.35051969837
              ],
              [
                26.72044923964,
                58.35051986983
              ],
              [
                26.72044782021,
                58.35050148142
              ]
            ]
          ]
        }
      },
      {
        id: "P7",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72044923964,
                58.35051986983
              ],
              [
                26.72045727732,
                58.35051969837
              ],
              [
                26.72045869675,
                58.35053808679
              ],
              [
                26.72045065908,
                58.35053825825
              ],
              [
                26.72044923964,
                58.35051986983
              ]
            ]
          ]
        }
      },
      {
        id: "P8",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72045065908,
                58.35053825825
              ],
              [
                26.72045869675,
                58.35053808679
              ],
              [
                26.72046011619,
                58.3505564752
              ],
              [
                26.72045207851,
                58.35055664667
              ],
              [
                26.72045065908,
                58.35053825825
              ]
            ]
          ]
        }
      },
      {
        id: "P9",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72045443845,
                58.35048292154
              ],
              [
                26.72046247612,
                58.35048275007
              ],
              [
                26.72046389556,
                58.35050113849
              ],
              [
                26.72045585789,
                58.35050130995
              ],
              [
                26.72045443845,
                58.35048292154
              ]
            ]
          ]
        }
      },
      {
        id: "P10",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72045585789,
                58.35050130995
              ],
              [
                26.72046389556,
                58.35050113849
              ],
              [
                26.72046531499,
                58.35051952691
              ],
              [
                26.72045727732,
                58.35051969837
              ],
              [
                26.72045585789,
                58.35050130995
              ]
            ]
          ]
        }
      },
      {
        id: "P11",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72045727732,
                58.35051969837
              ],
              [
                26.72046531499,
                58.35051952691
              ],
              [
                26.72046673443,
                58.35053791532
              ],
              [
                26.72045869675,
                58.35053808679
              ],
              [
                26.72045727732,
                58.35051969837
              ]
            ]
          ]
        }
      },
      {
        id: "P12",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72045869675,
                58.35053808679
              ],
              [
                26.72046673443,
                58.35053791532
              ],
              [
                26.72046815387,
                58.35055630374
              ],
              [
                26.72046011619,
                58.3505564752
              ],
              [
                26.72045869675,
                58.35053808679
              ]
            ]
          ]
        }
      },
      {
        id: "P13",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72046247612,
                58.35048275007
              ],
              [
                26.72047051379,
                58.35048257861
              ],
              [
                26.72047193323,
                58.35050096703
              ],
              [
                26.72046389556,
                58.35050113849
              ],
              [
                26.72046247612,
                58.35048275007
              ]
            ]
          ]
        }
      },
      {
        id: "P14",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72046389556,
                58.35050113849
              ],
              [
                26.72047193323,
                58.35050096703
              ],
              [
                26.72047335267,
                58.35051935544
              ],
              [
                26.72046531499,
                58.35051952691
              ],
              [
                26.72046389556,
                58.35050113849
              ]
            ]
          ]
        }
      },
      {
        id: "P15",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72046531499,
                58.35051952691
              ],
              [
                26.72047335267,
                58.35051935544
              ],
              [
                26.72047477211,
                58.35053774386
              ],
              [
                26.72046673443,
                58.35053791532
              ],
              [
                26.72046531499,
                58.35051952691
              ]
            ]
          ]
        }
      },
      {
        id: "P16",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72046673443,
                58.35053791532
              ],
              [
                26.72047477211,
                58.35053774386
              ],
              [
                26.72047619156,
                58.35055613228
              ],
              [
                26.72046815387,
                58.35055630374
              ],
              [
                26.72046673443,
                58.35053791532
              ]
            ]
          ]
        }
      },
      {
        id: "P17",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72047051379,
                58.35048257861
              ],
              [
                26.72047855145,
                58.35048240715
              ],
              [
                26.7204799709,
                58.35050079556
              ],
              [
                26.72047193323,
                58.35050096703
              ],
              [
                26.72047051379,
                58.35048257861
              ]
            ]
          ]
        }
      },
      {
        id: "P18",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72047193323,
                58.35050096703
              ],
              [
                26.7204799709,
                58.35050079556
              ],
              [
                26.72048139034,
                58.35051918398
              ],
              [
                26.72047335267,
                58.35051935544
              ],
              [
                26.72047193323,
                58.35050096703
              ]
            ]
          ]
        }
      },
      {
        id: "P19",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72047335267,
                58.35051935544
              ],
              [
                26.72048139034,
                58.35051918398
              ],
              [
                26.72048280979,
                58.3505375724
              ],
              [
                26.72047477211,
                58.35053774386
              ],
              [
                26.72047335267,
                58.35051935544
              ]
            ]
          ]
        }
      },
      {
        id: "P20",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72047477211,
                58.35053774386
              ],
              [
                26.72048280979,
                58.3505375724
              ],
              [
                26.72048422924,
                58.35055596081
              ],
              [
                26.72047619156,
                58.35055613228
              ],
              [
                26.72047477211,
                58.35053774386
              ]
            ]
          ]
        }
      },
      {
        id: "P21",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72047855145,
                58.35048240715
              ],
              [
                26.72048658912,
                58.35048223568
              ],
              [
                26.72048800857,
                58.3505006241
              ],
              [
                26.7204799709,
                58.35050079556
              ],
              [
                26.72047855145,
                58.35048240715
              ]
            ]
          ]
        }
      },
      {
        id: "P22",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7204799709,
                58.35050079556
              ],
              [
                26.72048800857,
                58.3505006241
              ],
              [
                26.72048942802,
                58.35051901252
              ],
              [
                26.72048139034,
                58.35051918398
              ],
              [
                26.7204799709,
                58.35050079556
              ]
            ]
          ]
        }
      },
      {
        id: "P23",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72048139034,
                58.35051918398
              ],
              [
                26.72048942802,
                58.35051901252
              ],
              [
                26.72049084747,
                58.35053740093
              ],
              [
                26.72048280979,
                58.3505375724
              ],
              [
                26.72048139034,
                58.35051918398
              ]
            ]
          ]
        }
      },
      {
        id: "P24",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72048280979,
                58.3505375724
              ],
              [
                26.72049084747,
                58.35053740093
              ],
              [
                26.72049226692,
                58.35055578935
              ],
              [
                26.72048422924,
                58.35055596081
              ],
              [
                26.72048280979,
                58.3505375724
              ]
            ]
          ]
        }
      },
      {
        id: "P25",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72048658912,
                58.35048223568
              ],
              [
                26.72049462679,
                58.35048206422
              ],
              [
                26.72049604624,
                58.35050045263
              ],
              [
                26.72048800857,
                58.3505006241
              ],
              [
                26.72048658912,
                58.35048223568
              ]
            ]
          ]
        }
      },
      {
        id: "P26",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72048800857,
                58.3505006241
              ],
              [
                26.72049604624,
                58.35050045263
              ],
              [
                26.72049746569,
                58.35051884105
              ],
              [
                26.72048942802,
                58.35051901252
              ],
              [
                26.72048800857,
                58.3505006241
              ]
            ]
          ]
        }
      },
      {
        id: "P27",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72048942802,
                58.35051901252
              ],
              [
                26.72049746569,
                58.35051884105
              ],
              [
                26.72049888515,
                58.35053722947
              ],
              [
                26.72049084747,
                58.35053740093
              ],
              [
                26.72048942802,
                58.35051901252
              ]
            ]
          ]
        }
      },
      {
        id: "P28",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72049084747,
                58.35053740093
              ],
              [
                26.72049888515,
                58.35053722947
              ],
              [
                26.72050030461,
                58.35055561789
              ],
              [
                26.72049226692,
                58.35055578935
              ],
              [
                26.72049084747,
                58.35053740093
              ]
            ]
          ]
        }
      },
      {
        id: "P29",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72049462679,
                58.35048206422
              ],
              [
                26.72050266445,
                58.35048189275
              ],
              [
                26.72050408391,
                58.35050028117
              ],
              [
                26.72049604624,
                58.35050045263
              ],
              [
                26.72049462679,
                58.35048206422
              ]
            ]
          ]
        }
      },
      {
        id: "P30",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72049604624,
                58.35050045263
              ],
              [
                26.72050408391,
                58.35050028117
              ],
              [
                26.72050550337,
                58.35051866959
              ],
              [
                26.72049746569,
                58.35051884105
              ],
              [
                26.72049604624,
                58.35050045263
              ]
            ]
          ]
        }
      },
      {
        id: "P31",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72049746569,
                58.35051884105
              ],
              [
                26.72050550337,
                58.35051866959
              ],
              [
                26.72050692283,
                58.350537058
              ],
              [
                26.72049888515,
                58.35053722947
              ],
              [
                26.72049746569,
                58.35051884105
              ]
            ]
          ]
        }
      },
      {
        id: "P32",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72049888515,
                58.35053722947
              ],
              [
                26.72050692283,
                58.350537058
              ],
              [
                26.72050834229,
                58.35055544642
              ],
              [
                26.72050030461,
                58.35055561789
              ],
              [
                26.72049888515,
                58.35053722947
              ]
            ]
          ]
        }
      },
      {
        id: "P33",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72050266445,
                58.35048189275
              ],
              [
                26.72051070212,
                58.35048172129
              ],
              [
                26.72051212158,
                58.3505001097
              ],
              [
                26.72050408391,
                58.35050028117
              ],
              [
                26.72050266445,
                58.35048189275
              ]
            ]
          ]
        }
      },
      {
        id: "P34",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72050408391,
                58.35050028117
              ],
              [
                26.72051212158,
                58.3505001097
              ],
              [
                26.72051354104,
                58.35051849812
              ],
              [
                26.72050550337,
                58.35051866959
              ],
              [
                26.72050408391,
                58.35050028117
              ]
            ]
          ]
        }
      },
      {
        id: "P35",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72050550337,
                58.35051866959
              ],
              [
                26.72051354104,
                58.35051849812
              ],
              [
                26.72051496051,
                58.35053688654
              ],
              [
                26.72050692283,
                58.350537058
              ],
              [
                26.72050550337,
                58.35051866959
              ]
            ]
          ]
        }
      },
      {
        id: "P36",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72050692283,
                58.350537058
              ],
              [
                26.72051496051,
                58.35053688654
              ],
              [
                26.72051637997,
                58.35055527495
              ],
              [
                26.72050834229,
                58.35055544642
              ],
              [
                26.72050692283,
                58.350537058
              ]
            ]
          ]
        }
      },
      {
        id: "P37",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72051070212,
                58.35048172129
              ],
              [
                26.72051873979,
                58.35048154982
              ],
              [
                26.72052015925,
                58.35049993824
              ],
              [
                26.72051212158,
                58.3505001097
              ],
              [
                26.72051070212,
                58.35048172129
              ]
            ]
          ]
        }
      },
      {
        id: "P38",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72051212158,
                58.3505001097
              ],
              [
                26.72052015925,
                58.35049993824
              ],
              [
                26.72052157872,
                58.35051832665
              ],
              [
                26.72051354104,
                58.35051849812
              ],
              [
                26.72051212158,
                58.3505001097
              ]
            ]
          ]
        }
      },
      {
        id: "P39",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72051354104,
                58.35051849812
              ],
              [
                26.72052157872,
                58.35051832665
              ],
              [
                26.72052299819,
                58.35053671507
              ],
              [
                26.72051496051,
                58.35053688654
              ],
              [
                26.72051354104,
                58.35051849812
              ]
            ]
          ]
        }
      },
      {
        id: "P40",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72051496051,
                58.35053688654
              ],
              [
                26.72052299819,
                58.35053671507
              ],
              [
                26.72052441766,
                58.35055510349
              ],
              [
                26.72051637997,
                58.35055527495
              ],
              [
                26.72051496051,
                58.35053688654
              ]
            ]
          ]
        }
      },
      {
        id: "P41",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72051873979,
                58.35048154982
              ],
              [
                26.72052677745,
                58.35048137835
              ],
              [
                26.72052819692,
                58.35049976677
              ],
              [
                26.72052015925,
                58.35049993824
              ],
              [
                26.72051873979,
                58.35048154982
              ]
            ]
          ]
        }
      },
      {
        id: "P42",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72052015925,
                58.35049993824
              ],
              [
                26.72052819692,
                58.35049976677
              ],
              [
                26.72052961639,
                58.35051815519
              ],
              [
                26.72052157872,
                58.35051832665
              ],
              [
                26.72052015925,
                58.35049993824
              ]
            ]
          ]
        }
      },
      {
        id: "P43",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72052157872,
                58.35051832665
              ],
              [
                26.72052961639,
                58.35051815519
              ],
              [
                26.72053103587,
                58.3505365436
              ],
              [
                26.72052299819,
                58.35053671507
              ],
              [
                26.72052157872,
                58.35051832665
              ]
            ]
          ]
        }
      },
      {
        id: "P44",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72052299819,
                58.35053671507
              ],
              [
                26.72053103587,
                58.3505365436
              ],
              [
                26.72053245534,
                58.35055493202
              ],
              [
                26.72052441766,
                58.35055510349
              ],
              [
                26.72052299819,
                58.35053671507
              ]
            ]
          ]
        }
      },
      {
        id: "P45",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72052677745,
                58.35048137835
              ],
              [
                26.72053481512,
                58.35048120689
              ],
              [
                26.72053623459,
                58.3504995953
              ],
              [
                26.72052819692,
                58.35049976677
              ],
              [
                26.72052677745,
                58.35048137835
              ]
            ]
          ]
        }
      },
      {
        id: "P46",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72052819692,
                58.35049976677
              ],
              [
                26.72053623459,
                58.3504995953
              ],
              [
                26.72053765407,
                58.35051798372
              ],
              [
                26.72052961639,
                58.35051815519
              ],
              [
                26.72052819692,
                58.35049976677
              ]
            ]
          ]
        }
      },
      {
        id: "P47",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72052961639,
                58.35051815519
              ],
              [
                26.72053765407,
                58.35051798372
              ],
              [
                26.72053907354,
                58.35053637214
              ],
              [
                26.72053103587,
                58.3505365436
              ],
              [
                26.72052961639,
                58.35051815519
              ]
            ]
          ]
        }
      },
      {
        id: "P48",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72053103587,
                58.3505365436
              ],
              [
                26.72053907354,
                58.35053637214
              ],
              [
                26.72054049302,
                58.35055476055
              ],
              [
                26.72053245534,
                58.35055493202
              ],
              [
                26.72053103587,
                58.3505365436
              ]
            ]
          ]
        }
      },
      {
        id: "P49",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72053481512,
                58.35048120689
              ],
              [
                26.72054285278,
                58.35048103542
              ],
              [
                26.72054427226,
                58.35049942384
              ],
              [
                26.72053623459,
                58.3504995953
              ],
              [
                26.72053481512,
                58.35048120689
              ]
            ]
          ]
        }
      },
      {
        id: "P50",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72053623459,
                58.3504995953
              ],
              [
                26.72054427226,
                58.35049942384
              ],
              [
                26.72054569174,
                58.35051781225
              ],
              [
                26.72053765407,
                58.35051798372
              ],
              [
                26.72053623459,
                58.3504995953
              ]
            ]
          ]
        }
      },
      {
        id: "P51",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72053765407,
                58.35051798372
              ],
              [
                26.72054569174,
                58.35051781225
              ],
              [
                26.72054711122,
                58.35053620067
              ],
              [
                26.72053907354,
                58.35053637214
              ],
              [
                26.72053765407,
                58.35051798372
              ]
            ]
          ]
        }
      },
      {
        id: "P52",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72053907354,
                58.35053637214
              ],
              [
                26.72054711122,
                58.35053620067
              ],
              [
                26.72054853071,
                58.35055458909
              ],
              [
                26.72054049302,
                58.35055476055
              ],
              [
                26.72053907354,
                58.35053637214
              ]
            ]
          ]
        }
      },
      {
        id: "P53",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72054285278,
                58.35048103542
              ],
              [
                26.72055089045,
                58.35048086395
              ],
              [
                26.72055230993,
                58.35049925237
              ],
              [
                26.72054427226,
                58.35049942384
              ],
              [
                26.72054285278,
                58.35048103542
              ]
            ]
          ]
        }
      },
      {
        id: "P54",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72054427226,
                58.35049942384
              ],
              [
                26.72055230993,
                58.35049925237
              ],
              [
                26.72055372942,
                58.35051764078
              ],
              [
                26.72054569174,
                58.35051781225
              ],
              [
                26.72054427226,
                58.35049942384
              ]
            ]
          ]
        }
      },
      {
        id: "P55",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72054569174,
                58.35051781225
              ],
              [
                26.72055372942,
                58.35051764078
              ],
              [
                26.7205551489,
                58.3505360292
              ],
              [
                26.72054711122,
                58.35053620067
              ],
              [
                26.72054569174,
                58.35051781225
              ]
            ]
          ]
        }
      },
      {
        id: "P56",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72054711122,
                58.35053620067
              ],
              [
                26.7205551489,
                58.3505360292
              ],
              [
                26.72055656839,
                58.35055441762
              ],
              [
                26.72054853071,
                58.35055458909
              ],
              [
                26.72054711122,
                58.35053620067
              ]
            ]
          ]
        }
      },
      {
        id: "P57",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72055089045,
                58.35048086395
              ],
              [
                26.72055892812,
                58.35048069248
              ],
              [
                26.7205603476,
                58.3504990809
              ],
              [
                26.72055230993,
                58.35049925237
              ],
              [
                26.72055089045,
                58.35048086395
              ]
            ]
          ]
        }
      },
      {
        id: "P58",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72055230993,
                58.35049925237
              ],
              [
                26.7205603476,
                58.3504990809
              ],
              [
                26.72056176709,
                58.35051746932
              ],
              [
                26.72055372942,
                58.35051764078
              ],
              [
                26.72055230993,
                58.35049925237
              ]
            ]
          ]
        }
      },
      {
        id: "P59",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72055372942,
                58.35051764078
              ],
              [
                26.72056176709,
                58.35051746932
              ],
              [
                26.72056318658,
                58.35053585773
              ],
              [
                26.7205551489,
                58.3505360292
              ],
              [
                26.72055372942,
                58.35051764078
              ]
            ]
          ]
        }
      },
      {
        id: "P60",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7205551489,
                58.3505360292
              ],
              [
                26.72056318658,
                58.35053585773
              ],
              [
                26.72056460607,
                58.35055424615
              ],
              [
                26.72055656839,
                58.35055441762
              ],
              [
                26.7205551489,
                58.3505360292
              ]
            ]
          ]
        }
      },
      {
        id: "P61",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72055892812,
                58.35048069248
              ],
              [
                26.72056696578,
                58.35048052101
              ],
              [
                26.72056838527,
                58.35049890943
              ],
              [
                26.7205603476,
                58.3504990809
              ],
              [
                26.72055892812,
                58.35048069248
              ]
            ]
          ]
        }
      },
      {
        id: "P62",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7205603476,
                58.3504990809
              ],
              [
                26.72056838527,
                58.35049890943
              ],
              [
                26.72056980476,
                58.35051729785
              ],
              [
                26.72056176709,
                58.35051746932
              ],
              [
                26.7205603476,
                58.3504990809
              ]
            ]
          ]
        }
      },
      {
        id: "P63",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72056176709,
                58.35051746932
              ],
              [
                26.72056980476,
                58.35051729785
              ],
              [
                26.72057122426,
                58.35053568626
              ],
              [
                26.72056318658,
                58.35053585773
              ],
              [
                26.72056176709,
                58.35051746932
              ]
            ]
          ]
        }
      },
      {
        id: "P64",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72056318658,
                58.35053585773
              ],
              [
                26.72057122426,
                58.35053568626
              ],
              [
                26.72057264375,
                58.35055407468
              ],
              [
                26.72056460607,
                58.35055424615
              ],
              [
                26.72056318658,
                58.35053585773
              ]
            ]
          ]
        }
      },
      {
        id: "P65",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72056696578,
                58.35048052101
              ],
              [
                26.72057500345,
                58.35048034954
              ],
              [
                26.72057642294,
                58.35049873796
              ],
              [
                26.72056838527,
                58.35049890943
              ],
              [
                26.72056696578,
                58.35048052101
              ]
            ]
          ]
        }
      },
      {
        id: "P66",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72056838527,
                58.35049890943
              ],
              [
                26.72057642294,
                58.35049873796
              ],
              [
                26.72057784244,
                58.35051712638
              ],
              [
                26.72056980476,
                58.35051729785
              ],
              [
                26.72056838527,
                58.35049890943
              ]
            ]
          ]
        }
      },
      {
        id: "P67",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72056980476,
                58.35051729785
              ],
              [
                26.72057784244,
                58.35051712638
              ],
              [
                26.72057926194,
                58.35053551479
              ],
              [
                26.72057122426,
                58.35053568626
              ],
              [
                26.72056980476,
                58.35051729785
              ]
            ]
          ]
        }
      },
      {
        id: "P68",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72057122426,
                58.35053568626
              ],
              [
                26.72057926194,
                58.35053551479
              ],
              [
                26.72058068144,
                58.35055390321
              ],
              [
                26.72057264375,
                58.35055407468
              ],
              [
                26.72057122426,
                58.35053568626
              ]
            ]
          ]
        }
      },
      {
        id: "P69",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72057500345,
                58.35048034954
              ],
              [
                26.72058304111,
                58.35048017807
              ],
              [
                26.72058446061,
                58.35049856649
              ],
              [
                26.72057642294,
                58.35049873796
              ],
              [
                26.72057500345,
                58.35048034954
              ]
            ]
          ]
        }
      },
      {
        id: "P70",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72057642294,
                58.35049873796
              ],
              [
                26.72058446061,
                58.35049856649
              ],
              [
                26.72058588011,
                58.35051695491
              ],
              [
                26.72057784244,
                58.35051712638
              ],
              [
                26.72057642294,
                58.35049873796
              ]
            ]
          ]
        }
      },
      {
        id: "P71",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72057784244,
                58.35051712638
              ],
              [
                26.72058588011,
                58.35051695491
              ],
              [
                26.72058729961,
                58.35053534332
              ],
              [
                26.72057926194,
                58.35053551479
              ],
              [
                26.72057784244,
                58.35051712638
              ]
            ]
          ]
        }
      },
      {
        id: "P72",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72057926194,
                58.35053551479
              ],
              [
                26.72058729961,
                58.35053534332
              ],
              [
                26.72058871912,
                58.35055373174
              ],
              [
                26.72058068144,
                58.35055390321
              ],
              [
                26.72057926194,
                58.35053551479
              ]
            ]
          ]
        }
      },
      {
        id: "P73",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72058304111,
                58.35048017807
              ],
              [
                26.72059107878,
                58.3504800066
              ],
              [
                26.72059249828,
                58.35049839502
              ],
              [
                26.72058446061,
                58.35049856649
              ],
              [
                26.72058304111,
                58.35048017807
              ]
            ]
          ]
        }
      },
      {
        id: "P74",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72058446061,
                58.35049856649
              ],
              [
                26.72059249828,
                58.35049839502
              ],
              [
                26.72059391779,
                58.35051678344
              ],
              [
                26.72058588011,
                58.35051695491
              ],
              [
                26.72058446061,
                58.35049856649
              ]
            ]
          ]
        }
      },
      {
        id: "P75",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72058588011,
                58.35051695491
              ],
              [
                26.72059391779,
                58.35051678344
              ],
              [
                26.72059533729,
                58.35053517185
              ],
              [
                26.72058729961,
                58.35053534332
              ],
              [
                26.72058588011,
                58.35051695491
              ]
            ]
          ]
        }
      },
      {
        id: "P76",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72058729961,
                58.35053534332
              ],
              [
                26.72059533729,
                58.35053517185
              ],
              [
                26.7205967568,
                58.35055356027
              ],
              [
                26.72058871912,
                58.35055373174
              ],
              [
                26.72058729961,
                58.35053534332
              ]
            ]
          ]
        }
      },
      {
        id: "P77",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72059107878,
                58.3504800066
              ],
              [
                26.72059911644,
                58.35047983513
              ],
              [
                26.72060053595,
                58.35049822355
              ],
              [
                26.72059249828,
                58.35049839502
              ],
              [
                26.72059107878,
                58.3504800066
              ]
            ]
          ]
        }
      },
      {
        id: "P78",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72059249828,
                58.35049839502
              ],
              [
                26.72060053595,
                58.35049822355
              ],
              [
                26.72060195546,
                58.35051661196
              ],
              [
                26.72059391779,
                58.35051678344
              ],
              [
                26.72059249828,
                58.35049839502
              ]
            ]
          ]
        }
      },
      {
        id: "P79",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72059391779,
                58.35051678344
              ],
              [
                26.72060195546,
                58.35051661196
              ],
              [
                26.72060337497,
                58.35053500038
              ],
              [
                26.72059533729,
                58.35053517185
              ],
              [
                26.72059391779,
                58.35051678344
              ]
            ]
          ]
        }
      },
      {
        id: "P80",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72059533729,
                58.35053517185
              ],
              [
                26.72060337497,
                58.35053500038
              ],
              [
                26.72060479448,
                58.3505533888
              ],
              [
                26.7205967568,
                58.35055356027
              ],
              [
                26.72059533729,
                58.35053517185
              ]
            ]
          ]
        }
      },
      {
        id: "P81",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72059911644,
                58.35047983513
              ],
              [
                26.72060715411,
                58.35047966366
              ],
              [
                26.72060857362,
                58.35049805208
              ],
              [
                26.72060053595,
                58.35049822355
              ],
              [
                26.72059911644,
                58.35047983513
              ]
            ]
          ]
        }
      },
      {
        id: "P82",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72060053595,
                58.35049822355
              ],
              [
                26.72060857362,
                58.35049805208
              ],
              [
                26.72060999313,
                58.35051644049
              ],
              [
                26.72060195546,
                58.35051661196
              ],
              [
                26.72060053595,
                58.35049822355
              ]
            ]
          ]
        }
      },
      {
        id: "P83",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72060195546,
                58.35051661196
              ],
              [
                26.72060999313,
                58.35051644049
              ],
              [
                26.72061141265,
                58.35053482891
              ],
              [
                26.72060337497,
                58.35053500038
              ],
              [
                26.72060195546,
                58.35051661196
              ]
            ]
          ]
        }
      },
      {
        id: "P84",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72060337497,
                58.35053500038
              ],
              [
                26.72061141265,
                58.35053482891
              ],
              [
                26.72061283216,
                58.35055321732
              ],
              [
                26.72060479448,
                58.3505533888
              ],
              [
                26.72060337497,
                58.35053500038
              ]
            ]
          ]
        }
      },
      {
        id: "P85",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72060715411,
                58.35047966366
              ],
              [
                26.72061519177,
                58.35047949219
              ],
              [
                26.72061661129,
                58.3504978806
              ],
              [
                26.72060857362,
                58.35049805208
              ],
              [
                26.72060715411,
                58.35047966366
              ]
            ]
          ]
        }
      },
      {
        id: "P86",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72060857362,
                58.35049805208
              ],
              [
                26.72061661129,
                58.3504978806
              ],
              [
                26.72061803081,
                58.35051626902
              ],
              [
                26.72060999313,
                58.35051644049
              ],
              [
                26.72060857362,
                58.35049805208
              ]
            ]
          ]
        }
      },
      {
        id: "P87",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72060999313,
                58.35051644049
              ],
              [
                26.72061803081,
                58.35051626902
              ],
              [
                26.72061945033,
                58.35053465744
              ],
              [
                26.72061141265,
                58.35053482891
              ],
              [
                26.72060999313,
                58.35051644049
              ]
            ]
          ]
        }
      },
      {
        id: "P88",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72061141265,
                58.35053482891
              ],
              [
                26.72061945033,
                58.35053465744
              ],
              [
                26.72062086985,
                58.35055304585
              ],
              [
                26.72061283216,
                58.35055321732
              ],
              [
                26.72061141265,
                58.35053482891
              ]
            ]
          ]
        }
      },
      {
        id: "P89",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72061519177,
                58.35047949219
              ],
              [
                26.72062322944,
                58.35047932072
              ],
              [
                26.72062464896,
                58.35049770913
              ],
              [
                26.72061661129,
                58.3504978806
              ],
              [
                26.72061519177,
                58.35047949219
              ]
            ]
          ]
        }
      },
      {
        id: "P90",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72061661129,
                58.3504978806
              ],
              [
                26.72062464896,
                58.35049770913
              ],
              [
                26.72062606848,
                58.35051609755
              ],
              [
                26.72061803081,
                58.35051626902
              ],
              [
                26.72061661129,
                58.3504978806
              ]
            ]
          ]
        }
      },
      {
        id: "P91",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72061803081,
                58.35051626902
              ],
              [
                26.72062606848,
                58.35051609755
              ],
              [
                26.720627488,
                58.35053448596
              ],
              [
                26.72061945033,
                58.35053465744
              ],
              [
                26.72061803081,
                58.35051626902
              ]
            ]
          ]
        }
      },
      {
        id: "P92",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72061945033,
                58.35053465744
              ],
              [
                26.720627488,
                58.35053448596
              ],
              [
                26.72062890753,
                58.35055287438
              ],
              [
                26.72062086985,
                58.35055304585
              ],
              [
                26.72061945033,
                58.35053465744
              ]
            ]
          ]
        }
      },
      {
        id: "P93",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72062322944,
                58.35047932072
              ],
              [
                26.7206312671,
                58.35047914924
              ],
              [
                26.72063268663,
                58.35049753766
              ],
              [
                26.72062464896,
                58.35049770913
              ],
              [
                26.72062322944,
                58.35047932072
              ]
            ]
          ]
        }
      },
      {
        id: "P94",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72062464896,
                58.35049770913
              ],
              [
                26.72063268663,
                58.35049753766
              ],
              [
                26.72063410615,
                58.35051592607
              ],
              [
                26.72062606848,
                58.35051609755
              ],
              [
                26.72062464896,
                58.35049770913
              ]
            ]
          ]
        }
      },
      {
        id: "P95",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72062606848,
                58.35051609755
              ],
              [
                26.72063410615,
                58.35051592607
              ],
              [
                26.72063552568,
                58.35053431449
              ],
              [
                26.720627488,
                58.35053448596
              ],
              [
                26.72062606848,
                58.35051609755
              ]
            ]
          ]
        }
      },
      {
        id: "P96",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.720627488,
                58.35053448596
              ],
              [
                26.72063552568,
                58.35053431449
              ],
              [
                26.72063694521,
                58.3505527029
              ],
              [
                26.72062890753,
                58.35055287438
              ],
              [
                26.720627488,
                58.35053448596
              ]
            ]
          ]
        }
      },
      {
        id: "P97",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7206312671,
                58.35047914924
              ],
              [
                26.72063930477,
                58.35047897777
              ],
              [
                26.7206407243,
                58.35049736618
              ],
              [
                26.72063268663,
                58.35049753766
              ],
              [
                26.7206312671,
                58.35047914924
              ]
            ]
          ]
        }
      },
      {
        id: "P98",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72063268663,
                58.35049753766
              ],
              [
                26.7206407243,
                58.35049736618
              ],
              [
                26.72064214383,
                58.3505157546
              ],
              [
                26.72063410615,
                58.35051592607
              ],
              [
                26.72063268663,
                58.35049753766
              ]
            ]
          ]
        }
      },
      {
        id: "P99",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72063410615,
                58.35051592607
              ],
              [
                26.72064214383,
                58.3505157546
              ],
              [
                26.72064356336,
                58.35053414302
              ],
              [
                26.72063552568,
                58.35053431449
              ],
              [
                26.72063410615,
                58.35051592607
              ]
            ]
          ]
        }
      },
      {
        id: "P100",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72063552568,
                58.35053431449
              ],
              [
                26.72064356336,
                58.35053414302
              ],
              [
                26.72064498289,
                58.35055253143
              ],
              [
                26.72063694521,
                58.3505527029
              ],
              [
                26.72063552568,
                58.35053431449
              ]
            ]
          ]
        }
      },
      {
        id: "P101",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72063930477,
                58.35047897777
              ],
              [
                26.72064734243,
                58.3504788063
              ],
              [
                26.72064876197,
                58.35049719471
              ],
              [
                26.7206407243,
                58.35049736618
              ],
              [
                26.72063930477,
                58.35047897777
              ]
            ]
          ]
        }
      },
      {
        id: "P102",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7206407243,
                58.35049736618
              ],
              [
                26.72064876197,
                58.35049719471
              ],
              [
                26.7206501815,
                58.35051558313
              ],
              [
                26.72064214383,
                58.3505157546
              ],
              [
                26.7206407243,
                58.35049736618
              ]
            ]
          ]
        }
      },
      {
        id: "P103",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72064214383,
                58.3505157546
              ],
              [
                26.7206501815,
                58.35051558313
              ],
              [
                26.72065160104,
                58.35053397154
              ],
              [
                26.72064356336,
                58.35053414302
              ],
              [
                26.72064214383,
                58.3505157546
              ]
            ]
          ]
        }
      },
      {
        id: "P104",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72064356336,
                58.35053414302
              ],
              [
                26.72065160104,
                58.35053397154
              ],
              [
                26.72065302057,
                58.35055235996
              ],
              [
                26.72064498289,
                58.35055253143
              ],
              [
                26.72064356336,
                58.35053414302
              ]
            ]
          ]
        }
      },
      {
        id: "P105",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72064734243,
                58.3504788063
              ],
              [
                26.7206553801,
                58.35047863482
              ],
              [
                26.72065679964,
                58.35049702324
              ],
              [
                26.72064876197,
                58.35049719471
              ],
              [
                26.72064734243,
                58.3504788063
              ]
            ]
          ]
        }
      },
      {
        id: "P106",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72064876197,
                58.35049719471
              ],
              [
                26.72065679964,
                58.35049702324
              ],
              [
                26.72065821917,
                58.35051541165
              ],
              [
                26.7206501815,
                58.35051558313
              ],
              [
                26.72064876197,
                58.35049719471
              ]
            ]
          ]
        }
      },
      {
        id: "P107",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7206501815,
                58.35051558313
              ],
              [
                26.72065821917,
                58.35051541165
              ],
              [
                26.72065963871,
                58.35053380007
              ],
              [
                26.72065160104,
                58.35053397154
              ],
              [
                26.7206501815,
                58.35051558313
              ]
            ]
          ]
        }
      },
      {
        id: "P108",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72065160104,
                58.35053397154
              ],
              [
                26.72065963871,
                58.35053380007
              ],
              [
                26.72066105825,
                58.35055218848
              ],
              [
                26.72065302057,
                58.35055235996
              ],
              [
                26.72065160104,
                58.35053397154
              ]
            ]
          ]
        }
      },
      {
        id: "P109",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7206553801,
                58.35047863482
              ],
              [
                26.72066341776,
                58.35047846335
              ],
              [
                26.7206648373,
                58.35049685176
              ],
              [
                26.72065679964,
                58.35049702324
              ],
              [
                26.7206553801,
                58.35047863482
              ]
            ]
          ]
        }
      },
      {
        id: "P110",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72065679964,
                58.35049702324
              ],
              [
                26.7206648373,
                58.35049685176
              ],
              [
                26.72066625685,
                58.35051524018
              ],
              [
                26.72065821917,
                58.35051541165
              ],
              [
                26.72065679964,
                58.35049702324
              ]
            ]
          ]
        }
      },
      {
        id: "P111",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72065821917,
                58.35051541165
              ],
              [
                26.72066625685,
                58.35051524018
              ],
              [
                26.72066767639,
                58.35053362859
              ],
              [
                26.72065963871,
                58.35053380007
              ],
              [
                26.72065821917,
                58.35051541165
              ]
            ]
          ]
        }
      },
      {
        id: "P112",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72065963871,
                58.35053380007
              ],
              [
                26.72066767639,
                58.35053362859
              ],
              [
                26.72066909594,
                58.35055201701
              ],
              [
                26.72066105825,
                58.35055218848
              ],
              [
                26.72065963871,
                58.35053380007
              ]
            ]
          ]
        }
      },
      {
        id: "P113",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72066341776,
                58.35047846335
              ],
              [
                26.72067145543,
                58.35047829187
              ],
              [
                26.72067287497,
                58.35049668028
              ],
              [
                26.7206648373,
                58.35049685176
              ],
              [
                26.72066341776,
                58.35047846335
              ]
            ]
          ]
        }
      },
      {
        id: "P114",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7206648373,
                58.35049685176
              ],
              [
                26.72067287497,
                58.35049668028
              ],
              [
                26.72067429452,
                58.3505150687
              ],
              [
                26.72066625685,
                58.35051524018
              ],
              [
                26.7206648373,
                58.35049685176
              ]
            ]
          ]
        }
      },
      {
        id: "P115",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72066625685,
                58.35051524018
              ],
              [
                26.72067429452,
                58.3505150687
              ],
              [
                26.72067571407,
                58.35053345711
              ],
              [
                26.72066767639,
                58.35053362859
              ],
              [
                26.72066625685,
                58.35051524018
              ]
            ]
          ]
        }
      },
      {
        id: "P116",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72066767639,
                58.35053362859
              ],
              [
                26.72067571407,
                58.35053345711
              ],
              [
                26.72067713362,
                58.35055184553
              ],
              [
                26.72066909594,
                58.35055201701
              ],
              [
                26.72066767639,
                58.35053362859
              ]
            ]
          ]
        }
      },
      {
        id: "P117",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72067145543,
                58.35047829187
              ],
              [
                26.72067949309,
                58.35047812039
              ],
              [
                26.72068091264,
                58.35049650881
              ],
              [
                26.72067287497,
                58.35049668028
              ],
              [
                26.72067145543,
                58.35047829187
              ]
            ]
          ]
        }
      },
      {
        id: "P118",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72067287497,
                58.35049668028
              ],
              [
                26.72068091264,
                58.35049650881
              ],
              [
                26.72068233219,
                58.35051489722
              ],
              [
                26.72067429452,
                58.3505150687
              ],
              [
                26.72067287497,
                58.35049668028
              ]
            ]
          ]
        }
      },
      {
        id: "P119",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72067429452,
                58.3505150687
              ],
              [
                26.72068233219,
                58.35051489722
              ],
              [
                26.72068375175,
                58.35053328564
              ],
              [
                26.72067571407,
                58.35053345711
              ],
              [
                26.72067429452,
                58.3505150687
              ]
            ]
          ]
        }
      },
      {
        id: "P120",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72067571407,
                58.35053345711
              ],
              [
                26.72068375175,
                58.35053328564
              ],
              [
                26.7206851713,
                58.35055167405
              ],
              [
                26.72067713362,
                58.35055184553
              ],
              [
                26.72067571407,
                58.35053345711
              ]
            ]
          ]
        }
      }
    ],
    perFacet: [
      {
        facetId: "F1",
        included: true,
        panelCount: 120,
        kwp: 21.6,
        annualKwh: 18071.28,
        excludedReason: null
      }
    ],
    totals: {
      panelCount: 120,
      kwp: 21.6,
      annualKwh: 18071.28,
      usableAreaM2: 115.923
    },
    production: {
      method: "simple",
      assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
    }
  }
};

// fixtures/requests/measured-gable-chimney.json
var measured_gable_chimney_default = {
  id: "6fb56ccf-1ddf-4139-a379-a9d9569ad451",
  address: {
    id: "fixture-addr-5",
    label: "P\xE4rna tn 7, Tartu linn, Tartu maakond",
    lat: 58.35,
    lng: 26.722
  },
  buildingId: "fixture-bld-gable-chimney",
  contact: {
    name: "Andres M\xE4nd",
    email: "andres.mand@example.ee",
    phone: null
  },
  notes: null,
  consent: {
    acceptedAt: "2026-11-15T09:15:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "measured",
  measurementError: null,
  salesStatus: "in_progress",
  internalNotes: null,
  createdAt: "2026-11-15T09:15:00.000Z",
  updatedAt: "2026-11-15T09:15:00.000Z",
  measurement: {
    id: "3a9f98f9-2e33-4c13-875a-b205f3f45cfc",
    measuredAt: "2026-11-20T10:00:00.000Z",
    source: {
      provider: "fixture",
      quality: "high",
      capturedAt: null
    },
    building: {
      footprint: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.72179524913,
              58.35045062809
            ],
            [
              26.72196589992,
              58.3504469858
            ],
            [
              26.72197144292,
              58.35051875414
            ],
            [
              26.72180079179,
              58.35052239644
            ],
            [
              26.72179524913,
              58.35045062809
            ]
          ]
        ]
      },
      eaveHeightM: 3,
      ridgeHeightM: 5.309,
      eaveHeightEstimated: false,
      overhangSource: "default"
    },
    facets: [
      {
        id: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72179524913,
                58.35045062809
              ],
              [
                26.72196589992,
                58.3504469858
              ],
              [
                26.72196867142,
                58.35048286997
              ],
              [
                26.72179802046,
                58.35048651227
              ],
              [
                26.72179524913,
                58.35045062809
              ]
            ]
          ]
        },
        pitchDeg: 30,
        azimuthDeg: 180,
        orientation: "S",
        areaPlanM2: 40,
        areaSlopedM2: 46.188,
        vertexHeightsM: [
          3,
          3,
          5.30940107676,
          5.30940107676,
          3
        ]
      },
      {
        id: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72179802046,
                58.35048651227
              ],
              [
                26.72196867142,
                58.35048286997
              ],
              [
                26.72197144292,
                58.35051875414
              ],
              [
                26.72180079179,
                58.35052239644
              ],
              [
                26.72179802046,
                58.35048651227
              ]
            ]
          ]
        },
        pitchDeg: 30,
        azimuthDeg: 0,
        orientation: "N",
        areaPlanM2: 40,
        areaSlopedM2: 46.188,
        vertexHeightsM: [
          5.30940107676,
          5.30940107676,
          3,
          3,
          5.30940107676
        ]
      }
    ],
    edges: [
      {
        id: "E1",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72179524913,
              58.35045062809
            ],
            [
              26.72196589992,
              58.3504469858
            ]
          ]
        },
        lengthM: 10,
        facetIds: [
          "F1"
        ],
        overhangM: 0.5
      },
      {
        id: "E2",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72196589992,
              58.3504469858
            ],
            [
              26.72196867142,
              58.35048286997
            ]
          ]
        },
        lengthM: 4.619,
        facetIds: [
          "F1"
        ],
        overhangM: 0.3
      },
      {
        id: "E3",
        type: "ridge",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72196867142,
              58.35048286997
            ],
            [
              26.72179802046,
              58.35048651227
            ]
          ]
        },
        lengthM: 10,
        facetIds: [
          "F1",
          "F2"
        ]
      },
      {
        id: "E4",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72179802046,
              58.35048651227
            ],
            [
              26.72179524913,
              58.35045062809
            ]
          ]
        },
        lengthM: 4.619,
        facetIds: [
          "F1"
        ],
        overhangM: 0.3
      },
      {
        id: "E5",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72196867142,
              58.35048286997
            ],
            [
              26.72197144292,
              58.35051875414
            ]
          ]
        },
        lengthM: 4.619,
        facetIds: [
          "F2"
        ],
        overhangM: 0.3
      },
      {
        id: "E6",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72197144292,
              58.35051875414
            ],
            [
              26.72180079179,
              58.35052239644
            ]
          ]
        },
        lengthM: 10,
        facetIds: [
          "F2"
        ],
        overhangM: 0.5
      },
      {
        id: "E7",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.72180079179,
              58.35052239644
            ],
            [
              26.72179802046,
              58.35048651227
            ]
          ]
        },
        lengthM: 4.619,
        facetIds: [
          "F2"
        ],
        overhangM: 0.3
      }
    ],
    obstacles: [
      {
        id: "O1",
        type: "chimney",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72184250268,
                58.35046489547
              ],
              [
                26.72185274173,
                58.35046467693
              ],
              [
                26.72185315744,
                58.35047005956
              ],
              [
                26.72184291839,
                58.35047027809
              ],
              [
                26.72184250268,
                58.35046489547
              ]
            ]
          ]
        },
        facetId: "F1",
        heightM: 1
      }
    ],
    totals: {
      facetCount: 2,
      areaPlanM2: 80,
      areaSlopedM2: 92.376,
      edgeLengthsM: {
        ridge: 10,
        hip: 0,
        valley: 0,
        eave: 20,
        rake: 18.475,
        wall: 0
      }
    },
    drainage: {
      gutterLengthM: 20,
      gutterRuns: [
        {
          id: "G1",
          edgeIds: [
            "E1"
          ],
          lengthM: 10,
          closedLoop: false,
          downpipes: 1
        },
        {
          id: "G2",
          edgeIds: [
            "E6"
          ],
          lengthM: 10,
          closedLoop: false,
          downpipes: 1
        }
      ],
      insideCorners: 0,
      outsideCorners: 0,
      endCaps: 4,
      outlets: 2,
      downpipes: 2,
      downpipeLengthM: 6,
      rules: {
        maxGutterPerDownpipeM: 10,
        defaultEaveHeightM: 3
      }
    },
    warnings: []
  },
  layout: {
    id: "8287f2d5-a239-4fe3-9848-23a51377c25b",
    createdAt: "2026-11-20T10:00:05.000Z",
    productId: "roofit-nuclick-180",
    params: {
      productId: "roofit-nuclick-180",
      setbacks: {
        eaveM: 0.3,
        ridgeM: 0.3,
        rakeM: 0.3,
        hipValleyM: 0.3,
        obstacleM: 0.3
      },
      mounting: "along_slope",
      includeFacetIds: null,
      minFacetAreaM2: 4
    },
    panels: [
      {
        id: "P1",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72180451741,
                58.35046639107
              ],
              [
                26.72181255507,
                58.35046621953
              ],
              [
                26.72181378569,
                58.35048215406
              ],
              [
                26.72180574803,
                58.3504823256
              ],
              [
                26.72180451741,
                58.35046639107
              ]
            ]
          ]
        }
      },
      {
        id: "P2",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72181255507,
                58.35046621953
              ],
              [
                26.72182059272,
                58.35046604798
              ],
              [
                26.72182182335,
                58.35048198251
              ],
              [
                26.72181378569,
                58.35048215406
              ],
              [
                26.72181255507,
                58.35046621953
              ]
            ]
          ]
        }
      },
      {
        id: "P3",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72182059272,
                58.35046604798
              ],
              [
                26.72182863038,
                58.35046587643
              ],
              [
                26.72182986101,
                58.35048181096
              ],
              [
                26.72182182335,
                58.35048198251
              ],
              [
                26.72182059272,
                58.35046604798
              ]
            ]
          ]
        }
      },
      {
        id: "P4",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72182863038,
                58.35046587643
              ],
              [
                26.72183666803,
                58.35046570488
              ],
              [
                26.72183789867,
                58.35048163941
              ],
              [
                26.72182986101,
                58.35048181096
              ],
              [
                26.72182863038,
                58.35046587643
              ]
            ]
          ]
        }
      },
      {
        id: "P5",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.721860781,
                58.35046519023
              ],
              [
                26.72186881866,
                58.35046501868
              ],
              [
                26.72187004931,
                58.35048095321
              ],
              [
                26.72186201165,
                58.35048112476
              ],
              [
                26.721860781,
                58.35046519023
              ]
            ]
          ]
        }
      },
      {
        id: "P6",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72186881866,
                58.35046501868
              ],
              [
                26.72187685631,
                58.35046484713
              ],
              [
                26.72187808697,
                58.35048078166
              ],
              [
                26.72187004931,
                58.35048095321
              ],
              [
                26.72186881866,
                58.35046501868
              ]
            ]
          ]
        }
      },
      {
        id: "P7",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72187685631,
                58.35046484713
              ],
              [
                26.72188489397,
                58.35046467558
              ],
              [
                26.72188612463,
                58.35048061011
              ],
              [
                26.72187808697,
                58.35048078166
              ],
              [
                26.72187685631,
                58.35046484713
              ]
            ]
          ]
        }
      },
      {
        id: "P8",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72188489397,
                58.35046467558
              ],
              [
                26.72189293162,
                58.35046450402
              ],
              [
                26.72189416229,
                58.35048043855
              ],
              [
                26.72188612463,
                58.35048061011
              ],
              [
                26.72188489397,
                58.35046467558
              ]
            ]
          ]
        }
      },
      {
        id: "P9",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72189293162,
                58.35046450402
              ],
              [
                26.72190096928,
                58.35046433247
              ],
              [
                26.72190219995,
                58.350480267
              ],
              [
                26.72189416229,
                58.35048043855
              ],
              [
                26.72189293162,
                58.35046450402
              ]
            ]
          ]
        }
      },
      {
        id: "P10",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72190096928,
                58.35046433247
              ],
              [
                26.72190900694,
                58.35046416092
              ],
              [
                26.72191023761,
                58.35048009545
              ],
              [
                26.72190219995,
                58.350480267
              ],
              [
                26.72190096928,
                58.35046433247
              ]
            ]
          ]
        }
      },
      {
        id: "P11",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72190900694,
                58.35046416092
              ],
              [
                26.72191704459,
                58.35046398936
              ],
              [
                26.72191827527,
                58.35047992389
              ],
              [
                26.72191023761,
                58.35048009545
              ],
              [
                26.72190900694,
                58.35046416092
              ]
            ]
          ]
        }
      },
      {
        id: "P12",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72191704459,
                58.35046398936
              ],
              [
                26.72192508225,
                58.35046381781
              ],
              [
                26.72192631292,
                58.35047975234
              ],
              [
                26.72191827527,
                58.35047992389
              ],
              [
                26.72191704459,
                58.35046398936
              ]
            ]
          ]
        }
      },
      {
        id: "P13",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72192508225,
                58.35046381781
              ],
              [
                26.7219331199,
                58.35046364625
              ],
              [
                26.72193435058,
                58.35047958078
              ],
              [
                26.72192631292,
                58.35047975234
              ],
              [
                26.72192508225,
                58.35046381781
              ]
            ]
          ]
        }
      },
      {
        id: "P14",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7219331199,
                58.35046364625
              ],
              [
                26.72194115756,
                58.3504634747
              ],
              [
                26.72194238824,
                58.35047940923
              ],
              [
                26.72193435058,
                58.35047958078
              ],
              [
                26.7219331199,
                58.35046364625
              ]
            ]
          ]
        }
      },
      {
        id: "P15",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72194115756,
                58.3504634747
              ],
              [
                26.72194919521,
                58.35046330314
              ],
              [
                26.7219504259,
                58.35047923767
              ],
              [
                26.72194238824,
                58.35047940923
              ],
              [
                26.72194115756,
                58.3504634747
              ]
            ]
          ]
        }
      },
      {
        id: "P16",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.72194919521,
                58.35046330314
              ],
              [
                26.72195723287,
                58.35046313158
              ],
              [
                26.72195846356,
                58.35047906611
              ],
              [
                26.7219504259,
                58.35047923767
              ],
              [
                26.72194919521,
                58.35046330314
              ]
            ]
          ]
        }
      }
    ],
    perFacet: [
      {
        facetId: "F1",
        included: true,
        panelCount: 16,
        kwp: 2.88,
        annualKwh: 2736,
        excludedReason: null
      },
      {
        facetId: "F2",
        included: false,
        panelCount: 0,
        kwp: 0,
        annualKwh: 0,
        excludedReason: "NORTH_FACING"
      }
    ],
    totals: {
      panelCount: 16,
      kwp: 2.88,
      annualKwh: 2736,
      usableAreaM2: 15.456
    },
    production: {
      method: "simple",
      assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
    }
  }
};

// fixtures/requests/measured-gable-10x8-30.json
var measured_gable_10x8_30_default = {
  id: "a30fb243-634f-4075-a89c-a51d45769ce1",
  address: {
    id: "fixture-addr-1",
    label: "Tamme tn 5, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.716
  },
  buildingId: "fixture-bld-gable-10x8-30",
  contact: {
    name: "Jaan Tamm",
    email: "jaan.tamm@example.ee",
    phone: null
  },
  notes: null,
  consent: {
    acceptedAt: "2026-11-19T09:11:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "measured",
  measurementError: null,
  salesStatus: "new",
  internalNotes: null,
  createdAt: "2026-11-19T09:11:00.000Z",
  updatedAt: "2026-11-19T09:11:00.000Z",
  measurement: {
    id: "798c7099-a25d-4193-a2da-3f65830053f0",
    measuredAt: "2026-11-20T10:00:00.000Z",
    source: {
      provider: "fixture",
      quality: "high",
      capturedAt: null
    },
    building: {
      footprint: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71633440535,
              58.35056706103
            ],
            [
              26.71650505726,
              58.35056342604
            ],
            [
              26.71651058917,
              58.35063519462
            ],
            [
              26.71633993691,
              58.35063882962
            ],
            [
              26.71633440535,
              58.35056706103
            ]
          ]
        ]
      },
      eaveHeightM: 3,
      ridgeHeightM: 5.309,
      eaveHeightEstimated: false,
      overhangSource: "default"
    },
    facets: [
      {
        id: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71633440535,
                58.35056706103
              ],
              [
                26.71650505726,
                58.35056342604
              ],
              [
                26.71650782321,
                58.35059931033
              ],
              [
                26.71633717112,
                58.35060294533
              ],
              [
                26.71633440535,
                58.35056706103
              ]
            ]
          ]
        },
        pitchDeg: 30,
        azimuthDeg: 180,
        orientation: "S",
        areaPlanM2: 40,
        areaSlopedM2: 46.188,
        vertexHeightsM: [
          3,
          3,
          5.30940107676,
          5.30940107676,
          3
        ]
      },
      {
        id: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71633717112,
                58.35060294533
              ],
              [
                26.71650782321,
                58.35059931033
              ],
              [
                26.71651058917,
                58.35063519462
              ],
              [
                26.71633993691,
                58.35063882962
              ],
              [
                26.71633717112,
                58.35060294533
              ]
            ]
          ]
        },
        pitchDeg: 30,
        azimuthDeg: 0,
        orientation: "N",
        areaPlanM2: 40,
        areaSlopedM2: 46.188,
        vertexHeightsM: [
          5.30940107676,
          5.30940107676,
          3,
          3,
          5.30940107676
        ]
      }
    ],
    edges: [
      {
        id: "E1",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71633440535,
              58.35056706103
            ],
            [
              26.71650505726,
              58.35056342604
            ]
          ]
        },
        lengthM: 10,
        facetIds: [
          "F1"
        ],
        overhangM: 0.5
      },
      {
        id: "E2",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71650505726,
              58.35056342604
            ],
            [
              26.71650782321,
              58.35059931033
            ]
          ]
        },
        lengthM: 4.619,
        facetIds: [
          "F1"
        ],
        overhangM: 0.3
      },
      {
        id: "E3",
        type: "ridge",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71650782321,
              58.35059931033
            ],
            [
              26.71633717112,
              58.35060294533
            ]
          ]
        },
        lengthM: 10,
        facetIds: [
          "F1",
          "F2"
        ]
      },
      {
        id: "E4",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71633717112,
              58.35060294533
            ],
            [
              26.71633440535,
              58.35056706103
            ]
          ]
        },
        lengthM: 4.619,
        facetIds: [
          "F1"
        ],
        overhangM: 0.3
      },
      {
        id: "E5",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71650782321,
              58.35059931033
            ],
            [
              26.71651058917,
              58.35063519462
            ]
          ]
        },
        lengthM: 4.619,
        facetIds: [
          "F2"
        ],
        overhangM: 0.3
      },
      {
        id: "E6",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71651058917,
              58.35063519462
            ],
            [
              26.71633993691,
              58.35063882962
            ]
          ]
        },
        lengthM: 10,
        facetIds: [
          "F2"
        ],
        overhangM: 0.5
      },
      {
        id: "E7",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71633993691,
              58.35063882962
            ],
            [
              26.71633717112,
              58.35060294533
            ]
          ]
        },
        lengthM: 4.619,
        facetIds: [
          "F2"
        ],
        overhangM: 0.3
      }
    ],
    obstacles: [],
    totals: {
      facetCount: 2,
      areaPlanM2: 80,
      areaSlopedM2: 92.376,
      edgeLengthsM: {
        ridge: 10,
        hip: 0,
        valley: 0,
        eave: 20,
        rake: 18.475,
        wall: 0
      }
    },
    drainage: {
      gutterLengthM: 20,
      gutterRuns: [
        {
          id: "G1",
          edgeIds: [
            "E1"
          ],
          lengthM: 10,
          closedLoop: false,
          downpipes: 1
        },
        {
          id: "G2",
          edgeIds: [
            "E6"
          ],
          lengthM: 10,
          closedLoop: false,
          downpipes: 1
        }
      ],
      insideCorners: 0,
      outsideCorners: 0,
      endCaps: 4,
      outlets: 2,
      downpipes: 2,
      downpipeLengthM: 6,
      rules: {
        maxGutterPerDownpipeM: 10,
        defaultEaveHeightM: 3
      }
    },
    warnings: []
  },
  layout: {
    id: "87edcc35-9859-4b43-b35b-0245f91c5a2b",
    createdAt: "2026-11-20T10:00:05.000Z",
    productId: "roofit-nuclick-180",
    params: {
      productId: "roofit-nuclick-180",
      setbacks: {
        eaveM: 0.3,
        ridgeM: 0.3,
        rakeM: 0.3,
        hipValleyM: 0.3,
        obstacleM: 0.3
      },
      mounting: "along_slope",
      includeFacetIds: null,
      minFacetAreaM2: 4
    },
    panels: [
      {
        id: "P1",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71634367121,
                58.35058282441
              ],
              [
                26.71635170892,
                58.35058265321
              ],
              [
                26.71635293709,
                58.35059858779
              ],
              [
                26.71634489937,
                58.35059875899
              ],
              [
                26.71634367121,
                58.35058282441
              ]
            ]
          ]
        }
      },
      {
        id: "P2",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71635170892,
                58.35058265321
              ],
              [
                26.71635974663,
                58.350582482
              ],
              [
                26.7163609748,
                58.35059841659
              ],
              [
                26.71635293709,
                58.35059858779
              ],
              [
                26.71635170892,
                58.35058265321
              ]
            ]
          ]
        }
      },
      {
        id: "P3",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71635974663,
                58.350582482
              ],
              [
                26.71636778434,
                58.3505823108
              ],
              [
                26.71636901251,
                58.35059824538
              ],
              [
                26.7163609748,
                58.35059841659
              ],
              [
                26.71635974663,
                58.350582482
              ]
            ]
          ]
        }
      },
      {
        id: "P4",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71636778434,
                58.3505823108
              ],
              [
                26.71637582205,
                58.35058213959
              ],
              [
                26.71637705022,
                58.35059807418
              ],
              [
                26.71636901251,
                58.35059824538
              ],
              [
                26.71636778434,
                58.3505823108
              ]
            ]
          ]
        }
      },
      {
        id: "P5",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71637582205,
                58.35058213959
              ],
              [
                26.71638385976,
                58.35058196839
              ],
              [
                26.71638508794,
                58.35059790297
              ],
              [
                26.71637705022,
                58.35059807418
              ],
              [
                26.71637582205,
                58.35058213959
              ]
            ]
          ]
        }
      },
      {
        id: "P6",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71638385976,
                58.35058196839
              ],
              [
                26.71639189747,
                58.35058179718
              ],
              [
                26.71639312565,
                58.35059773177
              ],
              [
                26.71638508794,
                58.35059790297
              ],
              [
                26.71638385976,
                58.35058196839
              ]
            ]
          ]
        }
      },
      {
        id: "P7",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71639189747,
                58.35058179718
              ],
              [
                26.71639993518,
                58.35058162598
              ],
              [
                26.71640116336,
                58.35059756056
              ],
              [
                26.71639312565,
                58.35059773177
              ],
              [
                26.71639189747,
                58.35058179718
              ]
            ]
          ]
        }
      },
      {
        id: "P8",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71639993518,
                58.35058162598
              ],
              [
                26.71640797289,
                58.35058145477
              ],
              [
                26.71640920108,
                58.35059738935
              ],
              [
                26.71640116336,
                58.35059756056
              ],
              [
                26.71639993518,
                58.35058162598
              ]
            ]
          ]
        }
      },
      {
        id: "P9",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71640797289,
                58.35058145477
              ],
              [
                26.7164160106,
                58.35058128356
              ],
              [
                26.71641723879,
                58.35059721814
              ],
              [
                26.71640920108,
                58.35059738935
              ],
              [
                26.71640797289,
                58.35058145477
              ]
            ]
          ]
        }
      },
      {
        id: "P10",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7164160106,
                58.35058128356
              ],
              [
                26.7164240483,
                58.35058111235
              ],
              [
                26.7164252765,
                58.35059704694
              ],
              [
                26.71641723879,
                58.35059721814
              ],
              [
                26.7164160106,
                58.35058128356
              ]
            ]
          ]
        }
      },
      {
        id: "P11",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7164240483,
                58.35058111235
              ],
              [
                26.71643208601,
                58.35058094114
              ],
              [
                26.71643331421,
                58.35059687573
              ],
              [
                26.7164252765,
                58.35059704694
              ],
              [
                26.7164240483,
                58.35058111235
              ]
            ]
          ]
        }
      },
      {
        id: "P12",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71643208601,
                58.35058094114
              ],
              [
                26.71644012372,
                58.35058076994
              ],
              [
                26.71644135192,
                58.35059670452
              ],
              [
                26.71643331421,
                58.35059687573
              ],
              [
                26.71643208601,
                58.35058094114
              ]
            ]
          ]
        }
      },
      {
        id: "P13",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71644012372,
                58.35058076994
              ],
              [
                26.71644816143,
                58.35058059873
              ],
              [
                26.71644938964,
                58.35059653331
              ],
              [
                26.71644135192,
                58.35059670452
              ],
              [
                26.71644012372,
                58.35058076994
              ]
            ]
          ]
        }
      },
      {
        id: "P14",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71644816143,
                58.35058059873
              ],
              [
                26.71645619914,
                58.35058042752
              ],
              [
                26.71645742735,
                58.3505963621
              ],
              [
                26.71644938964,
                58.35059653331
              ],
              [
                26.71644816143,
                58.35058059873
              ]
            ]
          ]
        }
      },
      {
        id: "P15",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71645619914,
                58.35058042752
              ],
              [
                26.71646423685,
                58.3505802563
              ],
              [
                26.71646546506,
                58.35059619089
              ],
              [
                26.71645742735,
                58.3505963621
              ],
              [
                26.71645619914,
                58.35058042752
              ]
            ]
          ]
        }
      },
      {
        id: "P16",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71646423685,
                58.3505802563
              ],
              [
                26.71647227456,
                58.35058008509
              ],
              [
                26.71647350277,
                58.35059601968
              ],
              [
                26.71646546506,
                58.35059619089
              ],
              [
                26.71646423685,
                58.3505802563
              ]
            ]
          ]
        }
      },
      {
        id: "P17",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71647227456,
                58.35058008509
              ],
              [
                26.71648031226,
                58.35057991388
              ],
              [
                26.71648154048,
                58.35059584846
              ],
              [
                26.71647350277,
                58.35059601968
              ],
              [
                26.71647227456,
                58.35058008509
              ]
            ]
          ]
        }
      },
      {
        id: "P18",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71648031226,
                58.35057991388
              ],
              [
                26.71648834997,
                58.35057974267
              ],
              [
                26.7164895782,
                58.35059567725
              ],
              [
                26.71648154048,
                58.35059584846
              ],
              [
                26.71648031226,
                58.35057991388
              ]
            ]
          ]
        }
      },
      {
        id: "P19",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71648834997,
                58.35057974267
              ],
              [
                26.71649638768,
                58.35057957146
              ],
              [
                26.71649761591,
                58.35059550604
              ],
              [
                26.7164895782,
                58.35059567725
              ],
              [
                26.71648834997,
                58.35057974267
              ]
            ]
          ]
        }
      }
    ],
    perFacet: [
      {
        facetId: "F1",
        included: true,
        panelCount: 19,
        kwp: 3.42,
        annualKwh: 3249,
        excludedReason: null
      },
      {
        facetId: "F2",
        included: false,
        panelCount: 0,
        kwp: 0,
        annualKwh: 0,
        excludedReason: "NORTH_FACING"
      }
    ],
    totals: {
      panelCount: 19,
      kwp: 3.42,
      annualKwh: 3249,
      usableAreaM2: 18.354
    },
    production: {
      method: "simple",
      assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
    }
  }
};

// fixtures/requests/measured-hip-12x8-25.json
var measured_hip_12x8_25_default = {
  id: "45f0f17f-c3b3-4859-9169-b6b16267de77",
  address: {
    id: "fixture-addr-2",
    label: "Kase tn 12, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.718
  },
  buildingId: "fixture-bld-hip-12x8-25",
  contact: {
    name: "Liis Kask",
    email: "liis.kask@example.ee",
    phone: "+372 5555 0103"
  },
  notes: null,
  consent: {
    acceptedAt: "2026-11-18T09:12:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "measured",
  measurementError: null,
  salesStatus: "quoted",
  internalNotes: null,
  createdAt: "2026-11-18T09:12:00.000Z",
  updatedAt: "2026-11-18T09:12:00.000Z",
  measurement: {
    id: "5e24bb41-66dc-49ab-9f7c-623502b571fe",
    measuredAt: "2026-11-20T10:00:00.000Z",
    source: {
      provider: "fixture",
      quality: "high",
      capturedAt: null
    },
    building: {
      footprint: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71769961968,
              58.35053797471
            ],
            [
              26.71790440163,
              58.3505336105
            ],
            [
              26.71790993638,
              58.35060537902
            ],
            [
              26.71770515401,
              58.35060974324
            ],
            [
              26.71769961968,
              58.35053797471
            ]
          ]
        ]
      },
      eaveHeightM: 3,
      ridgeHeightM: 4.865,
      eaveHeightEstimated: false,
      overhangSource: "default"
    },
    facets: [
      {
        id: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71769961968,
                58.35053797471
              ],
              [
                26.71790440163,
                58.3505336105
              ],
              [
                26.71783890829,
                58.35057094953
              ],
              [
                26.71777064756,
                58.35057240427
              ],
              [
                26.71769961968,
                58.35053797471
              ]
            ]
          ]
        },
        pitchDeg: 25,
        azimuthDeg: 180,
        orientation: "S",
        areaPlanM2: 32,
        areaSlopedM2: 35.308,
        vertexHeightsM: [
          3,
          3,
          4.86523063262,
          4.86523063262,
          3
        ]
      },
      {
        id: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71790440163,
                58.3505336105
              ],
              [
                26.71790993638,
                58.35060537902
              ],
              [
                26.71783890829,
                58.35057094953
              ],
              [
                26.71790440163,
                58.3505336105
              ]
            ]
          ]
        },
        pitchDeg: 25,
        azimuthDeg: 90,
        orientation: "E",
        areaPlanM2: 16,
        areaSlopedM2: 17.654,
        vertexHeightsM: [
          3,
          3,
          4.86523063262,
          3
        ]
      },
      {
        id: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71790993638,
                58.35060537902
              ],
              [
                26.71770515401,
                58.35060974324
              ],
              [
                26.71777064756,
                58.35057240427
              ],
              [
                26.71783890829,
                58.35057094953
              ],
              [
                26.71790993638,
                58.35060537902
              ]
            ]
          ]
        },
        pitchDeg: 25,
        azimuthDeg: 0,
        orientation: "N",
        areaPlanM2: 32,
        areaSlopedM2: 35.308,
        vertexHeightsM: [
          3,
          3,
          4.86523063262,
          4.86523063262,
          3
        ]
      },
      {
        id: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71770515401,
                58.35060974324
              ],
              [
                26.71769961968,
                58.35053797471
              ],
              [
                26.71777064756,
                58.35057240427
              ],
              [
                26.71770515401,
                58.35060974324
              ]
            ]
          ]
        },
        pitchDeg: 25,
        azimuthDeg: 270,
        orientation: "W",
        areaPlanM2: 16,
        areaSlopedM2: 17.654,
        vertexHeightsM: [
          3,
          3,
          4.86523063262,
          3
        ]
      }
    ],
    edges: [
      {
        id: "E1",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71769961968,
              58.35053797471
            ],
            [
              26.71790440163,
              58.3505336105
            ]
          ]
        },
        lengthM: 12,
        facetIds: [
          "F1"
        ],
        overhangM: 0.5
      },
      {
        id: "E2",
        type: "hip",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71790440163,
              58.3505336105
            ],
            [
              26.71783890829,
              58.35057094953
            ]
          ]
        },
        lengthM: 5.956,
        facetIds: [
          "F1",
          "F2"
        ]
      },
      {
        id: "E3",
        type: "ridge",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71783890829,
              58.35057094953
            ],
            [
              26.71777064756,
              58.35057240427
            ]
          ]
        },
        lengthM: 4,
        facetIds: [
          "F1",
          "F3"
        ]
      },
      {
        id: "E4",
        type: "hip",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71777064756,
              58.35057240427
            ],
            [
              26.71769961968,
              58.35053797471
            ]
          ]
        },
        lengthM: 5.956,
        facetIds: [
          "F1",
          "F4"
        ]
      },
      {
        id: "E5",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71790440163,
              58.3505336105
            ],
            [
              26.71790993638,
              58.35060537902
            ]
          ]
        },
        lengthM: 8,
        facetIds: [
          "F2"
        ],
        overhangM: 0.5
      },
      {
        id: "E6",
        type: "hip",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71790993638,
              58.35060537902
            ],
            [
              26.71783890829,
              58.35057094953
            ]
          ]
        },
        lengthM: 5.956,
        facetIds: [
          "F2",
          "F3"
        ]
      },
      {
        id: "E7",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71790993638,
              58.35060537902
            ],
            [
              26.71770515401,
              58.35060974324
            ]
          ]
        },
        lengthM: 12,
        facetIds: [
          "F3"
        ],
        overhangM: 0.5
      },
      {
        id: "E8",
        type: "hip",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71770515401,
              58.35060974324
            ],
            [
              26.71777064756,
              58.35057240427
            ]
          ]
        },
        lengthM: 5.956,
        facetIds: [
          "F3",
          "F4"
        ]
      },
      {
        id: "E9",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71770515401,
              58.35060974324
            ],
            [
              26.71769961968,
              58.35053797471
            ]
          ]
        },
        lengthM: 8,
        facetIds: [
          "F4"
        ],
        overhangM: 0.5
      }
    ],
    obstacles: [],
    totals: {
      facetCount: 4,
      areaPlanM2: 96,
      areaSlopedM2: 105.924,
      edgeLengthsM: {
        ridge: 4,
        hip: 23.826,
        valley: 0,
        eave: 40,
        rake: 0,
        wall: 0
      }
    },
    drainage: {
      gutterLengthM: 40,
      gutterRuns: [
        {
          id: "G1",
          edgeIds: [
            "E1",
            "E5",
            "E7",
            "E9"
          ],
          lengthM: 40,
          closedLoop: true,
          downpipes: 4
        }
      ],
      insideCorners: 0,
      outsideCorners: 4,
      endCaps: 0,
      outlets: 4,
      downpipes: 4,
      downpipeLengthM: 12,
      rules: {
        maxGutterPerDownpipeM: 10,
        defaultEaveHeightM: 3
      }
    },
    warnings: []
  },
  layout: {
    id: "22ac7a6d-308a-48bb-bb9c-0df55f9d8239",
    createdAt: "2026-11-20T10:00:05.000Z",
    productId: "roofit-nuclick-180",
    params: {
      productId: "roofit-nuclick-180",
      setbacks: {
        eaveM: 0.3,
        ridgeM: 0.3,
        rakeM: 0.3,
        hipValleyM: 0.3,
        obstacleM: 0.3
      },
      mounting: "along_slope",
      includeFacetIds: null,
      minFacetAreaM2: 4
    },
    panels: [
      {
        id: "P1",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71774488794,
                58.35054035063
              ],
              [
                26.71775292564,
                58.35054017934
              ],
              [
                26.71775421159,
                58.35055685509
              ],
              [
                26.71774617389,
                58.35055702638
              ],
              [
                26.71774488794,
                58.35054035063
              ]
            ]
          ]
        }
      },
      {
        id: "P2",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71775292564,
                58.35054017934
              ],
              [
                26.71776096333,
                58.35054000805
              ],
              [
                26.71776224928,
                58.3505566838
              ],
              [
                26.71775421159,
                58.35055685509
              ],
              [
                26.71775292564,
                58.35054017934
              ]
            ]
          ]
        }
      },
      {
        id: "P3",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71776096333,
                58.35054000805
              ],
              [
                26.71776900102,
                58.35053983676
              ],
              [
                26.71777028698,
                58.35055651251
              ],
              [
                26.71776224928,
                58.3505566838
              ],
              [
                26.71776096333,
                58.35054000805
              ]
            ]
          ]
        }
      },
      {
        id: "P4",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71776900102,
                58.35053983676
              ],
              [
                26.71777703871,
                58.35053966546
              ],
              [
                26.71777832468,
                58.35055634121
              ],
              [
                26.71777028698,
                58.35055651251
              ],
              [
                26.71776900102,
                58.35053983676
              ]
            ]
          ]
        }
      },
      {
        id: "P5",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71777703871,
                58.35053966546
              ],
              [
                26.71778507641,
                58.35053949417
              ],
              [
                26.71778636237,
                58.35055616992
              ],
              [
                26.71777832468,
                58.35055634121
              ],
              [
                26.71777703871,
                58.35053966546
              ]
            ]
          ]
        }
      },
      {
        id: "P6",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71778507641,
                58.35053949417
              ],
              [
                26.7177931141,
                58.35053932287
              ],
              [
                26.71779440007,
                58.35055599862
              ],
              [
                26.71778636237,
                58.35055616992
              ],
              [
                26.71778507641,
                58.35053949417
              ]
            ]
          ]
        }
      },
      {
        id: "P7",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7177931141,
                58.35053932287
              ],
              [
                26.71780115179,
                58.35053915158
              ],
              [
                26.71780243777,
                58.35055582733
              ],
              [
                26.71779440007,
                58.35055599862
              ],
              [
                26.7177931141,
                58.35053932287
              ]
            ]
          ]
        }
      },
      {
        id: "P8",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71780115179,
                58.35053915158
              ],
              [
                26.71780918948,
                58.35053898028
              ],
              [
                26.71781047546,
                58.35055565603
              ],
              [
                26.71780243777,
                58.35055582733
              ],
              [
                26.71780115179,
                58.35053915158
              ]
            ]
          ]
        }
      },
      {
        id: "P9",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71780918948,
                58.35053898028
              ],
              [
                26.71781722718,
                58.35053880899
              ],
              [
                26.71781851316,
                58.35055548474
              ],
              [
                26.71781047546,
                58.35055565603
              ],
              [
                26.71780918948,
                58.35053898028
              ]
            ]
          ]
        }
      },
      {
        id: "P10",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71781722718,
                58.35053880899
              ],
              [
                26.71782526487,
                58.35053863769
              ],
              [
                26.71782655085,
                58.35055531344
              ],
              [
                26.71781851316,
                58.35055548474
              ],
              [
                26.71781722718,
                58.35053880899
              ]
            ]
          ]
        }
      },
      {
        id: "P11",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71782526487,
                58.35053863769
              ],
              [
                26.71783330256,
                58.35053846639
              ],
              [
                26.71783458855,
                58.35055514214
              ],
              [
                26.71782655085,
                58.35055531344
              ],
              [
                26.71782526487,
                58.35053863769
              ]
            ]
          ]
        }
      },
      {
        id: "P12",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71783330256,
                58.35053846639
              ],
              [
                26.71784134025,
                58.3505382951
              ],
              [
                26.71784262625,
                58.35055497085
              ],
              [
                26.71783458855,
                58.35055514214
              ],
              [
                26.71783330256,
                58.35053846639
              ]
            ]
          ]
        }
      },
      {
        id: "P13",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71784134025,
                58.3505382951
              ],
              [
                26.71784937795,
                58.3505381238
              ],
              [
                26.71785066394,
                58.35055479955
              ],
              [
                26.71784262625,
                58.35055497085
              ],
              [
                26.71784134025,
                58.3505382951
              ]
            ]
          ]
        }
      },
      {
        id: "P14",
        facetId: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71784937795,
                58.3505381238
              ],
              [
                26.71785741564,
                58.3505379525
              ],
              [
                26.71785870164,
                58.35055462825
              ],
              [
                26.71785066394,
                58.35055479955
              ],
              [
                26.71784937795,
                58.3505381238
              ]
            ]
          ]
        }
      },
      {
        id: "P15",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7179000125,
                58.35055909794
              ],
              [
                26.71790033836,
                58.35056332331
              ],
              [
                26.71786861697,
                58.35056399936
              ],
              [
                26.71786829112,
                58.35055977399
              ],
              [
                26.7179000125,
                58.35055909794
              ]
            ]
          ]
        }
      },
      {
        id: "P16",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71790033836,
                58.35056332331
              ],
              [
                26.71790066422,
                58.35056754868
              ],
              [
                26.71786894283,
                58.35056822473
              ],
              [
                26.71786861697,
                58.35056399936
              ],
              [
                26.71790033836,
                58.35056332331
              ]
            ]
          ]
        }
      },
      {
        id: "P17",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71790066422,
                58.35056754868
              ],
              [
                26.71790099007,
                58.35057177405
              ],
              [
                26.71786926868,
                58.3505724501
              ],
              [
                26.71786894283,
                58.35056822473
              ],
              [
                26.71790066422,
                58.35056754868
              ]
            ]
          ]
        }
      },
      {
        id: "P18",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71790099007,
                58.35057177405
              ],
              [
                26.71790131593,
                58.35057599943
              ],
              [
                26.71786959454,
                58.35057667548
              ],
              [
                26.71786926868,
                58.3505724501
              ],
              [
                26.71790099007,
                58.35057177405
              ]
            ]
          ]
        }
      },
      {
        id: "P19",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71790131593,
                58.35057599943
              ],
              [
                26.71790164179,
                58.3505802248
              ],
              [
                26.71786992039,
                58.35058090085
              ],
              [
                26.71786959454,
                58.35057667548
              ],
              [
                26.71790131593,
                58.35057599943
              ]
            ]
          ]
        }
      },
      {
        id: "P20",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71770954328,
                58.3505842558
              ],
              [
                26.71770921745,
                58.35058003043
              ],
              [
                26.71774093885,
                58.35057935442
              ],
              [
                26.71774126469,
                58.35058357979
              ],
              [
                26.71770954328,
                58.3505842558
              ]
            ]
          ]
        }
      },
      {
        id: "P21",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71770921745,
                58.35058003043
              ],
              [
                26.71770889161,
                58.35057580506
              ],
              [
                26.71774061301,
                58.35057512905
              ],
              [
                26.71774093885,
                58.35057935442
              ],
              [
                26.71770921745,
                58.35058003043
              ]
            ]
          ]
        }
      },
      {
        id: "P22",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71770889161,
                58.35057580506
              ],
              [
                26.71770856578,
                58.35057157969
              ],
              [
                26.71774028717,
                58.35057090368
              ],
              [
                26.71774061301,
                58.35057512905
              ],
              [
                26.71770889161,
                58.35057580506
              ]
            ]
          ]
        }
      },
      {
        id: "P23",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71770856578,
                58.35057157969
              ],
              [
                26.71770823994,
                58.35056735431
              ],
              [
                26.71773996134,
                58.3505666783
              ],
              [
                26.71774028717,
                58.35057090368
              ],
              [
                26.71770856578,
                58.35057157969
              ]
            ]
          ]
        }
      },
      {
        id: "P24",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71770823994,
                58.35056735431
              ],
              [
                26.71770791411,
                58.35056312894
              ],
              [
                26.7177396355,
                58.35056245293
              ],
              [
                26.71773996134,
                58.3505666783
              ],
              [
                26.71770823994,
                58.35056735431
              ]
            ]
          ]
        }
      }
    ],
    perFacet: [
      {
        facetId: "F1",
        included: true,
        panelCount: 14,
        kwp: 2.52,
        annualKwh: 2354.1,
        excludedReason: null
      },
      {
        facetId: "F2",
        included: true,
        panelCount: 5,
        kwp: 0.9,
        annualKwh: 672.6,
        excludedReason: null
      },
      {
        facetId: "F3",
        included: false,
        panelCount: 0,
        kwp: 0,
        annualKwh: 0,
        excludedReason: "NORTH_FACING"
      },
      {
        facetId: "F4",
        included: true,
        panelCount: 5,
        kwp: 0.9,
        annualKwh: 672.6,
        excludedReason: null
      }
    ],
    totals: {
      panelCount: 24,
      kwp: 4.32,
      annualKwh: 3699.3,
      usableAreaM2: 23.185
    },
    production: {
      method: "simple",
      assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
    }
  }
};

// fixtures/requests/measured-l-shape-valley.json
var measured_l_shape_valley_default = {
  id: "a1045ff0-f04c-419a-92ce-604b49756ce6",
  address: {
    id: "fixture-addr-3",
    label: "Vahtra tn 3, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.719
  },
  buildingId: "fixture-bld-l-shape-valley",
  contact: {
    name: "Peeter Lepp",
    email: "peeter.lepp@example.ee",
    phone: null
  },
  notes: null,
  consent: {
    acceptedAt: "2026-11-17T09:13:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "measured",
  measurementError: null,
  salesStatus: "new",
  internalNotes: null,
  createdAt: "2026-11-17T09:13:00.000Z",
  updatedAt: "2026-11-17T09:13:00.000Z",
  measurement: {
    id: "c19adc96-8f9b-4f30-a901-60617ac6e347",
    measuredAt: "2026-11-20T10:00:00.000Z",
    source: {
      provider: "fixture",
      quality: "high",
      capturedAt: null
    },
    building: {
      footprint: {
        type: "Polygon",
        coordinates: [
          [
            [
              26.71906483175,
              58.35050887378
            ],
            [
              26.71909896202,
              58.35050814606
            ],
            [
              26.71909480916,
              58.35045431971
            ],
            [
              26.71923133003,
              58.35045140879
            ],
            [
              26.71924102055,
              58.35057700359
            ],
            [
              26.71907036886,
              58.35058064224
            ],
            [
              26.71906483175,
              58.35050887378
            ]
          ]
        ]
      },
      eaveHeightM: 3,
      ridgeHeightM: 5.801,
      eaveHeightEstimated: false,
      overhangSource: "default"
    },
    facets: [
      {
        id: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7190676003,
                58.35054475801
              ],
              [
                26.71916999122,
                58.35054257485
              ],
              [
                26.71923825182,
                58.35054111936
              ],
              [
                26.71924102055,
                58.35057700359
              ],
              [
                26.71907036886,
                58.35058064224
              ],
              [
                26.7190676003,
                58.35054475801
              ]
            ]
          ]
        },
        pitchDeg: 35,
        azimuthDeg: 0,
        orientation: "N",
        areaPlanM2: 40,
        areaSlopedM2: 48.831,
        vertexHeightsM: [
          5.80083015284,
          5.80083015284,
          5.80083015284,
          3,
          3,
          5.80083015284
        ]
      },
      {
        id: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71906483175,
                58.35050887378
              ],
              [
                26.71909896202,
                58.35050814606
              ],
              [
                26.71916999122,
                58.35054257485
              ],
              [
                26.7190676003,
                58.35054475801
              ],
              [
                26.71906483175,
                58.35050887378
              ]
            ]
          ]
        },
        pitchDeg: 35,
        azimuthDeg: 180,
        orientation: "S",
        areaPlanM2: 16,
        areaSlopedM2: 19.532,
        vertexHeightsM: [
          3,
          3,
          5.80083015284,
          5.80083015284,
          3
        ]
      },
      {
        id: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7192354831,
                58.35050523513
              ],
              [
                26.71923825182,
                58.35054111936
              ],
              [
                26.71916999122,
                58.35054257485
              ],
              [
                26.7192354831,
                58.35050523513
              ]
            ]
          ]
        },
        pitchDeg: 35,
        azimuthDeg: 180,
        orientation: "S",
        areaPlanM2: 8,
        areaSlopedM2: 9.766,
        vertexHeightsM: [
          3,
          5.80083015284,
          5.80083015284,
          3
        ]
      },
      {
        id: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71909480916,
                58.35045431971
              ],
              [
                26.71916306959,
                58.35045286427
              ],
              [
                26.71916999122,
                58.35054257485
              ],
              [
                26.71909896202,
                58.35050814606
              ],
              [
                26.71909480916,
                58.35045431971
              ]
            ]
          ]
        },
        pitchDeg: 35,
        azimuthDeg: 270,
        orientation: "W",
        areaPlanM2: 32,
        areaSlopedM2: 39.065,
        vertexHeightsM: [
          3,
          5.80083015284,
          5.80083015284,
          3,
          3
        ]
      },
      {
        id: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71916306959,
                58.35045286427
              ],
              [
                26.71923133003,
                58.35045140879
              ],
              [
                26.7192354831,
                58.35050523513
              ],
              [
                26.71916999122,
                58.35054257485
              ],
              [
                26.71916306959,
                58.35045286427
              ]
            ]
          ]
        },
        pitchDeg: 35,
        azimuthDeg: 90,
        orientation: "E",
        areaPlanM2: 32,
        areaSlopedM2: 39.065,
        vertexHeightsM: [
          5.80083015284,
          3,
          3,
          5.80083015284,
          5.80083015284
        ]
      }
    ],
    edges: [
      {
        id: "E1",
        type: "ridge",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.7190676003,
              58.35054475801
            ],
            [
              26.71916999122,
              58.35054257485
            ]
          ]
        },
        lengthM: 6,
        facetIds: [
          "F1",
          "F2"
        ]
      },
      {
        id: "E2",
        type: "ridge",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71916999122,
              58.35054257485
            ],
            [
              26.71923825182,
              58.35054111936
            ]
          ]
        },
        lengthM: 4,
        facetIds: [
          "F1",
          "F3"
        ]
      },
      {
        id: "E3",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71923825182,
              58.35054111936
            ],
            [
              26.71924102055,
              58.35057700359
            ]
          ]
        },
        lengthM: 4.883,
        facetIds: [
          "F1"
        ],
        overhangM: 0.3
      },
      {
        id: "E4",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71924102055,
              58.35057700359
            ],
            [
              26.71907036886,
              58.35058064224
            ]
          ]
        },
        lengthM: 10,
        facetIds: [
          "F1"
        ],
        overhangM: 0.5
      },
      {
        id: "E5",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71907036886,
              58.35058064224
            ],
            [
              26.7190676003,
              58.35054475801
            ]
          ]
        },
        lengthM: 4.883,
        facetIds: [
          "F1"
        ],
        overhangM: 0.3
      },
      {
        id: "E6",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71906483175,
              58.35050887378
            ],
            [
              26.71909896202,
              58.35050814606
            ]
          ]
        },
        lengthM: 2,
        facetIds: [
          "F2"
        ],
        overhangM: 0.5
      },
      {
        id: "E7",
        type: "valley",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71909896202,
              58.35050814606
            ],
            [
              26.71916999122,
              58.35054257485
            ]
          ]
        },
        lengthM: 6.312,
        facetIds: [
          "F2",
          "F4"
        ]
      },
      {
        id: "E8",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.7190676003,
              58.35054475801
            ],
            [
              26.71906483175,
              58.35050887378
            ]
          ]
        },
        lengthM: 4.883,
        facetIds: [
          "F2"
        ],
        overhangM: 0.3
      },
      {
        id: "E9",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.7192354831,
              58.35050523513
            ],
            [
              26.71923825182,
              58.35054111936
            ]
          ]
        },
        lengthM: 4.883,
        facetIds: [
          "F3"
        ],
        overhangM: 0.3
      },
      {
        id: "E10",
        type: "valley",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71916999122,
              58.35054257485
            ],
            [
              26.7192354831,
              58.35050523513
            ]
          ]
        },
        lengthM: 6.312,
        facetIds: [
          "F3",
          "F5"
        ]
      },
      {
        id: "E11",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71909480916,
              58.35045431971
            ],
            [
              26.71916306959,
              58.35045286427
            ]
          ]
        },
        lengthM: 4.883,
        facetIds: [
          "F4"
        ],
        overhangM: 0.3
      },
      {
        id: "E12",
        type: "ridge",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71916306959,
              58.35045286427
            ],
            [
              26.71916999122,
              58.35054257485
            ]
          ]
        },
        lengthM: 10,
        facetIds: [
          "F4",
          "F5"
        ]
      },
      {
        id: "E13",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71909896202,
              58.35050814606
            ],
            [
              26.71909480916,
              58.35045431971
            ]
          ]
        },
        lengthM: 6,
        facetIds: [
          "F4"
        ],
        overhangM: 0.5
      },
      {
        id: "E14",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71916306959,
              58.35045286427
            ],
            [
              26.71923133003,
              58.35045140879
            ]
          ]
        },
        lengthM: 4.883,
        facetIds: [
          "F5"
        ],
        overhangM: 0.3
      },
      {
        id: "E15",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              26.71923133003,
              58.35045140879
            ],
            [
              26.7192354831,
              58.35050523513
            ]
          ]
        },
        lengthM: 6,
        facetIds: [
          "F5"
        ],
        overhangM: 0.5
      }
    ],
    obstacles: [],
    totals: {
      facetCount: 5,
      areaPlanM2: 128,
      areaSlopedM2: 156.259,
      edgeLengthsM: {
        ridge: 20,
        hip: 0,
        valley: 12.625,
        eave: 24,
        rake: 29.299,
        wall: 0
      }
    },
    drainage: {
      gutterLengthM: 24,
      gutterRuns: [
        {
          id: "G1",
          edgeIds: [
            "E4"
          ],
          lengthM: 10,
          closedLoop: false,
          downpipes: 1
        },
        {
          id: "G2",
          edgeIds: [
            "E6",
            "E13"
          ],
          lengthM: 8,
          closedLoop: false,
          downpipes: 1
        },
        {
          id: "G3",
          edgeIds: [
            "E15"
          ],
          lengthM: 6,
          closedLoop: false,
          downpipes: 1
        }
      ],
      insideCorners: 1,
      outsideCorners: 0,
      endCaps: 6,
      outlets: 3,
      downpipes: 3,
      downpipeLengthM: 9,
      rules: {
        maxGutterPerDownpipeM: 10,
        defaultEaveHeightM: 3
      }
    },
    warnings: []
  },
  layout: {
    id: "8cfb1fc2-2d5f-49c0-b373-bbbf7f1e55b4",
    createdAt: "2026-11-20T10:00:05.000Z",
    productId: "roofit-nuclick-180",
    params: {
      productId: "roofit-nuclick-180",
      setbacks: {
        eaveM: 0.3,
        ridgeM: 0.3,
        rakeM: 0.3,
        hipValleyM: 0.3,
        obstacleM: 0.3
      },
      mounting: "along_slope",
      includeFacetIds: null,
      minFacetAreaM2: 4
    },
    panels: [
      {
        id: "P1",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71907069069,
                58.35051176823
              ],
              [
                26.71907872837,
                58.35051159686
              ],
              [
                26.71907989123,
                58.35052666896
              ],
              [
                26.71907185354,
                58.35052684034
              ],
              [
                26.71907069069,
                58.35051176823
              ]
            ]
          ]
        }
      },
      {
        id: "P2",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71907185354,
                58.35052684034
              ],
              [
                26.71907989123,
                58.35052666896
              ],
              [
                26.71908105408,
                58.35054174107
              ],
              [
                26.71907301639,
                58.35054191244
              ],
              [
                26.71907185354,
                58.35052684034
              ]
            ]
          ]
        }
      },
      {
        id: "P3",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71907872837,
                58.35051159686
              ],
              [
                26.71908676605,
                58.35051142548
              ],
              [
                26.71908792891,
                58.35052649759
              ],
              [
                26.71907989123,
                58.35052666896
              ],
              [
                26.71907872837,
                58.35051159686
              ]
            ]
          ]
        }
      },
      {
        id: "P4",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71907989123,
                58.35052666896
              ],
              [
                26.71908792891,
                58.35052649759
              ],
              [
                26.71908909177,
                58.35054156969
              ],
              [
                26.71908105408,
                58.35054174107
              ],
              [
                26.71907989123,
                58.35052666896
              ]
            ]
          ]
        }
      },
      {
        id: "P5",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71908676605,
                58.35051142548
              ],
              [
                26.71909480373,
                58.35051125411
              ],
              [
                26.71909596659,
                58.35052632621
              ],
              [
                26.71908792891,
                58.35052649759
              ],
              [
                26.71908676605,
                58.35051142548
              ]
            ]
          ]
        }
      },
      {
        id: "P6",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71908792891,
                58.35052649759
              ],
              [
                26.71909596659,
                58.35052632621
              ],
              [
                26.71909712945,
                58.35054139831
              ],
              [
                26.71908909177,
                58.35054156969
              ],
              [
                26.71908792891,
                58.35052649759
              ]
            ]
          ]
        }
      },
      {
        id: "P7",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71909596659,
                58.35052632621
              ],
              [
                26.71910400428,
                58.35052615483
              ],
              [
                26.71910516714,
                58.35054122694
              ],
              [
                26.71909712945,
                58.35054139831
              ],
              [
                26.71909596659,
                58.35052632621
              ]
            ]
          ]
        }
      },
      {
        id: "P8",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910400428,
                58.35052615483
              ],
              [
                26.71911204196,
                58.35052598346
              ],
              [
                26.71911320483,
                58.35054105556
              ],
              [
                26.71910516714,
                58.35054122694
              ],
              [
                26.71910400428,
                58.35052615483
              ]
            ]
          ]
        }
      },
      {
        id: "P9",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71911204196,
                58.35052598346
              ],
              [
                26.71912007964,
                58.35052581208
              ],
              [
                26.71912124251,
                58.35054088418
              ],
              [
                26.71911320483,
                58.35054105556
              ],
              [
                26.71911204196,
                58.35052598346
              ]
            ]
          ]
        }
      },
      {
        id: "P10",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71912007964,
                58.35052581208
              ],
              [
                26.71912811733,
                58.3505256407
              ],
              [
                26.7191292802,
                58.3505407128
              ],
              [
                26.71912124251,
                58.35054088418
              ],
              [
                26.71912007964,
                58.35052581208
              ]
            ]
          ]
        }
      },
      {
        id: "P11",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71920961021,
                58.35052390309
              ],
              [
                26.71921764789,
                58.3505237317
              ],
              [
                26.71921881081,
                58.35053880381
              ],
              [
                26.71921077312,
                58.35053897519
              ],
              [
                26.71920961021,
                58.35052390309
              ]
            ]
          ]
        }
      },
      {
        id: "P12",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71921764789,
                58.3505237317
              ],
              [
                26.71922568558,
                58.35052356032
              ],
              [
                26.71922684849,
                58.35053863242
              ],
              [
                26.71921881081,
                58.35053880381
              ],
              [
                26.71921764789,
                58.3505237317
              ]
            ]
          ]
        }
      },
      {
        id: "P13",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913447299,
                58.35052174734
              ],
              [
                26.71913414698,
                58.35051752197
              ],
              [
                26.71916281779,
                58.35051691065
              ],
              [
                26.7191631438,
                58.35052113602
              ],
              [
                26.71913447299,
                58.35052174734
              ]
            ]
          ]
        }
      },
      {
        id: "P14",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913414698,
                58.35051752197
              ],
              [
                26.71913382098,
                58.35051329661
              ],
              [
                26.71916249179,
                58.35051268528
              ],
              [
                26.71916281779,
                58.35051691065
              ],
              [
                26.71913414698,
                58.35051752197
              ]
            ]
          ]
        }
      },
      {
        id: "P15",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913382098,
                58.35051329661
              ],
              [
                26.71913349497,
                58.35050907124
              ],
              [
                26.71916216578,
                58.35050845992
              ],
              [
                26.71916249179,
                58.35051268528
              ],
              [
                26.71913382098,
                58.35051329661
              ]
            ]
          ]
        }
      },
      {
        id: "P16",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913349497,
                58.35050907124
              ],
              [
                26.71913316897,
                58.35050484587
              ],
              [
                26.71916183977,
                58.35050423455
              ],
              [
                26.71916216578,
                58.35050845992
              ],
              [
                26.71913349497,
                58.35050907124
              ]
            ]
          ]
        }
      },
      {
        id: "P17",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910449816,
                58.35050545718
              ],
              [
                26.71910417216,
                58.35050123181
              ],
              [
                26.71913284296,
                58.3505006205
              ],
              [
                26.71913316897,
                58.35050484587
              ],
              [
                26.71910449816,
                58.35050545718
              ]
            ]
          ]
        }
      },
      {
        id: "P18",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913316897,
                58.35050484587
              ],
              [
                26.71913284296,
                58.3505006205
              ],
              [
                26.71916151376,
                58.35050000918
              ],
              [
                26.71916183977,
                58.35050423455
              ],
              [
                26.71913316897,
                58.35050484587
              ]
            ]
          ]
        }
      },
      {
        id: "P19",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910417216,
                58.35050123181
              ],
              [
                26.71910384616,
                58.35049700645
              ],
              [
                26.71913251696,
                58.35049639513
              ],
              [
                26.71913284296,
                58.3505006205
              ],
              [
                26.71910417216,
                58.35050123181
              ]
            ]
          ]
        }
      },
      {
        id: "P20",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913284296,
                58.3505006205
              ],
              [
                26.71913251696,
                58.35049639513
              ],
              [
                26.71916118775,
                58.35049578381
              ],
              [
                26.71916151376,
                58.35050000918
              ],
              [
                26.71913284296,
                58.3505006205
              ]
            ]
          ]
        }
      },
      {
        id: "P21",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910384616,
                58.35049700645
              ],
              [
                26.71910352016,
                58.35049278108
              ],
              [
                26.71913219095,
                58.35049216976
              ],
              [
                26.71913251696,
                58.35049639513
              ],
              [
                26.71910384616,
                58.35049700645
              ]
            ]
          ]
        }
      },
      {
        id: "P22",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913251696,
                58.35049639513
              ],
              [
                26.71913219095,
                58.35049216976
              ],
              [
                26.71916086175,
                58.35049155844
              ],
              [
                26.71916118775,
                58.35049578381
              ],
              [
                26.71913251696,
                58.35049639513
              ]
            ]
          ]
        }
      },
      {
        id: "P23",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910352016,
                58.35049278108
              ],
              [
                26.71910319416,
                58.35048855571
              ],
              [
                26.71913186495,
                58.35048794439
              ],
              [
                26.71913219095,
                58.35049216976
              ],
              [
                26.71910352016,
                58.35049278108
              ]
            ]
          ]
        }
      },
      {
        id: "P24",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913219095,
                58.35049216976
              ],
              [
                26.71913186495,
                58.35048794439
              ],
              [
                26.71916053574,
                58.35048733307
              ],
              [
                26.71916086175,
                58.35049155844
              ],
              [
                26.71913219095,
                58.35049216976
              ]
            ]
          ]
        }
      },
      {
        id: "P25",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910319416,
                58.35048855571
              ],
              [
                26.71910286816,
                58.35048433034
              ],
              [
                26.71913153894,
                58.35048371903
              ],
              [
                26.71913186495,
                58.35048794439
              ],
              [
                26.71910319416,
                58.35048855571
              ]
            ]
          ]
        }
      },
      {
        id: "P26",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913186495,
                58.35048794439
              ],
              [
                26.71913153894,
                58.35048371903
              ],
              [
                26.71916020973,
                58.35048310771
              ],
              [
                26.71916053574,
                58.35048733307
              ],
              [
                26.71913186495,
                58.35048794439
              ]
            ]
          ]
        }
      },
      {
        id: "P27",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910286816,
                58.35048433034
              ],
              [
                26.71910254215,
                58.35048010497
              ],
              [
                26.71913121294,
                58.35047949366
              ],
              [
                26.71913153894,
                58.35048371903
              ],
              [
                26.71910286816,
                58.35048433034
              ]
            ]
          ]
        }
      },
      {
        id: "P28",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913153894,
                58.35048371903
              ],
              [
                26.71913121294,
                58.35047949366
              ],
              [
                26.71915988372,
                58.35047888234
              ],
              [
                26.71916020973,
                58.35048310771
              ],
              [
                26.71913153894,
                58.35048371903
              ]
            ]
          ]
        }
      },
      {
        id: "P29",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910254215,
                58.35048010497
              ],
              [
                26.71910221615,
                58.3504758796
              ],
              [
                26.71913088694,
                58.35047526829
              ],
              [
                26.71913121294,
                58.35047949366
              ],
              [
                26.71910254215,
                58.35048010497
              ]
            ]
          ]
        }
      },
      {
        id: "P30",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913121294,
                58.35047949366
              ],
              [
                26.71913088694,
                58.35047526829
              ],
              [
                26.71915955772,
                58.35047465697
              ],
              [
                26.71915988372,
                58.35047888234
              ],
              [
                26.71913121294,
                58.35047949366
              ]
            ]
          ]
        }
      },
      {
        id: "P31",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910221615,
                58.3504758796
              ],
              [
                26.71910189015,
                58.35047165423
              ],
              [
                26.71913056093,
                58.35047104292
              ],
              [
                26.71913088694,
                58.35047526829
              ],
              [
                26.71910221615,
                58.3504758796
              ]
            ]
          ]
        }
      },
      {
        id: "P32",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913088694,
                58.35047526829
              ],
              [
                26.71913056093,
                58.35047104292
              ],
              [
                26.71915923171,
                58.3504704316
              ],
              [
                26.71915955772,
                58.35047465697
              ],
              [
                26.71913088694,
                58.35047526829
              ]
            ]
          ]
        }
      },
      {
        id: "P33",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910189015,
                58.35047165423
              ],
              [
                26.71910156415,
                58.35046742887
              ],
              [
                26.71913023493,
                58.35046681755
              ],
              [
                26.71913056093,
                58.35047104292
              ],
              [
                26.71910189015,
                58.35047165423
              ]
            ]
          ]
        }
      },
      {
        id: "P34",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913056093,
                58.35047104292
              ],
              [
                26.71913023493,
                58.35046681755
              ],
              [
                26.7191589057,
                58.35046620623
              ],
              [
                26.71915923171,
                58.3504704316
              ],
              [
                26.71913056093,
                58.35047104292
              ]
            ]
          ]
        }
      },
      {
        id: "P35",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910156415,
                58.35046742887
              ],
              [
                26.71910123815,
                58.3504632035
              ],
              [
                26.71912990892,
                58.35046259218
              ],
              [
                26.71913023493,
                58.35046681755
              ],
              [
                26.71910156415,
                58.35046742887
              ]
            ]
          ]
        }
      },
      {
        id: "P36",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71913023493,
                58.35046681755
              ],
              [
                26.71912990892,
                58.35046259218
              ],
              [
                26.71915857969,
                58.35046198086
              ],
              [
                26.7191589057,
                58.35046620623
              ],
              [
                26.71913023493,
                58.35046681755
              ]
            ]
          ]
        }
      },
      {
        id: "P37",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71910123815,
                58.3504632035
              ],
              [
                26.71910091215,
                58.35045897813
              ],
              [
                26.71912958292,
                58.35045836682
              ],
              [
                26.71912990892,
                58.35046259218
              ],
              [
                26.71910123815,
                58.3504632035
              ]
            ]
          ]
        }
      },
      {
        id: "P38",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71912990892,
                58.35046259218
              ],
              [
                26.71912958292,
                58.35045836682
              ],
              [
                26.71915825369,
                58.35045775549
              ],
              [
                26.71915857969,
                58.35046198086
              ],
              [
                26.71912990892,
                58.35046259218
              ]
            ]
          ]
        }
      },
      {
        id: "P39",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71922592189,
                58.35045575642
              ],
              [
                26.7192262479,
                58.35045998179
              ],
              [
                26.71919757714,
                58.35046059312
              ],
              [
                26.71919725112,
                58.35045636776
              ],
              [
                26.71922592189,
                58.35045575642
              ]
            ]
          ]
        }
      },
      {
        id: "P40",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71919725112,
                58.35045636776
              ],
              [
                26.71919757714,
                58.35046059312
              ],
              [
                26.71916890637,
                58.35046120445
              ],
              [
                26.71916858036,
                58.35045697909
              ],
              [
                26.71919725112,
                58.35045636776
              ]
            ]
          ]
        }
      },
      {
        id: "P41",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7192262479,
                58.35045998179
              ],
              [
                26.71922657392,
                58.35046420716
              ],
              [
                26.71919790315,
                58.35046481849
              ],
              [
                26.71919757714,
                58.35046059312
              ],
              [
                26.7192262479,
                58.35045998179
              ]
            ]
          ]
        }
      },
      {
        id: "P42",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71919757714,
                58.35046059312
              ],
              [
                26.71919790315,
                58.35046481849
              ],
              [
                26.71916923238,
                58.35046542982
              ],
              [
                26.71916890637,
                58.35046120445
              ],
              [
                26.71919757714,
                58.35046059312
              ]
            ]
          ]
        }
      },
      {
        id: "P43",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71922657392,
                58.35046420716
              ],
              [
                26.71922689993,
                58.35046843253
              ],
              [
                26.71919822916,
                58.35046904386
              ],
              [
                26.71919790315,
                58.35046481849
              ],
              [
                26.71922657392,
                58.35046420716
              ]
            ]
          ]
        }
      },
      {
        id: "P44",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71919790315,
                58.35046481849
              ],
              [
                26.71919822916,
                58.35046904386
              ],
              [
                26.71916955838,
                58.35046965519
              ],
              [
                26.71916923238,
                58.35046542982
              ],
              [
                26.71919790315,
                58.35046481849
              ]
            ]
          ]
        }
      },
      {
        id: "P45",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71922689993,
                58.35046843253
              ],
              [
                26.71922722595,
                58.35047265789
              ],
              [
                26.71919855517,
                58.35047326923
              ],
              [
                26.71919822916,
                58.35046904386
              ],
              [
                26.71922689993,
                58.35046843253
              ]
            ]
          ]
        }
      },
      {
        id: "P46",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71919822916,
                58.35046904386
              ],
              [
                26.71919855517,
                58.35047326923
              ],
              [
                26.71916988439,
                58.35047388056
              ],
              [
                26.71916955838,
                58.35046965519
              ],
              [
                26.71919822916,
                58.35046904386
              ]
            ]
          ]
        }
      },
      {
        id: "P47",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71922722595,
                58.35047265789
              ],
              [
                26.71922755197,
                58.35047688326
              ],
              [
                26.71919888118,
                58.3504774946
              ],
              [
                26.71919855517,
                58.35047326923
              ],
              [
                26.71922722595,
                58.35047265789
              ]
            ]
          ]
        }
      },
      {
        id: "P48",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71919855517,
                58.35047326923
              ],
              [
                26.71919888118,
                58.3504774946
              ],
              [
                26.7191702104,
                58.35047810593
              ],
              [
                26.71916988439,
                58.35047388056
              ],
              [
                26.71919855517,
                58.35047326923
              ]
            ]
          ]
        }
      },
      {
        id: "P49",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71922755197,
                58.35047688326
              ],
              [
                26.71922787798,
                58.35048110863
              ],
              [
                26.7191992072,
                58.35048171997
              ],
              [
                26.71919888118,
                58.3504774946
              ],
              [
                26.71922755197,
                58.35047688326
              ]
            ]
          ]
        }
      },
      {
        id: "P50",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71919888118,
                58.3504774946
              ],
              [
                26.7191992072,
                58.35048171997
              ],
              [
                26.71917053641,
                58.3504823313
              ],
              [
                26.7191702104,
                58.35047810593
              ],
              [
                26.71919888118,
                58.3504774946
              ]
            ]
          ]
        }
      },
      {
        id: "P51",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71922787798,
                58.35048110863
              ],
              [
                26.719228204,
                58.350485334
              ],
              [
                26.71919953321,
                58.35048594533
              ],
              [
                26.7191992072,
                58.35048171997
              ],
              [
                26.71922787798,
                58.35048110863
              ]
            ]
          ]
        }
      },
      {
        id: "P52",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7191992072,
                58.35048171997
              ],
              [
                26.71919953321,
                58.35048594533
              ],
              [
                26.71917086242,
                58.35048655666
              ],
              [
                26.71917053641,
                58.3504823313
              ],
              [
                26.7191992072,
                58.35048171997
              ]
            ]
          ]
        }
      },
      {
        id: "P53",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.719228204,
                58.350485334
              ],
              [
                26.71922853001,
                58.35048955937
              ],
              [
                26.71919985922,
                58.3504901707
              ],
              [
                26.71919953321,
                58.35048594533
              ],
              [
                26.719228204,
                58.350485334
              ]
            ]
          ]
        }
      },
      {
        id: "P54",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71919953321,
                58.35048594533
              ],
              [
                26.71919985922,
                58.3504901707
              ],
              [
                26.71917118843,
                58.35049078203
              ],
              [
                26.71917086242,
                58.35048655666
              ],
              [
                26.71919953321,
                58.35048594533
              ]
            ]
          ]
        }
      },
      {
        id: "P55",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71922853001,
                58.35048955937
              ],
              [
                26.71922885603,
                58.35049378474
              ],
              [
                26.71920018523,
                58.35049439607
              ],
              [
                26.71919985922,
                58.3504901707
              ],
              [
                26.71922853001,
                58.35048955937
              ]
            ]
          ]
        }
      },
      {
        id: "P56",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71919985922,
                58.3504901707
              ],
              [
                26.71920018523,
                58.35049439607
              ],
              [
                26.71917151444,
                58.3504950074
              ],
              [
                26.71917118843,
                58.35049078203
              ],
              [
                26.71919985922,
                58.3504901707
              ]
            ]
          ]
        }
      },
      {
        id: "P57",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71922885603,
                58.35049378474
              ],
              [
                26.71922918204,
                58.3504980101
              ],
              [
                26.71920051125,
                58.35049862144
              ],
              [
                26.71920018523,
                58.35049439607
              ],
              [
                26.71922885603,
                58.35049378474
              ]
            ]
          ]
        }
      },
      {
        id: "P58",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71920018523,
                58.35049439607
              ],
              [
                26.71920051125,
                58.35049862144
              ],
              [
                26.71917184045,
                58.35049923277
              ],
              [
                26.71917151444,
                58.3504950074
              ],
              [
                26.71920018523,
                58.35049439607
              ]
            ]
          ]
        }
      },
      {
        id: "P59",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71922918204,
                58.3504980101
              ],
              [
                26.71922950806,
                58.35050223547
              ],
              [
                26.71920083726,
                58.35050284681
              ],
              [
                26.71920051125,
                58.35049862144
              ],
              [
                26.71922918204,
                58.3504980101
              ]
            ]
          ]
        }
      },
      {
        id: "P60",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71920051125,
                58.35049862144
              ],
              [
                26.71920083726,
                58.35050284681
              ],
              [
                26.71917216646,
                58.35050345814
              ],
              [
                26.71917184045,
                58.35049923277
              ],
              [
                26.71920051125,
                58.35049862144
              ]
            ]
          ]
        }
      },
      {
        id: "P61",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71920083726,
                58.35050284681
              ],
              [
                26.71920116327,
                58.35050707218
              ],
              [
                26.71917249247,
                58.35050768351
              ],
              [
                26.71917216646,
                58.35050345814
              ],
              [
                26.71920083726,
                58.35050284681
              ]
            ]
          ]
        }
      },
      {
        id: "P62",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71920116327,
                58.35050707218
              ],
              [
                26.71920148928,
                58.35051129754
              ],
              [
                26.71917281848,
                58.35051190887
              ],
              [
                26.71917249247,
                58.35050768351
              ],
              [
                26.71920116327,
                58.35050707218
              ]
            ]
          ]
        }
      },
      {
        id: "P63",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.71920148928,
                58.35051129754
              ],
              [
                26.7192018153,
                58.35051552291
              ],
              [
                26.71917314448,
                58.35051613424
              ],
              [
                26.71917281848,
                58.35051190887
              ],
              [
                26.71920148928,
                58.35051129754
              ]
            ]
          ]
        }
      },
      {
        id: "P64",
        facetId: "F5",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                26.7192018153,
                58.35051552291
              ],
              [
                26.71920214131,
                58.35051974828
              ],
              [
                26.71917347049,
                58.35052035961
              ],
              [
                26.71917314448,
                58.35051613424
              ],
              [
                26.7192018153,
                58.35051552291
              ]
            ]
          ]
        }
      }
    ],
    perFacet: [
      {
        facetId: "F1",
        included: false,
        panelCount: 0,
        kwp: 0,
        annualKwh: 0,
        excludedReason: "NORTH_FACING"
      },
      {
        facetId: "F2",
        included: true,
        panelCount: 10,
        kwp: 1.8,
        annualKwh: 1710,
        excludedReason: null
      },
      {
        facetId: "F3",
        included: true,
        panelCount: 2,
        kwp: 0.36,
        annualKwh: 342,
        excludedReason: null
      },
      {
        facetId: "F4",
        included: true,
        panelCount: 26,
        kwp: 4.68,
        annualKwh: 3556.8,
        excludedReason: null
      },
      {
        facetId: "F5",
        included: true,
        panelCount: 26,
        kwp: 4.68,
        annualKwh: 3556.8,
        excludedReason: null
      }
    ],
    totals: {
      panelCount: 64,
      kwp: 11.52,
      annualKwh: 9165.6,
      usableAreaM2: 61.825
    },
    production: {
      method: "simple",
      assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
    }
  }
};

// fixtures/requests/measured-pilliroo-11.json
var measured_pilliroo_11_default = {
  id: "435acb8b-8214-424d-a053-dd3ddaf5fb43",
  address: {
    id: "ads-3759881",
    label: "Pilliroo tn 11, Tammiste k\xFCla, Tori vald, P\xE4rnu maakond",
    lat: 58.365,
    lng: 24.572
  },
  buildingId: "ehr-121388566",
  contact: {
    name: "Mari Maasikas",
    email: "mari.maasikas@example.ee",
    phone: "+372 5555 0101"
  },
  notes: "Huvi p\xE4ikesepaneelide vastu, katus on 2023. aastast.",
  consent: {
    acceptedAt: "2026-11-20T09:10:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "measured",
  measurementError: null,
  salesStatus: "in_progress",
  internalNotes: "Demo: p\xE4ris LOD2 andmed.",
  createdAt: "2026-11-20T09:10:00.000Z",
  updatedAt: "2026-11-20T09:10:00.000Z",
  measurement: {
    id: "a7b8eb81-f791-493b-a3cc-1b85371e899a",
    measuredAt: "2026-11-20T10:00:00.000Z",
    source: {
      provider: "lod2-ee",
      quality: "high",
      capturedAt: null
    },
    building: {
      footprint: {
        type: "Polygon",
        coordinates: [
          [
            [
              24.57221643246,
              58.36547589484
            ],
            [
              24.57213111319,
              58.36551461655
            ],
            [
              24.5719880002,
              58.36542457252
            ],
            [
              24.57216758894,
              58.36534062441
            ],
            [
              24.57238348199,
              58.36547209311
            ],
            [
              24.57231902685,
              58.36550138349
            ],
            [
              24.57227881457,
              58.36547678242
            ],
            [
              24.57224387292,
              58.36549265188
            ],
            [
              24.57221643246,
              58.36547589484
            ]
          ]
        ]
      },
      eaveHeightM: 3.76,
      ridgeHeightM: 8.24,
      eaveHeightEstimated: false,
      overhangSource: "default"
    },
    facets: [
      {
        id: "F1",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57201106201,
                58.36541369467
              ],
              [
                24.57209738154,
                58.36537344217
              ],
              [
                24.57225995023,
                58.36547255719
              ],
              [
                24.57223127492,
                58.36548498663
              ],
              [
                24.57221643246,
                58.36547589484
              ],
              [
                24.57215451964,
                58.36550391671
              ],
              [
                24.57201106201,
                58.36541369467
              ]
            ]
          ]
        },
        pitchDeg: 22.794,
        azimuthDeg: 310.238,
        orientation: "NW",
        areaPlanM2: 93.028,
        areaSlopedM2: 100.908,
        vertexHeightsM: [
          5.4,
          8.24,
          8.24,
          7.33,
          7.33,
          5.32,
          5.4
        ]
      },
      {
        id: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57209738154,
                58.36537344217
              ],
              [
                24.57216758894,
                58.36534062441
              ],
              [
                24.57233257301,
                58.36544116511
              ],
              [
                24.57225995023,
                58.36547255719
              ],
              [
                24.57209738154,
                58.36537344217
              ]
            ]
          ]
        },
        pitchDeg: 22.957,
        azimuthDeg: 130.275,
        orientation: "SE",
        areaPlanM2: 80.747,
        areaSlopedM2: 87.692,
        vertexHeightsM: [
          8.24,
          5.91,
          5.91,
          8.24,
          8.24
        ]
      },
      {
        id: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57223127492,
                58.36548498663
              ],
              [
                24.57233257301,
                58.36544116511
              ],
              [
                24.57238348199,
                58.36547209311
              ],
              [
                24.57231902685,
                58.36550138349
              ],
              [
                24.57227881457,
                58.36547678242
              ],
              [
                24.57224387292,
                58.36549265188
              ],
              [
                24.57223127492,
                58.36548498663
              ]
            ]
          ]
        },
        pitchDeg: 0.985,
        azimuthDeg: 132.26,
        orientation: "FLAT",
        areaPlanM2: 25.941,
        areaSlopedM2: 25.945,
        vertexHeightsM: [
          3.9,
          3.77,
          3.77,
          3.86,
          3.86,
          3.9,
          3.9
        ]
      },
      {
        id: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.5719880002,
                58.36542457252
              ],
              [
                24.57201106201,
                58.36541369467
              ],
              [
                24.57215451964,
                58.36550391671
              ],
              [
                24.57213111319,
                58.36551461655
              ],
              [
                24.5719880002,
                58.36542457252
              ]
            ]
          ]
        },
        pitchDeg: 0.94,
        azimuthDeg: 240.609,
        orientation: "FLAT",
        areaPlanM2: 23.728,
        areaSlopedM2: 23.731,
        vertexHeightsM: [
          3.76,
          3.77,
          3.97,
          3.96,
          3.76
        ]
      }
    ],
    edges: [
      {
        id: "E1",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57201106201,
              58.36541369467
            ],
            [
              24.57209738154,
              58.36537344217
            ]
          ]
        },
        lengthM: 7.327,
        facetIds: [
          "F1"
        ],
        overhangM: 0.3
      },
      {
        id: "E2",
        type: "ridge",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57209738154,
              58.36537344217
            ],
            [
              24.57225995023,
              58.36547255719
            ]
          ]
        },
        lengthM: 14.574,
        facetIds: [
          "F1",
          "F2"
        ]
      },
      {
        id: "E3",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57225995023,
              58.36547255719
            ],
            [
              24.57223127492,
              58.36548498663
            ]
          ]
        },
        lengthM: 2.358,
        facetIds: [
          "F1"
        ],
        overhangM: 0.3
      },
      {
        id: "E4",
        type: "wall",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57223127492,
              58.36548498663
            ],
            [
              24.57221643246,
              58.36547589484
            ]
          ]
        },
        lengthM: 1.334,
        facetIds: [
          "F1"
        ]
      },
      {
        id: "E5",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57221643246,
              58.36547589484
            ],
            [
              24.57215451964,
              58.36550391671
            ]
          ]
        },
        lengthM: 5.188,
        facetIds: [
          "F1"
        ],
        overhangM: 0.3
      },
      {
        id: "E6",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57215451964,
              58.36550391671
            ],
            [
              24.57201106201,
              58.36541369467
            ]
          ]
        },
        lengthM: 13.095,
        facetIds: [
          "F1"
        ],
        overhangM: 0.5
      },
      {
        id: "E7",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57209738154,
              58.36537344217
            ],
            [
              24.57216758894,
              58.36534062441
            ]
          ]
        },
        lengthM: 5.973,
        facetIds: [
          "F2"
        ],
        overhangM: 0.3
      },
      {
        id: "E8",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57216758894,
              58.36534062441
            ],
            [
              24.57233257301,
              58.36544116511
            ]
          ]
        },
        lengthM: 14.786,
        facetIds: [
          "F2"
        ],
        overhangM: 0.5
      },
      {
        id: "E9",
        type: "rake",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57233257301,
              58.36544116511
            ],
            [
              24.57225995023,
              58.36547255719
            ]
          ]
        },
        lengthM: 5.977,
        facetIds: [
          "F2"
        ],
        overhangM: 0.3
      },
      {
        id: "E10",
        type: "wall",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57223127492,
              58.36548498663
            ],
            [
              24.57233257301,
              58.36544116511
            ]
          ]
        },
        lengthM: 7.68,
        facetIds: [
          "F3"
        ]
      },
      {
        id: "E11",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57233257301,
              58.36544116511
            ],
            [
              24.57238348199,
              58.36547209311
            ]
          ]
        },
        lengthM: 4.554,
        facetIds: [
          "F3"
        ],
        overhangM: 0.15
      },
      {
        id: "E12",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57238348199,
              58.36547209311
            ],
            [
              24.57231902685,
              58.36550138349
            ]
          ]
        },
        lengthM: 4.988,
        facetIds: [
          "F3"
        ],
        overhangM: 0.15
      },
      {
        id: "E13",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57231902685,
              58.36550138349
            ],
            [
              24.57227881457,
              58.36547678242
            ]
          ]
        },
        lengthM: 3.612,
        facetIds: [
          "F3"
        ],
        overhangM: 0.15
      },
      {
        id: "E14",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57227881457,
              58.36547678242
            ],
            [
              24.57224387292,
              58.36549265188
            ]
          ]
        },
        lengthM: 2.703,
        facetIds: [
          "F3"
        ],
        overhangM: 0.15
      },
      {
        id: "E15",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57224387292,
              58.36549265188
            ],
            [
              24.57223127492,
              58.36548498663
            ]
          ]
        },
        lengthM: 1.128,
        facetIds: [
          "F3"
        ],
        overhangM: 0.15
      },
      {
        id: "E16",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.5719880002,
              58.36542457252
            ],
            [
              24.57201106201,
              58.36541369467
            ]
          ]
        },
        lengthM: 1.814,
        facetIds: [
          "F4"
        ],
        overhangM: 0.15
      },
      {
        id: "E17",
        type: "wall",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57201106201,
              58.36541369467
            ],
            [
              24.57215451964,
              58.36550391671
            ]
          ]
        },
        lengthM: 13.096,
        facetIds: [
          "F4"
        ]
      },
      {
        id: "E18",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57215451964,
              58.36550391671
            ],
            [
              24.57213111319,
              58.36551461655
            ]
          ]
        },
        lengthM: 1.816,
        facetIds: [
          "F4"
        ],
        overhangM: 0.15
      },
      {
        id: "E19",
        type: "eave",
        line: {
          type: "LineString",
          coordinates: [
            [
              24.57213111319,
              58.36551461655
            ],
            [
              24.5719880002,
              58.36542457252
            ]
          ]
        },
        lengthM: 13.068,
        facetIds: [
          "F4"
        ],
        overhangM: 0.15
      }
    ],
    obstacles: [],
    totals: {
      facetCount: 4,
      areaPlanM2: 223.444,
      areaSlopedM2: 238.277,
      edgeLengthsM: {
        ridge: 14.574,
        hip: 0,
        valley: 0,
        eave: 61.565,
        rake: 26.822,
        wall: 22.111
      }
    },
    drainage: {
      gutterLengthM: 61.565,
      gutterRuns: [
        {
          id: "G1",
          edgeIds: [
            "E6"
          ],
          lengthM: 13.095,
          closedLoop: false,
          downpipes: 2
        },
        {
          id: "G2",
          edgeIds: [
            "E8",
            "E11",
            "E12",
            "E13",
            "E14",
            "E15"
          ],
          lengthM: 31.772,
          closedLoop: false,
          downpipes: 4
        },
        {
          id: "G3",
          edgeIds: [
            "E18",
            "E19",
            "E16"
          ],
          lengthM: 16.698,
          closedLoop: false,
          downpipes: 2
        }
      ],
      insideCorners: 1,
      outsideCorners: 5,
      endCaps: 6,
      outlets: 8,
      downpipes: 8,
      downpipeLengthM: 33.24,
      rules: {
        maxGutterPerDownpipeM: 10,
        defaultEaveHeightM: 3
      }
    },
    warnings: [
      {
        code: "FLAT_ROOF",
        message: "Tahk on lame (kalle alla 5\xB0). \xC4ravool v\xF5ib olla sisemine.",
        facetId: "F3"
      },
      {
        code: "FLAT_ROOF",
        message: "Tahk on lame (kalle alla 5\xB0). \xC4ravool v\xF5ib olla sisemine.",
        facetId: "F4"
      },
      {
        code: "OBSTACLES_UNKNOWN",
        message: "Andmeallikas ei anna takistusi (korstnad, katuseaknad). Need v\xF5ivad puududa."
      }
    ]
  },
  layout: {
    id: "e9be3a6d-d6c2-4f2b-a382-1c053bc9fe9d",
    createdAt: "2026-11-20T10:00:05.000Z",
    productId: "roofit-nuclick-180",
    params: {
      productId: "roofit-nuclick-180",
      setbacks: {
        eaveM: 0.3,
        ridgeM: 0.3,
        rakeM: 0.3,
        hipValleyM: 0.3,
        obstacleM: 0.3
      },
      mounting: "along_slope",
      includeFacetIds: null,
      minFacetAreaM2: 4
    },
    panels: [
      {
        id: "P1",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57216797729,
                58.36534603182
              ],
              [
                24.57217323199,
                58.36534923476
              ],
              [
                24.57214879173,
                58.36536030624
              ],
              [
                24.57214353704,
                58.3653571033
              ],
              [
                24.57216797729,
                58.36534603182
              ]
            ]
          ]
        }
      },
      {
        id: "P2",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57214353704,
                58.3653571033
              ],
              [
                24.57214879173,
                58.36536030624
              ],
              [
                24.57212435146,
                58.36537137772
              ],
              [
                24.57211909677,
                58.36536817478
              ],
              [
                24.57214353704,
                58.3653571033
              ]
            ]
          ]
        }
      },
      {
        id: "P3",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57217323199,
                58.36534923476
              ],
              [
                24.57217848669,
                58.3653524377
              ],
              [
                24.57215404643,
                58.36536350918
              ],
              [
                24.57214879173,
                58.36536030624
              ],
              [
                24.57217323199,
                58.36534923476
              ]
            ]
          ]
        }
      },
      {
        id: "P4",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57214879173,
                58.36536030624
              ],
              [
                24.57215404643,
                58.36536350918
              ],
              [
                24.57212960616,
                58.36537458067
              ],
              [
                24.57212435146,
                58.36537137772
              ],
              [
                24.57214879173,
                58.36536030624
              ]
            ]
          ]
        }
      },
      {
        id: "P5",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57217848669,
                58.3653524377
              ],
              [
                24.57218374139,
                58.36535564064
              ],
              [
                24.57215930113,
                58.36536671212
              ],
              [
                24.57215404643,
                58.36536350918
              ],
              [
                24.57217848669,
                58.3653524377
              ]
            ]
          ]
        }
      },
      {
        id: "P6",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57215404643,
                58.36536350918
              ],
              [
                24.57215930113,
                58.36536671212
              ],
              [
                24.57213486086,
                58.36537778361
              ],
              [
                24.57212960616,
                58.36537458067
              ],
              [
                24.57215404643,
                58.36536350918
              ]
            ]
          ]
        }
      },
      {
        id: "P7",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57218374139,
                58.36535564064
              ],
              [
                24.57218899609,
                58.36535884358
              ],
              [
                24.57216455583,
                58.36536991507
              ],
              [
                24.57215930113,
                58.36536671212
              ],
              [
                24.57218374139,
                58.36535564064
              ]
            ]
          ]
        }
      },
      {
        id: "P8",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57215930113,
                58.36536671212
              ],
              [
                24.57216455583,
                58.36536991507
              ],
              [
                24.57214011556,
                58.36538098655
              ],
              [
                24.57213486086,
                58.36537778361
              ],
              [
                24.57215930113,
                58.36536671212
              ]
            ]
          ]
        }
      },
      {
        id: "P9",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57218899609,
                58.36535884358
              ],
              [
                24.57219425079,
                58.36536204652
              ],
              [
                24.57216981054,
                58.36537311801
              ],
              [
                24.57216455583,
                58.36536991507
              ],
              [
                24.57218899609,
                58.36535884358
              ]
            ]
          ]
        }
      },
      {
        id: "P10",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57216455583,
                58.36536991507
              ],
              [
                24.57216981054,
                58.36537311801
              ],
              [
                24.57214537026,
                58.36538418949
              ],
              [
                24.57214011556,
                58.36538098655
              ],
              [
                24.57216455583,
                58.36536991507
              ]
            ]
          ]
        }
      },
      {
        id: "P11",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57219425079,
                58.36536204652
              ],
              [
                24.5721995055,
                58.36536524946
              ],
              [
                24.57217506524,
                58.36537632095
              ],
              [
                24.57216981054,
                58.36537311801
              ],
              [
                24.57219425079,
                58.36536204652
              ]
            ]
          ]
        }
      },
      {
        id: "P12",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57216981054,
                58.36537311801
              ],
              [
                24.57217506524,
                58.36537632095
              ],
              [
                24.57215062496,
                58.36538739243
              ],
              [
                24.57214537026,
                58.36538418949
              ],
              [
                24.57216981054,
                58.36537311801
              ]
            ]
          ]
        }
      },
      {
        id: "P13",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.5721995055,
                58.36536524946
              ],
              [
                24.5722047602,
                58.36536845239
              ],
              [
                24.57218031994,
                58.36537952389
              ],
              [
                24.57217506524,
                58.36537632095
              ],
              [
                24.5721995055,
                58.36536524946
              ]
            ]
          ]
        }
      },
      {
        id: "P14",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57217506524,
                58.36537632095
              ],
              [
                24.57218031994,
                58.36537952389
              ],
              [
                24.57215587967,
                58.36539059537
              ],
              [
                24.57215062496,
                58.36538739243
              ],
              [
                24.57217506524,
                58.36537632095
              ]
            ]
          ]
        }
      },
      {
        id: "P15",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.5722047602,
                58.36536845239
              ],
              [
                24.57221001491,
                58.36537165533
              ],
              [
                24.57218557465,
                58.36538272683
              ],
              [
                24.57218031994,
                58.36537952389
              ],
              [
                24.5722047602,
                58.36536845239
              ]
            ]
          ]
        }
      },
      {
        id: "P16",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57218031994,
                58.36537952389
              ],
              [
                24.57218557465,
                58.36538272683
              ],
              [
                24.57216113437,
                58.36539379832
              ],
              [
                24.57215587967,
                58.36539059537
              ],
              [
                24.57218031994,
                58.36537952389
              ]
            ]
          ]
        }
      },
      {
        id: "P17",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57221001491,
                58.36537165533
              ],
              [
                24.57221526961,
                58.36537485827
              ],
              [
                24.57219082935,
                58.36538592977
              ],
              [
                24.57218557465,
                58.36538272683
              ],
              [
                24.57221001491,
                58.36537165533
              ]
            ]
          ]
        }
      },
      {
        id: "P18",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57218557465,
                58.36538272683
              ],
              [
                24.57219082935,
                58.36538592977
              ],
              [
                24.57216638907,
                58.36539700126
              ],
              [
                24.57216113437,
                58.36539379832
              ],
              [
                24.57218557465,
                58.36538272683
              ]
            ]
          ]
        }
      },
      {
        id: "P19",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57221526961,
                58.36537485827
              ],
              [
                24.57222052432,
                58.36537806121
              ],
              [
                24.57219608406,
                58.36538913271
              ],
              [
                24.57219082935,
                58.36538592977
              ],
              [
                24.57221526961,
                58.36537485827
              ]
            ]
          ]
        }
      },
      {
        id: "P20",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57219082935,
                58.36538592977
              ],
              [
                24.57219608406,
                58.36538913271
              ],
              [
                24.57217164378,
                58.3654002042
              ],
              [
                24.57216638907,
                58.36539700126
              ],
              [
                24.57219082935,
                58.36538592977
              ]
            ]
          ]
        }
      },
      {
        id: "P21",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57222052432,
                58.36537806121
              ],
              [
                24.57222577903,
                58.36538126415
              ],
              [
                24.57220133877,
                58.36539233565
              ],
              [
                24.57219608406,
                58.36538913271
              ],
              [
                24.57222052432,
                58.36537806121
              ]
            ]
          ]
        }
      },
      {
        id: "P22",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57219608406,
                58.36538913271
              ],
              [
                24.57220133877,
                58.36539233565
              ],
              [
                24.57217689849,
                58.36540340714
              ],
              [
                24.57217164378,
                58.3654002042
              ],
              [
                24.57219608406,
                58.36538913271
              ]
            ]
          ]
        }
      },
      {
        id: "P23",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57222577903,
                58.36538126415
              ],
              [
                24.57223103374,
                58.36538446709
              ],
              [
                24.57220659347,
                58.36539553858
              ],
              [
                24.57220133877,
                58.36539233565
              ],
              [
                24.57222577903,
                58.36538126415
              ]
            ]
          ]
        }
      },
      {
        id: "P24",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57220133877,
                58.36539233565
              ],
              [
                24.57220659347,
                58.36539553858
              ],
              [
                24.57218215319,
                58.36540661008
              ],
              [
                24.57217689849,
                58.36540340714
              ],
              [
                24.57220133877,
                58.36539233565
              ]
            ]
          ]
        }
      },
      {
        id: "P25",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57223103374,
                58.36538446709
              ],
              [
                24.57223628845,
                58.36538767003
              ],
              [
                24.57221184818,
                58.36539874152
              ],
              [
                24.57220659347,
                58.36539553858
              ],
              [
                24.57223103374,
                58.36538446709
              ]
            ]
          ]
        }
      },
      {
        id: "P26",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57220659347,
                58.36539553858
              ],
              [
                24.57221184818,
                58.36539874152
              ],
              [
                24.5721874079,
                58.36540981302
              ],
              [
                24.57218215319,
                58.36540661008
              ],
              [
                24.57220659347,
                58.36539553858
              ]
            ]
          ]
        }
      },
      {
        id: "P27",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57223628845,
                58.36538767003
              ],
              [
                24.57224154316,
                58.36539087296
              ],
              [
                24.57221710289,
                58.36540194446
              ],
              [
                24.57221184818,
                58.36539874152
              ],
              [
                24.57223628845,
                58.36538767003
              ]
            ]
          ]
        }
      },
      {
        id: "P28",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57221184818,
                58.36539874152
              ],
              [
                24.57221710289,
                58.36540194446
              ],
              [
                24.57219266261,
                58.36541301596
              ],
              [
                24.5721874079,
                58.36540981302
              ],
              [
                24.57221184818,
                58.36539874152
              ]
            ]
          ]
        }
      },
      {
        id: "P29",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57224154316,
                58.36539087296
              ],
              [
                24.57224679787,
                58.3653940759
              ],
              [
                24.5722223576,
                58.3654051474
              ],
              [
                24.57221710289,
                58.36540194446
              ],
              [
                24.57224154316,
                58.36539087296
              ]
            ]
          ]
        }
      },
      {
        id: "P30",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57221710289,
                58.36540194446
              ],
              [
                24.5722223576,
                58.3654051474
              ],
              [
                24.57219791732,
                58.3654162189
              ],
              [
                24.57219266261,
                58.36541301596
              ],
              [
                24.57221710289,
                58.36540194446
              ]
            ]
          ]
        }
      },
      {
        id: "P31",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57224679787,
                58.3653940759
              ],
              [
                24.57225205258,
                58.36539727884
              ],
              [
                24.57222761232,
                58.36540835034
              ],
              [
                24.5722223576,
                58.3654051474
              ],
              [
                24.57224679787,
                58.3653940759
              ]
            ]
          ]
        }
      },
      {
        id: "P32",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.5722223576,
                58.3654051474
              ],
              [
                24.57222761232,
                58.36540835034
              ],
              [
                24.57220317204,
                58.36541942184
              ],
              [
                24.57219791732,
                58.3654162189
              ],
              [
                24.5722223576,
                58.3654051474
              ]
            ]
          ]
        }
      },
      {
        id: "P33",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57225205258,
                58.36539727884
              ],
              [
                24.5722573073,
                58.36540048177
              ],
              [
                24.57223286703,
                58.36541155328
              ],
              [
                24.57222761232,
                58.36540835034
              ],
              [
                24.57225205258,
                58.36539727884
              ]
            ]
          ]
        }
      },
      {
        id: "P34",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57222761232,
                58.36540835034
              ],
              [
                24.57223286703,
                58.36541155328
              ],
              [
                24.57220842675,
                58.36542262477
              ],
              [
                24.57220317204,
                58.36541942184
              ],
              [
                24.57222761232,
                58.36540835034
              ]
            ]
          ]
        }
      },
      {
        id: "P35",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.5722573073,
                58.36540048177
              ],
              [
                24.57226256201,
                58.36540368471
              ],
              [
                24.57223812174,
                58.36541475621
              ],
              [
                24.57223286703,
                58.36541155328
              ],
              [
                24.5722573073,
                58.36540048177
              ]
            ]
          ]
        }
      },
      {
        id: "P36",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57223286703,
                58.36541155328
              ],
              [
                24.57223812174,
                58.36541475621
              ],
              [
                24.57221368146,
                58.36542582771
              ],
              [
                24.57220842675,
                58.36542262477
              ],
              [
                24.57223286703,
                58.36541155328
              ]
            ]
          ]
        }
      },
      {
        id: "P37",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57226256201,
                58.36540368471
              ],
              [
                24.57226781673,
                58.36540688765
              ],
              [
                24.57224337646,
                58.36541795915
              ],
              [
                24.57223812174,
                58.36541475621
              ],
              [
                24.57226256201,
                58.36540368471
              ]
            ]
          ]
        }
      },
      {
        id: "P38",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57223812174,
                58.36541475621
              ],
              [
                24.57224337646,
                58.36541795915
              ],
              [
                24.57221893618,
                58.36542903065
              ],
              [
                24.57221368146,
                58.36542582771
              ],
              [
                24.57223812174,
                58.36541475621
              ]
            ]
          ]
        }
      },
      {
        id: "P39",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57226781673,
                58.36540688765
              ],
              [
                24.57227307144,
                58.36541009058
              ],
              [
                24.57224863117,
                58.36542116209
              ],
              [
                24.57224337646,
                58.36541795915
              ],
              [
                24.57226781673,
                58.36540688765
              ]
            ]
          ]
        }
      },
      {
        id: "P40",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57224337646,
                58.36541795915
              ],
              [
                24.57224863117,
                58.36542116209
              ],
              [
                24.57222419089,
                58.36543223359
              ],
              [
                24.57221893618,
                58.36542903065
              ],
              [
                24.57224337646,
                58.36541795915
              ]
            ]
          ]
        }
      },
      {
        id: "P41",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57227307144,
                58.36541009058
              ],
              [
                24.57227832616,
                58.36541329352
              ],
              [
                24.57225388589,
                58.36542436503
              ],
              [
                24.57224863117,
                58.36542116209
              ],
              [
                24.57227307144,
                58.36541009058
              ]
            ]
          ]
        }
      },
      {
        id: "P42",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57224863117,
                58.36542116209
              ],
              [
                24.57225388589,
                58.36542436503
              ],
              [
                24.57222944561,
                58.36543543653
              ],
              [
                24.57222419089,
                58.36543223359
              ],
              [
                24.57224863117,
                58.36542116209
              ]
            ]
          ]
        }
      },
      {
        id: "P43",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57227832616,
                58.36541329352
              ],
              [
                24.57228358088,
                58.36541649646
              ],
              [
                24.57225914061,
                58.36542756796
              ],
              [
                24.57225388589,
                58.36542436503
              ],
              [
                24.57227832616,
                58.36541329352
              ]
            ]
          ]
        }
      },
      {
        id: "P44",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57225388589,
                58.36542436503
              ],
              [
                24.57225914061,
                58.36542756796
              ],
              [
                24.57223470032,
                58.36543863947
              ],
              [
                24.57222944561,
                58.36543543653
              ],
              [
                24.57225388589,
                58.36542436503
              ]
            ]
          ]
        }
      },
      {
        id: "P45",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57228358088,
                58.36541649646
              ],
              [
                24.5722888356,
                58.36541969939
              ],
              [
                24.57226439533,
                58.3654307709
              ],
              [
                24.57225914061,
                58.36542756796
              ],
              [
                24.57228358088,
                58.36541649646
              ]
            ]
          ]
        }
      },
      {
        id: "P46",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57225914061,
                58.36542756796
              ],
              [
                24.57226439533,
                58.3654307709
              ],
              [
                24.57223995504,
                58.3654418424
              ],
              [
                24.57223470032,
                58.36543863947
              ],
              [
                24.57225914061,
                58.36542756796
              ]
            ]
          ]
        }
      },
      {
        id: "P47",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.5722888356,
                58.36541969939
              ],
              [
                24.57229409032,
                58.36542290233
              ],
              [
                24.57226965005,
                58.36543397384
              ],
              [
                24.57226439533,
                58.3654307709
              ],
              [
                24.5722888356,
                58.36541969939
              ]
            ]
          ]
        }
      },
      {
        id: "P48",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57226439533,
                58.3654307709
              ],
              [
                24.57226965005,
                58.36543397384
              ],
              [
                24.57224520976,
                58.36544504534
              ],
              [
                24.57223995504,
                58.3654418424
              ],
              [
                24.57226439533,
                58.3654307709
              ]
            ]
          ]
        }
      },
      {
        id: "P49",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57229409032,
                58.36542290233
              ],
              [
                24.57229934504,
                58.36542610526
              ],
              [
                24.57227490477,
                58.36543717677
              ],
              [
                24.57226965005,
                58.36543397384
              ],
              [
                24.57229409032,
                58.36542290233
              ]
            ]
          ]
        }
      },
      {
        id: "P50",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57226965005,
                58.36543397384
              ],
              [
                24.57227490477,
                58.36543717677
              ],
              [
                24.57225046448,
                58.36544824828
              ],
              [
                24.57224520976,
                58.36544504534
              ],
              [
                24.57226965005,
                58.36543397384
              ]
            ]
          ]
        }
      },
      {
        id: "P51",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57229934504,
                58.36542610526
              ],
              [
                24.57230459976,
                58.3654293082
              ],
              [
                24.57228015949,
                58.36544037971
              ],
              [
                24.57227490477,
                58.36543717677
              ],
              [
                24.57229934504,
                58.36542610526
              ]
            ]
          ]
        }
      },
      {
        id: "P52",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57227490477,
                58.36543717677
              ],
              [
                24.57228015949,
                58.36544037971
              ],
              [
                24.5722557192,
                58.36545145122
              ],
              [
                24.57225046448,
                58.36544824828
              ],
              [
                24.57227490477,
                58.36543717677
              ]
            ]
          ]
        }
      },
      {
        id: "P53",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57230459976,
                58.3654293082
              ],
              [
                24.57230985448,
                58.36543251113
              ],
              [
                24.57228541421,
                58.36544358265
              ],
              [
                24.57228015949,
                58.36544037971
              ],
              [
                24.57230459976,
                58.3654293082
              ]
            ]
          ]
        }
      },
      {
        id: "P54",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57228015949,
                58.36544037971
              ],
              [
                24.57228541421,
                58.36544358265
              ],
              [
                24.57226097393,
                58.36545465415
              ],
              [
                24.5722557192,
                58.36545145122
              ],
              [
                24.57228015949,
                58.36544037971
              ]
            ]
          ]
        }
      },
      {
        id: "P55",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57230985448,
                58.36543251113
              ],
              [
                24.57231510921,
                58.36543571407
              ],
              [
                24.57229066894,
                58.36544678558
              ],
              [
                24.57228541421,
                58.36544358265
              ],
              [
                24.57230985448,
                58.36543251113
              ]
            ]
          ]
        }
      },
      {
        id: "P56",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57228541421,
                58.36544358265
              ],
              [
                24.57229066894,
                58.36544678558
              ],
              [
                24.57226622865,
                58.36545785709
              ],
              [
                24.57226097393,
                58.36545465415
              ],
              [
                24.57228541421,
                58.36544358265
              ]
            ]
          ]
        }
      },
      {
        id: "P57",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57231510921,
                58.36543571407
              ],
              [
                24.57232036393,
                58.365438917
              ],
              [
                24.57229592366,
                58.36544998852
              ],
              [
                24.57229066894,
                58.36544678558
              ],
              [
                24.57231510921,
                58.36543571407
              ]
            ]
          ]
        }
      },
      {
        id: "P58",
        facetId: "F2",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57229066894,
                58.36544678558
              ],
              [
                24.57229592366,
                58.36544998852
              ],
              [
                24.57227148337,
                58.36546106003
              ],
              [
                24.57226622865,
                58.36545785709
              ],
              [
                24.57229066894,
                58.36544678558
              ]
            ]
          ]
        }
      },
      {
        id: "P59",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57232794351,
                58.36544667084
              ],
              [
                24.57233340617,
                58.36544977623
              ],
              [
                24.57230767571,
                58.36546227405
              ],
              [
                24.57230221305,
                58.36545916865
              ],
              [
                24.57232794351,
                58.36544667084
              ]
            ]
          ]
        }
      },
      {
        id: "P60",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57233340617,
                58.36544977623
              ],
              [
                24.57233886883,
                58.36545288162
              ],
              [
                24.57231313838,
                58.36546537944
              ],
              [
                24.57230767571,
                58.36546227405
              ],
              [
                24.57233340617,
                58.36544977623
              ]
            ]
          ]
        }
      },
      {
        id: "P61",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57233886883,
                58.36545288162
              ],
              [
                24.57234433149,
                58.36545598701
              ],
              [
                24.57231860104,
                58.36546848483
              ],
              [
                24.57231313838,
                58.36546537944
              ],
              [
                24.57233886883,
                58.36545288162
              ]
            ]
          ]
        }
      },
      {
        id: "P62",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57231313838,
                58.36546537944
              ],
              [
                24.57231860104,
                58.36546848483
              ],
              [
                24.57229287056,
                58.36548098264
              ],
              [
                24.5722874079,
                58.36547787725
              ],
              [
                24.57231313838,
                58.36546537944
              ]
            ]
          ]
        }
      },
      {
        id: "P63",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57234433149,
                58.36545598701
              ],
              [
                24.57234979416,
                58.3654590924
              ],
              [
                24.5723240637,
                58.36547159022
              ],
              [
                24.57231860104,
                58.36546848483
              ],
              [
                24.57234433149,
                58.36545598701
              ]
            ]
          ]
        }
      },
      {
        id: "P64",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57231860104,
                58.36546848483
              ],
              [
                24.5723240637,
                58.36547159022
              ],
              [
                24.57229833323,
                58.36548408803
              ],
              [
                24.57229287056,
                58.36548098264
              ],
              [
                24.57231860104,
                58.36546848483
              ]
            ]
          ]
        }
      },
      {
        id: "P65",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57234979416,
                58.3654590924
              ],
              [
                24.57235525682,
                58.36546219779
              ],
              [
                24.57232952636,
                58.36547469561
              ],
              [
                24.5723240637,
                58.36547159022
              ],
              [
                24.57234979416,
                58.3654590924
              ]
            ]
          ]
        }
      },
      {
        id: "P66",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.5723240637,
                58.36547159022
              ],
              [
                24.57232952636,
                58.36547469561
              ],
              [
                24.57230379589,
                58.36548719343
              ],
              [
                24.57229833323,
                58.36548408803
              ],
              [
                24.5723240637,
                58.36547159022
              ]
            ]
          ]
        }
      },
      {
        id: "P67",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57235525682,
                58.36546219779
              ],
              [
                24.57236071949,
                58.36546530318
              ],
              [
                24.57233498903,
                58.365477801
              ],
              [
                24.57232952636,
                58.36547469561
              ],
              [
                24.57235525682,
                58.36546219779
              ]
            ]
          ]
        }
      },
      {
        id: "P68",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57232952636,
                58.36547469561
              ],
              [
                24.57233498903,
                58.365477801
              ],
              [
                24.57230925855,
                58.36549029882
              ],
              [
                24.57230379589,
                58.36548719343
              ],
              [
                24.57232952636,
                58.36547469561
              ]
            ]
          ]
        }
      },
      {
        id: "P69",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57236071949,
                58.36546530318
              ],
              [
                24.57236618215,
                58.36546840857
              ],
              [
                24.5723404517,
                58.36548090639
              ],
              [
                24.57233498903,
                58.365477801
              ],
              [
                24.57236071949,
                58.36546530318
              ]
            ]
          ]
        }
      },
      {
        id: "P70",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57233498903,
                58.365477801
              ],
              [
                24.5723404517,
                58.36548090639
              ],
              [
                24.57231472122,
                58.36549340421
              ],
              [
                24.57230925855,
                58.36549029882
              ],
              [
                24.57233498903,
                58.365477801
              ]
            ]
          ]
        }
      },
      {
        id: "P71",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57236618215,
                58.36546840857
              ],
              [
                24.57237164482,
                58.36547151396
              ],
              [
                24.57234591436,
                58.36548401178
              ],
              [
                24.5723404517,
                58.36548090639
              ],
              [
                24.57236618215,
                58.36546840857
              ]
            ]
          ]
        }
      },
      {
        id: "P72",
        facetId: "F3",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.5723404517,
                58.36548090639
              ],
              [
                24.57234591436,
                58.36548401178
              ],
              [
                24.57232018389,
                58.3654965096
              ],
              [
                24.57231472122,
                58.36549340421
              ],
              [
                24.5723404517,
                58.36548090639
              ]
            ]
          ]
        }
      },
      {
        id: "P73",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57209215313,
                58.3654854413
              ],
              [
                24.57209604272,
                58.36548173918
              ],
              [
                24.57212671793,
                58.36549063814
              ],
              [
                24.57212282835,
                58.36549434026
              ],
              [
                24.57209215313,
                58.3654854413
              ]
            ]
          ]
        }
      },
      {
        id: "P74",
        facetId: "F4",
        polygon: {
          type: "Polygon",
          coordinates: [
            [
              [
                24.57201957554,
                58.36544023381
              ],
              [
                24.57202346513,
                58.36543653169
              ],
              [
                24.57205414029,
                58.36544543067
              ],
              [
                24.5720502507,
                58.36544913278
              ],
              [
                24.57201957554,
                58.36544023381
              ]
            ]
          ]
        }
      }
    ],
    perFacet: [
      {
        facetId: "F1",
        included: false,
        panelCount: 0,
        kwp: 0,
        annualKwh: 0,
        excludedReason: "NORTH_FACING"
      },
      {
        facetId: "F2",
        included: true,
        panelCount: 58,
        kwp: 10.44,
        annualKwh: 9048.386,
        excludedReason: null
      },
      {
        facetId: "F3",
        included: true,
        panelCount: 14,
        kwp: 2.52,
        annualKwh: 2095.362,
        excludedReason: null
      },
      {
        facetId: "F4",
        included: true,
        panelCount: 2,
        kwp: 0.36,
        annualKwh: 299.254,
        excludedReason: null
      }
    ],
    totals: {
      panelCount: 74,
      kwp: 13.32,
      annualKwh: 11443.002,
      usableAreaM2: 71.486
    },
    production: {
      method: "simple",
      assumptions: "Lihtne hinnang (\xA73.5): 950 kWh/kWp l\xF5unasuunal 30\u201340\xB0 kaldega, korrutatud suuna- ja kaldeteguriga [vaikimisi, ligikaudne]. Varjutust ja kadusid eraldi ei arvestata. T\xE4psem hinnang: PVGIS."
    }
  }
};

// fixtures/requests/measuring.json
var measuring_default = {
  id: "9ca74650-66ab-4672-9dbd-40af8bb6a430",
  address: {
    id: "fixture-addr-2",
    label: "Kase tn 12, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.718
  },
  buildingId: "fixture-bld-hip-12x8-25",
  contact: {
    name: "M\xE4rt Kuusk",
    email: "mart.kuusk@example.ee",
    phone: null
  },
  notes: null,
  consent: {
    acceptedAt: "2026-11-21T09:17:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "measuring",
  measurementError: null,
  salesStatus: "new",
  internalNotes: null,
  createdAt: "2026-11-21T09:17:00.000Z",
  updatedAt: "2026-11-21T09:17:00.000Z",
  measurement: null,
  layout: null
};

// fixtures/requests/needs-manual-review.json
var needs_manual_review_default = {
  id: "ba73ac2a-7fc6-4788-a3d9-4b1fb6addbc6",
  address: {
    id: "fixture-addr-x2",
    label: "Tamme pst 10, Tallinn, Harju maakond",
    lat: 58.353,
    lng: 26.727
  },
  buildingId: null,
  contact: {
    name: "Eva Remmel",
    email: "eva.remmel@example.ee",
    phone: "+372 5555 0109"
  },
  notes: null,
  consent: {
    acceptedAt: "2026-11-14T09:18:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "needs_manual_review",
  measurementError: {
    code: "NO_ROOF_DATA",
    message: "Hoone kohta puuduvad katuse 3D-andmed."
  },
  salesStatus: "new",
  internalNotes: null,
  createdAt: "2026-11-14T09:18:00.000Z",
  updatedAt: "2026-11-14T09:18:00.000Z",
  measurement: null,
  layout: null
};

// fixtures/requests/queued.json
var queued_default = {
  id: "3f30e55c-9687-414a-8618-4349822445d7",
  address: {
    id: "fixture-addr-1",
    label: "Tamme tn 5, Tartu linn, Tartu maakond",
    lat: 58.351,
    lng: 26.716
  },
  buildingId: "fixture-bld-gable-10x8-30",
  contact: {
    name: "Tiina Paju",
    email: "tiina.paju@example.ee",
    phone: "+372 5555 0107"
  },
  notes: null,
  consent: {
    acceptedAt: "2026-11-21T09:16:00.000Z",
    textVersion: "privacy-2026-11"
  },
  measurementStatus: "queued",
  measurementError: null,
  salesStatus: "new",
  internalNotes: null,
  createdAt: "2026-11-21T09:16:00.000Z",
  updatedAt: "2026-11-21T09:16:00.000Z",
  measurement: null,
  layout: null
};

// fixtures/staff.json
var staff_default = [
  {
    id: "21d6b74b-c9dc-46e9-ab2d-5fed58a61906",
    email: "admin@roofit.test",
    name: "Testi Admin",
    role: "admin"
  },
  {
    id: "a170fca4-1f90-4dee-9304-dfefc5c69d0a",
    email: "myyk@roofit.test",
    name: "Testi M\xFC\xFCk",
    role: "sales"
  }
];

// src/mocks/data.ts
var products = products_default;
var staff = staff_default;
var addresses = addresses_default;
var buildings = buildings_default;
var addressRoofs = address_roofs_default;
var requestTokens = request_tokens_default;
var measurements = {
  "gable-10x8-30": gable_10x8_30_default2,
  "hip-12x8-25": hip_12x8_25_default2,
  "l-shape-valley": l_shape_valley_default2,
  "flat-15x10": flat_15x10_default2,
  "gable-chimney": gable_chimney_default2,
  "pilliroo-11": pilliroo_11_default2
};
var layouts = {
  "gable-10x8-30": gable_10x8_30_default,
  "hip-12x8-25": hip_12x8_25_default,
  "l-shape-valley": l_shape_valley_default,
  "flat-15x10": flat_15x10_default,
  "gable-chimney": gable_chimney_default,
  "pilliroo-11": pilliroo_11_default
};
var seedRequests = [
  queued_default,
  measuring_default,
  measured_pilliroo_11_default,
  measured_gable_10x8_30_default,
  measured_hip_12x8_25_default,
  measured_l_shape_valley_default,
  measured_flat_15x10_default,
  measured_gable_chimney_default,
  needs_manual_review_default,
  failed_default
];
var refinements = {
  "pilliroo-11": pilliroo_11_default3
};

// src/mocks/scenario.ts
var SCENARIOS = ["happy", "needs_manual", "failed", "slow", "empty", "errors"];
var SCENARIO_HEADER = "x-mock-scenario";
var SCENARIO_COOKIE = "mock_scenario";
function scenarioOf(request, cookies) {
  const raw = request.headers.get(SCENARIO_HEADER) ?? cookies[SCENARIO_COOKIE] ?? "happy";
  return SCENARIOS.includes(raw) ? raw : "happy";
}

// fixtures/facades/pilliroo-11.json
var pilliroo_11_default4 = {
  summary: "Hele krohvitud maja tumehalli katusega; kagu- ja edelaseinal on n\xE4ha aknad ja uks.",
  confidence: 0.62,
  note: "Kaks seina neljast on m\xF5\xF5detud fotode nurkade j\xE4rgi, \xFClej\xE4\xE4nud on hinnang.",
  wallColor: "#e6e1d6",
  roofColor: "#4a4d52",
  eaveOverhangM: 0.35,
  eaves: [],
  shelters: [],
  photoCount: 2,
  walls: [
    {
      id: "SE-1",
      start: [
        24.57216758894,
        58.36534062441
      ],
      end: [
        24.57238348199,
        58.36547209311
      ],
      lengthM: 19.3,
      heightM: 3.76,
      facingDeg: 131,
      openings: [
        {
          kind: "window",
          centerAlong: 0.2,
          width: 0.08,
          sill: 0.25,
          height: 0.35
        },
        {
          kind: "door",
          centerAlong: 0.45,
          width: 0.06,
          sill: 0,
          height: 0.6
        },
        {
          kind: "window",
          centerAlong: 0.75,
          width: 0.1,
          sill: 0.25,
          height: 0.35
        }
      ],
      accuracy: "measured",
      sources: [
        "oblique"
      ]
    },
    {
      id: "SW-4",
      start: [
        24.5719880002,
        58.36542457252
      ],
      end: [
        24.57216758894,
        58.36534062441
      ],
      lengthM: 14.1,
      heightM: 3.76,
      facingDeg: 222,
      openings: [
        {
          kind: "window",
          centerAlong: 0.3,
          width: 0.12,
          sill: 0.25,
          height: 0.35
        },
        {
          kind: "window",
          centerAlong: 0.7,
          width: 0.12,
          sill: 0.25,
          height: 0.35
        }
      ],
      accuracy: "measured",
      sources: [
        "customer",
        "oblique"
      ]
    }
  ]
};

// src/mocks/facade.ts
var pilliroo = pilliroo_11_default4;
var byRequest = /* @__PURE__ */ new Map();
var pillirooRequestId = "";
function resetFacades(pillirooId) {
  byRequest = /* @__PURE__ */ new Map();
  pillirooRequestId = pillirooId;
}
function facadeOf(requestId) {
  const saved = byRequest.get(requestId);
  return saved ? structuredClone(saved) : void 0;
}
function readFacade(requestId, photoCount) {
  const reading = requestId === pillirooRequestId ? structuredClone(pilliroo) : {
    summary: "Fassaadi esialgne hinnang fotode j\xE4rgi.",
    confidence: 0.3,
    note: "Seinte nurki fotodel ei leitud, avad on hinnangulised.",
    wallColor: "#dedbd2",
    roofColor: "#6a6e72",
    eaveOverhangM: 0,
    eaves: [],
    shelters: [],
    photoCount,
    walls: []
  };
  byRequest.set(requestId, reading);
  return structuredClone(reading);
}

// fixtures/oblique/pilliroo-11.json
var pilliroo_11_default5 = {
  fetchedAt: "2026-11-21T10:30:00.000Z",
  attribution: "Maa- ja Ruumiamet",
  licenceUrl: "https://geoportaal.maaruum.ee/avaandmete-litsents",
  walls: [
    {
      id: "SE-1",
      facingDeg: 131,
      line: {
        type: "LineString",
        coordinates: [
          [
            24.57216758894,
            58.36534062441
          ],
          [
            24.57238348199,
            58.36547209311
          ]
        ]
      },
      photoIds: [
        "0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a01"
      ]
    },
    {
      id: "SW-4",
      facingDeg: 222,
      line: {
        type: "LineString",
        coordinates: [
          [
            24.5719880002,
            58.36542457252
          ],
          [
            24.57216758894,
            58.36534062441
          ]
        ]
      },
      photoIds: [
        "0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a02"
      ]
    }
  ],
  items: [
    {
      id: "0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a01",
      sourceId: "8313227",
      takenOn: "2024-05-03",
      credit: "Kaldaerofoto 2024-05-03, Maa- ja Ruumiamet",
      direction: "k1",
      viewAzimuthDeg: 303,
      flightAltitudeM: 1250,
      walls: [
        {
          wallId: "SE-1",
          rank: 0,
          viewAngleDeg: 8,
          warnings: []
        }
      ],
      crop: {
        widthPx: 640,
        heightPx: 480
      },
      pose: {
        source: "corners",
        focalPx: 18900,
        edgeDistancePx: 4.6
      },
      outline: {
        rings: [
          [
            [
              108,
              248
            ],
            [
              568,
              248
            ],
            [
              340,
              108
            ]
          ],
          [
            [
              340,
              108
            ],
            [
              568,
              248
            ],
            [
              578,
              238
            ],
            [
              350,
              100
            ]
          ]
        ],
        points: [
          {
            id: "v1",
            x: 108,
            y: 248
          },
          {
            id: "v2",
            x: 568,
            y: 248
          },
          {
            id: "v3",
            x: 340,
            y: 108
          },
          {
            id: "v4",
            x: 578,
            y: 238
          },
          {
            id: "v5",
            x: 350,
            y: 100
          }
        ]
      }
    },
    {
      id: "0b6f3e52-6a3c-4f0e-9a51-6c2d1e8f4a02",
      sourceId: "8315294",
      takenOn: "2024-05-03",
      credit: "Kaldaerofoto 2024-05-03, Maa- ja Ruumiamet",
      direction: "k1",
      viewAzimuthDeg: 54,
      flightAltitudeM: 1250,
      walls: [
        {
          wallId: "SW-4",
          rank: 0,
          viewAngleDeg: 12,
          warnings: []
        }
      ],
      crop: null,
      pose: null,
      outline: null
    }
  ]
};

// src/mocks/oblique.ts
var pilliroo2 = pilliroo_11_default5;
var byRequest2 = /* @__PURE__ */ new Map();
function resetOblique(pillirooRequestId2) {
  byRequest2 = /* @__PURE__ */ new Map([[pillirooRequestId2, structuredClone(pilliroo2)]]);
}
var EMPTY_OBLIQUE = {
  fetchedAt: null,
  attribution: pilliroo2.attribution,
  licenceUrl: pilliroo2.licenceUrl,
  walls: [],
  items: []
};
function obliqueOf(requestId) {
  return structuredClone(byRequest2.get(requestId) ?? EMPTY_OBLIQUE);
}
function obliqueCropPhoto(requestId, photoId) {
  const photo = byRequest2.get(requestId)?.items.find((p) => p.id === photoId);
  return photo?.crop ? photo : void 0;
}
function refreshOblique(requestId, now2) {
  const list = byRequest2.get(requestId) ?? structuredClone(EMPTY_OBLIQUE);
  byRequest2.set(requestId, { ...list, fetchedAt: now2.toISOString() });
}
function correctPose(requestId, photoId, body) {
  const list = byRequest2.get(requestId);
  const photo = list?.items.find((p) => p.id === photoId);
  if (!list || !photo) return { ok: false, status: 404 };
  if (!photo.crop || !photo.outline || !photo.pose) return { ok: false, status: 409 };
  const raw = body?.points;
  const errors = [];
  if (!Array.isArray(raw)) errors.push({ field: "points", message: "Vali v\xE4hemalt 4 katusenurka" });
  const points = Array.isArray(raw) ? raw : [];
  if (Array.isArray(raw) && (points.length < 4 || points.length > 12))
    errors.push({ field: "points", message: "Vali 4\u201312 katusenurka" });
  const known = new Map(photo.outline.points.map((p) => [p.id, p]));
  points.forEach((p, i) => {
    if (typeof p.pointId !== "string" || !known.has(p.pointId))
      errors.push({ field: `points[${i}].pointId`, message: "Tundmatu katusenurk" });
    if (typeof p.x !== "number" || typeof p.y !== "number" || !Number.isFinite(p.x) || !Number.isFinite(p.y))
      errors.push({ field: `points[${i}]`, message: "x ja y peavad olema arvud" });
  });
  if (errors.length > 0) return { ok: false, status: 422, errors };
  const pairs = points.map((p) => ({
    from: known.get(p.pointId),
    x: p.x,
    y: p.y
  }));
  const dx = pairs.reduce((s, p) => s + (p.x - p.from.x), 0) / pairs.length;
  const dy = pairs.reduce((s, p) => s + (p.y - p.from.y), 0) / pairs.length;
  const rms = Math.sqrt(
    pairs.reduce((s, p) => s + (p.from.x + dx - p.x) ** 2 + (p.from.y + dy - p.y) ** 2, 0) / pairs.length
  );
  const round2 = (v) => Math.round(v * 10) / 10;
  photo.outline = {
    rings: photo.outline.rings.map((ring) => ring.map(([x = 0, y = 0]) => [round2(x + dx), round2(y + dy)])),
    points: photo.outline.points.map((p) => ({ ...p, x: round2(p.x + dx), y: round2(p.y + dy) }))
  };
  photo.pose = { source: "admin", focalPx: photo.pose.focalPx, rmsPx: round2(rms) };
  return { ok: true, photo: structuredClone(photo) };
}

// src/mocks/sample-photo.ts
var SAMPLE_PHOTO = { widthPx: 640, heightPx: 480, sizeBytes: 9776 };
var SAMPLE_PHOTO_BASE64 = "/9j/2wBDAAkGBwgHBgkIBwgKCgkLDRYPDQwMDRsUFRAWIB0iIiAdHx8kKDQsJCYxJx8fLT0tMTU3Ojo6Iys/RD84QzQ5Ojf/2wBDAQoKCg0MDRoPDxo3JR8lNzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzc3Nzf/wAARCAHgAoADASIAAhEBAxEB/8QAHAABAQACAwEBAAAAAAAAAAAAAAEDBwQFBgII/8QAUBABAAAEAgIIDg8HBQEBAQAAAAECAxEEBQYSExQhMUFDc+IWFyJRYWVxdIKhoqOkwQcVJDM1RFJUZHKBkbGy0SMyQlNiktI2VWPh8DRF8f/EABoBAQADAQEBAAAAAAAAAAAAAAABAgMEBQb/xAAnEQEAAgEDAwUAAwEBAAAAAAAAAQIDERIxBDJRExQhQbEiM3FSkf/aAAwDAQACEQMRAD8A9rYso9N5qWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCWLKAliygJYsoCgCQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAFFECCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoAKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAoCEgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAALYstiwlLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBLFlsWBQEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEYwha8YQvG0LgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKKCUFAQUBBQEFAQUBBQEFAQUBBQEFAQUBBQEFAQUBBQEFAQUBB8Ua1Otr7FNCbUnjJN2Job8GRAg4WaZtgsqo7JjK0JYx/dkhuzTdyDwOeaWY3Mtalh74bDR3NWWPVTQ7MfVDxq2vFVq0mz3Wc/Ee/Kfrdi1dlmkGLoQoUsTPNXw9CpLVhLNHqoavBCLYmV5tgs1pbJg60Jow/ekjuTS92BW8Sm1ZhzRRdRBQEFAQUBBQEFAQUBBQEFAQUBBQEFAQUBBQEFAQUBBQEFAQUBQsWQAWLABYsAFiwAWLABYsAFiwAWLABYsAFiwAWLABYsAFiwAWLABYsAFiwAWLABZ0We6U4HKdalLNtjFQ4qSP7sf6o8H4kzEckRM8OTlVWnRp5hUrTyySS4upGaaaNoQhuPPZ7pvLJrUMolhNHejXnhuQ+rDh7sXks0zLE46pNGrUjCnUmjVjSlj1MJo8NnAuwnJPEN4xxzLNiMRWxVaatiKk1SpNvzTRvGLEly7Noy0v4/qRXD4irhq0tbD1J6dSXemljaMHzRj+/9SLHcHu8i03lm1aGcS6sd6GIkhueFD1w+57OjVp16ctWjPLUpzQvLNLG8ItI3djk+d47KKuthKvURjealNuyzfZ64Na5JjlnbHE8NwMOHxFPEbJscYx2OpGnNeHDDfdPkWlOBzbVpTR2vio8VPHcmj/THh/Fzcl+P9+VPU1ideGM105diFiyUAWLABYsAFiwAWLABYsAFiwAWLABYsAFiwAWLABYsAFiwAWLABYsAFiwAWLAooCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAjjY3FbV2C8mtstaWlv2tfhcp1mezSySYKeeaEssuLpxjNGNoQhuomfhMR8uycTMsyweWUNmxtaWnLwQ4Zu5DheYz/TijQ1qGUQlrVN6Nab9yHchw/h3Xg8ZjMRjq81fF1p6tWbfmmj/6ylskRwvXHM8vR59pni8frUcBrYXDx3Lwj1c0OzHg+z73l73fNy7GZmeW8REcM1b+D6kGN91uL+pBiuhL6HzcuDNR/j+pFjfdHjPqRYrg+h83Lg+rvT5DpXXymMtLEyRr4epaeaN+rhGO/GEeHe4Xlrstbi/qQTEzHCJiJ5bkyzM8HmlDZsFWlqS/xQ3ppe7DgcxpHB4zEYKvLXwlaelVl3ppYvd5BpzRr6tDN4Qo1N6FeWHUx7sOD8O42rkieWFscxw9m8pp3nGPynaO0K+xbLsmv1Es17att+EevF6qSeWpJLPTmlmkmheE0sbwjB1GkeBwWM2lt7Cwr/t4UpbzzS6sJt+O5GHWgZYtakxWflOG1a3ibRrDwHRhn3z/AMzT/wATowz75/5mn/i4GwUvk+OJsFL5Pji8r1r+Ze57bH/zH/jn9GGffP8AzNP/ABOjDPvn/maf+LgbBS+T44mwUvk+OJ61/Mntsf8AzH/j0uiukmb4/PsLhcXi9koz6+tLsUkL2kjGG7CF9+DYLy+huS5fLl+DzKXD2xcNf9przdeaXevbe7D1L0uni0U1tOurx+qmnqaVjTT4QUbuZBQEFAQUBBQEFAQUBBQEFAQUBBQEFABRAgoCCgIKAgoCCgIKAgoCCgIKAgoCCgIKAgrhZXXq4jbeyza2x4menLuWtLC1oGqXMHHzDH4XLsPGvja8lKnDhmjux7EIcMWvtINOMTi9ahlcJsNQ3o1I++Tf4/iibRCa1mz1+faTZfk0sZKk+zYm25Qpx3ftjwNeZtpDjs6qVNsTwkoyyxjJRk/dh2ezHsukmmjNNGaaMYxjG8Yx4WShxn1IsbXmW9aRD4uXS5dRdbl0uXBmr8X9SDFd91+L+pBjuC3LpcuDNQ4z6kWK77ocZ9SLHcFuXS5cFuy1+L+pBhuyV+L+pAHxculy4O3yTSHH5NP7nqa9CMeqoz7sse51o9x7alpJgs7lwMlK9LEy4unGajPv23d2EeGDWV2XDTRljPGWMYRhJGMIw4FotMfCk0iXYAPKfQAANl6H/wCncJ4f55ncOn0P/wBOYTw/zzO5e1i/rr/kPm8/9tv9n9QUXZIKAgoCCgIKAgoCCgIKAgoCCgIKAgoAKCUFAQUBBQEFAQUBBQEFAQUBBQEFAQUBBXUZ7pHl+SSe6amvXjDqaFPdmj3etDuomdCI1dtNGEsIxmjCEIbsYx4Hg8bphTyqGMo4GnLXr1cTPPLUjH9nCWO9Hc3955vP9KcwzqMZJ59hw19yhTjuR+tHh/DsOoxHF8nBla/htXH5ZswzDF5liI18bXnq1I70Zo7kOxCHBBxbpcuzaLdlw8ffOTiw3ZcPxnJxEsdy6XLgty6XLgzYiPvfJwYrsmI4vk4MVwW5dLlwZsPH3zk4sV2TD8ZycWK4Lculy4LdlxEfe+Tgw3ZcRxfJwBjuXS5cFuy4ePvnJxYbsuH4zk4g7MB5j3QAGxNBp5psihCaMYwlqzQl7ENyP4xi9A8toHjcNtCbB7NJDEwqRn2KMbRjLaG7Dr7z1T2MP9df8fO9R/bb/ZQUasUFAQUBBQEFAQUBBQEFAQUBBQEFAQUBRQSgoCCgIKAgoCCgIKAgoCCgIKAgoDrM7+Id+0/W5eNxmGwGHmxGMrSUaUu/NPG3/wDYvKaV6V4KnGShl9SXEYnD1IVoxhuyQjLfcjHh3+Br3Nc2xubYjZsfXmqTfwy70svYhDgZzeIXiky9ZpDp9Wr62HyaWNGnvRrzQ6uPchwfj3HialSepPNPUmmnnmjeaaaN4xi+BlNpnlrERHD6ZcRxXJwYGbE8VycELMY+RA+mXD8bycWBmw3G8nFIxj5ehybQzO821Z6eFjQox43EdRC3Yhvx+yCJmIHQOTgMBjMxrbDgcNVr1OtTljG3d6zZOWaB5Ll1p8zrz46tDi5epkh9kN374/Y9FTxMmGowoYDD0sNRhvS05YQTFbW4hWbVrzLxWA9jrEVYUquc4uTCU4SQhGnTtNPHsX3oeNydL9H8nynRKerluHhsmzSSxr1Oqnju9eO99lnpZ55p5taeaM0evGLqdPf9Ez98Sfim+OaxEzKKZN06RDVA+RVdnw/G8nFiZMNxvJxYUj6HyIH0y4jiuTgwM2J4rk4JGMfIgfTLh+N5OLAzYbjeTikdqA8x7oADgYyeenipJ6c0ZZ5YQjCaWNowjd6zR7T2th9XD5zLGvS3oV5YdXL3YcP4915HMPf4fVcV6OO0xWNHiZoib218y31gsZhsfh5cRg60lalNvTSR8UetHsM7ReV5rjcpxGz4CvNSm/ihvyzQ60YcLY+junOCzHVoZjq4TEx3NaMf2c8exHg7kfvdFbxPLmtjmOHrJp5ZLa80st42heNrx6yutzvd9r7fPafrdmupogokQUBBQEFAQUBBQEFAQUBBQEFAUUQIKAgoCCgIKAgoCCgIKAgoDDQxFLEbJsU2tsc8ac25GFpob8GV1GW4ihhKGZV8VVkpUpMbUjNPPG0IbzyOkfshTTa+HyOWMsu9HEzw3Y/Vl4O7H7lZtER8rRWZn4exzzP8vySlrY2tDZIwvJRk3Z5vs9cWstItMMwznWoyR2thI7mxU47s0P6o8Pc3nnq9ariKs1WvUnqVJ43mnnjeMY91jZWvMta0iHIw3G8nFhZcLxvJxYFV30PkQPpmxPFcnBx2fFcVycEjEPkQPp73IfY9xFSjLic3xdPDUatO8JKcdaeMI9neh43gG96n/wAOA73l/CCYjdaIRadtZlxMsynI8ltHLsDLUrQ4+t1U3dhGO99lnLrYutW3J54wh8mG5BhHRXFWrmtktYAaKDqtPv8ARM/fEn4u1dTp9/oifviT8WOftj/WuHuamHyMHQ5GG43k4sLLheN5OLAkfQ+RA+mbE8VycHHZ8VxXJwSMQ+RA+mbDcbycXHZ8LxvJxSO3HA9sv+Lyv+j2y/4vK/6cHo38PW9zi8/rnjge2X/F5X/R7Zf8Xlf9Ho38HucXn9fGY+/w+rBxWfHT69SSe1taSEbOM7axpWIeXkmJvMx5fQ+RKr0GR6RY3B7FRq1Jq+Ew88K0tKaO9GXghHg/BtHI9IMvzulrYOt+0hC89Gfcnl+zh7sGlcLxvJxY6NapQqy1aFSenUkjeWeSNowj2Ir1vMKWpEv0GNc6OeyFNJq4fPJYzy70MTJDdh9aHD3Yfc2DhcTQxlCWvhaslWlPC8s8kbwi2i0SxmsxyyisGFxNPE7LscJv2VWNOa8OGG+lDMKAgoCCgIKAgoCCgIKAgoAKIEFAQUBBQEFAQUBBXFx+LjhNr2k1tmry0t+1r33ROjkiuuzrO8vyWhsuPrwkjGHU04bs8/ch/wCgamjsHltI9NsvyjWoYaMMXi4bmpJHqZI/1TeqHieJ0k04zDNtehhYxwmEjuaskernh/VH1Q8byrO2Tw0rj8uzzrMsVmFaFTEVI2qftY05Y2khNNvxhB1t2bFcTyUrAzaLcughLkYXjuSmYLs2F47kpmAFuXQBbs+K4nkpXHZ8VxPJSgw3LoAt2+Kn/wAOA73k/CDQzfNT/wCHAd7yfhBanfCmTslhAdblBkpUKtb3uSMezwJjamX5VJsmbZhRw8LXhJrdVHuQ34/ZBS2SteZXrjtbiHw6r2QIRl0InvCMPdEm/wB1ws19kTL8DaTJ8BNiJ4y3hWrx1Ze7bfj4niM90rzfPZY08diIbBe8KNOXVkhH8Y/bGLC+Tf8AEQ3pj2fMy6a5dBRdyMLx3JTMF2bC8dyUzAC3LoAt2fFcTyUrjs+K4nkpQYbl0AW7PheO5KZx2fC8dyUwMNy6ALcugDkYrieSlYLs2K4nkpWAFuXQByMLx3JTMF2bC8dyUzAC3djk2d4/Ja+y4CvGSEY9VTjuyT92H/outEobf0c03y/NtShiowwmLjuas8eonj/TH1R8bt8j/wD0O/anqaJesyDTHF5FGlRqSQxGEnlhNPJGNpoR3rwj9kNyPiaRfyzmnht0ddkueZfndDZcBXhPGEOqpzbk8ndh6952TTVnogoIQUBBQEFAQUBBQEFAUASAAAAAAAAAAOp0iq06NLBVa08slOTGU5pppo2hLCF7xjFwNJdM8tyPWoyzbaxkOJpx3JY/1R4O5vtZ5npFmOfVq02Nrfspac0ZKMm5JJ9nDHsxUtaIXrWZeu0k9kWSTXw+Qywnm3o4mpDch9WXh7sfua7xWKr4yvPXxVaerVnjeaeeN4xYLl2U2mWkRELculy6FnIxcfeeSlYLs2L4nkpWC4Lculy4ORhI+/clMwXZsJx3JTMFwW5dLlwW7Pi4+88lK492fF8TyUoMNy6XLgt2/djnqYLAQpyxmjteTeh2INA3e4q+yJm1fC7WwUlLB06VC0J5Ya88bQhDfjueIiZi0TCJiJjSWxa1Clg6OzZjiqOFpQ/iqTwh+LzmZafZBl15cvo1MwrQ/i/dk++Pqg1ZjMbisdWjWxmIq16sf46k8Zo+NgumbWtzKIrWvEPWZv7IGe5jrSUq8uCox3NTDwtG31t/7rPL1Ks9WpNUqzzTzzRvGaaN4x+1juXRERC2rkYuPvPJSsF2bF8TyUrBcFuXS5cHIwkffuSmYLs2E47kpmC4Lculy4LdnxcfeeSlce7Pi+J5KUGG5dLlwW7PhI+/clM492fCcdyUwMNy6XLgty6XLg5GLj7zyUrBdmxfE8lKwXBbl0uXByMJH37kpmC7NhOO5KZguC3LpcuC3Z8XH3nkpXHuz4vieSlAwuKr4OvJXwtaelVkjeWeSa0YNh6N+yLLPqYfPpYSx3oYqnDcj9aWG93Yfc1rcumLTCs1iX6KoVqWIoy1qFSSpSnheWeSa8Iw7EWRofIdIsxyKtr4KtHY4xvPRn3ZJvs9cN1tLRrTTLc71aM821cZHc2GpNuTR/pjw9zfbReJZWpMPTALKgAAAAAAAAALYstiyBLFlsWBLFlsWBLFlsWBLFlsWBLOn0gyvMs0p7Bg832hRjC02x0NaebwtaFodyDubFhLW0fYrjGN4516Lz31J7F00mtq53bWhaPuTg/vbHsWV2QnfZrbpV9uvROey9KXt56Jz2xLOUxzfx00bYv5a6tY9KXt56JzzpS9vPROe2cMN9mu2Gs5/Yomn1dbPb6sLQ9x8H9756Uvbz0TntnBvsbYax6Uvbz0TnnSl7eeic9s4N9jbDWcnsUTSa2rnttaFo+4+D+989KXt56Jz2zg32NsNY9KXt56JzzpS9vPROe2cG+xthrHpS9vPROe+p/Yomn1dbPb6sLQ9x8H97Zgb7G2GselL289E550pe3nonPbODfY2w1j0pe3nonPfUnsUTSa2rnttaFo+4+D+9swN9jbDWPSl7eeic86Uvbz0TntnBvsbYax6Uvbz0TnnSl7eeic9s4N9jbDWc/sUTT6utnt9WFoe4+D+989KXt56Jz2zg32NsNY9KXt56JzzpS9vPROe2cG+xthrOT2KJpNbVz22tC0fcfB/e+elL289E57Zwb7G2GselL289E550pe3nonPbODfY2w1j0pe3nonPfU/sUTT6utnt9WFoe4+D+9swN9jbDWPSl7eeic86Uvbz0TntnBvsbYax6Uvbz0TnvqT2KJpNbVz22tC0fcfB/e2YG+xthrHpS9vPROedKXt56Jz2zg32NsNY9KXt56JzzpS9vPROe2cG+xthrOf2KJp9XWz2+rC0PcfB/e+elL289E57Zwb7G2GselL289E550pe3nonPbODfY2w1nJ7FE0mtq57bWhaPuPg/vfPSl7eeic9s4N9jbDWPSl7eeic86Uvbz0TntnBvsbYax6Uvbz0Tnvqf2KJp9XWz2+rC0PcfB/e2YG+xthrHpS9vPROexdKvt16Jz203Fs3w/y11ZZf46aNbdKvt16JzzpV2//a9F57ZNizbZDHfZ0uj+VZllVPYMZm+36EIWlhUw+rPL4WtG8O7B3NlsWWRyliy2LCEsWWxYEsWWxYEsWWxYEsWWxYAUEoKAgoCCgIKAgoCCgI5TjOS5uo+m+D7AHO3AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHFcp1+NxmHwOHmr4qpCnThwx4Y9aHXi6MExETMsM/0zODj84wGX3hicTJLPD+CXdm+6Dxuc6WYvGxmpYKM2GodeEerm7seD7HnYxjGMYxjGMY78YssnWxHxSHNNntsTpvQljbC4OpU7NSaEvihdwZ9NsdGPUYbDQh/VrR9by45Z6rLP2jWXqJNNsdCPV4bDRh/TrQ9bnYbTehNG2KwdSn2ac0JvFGzxIR1WWPs1ltTL84wGYWhhcTJNPH+CbqZvui5zTsIxhGEYRtGHC9Fk2leLwUZaeMjNiaG9eMerl7keH7XVj62J+LwmLNgDDgsZh8fh5a+FqQqU48MOCPWj1os7tiYmNYSgolKCgKKIEFAQUBBQEFAQUBBQEchgZ3P1H03w/YA524AADmYubAYPV2xHU176v70b27ndTWs24RNojlwxk2/lH83yZ/0Nv5R/N8mf9F/Sv4V9SvljGTb+UfzfJn/Q2/lH83yZ/wBD0r+D1K+WMZNv5R/N8mf9Db+UfzfJn/Q9K/g9SvljHMwk2AxmtteOvqW1v3oWv3e44alqzXlaLRPAAhIAAAAAAAAAAAAAAAAAADmYubAYPV2xHU176v70b27ndTWs24RNojlwxk2/lH83yZ/0Nv5R/N8mf9F/Sv4V9SvljGTb+UfzfJn/AENv5R/N8mf9D0r+D1K+WMZNv5R/N8mf9Db+UfzfJn/Q9K/g9SvljHMwk2AxmtteOvqW1v3oWv3e44alqzXlaLRPAAhIBGMIQvHcgDi5nmFDLMHPisTNaSXehDfmjwQh2Wq84zXEZtiY1sRNaWH7lOEdySH/ALhc3SzOps2zCMtOb3LRjGWlD5XXm+38HSObJkmfiOHFlybp0gAYsgAAAAAHOyfNcRlOKhWw815Y/v04x3J4f+4WzMtx9DMcJJicNNeSbfhHfljwwi1K7rRbOJsrx8Jak3uWtGEtSHBDrTfZ+Dq6bPNJ2zwmJbKFhG8Lw3h6q6CgKAJAAAAAAAAAAAAGZhZnPn+m2H7AHO3AAGLSr4r4fqZWLSr4r4fqb9P3sc/Y6AB3uIAAAB3+ivxrwPWysWivxrwPWyuDqO924OwAYNgAAAGPEV6eGw9XEV5tWlSkjPPNaMbSwheMdx0fRro9/uHmKn+LsNIfgDM+9Kv5ItHqWtMNKVizcHRro9/uHmKn+J0a6Pf7h5ip/i0+K75X9OG4OjXR7/cPMVP8To10e/3DzFT/ABafDfJ6cNwdGuj3+4eYqf4u8w9enicPSxFCbWpVZITyTWjC8sYXhHdaDbw0e+AMs70pfkgtW0ypesVdgAuzAAAAGLSr4r4fqZWLSr4r4fqb9P3sc/Y6AB3uIAAAB3+ivxrwPWysWivxrwPWyuDqO924OwAYNh0GmuYxwGTTU6cbVcTHY5exD+KP3bn2u/a69kDFRrZzJh4R6nD04Qt/VHdj4rM8k6VZ5bbaPMAORwgAAAAAAAAANkaG5hHHZRLJUjerh47HHsw4I/dufY75r7QLFRpZvPh4x6mvTjC39UN2Hiu2C9jpr78carx8wAN1lFAQUBBQEFAQUBBQEFARlY2Rz5/pvh+wBztgABi0q+K+H6mVi0q+K+H6m/T97HP2OgAd7iAAAAd/or8a8D1srFor8a8D1srg6jvduDsAGDYAAAB1+kPwBmfelX8kWj28NIfgDM+9Kv5ItHs7tsXAAzaAADeGj3wBlnelL8kGj28NHvgDLO9KX5IL05Z5eHYANWIAAAAxaVfFfD9TKxaVfFfD9Tfp+9jn7HQAO9xAAAAO/wBFfjXgetlYtFfjXgetlcHUd7twdgAwbDU2k1SNXP8AHTR4KsZfu3PU2y1Fn8NXPMwhH5xPHyosc3EOfqOIcABzOUAAAAAAAAAB2WjVSNLPsDNDhqwl+/c9barU2Qw1s7wEIfOJI+VBtp6XRdsr1QUdqxYsogSxZQEsWUBLFlASxZQEsWUBLFlASzI+H258/wBN8P2AMGwAAxaVfFfD9TKxaVfFfD9Tfp+9jn7HQAO9xAAAAO/0V+NeB62Vi0V+NeB62VwdR3u3B2ADBsAAAA6/SH4AzPvSr+SLR7eGkPwBmfelX8kWj2d22LgAZtAABvDR74AyzvSl+SDR7eGj3wBlnelL8kF6cs8vDsAGrEAAAAYtKvivh+plYtKvivh+pv0/exz9joAHe4gAAAHf6K/GvA9bKxaK/GvA9bK4Oo73bg7ABg2GrtM6EaGkWK3LS1NWeXs3hC/ju2i8V7IuBjGXDY+WG9+yn/GHrZZY1qxzxrR4gByuMAAAAAAAAAB3Wh1CNfSDDbl5aetPHsWhG3js2dZ432PMFGEuJx00N/8AZSfjH1PZvV6Su3Hr5aVj4SxZR0pBQSgoCCgIKAgoCCgIKAj7fL6c+f6bYfsAYNgAB96QYLEYzYNr09fU1tbqoQte3X7j4Z9t1/l+KC+O+ydVL13Ro6P2lzD5v5cv6ntLmHzfy5f1d5tuv8vxQNt1/l+KDf3M+GXt4dH7S5h838uX9T2lzD5v5cv6u823X+X4oG26/wAvxQPcz4Pbw6P2lzD5v5cv6ntLmHzfy5f1d5tuv8vxQNt1/l+KB7mfB7eGPR/BYjB7Ptinqa+rq9VCN7X63dfDPtuv8vxQYGGS++dWtK7Y0AFFwAAAHX6Q/AGZ96VfyRaPbw0h+AMz70q/ki0ezu2xcADNoAAN4aPfAGWd6UvyQaPbw0e+AMs70pfkgvTlnl4dgA1YgAAAD70gwWIxmwbXp6+pra3VQha9uv3Hwz7br/L8UF8d9k6qXrujR0ftLmHzfy5f1PaXMPm/ly/q7zbdf5figbbr/L8UG/uZ8Mvbw6P2lzD5v5cv6ntLmHzfy5f1d5tuv8vxQNt1/l+KB7mfB7eHR+0uYfN/Ll/U9pcw+b+XL+rvNt1/l+KBtuv8vxQPcz4Pbwx6P4LEYPZ9sU9TX1dXqoRva/W7r4Z9t1/l+KDAwyX3zq1pXbGgAouOLmmCp5jgK+Eq71SW0I9aPBH7IuUI5JjVpjF4erhMTUw9eXVqU5oyzQYmwtNMgjjqW38HJfE04ftJYb9SX9YNeuS9ds6OC9JpOgAooAAAAAAMuFw9XF4mnh6EutUqTQllgxNg6GZBHA0tvYyS2JqQ6iWO/Tl/WLXDinJbRMRq7/LMFTy/AUcJS3qctox68eGP3uSo9iIiI0hqgokUeb6LPoXnuadFn0Lz3Nc3usPn9RrD0g830WfQvPc06LPoXnuae6w+f01h6Qeb6LPoXnuadFn0Lz3NPdYfP6aw9IPN9Fn0Lz3NOiz6F57mnusPn9NYekHm+iz6F57mnRZ9C89zT3WHz+msPSDzfRZ9C89zTos+hee5p7rD5/TWHpB5vos+hee5p0WfQvPc091h8/prD0ivNdFn0Lz3NelUvlpk7ZbYZ5AFG4AAAAAAAAAAAAAAAAADr9IfgDM+9Kv5ItHt4aQ/AGZ96VfyRaPZ3bYuABm0AAG8NHvgDLO9KX5INHt4aPfAGWd6UvyQXpyzy8OwAasQAAAAAAAAAAAAAAAAAB5DSjROGKmnxmWSwlrR3alHehP2YdaL17zXRZ9C89zSZxaTGRhn0+NWuqlOelPNTqSzSTyxtNLNC0YRfL2mb4/A5vL7py21WELQqyVrTQ+3V3fteXr5fUkjGNLq5eCF91xXisT/ABnVyzDhuo25iP5nkwdzPJPJG08s0vdg88vjiJ11dXS1rbXWHI25iP5nkwdu6B6GSSeeNpJZpu5AyREaaHVVrXTSHy+qdOerPLTpyTTzzRtLLLC8Yxcqjl9WeMI1Ool4eu9RlGPwGUy+5stvVjC0as9a80fJ3PsUpFZn+U6OWIcnRfROGFmkxmZywmrQ3adHfhJ2Y9eL1zzfRZ9C89zTos+hee5r0MefBSNKz+rxpD0g830WfQvPc06LPoXnuav7rD5/U6w9IPN9Fn0Lz3NOiz6F57mnusPn9NYeZAeOoAAAAAAAAAAAANltaNlunp/t0YPsAdLoAAAAAAAAAAAAAAAAAAdfpD8AZn3pV/JFo9vDSH4AzPvSr+SLR7O7bFwAM2gAA3ho98AZZ3pS/JBo9vDR74AyzvSl+SC9OWeXh2ADViAAAAAAAAAAAAAAAAAANaNltaObqPpz5/oAcznGv2wGv2+D7dnSfY2A1+2AZ/o6v6AGDjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGv2wHX+0uXfN/Lm/VpjvFddW+DLGPXV49sB1/tLl3zfy5v1dgZLxbTQz5YyaaADNgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA//9k=";
function samplePhotoBytes() {
  const bin = atob(SAMPLE_PHOTO_BASE64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// src/mocks/store.ts
var QUEUED_MS = 2e3;
var MEASURING_MS = 6e3;
var REFINING_MS = 5e3;
var clockOffsetMs = 0;
var now = () => Date.now() + clockOffsetMs;
var entries = /* @__PURE__ */ new Map();
var loggedIn = false;
var refinementsByRequest = /* @__PURE__ */ new Map();
var refinementsByBuilding = /* @__PURE__ */ new Map();
var photosByRequest = /* @__PURE__ */ new Map();
var buildingCaptures = /* @__PURE__ */ new Map();
var MAX_PHOTOS = 10;
var MAX_PHOTO_BYTES = 10 * 1024 * 1024;
var MAX_AGENT_PHOTOS = 4;
var RETENTION_MONTHS = 24;
function seedCapture(footprint) {
  const ring = footprint ?? [];
  if (ring.length < 4) return null;
  const [lon0 = 0, lat0 = 0] = ring[0];
  const kLat = 111320;
  const kLon = 111320 * Math.cos(lat0 * Math.PI / 180);
  const xy = ring.map(([lon = 0, lat = 0]) => [(lon - lon0) * kLon, (lat - lat0) * kLat]);
  let area = 0;
  for (let i = 0; i + 1 < xy.length; i++) area += xy[i][0] * xy[i + 1][1] - xy[i + 1][0] * xy[i][1];
  let best = null;
  for (let i = 0; i + 1 < xy.length; i++) {
    const [ax, ay] = xy[i];
    const [bx, by] = xy[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    if (len < 4) continue;
    const n = area > 0 ? [(by - ay) / len, -(bx - ax) / len] : [-(by - ay) / len, (bx - ax) / len];
    const facing = (Math.atan2(n[0], n[1]) * 180 / Math.PI + 360) % 360;
    const off = Math.abs(facing - 180);
    if (!best || off < best.off) best = { i, facing, off, n };
  }
  if (!best) return null;
  const a = ring[best.i];
  const b = ring[best.i + 1];
  const round2 = (v) => Math.round(v * 1e7) / 1e7;
  const mid = [((a[0] ?? 0) + (b[0] ?? 0)) / 2, ((a[1] ?? 0) + (b[1] ?? 0)) / 2];
  const facingDeg = Math.round(best.facing);
  return {
    kind: "wall",
    spotId: "W1",
    walls: [{ type: "LineString", coordinates: [a.map(round2), b.map(round2)] }],
    facingDeg,
    sideSource: "device",
    camera: {
      position: [round2(mid[0] + best.n[0] * 10 / kLon), round2(mid[1] + best.n[1] * 10 / kLat)],
      accuracyM: 6,
      headingDeg: (facingDeg + 180) % 360,
      pitchDeg: 4
    }
  };
}
var SEED_PHOTO_ID = "6f0c2b1e-9d4a-4c51-8e2f-2a7b3c9d1e11";
var PILLIROO_REQUEST_ID = "435acb8b-8214-424d-a053-dd3ddaf5fb43";
var session = {
  get loggedIn() {
    return loggedIn;
  },
  set loggedIn(v) {
    loggedIn = v;
  }
};
function seed() {
  entries = new Map(
    seedRequests.map((d) => [d.id, { detail: structuredClone(d), token: requestTokens[d.id] ?? "" }])
  );
  refinementsByRequest = /* @__PURE__ */ new Map();
  refinementsByBuilding = /* @__PURE__ */ new Map();
  photosByRequest = /* @__PURE__ */ new Map();
  buildingCaptures = /* @__PURE__ */ new Map();
  resetOblique(PILLIROO_REQUEST_ID);
  resetFacades(PILLIROO_REQUEST_ID);
  const pilliroo3 = seedRequests.find((d) => d.id === PILLIROO_REQUEST_ID);
  if (pilliroo3) {
    const createdAt = new Date(Date.parse(pilliroo3.createdAt) + 10 * 6e4);
    const capture = seedCapture(pilliroo3.measurement?.building.footprint.coordinates[0]);
    photosByRequest.set(PILLIROO_REQUEST_ID, [
      {
        photo: {
          id: SEED_PHOTO_ID,
          createdAt: createdAt.toISOString(),
          expiresAt: expiresAt(createdAt),
          ...SAMPLE_PHOTO,
          ...capture ? { capture } : {}
        },
        bytes: samplePhotoBytes(),
        type: "image/jpeg"
      }
    ]);
  }
  for (const d of seedRequests) {
    const roofId = d.measurement ? findRoofId(d) : null;
    const seeded = roofId ? refinements[roofId] : void 0;
    if (seeded)
      refinementsByRequest.set(
        d.id,
        seeded.map((r) => ({ r: structuredClone(r) }))
      );
  }
}
seed();
var mockControl = {
  reset() {
    clockOffsetMs = 0;
    loggedIn = false;
    seed();
  },
  advance(ms) {
    clockOffsetMs += ms;
  }
};
function finalStatus(outcome, roofId) {
  if (outcome === "failed") return "failed";
  if (outcome === "needs_manual" || !roofId) return "needs_manual_review";
  return "measured";
}
function current(id) {
  const e = entries.get(id);
  if (!e?.sim) return e;
  const elapsed = now() - e.sim.startedAt;
  const d = e.detail;
  if (elapsed < QUEUED_MS) {
    d.measurementStatus = "queued";
  } else if (elapsed < MEASURING_MS) {
    d.measurementStatus = "measuring";
  } else {
    const status = finalStatus(e.sim.outcome, e.sim.roofId);
    if (d.measurementStatus !== status) {
      d.measurementStatus = status;
      d.updatedAt = new Date(e.sim.startedAt + MEASURING_MS).toISOString();
      if (status === "measured") {
        d.measurement = structuredClone(measurements[e.sim.roofId]);
        d.layout = structuredClone(layouts[e.sim.roofId]);
        d.measurementError = null;
      } else if (status === "failed") {
        d.measurementError = {
          code: "PROVIDER_ERROR",
          message: "Andmeallikas ei vastanud p\xE4rast 3 katset (mock)."
        };
      } else {
        d.measurementError = e.sim.roofId ? { code: "NO_ROOF_DATA", message: "Hoone kohta puuduvad katuse 3D-andmed (mock)." } : { code: "NO_ROOF_DATA", message: "Selle aadressi kohta pole mock-andmeid." };
      }
    }
  }
  return e;
}
function all() {
  return [...entries.keys()].map((id) => current(id).detail);
}
function create(detail, token, outcome) {
  const roofId = addressRoofs[detail.address.id] ?? null;
  const skipped = detail.buildingId === null;
  if (skipped) {
    detail.measurementStatus = "needs_manual_review";
    detail.measurementError = {
      code: "CUSTOMER_SKIPPED_BUILDING",
      message: "Klient ei leidnud hoonet kaardilt."
    };
    entries.set(detail.id, { detail, token });
    return;
  }
  entries.set(detail.id, { detail, token, sim: { startedAt: now(), outcome, roofId } });
}
function restart(id, outcome) {
  const e = entries.get(id);
  const roofId = addressRoofs[e.detail.address.id] ?? (e.detail.measurement ? findRoofId(e.detail) : null);
  e.detail.measurement = null;
  e.detail.layout = null;
  e.detail.measurementError = null;
  e.sim = { startedAt: now(), outcome, roofId };
}
function findRoofId(d) {
  return Object.keys(measurements).find((k) => measurements[k].id === d.measurement?.id) ?? null;
}
function advanceRefinement(item, d) {
  if (item.startedAt === void 0 || item.r.status === "completed") return;
  const elapsed = now() - item.startedAt;
  if (elapsed < 1e3) {
    item.r.status = "queued";
    return;
  }
  if (elapsed < REFINING_MS) {
    item.r.status = "running";
    return;
  }
  const roofId = findRoofId(d);
  const template = roofId ? refinements[roofId]?.[0] : void 0;
  const panels = d.layout?.totals.panelCount ?? 0;
  const kwp = d.layout?.totals.kwp ?? 0;
  Object.assign(
    item.r,
    template ? { ...structuredClone(template), id: item.r.id, createdAt: item.r.createdAt } : {
      imagery: "Maa- ja Ruumiamet, ortofoto (EESTIFOTO)",
      summary: "Ortofotol mudeliga v\xF5rreldes erinevusi ei leitud (mock).",
      confidence: 0.5,
      obstacles: [],
      facetFindings: [],
      layoutImpact: d.layout ? { panelCountBefore: panels, panelCountAfter: panels, kwpBefore: kwp, kwpAfter: kwp } : null,
      costUsd: null,
      error: null
    },
    {
      status: "completed",
      measurementId: d.measurement?.id ?? item.r.measurementId,
      finishedAt: new Date(item.startedAt + REFINING_MS).toISOString()
    }
  );
}
function refinementsOf(id) {
  const d = current(id)?.detail;
  const list = refinementsByRequest.get(id) ?? [];
  if (d) for (const item of list) advanceRefinement(item, d);
  return list.map((i) => i.r);
}
function startRefinement(id) {
  const d = current(id).detail;
  const r = {
    id: crypto.randomUUID(),
    measurementId: d.measurement.id,
    status: "queued",
    createdAt: new Date(now()).toISOString(),
    finishedAt: null,
    model: "claude-opus-5-5",
    imagery: null,
    summary: null,
    confidence: null,
    obstacles: [],
    facetFindings: [],
    layoutImpact: null,
    costUsd: null,
    error: null
  };
  const photoIds = (photosByRequest.get(id) ?? []).map((p) => p.photo.id).reverse().slice(0, MAX_AGENT_PHOTOS);
  if (photoIds.length > 0) r.photoIds = photoIds;
  refinementsByRequest.set(id, [{ r, startedAt: now() }, ...refinementsByRequest.get(id) ?? []]);
  return structuredClone(r);
}
function buildingDetail(roofId) {
  return { measurement: measurements[roofId] ?? null, layout: layouts[roofId] ?? null };
}
function buildingRefinementsOf(buildingId, roofId) {
  const list = refinementsByBuilding.get(buildingId) ?? [];
  for (const item of list) advanceRefinement(item, buildingDetail(roofId));
  return list.map((i) => ({ ...structuredClone(i.r), measurementId: i.r.id }));
}
function startBuildingRefinement(buildingId, roofId) {
  const existing = buildingRefinementsOf(buildingId, roofId)[0];
  if (existing && existing.status !== "failed") return existing;
  const id = crypto.randomUUID();
  const r = {
    id,
    measurementId: id,
    status: "queued",
    createdAt: new Date(now()).toISOString(),
    finishedAt: null,
    model: "claude-opus-5-5",
    imagery: null,
    summary: null,
    confidence: null,
    obstacles: [],
    facetFindings: [],
    layoutImpact: null,
    costUsd: null,
    error: null
  };
  refinementsByBuilding.set(buildingId, [
    { r, startedAt: now() },
    ...refinementsByBuilding.get(buildingId) ?? []
  ]);
  return structuredClone(r);
}
function expiresAt(createdAt) {
  const d = new Date(createdAt);
  d.setUTCMonth(d.getUTCMonth() + RETENTION_MONTHS);
  return d.toISOString();
}
function photosOf(id) {
  return (photosByRequest.get(id) ?? []).map((p) => structuredClone(p.photo));
}
function photoContent(id, photoId) {
  return photosByRequest.get(id)?.find((p) => p.photo.id === photoId);
}
function addPhotos(id, files) {
  const list = photosByRequest.get(id) ?? [];
  const createdAt = new Date(now());
  const added = files.map((f) => ({
    photo: {
      id: crypto.randomUUID(),
      createdAt: createdAt.toISOString(),
      expiresAt: expiresAt(createdAt),
      widthPx: f.widthPx,
      heightPx: f.heightPx,
      sizeBytes: Math.max(1, f.bytes.byteLength),
      ...f.capture ? { capture: structuredClone(f.capture) } : {}
    },
    bytes: f.bytes,
    type: f.type
  }));
  photosByRequest.set(id, [...list, ...added]);
  return added.map((a) => structuredClone(a.photo));
}
function keepBuildingCapture(photoId, capture) {
  buildingCaptures.set(photoId, capture);
}

// src/mocks/handlers.ts
var MOCK_SESSION = "mock-session";
var MOCK_LOGIN = { email: "admin@roofit.test", password: "" };
function mockStaffPassword() {
  const env = typeof process !== "undefined" ? process.env : void 0;
  return env?.VITEST ? env.MOCK_STAFF_PASSWORD ?? "" : "";
}
var problemJson = (body, headers = {}) => new HttpResponse(JSON.stringify(body), {
  status: body.status,
  headers: { "Content-Type": "application/problem+json", ...headers }
});
var problem = (status, title, code, headers = {}) => problemJson({ type: "about:blank", title, status, ...code ? { code } : {} }, headers);
var validation = (errors) => problemJson({
  type: "about:blank",
  title: "Valideerimise viga",
  status: 422,
  code: "VALIDATION_FAILED",
  errors
});
async function wait(scenario) {
  await delay(scenario === "slow" ? 2500 : void 0);
}
var authed = (cookies) => cookies.rf_session === MOCK_SESSION || session.loggedIn;
function roofIdOf(buildingId) {
  if (buildingId === "ehr-121388566") return "pilliroo-11";
  return buildingId.startsWith("fixture-bld-") ? buildingId.slice("fixture-bld-".length) : null;
}
var normalize = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
function summaryOf(d) {
  if (d.measurementStatus !== "measured" || !d.measurement || !d.layout) return null;
  return {
    roofAreaSlopedM2: d.measurement.totals.areaSlopedM2,
    usableAreaM2: d.layout.totals.usableAreaM2,
    panelCount: d.layout.totals.panelCount,
    kwp: d.layout.totals.kwp,
    annualKwh: d.layout.totals.annualKwh
  };
}
function roofViewOf(d) {
  if (d.measurementStatus !== "measured" || !d.measurement || !d.layout) return null;
  return {
    footprint: d.measurement.building.footprint,
    facets: d.measurement.facets,
    edges: d.measurement.edges,
    panels: d.layout.panels,
    perFacet: d.layout.perFacet
  };
}
var PHOTO_TYPES = /* @__PURE__ */ new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);
async function sizeOf(file) {
  try {
    const bitmap = await createImageBitmap(file);
    const size = { widthPx: bitmap.width, heightPx: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return { widthPx: 1568, heightPx: 1176 };
  }
}
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function sameParams(a, b) {
  const norm = (p) => JSON.stringify({
    productId: p.productId,
    setbacks: { ...DEFAULT_SETBACKS, ...p.setbacks },
    mounting: p.mounting ?? "along_slope",
    includeFacetIds: p.includeFacetIds ? [...p.includeFacetIds].sort() : null,
    minFacetAreaM2: p.minFacetAreaM2 ?? 4
  });
  return norm(a) === norm(b);
}
var handlersByOperation = {
  getHealth: http.get(
    "*/health",
    () => HttpResponse.json({ status: "ok", version: CONTRACT_VERSION })
  ),
  searchAddresses: http.get("*/v1/addresses/search", async ({ request, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    const url = new URL(request.url);
    const q = url.searchParams.get("q") ?? "";
    const limit = Math.min(10, Math.max(1, Number(url.searchParams.get("limit") ?? 8)));
    if (q.trim().length < 3)
      return problem(400, "Otsingus\xF5na peab olema v\xE4hemalt 3 m\xE4rki", "QUERY_TOO_SHORT");
    if (scenario === "errors") return problem(502, "Aadressiteenus ei vastanud", "UPSTREAM_TIMEOUT");
    if (scenario === "empty") return HttpResponse.json({ items: [] });
    const tokens = normalize(q).split(/[\s,]+/).filter(Boolean);
    const items = addresses.filter((a) => tokens.every((t) => normalize(a.label).includes(t))).slice(0, limit);
    return HttpResponse.json({ items });
  }),
  findBuildings: http.get("*/v1/buildings", async ({ request, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    const url = new URL(request.url);
    const lat = Number(url.searchParams.get("lat"));
    const lng = Number(url.searchParams.get("lng"));
    if (!Number.isFinite(lat) || !Number.isFinite(lng))
      return problem(400, "lat ja lng on kohustuslikud", "BAD_REQUEST");
    if (scenario === "errors") return problem(502, "Hoonete teenus ei vastanud", "UPSTREAM_TIMEOUT");
    if (scenario === "empty") return HttpResponse.json({ items: [] });
    const distM = (a) => Math.hypot((a.lat - lat) * 111320, (a.lng - lng) * 111320 * Math.cos(lat * Math.PI / 180));
    const nearest = [...addresses].sort((a, b) => distM(a) - distM(b))[0];
    const items = nearest && distM(nearest) < 300 ? buildings.find((b) => b.addressId === nearest.id)?.candidates ?? [] : [];
    return HttpResponse.json({ items });
  }),
  // CC-5: roof preview before a request. Same building → roof mapping as the API's fixture provider.
  getBuildingRoof: http.get("*/v1/buildings/:buildingId/roof", async ({ request, params, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    if (scenario === "errors") return problem(502, "Hoonete teenus ei vastanud", "UPSTREAM_TIMEOUT");
    const buildingId = String(params.buildingId);
    const roofId = roofIdOf(buildingId);
    const measurement = roofId ? measurements[roofId] : void 0;
    if (!roofId || !measurement) return problem(404, "Hoone kohta pole katuse 3D-andmeid", "NO_ROOF_DATA");
    const layout = layouts[roofId];
    return HttpResponse.json({
      buildingId,
      measurement: structuredClone(measurement),
      layout: layout ? structuredClone(layout) : null
    });
  }),
  previewBuildingLayout: http.post(
    "*/v1/buildings/:buildingId/layout",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const roofId = roofIdOf(String(params.buildingId));
      const measurement = roofId ? measurements[roofId] : void 0;
      if (!roofId || !measurement) return problem(404, "Hoone kohta pole katuse 3D-andmeid", "NO_ROOF_DATA");
      const body = await request.json().catch(() => null);
      const product = products.find((p) => p.id === body?.productId);
      if (!product) return validation([{ field: "productId", message: "Tundmatu toode" }]);
      const params2 = {
        productId: product.id,
        setbacks: { ...DEFAULT_SETBACKS, ...body?.setbacks ?? {} },
        mounting: body?.mounting ?? "along_slope",
        includeFacetIds: body?.includeFacetIds ?? null,
        minFacetAreaM2: body?.minFacetAreaM2 ?? 4
      };
      const meta = { id: crypto.randomUUID(), createdAt: new Date(now()).toISOString() };
      const reference = layouts[roofId];
      return HttpResponse.json(
        reference && sameParams(reference.params, params2) ? { ...structuredClone(reference), ...meta } : layoutPanels(measurement, product, params2, meta)
      );
    }
  ),
  createRoofRequest: http.post("*/v1/roof-requests", async ({ request, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    if (scenario === "errors")
      return problem(429, "Liiga palju p\xE4ringuid, proovi hiljem uuesti", "RATE_LIMITED", {
        "Retry-After": "60"
      });
    const body = await request.json().catch(() => null);
    const errors = [];
    if (!body?.address?.id) errors.push({ field: "address", message: "Aadress on kohustuslik" });
    if (!body?.contact?.name || body.contact.name.trim().length < 2)
      errors.push({ field: "contact.name", message: "Nimi peab olema v\xE4hemalt 2 m\xE4rki" });
    if (!body?.contact?.email || !EMAIL_RE.test(body.contact.email))
      errors.push({ field: "contact.email", message: "Vigane e-posti aadress" });
    if (body?.consent?.accepted !== true)
      errors.push({ field: "consent.accepted", message: "N\xF5usolek on kohustuslik" });
    if (body && body.buildingId === void 0)
      errors.push({ field: "buildingId", message: "buildingId on kohustuslik (v\xF5ib olla null)" });
    if (errors.length) return validation(errors);
    const id = crypto.randomUUID();
    const publicToken = `mock-${crypto.randomUUID().replace(/-/g, "")}`;
    if (body.website)
      return HttpResponse.json({ id, publicToken, measurementStatus: "queued" }, { status: 202 });
    const createdAt = new Date(now()).toISOString();
    const detail = {
      id,
      address: body.address,
      buildingId: body.buildingId ?? null,
      contact: {
        name: body.contact.name,
        email: body.contact.email,
        phone: body.contact.phone ?? null
      },
      notes: body.notes ?? null,
      consent: { acceptedAt: createdAt, textVersion: body.consent.textVersion },
      measurementStatus: "queued",
      measurementError: null,
      salesStatus: "new",
      internalNotes: null,
      createdAt,
      updatedAt: createdAt,
      measurement: null,
      layout: null
    };
    create(detail, publicToken, scenario);
    return HttpResponse.json(
      { id, publicToken, measurementStatus: current(id).detail.measurementStatus },
      { status: 202 }
    );
  }),
  getRoofRequestPublic: http.get("*/v1/roof-requests/:requestId", async ({ request, params, cookies }) => {
    await wait(scenarioOf(request, cookies));
    const token = new URL(request.url).searchParams.get("token");
    const e = current(String(params.requestId));
    if (!e || !token || e.token !== token) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
    const d = e.detail;
    return HttpResponse.json({
      id: d.id,
      addressLabel: d.address.label,
      measurementStatus: d.measurementStatus,
      createdAt: d.createdAt,
      summary: summaryOf(d),
      roofView: roofViewOf(d),
      photoCount: photosOf(d.id).length
    });
  }),
  // CC-7: optional customer photos. Same checks and limits as the API; stored in memory as they are.
  uploadRoofPhotos: http.post(
    "*/v1/roof-requests/:requestId/photos",
    async ({ request, params, cookies }) => {
      const scenario = scenarioOf(request, cookies);
      await wait(scenario);
      const token = new URL(request.url).searchParams.get("token");
      const e = current(String(params.requestId));
      if (!e || !token || e.token !== token) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      if (scenario === "errors")
        return problem(429, "Liiga palju p\xE4ringuid, proovi hiljem uuesti", "RATE_LIMITED", {
          "Retry-After": "60"
        });
      const form = await request.formData().catch(() => null);
      const files = (form?.getAll("photos") ?? []).filter((f) => typeof f !== "string");
      const errors = [];
      if (form?.get("consent") !== "true")
        errors.push({ field: "consent", message: "Fotode saatmiseks on vaja n\xF5usolekut" });
      if (files.length === 0) errors.push({ field: "photos", message: "Lisa v\xE4hemalt \xFCks foto" });
      const { captures, errors: captureErrors } = await readCaptures(form, files.length);
      errors.push(...captureErrors);
      if (errors.length) return validation(errors);
      if (files.length > MAX_PHOTOS || files.some((f) => f.size > MAX_PHOTO_BYTES))
        return problem(413, "Foto on liiga suur (kuni 10 MB) v\xF5i fotosid on liiga palju", "PHOTO_TOO_LARGE");
      if (files.some((f) => !PHOTO_TYPES.has(f.type)))
        return problem(415, "Fotot ei saa avada (JPEG, PNG, WebP v\xF5i HEIC)", "PHOTO_TYPE_UNSUPPORTED");
      const id = e.detail.id;
      if (photosOf(id).length + files.length > MAX_PHOTOS)
        return problem(409, "P\xE4ringul saab olla kuni 10 fotot", "PHOTO_LIMIT_REACHED");
      const items = addPhotos(
        id,
        await Promise.all(
          files.map(async (f, i) => ({
            bytes: new Uint8Array(await f.arrayBuffer()),
            type: f.type,
            capture: captures[i] ?? null,
            ...await sizeOf(f)
          }))
        )
      );
      return HttpResponse.json(
        {
          items: items.map((p) => ({ id: p.id, createdAt: p.createdAt })),
          photoCount: photosOf(id).length,
          maxPhotos: MAX_PHOTOS
        },
        { status: 201 }
      );
    }
  ),
  listProducts: http.get("*/v1/products", async ({ request, cookies }) => {
    await wait(scenarioOf(request, cookies));
    return HttpResponse.json({ items: products });
  }),
  login: http.post("*/v1/auth/login", async ({ request, cookies }) => {
    await wait(scenarioOf(request, cookies));
    const body = await request.json().catch(() => null);
    const password = mockStaffPassword();
    if (!password || body?.email !== MOCK_LOGIN.email || body?.password !== password)
      return problem(401, "Vale e-post v\xF5i parool", "INVALID_CREDENTIALS");
    session.loggedIn = true;
    return HttpResponse.json(staff[0], {
      headers: { "Set-Cookie": `rf_session=${MOCK_SESSION}; Path=/; SameSite=Lax` }
    });
  }),
  logout: http.post("*/v1/auth/logout", () => {
    session.loggedIn = false;
    return new HttpResponse(null, {
      status: 204,
      headers: { "Set-Cookie": "rf_session=; Path=/; Max-Age=0; SameSite=Lax" }
    });
  }),
  getMe: http.get("*/v1/auth/me", async ({ request, cookies }) => {
    await wait(scenarioOf(request, cookies));
    if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
    return HttpResponse.json(staff[0]);
  }),
  listRoofRequests: http.get("*/v1/admin/roof-requests", async ({ request, cookies }) => {
    const scenario = scenarioOf(request, cookies);
    await wait(scenario);
    if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get("page") ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(url.searchParams.get("pageSize") ?? 25)));
    const ms = url.searchParams.get("measurementStatus");
    const ss = url.searchParams.get("salesStatus");
    const q = normalize(url.searchParams.get("q") ?? "");
    let rows = scenario === "empty" ? [] : all();
    if (ms) rows = rows.filter((r) => r.measurementStatus === ms);
    if (ss) rows = rows.filter((r) => r.salesStatus === ss);
    if (q)
      rows = rows.filter(
        (r) => [r.address.label, r.contact.name, r.contact.email].some((v) => normalize(v).includes(q))
      );
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const items = rows.slice((page - 1) * pageSize, page * pageSize).map((r) => ({
      id: r.id,
      addressLabel: r.address.label,
      contactName: r.contact.name,
      createdAt: r.createdAt,
      measurementStatus: r.measurementStatus,
      salesStatus: r.salesStatus,
      kwp: r.layout?.totals.kwp ?? null
    }));
    return HttpResponse.json({ items, page, pageSize, total: rows.length });
  }),
  getRoofRequest: http.get("*/v1/admin/roof-requests/:requestId", async ({ request, params, cookies }) => {
    await wait(scenarioOf(request, cookies));
    if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
    const e = current(String(params.requestId));
    if (!e) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
    return HttpResponse.json(e.detail);
  }),
  updateRoofRequest: http.patch(
    "*/v1/admin/roof-requests/:requestId",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const e = current(String(params.requestId));
      if (!e) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      const body = await request.json().catch(() => null) ?? {};
      const errors = [];
      const keys = Object.keys(body);
      if (keys.length === 0) errors.push({ field: "", message: "V\xE4hemalt \xFCks v\xE4li on kohustuslik" });
      if (body.salesStatus !== void 0 && !["new", "in_progress", "quoted", "closed"].includes(body.salesStatus))
        errors.push({ field: "salesStatus", message: "Tundmatu m\xFC\xFCgistaatus" });
      if (typeof body.internalNotes === "string" && body.internalNotes.length > 5e3)
        errors.push({ field: "internalNotes", message: "M\xE4rkmed on liiga pikad (max 5000)" });
      if (errors.length) return validation(errors);
      if (body.salesStatus !== void 0) e.detail.salesStatus = body.salesStatus;
      if (body.internalNotes !== void 0) e.detail.internalNotes = body.internalNotes;
      e.detail.updatedAt = new Date(now()).toISOString();
      return HttpResponse.json(e.detail);
    }
  ),
  remeasureRoofRequest: http.post(
    "*/v1/admin/roof-requests/:requestId/remeasure",
    async ({ request, params, cookies }) => {
      const scenario = scenarioOf(request, cookies);
      await wait(scenario);
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const e = current(String(params.requestId));
      if (!e) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      if (["queued", "measuring"].includes(e.detail.measurementStatus))
        return problem(409, "M\xF5\xF5tmine juba k\xE4ib", "MEASUREMENT_IN_PROGRESS");
      restart(e.detail.id, scenario);
      return HttpResponse.json(
        { measurementStatus: current(e.detail.id).detail.measurementStatus },
        { status: 202 }
      );
    }
  ),
  recomputeLayout: http.post(
    "*/v1/admin/roof-requests/:requestId/layout",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const e = current(String(params.requestId));
      if (!e) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      if (!e.detail.measurement || e.detail.measurementStatus !== "measured")
        return problem(409, "M\xF5\xF5tmist pole v\xF5i see k\xE4ib", "NO_MEASUREMENT");
      const body = await request.json().catch(() => null);
      const product = products.find((p) => p.id === body?.productId);
      if (!product) return validation([{ field: "productId", message: "Tundmatu toode" }]);
      const params2 = {
        productId: product.id,
        setbacks: { ...DEFAULT_SETBACKS, ...body?.setbacks ?? {} },
        mounting: body?.mounting ?? "along_slope",
        includeFacetIds: body?.includeFacetIds ?? null,
        minFacetAreaM2: body?.minFacetAreaM2 ?? 4
      };
      const meta = { id: crypto.randomUUID(), createdAt: new Date(now()).toISOString() };
      const measurementId = e.detail.measurement.id;
      const roofId = Object.keys(measurements).find((k) => measurements[k].id === measurementId);
      const reference = roofId ? layouts[roofId] : void 0;
      const layout = reference && sameParams(reference.params, params2) ? { ...structuredClone(reference), ...meta } : layoutPanels(e.detail.measurement, product, params2, meta);
      e.detail.layout = layout;
      e.detail.updatedAt = layout.createdAt;
      return HttpResponse.json(layout);
    }
  ),
  listRoofRefinements: http.get(
    "*/v1/admin/roof-requests/:requestId/refinements",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const id = String(params.requestId);
      if (!current(id)) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      return HttpResponse.json({ items: refinementsOf(id) });
    }
  ),
  startRoofRefinement: http.post(
    "*/v1/admin/roof-requests/:requestId/refinements",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const id = String(params.requestId);
      const e = current(id);
      if (!e) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      if (!e.detail.measurement || ["queued", "measuring"].includes(e.detail.measurementStatus))
        return problem(409, "P\xE4ringul pole valmis m\xF5\xF5tmist", "NO_MEASUREMENT");
      if (refinementsOf(id).some((r) => r.status === "queued" || r.status === "running"))
        return problem(409, "AI-t\xE4psustus juba k\xE4ib", "REFINEMENT_RUNNING");
      return HttpResponse.json(startRefinement(id), { status: 202 });
    }
  ),
  // CC-8: AI review on the building step (public). Same simulated run as the admin review.
  listBuildingRefinements: http.get(
    "*/v1/buildings/:buildingId/refinements",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const buildingId = String(params.buildingId);
      const roofId = roofIdOf(buildingId);
      return HttpResponse.json({ items: roofId ? buildingRefinementsOf(buildingId, roofId) : [] });
    }
  ),
  // CC-9: photos on the building step (before a request). Checked like uploadRoofPhotos, not stored.
  uploadBuildingPhotos: http.post(
    "*/v1/buildings/:buildingId/photos",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const roofId = roofIdOf(String(params.buildingId));
      if (!roofId || !measurements[roofId])
        return problem(404, "Hoone kohta pole katuse 3D-andmeid", "NO_ROOF_DATA");
      const form = await request.formData().catch(() => null);
      const files = (form?.getAll("photos") ?? []).filter((f) => typeof f !== "string");
      const errors = [];
      if (form?.get("consent") !== "true")
        errors.push({ field: "consent", message: "Fotode saatmiseks on vaja n\xF5usolekut" });
      if (files.length === 0) errors.push({ field: "photos", message: "Lisa v\xE4hemalt \xFCks foto" });
      const { captures, errors: captureErrors } = await readCaptures(form, files.length);
      errors.push(...captureErrors);
      if (errors.length) return validation(errors);
      if (files.length > MAX_PHOTOS || files.some((f) => f.size > MAX_PHOTO_BYTES))
        return problem(413, "Foto on liiga suur (kuni 10 MB) v\xF5i fotosid on liiga palju", "PHOTO_TOO_LARGE");
      if (files.some((f) => !PHOTO_TYPES.has(f.type)))
        return problem(415, "Fotot ei saa avada (JPEG, PNG, WebP v\xF5i HEIC)", "PHOTO_TYPE_UNSUPPORTED");
      const createdAt = new Date(now()).toISOString();
      const items = files.map(() => ({ id: crypto.randomUUID(), createdAt }));
      items.forEach((p, i) => keepBuildingCapture(p.id, captures[i] ?? null));
      return HttpResponse.json(
        {
          items,
          photoCount: files.length,
          maxPhotos: MAX_PHOTOS
        },
        { status: 201 }
      );
    }
  ),
  startBuildingRefinement: http.post(
    "*/v1/buildings/:buildingId/refinements",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const buildingId = String(params.buildingId);
      const roofId = roofIdOf(buildingId);
      if (!roofId || !measurements[roofId])
        return problem(404, "Hoone kohta pole katuse 3D-andmeid", "NO_ROOF_DATA");
      return HttpResponse.json(startBuildingRefinement(buildingId, roofId), { status: 202 });
    }
  ),
  listRoofPhotos: http.get(
    "*/v1/admin/roof-requests/:requestId/photos",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const id = String(params.requestId);
      if (!current(id)) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      return HttpResponse.json({ items: photosOf(id) });
    }
  ),
  getRoofPhotoContent: http.get(
    "*/v1/admin/roof-requests/:requestId/photos/:photoId",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const content = photoContent(String(params.requestId), String(params.photoId));
      if (!content) return problem(404, "Fotot ei leitud", "NOT_FOUND");
      return new HttpResponse(content.bytes.slice().buffer, {
        status: 200,
        headers: { "Content-Type": content.type, "Cache-Control": "private, max-age=3600" }
      });
    }
  ),
  // ---------- CC-11: oblique aerial photos (roadmap A) ----------
  listObliquePhotos: http.get(
    "*/v1/admin/roof-requests/:requestId/oblique-photos",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const id = String(params.requestId);
      if (!current(id)) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      return HttpResponse.json(obliqueOf(id));
    }
  ),
  refreshObliquePhotos: http.post(
    "*/v1/admin/roof-requests/:requestId/oblique-photos",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const id = String(params.requestId);
      const e = current(id);
      if (!e) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      if (!e.detail.measurement || e.detail.measurementStatus !== "measured")
        return problem(409, "M\xF5\xF5tmist pole v\xF5i see k\xE4ib", "NO_MEASUREMENT");
      refreshOblique(id, new Date(now()));
      return new HttpResponse(null, { status: 202 });
    }
  ),
  getObliqueCrop: http.get(
    "*/v1/admin/roof-requests/:requestId/oblique-photos/:obliquePhotoId/crop",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      if (!obliqueCropPhoto(String(params.requestId), String(params.obliquePhotoId)))
        return problem(404, "V\xE4ljal\xF5iget ei leitud", "NOT_FOUND");
      return new HttpResponse(samplePhotoBytes().slice().buffer, {
        status: 200,
        headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=3600" }
      });
    }
  ),
  correctObliquePose: http.post(
    "*/v1/admin/roof-requests/:requestId/oblique-photos/:obliquePhotoId/pose",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const body = await request.json().catch(() => null);
      const result = correctPose(String(params.requestId), String(params.obliquePhotoId), body);
      if (result.ok) return HttpResponse.json(result.photo);
      if ("errors" in result) return validation(result.errors);
      return result.status === 404 ? problem(404, "Fotot ei leitud", "NOT_FOUND") : problem(409, "Fotol pole v\xE4ljal\xF5iget", "NO_CROP");
    }
  ),
  // ---------- CC-12: facade reading ----------
  getFacadePublic: http.get("*/v1/roof-requests/:requestId/facade", async ({ request, params, cookies }) => {
    await wait(scenarioOf(request, cookies));
    const token = new URL(request.url).searchParams.get("token");
    const e = current(String(params.requestId));
    if (!e || !token || e.token !== token) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
    const saved = facadeOf(e.detail.id);
    return saved ? HttpResponse.json(saved) : problem(404, "Fassaadi pole veel loetud", "NO_FACADE");
  }),
  readFacadePublic: http.post(
    "*/v1/roof-requests/:requestId/facade",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      const token = new URL(request.url).searchParams.get("token");
      const e = current(String(params.requestId));
      if (!e || !token || e.token !== token) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      return readFacadeOf(e.detail);
    }
  ),
  getFacade: http.get("*/v1/admin/roof-requests/:requestId/facade", async ({ request, params, cookies }) => {
    await wait(scenarioOf(request, cookies));
    if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
    const e = current(String(params.requestId));
    if (!e) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
    const saved = facadeOf(e.detail.id);
    return saved ? HttpResponse.json(saved) : problem(404, "Fassaadi pole veel loetud", "NO_FACADE");
  }),
  readFacade: http.post(
    "*/v1/admin/roof-requests/:requestId/facade",
    async ({ request, params, cookies }) => {
      await wait(scenarioOf(request, cookies));
      if (!authed(cookies)) return problem(401, "Pole sisse logitud", "UNAUTHORIZED");
      const e = current(String(params.requestId));
      if (!e) return problem(404, "P\xE4ringut ei leitud", "NOT_FOUND");
      return readFacadeOf(e.detail);
    }
  )
};
function readFacadeOf(d) {
  if (!d.measurement || d.measurementStatus !== "measured")
    return problem(409, "Katus pole veel m\xF5\xF5detud", "NOT_MEASURED");
  const photos = photosOf(d.id).length;
  const crops = obliqueOf(d.id).items.filter((p) => p.crop).length;
  if (photos + crops === 0) return problem(409, "Lisa enne fassaadi fotod", "NO_PHOTOS");
  return HttpResponse.json(readFacade(d.id, photos + crops));
}
var handlers = Object.values(handlersByOperation);
export {
  MEASURING_MS,
  MOCK_LOGIN,
  QUEUED_MS,
  REFINING_MS,
  SCENARIOS,
  SCENARIO_COOKIE,
  SCENARIO_HEADER,
  handlers,
  handlersByOperation,
  mockControl
};
