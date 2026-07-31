import { describe, expect, it } from 'vitest';
import { relationLabel } from '../src/isomers/relation-label';

describe('relationLabel', () => {
  it('names each isomer relation in learner language', () => {
    expect(relationLabel('identical')).toBe('same compound as current');
    expect(relationLabel('constitutional')).toBe('constitutional isomer of current');
    expect(relationLabel('enantiomers')).toBe('enantiomer of current');
    expect(relationLabel('diastereomers')).toBe('diastereomer of current');
  });

  it('says nothing for unrelated structures', () => {
    // Sharing a search-results list is not a relationship; an "unrelated"
    // badge on every row would be noise pretending to be information.
    expect(relationLabel('unrelated')).toBeNull();
    expect(relationLabel(null)).toBeNull();
  });
});
