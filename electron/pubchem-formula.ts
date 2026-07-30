/**
 * PubChem formula search via PUG-REST fastformula endpoint.
 *
 * The endpoint may answer inline (with CIDs immediately) or hand back a ListKey
 * to poll. This module handles both paths, serializes calls through a rate
 * limiter to respect PubChem's 5 req/s ceiling, caches results by Hill formula,
 * and batch-fetches properties in a single request for the capped CID set.
 *
 * The caller asks for metadata only (title, formula, molecular weight, canonical
 * SMILES) — no structures are downloaded, ever.
 */

import { err, ok, type FormulaHit, type FormulaResults, type Result } from '../src/shared/protocol';

const BASE = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
/** 5 req/s is the published ceiling; 220 ms of spacing keeps us under it. */
const MIN_SPACING_MS = 220;
const POLL_INTERVAL_MS = 500;
const POLL_TIMEOUT_MS = 10_000;
const FETCH_TIMEOUT_MS = 8_000;
const MAX_FORMULA_LENGTH = 200;
const CACHE_LIMIT = 200;

/**
 * Rate limiter that serializes calls with a minimum spacing interval.
 * Failures are chained but do not stall later calls.
 */
class RateLimiter {
  private last = 0;
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const scheduled = this.tail.then(async () => {
      const wait = this.last + MIN_SPACING_MS - Date.now();
      if (wait > 0) await this.sleep(wait);
      this.last = Date.now();
      return task();
    });
    // The chain has to survive a rejection, or one failure stalls every later call.
    this.tail = scheduled.catch(() => undefined);
    return scheduled;
  }

  private async sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

/**
 * PubChem fastformula response shapes for validation and parsing.
 * These are the ACTUAL shapes PubChem returns; do not be creative here.
 */
interface Fault {
  Fault?: Array<{ Code?: string; Message?: string }>;
}

/**
 * PUG-REST wraps its answers in an envelope: CIDs arrive under `IdentifierList`
 * and an in-flight search under `Waiting`. Reading those keys at the top level
 * parses cleanly against a hand-written fixture and then finds nothing at all
 * against the live service, so the envelope is modelled explicitly.
 */
interface FastformulaResponse extends Fault {
  IdentifierList?: { CID?: number[] };
  Waiting?: { ListKey?: string; Message?: string };
}

/** Properties fetched from a CID list endpoint. */
interface PropertyRow {
  CID?: number;
  Title?: string;
  MolecularFormula?: string;
  MolecularWeight?: string | number;
  CanonicalSMILES?: string;
}

interface PropertyTable {
  Properties?: PropertyRow[];
}

interface PropertiesResponse {
  PropertyTable?: PropertyTable;
}

