"""3D geometry: embedding, fragment separation, conformer generation."""

from typing import NamedTuple

from rdkit import Chem
from rdkit.Chem import AllChem, rdMolDescriptors


class ConformerResult(NamedTuple):
    """3D-embedded structure ready for the viewer."""

    molblock: str
    atoms: int
    forcefield: str
    fragments: int


# Fixed seed for reproducible ETKDG runs.
_RANDOM_SEED = 0xF00D


def embed_conformer(mol: Chem.Mol) -> tuple[ConformerResult, str | None]:
    """
    Embed a molecule in 3D, handling disconnected fragments.

    Disconnected pieces are each embedded and then translated apart so
    overlaps don't collapse the scene. Atom order is preserved. Reports
    which force field was used (MMFF94 or UFF).

    Args:
        mol: RDKit molecule (with Hs already added if needed)

    Returns:
        Tuple of (ConformerResult, error_message)
        error_message is None on success.
    """
    # Count disconnected fragments (connected components).
    fragment_count = len(Chem.GetMolFrags(mol))

    # Try ETKDG with fixed seed.
    params = AllChem.ETKDGv3()
    params.randomSeed = _RANDOM_SEED
    result = AllChem.EmbedMolecule(mol, params)

    if result != 0:
        # Embedding failed; retry once with random coordinates fallback.
        params.useRandomCoords = True
        result = AllChem.EmbedMolecule(mol, params)
        if result != 0:
            return None, "ETKDG embedding failed even with random coords"

    # Choose and run force field.
    if AllChem.MMFFHasAllMoleculeParams(mol):
        AllChem.MMFFOptimizeMolecule(mol)
        ff_name = "MMFF94"
    else:
        AllChem.UFFOptimizeMolecule(mol)
        ff_name = "UFF"

    # If there are multiple fragments, translate them apart.
    if fragment_count > 1:
        _separate_fragments(mol)

    # Export MOL block (V2000).
    try:
        molblock = Chem.MolToMolBlock(mol)
    except Exception as e:
        return None, f"MOL block export failed: {str(e)}"

    return (
        ConformerResult(
            molblock=molblock,
            atoms=mol.GetNumAtoms(),
            forcefield=ff_name,
            fragments=fragment_count,
        ),
        None,
    )


def _separate_fragments(mol: Chem.Mol) -> None:
    """
    Translate disconnected fragments apart.

    Fragments are moved along the x-axis so inter-fragment distance
    exceeds bond length (~1.5 Å). Separation is deterministic.
    """
    frags = Chem.GetMolFrags(mol, asMols=False)
    if len(frags) < 2:
        return

    # Gather conformer info.
    conf = mol.GetConformer()

    # Compute fragment bounds and translate each.
    offset = 0.0
    separation = 3.0  # ~2 bond lengths apart, deterministic.

    for frag_atom_indices in frags:
        # Find bounding box for this fragment.
        min_x = float("inf")
        max_x = float("-inf")

        for atom_idx in frag_atom_indices:
            pos = conf.GetAtomPosition(atom_idx)
            min_x = min(min_x, pos.x)
            max_x = max(max_x, pos.x)

        # Translate fragment so its min_x aligns with offset.
        if len(frag_atom_indices) > 0:
            shift = offset - min_x
            for atom_idx in frag_atom_indices:
                pos = conf.GetAtomPosition(atom_idx)
                conf.SetAtomPosition(atom_idx, (pos.x + shift, pos.y, pos.z))

            # Move offset for next fragment.
            frag_width = max_x - min_x
            offset += frag_width + separation
