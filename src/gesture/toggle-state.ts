/**
 * The gesture control's four states, and what each one puts on the button.
 *
 * Hand tracking shipped without an affordance: the only way to turn it on was a
 * checkbox on the Settings screen, which meant the app's most distinctive
 * feature was invisible to anyone who did not go looking. This module is the
 * presentation half of the fix — the button beside Focus on the stage — kept
 * pure so the wording, the ARIA state, and the refusal path are all testable
 * without a camera.
 *
 * No gesture logic lives here. The tuned constants in `classifier.ts` and
 * `pipeline.ts` came from a measured spike and are untouched.
 */

export type GestureToggleState = 'off' | 'starting' | 'on' | 'unavailable';

export interface GestureToggleView {
  /** Button text. Short enough to sit beside Properties and Focus. */
  label: string;
  ariaPressed: boolean;
  /** Only ever true while the camera is starting, never as a verdict. */
  disabled: boolean;
  /** Tooltip and accessible description. Carries the refusal when there is one. */
  title: string;
}

const FALLBACK_REASON = 'hand tracking could not start';

export function gestureToggleView(
  state: GestureToggleState,
  reason: string | null = null,
): GestureToggleView {
  switch (state) {
    case 'starting':
      return {
        label: 'Starting…',
        ariaPressed: false,
        // The one legitimate disable: a second click during startup would stop
        // a camera that has not finished starting.
        disabled: true,
        title: 'Waiting for the camera',
      };
    case 'on':
      return {
        label: 'Gestures on',
        ariaPressed: true,
        disabled: false,
        title: 'Stop hand tracking (G)',
      };
    case 'unavailable':
      return {
        label: 'Gestures',
        ariaPressed: false,
        // Deliberately not disabled. A denied camera is a moment, not a
        // verdict: permission can be granted a second later, and a control
        // that greys itself out forever turns that into a dead end.
        disabled: false,
        title: `${reason ?? FALLBACK_REASON} — click to try again`,
      };
    case 'off':
    default:
      return {
        label: 'Gestures',
        ariaPressed: false,
        disabled: false,
        title: 'Control the camera with your hands (G)',
      };
  }
}

/**
 * What a click or the `G` shortcut means in each state.
 *
 * Returned rather than applied, so the keyboard path cannot drift from the
 * click path — the disabled attribute stops the mouse during startup, and this
 * stops everything else.
 */
export function nextGestureToggleState(state: GestureToggleState): GestureToggleState {
  if (state === 'starting') return 'starting';
  return state === 'on' ? 'off' : 'starting';
}
