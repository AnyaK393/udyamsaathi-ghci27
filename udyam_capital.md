UdyamSaathi — Capital module
Goal and scope
Help founders discover relevant government funding schemes, understand preliminary eligibility, prepare documents and reach official application channels. Capital answers what funding fits and how to apply; My Docs answers what paperwork is needed and how to prepare it. No lending, approval, automatic submission or government account integration in MVP.
Sources
Use a small, verified catalog (target 6–10 relevant schemes), not invented scheme data. Start with PM MUDRA, PMEGP, PM SVANidhi, Weaver MUDRA and relevant Maharashtra schemes; verify current operation, criteria and application URLs before enabling each. Distinguish new-unit and expansion variants. Official sources:
- https://www.myscheme.gov.in/ — central/state discovery
- https://www.financialservices.gov.in/jansamarth — credit-linked scheme overview
- https://www.jansamarth.in/home — official credit application gateway
- https://ncs.gov.in/pmMudraYojna — MUDRA details
- https://ia-pmegp.msme.gov.in/ — PMEGP official portal
Do not assume public API access or scrape restricted endpoints. MVP uses versioned, manually verified JSON/DB seed data, with source URLs and verification dates per rule. Show stale/unverified records as requiring verification, never as confirmed eligibility. Do not claim live government integration.
UI and workflow
Use existing design tokens and three languages (Marathi/Hindi/English). Voice playback via existing Sarvam service if available; typed input always works.
Capital                          [Listen]
Funding for your business
Your funding need: ₹30,000 [Edit]
Own contribution: ₹10,000
Funding gap: ₹20,000 (illustrative)
[For you] [All schemes] [My applications]
[Search schemes] [Loan / Subsidy / Grant] [State]

PM MUDRA — Shishu
Loan | Up to ₹50,000
Potential match — more details needed
Why: microenterprise, small funding requirement
[Check eligibility] [View details]

PMEGP — New enterprise
Credit-linked subsidy
Not matched / needs clarification (business stage)
[Why?] [View details]
1. Read authenticated founder profile and confirmed Co-Founder facts. Display known capital need and own contribution; calculate gap only if both known, using existing deterministic financial engine/Decimal. Never assume borrowing is necessary.
2. Recommend schemes from catalog. New users can browse without completing profile. Search and strict filters are separate; combine active filters with AND. Show counts, clear filters and empty/error states.
3. Each card shows scheme name, benefit type, indicative limits, preliminary status, reason, source and verification date. Details show eligibility, exclusions, repayment/interest caveats where relevant, documents, process and official links. Do not confuse subsidy with loan or guarantee approval.
4. Check eligibility asks only missing scheme-specific questions, one at a time; voice/text where existing services permit. Ask consent for optional sensitive eligibility fields; never infer caste, disability, gender or income. Unknown/skipped stays unknown. Confirm edits and refresh recommendations.
5. Scheme details → Prepare documents → My Docs opens scheme-specific checklist. Return to Capital with readiness summary. Document readiness is separate from eligibility.
6. Apply on official portal opens verified HTTPS URL after user action. No credentials, OTPs, Aadhaar numbers or documents sent to external sites automatically. My applications tracks saved, preparing, opened portal, user-reported submitted/approved/rejected; no claim of official status sync. Persist per account.
Backend contract
Inspect existing routes, models, auth, financial engine, profile and document services first. Reuse them; no parallel founder profile or database reset. Add missing tables/migrations non-destructively. Suggested logical entities (adapt to repo): Scheme (stable ID, localized content, jurisdiction, benefit type, rules, documents, source URLs, verified date, active/version); SchemeAssessment (founder ID, scheme ID, rule results, profile/rule version); SavedScheme/ApplicationTracker (owner, scheme, user-reported status, timestamps). Shared document checklist references existing My Docs IDs, not duplicate files.

Eligibility is deterministic: each rule returns pass/fail/unknown with evidence and source; any mandatory fail → not matched; no fail but unknown → needs information; all mandatory pass → potential match (not approval). Handle alternative eligibility branches explicitly. Rank only valid catalog IDs by eligibility, business stage, sector, geography and funding fit. Gemini may explain actual rule results in simple language, never invent criteria, rates, links or approval. Deterministic explanation fallback; no AI dependency for browsing or eligibility. Recompute on profile/rule changes. Use backend auth, ownership checks, input validation, safe URL allowlist, no sensitive logging, no keys in mobile, clear cache on logout. No sensitive data sent to Gemini unless necessary and consented; use minimal derived facts.
Phase-wise implementation
Complete one checkpoint at a time; stop for physical-device verification. Preserve Network, authentication, Co-Founder and existing My Docs. No broad refactors or lengthy reports.
CAP-01 — Verified catalog and directory
Inspect existing Capital implementation; seed verified official records idempotently; add catalog/details APIs and For You/All schemes shell, strict search/filters, source links, localized content, loading/error states. Test repeated seed, source completeness, filters and regression. Phone: browse, search MUDRA, filter benefit/state, open details/source, switch languages.
CAP-02 — Profile integration and eligibility engine
Read existing founder facts; implement versioned deterministic rules, pass/fail/unknown, ranking and funding gap. Handle missing data and new/existing business variants. Test boundaries, missing facts, conflicting facts, account isolation. Phone: compare new founder and existing business; change funding amount and verify results.
CAP-03 — Guided eligibility and AI explanation
Ask missing questions individually; confirm and persist answers in shared profile where appropriate; regenerate assessments. Gemini explains rule evidence only; reuse Sarvam if working. Test multilingual responses, correction, provider failure and skipped answers. Phone: complete a missing question and observe changed status.
CAP-04 — My Docs handoff and readiness
Create scheme-specific checklist using existing document service; deep-link to My Docs; reflect document readiness on return; avoid duplicate uploads/checklists. No automatic document submission. If My Docs features are absent, implement only a minimal compatible handoff and clearly mark dependencies. Phone: mark/upload a required demo document and verify readiness changes without changing eligibility.
CAP-05 — Official application handoff and tracker
Save schemes, open verified official URLs, persist user-reported progress. Clearly label external status and no government sync. Test invalid URLs, unauthorized access, restart and account switch. Phone: save, open portal, return, update progress and restart.
CAP-06 — Integration and demo
Test full flow across three languages, different businesses, incomplete profiles, rule boundaries, provider/network failure, source links, document privacy and regression. Do not claim phone tests until developer confirms. Fix only confirmed defects.
Demo (90 seconds)
Use fictional founder Sunita or a separate demo account: existing pickle business, ₹30,000 funding requirement, ₹10,000 own funds. Co-Founder confirms facts → Capital shows ₹20,000 gap and potential MUDRA Shishu match, with actual official evidence; PMEGP new-unit route is not matched if existing-unit status is confirmed (check other variants separately). Answer a missing eligibility question → see updated status and explanation → open required document checklist in My Docs → return to Capital → open official application portal. Stop before real submission. Demonstrate different recommendations for a new tailoring founder. All profile figures are fictional; scheme facts must be real and verified.
Acceptance and reporting
Every checkpoint: report files changed, migrations, actual tests, phone steps and blockers; stop. Final acceptance: no fabricated schemes or approval, strict filters, correct rule outcomes, profile reuse, private account-specific tracker, working My Docs handoff, official links, multilingual UI, graceful errors, no regressions. Repository and current My Docs capabilities have not been inspected by the spec author; Codex must verify them. Start CAP-01 only.