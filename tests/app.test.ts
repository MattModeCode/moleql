import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MoleculeController,
  type ControllerPorts,
  type PanelViewState,
  type StripViewState,
} from '../src/app';
import { addAtom, bondAtoms, emptyGraph, type MoleculeGraph } from '../src/builder/graph';
import type {
  Analysis,
  ComputedDescriptors,
  Conformer,
  Identity,
  Result,
  StructureInput,
} from '../src/shared/protocol';

const analysisOf = (overrides: Partial<Analysis> = {}): Analysis => ({
  valid: true,
  reason: null,
  problemType: null,
  formula: 'H2O',
  canonicalSmiles: 'O',
  molecularWeight: 18.02,
  atomCount: 3,
  bondCount: 2,
  ...overrides,
});

const conformerOf = (molblock = 'MOLBLOCK-3D'): Conformer => ({
  molblock,
  atoms: 3,
  forcefield: 'MMFF94',
  fragments: 1,
});

const descriptorsOf = (): ComputedDescriptors => ({
  formula: 'H2O',
  molecularWeight: 18.02,
  logp: -0.82,
  tpsa: 9.23,
  hDonors: 1,
  hAcceptors: 1,
  rotatableBonds: 0,
  formalCharge: 0,
  aromaticRings: 0,
  heavyAtoms: 1,
});

const identityOf = (): Identity => ({
  cid: 962,
  title: 'Water',
  iupacName: 'oxidane',
  formula: 'H2O',
  molecularWeight: 18.02,
  synonyms: ['water'],
  sourceUrl: 'https://pubchem.ncbi.nlm.nih.gov/compound/962',
});

/** A built water: one oxygen and two hydrogens, all placed explicitly. */
function water(): MoleculeGraph {
  let graph = addAtom(emptyGraph(), 'O', { x: 0, y: 0, z: 0 });
  const oxygen = graph.atoms[0]!.id;
  graph = addAtom(graph, 'H', { x: 1, y: 0, z: 0 });
  graph = bondAtoms(graph, oxygen, graph.atoms[1]!.id);
  graph = addAtom(graph, 'H', { x: -1, y: 0, z: 0 });
  return bondAtoms(graph, oxygen, graph.atoms[2]!.id);
}

interface Harness {
  controller: MoleculeController;
  ports: ControllerPorts;
  analyze: ReturnType<typeof vi.fn>;
  conformer: ReturnType<typeof vi.fn>;
  descriptors: ReturnType<typeof vi.fn>;
  identify: ReturnType<typeof vi.fn>;
  showStructure: ReturnType<typeof vi.fn>;
  clearStructure: ReturnType<typeof vi.fn>;
  strips: StripViewState[];
  panels: PanelViewState[];
}

/** Timers fire immediately, so a test drives the sequence rather than the clock. */
function harness(overrides: Partial<ControllerPorts> = {}): Harness {
  const analyze = vi.fn(
    async (_input: StructureInput): Promise<Result<Analysis>> => ({
      ok: true,
      value: analysisOf(),
    }),
  );
  const conformer = vi.fn(
    async (_input: StructureInput): Promise<Result<Conformer>> => ({
      ok: true,
      value: conformerOf(),
    }),
  );
  const descriptors = vi.fn(
    async (_input: StructureInput): Promise<Result<ComputedDescriptors>> => ({
      ok: true,
      value: descriptorsOf(),
    }),
  );
  const identify = vi.fn(
    async (_smiles: string): Promise<Result<Identity | null>> => ({
      ok: true,
      value: identityOf(),
    }),
  );
  const showStructure = vi.fn(async (_molblock: string) => undefined);
  const clearStructure = vi.fn();
  const strips: StripViewState[] = [];
  const panels: PanelViewState[] = [];

  const ports: ControllerPorts = {
    chem: { analyze, conformer, descriptors },
    identify,
    showStructure,
    clearStructure,
    renderStrip: (state) => strips.push(state),
    renderPanel: (state) => panels.push(state),
    setTimer: (fn) => {
      fn();
      return 0;
    },
    clearTimer: () => undefined,
    debounceMs: 0,
    ...overrides,
  };

  return {
    controller: new MoleculeController(ports),
    ports,
    analyze,
    conformer,
    descriptors,
    identify,
    showStructure,
    clearStructure,
    strips,
    panels,
  };
}

