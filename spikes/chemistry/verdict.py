"""Phase 1 verdict harness.

Drives sidecar.py the way the Electron renderer would -- as a subprocess over
line-delimited JSON -- and answers the questions the PRD's decision gate needs:

  1. Do water, benzene, and caffeine round-trip to correct 3D geometry?
  2. What does a conformer solve actually cost, warm and cold?
  3. Does invalid valence produce a readable reason?
  4. Does rdkit.Chem.EnumerateStereoisomers exist?  (the disputed finding)
  5. Are bond angles and a VSEPR classifier feasible, and correct?
"""

import json
import subprocess
import time
from pathlib import Path

HERE = Path(__file__).parent
PY = HERE / ".venv" / "bin" / "python"


class Sidecar:
    def __init__(self):
        self.proc = subprocess.Popen(
            [str(PY), str(HERE / "sidecar.py")],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            bufsize=1,
        )

    def call(self, op, **kw):
        self.proc.stdin.write(json.dumps({"id": op, "op": op, **kw}) + "\n")
        self.proc.stdin.flush()
        return json.loads(self.proc.stdout.readline())

    def close(self):
        self.proc.stdin.close()
        self.proc.wait(timeout=10)


def rule(title):
    print(f"\n{'=' * 68}\n{title}\n{'=' * 68}")


# --- 1 & 2: round-trip and cost ------------------------------------------
rule("1. Conformer round-trip + cost")

cold_start = time.perf_counter()
sc = Sidecar()
MOLECULES = {
    "water": "O",
    "benzene": "c1ccccc1",
    "caffeine": "Cn1cnc2c1c(=O)n(C)c(=O)n2C",
}
sc.call("conformer", smiles="O")
print(f"cold start incl. RDKit import: {(time.perf_counter() - cold_start) * 1000:.0f} ms")

for name, smi in MOLECULES.items():
    r = sc.call("conformer", smiles=smi)
    status = "ok" if r.get("ok") else f"FAILED: {r.get('error')}"
    print(
        f"  {name:10s} {status:12s} atoms={r.get('atoms'):>3} "
        f"ff={r.get('forcefield'):7s} {r.get('ms'):>6.1f} ms"
    )

d = sc.call("descriptors", smiles=MOLECULES["caffeine"])
print(f"\n  caffeine descriptors ({d['ms']} ms): {json.dumps(d['computed'])}")

# --- 3: valence validation -----------------------------------------------
rule("3. Valence validation -- is the reason readable?")
for label, smi in [
    ("pentavalent carbon", "C(C)(C)(C)(C)C"),
    ("tetravalent neutral nitrogen", "CN(C)(C)C"),
    ("valid ethanol", "CCO"),
]:
    r = sc.call("validate", smiles=smi)
    verdict = "VALID" if r.get("valid") else f"INVALID -- {r.get('reason')}"
    print(f"  {label:30s} {verdict}")

sc.close()

# --- 4: the disputed EnumerateStereoisomers finding ----------------------
rule("4. Does EnumerateStereoisomers exist?  (disputed research claim)")
from rdkit import Chem, RDLogger  # noqa: E402
from rdkit.Chem import AllChem, rdMolTransforms  # noqa: E402

RDLogger.DisableLog("rdApp.*")
try:
    from rdkit.Chem.EnumerateStereoisomers import (  # noqa: E402
        EnumerateStereoisomers,
        StereoEnumerationOptions,
    )

    m = Chem.MolFromSmiles("CC(F)C(Cl)C")  # two unspecified stereocentres
    isomers = sorted(
        Chem.MolToSmiles(x) for x in EnumerateStereoisomers(m, StereoEnumerationOptions())
    )
    print(f"  EXISTS. Enumerated {len(isomers)} stereoisomers of CC(F)C(Cl)C:")
    for s in isomers:
        print(f"    {s}")
    print("\n  VERDICT: research claim was WRONG. No hand-rolled 2^N permutation needed.")
except ImportError as exc:
    print(f"  ABSENT -- {exc}\n  VERDICT: research claim was RIGHT. Hand-roll the permutation.")

# --- 5: bond angles + VSEPR ----------------------------------------------
rule("5. Bond angles + VSEPR classifier feasibility")

VSEPR = {
    (2, 0): "linear", (2, 1): "bent", (2, 2): "bent", (2, 3): "linear",
    (3, 0): "trigonal planar", (3, 1): "trigonal pyramidal", (3, 2): "T-shaped",
    (4, 0): "tetrahedral", (4, 1): "seesaw", (4, 2): "square planar",
    (5, 0): "trigonal bipyramidal", (5, 1): "square pyramidal",
    (6, 0): "octahedral",
}


def vsepr(atom):
    """Steric number -> shape name. Main-group only; refuses otherwise."""
    # Transition metals need crystal field theory, and aromatic centres
    # delocalize their lone pairs into the pi system. Refuse both.
    if atom.GetAtomicNum() > 20 or atom.GetIsAromatic():
        return None
    bonded = atom.GetDegree() + atom.GetTotalNumHs()
    valence_e = Chem.GetPeriodicTable().GetNOuterElecs(atom.GetAtomicNum())
    bonding_e = int(sum(b.GetBondTypeAsDouble() for b in atom.GetBonds())) + atom.GetTotalNumHs()
    lone = (valence_e - bonding_e - atom.GetFormalCharge() - atom.GetNumRadicalElectrons()) // 2
    return VSEPR.get((bonded, max(lone, 0)))


for name, smi, centre in [
    ("water", "O", 0),
    ("ammonia", "N", 0),
    ("methane", "C", 0),
    ("CO2", "O=C=O", 1),
    ("benzene C", "c1ccccc1", 0),
]:
    mol = Chem.AddHs(Chem.MolFromSmiles(smi))
    p = AllChem.ETKDGv3()
    p.randomSeed = 0xF00D
    AllChem.EmbedMolecule(mol, p)
    if AllChem.MMFFHasAllMoleculeParams(mol):
        AllChem.MMFFOptimizeMolecule(mol)

    atom = mol.GetAtomWithIdx(centre)
    shape = vsepr(atom) or "not applicable"

    nbrs = [n.GetIdx() for n in atom.GetNeighbors()]
    angle = ""
    if len(nbrs) >= 2:
        deg = rdMolTransforms.GetAngleDeg(mol.GetConformer(), nbrs[0], centre, nbrs[1])
        angle = f"{deg:6.1f} deg"
    print(f"  {name:10s} {shape:20s} {angle}")

print("\n  rdMolTransforms.GetAngleDeg confirmed present and working.")
