/**
 * Session instrumentation.
 *
 * This module exists because the PRD's metrics table is a promise, and a promise
 * nobody measures is a wish. Two of its rows are load-bearing:
 *
 * - **Gesture p95 latency** against the 80 ms budget. The rolling window and the
 *   percentile used to live inside the MediaPipe loop, where nothing could test
 *   them. They live here now, pure, so the arithmetic is checkable.
 * - **Conformer solves.** The PRD's hard rule is that nothing expensive is
 *   computed until someone will look at it. `conformerSolves` and
 *   `distinctStructuresViewed` are that rule in numeric form: when solves
 *   outrun views, the app solved geometry nobody asked to see.
 *
 * The clock is injected. Nothing here calls `performance.now()` or `Date.now()`,
 * so tests drive time rather than wait on it.
 */

/** The window of recent gesture frames the percentile is taken over. */
const DEFAULT_WINDOW = 300;

export interface MetricsSnapshot {
  /** p95 of the gesture pipeline's per-frame cost, in milliseconds. */
  readonly gestureP95Ms: number;
  /** Frames per second through the gesture pipeline. */
  readonly gestureFps: number;
  /** Frames per second the 3D viewer is rendering at. */
  readonly renderFps: number;
  /** How many times a 3D conformer was actually solved. */
  readonly conformerSolves: number;
  /** How many distinct structures were put on screen. */
  readonly distinctStructuresViewed: number;
  /**
   * True when no more geometry was solved than was looked at. False means work
   * was done nobody saw — the lazy-generation rule leaking.
   */
  readonly lazyGenerationHeld: boolean;
  /** Milliseconds from app start to the first structure on screen. */
  readonly timeToFirstMoleculeMs: number | null;
  readonly gestureFrames: number;
}

export interface MetricsOptions {
  /** Injected clock, in milliseconds. */
  now: () => number;
  /** How many gesture frames the percentile window holds. */
  window?: number;
}

export class MetricsCollector {
  private readonly now: () => number;
  private readonly window: number;

  private latencies: number[] = [];
  private gestureFrames = 0;
  private gestureWindowStart: number | null = null;
  private gestureFpsValue = 0;
  private renderFpsValue = 0;

  private solves = 0;
  private readonly viewed = new Set<string>();
  /** Structures shown before analysis could name them still count as views. */
  private anonymousViews = 0;

  private startedAt: number | null = null;
  private firstMoleculeMs: number | null = null;

  constructor(options: MetricsOptions) {
    this.now = options.now;
    this.window = options.window ?? DEFAULT_WINDOW;
  }

  /** Call once, as early in boot as possible. Later calls are ignored. */
  markAppStart(): void {
    if (this.startedAt !== null) return;
    this.startedAt = this.now();
  }

  recordGestureFrame(latencyMs: number): void {
    if (!Number.isFinite(latencyMs) || latencyMs < 0) return;
    this.latencies.push(latencyMs);
    if (this.latencies.length > this.window) {
      this.latencies = this.latencies.slice(-this.window);
    }

    const t = this.now();
    this.gestureFrames += 1;
    if (this.gestureWindowStart === null) {
      this.gestureWindowStart = t;
      return;
    }
    const elapsed = t - this.gestureWindowStart;
    if (elapsed >= 500) {
      this.gestureFpsValue = (this.gestureFrames * 1000) / elapsed;
      this.gestureFrames = 0;
      this.gestureWindowStart = t;
    }
  }

  recordRenderFps(fps: number): void {
    if (!Number.isFinite(fps) || fps < 0) return;
    this.renderFpsValue = fps;
  }

  /**
   * Called at the one place geometry is actually solved — never on a cache hit,
   * because a cache hit is precisely the work this metric exists to prove we
   * avoided.
   */
  recordConformerSolve(): void {
    this.solves += 1;
  }

  /**
   * Called when a structure reaches the screen. A null key means the structure
   * could not be canonicalized, which still counts as a view.
   */
  recordStructureViewed(canonicalSmiles: string | null): void {
    if (canonicalSmiles === null) {
      this.anonymousViews += 1;
    } else {
      this.viewed.add(canonicalSmiles);
    }
    if (this.firstMoleculeMs === null && this.startedAt !== null) {
      this.firstMoleculeMs = this.now() - this.startedAt;
    }
  }

  snapshot(): MetricsSnapshot {
    const distinct = this.viewed.size + this.anonymousViews;
    return {
      gestureP95Ms: this.percentile(95),
      gestureFps: round(this.gestureFpsValue),
      renderFps: round(this.renderFpsValue),
      conformerSolves: this.solves,
      distinctStructuresViewed: distinct,
      // One solve per viewed structure is the ceiling. Fewer is better (cache
      // hits); more means geometry was solved that nobody looked at.
      lazyGenerationHeld: this.solves <= distinct,
      timeToFirstMoleculeMs:
        this.firstMoleculeMs === null ? null : round(this.firstMoleculeMs),
      gestureFrames: this.latencies.length,
    };
  }

  reset(): void {
    this.latencies = [];
    this.gestureFrames = 0;
    this.gestureWindowStart = null;
    this.gestureFpsValue = 0;
    this.renderFpsValue = 0;
    this.solves = 0;
    this.viewed.clear();
    this.anonymousViews = 0;
    this.startedAt = null;
    this.firstMoleculeMs = null;
  }

  private percentile(p: number): number {
    if (this.latencies.length === 0) return 0;
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const index = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
    return round(sorted[index] ?? 0);
  }
}

const round = (value: number): number => Math.round(value * 10) / 10;
