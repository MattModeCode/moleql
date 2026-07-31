import { describe, expect, it } from 'vitest';
import { molblockSymbols } from '../src/analyze/molblock-symbols';

const WATER = `
     RDKit          3D

  3  2  0  0  0  0  0  0  0  0999 V2000
    0.0021   -0.0041    0.0020 O   0  0  0  0  0  0  0  0  0  0  0  0
   -0.0110    0.9628    0.0073 H   0  0  0  0  0  0  0  0  0  0  0  0
    0.8669   -0.3205    0.0011 H   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  0
  1  3  1  0
M  END
`; // the leading newline is the (empty) title line — part of the format

describe('molblockSymbols', () => {
  it('reads the element symbol of every atom, in file order', () => {
    expect(molblockSymbols(WATER)).toEqual(['O', 'H', 'H']);
  });

  it('returns an empty list for anything it cannot parse', () => {
    // The symbols feed display labels only; a malformed block must degrade to
    // the "Atom N" fallback, never crash the analyze screen.
    expect(molblockSymbols('')).toEqual([]);
    expect(molblockSymbols('not a molblock')).toEqual([]);
  });
});
