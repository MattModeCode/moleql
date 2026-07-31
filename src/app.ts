/**
 * The controller: turns builder edits into chemistry, and chemistry into what
 * the user sees.
 *
 * Everything the PRD calls a hard architectural rule is enforced here rather
 * than trusted to callers:
 *
 * - **Lazy generation.** A conformer solve happens when a structure is about to
 *   be looked at; descriptors happen when the detail panel is actually open;
 *   PubChem is asked once per distinct structure. A closed panel computes
 *   nothing.
 * - **Cache, don't precompute.** Results are keyed by canonical SMILES, so
 *   returning to a structure is instant and building A -> B -> A costs one
 *   solve, not two.
 * - **Invalid is a normal state.** A valence-illegal structure keeps the last
 *   good geometry on screen and shows RDKit's reason. It never clears the view
 *   and never throws.
 *
 * Ports are injected so the whole controller is testable without Electron, NGL,
 * a webcam, or a network.
 */

import type { MoleculeGraph } from './builder/graph';
import { toMolBlock } from './builder/molblock';
import type { OverlayKind } from './overlays/overlay-state';
import type {
  Analysis,
  BondAngles,
  ComputedDescriptors,
  Conformer,
  Identity,
  Predictions,
  Result,
  StereoInfo,
  StructureInput,
  VseprShapes,
} from './shared/protocol';

export interface StripViewState {
  formula: string | null;
  name: string | null;
  valence: { valid: boolean; reason: string | null } | null;
  busy?: boolean;
  status?: string | null;
}

export interface PanelViewState {
  open: boolean;
  descriptors: ComputedDescriptors | null;
  /** `null` means PubChem has no such compound; `undefined` means not asked yet. */
  identity: Identity | null | undefined;
  analysis: Analysis | null;
  error: string | null;
  pinned: readonly string[];
  /**
   * Modelled values for the estimated tier. `undefined` means not asked yet;
   * the model's own refusal arrives as a `Predictions` whose estimate is
   * `applicable: false`, which the panel must render as a refusal rather than
   * as a missing value.
   */
  predictions: Predictions | null | undefined;
}

export interface ChemPort {
  analyze(input: StructureInput): Promise<Result<Analysis>>;
  conformer(input: StructureInput): Promise<Result<Conformer>>;
  descriptors(input: StructureInput): Promise<Result<ComputedDescriptors>>;
  angles(input: StructureInput): Promise<Result<BondAngles>>;
  vsepr(input: StructureInput): Promise<Result<VseprShapes>>;
  predict(input: StructureInput): Promise<Result<Predictions>>;
  /** Optional so tests that never touch stereo need no fake for it. */
  stereo?(input: StructureInput & { compareTo?: string }): Promise<Result<StereoInfo>>;
}

/** What an overlay hands the viewer once it has been computed. */
export type OverlayData =
  | { kind: 'bondAngles'; value: BondAngles | null }
  | { kind: 'vsepr'; value: VseprShapes | null }
  /** Same payload as `vsepr`: lone-pair counts are part of that verdict. */
  | { kind: 'lonePairs'; value: VseprShapes | null };

export interface ControllerPorts {
  chem: ChemPort;
  identify(smiles: string): Promise<Result<Identity | null>>;
  /** Hands a 3D MOL block to the viewer. */
  showStructure(molblock: string): Promise<void>;
  clearStructure(): void;
  renderStrip(state: StripViewState): void;
  renderPanel(state: PanelViewState): void;
  savePins?(keys: readonly string[]): void;
  /**
   * Whether an overlay is currently on. The controller asks before computing,
   * which is how "an overlay that is off is not computed" stops being a
   * convention and becomes a guarantee.
   */
  overlayEnabled?(kind: OverlayKind): boolean;
  renderOverlay?(data: OverlayData): void;
  /**
   * Whether the stereochemistry surface is on screen. Same contract as
   * overlayEnabled: the controller asks before computing, so a hidden
   * analyze mode computes nothing.
   */
  stereoEnabled?(): boolean;
  /** `undefined` = not asked yet, `null` = asked and failed. */
  renderStereo?(stereo: StereoInfo | null | undefined): void;
  /** Session instrumentation. Absent in tests that do not care. */
  metrics?: {
    recordConformerSolve(): void;
    recordStructureViewed(canonicalSmiles: string | null): void;
  };
  /** Injected so tests drive the clock instead of waiting on it. */
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (handle: number) => void;
  /** Debounce between the last edit and a solve. */
  debounceMs?: number;
}

