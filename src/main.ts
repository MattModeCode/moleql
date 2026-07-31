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
  isStructuralAction,
  reduce,
  type Tool,
  type WorkspaceAction,
  type WorkspaceState,
} from './builder/workspace';
import { molblockSymbols } from './analyze/molblock-symbols';
import { StereoView } from './analyze/stereo-view';
import { GesturePipeline, type GestureCommand } from './gesture/pipeline';
import { GestureOnboarding } from './gesture/onboarding-view';
import { HelpView } from './help/help-view';
import { SearchView } from './search/search-view';
import {
  gestureToggleView,
  nextGestureToggleState,
  type GestureToggleState,
} from './gesture/toggle-state';
import {
  gestureStatusText,
  gestureTelemetryText,
  gestureTrackingState,
} from './gesture/status-text';
import { pinnedEntries } from './panel/rows';
import { IsomerSwitcher } from './isomers/switcher';
import { LibraryView } from './library/library-view';
import { MetricsCollector } from './metrics/collector';
import { Overlays, type OverlayState } from './overlays/overlay-state';
import { PropertyPanel } from './panel/property-panel';
import { MoleculeStrip } from './panel/strip';
import { PRESETS } from './presets';
import {
  MODE_IDS,
  Modes,
  isEditMode,
  isStageMode,
  type ModeId,
  type ModeState,
} from './shell/mode-state';
import type { StoredGraph } from './shared/protocol';
import { AutoRotate } from './viewer/autorotate';
import { shouldShowWelcome, PREF_WELCOME_DISMISSED } from './welcome/welcome-state';
import { WelcomeView } from './welcome/welcome-view';
import {
  toRepresentation,
} from './viewer/representation';
import { MoleculeViewer, type ViewerLabel } from './viewer/viewer';

const PREF_PINS = 'pins';
const PREF_AUTOROTATE_ENABLED = 'autorotate.enabled';
const PREF_AUTOROTATE_SPEED = 'autorotate.degPerSec';
const PREF_OVERLAYS = 'overlays';
const PREF_REPRESENTATION = 'representation';
const PREF_MODE = 'mode';
const PREF_GESTURE_TELEMETRY = 'gesture.telemetry';
const PREF_GESTURE_ONBOARDED = 'gesture.onboarded';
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
  gestureTelemetry: required<HTMLInputElement>('gesture-telemetry'),
  gestureOnboarding: required<HTMLDivElement>('gesture-onboarding'),
  gestureToggle: required<HTMLButtonElement>('gesture-toggle'),
  gestureToggleLabel: required<HTMLElement>('gesture-toggle-label'),
  gestureStatus: required<HTMLElement>('gesture-status'),
  gestureReplayTutorial: required<HTMLButtonElement>('gesture-replay-tutorial'),
  welcomeReplay: required<HTMLButtonElement>('welcome-replay'),
  settingsReset: required<HTMLButtonElement>('settings-reset'),
  pinnedHud: required<HTMLDivElement>('pinned-hud'),
  overlayBondAngles: required<HTMLInputElement>('overlay-bond-angles'),
  overlayVsepr: required<HTMLInputElement>('overlay-vsepr'),
  overlayLonePairs: required<HTMLInputElement>('overlay-lone-pairs'),
  representationSelect: required<HTMLSelectElement>('representation-select'),
  libraryContainer: required<HTMLElement>('library'),
  formulaSearchContainer: required<HTMLElement>('formula-search'),
  focusToggle: required<HTMLButtonElement>('focus-toggle'),
  focusExit: required<HTMLButtonElement>('focus-exit'),
  welcome: required<HTMLDivElement>('welcome'),
  dockBuild: required<HTMLElement>('dock-build'),
  dockAnalyze: required<HTMLElement>('dock-analyze'),
  stereoSection: required<HTMLElement>('stereo-section'),
  screenSearch: required<HTMLElement>('screen-search'),
  screenLibrary: required<HTMLElement>('screen-library'),
  screenSettings: required<HTMLElement>('screen-settings'),
  screenHelp: required<HTMLElement>('screen-help'),
  stage: required<HTMLElement>('stage'),
};

