/**
 * Tests for hand landmark geometry helpers.
 * These are synthetic hand fixtures that test invariants of the ported spike.
 */

import { describe, it, expect } from 'vitest';
import type { Landmark } from '../src/gesture/landmarks';
import {
  L,
  dist,
  handSpan,
  palmCenter,
  reach,
  isFist,
  pinchGap,
  isPinching,
  poseQuality,
  PINCH_GAP,
} from '../src/gesture/landmarks';

/**
 * Helper: generate a synthetic open hand at a given palm position and scale.
 * Fingers are extended, not curled.
 */
function openHand(scale = 1, cx = 0.5, cy = 0.5): Landmark[] {
  const hand: Landmark[] = new Array(21);

  // Wrist at the center
  hand[L.WRIST] = { x: cx, y: cy };

  // Knuckles, arranged around the palm
  hand[L.INDEX_MCP] = { x: cx - 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.MIDDLE_MCP] = { x: cx, y: cy - 0.2 * scale };
  hand[L.RING_MCP] = { x: cx + 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.PINKY_MCP] = { x: cx + 0.15 * scale, y: cy - 0.1 * scale };

  // Fingertips: extended away from the wrist
  hand[L.THUMB] = { x: cx - 0.25 * scale, y: cy + 0.1 * scale };
  hand[L.INDEX] = { x: cx - 0.15 * scale, y: cy - 0.4 * scale };
  hand[L.MIDDLE] = { x: cx, y: cy - 0.5 * scale };
  hand[L.RING] = { x: cx + 0.15 * scale, y: cy - 0.4 * scale };
  hand[L.PINKY] = { x: cx + 0.25 * scale, y: cy - 0.3 * scale };

  // Fill the rest with placeholder values (not used in these tests)
  for (let i = 0; i < 21; i++) {
    if (!hand[i]) {
      hand[i] = { x: cx, y: cy };
    }
  }

  return hand;
}

/**
 * Helper: generate a synthetic closed fist at a given palm position and scale.
 * All fingers are curled inward. Knuckles stay in the SAME positions as an open hand,
 * since they don't move when fingers curl.
 */
function closedFist(scale = 1, cx = 0.5, cy = 0.5): Landmark[] {
  const hand: Landmark[] = new Array(21);

  hand[L.WRIST] = { x: cx, y: cy };

  // Knuckles: SAME POSITION as openHand, since they don't move when fingers curl
  hand[L.INDEX_MCP] = { x: cx - 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.MIDDLE_MCP] = { x: cx, y: cy - 0.2 * scale };
  hand[L.RING_MCP] = { x: cx + 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.PINKY_MCP] = { x: cx + 0.15 * scale, y: cy - 0.1 * scale };

  // Fingertips: curled close to the wrist (reach < CURLED)
  hand[L.THUMB] = { x: cx - 0.12 * scale, y: cy + 0.08 * scale };
  hand[L.INDEX] = { x: cx - 0.08 * scale, y: cy - 0.1 * scale };
  hand[L.MIDDLE] = { x: cx, y: cy - 0.12 * scale };
  hand[L.RING] = { x: cx + 0.08 * scale, y: cy - 0.1 * scale };
  hand[L.PINKY] = { x: cx + 0.1 * scale, y: cy - 0.05 * scale };

  // Fill the rest
  for (let i = 0; i < 21; i++) {
    if (!hand[i]) {
      hand[i] = { x: cx, y: cy };
    }
  }

  return hand;
}

/**
 * Helper: generate a synthetic pinch (thumb touching index or middle).
 */
function pinchHand(scale = 1, cx = 0.5, cy = 0.5): Landmark[] {
  const hand: Landmark[] = new Array(21);

  hand[L.WRIST] = { x: cx, y: cy };

  hand[L.INDEX_MCP] = { x: cx - 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.MIDDLE_MCP] = { x: cx, y: cy - 0.2 * scale };
  hand[L.RING_MCP] = { x: cx + 0.1 * scale, y: cy - 0.15 * scale };
  hand[L.PINKY_MCP] = { x: cx + 0.15 * scale, y: cy - 0.1 * scale };

  // Thumb and index touching
  hand[L.THUMB] = { x: cx - 0.15 * scale, y: cy - 0.12 * scale };
  hand[L.INDEX] = { x: cx - 0.15 * scale, y: cy - 0.14 * scale };

  // Other fingers extended
  hand[L.MIDDLE] = { x: cx, y: cy - 0.5 * scale };
  hand[L.RING] = { x: cx + 0.15 * scale, y: cy - 0.4 * scale };
  hand[L.PINKY] = { x: cx + 0.25 * scale, y: cy - 0.3 * scale };

  for (let i = 0; i < 21; i++) {
    if (!hand[i]) {
      hand[i] = { x: cx, y: cy };
    }
  }

  return hand;
}

