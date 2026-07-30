"""Tests for chemistry operations."""

import pytest
from rdkit.Chem import rdMolTransforms

from moleql_sidecar.ops import op_analyze, op_conformer, op_descriptors, op_ping
from moleql_sidecar.structures import parse_structure


class TestPing:
    """Tests for the ping operation."""

    def test_ping_returns_versions(self) -> None:
        """ping returns RDKit version and protocol version."""
        result = op_ping()
        assert result["ok"] is True
        assert "rdkitVersion" in result
        assert result["protocolVersion"] == 2


class TestAnalyze:
    """Tests for the analyze operation."""

    def test_water_from_explicit_atoms(self) -> None:
        """
        Water assembled from three explicitly placed atoms (O + 2 H in MOL block)
        analyzes as valid with formula H2O.
        """
        molblock = """water
     RDKit          2D

  3  2  0  0  0  0  0  0  0  0999 V2000
    0.0000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
    0.9500    0.0000    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
   -0.4750    0.8228    0.0000 H   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  0
  1  3  1  0
M  END
"""
        result = op_analyze(molblock=molblock, add_hs=False)
        assert result["ok"] is True
        assert result["valid"] is True
        assert result["formula"] == "H2O"
        assert result["reason"] is None

    def test_lone_oxygen_stays_atomic(self) -> None:
        """
        A lone oxygen in a MOL block (not water) analyzes as formula O,
        not H2O, because SetNoImplicit prevents silent hydrogen addition.
        """
        molblock = """oxygen
     RDKit          2D

  1  0  0  0  0  0  0  0  0  0999 V2000
    0.0000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
M  END
"""
        result = op_analyze(molblock=molblock, add_hs=False)
        assert result["ok"] is True
        assert result["valid"] is True
        assert result["formula"] == "O"

    def test_nitrogen_with_five_bonds_reports_a_readable_reason(self) -> None:
        """
        A valence violation is a verdict, not a failure.

        The PRD makes this the teaching moment: the user learns the structure is
        impossible and why, so the op answers `valid: false` with RDKit's own
        message rather than refusing the request.
        """
        result = op_analyze(smiles="N(C)(C)(C)(C)C", add_hs=False)

        assert result["ok"] is True
        assert result["valid"] is False
        assert "valence" in result["reason"].lower()
        assert result["problemType"]
        assert result["canonicalSmiles"] is None

    def test_benzene_from_smiles(self) -> None:
        """Benzene from SMILES analyzes as valid."""
        result = op_analyze(smiles="c1ccccc1", add_hs=True)
        assert result["ok"] is True
        assert result["valid"] is True
        assert "C" in result["formula"]

    def test_no_structure_error(self) -> None:
        """Supplying neither molblock nor smiles returns an error."""
        result = op_analyze()
        assert result["ok"] is False
        assert "No structure supplied" in result["error"]

    def test_both_structures_error(self) -> None:
        """Supplying both molblock and smiles returns an error."""
        result = op_analyze(molblock="dummy", smiles="C")
        assert result["ok"] is False
        assert "Supply only one" in result["error"]


class TestConformer:
    """Tests for the conformer operation."""

    def test_benzene_3d(self) -> None:
        """
        Benzene from SMILES generates a 3D conformer with atoms
        having non-zero z coordinates somewhere.
        """
        result = op_conformer(smiles="c1ccccc1", add_hs=True)
        assert result["ok"] is True
        assert result["molblock"] is not None
        assert result["atoms"] > 0
        assert result["forcefield"] in ("MMFF94", "UFF")
        assert result["fragments"] == 1

        # Parse molblock to check for z coordinates.
        molblock = result["molblock"]
        lines = molblock.split("\n")
        # V2000 atom block starts at line 4.
        assert len(lines) > 4
        has_nonzero_z = False
        for i in range(4, min(len(lines), 20)):
            parts = lines[i].split()
            if len(parts) >= 3:
                try:
                    z = float(parts[2])
                    if z != 0.0:
                        has_nonzero_z = True
                        break
                except (ValueError, IndexError):
                    pass
        assert has_nonzero_z, "No non-zero z coordinates found in 3D conformer"

    def test_caffeine_3d(self) -> None:
        """Caffeine from SMILES generates a valid 3D conformer."""
        caffeine_smiles = "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"
        result = op_conformer(smiles=caffeine_smiles, add_hs=True)
        assert result["ok"] is True
        assert result["molblock"] is not None
        assert result["atoms"] > 20  # Caffeine has > 20 heavy atoms
        assert result["forcefield"] in ("MMFF94", "UFF")

    def test_water_h_o_h_angle(self) -> None:
        """
        Water from SMILES + AddHs has an H-O-H angle roughly 100-112 degrees.
        """
        # Use SMILES "O" with AddHs to get proper water with 3D coords.
        result = op_conformer(smiles="O", add_hs=True)
        assert result["ok"] is True
        molblock_out = result["molblock"]

        # Parse and check angle, preserving hydrogens.
        from rdkit import Chem

        mol = Chem.MolFromMolBlock(molblock_out, removeHs=False)
        conf = mol.GetConformer()
        # Water has O at index 0, H at 1 and 2.
        angle = rdMolTransforms.GetAngleDeg(conf, 1, 0, 2)
        # H-O-H angle should be roughly 104 degrees (water).
        assert 100 <= angle <= 115, f"H-O-H angle {angle} not in expected range"


