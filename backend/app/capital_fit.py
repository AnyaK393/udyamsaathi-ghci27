"""Preliminary fit only. No provider calls or persisted assessment cache."""
from datetime import date, datetime
from zoneinfo import ZoneInfo
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from .assessment import working_capital
from .business import analyze
from .capital import MAX_SAFE, RULES
from .scheme_catalog import Scheme

RULE_VERSION = '2027-01-01.2'
Sector = Literal['manufacturing', 'services', 'trade', 'allied', 'other']
Stage = Literal['new', 'existing']
Region = Literal['MH', 'other']


class Plan(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True)
    funding_need_paise: int | None = Field(None, ge=0, le=10_000_000_000)
    own_contribution_paise: int | None = Field(None, ge=0, le=10_000_000_000)
    business_stage: Stage | None = None
    capital_sector: Sector | None = None
    business_state: Region | None = None


class PlanEdit(Plan):
    expected_revision: int = Field(ge=0)


class Check(BaseModel):
    rule: str
    result: Literal['pass', 'fail', 'unknown']
    evidence: str | int | None
    source: str
    verified_on: date


class Fit(BaseModel):
    scheme_id: str
    status: Literal['potential', 'needs_info', 'not_matched']
    checks: list[Check]
    band: str | None = None


class Assessment(BaseModel):
    profile_revision: int
    catalog_version: int
    rule_version: str
    plan: Plan
    estimated_monthly_need_paise: int | None
    fixed_costs_included: bool
    available_capital_paise: int | None
    funding_gap_paise: int | None
    conflicts: list[str]
    matches: list[Fit]


def assess(profile, confirmed, version, catalog: dict[str, Scheme]):
    facts = dict(profile.confirmed_fields or {})
    conflicts = []
    for key, value in confirmed.items():
        if key in facts and facts[key] != value:
            conflicts.append(key)
            facts.pop(key)
        else:
            facts[key] = value

    # Only accept explicit sector labels, never guess from product names.
    if 'capital_sector' not in facts and 'business_type' not in conflicts:
        label = str(facts.get('business_type', '')).strip().casefold()
        sectors = {'manufacturing': 'manufacturing', 'उत्पादन': 'manufacturing', 'निर्माण': 'manufacturing',
                   'services': 'services', 'service': 'services', 'सेवा': 'services', 'सेवाएँ': 'services',
                   'trade': 'trade', 'व्यापार': 'trade', 'allied agriculture': 'allied', 'शेतीपूरक': 'allied'}
        facts['capital_sector'] = sectors.get(label)

    plan = Plan(**{k: facts[k] for k in Plan.model_fields if k in facts})
    capital = working_capital(facts, analyze(facts, {}, profile.revision))
    estimate = capital['estimated_monthly_need_paise']
    if estimate is not None and estimate > MAX_SAFE:
        estimate = None
    available = capital['available_capital_paise']
    need = plan.funding_need_paise if plan.funding_need_paise is not None else estimate
    own = plan.own_contribution_paise if plan.own_contribution_paise is not None else available
    gap = max(0, need - own) if need is not None and own is not None else None

    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    ranked = []
    for scheme in catalog.values():
        checks = []
        band = None
        score = 0

        def check(rule, value, passed):
            result = 'unknown' if value is None else ('pass' if passed else 'fail')
            checks.append(Check(rule=rule, result=result, evidence=value,
                                source=scheme.source, verified_on=scheme.verified_on))

        def requirement(key):
            value = facts.get(key)
            check(key, int(value) if type(value) is bool else None, value is True)

        if not 0 <= (today - scheme.verified_on).days <= 180:
            check('review', None, False)
        sector = plan.capital_sector
        if scheme.state == 'MH':
            check('maharashtra', plan.business_state, plan.business_state == 'MH')
        if scheme.id == 'PMMY':
            check('activity', sector if sector != 'other' else None, True)
            for entry in RULES['pmmy']['bands']:
                if gap and entry['min_exclusive_paise'] < gap <= entry['max_inclusive_paise']:
                    band = entry['name']
                    if entry['requires_prior_tarun_repaid']:
                        requirement('tarun_repaid')
                    break
            check('mudra_limit', gap or None, band is not None)
            score += 3 if band else 0
        elif scheme.id == 'PMEGP_NEW':
            check('new_unit', plan.business_stage, plan.business_stage == 'new')
            limit = {'manufacturing': 500000000, 'services': 200000000}.get(sector)
            cost = plan.funding_need_paise if limit else None
            check('project_cost', cost or None, bool(cost and cost <= limit))
            score += 2 if plan.business_stage == 'new' else 0
        elif scheme.id == 'PM_SVANIDHI':
            requirement('street_vendor')
            proofs = [facts.get(k) for k in ('vending_certificate', 'recommendation_letter')]
            proof = 1 if any(p is True for p in proofs) else 0 if all(p is False for p in proofs) else None
            if proof is None:
                requirement('vendor_proof')
            else:
                check('vendor_proof', proof, proof == 1)
            score += int(sector == 'trade')
        elif scheme.id == 'WEAVER_MUDRA':
            requirement('handloom_weaver')
            score += int(sector == 'manufacturing')
        elif scheme.id == 'PM_VISHWAKARMA':
            for key in ('adult', 'traditional_artisan', 'self_employed', 'no_govt_family', 'family_slot', 'credit_history_ok'):
                requirement(key)
        elif scheme.id == 'MH_LIDCOM':
            requirement('community_confirmed')
        else:
            check('review', None, False)

        results = [c.result for c in checks]
        status = 'not_matched' if 'fail' in results else 'needs_info' if 'unknown' in results else 'potential'
        score += results.count('pass')
        fit = Fit(scheme_id=scheme.id, status=status, checks=checks, band=band)
        ranked.append((['potential', 'needs_info', 'not_matched'].index(status), -score, fit))
    ranked.sort(key=lambda item: item[:2])
    return Assessment(profile_revision=profile.revision, catalog_version=version,
                      rule_version=RULE_VERSION + '/' + RULES['pmmy']['version'], plan=plan,
                      estimated_monthly_need_paise=estimate, available_capital_paise=available,
                      fixed_costs_included=capital['fixed_costs_included'], funding_gap_paise=gap,
                      conflicts=conflicts, matches=[item[2] for item in ranked])
