import { describe, it, expect, vi } from 'vitest';
import {
  Modes,
  MODE_IDS,
  DEFAULT_MODE,
  isStageMode,
  isEditMode,
  type ModeState,
} from '../src/shell/mode-state';

describe('Modes', () => {
  it('starts in view mode, the molecule-first default', () => {
    const modes = new Modes();

    expect(modes.mode).toBe('view');
    expect(DEFAULT_MODE).toBe('view');
  });

  it('switches mode and persists the result', () => {
    const write = vi.fn();
    const modes = new Modes({ read: () => null, write });

    expect(modes.setMode('build').mode).toBe('build');
    expect(write).toHaveBeenCalledTimes(1);

    expect(modes.setMode('library').mode).toBe('library');
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('does not write when a set is a no-op', () => {
    const write = vi.fn();
    const modes = new Modes({ read: () => null, write });

    modes.setMode('view');

    expect(write).not.toHaveBeenCalled();
  });

  it('restores the persisted mode', () => {
    const modes = new Modes({ read: () => ({ mode: 'analyze' }), write: () => {} });

    expect(modes.mode).toBe('analyze');
  });

  it('treats a hand-edited or older preferences file as the default', () => {
    // Persisted state is untrusted input: an unknown mode string must not leave
    // the app on a screen that does not exist.
    const modes = new Modes({
      read: () => ({ mode: 'workbench' } as unknown as Partial<ModeState>),
      write: () => {},
    });

    expect(modes.mode).toBe('view');
  });

  it('distinguishes stage modes (viewport visible) from screen modes', () => {
    expect(isStageMode('view')).toBe(true);
    expect(isStageMode('build')).toBe(true);
    expect(isStageMode('analyze')).toBe(true);
    expect(isStageMode('search')).toBe(false);
    expect(isStageMode('library')).toBe(false);
    expect(isStageMode('settings')).toBe(false);
    expect(isStageMode('help')).toBe(false);
  });

  it('allows structural edits only in build mode', () => {
    // View and Analyze put the same viewport on screen as Build does, so
    // without this distinction a click meant to inspect a molecule silently
    // rebuilds it.
    expect(isEditMode('build')).toBe(true);
    expect(isEditMode('view')).toBe(false);
    expect(isEditMode('analyze')).toBe(false);
    expect(isEditMode('search')).toBe(false);
    expect(isEditMode('library')).toBe(false);
    expect(isEditMode('settings')).toBe(false);
    expect(isEditMode('help')).toBe(false);
  });

  it('keeps every edit mode a stage mode', () => {
    // Editing without the viewport on screen would be editing blind.
    for (const mode of MODE_IDS) {
      if (isEditMode(mode)) expect(isStageMode(mode)).toBe(true);
    }
  });

  it('lists every mode exactly once', () => {
    expect(new Set(MODE_IDS).size).toBe(MODE_IDS.length);
    expect(MODE_IDS).toContain('view');
    expect(MODE_IDS).toContain('help');
  });

  it('starts out of focus mode and toggles into it', () => {
    const modes = new Modes();

    expect(modes.focusMode).toBe(false);
    expect(modes.toggleFocusMode().focusMode).toBe(true);
    expect(modes.toggleFocusMode().focusMode).toBe(false);
  });

  it('entering focus mode from a screen mode returns to the stage first', () => {
    // Focus mode is "the molecule and nothing else"; summoned from the library
    // screen it must land on the molecule, not an empty screen.
    const modes = new Modes();
    modes.setMode('library');

    const next = modes.setFocusMode(true);

    expect(next.focusMode).toBe(true);
    expect(isStageMode(next.mode)).toBe(true);
  });

  it('leaving the stage exits focus mode', () => {
    const modes = new Modes();
    modes.setFocusMode(true);

    const next = modes.setMode('settings');

    expect(next.focusMode).toBe(false);
  });

  it('never restores focus mode from preferences', () => {
    // Launching into a UI with no visible controls is a surprise, the same
    // reason gestures are opt-in per session and never persisted.
    const modes = new Modes({
      read: () => ({ focusMode: true } as Partial<ModeState>),
      write: () => {},
    });

    expect(modes.focusMode).toBe(false);

    modes.setFocusMode(true);
    modes.hydrate({ focusMode: true } as Partial<ModeState>);

    expect(modes.focusMode).toBe(false);
  });

  it('persists only the mode, never focus state', () => {
    const write = vi.fn();
    const modes = new Modes({ read: () => null, write });

    modes.setFocusMode(true);

    expect(write).not.toHaveBeenCalled();
  });
});
