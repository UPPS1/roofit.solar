// A gable wall in the customer view is one span. The saved facade may split that span into the
// two edges that meet under the ridge. These helpers place an opening back onto the full span.

export type PlanPoint = { x: number; y: number };

/** 0–1 along a→b when `p` lies on that segment, otherwise null. */
export function fractionAlong(a: PlanPoint, b: PlanPoint, p: PlanPoint): number | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 < 0.04) return null;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  if (t < -0.03 || t > 1.03) return null;
  const dist = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  if (dist > 0.45) return null;
  return Math.min(1, Math.max(0, t));
}

/** `centerAlong` and `width` are fractions of a shorter piece. Return them as fractions of a→b. */
export function placeOnSpan(ta: number, tb: number, centerAlong: number, width: number) {
  return {
    centerAlong: ta + (tb - ta) * centerAlong,
    width: width * Math.abs(tb - ta),
  };
}
