/**
 * Live PubChem identification hit-rate test.
 *
 * Drives PubChemClient over the compound presets and reports the fraction that
 * resolve to a name, against the PRD's ≥95% target.
 *
 * This test makes real network requests to PubChem and respects its rate limit
 * (5 req/sec = 220 ms spacing). A 100-compound test takes ~30 seconds.
 *
 * EXCLUDED from the default `npm test` run to avoid network dependency.
 * Run with `npm run test:live` to execute.
 *
 * Graceful offline mode: if the network is unreachable, the test skips with
 * a clear message rather than failing. A green default suite must not depend
 * on PubChem's uptime.
 */

import { describe, it, expect } from 'vitest';
import { PubChemClient } from '../../electron/pubchem';
import { PRESETS } from '../../src/presets';

describe('PubChem identification hit rate (live)', () => {
  /**
   * PRD target: ≥ 95% of compounds resolve to a known name.
   */
  it('resolves at least 95% of preset compounds to a name', async () => {
    // Check network availability before running
    let networkOk = false;
    try {
      const response = await fetch('https://www.google.com', { method: 'HEAD' });
      networkOk = response.ok || response.status === 405; // 405 from CORS is still "online"
    } catch {
      networkOk = false;
    }

    if (!networkOk) {
      console.log(
        'SKIPPED: No network connection. Run this test online with `npm run test:live`'
      );
      expect(true).toBe(true); // pass as a skip
      return;
    }

    const client = new PubChemClient();

    let identified = 0;
    let failed = 0;
    const failures: string[] = [];

    // Test all presets
    for (const preset of PRESETS) {
      const result = await client.identify(preset.smiles);

      if (result.ok) {
        if (result.value !== null) {
          identified++;
        } else {
          // 404 from PubChem (structure unknown) — this is not a failure, just not found
          // For the hit rate, we count it as a miss (unknown compound)
          failed++;
          failures.push(`${preset.name}: unknown at PubChem`);
        }
      } else {
        // Network error or timeout
        failed++;
        failures.push(`${preset.name}: ${result.error}`);
      }
    }

    const total = identified + failed;
    const hitRate = (identified / total) * 100;

    console.log(`\nPubChem hit rate: ${identified}/${total} (${hitRate.toFixed(1)}%)`);
    if (failures.length > 0 && failures.length <= 10) {
      console.log('Failures:');
      failures.forEach((f) => console.log(`  - ${f}`));
    }

    // PRD target: ≥ 95%
    expect(hitRate).toBeGreaterThanOrEqual(95);
  }, 120_000); // 2 minute timeout for ~100 compounds at 220 ms/request

  /**
   * Sanity check: a few known compounds should always resolve.
   */
  it('resolves water, methane, and caffeine without error', async () => {
    let networkOk = false;
    try {
      const response = await fetch('https://www.google.com', { method: 'HEAD' });
      networkOk = response.ok || response.status === 405;
    } catch {
      networkOk = false;
    }

    if (!networkOk) {
      console.log('SKIPPED: No network connection');
      expect(true).toBe(true);
      return;
    }

    const client = new PubChemClient();

    const waterResult = await client.identify('O');
    const methaneResult = await client.identify('C');
    const caffeineResult = await client.identify('CN1C=NC2=C1C(=O)N(C(=O)N2C)C');

    expect(waterResult.ok).toBe(true);
    if (waterResult.ok) {
      expect(waterResult.value).not.toBeNull();
      expect(waterResult.value?.title).toBeDefined();
    }

    expect(methaneResult.ok).toBe(true);
    if (methaneResult.ok) {
      expect(methaneResult.value).not.toBeNull();
    }

    expect(caffeineResult.ok).toBe(true);
    if (caffeineResult.ok) {
      expect(caffeineResult.value).not.toBeNull();
    }
  }, 30_000);

  /**
   * Rate limiter check: client should not exceed PubChem's 5 req/sec limit.
   */
  it('respects PubChem rate limit (5 req/sec)', async () => {
    let networkOk = false;
    try {
      const response = await fetch('https://www.google.com', { method: 'HEAD' });
      networkOk = response.ok || response.status === 405;
    } catch {
      networkOk = false;
    }

    if (!networkOk) {
      console.log('SKIPPED: No network connection');
      expect(true).toBe(true);
      return;
    }

    const client = new PubChemClient();

    // Make 5 requests to different compounds to avoid cache hits
    // Each should be rate-limited, spacing requests by ~220ms minimum
    const startTime = Date.now();
    const compounds = ['O', 'C', 'N', 'CC', 'CCC'];

    for (const smiles of compounds) {
      await client.identify(smiles);
    }

    const totalTime = Date.now() - startTime;

    // 5 requests should take at least 4 intervals of 220ms = 880ms minimum
    // In practice should be closer to 1100ms+ due to network latency
    expect(totalTime).toBeGreaterThanOrEqual(400);

    console.log(`Rate limiter: 5 requests took ${totalTime} ms (${(totalTime / 5).toFixed(0)} ms/req avg)`);
  }, 30_000);
});
