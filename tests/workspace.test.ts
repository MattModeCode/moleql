/**
 * Tests for the workspace reducer.
 *
 * Covers: tool switching, element arming, bond order cycling, atom placement
 * and bonding, selection, deletion, undo/redo, clear, and interaction sequences.
 */

import { describe, it, expect } from 'vitest';
import {
  initialWorkspace,
  isStructuralAction,
  reduce,
  type WorkspaceAction,
} from '../src/builder/workspace';

describe('isStructuralAction', () => {
  // The mode gate needs one honest answer to "would this change the molecule?".
  // Keeping the list here rather than in the entry point is what stops a new
  // action from quietly becoming editable outside Build mode.
  const structural: readonly WorkspaceAction[] = [
    { type: 'click-empty' },
    { type: 'click-atom', atomId: 'a1' },
    { type: 'erase-atom', atomId: 'a1' },
    { type: 'bond-atoms', aId: 'a1', bId: 'a2' },
    { type: 'delete-selected' },
    { type: 'duplicate' },
    { type: 'undo' },
    { type: 'redo' },
    { type: 'clear' },
  ];

  const inert: readonly WorkspaceAction[] = [
    { type: 'arm-element', symbol: 'O' },
    { type: 'set-tool', tool: 'erase' },
    { type: 'set-bond-order', order: 2 },
  ];

  it('flags every action that can change the graph', () => {
    for (const action of structural) {
      expect(isStructuralAction(action), action.type).toBe(true);
    }
  });

  it('leaves tool and element selection unflagged', () => {
    // Arming an element changes nothing on screen, so it stays usable while
    // the palette is merely being read.
    for (const action of inert) {
      expect(isStructuralAction(action), action.type).toBe(false);
    }
  });

  it('classifies every action in the union', () => {
    const covered = new Set([...structural, ...inert].map((action) => action.type));
    // Every arm of WorkspaceAction, spelled out: a new one added without a
    // decision here would default to whatever the implementation happens to do.
    const all: ReadonlyArray<WorkspaceAction['type']> = [
      'arm-element',
      'set-tool',
      'set-bond-order',
      'click-empty',
      'click-atom',
      'erase-atom',
      'bond-atoms',
      'delete-selected',
      'duplicate',
      'undo',
      'redo',
      'clear',
    ];

    expect([...covered].sort()).toEqual([...all].sort());
  });
});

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

  describe('reduce: duplicate action', () => {
    it('duplicates the graph with deterministic offset', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' }); // place C at origin
      state = reduce(state, { type: 'click-empty' }); // place another

      // Act
      const before = state.graph.atoms.length;
      state = reduce(state, { type: 'duplicate' });

      // Assert
      expect(state.graph.atoms.length).toBe(before * 2);
    });

    it('keeps copies disjoint (no overlap on x)', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      state = reduce(state, { type: 'click-empty' });

      // Act
      state = reduce(state, { type: 'duplicate' });

      // Assert: original atoms on left, duplicates on right
      const midAtom = state.graph.atoms[state.graph.atoms.length / 2];
      const firstOriginal = state.graph.atoms[0];
      expect(midAtom).toBeDefined();
      expect(firstOriginal).toBeDefined();
      // Duplicates should have a larger x coordinate than originals
      if (midAtom && firstOriginal) {
        expect(midAtom.x).toBeGreaterThan(firstOriginal.x);
      }
    });

    it('is a no-op on empty graph', () => {
      // Arrange
      const state = initialWorkspace();
      const snapshot = JSON.stringify(state.graph);

      // Act
      const result = reduce(state, { type: 'duplicate' });

      // Assert
      expect(JSON.stringify(result.graph)).toBe(snapshot);
    });

    it('pushes undo and clears redo', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });

      // Act
      state = reduce(state, { type: 'duplicate' });

      // Assert
      expect(state.past.length).toBeGreaterThan(0);
      expect(state.future).toHaveLength(0);
    });

    it('produces identical coordinates on repeated duplicates from same state', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      const baseState = state;

      // Act
      const dup1 = reduce(baseState, { type: 'duplicate' });
      const dup2 = reduce(baseState, { type: 'duplicate' });

      // Assert
      expect(JSON.stringify(dup1.graph.atoms)).toBe(
        JSON.stringify(dup2.graph.atoms)
      );
    });

    it('undo restores pre-duplicate graph', () => {
      // Arrange
      let state = initialWorkspace();
      state = reduce(state, { type: 'click-empty' });
      const beforeAtomCount = state.graph.atoms.length;
      state = reduce(state, { type: 'duplicate' });
      expect(state.graph.atoms.length).toBe(beforeAtomCount * 2);

      // Act
      state = reduce(state, { type: 'undo' });

      // Assert
      expect(state.graph.atoms.length).toBe(beforeAtomCount);
    });
  });

  describe('reduce: place tool + click-atom determinism', () => {
    it('places bonded atom at deterministic coordinates from identical starting state', () => {
      // Arrange: Set up identical starting states
      const setupState = (): { state: any; carbId: string } => {
        let state = initialWorkspace();
        state = reduce(state, { type: 'click-empty' }); // place C
        const carbId = state.graph.atoms[0]!.id;
        state = reduce(state, { type: 'arm-element', symbol: 'H' });
        return { state, carbId };
      };

      const run1 = setupState();
      const run2 = setupState();

      // Act: bond a new atom to the same clicked position twice
      const result1 = reduce(run1.state, {
        type: 'click-atom',
        atomId: run1.carbId,
      });
      const result2 = reduce(run2.state, {
        type: 'click-atom',
        atomId: run2.carbId,
      });

      // Assert: both runs produce identical coordinates
      const newAtom1 = result1.graph.atoms[1];
      const newAtom2 = result2.graph.atoms[1];

      expect(newAtom1).toBeDefined();
      expect(newAtom2).toBeDefined();

      if (newAtom1 && newAtom2) {
        expect(newAtom1.x).toBe(newAtom2.x);
        expect(newAtom1.y).toBe(newAtom2.y);
        expect(newAtom1.z).toBe(newAtom2.z);
      }
    });
  });
});
