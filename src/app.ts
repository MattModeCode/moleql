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
import type {
  Analysis,
  ComputedDescriptors,
  Conformer,
  Identity,
  Result,
  StructureInput,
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
}

export interface ChemPort {
  analyze(input: StructureInput): Promise<Result<Analysis>>;
  conformer(input: StructureInput): Promise<Result<Conformer>>;
  descriptors(input: StructureInput): Promise<Result<ComputedDescriptors>>;
}

export interface ControllerPorts {
  chem: ChemPort;
  identify(smiles: string): Promise<Result<Identity | null>>;
  /** Hands a 3D MOL block to the viewer. */
  showStructure(molblock: string): Promise<void>;
  clearStructure(): void;
  renderStrip(state: StripViewState): void;
  renderPanel(state: PanelViewState): void;
  savePins?(keys: readonly string[]): void;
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
  private busy = false;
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
      // Reset the request latch so reopening a panel whose structure changed
      // while it was closed asks again — but nothing is computed until then.
      this.descriptorsRequestedFor = null;
    }
    this.renderPanel();
  }

  /**
   * Called by the panel when it is open and has no descriptors. Guarded so a
   * re-render cannot turn into a second computation.
   */
  requestDescriptors(): void {
    const key = this.analysis?.canonicalSmiles;
    if (!this.panelOpen || !key || !this.analysis?.valid) return;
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
    this.descriptorsRequestedFor = null;
    this.renderStrip();
    this.renderPanel();

    if (!analyzed.value.valid) {
      // Keep the last good geometry on screen. Clearing the viewport would
      // punish a half-finished edit; the strip already says what is wrong.
      return;
    }

    await this.showGeometry(input, key, generation);
    if (generation !== this.generation) return;
    if (this.panelOpen) this.requestDescriptors();
    if (key) void this.identifyOnce(key, generation);
  }

  private async showGeometry(
    input: StructureInput,
    key: string | null,
    generation: number,
  ): Promise<void> {
    const cached = key ? this.cache.get(key)?.conformer : undefined;
    if (cached) {
      await this.display(cached.molblock);
      return;
    }

    this.busy = true;
    this.renderStrip();
    const solved = await this.ports.chem.conformer(input);
    if (generation !== this.generation) return;
    this.busy = false;

    if (!solved.ok) {
      this.error = solved.error;
      this.renderStrip();
      this.renderPanel();
      return;
    }
    if (key) this.remember(key, { conformer: solved.value });
    await this.display(solved.value.molblock);
    this.renderStrip();
  }

  private async display(molblock: string): Promise<void> {
    try {
      await this.ports.showStructure(molblock);
      this.displayed = true;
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
    });
  }
}
