/**
 * Renderer entry point: mounts the views and wires them to the controller.
 *
 * This file is deliberately the only place that knows about every other module.
 * Views render state and report intent; the controller owns chemistry; the
 * gesture layer emits the same camera commands the mouse does. Nothing here
 * computes chemistry itself, and nothing here reaches the network — that lives
 * in the main process behind `window.moleql`.
 */

import {
  MoleculeController,
  type OverlayData,
  type PanelViewState,
  type StripViewState,
} from './app';
import type { BondOrder } from './builder/graph';
import { PaletteView } from './builder/palette-view';
import {
  initialWorkspace,
  reduce,
  type Tool,
  type WorkspaceAction,
  type WorkspaceState,
} from './builder/workspace';
import { GesturePipeline, type GestureCommand } from './gesture/pipeline';
import { IsomerSwitcher } from './isomers/switcher';
import { LibraryView } from './library/library-view';
import { MetricsCollector } from './metrics/collector';
import { Overlays, type OverlayKind, type OverlayState } from './overlays/overlay-state';
import { PropertyPanel } from './panel/property-panel';
import { MoleculeStrip } from './panel/strip';
import { PRESETS } from './presets';
import type { StoredGraph } from './shared/protocol';
import { AutoRotate } from './viewer/autorotate';
import {
  toRepresentation,
} from './viewer/representation';
import { MoleculeViewer, type ViewerLabel } from './viewer/viewer';

const PREF_PINS = 'pins';
const PREF_AUTOROTATE_ENABLED = 'autorotate.enabled';
const PREF_AUTOROTATE_SPEED = 'autorotate.degPerSec';
const PREF_OVERLAYS = 'overlays';
const PREF_REPRESENTATION = 'representation';
const DEFAULT_SPEED_DEG_PER_SEC = 12;
const TOAST_MS = 6000;

function required<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`app shell is missing #${id}`);
  return el as T;
}

const elements = {
  viewport: required<HTMLDivElement>('viewport'),
  palette: required<HTMLElement>('palette'),
  strip: required<HTMLDivElement>('strip'),
  panel: required<HTMLDivElement>('panel'),
  panelToggle: required<HTMLButtonElement>('panel-toggle'),
  settings: required<HTMLElement>('settings'),
  cameraVideo: required<HTMLVideoElement>('camera-video'),
  cameraOverlay: required<HTMLCanvasElement>('camera-overlay'),
  cameraPreview: required<HTMLDivElement>('camera-preview'),
  gestureHud: required<HTMLDivElement>('gesture-hud'),
  toast: required<HTMLDivElement>('toast'),
  autoRotateEnabled: required<HTMLInputElement>('autorotate-enabled'),
  autoRotateSpeed: required<HTMLInputElement>('autorotate-speed'),
  autoRotateSpeedValue: required<HTMLElement>('autorotate-speed-value'),
  gestureEnabled: required<HTMLInputElement>('gesture-enabled'),
  overlayBondAngles: required<HTMLInputElement>('overlay-bond-angles'),
  overlayVsepr: required<HTMLInputElement>('overlay-vsepr'),
  representationSelect: required<HTMLSelectElement>('representation-select'),
  libraryContainer: required<HTMLElement>('library'),
  formulaSearchContainer: required<HTMLElement>('formula-search'),
};

/** Transient, non-blocking messages. Failures are reported, never swallowed. */
function toast(message: string, kind: 'error' | 'warning' | 'success' = 'error'): void {
  const item = document.createElement('div');
  item.className = `toast-item ${kind}`;
  item.textContent = message;
  elements.toast.append(item);
  setTimeout(() => item.remove(), TOAST_MS);
}

const viewer = new MoleculeViewer(elements.viewport);
const strip = new MoleculeStrip(elements.strip);

const autoRotate = new AutoRotate({
  spin: (radians) => viewer.spinYaw(radians),
  reducedMotion: () => window.matchMedia('(prefers-reduced-motion: reduce)').matches,
});

/**
 * Session instrumentation. Everything it measures originates in the renderer —
 * gesture frames, viewer frames, conformer solves — so it stays here rather
 * than making a main-process round trip to observe values this process already
 * holds.
 */
const metrics = new MetricsCollector({ now: () => performance.now() });
metrics.markAppStart();

const overlays = new Overlays({
  read: () => null,
  write: (state) => void window.moleql.prefs.set(PREF_OVERLAYS, state),
});

/** The two overlays' labels are kept apart so either can be cleared alone. */
const overlayLabels: Record<OverlayKind, readonly ViewerLabel[]> = {
  bondAngles: [],
  vsepr: [],
};

