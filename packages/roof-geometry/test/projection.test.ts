import { describe, expect, it } from 'vitest';
import { toLocal, toWgs84 } from '../src/index';

const MM = 0.001;
const RAD = Math.PI / 180;

/**
 * Independent reference: EPSG:3301 forward projection written out from the Lambert Conic Conformal
 * (2SP) formulas in IOGP Guidance Note 7-2 (EPSG method 9802), GRS80 ellipsoid.
 */
function epsg3301Reference(lon: number, lat: number): { x: number; y: number } {
  const a = 6378137;
  const f = 1 / 298.257222101;
  const e = Math.sqrt(2 * f - f * f);
  const m = (phi: number) => Math.cos(phi) / Math.sqrt(1 - e * e * Math.sin(phi) ** 2);
  const t = (phi: number) =>
    Math.tan(Math.PI / 4 - phi / 2) / ((1 - e * Math.sin(phi)) / (1 + e * Math.sin(phi))) ** (e / 2);
  const phi1 = 59.33333333333334 * RAD;
  const phi2 = 58 * RAD;
  const phiF = 57.51755393055556 * RAD;
  const lambdaF = 24 * RAD;
  const n = (Math.log(m(phi1)) - Math.log(m(phi2))) / (Math.log(t(phi1)) - Math.log(t(phi2)));
  const F = m(phi1) / (n * t(phi1) ** n);
  const rF = a * F * t(phiF) ** n;
  const r = a * F * t(lat * RAD) ** n;
  const theta = n * (lon * RAD - lambdaF);
  return { x: 500000 + r * Math.sin(theta), y: 6375000 + rF - r * Math.cos(theta) };
}

// Spread over mainland Estonia and the islands.
const POINTS: [number, number][] = [
  [21.8, 57.5],
  [23.3, 58.6],
  [24.739504, 59.434986],
  [26.084063, 59.536843],
  [26.721988, 58.370206],
  [27.0, 57.6],
  [28.2, 59.4],
];

// Land Board In-ADS gazetteer: viitepunkt_l/_b (WGS84) and viitepunkt_x/_y (EPSG:3301) of the same
// address. The two published pairs differ by up to ~0.5 m (more than 6-decimal rounding explains),
// so they are a sanity check only, not a millimetre reference.
const IN_ADS = [
  { name: 'Toompea tn 1, Tallinn', lonLat: [24.739504, 59.434986], x: 541965.5, y: 6588803.06 },
  { name: 'Võru tn 70, Tartu', lonLat: [26.721988, 58.370206], x: 659242.46, y: 6473199.48 },
  { name: 'Sagadi küla, Mõisa', lonLat: [26.084063, 59.536843], x: 617898.64, y: 6601751.1 },
] as const;

describe('toLocal / toWgs84 (EPSG:3301 ↔ WGS84)', () => {
  it('maps the projection origin (lon 24°, lat 57.5175539°) to the false origin within 1 mm', () => {
    const p = toLocal([24, 57.51755393055556]);
    expect(Math.abs(p.x - 500000)).toBeLessThan(MM);
    expect(Math.abs(p.y - 6375000)).toBeLessThan(MM);
  });

  it('agrees with the independent EPSG 9802 formula within 1 mm', () => {
    for (const [lon, lat] of POINTS) {
      const p = toLocal([lon, lat]);
      const ref = epsg3301Reference(lon, lat);
      expect(Math.hypot(p.x - ref.x, p.y - ref.y)).toBeLessThan(MM);
    }
  });

  it.each(IN_ADS)('is within 1 m of the In-ADS reference point for $name', ({ lonLat, x, y }) => {
    const p = toLocal([...lonLat]);
    expect(Math.hypot(p.x - x, p.y - y)).toBeLessThan(1);
  });

  it('round-trips WGS84 → local → WGS84 with error < 1 mm', () => {
    for (const lonLat of POINTS) {
      const local = toLocal(lonLat);
      const back = toLocal(toWgs84(local));
      expect(Math.hypot(back.x - local.x, back.y - local.y)).toBeLessThan(MM);
      const [lon, lat] = toWgs84(local);
      expect(Math.abs(lon! - lonLat[0])).toBeLessThan(1e-8);
      expect(Math.abs(lat! - lonLat[1])).toBeLessThan(1e-8);
    }
  });

  it('round-trips local → WGS84 → local with error < 1 mm', () => {
    for (const p of [
      { x: 541965.5, y: 6588803.06 },
      { x: 659242.123, y: 6473202.456 },
      { x: 380000, y: 6400000 },
    ]) {
      const back = toLocal(toWgs84(p));
      expect(Math.hypot(back.x - p.x, back.y - p.y)).toBeLessThan(MM);
    }
  });

  it('rejects non-finite input', () => {
    expect(() => toLocal([Number.NaN, 59])).toThrow(RangeError);
    expect(() => toLocal([24] as unknown as [number, number])).toThrow(RangeError);
    expect(() => toWgs84({ x: Infinity, y: 6500000 })).toThrow(RangeError);
  });
});
