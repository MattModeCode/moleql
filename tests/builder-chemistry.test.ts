/**
 * The seam the unit suites can only cover in halves: a graph the builder
 * produced, serialized to a MOL block, understood by RDKit.
 *
 * This is where the PRD's payoff moment lives — "two H onto an O gives you bent
 * water at 104.5°" — and where the explicit-atom rule either holds or silently
 * turns a lone oxygen into water. Both are asserted against the real Python
 * process rather than a fake.
 *
 * Skipped when the venv is absent, so a fresh clone can run `npm test` before
 * `npm run setup:py`.
 */

import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

import { Sidecar, resolvePaths } from '../electron/sidecar';
import { addAtom, bondAtoms, emptyGraph, type MoleculeGraph } from '../src/builder/graph';
import { toMolBlock } from '../src/builder/molblock';
import type { Analysis, Conformer } from '../src/shared/protocol';

const paths = resolvePaths(path.resolve(import.meta.dirname, '..'));
const sidecar = new Sidecar(paths);
afterAll(() => sidecar.dispose());

/** Reads the 3D coordinates back out of a V2000 atom block. */
function coordinates(molblock: string, atomCount: number): number[][] {
  return molblock
    .split('\n')
    .slice(4, 4 + atomCount)
    .map((line) => [0, 10, 20].map((start) => Number.parseFloat(line.slice(start, start + 10))));
}

function angleAtFirst(points: number[][], i: number, j: number): number {
  const [cx, cy, cz] = points[0] as [number, number, number];
  const toVector = (index: number): [number, number, number] => {
    const [x, y, z] = points[index] as [number, number, number];
    return [x - cx, y - cy, z - cz];
  };
  const a = toVector(i);
  const b = toVector(j);
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const length = (v: [number, number, number]) => Math.hypot(v[0], v[1], v[2]);
  return (Math.acos(dot / (length(a) * length(b))) * 180) / Math.PI;
}

/** A central atom with `hydrogens` explicitly placed hydrogens bonded to it. */
function hydride(element: string, hydrogens: number): MoleculeGraph {
  let graph = addAtom(emptyGraph(), element, { x: 0, y: 0, z: 0 });
  const centre = graph.atoms[0]!.id;
  for (let i = 0; i < hydrogens; i += 1) {
    graph = addAtom(graph, 'H', { x: i + 1, y: 0, z: 0 });
    graph = bondAtoms(graph, centre, graph.atoms[graph.atoms.length - 1]!.id);
  }
  return graph;
}

describe.skipIf(!existsSync(paths.python))('a built structure through the chemistry engine', () => {
  it('leaves an oxygen the user dropped alone as atomic oxygen', async () => {
    const lone = addAtom(emptyGraph(), 'O', { x: 0, y: 0, z: 0 });

    const result = await sidecar.request<Analysis>('analyze', {
      molblock: toMolBlock(lone),
      addHs: false,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    // Never H2O: the user placed one atom, so the app must report one atom.
    expect(result.value.formula).toBe('O');
    expect(result.value.atomCount).toBe(1);
  });

  it('turns an oxygen and two hydrogens into water, bent at roughly 104 degrees', async () => {
    const molblock = toMolBlock(hydride('O', 2));

    const analysis = await sidecar.request<Analysis>('analyze', { molblock, addHs: false });
    expect(analysis.ok).toBe(true);
    if (!analysis.ok) return;
    expect(analysis.value.formula).toBe('H2O');
    expect(analysis.value.valid).toBe(true);

    const solved = await sidecar.request<Conformer>('conformer', { molblock, addHs: false });
    expect(solved.ok).toBe(true);
    if (!solved.ok) return;
    expect(solved.value.atoms).toBe(3);

    const angle = angleAtFirst(coordinates(solved.value.molblock, 3), 1, 2);
    expect(angle).toBeGreaterThan(95);
    expect(angle).toBeLessThan(115);
  });

  it('solves methane to a tetrahedral geometry, not a flat one', async () => {
    const molblock = toMolBlock(hydride('C', 4));

    const solved = await sidecar.request<Conformer>('conformer', { molblock, addHs: false });

    expect(solved.ok).toBe(true);
    if (!solved.ok) return;
    const points = coordinates(solved.value.molblock, 5);
    const angle = angleAtFirst(points, 1, 2);
    expect(angle).toBeGreaterThan(100);
    expect(angle).toBeLessThan(120);
    // Flat would put every hydrogen in one plane; tetrahedral cannot.
    const depths = points.map((p) => p[2]!);
    expect(Math.max(...depths) - Math.min(...depths)).toBeGreaterThan(0.5);
  });

  it('explains a nitrogen with five bonds instead of refusing it', async () => {
    const impossible = toMolBlock(hydride('N', 5));

    const result = await sidecar.request<Analysis>('analyze', {
      molblock: impossible,
      addHs: false,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.valid).toBe(false);
    // The reason is the teaching moment, so it has to be RDKit's own words.
    expect(result.value.reason ?? '').toMatch(/valence/i);
  });

  it('preserves atom order, which is what makes clicking an atom select the right one', async () => {
    // The renderer maps NGL's atom index onto its own atom list positionally, so
    // any reordering in the round trip would silently select the wrong atom.
    let graph = addAtom(emptyGraph(), 'O', { x: 0, y: 0, z: 0 });
    graph = addAtom(graph, 'C', { x: 1.5, y: 0, z: 0 });
    graph = bondAtoms(graph, graph.atoms[0]!.id, graph.atoms[1]!.id);
    graph = addAtom(graph, 'N', { x: 3, y: 0, z: 0 });
    graph = bondAtoms(graph, graph.atoms[1]!.id, graph.atoms[2]!.id);

    const solved = await sidecar.request<Conformer>('conformer', {
      molblock: toMolBlock(graph),
      addHs: false,
    });

    expect(solved.ok).toBe(true);
    if (!solved.ok) return;
    const symbols = solved.value.molblock
      .split('\n')
      .slice(4, 4 + 3)
      .map((line) => line.slice(31, 34).trim());
    expect(symbols).toEqual(['O', 'C', 'N']);
  });
});
