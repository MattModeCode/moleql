/**
 * Workspace reducer: pure state machine for builder interactions.
 *
 * Holds all builder state: the molecular graph, the active tool, selected
 * element, bond order, and undo/redo stacks. Every action returns a new
 * state; no mutations.
 *
 * The reducer is pure: no DOM, no timers, no I/O. All side effects belong
 * in the view layer.
 */

import type { BondOrder, MoleculeGraph } from './graph';
import {
  emptyGraph,
  addAtom,
  bondAtoms,
  removeAtom,
  cycleBondOrder,
  findBondBetween,
  mergeGraphs,
} from './graph';

export type Tool = 'place' | 'bond' | 'erase';

export interface WorkspaceState {
  readonly graph: MoleculeGraph;
  readonly tool: Tool;
  readonly armedElement: string; // symbol, default 'C'
  readonly bondOrder: BondOrder; // default 1
  readonly selectedAtomId: string | null;
  readonly past: readonly MoleculeGraph[]; // undo stack, bounded to ~50 entries
  readonly future: readonly MoleculeGraph[]; // redo stack
}

export type WorkspaceAction =
  | { type: 'arm-element'; symbol: string }
  | { type: 'set-tool'; tool: Tool }
  | { type: 'set-bond-order'; order: BondOrder }
  | { type: 'click-empty' }
  | { type: 'click-atom'; atomId: string }
  /**
   * Erase one atom outright, whatever tool is armed. This is what a double
   * click on an atom means: the gesture is unambiguous on its own, so it should
   * not first require selecting the tool that says the same thing.
   */
  | { type: 'erase-atom'; atomId: string }
  /**
   * Bond two atoms outright, whatever tool is armed — a drag from one atom to
   * another. Same argument as `erase-atom`, and it follows the bond tool's
   * existing rule that a repeat on an already-bonded pair cycles the order.
   */
  | { type: 'bond-atoms'; aId: string; bId: string }
  | { type: 'delete-selected' }
  | { type: 'duplicate' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'clear' };

/** Maximum undo stack size. */
const MAX_UNDO_DEPTH = 50;

/**
 * Actions that leave the molecule exactly as they found it.
 *
 * Everything else can change the graph, so the shell may only dispatch it while
 * the user is in a mode that admits to editing. Stated as the *inert* list on
 * purpose: a new action added to the union is structural until someone decides
 * otherwise, which is the safe direction for a rule that protects the user's
 * work.
 */
const INERT_ACTIONS: ReadonlySet<WorkspaceAction['type']> = new Set([
  'arm-element',
  'set-tool',
  'set-bond-order',
]);

/**
 * Whether an action can change the molecule.
 *
 * Lives beside the reducer rather than in the entry point because it is a fact
 * about the action union, not about the shell that happens to guard it.
 */
export function isStructuralAction(action: WorkspaceAction): boolean {
  return !INERT_ACTIONS.has(action.type);
}

/** Create an initial workspace state. */
export function initialWorkspace(): WorkspaceState {
  return {
    graph: emptyGraph(),
    tool: 'place',
    armedElement: 'C',
    bondOrder: 1,
    selectedAtomId: null,
    past: [],
    future: [],
  };
}

