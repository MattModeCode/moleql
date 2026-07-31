/**
 * The renderer <-> main <-> sidecar contract.
 *
 * This is the narrow, versioned seam the PRD calls for: the renderer sends a
 * structure (a built molecular graph as a MOL block, or a SMILES for presets)
 * and gets back geometry, a valence verdict, or descriptors. Nothing else
 * crosses. Keeping it this thin is what would let a future RDKit.js with 3D
 * embedding delete the Python process without touching the UI.
 *
 * The Python side emits exactly these key names, so there is no snake_case
 * translation layer to drift out of sync.
 */

export const PROTOCOL_VERSION = 2;

/** Ops the sidecar answers. There is deliberately no batch op. */
export type SidecarOp =
  | 'ping'
  | 'analyze'
  | 'conformer'
  | 'descriptors'
  | 'angles'
  | 'vsepr'
  | 'stereo'
  | 'predict';

/**
 * A structure, in whichever form the caller has.
 *
 * `molblock` comes from the builder, where the user placed every atom
 * explicitly. `smiles` comes from presets and from PubChem round-trips.
 */
export interface StructureInput {
  molblock?: string;
  smiles?: string;
  /**
   * Fill in hydrogens the notation implies. True for SMILES presets ("O" is
   * water); false for the builder, where an oxygen the user dropped alone is
   * atomic oxygen and must not silently become water.
   */
  addHs?: boolean;
}

/** Cheap, graph-only facts. No conformer, no force field, no network. */
export interface Analysis {
  /** Valence-legal, which is the only thing "stable" means in this MVP. */
  valid: boolean;
  /** Human-readable reason when invalid — the teaching moment, per the PRD. */
  reason: string | null;
  problemType: string | null;
  formula: string;
  /** Null when the structure is too broken to canonicalize. */
  canonicalSmiles: string | null;
  molecularWeight: number;
  atomCount: number;
  bondCount: number;
}

/** 3D coordinates, produced only when someone is going to look at them. */
export interface Conformer {
  molblock: string;
  atoms: number;
  /** MMFF94 where parameterized, UFF otherwise. Surfaced for honesty. */
  forcefield: string;
  /** Disconnected pieces, each embedded and then separated. */
  fragments: number;
}

/**
 * Exact calculations only. Anything modelled or predicted belongs in the
 * estimated tier of the property panel, never here.
 */
export interface ComputedDescriptors {
  formula: string;
  molecularWeight: number;
  logp: number;
  tpsa: number;
  hDonors: number;
  hAcceptors: number;
  rotatableBonds: number;
  formalCharge: number;
  aromaticRings: number;
  heavyAtoms: number;
}

/** What PubChem gives back for a structure. Retrieved, never computed. */
export interface Identity {
  cid: number;
  title: string | null;
  iupacName: string | null;
  formula: string | null;
  molecularWeight: number | null;
  synonyms: string[];
  /** Attribution is part of the honesty contract, so the URL travels too. */
  sourceUrl: string;
}

export interface SidecarInfo {
  rdkitVersion: string;
  protocolVersion: number;
}

/**
 * One measured bond angle, in degrees, read off an existing 3D conformer.
 * `center` is the vertex; `a` and `b` are its two bonded neighbours. Indices
 * are into the conformer's atom list.
 */
export interface BondAngle {
  center: number;
  a: number;
  b: number;
  degrees: number;
}

export interface BondAngles {
  angles: readonly BondAngle[];
}

/** The standard VSEPR shape names, plus the refusal. */
export type VseprShape =
  | 'linear'
  | 'bent'
  | 'trigonal planar'
  | 'trigonal pyramidal'
  | 'tetrahedral'
  | 'trigonal bipyramidal'
  | 'seesaw'
  | 'T-shaped'
  | 'octahedral'
  | 'square pyramidal'
  | 'square planar';

