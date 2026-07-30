/**
 * MediaPipe hand landmarker pipeline and instrumentation.
 * This is the impure edge where camera frames enter the gesture system.
 * No frames leave this machine; all processing is local.
 */

import { HandLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { GestureClassifier, type Pose, type GestureCommand } from './classifier';
import { ok, err, type Result } from '../shared/protocol';

export type { Pose, GestureCommand };

/** `HTMLMediaElement.HAVE_METADATA` — dimensions known, frames may not be. */
const HAVE_METADATA = 1;
/** `HTMLMediaElement.HAVE_CURRENT_DATA` — there is a frame to detect on. */
const HAVE_CURRENT_DATA = 2;
/**
 * How long to wait for a camera to produce its first frame. Generous: some
 * webcams take a second or two to wake. Finite: a device that never delivers
 * must leave the checkbox usable rather than hanging on a promise forever.
 */
const CAMERA_TIMEOUT_MS = 10_000;

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * Turns a getUserMedia rejection into something a person can act on. The
 * DOMException names are precise and useless: "NotAllowedError" does not tell
 * anyone that they need to let the app see the camera.
 */
function cameraFailure(cause: unknown): string {
  const name = cause instanceof Error ? cause.name : '';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'camera access was denied — hand gestures need it, but everything else works without';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'no camera was found, so hand gestures are unavailable';
    case 'NotReadableError':
      return 'the camera is already in use by another application';
    default:
      return `could not open the camera: ${describe(cause)}`;
  }
}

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
    // The camera comes first. Without it the video element has no dimensions,
    // and MediaPipe throws on the very first detect call — inside the animation
    // loop, where the throw simply ends the loop and reports nothing.
    const camera = await this.openCamera();
    if (!camera.ok) return camera;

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
          this.releaseCamera();
          return err(`MediaPipe initialization failed: ${String(cpuErr)}`);
        }
      }

      this.running = true;
      this.fpsCheckTime = performance.now();
      this.loop();

      return ok(void 0);
    } catch (e) {
      this.releaseCamera();
      return err(`Failed to start gesture pipeline: ${describe(e)}`);
    }
  }

  /**
   * Opens the webcam and waits until it is actually producing frames.
   *
   * `getUserMedia` resolving is not enough: a video element reports 0×0 until
   * its metadata arrives, and MediaPipe rejects a zero-sized frame. Every
   * failure here is expected and survivable — the app is fully usable with the
   * camera denied, absent, or busy — so each returns a reason a person can act
   * on rather than a DOMException name.
   */
  private async openCamera(): Promise<Result<void>> {
    if (!navigator.mediaDevices?.getUserMedia) {
      return err('this build has no camera support, so hand gestures are unavailable');
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false,
      });
    } catch (cause) {
      return err(cameraFailure(cause));
    }

    const video = this.options.video;
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;

    try {
      await this.awaitFirstFrame(video);
      await video.play();
    } catch (cause) {
      this.releaseCamera();
      return err(`the camera opened but produced no video: ${describe(cause)}`);
    }

    this.sizeOverlay();
    return ok(void 0);
  }

  /** Resolves once the element knows its own dimensions, or gives up saying so. */
  private awaitFirstFrame(video: HTMLVideoElement): Promise<void> {
    if (video.readyState >= HAVE_METADATA && video.videoWidth > 0) return Promise.resolve();

    return new Promise((resolve, reject) => {
      const done = (settle: () => void) => {
        window.clearTimeout(timeout);
        video.removeEventListener('loadedmetadata', onLoaded);
        video.removeEventListener('error', onError);
        settle();
      };
      const onLoaded = () => done(resolve);
      const onError = () => done(() => reject(new Error('the video stream failed to load')));
      const timeout = window.setTimeout(
        () => done(() => reject(new Error(`no frames after ${CAMERA_TIMEOUT_MS} ms`))),
        CAMERA_TIMEOUT_MS,
      );

      video.addEventListener('loadedmetadata', onLoaded);
      video.addEventListener('error', onError);
    });
  }

  /**
   * The landmark overlay draws in normalized coordinates scaled by the canvas's
   * backing-store size, which defaults to 300×150 and has nothing to do with
   * the camera. Matching it to the frame is what keeps the dots on the hand.
   */
  private sizeOverlay(): void {
    const overlay = this.options.overlay;
    const video = this.options.video;
    if (!overlay || video.videoWidth === 0) return;
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
  }

  /** Stops every track so the camera light goes out, and detaches the element. */
  private releaseCamera(): void {
    const video = this.options.video;
    const stream = video.srcObject;
    if (stream instanceof MediaStream) {
      stream.getTracks().forEach((track) => track.stop());
    }
    video.srcObject = null;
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
    this.releaseCamera();
  }

  get running_p(): boolean {
    return this.running;
  }

  private loop = (): void => {
    if (!this.running || !this.landmarker) return;

    const video = this.options.video;
    // Between frames — or while the camera recovers from a sleep — there is
    // nothing to detect on, and handing MediaPipe an empty frame throws.
    if (video.readyState < HAVE_CURRENT_DATA || video.videoWidth === 0) {
      this.frameId = requestAnimationFrame(this.loop);
      return;
    }

    const t0 = performance.now();
    let res: ReturnType<HandLandmarker['detectForVideo']>;
    try {
      res = this.landmarker.detectForVideo(video, t0);
    } catch (cause) {
      // Nothing above this frame can catch a throw: it happens inside an
      // animation-frame callback, where an uncaught error silently ends the
      // loop and leaves the toggle claiming gestures are on.
      this.options.onError(`hand tracking stopped: ${describe(cause)}`);
      this.stop();
      return;
    }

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
