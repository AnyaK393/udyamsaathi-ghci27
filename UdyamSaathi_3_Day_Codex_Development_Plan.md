# UdyamSaathi — Three-Day Codex Development Plan

**Team:** Ananya & Anushka  
**Goal:** A reliable, mobile-first Round 2 prototype and a 3–5 minute founder-centered demonstration.  
**Timebox:** 3 days, approximately 8 focused development hours per person per day.  
**Reference:** Place `UdyamSaathi_Round2_Master_Specification.md` in the repository root, alongside this plan. The master specification defines product behavior, architecture and safeguards; this plan supersedes its five-day timetable for the hackathon sprint.

## 1. Ownership and working agreement

| Person | Primary role | Owns |
| --- | --- | --- |
| **Ananya** | Mobile product & demo integration lead | Expo/React Native/TypeScript, navigation, Marathi-first UI, voice/camera, business and funding cards, document confirmation, PDF layout and sharing, networking UI, accessibility, two-device rehearsal, final demo |
| **Anushka** | Backend, AI & security lead | FastAPI/Python, SQLite/auth, API schemas, Groq Whisper, Gemini, founder memory, Decimal calculations, scheme rules, multilingual RAG, local OCR/privacy, PDF data generation, consent authorization, backend tests and setup |
| **Both** | Integration and release | Contract agreement, source verification, PR review, smoke tests, scope control, tagged checkpoints, measured evaluation and demo |

**Assumption:** Ananya is assigned the mobile/product role and Anushka the backend/AI role; this split is based on the workflow, not prior knowledge of either developer's skills. Swap complete roles before starting if your strengths differ. Do not split ownership of the same files casually.

### Scope freeze

Build three core capabilities, plus lightweight networking:
1. **Speak → Structure → Act:** Marathi voice/text → confirmed founder profile → accurate cost calculation → three actions.
2. **Capital:** pre-order/pilot calculator + MUDRA potential amount-band match, sourced historical/unverified scheme guidance.
3. **Documents:** synthetic Aadhaar/PAN/utility/quotation OCR on local backend, masked confirmation, actual downloadable Founder Readiness Pack.
4. **Supporting network:** seeded supplier/mentor directory, real two-account request/accept/decline, in-app notification, authorized WhatsApp deep link.

WhatsApp is an external, user-initiated conversation/sharing channel. **Do not build the conversational WhatsApp Cloud API bot, automated sending, SMS, payment gateway, storefront, Scam Shield or real KYC.** Optional email only if nothing critical is pending. No real personal documents or private founder data sent to cloud AI; synthetic demo only.

## 2. Git strategy — no parallel edits to the same working tree

Create a single GitHub repository. Add Anushka as a collaborator. Put both Markdown documents in the root before the first implementation task.

### Initial owner setup (Ananya)

- Create the repository, clone it, add the two docs and a basic README and .gitignore. Commit and push once.
- Both clone their own local copy; use their own Codex session and branch. Protect `main` if available, otherwise agree never to push directly to it.
- Create a shared contract during Phase 0. Anushka owns backend schema and `contracts/`; Ananya reviews it and owns mobile mock data. Changes require agreement.
- Each phase starts from the latest **merged** checkpoint. If a later task is blocked by the other person's feature, use contract-derived mocks, not an unmerged dependency or duplicated implementation.

### Feature branches

Use `ananya/p0-mobile-foundation`, `anushka/p0-api-foundation`, then `ananya/p1-voice-ui`, `anushka/p1-voice-engine`, etc. Open PRs against `main`. Review both, merge backend contract/implementation before frontend wiring when appropriate, and run integration tests on the merged revision before tagging.

Example:
```bash
git switch main
git pull --ff-only origin main
git switch -c ananya/p0-mobile-foundation
# Give Codex the exact phase task; inspect changes and run tests.
git add mobile/ # add only intended files; also stage relevant explicitly agreed docs
git commit -m "p0: initialize mobile app"
git push -u origin ananya/p0-mobile-foundation
# Open PR, review and merge through GitHub.
```

