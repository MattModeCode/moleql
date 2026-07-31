import { describe, expect, it, vi } from 'vitest';

import { chemPort } from '../src/chem-port';
import type { MoleQLApi, StructureInput } from '../src/shared/protocol';

/**
 * Every method the preload exposes on `window.moleql.chem`, as a fake that
 * records the input it was handed and answers with its own name. The point of
 * the suite is that nothing on this list gets dropped on the way to the
 * controller: a dropped method is not a type error, it is a surface that
 * silently never renders.
 */
function fakeApi() {
  const calls: Array<{ method: string; input: unknown }> = [];
  const method = (name: string) =>
    vi.fn(async (input?: unknown) => {
      calls.push({ method: name, input });
      return { ok: true as const, value: name };
    });

  const api = {
    info: method('info'),
    analyze: method('analyze'),
    conformer: method('conformer'),
    descriptors: method('descriptors'),
    angles: method('angles'),
    vsepr: method('vsepr'),
    stereo: method('stereo'),
    predict: method('predict'),
  } as unknown as MoleQLApi['chem'];

  return { api, calls };
}

const input: StructureInput = { smiles: 'CCO' };

describe('chemPort', () => {
  it('forwards every chemistry call the controller can make', async () => {
    const { api, calls } = fakeApi();
    const port = chemPort(api);

    await port.analyze(input);
    await port.conformer(input);
    await port.descriptors(input);
    await port.angles(input);
    await port.vsepr(input);
    await port.predict(input);
    await port.stereo(input);

    expect(calls.map((call) => call.method)).toEqual([
      'analyze',
      'conformer',
      'descriptors',
      'angles',
      'vsepr',
      'predict',
      'stereo',
    ]);
    for (const call of calls) expect(call.input).toEqual(input);
  });

  it('wires stereo, because a missing method reads as a surface that does not exist', () => {
    // The regression this suite exists for: the adapter was hand-written inline
    // and omitted `stereo`, so the analyze dock showed "Analyzing…" forever —
    // the controller reads an absent method as "this surface is unavailable"
    // and returns before rendering anything.
    const { api } = fakeApi();
    expect(typeof chemPort(api).stereo).toBe('function');
  });

  it('passes the stereo comparison target through', async () => {
    const { api, calls } = fakeApi();
    const port = chemPort(api);

    await port.stereo({ smiles: 'C[C@H](N)C(=O)O', compareTo: 'C[C@@H](N)C(=O)O' });

    expect(calls[0]?.input).toEqual({
      smiles: 'C[C@H](N)C(=O)O',
      compareTo: 'C[C@@H](N)C(=O)O',
    });
  });
});
