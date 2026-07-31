/**
 * Compound search by name.
 *
 * Formula search shipped first, which meant the only way to find anything was
 * to already know its formula — the wrong demand to make of a learner who knows
 * the word "caffeine". These tests pin the parts that are easy to get subtly
 * wrong: the URL encoding of a human-typed name, the 404-means-no-match path,
 * and the cap being disclosed against the true total rather than silently
 * truncating.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FormulaSearch } from '../electron/pubchem-formula';

const json = (payload: unknown) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  json: async () => payload,
});

const notFound = { ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) };

describe('FormulaSearch.searchName', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  let search: FormulaSearch;

  const cids = json({ IdentifierList: { CID: [2519, 5429] } });
  const properties = json({
    PropertyTable: {
      Properties: [
        {
          CID: 2519,
          Title: 'Caffeine',
          MolecularFormula: 'C8H10N4O2',
          MolecularWeight: '194.19',
          CanonicalSMILES: 'CN1C=NC2=C1C(=O)N(C)C(=O)N2C',
        },
        {
          CID: 5429,
          Title: 'Theophylline',
          MolecularFormula: 'C7H8N4O2',
          MolecularWeight: '180.16',
          CanonicalSMILES: 'CN1C2=C(C(=O)N(C1=O)C)NC=N2',
        },
      ],
    },
  });

  beforeEach(() => {
    fetchMock = vi.fn();
    search = new FormulaSearch(fetchMock as unknown as typeof fetch, {
      sleep: async () => undefined,
    });
  });

  it('finds compounds by name and returns metadata only', async () => {
    fetchMock.mockResolvedValueOnce(cids).mockResolvedValueOnce(properties);

    const result = await search.searchName('caffeine', 20);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.query).toBe('caffeine');
    expect(result.value.hits).toHaveLength(2);
    expect(result.value.hits[0]?.title).toBe('Caffeine');
    expect(result.value.hits[0]?.canonicalSmiles).toBe('CN1C=NC2=C1C(=O)N(C)C(=O)N2C');
  });

  it('encodes names that would otherwise break the URL path', async () => {
    // "acetic acid" is an ordinary thing to type, and a raw space in a
    // PUG-REST path is a malformed request.
    fetchMock.mockResolvedValueOnce(cids).mockResolvedValueOnce(properties);

    await search.searchName('acetic acid', 20);

    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain('/compound/name/');
    expect(url).not.toContain('acetic acid');
    expect(url).toContain('acetic%20acid');
  });

  it('reports an unknown name as an empty result, not a failure', async () => {
    // PubChem answers 404 for a name it does not know. A compound nobody has
    // heard of is a normal outcome of a search box.
    fetchMock.mockResolvedValueOnce(notFound);

    const result = await search.searchName('nonexistium', 20);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.hits).toEqual([]);
    expect(result.value.total).toBe(0);
  });

  it('discloses the cap against the true total', async () => {
    fetchMock
      .mockResolvedValueOnce(json({ IdentifierList: { CID: [2519, 5429] } }))
      .mockResolvedValueOnce(properties);

    const result = await search.searchName('caffeine', 1);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.total).toBe(2);
    expect(result.value.cap).toBe(1);
    // Only the capped subset is ever requested — the point of the cap is to
    // not fetch what will not be shown.
    const propertyUrl = String(fetchMock.mock.calls[1]?.[0]);
    expect(propertyUrl).toContain('/cid/2519/');
    expect(propertyUrl).not.toContain('5429');
  });

  it('rejects an empty name without calling PubChem', async () => {
    const result = await search.searchName('   ', 20);

    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a nonsensical cap', async () => {
    const result = await search.searchName('caffeine', 0);

    expect(result.ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers a repeat search from cache', async () => {
    fetchMock.mockResolvedValueOnce(cids).mockResolvedValueOnce(properties);

    await search.searchName('caffeine', 20);
    await search.searchName('caffeine', 20);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('does not confuse a name search with a formula search of the same text', async () => {
    // "C8H10N4O2" is a legal thing to type into either box, and the two
    // endpoints answer different questions. One cache keyed on the bare string
    // would serve the wrong one.
    fetchMock
      .mockResolvedValueOnce(json({ IdentifierList: { CID: [2519] } }))
      .mockResolvedValueOnce(properties)
      .mockResolvedValueOnce(json({ IdentifierList: { CID: [2519] } }))
      .mockResolvedValueOnce(properties);

    await search.searchName('C8H10N4O2', 20);
    await search.search('C8H10N4O2', 20);

    const first = String(fetchMock.mock.calls[0]?.[0]);
    const third = String(fetchMock.mock.calls[2]?.[0]);
    expect(first).toContain('/compound/name/');
    expect(third).toContain('/compound/fastformula/');
  });

  it('surfaces a busy PubChem as a retryable message', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
      json: async () => ({}),
    });

    const result = await search.searchName('caffeine', 20);

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toMatch(/busy/i);
  });
});
