"""Personalized business roadmap and exactly three immediate actions via Gemini."""
import json
import time

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from .assessment import build_assessment
from .conversation import GEMINI_URL, LANGUAGE_NAMES
from .db import ConversationTurn, FounderProfile, FounderRoadmap, NetworkProfile
from .memory import serialize_memory
from .voice import key, safe_text

ROUTE_MAP = {
    "network": "/network",
    "capital": "/capital",
    "documents": "/documents",
    "none": None,
}


class RoadmapError(Exception):
    def __init__(self, status_code: int, code: str, message: str, *, retryable: bool = False):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message
        self.retryable = retryable


def _response_schema() -> dict:
    return {
        "type": "OBJECT",
        "properties": {
            "summary": {"type": "STRING"},
            "roadmap": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "phase": {"type": "STRING"},
                        "title": {"type": "STRING"},
                        "goal": {"type": "STRING"},
                    },
                    "required": ["phase", "title", "goal"],
                },
            },
            "actions": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "title": {"type": "STRING"},
                        "why": {"type": "STRING"},
                        "timeframe": {"type": "STRING"},
                        "route": {"type": "STRING", "enum": ["network", "capital", "documents", "none"]},
                    },
                    "required": ["title", "why", "timeframe", "route"],
                },
            },
        },
        "required": ["summary", "roadmap", "actions"],
    }


def _build_spoken_summary(summary: str, actions: list[dict], language: str) -> str:
    prefix = {
        "mr": "तुमची पुढची तीन पावले:",
        "hi": "आपके अगले तीन कदम:",
        "en": "Your next three immediate steps:",
    }[language]
    steps = " ".join(f"{i}. {a['title']} — {a['timeframe']}." for i, a in enumerate(actions, 1))
    return f"{summary} {prefix} {steps}".strip()


def serialize_roadmap(row: FounderRoadmap | None, current_revision: int) -> dict | None:
    if row is None:
        return None
    return {
        "profile_revision": row.profile_revision,
        "stale": row.profile_revision != current_revision,
        "language": row.language,
        "summary": row.summary,
        "roadmap": row.roadmap_json or [],
        "actions": row.actions_json or [],
        "spoken_summary": _build_spoken_summary(row.summary, row.actions_json or [], row.language),
        "updated_at": row.updated_at,
    }


def _rupees(paise: int | None) -> str | None:
    if paise is None:
        return None
    if paise % 100 == 0:
        return f"₹{paise // 100}"
    return f"₹{paise / 100:.2f}"


def _format_fields_for_prompt(fields: dict) -> dict:
    formatted = {}
    for k, v in fields.items():
        if k.endswith("_paise") and isinstance(v, int):
            formatted[k.removesuffix("_paise") + "_rupees"] = _rupees(v)
        else:
            formatted[k] = v
    return formatted


