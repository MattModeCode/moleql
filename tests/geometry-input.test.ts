import { describe, expect, it, vi } from 'vitest';

import { MoleculeController, type ControllerPorts } from '../src/app';
import type {
  Analysis,
  Conformer,
  Result,
  StereoInfo,
  StructureInput,
  VseprShapes,
} from '../src/shared/protocol';

/**
 * Everything that answers with atom indices must be asked about the structure
 * the viewer actually drew.
 *
 * The bug this pins: a preset loads from its own SMILES, but the controller
 * asked for VSEPR and stereochemistry using RDKit's *canonical* SMILES, whose
 * atom order is different. The replies index into one ordering and the labels
 * were drawn against another, so glucose reported three of its oxygens as
 * chiral centres — chemically impossible, and stated with total confidence.
 */

const MOLBLOCK = 'THE MOLBLOCK THE VIEWER DREW\nV2000';

/** Input order and canonical order differ, exactly as they do for a preset. */
const PRESET_SMILES = 'C([C@@H]1[C@H](O1)O)O';
const CANONICAL_SMILES = 'OC[C@H]1O[C@@H]1O';

const analysis: Analysis = {
  valid: true,
  reason: null,
  problemType: null,
  formula: 'C3H6O3',
  canonicalSmiles: CANONICAL_SMILES,
  molecularWeight: 90.08,
  atomCount: 12,
  bondCount: 11,
};

function makeController() {
  const asked = {
    conformer: [] as StructureInput[],
    vsepr: [] as StructureInput[],
    stereo: [] as StructureInput[],
  };

  const ports: ControllerPorts = {
    chem: {
      analyze: async () => ({ ok: true, value: analysis }),
      conformer: async (input): Promise<Result<Conformer>> => {
        asked.conformer.push(input);
        return {
          ok: true,
          value: { molblock: MOLBLOCK, atoms: 12, forcefield: 'MMFF94', fragments: 1 },
        };
      },
      descriptors: async () => ({ ok: false, error: 'not under test' }),
      angles: async () => ({ ok: false, error: 'not under test' }),
      vsepr: async (input): Promise<Result<VseprShapes>> => {
        asked.vsepr.push(input);
        return { ok: true, value: { centres: [] } };
      },
      predict: async () => ({ ok: false, error: 'not under test' }),
      stereo: async (input): Promise<Result<StereoInfo>> => {
        asked.stereo.push(input);
        return {
          ok: true,
          value: {
            inchi: 'InChI=1S/x',
            inchiKey: 'AAAAAAAAAAAAAA-AAAAAAAAAA-A',
            layers: { connectivity: null, tetrahedral: null, mirror: null, stereo: null },
            skeleton: 'CCO',
            chiralCentres: [],
            doubleBondStereo: [],
            relation: null,
          },
        };
      },
    },
    identify: async () => ({ ok: true, value: null }),
    showStructure: vi.fn(async () => {}),
    clearStructure: () => {},
    renderStrip: () => {},
    renderPanel: () => {},
    overlayEnabled: () => true,
    renderOverlay: () => {},
    stereoEnabled: () => true,
    renderStereo: () => {},
  };

  return { controller: new MoleculeController(ports), ports, asked };
}

describe('index-bearing chemistry calls', () => {
  it('asks about the conformer on screen, not a differently ordered SMILES', async () => {
    const { controller, ports, asked } = makeController();

    await controller.loadSmiles(PRESET_SMILES);

    // What the viewer was handed.
    expect(ports.showStructure).toHaveBeenCalledWith(MOLBLOCK);

    // VSEPR centres and chiral centres are atom indices into that same
    // structure, so both must be asked about that molblock.
    expect(asked.vsepr.at(-1)).toEqual({ molblock: MOLBLOCK, addHs: false });
    expect(asked.stereo.at(-1)).toEqual({ molblock: MOLBLOCK, addHs: false });
  });

  it('falls back to the canonical structure when no geometry was solved', async () => {
    const { controller, ports, asked } = makeController();
    // A solver that cannot produce geometry: nothing reaches the viewer, so
    // there is no conformer to index into and the canonical form is all there
    // is. Asking with it beats not asking at all.
    ports.chem.conformer = async () => ({ ok: false, error: 'no geometry today' });

    await controller.loadSmiles(PRESET_SMILES);

    expect(ports.showStructure).not.toHaveBeenCalled();
    expect(asked.stereo.at(-1)).toEqual({ smiles: CANONICAL_SMILES, addHs: true });
  });
});
