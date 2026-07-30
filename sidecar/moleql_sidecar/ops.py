"""Chemistry operations: ping, analyze, conformer, descriptors, angles, vsepr, stereo, predict."""

from typing import Any

from rdkit import Chem
from rdkit.Chem import Descriptors, rdMolDescriptors, rdMolTransforms

from . import __version__
from .geometry import embed_conformer
from .joback import compute_joback_melting_point
from .stereo import classify_isomer
from .structures import parse_for_analysis, parse_structure
from .vsepr import compute_vsepr_shapes


def op_ping() -> dict[str, Any]:
    """Report sidecar version and protocol version."""
    return {
        "ok": True,
        "rdkitVersion": Chem.rdBase.rdkitVersion,
        "protocolVersion": 2,
    }


def _formula_or_none(mol: Chem.Mol) -> str | None:
    """A formula is worth showing even for an illegal structure, if RDKit can."""
    try:
        return rdMolDescriptors.CalcMolFormula(mol)
    except Exception:  # noqa: BLE001 - an unshowable formula is not an error
        return None


def _total_atom_count(mol: Chem.Mol) -> int:
    """Atoms present, plus the hydrogens the notation implies.

    Without the implicit half, a preset water ("O", one atom in the graph) would
    report 1 while the same molecule built atom by atom reports 3.
    """
    try:
        implicit = sum(atom.GetTotalNumHs() for atom in mol.GetAtoms())
    except Exception:  # noqa: BLE001
        implicit = 0
    return mol.GetNumAtoms() + implicit


def _invalid(mol: Chem.Mol, reason: str, problem_type: str) -> dict[str, Any]:
    return {
        "ok": True,
        "valid": False,
        "reason": reason,
        "problemType": problem_type,
        "formula": _formula_or_none(mol),
        "canonicalSmiles": None,
        "molecularWeight": 0.0,
        "atomCount": _total_atom_count(mol),
        "bondCount": mol.GetNumBonds(),
    }


def op_analyze(
    molblock: str | None = None,
    smiles: str | None = None,
    add_hs: bool = False,  # noqa: ARG001 - accepted and ignored; see below
) -> dict[str, Any]:
    """
    Analyze a structure for validity and gather graph-only facts.

    An impossible structure is a first-class answer, never a failure: it comes
    back `valid: false` carrying RDKit's own message, which is the teaching
    moment the product is built around.

    `add_hs` is accepted and ignored. Hydrogenating here would change the formula
    the strip displays and the canonical SMILES used as a cache key, and it would
    hide the difference between a hydroxyl radical and a finished water.
    """
    mol, error = parse_for_analysis(molblock=molblock, smiles=smiles)
    if error or mol is None:
        return {"ok": False, "error": error or "Unparseable structure"}

    problems = Chem.DetectChemistryProblems(mol)
    if problems:
        return _invalid(mol, problems[0].Message(), problems[0].GetType())

    # Sanitization is what makes aromaticity and ring perception available to the
    # values below, and it can still fail where problem detection did not.
    try:
        Chem.SanitizeMol(mol)
    except Exception as exc:  # noqa: BLE001 - the message is the product feature
        return _invalid(mol, str(exc), type(exc).__name__)

    try:
        canonical_smiles = Chem.MolToSmiles(mol)
    except Exception:  # noqa: BLE001
        canonical_smiles = None

    return {
        "ok": True,
        "valid": True,
        "reason": None,
        "problemType": None,
        "formula": rdMolDescriptors.CalcMolFormula(mol),
        "canonicalSmiles": canonical_smiles,
        "molecularWeight": round(Descriptors.MolWt(mol), 2),
        "atomCount": _total_atom_count(mol),
        "bondCount": mol.GetNumBonds(),
    }


def op_conformer(
    molblock: str | None = None,
    smiles: str | None = None,
    add_hs: bool = False,
) -> dict[str, Any]:
    """
    Generate a 3D conformer and separate disconnected fragments.

    Hydrogens are added only when the caller asks for them, which the parser
    already handles. Adding them here unconditionally would put two hydrogens on
    an oxygen the user dropped alone and render it as water -- the exact
    dishonesty the explicit-atom rule exists to prevent.
    """
    parsed, error = parse_structure(molblock=molblock, smiles=smiles, add_hs=add_hs)
    if error or parsed is None:
        return {"ok": False, "error": error or "Unparseable structure"}

    mol = parsed.mol

    # Embed and optimize.
    result, embed_error = embed_conformer(mol)
    if embed_error:
        return {"ok": False, "error": embed_error}

    return {
        "ok": True,
        "molblock": result.molblock,
        "atoms": result.atoms,
        "forcefield": result.forcefield,
        "fragments": result.fragments,
    }


