/**
 * Which parts of the left rail are open, and whether the app is in focus mode.
 *
 * The rail grew one section at a time — palette, settings, library, formula
 * search — until all four competed for the same column and the periodic table,
 * the core interaction, was the thing that lost. Sections are disclosures now,
 * and only the palette starts open.
 *
 * Focus mode is the other half of the same problem: sometimes the answer is not
 * a tidier rail but no rail. It hides everything except the molecule and the
 * formula strip.
 *
 * Pure. Persistence is injected, so tests need no preferences file.
 */

export type SectionId = 'palette' | 'settings' | 'library' | 'formula';

export const SECTION_IDS: readonly SectionId[] = ['palette', 'settings', 'library', 'formula'];

export interface ShellState {
  readonly open: Readonly<Record<SectionId, boolean>>;
  readonly focusMode: boolean;
}

/**
 * The palette is the one section a first-time user needs before they need
 * anything else, so it is the one that starts open.
 */
export const DEFAULT_SHELL: ShellState = {
  open: { palette: true, settings: false, library: false, formula: false },
  focusMode: false,
};

export interface ShellStore {
  read(): Partial<ShellState> | null;
  write(state: ShellState): void;
}

export class Shell {
  private current: ShellState;

  constructor(private readonly store?: ShellStore) {
    this.current = normalize(store?.read() ?? null);
  }

  get state(): ShellState {
    return this.current;
  }

  get focusMode(): boolean {
    return this.current.focusMode;
  }

  isOpen(id: SectionId): boolean {
    return this.current.open[id];
  }

  toggle(id: SectionId): ShellState {
    return this.setOpen(id, !this.current.open[id]);
  }

  setOpen(id: SectionId, open: boolean): ShellState {
    if (this.current.open[id] === open) return this.current;
    this.current = { ...this.current, open: { ...this.current.open, [id]: open } };
    this.store?.write(this.current);
    return this.current;
  }

  /**
   * Focus mode is session-only and never written back: launching into a UI with
   * no visible controls is a surprise, the same reason gestures are opt-in per
   * session rather than persisted.
   */
  setFocusMode(on: boolean): ShellState {
    if (this.current.focusMode === on) return this.current;
    this.current = { ...this.current, focusMode: on };
    return this.current;
  }

  toggleFocusMode(): ShellState {
    return this.setFocusMode(!this.current.focusMode);
  }

  /** Re-applies persisted state, e.g. after preferences load asynchronously. */
  hydrate(persisted: Partial<ShellState> | null): ShellState {
    this.current = normalize(persisted);
    return this.current;
  }
}

/**
 * A persisted file is untrusted input: hand-edited, or written by a version
 * that did not know about a section. Anything that is not literally a boolean
 * falls back to the default for that section rather than being coerced — a
 * stray string must not be what decides the palette is hidden.
 */
function normalize(persisted: Partial<ShellState> | null): ShellState {
  if (!persisted || typeof persisted !== 'object') return DEFAULT_SHELL;

  const saved = persisted.open;
  if (!saved || typeof saved !== 'object') return DEFAULT_SHELL;

  const open = { ...DEFAULT_SHELL.open };
  for (const id of SECTION_IDS) {
    const value = (saved as Record<string, unknown>)[id];
    if (typeof value === 'boolean') open[id] = value;
  }

  // focusMode is deliberately not read back. See setFocusMode.
  return { open, focusMode: false };
}
