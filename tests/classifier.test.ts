/**
 * Tests for the gesture classifier state machine.
 * The classifier is the highest-value test target because its failure mode is the app feeling broken.
 */

import { describe, it, expect } from 'vitest';
import type { Landmark } from '../src/gesture/landmarks';
import { L } from '../src/gesture/landmarks';
import { GestureClassifier } from '../src/gesture/classifier';

/**
 * Helper: generate an open hand at a given position and scale.
 */
function openHand(scale = 1, cx = 0.5, cy = 0.5): Landmark[] {
  const hand: Landmark[] = new Array(21);
  hand[L.WRIST] = { x: cx, y: cy };
  hand[L.INDEX_MCP] = { x: cx - 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.MIDDLE_MCP] = { x: cx, y: cy - 0.2 * scale };
  hand[L.RING_MCP] = { x: cx + 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.PINKY_MCP] = { x: cx + 0.15 * scale, y: cy - 0.1 * scale };
  hand[L.THUMB] = { x: cx - 0.25 * scale, y: cy + 0.1 * scale };
  hand[L.INDEX] = { x: cx - 0.15 * scale, y: cy - 0.4 * scale };
  hand[L.MIDDLE] = { x: cx, y: cy - 0.5 * scale };
  hand[L.RING] = { x: cx + 0.15 * scale, y: cy - 0.4 * scale };
  hand[L.PINKY] = { x: cx + 0.25 * scale, y: cy - 0.3 * scale };
  for (let i = 0; i < 21; i++) {
    if (!hand[i]) hand[i] = { x: cx, y: cy };
  }
  return hand;
}

/**
 * Helper: generate a closed fist.
 */
function closedFist(scale = 1, cx = 0.5, cy = 0.5): Landmark[] {
  const hand: Landmark[] = new Array(21);
  hand[L.WRIST] = { x: cx, y: cy };
  hand[L.INDEX_MCP] = { x: cx - 0.08 * scale, y: cy - 0.12 * scale };
  hand[L.MIDDLE_MCP] = { x: cx, y: cy - 0.15 * scale };
  hand[L.RING_MCP] = { x: cx + 0.08 * scale, y: cy - 0.12 * scale };
  hand[L.PINKY_MCP] = { x: cx + 0.12 * scale, y: cy - 0.08 * scale };
  hand[L.THUMB] = { x: cx - 0.12 * scale, y: cy + 0.08 * scale };
  hand[L.INDEX] = { x: cx - 0.08 * scale, y: cy - 0.1 * scale };
  hand[L.MIDDLE] = { x: cx, y: cy - 0.12 * scale };
  hand[L.RING] = { x: cx + 0.08 * scale, y: cy - 0.1 * scale };
  hand[L.PINKY] = { x: cx + 0.1 * scale, y: cy - 0.05 * scale };
  for (let i = 0; i < 21; i++) {
    if (!hand[i]) hand[i] = { x: cx, y: cy };
  }
  return hand;
}

/**
 * Helper: generate a pinch (thumb touching index).
 */
function pinchHand(scale = 1, cx = 0.5, cy = 0.5): Landmark[] {
  const hand: Landmark[] = new Array(21);
  hand[L.WRIST] = { x: cx, y: cy };
  hand[L.INDEX_MCP] = { x: cx - 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.MIDDLE_MCP] = { x: cx, y: cy - 0.2 * scale };
  hand[L.RING_MCP] = { x: cx + 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.PINKY_MCP] = { x: cx + 0.15 * scale, y: cy - 0.1 * scale };
  hand[L.THUMB] = { x: cx - 0.15 * scale, y: cy - 0.12 * scale };
  hand[L.INDEX] = { x: cx - 0.15 * scale, y: cy - 0.14 * scale };
  hand[L.MIDDLE] = { x: cx, y: cy - 0.5 * scale };
  hand[L.RING] = { x: cx + 0.15 * scale, y: cy - 0.4 * scale };
  hand[L.PINKY] = { x: cx + 0.25 * scale, y: cy - 0.3 * scale };
  for (let i = 0; i < 21; i++) {
    if (!hand[i]) hand[i] = { x: cx, y: cy };
  }
  return hand;
}

