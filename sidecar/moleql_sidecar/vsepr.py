"""VSEPR shape prediction using RDKit molecular structure analysis."""

from typing import Any

from rdkit import Chem


def compute_vsepr_shapes(mol: Chem.Mol) -> list[dict[str, Any]]:
    """
    Predict VSEPR shapes for all atoms in a molecule.

    Returns a list of centre objects matching the TypeScript interface:
    { atomIndex, symbol, applicable, shape, stericNumber, bondedAtoms, lonePairs, reason }

    The refusal path is the most important part of this function.
    Returns applicable: false with a specific reason for:
    - any transition metal (d-block by atomic number)
    - any aromatic atom (lone pairs are delocalized)
    - any centre with 0 or 1 bonded atoms
    - any centre whose lone-pair arithmetic is invalid or whose (SN, bonded) pair is not in the table
    """
    # Assign stereochemistry to ensure proper valence assignment.
    Chem.AssignStereochemistry(mol, cleanIt=True, force=True)

    # VSEPR lookup table: (steric_number, bonded_atoms) -> shape_name
    vsepr_table = {
        (2, 2): "linear",
        (3, 2): "bent",
        (3, 3): "trigonal planar",
        (4, 2): "bent",
        (4, 3): "trigonal pyramidal",
        (4, 4): "tetrahedral",
        (5, 3): "T-shaped",
        (5, 4): "seesaw",
        (5, 5): "trigonal bipyramidal",
        (6, 4): "square planar",
        (6, 5): "square pyramidal",
        (6, 6): "octahedral",
    }

    # Transition metal atomic numbers (d-block).
    transition_metals = set(range(21, 31)) | set(range(39, 49)) | set(range(57, 81)) | set(range(89, 113))

    centres = []

    for atom in mol.GetAtoms():
        atom_idx = atom.GetIdx()
        symbol = atom.GetSymbol()
        atomic_num = atom.GetAtomicNum()

        # Refusal path: transition metal.
        if atomic_num in transition_metals:
            centres.append({
                "atomIndex": atom_idx,
                "symbol": symbol,
                "applicable": False,
                "shape": None,
                "stericNumber": None,
                "bondedAtoms": None,
                "lonePairs": None,
                "reason": "Transition metals do not follow VSEPR theory",
            })
            continue

        # Refusal path: aromatic atom.
        if atom.GetIsAromatic():
            centres.append({
                "atomIndex": atom_idx,
                "symbol": symbol,
                "applicable": False,
                "shape": None,
                "stericNumber": None,
                "bondedAtoms": None,
                "lonePairs": None,
                "reason": "Aromatic atoms have delocalized lone pairs",
            })
            continue

        # Count bonded atoms.
        bonded_atoms = len(atom.GetNeighbors())

        # Refusal path: no geometry to name.
        if bonded_atoms <= 1:
            centres.append({
                "atomIndex": atom_idx,
                "symbol": symbol,
                "applicable": False,
                "shape": None,
                "stericNumber": None,
                "bondedAtoms": bonded_atoms,
                "lonePairs": None,
                "reason": f"No geometry to name with {bonded_atoms} bonded atom(s)",
            })
            continue

        # Compute lone pairs.
        pt = Chem.GetPeriodicTable()
        outer_elecs = pt.GetNOuterElecs(atomic_num)

        # Sum bond order (double bonds count as 2, triple as 3).
        bonding_electrons = sum(bond.GetBondTypeAsDouble() for bond in atom.GetBonds())

        formal_charge = atom.GetFormalCharge()
        radicals = atom.GetNumRadicalElectrons()

        # Lone pair formula: (outer_elecs - bonding_electrons - formal_charge - radicals) / 2
        lone_pair_numerator = outer_elecs - bonding_electrons - formal_charge - radicals

        # Refusal path: invalid lone-pair arithmetic.
        if lone_pair_numerator < 0 or lone_pair_numerator % 2 != 0:
            centres.append({
                "atomIndex": atom_idx,
                "symbol": symbol,
                "applicable": False,
                "shape": None,
                "stericNumber": None,
                "bondedAtoms": bonded_atoms,
                "lonePairs": None,
                "reason": "Invalid lone-pair arithmetic; the simple model does not cover this case",
            })
            continue

        lone_pairs = lone_pair_numerator // 2

        # Compute steric number.
        steric_number = bonded_atoms + lone_pairs

        # Refusal path: (steric_number, bonded_atoms) not in table.
        if (steric_number, bonded_atoms) not in vsepr_table:
            centres.append({
                "atomIndex": atom_idx,
                "symbol": symbol,
                "applicable": False,
                "shape": None,
                "stericNumber": steric_number,
                "bondedAtoms": bonded_atoms,
                "lonePairs": lone_pairs,
                "reason": f"Steric number {steric_number} with {bonded_atoms} bonded atoms is not in the VSEPR table",
            })
            continue

        # Success path: return the shape.
        shape = vsepr_table[(steric_number, bonded_atoms)]

        centres.append({
            "atomIndex": atom_idx,
            "symbol": symbol,
            "applicable": True,
            "shape": shape,
            "stericNumber": steric_number,
            "bondedAtoms": bonded_atoms,
            "lonePairs": lone_pairs,
            "reason": None,
        })

    return centres