Only Ananya as release coordinator creates/pushes the annotated tags after both developers agree that the merged checkpoint passes. A tag identifies code already integrated, not a promise of future work.

```bash
git switch main
git pull --ff-only origin main
git tag -a v0.1-foundation -m "Phase 0 integrated and smoke tested"
git push origin v0.1-foundation
```

Rollback safely: to demonstrate the last working version, check out a new branch at the checkpoint rather than resetting shared history.
```bash
git fetch origin --tags
git switch -c recovery/demo-v0.5 v0.5-documentation
```

Use phase-appropriate tag. Reinstall dependencies from the tracked lockfiles and restore only the matching **synthetic** seed/database and fixture version. If a merged change breaks main, revert the offending commit/PR through a reviewed PR, retest, and tag the new recovery commit. No force push, destructive reset of shared main, or rollback of real user data. Use separate local DB paths while testing branches; dev schema reset applies only to disposable synthetic demo DB.

## 3. Schedule and parallel tasks

| Day | Timebox | Phase | Stable checkpoint |
| --- | --- | --- | --- |
| 1 | 0–2 hours | P0: foundation/contracts | v0.1-foundation |
| 1 | 2–5 hours | P1: voice + founder memory | v0.2-voice-ai |
| 1 | 5–8 hours | P2: business intelligence | v0.3-business-intelligence |
| 2 | 0–3 hours | P3: capital | v0.4-capital-discovery |
| 2 | 3–8 hours | P4: documents | v0.5-documentation |
| 3 | 0–3 hours | P5: consent network | v0.6-networking |
| 3 | 3–8 hours | P6: integration, QA and demo | v1.0-round2-demo |

Each timebox includes coding, review and smoke testing. Aim for the complete three-pillar flow by end of Day 2. Use the last five hours for release, not new features.

### Phase 0 — Foundation and contract (Day 1, 2 hours)

**Ananya — `ananya/p0-mobile-foundation`**
- Initialize Expo + TypeScript with three tabs: Co-Founder, Capital, My Docs; separate Network route.
- Build shared components (button, card, loader, error, editable confirmed field), Marathi/English labels and accessible touch targets.
- Create API client with configurable base URL and typed interfaces, mock/live mode clearly separated. Never put provider keys in Expo/public config.
- Test physical Android phone network access, mic/camera permissions, PDF/share support.

**Anushka — `anushka/p0-api-foundation`**
- Create modular FastAPI + Pydantic + SQLite/SQLAlchemy backend, `/health`, test account/session auth, seed/reset script, env example, dependencies and test harness.
- Implement common error response, repository conventions, authentication and ownership guards. Create contract examples in `contracts/` and generate OpenAPI JSON.
- Smoke-test authorized synthetic Groq/Gemini requests, Tesseract languages, E5 download, WeasyPrint/font and TTS on backend/device; lock available working versions. Keep cloud keys backend-only and enforce synthetic-only mode.
- Model/account availability, current scheme sources and rights must be checked, not assumed.

**Shared contract gate (first 30–45 minutes):** Agree IDs, integer paise for money, revision/confirmation semantics, `mode=live|fixture` field, authenticated paths, error schema, source IDs, demo fixture terminology. Use the master spec's /api/v1 contracts. Freeze JSON examples; backend health and mobile client must work together.

**Pass gate:** Fresh clone can start backend and app, test login and health, show mobile dummy card. Providers/OCR/PDF constraints documented.

### Phase 1 — Voice Co-Founder and founder memory (Day 1, 3 hours)

**Ananya — `ananya/p1-voice-ui`**
- Implement expo-audio recording, permission/error states, stop/cancel, editable transcript and typed fallback.
- Render proposed facts and confirmation cards, response text and replay via verified device TTS or safe audio.
- Wire profile confirmation with revision and loading; never display a silently guessed number.

