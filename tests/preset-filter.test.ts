/**
 * Filtering the built-in compound list.
 *
 * The app ships 101 presets and, until the Search screen was built out, the
 * only way to reach any of them was the first-run welcome overlay — which
 * dismisses itself permanently. These tests pin the ranking, because a filter
 * that puts a blurb match above a name match is the kind of small wrongness
 * that makes a list feel broken.
 */

import { describe, it, expect } from 'vitest';
import { filterPresets } from '../src/search/preset-filter';
import type { Preset } from '../src/presets';

const presets: readonly Preset[] = [
  { name: 'Water', smiles: 'O', blurb: 'Two hydrogens on bent oxygen.' },
  { name: 'Methane', smiles: 'C', blurb: 'Tetrahedral geometry.' },
  { name: 'Hydrogen Fluoride', smiles: 'F', blurb: 'The most electronegative bond.' },
  { name: 'Hydrogen Sulfide', smiles: 'S', blurb: 'Bent like water.' },
  { name: 'Benzene', smiles: 'c1ccccc1', blurb: 'Aromatic ring, delocalized electrons.' },
];

describe('filterPresets', () => {
  it('returns everything, in order, for an empty query', () => {
    expect(filterPresets(presets, '')).toEqual(presets);
    expect(filterPresets(presets, '   ')).toEqual(presets);
  });

  it('matches names case-insensitively', () => {
    const found = filterPresets(presets, 'BENZ');

    expect(found).toHaveLength(1);
    expect(found[0]?.name).toBe('Benzene');
  });

  it('ranks a name match above a blurb match', () => {
    // "water" is the name of one preset and a word in another's description.
    const found = filterPresets(presets, 'water');

    expect(found[0]?.name).toBe('Water');
    expect(found.map((preset) => preset.name)).toContain('Hydrogen Sulfide');
  });

  it('ranks a prefix match above a mid-word one', () => {
    const found = filterPresets(presets, 'hydrogen');

    // Both names start with "Hydrogen"; Water's blurb only mentions it.
    expect(found.slice(0, 2).map((preset) => preset.name)).toEqual([
      'Hydrogen Fluoride',
      'Hydrogen Sulfide',
    ]);
    expect(found[2]?.name).toBe('Water');
  });

  it('finds a compound by its SMILES', () => {
    // Somebody reading a paper has the notation, not the name.
    const found = filterPresets(presets, 'c1ccccc1');

    expect(found[0]?.name).toBe('Benzene');
  });

  it('returns nothing for a query that matches nothing', () => {
    expect(filterPresets(presets, 'plutonium')).toEqual([]);
  });

  it('ignores surrounding whitespace', () => {
    expect(filterPresets(presets, '  benzene  ')).toHaveLength(1);
  });

  it('never repeats a preset that matches on more than one field', () => {
    const found = filterPresets(presets, 'bent');
    const names = found.map((preset) => preset.name);

    expect(new Set(names).size).toBe(names.length);
  });

  it('leaves the input array untouched', () => {
    const copy = [...presets];

    filterPresets(presets, 'hydrogen');

    expect(presets).toEqual(copy);
  });
});
