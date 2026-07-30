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

export const PROTOCOL_VERSION = 1;

/** Ops the sidecar answers. There is deliberately no batch op. */
export type SidecarOp = 'ping' | 'analyze' | 'conformer' | 'descriptors';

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
  };
  /**
   * Network lookups live in the main process, so the renderer can keep a CSP
   * that blocks every external host.
   */
  identify(smiles: string): Promise<Result<Identity | null>>;
  /** Persisted UI state — overlay toggles, pins, auto-rotate settings. */
  prefs: {
    getAll(): Promise<Record<string, unknown>>;
    set(key: string, value: unknown): Promise<void>;
  };
}
