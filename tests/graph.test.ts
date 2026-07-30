/**
 * Tests for the immutable molecular graph.
 *
 * Covers immutability (input unchanged after every operation), id determinism,
 * incident bonds dropped with atoms, duplicate/self-bond rejection, bond-order
 * cycling, and unknown element rejection.
 */

import { describe, it, expect } from 'vitest';
import {
  emptyGraph,
  addAtom,
  removeAtom,
  moveAtom,
  bondAtoms,
  cycleBondOrder,
  removeBond,
  findBondBetween,
  neighbours,
  isEmpty,
  mergeGraphs,
} from '../src/builder/graph';

describe('graph', () => {
  describe('emptyGraph', () => {
    it('creates an empty graph with seq = 0', () => {
      // Arrange & Act
      const g = emptyGraph();

      // Assert
      expect(g.atoms).toHaveLength(0);
      expect(g.bonds).toHaveLength(0);
      expect(g.seq).toBe(0);
    });
  });

  describe('addAtom', () => {
    it('adds a single atom with deterministic id', () => {
      // Arrange
      const g0 = emptyGraph();

      // Act
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });

      // Assert
      expect(g1.atoms).toHaveLength(1);
      expect(g1.atoms[0]).toEqual({
        id: 'a1',
        element: 'C',
        x: 0,
        y: 0,
        z: 0,
        charge: 0,
      });
      expect(g1.seq).toBe(1);
    });

    it('generates ids from monotonic seq counter', () => {
      // Arrange
      const g0 = emptyGraph();

      // Act
      const g1 = addAtom(g0, 'H', { x: 1, y: 2, z: 3 });
      const g2 = addAtom(g1, 'C', { x: 4, y: 5, z: 6 });
      const g3 = addAtom(g2, 'O', { x: 7, y: 8, z: 9 });

      // Assert
      expect(g1.atoms[0]!.id).toBe('a1');
      expect(g2.atoms[1]!.id).toBe('a2');
      expect(g3.atoms[2]!.id).toBe('a3');
      expect(g3.seq).toBe(3);
    });

    it('preserves formal charge parameter', () => {
      // Arrange
      const g0 = emptyGraph();

      // Act
      const g1 = addAtom(g0, 'N', { x: 0, y: 0, z: 0 }, 1);

      // Assert
      expect(g1.atoms[0]!.charge).toBe(1);
    });

    it('rejects unknown element symbol', () => {
      // Arrange
      const g = emptyGraph();

      // Act & Assert
      expect(() => addAtom(g, 'Xx', { x: 0, y: 0, z: 0 })).toThrow(
        /Unknown element symbol/
      );
    });

    it('does not mutate the input graph', () => {
      // Arrange
      const g0 = emptyGraph();
      const snapshot0 = JSON.stringify(g0);

      // Act
      addAtom(g0, 'C', { x: 1, y: 2, z: 3 });

      // Assert (input unchanged)
      expect(JSON.stringify(g0)).toBe(snapshot0);
    });
  });

  describe('removeAtom', () => {
    it('removes an atom and its incident bonds', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 });
      const g3 = addAtom(g2, 'H', { x: -1, y: 0, z: 0 });
      const g4 = bondAtoms(g3, g1.atoms[0]!.id, g2.atoms[0]!.id);
      const g5 = bondAtoms(g4, g1.atoms[0]!.id, g3.atoms[0]!.id);

      // Act
      const g6 = removeAtom(g5, g1.atoms[0]!.id);

      // Assert
      expect(g6.atoms).toHaveLength(2); // only the two H's
      expect(g6.bonds).toHaveLength(0); // bonds to C removed
    });

    it('is a no-op if atom not found', () => {
      // Arrange
      const g = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const snapshot = JSON.stringify(g);

      // Act
      const result = removeAtom(g, 'a999');

      // Assert
      expect(JSON.stringify(result)).toBe(snapshot);
    });

    it('does not mutate the input graph', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const snapshot = JSON.stringify(g1);

      // Act
      removeAtom(g1, g1.atoms[0]!.id);

      // Assert
      expect(JSON.stringify(g1)).toBe(snapshot);
    });
  });

  describe('moveAtom', () => {
    it('moves an atom to a new position', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });

      // Act
      const g2 = moveAtom(g1, g1.atoms[0]!.id, { x: 1, y: 2, z: 3 });

      // Assert
      expect(g2.atoms[0]!).toEqual({
        id: 'a1',
        element: 'C',
        x: 1,
        y: 2,
        z: 3,
        charge: 0,
      });
    });

    it('is a no-op if atom not found', () => {
      // Arrange
      const g = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const snapshot = JSON.stringify(g);

      // Act
      const result = moveAtom(g, 'a999', { x: 1, y: 1, z: 1 });

      // Assert
      expect(JSON.stringify(result)).toBe(snapshot);
    });
  });

  describe('bondAtoms', () => {
    it('creates a bond between two atoms', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 });

      // Act
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id, 1);

      // Assert
      expect(g3.bonds).toHaveLength(1);
      expect(g3.bonds[0]!).toEqual({
        id: 'b3',
        a: g2.atoms[0]!.id,
        b: g2.atoms[1]!.id,
        order: 1,
      });
      expect(g3.seq).toBe(3);
    });

    it('rejects self-bonds', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });

      // Act
      const g2 = bondAtoms(g1, g1.atoms[0]!.id, g1.atoms[0]!.id);

      // Assert (no change)
      expect(g2.bonds).toHaveLength(0);
      expect(g2.seq).toBe(1);
    });

    it('rejects duplicate bonds', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 });
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id);

      // Act (try to bond again)
      const g4 = bondAtoms(g3, g2.atoms[0]!.id, g2.atoms[1]!.id);

      // Assert
      expect(g4.bonds).toHaveLength(1);
      expect(g4.seq).toBe(3); // no new seq used
    });

    it('detects duplicate bonds in either direction', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 });
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id);

      // Act (bond in opposite direction)
      const g4 = bondAtoms(g3, g2.atoms[1]!.id, g2.atoms[0]!.id);

      // Assert
      expect(g4.bonds).toHaveLength(1);
    });

    it('is a no-op if atom not found', () => {
      // Arrange
      const g = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const snapshot = JSON.stringify(g);

      // Act
      const result = bondAtoms(g, g.atoms[0]!.id, 'a999');

      // Assert
      expect(JSON.stringify(result)).toBe(snapshot);
    });
  });

  describe('cycleBondOrder', () => {
    it('cycles bond order 1 → 2', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'C', { x: 1, y: 0, z: 0 });
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id, 1);

      // Act
      const g4 = cycleBondOrder(g3, g3.bonds[0]!.id);

      // Assert
      expect(g4.bonds[0]!.order).toBe(2);
    });

    it('cycles bond order 2 → 3', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'C', { x: 1, y: 0, z: 0 });
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id, 2);

      // Act
      const g4 = cycleBondOrder(g3, g3.bonds[0]!.id);

      // Assert
      expect(g4.bonds[0]!.order).toBe(3);
    });

    it('cycles bond order 3 → 1', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'C', { x: 1, y: 0, z: 0 });
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id, 3);

      // Act
      const g4 = cycleBondOrder(g3, g3.bonds[0]!.id);

      // Assert
      expect(g4.bonds[0]!.order).toBe(1);
    });

    it('is a no-op if bond not found', () => {
      // Arrange
      const g = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const snapshot = JSON.stringify(g);

      // Act
      const result = cycleBondOrder(g, 'b999');

      // Assert
      expect(JSON.stringify(result)).toBe(snapshot);
    });
  });

  describe('removeBond', () => {
    it('removes a bond by id', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 });
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id);

      // Act
      const g4 = removeBond(g3, g3.bonds[0]!.id);

      // Assert
      expect(g4.bonds).toHaveLength(0);
      expect(g4.atoms).toHaveLength(2); // atoms still there
    });

    it('is a no-op if bond not found', () => {
      // Arrange
      const g = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const snapshot = JSON.stringify(g);

      // Act
      const result = removeBond(g, 'b999');

      // Assert
      expect(JSON.stringify(result)).toBe(snapshot);
    });
  });

  describe('findBondBetween', () => {
    it('finds a bond between two atoms', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 });
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id);

      // Act
      const bond = findBondBetween(g3, g2.atoms[0]!.id, g2.atoms[1]!.id);

      // Assert
      expect(bond).not.toBeNull();
      expect(bond?.id).toBe('b3');
    });

    it('finds a bond regardless of atom order', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 });
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id);

      // Act (reverse order)
      const bond = findBondBetween(g3, g2.atoms[1]!.id, g2.atoms[0]!.id);

      // Assert
      expect(bond).not.toBeNull();
      expect(bond?.id).toBe('b3');
    });

    it('returns null if no bond exists', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 });

      // Act
      const bond = findBondBetween(g2, g1.atoms[0]!.id, g2.atoms[0]!.id);

      // Assert
      expect(bond).toBeNull();
    });
  });

  describe('neighbours', () => {
    it('returns all atoms bonded to a given atom', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 });
      const g3 = addAtom(g2, 'H', { x: -1, y: 0, z: 0 });
      const g4 = bondAtoms(g3, g3.atoms[0]!.id, g3.atoms[1]!.id);
      const g5 = bondAtoms(g4, g3.atoms[0]!.id, g3.atoms[2]!.id);

      // Act
      const neighs = neighbours(g5, g3.atoms[0]!.id);

      // Assert
      expect(neighs).toHaveLength(2);
      expect(neighs.map(n => n.element)).toEqual(expect.arrayContaining(['H', 'H']));
    });

    it('returns empty array if atom has no bonds', () => {
      // Arrange
      const g = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });

      // Act
      const neighs = neighbours(g, g.atoms[0]!.id);

      // Assert
      expect(neighs).toHaveLength(0);
    });
  });

  describe('isEmpty', () => {
    it('returns true for an empty graph', () => {
      // Arrange & Act
      const g = emptyGraph();

      // Assert
      expect(isEmpty(g)).toBe(true);
    });

    it('returns false for a graph with atoms', () => {
      // Arrange
      const g = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });

      // Act & Assert
      expect(isEmpty(g)).toBe(false);
    });
  });

  describe('mergeGraphs', () => {
    it('merges two graphs with proper id remapping', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 }); // a1
      const g2 = addAtom(g1, 'O', { x: 1, y: 0, z: 0 }); // a2

      const g3 = emptyGraph();
      const g4 = addAtom(g3, 'H', { x: 0, y: 0, z: 0 }); // a1
      const g5 = addAtom(g4, 'N', { x: 1, y: 0, z: 0 }); // a2

      // Act
      const merged = mergeGraphs(g2, g5, { x: 0, y: 0, z: 0 });

      // Assert (ids unique)
      expect(merged.atoms).toHaveLength(4);
      expect(merged.atoms[0]!.id).toBe('a1'); // from g2
      expect(merged.atoms[1]!.id).toBe('a2'); // from g2
      expect(merged.atoms[2]!.id).toBe('a3'); // from g5 (remapped from a1)
      expect(merged.atoms[3]!.id).toBe('a4'); // from g5 (remapped from a2)
    });

    it('applies coordinate offset to b\'s atoms', () => {
      // Arrange
      const g0 = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const g1 = addAtom(emptyGraph(), 'O', { x: 1, y: 2, z: 3 });

      // Act
      const merged = mergeGraphs(g0, g1, { x: 10, y: 20, z: 30 });

      // Assert
      expect(merged.atoms[1]!).toEqual(
        expect.objectContaining({
          x: 11,
          y: 22,
          z: 33,
        })
      );
    });

    it('remaps bond endpoints after id remapping', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 }); // a1
      const g2 = addAtom(g1, 'H', { x: 1, y: 0, z: 0 }); // a2
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id); // bond a1-a2

      const g4 = emptyGraph();
      const g5 = addAtom(g4, 'O', { x: 0, y: 0, z: 0 }); // a1
      const g6 = addAtom(g5, 'N', { x: 1, y: 0, z: 0 }); // a2
      const g7 = bondAtoms(g6, g6.atoms[0]!.id, g6.atoms[1]!.id); // bond a1-a2

      // Act
      const merged = mergeGraphs(g3, g7, { x: 0, y: 0, z: 0 });

      // Assert
      expect(merged.bonds).toHaveLength(2);
      // First bond: a1-a2 (original from g3)
      expect(merged.bonds[0]!).toEqual(
        expect.objectContaining({
          a: 'a1',
          b: 'a2',
        })
      );
      // Second bond: a4-a5 (remapped from a1-a2 in g7, since g3.seq was 3, next IDs are 4,5)
      expect(merged.bonds[1]!).toEqual(
        expect.objectContaining({
          a: 'a4',
          b: 'a5',
        })
      );
    });

    it('produces unique ids across merge', () => {
      // Arrange
      const g0 = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const g1 = addAtom(emptyGraph(), 'O', { x: 0, y: 0, z: 0 });

      // Act
      const merged = mergeGraphs(g0, g1, { x: 0, y: 0, z: 0 });

      // Assert
      const ids = merged.atoms.map(a => a.id);
      expect(new Set(ids).size).toBe(ids.length); // all unique
    });

    it('is a no-op when b is empty', () => {
      // Arrange
      const g = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const empty = emptyGraph();
      const snapshot = JSON.stringify(g);

      // Act
      const result = mergeGraphs(g, empty, { x: 0, y: 0, z: 0 });

      // Assert
      expect(JSON.stringify(result)).toBe(snapshot);
    });

    it('translates b when a is empty', () => {
      // Arrange
      const a = emptyGraph();
      const b = addAtom(emptyGraph(), 'C', { x: 1, y: 2, z: 3 });

      // Act
      const merged = mergeGraphs(a, b, { x: 10, y: 20, z: 30 });

      // Assert
      expect(merged.atoms).toHaveLength(1);
      expect(merged.atoms[0]!).toEqual(
        expect.objectContaining({
          x: 11,
          y: 22,
          z: 33,
        })
      );
    });

    it('does not mutate either input graph', () => {
      // Arrange
      const a = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const b = addAtom(emptyGraph(), 'O', { x: 0, y: 0, z: 0 });
      const snapshotA = JSON.stringify(a);
      const snapshotB = JSON.stringify(b);

      // Act
      mergeGraphs(a, b, { x: 10, y: 10, z: 10 });

      // Assert
      expect(JSON.stringify(a)).toBe(snapshotA);
      expect(JSON.stringify(b)).toBe(snapshotB);
    });

    it('produces deterministic output on repeated merges', () => {
      // Arrange
      const g0 = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });
      const g1 = addAtom(emptyGraph(), 'H', { x: 1, y: 0, z: 0 });

      // Act
      const merged1 = mergeGraphs(g0, g1, { x: 5, y: 5, z: 0 });
      const merged2 = mergeGraphs(g0, g1, { x: 5, y: 5, z: 0 });

      // Assert
      expect(JSON.stringify(merged1)).toBe(JSON.stringify(merged2));
    });

    it('handles graphs with multiple bonds', () => {
      // Arrange
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 }); // a1
      const g2 = addAtom(g1, 'C', { x: 1, y: 0, z: 0 }); // a2
      const g3 = addAtom(g2, 'C', { x: 2, y: 0, z: 0 }); // a3
      const g4 = bondAtoms(g3, g3.atoms[0]!.id, g3.atoms[1]!.id); // a1-a2
      const g5 = bondAtoms(g4, g4.atoms[1]!.id, g4.atoms[2]!.id); // a2-a3

      // Act
      const merged = mergeGraphs(g5, g5, { x: 10, y: 0, z: 0 });

      // Assert (counts are sums)
      expect(merged.atoms).toHaveLength(6);
      expect(merged.bonds).toHaveLength(4); // 2 from first + 2 from second
    });

    it('updates seq to account for all issued ids', () => {
      // Arrange
      const a = emptyGraph();
      const a1 = addAtom(a, 'C', { x: 0, y: 0, z: 0 }); // a1, seq=1
      const a2 = addAtom(a1, 'C', { x: 1, y: 0, z: 0 }); // a2, seq=2
      const a3 = bondAtoms(a2, a2.atoms[0]!.id, a2.atoms[1]!.id); // b3, seq=3

      const b = emptyGraph();
      const b1 = addAtom(b, 'O', { x: 0, y: 0, z: 0 }); // a1, seq=1
      const b2 = addAtom(b1, 'N', { x: 1, y: 0, z: 0 }); // a2, seq=2
      const b3 = bondAtoms(b2, b2.atoms[0]!.id, b2.atoms[1]!.id); // b3, seq=3

      // Act
      const merged = mergeGraphs(a3, b3, { x: 0, y: 0, z: 0 });

      // Assert (seq accounts for: a1, a2, b3 from first, a3, a4, b4 from second = 4 or higher)
      expect(merged.seq).toBeGreaterThanOrEqual(4);
    });
  });
});
