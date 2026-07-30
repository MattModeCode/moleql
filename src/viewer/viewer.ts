import * as NGL from 'ngl';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { ClickArbiter } from './click-arbiter';
import { needsRefit } from './framing';
import {
  DEFAULT_REPRESENTATION,
  nglRepresentationName,
  type Representation,
} from './representation';

/**
 * Overlay glyph height, in Ångström — the same units the molecule is drawn in.
 * A C–C bond is about 1.5 Å, so anything near that buries the structure the
 * label is meant to annotate.
 */
const LABEL_SIZE = 0.9;

/**
 * How far the pointer must travel between press and release before it counts as
 * a drag rather than a click. Below this, NGL will report a click and the
 * builder should treat it as one.
 */
const DRAG_THRESHOLD_PX = 5;

/**
 * Slack added to the structure's bounding box before framing it, in Ångström.
 *
 * NGL measures a structure by its atom *centres*, so the box stops at the
 * middle of the outermost atom and the representation then draws a sphere
 * beyond it. On a protein that error is a rounding difference; on a three-atom
 * molecule it is most of the picture, which is why water filled the viewport
 * and spilled off all four edges.
 *
 * How far past the centre the drawing actually reaches depends on the
 * representation, so the padding does too — a single value either crops
 * space-filling or leaves ball-and-stick marooned in the middle of an empty
 * viewport. These are the largest radius each mode draws for the elements in
 * the palette, rounded up.
 */
/**
 * Radians of orbit per unit of `orbit()`'s input.
 *
 * The gesture layer's input is already scaled to something drag-like by the
 * classifier, and the spike this was ported from applied its rotation directly
 * in radians. One keeps the two in step.
 */
const ORBIT_RADIANS_PER_UNIT = 1;

const FRAME_PADDING_ANGSTROM: Record<Representation, number> = {
  'ball-and-stick': 0.8,
  'space-filling': 2,
  wireframe: 0.3,
};

/**
 * One overlay label: a piece of text placed at the centroid of the atoms it
 * describes. VSEPR passes a single atom, a bond angle passes its three, and the
 * centroid lands inside the angle where the reader is already looking.
 */
