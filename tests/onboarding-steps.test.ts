import { describe, expect, it } from 'vitest';
import { ONBOARDING_STEPS } from '../src/gesture/onboarding-steps';
import type { Pose } from '../src/gesture/classifier';

describe('ONBOARDING_STEPS', () => {
  it('teaches every gesture the classifier can recognise, one at a time', () => {
    // One step per pose (Quest guidance: teach one gesture at a time), and no
    // step for a pose that does not exist.
    const poses: Pose[] = ['fist', 'pinch', 'zoom'];
    const taught = ONBOARDING_STEPS.filter((step) => step.pose !== null).map(
      (step) => step.pose,
    );

    expect([...taught].sort()).toEqual([...poses].sort());
    expect(new Set(taught).size).toBe(taught.length);
  });

  it('opens with the privacy statement before any camera work', () => {
    const first = ONBOARDING_STEPS[0];

    expect(first?.pose).toBeNull();
    expect(first?.body.toLowerCase()).toContain('never leave');
  });

  it('every step has a title and instructions', () => {
    for (const step of ONBOARDING_STEPS) {
      expect(step.title.length).toBeGreaterThan(0);
      expect(step.body.length).toBeGreaterThan(0);
    }
  });
});