class TestDescriptors:
    """Tests for the descriptors operation."""

    def test_descriptors_caffeine(self) -> None:
        """
        Caffeine returns all descriptor fields with computed values.
        """
        caffeine_smiles = "CN1C=NC2=C1C(=O)N(C(=O)N2C)C"
        result = op_descriptors(smiles=caffeine_smiles, add_hs=False)
        assert result["ok"] is True

        # Check all required fields exist.
        assert "formula" in result
        assert "molecularWeight" in result
        assert "logp" in result
        assert "tpsa" in result
        assert "hDonors" in result
        assert "hAcceptors" in result
        assert "rotatableBonds" in result
        assert "formalCharge" in result
        assert "aromaticRings" in result
        assert "heavyAtoms" in result

        # Caffeine: C8H10N4O2, MW ~194.2
        assert result["formula"] == "C8H10N4O2"
        assert 190 < result["molecularWeight"] < 200

    def test_descriptors_water(self) -> None:
        """Water has exact descriptor values."""
        result = op_descriptors(smiles="O", add_hs=True)
        assert result["ok"] is True
        assert result["formula"] == "H2O"
        # MW of H2O is ~18.015
        assert 18 < result["molecularWeight"] < 19


class TestStructurePreservation:
    """Tests for atom order preservation and fragment handling."""

    def test_molblock_atom_order_preserved(self) -> None:
        """Atom order is preserved through MOL block -> conformer path."""
        molblock = """test
     RDKit          2D

  3  2  0  0  0  0  0  0  0  0999 V2000
    0.0000    0.0000    0.0000 C   0  0  0  0  0  0  0  0  0  0  0  0
    1.0000    0.0000    0.0000 O   0  0  0  0  0  0  0  0  0  0  0  0
    2.0000    0.0000    0.0000 N   0  0  0  0  0  0  0  0  0  0  0  0
  1  2  1  0
  2  3  1  0
M  END
"""
        from rdkit import Chem

        parsed, error = parse_structure(molblock=molblock, add_hs=False)
        assert error is None
        mol = parsed.mol

        # Verify atom order (C, O, N at indices 0, 1, 2).
        assert mol.GetAtomWithIdx(0).GetSymbol() == "C"
        assert mol.GetAtomWithIdx(1).GetSymbol() == "O"
        assert mol.GetAtomWithIdx(2).GetSymbol() == "N"

    def test_two_fragments_separated(self) -> None:
        """
        Two disconnected fragments are embedded separately and
        translated apart so minimum inter-fragment distance > bond length.
        """
        # Two disconnected molecules: methane and ethane.
        disconnected_smiles = "C.CC"
        result = op_conformer(smiles=disconnected_smiles, add_hs=True)
        assert result["ok"] is True
        assert result["fragments"] == 2

        molblock = result["molblock"]
        from rdkit import Chem

        mol = Chem.MolFromMolBlock(molblock)
        conf = mol.GetConformer()

        # Find minimum distance between any two atoms in different fragments.
        # Fragment 0: atoms 0-5 (CH4 with Hs: C at 0, H at 1-4)
        # Fragment 1: atoms 6-13 (C2H6: C at 5-6, H at 7-13)
        # This is approximate; the point is fragments should be separated.

        min_dist = float("inf")
        for i in range(mol.GetNumAtoms()):
            for j in range(i + 1, mol.GetNumAtoms()):
                pos_i = conf.GetAtomPosition(i)
                pos_j = conf.GetAtomPosition(j)
                dist = (
                    (pos_i.x - pos_j.x) ** 2
                    + (pos_i.y - pos_j.y) ** 2
                    + (pos_i.z - pos_j.z) ** 2
                ) ** 0.5
                min_dist = min(min_dist, dist)

        # Minimum distance should be > bond length (~1.5 Å).
        assert min_dist > 1.5, f"Fragments too close: min_dist={min_dist}"
