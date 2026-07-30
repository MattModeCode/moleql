import { describe, it, expect } from 'vitest';
import { needsRefit, REFIT_TOLERANCE } from '../src/viewer/framing';

describe('needsRefit', () => {
  it('refits when nothing has been framed yet', () => {
    expect(needsRefit(null, 3)).toBe(true);
  });

  it('does not refit an empty structure', () => {
    // A radius of zero is "nothing on screen", and re-zooming to fit nothing
    // would leave the camera at an arbitrary distance.
    expect(needsRefit(null, 0)).toBe(false);
    expect(needsRefit(4, 0)).toBe(false);
  });

  it('refits when the previous framing was degenerate', () => {
    expect(needsRefit(0, 3)).toBe(true);
  });

  it('holds the zoom for a small change, so placing one atom does not yank the camera', () => {
    const previous = 4;
    const next = previous * (1 + REFIT_TOLERANCE / 2);
    expect(needsRefit(previous, next)).toBe(false);
  });

  it('refits once the structure has outgrown the frame', () => {
    const previous = 4;
    const next = previous * (1 + REFIT_TOLERANCE * 2);
    expect(needsRefit(previous, next)).toBe(true);
  });

  it('refits when the structure shrinks well past tolerance', () => {
    expect(needsRefit(10, 2)).toBe(true);
  });
});
