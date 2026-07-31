import { describe, it, expect, vi } from 'vitest';
import { MoleculeController, type ControllerPorts } from '../src/app';
import { descriptorRows, pinnedEntries } from '../src/panel/rows';
import type { Analysis, ComputedDescriptors, Result } from '../src/shared/protocol';

const descriptors: ComputedDescriptors = {
  formula: 'C6H6',
  molecularWeight: 78.11,
  logp: 1.69,
  tpsa: 0,
  hDonors: 0,
  hAcceptors: 0,
  rotatableBonds: 0,
  formalCharge: 0,
  aromaticRings: 1,
  heavyAtoms: 6,
};

describe('descriptorRows', () => {
  it('produces one row per computed descriptor with formatted values', () => {
    const rows = descriptorRows(descriptors);

    expect(rows.map((row) => row.key)).toEqual([
      'formula',
      'mw',
      'logp',
      'tpsa',
      'hDonors',
      'hAcceptors',
      'rotatableBonds',
      'formalCharge',
      'aromaticRings',
      'heavyAtoms',
    ]);
    expect(rows.find((row) => row.key === 'mw')?.value).toBe('78.11 g/mol');
    expect(rows.find((row) => row.key === 'logp')?.label).toBe('LogP (Crippen)');
  });
});

describe('pinnedEntries', () => {
  it('returns pinned rows in pin order', () => {
    const entries = pinnedEntries(descriptors, ['logp', 'formula']);

    expect(entries.map((entry) => entry.key)).toEqual(['logp', 'formula']);
    expect(entries[0]?.label).toBe('LogP (Crippen)');
  });

  it('returns nothing without descriptors — a pin is a request, not a value', () => {
    expect(pinnedEntries(null, ['formula'])).toEqual([]);
  });

  it('ignores pins that no longer name a row', () => {
    // Pins persist across versions; a renamed descriptor key must not crash
    // the heads-up display.
    expect(pinnedEntries(descriptors, ['ghost'])).toEqual([]);
  });
});

describe('pinned descriptors with the panel closed', () => {
  it('computes descriptors for pins even though the panel is shut', async () => {
    // The pinned HUD's whole promise is surviving a closed panel. A pin makes
    // the values "looked at", so the panel gate must not silence the request.
    const analysis: Analysis = {
      valid: true,
      reason: null,
      problemType: null,
      formula: 'C6H6',
      canonicalSmiles: 'c1ccccc1',
      molecularWeight: 78.11,
      atomCount: 12,
      bondCount: 12,
    };
    const descriptorsFn = vi.fn(
      async (): Promise<Result<ComputedDescriptors>> => ({ ok: true, value: descriptors }),
    );
    const ports: ControllerPorts = {
      chem: {
        analyze: async () => ({ ok: true, value: analysis }),
        conformer: async () => ({
          ok: true,
          value: { molblock: 'MOLBLOCK', atoms: 12, forcefield: 'MMFF94', fragments: 1 },
        }),
        descriptors: descriptorsFn,
        angles: async () => ({ ok: false, error: 'not under test' }),
        vsepr: async () => ({ ok: false, error: 'not under test' }),
        predict: async () => ({ ok: false, error: 'not under test' }),
      },
      identify: async () => ({ ok: true, value: null }),
      showStructure: async () => {},
      clearStructure: () => {},
      renderStrip: () => {},
      renderPanel: () => {},
      setTimer: (fn) => {
        fn();
        return 0;
      },
      clearTimer: () => {},
    };
    const controller = new MoleculeController(ports);
    controller.hydratePins(['logp']);

    await controller.loadSmiles('c1ccccc1');
    controller.requestDescriptors();

    await vi.waitFor(() => {
      expect(descriptorsFn).toHaveBeenCalledTimes(1);
    });
  });
});
