/**
 * Renderer entry point: mounts the views and wires them to the controller.
 *
 * This file is deliberately the only place that knows about every other module.
 * Views render state and report intent; the controller owns chemistry; the
 * gesture layer emits the same camera commands the mouse does. Nothing here
 * computes chemistry itself, and nothing here reaches the network — that lives
 * in the main process behind `window.moleql`.
 */

import { MoleculeController, type PanelViewState, type StripViewState } from './app';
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
import { PropertyPanel } from './panel/property-panel';
import { MoleculeStrip } from './panel/strip';
import { PRESETS } from './presets';
import { AutoRotate } from './viewer/autorotate';
import { MoleculeViewer } from './viewer/viewer';

const PREF_PINS = 'pins';
const PREF_AUTOROTATE_ENABLED = 'autorotate.enabled';
const PREF_AUTOROTATE_SPEED = 'autorotate.degPerSec';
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

const controller = new MoleculeController({
  chem: {
    analyze: (input) => window.moleql.chem.analyze(input),
    conformer: (input) => window.moleql.chem.conformer(input),
    descriptors: (input) => window.moleql.chem.descriptors(input),
  },
  identify: (smiles) => window.moleql.identify(smiles),
  showStructure: (molblock) => viewer.loadMolBlock(molblock),
  clearStructure: () => viewer.clear(),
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
  if (graphChanged) controller.setGraph(workspace.graph);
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
}

async function boot(): Promise<void> {
  elements.cameraPreview.hidden = true;
  mountPresets();
  palette.render(workspace);
  strip.render({ formula: null, name: null, valence: null });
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
