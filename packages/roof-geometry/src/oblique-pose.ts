// Camera pose of an oblique aerial photo (roadmap A2, ADR 0004 §3).
//
// World frame: EPSG:3301 metres minus an origin near the house (east, north), z = height above the
// house's ground. Camera: pinhole, principal point in the image centre, square pixels, no lens
// distortion (Fotoladu publishes no calibration). Image x to the right, y down.
//
//   x_cam = R · (X − C),   pixel = (f · x_cam.x / x_cam.z + cx, f · x_cam.y / x_cam.z + cy)
//
// 1. `poseFromGroundCorners`: Fotoladu gives where the four image corners fall on the ground. The
//    ground-to-image homography of those four pairs, decomposed with the principal point known,
//    gives the focal length, the rotation and the camera centre.
// 2. `refinePoseOnEdges` (refine.ts): moves the pose until the LOD2 roof edges lie on the edges in
//    the photo.
// 3. `refinePoseOnPoints`: Levenberg–Marquardt on clicked point pairs (admin correction, PnP).
import type { Vec2, Vec3 } from './types';

export type CameraPose = {
  /** Focal length in pixels of the full-resolution frame. */
  focalPx: number;
  /** Principal point (the image centre). */
  cx: number;
  cy: number;
  /** World → camera rotation, row-major 3 × 3. */
  rotation: number[];
  /** Camera centre in the world frame (metres). */
  center: Vec3;
};

export type Mat3 = number[];

const dot = (a: Vec3, b: Vec3) => a.x * b.x + a.y * b.y + a.z * b.z;
const sub = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a: Vec3, s: number): Vec3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
const cross = (a: Vec3, b: Vec3): Vec3 => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const norm = (a: Vec3) => Math.hypot(a.x, a.y, a.z);
const unit = (a: Vec3) => scale(a, 1 / norm(a));

const row = (m: Mat3, i: number): Vec3 => ({ x: m[3 * i]!, y: m[3 * i + 1]!, z: m[3 * i + 2]! });
export const matMul = (a: Mat3, b: Mat3): Mat3 => {
  const out: number[] = [];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      out.push(a[3 * i]! * b[j]! + a[3 * i + 1]! * b[3 + j]! + a[3 * i + 2]! * b[6 + j]!);
  return out;
};
const apply = (m: Mat3, v: Vec3): Vec3 => ({
  x: dot(row(m, 0), v),
  y: dot(row(m, 1), v),
  z: dot(row(m, 2), v),
});

/** Rotation matrix of a rotation vector (axis × angle in radians), Rodrigues. */
export function rodrigues(w: Vec3): Mat3 {
  const th = norm(w);
  if (th < 1e-12) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const k = scale(w, 1 / th);
  const c = Math.cos(th);
  const s = Math.sin(th);
  const v = 1 - c;
  return [
    c + k.x * k.x * v,
    k.x * k.y * v - k.z * s,
    k.x * k.z * v + k.y * s,
    k.y * k.x * v + k.z * s,
    c + k.y * k.y * v,
    k.y * k.z * v - k.x * s,
    k.z * k.x * v - k.y * s,
    k.z * k.y * v + k.x * s,
    c + k.z * k.z * v,
  ];
}

/** Pixel of a world point, null behind the camera. */
export function projectPoint(pose: CameraPose, p: Vec3): Vec2 | null {
  const c = apply(pose.rotation, sub(p, pose.center));
  if (c.z <= 1e-6) return null;
  return { x: (pose.focalPx * c.x) / c.z + pose.cx, y: (pose.focalPx * c.y) / c.z + pose.cy };
}

/** Direction the camera looks (world), and its tilt from straight down in degrees. */
export function viewOf(pose: CameraPose): { azimuthDeg: number; offNadirDeg: number } {
  const forward = row(pose.rotation, 2);
  const az = (Math.atan2(forward.x, forward.y) * 180) / Math.PI;
  const offNadirDeg = (Math.acos(Math.max(-1, Math.min(1, -forward.z))) * 180) / Math.PI;
  return { azimuthDeg: ((az % 360) + 360) % 360, offNadirDeg };
}

