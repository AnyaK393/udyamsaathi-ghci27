"""Grounded, deterministic business project report builder and A4 PDF renderer.

Reuses serialize_memory, build_assessment, capital_fit.assess, and FounderRoadmap.
Never includes identity numbers or sends identity data to Gemini.
Never invents revenue, expenses, customers, or financial projections.
"""
import hashlib
import json
import re
import time
from datetime import datetime, timezone
from decimal import Decimal
from html import escape
from pathlib import Path
from string import Template

import httpx
from sqlalchemy.orm import Session
from weasyprint import HTML

from . import capital_guide
from .assessment import build_assessment
from .capital_fit import assess as assess_capital
from .conversation import GEMINI_URL
from .db import BusinessReport, FounderProfile, FounderRoadmap, NetworkProfile
from .memory import serialize_memory
from .roadmap import serialize_roadmap
from .voice import key, safe_text

FIELD_LABELS = {
    "business_type": "Business type",
    "product": "Primary product / service",
    "products_services": "Products / services offered",
    "business_stage": "Business stage",
    "capital_sector": "Capital sector",
    "business_state": "Business state",
    "experience": "Founder experience",
    "workspace": "Workspace",
    "equipment": "Equipment",
    "team_size": "Team size",
    "existing_customers": "Existing customers",
    "target_customers": "Target customers",
    "sales_channels": "Sales channels",
    "business_goals": "Business goals",
    "challenges": "Key challenges",
    "price_paise": "Selling price per unit",
    "materials_paise": "Materials cost per unit",
    "packaging_paise": "Packaging cost per unit",
    "labor_paise": "Labor cost per unit",
    "other_variable_paise": "Other variable cost per unit",
    "expected_units": "Expected monthly volume (units)",
    "fixed_cost_paise": "Monthly fixed costs",
    "available_capital_paise": "Available own capital",
    "funding_need_paise": "Project cost / funding need (Capital plan)",
    "own_contribution_paise": "Own contribution (Capital plan)",
}

STATUS_LABELS = {
    "potential": "Potential fit",
    "needs_info": "Needs info",
    "not_matched": "Not matched",
}

SENSITIVE_DIGIT_RE = re.compile(r"(?<!\d)(?:\d[ -]?){10,}(?!\d)|\b[A-Z]{5}\d{4}[A-Z]\b|\b[X*]{5}\d{4}[X*]\b", re.I)


def _rupees(paise: int | None) -> str:
    if type(paise) is not int:
        return "Not provided"
    amount = Decimal(paise) / 100
    return f"₹{amount:,.2f}"


