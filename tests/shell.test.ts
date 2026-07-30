import { describe, it, expect, vi } from 'vitest';
import { Shell, SECTION_IDS, DEFAULT_SHELL, type ShellState } from '../src/shell/shell-state';

describe('Shell', () => {
  it('opens only the palette by default, so the rail is not a wall of controls', () => {
    const shell = new Shell();

    expect(shell.isOpen('palette')).toBe(true);
    for (const id of SECTION_IDS.filter((section) => section !== 'palette')) {
      expect(shell.isOpen(id)).toBe(false);
    }
  });

  it('toggles a section and persists the result', () => {
    const write = vi.fn();
    const shell = new Shell({ read: () => null, write });

    expect(shell.toggle('library').open.library).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);

    expect(shell.toggle('library').open.library).toBe(false);
    expect(write).toHaveBeenCalledTimes(2);
  });

  it('does not write when a set is a no-op', () => {
    const write = vi.fn();
    const shell = new Shell({ read: () => null, write });

    shell.setOpen('palette', true);

    expect(write).not.toHaveBeenCalled();
  });

  it('restores persisted sections', () => {
    const shell = new Shell({
      read: () => ({ open: { palette: false, settings: true, library: false, formula: false } }),
      write: () => {},
    });

    expect(shell.isOpen('palette')).toBe(false);
    expect(shell.isOpen('settings')).toBe(true);
  });

  it('treats a hand-edited or older preferences file as the default', () => {
    // Persisted state is untrusted input: a non-boolean must not decide whether
    // the palette — the core interaction — is on screen.
    const shell = new Shell({
      read: () => ({ open: { settings: 'yes' } } as unknown as Partial<ShellState>),
      write: () => {},
    });

    expect(shell.state.open).toEqual(DEFAULT_SHELL.open);
  });

  it('starts out of focus mode and toggles into it', () => {
    const shell = new Shell();

    expect(shell.focusMode).toBe(false);
    expect(shell.toggleFocusMode().focusMode).toBe(true);
    expect(shell.toggleFocusMode().focusMode).toBe(false);
  });

  it('never restores focus mode from preferences', () => {
    // Launching into a stripped-back UI with no visible controls is a surprise,
    // the same reason gestures are opt-in per session and never persisted.
    const shell = new Shell({
      read: () => ({ focusMode: true } as Partial<ShellState>),
      write: () => {},
    });

    expect(shell.focusMode).toBe(false);

    shell.setFocusMode(true);
    shell.hydrate({ focusMode: true });

    expect(shell.focusMode).toBe(false);
  });
});
