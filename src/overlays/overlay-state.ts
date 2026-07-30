/**
 * Which overlays are on, and nothing else.
 *
 * The PRD makes overlay state structural rather than cosmetic: an overlay that
 * is off is not computed, so the default view is also the cheapest view. This
 * module is the single place that answer lives, which is what lets the
 * controller ask "should I compute this?" without knowing anything about the UI.
 *
 * Pure. Persistence is injected, so tests need no preferences file.
 */

export interface OverlayState {
  readonly bondAngles: boolean;
  readonly vsepr: boolean;
  /**
   * Non-bonding electron pairs. Read off the same VSEPR verdict the shape
   * overlay uses — steric number minus bonded atoms is where a shape name comes
   * from in the first place — so switching this on asks the sidecar for nothing
   * it would not already have been asked for.
   */
  readonly lonePairs: boolean;
}

export type OverlayKind = keyof OverlayState;

/** Off by default, deliberately. The molecule is the subject; data is on request. */
export const DEFAULT_OVERLAYS: OverlayState = {
  bondAngles: false,
  vsepr: false,
  lonePairs: false,
};

export interface OverlayStore {
  read(): Partial<OverlayState> | null;
  write(state: OverlayState): void;
}

export class Overlays {
  private current: OverlayState;

  constructor(private readonly store?: OverlayStore) {
    this.current = normalize(store?.read() ?? null);
  }

  get state(): OverlayState {
    return this.current;
  }

  isOn(kind: OverlayKind): boolean {
    return this.current[kind];
  }

  toggle(kind: OverlayKind): OverlayState {
    return this.set(kind, !this.current[kind]);
  }

  set(kind: OverlayKind, enabled: boolean): OverlayState {
    if (this.current[kind] === enabled) return this.current;
    this.current = { ...this.current, [kind]: enabled };
    this.store?.write(this.current);
    return this.current;
  }

  /** Re-applies persisted state, e.g. after preferences load asynchronously. */
  hydrate(persisted: Partial<OverlayState> | null): OverlayState {
    this.current = normalize(persisted);
    return this.current;
  }
}

/**
 * A persisted file is untrusted input: it may be hand-edited, or written by an
 * older version that did not know about an overlay. Anything that is not
 * literally `true` falls back to off, which is both the safe default and the
 * cheap one.
 */
function normalize(persisted: Partial<OverlayState> | null): OverlayState {
  if (!persisted || typeof persisted !== 'object') return DEFAULT_OVERLAYS;
  return {
    bondAngles: persisted.bondAngles === true,
    vsepr: persisted.vsepr === true,
    lonePairs: persisted.lonePairs === true,
  };
}