def _clean_text(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    # Defense-in-depth: scrub any accidental long numbers / PAN patterns from report prose.
    text = SENSITIVE_DIGIT_RE.sub("[redacted]", text)
    return text


def _field_state(memory: dict, field: str) -> tuple[str | int | None, str]:
    entry = memory["fields"].get(field, {})
    status = entry.get("status", "unknown")
    val = entry.get("value")
    if status == "confirmed" and val is not None:
        return val, "confirmed"
    if status == "proposed" and val is not None:
        return val, "draft"
    return None, "missing"


def _fmt_value(field: str, value: object) -> str:
    if value is None:
        return "Not provided yet"
    if field.endswith("_paise") and type(value) is int:
        return _rupees(value)
    if field == "business_stage":
        return {"new": "New enterprise", "existing": "Existing enterprise"}.get(str(value), str(value))
    if field == "business_state":
        return {"MH": "Maharashtra", "other": "Outside Maharashtra"}.get(str(value), str(value))
    return _clean_text(value) or "Not provided yet"


def _badge_html(status: str) -> str:
    label, cls = {
        "confirmed": ("Confirmed", "b-confirmed"),
        "draft": ("Draft / Unconfirmed", "b-draft"),
        "missing": ("Missing", "b-missing"),
        "calculated": ("Calculated", "b-calc"),
    }[status]
    return f'<span class="badge {cls}">{label}</span>'


def gather_report_context(db: Session, founder_id: str, catalog_version: int, catalog: dict) -> dict:
    """Gather all non-sensitive, founder-scoped facts and deterministic calculations."""
    profile = db.get(FounderProfile, founder_id)
    network = db.get(NetworkProfile, founder_id)
    memory = serialize_memory(db, founder_id, network)
    assessment = build_assessment(db, founder_id, "en", include_ai_explanation=False)

    cap_answers = capital_guide.answers(db, founder_id)
    cap_confirmed = dict(memory["confirmed_fields"])
    cap_confirmed.update(cap_answers)
    cap = assess_capital(profile, cap_confirmed, catalog_version, catalog)

    roadmap_row = db.get(FounderRoadmap, founder_id)
    roadmap = serialize_roadmap(roadmap_row, profile.revision) if roadmap_row else None

    confirmed = memory["confirmed_fields"]
    proposed = memory["proposed_fields"]

    # Choose funding need and own contribution deterministically (explicit Capital plan vs working-capital estimate).
    plan_need = cap.plan.funding_need_paise
    working_need = cap.estimated_monthly_need_paise
    effective_need = plan_need if plan_need is not None else working_need
    need_basis = (
        "confirmed" if plan_need is not None
        else ("calculated" if working_need is not None else "missing")
    )

    plan_own = cap.plan.own_contribution_paise
    available_own = cap.available_capital_paise
    effective_own = plan_own if plan_own is not None else available_own
    own_basis = (
        "confirmed" if plan_own is not None
        else ("confirmed" if available_own is not None else "missing")
    )

    gap_paise = cap.funding_gap_paise

    scheme_entries = []
    for fit in cap.matches:
        scheme = catalog.get(fit.scheme_id)
        if not scheme:
            continue
        scheme_entries.append({
            "id": scheme.id,
            "name": scheme.name.en,
            "benefit": scheme.benefit,
            "state": scheme.state,
            "status": fit.status,
            "status_label": STATUS_LABELS.get(fit.status, fit.status),
            "band": fit.band,
            "limit": scheme.limit.en,
            "verified_on": str(scheme.verified_on),
            "source": scheme.source,
        })

    # Collect missing & draft fields honestly (never invent defaults).
    key_fields = (
        "business_type", "product", "business_stage", "existing_customers",
        "target_customers", "sales_channels", "price_paise", "materials_paise",
        "packaging_paise", "labor_paise", "other_variable_paise",
        "expected_units", "fixed_cost_paise", "available_capital_paise",
    )
    missing_list = []
    draft_list = []
    for field in key_fields:
        val, state = _field_state(memory, field)
        if state == "missing":
            missing_list.append(FIELD_LABELS[field])
        elif state == "draft":
            draft_list.append(f"{FIELD_LABELS[field]}: {_fmt_value(field, val)} (pending confirmation)")
    if plan_need is None and working_need is None:
        missing_list.append("Project cost / funding need")
    if gap_paise is None:
        missing_list.append("Calculable funding gap (requires need and own contribution)")

    # Include any extra confirmed Capital plan fields in profile context.
    profile_confirmed = dict(profile.confirmed_fields or {})

    # Deterministic signature so any profile, memory, capital, or roadmap edit marks the report stale.
    sig_payload = {
        "revision": profile.revision,
        "confirmed": confirmed,
        "proposed": proposed,
        "profile_confirmed": profile_confirmed,
        "capital_answers": cap_answers,
        "roadmap_updated_at": roadmap["updated_at"] if roadmap else None,
        "roadmap_rev": roadmap["profile_revision"] if roadmap else None,
        "catalog_version": catalog_version,
        "city": memory["signup"]["city"],
        "display_name": memory["signup"]["display_name"],
    }
    data_sig = hashlib.sha256(json.dumps(sig_payload, sort_keys=True, default=str).encode()).hexdigest()

    return {
        "founder_name": _clean_text(memory["signup"]["display_name"]) or "Founder",
        "city": _clean_text(memory["signup"]["city"]) or "Not provided",
        "profile_revision": profile.revision,
        "data_signature": data_sig,
        "memory": memory,
        "profile_confirmed": profile_confirmed,
        "assessment": assessment,
        "capital": {
            "plan_need_paise": plan_need,
            "working_need_paise": working_need,
            "effective_need_paise": effective_need,
            "need_basis": need_basis,
            "plan_own_paise": plan_own,
            "available_own_paise": available_own,
            "effective_own_paise": effective_own,
            "own_basis": own_basis,
            "funding_gap_paise": gap_paise,
            "fixed_costs_included": cap.fixed_costs_included,
            "conflicts": list(cap.conflicts),
            "business_state": cap.plan.business_state,
            "capital_sector": cap.plan.capital_sector,
        },
        "schemes": scheme_entries,
        "roadmap": roadmap,
        "missing_list": missing_list,
        "draft_list": draft_list,
    }


def _deterministic_narrative(ctx: dict) -> dict:
    name = ctx["founder_name"]
    city = ctx["city"]
    confirmed = ctx["memory"]["confirmed_fields"]
    proposed = ctx["memory"]["proposed_fields"]
    biz = _clean_text(confirmed.get("business_type") or confirmed.get("product") or proposed.get("business_type") or proposed.get("product"))
    stage = confirmed.get("business_stage") or proposed.get("business_stage")
    stage_text = {"new": "new", "existing": "existing"}.get(str(stage), "unspecified-stage")
    ue = ctx["assessment"]["unit_economics"]
    cap = ctx["capital"]

    if biz:
        overview = (
            f"This project report summarizes {name}'s {stage_text} {biz} enterprise in {city}. "
            "Only founder-provided facts and deterministic calculations are included; unconfirmed items remain marked as drafts or missing."
        )
    else:
        overview = (
            f"This project report summarizes the current profile for {name} in {city}. "
            "Business type and financial inputs are still incomplete; add them in Co-Founder and Capital before sharing with a lender."
        )

    channels = _clean_text(confirmed.get("sales_channels") or proposed.get("sales_channels"))
    price = ue["price_paise"]
    if channels and type(price) is int:
        model = (
            f"Sales are planned or conducted through {channels} at a stated unit price of {_rupees(price)}. "
            "Verify repeat buyer demand and net collection timing before expanding production."
        )
    elif channels:
        model = f"Stated sales channels: {channels}. Unit selling price and full cost structure should be confirmed before estimating revenue."
    elif type(price) is int:
        model = f"Stated selling price is {_rupees(price)} per unit. Sales channels and customer acquisition strategy are not yet documented."
    else:
        model = "Sales channels, pricing strategy, and delivery model have not been documented yet. Complete these in Co-Founder to strengthen lender readiness."

    if ctx["roadmap"] and ctx["roadmap"].get("actions"):
        growth = (
            "A personalized implementation roadmap from Co-Founder is attached below. "
            "Complete the three immediate actions first and regenerate this report after updating confirmed facts."
        )
    elif ctx["missing_list"]:
        growth = (
            f"There are currently {len(ctx['missing_list'])} missing information items. "
            "Prioritize confirming unit costs, expected monthly volume, fixed costs, and funding need in Co-Founder and Capital, then regenerate this report."
        )
    else:
        growth = "Validate unit economics with a small real customer batch, collect written supplier quotes, and verify scheme rules on official portals before applying."

    return {
        "executive_overview": overview,
        "business_model_summary": model,
        "growth_notes": growth,
    }


def _extract_numeric_tokens(text: str) -> set[str]:
    return set(re.findall(r"\d[\d,]*(?:\.\d+)?", text))


def _gemini_narrative(ctx: dict) -> tuple[dict | None, str]:
    api_key = key("GEMINI_API_KEY")
    if not api_key:
        return None, "deterministic"

    ue = ctx["assessment"]["unit_economics"]
    cap = ctx["capital"]
    confirmed = ctx["memory"]["confirmed_fields"]
    facts = {
        "founder_name": ctx["founder_name"],
        "city": ctx["city"],
        "business_type": _clean_text(confirmed.get("business_type")),
        "product": _clean_text(confirmed.get("product")),
        "business_stage": confirmed.get("business_stage"),
        "existing_customers": _clean_text(confirmed.get("existing_customers")),
        "target_customers": _clean_text(confirmed.get("target_customers")),
        "sales_channels": _clean_text(confirmed.get("sales_channels")),
        "price": _rupees(ue["price_paise"]) if type(ue["price_paise"]) is int else None,
        "unit_contribution_partial": _rupees(ue["unit_contribution_paise"]) if type(ue["unit_contribution_paise"]) is int else None,
        "funding_need": _rupees(cap["effective_need_paise"]) if type(cap["effective_need_paise"]) is int else None,
        "own_contribution": _rupees(cap["effective_own_paise"]) if type(cap["effective_own_paise"]) is int else None,
        "funding_gap": _rupees(cap["funding_gap_paise"]) if type(cap["funding_gap_paise"]) is int else None,
        "missing_count": len(ctx["missing_list"]),
        "missing_fields": ctx["missing_list"][:8],
    }
    allowed_tokens = _extract_numeric_tokens(json.dumps(facts, ensure_ascii=False)) | {"0", "1", "2", "3"}

    prompt = (
        "You are UdyamSaathi writing three short plain-English paragraphs for a founder's Business Project Report.\n"
        "STRICT RULES:\n"
        "1. Use ONLY the provided facts. NEVER invent revenue, profit, expenses, customers, percentages, market size, or projections.\n"
        "2. Do NOT add any number not already present verbatim in the facts JSON.\n"
        "3. State honestly where data is missing or unconfirmed. Never promise loan approval.\n"
        "4. Unit contribution is partial contribution, NOT net profit.\n"
        "5. No markdown, no bullet points, max 3 sentences per field.\n"
        f"Facts (read-only): {json.dumps(facts, ensure_ascii=False)}\n"
        'Return JSON with keys: "executive_overview", "business_model_summary", "growth_notes".'
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": {
                "type": "OBJECT",
                "properties": {
                    "executive_overview": {"type": "STRING"},
                    "business_model_summary": {"type": "STRING"},
                    "growth_notes": {"type": "STRING"},
                },
                "required": ["executive_overview", "business_model_summary", "growth_notes"],
            },
            "temperature": 0.2,
            "maxOutputTokens": 600,
        },
    }
    response = None
    for attempt in range(2):
        try:
            response = httpx.post(
                GEMINI_URL,
                headers={"x-goog-api-key": api_key},
                json=payload,
                timeout=15,
            )
        except httpx.HTTPError:
            return None, "deterministic"
        if response.status_code in {500, 503} and attempt == 0:
            time.sleep(0.6)
            continue
        break
    if response is None or response.status_code != 200:
        return None, "deterministic"
    try:
        parsed = json.loads(response.json()["candidates"][0]["content"]["parts"][0]["text"].strip())
        result = {}
        for field in ("executive_overview", "business_model_summary", "growth_notes"):
            val = str(parsed[field]).strip()
            if not val or len(val) > 650 or not safe_text(val) or SENSITIVE_DIGIT_RE.search(val):
                return None, "deterministic"
            # Reject any fabricated numbers not present in the facts.
            if not _extract_numeric_tokens(val) <= allowed_tokens:
                return None, "deterministic"
            result[field] = val
        return result, "live"
    except (ValueError, KeyError, IndexError, TypeError, AttributeError):
        return None, "deterministic"


