/**
 * The computed-descriptor rows, as data.
 *
 * One definition serves two renderers: the property panel's Computed section
 * and the stage's pinned heads-up display. Before this module the pinned HUD
 * could not exist — pins stored keys, but only the panel knew what a key
 * meant, so a pin had nowhere to render once the panel closed.
 *
 * Labels that name a definition (Crippen, Ertl, Lipinski) do so deliberately:
 * each is a specific published model, not a universal fact, and RDKit's
 * Lipinski patterns count water as zero donors — correct for the definition,
 * misleading without it.
 */

import type { ComputedDescriptors } from '../shared/protocol';
import { formatNumber, subscriptFormula } from './format';

export interface Row {
  readonly key: string;
  readonly label: string;
  readonly value: string;
}

export function descriptorRows(descriptors: ComputedDescriptors): Row[] {
  return [
    { key: 'formula', label: 'Molecular Formula', value: subscriptFormula(descriptors.formula) },
    {
      key: 'mw',
      label: 'Molecular Weight',
      value: `${formatNumber(descriptors.molecularWeight, 2)} g/mol`,
    },
    { key: 'logp', label: 'LogP (Crippen)', value: formatNumber(descriptors.logp, 2) },
    { key: 'tpsa', label: 'TPSA (Ertl)', value: `${formatNumber(descriptors.tpsa, 2)} Å²` },
    { key: 'hDonors', label: 'H-Bond Donors (Lipinski)', value: String(descriptors.hDonors) },
    {
      key: 'hAcceptors',
      label: 'H-Bond Acceptors (Lipinski)',
      value: String(descriptors.hAcceptors),
    },
    { key: 'rotatableBonds', label: 'Rotatable Bonds', value: String(descriptors.rotatableBonds) },
    { key: 'formalCharge', label: 'Formal Charge', value: String(descriptors.formalCharge) },
    { key: 'aromaticRings', label: 'Aromatic Rings', value: String(descriptors.aromaticRings) },
    { key: 'heavyAtoms', label: 'Heavy Atoms', value: String(descriptors.heavyAtoms) },
  ];
}

/**
 * The rows the user pinned, in the order they pinned them. Without descriptors
 * there is nothing to show — a pin is a request for a value, not a value —
 * and a stale key from an older version is skipped rather than crashed on.
 */
export function pinnedEntries(
  descriptors: ComputedDescriptors | null,
  pinned: readonly string[],
): Row[] {
  if (!descriptors || pinned.length === 0) return [];
  const rows = new Map(descriptorRows(descriptors).map((row) => [row.key, row]));
  return pinned.flatMap((key) => {
    const row = rows.get(key);
    return row ? [row] : [];
  });
}
