/**
 * Isomer relations, phrased for the search-results list.
 *
 * The sidecar's vocabulary (`enantiomers`, `diastereomers`) describes a pair;
 * a list row describes one compound relative to the one on the stage, so the
 * label is singular and anchored: "enantiomer of current". `unrelated` maps
 * to no label at all — an "unrelated" badge on every row of a shared-formula
 * list would be noise pretending to be information.
 */

import type { IsomerRelation } from '../shared/protocol';

export function relationLabel(relation: IsomerRelation | null): string | null {
  switch (relation) {
    case 'identical':
      return 'same compound as current';
    case 'constitutional':
      return 'constitutional isomer of current';
    case 'enantiomers':
      return 'enantiomer of current';
    case 'diastereomers':
      return 'diastereomer of current';
    default:
      return null;
  }
}