/**
 * A VSEPR verdict for one centre atom.
 *
 * `applicable: false` is a first-class answer, not an error. VSEPR is the wrong
 * theory for transition metals and misleading for aromatic heteroatoms whose
 * lone pairs are delocalized, and a confident wrong shape in a teaching tool is
 * worse than no shape at all.
 */
export interface VseprCentre {
  atomIndex: number;
  symbol: string;
  applicable: boolean;
  /** Present only when `applicable`. */
  shape: VseprShape | null;
  /** Present only when `applicable`. */
  stericNumber: number | null;
  bondedAtoms: number;
  lonePairs: number | null;
  /** Present only when not `applicable`: why the model declines. */
  reason: string | null;
}

export interface VseprShapes {
  centres: readonly VseprCentre[];
}

/** One tetrahedral stereocentre with its CIP descriptor. */
export interface ChiralCentre {
  atomIndex: number;
  label: string;
}

/** One stereogenic double bond. */
export interface DoubleBondStereo {
  bondIndex: number;
  label: 'E' | 'Z';
}

/**
 * How two structures are related. `identical` and `unrelated` are both real
 * answers — two compounds sharing a formula are not automatically isomers of
 * any interesting kind.
 */
export type IsomerRelation =
  | 'identical'
  | 'constitutional'
  | 'enantiomers'
  | 'diastereomers'
  | 'unrelated';

/**
 * Stereochemistry for one structure, and optionally its relationship to a
 * second one passed as `compareTo`.
 */
export interface StereoInfo {
  inchi: string;
  inchiKey: string;
  /** The InChI layers the comparison relies on. Null when a layer is absent. */
  layers: {
    connectivity: string | null;
    tetrahedral: string | null;
    mirror: string | null;
    stereo: string | null;
  };
  /** Connectivity-only SMILES: the key that separates constitutional isomers. */
  skeleton: string;
  chiralCentres: readonly ChiralCentre[];
  doubleBondStereo: readonly DoubleBondStereo[];
  /** Only present when the request carried `compareTo`. */
  relation: IsomerRelation | null;
}

/**
 * A modelled value. Never a point estimate: the band is the honest form, and
 * the model that produced it travels with it so the panel can attribute it.
 *
 * `applicable: false` means the model refuses — an unmatched functional group,
 * a metal, or an ion. A partial group match must never produce a number.
 */
export interface Estimate {
  applicable: boolean;
  /** Both null when not applicable. Degrees Celsius. */
  low: number | null;
  high: number | null;
  /** Half-width of the band, in degrees Celsius, from the model's published error. */
  uncertainty: number | null;
  /** e.g. 'Joback group contribution'. */
  model: string;
  /** Present only when not applicable: why the model declines. */
  reason: string | null;
}

export interface Predictions {
  meltingPointC: Estimate;
}

/** One known compound returned by a formula search. Metadata only, by design. */
export interface FormulaHit {
  cid: number;
  title: string | null;
  formula: string | null;
  molecularWeight: number | null;
  canonicalSmiles: string | null;
}

/**
 * A capped result set. `total` is what PubChem says exists, so the UI can
 * disclose that the list is a sample rather than the whole isomer space.
 */
export interface FormulaResults {
  formula: string;
  hits: readonly FormulaHit[];
  total: number;
  cap: number;
}

/**
 * A capped name-search result set.
 *
 * Same hit shape as a formula search — the difference is the question, not the
 * answer. Kept as its own type because `formula` on `FormulaResults` is the
 * canonicalized query, and a name query has no formula to canonicalize.
 */
export interface NameResults {
  /** The name as searched, so the UI can say what it actually asked for. */
  query: string;
  hits: readonly FormulaHit[];
  total: number;
  cap: number;
}

/**
 * The molecular graph as it is written to disk.
 *
 * Structurally identical to `MoleculeGraph` in `src/builder/graph.ts`, but
 * declared here rather than imported: the main process compiles only `electron`
 * and `src/shared`, and pulling the builder across that line to save a type
 * alias would widen the seam for nothing.
 */
export interface StoredAtom {
  id: string;
  element: string;
  x: number;
  y: number;
  z: number;
  charge: number;
}