**Anushka — `anushka/p1-voice-engine`**
- Implement bounded synthetic audio upload, Groq Whisper transcription, Gemini structured extraction and simple explanation, explicit confirmations, founder profile revision persistence and prompt/schema validation.
- Exclude identity/contact/raw sensitive data from every cloud adapter. Add timeout/quota errors, approved prerecorded fixture transcript/reply and local template fallback; label fixtures.
- Test missing/ambiguous/code-mixed facts and corrected values.

**Pass gate:** Live scripted Marathi idea becomes a proposed founder profile; Ananya confirms ₹20,000 savings and ₹50 price; profile persists after reload. Typed and labeled fallback path work.

### Phase 2 — Business validation and actions (Day 1, 3 hours)

**Ananya — `ananya/p2-business-ui`**
- Show editable cost components, selling price, projected units, contribution/break-even card and three action checkboxes.
- Add clear estimate labels, red negative result and positive scenario. Keep computed numbers sourced from backend, not duplicate formulas in JS.
- Verify revised price survives navigation and app reload.

**Anushka — `anushka/p2-business-engine`**
- Implement Decimal/integer-paise unit economics, scenario calculation, stage, task persistence, deterministic summaries and tests.
- Use confirmed fields only; missing costs/volume returns a question. Use Gemini for explanation, not math.
- Test ₹52 cost vs ₹50 price = −₹2/pack; revised ₹65 gives ₹13/pack = 20% margin, 300 units gives ₹3,900 contribution before fixed costs. Test fixed expenses ₹1,500 gives 116 break-even packets.

**Pass gate:** Complete live or labeled-fallback voice → confirmed values → scenario → checklist. Day 1 milestone: first demo wow moment working.

### Phase 3 — Capital discovery (Day 2, 3 hours)

**Ananya — `ananya/p3-capital-ui`**
- Implement capital tab with non-loan pilot calculator inputs, potential scheme/status cards, why/missing-info and official source link/date.
- Reuse founder profile and show distinct pilot versus future expansion assumptions; no promise of approval.

**Anushka — `anushka/p3-capital-engine`**
- Implement pilot calculation and verified MUDRA amount-band rules (including Tarun Plus prior-repayment requirement); availability separate from eligibility. Default UNVERIFIED until checked.
- Curate small official source manifest. Pre-index permitted summaries with multilingual-e5-small + local Chroma using query/passage prefixes and 512-token maximum. Provide deterministic reviewed source cards if vector indexing fails; label fallback (not live retrieval).
- Add MUDRA boundary tests and stale/paused scheme test; avoid unsupported scheme claims. No live scraping.
- Test pilot 100 × ₹65, 50% collected advance and ₹52 variable cost → ₹3,250 advance and ₹1,950 remaining variable cash.

**Pass gate:** Capital page shows real backend computation plus a potential MUDRA Kishore amount-band match for illustrative ₹1.8L credit, source and verified/unverified availability; no simulated approval. Complete second wow moment.

### Phase 4 — Intelligent documents (Day 2, 5 hours)

**Ananya — `ananya/p4-document-ui`**
- Camera/image picker for selected synthetic document type, masked review, correction/confirmation, readiness checklist, authenticated PDF download/open/share.
- Own `backend/templates/readiness_pack.html` (only that backend file; agree template data keys in advance), readable tables and "AI-assisted draft — for review" label; backend developer owns render service.
- Create clearly marked synthetic samples and demo fixture checklist (one to scan live, others previously scanned and labeled).

**Anushka — `anushka/p4-document-engine`**
- Local Tesseract OCR with bounded memory handling, allowlisted extraction, masked ID outputs, human confirmation and temporary data disposal. Never store/full-log IDs, raw scans or raw OCR; no identity images to Gemini or other online providers.
- Support synthetic masked Aadhaar/PAN/address proof/quotation via fixture layouts; uncertain field → manual confirmation. No QR decoding, government submission or official KYC.
- Build local Jinja2/WeasyPrint readiness pack from confirmed profile, Python results, masked references and sourced checklist; escape text, disable external fetch, authenticate downloads and invalidate stale PDFs.
- Test changed selling price is reflected in generated pack. Negative privacy/ownership tests.

