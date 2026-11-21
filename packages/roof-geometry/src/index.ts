// @roofit/roof-geometry — pure TypeScript, no I/O. Owned by BE-geomeetria (BE-5).
// Placeholder from 0.2 so the package builds and the test runner works.

/** Area of a simple polygon in plan view (shoelace formula), square metres. */
export function polygonAreaM2(points: ReadonlyArray<readonly [number, number]>): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]!;
    const [x2, y2] = points[(i + 1) % points.length]!;
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}