/** What each mode puts on screen: the stage shows docks, screens replace it. */
const modeSurfaces: Record<ModeId, HTMLElement | null> = {
  view: null,
  build: elements.dockBuild,
  analyze: elements.dockAnalyze,
  search: elements.screenSearch,
  library: elements.screenLibrary,
  settings: elements.screenSettings,
  help: elements.screenHelp,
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

/**
 * The text overlays' labels, kept apart so either can be cleared alone.
 *
 * Lone pairs are absent because they are no longer text. They are drawn
 * geometry now, and the viewer owns them on their own layer.
 */
const overlayLabels: Record<'bondAngles' | 'vsepr', readonly ViewerLabel[]> = {
  bondAngles: [],
  vsepr: [],
};

function renderOverlay(data: OverlayData): void {
  if (data.kind === 'lonePairs') {
    // A count, not a position. Where a pair sits depends on where its atom's
    // bonds currently point, and the viewer is the only module holding the
    // coordinates — so it works that out and this passes on what VSEPR said.
    viewer.showLonePairs(
      data.value === null
        ? []
        : data.value.centres
            // A centre VSEPR declines has no lone-pair count to report either,
            // and an atom with none has nothing to draw.
            .filter((centre) => centre.applicable && (centre.lonePairs ?? 0) > 0)
            .map((centre) => ({ atom: centre.atomIndex, count: centre.lonePairs ?? 0 })),
    );
    return;
  }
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
              // The shape alone. The atom it belongs to is the one the label
              // sits on, and repeating its symbol only makes the string longer
              // — which on a small molecule is what buries the structure.
              text: centre.shape ?? '',
            }));
  }
  viewer.showLabels([...overlayLabels.bondAngles, ...overlayLabels.vsepr]);
}

const stereoView = new StereoView(elements.stereoSection);

/**
 * Atom symbols of the structure currently on the stage, in the order the
 * sidecar and viewer share. The builder's graph covers built molecules;
 * preset/search/library loads leave that graph empty, so their symbols are
 * read back from the conformer MOL block captured in showStructure below.
 */
let loadedSymbols: readonly string[] = [];

function symbolAt(index: number): string | null {
  return workspace.graph.atoms[index]?.element ?? loadedSymbols[index] ?? null;
}

function renderStereoSection(stereo: Parameters<StereoView['render']>[0]['stereo']): void {
  stereoView.render({
    stereo,
    hasStructure: controller.state.analysis !== null,
    symbolAt,
  });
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
  showStructure: (molblock) => {
    loadedSymbols = molblockSymbols(molblock);
    return viewer.loadMolBlock(molblock);
  },
  clearStructure: () => {
    loadedSymbols = [];
    viewer.clear();
  },
  overlayEnabled: (kind) => overlays.isOn(kind),
  renderOverlay: (data) => renderOverlay(data),
  // The analyze dock is the stereo surface; hidden means never computed.
  stereoEnabled: () => modes.mode === 'analyze',
  renderStereo: (stereo) => renderStereoSection(stereo),
  metrics: {
    recordConformerSolve: () => metrics.recordConformerSolve(),
    recordStructureViewed: (key) => metrics.recordStructureViewed(key),
  },
  renderStrip: (state: StripViewState) => {
    strip.render(state);
    // The strip re-renders whenever the structure or its identity changes,
    // which is exactly when what the library would save changes too.
    syncSaveable();
  },
  renderPanel: (state: PanelViewState) => {
    elements.panel.hidden = !state.open;
    elements.panelToggle.setAttribute('aria-expanded', String(state.open));
    panel.render(state);
    renderPinnedHud(state);
  },
  savePins: (keys) => {
    void window.moleql.prefs.set(PREF_PINS, [...keys]).catch((cause: unknown) => {
      toast(`could not save pinned values: ${String(cause)}`, 'warning');
    });
  },
});

/**
 * The pinned heads-up display: rows the user pinned in the property panel,
 * rendered on the stage so they survive the panel closing.
 *
 * Pinning is what makes the values "looked at", so pins are the one case
 * where descriptors are requested without the panel open — the controller's
 * per-structure latch keeps that a single request, and no pins means no
 * request, which keeps the lazy-compute guarantee intact.
 */
