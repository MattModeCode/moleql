/**
 * Decides whether a click on an atom was a click or half of a double click.
 *
 * A double click erases the atom under the cursor. Without arbitration the
 * first click of that pair has already run the place tool — bonding a fresh
 * atom to the very atom the user is about to delete — so a double click would
 * leave the structure dirtier than it found it. The fix is to hold a single
 * atom click for the length of the double-click window and cancel it if a
 * second click lands.
 *
 * Only atom clicks are held. Clicking empty space has no double-click meaning,
 * so it is emitted at once and placing an atom stays instant.
 *
 * Timers are injected, so this is testable on a clock the test controls.
 */

/**
 * Long enough to catch a deliberate double click, short enough that the delay
 * before an atom appears is not read as lag. macOS's own default is 500 ms;
 * half that is comfortable for a mouse and well below the point at which a
 * delay stops feeling like a direct response to the click.
 */
export const DOUBLE_CLICK_MS = 250;

export interface ClickArbiterHandlers {
  /** `null` means the click landed on empty space. */
  onSingle(atomIndex: number | null): void;
  onDouble(atomIndex: number): void;
}

export interface ClickArbiterTimers {
  setTimer(fn: () => void, ms: number): number;
  clearTimer(handle: number): void;
  windowMs?: number;
}

export class ClickArbiter {
  private pendingIndex: number | null = null;
  private pendingHandle: number | null = null;

  constructor(
    private readonly handlers: ClickArbiterHandlers,
    private readonly timers: ClickArbiterTimers = {
      setTimer: (fn, ms) => setTimeout(fn, ms) as unknown as number,
      clearTimer: (handle) => clearTimeout(handle),
    },
  ) {}

  /** Feed one raw click. `null` is a click on empty space. */
  click(atomIndex: number | null): void {
    if (atomIndex === null) {
      // A click elsewhere settles the question for whatever was pending: it was
      // a single. Emit it first so the two arrive in the order they happened.
      this.flush();
      this.handlers.onSingle(null);
      return;
    }

    if (this.pendingIndex === atomIndex) {
      this.cancel();
      this.handlers.onDouble(atomIndex);
      return;
    }

    // A different atom is unambiguous — nothing about it could turn the
    // previous click into a double.
    this.flush();
    this.pendingIndex = atomIndex;
    this.pendingHandle = this.timers.setTimer(() => {
      this.pendingHandle = null;
      this.pendingIndex = null;
      this.handlers.onSingle(atomIndex);
    }, this.timers.windowMs ?? DOUBLE_CLICK_MS);
  }

  /** Drops anything in flight. Called from the viewer's `dispose`. */
  dispose(): void {
    this.cancel();
  }

  /** Emit a held click now, because something has settled what it was. */
  private flush(): void {
    const index = this.pendingIndex;
    this.cancel();
    if (index !== null) this.handlers.onSingle(index);
  }

  private cancel(): void {
    if (this.pendingHandle !== null) {
      this.timers.clearTimer(this.pendingHandle);
      this.pendingHandle = null;
    }
    this.pendingIndex = null;
  }
}
