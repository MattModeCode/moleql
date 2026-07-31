/**
 * Arranging the saved-molecule library.
 *
 * The library was a cramped list in a side panel; as a full screen it needs a
 * filter and an order. Kept pure so the ordering rules — including the tie
 * breaks, which are what make a list feel stable — are testable without a disk.
 */

import { describe, it, expect } from 'vitest';
import { arrangeLibrary, LIBRARY_SORTS, type LibrarySort } from '../src/library/library-sort';
import type { LibraryEntry } from '../src/shared/protocol';

// Fixed epoch-ms stamps: 2026-07-29, 2026-07-30, 2026-07-31.
const OLDEST = 1_753_747_200_000;
const MIDDLE = 1_753_833_600_000;
const NEWEST = 1_753_920_000_000;

const entries: readonly LibraryEntry[] = [
  { name: 'benzene', savedAt: MIDDLE, atomCount: 12, canonicalSmiles: null },
  { name: 'Acetone', savedAt: OLDEST, atomCount: 10, canonicalSmiles: null },
  {
    name: 'caffeine',
    savedAt: NEWEST,
    atomCount: 0,
    canonicalSmiles: 'CN1C=NC2=C1C(=O)N(C)C(=O)N2C',
  },
];

describe('arrangeLibrary', () => {
  it('puts the most recently saved first by default', () => {
    const arranged = arrangeLibrary(entries, { query: '', sort: 'recent' });

    expect(arranged.map((entry) => entry.name)).toEqual(['caffeine', 'benzene', 'Acetone']);
  });

  it('sorts by name without case deciding the order', () => {
    // A plain string sort puts every capitalized name before every lowercase
    // one, which reads as random to anyone who did not choose the capitals.
    const arranged = arrangeLibrary(entries, { query: '', sort: 'name' });

    expect(arranged.map((entry) => entry.name)).toEqual(['Acetone', 'benzene', 'caffeine']);
  });

  it('sorts by size, largest first', () => {
    const arranged = arrangeLibrary(entries, { query: '', sort: 'size' });

    expect(arranged.map((entry) => entry.atomCount)).toEqual([12, 10, 0]);
  });

  it('breaks size ties by name, so the order never wobbles', () => {
    const tied: readonly LibraryEntry[] = [
      { name: 'zeta', savedAt: OLDEST, atomCount: 5 },
      { name: 'alpha', savedAt: NEWEST, atomCount: 5 },
    ];

    const arranged = arrangeLibrary(tied, { query: '', sort: 'size' });

    expect(arranged.map((entry) => entry.name)).toEqual(['alpha', 'zeta']);
  });

  it('filters by name, case-insensitively', () => {
    const arranged = arrangeLibrary(entries, { query: 'CAFF', sort: 'recent' });

    expect(arranged).toHaveLength(1);
    expect(arranged[0]?.name).toBe('caffeine');
  });

  it('ignores surrounding whitespace in the filter', () => {
    expect(arrangeLibrary(entries, { query: '  benzene ', sort: 'recent' })).toHaveLength(1);
  });

  it('returns nothing when the filter matches nothing', () => {
    expect(arrangeLibrary(entries, { query: 'plutonium', sort: 'recent' })).toEqual([]);
  });

  it('leaves the input untouched', () => {
    const copy = [...entries];

    arrangeLibrary(entries, { query: '', sort: 'name' });

    expect(entries).toEqual(copy);
  });

  it('offers every sort it claims to support', () => {
    for (const sort of LIBRARY_SORTS) {
      const arranged = arrangeLibrary(entries, { query: '', sort: sort.id });
      expect(arranged, sort.id).toHaveLength(entries.length);
      expect(sort.label.trim(), sort.id).not.toBe('');
    }
  });

  it('falls back to recent for an unknown sort from a stale preferences file', () => {
    const arranged = arrangeLibrary(entries, {
      query: '',
      sort: 'by-vibes' as unknown as LibrarySort,
    });

    expect(arranged.map((entry) => entry.name)).toEqual(['caffeine', 'benzene', 'Acetone']);
  });
});
