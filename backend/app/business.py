"""Deterministic calculations and actions from confirmed founder inputs."""
from decimal import Decimal, ROUND_CEILING
from fastapi import HTTPException

COSTS = ('materials_paise', 'packaging_paise', 'labor_paise', 'other_variable_paise')
NUMERIC = (*COSTS, 'price_paise', 'expected_units', 'fixed_cost_paise')


def inputs(confirmed, scenario):
    if set(scenario) - set(NUMERIC):
        raise HTTPException(422)
    values = {k: confirmed.get(k) for k in NUMERIC}
    values.update(scenario)
    for k, v in values.items():
        if v is not None and (type(v) is not int or v < (1 if k in ('price_paise', 'expected_units') else 0) or v > 10_000_000_000):
            raise HTTPException(422)
    return values


def analyze(confirmed, scenario, revision):
    v = inputs(confirmed, scenario)
    missing = [k for k in (*COSTS, 'price_paise') if v[k] is None]
    if missing:
        return {'mode': 'live', 'profile_revision': revision, 'currency': 'INR',
                'price_paise': v['price_paise'], 'unit_variable_cost_paise': None,
                'unit_contribution_paise': None, 'monthly_contribution_paise': None,
                'fixed_cost_paise': v['fixed_cost_paise'], 'break_even_units': None,
                'margin_percent': None, 'operating_surplus_paise': None,
                'assumption': 'अपुरी पुष्टी केलेली माहिती.', 'warnings': ['MISSING_INPUTS'],
                'next_question': f'{missing[0]} किती आहे?'}
    unit_cost = sum(v[k] for k in COSTS)
    contribution = v['price_paise'] - unit_cost
    units = v['expected_units']
    fixed = v['fixed_cost_paise']
    if units is not None and abs(contribution * units) > 9_007_199_254_740_991:
        raise HTTPException(422)
    margin = (Decimal(contribution) * 100 / Decimal(v['price_paise'])) if contribution > 0 else None
    return {
        'mode': 'live', 'profile_revision': revision, 'currency': 'INR',
        'price_paise': v['price_paise'], 'unit_variable_cost_paise': unit_cost,
        'unit_contribution_paise': contribution,
        'monthly_contribution_paise': contribution * units if units is not None else None,
        'fixed_cost_paise': fixed,
        'break_even_units': int((Decimal(fixed) / Decimal(contribution)).to_integral_value(rounding=ROUND_CEILING)) if fixed is not None and contribution > 0 else None,
        'margin_percent': float(margin.quantize(Decimal('0.01'))) if margin is not None else None,
        'operating_surplus_paise': contribution * units - fixed if units is not None and fixed is not None else None,
        'assumption': 'विक्रीचा अंदाज आहे; मागणीची हमी नाही.',
        'warnings': (['NEGATIVE_UNIT_CONTRIBUTION'] if contribution < 0 else []) + (['MISSING_VOLUME'] if units is None else []) + (['MISSING_FIXED_COST'] if fixed is None else []) + ['PROJECTED_NOT_GUARANTEED'],
        'next_question': 'दर महिन्याला किती पाकिटे विकण्याचा अंदाज आहे?' if units is None else ('मासिक स्थिर खर्च किती आहे?' if fixed is None else None),
    }


def task_list(confirmed, statuses):
    product = confirmed.get('product') or confirmed.get('business_type')
    if not product:
        return []
    if any(confirmed.get(k) is None for k in COSTS):
        return [{'id': 'costs', 'title': 'प्रति पाकीट खर्च नोंदवा', 'why': 'व्यवसायाचा अंदाज तयार करा',
                 'timeframe': 'या आठवड्यात', 'status': statuses.get('costs', 'pending')}]
    lower = product.lower()
    if any(word in lower for word in ('tailor', 'शिवण', 'सिलाई')):
        sample, quotes = 'एक नमुना शिवून वेळ आणि खर्च मोजा', 'कापडाचे दोन छोटे दर मिळवा'
    elif any(word in lower for word in ('repair', 'दुरुस्त', 'मरम्मत')):
        sample, quotes = 'एक नमुना दुरुस्तीचा वेळ आणि खर्च मोजा', 'सुट्या भागांचे दोन दर मिळवा'
    else:
        sample, quotes = f'{product}चा छोटा नमुना बनवून खर्च मोजा', 'लागणाऱ्या साहित्याचे दोन दर मिळवा'
    tasks = (('batch', sample, 'प्रत्यक्ष खर्च तपासा', 'आज'),
             ('quotes', quotes, 'सुरक्षित पर्यायांची तुलना करा', '२ दिवसांत'),
             ('demand', f'{product}साठी पाच ग्राहकांना किंमत विचारा', 'मागणी आणि किंमत तपासा', 'या आठवड्यात'))
    return [{'id': task_id, 'title': title, 'why': why, 'timeframe': timeframe,
             'status': statuses.get(task_id, 'pending')} for task_id, title, why, timeframe in tasks]


def explain(result):
    contribution = result['unit_contribution_paise']
    if contribution is None:
        return result['next_question']
    text = (f"प्रति पाकीट योगदान ₹{Decimal(contribution) / 100:.2f} आहे. "
            "हा अंदाज आहे; प्रत्यक्ष मागणी तपासा आणि पुढील कृती पूर्ण करा.")
    # Only derived numbers reach the model. Its wording never changes the calculation.
    from .voice import key
    import httpx
    api_key = key('GEMINI_API_KEY')
    if not api_key:
        return text
    try:
        response = httpx.post('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
                              headers={'x-goog-api-key': api_key},
                              json={'contents': [{'parts': [{'text': f"Explain in simple Marathi, without adding numbers or claims: unit contribution {contribution} paise, monthly contribution {result['monthly_contribution_paise']} paise, break-even units {result['break_even_units']}. Demand unverified."}]}],
                                    'generationConfig': {'maxOutputTokens': 128}}, timeout=10)
        response.raise_for_status()
        candidate = response.json()['candidates'][0]['content']['parts'][0]['text'].strip()
        return candidate if candidate and len(candidate) <= 500 and not any(ch.isdigit() for ch in candidate) else text
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
        return text