def build_explanations(ctx: dict) -> dict[str, str]:
    """Deterministic short explanations in English, Hindi, and Marathi matching the PDF figures."""
    ue = ctx["assessment"]["unit_economics"]
    cap = ctx["capital"]
    missing = len(ctx["missing_list"])
    contrib = ue["unit_contribution_paise"]
    gap = cap["funding_gap_paise"]
    potential_count = sum(1 for s in ctx["schemes"] if s["status"] == "potential")

    parts_en = ["Your English Business Project Report draft is ready for review."]
    parts_hi = ["आपकी अंग्रेज़ी बिज़नेस प्रोजेक्ट रिपोर्ट समीक्षा के लिए तैयार है।"]
    parts_mr = ["तुमचा इंग्रजी बिझनेस प्रोजेक्ट रिपोर्ट मसुदा तपासणीसाठी तयार आहे."]

    if type(contrib) is int:
        c = _rupees(contrib)
        parts_en.append(f"Partial unit contribution is {c} (not net profit).")
        parts_hi.append(f"प्रति यूनिट आंशिक योगदान {c} है (यह शुद्ध लाभ नहीं है)।")
        parts_mr.append(f"प्रति युनिट आंशिक योगदान {c} आहे (हा निव्वळ नफा नाही).")
    else:
        parts_en.append("Unit contribution is incomplete — confirm price and unit costs.")
        parts_hi.append("यूनिट योगदान अधूरा है — कीमत और लागत की पुष्टि करें।")
        parts_mr.append("युनिट योगदान अपूर्ण आहे — किंमत व खर्च पुष्टी करा.")

    if type(gap) is int:
        g = _rupees(gap)
        parts_en.append(f"Calculated funding gap is {g}.")
        parts_hi.append(f"गणना किया गया पूँजी अंतर {g} है।")
        parts_mr.append(f"मोजलेली निधी तूट {g} आहे.")
    else:
        parts_en.append("Funding gap is not calculable yet.")
        parts_hi.append("पूँजी अंतर अभी निकाला नहीं जा सकता।")
        parts_mr.append("निधी तूट अजून मोजता आलेली नाही.")

    if potential_count:
        parts_en.append(f"{potential_count} preliminary scheme match(es) included.")
        parts_hi.append(f"{potential_count} प्रारंभिक योजना मिलान शामिल हैं।")
        parts_mr.append(f"{potential_count} प्राथमिक योजना जुळण्या जोडल्या आहेत.")

    if missing:
        parts_en.append(f"{missing} item(s) are marked missing — update your profile and regenerate.")
        parts_hi.append(f"{missing} जानकारी अभी अधूरी है — प्रोफ़ाइल अपडेट करके दोबारा बनाएँ।")
        parts_mr.append(f"{missing} माहिती अजून बाकी आहे — प्रोफाईल अद्ययावत करून पुन्हा तयार करा.")

    return {
        "en": " ".join(parts_en),
        "hi": " ".join(parts_hi),
        "mr": " ".join(parts_mr),
    }