describe('landmarks', () => {
  describe('dist', () => {
    it('calculates Euclidean distance in 2D', () => {
      const a: Landmark = { x: 0, y: 0 };
      const b: Landmark = { x: 3, y: 4 };
      expect(dist(a, b)).toBe(5);
    });

    it('handles z coordinate when present', () => {
      const a: Landmark = { x: 0, y: 0, z: 0 };
      const b: Landmark = { x: 2, y: 0, z: 0 };
      const c: Landmark = { x: 0, y: 0, z: 2 };
      expect(dist(a, b)).toBe(2);
      expect(dist(a, c)).toBe(2);
    });

    it('treats missing z as 0', () => {
      const a: Landmark = { x: 0, y: 0 };
      const b: Landmark = { x: 3, y: 4 };
      expect(dist(a, b)).toBeCloseTo(5);
    });
  });

  describe('handSpan', () => {
    it('normalizes thresholds so poses hold at any distance', () => {
      const hand1 = openHand(1.0, 0.5, 0.5);
      const hand2 = openHand(2.0, 0.5, 0.5); // twice as far from camera

      const span1 = handSpan(hand1);
      const span2 = handSpan(hand2);

      expect(span2).toBeCloseTo(span1 * 2);
    });

    it('returns a small positive number on degenerate input', () => {
      const degen: Landmark[] = new Array(21).fill({ x: 0.5, y: 0.5 });
      const span = handSpan(degen);
      expect(span).toBeGreaterThan(0);
      expect(span).toBeLessThan(1e-5);
    });
  });

  describe('palmCenter', () => {
    it('is invariant when fingers uncurl but hand does not move', () => {
      const open = openHand(1, 0.5, 0.5);
      const closed = closedFist(1, 0.5, 0.5);

      // Both hands are at the same palm position (0.5, 0.5).
      // Fingers curl/uncurl, but the wrist and knuckles do not move.
      const c1 = palmCenter(open);
      const c2 = palmCenter(closed);

      // Palm centers should be very close (within rounding)
      expect(c1.x).toBeCloseTo(c2.x, 4);
      expect(c1.y).toBeCloseTo(c2.y, 4);
    });
  });

  describe('reach', () => {
    it('measures fingertip distance in hand-spans', () => {
      const hand = openHand(1, 0.5, 0.5);
      const r = reach(hand, L.INDEX);
      expect(r).toBeGreaterThan(0);
      expect(r).toBeLessThan(10);
    });
  });

  describe('isFist', () => {
    it('returns true for a closed fist', () => {
      const fist = closedFist();
      expect(isFist(fist)).toBe(true);
    });

    it('returns false for an open hand', () => {
      const open = openHand();
      expect(isFist(open)).toBe(false);
    });

    it('returns false for a pinch (ring and pinky extended)', () => {
      const pinch = pinchHand();
      expect(isFist(pinch)).toBe(false);
    });
  });

  describe('pinchGap', () => {
    it('returns small value for a pinch', () => {
      const pinch = pinchHand();
      const gap = pinchGap(pinch);
      expect(gap).toBeLessThan(PINCH_GAP);
    });

    it('returns large value for an open hand', () => {
      const open = openHand();
      const gap = pinchGap(open);
      expect(gap).toBeGreaterThan(PINCH_GAP);
    });
  });

  describe('isPinching', () => {
    it('returns true for a pinch', () => {
      const pinch = pinchHand();
      expect(isPinching(pinch)).toBe(true);
    });

    it('returns false for a closed fist', () => {
      const fist = closedFist();
      expect(isPinching(fist)).toBe(false);
    });

    it('returns false for an open hand', () => {
      const open = openHand();
      expect(isPinching(open)).toBe(false);
    });
  });

  describe('poseQuality', () => {
    it('returns 0 for an open hand (not a fist)', () => {
      const open = openHand();
      const quality = poseQuality(open, 'fist');
      expect(quality).toBeCloseTo(0, 1);
    });

    it('returns 1 for a fully closed fist', () => {
      const fist = closedFist();
      const quality = poseQuality(fist, 'fist');
      expect(quality).toBeCloseTo(1, 0);
    });

    it('grades pinch quality in [0, 1]', () => {
      const pinch = pinchHand();
      const quality = poseQuality(pinch, 'pinch');
      expect(quality).toBeGreaterThanOrEqual(0);
      expect(quality).toBeLessThanOrEqual(1);
    });

    it('is monotonic: tighter grip = higher quality', () => {
      // Create a pinch with thumb and index close together (tight)
      const tight = pinchHand(1.0);

      // Create a looser pinch by moving the index finger away from thumb
      const loose: Landmark[] = new Array(21);
      for (let i = 0; i < 21; i++) {
        loose[i] = tight[i]!;
      }
      const indexLm = loose[L.INDEX]!;
      loose[L.INDEX] = { x: indexLm.x, y: indexLm.y - 0.15 }; // move index down

      const q1 = poseQuality(loose, 'pinch');
      const q2 = poseQuality(tight, 'pinch');
      expect(q2).toBeGreaterThan(q1);
    });

    it('is clamped to [0, 1]', () => {
      const hand = openHand();
      const quality = poseQuality(hand, 'fist');
      expect(quality).toBeGreaterThanOrEqual(0);
      expect(quality).toBeLessThanOrEqual(1);
    });
  });
});
