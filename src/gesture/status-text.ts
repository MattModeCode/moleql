/**
 * Plain-language gesture status.
 *
 * The HUD used to print raw telemetry — "pinch · 32 fps · p95 12.7 ms · GPU" —
 * which answers a QA engineer's question, not a learner's. The learner's
 * questions are "does it see me?" and "what is my hand doing?", so that is
 * what the status line says. The raw numbers survive behind a developer
 * toggle via `gestureTelemetryText`.
 *
 * Pure text mapping. No gesture logic lives here; the tuned classifier in
 * classifier.ts is untouchable without re-running the idle test.
 */

import type { Pose } from './classifier';

export interface GestureHudState {
  pose: Pose | null;
  hands: number;
  fps: number;
  p95Ms: number;
  delegate: string;
}

export type TrackingState = 'active' | 'ready' | 'lost';

/** What the camera sees, as a state the badge can colour by. */
export function gestureTrackingState(state: {
  pose: Pose | null;
  hands: number;
}): TrackingState {
  if (state.pose) return 'active';
  if (state.hands > 0) return 'ready';
  return 'lost';
}

const POSE_TEXT: Record<Pose, string> = {
  fist: 'Fist — rotating',
  pinch: 'Pinch — panning',
  zoom: 'Two fists — zooming',
};

/**
 * Never silent: tracking loss must say so, because a user waving at a camera
 * that stopped seeing them will otherwise blame their own hand.
 */
export function gestureStatusText(state: { pose: Pose | null; hands: number }): string {
  if (state.pose) return POSE_TEXT[state.pose];
  if (state.hands > 0) return 'Hand detected — fist rotates, pinch pans';
  return 'No hand in view — raise a hand to the camera';
}

/** The old HUD line, verbatim, for the developer toggle in Settings. */
export function gestureTelemetryText(state: {
  fps: number;
  p95Ms: number;
  delegate: string;
}): string {
  return `${state.fps.toFixed(0)} fps · p95 ${state.p95Ms.toFixed(1)} ms · ${state.delegate}`;
}
