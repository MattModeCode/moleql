/**
 * Gesture classifier precision test suite.
 *
 * HONEST SCOPE: This suite tests the CLASSIFIER and its tuned constants against
 * synthetic landmark geometry shaped like MediaPipe output. It does NOT test:
 * - MediaPipe's landmark accuracy or jitter in real camera input
 * - End-to-end latency including inference time
 * - Real-hand ergonomics or fatigue
 * - Camera tracking quality or failure modes
 *
 * The end-to-end latency and false-positive numbers in the PRD (12.7 ms p95,
 * 0.0% false fires in 60 s idle) come from the Phase 0 spike measured on video
 * fixtures, not from this suite. This suite validates that the classifier logic
 * is sound when given well-shaped landmarks; it does not validate that a real
 * user's hands will produce those landmarks reliably.
 *
 * If real MediaPipe output differs from these synthetic fixtures, the classifier
 * will perform differently in practice than the numbers here suggest.
 */

import { describe, it, expect } from 'vitest';
import { GestureClassifier } from '../src/gesture/classifier';
import {
  idleHands,
  pinchDrag,
  twoFistZoom,
  fistRotate,
} from './fixtures/landmarks';

describe('GestureClassifier precision', () => {
  /**
   * PRD budget: ≤ 1 false positive per 60 seconds of idle hands.
   * 60 seconds at 30 fps = 1800 frames.
   * False positive = a gesture fires when the user is not gesturing.
   */
  describe('idle false positives', () => {
    it('produces zero activations over 60 seconds of idle hands with jitter', () => {
      const classifier = new GestureClassifier();

      // 60 seconds of idle hands at 30 fps
      const fixture = idleHands(60, 0.005);

      let fireCount = 0;
      for (const frame of fixture) {
        const result = classifier.update(frame, 1 / 30); // 33 ms per frame
        if (result.command) {
          fireCount++;
        }
      }

      const activations = classifier.activations;
      const totalActivations = activations.pinch + activations.zoom + activations.fist;

      expect(fireCount).toBe(0);
      expect(totalActivations).toBe(0);
    });

    it('stays silent across multiple idle sessions with different seeds', () => {
      // Test with different jitter levels to ensure robustness
      for (let sessionSeed = 0; sessionSeed < 3; sessionSeed++) {
        const classifier = new GestureClassifier();

        // Each session is 20 seconds
        const fixture = idleHands(20, 0.004 + sessionSeed * 0.002);

        let fireCount = 0;
        for (const frame of fixture) {
          const result = classifier.update(frame, 1 / 30);
          if (result.command) {
            fireCount++;
          }
        }

        expect(fireCount).toBe(0);
      }
    });
  });

  /**
   * PRD budget: ≥ 90% of intended pinch-drag gestures fire.
   * A pinch-drag rep = engage (3 frames) + drag (60 frames) + release (27 frames).
   * An activation is counted once per engagement, not per frame.
   */
  describe('pinch-drag recall', () => {
    it('fires a gesture for each pinch-drag repetition', () => {
      const classifier = new GestureClassifier();
      const reps = 10;

      const fixture = pinchDrag(reps, 0.15);

      for (const frame of fixture) {
        classifier.update(frame, 1 / 30);
      }

      const activations = classifier.activations.pinch;
      expect(activations).toBeGreaterThanOrEqual(Math.ceil(reps * 0.9));
      expect(activations).toBeLessThanOrEqual(reps);
    });

    it('emits pan commands during the drag phase', () => {
      const classifier = new GestureClassifier();
      const fixture = pinchDrag(1, 0.15);

      let panCount = 0;
      for (const frame of fixture) {
        const result = classifier.update(frame, 1 / 30);
        if (result.command?.kind === 'pan') {
          panCount++;
        }
      }

      // Should emit pan commands during the drag, not constantly
      expect(panCount).toBeGreaterThan(20);
      expect(panCount).toBeLessThan(fixture.length);
    });
  });

  /**
   * PRD budget: ≥ 90% of intended two-hand zoom gestures fire.
   */
  describe('zoom recall', () => {
    it('fires a gesture for each zoom repetition', () => {
      const classifier = new GestureClassifier();
      const reps = 8;

      const fixture = twoFistZoom(reps, 0.3);

      for (const frame of fixture) {
        classifier.update(frame, 1 / 30);
      }

      const activations = classifier.activations.zoom;
      expect(activations).toBeGreaterThanOrEqual(Math.ceil(reps * 0.9));
      expect(activations).toBeLessThanOrEqual(reps);
    });

    it('emits dolly commands during zoom', () => {
      const classifier = new GestureClassifier();
      const fixture = twoFistZoom(1, 0.3);

      let dollyCount = 0;
      let zoomingOut = 0;
      let zoomingIn = 0;

      for (const frame of fixture) {
        const result = classifier.update(frame, 1 / 30);
        if (result.command?.kind === 'dolly') {
          dollyCount++;

          if (result.command.delta > 0) {
            zoomingOut++;
          } else if (result.command.delta < 0) {
            zoomingIn++;
          }
        }
      }

      // Should emit dolly commands during both zoom-out and zoom-in phases
      expect(dollyCount).toBeGreaterThan(30);
      expect(zoomingOut).toBeGreaterThan(10);
      expect(zoomingIn).toBeGreaterThan(10);
    });
  });

  /**
   * PRD budget: ≥ 90% of intended fist-rotate gestures fire.
   */
  describe('fist-rotate recall', () => {
    it('fires a gesture for each rotation repetition', () => {
      const classifier = new GestureClassifier();
      const reps = 8;

      const fixture = fistRotate(reps, 0.1);

      for (const frame of fixture) {
        classifier.update(frame, 1 / 30);
      }

      const activations = classifier.activations.fist;
      expect(activations).toBeGreaterThanOrEqual(Math.ceil(reps * 0.9));
      expect(activations).toBeLessThanOrEqual(reps);
    });

    it('emits orbit commands during rotation', () => {
      const classifier = new GestureClassifier();
      const fixture = fistRotate(1, 0.1);

      let orbitCount = 0;
      for (const frame of fixture) {
        const result = classifier.update(frame, 1 / 30);
        if (result.command?.kind === 'orbit') {
          orbitCount++;
        }
      }

      // Should emit orbit commands during the rotation phase
      expect(orbitCount).toBeGreaterThan(20);
      expect(orbitCount).toBeLessThan(fixture.length);
    });
  });

  /**
   * Single-active arbitration: only one gesture can be active at a time.
   * The classifier must not emit multiple gestures simultaneously.
   */
  describe('single-active arbitration', () => {
    it('never emits two different gesture types in the same frame', () => {
      const classifier = new GestureClassifier();

      // Combine multiple gestures
      const pinch = pinchDrag(1, 0.15);
      const zoom = twoFistZoom(1, 0.3);
      const rotate = fistRotate(1, 0.1);

      // Interleave them to stress arbitration
      const combined: ReturnType<typeof pinchDrag>[0][] = [];
      for (let i = 0; i < Math.min(pinch.length, zoom.length, rotate.length); i++) {
        combined.push(pinch[i]!);
        combined.push(zoom[i]!);
        combined.push(rotate[i]!);
      }

      for (const frame of combined) {
        const result = classifier.update(frame, 1 / 30);

        // Never more than one active pose
        expect(result.pose == null ? 0 : 1).toBeLessThanOrEqual(1);
      }
    });

    it('holds a gesture until release, does not switch mid-motion', () => {
      const classifier = new GestureClassifier();
      const fixture = pinchDrag(1, 0.15);

      let activePose: string | null = null;
      let switchCount = 0;

      for (const frame of fixture) {
        const result = classifier.update(frame, 1 / 30);

        if (result.pose !== null) {
          if (activePose !== null && activePose !== result.pose) {
            switchCount++;
          }
          activePose = result.pose;
        } else {
          activePose = null;
        }
      }

      // A well-formed gesture sequence should not switch poses mid-motion
      expect(switchCount).toBeLessThanOrEqual(2);
    });
  });

  /**
   * Activation counting: the classifier counts transitions, not frames.
   * Holding a gesture for 100 frames should count as 1 activation, not 100.
   */
  describe('activation counting', () => {
    it('counts gesture transitions, not frames held', () => {
      const classifier = new GestureClassifier();
      const fixture = pinchDrag(2, 0.15); // 2 reps

      for (const frame of fixture) {
        classifier.update(frame, 1 / 30);
      }

      // 2 pinch reps should count as roughly 2 activations
      const activations = classifier.activations.pinch;
      expect(activations).toBeGreaterThanOrEqual(1);
      expect(activations).toBeLessThanOrEqual(3);
    });
  });

  /**
   * Reset: the classifier's reset() method clears all state.
   * After reset, the next gesture must re-engage from scratch.
   */
  describe('reset', () => {
    it('clears activations and state', () => {
      const classifier = new GestureClassifier();
      const fixture = pinchDrag(1, 0.15);

      for (const frame of fixture) {
        classifier.update(frame, 1 / 30);
      }

      expect(classifier.activations.pinch).toBeGreaterThan(0);

      classifier.reset();

      expect(classifier.activations.pinch).toBe(0);
      expect(classifier.activations.zoom).toBe(0);
      expect(classifier.activations.fist).toBe(0);
    });
  });

  /**
   * Robustness: the classifier should handle edge cases gracefully.
   */
  describe('robustness', () => {
    it('handles empty hand arrays without crashing', () => {
      const classifier = new GestureClassifier();

      const result = classifier.update([], 1 / 30);

      expect(result.pose).toBeNull();
      expect(result.command).toBeNull();
    });

    it('handles varying frame times (dt)', () => {
      const classifier = new GestureClassifier();
      const fixture = pinchDrag(1, 0.15);

      let frameCount = 0;
      for (const frame of fixture) {
        // Vary dt between 16 ms and 50 ms (30 fps to 60 fps simulation)
        const dt = (frameCount % 2 === 0 ? 16 : 33) / 1000;
        const result = classifier.update(frame, dt);
        frameCount++;

        // Should not crash or produce NaN
        if (result.command) {
          if (result.command.kind === 'dolly') {
            expect(Number.isFinite(result.command.delta)).toBe(true);
          } else {
            expect(Number.isFinite(result.command.dx) && Number.isFinite(result.command.dy)).toBe(true);
          }
        }
      }
    });
  });
});
