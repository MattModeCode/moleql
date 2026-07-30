/**
 * Fixtures here mirror PubChem's ACTUAL response shape, verified against the live
 * endpoint: property rows live under `PropertyTable.Properties`, and
 * `MolecularWeight` arrives as a string ("18.015"), not a number. An earlier
 * version of these tests invented `PropertyTable.Compounds`, which happened to
 * match the implementation's own mistake and let a client that never identified
 * anything pass its whole suite.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PubChemClient } from '../electron/pubchem';

const waterProperties = {
  ok: true,
  status: 200,
  statusText: 'OK',
  json: async () => ({
    PropertyTable: {
      Properties: [
        {
          CID: 962,
          Title: 'Water',
          IUPACName: 'oxidane',
          MolecularFormula: 'H2O',
          MolecularWeight: '18.015',
        },
      ],
    },
  }),
};

const synonyms = (names: string[]) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  json: async () => ({ InformationList: { Information: [{ Synonym: names }] } }),
});

describe('PubChemClient', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let client: PubChemClient;

  beforeEach(() => {
    fetchMock = vi.fn(async (url: string) =>
      String(url).includes('/synonyms/') ? synonyms(['water', 'aqua']) : waterProperties,
    );
    client = new PubChemClient(fetchMock as unknown as typeof fetch);
  });

  it('identifies a structure from the property table', async () => {
    const result = await client.identify('O');

    expect(result.ok).toBe(true);
    if (!result.ok || !result.value) throw new Error('expected an identity');
    expect(result.value.cid).toBe(962);
    expect(result.value.title).toBe('Water');
    expect(result.value.iupacName).toBe('oxidane');
    expect(result.value.formula).toBe('H2O');
    expect(result.value.sourceUrl).toBe('https://pubchem.ncbi.nlm.nih.gov/compound/962');
  });

  it('parses the molecular weight PubChem sends as a string', async () => {
    const result = await client.identify('O');

    expect(result.ok).toBe(true);
    if (!result.ok || !result.value) throw new Error('expected an identity');
    expect(result.value.molecularWeight).toBeCloseTo(18.015, 3);
  });

  it('POSTs the SMILES as a form body, because SMILES break URL paths', async () => {
    await client.identify('C#N');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/compound/smiles/property/');
    expect(init.method).toBe('POST');
    expect(String(init.body)).toBe('smiles=C%23N');
  });

  it('requests synonyms from the REST path, not the website path', async () => {
    await client.identify('O');

    const synonymCall = fetchMock.mock.calls.find(([url]) => String(url).includes('/synonyms/'));
    expect(synonymCall).toBeDefined();
    expect(String(synonymCall?.[0])).toBe(
      'https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/962/synonyms/JSON',
    );
  });

  it('caps synonyms at eight', async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes('/synonyms/')
        ? synonyms(Array.from({ length: 30 }, (_, i) => `name-${i}`))
        : waterProperties,
    );

    const result = await client.identify('O');

    expect(result.ok).toBe(true);
    if (!result.ok || !result.value) throw new Error('expected an identity');
    expect(result.value.synonyms).toHaveLength(8);
  });

  it('keeps the name when the synonyms request fails', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('/synonyms/')) throw new Error('offline');
      return waterProperties;
    });

    const result = await client.identify('O');

    expect(result.ok).toBe(true);
    if (!result.ok || !result.value) throw new Error('expected an identity');
    expect(result.value.title).toBe('Water');
    expect(result.value.synonyms).toEqual([]);
  });

  it('answers a cached structure without a second request', async () => {
    await client.identify('O');
    fetchMock.mockClear();

    const again = await client.identify('O');

    expect(again.ok).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('treats a 404 as "PubChem does not know it", and remembers that', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, statusText: 'Not Found' });

    const first = await client.identify('[Xe]C[Xe]');
    fetchMock.mockClear();
    const second = await client.identify('[Xe]C[Xe]');

    expect(first).toEqual({ ok: true, value: null });
    expect(second).toEqual({ ok: true, value: null });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('reports a throttled or unavailable PubChem as an error', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503, statusText: 'Service Unavailable' });

    const result = await client.identify('O');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toContain('busy');
  });

  it('reports a network failure and does NOT cache it, so going offline is not permanent', async () => {
    fetchMock.mockRejectedValueOnce(new Error('getaddrinfo ENOTFOUND'));

    const offline = await client.identify('O');
    expect(offline.ok).toBe(false);

    // The same structure must be attempted again once the network is back.
    fetchMock.mockImplementation(async (url: string) =>
      String(url).includes('/synonyms/') ? synonyms(['water']) : waterProperties,
    );
    const retried = await client.identify('O');

    expect(retried.ok).toBe(true);
    if (!retried.ok || !retried.value) throw new Error('expected an identity');
    expect(retried.value.title).toBe('Water');
  });

  it('spaces successive requests to stay under the 5 per second ceiling', async () => {
    const started: number[] = [];
    fetchMock.mockImplementation(async (url: string) => {
      started.push(Date.now());
      return String(url).includes('/synonyms/') ? synonyms([]) : waterProperties;
    });

    await Promise.all([client.identify('O'), client.identify('C'), client.identify('N')]);

    expect(started.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < started.length; i += 1) {
      // 220 ms nominal; a small tolerance keeps this from flaking on timer jitter.
      expect(started[i]! - started[i - 1]!).toBeGreaterThanOrEqual(200);
    }
  });

  it('rejects an empty structure', async () => {
    const result = await client.identify('');

    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a structure too large to be a real molecule', async () => {
    const result = await client.identify('C'.repeat(401));

    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
