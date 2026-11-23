// Roadmap A2: camera pose of an oblique aerial photo, on a synthetic camera whose pose is known.
import { describe, expect, it } from 'vitest';
import {
  edgeCost,
  focalOf,
  edgeDistanceMap,
  homography,
  perturb,
  poseAtHeight,
  poseFromGroundCorners,
  projectPoint,
  refinePoseOnEdges,
  refinePoseOnPoints,
  viewOf,
  visibleRoofSegments,
  type CameraPose,
  type GrayImage,
  type Vec2,
  type Vec3,
} from '../src/index';

const W = 7952;
const H = 5304;

/** A camera at `center` looking at `target`, image x right, y down (like the K1/K2 frames). */
function lookAt(center: Vec3, target: Vec3, focalPx: number): CameraPose {
  const d = { x: target.x - center.x, y: target.y - center.y, z: target.z - center.z };
  const n = Math.hypot(d.x, d.y, d.z);
  const z = { x: d.x / n, y: d.y / n, z: d.z / n };
  const xr = { x: z.y, y: -z.x, z: 0 }; // z × up
  const xn = Math.hypot(xr.x, xr.y);
  const x = { x: xr.x / xn, y: xr.y / xn, z: 0 };
  const y = { x: z.y * x.z - z.z * x.y, y: z.z * x.x - z.x * x.z, z: z.x * x.y - z.y * x.x };
  return { focalPx, cx: W / 2, cy: H / 2, rotation: [x.x, x.y, x.z, y.x, y.y, y.z, z.x, z.y, z.z], center };
}

/** Where a pixel's ray meets the ground (z = 0). */
function groundOf(pose: CameraPose, px: Vec2): Vec2 {
  const r = pose.rotation;
  const c = { x: (px.x - pose.cx) / pose.focalPx, y: (px.y - pose.cy) / pose.focalPx, z: 1 };
  // world direction = Rᵀ c
  const d = {
    x: r[0]! * c.x + r[3]! * c.y + r[6]! * c.z,
    y: r[1]! * c.x + r[4]! * c.y + r[7]! * c.z,
    z: r[2]! * c.x + r[5]! * c.y + r[8]! * c.z,
  };
  const t = -pose.center.z / d.z;
  return { x: pose.center.x + t * d.x, y: pose.center.y + t * d.y };
}

// camera ~1.1 km south-west of the house, 1 km up, looking north-east and down (~45°)
const truth = lookAt({ x: -800, y: -760, z: 1050 }, { x: 0, y: 0, z: 0 }, 11_000);

// a 12 × 8 m gable house, eaves at 3 m, ridge at 7 m, long side east–west
const eave = 3;
const ridge = 7;
const house: Vec3[][] = [
  [
    { x: -6, y: -4, z: eave },
    { x: 6, y: -4, z: eave },
    { x: 6, y: 0, z: ridge },
    { x: -6, y: 0, z: ridge },
  ],
  [
    { x: 6, y: 4, z: eave },
    { x: -6, y: 4, z: eave },
    { x: -6, y: 0, z: ridge },
    { x: 6, y: 0, z: ridge },
  ],
];

