/**
 * Pure geometry for hand pose detection, ported from the validated Phase 0 spike.
 * All tuned constants and load-bearing mechanisms must survive the port intact.
 * Changing a constant requires re-running the 60 s idle test, not a code review.
 */

export interface Landmark {
  x: number;
  y: number;
  z?: number;
}

// Landmark indices into MediaPipe's 21-point hand model.
// These are fixed by the model and must not change.
export const L = {
  WRIST: 0,
  THUMB: 4,
  INDEX: 8,
  MIDDLE: 12,
  RING: 16,
  PINKY: 20,
  INDEX_MCP: 5,
  MIDDLE_MCP: 9,
  RING_MCP: 13,
  PINKY_MCP: 17,
} as const;

/**
 * Euclidean distance between two landmarks.
 * z defaults to 0 if not provided, since 2D poses omit depth.
 */
export function dist(a: Landmark, b: Landmark): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = (a.z ?? 0) - (b.z ?? 0);
  return Math.hypot(dx, dy, dz);
}

/**
 * Hand span: wrist to middle MCP, used to normalize every threshold.
 * This makes every pose classify identically at any distance from the camera.
 * Returns a small positive number (1e-6) instead of zero to avoid division by zero.
 */
export function handSpan(lm: readonly Landmark[]): number {
  return dist(lm[L.WRIST]!, lm[L.MIDDLE_MCP]!) || 1e-6;
}

/**
 * Palm center: average of wrist and the four knuckles (MCP joints).
 *
 * CRITICAL: This is NOT a whole-hand centroid. A centroid includes the fingertips,
 * so uncurling your fingers drags the centroid toward them even when your hand has
 * not moved an inch. This drift was the primary failure mode in the spike's release
 * phase. The wrist and knuckles do not move when fingers open, so a palm anchor is
 * invariant to the one motion that was polluting the signal.
 */
export function palmCenter(lm: readonly Landmark[]): Landmark {
  const pts: readonly number[] = [L.WRIST, L.INDEX_MCP, L.MIDDLE_MCP, L.RING_MCP, L.PINKY_MCP];
  let sumX = 0;
  let sumY = 0;
  for (const i of pts) {
    sumX += lm[i]!.x;
    sumY += lm[i]!.y;
  }
  return {
    x: sumX / pts.length,
    y: sumY / pts.length,
  };
}

/**
 * How far a fingertip reaches from the wrist, in hand-spans.
 * Curled fingers sit close; extended ones reach far. This one measure separates
 * every pose: a fist has all four fingers curled, a pinch leaves ring and pinky out.
 */
export function reach(lm: readonly Landmark[], tip: number): number {
  return dist(lm[tip]!, lm[L.WRIST]!) / handSpan(lm);
}

// Tuned constants from the spike. Do not change without re-running the 60 s idle test.
// These values were arrived at empirically and have measurement-specific rationale.
export const CURLED = 1.35; // below this, a finger is folded into the palm
export const PINCH_GAP = 0.75; // thumb-to-fingertip gap that counts as a pinch
export const FIST_SOLID = 1.15; // fully closed, used for grading
export const PINCH_SOLID = 0.35; // fingers definitely touching, used for grading

/**
 * Clamp a value to [0, 1].
 */
function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/**
 * Is the hand in a closed fist? A fist requires ALL four fingers curled.
 *
 * Order matters: a fist also closes the thumb-to-fingertip gap, so checking
 * pinch first would swallow every fist. Check fist first.
 */
export function isFist(lm: readonly Landmark[]): boolean {
  return (
    reach(lm, L.INDEX) < CURLED &&
    reach(lm, L.MIDDLE) < CURLED &&
    reach(lm, L.RING) < CURLED &&
    reach(lm, L.PINKY) < CURLED
  );
}

/**
 * Distance from the thumb to whichever of index/middle is nearest, in hand-spans.
 */
export function pinchGap(lm: readonly Landmark[]): number {
  return (
    Math.min(dist(lm[L.THUMB]!, lm[L.INDEX]!), dist(lm[L.THUMB]!, lm[L.MIDDLE]!)) /
    handSpan(lm)
  );
}

/**
 * Is the hand pinching? Requires a small thumb-to-fingertip gap but NOT a fist.
 *
 * Rationale: In v3, checking for the index to be EXTENDED was self-defeating,
 * because pinching the thumb inward to reach the index also curls the index.
 * Ordering solves it: a fist checks ALL four fingers are curled. A pinch leaves
 * ring and pinky out, so either index or middle alone is enough to pinch.
 */
export function isPinching(lm: readonly Landmark[]): boolean {
  return pinchGap(lm) < PINCH_GAP && !isFist(lm);
}

/**
 * How solidly a pose is held, graded 0..1.
 *
 * A pose is not binary in practice: opening a fist walks the fingers out gradually,
 * and isFist() stays true until the very last finger crosses the line. Those
 * in-between frames are where release drift comes from — the gesture is nominally
 * held while the hand is already moving. Grading the pose lets motion stop before
 * the pose formally breaks, which is what kills release drift.
 *
 * Returns a value clamped to [0, 1].
 */
export function poseQuality(lm: readonly Landmark[], pose: 'fist' | 'pinch'): number {
  if (pose === 'fist') {
    const worst = Math.max(
      reach(lm, L.INDEX),
      reach(lm, L.MIDDLE),
      reach(lm, L.RING),
      reach(lm, L.PINKY)
    );
    return clamp01((CURLED - worst) / (CURLED - FIST_SOLID));
  }

  if (pose === 'pinch') {
    return clamp01((PINCH_GAP - pinchGap(lm)) / (PINCH_GAP - PINCH_SOLID));
  }

  return 1;
}
