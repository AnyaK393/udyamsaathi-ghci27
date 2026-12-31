"""Deterministic financial and contextual business assessment (no Gemini math)."""
import json
import time
from decimal import Decimal

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .business import analyze
from .conversation import GEMINI_URL, LANGUAGE_NAMES
from .db import NetworkProfile
from .memory import serialize_memory
from .network import relevant_match, visible_profile
from .voice import key, safe_text

MISSING_LABELS = {
    "materials_paise": {
        "mr": "प्रति युनिट साहित्य/कच्च्या मालाचा खर्च किती आहे?",
        "hi": "प्रति यूनिट सामग्री/कच्चे माल की लागत कितनी है?",
        "en": "What is your material or input cost per unit?",
    },
    "packaging_paise": {
        "mr": "पॅकिंगचा खर्च प्रति युनिट किती आहे (सेवा असल्यास 0 सांगा)?",
        "hi": "पैकिंग की लागत प्रति यूनिट कितनी है (सेवा हो तो 0 बताएँ)?",
        "en": "What is your packaging cost per unit (say 0 for a service)?",
    },
    "labor_paise": {
        "mr": "मजुरी किंवा कामाचा खर्च प्रति युनिट किती आहे?",
        "hi": "मजदूरी या काम की लागत प्रति यूनिट कितनी है?",
        "en": "What is your labor cost per unit?",
    },
    "other_variable_paise": {
        "mr": "वाहतूक, वीज किंवा इतर बदलता खर्च प्रति युनिट किती आहे?",
        "hi": "परिवहन या अन्य परिवर्तनीय खर्च प्रति यूनिट कितना है?",
        "en": "What are any other variable costs per unit (transport, waste, etc.)?",
    },
    "price_paise": {
        "mr": "तुम्ही एका युनिट किंवा सेवेसाठी किती किंमत ठेवायचा विचार करताय?",
        "hi": "आप एक यूनिट या सेवा के लिए कितनी कीमत सोच रहे हैं?",
        "en": "What selling price per unit or service are you considering?",
    },
    "expected_units": {
        "mr": "दर महिन्याला किती ऑर्डर किंवा युनिट्स होण्याचा अंदाज आहे?",
        "hi": "हर महीने कितने ऑर्डर या यूनिट होने का अनुमान है?",
        "en": "Roughly how many units or service orders do you expect per month?",
    },
    "fixed_cost_paise": {
        "mr": "दर महिन्याला स्थिर खर्च (भाडे, फोन, इंटरनेट इ.) अंदाजे किती आहे?",
        "hi": "हर महीने का स्थिर खर्च (किराया, इंटरनेट आदि) लगभग कितना है?",
        "en": "What are your estimated monthly fixed costs (rent, utilities, internet)?",
    },
}


def _rupees(paise: int | None) -> str:
    if type(paise) is not int:
        return "unknown"
    return f"₹{Decimal(paise) / 100:.2f}"


