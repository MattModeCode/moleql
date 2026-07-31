import { describe, expect, it, vi } from 'vitest';

import { MoleculeController, type ControllerPorts } from '../src/app';
import type {
  Analysis,
  Conformer,
  Result,
  StereoInfo,
  StructureInput,
} from '../src/shared/protocol';

const analysis: Analysis = {
  valid: true,
  reason: null,
  problemType: null,
  formula: 'C4H8',
  canonicalSmiles: 'C/C=C/C',
  molecularWeight: 56.11,
  atomCount: 12,
  bondCount: 11,
};

const stereoInfo: StereoInfo = {
  inchi: 'InChI=1S/C4H8/c1-3-4-2/h3-4H,1-2H3/b4-3+',
  inchiKey: 'IAQRGUVFOMOMEM-ONEGZZNKSA-N',
  layers: { connectivity: 'c1-3-4-2', tetrahedral: null, mirror: null, stereo: 'b4-3+' },
  skeleton: 'CC=CC',
  chiralCentres: [],
  doubleBondStereo: [{ bondIndex: 1, label: 'E' }],
  relation: null,
};

function makeController(options: { stereoOn: boolean }) {
  const stereo = vi.fn(
    async (_input: StructureInput & { compareTo?: string }): Promise<Result<StereoInfo>> => ({
      ok: true,
      value: stereoInfo,
    }),
  );
  const rendered: Array<StereoInfo | null | undefined> = [];

  const ports: ControllerPorts = {
    chem: {
      analyze: async () => ({ ok: true, value: analysis }),
      conformer: async (): Promise<Result<Conformer>> => ({
        ok: true,
        value: { molblock: 'MOLBLOCK', atoms: 12, forcefield: 'MMFF94', fragments: 1 },
      }),
      descriptors: async () => ({ ok: false, error: 'not under test' }),
      angles: async () => ({ ok: false, error: 'not under test' }),
      vsepr: async () => ({ ok: false, error: 'not under test' }),
      predict: async () => ({ ok: false, error: 'not under test' }),
      stereo,
    },
    identify: async () => ({ ok: true, value: null }),
    showStructure: async () => {},
    clearStructure: () => {},
    renderStrip: () => {},
    renderPanel: () => {},
    stereoEnabled: () => options.stereoOn,
    renderStereo: (value) => rendered.push(value),
    setTimer: (fn) => {
      fn();
      return 0;
    },
    clearTimer: () => {},
  };

  return { controller: new MoleculeController(ports), stereo, rendered };
}

describe('MoleculeController stereo', () => {
  it('computes and renders stereo when the analyze surface is visible', async () => {
    const { controller, stereo, rendered } = makeController({ stereoOn: true });

    await controller.loadSmiles('C/C=C/C');
    controller.requestStereo();
    await vi.waitFor(() => {
      expect(rendered.at(-1)).toEqual(stereoInfo);
    });

    expect(stereo).toHaveBeenCalledTimes(1);
  });

  it('never computes stereo while the analyze surface is hidden', async () => {
    // Lazy-compute is a guarantee, not a convention: a hidden surface asks
    // for nothing.
    const { controller, stereo } = makeController({ stereoOn: false });

    await controller.loadSmiles('C/C=C/C');
    controller.requestStereo();

    expect(stereo).not.toHaveBeenCalled();
  });

  it('serves a repeat request for the same structure from the cache', async () => {
    const { controller, stereo, rendered } = makeController({ stereoOn: true });

    await controller.loadSmiles('C/C=C/C');
    controller.requestStereo();
    await vi.waitFor(() => {
      expect(rendered.at(-1)).toEqual(stereoInfo);
    });
    controller.requestStereo();

    expect(stereo).toHaveBeenCalledTimes(1);
  });
});
