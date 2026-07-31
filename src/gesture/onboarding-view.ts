/**
 * Gesture onboarding: a card the user steps through while the camera runs.
 *
 * Deliberately not a full-screen blockout — the live camera preview and the
 * status badge must stay visible (they are the teaching aids), so this is a
 * card beside the stage. Steps advance manually and are always skippable;
 * a locked tour is the anti-pattern every onboarding guideline warns about.
 *
 * Detection feedback is real: main.ts feeds `notePose`, and a step shows its
 * checkmark only when the classifier reports that step's own pose while that
 * step is the one on screen.
 */

import type { Pose } from './classifier';
import { ONBOARDING_STEPS } from './onboarding-steps';

export interface OnboardingHandlers {
  /** Done or skipped — either way the tutorial is over and recorded as seen. */
  onFinish(): void;
}

export class GestureOnboarding {
  private step = 0;
  private detected = new Set<Pose>();

  constructor(
    private readonly container: HTMLElement,
    private readonly handlers: OnboardingHandlers,
  ) {}

  start(): void {
    this.step = 0;
    this.detected = new Set();
    this.container.hidden = false;
    this.render();
  }

  hide(): void {
    this.container.hidden = true;
  }

  get visible(): boolean {
    return !this.container.hidden;
  }

  /**
   * Live detection feed. Only the pose the current step is asking for counts,
   * and only while it is asking.
   *
   * Crediting any pose the classifier happened to see made the tutorial lie.
   * The camera is already live behind the privacy notice, so a hand in frame
   * pre-ticked the fist step before the user reached it — and opening a fist
   * passes through a shape the classifier reads as a pinch, which pre-ticked
   * the pinch step on the way out of the one before it. Either way the user
   * arrived at "Try it now" already congratulated for something they had not
   * done.
   */
  notePose(pose: Pose | null): void {
    if (!pose || this.container.hidden) return;
    const asked = ONBOARDING_STEPS[this.step]?.pose;
    if (!asked || asked !== pose) return;
    if (this.detected.has(pose)) return;
    this.detected.add(pose);
    this.render({ focus: false });
  }

  private finish(): void {
    this.hide();
    this.handlers.onFinish();
  }

  /**
   * `focus` is false when a detection triggered the redraw: the user is
   * holding a gesture in mid-air, and yanking focus to a button under their
   * hand is not what "nicely done" should do.
   */
  private render({ focus = true }: { focus?: boolean } = {}): void {
    const current = ONBOARDING_STEPS[this.step];
    if (!current) {
      this.finish();
      return;
    }

    this.container.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'onboarding-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Gesture tutorial');

    const progress = document.createElement('div');
    progress.className = 'onboarding-progress';
    progress.textContent = `Step ${this.step + 1} of ${ONBOARDING_STEPS.length}`;

    const title = document.createElement('h2');
    title.className = 'onboarding-title';
    title.textContent = current.title;

    const body = document.createElement('p');
    body.className = 'onboarding-body';
    body.textContent = current.body;

    card.append(progress, title, body);

    if (current.pose) {
      const status = document.createElement('div');
      status.className = 'onboarding-detected';
      const got = this.detected.has(current.pose);
      status.dataset.detected = String(got);
      status.textContent = got ? 'Detected — nicely done' : 'Try it now…';
      card.append(status);
    }

    const actions = document.createElement('div');
    actions.className = 'onboarding-actions';

    if (this.step > 0) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'onboarding-button';
      back.textContent = 'Back';
      back.addEventListener('click', () => {
        this.step -= 1;
        this.render();
      });
      actions.append(back);
    }

    const next = document.createElement('button');
    next.type = 'button';
    next.className = 'onboarding-button onboarding-next';
    next.textContent =
      this.step === ONBOARDING_STEPS.length - 1 ? 'Done' : this.step === 0 ? 'Start' : 'Next';
    next.addEventListener('click', () => {
      if (this.step === ONBOARDING_STEPS.length - 1) {
        this.finish();
        return;
      }
      this.step += 1;
      this.render();
    });
    actions.append(next);

    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'onboarding-skip';
    skip.textContent = 'Skip tutorial';
    skip.addEventListener('click', () => this.finish());
    actions.append(skip);

    card.append(actions);
    this.container.append(card);
    if (focus) next.focus();
  }
}
