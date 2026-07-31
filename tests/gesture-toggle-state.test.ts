/**
 * The stage's gesture button, as a pure state -> presentation mapping.
 *
 * The feature existed before this button did, buried in a Settings checkbox, so
 * the thing being tested here is mostly discoverability: the control says what
 * it will do, says when it is busy, and never becomes a dead end after a
 * refusal.
 */

import { describe, it, expect } from 'vitest';
import {
  gestureToggleView,
  nextGestureToggleState,
  type GestureToggleState,
} from '../src/gesture/toggle-state';

describe('gestureToggleView', () => {
  it('invites the user in when gestures are off', () => {
    const view = gestureToggleView('off');

    expect(view.ariaPressed).toBe(false);
    expect(view.disabled).toBe(false);
    expect(view.label).toBe('Gestures');
    expect(view.title).toMatch(/hand/i);
  });

  it('says it is busy while the camera starts', () => {
    // Camera permission can take seconds. A button that looks idle invites a
    // second click, which would stop the camera that was still starting.
    const view = gestureToggleView('starting');

    expect(view.disabled).toBe(true);
    expect(view.ariaPressed).toBe(false);
    expect(view.label).toMatch(/starting/i);
  });

  it('reads as pressed and offers the way out when gestures are on', () => {
    const view = gestureToggleView('on');

    expect(view.ariaPressed).toBe(true);
    expect(view.disabled).toBe(false);
    expect(view.title).toMatch(/stop/i);
  });

  it('carries the refusal and stays clickable when the camera says no', () => {
    // A denied camera is not a permanent verdict — permission can be granted
    // in the next breath — so the control must not disable itself into a dead
    // end. The reason belongs on the control that failed, not only in a toast
    // that has already faded.
    const view = gestureToggleView('unavailable', 'camera permission denied');

    expect(view.disabled).toBe(false);
    expect(view.ariaPressed).toBe(false);
    expect(view.title).toContain('camera permission denied');
    expect(view.title).toMatch(/again/i);
  });

  it('never leaves the reason blank in the unavailable state', () => {
    const view = gestureToggleView('unavailable', null);

    expect(view.title.trim()).not.toBe('');
    expect(view.title).toMatch(/again/i);
  });

  it('is announced as a toggle in every state', () => {
    const states: readonly GestureToggleState[] = ['off', 'starting', 'on', 'unavailable'];

    for (const state of states) {
      const view = gestureToggleView(state);
      expect(typeof view.ariaPressed, state).toBe('boolean');
      expect(view.label.trim(), state).not.toBe('');
      expect(view.title.trim(), state).not.toBe('');
    }
  });
});

describe('nextGestureToggleState', () => {
  it('starts the camera from off and from a previous refusal', () => {
    expect(nextGestureToggleState('off')).toBe('starting');
    expect(nextGestureToggleState('unavailable')).toBe('starting');
  });

  it('stops when it is already running', () => {
    expect(nextGestureToggleState('on')).toBe('off');
  });

  it('ignores a click while the camera is starting', () => {
    // Guards the same race the disabled attribute does, for callers that
    // arrive by keyboard shortcut rather than by click.
    expect(nextGestureToggleState('starting')).toBe('starting');
  });
});
