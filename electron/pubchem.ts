/**
 * Compound identification against PubChem PUG-REST.
 *
 * Lives in the main process on purpose. The renderer keeps a CSP that blocks
 * every external host — camera frames and molecules stay local — so the one
 * outbound call the MVP makes crosses a single audited seam instead of loosening
 * the renderer's policy.
 *
 * PubChem allows 5 requests/second and blocks abusers, so calls are serialized
 * through one queue with a minimum spacing, and answers are cached by SMILES. A
 * miss is a normal outcome rather than an error: a structure no database knows is
 * exactly what a playground should let someone build.
 */

import { err, ok, type Identity, type Result } from '../src/shared/protocol';

const BASE = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
/** 5 req/s is the published ceiling; 220 ms of spacing keeps us under it. */
const MIN_SPACING_MS = 220;
const TIMEOUT_MS = 8_000;
/** Ample for anything a builder can assemble, but still a bound. */
const MAX_SMILES_LENGTH = 400;
const MAX_SYNONYMS = 8;
const CACHE_LIMIT = 500;

/**
 * One property row from PUG-REST. `MolecularWeight` arrives as a STRING
 * ("18.015"), which is why it is parsed rather than type-checked as a number.
 */
interface PropertyRow {
  CID?: number;
  Title?: string;
  IUPACName?: string;
  MolecularFormula?: string;
  MolecularWeight?: string | number;
}

/** Serializes calls and spaces them out, so the limit holds however eagerly the renderer asks. */
class RateLimiter {
  private last = 0;
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const scheduled = this.tail.then(async () => {
      const wait = this.last + MIN_SPACING_MS - Date.now();
      if (wait > 0) await new Promise((resume) => setTimeout(resume, wait));
      this.last = Date.now();
      return task();
    });
    // The chain has to survive a rejection, or one failure stalls every later call.
    this.tail = scheduled.catch(() => undefined);
    return scheduled;
  }
}

const numeric = (value: string | number | undefined): number | null => {
  if (value == null) return null;
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export class PubChemClient {
  /**
   * Only definitive answers are cached — an identity, or a confirmed "PubChem
   * does not know this". Caching a network failure would make one moment offline
   * permanent for the rest of the session.
   */
  private readonly cache = new Map<string, Identity | null>();
  private readonly limiter = new RateLimiter();

  constructor(private readonly fetchImpl: typeof fetch = fetch) {}

  async identify(smiles: string): Promise<Result<Identity | null>> {
    if (typeof smiles !== 'string' || smiles.trim() === '') {
      return err('no structure to identify');
    }
    if (smiles.length > MAX_SMILES_LENGTH) {
      return err(`structure too large to identify (${smiles.length} characters)`);
    }
    const key = smiles.trim();
    if (this.cache.has(key)) return ok(this.cache.get(key) ?? null);

    const properties = await this.fetchProperties(key);
    if (!properties.ok) return properties;

    const row = properties.value;
    const cid = row?.CID;
    if (!row || typeof cid !== 'number') {
      this.remember(key, null);
      return ok(null);
    }

    const identity: Identity = {
      cid,
      title: row.Title ?? null,
      iupacName: row.IUPACName ?? null,
      formula: row.MolecularFormula ?? null,
      molecularWeight: numeric(row.MolecularWeight),
      synonyms: await this.fetchSynonyms(cid),
      sourceUrl: `https://pubchem.ncbi.nlm.nih.gov/compound/${cid}`,
    };
    this.remember(key, identity);
    return ok(identity);
  }

  private remember(key: string, value: Identity | null): void {
    if (this.cache.size >= CACHE_LIMIT) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(key, value);
  }

  private async fetchProperties(smiles: string): Promise<Result<PropertyRow | null>> {
    const url = `${BASE}/compound/smiles/property/Title,IUPACName,MolecularFormula,MolecularWeight/JSON`;
    // POSTed as a form body: SMILES contain characters (#, +, /) that are hostile
    // in a URL path, and PubChem documents this as the way around it.
    const response = await this.send(url, new URLSearchParams({ smiles }));
    if (!response.ok) return response;
    if (response.value === null) return ok(null);

    const payload = response.value as { PropertyTable?: { Properties?: PropertyRow[] } };
    return ok(payload.PropertyTable?.Properties?.[0] ?? null);
  }

  /** Best-effort: synonyms are a nicety, so a failure here must not lose the name. */
  private async fetchSynonyms(cid: number): Promise<string[]> {
    const response = await this.send(`${BASE}/compound/cid/${cid}/synonyms/JSON`);
    if (!response.ok || response.value === null) return [];
    const payload = response.value as {
      InformationList?: { Information?: Array<{ Synonym?: string[] }> };
    };
    const list = payload.InformationList?.Information?.[0]?.Synonym ?? [];
    return list.filter((entry) => typeof entry === 'string').slice(0, MAX_SYNONYMS);
  }

  /** `null` for a 404 (unknown compound); an error for anything genuinely wrong. */
  private send(url: string, body?: URLSearchParams): Promise<Result<unknown | null>> {
    return this.limiter.run(async () => {
      try {
        const response = await this.fetchImpl(url, {
          method: body ? 'POST' : 'GET',
          headers: body
            ? { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }
            : { accept: 'application/json' },
          body,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (response.status === 404) return ok(null);
        if (response.status === 429 || response.status === 503) {
          return err('PubChem is busy — identification will be retried later');
        }
        if (!response.ok) {
          return err(`PubChem returned ${response.status} ${response.statusText}`);
        }
        return ok((await response.json()) as unknown);
      } catch (cause) {
        const reason = cause instanceof Error ? cause.message : String(cause);
        // Offline is the expected case here, and the app stays fully usable.
        return err(`could not reach PubChem (${reason})`);
      }
    });
  }
}
