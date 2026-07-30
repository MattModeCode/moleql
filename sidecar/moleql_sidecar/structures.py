"""Molecule structure parsing: MOL blocks and SMILES."""

from typing import NamedTuple

from rdkit import Chem


class ParsedStructure(NamedTuple):
    """A parsed molecule ready for analysis or 3D work."""

    mol: Chem.Mol
    atom_count: int


# Maximum atoms per structure to prevent abuse.
MAX_ATOMS = 2000


def parse_structure(
    molblock: str | None = None,
    smiles: str | None = None,
    add_hs: bool = False,
) -> tuple[ParsedStructure, str | None]:
    """
    Parse a structure from either MOL block or SMILES.

    Args:
        molblock: V2000 MOL block (user-built, explicit atoms)
        smiles: SMILES string (presets, PubChem round-trips)
        add_hs: Fill in implicit hydrogens (True for SMILES, False for builder)

    Returns:
        Tuple of (ParsedStructure, error_message)
        error_message is None on success.
    """
    # Validate input.
    if not molblock and not smiles:
        return None, "No structure supplied (molblock or smiles required)"
    if molblock and smiles:
        return None, "Supply only one of molblock or smiles, not both"

    # MOL block path: explicit atoms, no implicit hydrogens by default.
    if molblock:
        return _parse_molblock(molblock, add_hs)

    # SMILES path: normal parsing, hydrogens added via AddHs if requested.
    return _parse_smiles(smiles, add_hs)


def _parse_molblock(molblock: str, add_hs: bool) -> tuple[ParsedStructure | None, str | None]:
    """
    Parse a MOL block with explicit atom handling.

    Every atom gets SetNoImplicit(True) before sanitization, so an oxygen
    the user dropped alone stays atomic oxygen and does not silently become
    water. Atom order is preserved.
    """
    try:
        # Parse without sanitizing so we can set atom properties.
        mol = Chem.MolFromMolBlock(molblock, removeHs=False, sanitize=False)
        if mol is None:
            return None, "Unparseable MOL block"
    except Exception as e:
        return None, f"MOL block parse error: {str(e)}"

    # Set explicit hydrogen handling on every atom.
    for atom in mol.GetAtoms():
        atom.SetNoImplicit(True)

    # Now sanitize with explicit atoms in place.
    try:
        Chem.SanitizeMol(mol)
    except Exception as e:
        return None, f"Sanitization failed: {str(e)}"

    # Optionally add hydrogens if requested (builder: False, so this is rare).
    if add_hs:
        try:
            mol = Chem.AddHs(mol)
        except Exception as e:
            return None, f"AddHs failed: {str(e)}"

    # Sanity check.
    atom_count = mol.GetNumAtoms()
    if atom_count == 0:
        return None, "Structure has no atoms"
    if atom_count > MAX_ATOMS:
        return None, f"Structure exceeds {MAX_ATOMS} atoms (got {atom_count})"

    return ParsedStructure(mol=mol, atom_count=atom_count), None


def parse_for_analysis(
    molblock: str | None = None,
    smiles: str | None = None,
) -> tuple[Chem.Mol | None, str | None]:
    """Parse WITHOUT sanitizing, so an illegal structure can be described.

    `analyze` must answer "why is this impossible?" rather than fail, and RDKit
    only surfaces that reason from an unsanitized molecule -- `MolFromSmiles`
    returns None and `SanitizeMol` raises, neither of which carries a message a
    learner can act on.

    Deliberately never adds hydrogens: analysis is graph-only, and adding Hs
    would change both the formula and the canonical SMILES used as a cache key.
    """
    if not molblock and not smiles:
        return None, "No structure supplied (molblock or smiles required)"
    if molblock and smiles:
        return None, "Supply only one of molblock or smiles, not both"

    try:
        if molblock:
            mol = Chem.MolFromMolBlock(molblock, removeHs=False, sanitize=False)
        else:
            mol = Chem.MolFromSmiles(smiles, sanitize=False)
    except Exception as exc:  # noqa: BLE001 - surfacing the message is the point
        return None, f"Could not read structure: {exc}"

    if mol is None:
        return None, "Unparseable structure"

    if molblock:
        # The user placed every atom, so the structure means exactly what it
        # says: a lone oxygen stays atomic oxygen instead of becoming water.
        for atom in mol.GetAtoms():
            atom.SetNoImplicit(True)

    # Valences must be computed before problems can be detected, and strict=False
    # is what lets that happen on a structure that is itself illegal.
    try:
        mol.UpdatePropertyCache(strict=False)
    except Exception as exc:  # noqa: BLE001
        return None, f"Could not read valences: {exc}"

    atom_count = mol.GetNumAtoms()
    if atom_count == 0:
        return None, "Structure has no atoms"
    if atom_count > MAX_ATOMS:
        return None, f"Structure exceeds {MAX_ATOMS} atoms (got {atom_count})"

    return mol, None


def _parse_smiles(smiles: str, add_hs: bool) -> tuple[ParsedStructure | None, str | None]:
    """
    Parse SMILES (presets, PubChem round-trips) with normal AddHs path.

    SMILES like "O" are water; SMILES like "C" are methane; AddHs fills
    implicit hydrogens normally.
    """
    try:
        mol = Chem.MolFromSmiles(smiles)
        if mol is None:
            return None, "Unparseable SMILES"
    except Exception as e:
        return None, f"SMILES parse error: {str(e)}"

    # Add hydrogens if requested (true for presets).
    if add_hs:
        try:
            mol = Chem.AddHs(mol)
        except Exception as e:
            return None, f"AddHs failed: {str(e)}"

    # Sanity check.
    atom_count = mol.GetNumAtoms()
    if atom_count == 0:
        return None, "Structure has no atoms"
    if atom_count > MAX_ATOMS:
        return None, f"Structure exceeds {MAX_ATOMS} atoms (got {atom_count})"

    return ParsedStructure(mol=mol, atom_count=atom_count), None
