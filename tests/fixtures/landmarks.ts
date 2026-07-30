/**
 * Deterministic synthetic landmark generators for testing gesture classification.
 * Produces MediaPipe-shaped landmark sequences (21 landmarks per hand, normalized 0-1).
 * All generators use a seeded PRNG for reproducibility, never Math.random().
 *
 * Landmark indices follow MediaPipe's 21-point hand model:
 * 0: wrist, 4: thumb tip, 8: index tip, 12: middle tip, 16: ring tip, 20: pinky tip
 * 5,9,13,17: knuckles (MCP joints)
 */

import type { Landmark } from '../../src/gesture/landmarks';
import { L } from '../../src/gesture/landmarks';

/**
 * Seeded PRNG (Mulberry32) for deterministic jitter.
 * Same seed always produces identical sequences.
 */
function mulberry32(seed: number): () => number {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generate an open, relaxed hand at a given position and scale.
 * Fingers extended, not curled. This is the idle pose.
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
 * Generate a closed fist at a given position and scale.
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
 * Generate a pinch (thumb touching index).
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

/**
 * Idle hands: open, relaxed, with small jitter to simulate realistic camera noise.
 * Returns one entry per frame at ~30 fps.
 *
 * @param seconds - duration in seconds
 * @param jitter - magnitude of noise (default 0.005 for realistic tremor)
 * @returns array of frame sequences, each with hand landmarks
 */
export function idleHands(
  seconds: number,
  jitter = 0.005
): readonly Landmark[][][] {
  const frames = Math.round(seconds * 30);
  const rng = mulberry32(42); // seeded for reproducibility

  const result: Landmark[][][] = [];
  for (let frame = 0; frame < frames; frame++) {
    const jitterX = jitter * (rng() - 0.5) * 2;
    const jitterY = jitter * (rng() - 0.5) * 2;
    const hand = openHand(1, 0.5 + jitterX, 0.5 + jitterY);
    result.push([hand]);
  }

  return result;
}

/**
 * Pinch-drag gesture: engage pinch, move hand around, release.
 * Returns one entry per frame.
 *
 * @param reps - number of drag repetitions
 * @param amplitude - how far to drag (in normalized coordinates)
 * @returns array of frame sequences
 */
export function pinchDrag(reps: number, amplitude = 0.15): readonly Landmark[][][] {
  const frames: Landmark[][][] = [];

  for (let rep = 0; rep < reps; rep++) {
    const startX = 0.4;
    const startY = 0.5;

    // Engage: 3 frames of pinch at start position
    for (let i = 0; i < 3; i++) {
      frames.push([pinchHand(1, startX, startY)]);
    }

    // Drag: 60 frames of smooth motion
    for (let step = 0; step < 60; step++) {
      const t = step / 60;
      const x = startX + amplitude * Math.sin(t * Math.PI);
      const y = startY + amplitude * Math.cos(t * Math.PI * 2);
      frames.push([pinchHand(1, x, y)]);
    }

    // Release: 27 frames opening the hand
    for (let i = 0; i < 27; i++) {
      const blend = i / 27;
      const hand: Landmark[] = new Array(21);
      const pinch = pinchHand(1, startX, startY);
      const open = openHand(1, startX, startY);

      for (let j = 0; j < 21; j++) {
        const p = pinch[j]!;
        const o = open[j]!;
        hand[j] = {
          x: p.x + (o.x - p.x) * blend,
          y: p.y + (o.y - p.y) * blend,
        };
      }
      frames.push([hand]);
    }
  }

  return frames;
}

/**
 * Two-fist zoom gesture: both hands close into fists, move apart, then together.
 * Returns one entry per frame with two hands.
 *
 * @param reps - number of zoom repetitions
 * @param separation - final distance between fist palms (default 0.3)
 * @returns array of frame sequences
 */
export function twoFistZoom(reps: number, separation = 0.3): readonly Landmark[][][] {
  const frames: Landmark[][][] = [];

  for (let rep = 0; rep < reps; rep++) {
    const centerX = 0.5;
    const centerY = 0.5;

    // Engage: 3 frames of both fists close together
    const closeL = closedFist(1, centerX - 0.1, centerY);
    const closeR = closedFist(1, centerX + 0.1, centerY);
    for (let i = 0; i < 3; i++) {
      frames.push([closeL, closeR]);
    }

    // Zoom apart: 45 frames
    for (let step = 0; step < 45; step++) {
      const t = step / 45;
      const dist = 0.1 + separation * t;
      frames.push([
        closedFist(1, centerX - dist, centerY),
        closedFist(1, centerX + dist, centerY),
      ]);
    }

    // Zoom together: 45 frames
    for (let step = 0; step < 45; step++) {
      const t = step / 45;
      const dist = 0.1 + separation * (1 - t);
      frames.push([
        closedFist(1, centerX - dist, centerY),
        closedFist(1, centerX + dist, centerY),
      ]);
    }

    // Release: 27 frames opening both hands
    for (let i = 0; i < 27; i++) {
      const blend = i / 27;
      const hand1: Landmark[] = new Array(21);
      const hand2: Landmark[] = new Array(21);

      const fist1 = closedFist(1, centerX - 0.1, centerY);
      const fist2 = closedFist(1, centerX + 0.1, centerY);
      const open1 = openHand(1, centerX - 0.1, centerY);
      const open2 = openHand(1, centerX + 0.1, centerY);

      for (let j = 0; j < 21; j++) {
        const f1 = fist1[j]!;
        const o1 = open1[j]!;
        hand1[j] = {
          x: f1.x + (o1.x - f1.x) * blend,
          y: f1.y + (o1.y - f1.y) * blend,
        };

        const f2 = fist2[j]!;
        const o2 = open2[j]!;
        hand2[j] = {
          x: f2.x + (o2.x - f2.x) * blend,
          y: f2.y + (o2.y - f2.y) * blend,
        };
      }
      frames.push([hand1, hand2]);
    }
  }

  return frames;
}

/**
 * Fist-rotate gesture: close into fist, move in a circle, open.
 * Returns one entry per frame.
 *
 * @param reps - number of rotation repetitions
 * @param travel - radius of circular motion (in normalized coordinates)
 * @returns array of frame sequences
 */
export function fistRotate(reps: number, travel = 0.1): readonly Landmark[][][] {
  const frames: Landmark[][][] = [];

  for (let rep = 0; rep < reps; rep++) {
    const centerX = 0.5;
    const centerY = 0.5;

    // Engage: 3 frames of fist at center
    for (let i = 0; i < 3; i++) {
      frames.push([closedFist(1, centerX, centerY)]);
    }

    // Rotate: 90 frames of circular motion
    for (let step = 0; step < 90; step++) {
      const angle = (step / 90) * Math.PI * 2;
      const x = centerX + travel * Math.cos(angle);
      const y = centerY + travel * Math.sin(angle);
      frames.push([closedFist(1, x, y)]);
    }

    // Release: 27 frames opening the hand
    for (let i = 0; i < 27; i++) {
      const blend = i / 27;
      const hand: Landmark[] = new Array(21);
      const fist = closedFist(1, centerX, centerY);
      const open = openHand(1, centerX, centerY);

      for (let j = 0; j < 21; j++) {
        const f = fist[j]!;
        const o = open[j]!;
        hand[j] = {
          x: f.x + (o.x - f.x) * blend,
          y: f.y + (o.y - f.y) * blend,
        };
      }
      frames.push([hand]);
    }
  }

  return frames;
}
