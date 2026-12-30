import pytest
from fastapi import HTTPException

from app.capital import pilot, schemes


def test_pilot_cash_gap_and_boundaries():
    case = dict(qty=100, price_paise=6500, advance_percent=50,
                unit_variable_cost_paise=5200, upfront_expenses_paise=0,
                allocated_savings_paise=100000)
    result = pilot(case)
    assert (result['order_value_paise'], result['advance_paise'],
            result['variable_cash_gap_paise'], result['remaining_gap_paise']) == (650000, 325000, 195000, 95000)
    assert pilot({**case, 'advance_percent': 100})['variable_cash_gap_paise'] == 0
    with pytest.raises(HTTPException):
        pilot({**case, 'advance_percent': 101})


@pytest.mark.parametrize(('amount', 'band', 'eligibility'), [
    (5_000_000, 'PMMY_SHISHU', 'MATCH'),
    (5_000_001, 'PMMY_KISHORE', 'MATCH'),
    (50_000_000, 'PMMY_KISHORE', 'MATCH'),
    (50_000_001, 'PMMY_TARUN', 'MATCH'),
    (100_000_000, 'PMMY_TARUN', 'MATCH'),
    (100_000_001, 'PMMY_TARUN_PLUS', 'NEEDS_INFO'),
    (200_000_000, 'PMMY_TARUN_PLUS', 'NEEDS_INFO'),
])
def test_mudra_bands_and_availability(amount, band, eligibility):
    rows = schemes(amount)['schemes']
    assert rows[0]['scheme_id'] == band
    assert rows[0]['eligibility'] == eligibility
    assert all(row['availability'] == 'UNVERIFIED' and row['last_verified_at'] is None for row in rows)
    if band == 'PMMY_TARUN_PLUS':
        assert 'prior Tarun loan successfully repaid' in rows[0]['missing_checks']


def test_outside_mudra_is_not_a_match():
    rows = schemes(200_000_001)['schemes']
    assert all(not row['scheme_id'].startswith('PMMY_') for row in rows)
