/**
 * Where a lone pair points.
 *
 * The old overlay drew a lone pair as text next to the atom, which needs no
 * geometry: two dots above an oxygen say "there are two pairs here" and nothing
 * about where they are. A drawn lobe cannot dodge the question — it has to
 * point somewhere, and pointing somewhere wrong teaches the wrong molecule.
 *
 * So these tests pin the chemistry, not the rendering. Water's pairs belong out
 * of the H-O-H plane at the tetrahedral angle; ammonia's single pair sits on
 * the axis the three bonds lean away from. Both are the picture a learner is
 * shown on paper, and both fall out of the bond vectors the viewer already has.
 */

import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';

import { lonePairDirections } from '../src/viewer/lone-pair-geometry';

/** Real water: O at the origin, both hydrogens at 104.5° in the XY plane. */
const WATER_CENTRE = new Vector3(0, 0, 0);
const WATER_NEIGHBOURS = [new Vector3(0.757, 0.586, 0), new Vector3(-0.757, 0.586, 0)];

/** Real ammonia: N at the origin, three hydrogens splayed below it. */
const AMMONIA_CENTRE = new Vector3(0, 0, 0);
const AMMONIA_NEIGHBOURS = [
  new Vector3(0.94, -0.38, 0),
  new Vector3(-0.47, -0.38, 0.81),
  new Vector3(-0.47, -0.38, -0.81),
];

function degreesBetween(a: Vector3, b: Vector3): number {
  return (a.angleTo(b) * 180) / Math.PI;
}

/** Indexing with the length already asserted, without weakening it to `Vector3 | undefined`. */
function at(vectors: readonly Vector3[], index: number): Vector3 {
  const vector = vectors[index];
  if (!vector) throw new Error(`expected a lone pair at index ${index}`);
  return vector;
}

describe('lonePairDirections', () => {
  describe('counts', () => {
    it('returns nothing when the centre has no lone pairs', () => {
      expect(lonePairDirections(WATER_CENTRE, WATER_NEIGHBOURS, 0)).toEqual([]);
    });

    it('ignores a negative or fractional count rather than drawing a fragment', () => {
      expect(lonePairDirections(WATER_CENTRE, WATER_NEIGHBOURS, -1)).toEqual([]);
      expect(lonePairDirections(WATER_CENTRE, WATER_NEIGHBOURS, 1.5)).toEqual([]);
    });

    it('returns one direction per pair', () => {
      expect(lonePairDirections(WATER_CENTRE, WATER_NEIGHBOURS, 2)).toHaveLength(2);
      expect(lonePairDirections(AMMONIA_CENTRE, AMMONIA_NEIGHBOURS, 1)).toHaveLength(1);
    });

    it('returns unit vectors, so the caller owns the lobe length', () => {
      for (const direction of lonePairDirections(WATER_CENTRE, WATER_NEIGHBOURS, 2)) {
        expect(direction.length()).toBeCloseTo(1, 6);
      }
    });
  });

  describe('water: two pairs, two bonds', () => {
    const pairs = lonePairDirections(WATER_CENTRE, WATER_NEIGHBOURS, 2);
    const first = at(pairs, 0);
    const second = at(pairs, 1);

    it('separates the pairs by the tetrahedral angle', () => {
      expect(degreesBetween(first, second)).toBeCloseTo(109.47, 1);
    });

    it('puts them out of the plane the bonds lie in', () => {
      // The hydrogens are both at z = 0; a pair drawn in that plane would sit on
      // top of a bond. Out-of-plane is the whole reason water is drawn the way
      // it is drawn.
      expect(Math.abs(first.z)).toBeGreaterThan(0.5);
      expect(Math.abs(second.z)).toBeGreaterThan(0.5);
      expect(Math.sign(first.z)).toBe(-Math.sign(second.z));
    });

    it('leans away from the hydrogens, not towards them', () => {
      // Both hydrogens are at +y, so both pairs must have a -y component.
      expect(first.y).toBeLessThan(0);
      expect(second.y).toBeLessThan(0);
    });

    it('is symmetric about the H-O-H bisector', () => {
      expect(first.y).toBeCloseTo(second.y, 6);
      expect(first.x).toBeCloseTo(second.x, 6);
    });
  });

  describe('ammonia: one pair, three bonds', () => {
    const pair = at(lonePairDirections(AMMONIA_CENTRE, AMMONIA_NEIGHBOURS, 1), 0);

    it('sits on the axis the bonds lean away from', () => {
      const summed = AMMONIA_NEIGHBOURS.reduce(
        (total, neighbour) => total.add(neighbour.clone().sub(AMMONIA_CENTRE).normalize()),
        new Vector3(),
      );
      const expected = summed.negate().normalize();
      expect(degreesBetween(pair, expected)).toBeCloseTo(0, 3);
    });

    it('points opposite the hydrogens', () => {
      expect(pair.y).toBeGreaterThan(0);
    });
  });

  describe('one bond', () => {
    // A carbonyl oxygen or a halide: one bond, and the pairs fan around the
    // axis it came in on.
    const centre = new Vector3(0, 0, 0);
    const neighbours = [new Vector3(0, -1.2, 0)];
    const pairs = lonePairDirections(centre, neighbours, 2);

    it('fans the pairs around the reversed bond axis', () => {
      expect(pairs).toHaveLength(2);
      for (const pair of pairs) {
        expect(pair.y).toBeGreaterThan(0);
        expect(degreesBetween(pair, new Vector3(0, 1, 0))).toBeCloseTo(54.74, 1);
      }
      expect(degreesBetween(at(pairs, 0), at(pairs, 1))).toBeCloseTo(109.47, 1);
    });
  });

  describe('degenerate geometry', () => {
    it('spreads the pairs around a linear centre whose bonds cancel', () => {
      // Two opposed bonds sum to zero, so there is no "away from the bonds"
      // direction to lean along. XeF2 is the real case: three pairs, and they
      // belong in the plane the bonds are perpendicular to.
      const pairs = lonePairDirections(
        new Vector3(0, 0, 0),
        [new Vector3(0, 2, 0), new Vector3(0, -2, 0)],
        3,
      );
      expect(pairs).toHaveLength(3);
      for (const pair of pairs) {
        expect(Number.isFinite(pair.x)).toBe(true);
        expect(pair.length()).toBeCloseTo(1, 6);
        // Perpendicular to the F-Xe-F axis.
        expect(pair.y).toBeCloseTo(0, 6);
      }
      expect(degreesBetween(at(pairs, 0), at(pairs, 1))).toBeCloseTo(120, 1);
    });

    it('still answers for a bare atom with no bonds at all', () => {
      const pairs = lonePairDirections(new Vector3(1, 1, 1), [], 2);
      expect(pairs).toHaveLength(2);
      for (const pair of pairs) {
        expect(pair.length()).toBeCloseTo(1, 6);
      }
    });

    it('discards a neighbour sitting on top of the centre', () => {
      // Two atoms at the same coordinates give a zero-length bond vector, which
      // normalizes to NaN if used. It is not a direction, so it is not a bond.
      const pairs = lonePairDirections(
        new Vector3(0, 0, 0),
        [new Vector3(0, 0, 0), new Vector3(0, -1, 0)],
        1,
      );
      expect(pairs).toHaveLength(1);
      expect(at(pairs, 0).y).toBeCloseTo(1, 6);
    });
  });
});
