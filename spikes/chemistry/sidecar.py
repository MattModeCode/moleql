"""Phase 1 spike: the chemistry sidecar, in the shape the real one would take.

Line-delimited JSON over stdin/stdout. One request per line, one response per
line. Deliberately no batch endpoint -- per the PRD, having one invites eager
precomputation, and lazy generation is a hard architectural rule.

Request:   {"id": "1", "op": "conformer", "smiles": "CCO"}
Response:  {"id": "1", "ok": true, "molblock": "...", "atoms": 9, "ms": 12.3}

Ops: conformer | descriptors | validate | identify_stereo
"""

import json
import sys
import time

from rdkit import Chem, RDLogger
from rdkit.Chem import AllChem, Descriptors, rdMolDescriptors

RDLogger.DisableLog("rdApp.*")


def _embed(smiles: str):
    """SMILES -> 3D. Returns ((mol_with_Hs, forcefield_name), error_or_None)."""
    mol = Chem.MolFromSmiles(smiles)
    if mol is None:
        return None, "unparseable SMILES"
    mol = Chem.AddHs(mol)
    params = AllChem.ETKDGv3()
    params.randomSeed = 0xF00D  # deterministic, so spike runs are comparable
    if AllChem.EmbedMolecule(mol, params) != 0:
        return None, "ETKDG embedding failed"
    # MMFF where parameterized, UFF as fallback -- MMFF94 does not cover every
    # element a student might drag in from the periodic table.
    if AllChem.MMFFHasAllMoleculeParams(mol):
        AllChem.MMFFOptimizeMolecule(mol)
        ff = "MMFF94"
    else:
        AllChem.UFFOptimizeMolecule(mol)
        ff = "UFF"
    return (mol, ff), None


def op_conformer(req):
    result, err = _embed(req["smiles"])
    if err:
        return {"ok": False, "error": err}
    mol, ff = result
    return {
        "ok": True,
        "molblock": Chem.MolToMolBlock(mol),
        "atoms": mol.GetNumAtoms(),
        "forcefield": ff,
    }


def op_descriptors(req):
    """Only exact, computed values. Nothing predicted lives here."""
    mol = Chem.MolFromSmiles(req["smiles"])
    if mol is None:
        return {"ok": False, "error": "unparseable SMILES"}
    return {
        "ok": True,
        "computed": {
            "formula": rdMolDescriptors.CalcMolFormula(mol),
            "molecular_weight": round(Descriptors.MolWt(mol), 2),
            "logp": round(Descriptors.MolLogP(mol), 3),
            "tpsa": round(Descriptors.TPSA(mol), 2),
            "h_donors": Descriptors.NumHDonors(mol),
            "h_acceptors": Descriptors.NumHAcceptors(mol),
            "rotatable_bonds": Descriptors.NumRotatableBonds(mol),
            "formal_charge": Chem.GetFormalCharge(mol),
            "aromatic_rings": rdMolDescriptors.CalcNumAromaticRings(mol),
        },
    }


def op_validate(req):
    """The honest definition of 'stability': is this valence-legal?

    Parses without sanitizing so we can report the reason rather than just
    failing -- the reason is the teaching moment.
    """
    mol = Chem.MolFromSmiles(req["smiles"], sanitize=False)
    if mol is None:
        return {"ok": True, "valid": False, "reason": "could not parse structure"}
    problems = Chem.DetectChemistryProblems(mol)
    if problems:
        return {
            "ok": True,
            "valid": False,
            "reason": problems[0].Message(),
            "problem_type": problems[0].GetType(),
        }
    try:
        Chem.SanitizeMol(mol)
    except Exception as exc:  # noqa: BLE001 - surfacing the message is the point
        return {"ok": True, "valid": False, "reason": str(exc)}
    return {"ok": True, "valid": True}


def op_identify_stereo(req):
    mol = Chem.MolFromSmiles(req["smiles"])
    if mol is None:
        return {"ok": False, "error": "unparseable SMILES"}
    Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
    centres = Chem.FindMolChiralCenters(
        mol, includeUnassigned=True, useLegacyImplementation=False
    )
    return {
        "ok": True,
        "chiral_centres": [{"atom": i, "label": str(label)} for i, label in centres],
        "canonical_smiles_flat": Chem.MolToSmiles(mol, isomericSmiles=False),
        "inchi": Chem.MolToInchi(mol),
    }


OPS = {
    "conformer": op_conformer,
    "descriptors": op_descriptors,
    "validate": op_validate,
    "identify_stereo": op_identify_stereo,
}


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            handler = OPS.get(req.get("op"))
            if handler is None:
                resp = {"ok": False, "error": f"unknown op: {req.get('op')}"}
            else:
                started = time.perf_counter()
                resp = handler(req)
                resp["ms"] = round((time.perf_counter() - started) * 1000, 1)
            resp["id"] = req.get("id")
        except Exception as exc:  # noqa: BLE001 - never die on one bad request
            resp = {"ok": False, "error": f"{type(exc).__name__}: {exc}"}
        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
