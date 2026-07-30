import * as NGL from 'ngl';
import { Box3, Quaternion, Vector3 } from 'three';
import { ClickArbiter } from './click-arbiter';
import { needsRefit } from './framing';
import { lonePairDirections } from './lone-pair-geometry';
import {
  drawnAtomRadius,
  LOBE_OPACITY,
  LONE_PAIR_ELECTRON_SHAPE,
  LONE_PAIR_LOBE_SHAPE,
  lonePairGlyphs,
} from './lone-pair-shape';
import {
  DEFAULT_REPRESENTATION,
  nglRepresentationName,
  type Representation,
} from './representation';

/**
 * Overlay glyph size.
 *
 * Screen units, not Ångström — `fixedSize` in `LABEL_BUFFER_PARAMS` is what
 * decouples the label from the scene's scale, and it changes what this number
 * means. That is worth stating because the original value here was tuned as a
 * world measurement and reducing it did nothing: while the text scaled with the
 * camera, framing a small molecule magnified the label to match.
 */
const LABEL_SIZE = 2.8;

/**
 * How far the pointer must travel between press and release before it counts as
 * a drag rather than a click. Below this, NGL will report a click and the
 * builder should treat it as one.
 */
const DRAG_THRESHOLD_PX = 5;

/**
 * Below this squared distance the structure is treated as sitting on the pivot,
 * so a rotation needs no correction. Square Ångström, and far tighter than any
 * offset a pan could leave behind.
 */
const OFFSET_EPSILON = 1e-10;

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
 * Text-buffer settings for the overlay labels.
 *
 * These go at the *top level* of the Shape's parameters, which reads wrong and
 * is not: `Shape.getBufferList()` hands `this.parameters` — the whole object —
 * straight to the buffer constructor. The `labelParams` field that the typings
 * advertise for exactly this purpose is a dead default in this version of NGL;
 * nothing ever reads it. Hence the cast: the values are real buffer parameters,
 * but `ShapeParameters` does not admit them.
 *
 * `fixedSize` is the one that matters. Without it a label is a world-space
 * object, so framing a small molecule pulls the camera in and magnifies the
 * annotation along with the thing it annotates — which is how a two-word label
 * ends up wider than the molecule. Fixed size holds it constant on screen at
 * any zoom. The background chip keeps small text legible where it crosses a
 * pale atom.
 */
const LABEL_BUFFER_PARAMS = {
  fixedSize: true,
  showBackground: true,
  backgroundColor: 'black',
  backgroundOpacity: 0.6,
} as unknown as ConstructorParameters<typeof NGL.Shape>[1];

const FRAME_PADDING_ANGSTROM: Record<Representation, number> = {
  'ball-and-stick': 0.8,
  'space-filling': 2,
  wireframe: 0.3,
};

/** Stand-in radius when the structure does not report one, roughly a carbon. */
const FALLBACK_VDW_ANGSTROM = 1.7;

/**
 * One overlay label: a piece of text placed at the centroid of the atoms it
 * describes. VSEPR passes a single atom, a bond angle passes its three, and the
 * centroid lands inside the angle where the reader is already looking.
 */
/**
 * One atom's non-bonding electron pairs.
 *
 * A count, not a geometry: the viewer is the only module that knows where the
 * atoms currently are, so it is the one that works out where the pairs go. The
 * controller passes what VSEPR said and nothing more.
 */
export interface ViewerLonePair {
  readonly atom: number;
  readonly count: number;
}

export interface ViewerLabel {
  readonly atoms: readonly number[];
  readonly text: string;
  /**
   * Ångström to lift the label above the point it describes. Two overlays can
   * name the same atom — a VSEPR shape and its lone pairs both belong to the
   * centre — and without separation they draw on top of each other.
   */
  readonly lift?: number;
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
  /** Centre of the loaded structure, in its own coordinates. */
  private structureCentre: Vector3 | null = null;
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
  /**
   * The lone-pair layers. Two components rather than one because opacity is a
   * property of a representation, not of an individual buffer: the lobes and
   * the electrons inside them need different values, so they cannot share.
   */
  private lonePairLobeComponent: NGL.Component | null = null;
  private lonePairElectronComponent: NGL.Component | null = null;
  private lonePairs: readonly ViewerLonePair[] = [];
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
    this.setupMouseRotation();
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