interface CacheEntry {
  conformer?: Conformer;
  descriptors?: ComputedDescriptors;
  /** Present once asked; `null` records that PubChem does not know it. */
  identity?: Identity | null;
  bondAngles?: BondAngles;
  vsepr?: VseprShapes;
  predictions?: Predictions;
  stereo?: StereoInfo;
}

/**
 * Long enough that placing three atoms in quick succession solves once, short
 * enough that the geometry appears to follow the edit. A solve costs 0.4-5.5 ms
 * (Phase 1 spike), so this is about not flickering, not about cost.
 */
const DEFAULT_DEBOUNCE_MS = 180;
const CACHE_LIMIT = 200;

export class MoleculeController {
  private graph: MoleculeGraph | null = null;
  private analysis: Analysis | null = null;
  private identity: Identity | null | undefined = undefined;
  private descriptors: ComputedDescriptors | null = null;
  private panelOpen = false;
  private error: string | null = null;
  private pinned: readonly string[] = [];
  private predictions: Predictions | null | undefined = undefined;
  private busy = false;
  /** Per-overlay request latch, keyed the same way descriptors are. */
  private readonly overlayRequestedFor: Record<OverlayKind, string | null> = {
    bondAngles: null,
    vsepr: null,
    lonePairs: null,
  };
  private predictionsRequestedFor: string | null = null;
  private stereo: StereoInfo | null | undefined = undefined;
  private stereoRequestedFor: string | null = null;
  /** Whether a structure has ever been shown, so we know not to clear on invalid. */
  private displayed = false;
  private descriptorsRequestedFor: string | null = null;

  private readonly cache = new Map<string, CacheEntry>();
  /** Bumped on every edit; stale async replies check it and drop themselves. */
  private generation = 0;
  private debounceHandle: number | null = null;

  constructor(private readonly ports: ControllerPorts) {}

  /** Restores pinned rows from persisted preferences. */
  hydratePins(keys: readonly string[]): void {
    this.pinned = [...keys];
    this.renderPanel();
  }

  /** Called on every builder edit. Debounced, so a burst of placements is one solve. */
  setGraph(graph: MoleculeGraph): void {
    this.graph = graph;
    this.generation += 1;
    const setTimer = this.ports.setTimer ?? ((fn, ms) => setTimeout(fn, ms) as unknown as number);
    const clearTimer = this.ports.clearTimer ?? ((handle) => clearTimeout(handle));
    if (this.debounceHandle !== null) clearTimer(this.debounceHandle);
    this.debounceHandle = setTimer(() => {
      this.debounceHandle = null;
      void this.refresh();
    }, this.ports.debounceMs ?? DEFAULT_DEBOUNCE_MS);
  }

  /** Loads a preset by SMILES, bypassing the builder. Hydrogens are implied here. */
  async loadSmiles(smiles: string): Promise<void> {
    this.graph = null;
    this.generation += 1;
    await this.refreshFrom({ smiles, addHs: true }, this.generation);
  }

  setPanelOpen(open: boolean): void {
    this.panelOpen = open;
    if (!open) {
      // Reset the request latches so reopening a panel whose structure changed
      // while it was closed asks again — but nothing is computed until then.
      this.descriptorsRequestedFor = null;
      this.predictionsRequestedFor = null;
    }
    this.renderPanel();
  }

  /**
   * Called by the panel when it is open and has no descriptors. Guarded so a
   * re-render cannot turn into a second computation.
   */
  requestDescriptors(): void {
    const key = this.analysis?.canonicalSmiles;
    // The panel gates laziness, but pins are the other legitimate audience:
    // a pinned value is on the stage, so it is being looked at even with the
    // panel shut. No pins and no panel means no computation.
    if ((!this.panelOpen && this.pinned.length === 0) || !key || !this.analysis?.valid) return;
    if (this.descriptorsRequestedFor === key) return;
    this.descriptorsRequestedFor = key;

    const cached = this.cache.get(key)?.descriptors;
    if (cached) {
      this.descriptors = cached;
      this.renderPanel();
      return;
    }
    const generation = this.generation;
    void this.ports.chem.descriptors(this.currentInput()).then((result) => {
      if (generation !== this.generation) return;
      if (!result.ok) {
        this.error = result.error;
        this.renderPanel();
        return;
      }
      this.remember(key, { descriptors: result.value });
      this.descriptors = result.value;
      this.error = null;
      this.renderPanel();
    });
  }