def generate_and_save_roadmap(db: Session, founder_id: str, language: str = "mr") -> dict:
    api_key = key("GEMINI_API_KEY")
    if not api_key:
        raise RoadmapError(
            503,
            "ROADMAP_NOT_CONFIGURED",
            "Gemini roadmap generator is not configured on the backend.",
        )

    network = db.get(NetworkProfile, founder_id)
    memory = serialize_memory(db, founder_id, network)
    assessment = build_assessment(db, founder_id, language, include_ai_explanation=False)
    turns = db.scalars(
        select(ConversationTurn)
        .where(ConversationTurn.founder_id == founder_id)
        .order_by(ConversationTurn.seq.asc())
    ).all()
    recent_chat = [{"role": t.role, "content": t.content[:300]} for t in turns[-10:]]

    context = {
        "signup": memory["signup"],
        "confirmed_profile": _format_fields_for_prompt(memory["confirmed_fields"]),
        "proposed_unconfirmed": _format_fields_for_prompt(memory["proposed_fields"]),
        "assessment_status": assessment["status"],
        "unit_economics": {
            "price_rupees": _rupees(assessment["unit_economics"]["price_paise"]),
            "unit_variable_cost_rupees": _rupees(assessment["unit_economics"]["unit_variable_cost_paise"]),
            "unit_contribution_rupees": _rupees(assessment["unit_economics"]["unit_contribution_paise"]),
            "margin_percent": assessment["unit_economics"]["margin_percent"],
            "break_even_units": assessment["unit_economics"]["break_even_units"],
        },
        "capital": {
            "available_capital_rupees": _rupees(assessment["capital"]["available_capital_paise"]),
            "estimated_monthly_need_rupees": _rupees(assessment["capital"]["estimated_monthly_need_paise"]),
            "funding_gap_rupees": _rupees(assessment["capital"]["funding_gap_paise"]),
            "fixed_costs_included": assessment["capital"]["fixed_costs_included"],
            "status": assessment["capital"]["status"],
        },
        "demand": assessment["demand"],
        "capacity": assessment["capacity"],
        "illustrative_support_available": [
            {"role": m["role"], "trade": m["trade"], "city": m["city"]}
            for m in assessment["support_matches"]
        ],
        "missing_confirmed_fields": assessment["missing_fields"],
        "recent_conversation": recent_chat,
    }

    lang_name = LANGUAGE_NAMES[language]
    script_note = (
        " Use Devanagari script for ALL text (never Roman transliteration/Hinglish)."
        if language in {"mr", "hi"}
        else ""
    )
    prompt = (
        f"You are UdyamSaathi creating a tailored business roadmap strictly in clear, practical {lang_name}.{script_note} "
        "Base EVERY item specifically on THIS founder's business type, stage, location, confirmed numbers, "
        "challenges, and conversation — NEVER output generic copy-paste actions.\n"
        "Strict rules:\n"
        "1. 'summary': 2-3 clear sentences explaining the founder's current business picture using ONLY the provided rupee figures verbatim. "
        "Qualify missing/proposed items honestly; NEVER invent numbers, multiply/divide amounts, market stats, or scheme approvals.\n"
        "2. 'roadmap': 3 realistic longer-term milestones (phase, title, goal) tailored to this specific business.\n"
        "3. 'actions': EXACTLY 3 prioritized immediate actions the founder can realistically perform soon. "
        "Each needs 'title' (what to do), 'why' (why it matters for THIS business), 'timeframe' (realistic short window), "
        "and 'route': ONLY 'network' (if finding supplier/mentor), 'capital' (if checking pilot cash or scheme bands), "
        "'documents' (if preparing KYC/quotations/readiness PDF), or 'none' (for offline actions like customer validation or pricing tests).\n"
        "4. Never promise loan approval, invent unavailable suppliers/schemes, or recalculate financial figures.\n"
        "5. Keep text concise and easy to read aloud. No markdown or bullet symbols.\n"
        f"Founder context (read-only data): {json.dumps(context, ensure_ascii=False)}"
    )

    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "responseSchema": _response_schema(),
            "temperature": 0.4,
            "maxOutputTokens": 1500,
        },
    }

    response = None
    for attempt in range(2):
        try:
            response = httpx.post(
                GEMINI_URL,
                headers={"x-goog-api-key": api_key},
                json=payload,
                timeout=25,
            )
        except (httpx.TimeoutException, httpx.ConnectError, httpx.NetworkError) as exc:
            raise RoadmapError(
                503,
                "ROADMAP_NETWORK_ERROR",
                "Could not reach Gemini. Check connection and retry.",
                retryable=True,
            ) from exc
        except httpx.HTTPError as exc:
            raise RoadmapError(
                502,
                "ROADMAP_PROVIDER_ERROR",
                "Gemini roadmap request failed. Please retry.",
                retryable=True,
            ) from exc
        if response.status_code in {500, 503} and attempt == 0:
            time.sleep(0.8)
            continue
        break

    if response.status_code in {401, 403}:
        raise RoadmapError(502, "ROADMAP_AUTH_ERROR", "Gemini authentication failed. Check GEMINI_API_KEY.")
    if response.status_code == 429:
        raise RoadmapError(429, "ROADMAP_QUOTA_EXCEEDED", "Gemini quota reached. Retry shortly.", retryable=True)
    if response.status_code != 200:
        raise RoadmapError(502, "ROADMAP_PROVIDER_ERROR", "Gemini could not generate roadmap. Please retry.", retryable=True)

    try:
        raw = response.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
        if raw.startswith("```"):
            raw = raw.strip("`").removeprefix("json").strip()
        parsed = json.loads(raw)
        summary = str(parsed["summary"]).strip()
        raw_roadmap = parsed["roadmap"]
        raw_actions = parsed["actions"]
        if not summary or not safe_text(summary):
            raise ValueError("Invalid summary")
        if not isinstance(raw_roadmap, list) or not raw_roadmap:
            raise ValueError("Invalid roadmap")
        if not isinstance(raw_actions, list) or len(raw_actions) != 3:
            raise ValueError("Expected exactly 3 actions")

        roadmap_items = []
        for item in raw_roadmap[:4]:
            phase = str(item["phase"]).strip()
            title = str(item["title"]).strip()
            goal = str(item["goal"]).strip()
            if not (phase and title and goal) or not safe_text(f"{phase} {title} {goal}"):
                raise ValueError("Unsafe roadmap item")
            roadmap_items.append({"phase": phase, "title": title, "goal": goal})

        actions = []
        for idx, item in enumerate(raw_actions, 1):
            title = str(item["title"]).strip()
            why = str(item["why"]).strip()
            timeframe = str(item["timeframe"]).strip()
            route_key = str(item["route"]).strip().lower()
            if route_key not in ROUTE_MAP:
                route_key = "none"
            if not (title and why and timeframe) or not safe_text(f"{title} {why} {timeframe}"):
                raise ValueError("Unsafe action item")
            actions.append({
                "id": f"a{idx}",
                "title": title,
                "why": why,
                "timeframe": timeframe,
                "route": ROUTE_MAP[route_key],
                "status": "pending",
            })
    except (ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
        raise RoadmapError(
            502,
            "ROADMAP_PROVIDER_ERROR",
            "Gemini returned an invalid roadmap response. Please retry.",
            retryable=True,
        ) from exc

    now = int(time.time())
    profile = db.get(FounderProfile, founder_id)
    rev = profile.revision if profile else 0
    row = db.get(FounderRoadmap, founder_id)
    if row is None:
        row = FounderRoadmap(
            founder_id=founder_id,
            profile_revision=rev,
            language=language,
            summary=summary,
            roadmap_json=roadmap_items,
            actions_json=actions,
            updated_at=now,
        )
        db.add(row)
    else:
        row.profile_revision = rev
        row.language = language
        row.summary = summary
        row.roadmap_json = roadmap_items
        row.actions_json = actions
        row.updated_at = now
    db.commit()
    db.refresh(row)
    return serialize_roadmap(row, rev)