def _deterministic_summary(status: str, unit_econ: dict, capital: dict, language: str) -> str:
    c = unit_econ.get("unit_contribution_paise")
    be = unit_econ.get("break_even_units")
    gap = capital.get("funding_gap_paise")
    if language == "en":
        if status == "incomplete":
            return "Preliminary check only — confirm your price and unit costs in chat so I can calculate your exact margin and break-even."
        if status == "loss_making":
            return f"At {_rupees(unit_econ['price_paise'])}, your cost ({_rupees(unit_econ['unit_variable_cost_paise'])}) is higher by {_rupees(abs(c))} per unit. Raising price or cutting unit costs is needed before scaling."
        if status == "break_even":
            return f"At {_rupees(unit_econ['price_paise'])}, price equals unit variable cost ({_rupees(unit_econ['unit_variable_cost_paise'])}), leaving ₹0.00 per unit for fixed costs."
        base = f"Each unit contributes {_rupees(c)} ({unit_econ['margin_percent']}% margin)."
        if be is not None:
            base += f" Break-even is {be} units/month."
        if type(gap) is int and gap > 0:
            base += f" Estimated monthly cash gap is {_rupees(gap)}."
        return base + " Treat projections as estimates to validate with real buyers."
    if language == "hi":
        if status == "incomplete":
            return "यह प्रारंभिक जाँच है — सही मार्जिन और ब्रेक-इवन निकालने के लिए चैट में कीमत और लागत की पुष्टि करें।"
        if status == "loss_making":
            return f"{_rupees(unit_econ['price_paise'])} की कीमत पर लागत ({_rupees(unit_econ['unit_variable_cost_paise'])}) प्रति यूनिट {_rupees(abs(c))} अधिक है। आगे बढ़ने से पहले कीमत या लागत सुधारना जरूरी है।"
        if status == "break_even":
            return f"{_rupees(unit_econ['price_paise'])} पर कीमत और लागत बराबर हैं, इसलिए स्थिर खर्च के लिए प्रति यूनिट ₹0.00 बचते हैं।"
        base = f"प्रति यूनिट योगदान {_rupees(c)} ({unit_econ['margin_percent']}% मार्जिन) है।"
        if be is not None:
            base += f" ब्रेक-इवन {be} यूनिट/माह है।"
        if type(gap) is int and gap > 0:
            base += f" अनुमानित मासिक पूँजी अंतर {_rupees(gap)} है।"
        return base + " यह अनुमान है; ग्राहकों से पुष्टि करें।"
    if status == "incomplete":
        return "ही प्राथमिक तपासणी आहे — अचूक नफा-तोटा आणि ब्रेक-इव्हनसाठी चॅटमध्ये किंमत आणि खर्चाची पुष्टी करा."
    if status == "loss_making":
        return f"{_rupees(unit_econ['price_paise'])} किंमतीत खर्च ({_rupees(unit_econ['unit_variable_cost_paise'])}) प्रति युनिट {_rupees(abs(c))} ने जास्त आहे. पुढे जाण्याआधी किंमत किंवा खर्च तपासावा लागेल."
    if status == "break_even":
        return f"{_rupees(unit_econ['price_paise'])} किंमतीत खर्च आणि किंमत समान आहे; स्थिर खर्चासाठी ₹0.00 उरतात."
    base = f"प्रति युनिट योगदान {_rupees(c)} ({unit_econ['margin_percent']}% मार्जिन) आहे."
    if be is not None:
        base += f" ब्रेक-इव्हन {be} युनिट्स/महिना आहे."
    if type(gap) is int and gap > 0:
        base += f" अंदाजित मासिक भांडवल तूट {_rupees(gap)} आहे."
    return base + " हे अंदाज आहेत; प्रत्यक्ष ग्राहकांकडून पडताळणी करा."


def _explain_with_gemini(facts: dict, language: str) -> tuple[str | None, str | None]:
    api_key = key("GEMINI_API_KEY")
    if not api_key:
        return None, None
    lang_name = LANGUAGE_NAMES[language]
    script_note = (
        " Use Devanagari script for ALL text (never Roman transliteration/Hinglish)."
        if language in {"mr", "hi"}
        else ""
    )
    prompt = (
        f"You are UdyamSaathi explaining a business assessment strictly in simple spoken {lang_name}.{script_note} "
        "CRITICAL RULES:\n"
        "1. Do NOT recalculate, modify, or invent ANY financial numbers, market statistics, or supplier prices.\n"
        "2. Use ONLY the provided precomputed rupee figures verbatim; if a value is null/unknown, say it is not confirmed yet.\n"
        "3. Do NOT write a roadmap or 3 action steps yet.\n"
        "4. In 'seasonal_opportunities', share brief qualitative seasonal considerations relevant to this business type "
        "without inventing numbers or guaranteeing demand.\n"
        "5. Clearly qualify projections as illustrative/preliminary where data is missing.\n"
        f"Precomputed facts (read-only data): {json.dumps(facts, ensure_ascii=False)}\n"
        'Return JSON with keys: "explanation" (2-3 plain sentences) and "seasonal_opportunities" (1-2 qualified sentences).'
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": {
                "type": "OBJECT",
                "properties": {
                    "explanation": {"type": "STRING"},
                    "seasonal_opportunities": {"type": "STRING"},
                },
                "required": ["explanation", "seasonal_opportunities"],
            },
            "temperature": 0.3,
            "maxOutputTokens": 700,
        },
    }
    response = None
    for attempt in range(2):
        try:
            response = httpx.post(
                GEMINI_URL,
                headers={"x-goog-api-key": api_key},
                json=payload,
                timeout=18,
            )
        except httpx.HTTPError:
            return None, None
        if response.status_code in {500, 503} and attempt == 0:
            time.sleep(0.8)
            continue
        break
    if response is None or response.status_code != 200:
        return None, None
    try:
        parsed = json.loads(response.json()["candidates"][0]["content"]["parts"][0]["text"].strip())
        explanation = parsed.get("explanation", "").strip()
        seasonal = parsed.get("seasonal_opportunities", "").strip()
        if not explanation or not safe_text(explanation):
            return None, None
        if seasonal and not safe_text(seasonal):
            seasonal = ""
        return explanation, (seasonal or None)
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        return None, None


