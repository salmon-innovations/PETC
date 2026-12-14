from petc.analyzer.base import FuelType
from petc.api.server import _evaluated_pass_fail, _gas_limits


def test_motorcycle_gas_limits_follow_posted_model_year_bands() -> None:
    assert _gas_limits("MOTORCYCLE", 2007) == (4.5, 6000.0)
    assert _gas_limits("MOTORCYCLE", 2008) == (3.5, 4500.0)
    assert _gas_limits("MOTORCYCLE", 2017) == (2.5, 1000.0)


def test_cartesykj_motorcycle_frame_is_not_evaluated_as_four_wheel_gas() -> None:
    readings = {"co_pct": 1.0, "hc_ppm": 737}

    assert _evaluated_pass_fail(FuelType.GAS, readings, None, "MOTORCYCLE", 2008) is True
    assert _evaluated_pass_fail(FuelType.GAS, readings, None, "CAR", 2008) is False
