import * as NGL from 'ngl';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';

/**
 * The sole module allowed to manipulate the camera.
 *
 * Wraps NGL's stage and viewer controls, exposing a camera API that the gesture
 * layer and auto-rotate can drive without knowing about NGL. Atom picking maps
 * NGL's pickingProxy.atom.index to a 0-based atom index for the builder.
 */
export class MoleculeViewer {
  private stage: NGL.Stage;
  private component: NGL.Component | null = null;
  private frameCount = 0;
  private lastFrameTime = performance.now();
  private fpsValue = 0;
  private userInputListeners: Array<() => void> = [];
  private atomClickListeners: Array<(index: number | null) => void> = [];
  private firstLoad = true;
  /** Kept so `dispose()` can detach them; an inline handler cannot be removed. */
  private readonly boundListeners: Array<{
    target: EventTarget;
    type: string;
    handler: EventListener;
  }> = [];
  private fpsFrame: number | null = null;

  /**
   * Initializes the NGL stage in the given container.
   */
  constructor(container: HTMLElement) {
    this.stage = new NGL.Stage(container, {
      backgroundColor: '#111827',
      quality: 'auto',
      sampleLevel: 0,
      rotateSpeed: 2.0,
      zoomSpeed: 1.2,
      panSpeed: 1.0,
    });

    this.setupControls();
    this.setupPicking();
    this.startFpsMonitoring();
  }