function renderPinnedHud(state: PanelViewState): void {
  const entries = pinnedEntries(state.descriptors, state.pinned);

  if (state.pinned.length > 0 && state.descriptors === null && state.analysis) {
    controller.requestDescriptors();
  }

  elements.pinnedHud.hidden = entries.length === 0;
  elements.pinnedHud.innerHTML = '';
  for (const entry of entries) {
    const row = document.createElement('div');
    row.className = 'pinned-hud-row';

    const label = document.createElement('span');
    label.className = 'pinned-hud-label';
    label.textContent = entry.label;

    const value = document.createElement('span');
    value.className = 'pinned-hud-value';
    value.textContent = entry.value;

    row.append(label, value);
    elements.pinnedHud.append(row);
  }
}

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
  onDuplicate: () => dispatch({ type: 'duplicate' }),
});

/**
 * Offered once per visit to a read-only mode rather than on every click, so a
 * user exploring a molecule with the mouse is told the rule once and then left
 * alone. Reset on every mode change.
 */
let editHintShown = false;

function dispatch(action: WorkspaceAction): void {
  // View and Analyze share the viewport with Build, so a click on an atom is
  // ambiguous on its own. Outside Build it means "look at this", and an edit
  // that arrives from there is dropped rather than silently rewriting the
  // molecule on screen.
  if (isStructuralAction(action) && !isEditMode(modes.mode)) {
    if (!editHintShown) {
      editHintShown = true;
      toast('Switch to Build mode (2) to change this molecule', 'warning');
    }
    return;
  }

  const next = reduce(workspace, action);
  const graphChanged = next.graph !== workspace.graph;
  workspace = next;
  palette.render(workspace);
  autoRotate.noteActivity(); // building counts as activity, per the PRD
  if (graphChanged) {
    controller.setGraph(workspace.graph);
    syncSaveable();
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

/**
 * Double click erases. The single click that began the pair is withheld by the
 * viewer, so this never has to undo a placement first.
 */
viewer.onAtomDoubleClick((atomIndex) => {
  const atom = workspace.graph.atoms[atomIndex];
  if (!atom) return;
  dispatch({ type: 'erase-atom', atomId: atom.id });
});

/** Drag from one atom onto another to bond them, whatever tool is armed. */
viewer.onAtomDrag((fromIndex, toIndex) => {
  const from = workspace.graph.atoms[fromIndex];
  const to = workspace.graph.atoms[toIndex];
  if (!from || !to) return;
  dispatch({ type: 'bond-atoms', aId: from.id, bId: to.id });
});

viewer.onUserInput(() => autoRotate.noteActivity());

// ---------- modes: one screen at a time, plus focus mode ----------

const modes = new Modes({
  read: () => null,
  write: (state) => {
    void window.moleql.prefs.set(PREF_MODE, { mode: state.mode }).catch(() => {
      toast('could not save the current mode', 'warning');
    });
  },
});

const modeTabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.mode-tab[data-mode]'));

function renderMode(): void {
  const active = modes.mode;
  const onStage = isStageMode(active);

  for (const [id, surface] of Object.entries(modeSurfaces) as Array<[ModeId, HTMLElement | null]>) {
    if (surface) surface.hidden = id !== active;
  }
  // The stage stays mounted in screen modes — NGL owns a WebGL context that
  // must not be torn down — but a hidden stage costs nothing to keep.
  elements.stage.hidden = !onStage;

  for (const tab of modeTabs) {
    if (tab.dataset.mode === active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }

  const focused = modes.focusMode;
  document.body.classList.toggle('focus-mode', focused);
  elements.focusToggle.setAttribute('aria-pressed', String(focused));
  elements.focusExit.hidden = !focused;
  // The stage changed shape, and NGL only re-reads its canvas size on a window
  // resize — which this is not.
  if (onStage) viewer.resize();
}

function setMode(mode: ModeId): void {
  modes.setMode(mode);
  renderMode();
  autoRotate.noteActivity();
  editHintShown = false;
  // Entering the analyze surface is what makes stereo "looked at". A repeat
  // entry for the same structure is a cache hit inside the controller.
  if (mode === 'analyze') controller.requestStereo();
  // The library screen re-reads the store on entry so it is never stale.
  if (mode === 'library') void libraryView.refresh();
  // Arriving at a search screen with the cursor anywhere else wastes a click.
  if (mode === 'search') searchView.focus();
}

for (const tab of modeTabs) {
  const id = tab.dataset.mode as ModeId | undefined;
  if (!id || !(id in modeSurfaces)) continue;
  tab.addEventListener('click', () => setMode(id));
}

function setFocusMode(on: boolean): void {
  if (on) {
    // Focus mode is "the molecule and nothing else", and the property panel is
    // a full-height slide-over. Leaving it open would defeat the point.
    controller.setPanelOpen(false);
  }
  modes.setFocusMode(on);
  renderMode();
  autoRotate.noteActivity();
  (on ? elements.focusExit : elements.focusToggle).focus();
}

elements.focusToggle.addEventListener('click', () => setFocusMode(true));
elements.focusExit.addEventListener('click', () => setFocusMode(false));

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
    return;
  }

  // Digits jump between modes, in nav order.
  if (!meta && /^[1-7]$/.test(event.key)) {
    const target = MODE_IDS[Number(event.key) - 1];
    if (target) {
      event.preventDefault();
      setMode(target);
    }
    return;
  }

  // `G` for gestures, alongside `F` for focus. The stage button is the
  // discoverable path; this is the one you keep.
  if (!meta && event.key.toLowerCase() === 'g') {
    event.preventDefault();
    toggleGestures();
    return;
  }

  // Focus mode: `F` to enter, and Escape to leave — checked before the panel so
  // Escape always resolves the most enclosing thing first.
  if (!meta && event.key.toLowerCase() === 'f') {
    event.preventDefault();
    setFocusMode(!modes.focusMode);
    return;
  }
  if (event.key === 'Escape') {
    if (modes.focusMode) {
      event.preventDefault();
      setFocusMode(false);
      return;
    }
    if (!elements.panel.hidden) {
      event.preventDefault();
      controller.setPanelOpen(false);
      elements.panelToggle.focus();
      return;
    }
    // A screen mode is a place you went; Escape brings you back to the stage.
    if (!isStageMode(modes.mode)) {
      event.preventDefault();
      setMode('view');
    }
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

elements.overlayLonePairs.addEventListener('change', () => {
  overlays.toggle('lonePairs');
  void window.moleql.prefs
    .set(PREF_OVERLAYS, overlays.state)
    .catch(() => toast('could not save overlay setting', 'warning'));
  controller.overlayChanged('lonePairs');
});

// ---------- representation select ----------

elements.representationSelect.addEventListener('change', () => {
  const mode = toRepresentation(elements.representationSelect.value);
  viewer.setRepresentation(mode);
  void window.moleql.prefs
    .set(PREF_REPRESENTATION, mode)
    .catch(() => toast('could not save representation setting', 'warning'));
});

// ---------- loading compounds ----------

/**
 * Loads a compound by SMILES, where hydrogens are implied by the notation
 * rather than placed by the user. Replaces the built structure, so the builder
 * starts clean rather than leaving a graph on screen that no longer matches
 * the geometry.
 */
function loadCompound(smiles: string): void {
  autoRotate.noteActivity();
  workspace = initialWorkspace();
  palette.render(workspace);
  void controller
    .loadSmiles(smiles)
    .then(() => viewer.autoView())
    .catch((cause: unknown) => toast(`could not load that compound: ${String(cause)}`));
}

// ---------- welcome: the first-run onramp ----------

const welcomeView = new WelcomeView(elements.welcome, PRESETS, {
  onPreset: (smiles) => loadCompound(smiles),
  onBuild: () => setMode('build'),
  onLibrary: () => setMode('library'),
  onDismiss: () => {
    void window.moleql.prefs.set(PREF_WELCOME_DISMISSED, true).catch(() => {
      // Failing to record the dismissal only means the screen shows again next
      // launch; not worth interrupting the user's first minute for.
    });
  },
});

// ---------- library view ----------

const libraryView = new LibraryView(elements.libraryContainer, {
  onLoad: (graph: StoredGraph) => {
    autoRotate.noteActivity();
    workspace = initialWorkspace();
    workspace = { ...workspace, graph };
    palette.render(workspace);
    controller.setGraph(graph);
    toast('Molecule loaded from library', 'success');
    syncSaveable();
  },
  onLoadSmiles: (smiles: string) => {
    // Saved as a compound rather than as a graph: reload it the same way a
    // preset loads, and put it where it can be seen.
    loadCompound(smiles);
    setMode('view');
    toast('Molecule loaded from library', 'success');
  },
  onError: (message: string) => toast(message, 'error'),
  onBuild: () => setMode('build'),
  onSearch: () => setMode('search'),
});

/**
 * Tells the library what Save would store right now.
 *
 * A built molecule saves its graph, atom for atom. A preset or a search result
 * has no graph behind it, so it saves the structure it was loaded from — which
 * is the whole reason the stored format grew a SMILES field.
 */
function syncSaveable(): void {
  const { analysis, identity } = controller.state;
  const built = workspace.graph.atoms.length > 0;
  libraryView.setCurrent({
    graph: workspace.graph,
    canonicalSmiles: built ? null : (analysis?.canonicalSmiles ?? null),
    suggestedName: built ? null : (identity?.title ?? null),
  });
}

// ---------- search screen ----------

const searchView = new SearchView(elements.formulaSearchContainer, PRESETS, {
  onSelect: (smiles: string) => {
    loadCompound(smiles);
    // The compound loads onto the stage; a full screen would hide the result.
    setMode('view');
  },
  onError: (message: string) => toast(message, 'error'),
});

// The formula tab keeps the existing isomer switcher, which owns its own state
// from the container it is handed.
new IsomerSwitcher(searchView.formulaPanel, {
  onSelect: (smiles: string) => {
    loadCompound(smiles);
    setMode('view');
  },
  onError: (message: string) => toast(message, 'error'),
  classify: async (smiles: string) => {
    // Relative to the molecule on the stage. No structure, no comparison.
    const current = controller.state.analysis?.canonicalSmiles;
    if (!current) return null;
    const result = await window.moleql.chem.stereo({ smiles, addHs: true, compareTo: current });
    return result.ok ? result.value.relation : null;
  },
});

// ---------- help screen ----------

new HelpView(required<HTMLElement>('help-content'), {
  onReplayTutorial: () => replayGestureTutorial(),
  onOpenSettings: () => setMode('settings'),
  onCopyMetrics: () => {
    const json = JSON.stringify(metrics.snapshot(), null, 2);
    void navigator.clipboard
      .writeText(json)
      .then(() => toast('Metrics copied to clipboard', 'success'))
      .catch(() => toast('Could not copy metrics to clipboard', 'error'));
  },
});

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
    // Plain language first: the learner's questions are "does it see me?" and
    // "what is my hand doing?". Raw telemetry rides behind a Settings toggle.
    elements.gestureHud.dataset.state = gestureTrackingState(state);
    const status = gestureStatusText(state);
    elements.gestureHud.textContent = elements.gestureTelemetry.checked
      ? `${status} · ${gestureTelemetryText(state)}`
      : status;
    gestureOnboarding.notePose(state.pose);
  },
  onError: (message) => toast(message, 'warning'),
});

