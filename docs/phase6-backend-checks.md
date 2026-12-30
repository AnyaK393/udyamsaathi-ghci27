# Phase 6 backend checks — Anushka branch

Run on `phase5` before merging. `docs/evaluation.csv` contains all 15 planned cases: 11 local passes, 1 partial, 2 gaps and 1 not run. The remaining gaps are PMEGP historical rate predicates and G6 retrieval. Cases 2 and 3 passed with typed local fixtures; live Marathi/Hindi ASR is untested. The PAN OCR case is partial because it needs manual correction. `docs/rights_register.csv` records exact installed versions where measured and marks unreviewed service/font terms. These files are evidence logs, not submission claims.

## Completed locally

- `requirements.lock`: 36 pinned entries; installed versions match all 36.
- Full backend HTTP pytest suite (`cd backend && .venv/bin/python -m pytest -q`): **77 passed, 1 warning** (existing Starlette `httpx` deprecation warning), including OpenAPI contract drift verification.
- Python provider-adapter inspection with mocked HTTP: only the approved synthetic Sunita sample reached Gemini extraction; business explanation received derived numbers only. Non-sample text stayed local. Raw OCR is passed to local Tesseract through stdin.
- Simulated provider outage: transcription/extraction returned labeled fixtures; business explanation, math, scheme cards and PDF still worked locally. Simulated HTTP 429 from both providers returned `quota_exceeded` fixture reasons and a local explanation; adapters did not retry.
- Repo scan excluded ignored `.env`/`.local` and found no provider-key patterns or identity/audio/PDF fixture files in tracked source paths. `backend/.env` and `backend/.local/demo.sqlite3` are ignored. Seeding prints demo passwords to the local terminal; do not capture that terminal in the demo.
- Source manifest G1–G3 reviewed date is 2026-12-30. All scheme availability remains `UNVERIFIED` with `last_verified_at: null`; no fresh application status was claimed.
- Actual local Tesseract synthetic image check: Aadhaar, utility and quotation extracted masked/allowed fields; PAN OCR confused `O` and `0`, so it returned no PAN reference for manual correction. No image or raw OCR was stored.

## Still required before a release claim

- On merged main, test two physical phones over the private HTTPS endpoint: audio, typed fallback, camera scan, masked correction, current PDF, supplier decision, WhatsApp handoff and revocation. Rehearse twice and record measured timings.
- Run the real Internet-off drill with laptop and phones on the same LAN/hotspot. The simulated provider outage above does not prove phone connectivity or offline TTS.
- The team supplied Round 2 deliverables and dates; `docs/submission-handoff.md` tracks them. Confirm any portal-specific template or upload rules with the Team Lead, plus rights/service-account terms, model/free quotas, current source availability and the exact app package versions. Do not claim the E5/Chroma retrieval path; reviewed-card fallback is active.