/** Pure reducer function. */
export function reduce(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case 'arm-element':
      return { ...state, armedElement: action.symbol };

    case 'set-tool':
      return { ...state, tool: action.tool, selectedAtomId: null };

    case 'set-bond-order':
      return { ...state, bondOrder: action.order };

    case 'click-empty': {
      // Place tool + click empty: add an unbonded atom.
      if (state.tool !== 'place') {
        return state;
      }

      // Deterministic placement: a small spiral offset from origin.
      // Coordinates are a starting point; RDKit will re-solve geometry.
      const spiralIndex = state.graph.atoms.length;
      const angle = spiralIndex * 0.5; // radians
      const radius = 0.5 + spiralIndex * 0.3; // expanding spiral
      const x = radius * Math.cos(angle);
      const y = radius * Math.sin(angle);
      const z = 0;

      const newGraph = addAtom(state.graph, state.armedElement, { x, y, z });

      return {
        ...state,
        graph: newGraph,
        past: pushUndo(state.past, state.graph),
        future: [],
      };
    }

    case 'click-atom': {
      const { tool, armedElement, bondOrder, selectedAtomId, graph } = state;
      const atomId = action.atomId;

      if (tool === 'place') {
        // Place tool + click atom: bond a new atom to the clicked one.
        // Deterministic placement near the clicked atom.
        const clickedAtom = graph.atoms.find(a => a.id === atomId);
        if (!clickedAtom) {
          return state;
        }

        // Same deterministic spiral as `click-empty`: ids and coordinates must
        // be reproducible, so tests can assert geometry without a seeded RNG.
        const angle = graph.atoms.length * 0.5; // radians
        const radius = 1.5;
        const x = clickedAtom.x + radius * Math.cos(angle);
        const y = clickedAtom.y + radius * Math.sin(angle);
        const z = clickedAtom.z;

        const withNewAtom = addAtom(graph, armedElement, { x, y, z });
        const newAtomId = withNewAtom.atoms[withNewAtom.atoms.length - 1]?.id;
        if (!newAtomId) {
          return state;
        }
        const withBond = bondAtoms(withNewAtom, atomId, newAtomId, bondOrder);

        return {
          ...state,
          graph: withBond,
          past: pushUndo(state.past, graph),
          future: [],
        };
      } else if (tool === 'bond') {
        // Bond tool: first click selects, second click bonds.
        if (selectedAtomId === null) {
          // First click: select.
          return { ...state, selectedAtomId: atomId };
        } else if (selectedAtomId === atomId) {
          // Clicked same atom twice: deselect.
          return { ...state, selectedAtomId: null };
        } else {
          // Second click: bond (or cycle if bond exists).
          const existing = findBondBetween(graph, selectedAtomId, atomId);
          let newGraph: MoleculeGraph;

          if (existing) {
            // Cycle bond order: 1 → 2 → 3 → 1.
            newGraph = cycleBondOrder(graph, existing.id);
          } else {
            // Create new bond.
            newGraph = bondAtoms(graph, selectedAtomId, atomId, bondOrder);
          }

          return {
            ...state,
            graph: newGraph,
            selectedAtomId: null,
            past: pushUndo(state.past, graph),
            future: [],
          };
        }
      } else if (tool === 'erase') {
        // Erase tool: remove the clicked atom and its bonds.
        const newGraph = removeAtom(graph, atomId);
        return {
          ...state,
          graph: newGraph,
          past: pushUndo(state.past, graph),
          future: [],
        };
      }

      return state;
    }

    case 'erase-atom': {
      const newGraph = removeAtom(state.graph, action.atomId);
      // `removeAtom` returns the same graph when the id is not there. Bailing on
      // identity keeps a stale click — one aimed at an atom that an in-flight
      // edit already removed — out of the undo stack.
      if (newGraph === state.graph) return state;

      return {
        ...state,
        graph: newGraph,
        // Only the selection that just stopped existing is cleared; a selection
        // pointing elsewhere survives, so erasing a stray atom does not throw
        // away a half-finished bond.
        selectedAtomId: state.selectedAtomId === action.atomId ? null : state.selectedAtomId,
        past: pushUndo(state.past, state.graph),
        future: [],
      };
    }

    case 'bond-atoms': {
      const { aId, bId } = action;
      if (aId === bId) return state;

      const existing = findBondBetween(state.graph, aId, bId);
      const newGraph = existing
        ? cycleBondOrder(state.graph, existing.id)
        : bondAtoms(state.graph, aId, bId, state.bondOrder);
      // A missing endpoint leaves the graph untouched; same reasoning as above.
      if (newGraph === state.graph) return state;

      return {
        ...state,
        graph: newGraph,
        // A completed drag is a completed bond, so nothing stays armed.
        selectedAtomId: null,
        past: pushUndo(state.past, state.graph),
        future: [],
      };
    }

    case 'delete-selected': {
      if (state.selectedAtomId === null) {
        return state;
      }

      const newGraph = removeAtom(state.graph, state.selectedAtomId);
      return {
        ...state,
        graph: newGraph,
        selectedAtomId: null,
        past: pushUndo(state.past, state.graph),
        future: [],
      };
    }

    case 'duplicate': {
      // No-op on empty graph.
      if (state.graph.atoms.length === 0) {
        return state;
      }

      // Calculate bounding box.
      let minX = state.graph.atoms[0]?.x ?? 0;
      let maxX = minX;
      let minY = state.graph.atoms[0]?.y ?? 0;
      let maxY = minY;

      for (const atom of state.graph.atoms) {
        minX = Math.min(minX, atom.x);
        maxX = Math.max(maxX, atom.x);
        minY = Math.min(minY, atom.y);
        maxY = Math.max(maxY, atom.y);
      }

      // Deterministic offset: width + fixed gap along x, no y offset.
      const width = maxX - minX;
      const gapX = 2.0; // Fixed gap to keep copies separated
      const offsetX = width + gapX;

      const newGraph = mergeGraphs(state.graph, state.graph, {
        x: offsetX,
        y: 0,
        z: 0,
      });

      return {
        ...state,
        graph: newGraph,
        selectedAtomId: null,
        past: pushUndo(state.past, state.graph),
        future: [],
      };
    }

    case 'undo': {
      if (state.past.length === 0) {
        return state; // Nothing to undo.
      }

      const prevGraph = state.past[state.past.length - 1];
      if (!prevGraph) {
        return state;
      }

      const newPast = state.past.slice(0, -1);
      return {
        ...state,
        graph: prevGraph,
        past: newPast,
        future: [state.graph, ...state.future],
        selectedAtomId: null,
      };
    }

    case 'redo': {
      if (state.future.length === 0) {
        return state; // Nothing to redo.
      }

      const nextGraph = state.future[0];
      if (!nextGraph) {
        return state;
      }

      const newFuture = state.future.slice(1);
      return {
        ...state,
        graph: nextGraph,
        past: [...state.past, state.graph],
        future: newFuture,
        selectedAtomId: null,
      };
    }

    case 'clear': {
      const empty = emptyGraph();
      return {
        ...state,
        graph: empty,
        selectedAtomId: null,
        past: pushUndo(state.past, state.graph),
        future: [],
      };
    }

    default:
      return state;
  }
}