/** Solves A x = b (n × n, Gaussian elimination with partial pivoting). Null when singular. */
export function solveLinear(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((r, i) => [...r, b[i]!]);
  for (let col = 0; col < n; col++) {
    let p = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[p]![col]!)) p = r;
    if (Math.abs(m[p]![col]!) < 1e-15) return null;
    [m[col], m[p]] = [m[p]!, m[col]!];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]! / m[col]![col]!;
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r]![c]! -= f * m[col]![c]!;
    }
  }
  return m.map((r, i) => r[n]! / r[i]!);
}

/**
 * Homography (row-major 3 × 3, h33 = 1) mapping `src` onto `dst`, least squares for more than four
 * pairs. Points are normalised first so metres and pixels of very different size stay stable.
 */
export function homography(src: readonly Vec2[], dst: readonly Vec2[]): Mat3 | null {
  if (src.length < 4 || src.length !== dst.length) return null;
  const norming = (pts: readonly Vec2[]) => {
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const d = pts.reduce((s, p) => s + Math.hypot(p.x - mx, p.y - my), 0) / pts.length || 1;
    const k = Math.SQRT2 / d;
    return {
      t: [k, 0, -k * mx, 0, k, -k * my, 0, 0, 1],
      f: (p: Vec2) => ({ x: k * (p.x - mx), y: k * (p.y - my) }),
    };
  };
  const ns = norming(src);
  const nd = norming(dst);
  const ata = Array.from({ length: 8 }, () => new Array<number>(8).fill(0));
  const atb = new Array<number>(8).fill(0);
  const add = (r: number[], v: number) => {
    for (let i = 0; i < 8; i++) {
      atb[i]! += r[i]! * v;
      for (let j = 0; j < 8; j++) ata[i]![j]! += r[i]! * r[j]!;
    }
  };
  for (let i = 0; i < src.length; i++) {
    const { x, y } = ns.f(src[i]!);
    const { x: u, y: v } = nd.f(dst[i]!);
    add([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    add([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  }
  const h = solveLinear(ata, atb);
  if (!h) return null;
  // H = Td⁻¹ · Hn · Ts
  const hn = [...h, 1];
  const k = nd.t[0]!;
  const tdInv = [1 / k, 0, -nd.t[2]! / k, 0, 1 / k, -nd.t[5]! / k, 0, 0, 1];
  const out = matMul(matMul(tdInv, hn), ns.t);
  return out.map((v) => v / out[8]!);
}

/**
 * Pose from the ground → image homography of a frame whose principal point is known. Null when the
 * homography does not fit a camera (focal length not real, or the ground behind the camera).
 * `focalPx` fixes the focal length (the camera's, from many frames) instead of fitting it.
 */
export function poseFromGroundHomography(
  h: Mat3,
  widthPx: number,
  heightPx: number,
  focalPx?: number,
): CameraPose | null {
  const cx = widthPx / 2;
  const cy = heightPx / 2;
  // move the principal point to the origin
  const g = [
    h[0]! - cx * h[6]!,
    h[1]! - cx * h[7]!,
    h[2]! - cx * h[8]!,
    h[3]! - cy * h[6]!,
    h[4]! - cy * h[7]!,
    h[5]! - cy * h[8]!,
    h[6]!,
    h[7]!,
    h[8]!,
  ];
  const col = (j: number): Vec3 => ({ x: g[j]!, y: g[3 + j]!, z: g[6 + j]! });
  const [h1, h2, h3] = [col(0), col(1), col(2)];
  // r1 ⟂ r2 and |r1| = |r2| with K = diag(f, f, 1): two estimates of f²
  const estimates: number[] = [];
  if (Math.abs(h1.z * h2.z) > 1e-18) {
    const a = -(h1.x * h2.x + h1.y * h2.y) / (h1.z * h2.z);
    if (a > 0) estimates.push(a);
  }
  if (Math.abs(h2.z * h2.z - h1.z * h1.z) > 1e-18) {
    const b = (h1.x * h1.x + h1.y * h1.y - h2.x * h2.x - h2.y * h2.y) / (h2.z * h2.z - h1.z * h1.z);
    if (b > 0) estimates.push(b);
  }
  if (estimates.length === 0 && focalPx === undefined) return null;
  const f = focalPx ?? Math.sqrt(estimates.reduce((s, v) => s + v, 0) / estimates.length);
  const kInv = (v: Vec3): Vec3 => ({ x: v.x / f, y: v.y / f, z: v.z });
  let r1 = kInv(h1);
  let r2 = kInv(h2);
  let t = kInv(h3);
  const lambda = 2 / (norm(r1) + norm(r2));
  [r1, r2, t] = [scale(r1, lambda), scale(r2, lambda), scale(t, lambda)];
  // the ground origin is in front of the camera
  if (t.z < 0) [r1, r2, t] = [scale(r1, -1), scale(r2, -1), scale(t, -1)];
  r1 = unit(r1);
  r2 = unit(sub(r2, scale(r1, dot(r1, r2))));
  const r3 = cross(r1, r2);
  // columns r1 r2 r3 → row-major
  const rotation = [r1.x, r2.x, r3.x, r1.y, r2.y, r3.y, r1.z, r2.z, r3.z];
  // C = −Rᵀ t
  const rt = (v: Vec3): Vec3 => ({
    x: rotation[0]! * v.x + rotation[3]! * v.y + rotation[6]! * v.z,
    y: rotation[1]! * v.x + rotation[4]! * v.y + rotation[7]! * v.z,
    z: rotation[2]! * v.x + rotation[5]! * v.y + rotation[8]! * v.z,
  });
  const center = scale(rt(t), -1);
  if (center.z <= 0) return null;
  return { focalPx: f, cx, cy, rotation, center };
}

export type GroundCornersLocal = { topLeft: Vec2; topRight: Vec2; bottomRight: Vec2; bottomLeft: Vec2 };

/**
 * Pose from where the frame's four corners fall on the ground (world frame, z = 0).
 *
 * Fotoladu's corners are not exact, so the focal length fitted from one frame scatters (an a7r3 frame
 * gave 16 000–29 000 px around a median of 18 800). With `focalPx` (the median of the camera's frames,
 * `focalOf`) the pose is fitted to the four corners with that focal length instead.
 */
export function poseFromGroundCorners(
  corners: GroundCornersLocal,
  widthPx: number,
  heightPx: number,
  focalPx?: number,
): CameraPose | null {
  const ground = [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft];
  const image = [
    { x: 0, y: 0 },
    { x: widthPx, y: 0 },
    { x: widthPx, y: heightPx },
    { x: 0, y: heightPx },
  ];
  const h = homography(ground, image);
  const start = h ? poseFromGroundHomography(h, widthPx, heightPx, focalPx) : null;
  if (!start || focalPx === undefined) return start;
  const pairs = ground.map((g, i) => ({ world: { x: g.x, y: g.y, z: 0 }, image: image[i]! }));
  return refinePoseOnPoints(start, pairs, { fitFocal: false }).pose;
}

/**
 * Pose from the ground corners with the focal length chosen so the camera is `cameraHeightM` above
 * the ground. Fotoladu gives the flight height; on a7r3 frames the corner fit's camera height plus the
 * ground's height above sea level was within 2 % of it, so it fixes the scale better than one
 * frame's corners do. Null when no focal length between 2 000 and 300 000 px reaches the height.
 */
export function poseAtHeight(
  corners: GroundCornersLocal,
  widthPx: number,
  heightPx: number,
  cameraHeightM: number,
): CameraPose | null {
  const heightAt = (f: number) => poseFromGroundCorners(corners, widthPx, heightPx, f)?.center.z ?? NaN;
  let lo = Math.log(2_000);
  let hi = Math.log(300_000);
  const hLo = heightAt(Math.exp(lo));
  const hHi = heightAt(Math.exp(hi));
  if (!Number.isFinite(hLo) || !Number.isFinite(hHi)) return null;
  const rising = hHi > hLo;
  if ((cameraHeightM - hLo) * (cameraHeightM - hHi) > 0) return null;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    const h = heightAt(Math.exp(mid));
    if (!Number.isFinite(h)) return null;
    if (h < cameraHeightM === rising) lo = mid;
    else hi = mid;
  }
  return poseFromGroundCorners(corners, widthPx, heightPx, Math.exp((lo + hi) / 2));
}

/** The focal length of a camera from many of its frames: the median of the per-frame fits. */
export function focalOf(
  frames: readonly { corners: GroundCornersLocal; widthPx: number; heightPx: number }[],
): number | null {
  const fs = frames
    .map((f) => poseFromGroundCorners(f.corners, f.widthPx, f.heightPx)?.focalPx)
    .filter((f): f is number => f !== undefined && Number.isFinite(f))
    .sort((a, b) => a - b);
  return fs.length === 0 ? null : fs[Math.floor(fs.length / 2)]!;
}

/** A small change of a pose: rotation vector (camera frame), centre shift (m), focal scale (log). */
export type PoseDelta = { w: Vec3; dc: Vec3; logF?: number };

export function perturb(pose: CameraPose, d: PoseDelta): CameraPose {
  return {
    ...pose,
    focalPx: pose.focalPx * Math.exp(d.logF ?? 0),
    rotation: matMul(rodrigues(d.w), pose.rotation),
    center: { x: pose.center.x + d.dc.x, y: pose.center.y + d.dc.y, z: pose.center.z + d.dc.z },
  };
}

const deltaOf = (p: readonly number[], withF: boolean): PoseDelta => ({
  w: { x: p[0]!, y: p[1]!, z: p[2]! },
  dc: { x: p[3]!, y: p[4]!, z: p[5]! },
  ...(withF ? { logF: p[6]! } : {}),
});

export type PointPair = { world: Vec3; image: Vec2 };

/**
 * Admin correction (PnP): Levenberg–Marquardt from `start` on clicked pairs. Four pairs fit the six
 * pose parameters; from six on the focal length is fitted too. Returns the pose and the RMS error
 * in pixels.
 */
export function refinePoseOnPoints(
  start: CameraPose,
  pairs: readonly PointPair[],
  opts: { fitFocal?: boolean; iterations?: number } = {},
): { pose: CameraPose; rmsPx: number } {
  const withF = opts.fitFocal ?? pairs.length >= 6;
  const n = withF ? 7 : 6;
  const residuals = (p: readonly number[]): number[] => {
    const pose = perturb(start, deltaOf(p, withF));
    return pairs.flatMap(({ world, image }) => {
      const q = projectPoint(pose, world);
      return q ? [q.x - image.x, q.y - image.y] : [1e4, 1e4];
    });
  };
  const steps = [1e-6, 1e-6, 1e-6, 1e-3, 1e-3, 1e-3, 1e-6];
  let p = new Array<number>(n).fill(0);
  let r = residuals(p);
  let cost = r.reduce((s, v) => s + v * v, 0);
  let lambda = 1e-3;
  for (let it = 0; it < (opts.iterations ?? 100); it++) {
    const jac = r.map(() => new Array<number>(n).fill(0));
    for (let k = 0; k < n; k++) {
      const q = [...p];
      q[k]! += steps[k]!;
      const rk = residuals(q);
      for (let i = 0; i < r.length; i++) jac[i]![k] = (rk[i]! - r[i]!) / steps[k]!;
    }
    const jtj = Array.from({ length: n }, (_, i) =>
      Array.from({ length: n }, (_, j) => jac.reduce((s, row) => s + row[i]! * row[j]!, 0)),
    );
    const jtr = Array.from({ length: n }, (_, i) => jac.reduce((s, row, k) => s + row[i]! * r[k]!, 0));
    let improved = false;
    for (let tries = 0; tries < 10 && !improved; tries++) {
      const a = jtj.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lambda) + 1e-12 : v)));
      const step = solveLinear(
        a,
        jtr.map((v) => -v),
      );
      if (!step) {
        lambda *= 10;
        continue;
      }
      const q = p.map((v, i) => v + step[i]!);
      const rq = residuals(q);
      const cq = rq.reduce((s, v) => s + v * v, 0);
      if (cq < cost) {
        [p, r, cost] = [q, rq, cq];
        lambda = Math.max(lambda / 10, 1e-9);
        improved = true;
      } else lambda *= 10;
    }
    if (!improved || cost < 1e-10) break;
  }
  return { pose: perturb(start, deltaOf(p, withF)), rmsPx: Math.sqrt(cost / Math.max(1, pairs.length)) };
}
