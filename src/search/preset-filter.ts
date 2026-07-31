/**
 * Filtering and ranking the built-in compound list.
 *
 * The app ships a hundred-odd presets that used to be reachable only from the
 * first-run welcome overlay — a screen that dismisses itself permanently, which
 * made most of the app's own content a one-time offer. The Search screen now
 * browses them, and browsing a hundred entries needs a filter.
 *
 * Pure and offline: this is the one search that never touches PubChem, so it
 * answers instantly and works with no network at all.
 */

import type { Preset } from '../presets';

/**
 * Rank buckets, best first. A name match beats a description match because the
 * user typed a name; a prefix beats a mid-word hit for the same reason.
 */
const RANK_NAME_PREFIX = 0;
const RANK_NAME_SUBSTRING = 1;
const RANK_SMILES = 2;
const RANK_BLURB = 3;
/** Sorts to the end and is then dropped. */
const RANK_NONE = 4;

function rank(preset: Preset, needle: string): number {
  const name = preset.name.toLowerCase();
  if (name.startsWith(needle)) return RANK_NAME_PREFIX;
  if (name.includes(needle)) return RANK_NAME_SUBSTRING;
  if (preset.smiles.toLowerCase().includes(needle)) return RANK_SMILES;
  if (preset.blurb?.toLowerCase().includes(needle)) return RANK_BLURB;
  return RANK_NONE;
}

/**
 * Presets matching `query`, best match first.
 *
 * An empty query returns the full list in its authored order, which is a
 * teaching order — water, methane, ammonia — not alphabetical.
 */
export function filterPresets(presets: readonly Preset[], query: string): readonly Preset[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return [...presets];

  return presets
    .map((preset, index) => ({ preset, rank: rank(preset, needle), index }))
    .filter((entry) => entry.rank !== RANK_NONE)
    // Ties keep the authored order, so the list never reshuffles for reasons
    // the user cannot see.
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((entry) => entry.preset);
}