const close = (a: number, b: number, tol: number) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe('oblique camera pose (A2)', () => {
  it('a homography maps its four pairs exactly, and more pairs by least squares', () => {
    const src = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 5 },
      { x: 0, y: 5 },
      { x: 3, y: 2 },
    ];
    const hTrue = [2, 0.1, 100, -0.2, 1.5, 50, 0.001, 0.002, 1];
    const map = (h: number[], p: Vec2) => {
      const w = h[6]! * p.x + h[7]! * p.y + h[8]!;
      return { x: (h[0]! * p.x + h[1]! * p.y + h[2]!) / w, y: (h[3]! * p.x + h[4]! * p.y + h[5]!) / w };
    };
    const h = homography(
      src,
      src.map((p) => map(hTrue, p)),
    )!;
    for (const p of src) {
      const a = map(h, p);
      const b = map(hTrue, p);
      close(a.x, b.x, 1e-6);
      close(a.y, b.y, 1e-6);
    }
    expect(homography(src.slice(0, 3), src.slice(0, 3))).toBeNull();
  });

  it('pose from the frame’s ground corners: focal length, camera position and view', () => {
    const corners = {
      topLeft: groundOf(truth, { x: 0, y: 0 }),
      topRight: groundOf(truth, { x: W, y: 0 }),
      bottomRight: groundOf(truth, { x: W, y: H }),
      bottomLeft: groundOf(truth, { x: 0, y: H }),
    };
    const pose = poseFromGroundCorners(corners, W, H)!;
    close(pose.focalPx, truth.focalPx, 1);
    close(pose.center.x, truth.center.x, 0.05);
    close(pose.center.y, truth.center.y, 0.05);
    close(pose.center.z, truth.center.z, 0.05);
    // the house projects where the true camera puts it
    for (const ring of house)
      for (const p of ring) {
        const a = projectPoint(pose, p)!;
        const b = projectPoint(truth, p)!;
        close(a.x, b.x, 0.01);
        close(a.y, b.y, 0.01);
      }
    const view = viewOf(pose);
    close(view.azimuthDeg, 46.5, 1);
    expect(view.offNadirDeg).toBeGreaterThan(40);
    expect(view.offNadirDeg).toBeLessThan(55);
    // a roof point projects higher in the image than the ground under it
    expect(projectPoint(pose, { x: 0, y: 0, z: 7 })!.y).toBeLessThan(
      projectPoint(pose, { x: 0, y: 0, z: 0 })!.y,
    );
  });

  it('with the camera’s focal length fixed, noisy corners still give a close pose; focalOf takes the median', () => {
    const exact = {
      topLeft: groundOf(truth, { x: 0, y: 0 }),
      topRight: groundOf(truth, { x: W, y: 0 }),
      bottomRight: groundOf(truth, { x: W, y: H }),
      bottomLeft: groundOf(truth, { x: 0, y: H }),
    };
    // Fotoladu-like noise: corners 15 m off
    const noisy = {
      ...exact,
      topLeft: { x: exact.topLeft.x + 15, y: exact.topLeft.y - 10 },
      bottomRight: { x: exact.bottomRight.x - 12, y: exact.bottomRight.y + 8 },
    };
    const free = poseFromGroundCorners(noisy, W, H)!;
    const fixed = poseFromGroundCorners(noisy, W, H, truth.focalPx)!;
    expect(fixed.focalPx).toBe(truth.focalPx);
    // the house's size and shape in the image (what the edge fit needs; the edges fix where it is)
    const shapeErr = (pose: CameraPose) => {
      const pts = house.flat().map((p) => projectPoint(pose, p)!);
      const ref = house.flat().map((p) => projectPoint(truth, p)!);
      const span = (q: Vec2[]) => Math.hypot(q[0]!.x - q[2]!.x, q[0]!.y - q[2]!.y);
      const rel = (q: Vec2[]) => q.map((p) => ({ x: p.x - q[0]!.x, y: p.y - q[0]!.y }));
      const a = rel(pts);
      const b = rel(ref);
      return a.reduce((s, p, i) => s + Math.hypot(p.x - b[i]!.x, p.y - b[i]!.y), 0) / a.length / span(ref);
    };
    expect(shapeErr(fixed)).toBeLessThan(shapeErr(free));
    expect(Math.abs(free.focalPx - truth.focalPx)).toBeGreaterThan(Math.abs(fixed.focalPx - truth.focalPx));
    const frames = [exact, noisy, exact].map((corners) => ({ corners, widthPx: W, heightPx: H }));
    expect(focalOf(frames)!).toBeCloseTo(truth.focalPx, -1);
    expect(focalOf([])).toBeNull();
  });

  it('pose at a known camera height picks the focal length that puts the camera there', () => {
    const corners = {
      topLeft: groundOf(truth, { x: 0, y: 0 }),
      topRight: groundOf(truth, { x: W, y: 0 }),
      bottomRight: groundOf(truth, { x: W, y: H }),
      bottomLeft: groundOf(truth, { x: 0, y: H }),
    };
    const pose = poseAtHeight(corners, W, H, truth.center.z)!;
    close(pose.center.z, truth.center.z, 0.5);
    expect(Math.abs(pose.focalPx - truth.focalPx) / truth.focalPx).toBeLessThan(0.01);
    expect(poseAtHeight(corners, W, H, 5)).toBeNull();
  });

  it('admin correction (PnP): six clicked points pull a pose that is metres off back', () => {
    const off = perturb(truth, {
      w: { x: 0.004, y: -0.003, z: 0.002 },
      dc: { x: 4, y: -3, z: 2 },
      logF: 0.02,
    });
    const world = house
      .flat()
      .slice(0, 4)
      .concat([
        { x: -6, y: -4, z: 0 },
        { x: 6, y: 4, z: 0 },
      ]);
    const pairs = world.map((p) => ({ world: p, image: projectPoint(truth, p)! }));
    const before = Math.hypot(
      projectPoint(off, world[0]!)!.x - pairs[0]!.image.x,
      projectPoint(off, world[0]!)!.y - pairs[0]!.image.y,
    );
    expect(before).toBeGreaterThan(50);
    const { pose, rmsPx } = refinePoseOnPoints(off, pairs);
    expect(rmsPx).toBeLessThan(0.5);
    // a point that was not clicked lands too
    const ridgeEnd = { x: 6, y: 0, z: ridge };
    const a = projectPoint(pose, ridgeEnd)!;
    const b = projectPoint(truth, ridgeEnd)!;
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(1);
  });

  it('only facets that face the camera give edges', () => {
    // 45° down onto a 45° roof: both slopes are seen, the ridge is shared
    expect(visibleRoofSegments(house, truth)).toHaveLength(7);
    // a low camera in the south-west sees only the south slope
    const low = lookAt({ x: -800, y: -760, z: 450 }, { x: 0, y: 0, z: 0 }, 11_000);
    const segments = visibleRoofSegments(house, low);
    expect(segments).toHaveLength(4);
    expect(segments.every(([a, b]) => a.y <= 0 && b.y <= 0)).toBe(true);
  });
});