def _row_html(label: str, value: str, status: str) -> str:
    return f"<tr><th>{escape(label)}</th><td>{escape(value)}</td><td>{_badge_html(status)}</td></tr>"


def _num_row_html(label: str, value: str, status: str) -> str:
    return f'<tr><th>{escape(label)}</th><td class="num">{escape(value)}</td><td>{_badge_html(status)}</td></tr>'


def render_business_report_pdf(ctx: dict, narrative: dict, explanation_mode: str, created_at: int) -> bytes:
    """Render the professional A4 English business project report PDF entirely in memory."""
    memory = ctx["memory"]
    ue = ctx["assessment"]["unit_economics"]
    cap = ctx["capital"]
    profile_confirmed = ctx["profile_confirmed"]

    def mem_row(field: str) -> str:
        val, state = _field_state(memory, field)
        return _row_html(FIELD_LABELS[field], _fmt_value(field, val), state)

    def fin_row(label: str, paise_val: int | None, field: str | None = None, *, is_calc: bool = False) -> str:
        if field:
            _, state = _field_state(memory, field)
        else:
            state = "calculated" if type(paise_val) is int else "missing"
        if is_calc and type(paise_val) is int:
            state = "calculated"
        return _num_row_html(label, _rupees(paise_val) if type(paise_val) is int else "Not available", state)

    overview_rows = "".join([
        _row_html("Founder name", ctx["founder_name"], "confirmed" if ctx["founder_name"] != "Founder" else "missing"),
        _row_html("City", ctx["city"], "confirmed" if ctx["city"] != "Not provided" else "missing"),
        mem_row("business_type"),
        mem_row("experience"),
        mem_row("workspace"),
        mem_row("team_size"),
        mem_row("equipment"),
    ])

    sector_val = cap["capital_sector"]
    state_val = cap["business_state"]
    products_rows = "".join([
        mem_row("product"),
        mem_row("products_services"),
        mem_row("business_stage"),
        _row_html("Capital sector", str(sector_val).title() if sector_val else "Not provided yet", "confirmed" if sector_val else "missing"),
        _row_html("Business state", _fmt_value("business_state", state_val), "confirmed" if state_val else "missing"),
        mem_row("business_goals"),
        mem_row("challenges"),
    ])

    market_rows = "".join([
        mem_row("existing_customers"),
        mem_row("target_customers"),
    ])

    sales_rows = "".join([
        mem_row("sales_channels"),
        fin_row("Selling price per unit", ue["price_paise"], "price_paise"),
        _num_row_html(
            "Expected monthly volume",
            f"{memory['confirmed_fields']['expected_units']} units"
            if type(memory["confirmed_fields"].get("expected_units")) is int
            else (_fmt_value("expected_units", memory["proposed_fields"].get("expected_units")) if "expected_units" in memory["proposed_fields"] else "Not provided yet"),
            _field_state(memory, "expected_units")[1],
        ),
    ])

    finance_rows = "".join([
        fin_row("Selling price per unit", ue["price_paise"], "price_paise"),
        fin_row("Materials cost per unit", profile_confirmed.get("materials_paise") if type(profile_confirmed.get("materials_paise")) is int else memory["confirmed_fields"].get("materials_paise"), "materials_paise"),
        fin_row("Packaging cost per unit", profile_confirmed.get("packaging_paise") if type(profile_confirmed.get("packaging_paise")) is int else memory["confirmed_fields"].get("packaging_paise"), "packaging_paise"),
        fin_row("Labor cost per unit", profile_confirmed.get("labor_paise") if type(profile_confirmed.get("labor_paise")) is int else memory["confirmed_fields"].get("labor_paise"), "labor_paise"),
        fin_row("Other variable cost per unit", profile_confirmed.get("other_variable_paise") if type(profile_confirmed.get("other_variable_paise")) is int else memory["confirmed_fields"].get("other_variable_paise"), "other_variable_paise"),
        fin_row("Total unit variable cost", ue["unit_variable_cost_paise"], is_calc=True),
        fin_row("Unit contribution (partial — not net profit)", ue["unit_contribution_paise"], is_calc=True),
        _num_row_html(
            "Contribution margin (%)",
            f"{ue['margin_percent']}%" if ue["margin_percent"] is not None else "Not available",
            "calculated" if ue["margin_percent"] is not None else "missing",
        ),
        fin_row("Monthly contribution (partial)", ue["monthly_contribution_paise"], is_calc=True),
        fin_row("Monthly fixed costs", ue["fixed_cost_paise"], "fixed_cost_paise"),
        fin_row("Operating surplus (if all costs confirmed)", ue["operating_surplus_paise"], is_calc=True),
        _num_row_html(
            "Break-even volume (units/month)",
            str(ue["break_even_units"]) if ue["break_even_units"] is not None else "Not available",
            "calculated" if ue["break_even_units"] is not None else "missing",
        ),
    ])

    capital_rows = "".join([
        _num_row_html(
            "Project cost / funding need (Capital plan)",
            _rupees(cap["plan_need_paise"]) if type(cap["plan_need_paise"]) is int else "Not specified",
            "confirmed" if type(cap["plan_need_paise"]) is int else "missing",
        ),
        _num_row_html(
            "Estimated monthly working-capital need",
            _rupees(cap["working_need_paise"]) if type(cap["working_need_paise"]) is int else "Not calculable",
            "calculated" if type(cap["working_need_paise"]) is int else "missing",
        ),
        _num_row_html(
            "Effective funding need used for gap",
            _rupees(cap["effective_need_paise"]) if type(cap["effective_need_paise"]) is int else "Not calculable",
            cap["need_basis"],
        ),
        _num_row_html(
            "Own contribution / available capital",
            _rupees(cap["effective_own_paise"]) if type(cap["effective_own_paise"]) is int else "Not provided",
            cap["own_basis"],
        ),
        _num_row_html(
            "Funding gap (max(0, need − own))",
            _rupees(cap["funding_gap_paise"]) if type(cap["funding_gap_paise"]) is int else "Not calculable",
            "calculated" if type(cap["funding_gap_paise"]) is int else "missing",
        ),
    ])

    capital_note_parts = []
    if cap["working_need_paise"] is not None:
        capital_note_parts.append(
            "Monthly working-capital estimate includes fixed costs."
            if cap["fixed_costs_included"]
            else "Monthly working-capital estimate excludes fixed costs because fixed costs are not confirmed."
        )
    if cap["conflicts"]:
        capital_note_parts.append(
            "Note: conflicting values exist between profile and Capital answers for: "
            + ", ".join(escape(c) for c in cap["conflicts"])
            + ". Confirm in Capital before applying."
        )
    if not capital_note_parts:
        capital_note_parts.append("Enter project cost/funding need and own contribution in Capital (or confirm unit costs and volume in Co-Founder) to calculate the funding gap.")

    scheme_rows = "".join(
        f"<tr>"
        f"<td><strong>{escape(s['name'])}</strong><br><span class=\"small\">{escape(s['benefit'].title())} · {escape(s['state'])}</span></td>"
        f"<td>{escape(s['status_label'])}" + (f"<br><span class=\"small\">Band: {escape(s['band'])}</span>" if s.get("band") else "") + "</td>"
        f"<td>{escape(s['limit'])}</td>"
        f"<td><span class=\"small\">{escape(s['source'])}<br>Checked: {escape(s['verified_on'])}</span></td>"
        f"</tr>"
        for s in ctx["schemes"]
    ) or '<tr><td colspan="4">No catalog schemes available.</td></tr>'

    roadmap = ctx["roadmap"]
    if roadmap and (roadmap.get("roadmap") or roadmap.get("actions")):
        stale_note = (
            '<p class="note">This roadmap was generated on an earlier profile revision. Regenerate it in Co-Founder to align with your latest facts.</p>'
            if roadmap.get("stale") else ""
        )
        m_rows = "".join(
            f"<tr><th>{escape(str(m['phase']))}</th><td><strong>{escape(str(m['title']))}</strong><br>{escape(str(m['goal']))}</td></tr>"
            for m in roadmap.get("roadmap", [])
        )
        a_rows = "".join(
            f"<tr><th>{escape(str(a['timeframe']))}</th><td><strong>{escape(str(a['title']))}</strong> — {escape(str(a['why']))}</td><td>{escape(str(a['status']).title())}</td></tr>"
            for a in roadmap.get("actions", [])
        )
        roadmap_block = (
            stale_note
            + (f"<table><thead><tr><th style=\"width:24%\">Phase</th><th style=\"width:76%\">Milestone</th></tr></thead><tbody>{m_rows}</tbody></table>" if m_rows else "")
            + (f"<table><thead><tr><th style=\"width:22%\">Window</th><th style=\"width:62%\">Immediate Action</th><th style=\"width:16%\">Status</th></tr></thead><tbody>{a_rows}</tbody></table>" if a_rows else "")
        )
    else:
        roadmap_block = (
            "<ol>"
            "<li>Confirm missing business, cost, and customer facts in Co-Founder.</li>"
            "<li>Confirm funding need and own contribution in Capital to review preliminary scheme bands.</li>"
            "<li>Generate a tailored roadmap in Co-Founder, then regenerate this Business Project Report.</li>"
            "</ol>"
        )

    missing_items = "".join(f"<li>{escape(item)}</li>" for item in ctx["missing_list"]) or "<li>No core profile or financial fields are missing.</li>"
    draft_items = "".join(f"<li>{escape(item)}</li>" for item in ctx["draft_list"]) or "<li>No unconfirmed draft fields pending.</li>"

    biz_label = _clean_text(memory["confirmed_fields"].get("business_type") or memory["confirmed_fields"].get("product"))
    title = f"Business Project Report — {biz_label}" if biz_label else "Business Project Report"
    generated_date = datetime.fromtimestamp(created_at, timezone.utc).strftime("%Y-%m-%d %H:%M")

    template_path = Path(__file__).resolve().parents[1] / "templates" / "business_report.html"
    html = Template(template_path.read_text(encoding="utf-8")).substitute(
        report_title=escape(title),
        founder_name=escape(ctx["founder_name"]),
        city=escape(ctx["city"]),
        generated_date=escape(generated_date),
        profile_revision=str(ctx["profile_revision"]),
        narrative_mode="AI-structured (grounded)" if explanation_mode == "live" else "Deterministic summary",
        kpi_contribution=escape(_rupees(ue["unit_contribution_paise"]) if type(ue["unit_contribution_paise"]) is int else "Missing"),
        kpi_gap=escape(_rupees(cap["funding_gap_paise"]) if type(cap["funding_gap_paise"]) is int else "Missing"),
        kpi_missing=str(len(ctx["missing_list"])),
        executive_overview=escape(narrative["executive_overview"]),
        overview_rows=overview_rows,
        products_rows=products_rows,
        market_rows=market_rows,
        business_model_summary=escape(narrative["business_model_summary"]),
        sales_rows=sales_rows,
        finance_rows=finance_rows,
        capital_rows=capital_rows,
        capital_note=" ".join(capital_note_parts),
        scheme_rows=scheme_rows,
        growth_notes=escape(narrative["growth_notes"]),
        roadmap_block=roadmap_block,
        missing_items=missing_items,
        draft_items=draft_items,
    )

    def blocked_fetch(_url):
        raise ValueError("External fetch disabled")

    return HTML(string=html, url_fetcher=blocked_fetch).write_pdf()


