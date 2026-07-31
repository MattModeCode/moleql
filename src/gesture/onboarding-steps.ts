/**
 * The gesture tutorial, as data: one step per gesture, privacy first.
 *
 * Two borrowed conventions. From MediaPipe demos: the user should see the
 * live camera preview with the hand skeleton while learning, as proof the
 * tracker sees them. From Quest hand-tracking guidance: teach one gesture at
 * a time. The privacy statement leads because the PRD requires it shown in
 * the UI, at the moment the camera becomes relevant.
 *
 * The view marks a step done when the classifier reports its pose — real
 * detection, not a timer.
 */

import type { Pose } from './classifier';

export interface OnboardingStep {
  readonly pose: Pose | null;
  readonly title: string;
  readonly body: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    pose: null,
    title: 'Your camera, your machine',
    body:
      'Hand tracking runs entirely on this computer. Camera frames never leave ' +
      'your machine, nothing is uploaded, and the camera stops the moment you ' +
      'turn gestures off. The preview in the corner shows exactly what the ' +
      'tracker sees.',
  },
  {
    pose: 'fist',
    title: 'Fist — rotate',
    body:
      'Make a fist and move it. The molecule rotates the way your fist moves, ' +
      'like gripping and turning it. Watch the badge: it reads "Fist — ' +
      'rotating" when the tracker has you.',
  },
  {
    pose: 'pinch',
    title: 'Pinch — pan',
    body:
      'Touch your thumb and index finger together, then move your hand. The ' +
      'molecule slides with it. Open your fingers to let go.',
  },
  {
    pose: 'zoom',
    title: 'Two fists — zoom',
    body:
      'Make a fist with each hand. Pull them apart to zoom in, bring them ' +
      'together to zoom out.',
  },
];