def op_descriptors(
    molblock: str | None = None,
    smiles: str | None = None,
    add_hs: bool = False,
) -> dict[str, Any]:
    """
    Compute exact RDKit descriptors.

    Only computed values appear here; nothing modelled or predicted.
    Matches the ComputedDescriptors interface exactly.
    """
    parsed, error = parse_structure(molblock=molblock, smiles=smiles, add_hs=add_hs)
    if error:
        return {"ok": False, "error": error}

    mol = parsed.mol

    # Compute all descriptors.
    formula = rdMolDescriptors.CalcMolFormula(mol)
    mw = Descriptors.MolWt(mol)
    logp = Descriptors.MolLogP(mol)
    tpsa = Descriptors.TPSA(mol)
    h_donors = Descriptors.NumHDonors(mol)
    h_acceptors = Descriptors.NumHAcceptors(mol)
    rotatable_bonds = Descriptors.NumRotatableBonds(mol)
    formal_charge = Chem.GetFormalCharge(mol)
    aromatic_rings = rdMolDescriptors.CalcNumAromaticRings(mol)
    heavy_atoms = Descriptors.HeavyAtomCount(mol)

    return {
        "ok": True,
        "formula": formula,
        "molecularWeight": round(mw, 2),
        "logp": round(logp, 3),
        "tpsa": round(tpsa, 2),
        "hDonors": h_donors,
        "hAcceptors": h_acceptors,
        "rotatableBonds": rotatable_bonds,
        "formalCharge": formal_charge,
        "aromaticRings": aromatic_rings,
        "heavyAtoms": heavy_atoms,
    }


def op_angles(
    molblock: str | None = None,
    smiles: str | None = None,
    add_hs: bool = False,
) -> dict[str, Any]:
    """
    Compute bond angles in the molecule.

    Requires an existing 3D conformer. If the input has no conformer,
    embedding is NOT allowed; return ok:false with a clear reason.

    Response: {"ok": true, "angles": [{"center": int, "a": int, "b": int, "degrees": float}]}
    """
    parsed, error = parse_structure(molblock=molblock, smiles=smiles, add_hs=add_hs)
    if error or parsed is None:
        return {"ok": False, "error": error or "Unparseable structure"}

    mol = parsed.mol

    # Check for conformer.
    if not mol.GetNumConformers():
        return {
            "ok": False,
            "error": "No 3D conformer found. Provide a molblock with coordinates or call conformer first.",
        }

    conf = mol.GetConformer()
    angles = []

    # Iterate every atom and every unordered pair of neighbours.
    for atom in mol.GetAtoms():
        atom_idx = atom.GetIdx()
        neighbors = [n.GetIdx() for n in atom.GetNeighbors()]

        # Need at least 2 neighbours for an angle.
        if len(neighbors) < 2:
            continue

        # Every unordered pair of neighbours defines an angle.
        for i, neighbor_a in enumerate(neighbors):
            for neighbor_b in neighbors[i + 1 :]:
                try:
                    angle_deg = rdMolTransforms.GetAngleDeg(conf, neighbor_a, atom_idx, neighbor_b)
                    angles.append({
                        "center": atom_idx,
                        "a": neighbor_a,
                        "b": neighbor_b,
                        "degrees": round(angle_deg, 1),
                    })
                except Exception:  # noqa: BLE001
                    # Skip angles that cannot be computed.
                    pass

    return {"ok": True, "angles": angles}


def op_vsepr(
    molblock: str | None = None,
    smiles: str | None = None,
    add_hs: bool = False,
) -> dict[str, Any]:
    """
    Compute VSEPR shapes for atoms in the molecule.

    Response: {"ok": true, "centres": [...]} where each centre matches the
    VSEPR shape TypeScript interface.
    """
    parsed, error = parse_structure(molblock=molblock, smiles=smiles, add_hs=add_hs)
    if error or parsed is None:
        return {"ok": False, "error": error or "Unparseable structure"}

    mol = parsed.mol

    try:
        centres = compute_vsepr_shapes(mol)
        return {"ok": True, "centres": centres}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": f"VSEPR computation failed: {str(e)}"}


def op_stereo(
    molblock: str | None = None,
    smiles: str | None = None,
    add_hs: bool = False,
    compare_to: str | None = None,
) -> dict[str, Any]:
    """
    Classify isomer and stereochemistry.

    Response includes inchi, inchiKey, layers, skeleton, chiralCentres,
    doubleBondStereo, and optionally relation (if compareTo was given).
    """
    parsed, error = parse_structure(molblock=molblock, smiles=smiles, add_hs=add_hs)
    if error or parsed is None:
        return {"ok": False, "error": error or "Unparseable structure"}

    mol = parsed.mol

    try:
        result = classify_isomer(mol, compare_to=compare_to)
        return {"ok": True, **result}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": f"Isomer classification failed: {str(e)}"}


def op_predict(
    molblock: str | None = None,
    smiles: str | None = None,
    add_hs: bool = False,
) -> dict[str, Any]:
    """
    Predict melting point using Joback group contribution.

    Response: {"ok": true, "meltingPointC": {...}}
    """
    parsed, error = parse_structure(molblock=molblock, smiles=smiles, add_hs=add_hs)
    if error or parsed is None:
        return {"ok": False, "error": error or "Unparseable structure"}

    mol = parsed.mol

    try:
        result = compute_joback_melting_point(mol)
        return {"ok": True, "meltingPointC": result}
    except Exception as e:  # noqa: BLE001
        return {"ok": False, "error": f"Melting point prediction failed: {str(e)}"}