export interface ViewerLabel {
  readonly atoms: readonly number[];
  readonly text: string;
}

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
  private atomDoubleClickListeners: Array<(index: number) => void> = [];
  private atomDragListeners: Array<(from: number, to: number) => void> = [];
  /**
   * Bounding radius the camera was last zoomed to fit, so a load can tell a
   * structure that outgrew its framing from one that merely changed.
   */
  private framedRadius: number | null = null;
  private representation: Representation = DEFAULT_REPRESENTATION;
  /** Holds single atom clicks long enough to tell them from double clicks. */
  private readonly clicks: ClickArbiter;
  /** Atom the pointer went down on, if it went down on one. */
  private dragFromIndex: number | null = null;
  private dragOrigin: { x: number; y: number } | null = null;
  /**
   * A drag short enough that NGL still calls it a click would otherwise bond
   * two atoms *and* run the place tool. The bond wins; the click is dropped.
   */
  private suppressNextClick = false;
  /** The overlay text layer, kept separate so it can be cleared independently. */
  private labelComponent: NGL.Component | null = null;
  private labels: readonly ViewerLabel[] = [];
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
      // NGL's depth defaults are tuned for proteins, where culling the far half
      // of a 60 Å assembly is the only way to see into it. On a ten-atom
      // molecule the same defaults are pure damage: `clipDist: 10` puts the
      // near plane 10 Å in front of a camera that may be sitting 15 Å out, and
      // `fogNear: 50` fades the back of the molecule into the background as it
      // turns. Both read as the structure being sliced open mid-rotation.
      clipNear: 0,
      clipFar: 100,
      clipDist: 0,
      fogNear: 100,
      fogFar: 100,
    });

    this.clicks = new ClickArbiter({
      onSingle: (index) => this.atomClickListeners.forEach((cb) => cb(index)),
      onDouble: (index) => this.atomDoubleClickListeners.forEach((cb) => cb(index)),
    });

    this.setupControls();
    this.setupPicking();
    this.setupAtomDrag();
    this.startFpsMonitoring();
  }

  /**
   * Loads a MOL block and replaces the displayed structure.
   * Disposes the previous component to avoid leaks.
   * Re-centres the camera on the new structure; see `frame`.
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

      this.component.addRepresentation(nglRepresentationName(this.representation), {
        quality: 'high',
      });

      this.frame();

      // A new structure invalidates the old labels: their atom indices refer to
      // a molecule that is no longer on screen.
      this.redrawLabels();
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
    this.clearLabels();
    this.framedRadius = null;
  }

  /**
   * Switches how the structure is drawn. Cheap: it re-skins the component that
   * is already loaded rather than re-solving or re-parsing anything.
   */
  setRepresentation(mode: Representation): void {
    if (mode === this.representation) return;
    this.representation = mode;
    if (!this.component) return;
    this.component.removeAllRepresentations();
    this.component.addRepresentation(nglRepresentationName(mode), { quality: 'high' });
    // Space-filling draws atoms several times larger than ball-and-stick, so
    // the framing that fitted one crops the other.
    this.autoView();
  }

  get currentRepresentation(): Representation {
    return this.representation;
  }

  /**
   * Replaces the overlay text layer. Passing an empty list is how an overlay
   * turns itself off — the caller never has to reach into the stage.
   */
  showLabels(labels: readonly ViewerLabel[]): void {
    this.labels = labels;
    this.redrawLabels();
  }

  clearLabels(): void {
    this.labels = [];
    this.redrawLabels();
  }

  private redrawLabels(): void {
    if (this.labelComponent) {
      this.stage.removeComponent(this.labelComponent);
      this.labelComponent = null;
    }
    if (this.labels.length === 0 || !this.component) return;

    const structure = (this.component as unknown as { structure?: unknown }).structure;
    if (!structure) return;

    const shape = new NGL.Shape('overlay-labels');
    let placed = 0;
    for (const label of this.labels) {
      const position = this.centroid(structure, label.atoms);
      // An index that does not resolve means the label describes a structure
      // that is no longer displayed. Skip it rather than drawing it at origin.
      if (!position) continue;
      shape.addText(position, [1, 0.85, 0.3], LABEL_SIZE, label.text);
      placed += 1;
    }
    if (placed === 0) return;

    this.labelComponent = this.stage.addComponentFromObject(shape) ?? null;
    this.labelComponent?.addRepresentation('buffer', {});
  }

  private centroid(structure: unknown, atoms: readonly number[]): [number, number, number] | null {
    if (atoms.length === 0) return null;
    const store = structure as {
      atomCount?: number;
      getAtomProxy?: (index: number) => { x: number; y: number; z: number };
    };
    const count = store.atomCount ?? 0;
    const proxyFor = store.getAtomProxy;
    if (typeof proxyFor !== 'function') return null;

    let x = 0;
    let y = 0;
    let z = 0;
    for (const index of atoms) {
      if (!Number.isInteger(index) || index < 0 || index >= count) return null;
      const atom = proxyFor.call(store, index);
      x += atom.x;
      y += atom.y;
      z += atom.z;
    }
    return [x / atoms.length, y / atoms.length, z / atoms.length];
  }

  /**
   * Auto-zooms and centers to fit all visible components.
   */
  autoView(): void {
    if (!this.component) {
      this.stage.autoView();
      return;
    }
    // Discarding the remembered framing is what makes this a *re*-fit: it is
    // the one path that always re-zooms, however little the structure changed.
    this.framedRadius = null;
    this.frame();
  }

  /**
   * Re-reads the container's size. NGL listens for window resizes, which a
   * layout change like entering focus mode does not produce — so without this
   * the canvas keeps the old viewport's aspect ratio and the molecule stretches.
   */
  resize(): void {
    this.stage.handleResize();
  }

  /**
   * Puts the camera's pivot back on the molecule.
   *
   * NGL rotates the scene about the point the camera was last centred on, not
   * about whatever happens to be on screen. Centre once at startup and every
   * structure loaded afterwards turns about the *first* molecule's centroid —
   * so a molecule you built yourself orbits an invisible point somewhere off to
   * one side, and swings far enough out to cross the clipping planes. Presets
   * escaped this only because the entry point re-framed them by hand.
   *
   * Centring is therefore unconditional. Zooming is not: a full auto-view on
   * every edit yanks the camera once per atom placed, so the zoom is only
   * refreshed when the structure has outgrown its framing.
   */
  private frame(): void {
    if (!this.component) return;

    const box = this.boundingBox();
    if (!box || box.isEmpty()) return;

    const padded = box.clone().expandByScalar(FRAME_PADDING_ANGSTROM[this.representation]);
    this.stage.viewerControls.center(padded.getCenter(new Vector3()));

    const radius = padded.getSize(new Vector3()).length() / 2;
    if (needsRefit(this.framedRadius, radius)) {
      this.stage.viewerControls.distance(this.stage.getZoomForBox(padded));
    }
    if (radius > 0) this.framedRadius = radius;
  }

  private boundingBox(): Box3 | null {
    const component = this.component as unknown as { getBox?: () => Box3 } | null;
    if (typeof component?.getBox !== 'function') return null;
    try {
      return component.getBox();
    } catch {
      // A component mid-teardown has no geometry to measure. Leaving the camera
      // where it is beats moving it somewhere arbitrary.
      return null;
    }
  }


  /**
   * Orbits the camera as if the user dragged the mouse.
   * dx/dy are fractions of the viewport (0 to 1 is a full drag across).
   */
  orbit(dxFraction: number, dyFraction: number): void {
    // `viewerControls.rotate` is an absolute setter, not a delta:
    //
    //   rotate (q) { this.viewer.rotationGroup.setRotationFromQuaternion(q) }
    //
    // Feeding it one frame's movement therefore *replaced* the orientation with
    // a near-identity rotation on every frame, so a fist-drag jittered around
    // upright instead of turning the molecule. `spin` accumulates — it is what
    // auto-rotate already uses, and what makes that work — and it transforms
    // the axis into the scene's local frame first, so these stay world axes.
    //
    // Horizontal hand travel yaws, vertical pitches, as a mouse orbit drag does.
    this.stage.viewerControls.spin(new Vector3(0, 1, 0), dxFraction * ORBIT_RADIANS_PER_UNIT);
    this.stage.viewerControls.spin(new Vector3(1, 0, 0), dyFraction * ORBIT_RADIANS_PER_UNIT);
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
   * Registers a callback for a double click on an atom.
   *
   * The single click that begins the pair is withheld, not replayed: see
   * `ClickArbiter`. A listener here therefore never has to undo the effect of
   * the click it was built from.
   */
  onAtomDoubleClick(cb: (atomIndex: number) => void): void {
    this.atomDoubleClickListeners.push(cb);
  }

  /**
   * Registers a callback for a drag that starts on one atom and ends on
   * another. Both indices are 0-based within the loaded structure.
   */
  onAtomDrag(cb: (fromIndex: number, toIndex: number) => void): void {
    this.atomDragListeners.push(cb);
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
    this.atomDoubleClickListeners.length = 0;
    this.atomDragListeners.length = 0;
    // A click held for the double-click window would otherwise fire into a
    // disposed stage.
    this.clicks.dispose();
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
    this.stage.signals.clicked.add((pickingProxy: unknown) => {
      // A click that only arrived because a short drag fell under NGL's own
      // movement threshold has already been answered as a bond.
      if (this.suppressNextClick) {
        this.suppressNextClick = false;
        return;
      }
      this.clicks.click(this.pickedAtomIndex(pickingProxy));
    });
  }

  /**
   * Drag from one atom to another to bond them.
   *
   * NGL's trackball owns left-drag, so a drag that starts on an atom would
   * otherwise spin the camera instead. Disabling `mouseControls` for the
   * duration suppresses the trackball without touching the picking path:
   * NGL dispatches `signals.clicked` directly from its picking behaviour rather
   * than through the mouse actions, so plain clicking still works throughout.
   */
  private setupAtomDrag(): void {
    const canvas = this.stage.viewer.renderer.domElement;

    this.listen(canvas, 'mousedown', (event) => {
      const mouse = event as MouseEvent;
      // Left button only: right-drag is NGL's pan and middle is its zoom.
      if (mouse.button !== 0) return;

      const index = this.pickAt(canvas, mouse);
      if (index === null) return;

      this.dragFromIndex = index;
      this.dragOrigin = { x: mouse.clientX, y: mouse.clientY };
      this.stage.mouseControls.disabled = true;
    });

    // On the document, not the canvas: a drag released off the edge of the
    // viewport must still re-enable the camera controls.
    this.listen(document, 'mouseup', (event) => {
      const from = this.dragFromIndex;
      const origin = this.dragOrigin;
      this.dragFromIndex = null;
      this.dragOrigin = null;
      if (from === null || !origin) return;

      this.stage.mouseControls.disabled = false;

      const mouse = event as MouseEvent;
      const travelled = Math.hypot(mouse.clientX - origin.x, mouse.clientY - origin.y);
      if (travelled < DRAG_THRESHOLD_PX) return; // A press, not a drag. Let the click stand.

      const to = this.pickAt(canvas, mouse);
      if (to === null || to === from) return;

      this.suppressNextClick = true;
      this.notifyUserInput();
      this.atomDragListeners.forEach((cb) => cb(from, to));
    });
  }

  /** Picks whatever atom is under a mouse event, in NGL's canvas coordinates. */
  private pickAt(canvas: HTMLCanvasElement, event: MouseEvent): number | null {
    const box = canvas.getBoundingClientRect();
    // NGL's picking origin is the bottom-left of the canvas, so y is flipped.
    const x = event.clientX - box.left;
    const y = box.height - (event.clientY - box.top);
    return this.pickedAtomIndex(this.stage.pickingControls.pick(x, y));
  }

  /** `pickingProxy.atom.index` is 0-based within the loaded structure. */
  private pickedAtomIndex(pickingProxy: unknown): number | null {
    const atom = (pickingProxy as { atom?: { index?: number } } | undefined)?.atom;
    return typeof atom?.index === 'number' ? atom.index : null;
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

}