const gestureOnboarding = new GestureOnboarding(elements.gestureOnboarding, {
  onFinish: () => {
    void window.moleql.prefs.set(PREF_GESTURE_ONBOARDED, true).catch(() => {
      // Worst case the tutorial offers itself again next session.
    });
  },
});

/** Set from preferences at boot; first camera start opens the tutorial. */
let gestureOnboarded = false;

/**
 * The single source of truth for whether hand tracking is running.
 *
 * There are now three ways in — the stage button, the `G` key, and the Settings
 * checkbox — and they must not be able to disagree. Every one of them routes
 * through `setGestures` below, and every control re-renders from this.
 */
let gestureState: GestureToggleState = 'off';
/** Why the camera refused, kept on the control that failed rather than in a toast. */
let gestureReason: string | null = null;

function renderGestureControls(): void {
  const view = gestureToggleView(gestureState, gestureReason);
  elements.gestureToggleLabel.textContent = view.label;
  elements.gestureToggle.setAttribute('aria-pressed', String(view.ariaPressed));
  elements.gestureToggle.disabled = view.disabled;
  elements.gestureToggle.title = view.title;
  elements.gestureToggle.setAttribute('aria-label', view.title);

  elements.gestureEnabled.checked = gestureState === 'on';
  elements.gestureEnabled.disabled = gestureState === 'starting';
  elements.gestureStatus.textContent = gestureStatusLine();
}