  /**
   * Loads a MOL block and replaces the displayed structure.
   * Disposes the previous component to avoid leaks.
   * Calls autoView only on first load so a rebuild doesn't yank the camera.
   */
  async loadMolBlock(molblock: string): Promise<void> {
    if (this.component) {
      this.stage.removeComponent(this.component);
      this.component = null;
    }

    try {
      const blob = new Blob([molblock], { type: 'text/plain' });
      const loaded = await this.stage.loadFile(blob, { ext: 'sdf' });

      // loadFile can return void or a Component
      if (!loaded) {
        throw new Error('Failed to load structure');
      }

      this.component = loaded;

      // Apply ball-and-stick representation
      this.component.addRepresentation('ball+stick', {
        quality: 'high',
      });

      // Only auto-view on the first load
      if (this.firstLoad) {
        this.stage.autoView();
        this.firstLoad = false;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Failed to load structure: ${message}`);
    }
  }

  /**
   * Clears the scene, removing all components.
   */
  clear(): void {
    if (this.component) {
      this.stage.removeComponent(this.component);
      this.component = null;
    }
    this.firstLoad = true;
  }

  /**
   * Auto-zooms and centers to fit all visible components.
   */
  autoView(): void {
    this.stage.autoView();
  }

  /**
   * Orbits the camera as if the user dragged the mouse.
   * dx/dy are fractions of the viewport (0 to 1 is a full drag across).
   */
  orbit(dxFraction: number, dyFraction: number): void {
    const { width, height } = this.stage.viewer;
    this.stage.viewerControls.rotate(
      this.dragToQuaternion(dxFraction * width, dyFraction * height),
    );
  }

  /**
   * Pans the camera in the viewport plane.
   * dx/dy are fractions of the viewport.
   */
  pan(dxFraction: number, dyFraction: number): void {
    const viewer = this.stage.viewer;
    const distX = dxFraction * viewer.width;
    const distY = dyFraction * viewer.height;

    // Screen fractions have to become world units, and how many world units a
    // pixel covers depends on the projection: a perspective camera's view grows
    // with distance, an orthographic one's does not.
    const distance = Math.abs(this.stage.viewerControls.getCameraDistance());
    const camera = viewer.camera;
    const scale =
      camera instanceof PerspectiveCamera
        ? (2 * Math.tan((camera.fov * Math.PI) / 180 / 2) * distance) / viewer.height
        : (camera.top - camera.bottom) / camera.zoom / viewer.height;

    this.stage.viewerControls.translate(new Vector3(-distX * scale, distY * scale, 0));
  }

  /**
   * Dolly (zoom) the camera.
   * Positive delta zooms in, negative zooms out.
   */
  dolly(delta: number): void {
    this.stage.viewerControls.zoom(delta);
  }

  /**
   * Rotates the molecule around the vertical (yaw) axis.
   *
   * Deliberately does NOT report user input. Auto-rotate calls this every frame,
   * and treating its own spin as activity would reset the idle timer and reduce
   * the turntable to a single frame of motion every five seconds. Genuine input
   * is detected from DOM events on the canvas instead.
   */
  spinYaw(radians: number): void {
    this.stage.viewerControls.spin(new Vector3(0, 1, 0), radians);
  }

  /**
   * Registers a callback for when the user clicks on an atom.
   * The callback receives the 0-based atom index, or null if the click hit empty space.
   */
  onAtomClick(cb: (atomIndex: number | null) => void): void {
    this.atomClickListeners.push(cb);
  }

  /**
   * Registers a callback for any user input (mouse, keyboard, wheel).
   * Used by auto-rotate to detect activity.
   */
  onUserInput(cb: () => void): void {
    this.userInputListeners.push(cb);
  }

  /**
   * Returns a rolling frame-rate average.
   */
  get fps(): number {
    return this.fpsValue;
  }

  /**
   * Disposes of the stage, unregisters every listener, and stops the fps loop.
   *
   * All three matter: a listener left on `document` outlives this instance and
   * fires into a dead viewer, and an uncancelled animation frame keeps a closure
   * over `this` alive, so the whole stage stays reachable and un-collectable.
   */
  dispose(): void {
    if (this.fpsFrame !== null) {
      cancelAnimationFrame(this.fpsFrame);
      this.fpsFrame = null;
    }
    for (const { target, type, handler } of this.boundListeners) {
      target.removeEventListener(type, handler);
    }
    this.boundListeners.length = 0;
    this.userInputListeners.length = 0;
    this.atomClickListeners.length = 0;
    this.stage.dispose();
  }

  private listen(target: EventTarget, type: string, handler: EventListener): void {
    target.addEventListener(type, handler);
    this.boundListeners.push({ target, type, handler });
  }

  private setupControls(): void {
    // NGL's trackball is enabled by default. These listeners only report that the
    // user did something, which is what cancels idle auto-rotate.
    const canvas = this.stage.viewer.renderer.domElement;
    const notifyInput = () => this.notifyUserInput();

    this.listen(canvas, 'mousedown', notifyInput);
    this.listen(canvas, 'wheel', notifyInput);
    this.listen(canvas, 'touchstart', notifyInput);
    this.listen(document, 'keydown', (event) => {
      // Camera-control keys only: typing in a field is not camera activity.
      const key = (event as KeyboardEvent).key;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(key)) {
        notifyInput();
      }
    });
  }

  private setupPicking(): void {
    this.stage.signals.clicked.add((pickingProxy: any) => {
      let atomIndex: number | null = null;

      if (pickingProxy?.atom) {
        // pickingProxy.atom is an AtomProxy whose index is 0-based within the structure
        atomIndex = pickingProxy.atom.index;
      }

      this.atomClickListeners.forEach((cb) => cb(atomIndex));
    });
  }

  private notifyUserInput(): void {
    this.userInputListeners.forEach((cb) => cb());
  }

  private startFpsMonitoring(): void {
    const updateFps = () => {
      const now = performance.now();
      const deltaMs = now - this.lastFrameTime;

      this.frameCount++;
      if (deltaMs >= 1000) {
        this.fpsValue = Math.round((this.frameCount * 1000) / deltaMs);
        this.frameCount = 0;
        this.lastFrameTime = now;
      }

      this.fpsFrame = requestAnimationFrame(updateFps);
    };

    this.fpsFrame = requestAnimationFrame(updateFps);
  }

  /**
   * Converts a screen-space mouse drag (in pixels) to a quaternion rotation.
   * Approximates NGL's trackball behaviour.
   */
  private dragToQuaternion(distX: number, distY: number): Quaternion {
    const rotateSpeed = this.stage.parameters.rotateSpeed;
    const viewer = this.stage.viewer;

    // Normalize to [-1, 1] range
    const normalizedX = (distX / viewer.width) * rotateSpeed;
    const normalizedY = (distY / viewer.height) * rotateSpeed;

    // Create quaternions for each axis
    const qx = new Quaternion();
    qx.setFromAxisAngle(new Vector3(0, 1, 0), normalizedX);

    const qy = new Quaternion();
    qy.setFromAxisAngle(new Vector3(1, 0, 0), normalizedY);

    // Combine: rotate around Y first, then X
    return qx.multiplyQuaternions(qx, qy);
  }
}
