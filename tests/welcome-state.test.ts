import { describe, it, expect } from 'vitest';
import {
  shouldShowWelcome,
  featuredPresets,
  FEATURED_PRESET_NAMES,
  PREF_WELCOME_DISMISSED,
} from '../src/welcome/welcome-state';
import { PRESETS } from '../src/presets';

describe('shouldShowWelcome', () => {
  it('shows the welcome screen on a fresh profile', () => {
    expect(shouldShowWelcome({})).toBe(true);
  });

  it('stays hidden once dismissed', () => {
    expect(shouldShowWelcome({ [PREF_WELCOME_DISMISSED]: true })).toBe(false);
  });

  it('treats anything but a literal true as not dismissed', () => {
    // Persisted state is untrusted input: a stray string must not hide the
    // one screen that teaches a first-time user where to start.
    expect(shouldShowWelcome({ [PREF_WELCOME_DISMISSED]: 'yes' })).toBe(true);
    expect(shouldShowWelcome({ [PREF_WELCOME_DISMISSED]: 1 })).toBe(true);
    expect(shouldShowWelcome({ [PREF_WELCOME_DISMISSED]: null })).toBe(true);
  });
});

describe('featuredPresets', () => {
  it('returns the curated compounds in curated order', () => {
    const featured = featuredPresets(PRESETS);

    expect(featured.map((preset) => preset.name)).toEqual([...FEATURED_PRESET_NAMES]);
  });

  it('every featured compound exists in the preset fixture set', () => {
    // The featured list is names, not data; a rename in presets.ts must fail
    // loudly here rather than silently shrinking the welcome grid.
    expect(featuredPresets(PRESETS)).toHaveLength(FEATURED_PRESET_NAMES.length);
  });

  it('skips names missing from the given presets rather than throwing', () => {
    const only = PRESETS.filter((preset) => preset.name === 'Water');

    expect(featuredPresets(only).map((preset) => preset.name)).toEqual(['Water']);
  });
});
