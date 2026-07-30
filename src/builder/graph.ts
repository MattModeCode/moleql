/**
 * Immutable molecular graph representation.
 *
 * Every operation returns a new graph and never mutates the input. Atom and bond
 * ids are deterministically generated from a monotonically increasing `seq`
 * counter, making tests deterministic and behaviour reproducible.
 *
 * Design invariants:
 * - No self-bonds (an atom cannot bond to itself).
 * - No duplicate bonds between the same pair of atoms.
 * - When an atom is removed, all bonds incident to it are removed too.
 * - Ids are generated as 'a1', 'a2', … for atoms and 'b1', 'b2', … for bonds.
 */

import { elementBySymbol } from './elements';

export type BondOrder = 1 | 2 | 3;

export interface Atom {
  readonly id: string;
  readonly element: string; // symbol, validated against elements.ts
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly charge: number; // formal charge
}

export interface Bond {
  readonly id: string;
  readonly a: string; // atom id
  readonly b: string; // atom id
  readonly order: BondOrder;
}

export interface MoleculeGraph {
  readonly atoms: readonly Atom[];
  readonly bonds: readonly Bond[];
  readonly seq: number; // monotonically increasing counter for generating ids
}

/** Create an empty molecular graph. */
export function emptyGraph(): MoleculeGraph {
  return { atoms: [], bonds: [], seq: 0 };
}

/** Add an atom to the graph at the given position. Returns a new graph with the new atom. */
export function addAtom(
  g: MoleculeGraph,
  element: string,
  position: { readonly x: number; readonly y: number; readonly z: number },
  charge: number = 0
): MoleculeGraph {
  // Validate element symbol.
  if (!elementBySymbol(element)) {
    throw new Error(`Unknown element symbol: ${element}`);
  }

  const newSeq = g.seq + 1;
  const newAtom: Atom = {
    id: `a${newSeq}`,
    element,
    x: position.x,
    y: position.y,
    z: position.z,
    charge,
  };

  return {
    atoms: [...g.atoms, newAtom],
    bonds: g.bonds,
    seq: newSeq,
  };
}

/** Remove an atom and all bonds incident to it. Returns a new graph. No-op if atom not found. */
export function removeAtom(g: MoleculeGraph, atomId: string): MoleculeGraph {
  // Check if atom exists; if not, return unchanged.
  if (!g.atoms.find(a => a.id === atomId)) {
    return g;
  }

  const newAtoms = g.atoms.filter(a => a.id !== atomId);
  const newBonds = g.bonds.filter(b => b.a !== atomId && b.b !== atomId);

  return {
    atoms: newAtoms,
    bonds: newBonds,
    seq: g.seq,
  };
}

/** Move an atom to a new position. Returns a new graph. No-op if atom not found. */
export function moveAtom(
  g: MoleculeGraph,
  atomId: string,
  position: { readonly x: number; readonly y: number; readonly z: number }
): MoleculeGraph {
  const atomIndex = g.atoms.findIndex(a => a.id === atomId);
  if (atomIndex === -1) {
    return g; // Atom not found, return unchanged.
  }

  const oldAtom = g.atoms[atomIndex];
  if (!oldAtom) {
    return g;
  }

  const newAtom: Atom = {
    id: oldAtom.id,
    element: oldAtom.element,
    charge: oldAtom.charge,
    x: position.x,
    y: position.y,
    z: position.z,
  };

  const newAtoms = [...g.atoms];
  newAtoms[atomIndex] = newAtom;

  return {
    atoms: newAtoms,
    bonds: g.bonds,
    seq: g.seq,
  };
}

/**
 * Bond two atoms. If a bond already exists between them, this is a no-op.
 * Rejects self-bonds (atomA === atomB).
 * Returns a new graph.
 */
export function bondAtoms(
  g: MoleculeGraph,
  atomAId: string,
  atomBId: string,
  order: BondOrder = 1
): MoleculeGraph {
  // Reject self-bonds.
  if (atomAId === atomBId) {
    return g;
  }

  // Check that both atoms exist.
  if (!g.atoms.find(a => a.id === atomAId) || !g.atoms.find(a => a.id === atomBId)) {
    return g;
  }

  // Check for existing bond (either direction).
  const existingBond = g.bonds.find(
    b => (b.a === atomAId && b.b === atomBId) || (b.a === atomBId && b.b === atomAId)
  );
  if (existingBond) {
    return g; // Duplicate bond; no-op.
  }

  const newSeq = g.seq + 1;
  const newBond: Bond = {
    id: `b${newSeq}`,
    a: atomAId,
    b: atomBId,
    order,
  };

  return {
    atoms: g.atoms,
    bonds: [...g.bonds, newBond],
    seq: newSeq,
  };
}

/**
 * Cycle the bond order of an existing bond: 1 → 2 → 3 → 1.
 * Returns a new graph. No-op if bond not found.
 */
export function cycleBondOrder(g: MoleculeGraph, bondId: string): MoleculeGraph {
  const bondIndex = g.bonds.findIndex(b => b.id === bondId);
  if (bondIndex === -1) {
    return g; // Bond not found, return unchanged.
  }

  const oldBond = g.bonds[bondIndex];
  if (!oldBond) {
    return g;
  }

  const nextOrder: BondOrder = oldBond.order === 3 ? 1 : (oldBond.order + 1) as BondOrder;

  const newBond: Bond = {
    id: oldBond.id,
    a: oldBond.a,
    b: oldBond.b,
    order: nextOrder,
  };

  const newBonds = [...g.bonds];
  newBonds[bondIndex] = newBond;

  return {
    atoms: g.atoms,
    bonds: newBonds,
    seq: g.seq,
  };
}

/** Remove a bond by id. Returns a new graph. No-op if bond not found. */
export function removeBond(g: MoleculeGraph, bondId: string): MoleculeGraph {
  if (!g.bonds.find(b => b.id === bondId)) {
    return g; // Bond not found, return unchanged.
  }

  return {
    atoms: g.atoms,
    bonds: g.bonds.filter(b => b.id !== bondId),
    seq: g.seq,
  };
}

/** Find a bond between two atoms, if it exists. Returns null if no bond found. */
export function findBondBetween(
  g: MoleculeGraph,
  atomAId: string,
  atomBId: string
): Bond | null {
  return (
    g.bonds.find(
      b => (b.a === atomAId && b.b === atomBId) || (b.a === atomBId && b.b === atomAId)
    ) ?? null
  );
}

/** Get all atoms bonded to a given atom. */
export function neighbours(g: MoleculeGraph, atomId: string): readonly Atom[] {
  const neighbourIds = new Set<string>();
  for (const bond of g.bonds) {
    if (bond.a === atomId) {
      neighbourIds.add(bond.b);
    } else if (bond.b === atomId) {
      neighbourIds.add(bond.a);
    }
  }

  return g.atoms.filter(a => neighbourIds.has(a.id));
}

/** Check if the graph is empty (no atoms). */
export function isEmpty(g: MoleculeGraph): boolean {
  return g.atoms.length === 0;
}
