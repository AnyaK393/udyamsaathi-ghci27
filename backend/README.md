# Anushka’s demo backend

Current recovery check: 85 backend tests passed on 2026-12-31 outside the restricted sandbox. See `../docs/v2-known-limitations.md` for native/provider checks still open. Historical phase notes below are retained for context.

Run these commands from the repository root on a laptop with Python 3.11. The dependency lock was tested with CPython 3.11.18 on Linux.

```bash
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.lock
python -m app.seed
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Sunita (`sunita`), the demo mentor (`mentor_demo`) and the packaging supplier (`supplier`) use `demo123`. Other directory accounts receive random passwords printed on first seed. Run `python -m app.seed` again to add or update demo accounts without clearing founder data. For a deliberate reset, stop the server and run `python -m app.seed --reset`. This clears sessions, founder state, documents and introductions. To rehearse on a separate database, export `DEMO_DB_NAME=rehearsal.sqlite3` before running both seed and server. Settings in `.env.example` document process environment variables. Defaults work without an env file.

## Ananya’s first integration check

1. From the laptop visit `http://127.0.0.1:8000/docs`. Public `GET /health` returns 200 when seeded. An uninitialized database returns 503.
2. On the phone configure the app with the team’s access-restricted HTTPS endpoint to this backend. Authenticate over HTTPS. Localhost on Android refers to the phone.
3. Send `POST /api/v1/auth/login` with `sunita` and `demo123`. Save the bearer token in device secure storage. Pass it as `Authorization: Bearer <token>` on `GET /api/v1/founder`. Expect revision zero and empty confirmed fields. A supplier session gets 403. Tokens expire after one hour. `DELETE /api/v1/auth/session` logs out.
4. Review the static OpenAPI export and example JSON together. The foundation group is implemented. The later-phase examples are proposed shapes for mobile mocks. A working backend operation returns `mode=live` even on synthetic data. A replay uses `mode=fixture`. Login tokens in examples are placeholders. The public health path is unversioned.

Keep an HTTPS tunnel private to the two testers, with access and rate limits on the tunnel or proxy. Stop it after the check. No provider keys belong on either phone.

## Verification

From the activated backend environment run `python -m pytest -q`. Tests use temporary databases and cover seed/reset, health, credentials, logout/expiry, role isolation, sanitized validation errors, config guards and OpenAPI drift.

Regenerate the API export after an agreed contract change:

```bash
python -c 'import json; from app.main import app; from pathlib import Path; Path("../contracts/openapi.json").write_text(json.dumps(app.openapi(), indent=2)+"\n")'
```

## Laptop capability check

| Capability | Phase 0 evidence |
| --- | --- |
| Tesseract | 5.5.6 with eng, mar and hin installed. A rasterized synthetic page yielded both “पापड ₹६५” and “DEMO PACK 65”. Four document layouts and masking are Phase 4. |
| WeasyPrint | 70.0 generated a real PDF. Poppler extracted both sample lines and reported embedded Noto Sans Devanagari. Android opening is pending. |
| Speech output | eSpeak NG produced a Marathi mono 22,050 Hz WAV on the laptop. Android voice availability and intelligibility require a listening check. |
| Groq / Gemini | Neither provider key was present in the session. No calls or charges. Test each with approved synthetic inputs once free account access and terms are verified. |
| E5 weights | Downloaded 470,641,600 bytes for intfloat/multilingual-e5-small at revision `614241f622f53c4eeff9890bdc4f31cfecc418b3`. Model metadata lists MIT. Local SHA-256 matched the publisher digest `1a55775f53449dac10a2bcbc312469fac40b96d53198c407081a831f81c98477`. The weights are in the ignored local models directory. Tokenizer loading, embedding and retrieval are Phase 3. |
| Android integration | Requires Ananya’s mobile client, the physical phone and an agreed HTTPS endpoint. The shared Phase 0 tag follows the integrated test. |

## Phase 1 backend (Anushka)

`backend/.env` supplies `GROQ_API_KEY` and `GEMINI_API_KEY` to the backend only. The server reads these keys at request time; restart is not required after changing them. Recording uploads are limited to 5 MB, require the demo acknowledgement, and are not stored. Missing or unavailable transcription returns an empty, labeled result so the founder can type their words. Gemini receives explicitly acknowledged synthetic text; otherwise extraction uses a labeled local template. Confirmed fields are saved with a revision check. Existing demo SQLite databases gain the `confirmed_fields` column when the backend starts.

For the phone check, sign in, record the synthetic Marathi sample, inspect and edit the transcript, confirm the proposed fields, then sign in again and verify the profile revision and values remain. If transcription or extraction displays `नमुना`, that request used a fixture. Do not enter personal identifiers or contact details.

## Phase 2 backend (Anushka)

`POST /api/v1/business/analyze` accepts a profile revision and a scenario in integer paise. It calculates unit cost, contribution, margin, monthly contribution, operating surplus and break-even with deterministic arithmetic. Missing confirmed inputs return `next_question` and null calculations. Scenario values are estimates until `POST /api/v1/founder/confirm` saves them. `POST /api/v1/conversation/respond` explains the calculated result; Gemini only sees derived numbers. `GET /api/v1/tasks` and `PATCH /api/v1/tasks/{id}` persist the three validation actions after costs are confirmed.

## Phase 3 capital backend

The pilot route calculates only hypothetical confirmed-order cash needs. It never allocates savings automatically and rejects an allocation above confirmed savings. The scheme route uses the reviewed DFS MUDRA amount bands in `knowledge/capital_rules.json`. `MATCH` means an amount-band match only; Tarun Plus needs proof of prior Tarun repayment. Every availability stays `UNVERIFIED` until a separate manual status check. PMEGP is an information card with `NEEDS_INFO`. The mobile card labels `reviewed_card_fallback` retrieval.

The source manifest is in `knowledge/source_manifest.json`. Local E5/Chroma retrieval is not active: the stored weights lack tokenizer/config files and those runtime packages are absent. The reviewed cards are the documented fallback; no live scraping or application-status claim occurs.

## Phase 4 document backend

The document routes use local Tesseract and WeasyPrint. Scans require an explicit synthetic marker and are limited to PNG/JPEG under 5 MB. Only masked, reviewed fields are stored; PDF downloads require the founder bearer token and expire when confirmed profile or document state changes. `GET /api/v1/documents/checklist` returns a business-specific checklist for the confirmed product.

## Phase 5 network backend

Run `python -m app.seed` once after updating. Use `supplier` or `mentor_demo` as a controlled recipient. In-app requests and notifications work without phone numbers. To enable WhatsApp handoff, set `DEMO_FOUNDER_E164` and the recipient's `DEMO_SUPPLIER_E164` or `DEMO_MENTOR_E164` in ignored `backend/.env`; no numbers are stored in SQLite. See `docs/v2-user-flows.md` for the current API flow.

Manual WhatsApp consent and two-phone steps: `docs/phase5-whatsapp-test.md`.

## Phase 6 release checks

Submission deliverables and the final merge handoff: `docs/submission-handoff.md`.

Read `docs/phase6-backend-checks.md`, `docs/evaluation.csv` and `docs/rights_register.csv` before making demo or submission claims. The lockfile has 36 exact versions and matched the installed backend environment in the Phase 6 check. The full backend HTTP pytest suite passed with **77 passed, 1 warning** (including OpenAPI contract verification). Next steps before release are the private HTTPS two-phone flow and the Internet-off LAN flow. The fixed source cards, local OCR, business math and PDF work without provider calls; voice/extraction use visibly labeled fixtures when providers are unavailable. Actual WhatsApp chat requires connectivity and both controlled phones.
