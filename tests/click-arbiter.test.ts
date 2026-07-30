import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ClickArbiter } from '../src/viewer/click-arbiter';

/**
 * A hand-driven clock. The arbiter's whole job is deciding *when* a click is
 * final, so the test owns the timer rather than waiting on one.
 */
function fakeTimers() {
  const pending = new Map<number, () => void>();
  let next = 1;
  return {
    setTimer(fn: () => void, _ms: number): number {
      const handle = next++;
      pending.set(handle, fn);
      return handle;
    },
    clearTimer(handle: number): void {
      pending.delete(handle);
    },
    /** Fire every scheduled callback, as the real clock eventually would. */
    flush(): void {
      const due = [...pending.values()];
      pending.clear();
      for (const fn of due) fn();
    },
    get scheduled(): number {
      return pending.size;
    },
  };
}

describe('ClickArbiter', () => {
  let onSingle: ReturnType<typeof vi.fn>;
  let onDouble: ReturnType<typeof vi.fn>;
  let timers: ReturnType<typeof fakeTimers>;
  let arbiter: ClickArbiter;

  beforeEach(() => {
    onSingle = vi.fn();
    onDouble = vi.fn();
    timers = fakeTimers();
    arbiter = new ClickArbiter(
      { onSingle, onDouble },
      { setTimer: timers.setTimer, clearTimer: timers.clearTimer },
    );
  });

  it('holds a single atom click until the double-click window closes', () => {
    arbiter.click(3);

    expect(onSingle).not.toHaveBeenCalled();

    timers.flush();

    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onSingle).toHaveBeenCalledWith(3);
    expect(onDouble).not.toHaveBeenCalled();
  });

  it('emits a double click and suppresses the single it was built from', () => {
    // This is the whole point: the first click must not place an atom before
    // the second click erases the atom that was double-clicked.
    arbiter.click(3);
    arbiter.click(3);
    timers.flush();

    expect(onDouble).toHaveBeenCalledTimes(1);
    expect(onDouble).toHaveBeenCalledWith(3);
    expect(onSingle).not.toHaveBeenCalled();
  });

  it('treats two clicks on different atoms as two singles', () => {
    arbiter.click(3);
    arbiter.click(7);

    // The first is settled the moment a different atom is clicked; there is
    // nothing left to disambiguate.
    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onSingle).toHaveBeenCalledWith(3);

    timers.flush();

    expect(onSingle).toHaveBeenNthCalledWith(2, 7);
    expect(onDouble).not.toHaveBeenCalled();
  });

  it('emits empty-space clicks immediately, with no window to wait out', () => {
    arbiter.click(null);

    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onSingle).toHaveBeenCalledWith(null);
    expect(timers.scheduled).toBe(0);
  });

  it('settles a pending atom click before an empty-space click that follows it', () => {
    arbiter.click(3);
    arbiter.click(null);

    expect(onSingle).toHaveBeenNthCalledWith(1, 3);
    expect(onSingle).toHaveBeenNthCalledWith(2, null);
  });

  it('starts a fresh window after a double click, so a triple is not two doubles', () => {
    arbiter.click(3);
    arbiter.click(3);
    arbiter.click(3);

    expect(onDouble).toHaveBeenCalledTimes(1);

    timers.flush();

    expect(onSingle).toHaveBeenCalledTimes(1);
    expect(onSingle).toHaveBeenCalledWith(3);
    expect(onDouble).toHaveBeenCalledTimes(1);
  });

  it('drops a pending click on dispose rather than firing into a dead viewer', () => {
    arbiter.click(3);
    arbiter.dispose();
    timers.flush();

    expect(onSingle).not.toHaveBeenCalled();
    expect(onDouble).not.toHaveBeenCalled();
  });
});
