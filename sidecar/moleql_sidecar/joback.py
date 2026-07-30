"""Joback group contribution method for melting point prediction."""

from typing import Any

from rdkit import Chem


def compute_joback_melting_point(mol: Chem.Mol) -> dict[str, Any]:
    """
    Predict melting point using Joback group contribution.

    Tm(K) = 122.5 + sum(n_i * dT_i)

    Returns:
        Dictionary with: applicable, low, high, uncertainty, model, reason
    """
    # Check for metals.
    for atom in mol.GetAtoms():
        if _is_metal(atom.GetAtomicNum()):
            return {
                "applicable": False,
                "low": None,
                "high": None,
                "uncertainty": None,
                "model": "Joback group contribution",
                "reason": "Metal atoms are not compatible with Joback group contribution",
            }

    # Joback fitted his groups to organic compounds, so a molecule with no
    # carbon is outside the model's domain entirely. Without this guard water
    # matched no groups at all, fell through to the bare 122.5 K intercept, and
    # was reported as melting near -130 C — a confident answer 130 degrees wrong,
    # which is precisely the failure the honesty contract exists to prevent.
    if not any(atom.GetAtomicNum() == 6 for atom in mol.GetAtoms()):
        return {
            "applicable": False,
            "low": None,
            "high": None,
            "uncertainty": None,
            "model": "Joback group contribution",
            "reason": "Joback is fitted to organic compounds; this molecule contains no carbon",
        }

    # Check for formal charge (ions).
    formal_charge = Chem.GetFormalCharge(mol)
    if formal_charge != 0:
        return {
            "applicable": False,
            "low": None,
            "high": None,
            "uncertainty": None,
            "model": "Joback group contribution",
            "reason": "Joback method does not apply to charged molecules (ions)",
        }

    # Match Joback groups and compute contribution.
    groups_matched = _match_joback_groups(mol)

    # Check if all heavy atoms are covered.
    if not groups_matched["all_covered"]:
        return {
            "applicable": False,
            "low": None,
            "high": None,
            "uncertainty": None,
            "model": "Joback group contribution",
            "reason": "Not all atoms are covered by Joback groups; the model cannot apply",
        }

    # Compute melting point in Kelvin.
    contribution_sum = sum(g["contribution"] for g in groups_matched["groups"])
    tm_k = 122.5 + contribution_sum
    tm_c = tm_k - 273.15

    uncertainty = 40.0  # Published error half-width in Celsius.
    low = round(tm_c - uncertainty, 1)
    high = round(tm_c + uncertainty, 1)

    return {
        "applicable": True,
        "low": low,
        "high": high,
        "uncertainty": uncertainty,
        "model": "Joback group contribution",
        "reason": None,
    }


def _is_metal(atomic_num: int) -> bool:
    """Check if an atom is a metal (including transition metals and post-transition metals)."""
    # Non-metals and metalloids: H(1), He(2), C(6), N(7), O(8), F(9), Ne(10),
    # P(15), S(16), Cl(17), Ar(18), Se(34), Br(35), Kr(36), I(53), Xe(54), Rn(86)
    non_metals = {1, 2, 6, 7, 8, 9, 10, 15, 16, 17, 18, 34, 35, 36, 53, 54, 86}
    return atomic_num not in non_metals and atomic_num > 2


def _match_joback_groups(mol: Chem.Mol) -> dict[str, Any]:
    """
    Match Joback groups to the molecule.

    Uses simplified Joback group contribution values (ΔT values in K for melting point prediction).
    References historical Joback and Reid work. Each atom maps to one group.

    Returns a dictionary with:
    - groups: list of matched groups with name and contribution
    - all_covered: boolean indicating whether all heavy atoms are covered
    """
    # Track which atoms have been matched.
    atom_matched = [False] * mol.GetNumAtoms()
    matched_groups = []

    # Joback group contribution values (ΔT_m in K, per the original Joback method).
    # These values are per functional group occurrence.

    for atom in mol.GetAtoms():
        atom_idx = atom.GetIdx()
        atomic_num = atom.GetAtomicNum()
        symbol = atom.GetSymbol()

        # Skip hydrogens and already matched atoms.
        if atomic_num == 1 or atom_matched[atom_idx]:
            continue

        contribution = None
        name = None

        # Carbon groups (Joback values in K).
        if symbol == "C":
            is_aromatic = atom.GetIsAromatic()
            num_neighbors = len(atom.GetNeighbors())
            num_explicit_h = atom.GetTotalNumHs()

            if is_aromatic:
                # Aromatic carbon: 11.14 K
                contribution = 11.14
                name = "aromatic-C"
            else:
                # Aliphatic carbon: match by hydrogen count
                total_h = num_explicit_h
                if total_h == 4:
                    contribution = 9.2  # -CH4
                    name = "CH4"
                elif total_h == 3:
                    contribution = 23.58  # -CH3
                    name = "CH3"
                elif total_h == 2:
                    contribution = 23.08  # -CH2-
                    name = "CH2"
                elif total_h == 1:
                    contribution = 11.27  # >CH-
                    name = "CH"
                else:
                    contribution = 27.15  # >C<
                    name = "C"

        # Oxygen groups.
        elif symbol == "O":
            num_neighbors = len(atom.GetNeighbors())
            if num_neighbors >= 1:
                neighbor = atom.GetNeighbors()[0]
                bond = mol.GetBondBetweenAtoms(atom_idx, neighbor.GetIdx())

                if bond.GetBondType() == Chem.BondType.DOUBLE:
                    # C=O (carbonyl): 26.82 K
                    contribution = 26.82
                    name = "C=O"
                else:
                    # O-H or O-C (hydroxyl or ether): 20.82 K for OH, 13.13 for ether
                    # Check if it's hydroxyl by seeing if the neighbor is H or C.
                    if neighbor.GetAtomicNum() == 1:
                        contribution = 20.82
                        name = "OH"
                    else:
                        contribution = 13.13
                        name = "O-ether"

        # Nitrogen groups.
        elif symbol == "N":
            num_explicit_h = atom.GetTotalNumHs()
            if num_explicit_h == 2:
                contribution = 12.03
                name = "NH2"
            elif num_explicit_h == 1:
                contribution = 12.66
                name = "NH"
            else:
                contribution = 9.90
                name = "N"

        # Halides.
        elif symbol == "F":
            contribution = 25.22
            name = "F"
        elif symbol == "Cl":
            contribution = 24.07
            name = "Cl"
        elif symbol == "Br":
            contribution = 22.40
            name = "Br"
        elif symbol == "I":
            contribution = 20.62
            name = "I"

        # Record the match if found.
        if contribution is not None:
            atom_matched[atom_idx] = True
            matched_groups.append({
                "name": name,
                "contribution": contribution,
            })

    # Check if all heavy atoms are covered.
    all_covered = all(
        atom_matched[i] for i in range(mol.GetNumAtoms())
        if mol.GetAtomWithIdx(i).GetAtomicNum() != 1
    )

    return {
        "groups": matched_groups,
        "all_covered": all_covered,
    }
