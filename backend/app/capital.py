"""Synthetic pilot arithmetic and reviewed amount-band guidance."""
import json
from decimal import Decimal, ROUND_FLOOR
from pathlib import Path

from fastapi import HTTPException

RULES = json.loads((Path(__file__).resolve().parents[1] / 'knowledge' / 'capital_rules.json').read_text())
MAX_SAFE = 9_007_199_254_740_991


def pilot(values):
    quantity = values['qty']
    price = values['price_paise']
    advance_percent = values['advance_percent']
    unit_cost = values['unit_variable_cost_paise']
    upfront = values['upfront_expenses_paise']
    savings = values['allocated_savings_paise']
    if quantity <= 0 or price <= 0 or not 0 <= advance_percent <= 100 or min(unit_cost, upfront, savings) < 0:
        raise HTTPException(422)
    order = quantity * price
    production = quantity * unit_cost + upfront
    if max(order, production) > MAX_SAFE:
        raise HTTPException(422)
    advance = int((Decimal(order) * Decimal(advance_percent) / 100).to_integral_value(rounding=ROUND_FLOOR))
    cash_gap = max(0, production - advance)
    return {'mode': 'live', 'order_value_paise': order, 'advance_paise': advance,
            'production_cash_paise': production, 'variable_cash_gap_paise': cash_gap,
            'allocated_savings_paise': savings, 'remaining_gap_paise': max(0, cash_gap - savings),
            'assumption': 'फक्त मिळालेली आगाऊ रक्कम आणि निश्चित ऑर्डर धरा; वितरण व परताव्याची जबाबदारी राहते.'}


def schemes(amount):
    if amount <= 0 or amount > MAX_SAFE:
        raise HTTPException(422)
    rows = []
    bands = RULES['pmmy']['bands']
    for band in bands:
        match = band['min_exclusive_paise'] < amount <= band['max_inclusive_paise']
        eligibility = 'NEEDS_INFO' if match and band['requires_prior_tarun_repaid'] else ('MATCH' if match else 'NO_MATCH')
        checks = ['lender-specific criteria', 'current availability']
        if band['requires_prior_tarun_repaid'] and match:
            checks.insert(0, 'prior Tarun loan successfully repaid')
        if not match:
            continue
        rows.append({'scheme_id': band['scheme_id'], 'eligibility': eligibility,
                     'availability': 'UNVERIFIED', 'last_verified_at': None,
                     'source_ids': ['G1'], 'reason_codes': [f'AMOUNT_IN_{band["name"]}_BAND'] if match else ['AMOUNT_OUTSIDE_BAND'],
                     'missing_checks': checks, 'rule_version': RULES['pmmy']['version'],
                     'loan_amount_paise': amount, 'retrieval_mode': 'reviewed_card_fallback'})
    rows.append({'scheme_id': 'PMEGP', 'eligibility': 'NEEDS_INFO', 'availability': 'UNVERIFIED',
                 'last_verified_at': None, 'source_ids': ['G2', 'G3'],
                 'reason_codes': ['HISTORICAL_CYCLE'],
                 'missing_checks': ['applicant and project criteria', 'current availability'],
                 'rule_version': 'review-pending', 'loan_amount_paise': amount,
                 'retrieval_mode': 'reviewed_card_fallback'})
    return {'mode': 'live', 'schemes': rows}