function renderOverlay(data: OverlayData): void {
  if (data.kind === 'bondAngles') {
    overlayLabels.bondAngles =
      data.value === null
        ? []
        : data.value.angles.map((angle) => ({
            atoms: [angle.a, angle.center, angle.b],
            text: `${angle.degrees.toFixed(1)}°`,
          }));
  } else {
    overlayLabels.vsepr =
      data.value === null
        ? []
        : data.value.centres
            // A centre the model declined is silently omitted rather than
            // labelled "not applicable" on every hydrogen in the molecule. The
            // refusal is stated in the panel, where there is room to say why.
            .filter((centre) => centre.applicable && centre.shape !== null)
            .map((centre) => ({
              atoms: [centre.atomIndex],
              text: `${centre.symbol}: ${centre.shape ?? ''}`,
            }));
  }
  viewer.showLabels([...overlayLabels.bondAngles, ...overlayLabels.vsepr]);
}

const controller = new MoleculeController({
  chem: {
    analyze: (input) => window.moleql.chem.analyze(input),
    conformer: (input) => window.moleql.chem.conformer(input),
    descriptors: (input) => window.moleql.chem.descriptors(input),
    angles: (input) => window.moleql.chem.angles(input),
    vsepr: (input) => window.moleql.chem.vsepr(input),
    predict: (input) => window.moleql.chem.predict(input),
  },
  identify: (smiles) => window.moleql.identify(smiles),
  showStructure: (molblock) => viewer.loadMolBlock(molblock),
  clearStructure: () => viewer.clear(),
  overlayEnabled: (kind) => overlays.isOn(kind),
  renderOverlay: (data) => renderOverlay(data),
  metrics: {
    recordConformerSolve: () => metrics.recordConformerSolve(),
    recordStructureViewed: (key) => metrics.recordStructureViewed(key),
  },
  renderStrip: (state: StripViewState) => strip.render(state),
  renderPanel: (state: PanelViewState) => {
    elements.panel.hidden = !state.open;
    elements.panelToggle.setAttribute('aria-expanded', String(state.open));
    panel.render(state);
  },
  savePins: (keys) => {
    void window.moleql.prefs.set(PREF_PINS, [...keys]).catch((cause: unknown) => {
      toast(`could not save pinned values: ${String(cause)}`, 'warning');
    });
  },
});

const panel = new PropertyPanel(elements.panel, {
  onClose: () => {
    controller.setPanelOpen(false);
    elements.panelToggle.focus();
  },
  onPinToggle: (key) => controller.togglePin(key),
  onRequestDescriptors: () => controller.requestDescriptors(),
  onRequestPredictions: () => controller.requestPredictions(),
});

// ---------- builder ----------

let workspace: WorkspaceState = initialWorkspace();

const palette = new PaletteView(elements.palette, {
  onArm: (symbol) => dispatch({ type: 'arm-element', symbol }),
  onTool: (tool: Tool) => dispatch({ type: 'set-tool', tool }),
  onBondOrder: (order: BondOrder) => dispatch({ type: 'set-bond-order', order }),
  onUndo: () => dispatch({ type: 'undo' }),
  onRedo: () => dispatch({ type: 'redo' }),
  onClear: () => dispatch({ type: 'clear' }),
});

function dispatch(action: WorkspaceAction): void {
  const next = reduce(workspace, action);
  const graphChanged = next.graph !== workspace.graph;
  workspace = next;
  palette.render(workspace);
  autoRotate.noteActivity(); // building counts as activity, per the PRD
  if (graphChanged) {
    controller.setGraph(workspace.graph);
    libraryView.setCurrentGraph(workspace.graph);
  }
}

/**
 * NGL reports the atom it picked by index into the loaded structure. The
 * builder's MOL block and the sidecar both preserve atom order, so that index
 * addresses `workspace.graph.atoms` positionally. The bounds check is what keeps
 * a click landing between an edit and its solve from selecting the wrong atom.
 */
viewer.onAtomClick((atomIndex) => {
  if (atomIndex === null) {
    dispatch({ type: 'click-empty' });
    return;
  }
  const atom = workspace.graph.atoms[atomIndex];
  if (!atom) return;
  dispatch({ type: 'click-atom', atomId: atom.id });
});

viewer.onUserInput(() => autoRotate.noteActivity());

document.addEventListener('keydown', (event) => {
  const typing =
    event.target instanceof HTMLInputElement ||
    event.target instanceof HTMLTextAreaElement ||
    event.target instanceof HTMLSelectElement;
  if (typing) return;

  const meta = event.metaKey || event.ctrlKey;
  if (meta && event.key.toLowerCase() === 'z') {
    event.preventDefault();
    dispatch({ type: event.shiftKey ? 'redo' : 'undo' });
    return;
  }
  if (meta && event.key.toLowerCase() === 'd') {
    event.preventDefault();
    dispatch({ type: 'duplicate' });
    return;
  }
  if (event.key === 'Backspace' || event.key === 'Delete') {
    if (!workspace.selectedAtomId) return;
    event.preventDefault();
    dispatch({ type: 'delete-selected' });
  }
});

