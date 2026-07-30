/**
 * Idle auto-rotate: after a fixed 5s with no input, spin yaw at a configurable speed.
 *
 * Under prefers-reduced-motion, canEnable is false and tick never spins, so the UI
 * disables the toggle rather than just unchecking it.
 *
 * Rotation is framerate-independent (degrees per second, scaled by elapsed time).
 */
export class AutoRotate {
  private enabled = false;
  private degPerSec = 12;
  private idleDelayMs = 5000;
  private lastActivityMs: number | null = null;
  private spinCallable: (radians: number) => void;
  private reducedMotionCheck: () => boolean;

  constructor(opts: { spin: (radians: number) => void; reducedMotion: () => boolean }) {
    this.spinCallable = opts.spin;
    this.reducedMotionCheck = opts.reducedMotion;
  }

  /**
   * Configure enabled state and rotation speed.
   * Under reduced motion, enabled is forced to false, regardless of the setting.
   */
  configure(settings: { enabled: boolean; degPerSec: number }): void {
    this.degPerSec = Math.max(1, Math.min(60, settings.degPerSec));

    if (this.reducedMotionCheck()) {
      this.enabled = false;
    } else {
      this.enabled = settings.enabled;
    }
  }

  /**
   * Detect user activity: cancel rotation and restart the idle timer.
   */
  noteActivity(): void {
    this.lastActivityMs = performance.now();
  }

  /**
   * Advance the rotation clock. Call on every animation frame.
   * Takes the current time as an argument so testing is deterministic with no timers.
   */
  tick(nowMs: number): void {
    // Lazy initialization: use the first call's clock as the baseline
    if (this.lastActivityMs === null) {
      this.lastActivityMs = nowMs;
    }

    if (!this.enabled || this.reducedMotionCheck()) {
      return;
    }

    const elapsedSinceActivity = nowMs - this.lastActivityMs;
    if (elapsedSinceActivity <= this.idleDelayMs) {
      return; // Still in active period (or exactly at boundary)
    }

    // Framerate-independent rotation
    // Assume steady 16.67ms per frame (60 fps nominal)
    // But clamp very long frames (>100ms) to avoid huge jumps on stall
    const deltaFrameMs = Math.min(nowMs - (this.lastActivityMs + this.idleDelayMs), 100);
    const deltaSeconds = deltaFrameMs / 1000;

    const deltaRadians = (this.degPerSec * deltaSeconds * Math.PI) / 180;
    this.spinCallable(deltaRadians);
  }

  /**
   * False under prefers-reduced-motion; disables the control in the UI.
   */
  get canEnable(): boolean {
    return !this.reducedMotionCheck();
  }
}
