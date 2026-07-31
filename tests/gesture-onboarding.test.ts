// @vitest-environment jsdom

/**
 * The gesture tutorial's detection feedback.
 *
 * The bug these pin down: detections were recorded into one set the moment the
 * classifier saw them, whatever step was on screen. So a fist made while
 * reading the privacy notice pre-ticked the fist step, and — worse — releasing
 * a fist passes through a hand shape the classifier reads as a pinch, which
 * pre-ticked the pinch step. The user arrived at "Try it now" already told
 * they had done it.
 *
 * A step may only be satisfied by the pose it asks for, while it is asking.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { GestureOnboarding } from '../src/gesture/onboarding-view';
import { ONBOARDING_STEPS } from '../src/gesture/onboarding-steps';

const DETECTED = 'Detected';
const WAITING = 'Try it now';

describe('GestureOnboarding', () => {
  let container: HTMLElement;
  let onboarding: GestureOnboarding;
  let finished: number;

  /** Click the Start/Next button. */
  const next = (): void => {
    const button = container.querySelector<HTMLButtonElement>('.onboarding-next');
    if (!button) throw new Error('no next button on screen');
    button.click();
  };

  const status = (): string => container.querySelector('.onboarding-detected')?.textContent ?? '';

  const title = (): string => container.querySelector('.onboarding-title')?.textContent ?? '';

  beforeEach(() => {
    container = document.createElement('div');
    container.hidden = true;
    document.body.append(container);
    finished = 0;
    onboarding = new GestureOnboarding(container, { onFinish: () => (finished += 1) });
  });

  it('waits for the pose the step is asking for', () => {
    onboarding.start();
    next(); // privacy -> fist

    expect(status()).toContain(WAITING);

    onboarding.notePose('fist');

    expect(status()).toContain(DETECTED);
  });

  it('does not count a pose made before its step was reached', () => {
    // The camera is already live behind the privacy notice, so a hand in
    // frame gets classified while the user is still reading.
    onboarding.start();

    onboarding.notePose('fist');
    next(); // privacy -> fist

    expect(title()).toContain('Fist');
    expect(status()).toContain(WAITING);
  });

  it('does not let releasing one gesture satisfy the next step', () => {
    // Opening a fist passes through a shape the classifier reads as a pinch.
    // That is a real detection, but it is not the user pinching on the step
    // that asks them to.
    onboarding.start();
    next(); // -> fist
    onboarding.notePose('fist');
    onboarding.notePose('pinch');

    next(); // -> pinch

    expect(title()).toContain('Pinch');
    expect(status()).toContain(WAITING);
  });

  it('keeps a step ticked when the user steps back to it', () => {
    onboarding.start();
    next(); // -> fist
    onboarding.notePose('fist');
    next(); // -> pinch

    const back = container.querySelector<HTMLButtonElement>('.onboarding-button');
    back?.click();

    expect(title()).toContain('Fist');
    expect(status()).toContain(DETECTED);
  });

  it('ignores detections while the tutorial is hidden', () => {
    onboarding.start();
    next(); // -> fist
    onboarding.hide();

    onboarding.notePose('fist');
    // Re-showing must not reveal a tick earned while nobody was looking.
    onboarding.start();
    next();

    expect(status()).toContain(WAITING);
  });

  it('starts each run with nothing detected', () => {
    onboarding.start();
    next();
    onboarding.notePose('fist');

    onboarding.start();
    next();

    expect(status()).toContain(WAITING);
  });

  it('never claims detection on the privacy step, which asks for nothing', () => {
    onboarding.start();

    expect(container.querySelector('.onboarding-detected')).toBeNull();
  });

  it('finishes on the last step and reports it once', () => {
    onboarding.start();
    for (let index = 0; index < ONBOARDING_STEPS.length; index += 1) next();

    expect(finished).toBe(1);
    expect(container.hidden).toBe(true);
  });

  it('is skippable from any step', () => {
    onboarding.start();
    next();

    container.querySelector<HTMLButtonElement>('.onboarding-skip')?.click();

    expect(finished).toBe(1);
    expect(container.hidden).toBe(true);
  });
});