// ---------- panel toggle ----------

elements.panelToggle.addEventListener('click', () => {
  const opening = elements.panel.hidden;
  controller.setPanelOpen(opening);
  if (opening) controller.requestDescriptors();
});

// ---------- overlay toggles ----------

elements.overlayBondAngles.addEventListener('change', () => {
  overlays.toggle('bondAngles');
  void window.moleql.prefs
    .set(PREF_OVERLAYS, overlays.state)
    .catch(() => toast('could not save overlay setting', 'warning'));
  controller.overlayChanged('bondAngles');
});

elements.overlayVsepr.addEventListener('change', () => {
  overlays.toggle('vsepr');
  void window.moleql.prefs
    .set(PREF_OVERLAYS, overlays.state)
    .catch(() => toast('could not save overlay setting', 'warning'));
  controller.overlayChanged('vsepr');
});

// ---------- representation select ----------

elements.representationSelect.addEventListener('change', () => {
  const mode = toRepresentation(elements.representationSelect.value);
  viewer.setRepresentation(mode);
  void window.moleql.prefs
    .set(PREF_REPRESENTATION, mode)
    .catch(() => toast('could not save representation setting', 'warning'));
});

// ---------- presets ----------

/**
 * An onramp, and the fixture set the PRD's identification metric is measured
 * against. Presets load by SMILES, where hydrogens are implied by the notation
 * rather than placed by the user.
 */
function mountPresets(): void {
  const group = document.createElement('div');
  group.className = 'setting-group';

  const label = document.createElement('label');
  label.className = 'setting-label';
  label.htmlFor = 'preset-select';
  label.textContent = 'Load a compound';

  const select = document.createElement('select');
  select.id = 'preset-select';
  select.className = 'preset-select';

  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Choose…';
  select.append(placeholder);

  for (const preset of PRESETS) {
    const option = document.createElement('option');
    option.value = preset.smiles;
    option.textContent = preset.name;
    if (preset.blurb) option.title = preset.blurb;
    select.append(option);
  }

  select.addEventListener('change', () => {
    const smiles = select.value;
    if (!smiles) return;
    autoRotate.noteActivity();
    // A preset replaces the built structure, so the builder starts clean rather
    // than leaving a graph on screen that no longer matches the geometry.
    workspace = initialWorkspace();
    palette.render(workspace);
    void controller
      .loadSmiles(smiles)
      .then(() => viewer.autoView())
      .catch((cause: unknown) => toast(`could not load that compound: ${String(cause)}`));
  });

  group.append(label, select);
  elements.settings.prepend(group);
}

// ---------- library view ----------

const libraryView = new LibraryView(elements.libraryContainer, {
  onLoad: (graph: StoredGraph) => {
    autoRotate.noteActivity();
    workspace = initialWorkspace();
    workspace = { ...workspace, graph };
    palette.render(workspace);
    controller.setGraph(graph);
    toast('Molecule loaded from library', 'success');
    libraryView.setCurrentGraph(workspace.graph);
  },
  onError: (message: string) => toast(message, 'error'),
});

// ---------- isomer switcher ----------

// Mounts itself into the container and owns its own state from there, so
// there is nothing for the entry point to hold on to.
new IsomerSwitcher(elements.formulaSearchContainer, {
  onSelect: (smiles: string) => {
    autoRotate.noteActivity();
    workspace = initialWorkspace();
    palette.render(workspace);
    void controller
      .loadSmiles(smiles)
      .then(() => viewer.autoView())
      .catch((cause: unknown) => toast(`could not load that compound: ${String(cause)}`));
  },
  onError: (message: string) => toast(message, 'error'),
});

// ---------- metrics export button ----------

function mountMetricsExport(): void {
  const group = document.createElement('div');
  group.className = 'setting-group';

  const button = document.createElement('button');
  button.textContent = 'Copy session metrics';
  button.className = 'metrics-export-button';
  button.type = 'button';
  button.addEventListener('click', () => {
    const snapshot = metrics.snapshot();
    const json = JSON.stringify(snapshot, null, 2);
    void navigator.clipboard.writeText(json).then(() => {
      toast('Metrics copied to clipboard', 'success');
    }).catch(() => {
      toast('Could not copy metrics to clipboard', 'error');
    });
  });

  group.append(button);
  elements.settings.append(group);
}

// ---------- idle auto-rotate ----------

function syncAutoRotate(): void {
  const degPerSec = Number(elements.autoRotateSpeed.value) || DEFAULT_SPEED_DEG_PER_SEC;
  elements.autoRotateSpeedValue.textContent = String(degPerSec);
  autoRotate.configure({ enabled: elements.autoRotateEnabled.checked, degPerSec });
}

