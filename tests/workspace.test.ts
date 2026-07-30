/**
 * Tests for the workspace reducer.
 *
 * Covers: tool switching, element arming, bond order cycling, atom placement
 * and bonding, selection, deletion, undo/redo, clear, and interaction sequences.
 */

import { describe, it, expect } from 'vitest';
import {
  initialWorkspace,
  reduce,
} from '../src/builder/workspace';

describe('workspace', () => {
  describe('initialWorkspace', () => {
    it('creates workspace with default state', () => {
      // Arrange & Act
      const state = initialWorkspace();

      // Assert
      expect(state.tool).toBe('place');
      expect(state.armedElement).toBe('C');
      expect(state.bondOrder).toBe(1);
      expect(state.selectedAtomId).toBeNull();
      expect(state.graph.atoms).toHaveLength(0);
      expect(state.graph.bonds).toHaveLength(0);
      expect(state.past).toHaveLength(0);
      expect(state.future).toHaveLength(0);
    });
  });

  describe('reduce: tool and element management', () => {
    it('arms an element', () => {
      // Arrange
      const state = initialWorkspace();

      // Act
      const next = reduce(state, { type: 'arm-element', symbol: 'O' });

      // Assert
      expect(next.armedElement).toBe('O');
    });

    it('sets the active tool', () => {
      // Arrange
      const state = initialWorkspace();

      // Act
      const next = reduce(state, { type: 'set-tool', tool: 'bond' });

      // Assert
      expect(next.tool).toBe('bond');
    });

    it('clears selection when tool changes', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' }); // place first atom
      state = reduce(state, { type: 'set-tool', tool: 'bond' });
      state = reduce(state, { type: 'click-atom', atomId: state.graph.atoms[0]!.id }); // select
      expect(state.selectedAtomId).not.toBeNull();

      // Act
      const next = reduce(state, { type: 'set-tool', tool: 'place' });

      // Assert
      expect(next.selectedAtomId).toBeNull();
    });

    it('sets bond order', () => {
      // Arrange
      const state = initialWorkspace();

      // Act
      const next = reduce(state, { type: 'set-bond-order', order: 2 });

      // Assert
      expect(next.bondOrder).toBe(2);
    });
  });

  describe('reduce: place tool interaction', () => {
    it('places an atom in empty space', () => {
      // Arrange
      const state = initialWorkspace();

      // Act
      const next = reduce(state, { type: 'click-empty' });

      // Assert
      expect(next.graph.atoms).toHaveLength(1);
      expect(next.graph.atoms[0]!.element).toBe('C'); // default armed element
      expect(next.past).toHaveLength(1); // undo stack updated
    });

    it('places multiple atoms with deterministic ids', () => {
      // Arrange
      let state = initialWorkspace();

      // Act
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'click-empty' });

      // Assert
      expect(state.graph.atoms).toHaveLength(3);
      expect(state.graph.atoms[0]!.id).toBe('a1');
      expect(state.graph.atoms[1]!.id).toBe('a2');
      expect(state.graph.atoms[2]!.id).toBe('a3');
    });

    it('bonds new atom to clicked atom', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' }); // place C
      const carbId = state.graph.atoms[0]!.id;
      state = reduce(state, { type: 'arm-element', symbol: 'H' });

      // Act
      state = reduce(state, { type: 'click-atom', atomId: carbId });

      // Assert
      expect(state.graph.atoms).toHaveLength(2);
      expect(state.graph.bonds).toHaveLength(1);
      expect(state.graph.bonds[0]!.order).toBe(1);
    });

    it('places armed element, not default', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'arm-element', symbol: 'N' });

      // Act
      state = reduce(state, { type: 'click-empty' });

      // Assert
      expect(state.graph.atoms[0]!.element).toBe('N');
    });
  });

  describe('reduce: bond tool interaction', () => {
    it('selects atom on first click', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' }); // place C
      state = reduce(state, { type: 'set-tool', tool: 'bond' });
      const carbId = state.graph.atoms[0]!.id;

      // Act
      state = reduce(state, { type: 'click-atom', atomId: carbId });

      // Assert
      expect(state.selectedAtomId).toBe(carbId);
    });

    it('bonds on second click', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' }); // place C
      state = reduce(state, { type: 'click-empty' }); // place C
      state = reduce(state, { type: 'set-tool', tool: 'bond' });
      const c1Id = state.graph.atoms[0]!.id;
      const c2Id = state.graph.atoms[1]!.id;

      // Act
      state = reduce(state, { type: 'click-atom', atomId: c1Id });
      state = reduce(state, { type: 'click-atom', atomId: c2Id });

      // Assert
      expect(state.graph.bonds).toHaveLength(1);
      expect(state.selectedAtomId).toBeNull();
    });

    it('cycles bond order on repeated bonds', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' }); // C
      state = reduce(state, { type: 'click-empty' }); // C
      state = reduce(state, { type: 'set-tool', tool: 'bond' });
      state = reduce(state, { type: 'set-bond-order', order: 1 });
      const c1Id = state.graph.atoms[0]!.id;
      const c2Id = state.graph.atoms[1]!.id;

      // Bond first time (order 1).
      state = reduce(state, { type: 'click-atom', atomId: c1Id });
      state = reduce(state, { type: 'click-atom', atomId: c2Id });
      expect(state.graph.bonds[0]!.order).toBe(1);

      // Bond again (should cycle to order 2).
      state = reduce(state, { type: 'click-atom', atomId: c1Id });
      state = reduce(state, { type: 'click-atom', atomId: c2Id });
      expect(state.graph.bonds[0]!.order).toBe(2);

      // One more (order 3).
      state = reduce(state, { type: 'click-atom', atomId: c1Id });
      state = reduce(state, { type: 'click-atom', atomId: c2Id });
      expect(state.graph.bonds[0]!.order).toBe(3);

      // Back to 1.
      state = reduce(state, { type: 'click-atom', atomId: c1Id });
      state = reduce(state, { type: 'click-atom', atomId: c2Id });
      expect(state.graph.bonds[0]!.order).toBe(1);
    });

    it('deselects on double-click', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'set-tool', tool: 'bond' });
      const carbId = state.graph.atoms[0]!.id;

      // Act
      state = reduce(state, { type: 'click-atom', atomId: carbId });
      state = reduce(state, { type: 'click-atom', atomId: carbId }); // click same atom again

      // Assert
      expect(state.selectedAtomId).toBeNull();
    });
  });

  describe('reduce: erase tool interaction', () => {
    it('removes atom and its bonds', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' }); // C
      state = reduce(state, { type: 'click-empty' }); // H
      const c1Id = state.graph.atoms[0]!.id;
      const h1Id = state.graph.atoms[1]!.id;
      state = reduce(state, { type: 'set-tool', tool: 'bond' });
      state = reduce(state, { type: 'click-atom', atomId: c1Id });
      state = reduce(state, { type: 'click-atom', atomId: h1Id });
      expect(state.graph.bonds).toHaveLength(1);

      // Act
      state = reduce(state, { type: 'set-tool', tool: 'erase' });
      state = reduce(state, { type: 'click-atom', atomId: c1Id });

      // Assert
      expect(state.graph.atoms).toHaveLength(1); // H remains
      expect(state.graph.bonds).toHaveLength(0); // bond removed
    });
  });

  describe('reduce: undo/redo', () => {
    it('undoes the last action', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'click-empty' });
      expect(state.graph.atoms).toHaveLength(2);

      // Act
      state = reduce(state, { type: 'undo' });

      // Assert
      expect(state.graph.atoms).toHaveLength(1);
      expect(state.past).toHaveLength(1);
      expect(state.future).toHaveLength(1);
    });

    it('redoes after undo', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'undo' });

      // Act
      state = reduce(state, { type: 'redo' });

      // Assert
      expect(state.graph.atoms).toHaveLength(2);
      expect(state.past).toHaveLength(2);
      expect(state.future).toHaveLength(0);
    });

    it('clears redo stack on new edit after undo', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'undo' });
      expect(state.future).toHaveLength(1);

      // Act
      state = reduce(state, { type: 'click-empty' });

      // Assert
      expect(state.future).toHaveLength(0);
    });

    it('is a no-op if nothing to undo', () => {
      // Arrange
      const state = initialWorkspace();

      // Act
      const next = reduce(state, { type: 'undo' });

      // Assert
      expect(next).toEqual(state);
    });

    it('is a no-op if nothing to redo', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });

      // Act
      const next = reduce(state, { type: 'redo' });

      // Assert
      expect(next).toEqual(state);
    });
  });

  describe('reduce: delete-selected', () => {
    it('removes selected atom in bond tool', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      const atomId = state.graph.atoms[0]!.id;
      state = reduce(state, { type: 'set-tool', tool: 'bond' });
      state = reduce(state, { type: 'click-atom', atomId });

      // Act
      state = reduce(state, { type: 'delete-selected' });

      // Assert
      expect(state.graph.atoms).toHaveLength(0);
      expect(state.selectedAtomId).toBeNull();
    });

    it('is a no-op if nothing selected', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      const snapshot = JSON.stringify(state.graph);

      // Act
      state = reduce(state, { type: 'delete-selected' });

      // Assert
      expect(JSON.stringify(state.graph)).toBe(snapshot);
    });
  });

  describe('reduce: clear', () => {
    it('clears all atoms and bonds', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'set-tool', tool: 'bond' });
      state = reduce(state, { type: 'click-atom', atomId: state.graph.atoms[0]!.id });
      state = reduce(state, { type: 'click-atom', atomId: state.graph.atoms[1]!.id });
      expect(state.graph.atoms.length).toBeGreaterThan(0);
      expect(state.graph.bonds.length).toBeGreaterThan(0);

      // Act
      state = reduce(state, { type: 'clear' });

      // Assert
      expect(state.graph.atoms).toHaveLength(0);
      expect(state.graph.bonds).toHaveLength(0);
      expect(state.selectedAtomId).toBeNull();
      expect(state.past.length).toBeGreaterThan(0); // undo pushes
    });
  });

  describe('reduce: build water sequence', () => {
    it('builds water (H2O) through complete interaction sequence', () => {
      // Arrange
      let state = initialWorkspace();

      // Act
      // Step 1: Place O
      state = reduce(state, { type: 'arm-element', symbol: 'O' });
      state = reduce(state, { type: 'click-empty' });
      const oxId = state.graph.atoms[0]!.id;

      // Step 2: Place H and bond to O
      state = reduce(state, { type: 'arm-element', symbol: 'H' });
      state = reduce(state, { type: 'click-atom', atomId: oxId });
      const h1Id = state.graph.atoms[1]!.id;

      // Step 3: Place another H and bond to O
      state = reduce(state, { type: 'click-atom', atomId: oxId });
      const h2Id = state.graph.atoms[2]!.id;

      // Assert
      expect(state.graph.atoms).toHaveLength(3);
      expect(state.graph.atoms.map(a => a.element)).toEqual(['O', 'H', 'H']);
      expect(state.graph.bonds).toHaveLength(2);
      expect(state.graph.bonds[0]!).toEqual(
        expect.objectContaining({
          a: oxId,
          b: h1Id,
          order: 1,
        })
      );
      expect(state.graph.bonds[1]!).toEqual(
        expect.objectContaining({
          a: oxId,
          b: h2Id,
          order: 1,
        })
      );
    });
  });

  describe('reduce: immutability', () => {
    it('does not mutate input state', () => {
      // Arrange
      const state = initialWorkspace();
      const snapshot = JSON.stringify(state);

      // Act
      reduce(state, { type: 'click-empty' });

      // Assert
      expect(JSON.stringify(state)).toBe(snapshot);
    });
  });
});
