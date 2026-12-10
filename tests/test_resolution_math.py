import json
from pathlib import Path

import pytest

from core.resolution_math import nearest_grid, resolve_size

FIXTURE = json.loads((Path(__file__).parent / "fixtures" / "urc_resolution_contract.json").read_text())


@pytest.mark.parametrize("case", FIXTURE["rounding"])
def test_grid(case):
    assert nearest_grid(case["raw"], case["divisor"]) == case["expected"]


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: c["name"])
def test_sizing_contract(case):
    request = {key: value for key, value in case.items() if key not in ("name", "expected")}
    expected = None if case["expected"] is None else tuple(case["expected"])
    assert resolve_size(**request) == expected


def test_reject_malformed_and_conflicting_links():
    base = dict(current=[1024, 768], divisor=8, action={"kind": "pair", "width": 1024, "height": 768})
    for bad in (dict(divisor=0), dict(divisor=float("nan")), dict(current=[True, 768]),
                dict(action={"kind": "width", "value": "1000"}), dict(lock="width", linked={"width": 1000}),
                dict(linked={"height": None})):
        assert resolve_size(**(base | bad)) is None
