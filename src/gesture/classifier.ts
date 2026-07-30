/**
 * Gesture state machine, ported from the validated Phase 0 spike.
 * All tuned constants and debouncing logic must survive the port intact.
 * Changing a constant requires re-running the 60 s idle test, not a code review.
 */

import type { Landmark } from './landmarks';
import {
  isFist,
  isPinching,
  palmCenter,
  poseQuality,
  dist,
} from './landmarks';

export type Pose = 'pinch' | 'zoom' | 'fist';
export type GestureCommand =
  | { kind: 'pan'; dx: number; dy: number }
  | { kind: 'dolly'; delta: number }
  | { kind: 'orbit'; dx: number; dy: number };

// Tuned constants from the spike. Do not change without re-running the 60 s idle test.
export const POSE_FRAMES = 3; // consecutive frames holding a pose before it engages
export const ENGAGE_AT = 0.35; // quality needed to START moving
export const KEEP_AT = 0.18; // lower bar to KEEP moving (hysteresis)
export const RELEASE_DROP = 0.07; // fast-below-slow gap that counts as letting go
export const Q_FAST = 0.35; // fast quality smoothing factor
export const Q_SLOW = 0.08; // slow quality smoothing factor
export const MAX_STEP_PER_SEC = 2.6; // frame-widths/sec; anything faster is an artifact

/**
 * Output gains: how much camera movement a unit of hand travel buys.
 *
 * These are NOT in the same category as the constants above. Everything above
 * decides *whether* a pose is held, so changing one changes what the classifier
 * fires on and invalidates the 60 s idle test, which counts false activations.
 * A gain is applied after that decision and cannot affect it, so these are
 * tunable on feel alone.
 *
 * Pan sits below rotate because a pinch tracks more precisely than a fist —
 * thumb and index stay visible, where a fist occludes its own fingers — so the
 * same hand travel carries less noise and needs less damping to feel steady.
 */
/**
 * Down from -7.5 in two steps: -4.875, then a further 30%. Panning overshot -
 * a pinch tracks precisely, thumb and index stay visible where a fist occludes
 * its own fingers, so the hand expects the molecule to follow it and a small
 * drag was throwing the structure past the edge of the viewport.
 *
 * This is now well below the rotate gain, which is the right ordering: the
 * precise pose needs the least amplification to feel like direct manipulation.
 */
export const PAN_GAIN = -3.4;
/**
 * Nudged up from -8.5. Small on purpose: a fist occludes its own fingers, so
 * rotation carries more tracking noise than a pinch does, and a gain amplifies
 * the noise along with the signal.
 */
export const ORBIT_GAIN = -9.5;
export const DOLLY_GAIN = 14;

/**
 * Reject impossible per-frame jumps — tracking glitches, not hands.
 * The budget scales with elapsed time: a fixed per-frame cap silently rejects
 * real motion whenever a frame is dropped and the next one covers twice the distance,
 * which reads as stutter.
 */
function step(
  now: Landmark,
  prev: Landmark,
  dtSeconds: number
): { dx: number; dy: number } {
  const dx = now.x - prev.x;
  const dy = now.y - prev.y;
  const budget = MAX_STEP_PER_SEC * Math.min(dtSeconds, 0.1);
  return Math.hypot(dx, dy) > budget ? { dx: 0, dy: 0 } : { dx, dy };
}

interface ClassifierState {
  active: Pose | null;
  counts: Record<Pose, number>;
  prevPinchC: Landmark | null;
  prevZoomDist: number | null;
  prevFistC: Landmark | null;
  poseStreak: number;
  poseCandidate: Pose | null;
  qFast: number | null;
  qSlow: number | null;
  lastQuality: number;
  lastMoving: boolean;
}

/**
 * Gesture classifier: pure state machine that converts hand landmarks and
 * pose classifications into camera commands.
 *
 * Poses are mutually exclusive, so arbitration is a consequence of
 * classification rather than a priority table. Every gesture is pose-gated.
 * Motion-gating (v2 palm rotate, swipe) failed because idle hands drift,
 * and any threshold low enough to catch intent also catches tremor.
 * A pose is binary: you are making it or you are not.
 */