def working_capital(confirmed, unit_econ):
    # Deterministic capital and working-capital funding gap (no invented defaults).
    available = confirmed.get("available_capital_paise")
    unit_cost = unit_econ["unit_variable_cost_paise"]
    units = confirmed.get("expected_units")
    fixed = confirmed.get("fixed_cost_paise")
    estimated_need = None
    fixed_included = False
    if type(unit_cost) is int and type(units) is int:
        estimated_need = unit_cost * units
        if type(fixed) is int:
            estimated_need += fixed
            fixed_included = True
    funding_gap = (
        max(0, estimated_need - available)
        if type(estimated_need) is int and type(available) is int
        else None
    )
    return {
        "available_capital_paise": available if type(available) is int else None,
        "estimated_monthly_need_paise": estimated_need,
        "funding_gap_paise": funding_gap,
        "fixed_costs_included": fixed_included,
        "status": (
            "unknown"
            if funding_gap is None
            else ("gap" if funding_gap > 0 else "covered")
        ),
    }

def build_assessment(
    db: Session,
    founder_id: str,
    language: str = "mr",
    *,
    include_ai_explanation: bool = True,
) -> dict:
    network = db.get(NetworkProfile, founder_id)
    memory = serialize_memory(db, founder_id, network)
    confirmed = memory["confirmed_fields"]
    proposed = memory["proposed_fields"]
    revision = memory["profile_revision"]

    unit_econ = analyze(confirmed, {}, revision)
    contribution = unit_econ["unit_contribution_paise"]
    if contribution is None:
        status = "incomplete"
    elif contribution < 0:
        status = "loss_making"
    elif contribution == 0:
        status = "break_even"
    else:
        status = "profitable"

    capital = working_capital(confirmed, unit_econ)
    units = confirmed.get("expected_units")

    demand = {
        "existing_customers": confirmed.get("existing_customers") or proposed.get("existing_customers"),
        "target_customers": confirmed.get("target_customers") or proposed.get("target_customers"),
        "sales_channels": confirmed.get("sales_channels") or proposed.get("sales_channels"),
    }
    capacity = {
        "expected_units": units if type(units) is int else None,
        "equipment": confirmed.get("equipment") or proposed.get("equipment"),
        "workspace": confirmed.get("workspace") or proposed.get("workspace"),
        "team_size": confirmed.get("team_size") if type(confirmed.get("team_size")) is int else None,
        "experience": confirmed.get("experience") or proposed.get("experience"),
    }

    # Illustrative synthetic supplier & mentor matches from the existing directory (never fabricated prices).
    idea_hint = " ".join(
        str(x)
        for x in (
            confirmed.get("business_type"),
            confirmed.get("product"),
            confirmed.get("products_services"),
            proposed.get("business_type"),
            proposed.get("product"),
        )
        if x
    )
    support_matches = []
    if network is not None:
        candidates = db.scalars(select(NetworkProfile)).all()
        for row in candidates:
            if relevant_match(network, row, idea_hint):
                card = visible_profile(row)
                card["illustrative"] = True
                support_matches.append(card)
            if len(support_matches) >= 4:
                break

    proposed_financial = {
        k: proposed[k]
        for k in (
            "available_capital_paise",
            "price_paise",
            "materials_paise",
            "packaging_paise",
            "labor_paise",
            "other_variable_paise",
            "expected_units",
            "fixed_cost_paise",
        )
        if k in proposed and confirmed.get(k) is None
    }
    missing_keys = [
        k
        for k in (
            "materials_paise",
            "packaging_paise",
            "labor_paise",
            "other_variable_paise",
            "price_paise",
            "expected_units",
            "fixed_cost_paise",
        )
        if confirmed.get(k) is None and k not in proposed_financial
    ]
    if proposed_financial:
        confirm_prompt = {
            "mr": "वरची प्रलंबित माहिती बरोबर असल्यास चॅटमध्ये 'हो बरोबर आहे' सांगा किंवा कोणतीही चुकीची रक्कम दुरुस्त करा.",
            "hi": "ऊपर की लंबित जानकारी सही हो तो चैट में 'हाँ सही है' कहें या कोई भी गलत राशि सुधारें।",
            "en": "Reply 'yes, confirm these numbers' in chat (or correct any wrong figure) so I can calculate your exact margin.",
        }[language]
        missing_questions = [confirm_prompt]
    else:
        missing_questions = [MISSING_LABELS[k][language] for k in missing_keys[:3]]

    explanation = None
    seasonal = None
    explanation_mode = "deterministic"
    if include_ai_explanation:
        opt_rupees = lambda v: _rupees(v) if type(v) is int else None
        facts_for_ai = {
            "status": status,
            "business_type": confirmed.get("business_type") or proposed.get("business_type"),
            "business_stage": confirmed.get("business_stage") or proposed.get("business_stage"),
            "city": memory["signup"]["city"],
            "unit_economics": {
                "price_rupees": opt_rupees(unit_econ["price_paise"]),
                "unit_variable_cost_rupees": opt_rupees(unit_econ["unit_variable_cost_paise"]),
                "unit_contribution_rupees": opt_rupees(unit_econ["unit_contribution_paise"]),
                "margin_percent": unit_econ["margin_percent"],
                "monthly_contribution_rupees": opt_rupees(unit_econ["monthly_contribution_paise"]),
                "fixed_cost_rupees": opt_rupees(unit_econ["fixed_cost_paise"]),
                "operating_surplus_rupees": opt_rupees(unit_econ["operating_surplus_paise"]),
                "break_even_units": unit_econ["break_even_units"],
            },
            "capital": {
                "available_capital_rupees": opt_rupees(capital["available_capital_paise"]),
                "estimated_monthly_need_rupees": opt_rupees(capital["estimated_monthly_need_paise"]),
                "funding_gap_rupees": opt_rupees(capital["funding_gap_paise"]),
                "fixed_costs_included": capital["fixed_costs_included"],
                "status": capital["status"],
            },
            "demand": demand,
            "capacity": capacity,
            "illustrative_support_roles": [
                {"role": m["role"], "trade": m["trade"], "city": m["city"]} for m in support_matches
            ],
            "missing_confirmed_fields": missing_keys,
        }
        ai_explanation, ai_seasonal = _explain_with_gemini(facts_for_ai, language)
        if ai_explanation:
            explanation = ai_explanation
            seasonal = ai_seasonal
            explanation_mode = "live"

    if not explanation:
        explanation = _deterministic_summary(status, unit_econ, capital, language)

    return {
        "mode": "live",
        "profile_revision": revision,
        "status": status,
        "business_type": confirmed.get("business_type") or proposed.get("business_type"),
        "business_stage": confirmed.get("business_stage") or proposed.get("business_stage"),
        "unit_economics": unit_econ,
        "capital": capital,
        "demand": demand,
        "capacity": capacity,
        "support_matches": support_matches,
        "illustrative_data_notice": (
            "Supplier/mentor matches and projections are illustrative synthetic demo data; "
            "verify actual market demand and prices independently."
        ),
        "missing_fields": missing_keys,
        "pending_confirmation": proposed_financial,
        "missing_questions": missing_questions,
        "explanation": explanation,
        "explanation_mode": explanation_mode,
        "seasonal_opportunities": seasonal,
    }