/** Parses numeric values from PubChem responses, which may send strings or numbers. */
const numeric = (value: string | number | undefined): number | null => {
  if (value == null) return null;
  const parsed = typeof value === 'number' ? value : Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Searches PubChem for a given Hill formula and returns metadata-only results.
 * Caches by Hill formula; inject fetch and sleep for testability.
 */
export class FormulaSearch {
  private readonly cache = new Map<string, FormulaResults>();
  private readonly limiter = new RateLimiter();
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(
    fetchImpl?: typeof fetch,
    opts?: { sleep?: (ms: number) => Promise<void> },
  ) {
    this.fetchImpl = fetchImpl ?? fetch;
    this.sleep = opts?.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  }

  /**
   * Search for a Hill formula and return a capped result set.
   * If the result is cached, answer immediately. Otherwise, poll PubChem
   * if needed, then batch-fetch properties for the capped subset.
   */
  async search(hillFormula: string, cap: number): Promise<Result<FormulaResults>> {
    // Input validation
    if (typeof hillFormula !== 'string' || hillFormula.trim() === '') {
      return err('formula must be a non-empty string');
    }
    if (hillFormula.length > MAX_FORMULA_LENGTH) {
      return err(`formula exceeds ${MAX_FORMULA_LENGTH} characters`);
    }
    if (!Number.isInteger(cap) || cap <= 0 || cap > 10_000) {
      return err('cap must be a positive integer up to 10,000');
    }

    const key = hillFormula.trim();
    if (this.cache.has(key)) {
      const cached = this.cache.get(key);
      if (!cached) return err('cache lookup failed');
      return ok(cached);
    }

    // Phase 1: Get CID list (inline or via ListKey polling)
    const cidResult = await this.getCids(key);
    if (!cidResult.ok) return cidResult;

    const { cids, total } = cidResult.value;

    // Phase 2: Batch-fetch properties for the capped subset
    if (cids.length === 0) {
      const result: FormulaResults = {
        formula: key,
        hits: Object.freeze([]),
        total: 0,
        cap,
      };
      this.rememberResult(key, result);
      return ok(result);
    }

    const cappedCids = cids.slice(0, cap);
    const propsResult = await this.fetchProperties(cappedCids);
    if (!propsResult.ok) return propsResult;

    const hits = propsResult.value;
    const result: FormulaResults = {
      formula: key,
      hits: Object.freeze(hits),
      total,
      cap,
    };
    this.rememberResult(key, result);
    return ok(result);
  }

  /**
   * Get CID list from PubChem, handling both inline response and ListKey polling.
   * Returns { cids, total } where total is the full count PubChem reports.
   */
  private async getCids(
    formula: string,
  ): Promise<Result<{ cids: number[]; total: number }>> {
    return this.limiter.run(async () => {
      const url = `${BASE}/compound/fastformula/${formula}/cids/JSON`;
      const response = await this.send(url);
      if (!response.ok) return response;

      const payload = response.value as FastformulaResponse | null;
      if (!payload) return ok({ cids: [], total: 0 });

      // Check for error
      if (payload.Fault && payload.Fault.length > 0) {
        const fault = payload.Fault[0];
        const msg = fault?.Message ?? 'unknown error';
        return err(`PubChem error: ${msg}`);
      }

      // Check for inline CID list
      const inline = payload.IdentifierList?.CID;
      if (inline && inline.length > 0) {
        return ok({ cids: inline, total: inline.length });
      }

      // Check for ListKey (async polling required)
      const listKey = payload.Waiting?.ListKey;
      if (listKey) {
        const listResult = await this.pollList(listKey);
        if (!listResult.ok) return listResult;
        return ok(listResult.value);
      }

      // Empty result — no compounds match the formula
      return ok({ cids: [], total: 0 });
    });
  }

  /**
   * Poll the ListKey endpoint until CIDs become available or timeout.
   * Polls on a bounded schedule with a hard overall timeout.
   */
  private async pollList(listKey: string): Promise<Result<{ cids: number[]; total: number }>> {
    const started = Date.now();

    while (true) {
      await this.sleep(POLL_INTERVAL_MS);

      const elapsed = Date.now() - started;
      if (elapsed > POLL_TIMEOUT_MS) {
        return err('formula search timed out waiting for PubChem');
      }

      const url = `${BASE}/compound/listkey/${listKey}/cids/JSON`;
      const response = await this.send(url);
      if (!response.ok) return response;

      const payload = response.value as FastformulaResponse | null;
      if (!payload) continue;

      // Check for error
      if (payload.Fault && payload.Fault.length > 0) {
        const fault = payload.Fault[0];
        const msg = fault?.Message ?? 'unknown error';
        return err(`PubChem error: ${msg}`);
      }

      // Check if CIDs are ready
      const ready = payload.IdentifierList?.CID;
      if (ready && ready.length > 0) {
        return ok({ cids: ready, total: ready.length });
      }

      // Still waiting — loop and retry
    }
  }

  /**
   * Fetch properties for a list of CIDs in a single batch request.
   * Do NOT fetch per CID; this is the whole point of the batch endpoint.
   */
  private async fetchProperties(cids: readonly number[]): Promise<Result<FormulaHit[]>> {
    return this.limiter.run(async () => {
      if (cids.length === 0) return ok([]);

      const cidList = cids.join(',');
      const url = `${BASE}/compound/cid/${cidList}/property/Title,MolecularFormula,MolecularWeight,CanonicalSMILES/JSON`;

      const response = await this.send(url);
      if (!response.ok) return response;

      const payload = response.value as PropertiesResponse | null;
      if (!payload) return ok([]);

      const rows = payload.PropertyTable?.Properties ?? [];
      const hits: FormulaHit[] = [];

      for (const row of rows) {
        if (!row || typeof row !== 'object') continue;

        const r = row as Record<string, unknown>;
        const cid = r.CID;

        if (typeof cid !== 'number') continue;

        hits.push({
          cid,
          title: typeof r.Title === 'string' ? r.Title : null,
          formula: typeof r.MolecularFormula === 'string' ? r.MolecularFormula : null,
          molecularWeight: numeric(r.MolecularWeight as string | number | undefined),
          canonicalSmiles: typeof r.CanonicalSMILES === 'string' ? r.CanonicalSMILES : null,
        });
      }

      return ok(hits);
    });
  }

  /**
   * Send a single HTTP request with timeout and standard error handling.
   * Returns null on 404, an error on any other failure.
   */
  private async send(url: string): Promise<Result<unknown | null>> {
    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (response.status === 404) return ok(null);
      if (response.status === 429 || response.status === 503) {
        return err('PubChem is busy — search will be retried later');
      }
      if (!response.ok) {
        return err(`PubChem returned ${response.status} ${response.statusText}`);
      }

      return ok((await response.json()) as unknown);
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      return err(`could not reach PubChem (${reason})`);
    }
  }

  /**
   * Cache a result with LRU eviction.
   */
  private rememberResult(formula: string, result: FormulaResults): void {
    if (this.cache.size >= CACHE_LIMIT) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(formula, result);
  }
}
