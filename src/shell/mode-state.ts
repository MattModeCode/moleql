/**
 * Which screen the app is on, and whether the stage is in focus mode.
 *
 * The redesign replaced the single rail of stacked disclosures with modes:
 * three stage modes that share the 3D viewport (view, build, analyze) and four
 * full screens (search, library, settings, help). One mode at a time, so each
 * feature finally has room, and the stage stays uncluttered for gestures.
 *
 * Focus mode survives from the old shell: sometimes the answer is not a tidier
 * panel but no panel. It only makes sense on the stage, so entering it from a
 * screen mode returns to the viewer first, and leaving the stage exits it.
 *
 * Pure. Persistence is injected, so tests need no preferences file.
 */

export type ModeId = 'view' | 'build' | 'analyze' | 'search' | 'library' | 'settings' | 'help';

export const MODE_IDS: readonly ModeId[] = [
  'view',
  'build',
  'analyze',
  'search',
  'library',
  'settings',
  'help',
];

/** Modes where the 3D viewport is on screen. The rest are full screens. */
const STAGE_MODES: ReadonlySet<ModeId> = new Set(['view', 'build', 'analyze']);

/**
 * Modes where the molecule may be changed.
 *
 * Three modes share one viewport, so a click on an atom is ambiguous unless the
 * mode disambiguates it. Without this, inspecting a molecule in View mode
 * silently rebuilt it: the place tool stayed armed, and every click bonded a
 * fresh carbon onto whatever the user was looking at.
 */
const EDIT_MODES: ReadonlySet<ModeId> = new Set(['build']);

export const DEFAULT_MODE: ModeId = 'view';

export function isStageMode(mode: ModeId): boolean {
  return STAGE_MODES.has(mode);
}

export function isEditMode(mode: ModeId): boolean {
  return EDIT_MODES.has(mode);
}

export interface ModeState {
  readonly mode: ModeId;
  readonly focusMode: boolean;
}

export interface ModeStore {
  read(): Partial<ModeState> | null;
  write(state: ModeState): void;
}

export class Modes {
  private current: ModeState;

  constructor(private readonly store?: ModeStore) {
    this.current = normalize(store?.read() ?? null);
  }

  get state(): ModeState {
    return this.current;
  }

  get mode(): ModeId {
    return this.current.mode;
  }

  get focusMode(): boolean {
    return this.current.focusMode;
  }

  setMode(mode: ModeId): ModeState {
    if (this.current.mode === mode) return this.current;
    // Focus mode is a property of the stage; a screen mode has no molecule to
    // focus on, so leaving the stage always drops it.
    const focusMode = isStageMode(mode) ? this.current.focusMode : false;
    this.current = { mode, focusMode };
    this.store?.write(this.current);
    return this.current;
  }

  /**
   * Focus mode is session-only and never written back: launching into a UI
   * with no visible controls is a surprise, the same reason gestures are
   * opt-in per session rather than persisted.
   */
  setFocusMode(on: boolean): ModeState {
    const mode = on && !isStageMode(this.current.mode) ? DEFAULT_MODE : this.current.mode;
    if (this.current.focusMode === on && this.current.mode === mode) return this.current;
    this.current = { mode, focusMode: on };
    return this.current;
  }

  toggleFocusMode(): ModeState {
    return this.setFocusMode(!this.current.focusMode);
  }

  /** Re-applies persisted state, e.g. after preferences load asynchronously. */
  hydrate(persisted: Partial<ModeState> | null): ModeState {
    this.current = normalize(persisted);
    return this.current;
  }
}

/**
 * A persisted file is untrusted input: hand-edited, or written by a version
 * with different mode names. An unknown mode falls back to the default rather
 * than leaving the app on a screen that does not exist.
 */
function normalize(persisted: Partial<ModeState> | null): ModeState {
  if (!persisted || typeof persisted !== 'object') {
    return { mode: DEFAULT_MODE, focusMode: false };
  }
  const mode = MODE_IDS.includes(persisted.mode as ModeId)
    ? (persisted.mode as ModeId)
    : DEFAULT_MODE;
  // focusMode is deliberately not read back. See setFocusMode.
  return { mode, focusMode: false };
}
