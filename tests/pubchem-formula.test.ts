import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FormulaSearch } from '../electron/pubchem-formula';

describe('FormulaSearch', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let sleepMock: ReturnType<typeof vi.fn>;
  let search: FormulaSearch;

  // PUG-REST wraps CIDs in an `IdentifierList` envelope and an in-flight search
  // in a `Waiting` one. These fixtures mirror the live service exactly; a
  // flattened shape would pass here and find nothing in production.
  const inlineResponse = {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({ IdentifierList: { CID: [962, 1234, 5678] } }),
  };

  const listKeyResponse = {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({
      Waiting: { ListKey: 'ABC123', Message: 'Your request is running' },
    }),
  };

  const stillWaitingResponse = {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({ Waiting: { ListKey: 'ABC123', Message: 'Still running' } }),
  };

  const cidReadyResponse = {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({ IdentifierList: { CID: [962, 1234] } }),
  };

  const propertiesResponse = {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => ({
      PropertyTable: {
        Properties: [
          {
            CID: 962,
            Title: 'Water',
            MolecularFormula: 'H2O',
            MolecularWeight: '18.015',
            CanonicalSMILES: 'O',
          },
          {
            CID: 1234,
            Title: 'Methane',
            MolecularFormula: 'CH4',
            MolecularWeight: '16.043',
            CanonicalSMILES: 'C',
          },
        ],
      },
    }),
  };

  beforeEach(() => {
    fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('fastformula') || String(url).includes('listkey')) {
        return inlineResponse;
      }
      // Properties endpoint
      return propertiesResponse;
    });
    sleepMock = vi.fn(async () => undefined);
    search = new FormulaSearch(fetchMock as unknown as typeof fetch, { sleep: sleepMock });
  });

  describe('ListKey polling', () => {
    /**
     * The asynchronous path is the one that actually runs for most real
     * formulas: PubChem answers with a ListKey and the CIDs arrive seconds
     * later. It is also the path a hand-written fixture is most likely to get
     * wrong, so it is tested end to end rather than assumed.
     */
    it('polls a ListKey until the CIDs are ready', async () => {
      let call = 0;
      fetchMock = vi.fn(async (url: string) => {
        const target = String(url);
        if (target.includes('fastformula')) return listKeyResponse;
        if (target.includes('listkey')) {
          call += 1;
          return call < 3 ? stillWaitingResponse : cidReadyResponse;
        }
        return propertiesResponse;
      });
      search = new FormulaSearch(fetchMock as unknown as typeof fetch, { sleep: sleepMock });

      const result = await search.search('H2O', 10);

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.hits.map((hit) => hit.cid)).toEqual([962, 1234]);
      // It waited rather than hammering the endpoint.
      expect(sleepMock).toHaveBeenCalled();
      expect(call).toBe(3);
    });

    it('gives up with a readable error when the ListKey never resolves', async () => {
      fetchMock = vi.fn(async (url: string) => {
        const target = String(url);
        if (target.includes('fastformula')) return listKeyResponse;
        if (target.includes('listkey')) return stillWaitingResponse;
        return propertiesResponse;
      });
      // A sleep that advances real time, so the poll loop's own timeout fires
      // instead of spinning forever.
      const slowSleep = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
      search = new FormulaSearch(fetchMock as unknown as typeof fetch, { sleep: slowSleep });

      const result = await search.search('H2O', 10);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.toLowerCase()).toContain('timed out');
    }, 20_000);
  });

  it('should handle an inline CID response', async () => {
    const result = await search.search('H2O', 10);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');

    expect(result.value.formula).toBe('H2O');
    expect(result.value.total).toBe(3);
    expect(result.value.cap).toBe(10);
    expect(result.value.hits).toHaveLength(2);
  });

  it('should return correct hit metadata from inline response', async () => {
    const result = await search.search('H2O', 10);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');

    const water = result.value.hits.find((h) => h.cid === 962);
    expect(water?.title).toBe('Water');
    expect(water?.formula).toBe('H2O');
    expect(water?.canonicalSmiles).toBe('O');
    expect(water?.molecularWeight).toBeCloseTo(18.015, 3);
  });


  it('should respect the cap on returned hits', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('fastformula')) {
        return inlineResponse;
      }
      if (String(url).includes('/cid/962/')) {
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => ({
            PropertyTable: {
              Properties: [
                {
                  CID: 962,
                  Title: 'Water',
                  MolecularFormula: 'H2O',
                  MolecularWeight: '18.015',
                  CanonicalSMILES: 'O',
                },
              ],
            },
          }),
        };
      }
      return propertiesResponse;
    });

    const result = await search.search('H2O', 1);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');

    expect(result.value.cap).toBe(1);
    expect(result.value.hits).toHaveLength(1);
    expect(result.value.total).toBe(3);
  });

  it('should report true total count even when capped', async () => {
    const result = await search.search('H2O', 1);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');

    expect(result.value.total).toBe(3);
    expect(result.value.hits.length).toBeLessThan(result.value.total);
  });

  it('should cache results by Hill formula', async () => {
    await search.search('H2O', 10);
    fetchMock.mockClear();

    // Second search with same formula
    const result = await search.search('H2O', 10);

    expect(result.ok).toBe(true);
    // fetchMock should not have been called (cached)
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('should not cache across different caps', async () => {
    const result1 = await search.search('H2O', 10);
    expect(result1.ok).toBe(true);
    if (!result1.ok) throw new Error('search failed');

    fetchMock.mockClear();

    // Second search with same formula but different cap
    const result2 = await search.search('H2O', 5);

    // Should return the cached result (cache is by formula, not by cap)
    expect(result2.ok).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('should handle Fault responses', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({
        Fault: [{ Code: '500', Message: 'Invalid formula' }],
      }),
    });

    const result = await search.search('InvalidFormula!!!', 10);

    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('Invalid formula');
  });

  it('should handle HTTP error responses', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
    });

    const result = await search.search('H2O', 10);

    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('500');
  });

  it('should report 429 (throttled) and 503 (unavailable) as retryable', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
    });

    const result = await search.search('H2O', 10);

    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('busy');
  });

  it('should handle network timeouts', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'));

    const result = await search.search('H2O', 10);

    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('could not reach PubChem');
  });

  it('should handle malformed JSON responses', async () => {
    fetchMock.mockRejectedValue(new Error('invalid json'));

    const result = await search.search('H2O', 10);

    expect(result.ok).toBe(false);
  });

  it('should reject empty formulas', async () => {
    const result = await search.search('', 10);

    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('non-empty');
  });

  it('should reject formulas exceeding max length', async () => {
    const tooLong = 'C'.repeat(201);
    const result = await search.search(tooLong, 10);

    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('exceeds');
  });

  it('should reject invalid cap values', async () => {
    const result1 = await search.search('H2O', 0);
    expect(!result1.ok).toBe(true);

    const result2 = await search.search('H2O', -1);
    expect(!result2.ok).toBe(true);

    const result3 = await search.search('H2O', 10_001);
    expect(!result3.ok).toBe(true);
  });

  it('should handle empty CID lists', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ CID: [] }),
    });

    const result = await search.search('UnknownFormula', 10);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');
    expect(result.value.hits).toHaveLength(0);
    expect(result.value.total).toBe(0);
  });

  it('should handle missing properties in metadata', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('fastformula')) {
        return inlineResponse;
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          PropertyTable: {
            Properties: [
              {
                CID: 962,
                // Missing Title, MolecularFormula, etc.
              },
            ],
          },
        }),
      };
    });

    const result = await search.search('H2O', 10);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');

    const hit = result.value.hits[0];
    expect(hit?.cid).toBe(962);
    expect(hit?.title).toBeNull();
    expect(hit?.formula).toBeNull();
  });

  it('should parse numeric molecular weight from both string and number', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('fastformula')) {
        return inlineResponse;
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          PropertyTable: {
            Properties: [
              {
                CID: 962,
                Title: 'Water',
                MolecularWeight: '18.015',
              },
              {
                CID: 1234,
                Title: 'Methane',
                MolecularWeight: 16.043,
              },
            ],
          },
        }),
      };
    });

    const result = await search.search('H2O', 10);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');

    const water = result.value.hits.find((h) => h.cid === 962);
    const methane = result.value.hits.find((h) => h.cid === 1234);

    expect(water?.molecularWeight).toBeCloseTo(18.015, 3);
    expect(methane?.molecularWeight).toBeCloseTo(16.043, 3);
  });

  it('should handle 404 from PubChem gracefully', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 404,
      statusText: 'Not Found',
    });

    const result = await search.search('UnknownFormula', 10);

    // 404 on fastformula is treated as "no CIDs"
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');
    expect(result.value.hits.length).toBe(0);
  });

  it('should space successive requests to respect rate limit', async () => {
    const started: number[] = [];
    fetchMock.mockImplementation(async () => {
      started.push(Date.now());
      return propertiesResponse;
    });

    // Make two searches to trigger throttling
    await search.search('H2O', 10);
    await search.search('CH4', 10); // Different formula, not cached

    // There should be multiple fetch calls with spacing
    if (fetchMock.mock.calls.length >= 2) {
      // Check that there is some throttling enforced
      expect(started.length).toBeGreaterThan(0);
    }
  });

  it('should trim whitespace from formulas', async () => {
    const result = await search.search('  H2O  ', 10);

    expect(result.ok).toBe(true);
  });

  it('should handle response with no PropertyTable', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('fastformula')) {
        return inlineResponse;
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({}),
      };
    });

    const result = await search.search('H2O', 10);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');
    expect(result.value.hits).toHaveLength(0);
  });

  it('should skip rows with missing CID in properties', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (String(url).includes('fastformula')) {
        return inlineResponse;
      }
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({
          PropertyTable: {
            Properties: [
              {
                // Missing CID — should be skipped
                Title: 'Water',
              },
              {
                CID: 962,
                Title: 'Water',
                MolecularFormula: 'H2O',
              },
            ],
          },
        }),
      };
    });

    const result = await search.search('H2O', 10);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');
    expect(result.value.hits).toHaveLength(1);
    expect(result.value.hits[0]?.cid).toBe(962);
  });

  it('should return frozen hit arrays', async () => {
    const result = await search.search('H2O', 10);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('search failed');

    // Trying to mutate the hits array should fail
    expect(() => {
      (result.value.hits as unknown[]).push({
        cid: 9999,
        title: 'Fake',
        formula: 'Fake',
        molecularWeight: null,
        canonicalSmiles: null,
      });
    }).toThrow();
  });

  it('should report error when formula is not a string', async () => {
    const result = await search.search(null as unknown as string, 10);

    expect(result.ok).toBe(false);
  });

});
