import { describe, expect, it } from 'vitest';
import { chiralLines, doubleBondLines, hasStereoFeatures } from '../src/analyze/stereo-format';
import type { StereoInfo } from '../src/shared/protocol';

const base: StereoInfo = {
  inchi: 'InChI=1S/...',
  inchiKey: 'KEY',
  layers: { connectivity: null, tetrahedral: null, mirror: null, stereo: null },
  skeleton: 'CC',
  chiralCentres: [],
  doubleBondStereo: [],
  relation: null,
};

describe('chiralLines', () => {
  it('names the atom by symbol and 1-based position with its CIP label', () => {
    const stereo: StereoInfo = { ...base, chiralCentres: [{ atomIndex: 2, label: 'R' }] };

    expect(chiralLines(stereo, (index) => (index === 2 ? 'C' : null))).toEqual(['C3 — R']);
  });

  it('falls back to a plain atom number when no symbol is known', () => {
    const stereo: StereoInfo = { ...base, chiralCentres: [{ atomIndex: 0, label: 'S' }] };

    expect(chiralLines(stereo)).toEqual(['Atom 1 — S']);
  });
});

describe('doubleBondLines', () => {
  it('teaches the cis/trans reading alongside the E/Z label', () => {
    const stereo: StereoInfo = {
      ...base,
      doubleBondStereo: [
        { bondIndex: 1, label: 'E' },
        { bondIndex: 4, label: 'Z' },
      ],
    };

    expect(doubleBondLines(stereo)).toEqual([
      'Double bond 2 — E (trans)',
      'Double bond 5 — Z (cis)',
    ]);
  });
});

describe('hasStereoFeatures', () => {
  it('is false only when there is nothing stereogenic to report', () => {
    expect(hasStereoFeatures(base)).toBe(false);
    expect(
      hasStereoFeatures({ ...base, chiralCentres: [{ atomIndex: 0, label: 'R' }] }),
    ).toBe(true);
    expect(
      hasStereoFeatures({ ...base, doubleBondStereo: [{ bondIndex: 0, label: 'Z' }] }),
    ).toBe(true);
  });
});
