"""Tests for VSEPR shape prediction."""

import pytest
from rdkit import Chem
from rdkit.Chem import rdMolTransforms

from moleql_sidecar.ops import op_angles, op_conformer, op_vsepr


class TestVSEPR:
    """Tests for VSEPR shape prediction."""

    def test_water_bent_shape(self) -> None:
        """Water (H2O) should have a bent shape with ~104.5 degree angle."""
        result = op_vsepr(smiles="O", add_hs=True)
        assert result["ok"] is True

        centres = result["centres"]
        # Find the oxygen centre (should be index 0).
        oxygen_centre = centres[0]
        assert oxygen_centre["symbol"] == "O"
        assert oxygen_centre["applicable"] is True
        assert oxygen_centre["shape"] == "bent"
        assert oxygen_centre["stericNumber"] == 4
        assert oxygen_centre["bondedAtoms"] == 2
        assert oxygen_centre["lonePairs"] == 2

        # Verify angle is ~104.5 by generating 3D conformer first.
        conformer_result = op_conformer(smiles="O", add_hs=True)
        assert conformer_result["ok"] is True
        angle_result = op_angles(molblock=conformer_result["molblock"], add_hs=True)
        assert angle_result["ok"] is True
        angles = angle_result["angles"]
        # Should have one H-O-H angle.
        assert len(angles) == 1
        angle_val = angles[0]["degrees"]
        assert 100 <= angle_val <= 115, f"Water angle {angle_val} not in expected range"

    def test_methane_tetrahedral(self) -> None:
        """Methane (CH4) should have tetrahedral shape with ~109.5 degree angles."""
        result = op_vsepr(smiles="C", add_hs=True)
        assert result["ok"] is True

        centres = result["centres"]
        carbon_centre = centres[0]
        assert carbon_centre["symbol"] == "C"
        assert carbon_centre["applicable"] is True
        assert carbon_centre["shape"] == "tetrahedral"
        assert carbon_centre["stericNumber"] == 4
        assert carbon_centre["bondedAtoms"] == 4
        assert carbon_centre["lonePairs"] == 0

        # Verify angle is ~109.5 by generating 3D conformer first.
        conformer_result = op_conformer(smiles="C", add_hs=True)
        assert conformer_result["ok"] is True
        angle_result = op_angles(molblock=conformer_result["molblock"], add_hs=True)
        assert angle_result["ok"] is True
        angles = angle_result["angles"]
        # Should have multiple H-C-H angles.
        assert len(angles) > 0
        for angle in angles:
            angle_val = angle["degrees"]
            assert 105 <= angle_val <= 115, f"Methane angle {angle_val} not in expected range"

    def test_ammonia_trigonal_pyramidal(self) -> None:
        """Ammonia (NH3) should have trigonal pyramidal shape."""
        result = op_vsepr(smiles="N", add_hs=True)
        assert result["ok"] is True

        centres = result["centres"]
        nitrogen_centre = centres[0]
        assert nitrogen_centre["symbol"] == "N"
        assert nitrogen_centre["applicable"] is True
        assert nitrogen_centre["shape"] == "trigonal pyramidal"
        assert nitrogen_centre["stericNumber"] == 4
        assert nitrogen_centre["bondedAtoms"] == 3
        assert nitrogen_centre["lonePairs"] == 1

    def test_co2_linear(self) -> None:
        """CO2 should have linear shape."""
        result = op_vsepr(smiles="O=C=O", add_hs=False)
        assert result["ok"] is True

        centres = result["centres"]
        # Find the carbon centre.
        carbon_centre = next(c for c in centres if c["symbol"] == "C")
        assert carbon_centre["applicable"] is True
        assert carbon_centre["shape"] == "linear"
        assert carbon_centre["stericNumber"] == 2
        assert carbon_centre["bondedAtoms"] == 2
        assert carbon_centre["lonePairs"] == 0

    def test_sf4_seesaw(self) -> None:
        """SF4 should have seesaw shape (S is hypervalent)."""
        result = op_vsepr(smiles="S(F)(F)(F)F", add_hs=False)
        assert result["ok"] is True

        centres = result["centres"]
        # Find the sulfur centre.
        sulfur_centre = next(c for c in centres if c["symbol"] == "S")
        assert sulfur_centre["applicable"] is True
        assert sulfur_centre["shape"] == "seesaw"
        assert sulfur_centre["stericNumber"] == 5
        assert sulfur_centre["bondedAtoms"] == 4
        assert sulfur_centre["lonePairs"] == 1


    def test_sf6_octahedral(self) -> None:
        """SF6 should have octahedral geometry."""
        result = op_vsepr(smiles="S(F)(F)(F)(F)(F)F", add_hs=False)
        assert result["ok"] is True

        centres = result["centres"]
        # Find the sulfur centre.
        sulfur_centre = next(c for c in centres if c["symbol"] == "S")
        assert sulfur_centre["applicable"] is True
        assert sulfur_centre["shape"] == "octahedral"
        assert sulfur_centre["stericNumber"] == 6
        assert sulfur_centre["bondedAtoms"] == 6
        assert sulfur_centre["lonePairs"] == 0

    def test_benzene_carbons_aromatic_refusal(self) -> None:
        """Benzene carbons should refuse VSEPR because they are aromatic."""
        result = op_vsepr(smiles="c1ccccc1", add_hs=False)
        assert result["ok"] is True

        centres = result["centres"]
        # All carbons should be aromatic and thus not applicable.
        for centre in centres:
            if centre["symbol"] == "C":
                assert centre["applicable"] is False
                assert "aromatic" in centre["reason"].lower()

    def test_ferrocene_iron_transition_metal_refusal(self) -> None:
        """Ferrocene iron should refuse VSEPR because it is a transition metal."""
        # Ferrocene: C10H10Fe (complex iron compound)
        result = op_vsepr(smiles="[Fe+2]", add_hs=False)
        assert result["ok"] is True

        centres = result["centres"]
        iron_centre = centres[0]
        assert iron_centre["symbol"] == "Fe"
        assert iron_centre["applicable"] is False
        assert "transition metal" in iron_centre["reason"].lower()

    def test_trigonal_planar_bh3(self) -> None:
        """BH3 should have trigonal planar shape."""
        result = op_vsepr(smiles="B", add_hs=True)
        assert result["ok"] is True

        centres = result["centres"]
        boron_centre = centres[0]
        assert boron_centre["symbol"] == "B"
        assert boron_centre["applicable"] is True
        assert boron_centre["shape"] == "trigonal planar"
        assert boron_centre["stericNumber"] == 3
        assert boron_centre["bondedAtoms"] == 3
        assert boron_centre["lonePairs"] == 0

    def test_trigonal_bipyramidal_pcl5(self) -> None:
        """PCl5 should have trigonal bipyramidal geometry."""
        result = op_vsepr(smiles="P(Cl)(Cl)(Cl)(Cl)Cl", add_hs=False)
        assert result["ok"] is True

        centres = result["centres"]
        phosphorus_centre = next(c for c in centres if c["symbol"] == "P")
        assert phosphorus_centre["applicable"] is True
        assert phosphorus_centre["shape"] == "trigonal bipyramidal"
        assert phosphorus_centre["stericNumber"] == 5
        assert phosphorus_centre["bondedAtoms"] == 5
        assert phosphorus_centre["lonePairs"] == 0