def build_preview_summary(ctx: dict, narrative: dict) -> dict:
    """Compact JSON preview shown in-app before opening/downloading the PDF."""
    ue = ctx["assessment"]["unit_economics"]
    cap = ctx["capital"]
    confirmed = ctx["memory"]["confirmed_fields"]
    return {
        "founder_name": ctx["founder_name"],
        "city": ctx["city"],
        "business_type": _clean_text(confirmed.get("business_type") or confirmed.get("product")),
        "business_stage": confirmed.get("business_stage"),
        "executive_overview": narrative["executive_overview"],
        "unit_contribution_paise": ue["unit_contribution_paise"],
        "margin_percent": ue["margin_percent"],
        "break_even_units": ue["break_even_units"],
        "funding_need_paise": cap["effective_need_paise"],
        "own_contribution_paise": cap["effective_own_paise"],
        "funding_gap_paise": cap["funding_gap_paise"],
        "fixed_costs_included": cap["fixed_costs_included"],
        "potential_schemes": [s["name"] for s in ctx["schemes"] if s["status"] == "potential"],
        "missing_count": len(ctx["missing_list"]),
        "missing_items": ctx["missing_list"][:8],
    }


def serialize_report(row: BusinessReport | None, current_ctx: dict) -> dict | None:
    if row is None:
        return None
    stale = row.profile_revision != current_ctx["profile_revision"] or row.data_signature != current_ctx["data_signature"]
    meta = row.metadata_json or {}
    return {
        "report_id": row.id,
        "profile_revision": row.profile_revision,
        "current_revision": current_ctx["profile_revision"],
        "stale": stale,
        "created_at": row.created_at,
        "explanation_mode": row.explanation_mode,
        "explanations": meta.get("explanations") or build_explanations(current_ctx),
        "preview": meta.get("preview") or {},
        "download_path": f"/api/v1/documents/report/{row.id}/download",
    }


