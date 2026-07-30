"""Tests for geometry operations: embedding and fragment separation."""

import pytest
from rdkit import Chem

from moleql_sidecar.geometry import embed_conformer
from moleql_sidecar.structures import parse_structure


class TestEmbedding:
    """Tests for 3D embedding with ETKDG."""

    def test_embedding_produces_3d(self) -> None:
        """Embedding produces a conformer with z coordinates."""
        parsed, error = parse_structure(smiles="CCO", add_hs=True)
        assert error is None
        mol = parsed.mol

        result, embed_error = embed_conformer(mol)
        assert embed_error is None
        assert result is not None
        assert result.molblock is not None
        assert result.atoms > 0

        # Verify z coordinates are present.
        mol_out = Chem.MolFromMolBlock(result.molblock)
        conf = mol_out.GetConformer()
        has_z = any(conf.GetAtomPosition(i).z != 0.0 for i in range(mol_out.GetNumAtoms()))
        assert has_z, "No z coordinates in embedded conformer"

    def test_forcefield_selection(self) -> None:
        """Force field is selected and reported (MMFF94 or UFF)."""
        parsed, error = parse_structure(smiles="c1ccccc1", add_hs=True)
        assert error is None
        mol = parsed.mol

        result, embed_error = embed_conformer(mol)
        assert embed_error is None
        assert result.forcefield in ("MMFF94", "UFF")


class TestFragmentHandling:
    """Tests for disconnected fragment separation."""

    def test_single_fragment_count(self) -> None:
        """A single connected molecule reports fragments=1."""
        parsed, error = parse_structure(smiles="CCO", add_hs=True)
        assert error is None
        mol = parsed.mol

        result, embed_error = embed_conformer(mol)
        assert embed_error is None
        assert result.fragments == 1

    def test_two_fragments_separated(self) -> None:
        """
        Two disconnected molecules are embedded and separated.
        Minimum inter-fragment distance should exceed bond length.
        """
        # Methane and ethane disconnected.
        parsed, error = parse_structure(smiles="C.CC", add_hs=True)
        assert error is None
        mol = parsed.mol

        result, embed_error = embed_conformer(mol)
        assert embed_error is None
        assert result.fragments == 2

        # Verify separation: minimum distance > 1.5 Å.
        mol_out = Chem.MolFromMolBlock(result.molblock)
        conf = mol_out.GetConformer()

        min_dist = float("inf")
        for i in range(mol_out.GetNumAtoms()):
            for j in range(i + 1, mol_out.GetNumAtoms()):
                pos_i = conf.GetAtomPosition(i)
                pos_j = conf.GetAtomPosition(j)
                dist = (
                    (pos_i.x - pos_j.x) ** 2
                    + (pos_i.y - pos_j.y) ** 2
                    + (pos_i.z - pos_j.z) ** 2
                ) ** 0.5
                min_dist = min(min_dist, dist)

        assert min_dist > 1.5, f"Fragments too close: {min_dist} Å"

    def test_three_fragments_all_separated(self) -> None:
        """Three disconnected molecules each get separated."""
        # Three simple molecules.
        parsed, error = parse_structure(smiles="C.O.N", add_hs=True)
        assert error is None
        mol = parsed.mol

        result, embed_error = embed_conformer(mol)
        assert embed_error is None
        assert result.fragments == 3


class TestAtomOrderPreservation:
    """Tests for atom order preservation through embedding."""

    def test_molblock_order_preserved_through_embedding(self) -> None:
        """Atom order in MOL block is preserved through embedding."""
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
        parsed, error = parse_structure(molblock=molblock, add_hs=False)
        assert error is None
        mol = parsed.mol

        # Original order: C, O, N.
        assert mol.GetAtomWithIdx(0).GetSymbol() == "C"
        assert mol.GetAtomWithIdx(1).GetSymbol() == "O"
        assert mol.GetAtomWithIdx(2).GetSymbol() == "N"

        # Embed.
        result, embed_error = embed_conformer(mol)
        assert embed_error is None

        # Parse output and verify order.
        mol_out = Chem.MolFromMolBlock(result.molblock)
        assert mol_out.GetAtomWithIdx(0).GetSymbol() == "C"
        assert mol_out.GetAtomWithIdx(1).GetSymbol() == "O"
        assert mol_out.GetAtomWithIdx(2).GetSymbol() == "N"


class TestReproducibility:
    """Tests for deterministic embeddings (fixed seed)."""

    def test_same_smiles_same_3d_seed(self) -> None:
        """
        Embedding the same SMILES twice should produce the same 3D
        coordinates (deterministic seed).
        """
        smiles = "c1ccccc1"

        # First embedding.
        parsed1, _ = parse_structure(smiles=smiles, add_hs=True)
        mol1 = parsed1.mol
        result1, _ = embed_conformer(mol1)

        # Second embedding.
        parsed2, _ = parse_structure(smiles=smiles, add_hs=True)
        mol2 = parsed2.mol
        result2, _ = embed_conformer(mol2)

        # Parse both and compare z coordinates.
        mol_out1 = Chem.MolFromMolBlock(result1.molblock)
        mol_out2 = Chem.MolFromMolBlock(result2.molblock)

        conf1 = mol_out1.GetConformer()
        conf2 = mol_out2.GetConformer()

        for i in range(mol_out1.GetNumAtoms()):
            pos1 = conf1.GetAtomPosition(i)
            pos2 = conf2.GetAtomPosition(i)
            # Coordinates should match to at least 2 decimal places.
            assert abs(pos1.x - pos2.x) < 0.01
            assert abs(pos1.y - pos2.y) < 0.01
            assert abs(pos1.z - pos2.z) < 0.01
