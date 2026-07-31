/**
 * Filtering and ordering the saved-molecule library.
 *
 * Split out from the view for the usual reason: an ordering rule is easy to get
 * subtly wrong and impossible to test through a DOM. The tie breaks matter as
 * much as the keys — a list whose order changes between renders for reasons the
 * user cannot see is worse than one sorted badly but consistently.
 */

import type { LibraryEntry } from '../shared/protocol';

export type LibrarySort = 'recent' | 'name' | 'size';

/** Offered in the screen's sort control, in this order. */
export const LIBRARY_SORTS: ReadonlyArray<{ id: LibrarySort; label: string }> = [
  { id: 'recent', label: 'Most recent' },
  { id: 'name', label: 'Name' },
  { id: 'size', label: 'Largest' },
];

export const DEFAULT_LIBRARY_SORT: LibrarySort = 'recent';

export interface LibraryArrangement {
  query: string;
  sort: LibrarySort;
}

/**
 * Case- and accent-insensitive, so "Ethanol" and "ethanol" sort as neighbours
 * rather than as two separate alphabets.
 */
const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

function compare(a: LibraryEntry, b: LibraryEntry, sort: LibrarySort): number {
  switch (sort) {
    case 'name':
      return collator.compare(a.name, b.name);
    case 'size':
      // Largest first, then by name: two molecules of equal size have no
      // inherent order, and picking one keeps the list from shuffling.
      return b.atomCount - a.atomCount || collator.compare(a.name, b.name);
    case 'recent':
    default:
      return b.savedAt - a.savedAt || collator.compare(a.name, b.name);
  }
}

/**
 * The entries to show, filtered and ordered.
 *
 * An unrecognized sort falls back to the default rather than throwing: it
 * arrives from a preferences file, which is untrusted input.
 */
export function arrangeLibrary(
  entries: readonly LibraryEntry[],
  { query, sort }: LibraryArrangement,
): readonly LibraryEntry[] {
  const needle = query.trim().toLowerCase();
  const known = LIBRARY_SORTS.some((option) => option.id === sort) ? sort : DEFAULT_LIBRARY_SORT;

  return entries
    .filter((entry) => needle === '' || entry.name.toLowerCase().includes(needle))
    .sort((a, b) => compare(a, b, known));
}