def generate_report(db: Session, founder_id: str, catalog_version: int, catalog: dict, *, use_ai: bool = True) -> dict:
    ctx = gather_report_context(db, founder_id, catalog_version, catalog)
    ai_narrative, mode = _gemini_narrative(ctx) if use_ai else (None, "deterministic")
    narrative = ai_narrative or _deterministic_narrative(ctx)
    explanations = build_explanations(ctx)
    preview = build_preview_summary(ctx, narrative)
    now = int(time.time())

    # Persist metadata only — PDF bytes are generated on demand in memory.
    existing = db.get(BusinessReport, founder_id)
    if existing is None:
        from uuid import uuid4
        row = BusinessReport(
            founder_id=founder_id,
            id=str(uuid4()),
            profile_revision=ctx["profile_revision"],
            data_signature=ctx["data_signature"],
            created_at=now,
            explanation_mode=mode,
            metadata_json={"narrative": narrative, "explanations": explanations, "preview": preview},
        )
        db.add(row)
    else:
        from uuid import uuid4
        existing.id = str(uuid4())
        existing.profile_revision = ctx["profile_revision"]
        existing.data_signature = ctx["data_signature"]
        existing.created_at = now
        existing.explanation_mode = mode
        existing.metadata_json = {"narrative": narrative, "explanations": explanations, "preview": preview}
        row = existing
    db.commit()
    db.refresh(row)
    return serialize_report(row, ctx)
