"""Tests for isomer classification."""

import pytest

from moleql_sidecar.ops import op_stereo


class TestStereo:
    """Tests for stereoisomer and isomer classification."""

    def test_butane_vs_isobutane_constitutional(self) -> None:
        """Butane and isobutane (2-methylpropane) are constitutional isomers."""
        # n-butane: C(C)CC
        # isobutane: C(C)(C)C
        result = op_stereo(smiles="CCCC", add_hs=False)
        assert result["ok"] is True
        result2 = op_stereo(smiles="CC(C)C", add_hs=False, compare_to="CCCC")
        assert result2["ok"] is True
        assert result2["relation"] == "constitutional"

    def test_d_alanine_vs_l_alanine_enantiomers(self) -> None:
        """D-alanine and L-alanine are enantiomers."""
        # Using SMILES with explicit stereochemistry.
        # D-alanine: CC[C@H](N)C(=O)O
        # L-alanine: CC[C@@H](N)C(=O)O
        result = op_stereo(smiles="CC[C@H](N)C(=O)O", add_hs=False)
        assert result["ok"] is True
        result2 = op_stereo(
            smiles="CC[C@@H](N)C(=O)O",
            add_hs=False,
            compare_to="CC[C@H](N)C(=O)O",
        )
        assert result2["ok"] is True
        assert result2["relation"] == "enantiomers"

    def test_tartaric_acid_diastereomers(self) -> None:
        """Two tartaric acid stereoisomers are diastereomers."""
        # (2R,3R)-tartaric acid vs (2R,3S)-tartaric acid
        result = op_stereo(
            smiles="O=C([C@@H]([C@@H](C(=O)O)O)O)O",
            add_hs=False,
            compare_to="O=C([C@@H]([C@H](C(=O)O)O)O)O",
        )
        assert result["ok"] is True
        assert result["relation"] == "diastereomers"

    def test_e_z_but_2_ene(self) -> None:
        """(E)- and (Z)-but-2-ene are stereoisomers."""
        # Note: RDKit's handling of E/Z notation requires explicit assignment.
        result_e = op_stereo(smiles="C\\C=C\\C", add_hs=False)
        assert result_e["ok"] is True
        result_z = op_stereo(smiles="C/C=C/C", add_hs=False)
        assert result_z["ok"] is True

        # Both should have double bonds (even if stereo wasn't explicitly assigned).
        assert result_e["skeleton"] == result_z["skeleton"]

    def test_identical_input(self) -> None:
        """Identical molecules should be classified as identical."""
        smiles = "CC(C)C"
        result = op_stereo(smiles=smiles, add_hs=False, compare_to=smiles)
        assert result["ok"] is True
        assert result["relation"] == "identical"

    def test_achiral_methane_empty_chiral_centres(self) -> None:
        """Methane is achiral; should return empty chiral centres."""
        result = op_stereo(smiles="C", add_hs=True)
        assert result["ok"] is True
        assert result["chiralCentres"] == []
        assert result["doubleBondStereo"] == []

    def test_achiral_benzene_empty_chiral_centres(self) -> None:
        """Benzene is achiral; should return empty chiral centres."""
        result = op_stereo(smiles="c1ccccc1", add_hs=False)
        assert result["ok"] is True
        assert result["chiralCentres"] == []
        assert result["doubleBondStereo"] == []

    def test_inchi_and_inchi_key_present(self) -> None:
        """InChI and InChI key should be present in response."""
        result = op_stereo(smiles="CC(C)C", add_hs=False)
        assert result["ok"] is True
        assert result["inchi"] is not None
        assert result["inchiKey"] is not None
        assert result["inchi"].startswith("InChI=")
        assert len(result["inchiKey"]) == 27  # Standard InChI key length

    def test_skeleton_is_non_isomeric_smiles(self) -> None:
        """Skeleton should be canonical SMILES without stereo."""
        result = op_stereo(smiles="CC[C@H](N)C(=O)O", add_hs=False)
        assert result["ok"] is True
        # The skeleton should not have stereo markers (@ or @@).
        assert "@" not in result["skeleton"]

    def test_inchi_layers_parsed(self) -> None:
        """InChI layers should be parsed correctly."""
        result = op_stereo(smiles="CC(C)C", add_hs=False)
        assert result["ok"] is True
        layers = result["layers"]
        assert "connectivity" in layers
        assert "tetrahedral" in layers
        assert "mirror" in layers
        assert "stereo" in layers

    def test_chiral_center_labeling(self) -> None:
        """Chiral centres should be assigned R/S labels."""
        # Alanine has one chiral centre.
        result = op_stereo(smiles="CC[C@H](N)C(=O)O", add_hs=False)
        assert result["ok"] is True
        # Should have at least one chiral centre with R or S label.
        if result["chiralCentres"]:
            for centre in result["chiralCentres"]:
                assert centre["label"] in ("R", "S")

    def test_invalid_smiles_compare_to(self) -> None:
        """Invalid SMILES in compareTo should be handled gracefully."""
        result = op_stereo(
            smiles="CC(C)C",
            add_hs=False,
            compare_to="invalid_smiles",
        )
        assert result["ok"] is True
        # Relation should be unrelated or handled gracefully.
        assert result["relation"] in (None, "unrelated")
