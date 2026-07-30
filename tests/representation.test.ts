import { describe, expect, it } from 'vitest';

import {
  DEFAULT_REPRESENTATION,
  REPRESENTATIONS,
  nglRepresentationName,
  representationLabel,
  toRepresentation,
} from '../src/viewer/representation';

describe('Representation', () => {
  describe('REPRESENTATIONS', () => {
    it('every value maps to a non-empty NGL name', () => {
      for (const rep of REPRESENTATIONS) {
        const nglName = nglRepresentationName(rep);
        expect(nglName).toBeTruthy();
        expect(nglName.length).toBeGreaterThan(0);
      }
    });

    it('every value maps to a human label', () => {
      for (const rep of REPRESENTATIONS) {
        const label = representationLabel(rep);
        expect(label).toBeTruthy();
        expect(label.length).toBeGreaterThan(0);
      }
    });
  });

  describe('nglRepresentationName', () => {
    it('returns ball+stick for ball-and-stick', () => {
      expect(nglRepresentationName('ball-and-stick')).toBe('ball+stick');
    });

    it('returns spacefill for space-filling', () => {
      expect(nglRepresentationName('space-filling')).toBe('spacefill');
    });

    it('returns line for wireframe', () => {
      expect(nglRepresentationName('wireframe')).toBe('line');
    });
  });

  describe('representationLabel', () => {
    it('has human labels for all representations', () => {
      const ballAndStickLabel = representationLabel('ball-and-stick');
      const spaceFillLabel = representationLabel('space-filling');
      const wireframeLabel = representationLabel('wireframe');

      expect(ballAndStickLabel).toMatch(/ball/i);
      expect(spaceFillLabel).toMatch(/space/i);
      expect(wireframeLabel).toMatch(/wire/i);
    });
  });

  describe('toRepresentation', () => {
    it('returns valid values as-is', () => {
      expect(toRepresentation('ball-and-stick')).toBe('ball-and-stick');
      expect(toRepresentation('space-filling')).toBe('space-filling');
      expect(toRepresentation('wireframe')).toBe('wireframe');
    });

    it('coerces undefined to default', () => {
      expect(toRepresentation(undefined)).toBe(DEFAULT_REPRESENTATION);
    });

    it('coerces null to default', () => {
      expect(toRepresentation(null)).toBe(DEFAULT_REPRESENTATION);
    });

    it('coerces a number to default', () => {
      expect(toRepresentation(123)).toBe(DEFAULT_REPRESENTATION);
    });

    it('coerces an unknown string to default', () => {
      expect(toRepresentation('unknown-mode')).toBe(DEFAULT_REPRESENTATION);
    });

    it('coerces an empty string to default', () => {
      expect(toRepresentation('')).toBe(DEFAULT_REPRESENTATION);
    });
  });
});
