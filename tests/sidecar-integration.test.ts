/**
 * Drives the real Python process through the real supervisor.
 *
 * The pytest suite proves the chemistry; this proves the seam — that a request
 * written by Node is understood by Python, that responses match ids, and that a
 * malformed request comes back as a failure instead of hanging the app. Those
 * are exactly the failures that would look like "the app froze".
 *
 * Skipped when the venv is absent, so a fresh clone can run `npm test` before
 * `npm run setup:py`.
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { Sidecar, resolvePaths } from '../electron/sidecar';
import { PROTOCOL_VERSION } from '../src/shared/protocol';
import type { Analysis, Conformer, SidecarInfo } from '../src/shared/protocol';

const appRoot = path.resolve(import.meta.dirname, '..');
const paths = resolvePaths(appRoot);
const installed = existsSync(paths.python);

const sidecar = new Sidecar(paths);
afterAll(() => sidecar.dispose());

describe.skipIf(!installed)('sidecar transport', () => {
  it('answers a ping with the RDKit version and protocol version', async () => {
    const result = await sidecar.request<SidecarInfo>('ping');

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Against the constant, not a literal: the whole point of this assertion is
    // that Python and TypeScript agree on the version, and a hard-coded number
    // silently stops testing that the moment the protocol moves.
    expect(result.value.protocolVersion).toBe(PROTOCOL_VERSION);
    expect(result.value.rdkitVersion).toMatch(/^\d{4}\./);
  });

  it('analyzes ethanol from SMILES without touching 3D geometry', async () => {
    const result = await sidecar.request<Analysis>('analyze', { smiles: 'CCO', addHs: true });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.valid).toBe(true);
    expect(result.value.formula).toBe('C2H6O');
    expect(result.value.canonicalSmiles).toBe('CCO');
  });

  it('returns a readable reason for a valence-illegal structure instead of failing', async () => {
    // Five bonds on a neutral nitrogen: impossible, and the reason is the
    // teaching moment the PRD asks for.
    const result = await sidecar.request<Analysis>('analyze', { smiles: 'C[N](C)(C)(C)C' });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.valid).toBe(false);
    expect(result.value.reason ?? '').not.toBe('');
  });

  it('solves a conformer with real 3D coordinates and names the force field', async () => {
    // Methane, not water: a three-atom molecule is genuinely planar, so a flat
    // z-column would prove nothing. Methane is tetrahedral or it is wrong.
    const result = await sidecar.request<Conformer>('conformer', { smiles: 'C', addHs: true });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.atoms).toBe(5);
    expect(result.value.fragments).toBe(1);
    expect(result.value.forcefield).toMatch(/MMFF94|UFF/);
    // A z-column of zeroes is exactly the RDKit.js failure mode the Phase 1
    // spike caught, so assert the geometry is genuinely three-dimensional.
    const zColumn = result.value.molblock
      .split('\n')
      .slice(4, 4 + result.value.atoms)
      .map((line) => Number.parseFloat(line.slice(20, 30)));
    expect(zColumn.some((z) => Math.abs(z) > 0.0001)).toBe(true);
  });

  it('keeps serving requests after a rejected one', async () => {
    const bad = await sidecar.request<Analysis>('analyze', { smiles: 'not a molecule at all' });
    const good = await sidecar.request<SidecarInfo>('ping');

    expect(bad.ok).toBe(false);
    expect(good.ok).toBe(true);
  });

  it('ignores an op smuggled through the payload', async () => {
    // The supervisor writes its own `op` last, so a caller cannot override it.
    const result = await sidecar.request<SidecarInfo>('ping', { op: 'nonsense' });

    expect(result.ok).toBe(true);
  });
});
