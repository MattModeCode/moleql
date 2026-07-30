"""Stereoisomer and isomer classification using RDKit."""

from typing import Any

from rdkit import Chem
from rdkit.Chem import inchi


def classify_isomer(mol: Chem.Mol, compare_to: str | None = None) -> dict[str, Any]:
    """
    Classify stereochemistry and isomerism of a molecule.

    Args:
        mol: RDKit molecule
        compare_to: Optional SMILES string to compare against

    Returns:
        Dictionary with: inchi, inchiKey, layers, skeleton, chiralCentres,
        doubleBondStereo, and optionally relation
    """
    # Generate InChI and decompose into layers.
    inchi_str = inchi.MolToInchi(mol)
    inchi_key = inchi.MolToInchiKey(mol)

    # Parse InChI layers: format is /c.../t.../m.../s...
    layers = _parse_inchi_layers(inchi_str)

    # Skeleton: canonical SMILES with stereo stripped.
    skeleton = Chem.MolToSmiles(mol, isomericSmiles=False)

    # Assign stereochemistry.
    Chem.AssignStereochemistry(mol, cleanIt=True, force=True)

    # Find chiral centres and assign R/S labels.
    Chem.AssignCIPLabels(mol)
    chiral_centres = []
    for atom in mol.GetAtoms():
        cip_code = atom.GetProp("_CIPCode") if atom.HasProp("_CIPCode") else None
        if cip_code:
            chiral_centres.append({
                "atomIndex": atom.GetIdx(),
                "label": cip_code,  # 'R' or 'S'
            })

    # Find double bond stereo (E/Z).
    double_bond_stereo = []
    for bond in mol.GetBonds():
        if bond.GetBondType() == Chem.BondType.DOUBLE:
            stereo = bond.GetStereo()
            if stereo == Chem.BondStereo.STEREOZ:
                label = "Z"
            elif stereo == Chem.BondStereo.STEREOE:
                label = "E"
            else:
                continue
            double_bond_stereo.append({
                "bondIndex": bond.GetIdx(),
                "label": label,
            })

    result = {
        "inchi": inchi_str,
        "inchiKey": inchi_key,
        "layers": layers,
        "skeleton": skeleton,
        "chiralCentres": chiral_centres,
        "doubleBondStereo": double_bond_stereo,
        "relation": None,
    }

    # Compute relation if compareTo is provided.
    if compare_to:
        try:
            relation = _compute_relation(mol, compare_to)
            result["relation"] = relation
        except Exception:  # noqa: BLE001
            result["relation"] = "unrelated"

    return result


def _parse_inchi_layers(inchi_str: str) -> dict[str, str | None]:
    """
    Parse InChI string into layers: /c (connectivity), /t (tetrahedral),
    /m (mirror), /s (stereo).

    Returns a dictionary with keys 'connectivity', 'tetrahedral', 'mirror', 'stereo'.
    """
    layers = {
        "connectivity": None,
        "tetrahedral": None,
        "mirror": None,
        "stereo": None,
    }

    # Split by layer prefix.
    parts = inchi_str.split("/")
    for part in parts:
        if part.startswith("c"):
            layers["connectivity"] = part[1:] if len(part) > 1 else None
        elif part.startswith("t"):
            layers["tetrahedral"] = part[1:] if len(part) > 1 else None
        elif part.startswith("m"):
            layers["mirror"] = part[1:] if len(part) > 1 else None
        elif part.startswith("s"):
            layers["stereo"] = part[1:] if len(part) > 1 else None

    return layers


def _compute_relation(mol: Chem.Mol, compare_smiles: str) -> str:
    """
    Compare this molecule to another SMILES string and classify their relationship.

    Returns one of: 'identical', 'constitutional', 'enantiomers', 'diastereomers', 'unrelated'
    """
    # Parse the comparison molecule.
    try:
        compare_mol = Chem.MolFromSmiles(compare_smiles)
        if compare_mol is None:
            return "unrelated"
    except Exception:  # noqa: BLE001
        return "unrelated"

    # Get canonical isomeric SMILES for both.
    smiles1 = Chem.MolToSmiles(mol, isomericSmiles=True)
    smiles2 = Chem.MolToSmiles(compare_mol, isomericSmiles=True)

    if smiles1 == smiles2:
        return "identical"

    # Get skeletons (non-isomeric SMILES).
    skeleton1 = Chem.MolToSmiles(mol, isomericSmiles=False)
    skeleton2 = Chem.MolToSmiles(compare_mol, isomericSmiles=False)

    if skeleton1 != skeleton2:
        return "constitutional"

    # Same skeleton; check InChI layers for mirror image and stereo differences.
    inchi1_str = inchi.MolToInchi(mol)
    inchi2_str = inchi.MolToInchi(compare_mol)

    layers1 = _parse_inchi_layers(inchi1_str)
    layers2 = _parse_inchi_layers(inchi2_str)

    # Enantiomers: same connectivity, same tetrahedral layer, but /m layer differs
    # (mirror images).
    if (
        layers1["connectivity"] == layers2["connectivity"]
        and layers1["tetrahedral"] == layers2["tetrahedral"]
        and layers1["mirror"] != layers2["mirror"]
    ):
        return "enantiomers"

    # Diastereomers: same skeleton, but stereo layers differ otherwise.
    if skeleton1 == skeleton2:
        if (
            layers1["tetrahedral"] != layers2["tetrahedral"]
            or layers1["stereo"] != layers2["stereo"]
        ):
            return "diastereomers"

    return "unrelated"