function gestureStatusLine(): string {
  switch (gestureState) {
    case 'starting':
      return 'Starting the camera…';
    case 'on':
      return 'Camera running. Video never leaves this machine.';
    case 'unavailable':
      return gestureReason ?? 'Hand tracking could not start.';
    default:
      return 'Off. The camera is not in use.';
  }
}

/**
 * Gestures are opt-in per session and never persisted: starting a camera on
 * launch because of a saved preference is a surprise, and the app is fully
 * usable with the camera denied or absent.
 */
function setGestures(on: boolean): void {
  // A second command while the camera is coming up would stop the camera that
  // is still starting.
  if (gestureState === 'starting') return;

  if (!on) {
    gestures.stop();
    gestureState = 'off';
    gestureReason = null;
    elements.cameraPreview.hidden = true;
    elements.gestureHud.hidden = true;
    elements.gestureHud.textContent = '';
    gestureOnboarding.hide();
    renderGestureControls();
    return;
  }

  gestureState = 'starting';
  renderGestureControls();

  void gestures.start().then((result) => {
    if (!result.ok) {
      // Camera denied, no device, or a missing model: report it and stay
      // usable. The button keeps working, because permission can be granted a
      // moment later.
      gestureState = 'unavailable';
      gestureReason = result.error;
      elements.cameraPreview.hidden = true;
      elements.gestureHud.hidden = true;
      toast(result.error, 'warning');
      renderGestureControls();
      return;
    }
    gestureState = 'on';
    gestureReason = null;
    // Only shown once the camera is actually running: a preview pane holding a
    // black rectangle while permission is pending reads as a crash.
    elements.cameraPreview.hidden = false;
    elements.gestureHud.hidden = false;
    renderGestureControls();
    // First time with a live camera: teach the vocabulary, one gesture at a
    // time, against the real tracker. Always skippable, offered once.
    if (!gestureOnboarded) {
      gestureOnboarded = true;
      gestureOnboarding.start();
    }
  }).catch((cause: unknown) => {
    // `start` is contracted to resolve to a Result, but a throw on the way
    // there would strand the state on 'starting' — which now disables the
    // button, the checkbox, and the shortcut all at once. A rejection has to
    // land somewhere that lets the user try again.
    gestureState = 'unavailable';
    gestureReason = cause instanceof Error ? cause.message : String(cause);
    elements.cameraPreview.hidden = true;
    elements.gestureHud.hidden = true;
    toast(`hand tracking could not start: ${gestureReason}`, 'warning');
    renderGestureControls();
  });
}

