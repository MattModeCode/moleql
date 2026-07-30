"""Tests for Joback group contribution melting point prediction."""

import pytest

from moleql_sidecar.ops import op_predict


class TestJoback:
    """Tests for Joback melting point prediction."""

    def test_benzene_joback_prediction(self) -> None:
        """
        Benzene melting point prediction should be applicable and produce a range.
        """
        result = op_predict(smiles="c1ccccc1", add_hs=False)
        assert result["ok"] is True

        mp = result["meltingPointC"]
        assert mp["applicable"] is True
        assert mp["low"] is not None
        assert mp["high"] is not None
        assert mp["uncertainty"] == 40.0
        assert mp["model"] == "Joback group contribution"
        assert mp["reason"] is None

        # Check that low and high are always both present or both null.
        assert (mp["low"] is not None and mp["high"] is not None) or (
            mp["low"] is None and mp["high"] is None
        )
        # Check that low < high.
        assert mp["low"] < mp["high"]

    def test_ethanol_joback_prediction(self) -> None:
        """
        Ethanol melting point prediction should be applicable and produce a range.
        """
        result = op_predict(smiles="CCO", add_hs=False)
        assert result["ok"] is True

        mp = result["meltingPointC"]
        assert mp["applicable"] is True
        assert mp["low"] is not None
        assert mp["high"] is not None
        assert mp["low"] < mp["high"]

    def test_acetic_acid_joback_prediction(self) -> None:
        """
        Acetic acid melting point prediction should be applicable and produce a range.
        """
        result = op_predict(smiles="CC(=O)O", add_hs=False)
        assert result["ok"] is True

        mp = result["meltingPointC"]
        assert mp["applicable"] is True
        assert mp["low"] is not None
        assert mp["high"] is not None
        assert mp["low"] < mp["high"]

    def test_uncertainty_band_width(self) -> None:
        """
        The band width (high - low) should equal 2 * uncertainty.
        """
        result = op_predict(smiles="c1ccccc1", add_hs=False)
        assert result["ok"] is True

        mp = result["meltingPointC"]
        if mp["applicable"]:
            band_width = mp["high"] - mp["low"]
            expected_width = 2 * mp["uncertainty"]
            assert abs(band_width - expected_width) < 0.1

    def test_metal_complex_refusal(self) -> None:
        """Metal complexes should be refused."""
        # Iron ion
        result = op_predict(smiles="[Fe+2]", add_hs=False)
        assert result["ok"] is True

        mp = result["meltingPointC"]
        assert mp["applicable"] is False
        assert mp["low"] is None
        assert mp["high"] is None
        assert "metal" in mp["reason"].lower()

    def test_ion_refusal(self) -> None:
        """Ions (charged molecules) should be refused."""
        # Acetate anion
        result = op_predict(smiles="CC(=O)[O-]", add_hs=False)
        assert result["ok"] is True

        mp = result["meltingPointC"]
        assert mp["applicable"] is False
        assert mp["low"] is None
        assert mp["high"] is None
        assert "charged" in mp["reason"].lower() or "ion" in mp["reason"].lower()

    def test_exotic_unmatched_group_refusal(self) -> None:
        """Molecules with unmatched Joback groups should be refused."""
        # A molecule with exotic functionality that won't match standard Joback groups.
        # Silicon is a semi-metal and will be rejected.
        result = op_predict(smiles="[Si](C)(C)(C)C", add_hs=False)
        assert result["ok"] is True

        mp = result["meltingPointC"]
        # This should refuse because Si is a metal.
        assert mp["applicable"] is False
        assert "metal" in mp["reason"].lower() or "covered" in mp["reason"].lower()

    def test_always_range_not_point_value(self) -> None:
        """
        The response should never contain a bare point value.
        Both low and high must be present or both must be null.
        """
        test_smiles = ["c1ccccc1", "CCO", "CC(=O)O"]

        for smiles in test_smiles:
            result = op_predict(smiles=smiles, add_hs=False)
            assert result["ok"] is True

            mp = result["meltingPointC"]
            # Enforce: low and high are always both present or both null.
            has_low = mp["low"] is not None
            has_high = mp["high"] is not None
            assert has_low == has_high, f"Range not symmetric for {smiles}"

    def test_model_name_constant(self) -> None:
        """Model name should always be 'Joback group contribution'."""
        result = op_predict(smiles="c1ccccc1", add_hs=False)
        assert result["ok"] is True
        assert result["meltingPointC"]["model"] == "Joback group contribution"

    def test_reason_only_on_inapplicable(self) -> None:
        """Reason should only be set when applicable is False."""
        result = op_predict(smiles="c1ccccc1", add_hs=False)
        assert result["ok"] is True

        mp = result["meltingPointC"]
        if mp["applicable"]:
            assert mp["reason"] is None
        else:
            assert mp["reason"] is not None

    def test_declines_molecules_without_carbon(self) -> None:
        """
        Joback is fitted to organic compounds, so anything without carbon is out
        of its domain.

        This is not a theoretical concern. Water matches no Joback group at all,
        so before this guard it fell through to the bare 122.5 K intercept and
        was reported as melting near -130 C, against a true 0 C. A confident
        answer that wrong is worse than no answer, which is the whole reason the
        estimated tier is allowed to refuse.
        """
        for smiles in ("O", "N"):
            result = op_predict(smiles=smiles, add_hs=True)
            assert result["ok"] is True

            mp = result["meltingPointC"]
            assert mp["applicable"] is False, f"{smiles} should be out of domain"
            assert mp["low"] is None
            assert mp["high"] is None
            assert "carbon" in (mp["reason"] or "").lower()

    def test_carbon_containing_molecules_still_predict(self) -> None:
        """The carbon guard must not suppress the organics Joback is built for."""
        result = op_predict(smiles="CCO", add_hs=False)
        assert result["ok"] is True
        assert result["meltingPointC"]["applicable"] is True