elements.autoRotateEnabled.addEventListener('change', () => {
  syncAutoRotate();
  void window.moleql.prefs
    .set(PREF_AUTOROTATE_ENABLED, elements.autoRotateEnabled.checked)
    .catch(() => toast('could not save the auto-rotate setting', 'warning'));
});

elements.autoRotateSpeed.addEventListener('input', () => {
  syncAutoRotate();
  void window.moleql.prefs
    .set(PREF_AUTOROTATE_SPEED, Number(elements.autoRotateSpeed.value))
    .catch(() => toast('could not save the auto-rotate speed', 'warning'));
});

function frame(now: number): void {
  autoRotate.tick(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- gestures ----------

const gestures = new GesturePipeline({
  video: elements.cameraVideo,
  overlay: elements.cameraOverlay,
  onCommand: (command: GestureCommand) => {
    autoRotate.noteActivity();
    if (command.kind === 'pan') viewer.pan(command.dx, command.dy);
    else if (command.kind === 'orbit') viewer.orbit(command.dx, command.dy);
    else viewer.dolly(command.delta);
  },
  onState: (state) => {
    const timing = `${state.fps.toFixed(0)} fps · p95 ${state.p95Ms.toFixed(1)} ms · ${state.delegate}`;
    elements.gestureHud.textContent = state.pose
      ? `${state.pose} · ${timing}`
      : `${state.hands} hand${state.hands === 1 ? '' : 's'} · ${timing}`;
  },
  onError: (message) => toast(message, 'warning'),
});

/**
 * Gestures are opt-in per session and never persisted: starting a camera on
 * launch because of a saved preference is a surprise, and the app is fully
 * usable with the camera denied or absent.
 */
elements.gestureEnabled.addEventListener('change', () => {
  if (!elements.gestureEnabled.checked) {
    gestures.stop();
    elements.cameraPreview.hidden = true;
    elements.gestureHud.textContent = '';
    return;
  }
  elements.cameraPreview.hidden = false;
  void gestures.start().then((result) => {
    if (result.ok) return;
    // Camera denied, no device, or a missing model: report it and stay usable.
    elements.gestureEnabled.checked = false;
    elements.cameraPreview.hidden = true;
    toast(result.error, 'warning');
  });
});

// ---------- boot ----------

async function restorePreferences(): Promise<void> {
  let saved: Record<string, unknown>;
  try {
    saved = await window.moleql.prefs.getAll();
  } catch (cause) {
    toast(`could not read saved settings: ${String(cause)}`, 'warning');
    return;
  }

  const pins = saved[PREF_PINS];
  if (Array.isArray(pins)) {
    controller.hydratePins(pins.filter((key): key is string => typeof key === 'string'));
  }

  const speed = saved[PREF_AUTOROTATE_SPEED];
  if (typeof speed === 'number' && speed >= 1 && speed <= 60) {
    elements.autoRotateSpeed.value = String(speed);
  }
  // Reduced motion wins over a saved preference: the OS asked for stillness, so
  // the control is disabled rather than merely unchecked.
  if (!autoRotate.canEnable) {
    elements.autoRotateEnabled.checked = false;
    elements.autoRotateEnabled.disabled = true;
    elements.autoRotateSpeed.disabled = true;
  } else if (saved[PREF_AUTOROTATE_ENABLED] === true) {
    elements.autoRotateEnabled.checked = true;
  }
  syncAutoRotate();

  // Restore overlays state
  const overlayState = saved[PREF_OVERLAYS];
  if (overlayState && typeof overlayState === 'object') {
    overlays.hydrate(overlayState as Partial<OverlayState>);
    elements.overlayBondAngles.checked = overlays.isOn('bondAngles');
    elements.overlayVsepr.checked = overlays.isOn('vsepr');
    controller.overlayChanged('bondAngles');
    controller.overlayChanged('vsepr');
  }

  // Restore representation
  const representation = saved[PREF_REPRESENTATION];
  const mode = toRepresentation(representation);
  elements.representationSelect.value = mode;
  viewer.setRepresentation(mode);
}

async function boot(): Promise<void> {
  elements.cameraPreview.hidden = true;
  mountPresets();
  mountMetricsExport();
  palette.render(workspace);
  strip.render({ formula: null, name: null, valence: null });
  libraryView.setCurrentGraph(workspace.graph);
  await restorePreferences();

  const info = await window.moleql.chem.info();
  if (!info.ok) {
    // Without the chemistry engine there is no geometry and no validation, so
    // say so plainly instead of letting every later action fail one at a time.
    toast(info.error, 'error');
    return;
  }
  const first = PRESETS[0];
  if (first) {
    await controller.loadSmiles(first.smiles);
    viewer.autoView();
  }
}

void boot();

window.addEventListener('beforeunload', () => {
  gestures.stop();
  viewer.dispose();
});
