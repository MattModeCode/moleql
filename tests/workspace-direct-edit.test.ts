/**
 * The two direct-manipulation actions: double-click erases, drag bonds.
 *
 * Both are deliberately tool-independent. A gesture that means one obvious
 * thing should not first require selecting the tool that means it — that is the
 * whole quality-of-life argument for them existing alongside the tool buttons.
 */

import { describe, it, expect } from 'vitest';
import { initialWorkspace, reduce, type WorkspaceState } from '../src/builder/workspace';

/** Two carbons and nothing else. Returns the state and both atom ids. */
function twoAtoms(): { state: WorkspaceState; first: string; second: string } {
  let state = initialWorkspace();
  state = reduce(state, { type: 'click-empty' });
  state = reduce(state, { type: 'click-empty' });
  const first = state.graph.atoms[0]!.id;
  const second = state.graph.atoms[1]!.id;
  return { state, first, second };
}

describe('reduce: erase-atom', () => {
  it('removes the atom whatever tool is selected', () => {
    for (const tool of ['place', 'bond', 'erase'] as const) {
      const { state, first } = twoAtoms();
      const armed = reduce(state, { type: 'set-tool', tool });

      const result = reduce(armed, { type: 'erase-atom', atomId: first });

      expect(result.graph.atoms.map((atom) => atom.id)).not.toContain(first);
      expect(result.graph.atoms).toHaveLength(1);
    }
  });

  it('takes the bonds incident to the atom with it', () => {
    const { state, first, second } = twoAtoms();
    const bonded = reduce(state, { type: 'bond-atoms', aId: first, bId: second });
    expect(bonded.graph.bonds).toHaveLength(1);

    const result = reduce(bonded, { type: 'erase-atom', atomId: first });

    expect(result.graph.bonds).toHaveLength(0);
  });

  it('is undoable', () => {
    const { state, first } = twoAtoms();

    const erased = reduce(state, { type: 'erase-atom', atomId: first });
    const restored = reduce(erased, { type: 'undo' });

    expect(restored.graph.atoms).toHaveLength(2);
    expect(restored.graph.atoms.map((atom) => atom.id)).toContain(first);
  });

  it('clears a selection that pointed at the erased atom', () => {
    const { state, first } = twoAtoms();
    const selecting = reduce(state, { type: 'set-tool', tool: 'bond' });
    const selected = reduce(selecting, { type: 'click-atom', atomId: first });
    expect(selected.selectedAtomId).toBe(first);

    const result = reduce(selected, { type: 'erase-atom', atomId: first });

    expect(result.selectedAtomId).toBeNull();
  });

  it('leaves a selection pointing at some other atom alone', () => {
    const { state, first, second } = twoAtoms();
    const selecting = reduce(state, { type: 'set-tool', tool: 'bond' });
    const selected = reduce(selecting, { type: 'click-atom', atomId: second });

    const result = reduce(selected, { type: 'erase-atom', atomId: first });

    expect(result.selectedAtomId).toBe(second);
  });

  it('does not push an undo entry for an atom that is not there', () => {
    const { state } = twoAtoms();

    const result = reduce(state, { type: 'erase-atom', atomId: 'a999' });

    expect(result).toBe(state);
  });
});

describe('reduce: bond-atoms', () => {
  it('bonds two atoms at the armed bond order', () => {
    const { state, first, second } = twoAtoms();
    const armed = reduce(state, { type: 'set-bond-order', order: 2 });

    const result = reduce(armed, { type: 'bond-atoms', aId: first, bId: second });

    expect(result.graph.bonds).toHaveLength(1);
    expect(result.graph.bonds[0]?.order).toBe(2);
  });

  it('cycles the order when the two are already bonded', () => {
    // Dragging the same pair again is the natural way to ask for a double bond,
    // and it matches what the bond tool already does on a second click.
    const { state, first, second } = twoAtoms();
    const bonded = reduce(state, { type: 'bond-atoms', aId: first, bId: second });

    const result = reduce(bonded, { type: 'bond-atoms', aId: first, bId: second });

    expect(result.graph.bonds).toHaveLength(1);
    expect(result.graph.bonds[0]?.order).toBe(2);
  });

  it('cycles regardless of which end the drag started from', () => {
    const { state, first, second } = twoAtoms();
    const bonded = reduce(state, { type: 'bond-atoms', aId: first, bId: second });

    const result = reduce(bonded, { type: 'bond-atoms', aId: second, bId: first });

    expect(result.graph.bonds).toHaveLength(1);
    expect(result.graph.bonds[0]?.order).toBe(2);
  });

  it('refuses to bond an atom to itself', () => {
    const { state, first } = twoAtoms();

    const result = reduce(state, { type: 'bond-atoms', aId: first, bId: first });

    expect(result).toBe(state);
  });

  it('is a no-op when either end no longer exists', () => {
    const { state, first } = twoAtoms();

    expect(reduce(state, { type: 'bond-atoms', aId: first, bId: 'a999' })).toBe(state);
    expect(reduce(state, { type: 'bond-atoms', aId: 'a999', bId: first })).toBe(state);
  });

  it('is undoable', () => {
    const { state, first, second } = twoAtoms();

    const bonded = reduce(state, { type: 'bond-atoms', aId: first, bId: second });
    const restored = reduce(bonded, { type: 'undo' });

    expect(restored.graph.bonds).toHaveLength(0);
  });

  it('clears any pending bond-tool selection, so a drag does not leave one armed', () => {
    const { state, first, second } = twoAtoms();
    const selecting = reduce(state, { type: 'set-tool', tool: 'bond' });
    const selected = reduce(selecting, { type: 'click-atom', atomId: first });

    const result = reduce(selected, { type: 'bond-atoms', aId: first, bId: second });

    expect(result.selectedAtomId).toBeNull();
  });
});