export class GestureClassifier {
  private state: ClassifierState;

  constructor() {
    this.state = {
      active: null,
      counts: { pinch: 0, zoom: 0, fist: 0 },
      prevPinchC: null,
      prevZoomDist: null,
      prevFistC: null,
      poseStreak: 0,
      poseCandidate: null,
      qFast: null,
      qSlow: null,
      lastQuality: 0,
      lastMoving: false,
    };
  }

  /**
   * Should this frame's hand movement drive the scene?
   *
   * Two ways to say no: the pose is not solidly held (mid-transition), or its
   * quality is actively FALLING, which means the hand is opening even if the
   * pose technically still registers. Either way the anchor still updates,
   * so motion resumes without a jump if the user re-tightens their grip.
   */
  private motionAllowed(quality: number): boolean {
    this.state.qFast =
      this.state.qFast == null
        ? quality
        : this.state.qFast + Q_FAST * (quality - this.state.qFast);
    this.state.qSlow =
      this.state.qSlow == null
        ? quality
        : this.state.qSlow + Q_SLOW * (quality - this.state.qSlow);

    const releasing =
      (this.state.qSlow ?? 0) - (this.state.qFast ?? 0) > RELEASE_DROP;

    // Hysteresis: harder to start than to continue, so a mid-drag dip in
    // tracking confidence does not interrupt a gesture already underway.
    const bar = this.state.lastMoving ? KEEP_AT : ENGAGE_AT;
    return (this.state.qFast ?? 0) >= bar && !releasing;
  }

  /**
   * Asymmetric debounce: slow to engage, instant to release.
   *
   * Engaging needs a few consecutive frames, which kills single-frame landmark
   * glitches behind stray fires. Releasing must NOT wait — every frame spent
   * waiting is a frame the gesture keeps driving the scene while the hand is
   * already opening. Slow-in, fast-out.
   */
  private debounced(pose: Pose | null): Pose | null {
    if (pose === null) {
      this.state.poseCandidate = null;
      this.state.poseStreak = 0;
      return null;
    }

    if (pose === this.state.poseCandidate) {
      this.state.poseStreak++;
    } else {
      this.state.poseCandidate = pose;
      this.state.poseStreak = 1;
    }

    return this.state.poseStreak >= POSE_FRAMES ? pose : null;
  }