function toggleGestures(): void {
  const next = nextGestureToggleState(gestureState);
  if (next === gestureState) return;
  setGestures(next === 'starting');
}

/** Turns gestures on if needed, then runs the tutorial against a live camera. */
function replayGestureTutorial(): void {
  if (gestureState === 'on') {
    gestureOnboarding.start();
    return;
  }
  // Clearing the flag is what makes the successful start open the tutorial.
  gestureOnboarded = false;
  setGestures(true);
}

elements.gestureToggle.addEventListener('click', () => toggleGestures());
elements.gestureEnabled.addEventListener('change', () => {
  setGestures(elements.gestureEnabled.checked);
});
elements.gestureReplayTutorial.addEventListener('click', () => replayGestureTutorial());

elements.gestureTelemetry.addEventListener('change', () => {
  void window.moleql.prefs
    .set(PREF_GESTURE_TELEMETRY, elements.gestureTelemetry.checked)
    .catch(() => toast('could not save the telemetry setting', 'warning'));
});

// ---------- settings: data and privacy ----------

elements.welcomeReplay.addEventListener('click', () => {
  void window.moleql.prefs
    .set(PREF_WELCOME_DISMISSED, false)
    .catch(() => toast('could not reset the welcome screen', 'warning'));
  welcomeView.show();
  setMode('view');
});

