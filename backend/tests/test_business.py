import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from app.business import analyze, task_list
from app.schemas import BusinessScenario


def test_demo_math_and_missing_values():
    fields = dict(materials_paise=2500, packaging_paise=800, labor_paise=1000,
                  other_variable_paise=900, price_paise=5000,
                  expected_units=300, fixed_cost_paise=150000)
    loss = analyze(fields, {}, 1)
    assert (loss['unit_variable_cost_paise'], loss['unit_contribution_paise'],
            loss['monthly_contribution_paise'], loss['break_even_units']) == (5200, -200, -60000, None)
    revised = analyze(fields, {'price_paise': 6500}, 1)
    assert (revised['margin_percent'], revised['monthly_contribution_paise'],
            revised['operating_surplus_paise'], revised['break_even_units']) == (20, 390000, 240000, 116)
    partial = analyze({'price_paise': 5000}, {}, 0)
    assert partial['unit_contribution_paise'] is None and partial['next_question']
    assert task_list({'product': 'पापड'}, {})[0]['id'] == 'costs'
    assert len(task_list({'product': 'पापड', **fields}, {'batch': 'completed'})) == 3


def test_scenario_rejects_coerced_and_unsafe_money():
    with pytest.raises(ValidationError):
        BusinessScenario(profile_revision=0, scenario={'price_paise': True})
    with pytest.raises(ValidationError):
        BusinessScenario(profile_revision=0, scenario={'price_paise': '5000'})
    fields = dict(materials_paise=2500, packaging_paise=800, labor_paise=1000,
                  other_variable_paise=900, price_paise=10_000_000_000,
                  expected_units=10_000_000_000, fixed_cost_paise=0)
    with pytest.raises(HTTPException) as exc:
        analyze(fields, {}, 0)
    assert exc.value.status_code == 422