  /**
   * Computes an overlay, but only if it is switched on.
   *
   * This is the enforcement point for the PRD's rule that a disabled overlay is
   * not merely hidden but never calculated. Callers may invoke this freely — on
   * a toggle, on a new structure, on a re-render — and it stays free until
   * somebody actually wants to see the answer.
   */
  requestOverlay(kind: OverlayKind): void {
    const key = this.analysis?.canonicalSmiles;
    if (!this.ports.overlayEnabled?.(kind)) return;
    if (!key || !this.analysis?.valid) return;
    if (this.overlayRequestedFor[kind] === key) return;
    this.overlayRequestedFor[kind] = key;

    const entry = this.cache.get(key);
    // Lone pairs come out of the VSEPR verdict, so they share its cache slot.
    // Switching both on costs one call, and switching one on after the other is
    // free.
    const cached = kind === 'bondAngles' ? entry?.bondAngles : entry?.vsepr;
    if (cached) {
      this.emitOverlay(kind, cached);
      return;
    }

    // Both overlays answer with atom indices, so both are asked about the
    // geometry on screen. Bond angles additionally *require* a conformer —
    // they are measured, never embedded.
    const input = this.geometryInput();

    const generation = this.generation;
    const pending =
      kind === 'bondAngles' ? this.ports.chem.angles(input) : this.ports.chem.vsepr(input);

    void pending.then((result) => {
      if (generation !== this.generation) return;
      if (!result.ok) {
        // An overlay that cannot be computed must not take the molecule off
        // screen. Report it and leave the structure alone.
        this.overlayRequestedFor[kind] = null;
        this.error = result.error;
        this.renderPanel();
        return;
      }
      if (kind === 'bondAngles') {
        this.remember(key, { bondAngles: result.value as BondAngles });
      } else {
        this.remember(key, { vsepr: result.value as VseprShapes });
      }
      this.emitOverlay(kind, result.value);
      // The other reader of this verdict may be waiting on the same call.
      const twin: OverlayKind = kind === 'vsepr' ? 'lonePairs' : 'vsepr';
      if (kind !== 'bondAngles' && this.ports.overlayEnabled?.(twin)) {
        this.overlayRequestedFor[twin] = key;
        this.emitOverlay(twin, result.value);
      }
    });
  }

  /**
   * Called when the user flips an overlay. Turning one off clears what is drawn
   * without discarding the cached result, so turning it back on is free.
   */
  overlayChanged(kind: OverlayKind): void {
    if (this.ports.overlayEnabled?.(kind)) {
      this.requestOverlay(kind);
      return;
    }
    this.overlayRequestedFor[kind] = null;
    this.emitOverlay(kind, null);
  }

  /**
   * Fetches the modelled values for the estimated tier. Same latch and cache
   * discipline as descriptors: a closed panel predicts nothing.
   */
  requestPredictions(): void {
    const key = this.analysis?.canonicalSmiles;
    if (!this.panelOpen || !key || !this.analysis?.valid) return;
    if (this.predictionsRequestedFor === key) return;
    this.predictionsRequestedFor = key;

    const cached = this.cache.get(key)?.predictions;
    if (cached) {
      this.predictions = cached;
      this.renderPanel();
      return;
    }
    const generation = this.generation;
    void this.ports.chem.predict(this.currentInput()).then((result) => {
      if (generation !== this.generation) return;
      if (!result.ok) {
        // A failed prediction leaves the tier empty rather than guessing.
        this.predictionsRequestedFor = null;
        this.predictions = null;
        this.renderPanel();
        return;
      }
      this.remember(key, { predictions: result.value });
      this.predictions = result.value;
      this.renderPanel();
    });
  }

  /**
   * Stereochemistry for the analyze surface. Same laziness contract as the
   * overlays: nothing is computed while the surface is hidden, a repeat
   * request for the same structure is a cache hit, and a stale reply drops
   * itself by generation.
   */
  requestStereo(): void {
    const key = this.analysis?.canonicalSmiles;
    if (!(this.ports.stereoEnabled?.() ?? false)) return;
    if (!key || !this.analysis?.valid || !this.ports.chem.stereo) return;
    if (this.stereoRequestedFor === key) return;
    this.stereoRequestedFor = key;

    const cached = this.cache.get(key)?.stereo;
    if (cached) {
      this.stereo = cached;
      this.ports.renderStereo?.(this.stereo);
      return;
    }
    const generation = this.generation;
    void this.ports.chem.stereo(this.geometryInput()).then((result) => {
      if (generation !== this.generation) return;
      if (!result.ok) {
        // A failed analysis is shown as a failure, and the latch clears so a
        // retry is possible once the sidecar recovers.
        this.stereoRequestedFor = null;
        this.stereo = null;
        this.ports.renderStereo?.(this.stereo);
        return;
      }
      this.remember(key, { stereo: result.value });
      this.stereo = result.value;
      this.ports.renderStereo?.(this.stereo);
    });
  }