/** Lets every already-resolved promise in the controller's chain settle. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i += 1) await Promise.resolve();
};

describe('MoleculeController', () => {
  let h: Harness;

  beforeEach(() => {
    h = harness();
  });

  it('solves geometry and shows it once a valid structure is built', async () => {
    h.controller.setGraph(water());
    await settle();

    expect(h.analyze).toHaveBeenCalledTimes(1);
    expect(h.conformer).toHaveBeenCalledTimes(1);
    expect(h.showStructure).toHaveBeenCalledWith('MOLBLOCK-3D');
    expect(h.strips.at(-1)?.formula).toBe('H2O');
  });

  it('names the compound back to the user after identification', async () => {
    h.controller.setGraph(water());
    await settle();

    expect(h.identify).toHaveBeenCalledWith('O');
    expect(h.strips.at(-1)?.name).toBe('Water');
  });

  it('computes no descriptors while the detail panel is closed', async () => {
    h.controller.setGraph(water());
    await settle();

    expect(h.descriptors).not.toHaveBeenCalled();
  });

  it('computes descriptors once when the panel opens, and not again on re-render', async () => {
    h.controller.setGraph(water());
    await settle();

    h.controller.setPanelOpen(true);
    h.controller.requestDescriptors();
    h.controller.requestDescriptors();
    await settle();

    expect(h.descriptors).toHaveBeenCalledTimes(1);
    expect(h.panels.at(-1)?.descriptors?.formula).toBe('H2O');
  });

  it('reuses a cached conformer instead of solving a structure twice', async () => {
    h.controller.setGraph(water());
    await settle();
    h.controller.setGraph(water());
    await settle();

    expect(h.conformer).toHaveBeenCalledTimes(1);
    expect(h.identify).toHaveBeenCalledTimes(1);
  });

  it('never solves geometry for a valence-illegal structure, and keeps the reason visible', async () => {
    const invalid = harness({
      chem: {
        analyze: async () => ({
          ok: true as const,
          value: analysisOf({
            valid: false,
            reason: 'Explicit valence for atom # 0 N, 5, is greater than permitted',
            problemType: 'AtomValenceException',
            formula: 'NH5',
            canonicalSmiles: null,
          }),
        }),
        conformer: h.ports.chem.conformer,
        descriptors: h.ports.chem.descriptors,
      },
    });

    invalid.controller.setGraph(water());
    await settle();

    expect(invalid.conformer).not.toHaveBeenCalled();
    expect(invalid.clearStructure).not.toHaveBeenCalled();
    expect(invalid.strips.at(-1)?.valence).toEqual({
      valid: false,
      reason: 'Explicit valence for atom # 0 N, 5, is greater than permitted',
    });
  });

  it('clears the viewport when the last atom is deleted', async () => {
    h.controller.setGraph(water());
    await settle();
    h.controller.setGraph(emptyGraph());
    await settle();

    expect(h.clearStructure).toHaveBeenCalledTimes(1);
    expect(h.strips.at(-1)?.formula).toBeNull();
  });

  it('drops a stale reply when a newer edit has already arrived', async () => {
    // One resolver per call, so the FIRST request can be answered after a
    // second edit has already superseded it.
    const pending: Array<(result: Result<Analysis>) => void> = [];
    const slow = harness({
      chem: {
        analyze: vi.fn(
          () =>
            new Promise<Result<Analysis>>((resolve) => {
              pending.push(resolve);
            }),
        ),
        conformer: h.ports.chem.conformer,
        descriptors: h.ports.chem.descriptors,
      },
    });

    slow.controller.setGraph(water());
    slow.controller.setGraph(water()); // a second edit supersedes the first
    expect(pending).toHaveLength(2);
    pending[0]?.({ ok: true, value: analysisOf({ formula: 'STALE' }) });
    await settle();

    expect(slow.strips.some((strip) => strip.formula === 'STALE')).toBe(false);

    // The current request still lands, so dropping the stale one loses nothing.
    pending[1]?.({ ok: true, value: analysisOf({ formula: 'H2O' }) });
    await settle();
    expect(slow.strips.at(-1)?.formula).toBe('H2O');
  });

  it('stays usable when identification fails, and says what went wrong', async () => {
    const offline = harness({
      identify: vi.fn(async () => ({ ok: false as const, error: 'could not reach PubChem' })),
    });

    offline.controller.setGraph(water());
    await settle();

    expect(offline.showStructure).toHaveBeenCalledTimes(1);
    expect(offline.strips.at(-1)?.formula).toBe('H2O');
    expect(offline.strips.at(-1)?.status).toContain('PubChem');
  });

  it('reports a chemistry-engine failure as an error rather than a verdict', async () => {
    const dead = harness({
      chem: {
        analyze: vi.fn(async () => ({ ok: false as const, error: 'chemistry engine unavailable' })),
        conformer: h.ports.chem.conformer,
        descriptors: h.ports.chem.descriptors,
      },
    });

    dead.controller.setGraph(water());
    await settle();

    expect(dead.panels.at(-1)?.error).toContain('chemistry engine unavailable');
    expect(dead.strips.at(-1)?.valence).toBeNull();
  });

  it('persists pinned rows through the injected saver', () => {
    const savePins = vi.fn();
    const pinned = harness({ savePins });

    pinned.controller.togglePin('logp');
    pinned.controller.togglePin('tpsa');
    pinned.controller.togglePin('logp');

    expect(savePins).toHaveBeenLastCalledWith(['tpsa']);
    expect(pinned.panels.at(-1)?.pinned).toEqual(['tpsa']);
  });

  it('refuses a PubChem name whose formula does not match the built structure', async () => {
    // PubChem strips explicit hydrogens before matching, so a hydroxyl radical
    // resolves to water. Naming an unfinished structure would be exactly the
    // confident-wrong answer the honesty contract forbids.
    const mismatched = harness({
      chem: {
        analyze: async () => ({ ok: true as const, value: analysisOf({ formula: 'HO' }) }),
        conformer: h.ports.chem.conformer,
        descriptors: h.ports.chem.descriptors,
      },
      identify: vi.fn(async () => ({ ok: true as const, value: identityOf() })), // says "Water", H2O
    });

    mismatched.controller.setGraph(water());
    await settle();

    expect(mismatched.strips.at(-1)?.name).toBeNull();
    expect(mismatched.panels.at(-1)?.identity).toBeNull();
  });

  it('loads a preset by SMILES with hydrogens implied', async () => {
    await h.controller.loadSmiles('CCO');
    await settle();

    expect(h.analyze).toHaveBeenCalledWith({ smiles: 'CCO', addHs: true });
    expect(h.showStructure).toHaveBeenCalledTimes(1);
  });
});