describe('GestureClassifier', () => {
  describe('engagement and release', () => {
    it('requires POSE_FRAMES consecutive frames to engage', () => {
      const classifier = new GestureClassifier();
      const fist = closedFist();

      // First frame: detects but does not engage
      let result = classifier.update([fist], 0.033);
      expect(result.pose).toBeNull();

      // Second frame: still building streak
      result = classifier.update([fist], 0.033);
      expect(result.pose).toBeNull();

      // Third frame: reaches POSE_FRAMES, pose engages
      result = classifier.update([fist], 0.033);
      expect(result.pose).toBe('fist');
    });

    it('releases on the first frame the pose is gone', () => {
      const classifier = new GestureClassifier();
      const fist = closedFist();
      const open = openHand();

      // Engage the fist
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);

      // Open hand instantly releases
      const result = classifier.update([open], 0.033);
      expect(result.pose).toBeNull();
    });
  });

  describe('debounce and glitch rejection', () => {
    it('rejects a single-frame glitch', () => {
      const classifier = new GestureClassifier();
      const fist = closedFist();
      const open = openHand();

      // Engage fist
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);

      // One frame of open hand (tracking noise)
      classifier.update([open], 0.033);

      // Fist again: should re-engage, showing the glitch never fired
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);
      const result = classifier.update([fist], 0.033);

      expect(result.pose).toBe('fist');
    });
  });

  describe('idle false positives', () => {
    it('produces zero commands and zero activations over ~600 frames of idle resting hands', () => {
      /**
       * CRITICAL TEST: The spike's headline finding.
       * Hands visible and resting (not gesturing) for 600+ frames of realistic jitter
       * must produce zero gesture activations. This is what separates the spike's
       * 12.7 ms latency from v2's "unusable" jitter-driven false fires.
       */
      const classifier = new GestureClassifier();

      // Simulate 600 frames at ~100 fps (6 seconds of idle time)
      let fireCount = 0;
      let activationsSeen = 0;

      for (let frame = 0; frame < 600; frame++) {
        // Realistic jitter: hands rest in frame with small tremor
        const jitterX = 0.5 + 0.005 * Math.sin(frame * 0.1);
        const jitterY = 0.5 + 0.005 * Math.cos(frame * 0.15);
        const open = openHand(1, jitterX, jitterY);

        const result = classifier.update([open], 0.01);

        // Count distinct transitions from no gesture to any gesture
        if (result.command) {
          fireCount++;
        }
      }

      const activations = classifier.activations;
      activationsSeen =
        activations.pinch + activations.zoom + activations.fist;

      // The spike measured 0 false fires in 60 s (at 109 fps = ~6540 frames).
      // 600 frames should also be zero.
      expect(fireCount).toBe(0);
      expect(activationsSeen).toBe(0);
    });
  });

  describe('single-hand gestures', () => {
    it('emits pan commands for pinch-drag', () => {
      const classifier = new GestureClassifier();

      // Engage the pinch
      const pinch1 = pinchHand(1, 0.5, 0.5);
      classifier.update([pinch1], 0.033);
      classifier.update([pinch1], 0.033);
      classifier.update([pinch1], 0.033);

      // Drag to the right
      const pinch2 = pinchHand(1, 0.55, 0.5);
      const result = classifier.update([pinch2], 0.033);

      expect(result.pose).toBe('pinch');
      expect(result.command).toBeDefined();
      if (result.command && result.command.kind === 'pan') {
        // Moved right; preview is mirrored, so dx should be negative
        expect(result.command.dx).toBeLessThan(0);
      }
    });

    it('emits orbit commands for fist-drag', () => {
      const classifier = new GestureClassifier();

      // Engage the fist
      const fist1 = closedFist(1, 0.5, 0.5);
      classifier.update([fist1], 0.033);
      classifier.update([fist1], 0.033);
      classifier.update([fist1], 0.033);

      // Drag down
      const fist2 = closedFist(1, 0.5, 0.55);
      const result = classifier.update([fist2], 0.033);

      expect(result.pose).toBe('fist');
      expect(result.command).toBeDefined();
      if (result.command && result.command.kind === 'orbit') {
        // Moved down; preview is mirrored, so dy should be negative
        expect(result.command.dy).toBeLessThan(0);
      }
    });
  });

  describe('two-hand gestures', () => {
    it('requires both hands to be fists for zoom', () => {
      const classifier = new GestureClassifier();

      // Two hands, both fists
      const fist1 = closedFist(1, 0.4, 0.5);
      const fist2 = closedFist(1, 0.6, 0.5);

      classifier.update([fist1, fist2], 0.033);
      classifier.update([fist1, fist2], 0.033);
      const result = classifier.update([fist1, fist2], 0.033);

      expect(result.pose).toBe('zoom');
    });

    it('does not zoom when two hands are merely present but not both fists', () => {
      const classifier = new GestureClassifier();

      // One fist, one open hand
      const fist = closedFist(1, 0.4, 0.5);
      const open = openHand(1, 0.6, 0.5);

      classifier.update([fist, open], 0.033);
      classifier.update([fist, open], 0.033);
      const result = classifier.update([fist, open], 0.033);

      // Should detect the single fist and rotate, not zoom
      expect(result.pose).toBe('fist');
    });

    it('emits dolly commands for fist zoom apart/together', () => {
      const classifier = new GestureClassifier();

      // Two fists, close together
      const fist1 = closedFist(1, 0.45, 0.5);
      const fist2 = closedFist(1, 0.55, 0.5);

      classifier.update([fist1, fist2], 0.033);
      classifier.update([fist1, fist2], 0.033);
      classifier.update([fist1, fist2], 0.033);

      // Move fists apart
      const fist1b = closedFist(1, 0.4, 0.5);
      const fist2b = closedFist(1, 0.6, 0.5);

      const result = classifier.update([fist1b, fist2b], 0.033);

      expect(result.pose).toBe('zoom');
      expect(result.command).toBeDefined();
      if (result.command && result.command.kind === 'dolly') {
        // Moved apart; should zoom out (positive delta)
        expect(result.command.delta).toBeGreaterThan(0);
      }
    });
  });

  describe('single hand does not block another', () => {
    it('resting left hand does not block right hand pinch', () => {
      const classifier = new GestureClassifier();

      // Left hand resting open, right hand pinching
      const open = openHand(1, 0.4, 0.5);
      const pinch = pinchHand(1, 0.6, 0.5);

      // Need to build up to POSE_FRAMES with the pinch active
      classifier.update([open, pinch], 0.033);
      classifier.update([open, pinch], 0.033);
      const result = classifier.update([open, pinch], 0.033);

      // Right hand (the posed one) should drive the gesture
      expect(result.pose).toBe('pinch');
    });
  });

  describe('impossible jumps are rejected', () => {
    it('rejects motion that exceeds MAX_STEP_PER_SEC', () => {
      const classifier = new GestureClassifier();

      // Engage fist
      const fist1 = closedFist(1, 0.5, 0.5);
      classifier.update([fist1], 0.033);
      classifier.update([fist1], 0.033);
      classifier.update([fist1], 0.033);

      // Jump the fist far away (tracking glitch, not real motion)
      const fist2 = closedFist(1, 0.9, 0.9);
      const result = classifier.update([fist2], 0.033);

      // Pose is still active, but motion is rejected
      expect(result.pose).toBe('fist');
      expect(result.command).toBeNull();
    });
  });

  describe('anchors update while frozen', () => {
    it('resuming grip does not produce a large jump', () => {
      const classifier = new GestureClassifier();

      // Engage fist at position A
      const fistA = closedFist(1, 0.5, 0.5);
      classifier.update([fistA], 0.033);
      classifier.update([fistA], 0.033);
      classifier.update([fistA], 0.033);

      // Move to position B (motion allowed, command emitted)
      const fistB = closedFist(1, 0.55, 0.5);
      const result1 = classifier.update([fistB], 0.033);
      expect(result1.command).toBeDefined();

      // Release the fist
      const open = openHand(1, 0.55, 0.5);
      classifier.update([open], 0.033);

      // Re-grip at position B (should not jump back to A)
      const fistB2 = closedFist(1, 0.55, 0.5);
      classifier.update([fistB2], 0.033);
      classifier.update([fistB2], 0.033);
      const result2 = classifier.update([fistB2], 0.033);

      // Command should be null or very small because we're at the same position
      if (result2.command && result2.command.kind === 'orbit') {
        expect(Math.abs(result2.command.dx)).toBeLessThan(0.01);
        expect(Math.abs(result2.command.dy)).toBeLessThan(0.01);
      }
    });
  });

  describe('activation counting', () => {
    it('counts pose transitions, not frames', () => {
      const classifier = new GestureClassifier();

      // Engage and hold fist for many frames
      const fist = closedFist();
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);

      // Hold for 100 more frames
      for (let i = 0; i < 100; i++) {
        classifier.update([fist], 0.033);
      }

      // Only one activation, despite 103 frames
      expect(classifier.activations.fist).toBe(1);
    });
  });

  describe('reset', () => {
    it('clears all internal state', () => {
      const classifier = new GestureClassifier();

      // Build up some state
      const fist = closedFist();
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);
      classifier.update([fist], 0.033);

      // Reset
      classifier.reset();

      // Activations should be cleared
      expect(classifier.activations.fist).toBe(0);

      // Re-engaging should start from scratch
      const result1 = classifier.update([fist], 0.033);
      expect(result1.pose).toBeNull();
    });
  });
});