  private emitOverlay(kind: OverlayKind, value: BondAngles | VseprShapes | null): void {
    if (kind === 'bondAngles') {
      this.ports.renderOverlay?.({ kind: 'bondAngles', value: value as BondAngles | null });
      return;
    }
    this.ports.renderOverlay?.({ kind, value: value as VseprShapes | null });
  }

  togglePin(key: string): void {
    this.pinned = this.pinned.includes(key)
      ? this.pinned.filter((entry) => entry !== key)
      : [...this.pinned, key];
    this.ports.savePins?.(this.pinned);
    this.renderPanel();
  }

  /** Exposed for tests and for the always-on strip's pinned overlay. */
  get state(): {
    analysis: Analysis | null;
    identity: Identity | null | undefined;
    descriptors: ComputedDescriptors | null;
    pinned: readonly string[];
  } {
    return {
      analysis: this.analysis,
      identity: this.identity,
      descriptors: this.descriptors,
      pinned: this.pinned,
    };
  }

  /**
   * The structure to ask about when the answer comes back as atom indices.
   *
   * VSEPR centres and chiral centres are positions in an atom list, and the
   * only atom list the user can see is the conformer the viewer drew. A preset
   * loads from its own SMILES while `currentInput` prefers RDKit's canonical
   * one, and those two orderings are not the same: asking with the canonical
   * form returned indices that, read against the drawn molecule, put glucose's
   * chiral centres on three of its oxygens. So indexed questions are asked
   * about the drawn geometry, and fall back to the canonical form only when
   * nothing has been solved yet.
   */
  private geometryInput(): StructureInput {
    const key = this.analysis?.canonicalSmiles;
    const conformer = key ? this.cache.get(key)?.conformer : undefined;
    if (conformer) return { molblock: conformer.molblock, addHs: false };
    return this.currentInput();
  }

  private currentInput(): StructureInput {
    // Prefer the canonical SMILES for preset-loaded structures: it is smaller,
    // and it is the same key the cache uses, so a hit and a request cannot
    // disagree. A built graph always re-serializes, because its explicit atoms
    // are the whole point.
    const smiles = this.analysis?.canonicalSmiles;
    if (this.graph) return { molblock: toMolBlock(this.graph), addHs: false };
    if (smiles) return { smiles, addHs: true };
    return {};
  }

  private async refresh(): Promise<void> {
    const graph = this.graph;
    const generation = this.generation;
    if (!graph || graph.atoms.length === 0) {
      this.resetToEmpty();
      return;
    }

    let input: StructureInput;
    try {
      input = { molblock: toMolBlock(graph), addHs: false };
    } catch (cause) {
      // Only a structure too large for the V2000 format lands here.
      this.error = cause instanceof Error ? cause.message : String(cause);
      this.renderStrip();
      this.renderPanel();
      return;
    }
    await this.refreshFrom(input, generation);
  }

  private async refreshFrom(input: StructureInput, generation: number): Promise<void> {
    this.busy = true;
    this.renderStrip();

    const analyzed = await this.ports.chem.analyze(input);
    if (generation !== this.generation) return;
    this.busy = false;

    if (!analyzed.ok) {
      // A dead sidecar must not look like a chemistry verdict.
      this.error = analyzed.error;
      this.renderStrip();
      this.renderPanel();
      return;
    }

    this.analysis = analyzed.value;
    this.error = null;
    const key = analyzed.value.canonicalSmiles;

    // A new structure invalidates the identity and descriptors on screen, and
    // nothing is recomputed until something needs it again.
    const entry = key ? this.cache.get(key) : undefined;
    this.identity = entry && 'identity' in entry ? entry.identity : undefined;
    this.descriptors = entry?.descriptors ?? null;
    this.predictions = entry?.predictions;
    this.stereo = entry?.stereo;
    this.descriptorsRequestedFor = null;
    this.predictionsRequestedFor = null;
    this.stereoRequestedFor = null;
    this.ports.renderStereo?.(this.stereo);
    this.overlayRequestedFor.bondAngles = null;
    this.overlayRequestedFor.vsepr = null;
    this.overlayRequestedFor.lonePairs = null;
    this.renderStrip();
    this.renderPanel();

    if (!analyzed.value.valid) {
      // Keep the last good geometry on screen. Clearing the viewport would
      // punish a half-finished edit; the strip already says what is wrong.
      return;
    }

    await this.showGeometry(input, key, generation);
    if (generation !== this.generation) return;
    if (this.panelOpen) {
      this.requestDescriptors();
      this.requestPredictions();
    }
    // All of these are no-ops unless their surface is switched on.
    this.requestOverlay('bondAngles');
    this.requestOverlay('vsepr');
    this.requestOverlay('lonePairs');
    this.requestStereo();
    if (key) void this.identifyOnce(key, generation);
  }

