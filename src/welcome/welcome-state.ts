/**
 * Welcome screen logic: when it appears, and which compounds it features.
 *
 * The welcome screen exists for exactly one metric — time to first molecule.
 * A first-time user should land on a named compound in one click, not on an
 * empty stage with a periodic table. It shows once; after any choice it is
 * dismissed and the app opens straight onto the stage from then on.
 *
 * Pure. The DOM half lives in welcome-view.ts.
 */

import type { Preset } from '../presets';

export const PREF_WELCOME_DISMISSED = 'welcome.dismissed';

/**
 * The compounds a learner is most likely to recognise on sight, in the order
 * they appear on the grid: small geometry teachers first, famous ring and
 * biology molecules after.
 */
export const FEATURED_PRESET_NAMES: readonly string[] = [
  'Water',
  'Methane',
  'Ammonia',
  'Carbon Dioxide',
  'Benzene',
  'Ethanol',
  'Glucose',
  'Caffeine',
  'Aspirin',
];

/** True unless the profile has an explicit, literal dismissal on record. */
export function shouldShowWelcome(saved: Record<string, unknown>): boolean {
  return saved[PREF_WELCOME_DISMISSED] !== true;
}

/**
 * Resolves the curated names against the real preset set, preserving curated
 * order and skipping anything missing — a renamed preset shrinks the grid
 * rather than crashing the first screen a new user ever sees. (The test suite
 * is what fails loudly on a rename.)
 */
export function featuredPresets(presets: readonly Preset[]): Preset[] {
  const byName = new Map(presets.map((preset) => [preset.name, preset]));
  return FEATURED_PRESET_NAMES.flatMap((name) => {
    const preset = byName.get(name);
    return preset ? [preset] : [];
  });
}