/**
 * Two-step, like the library's delete: the first click arms, the second
 * clears. Settings are small but they are the user's, and a stray click should
 * not be able to discard them.
 */
elements.settingsReset.addEventListener('click', () => {
  if (elements.settingsReset.dataset.armed !== 'true') {
    elements.settingsReset.dataset.armed = 'true';
    elements.settingsReset.textContent = 'Confirm reset';
    return;
  }
  elements.settingsReset.dataset.armed = 'false';
  elements.settingsReset.textContent = 'Reset all settings';

  void window.moleql.prefs
    .clear()
    .then(() => {
      // Saved molecules are a separate store and are deliberately untouched.
      toast('Settings reset. Saved molecules were left alone.', 'success');
      applyDefaults();
    })
    .catch((cause: unknown) => toast(`could not reset settings: ${String(cause)}`, 'error'));
});

elements.settingsReset.addEventListener('blur', () => {
  elements.settingsReset.dataset.armed = 'false';
  elements.settingsReset.textContent = 'Reset all settings';
});

/**
 * Puts the controls back where a fresh install would have them, so a reset is
 * visible immediately rather than only after a restart.
 */
function applyDefaults(): void {
  elements.autoRotateEnabled.checked = false;
  elements.autoRotateSpeed.value = String(DEFAULT_SPEED_DEG_PER_SEC);
  syncAutoRotate();

  elements.gestureTelemetry.checked = false;
  for (const kind of ['bondAngles', 'vsepr', 'lonePairs'] as const) {
    if (overlays.isOn(kind)) overlays.toggle(kind);
    controller.overlayChanged(kind);
  }
  elements.overlayBondAngles.checked = false;
  elements.overlayVsepr.checked = false;
  elements.overlayLonePairs.checked = false;

  const representation = toRepresentation(undefined);
  elements.representationSelect.value = representation;
  viewer.setRepresentation(representation);

  controller.hydratePins([]);
}

// ---------- boot ----------

async function restorePreferences(): Promise<Record<string, unknown>> {
  let saved: Record<string, unknown>;
  try {
    saved = await window.moleql.prefs.getAll();
  } catch (cause) {
    toast(`could not read saved settings: ${String(cause)}`, 'warning');
    return {};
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
    elements.overlayLonePairs.checked = overlays.isOn('lonePairs');
    controller.overlayChanged('bondAngles');
    controller.overlayChanged('vsepr');
    controller.overlayChanged('lonePairs');
  }

  if (saved[PREF_GESTURE_TELEMETRY] === true) {
    elements.gestureTelemetry.checked = true;
  }
  gestureOnboarded = saved[PREF_GESTURE_ONBOARDED] === true;

  // Restore representation
  const representation = saved[PREF_REPRESENTATION];
  const mode = toRepresentation(representation);
  elements.representationSelect.value = mode;
  viewer.setRepresentation(mode);

  // Restore the last mode. Focus mode is deliberately not restored — see
  // Modes.setFocusMode.
  const modeState = saved[PREF_MODE];
  if (modeState && typeof modeState === 'object') {
    modes.hydrate(modeState as Partial<ModeState>);
  }
  renderMode();
  return saved;
}

async function boot(): Promise<void> {
  elements.cameraPreview.hidden = true;
  elements.gestureHud.hidden = true;
  renderMode();
  palette.render(workspace);
  renderStereoSection(undefined);
  strip.render({ formula: null, name: null, valence: null });
  renderGestureControls();
  syncSaveable();
  const saved = await restorePreferences();
  if (shouldShowWelcome(saved)) welcomeView.show();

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
