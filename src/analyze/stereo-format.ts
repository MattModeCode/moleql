/**
 * Stereochemistry, phrased for a learner.
 *
 * The sidecar reports indices and CIP letters; these helpers turn them into
 * lines a person can read against the molecule on the stage. E/Z carries its
 * informal cis/trans reading because that is the pairing most courses teach
 * first, and the formal label alone sends a learner to a search engine.
 */

import type { StereoInfo } from '../shared/protocol';

/** "C3 — R" when the atom's symbol is known, "Atom 3 — R" otherwise. */
export function chiralLines(
  stereo: StereoInfo,
  symbolAt?: (atomIndex: number) => string | null,
): string[] {
  return stereo.chiralCentres.map((centre) => {
    const symbol = symbolAt?.(centre.atomIndex) ?? null;
    const atom = symbol ? `${symbol}${centre.atomIndex + 1}` : `Atom ${centre.atomIndex + 1}`;
    return `${atom} — ${centre.label}`;
  });
}

export function doubleBondLines(stereo: StereoInfo): string[] {
  return stereo.doubleBondStereo.map(
    (bond) =>
      `Double bond ${bond.bondIndex + 1} — ${bond.label} (${bond.label === 'E' ? 'trans' : 'cis'})`,
  );
}

export function hasStereoFeatures(stereo: StereoInfo): boolean {
  return stereo.chiralCentres.length > 0 || stereo.doubleBondStereo.length > 0;
}
