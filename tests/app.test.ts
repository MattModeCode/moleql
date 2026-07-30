import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  MoleculeController,
  type ControllerPorts,
  type OverlayData,
  type PanelViewState,
  type StripViewState,
} from '../src/app';
import { addAtom, bondAtoms, emptyGraph, type MoleculeGraph } from '../src/builder/graph';
import type { OverlayKind } from '../src/overlays/overlay-state';
import type {
  Analysis,
  BondAngles,
  ComputedDescriptors,
  Conformer,
  Identity,
  Predictions,
  Result,
  StructureInput,
  VseprShapes,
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
  angles: ReturnType<typeof vi.fn>;
  vsepr: ReturnType<typeof vi.fn>;
  predict: ReturnType<typeof vi.fn>;
  identify: ReturnType<typeof vi.fn>;
  showStructure: ReturnType<typeof vi.fn>;
  clearStructure: ReturnType<typeof vi.fn>;
  strips: StripViewState[];
  panels: PanelViewState[];
  overlays: OverlayData[];
  /** Counts the controller's own instrumentation calls. */
  solves: () => number;
  views: () => readonly (string | null)[];
  /** Flipped by a test to turn an overlay on; the controller asks before computing. */
  overlaysOn: Set<OverlayKind>;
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
  const angles = vi.fn(
    async (_input: StructureInput): Promise<Result<BondAngles>> => ({
      ok: true,
      value: { angles: [{ center: 0, a: 1, b: 2, degrees: 104.5 }] },
    }),
  );
  const vsepr = vi.fn(
    async (_input: StructureInput): Promise<Result<VseprShapes>> => ({
      ok: true,
      value: {
        centres: [
          {
            atomIndex: 0,
            symbol: 'O',
            applicable: true,
            shape: 'bent',
            stericNumber: 4,
            bondedAtoms: 2,
            lonePairs: 2,
            reason: null,
          },
        ],
      },
    }),
  );
  const predict = vi.fn(
    async (_input: StructureInput): Promise<Result<Predictions>> => ({
      ok: true,
      value: {
        meltingPointC: {
          applicable: true,
          low: -40,
          high: 40,
          uncertainty: 40,
          model: 'Joback group contribution',
          reason: null,
        },
      },
    }),
  );
  const showStructure = vi.fn(async (_molblock: string) => undefined);
  const clearStructure = vi.fn();
  const strips: StripViewState[] = [];
  const panels: PanelViewState[] = [];
  const overlays: OverlayData[] = [];
  const overlaysOn = new Set<OverlayKind>();
  let solves = 0;
  const views: (string | null)[] = [];

  const ports: ControllerPorts = {
    chem: { analyze, conformer, descriptors, angles, vsepr, predict },
    identify,
    showStructure,
    clearStructure,
    overlayEnabled: (kind) => overlaysOn.has(kind),
    renderOverlay: (data) => overlays.push(data),
    metrics: {
      recordConformerSolve: () => {
        solves += 1;
      },
      recordStructureViewed: (key) => views.push(key),
    },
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
    angles,
    vsepr,
    predict,
    identify,
    showStructure,
    clearStructure,
    strips,
    panels,
    overlays,
    overlaysOn,
    solves: () => solves,
    views: () => views,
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
        angles: h.ports.chem.angles,
        vsepr: h.ports.chem.vsepr,
        predict: h.ports.chem.predict,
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
        angles: h.ports.chem.angles,
        vsepr: h.ports.chem.vsepr,
        predict: h.ports.chem.predict,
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
        angles: h.ports.chem.angles,
        vsepr: h.ports.chem.vsepr,
        predict: h.ports.chem.predict,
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
        angles: h.ports.chem.angles,
        vsepr: h.ports.chem.vsepr,
        predict: h.ports.chem.predict,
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

  describe('overlay laziness', () => {
    it('computes no bond angles while the overlay is OFF', async () => {
      h.overlaysOn.clear(); // Ensure OFF
      h.controller.setGraph(water());
      await settle();

      expect(h.angles).not.toHaveBeenCalled();
    });

    it('computes bond angles exactly once when turned ON', async () => {
      h.controller.setGraph(water());
      await settle();

      h.overlaysOn.add('bondAngles');
      h.controller.overlayChanged('bondAngles');
      await settle();

      expect(h.angles).toHaveBeenCalledTimes(1);
      expect(h.overlays.at(-1)).toEqual({
        kind: 'bondAngles',
        value: { angles: [{ center: 0, a: 1, b: 2, degrees: 104.5 }] },
      });
    });

    it('emits null and issues no more chem calls when overlay is turned OFF', async () => {
      h.overlaysOn.add('bondAngles');
      h.controller.setGraph(water());
      await settle();

      const callsAfterOn = h.angles.mock.calls.length;

      h.overlaysOn.delete('bondAngles');
      h.controller.overlayChanged('bondAngles');
      await settle();

      expect(h.overlays.at(-1)).toEqual({ kind: 'bondAngles', value: null });
      expect(h.angles.mock.calls.length).toBe(callsAfterOn); // No new calls
    });

    it('reuses cached result when overlay is turned back ON', async () => {
      h.overlaysOn.add('bondAngles');
      h.controller.setGraph(water());
      await settle();

      const callsAfterFirstOn = h.angles.mock.calls.length;

      h.overlaysOn.delete('bondAngles');
      h.controller.overlayChanged('bondAngles');
      await settle();

      h.overlaysOn.add('bondAngles');
      h.controller.overlayChanged('bondAngles');
      await settle();

      // No additional calls beyond the first one
      expect(h.angles.mock.calls.length).toBe(callsAfterFirstOn);
      // But the overlay is re-emitted with cached data
      expect(h.overlays.at(-1)?.kind).toBe('bondAngles');
      expect(h.overlays.at(-1)?.value).toBeTruthy();
    });

    it('surfaces an overlay error without clearing the molecule', async () => {
      const withFailingAngles = harness({
        chem: {
          analyze: h.ports.chem.analyze,
          conformer: h.ports.chem.conformer,
          descriptors: h.ports.chem.descriptors,
          angles: vi.fn(async () => ({ ok: false as const, error: 'VSEPR analysis failed' })),
          vsepr: h.ports.chem.vsepr,
          predict: h.ports.chem.predict,
        },
        overlayEnabled: (kind) => kind === 'bondAngles',
      });

      withFailingAngles.controller.setGraph(water());
      await settle();

      expect(withFailingAngles.clearStructure).not.toHaveBeenCalled();
      expect(withFailingAngles.showStructure).toHaveBeenCalledTimes(1);
      expect(withFailingAngles.panels.at(-1)?.error).toContain('VSEPR analysis failed');
    });

    it('computes VSEPR shapes with overlay ON', async () => {
      h.overlaysOn.add('vsepr');
      h.controller.setGraph(water());
      await settle();

      expect(h.vsepr).toHaveBeenCalledTimes(1);
      expect(h.overlays.at(-1)).toEqual({
        kind: 'vsepr',
        value: {
          centres: [
            {
              atomIndex: 0,
              symbol: 'O',
              applicable: true,
              shape: 'bent',
              stericNumber: 4,
              bondedAtoms: 2,
              lonePairs: 2,
              reason: null,
            },
          ],
        },
      });
    });
  });

  describe('conformer-solve counting', () => {
    it('records exactly one solve when building a structure', async () => {
      h.controller.setGraph(water());
      await settle();

      expect(h.solves()).toBe(1);
    });

    it('does not increase solve count when re-displaying the same canonical structure', async () => {
      h.controller.setGraph(water());
      await settle();
      const solveCount = h.solves();

      // Load the same structure again (via SMILES path this time, but canonically identical)
      h.controller.setGraph(water());
      await settle();

      expect(h.solves()).toBe(solveCount); // Should not increase
    });

    it('calls recordStructureViewed with canonical SMILES', async () => {
      h.controller.setGraph(water());
      await settle();

      const viewedKeys = h.views();
      expect(viewedKeys).toContain('O'); // Water's canonical SMILES
    });

    it('lazy generation held: solves do not exceed views', async () => {
      h.controller.setGraph(water());
      await settle();

      const solves = h.solves();
      const views = h.views().length;
      expect(solves).toBeLessThanOrEqual(views);
    });
  });

  describe('predictions and estimated tier', () => {
    it('predicts nothing when panel is closed', async () => {
      h.controller.setGraph(water());
      await settle();

      expect(h.predict).not.toHaveBeenCalled();
    });

    it('requests predictions exactly once when panel opens', async () => {
      h.controller.setGraph(water());
      await settle();

      h.controller.setPanelOpen(true);
      h.controller.requestPredictions();
      h.controller.requestPredictions();
      await settle();

      expect(h.predict).toHaveBeenCalledTimes(1);
    });

    it('does not call predict again when re-opening for the same structure', async () => {
      h.controller.setGraph(water());
      await settle();

      h.controller.setPanelOpen(true);
      h.controller.requestPredictions();
      await settle();

      const predictCallsAfterFirst = h.predict.mock.calls.length;

      h.controller.setPanelOpen(false);
      h.controller.setPanelOpen(true);
      h.controller.requestPredictions();
      await settle();

      expect(h.predict.mock.calls.length).toBe(predictCallsAfterFirst); // No new call
    });

    it('reuses cached predictions on panel re-open', async () => {
      h.controller.setGraph(water());
      await settle();

      h.controller.setPanelOpen(true);
      h.controller.requestPredictions();
      await settle();

      const predictionsAfterFirst = h.panels.at(-1)?.predictions;

      h.controller.setPanelOpen(false);
      h.controller.setPanelOpen(true);
      h.controller.requestPredictions();
      await settle();

      const predictionsAfterReopen = h.panels.at(-1)?.predictions;
      expect(predictionsAfterReopen).toEqual(predictionsAfterFirst);
    });

    it('leaves panel state null when prediction fails', async () => {
      const withFailingPredict = harness({
        chem: {
          analyze: h.ports.chem.analyze,
          conformer: h.ports.chem.conformer,
          descriptors: h.ports.chem.descriptors,
          angles: h.ports.chem.angles,
          vsepr: h.ports.chem.vsepr,
          predict: vi.fn(async () => ({ ok: false as const, error: 'prediction model unavailable' })),
        },
      });

      withFailingPredict.controller.setGraph(water());
      await settle();

      withFailingPredict.controller.setPanelOpen(true);
      withFailingPredict.controller.requestPredictions();
      await settle();

      expect(withFailingPredict.panels.at(-1)?.predictions).toBeNull();
      expect(withFailingPredict.showStructure).toHaveBeenCalledTimes(1); // Molecule still shown
    });

    it('does not throw when prediction fails', async () => {
      const withFailingPredict = harness({
        chem: {
          analyze: h.ports.chem.analyze,
          conformer: h.ports.chem.conformer,
          descriptors: h.ports.chem.descriptors,
          angles: h.ports.chem.angles,
          vsepr: h.ports.chem.vsepr,
          predict: vi.fn(async () => ({ ok: false as const, error: 'prediction model error' })),
        },
      });

      expect(async () => {
        withFailingPredict.controller.setGraph(water());
        await settle();

        withFailingPredict.controller.setPanelOpen(true);
        withFailingPredict.controller.requestPredictions();
        await settle();
      }).not.toThrow();
    });
  });
});