export interface StoredBond {
  id: string;
  a: string;
  b: string;
  order: 1 | 2 | 3;
}

export interface StoredGraph {
  atoms: readonly StoredAtom[];
  bonds: readonly StoredBond[];
  seq: number;
}

/**
 * Version 1 stored a built graph and nothing else, which meant a preset or a
 * search result — loaded from a SMILES, with no graph behind it — could not be
 * saved at all. Version 2 carries the canonical SMILES alongside, so anything
 * on the stage can go into the library. Version 1 files still load.
 */
export interface SavedMolecule {
  version: 1 | 2;
  name: string;
  /** Epoch milliseconds. Stored as a number so no locale ever has to parse it. */
  savedAt: number;
  graph: StoredGraph;
  /**
   * Version 2. Present when the molecule came from a compound rather than the
   * builder; the graph is then empty and this is what reloads it.
   */
  canonicalSmiles?: string | null;
}

/** What `library.list()` returns: enough to render the list without loading it. */
export interface LibraryEntry {
  name: string;
  savedAt: number;
  atomCount: number;
  /** Version 2. Null for built molecules and for every version 1 file. */
  canonicalSmiles?: string | null;
}

/**
 * Explicit success/failure at the process boundary. The renderer must handle
 * both — a dead sidecar or an unparseable structure is a normal outcome, not
 * an exception to swallow.
 */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export const err = (error: string): Result<never> => ({ ok: false, error });
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });

/** The API the preload script exposes on `window.moleql`. */
export interface MoleQLApi {
  chem: {
    info(): Promise<Result<SidecarInfo>>;
    analyze(input: StructureInput): Promise<Result<Analysis>>;
    conformer(input: StructureInput): Promise<Result<Conformer>>;
    descriptors(input: StructureInput): Promise<Result<ComputedDescriptors>>;
    /** Measured off a conformer the caller already has. Never embeds. */
    angles(input: StructureInput): Promise<Result<BondAngles>>;
    vsepr(input: StructureInput): Promise<Result<VseprShapes>>;
    stereo(input: StructureInput & { compareTo?: string }): Promise<Result<StereoInfo>>;
    /** Modelled values only. Everything here lands in the estimated tier. */
    predict(input: StructureInput): Promise<Result<Predictions>>;
  };
  /**
   * Network lookups live in the main process, so the renderer can keep a CSP
   * that blocks every external host.
   */
  identify(smiles: string): Promise<Result<Identity | null>>;
  /**
   * Formula search. Asynchronous at PubChem's end (it may hand back a ListKey
   * to poll), so this can take seconds and must never sit on the interactive
   * path. Returns metadata only — no structure is downloaded per hit.
   */
  searchFormula(formula: string, cap: number): Promise<Result<FormulaResults>>;
  /**
   * Compound search by name. Same seam and the same rate limiter as
   * `identify` — people think in names ("caffeine"), not formulas, and
   * requiring a formula to find anything made the search screen useless to
   * exactly the learner this app is for.
   */
  searchName(name: string, cap: number): Promise<Result<NameResults>>;
  /** Locally saved molecules. The graph is stored, never the derived conformer. */
  library: {
    list(): Promise<Result<readonly LibraryEntry[]>>;
    /**
     * `canonicalSmiles` is what lets a preset or a search result be saved: a
     * compound loaded from SMILES has no builder graph behind it.
     */
    save(
      name: string,
      graph: StoredGraph,
      canonicalSmiles?: string | null,
    ): Promise<Result<void>>;
    load(name: string): Promise<Result<SavedMolecule>>;
    remove(name: string): Promise<Result<void>>;
  };
  /** Persisted UI state — overlay toggles, pins, auto-rotate settings. */
  prefs: {
    getAll(): Promise<Record<string, unknown>>;
    set(key: string, value: unknown): Promise<void>;
    /** Backs the Settings reset button. Never touches saved molecules. */
    clear(): Promise<void>;
  };
}