      // A new structure invalidates the old annotations: their atom indices
      // refer to a molecule that is no longer on screen.
      this.redrawLabels();
      // Dropped rather than redrawn, which the labels above cannot afford to
      // be. An index that survives the swap still resolves — atom 0 exists in
      // both molecules — so redrawing would hang water's two lone pairs off
      // whatever atom 0 happens to be now, and leave them there for the length
      // of a sidecar round trip. A wrong lone pair in a teaching tool is worse
      // than none; the controller re-supplies them if the overlay is on.
      this.clearLonePairs();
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
    this.clearLonePairs();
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
    // The atoms just changed size, and a lone-pair lobe is placed relative to
    // the atom's drawn surface — leaving them put would sink them into a
    // space-filling sphere or strand them off a wireframe.
    this.redrawLonePairs();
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

    // Text buffer settings belong to the Shape, not to the representation added
    // to its component: the buffers are built during `getBufferList()`, from
    // `labelParams`, before any representation exists to be configured.
    //
    // `fixedSize` is the one that matters. Without it a label is a world-space
    // object, so framing a small molecule pulls the camera in and magnifies the
    // annotation along with the thing it annotates — which is how a label ends
    // up larger than the molecule. Fixed size keeps it constant on screen at
    // any zoom. The background chip keeps small text legible where it crosses a
    // pale atom.
    const shape = new NGL.Shape('overlay-labels', LABEL_BUFFER_PARAMS);
    let placed = 0;
    for (const label of this.labels) {
      const position = this.centroid(structure, label.atoms);
      // An index that does not resolve means the label describes a structure
      // that is no longer displayed. Skip it rather than drawing it at origin.
      if (!position) continue;
      if (label.lift) position[1] += label.lift;
      shape.addText(position, [1, 0.85, 0.3], LABEL_SIZE, label.text);
      placed += 1;
    }
    if (placed === 0) return;