  private async showGeometry(
    input: StructureInput,
    key: string | null,
    generation: number,
  ): Promise<void> {
    const cached = key ? this.cache.get(key)?.conformer : undefined;
    if (cached) {
      // A cache hit is the outcome the lazy-generation rule exists to produce,
      // so it deliberately does not count as a solve.
      await this.display(cached.molblock, key);
      return;
    }

    this.busy = true;
    this.renderStrip();
    const solved = await this.ports.chem.conformer(input);
    if (generation !== this.generation) return;
    this.busy = false;
    this.ports.metrics?.recordConformerSolve();

    if (!solved.ok) {
      this.error = solved.error;
      this.renderStrip();
      this.renderPanel();
      return;
    }
    if (key) this.remember(key, { conformer: solved.value });
    await this.display(solved.value.molblock, key);
    this.renderStrip();
  }

  private async display(molblock: string, key: string | null): Promise<void> {
    try {
      await this.ports.showStructure(molblock);
      this.displayed = true;
      this.ports.metrics?.recordStructureViewed(key);
    } catch (cause) {
      this.error = `could not render the structure: ${
        cause instanceof Error ? cause.message : String(cause)
      }`;
      this.renderPanel();
    }
  }

  /** One PubChem call per distinct structure, ever. Failure is not fatal. */
  private async identifyOnce(key: string, generation: number): Promise<void> {
    const entry = this.cache.get(key);
    if (entry && 'identity' in entry) {
      this.identity = entry.identity;
      this.renderStrip();
      this.renderPanel();
      return;
    }
    this.renderStrip('identifying…');
    const found = await this.ports.identify(key);
    if (generation !== this.generation) return;
    if (!found.ok) {
      // Offline is expected and the app stays fully usable: not knowing a
      // compound's name does not affect the chemistry already computed.
      this.error = found.error;
      this.renderStrip();
      this.renderPanel();
      return;
    }
    const confirmed = this.confirmIdentity(found.value);
    this.remember(key, { identity: confirmed });
    this.identity = confirmed;
    this.renderStrip();
    this.renderPanel();
  }

  /**
   * PubChem normalizes hydrogens away before matching, so a half-built water
   * (one O, one H — a hydroxyl radical) comes back as "Water", CID 962. Naming a
   * structure the user has not finished building is exactly the kind of
   * confident-wrong answer the PRD forbids, so an identity is only accepted when
   * its formula matches the formula we computed ourselves.
   */
  private confirmIdentity(identity: Identity | null): Identity | null {
    if (identity === null) return null;
    const ours = this.analysis?.formula;
    const theirs = identity.formula;
    if (!ours || !theirs) return identity;
    return ours.replace(/\s+/g, '') === theirs.replace(/\s+/g, '') ? identity : null;
  }

  private remember(key: string, patch: CacheEntry): void {
    if (!this.cache.has(key) && this.cache.size >= CACHE_LIMIT) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(key, { ...this.cache.get(key), ...patch });
  }

  private resetToEmpty(): void {
    this.analysis = null;
    this.identity = undefined;
    this.descriptors = null;
    this.error = null;
    this.busy = false;
    this.descriptorsRequestedFor = null;
    this.predictionsRequestedFor = null;
    this.predictions = undefined;
    this.overlayRequestedFor.bondAngles = null;
    this.overlayRequestedFor.vsepr = null;
    this.overlayRequestedFor.lonePairs = null;
    this.emitOverlay('bondAngles', null);
    this.emitOverlay('vsepr', null);
    this.emitOverlay('lonePairs', null);
    if (this.displayed) {
      this.ports.clearStructure();
      this.displayed = false;
    }
    this.renderStrip();
    this.renderPanel();
  }

  private renderStrip(status: string | null = null): void {
    this.ports.renderStrip({
      formula: this.analysis?.formula ?? null,
      name: this.identity?.title ?? null,
      valence: this.analysis ? { valid: this.analysis.valid, reason: this.analysis.reason } : null,
      busy: this.busy,
      status: status ?? this.error,
    });
  }

  private renderPanel(): void {
    this.ports.renderPanel({
      open: this.panelOpen,
      descriptors: this.descriptors,
      identity: this.identity,
      analysis: this.analysis,
      error: this.error,
      pinned: this.pinned,
      predictions: this.predictions,
    });
  }
}