/** Draws the projected house edges into a crop around the house: white lines on grey noise. */
function render(
  pose: CameraPose,
  view: { originX: number; originY: number; scale: number },
  w: number,
  h: number,
): GrayImage {
  const data = new Uint8Array(w * h);
  let seed = 7;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    data[i] = 90 + (seed % 20);
  }
  const all: [Vec3, Vec3][] = house.flatMap((ring) =>
    ring.map((p, i) => [p, ring[(i + 1) % ring.length]!] as [Vec3, Vec3]),
  );
  // the walls' corners too, as a real photo shows them
  for (const c of [
    { x: -6, y: -4 },
    { x: 6, y: -4 },
  ])
    all.push([
      { ...c, z: 0 },
      { ...c, z: eave },
    ]);
  for (const [a, b] of all) {
    const pa = projectPoint(pose, a)!;
    const pb = projectPoint(pose, b)!;
    const ax = (pa.x - view.originX) * view.scale;
    const ay = (pa.y - view.originY) * view.scale;
    const bx = (pb.x - view.originX) * view.scale;
    const by = (pb.y - view.originY) * view.scale;
    const n = Math.ceil(Math.hypot(bx - ax, by - ay));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(ax + ((bx - ax) * i) / n);
      const y = Math.round(ay + ((by - ay) * i) / n);
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx >= 0 && yy >= 0 && xx < w && yy < h) data[yy * w + xx] = 230;
        }
    }
  }
  return { width: w, height: h, data };
}

describe('pose on the photo’s edges (A2)', () => {
  const centre = projectPoint(truth, { x: 0, y: 0, z: 3 })!;
  const view = { originX: Math.round(centre.x - 400), originY: Math.round(centre.y - 400), scale: 1 };
  const image = render(truth, view, 800, 800);
  const segments = visibleRoofSegments(house, truth);

  it('the distance map is 0 on an edge and grows away from it', () => {
    const map = edgeDistanceMap(image);
    const p = projectPoint(truth, { x: 0, y: -4, z: eave })!;
    const x = Math.round(p.x - view.originX);
    const y = Math.round(p.y - view.originY);
    expect(Math.min(...map.maps.map((m) => m[y * map.width + x]!))).toBeLessThan(2);
    expect(map.maps).toHaveLength(8);
    expect(edgeCost(map, truth, segments, view, 8)).toBeLessThan(1.5);
  });

  it('a pose from corners a few metres off comes back onto the house', () => {
    const off = perturb(truth, { w: { x: 0.001, y: -0.001, z: 0.001 }, dc: { x: 4.5, y: -3, z: 1 } });
    const result = refinePoseOnEdges(off, segments, image, view, { searchM: 8 });
    expect(result.costBefore).toBeGreaterThan(5);
    expect(result.costAfter).toBeLessThan(1.5);
    // every roof corner within 3 px (~0.1 m at 4 cm/px)
    for (const p of house.flat()) {
      const a = projectPoint(result.pose, p)!;
      const b = projectPoint(truth, p)!;
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(3);
    }
  });
});