  /**
   * Update the classifier with new hand landmarks and elapsed time.
   * Returns the current pose, the command to emit (or null), and state diagnostics.
   */
  update(
    hands: readonly Landmark[][],
    dtSeconds: number
  ): {
    pose: Pose | null;
    command: GestureCommand | null;
    quality: number;
    moving: boolean;
  } {
    // Resolve the pose first, debounce it, then act. Poses are mutually exclusive,
    // so arbitration falls out of the classification rather than needing priority
    // rules to referee overlapping motion signals.
    //
    // Zoom needs BOTH hands closed into fists. Merely having two hands in frame
    // is not an intent signal — people rest both hands on a desk. Two deliberate fists is.
    let pose: Pose | null = null;
    let actor: Landmark[] = [];

    if (hands.length >= 2 && hands[0] && hands[1] && isFist(hands[0]) && isFist(hands[1])) {
      pose = 'zoom';
      actor = hands[0];
    } else if (hands.length > 0 && hands[0]) {
      // One-handed poses. With two hands up but only one posed, act on the posed
      // one — otherwise resting your left hand in frame would block your right.
      const posed = hands.find((h) => h && (isFist(h) || isPinching(h)));
      if (posed) {
        actor = posed;
        // Fist first: a fist also closes the thumb-to-fingertip gap, so checking
        // pinch first would swallow every fist.
        pose = isFist(posed) ? 'fist' : 'pinch';
      }
    }

    const settled = this.debounced(pose);

    // Pose dropped: release whatever was held and reset its drag anchor.
    if (settled !== this.state.active) {
      this.state.active = settled;
      this.state.prevZoomDist = null;
      this.state.prevPinchC = null;
      this.state.prevFistC = null;
      if (settled) {
        this.state.counts[settled]++;
      }
    }

    if (!settled) {
      this.state.qFast = null;
      this.state.qSlow = null;
      this.state.lastMoving = false;
      return { pose: null, command: null, quality: 0, moving: false };
    }

    // Zoom is only as solid as the looser of the two fists.
    const quality =
      settled === 'zoom' && hands[0] && hands[1]
        ? Math.min(poseQuality(hands[0], 'fist'), poseQuality(hands[1], 'fist'))
        : settled === 'pinch' || settled === 'fist'
          ? poseQuality(actor, settled)
          : 0;

    const moving = this.motionAllowed(quality);
    this.state.lastQuality = quality;
    this.state.lastMoving = moving;

    // Emit the appropriate command based on the settled pose.
    let command: GestureCommand | null = null;

    // --- zoom: two closed fists, distance between them drives the dolly ---
    if (settled === 'zoom' && hands[0] && hands[1]) {
      const d = dist(palmCenter(hands[0]), palmCenter(hands[1]));
      if (this.state.prevZoomDist != null && moving) {
        const delta = d - this.state.prevZoomDist;
        if (Math.abs(delta) <= MAX_STEP_PER_SEC * Math.min(dtSeconds, 0.1)) {
          // Only emit if motion passed the step validation
          if (delta !== 0) {
            command = { kind: 'dolly', delta: delta * DOLLY_GAIN };
          }
        }
      }
      this.state.prevZoomDist = d; // anchor keeps tracking, so resuming never jumps
      return { pose: settled, command, quality, moving };
    }

    const c = palmCenter(actor);

    // --- pinch-drag: translate (pan) ---
    if (settled === 'pinch') {
      if (this.state.prevPinchC && moving) {
        const { dx, dy } = step(c, this.state.prevPinchC, dtSeconds);
        // Only emit a command if the motion was not rejected by step()
        if (dx !== 0 || dy !== 0) {
          // Preview is mirrored, so negate the deltas.
          command = { kind: 'pan', dx: dx * PAN_GAIN, dy: dy * PAN_GAIN };
        }
      }
      this.state.prevPinchC = c;
      return { pose: settled, command, quality, moving };
    }

    // --- fist-drag: rotate (orbit) ---
    //
    // Replaces palm rotate, which engaged on motion and so could never tell
    // intent from drift. A closed fist is a pose nobody holds by accident, and
    // "grab and turn" maps onto rotation the way pinch maps onto moving.
    // Rotation follows hand travel, like a mouse orbit drag.
    if (settled === 'fist') {
      if (this.state.prevFistC && moving) {
        const { dx, dy } = step(c, this.state.prevFistC, dtSeconds);
        // Only emit a command if the motion was not rejected by step()
        if (dx !== 0 || dy !== 0) {
          // Preview is mirrored, so negate the deltas.
          command = { kind: 'orbit', dx: dx * ORBIT_GAIN, dy: dy * ORBIT_GAIN };
        }
      }
      this.state.prevFistC = c;
      return { pose: settled, command, quality, moving };
    }

    return { pose: settled, command: null, quality, moving };
  }

  /**
   * Gesture activation count for each pose type.
   * Read-only to prevent external mutation.
   */
  get activations(): Readonly<Record<Pose, number>> {
    return Object.freeze({ ...this.state.counts });
  }

  /**
   * Reset internal state. Use when clearing the scene or starting over.
   */
  reset(): void {
    this.state = {
      active: null,
      counts: { pinch: 0, zoom: 0, fist: 0 },
      prevPinchC: null,
      prevZoomDist: null,
      prevFistC: null,
      poseStreak: 0,
      poseCandidate: null,
      qFast: null,
      qSlow: null,
      lastQuality: 0,
      lastMoving: false,
    };
  }
}