**Pass gate:** One synthetic document scanned live, mask shown, fields confirmed; actual PDF opens with current ₹65 scenario, assumptions and registration checklist. The three-pillar end-to-end flow is usable. **No networking work until this checkpoint passes.**

### Phase 5 — Consent-based Network and WhatsApp (Day 3, 3 hours)

**Ananya — `ananya/p5-network-ui`**
- Network secondary screen, 8–10 labeled synthetic profiles; send request with explicit consent; incoming request/accept/decline; polling/refresh.
- Green “Chat on WhatsApp” button only when server says authorized; retrieve approved link on press, use Linking.openURL, no auto-send. PDF uses native share sheet.
- Test on two controlled accounts/devices; WhatsApp opens actual chat when supported. If offline/uninstalled, clearly show handoff limitation.

**Anushka — `anushka/p5-network-engine`**
- Seed directory with local suppliers and non-competing mentor match (same trade different city/PIN or adjacent trade same city); in-app notification table.
- Atomic request state machine, sender and recipient consent timestamps, authorization gate for contact exchange, cancellation/revocation, no phone/email in list/pending responses.
- Test unauthorized requests, acceptance by correct actor, decline/revoke denies link, idempotency. Optional email is cut unless everything else passes.

**Pass gate:** Founder account requests supplier → supplier account receives in-app alert → acceptance unlocks both parties; prior to acceptance and after revocation the backend denies handoff. Actual chat remains outside app.

### Phase 6 — Integration, QA, and final demo (Day 3, 5 hours)

**Ananya**
- Freeze feature work, polish readability, navigation, loading, TalkBack/48dp hit areas, Marathi wording and non-voice fallback.
- Rehearse 4:30 and 3:00 scripts, physical phone camera, PDF and WhatsApp. Record backup with explicit fixture/internet-limited labels.

**Anushka**
- Run backend unit/integration/security tests and 15-case benchmark from master spec, collect actual results rather than claims.
- Check provider payloads, raw-ID/log/repo scans, access controls, no keys, quota handling, source timestamps and rights register. Run Internet-off drill on local LAN/hotspot and test deterministic/no-model fallback.
- Pin dependency lockfiles, document environment/run/reset steps and known limitations.

**Both**
- End-to-end smoke test on merged main, final clean checkout startup, verify repo contains no real identity files/keys.
- Record demo, commit final README/evaluation/rights manifest after checking actual criteria and source availability. Tag v1.0-round2-demo only when agreed pass.

## 4. Shared API handshake (contract in Phase 0)

The full API lives in the master spec; these are the minimum routes to stabilize. All under /api/v1 except health; auth/session enforced as specified.

| Flow | Backend route | Frontend handoff |
| --- | --- | --- |
| Startup | GET /health; POST /auth/login | Session and backend state |
| Voice | POST /voice/transcribe; POST /conversation/extract | Editable transcript and proposed fields |
| Memory | POST /founder/confirm; GET /founder | Only confirmed fields and revision |
| Business | POST /business/analyze; POST /conversation/respond; GET /tasks; PATCH /tasks/{id} | Figures in paise, assumptions, up to 3 tasks |
| Capital | POST /business/pilot; POST /schemes/match | Computed figures, eligibility vs availability, source IDs |
| Documents | POST /documents/scan; POST /documents/{id}/confirm; GET /documents; POST /documents/packs; GET /documents/packs/{id}/download | Masked proposals, status, only authorized PDF |
| Network | GET /network/profiles; POST /network/requests; GET /network/requests; POST /network/requests/{id}/decision; POST /network/requests/{id}/withdraw; GET /network/requests/{id}/whatsapp; GET /notifications | Public profile, state, permission, gated URL |

Do not add routes arbitrarily. Anushka publishes representative JSON responses into `contracts/`, including errors, demo/live marker, money units, document state and source metadata. Ananya renders those exact shapes in mocks then switches via API client; no mock logic hidden as live. Each PR tests contract compatibility.

