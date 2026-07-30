/**
 * MediaPipe hand landmarker pipeline and instrumentation.
 * This is the impure edge where camera frames enter the gesture system.
 * No frames leave this machine; all processing is local.
 */

import { HandLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { GestureClassifier, type Pose, type GestureCommand } from './classifier';
import { ok, err, type Result } from '../shared/protocol';

export type { Pose, GestureCommand };

export interface GesturePipelineOptions {
  video: HTMLVideoElement;
  overlay?: HTMLCanvasElement;
  modelPath?: string;
  wasmPath?: string;
  onCommand(command: GestureCommand): void;
  onState(state: {
    pose: Pose | null;
    hands: number;
    fps: number;
    p95Ms: number;
    delegate: string;
  }): void;
  onError(message: string): void;
}

/**
 * Gesture pipeline: wires MediaPipe hand landmarks into the gesture classifier,
 * instruments latency, and emits commands to the viewer.
 */
export class GesturePipeline {
  private options: GesturePipelineOptions;
  private landmarker: HandLandmarker | null = null;
  private classifier: GestureClassifier;
  private running = false;
  private frameId: number | null = null;
  private lastFrameTimeMs = 0;
  private latencies: number[] = [];
  private fps = 0;
  private frameCount = 0;
  private fpsCheckTime = 0;
  private delegate: string = '';
  private overlayCtx: CanvasRenderingContext2D | null = null;

  constructor(opts: GesturePipelineOptions) {
    this.options = opts;
    this.classifier = new GestureClassifier();
    if (opts.overlay) {
      this.overlayCtx = opts.overlay.getContext('2d');
    }
  }

  async start(): Promise<Result<void>> {
    try {
      // The WASM runtime and the model are served from the app itself, never a
      // CDN: the CSP blocks external hosts, the spike found CDN-rewritten builds
      // detach the loader from its own directory ("ModuleFactory not set"), and a
      // path into node_modules resolves in dev then breaks in a packaged build.
      // `npm run copy:wasm` populates assets/mediapipe, which Vite serves in dev
      // and copies into the bundle, at ./mediapipe.
      const wasmPath = this.options.wasmPath ?? './mediapipe';

      const fileset = await FilesetResolver.forVisionTasks(wasmPath);

      const opts = (delegate: 'GPU' | 'CPU') => ({
        baseOptions: {
          modelAssetPath: this.options.modelPath || './models/hand_landmarker.task',
          delegate,
        },
        runningMode: 'VIDEO' as const,
        numHands: 2,
      });

      // Try GPU first; fall back to CPU on failure.
      // Which delegate loads is itself a spike finding — GPU can fail on some drivers.
      try {
        this.landmarker = await HandLandmarker.createFromOptions(fileset, opts('GPU'));
        this.delegate = 'GPU';
      } catch (gpuErr) {
        try {
          this.landmarker = await HandLandmarker.createFromOptions(fileset, opts('CPU'));
          this.delegate = 'CPU (GPU failed)';
        } catch (cpuErr) {
          return err(`MediaPipe initialization failed: ${String(cpuErr)}`);
        }
      }

      this.running = true;
      this.fpsCheckTime = performance.now();
      this.loop();

      return ok(void 0);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return err(`Failed to start gesture pipeline: ${message}`);
    }
  }

  stop(): void {
    this.running = false;
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    // Stop every MediaStream track so the camera light goes out.
    const stream = this.options.video.srcObject;
    if (stream instanceof MediaStream) {
      stream.getTracks().forEach((track) => track.stop());
    }
  }

  get running_p(): boolean {
    return this.running;
  }

  private loop = (): void => {
    if (!this.running || !this.landmarker) return;

    const t0 = performance.now();
    const res = this.landmarker.detectForVideo(this.options.video, t0);

    const dt = this.lastFrameTimeMs ? (t0 - this.lastFrameTimeMs) / 1000 : 0.033;
    this.lastFrameTimeMs = t0;

    // Convert MediaPipe landmarks to our simple format.
    const hands = (res.landmarks ?? []).map((hand) =>
      hand.map((lm) => ({ x: lm.x, y: lm.y, z: lm.z }))
    );

    const result = this.classifier.update(hands, dt);

    // Emit the command if any.
    if (result.command) {
      this.options.onCommand(result.command);
    }

    // Render landmarks on the overlay if provided.
    if (this.overlayCtx && this.options.overlay) {
      this.overlayCtx.clearRect(0, 0, this.options.overlay.width, this.options.overlay.height);
      this.overlayCtx.fillStyle = result.pose ? '#4ade80' : '#7dd3fc';
      for (const hand of hands) {
        for (const point of hand) {
          this.overlayCtx.beginPath();
          this.overlayCtx.arc(
            point.x * this.options.overlay.width,
            point.y * this.options.overlay.height,
            2.5,
            0,
            2 * Math.PI
          );
          this.overlayCtx.fill();
        }
      }
    }

    // Instrument latency and FPS.
    const t1 = performance.now();
    const latency = t1 - t0;
    this.latencies.push(latency);
    if (this.latencies.length > 300) {
      this.latencies.shift();
    }

    this.frameCount++;
    if (t1 - this.fpsCheckTime > 500) {
      this.fps = (this.frameCount * 1000) / (t1 - this.fpsCheckTime);
      this.frameCount = 0;
      this.fpsCheckTime = t1;
    }

    const p95 = this.percentile(95);
    this.options.onState({
      pose: result.pose,
      hands: hands.length,
      fps: this.fps,
      p95Ms: p95,
      delegate: this.delegate,
    });

    this.frameId = requestAnimationFrame(this.loop);
  };

  private percentile(p: number): number {
    if (!this.latencies.length) return 0;
    const sorted = [...this.latencies].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
    return sorted[idx] ?? 0;
  }
}
