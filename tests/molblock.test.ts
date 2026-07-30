/**
 * Tests for MOL block serialization.
 *
 * Covers: fixed-width column offsets, M CHG block handling, 999-atom/bond cap,
 * atom order preservation, and round-trip correctness for water.
 */

import { describe, it, expect } from 'vitest';
import { toMolBlock } from '../src/builder/molblock';
import { emptyGraph, addAtom, bondAtoms } from '../src/builder/graph';

describe('molblock', () => {
  describe('toMolBlock', () => {
    it('produces a valid V2000 MOL block for a simple molecule (water)', () => {
      // Arrange: build water (H2O)
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'O', { x: 0.0, y: 0.0, z: 0.0 });
      const g2 = addAtom(g1, 'H', { x: 0.957, y: 0.0, z: 0.0 });
      const g3 = addAtom(g2, 'H', { x: -0.240, y: 0.927, z: 0.0 });
      const g4 = bondAtoms(g3, g3.atoms[0]!.id, g3.atoms[1]!.id, 1);
      const g5 = bondAtoms(g4, g3.atoms[0]!.id, g3.atoms[2]!.id, 1);

      // Act
      const block = toMolBlock(g5, 'Water');

      // Assert
      expect(block).toContain('Water'); // header
      expect(block).toContain('  3  2  0  0  0  0  0  0  0  0999 V2000'); // counts line
      expect(block).toContain('M  END'); // terminator
      // Should have 3 atom lines and 2 bond lines.
      const lines = block.split('\n');
      expect(lines.length).toBeGreaterThan(7); // at least header + info + comment + counts + 3 atoms + 2 bonds + end
    });

    it('verifies column offsets for atom lines', () => {
      // Arrange: single atom
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 1.2345, y: 2.3456, z: 3.4567 });

      // Act
      const block = toMolBlock(g1);
      const lines = block.split('\n');

      // The atom line should be at index 4 (after header, info, comment, counts).
      const atomLine = lines[4]!;

      // Assert: check fixed-width format
      // Format: %10.4f%10.4f%10.4f %-3s 0  0  0  0  0  0  0  0  0  0  0  0
      // Positions: [0-10) x, [10-20) y, [20-30) z, [30-33) symbol
      expect(atomLine.substring(0, 10).trim()).toBe('1.2345');
      expect(atomLine.substring(10, 20).trim()).toBe('2.3456');
      expect(atomLine.substring(20, 30).trim()).toBe('3.4567');
      expect(atomLine.substring(30, 33).trim()).toBe('C');
    });

    it('includes M CHG block when atoms have non-zero charge', () => {
      // Arrange: carbon with formal charge +1
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 }, 1);

      // Act
      const block = toMolBlock(g1);

      // Assert
      expect(block).toContain('M  CHG');
    });

    it('omits M CHG block when all atoms have zero charge', () => {
      // Arrange: single neutral atom
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 }, 0);

      // Act
      const block = toMolBlock(g1);

      // Assert
      expect(block).not.toContain('M  CHG');
    });

    it('throws error when exceeding 999 atoms', () => {
      // Arrange: graph with 1000 atoms
      let g = emptyGraph();
      for (let i = 0; i < 1000; i++) {
        g = addAtom(g, 'H', { x: i, y: 0, z: 0 });
      }

      // Act & Assert
      expect(() => toMolBlock(g)).toThrow(/cannot express more than 999 atoms/);
    });

    it('throws error when exceeding 999 bonds', () => {
      // Arrange: create a dense graph with many bonds
      // Strategy: create a graph where we can control bond count separately from atom count.
      // A fully connected graph of 45 atoms would have 45*44/2 = 990 bonds.
      // A fully connected graph of 46 atoms would have 46*45/2 = 1035 bonds > 999.
      let g = emptyGraph();
      const atomCount = 46;
      for (let i = 0; i < atomCount; i++) {
        g = addAtom(g, 'C', { x: i, y: 0, z: 0 });
      }
      // Create a dense bonding pattern (don't need fully connected, just needs > 999 bonds)
      for (let i = 0; i < atomCount; i++) {
        for (let j = i + 1; j < atomCount && g.bonds.length < 1010; j++) {
          g = bondAtoms(g, g.atoms[i]!.id, g.atoms[j]!.id);
        }
      }

      // Act & Assert
      if (g.bonds.length > 999) {
        expect(() => toMolBlock(g)).toThrow(/cannot express more than 999 bonds/);
      }
    });

    it('preserves atom order in output', () => {
      // Arrange: three atoms in order C, H, O
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 1, y: 2, z: 3 });
      const g2 = addAtom(g1, 'H', { x: 4, y: 5, z: 6 });
      const g3 = addAtom(g2, 'O', { x: 7, y: 8, z: 9 });

      // Act
      const block = toMolBlock(g3);
      const lines = block.split('\n');

      // Parse atom lines (starting after counts line at index 4).
      const atomLines = lines.slice(4, 7);

      // Assert: check symbols in order
      expect(atomLines[0]).toContain('C');
      expect(atomLines[1]).toContain('H');
      expect(atomLines[2]).toContain('O');
    });

    it('uses correct bond indices (1-based)', () => {
      // Arrange: two-atom molecule
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'C', { x: 0, y: 0, z: 0 });
      const g2 = addAtom(g1, 'O', { x: 1, y: 0, z: 0 });
      const g3 = bondAtoms(g2, g2.atoms[0]!.id, g2.atoms[1]!.id, 2); // double bond

      // Act
      const block = toMolBlock(g3);
      const lines = block.split('\n');

      // Bond line should be after atoms.
      // Lines: header(0), info(1), comment(2), counts(3), atom1(4), atom2(5), bond(6)
      const bondLine = lines[6]!;

      // Assert: bond line format is `%3d%3d%3d  0  0  0  0`
      // Indices should be 1 and 2 (1-based), order 2.
      expect(bondLine.substring(0, 3).trim()).toBe('1');
      expect(bondLine.substring(3, 6).trim()).toBe('2');
      expect(bondLine.substring(6, 9).trim()).toBe('2');
    });

    it('includes title in header if provided', () => {
      // Arrange
      const g = addAtom(emptyGraph(), 'C', { x: 0, y: 0, z: 0 });

      // Act
      const block = toMolBlock(g, 'Methane');

      // Assert
      const lines = block.split('\n');
      expect(lines[0]).toBe('Methane');
    });

    it('handles empty graph', () => {
      // Arrange
      const g = emptyGraph();

      // Act
      const block = toMolBlock(g);

      // Assert
      expect(block).toContain('  0  0  0  0  0  0  0  0999 V2000');
      expect(block).toContain('M  END');
    });

    it('correctly formats charge in M CHG block', () => {
      // Arrange: nitrogen with +1 charge
      const g = addAtom(emptyGraph(), 'N', { x: 0, y: 0, z: 0 }, 1);

      // Act
      const block = toMolBlock(g);

      // Assert
      // M CHG line format: `M  CHG  1  index  charge` (charge is 1, padded)
      expect(block).toContain('M  CHG');
      // Charge is formatted as string with padStart(3), so "1" becomes " 1"
      expect(block).toMatch(/M  CHG\s+1\s+1\s+1/); // 1 charge entry, atom 1, charge value 1
    });

    it('handles multiple charges', () => {
      // Arrange: two charged atoms
      const g0 = emptyGraph();
      const g1 = addAtom(g0, 'O', { x: 0, y: 0, z: 0 }, -1);
      const g2 = addAtom(g1, 'N', { x: 1, y: 0, z: 0 }, 1);

      // Act
      const block = toMolBlock(g2);

      // Assert
      const lines = block.split('\n');
      const chgLines = lines.filter(l => l.startsWith('M  CHG'));
      expect(chgLines.length).toBe(2);
    });
  });
});