/**
 * Push a graph onto the undo stack, respecting the maximum depth.
 * Only push if the graph is not already the top of the stack.
 */
function pushUndo(stack: readonly MoleculeGraph[], graph: MoleculeGraph): readonly MoleculeGraph[] {
  // Avoid consecutive duplicates (though in practice, every action should produce a new graph).
  const lastGraph = stack[stack.length - 1];
  if (lastGraph && graphsEqual(lastGraph, graph)) {
    return stack;
  }

  const newStack = [...stack, graph];
  if (newStack.length > MAX_UNDO_DEPTH) {
    return newStack.slice(-MAX_UNDO_DEPTH);
  }

  return newStack;
}

/**
 * Deep equality check for graphs.
 * Used to avoid duplicate undo entries.
 */
function graphsEqual(g1: MoleculeGraph, g2: MoleculeGraph): boolean {
  if (g1.atoms.length !== g2.atoms.length || g1.bonds.length !== g2.bonds.length) {
    return false;
  }

  for (let i = 0; i < g1.atoms.length; i++) {
    const a1 = g1.atoms[i];
    const a2 = g2.atoms[i];
    if (!a1 || !a2) {
      return false;
    }
    if (
      a1.id !== a2.id ||
      a1.element !== a2.element ||
      a1.x !== a2.x ||
      a1.y !== a2.y ||
      a1.z !== a2.z ||
      a1.charge !== a2.charge
    ) {
      return false;
    }
  }

  for (let i = 0; i < g1.bonds.length; i++) {
    const b1 = g1.bonds[i];
    const b2 = g2.bonds[i];
    if (!b1 || !b2) {
      return false;
    }
    if (b1.id !== b2.id || b1.a !== b2.a || b1.b !== b2.b || b1.order !== b2.order) {
      return false;
    }
  }

  return true;
}
