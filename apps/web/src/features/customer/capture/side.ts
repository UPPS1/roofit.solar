// FE-11.1: which wall a photo shows, from where the phone was and which way it looked (roadmap D3).
// GPS on a phone is often 5–15 m off, about the size of a house, so the heading carries most of the
// weight: a wall is a candidate when the camera looks at its outside face.
import type { Position } from '@roofit/contracts';
import { PHONE_HFOV_DEG, type CaptureSpot } from './spots';
import { angleDiff, bearingDeg, type PlanFrame, type Wall } from './walls';

export type DeviceReading = {
  /** [lon, lat], when the customer allowed location. */
  position?: Position;
  accuracyM?: number;
  /** Camera direction, 0 = north, clockwise, when the customer allowed the compass. */
  headingDeg?: number;
  pitchDeg?: number;
};

export type SideGuess = {
  wallIds: string[];
  /** Outward direction of what the camera sees (two walls: between them). */
  facingDeg: number;
  /** 0–1: how sure the guess is. */
  confidence: number;
};

/** A position less accurate than this only narrows the walls down by side, not by place. */
const USEFUL_ACCURACY_M = 20;
/** The camera must look at the wall's face within this angle. */
const MAX_FACE_ANGLE_DEG = 70;

function midBearing(a: number, b: number): number {
  const ra = (a * Math.PI) / 180;
  const rb = (b * Math.PI) / 180;
  return bearingDeg(Math.sin(ra) + Math.sin(rb), Math.cos(ra) + Math.cos(rb));
}

/**
 * The best guess of the photographed wall(s), or null when the reading says nothing (no heading).
 * Two walls come back when both are clearly in view (a corner shot).
 */
export function guessSide(walls: Wall[], frame: PlanFrame, reading: DeviceReading): SideGuess | null {
  const heading = reading.headingDeg;
  if (heading === undefined || walls.length === 0) return null;
  const cam =
    reading.position && (reading.accuracyM ?? Infinity) <= USEFUL_ACCURACY_M
      ? frame.toPlan(reading.position)
      : null;

  const scored = walls
    .map((w) => {
      // the camera looks against the wall's outward normal
      const face = angleDiff((heading + 180) % 360, w.facingDeg);
      if (face > MAX_FACE_ANGLE_DEG) return null;
      let score = 1 - face / MAX_FACE_ANGLE_DEG;
      if (cam) {
        const toMid = { x: w.mid.x - cam.x, y: w.mid.y - cam.y };
        const nx = Math.sin((w.facingDeg * Math.PI) / 180);
        const ny = Math.cos((w.facingDeg * Math.PI) / 180);
        // in front of the wall: the camera is on the outside (allow the GPS error)
        const outside = -(toMid.x * nx + toMid.y * ny);
        if (outside < -(reading.accuracyM ?? 0)) return null;
        // the wall's middle is within the picture
        const off = angleDiff(bearingDeg(toMid.x, toMid.y), heading);
        if (off > PHONE_HFOV_DEG / 2 + 15) return null;
        score *= 1 - off / 180;
        score *= w.lengthM / (w.lengthM + 2); // a long wall is the likelier subject
      } else {
        score *= 0.6 * (w.lengthM / (w.lengthM + 4));
      }
      return { w, score };
    })
    .filter((s): s is { w: Wall; score: number } => s !== null)
    .sort((p, q) => q.score - p.score);

  const best = scored[0];
  if (!best) return null;
  const second = scored[1];
  // two neighbouring walls nearly as likely: a corner
  const gap = second ? Math.abs(walls.indexOf(best.w) - walls.indexOf(second.w)) : 0;
  const neighbours = gap === 1 || gap === walls.length - 1;
  if (
    second &&
    neighbours &&
    second.score > best.score * 0.7 &&
    angleDiff(best.w.facingDeg, second.w.facingDeg) >= 30
  ) {
    const pair = [best.w, second.w].sort((p, q) => walls.indexOf(p) - walls.indexOf(q));
    return {
      wallIds: pair.map((w) => w.id),
      facingDeg: midBearing(best.w.facingDeg, second.w.facingDeg),
      confidence: Math.min(1, (best.score + second.score) / 2),
    };
  }
  return { wallIds: [best.w.id], facingDeg: best.w.facingDeg, confidence: Math.min(1, best.score) };
}

/** Does the guess agree with the spot the customer was sent to? One shared wall is enough. */
export function matchesSpot(guess: SideGuess, spot: CaptureSpot): boolean {
  return guess.wallIds.some((id) => spot.wallIds.includes(id));
}