    this.labelComponent = this.stage.addComponentFromObject(shape) ?? null;
    // `fixedSize` renders the text at a constant pixel size instead of scaling
    // it with the scene. Without it a label is a world-space object: framing a
    // small molecule pulls the camera close, which magnifies the annotation
    // along with the thing it annotates, and the text ends up larger than the
    // molecule. An annotation should stay the same size whatever the zoom.
    this.labelComponent?.addRepresentation('buffer', {});
  }

  /**
   * Replaces the lone-pair layer. As with labels, an empty list is how the
   * overlay turns itself off.
   */
  showLonePairs(pairs: readonly ViewerLonePair[]): void {
    this.lonePairs = pairs;
    this.redrawLonePairs();
  }

  clearLonePairs(): void {
    this.lonePairs = [];
    this.redrawLonePairs();
  }

  private redrawLonePairs(): void {
    for (const component of [this.lonePairLobeComponent, this.lonePairElectronComponent]) {
      if (component) this.stage.removeComponent(component);
    }
    this.lonePairLobeComponent = null;
    this.lonePairElectronComponent = null;
    if (this.lonePairs.length === 0 || !this.component) return;

    const structure = (this.component as unknown as { structure?: unknown }).structure;
    if (!structure) return;

    const lobeShape = new NGL.Shape(LONE_PAIR_LOBE_SHAPE);
    const electronShape = new NGL.Shape(LONE_PAIR_ELECTRON_SHAPE);
    let placed = 0;

    for (const pair of this.lonePairs) {
      const atom = this.atomGeometry(structure, pair.atom);
      // An index that does not resolve describes a structure that is no longer
      // displayed; a count of zero has nothing to draw. Neither is an error.
      if (!atom) continue;

      const directions = lonePairDirections(atom.position, atom.neighbours, pair.count);
      const { lobes, electrons } = lonePairGlyphs(
        atom.position,
        directions,
        drawnAtomRadius(this.representation, atom.vdw),
      );

      for (const lobe of lobes) {
        lobeShape.addEllipsoid(
          lobe.position,
          lobe.colour,
          lobe.radius,
          lobe.majorAxis,
          lobe.minorAxis,
          LONE_PAIR_LOBE_SHAPE,
        );
        placed += 1;
      }
      for (const electron of electrons) {
        electronShape.addSphere(
          electron.position,
          electron.colour,
          electron.radius,
          LONE_PAIR_ELECTRON_SHAPE,
        );
      }
    }
    if (placed === 0) return;

    this.lonePairLobeComponent = this.stage.addComponentFromObject(lobeShape) ?? null;
    // Translucent, and drawn from both sides: without `side` the camera looks
    // straight through the near wall of the lobe and the bulb loses its volume,
    // and without transparency the electrons it contains are simply hidden.
    this.lonePairLobeComponent?.addRepresentation('buffer', {
      opacity: LOBE_OPACITY,
      side: 'double',
      depthWrite: false,
    });

    this.lonePairElectronComponent = this.stage.addComponentFromObject(electronShape) ?? null;
    this.lonePairElectronComponent?.addRepresentation('buffer', {});
  }

  /**
   * An atom's position, its bonded neighbours' positions, and how big it is —
   * everything the lone-pair geometry needs, read straight off the structure.
   *
   * Returns null for an index the structure does not have, which is what makes
   * overlay data that outlived its molecule harmless.
   */
  private atomGeometry(
    structure: unknown,
    index: number,
  ): { position: Vector3; neighbours: Vector3[]; vdw: number } | null {
    const store = structure as {
      atomCount?: number;
      getAtomProxy?: (index: number) => {
        x: number;
        y: number;
        z: number;
        vdw?: number;
        eachBondedAtom?: (callback: (bonded: { x: number; y: number; z: number }) => void) => void;
      };
    };
    const count = store.atomCount ?? 0;
    const proxyFor = store.getAtomProxy;
    if (typeof proxyFor !== 'function') return null;
    if (!Number.isInteger(index) || index < 0 || index >= count) return null;

    const atom = proxyFor.call(store, index);
    const neighbours: Vector3[] = [];
    // A structure with no bond information is still drawable — the geometry
    // module has a defined answer for an atom with no neighbours.
    atom.eachBondedAtom?.call(atom, (bonded) => {
      neighbours.push(new Vector3(bonded.x, bonded.y, bonded.z));
    });

    return {
      position: new Vector3(atom.x, atom.y, atom.z),
      neighbours,
      vdw: typeof atom.vdw === 'number' && atom.vdw > 0 ? atom.vdw : FALLBACK_VDW_ANGSTROM,
    };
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
    this.structureCentre = padded.getCenter(new Vector3());
    this.stage.viewerControls.center(this.structureCentre.clone());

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
  orbit(dxRadians: number, dyRadians: number): void {
    // Also the trackball, and for a subtler reason than pan.
    //
    // `viewerControls.spin` reads `rotationGroup.matrix` to map its axis into
    // the scene's frame, but `rotateOnAxis` only writes the quaternion — three
    // refreshes `matrix` at render time. Two spins in one frame therefore
    // computed the second axis from a matrix that predated the first, so every
    // frame injected a little roll. That is the vibration during a fist-drag,
    // and the accumulated roll is why the scene afterwards no longer lined up
    // with the mouse trackball's idea of upright.
    //
    // `trackballControls.rotate` composes both axes into one quaternion and
    // applies it once via `applyMatrix`, which re-derives the matrix as it
    // goes. One call, no stale read, no roll.
    // Its two arguments do not share a sign convention: yaw is derived as
    // `rotateSpeed * -x * 0.01` and pitch as `rotateSpeed * y * 0.01`, so only
    // x is negated to turn a drag delta into the angle it should produce.
    const perRadian = 100 / this.stage.trackballControls.rotateSpeed;
    this.aboutTheMolecule(() =>
      this.stage.trackballControls.rotate(-dxRadians * perRadian, dyRadians * perRadian),
    );
  }

  /**
   * Runs a rotation so that it turns the molecule in place, wherever the
   * molecule happens to be on screen.
   *
   * NGL's pivot is the scene origin, which the camera looks straight down — so
   * the pivot is always the centre of the viewport, not the centre of the
   * structure. `center()` lines the two up at load, and panning immediately
   * separates them again, because a pan moves the structure rather than the
   * camera. From then on every rotation swings the molecule along an arc
   * instead of turning it: the mouse trackball, a fist-drag and the idle
   * turntable all inherit this, since all three rotate the same group.
   *
   * The correction is to rotate as normal, then translate by however far the
   * structure's centre was carried, which leaves it exactly where it was. When
   * the view has not been panned the offset is zero and this costs nothing.
   */
  private aboutTheMolecule(rotate: () => void): void {
    const groups = this.stage.viewer as unknown as {
      rotationGroup?: { quaternion: Quaternion };
      translationGroup?: { position: Vector3 };
    };
    const rotation = groups.rotationGroup;
    const translation = groups.translationGroup;
    const centre = this.structureCentre;
    if (!rotation || !translation || !centre) {
      rotate();
      return;
    }

    // Where the structure sits relative to the pivot. Zero until something pans.
    const offset = translation.position.clone().add(centre);
    if (offset.lengthSq() < OFFSET_EPSILON) {
      rotate();
      return;
    }

    const before = rotation.quaternion.clone();
    rotate();
    const carried = rotation.quaternion.clone().invert().multiply(before);
    this.stage.viewerControls.translate(offset.clone().applyQuaternion(carried).sub(offset));
  }

  /**
   * Pans the camera in the viewport plane.
   * dx/dy are fractions of the viewport.
   */
  pan(dxFraction: number, dyFraction: number): void {
    // Delegated to the trackball — the same call the mouse makes — because a
    // screen-space delta is not a world-space one once the scene has been
    // turned. `viewerControls.translate` adds its vector to the translation
    // group, which lives *inside* the rotation group, so the vector is read in
    // the scene's rotated frame. Panning therefore drifted further off-axis the
    // more the molecule had been rotated, which is exactly what a user cannot
    // compensate for: they are pointing in screen space.
    //
    // `trackballControls.pan` folds in the inverse scene rotation and the
    // camera basis before translating, and derives the pixels-to-world scale
    // for both projections itself.
    // X is negated and Y is not. NGL's camera sits on -Z looking back at the
    // origin, so its world rotation is already a half turn about Y — which
    // cancels the half turn `_getCameraRotation` multiplies in, leaving the
    // trackball's transform an identity. Its x therefore runs screen-left, the
    // opposite of a drag delta, while its y already matches.
    this.stage.trackballControls.pan(
      -dxFraction * this.stage.viewer.width,
      dyFraction * this.stage.viewer.height,
    );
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
    this.aboutTheMolecule(() => this.stage.viewerControls.spin(new Vector3(0, 1, 0), radians));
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

  /**
   * Takes over left-drag so mouse rotation orbits the molecule too.
   *
   * `aboutTheMolecule` can only correct rotations that pass through this class,
   * and the mouse's does not: NGL binds `drag-left` directly to its own
   * `MouseActions.rotateDrag`, which calls the trackball without ever entering
   * the viewer. So after a pan the gesture layer turned the molecule in place
   * while the mouse still swung it around the viewport centre — the same
   * control, behaving differently depending on which hand drove it.
   *
   * Rebinding the trigger keeps NGL's own rotation maths and wraps it in the
   * pivot correction. Every other binding — right-drag pan, wheel zoom,
   * modifier drags — is left exactly as the preset defines it.
   */
  private setupMouseRotation(): void {
    const controls = this.stage.mouseControls;
    controls.remove('drag-left');
    controls.add('drag-left', ((_stage: unknown, dx: number, dy: number) => {
      this.aboutTheMolecule(() => this.stage.trackballControls.rotate(dx, dy));
    }) as unknown as Parameters<typeof controls.add>[1]);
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
