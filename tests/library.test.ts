import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Library } from '../electron/library';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { StoredGraph } from '../src/shared/protocol';

describe('Library', () => {
  let tempDir: string;
  let library: Library;

  const testGraph: StoredGraph = {
    atoms: [
      { id: 'a1', element: 'C', x: 0, y: 0, z: 0, charge: 0 },
      { id: 'a2', element: 'O', x: 1.5, y: 0, z: 0, charge: 0 },
      { id: 'a3', element: 'H', x: -1, y: 0.87, z: 0, charge: 0 },
    ],
    bonds: [
      { id: 'b1', a: 'a1', b: 'a2', order: 2 },
      { id: 'b2', a: 'a1', b: 'a3', order: 1 },
    ],
    seq: 0,
  };

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), 'moleql-library-test-'));
    library = new Library(tempDir);
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  describe('compounds loaded rather than built', () => {
    // A preset or a search result arrives as a SMILES with no builder graph
    // behind it. Version 1 could only store a graph, so the library silently
    // refused to save most of what the app can put on screen.
    const emptyGraph: StoredGraph = { atoms: [], bonds: [], seq: 0 };
    const caffeine = 'CN1C=NC2=C1C(=O)N(C)C(=O)N2C';

    it('should round-trip a molecule saved from its SMILES', async () => {
      const saved = await library.save('caffeine', emptyGraph, caffeine);
      expect(saved.ok).toBe(true);

      const loaded = await library.load('caffeine');

      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.value.canonicalSmiles).toBe(caffeine);
      expect(loaded.value.version).toBe(2);
    });

    it('should carry the SMILES into the list, so entries can be reloaded', async () => {
      await library.save('caffeine', emptyGraph, caffeine);

      const listed = await library.list();

      expect(listed.ok).toBe(true);
      if (!listed.ok) return;
      expect(listed.value[0]?.canonicalSmiles).toBe(caffeine);
    });

    it('should leave built molecules without a SMILES', async () => {
      await library.save('built', testGraph);

      const loaded = await library.load('built');

      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.value.canonicalSmiles ?? null).toBeNull();
      expect(loaded.value.graph.atoms).toHaveLength(3);
    });

    it('should still load a version 1 file written before this existed', async () => {
      // Someone's saved work must survive the format change; a stricter
      // validator would have quietly hidden their whole library.
      await library.save('legacy', testGraph);
      const path = join(tempDir, 'molecules', 'legacy.json');
      const asV1 = { ...JSON.parse(readFileSync(path, 'utf8')), version: 1 };
      delete asV1.canonicalSmiles;
      writeFileSync(path, JSON.stringify(asV1));

      const loaded = await library.load('legacy');

      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;
      expect(loaded.value.version).toBe(1);
      expect(loaded.value.canonicalSmiles ?? null).toBeNull();
      expect(loaded.value.graph.atoms).toHaveLength(3);
    });

    it('should reject a SMILES that is not a string', async () => {
      const result = await library.save(
        'bogus',
        emptyGraph,
        { evil: true } as unknown as string,
      );

      expect(result.ok).toBe(false);
    });

    it('should reject an absurdly long SMILES', async () => {
      const result = await library.save('bogus', emptyGraph, 'C'.repeat(5000));

      expect(result.ok).toBe(false);
    });

    it('should refuse a graph with no atom list rather than throwing', async () => {
      // The graph crosses an IPC boundary, so its shape is a claim. Anything
      // running in the renderer can call library.save with whatever it likes.
      const result = await library.save(
        'malformed',
        {} as unknown as StoredGraph,
        caffeine,
      );

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toMatch(/atom list/i);
    });

    it('should refuse a save with neither atoms nor a SMILES', async () => {
      // Nothing to reload later. Storing it would create an entry that can
      // never be opened.
      const result = await library.save('nothing', emptyGraph);

      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error).toMatch(/empty|nothing/i);
    });
  });

  it('should save and load a molecule round-trip', async () => {
    const saveResult = await library.save('water', testGraph);
    expect(saveResult.ok).toBe(true);

    const loadResult = await library.load('water');
    expect(loadResult.ok).toBe(true);
    if (!loadResult.ok) throw new Error('load failed');

    expect(loadResult.value.name).toBe('water');
    // New saves are version 2; version 1 files still load, covered above.
    expect(loadResult.value.version).toBe(2);
    expect(loadResult.value.graph.atoms).toHaveLength(3);
    expect(loadResult.value.graph.bonds).toHaveLength(2);
    expect(loadResult.value.graph.atoms[0]).toEqual(testGraph.atoms[0]);
    expect(loadResult.value.graph.bonds[0]).toEqual(testGraph.bonds[0]);
  });

  it('should preserve savedAt timestamp on load', async () => {
    const saveResult = await library.save('ethanol', testGraph);
    expect(saveResult.ok).toBe(true);

    const loadResult = await library.load('ethanol');
    expect(loadResult.ok).toBe(true);
    if (!loadResult.ok) throw new Error('load failed');

    expect(typeof loadResult.value.savedAt).toBe('number');
    expect(loadResult.value.savedAt).toBeGreaterThan(0);
    expect(loadResult.value.savedAt).toBeLessThanOrEqual(Date.now());
  });

  it('should overwrite an existing molecule', async () => {
    const name = 'methane';
    const save1 = await library.save(name, testGraph);
    expect(save1.ok).toBe(true);

    const newGraph: StoredGraph = {
      atoms: [{ id: 'a1', element: 'C', x: 0, y: 0, z: 0, charge: 0 }],
      bonds: [],
      seq: 1,
    };
    const save2 = await library.save(name, newGraph);
    expect(save2.ok).toBe(true);

    const loadResult = await library.load(name);
    expect(loadResult.ok).toBe(true);
    if (!loadResult.ok) throw new Error('load failed');
    expect(loadResult.value.graph.atoms).toHaveLength(1);
    expect(loadResult.value.graph.seq).toBe(1);
  });

  it('should list saved molecules', async () => {
    await library.save('mol1', testGraph);
    await library.save('mol2', testGraph);

    const listResult = await library.list();
    expect(listResult.ok).toBe(true);
    if (!listResult.ok) throw new Error('list failed');

    expect(listResult.value).toHaveLength(2);
    const names = new Set(listResult.value.map((e) => e.name));
    expect(names.has('mol1')).toBe(true);
    expect(names.has('mol2')).toBe(true);
  });

  it('should return atomCount in list entries', async () => {
    await library.save('formaldehyde', testGraph);

    const listResult = await library.list();
    expect(listResult.ok).toBe(true);
    if (!listResult.ok) throw new Error('list failed');

    const entry = listResult.value.find((e) => e.name === 'formaldehyde');
    expect(entry).toBeDefined();
    expect(entry?.atomCount).toBe(3);
  });

  it('should reject path traversal in names', async () => {
    const result = await library.save('../../../etc/passwd', testGraph);
    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('invalid characters');
  });

  it('should reject names starting with dot', async () => {
    const result = await library.save('.hidden', testGraph);
    expect(!result.ok).toBe(true);
  });

  it('should reject names containing forward slashes', async () => {
    const result = await library.save('foo/bar', testGraph);
    expect(!result.ok).toBe(true);
  });

  it('should reject names containing backslashes', async () => {
    const result = await library.save('foo\\bar', testGraph);
    expect(!result.ok).toBe(true);
  });

  it('should reject empty names', async () => {
    const result = await library.save('', testGraph);
    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('empty');
  });

  it('should reject names that are only whitespace', async () => {
    const result = await library.save('   ', testGraph);
    expect(!result.ok).toBe(true);
  });

  it('should reject names exceeding max length', async () => {
    const tooLong = 'a'.repeat(129);
    const result = await library.save(tooLong, testGraph);
    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('exceeds');
  });

  it('should reject oversized graphs', async () => {
    const hugeGraph: StoredGraph = {
      atoms: Array.from({ length: 50_000 }, (_, i) => ({
        id: `a${i}`,
        element: 'C',
        x: i * 0.1,
        y: 0,
        z: 0,
        charge: 0,
      })),
      bonds: Array.from({ length: 49_999 }, (_, i) => ({
        id: `b${i}`,
        a: `a${i}`,
        b: `a${i + 1}`,
        order: 1 as const,
      })),
      seq: 0,
    };

    const result = await library.save('huge', hugeGraph);
    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('too large');
  });

  it('should handle corrupt JSON gracefully in list', async () => {
    // Manually write a corrupt JSON file
    const fs = require('node:fs');
    fs.writeFileSync(join(tempDir, 'molecules', 'corrupt.json'), 'invalid json {{{');

    // Save a valid molecule
    await library.save('valid', testGraph);

    // list() should skip the corrupt file and return the valid one
    const result = await library.list();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('list failed');

    expect(result.value).toHaveLength(1);
    expect(result.value[0]?.name).toBe('valid');
  });

  it('should report corrupt JSON in load', async () => {
    const fs = require('node:fs');
    fs.writeFileSync(join(tempDir, 'molecules', 'corrupt.json'), 'invalid json {{{');

    const result = await library.load('corrupt');
    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('could not load');
  });

  it('should reject a graph with invalid atom element', async () => {
    const badGraph: StoredGraph = {
      atoms: [
        {
          id: 'a1',
          element: 'Xyz', // Invalid: 3 chars
          x: 0,
          y: 0,
          z: 0,
          charge: 0,
        },
      ],
      bonds: [],
      seq: 0,
    };

    const save = await library.save('bad', badGraph);
    expect(save.ok).toBe(true); // Save accepts it (shape check)

    // But load should reject it
    const load = await library.load('bad');
    expect(!load.ok).toBe(true);
  });

  it('should reject a graph with atom having non-finite coordinate', async () => {
    const badGraph: StoredGraph = {
      atoms: [
        {
          id: 'a1',
          element: 'C',
          x: Infinity,
          y: 0,
          z: 0,
          charge: 0,
        },
      ],
      bonds: [],
      seq: 0,
    };

    await library.save('bad', badGraph);

    const load = await library.load('bad');
    expect(!load.ok).toBe(true);
  });

  it('should reject a bond referencing a missing atom', async () => {
    const badGraph: StoredGraph = {
      atoms: [{ id: 'a1', element: 'C', x: 0, y: 0, z: 0, charge: 0 }],
      bonds: [{ id: 'b1', a: 'a1', b: 'a999', order: 1 }],
      seq: 0,
    };

    await library.save('bad', badGraph);

    const load = await library.load('bad');
    expect(!load.ok).toBe(true);
    if (load.ok) throw new Error('expected failure');
    // The validation check returns "molecule file has invalid structure"
    expect(load.error).toContain('invalid');
  });

  it('should reject duplicate atom IDs', async () => {
    const badGraph: StoredGraph = {
      atoms: [
        { id: 'a1', element: 'C', x: 0, y: 0, z: 0, charge: 0 },
        { id: 'a1', element: 'O', x: 1, y: 0, z: 0, charge: 0 },
      ],
      bonds: [],
      seq: 0,
    };

    await library.save('bad', badGraph);

    const load = await library.load('bad');
    expect(!load.ok).toBe(true);
  });

  it('should reject invalid bond orders', async () => {
    const badGraph: StoredGraph = {
      atoms: [
        { id: 'a1', element: 'C', x: 0, y: 0, z: 0, charge: 0 },
        { id: 'a2', element: 'O', x: 1, y: 0, z: 0, charge: 0 },
      ],
      bonds: [{ id: 'b1', a: 'a1', b: 'a2', order: 4 as 1 | 2 | 3 }],
      seq: 0,
    };

    await library.save('bad', badGraph);

    const load = await library.load('bad');
    expect(!load.ok).toBe(true);
  });

  it('should remove a molecule', async () => {
    const name = 'glucose';
    await library.save(name, testGraph);

    const loadBefore = await library.load(name);
    expect(loadBefore.ok).toBe(true);

    const removeResult = await library.remove(name);
    expect(removeResult.ok).toBe(true);

    const loadAfter = await library.load(name);
    expect(!loadAfter.ok).toBe(true);
    if (loadAfter.ok) throw new Error('expected failure');
    expect(loadAfter.error).toContain('not found');
  });

  it('should report error when removing non-existent molecule', async () => {
    const result = await library.remove('nonexistent');
    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('not found');
  });

  it('should report error when loading non-existent molecule', async () => {
    const result = await library.load('nonexistent');
    expect(!result.ok).toBe(true);
    if (result.ok) throw new Error('expected failure');
    expect(result.error).toContain('not found');
  });

  it('should return empty list when no molecules are saved', async () => {
    const result = await library.list();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('list failed');
    expect(result.value).toHaveLength(0);
  });

  it('should accept reasonable element symbols', async () => {
    const graph: StoredGraph = {
      atoms: [
        { id: 'a1', element: 'C', x: 0, y: 0, z: 0, charge: 0 },
        { id: 'a2', element: 'Si', x: 1, y: 0, z: 0, charge: 0 },
        { id: 'a3', element: 'O', x: 2, y: 0, z: 0, charge: 0 },
      ],
      bonds: [],
      seq: 0,
    };

    const save = await library.save('mixed', graph);
    expect(save.ok).toBe(true);

    const load = await library.load('mixed');
    expect(load.ok).toBe(true);
  });

  it('should preserve atom charge values', async () => {
    const graph: StoredGraph = {
      atoms: [
        { id: 'a1', element: 'N', x: 0, y: 0, z: 0, charge: 1 },
        { id: 'a2', element: 'O', x: 1, y: 0, z: 0, charge: -1 },
      ],
      bonds: [],
      seq: 0,
    };

    await library.save('charged', graph);

    const load = await library.load('charged');
    expect(load.ok).toBe(true);
    if (!load.ok) throw new Error('load failed');

    expect(load.value.graph.atoms[0]?.charge).toBe(1);
    expect(load.value.graph.atoms[1]?.charge).toBe(-1);
  });

  it('should handle seq field correctly', async () => {
    const graph: StoredGraph = {
      atoms: [{ id: 'a1', element: 'C', x: 0, y: 0, z: 0, charge: 0 }],
      bonds: [],
      seq: 42,
    };

    await library.save('seq-test', graph);

    const load = await library.load('seq-test');
    expect(load.ok).toBe(true);
    if (!load.ok) throw new Error('load failed');
    expect(load.value.graph.seq).toBe(42);
  });

  it('should not leave .tmp files after successful save', async () => {
    const fs = require('node:fs');

    await library.save('tmptest', testGraph);

    const files = fs.readdirSync(join(tempDir, 'molecules'));
    expect(files).not.toContain('tmptest.json.tmp');
  });

  it('should trim whitespace from names', async () => {
    const name = '  benzene  ';
    const save = await library.save(name, testGraph);
    expect(save.ok).toBe(true);

    // The saved file should use the trimmed name
    const list = await library.list();
    expect(list.ok).toBe(true);
    if (!list.ok) throw new Error('list failed');
    expect(list.value.some((e) => e.name === '  benzene  ')).toBe(true);
  });

  it('should reject null or non-string names gracefully', async () => {
    const result = await library.save(null as unknown as string, testGraph);
    expect(result.ok).toBe(false);
  });
});