## 5. Codex prompts — copy into both sessions

### Common starting prompt

```text
Read UdyamSaathi_Round2_Master_Specification.md and
UdyamSaathi_3_Day_Codex_Development_Plan.md. Follow the three-day
scope and phase gates in the development plan; use the master specification
for product behavior and security. Inspect the repository and git status
before editing. Only implement my current phase and owned files.
Do not modify the other developer's work, change API shapes without
agreement, add unrelated features or commit secrets. Use synthetic data only,
local sensitive-document OCR, confirmed fields, deterministic math/rules
and honest fallback labels. Verify the implementation with tests.
End with files changed, commands/tests run, pass/fail, blockers, integration
requirements and next checkpoint. Do not mark a phase done without its gate.
Do not merge/push/tag until I review and authorize the action.
```

### Ananya's next instruction (repeat with current phase)

```text
I am Ananya, mobile product/demo integration lead. Implement Phase 0
only, my tasks under Phase 0 in the plan. Coordinate with Anushka's
documented API contract; build mock/live data separation. Work on my own
feature branch. Make a mobile smoke test and commit-ready summary.
```

### Anushka's next instruction (repeat with current phase)

```text
I am Anushka, backend/AI/security lead. Implement Phase 0 only,
my tasks under Phase 0 in the plan. Publish the minimal API contract and
examples for Ananya before building expensive AI integrations. Work on my
own feature branch. Run backend/provider/OCR/PDF smoke checks as applicable
and produce the commit-ready summary. Must not use real personal data.
```

For the next phases, replace "Phase 0" with P1–P6 and include the previous tag plus unresolved blockers. Stop and align if shared contracts conflict.

## 6. Priorities if time runs out

**Preserve at all costs:** confirmed founder memory, speech/text path, business math, pilot calculator, sourced rule card, local synthetic OCR/masking, actual PDF, server-enforced consent, explicit fallback and privacy tests.

**Cut first:** third language beyond tested capability, edge-tts dependency (use tested device/cached voice), optional Gemini vision, wider scheme coverage, email, fancy animation, general document layouts. If vector retrieval fails, use reviewed fixed source cards and label the fallback. If networking stalls, retain working consent state and omit external outbound automation; only claim features actually tested.

**Stop feature development at Day 3 hour 3.** Protect rehearsal and bug-fixing time. Do not present seeded responses, unverified scheme status, untested OCR, or video as live functionality.

## 7. Final demonstration target (4:30)

| Time | Screen and founder story |
| --- | --- |
| 0:00–0:25 | Introduce fictional Sunita, Marathi speaker with ₹20,000 and papad business idea. |
| 0:25–1:20 | Voice intake, ₹50 vs ₹52 cost mistake, revised ₹65 and three tasks. |
| 1:20–2:05 | Pre-order pilot and sourced MUDRA potential match, explicit availability. |
| 2:05–3:25 | Synthetic identity/quotation scan, masking, founder confirmation, real DPR PDF. |
| 3:25–4:05 | Send supplier intro, second account accepts, green WhatsApp button unlocks. |
| 4:05–4:30 | Close: one persistent founder journey, Speak → Structure → Act. |

## 8. Shared checkpoint checklist

- [ ] P0: apps start and contract agreed — v0.1-foundation
- [ ] P1: voice, typed fallback, confirmed persistent profile — v0.2-voice-ai
- [ ] P2: accurate business math, tasks — v0.3-business-intelligence
- [ ] P3: capital scenarios and evidence — v0.4-capital-discovery
- [ ] P4: local masked document review and actual PDF — v0.5-documentation
- [ ] P5: two-account consent and WhatsApp handoff — v0.6-networking
- [ ] P6: tests, measured evaluation, offline rehearsal, rights & source checks, real demo recording — v1.0-round2-demo

**Release principle:** A fully functioning, honestly presented founder journey beats a larger, unstable platform. This document assigns work; it does not assert that the repository, provider accounts, code, checkpoints or test results already exist.
