# Anushka’s Round 2 backend specification

## Problem Statement

Sunita, a fictional Marathi-speaking papad maker, wants to know whether her price covers her costs, how much cash a small pilot needs, and what she can take to a bank. She should be able to explore an idea before committing it to her business plan. Ananya needs stable API examples to build this journey on Android while Anushka develops the backend.

## Solution

Demonstrate one founder journey in a recorded video with consenting presenters and synthetic data. Start with an empty business profile, confirm facts as Sunita supplies them, calculate money locally, and reuse the confirmed facts across Capital and My Docs. Finish with an introduction between two controlled accounts.

## User Stories

1. As a presenter, I want to record Sunita’s scripted Marathi idea so viewers can see live transcription.
2. As a presenter, I want a clearly labeled sample and a typed path so I can finish recording if a provider is unavailable.
3. As a founder, I want to correct the transcript and confirm individual facts so that only values I recognize enter my profile.
4. As a founder, I want to review the four editable cost assumptions together so I can explain the ₹52 cost per pack.
5. As a founder, I want to see a ₹2 loss at a ₹50 price even without a volume estimate so I can decide what to explore next.
6. As a founder, I want to preview ₹65 and separately save it so I control the price used elsewhere.
7. As a founder, I want to see ₹13 contribution per pack, 20% contribution margin and 116 packs to break even at ₹1,500 fixed cost so I can understand the assumptions.
8. As a founder, I want three actions whose completion survives unrelated edits so that prior work counts. Testing a changed price is a new action.
9. As a founder, I want to see the pilot cash gap before choosing a savings contribution so my entire ₹20,000 is never implicitly allocated.
10. As a founder, I want a sourced amount-band explanation for an illustrative ₹1.8 lakh expansion loan so I can distinguish a potential match from lender approval.
11. As a founder, I want to correct masked OCR results locally so that uncertain or private document fields stay out of my pack.
12. As a founder, I want a draft while documents await confirmation so I can see both approved facts and outstanding items.
13. As a founder, I want a fresh PDF after confirming a document or changing my price so my bank-oriented draft reflects my current plan.
14. As a founder, I want to request an introduction without revealing a number in the directory so both parties control disclosure.
15. As a supplier, I want to accept or decline from my own session so only I can decide on my behalf.
16. As either party, I want withdrawal to disable future WhatsApp links, even from a stale screen, so the service honors current consent.
17. As the mobile lead, I want mock examples matching the authenticated API so I can develop independently and test my phone against Anushka’s laptop.
18. As the backend lead, I want a resettable synthetic rehearsal, per-step fallback labels and a ₹0 provider ceiling so I can reproduce the recorded run.

## Implementation Decisions

- The master specification governs product behavior and safeguards. The three-day plan governs phase order and ownership. This interview refines the recorded demo.
- Phase 0 delivers FastAPI, Pydantic, SQLAlchemy/SQLite, public health, two seeded actors, expiring opaque bearer sessions, an empty revisioned founder profile, OpenAPI, example responses and a reset procedure. Ananya reviews the contract and owns mobile integration.
- UUIDs identify resources, timestamps are UTC and money crosses the API as integer paise. Resolve the owner from the session. Proposals and previews do not mutate confirmed state. Keep expected-revision checks and the standard conflict response. Anushka declined a dedicated lost-response replay or conflict-comparison flow for the demo.
- Only authorized, reviewed synthetic content may reach Groq or Gemini. The recorded demo needs a straightforward typed or labeled fixture fallback. Mark each step independently. Test free access before any live call. Deterministic calculations, local OCR and local document rendering are independent of cloud availability.
- At 100 packs × ₹65 and a 50% advance, ₹3,250 is collected against ₹5,200 variable costs. Show ₹1,950 before savings and ₹950 if Sunita allocates ₹1,000. Keep expansion finance separate. Source IDs, reasons, dates and availability accompany scheme guidance.
- Ananya owns PDF layout. Anushka renders approved fields, calculated figures, masked references and a checklist. Pending documents contribute only their status. Supersede old packs when relevant confirmed inputs change.
- Networking follows the document checkpoint. Check mutual consent on every handoff. Decline, revocation and an unreachable backend prevent a fresh handoff. Explain prior disclosure at acceptance.

## Testing Decisions

Exercise the public HTTP API with disposable SQLite and founder/supplier sessions. Assert on responses, persisted behavior across requests, and actual downloaded PDF content. Capture requests at cloud adapters to inspect exactly what leaves the device. There was no existing application test harness at the start of this sprint.

Use the master specification’s 15 benchmark cases and its separate privacy, authorization and offline checks as the release baseline. Record actual outcomes. The physical Android check starts with login and an authenticated founder read via HTTPS. Later rehearse PDF opening, Marathi display, TTS and the consented WhatsApp handoff on devices.

## Out of Scope

Production accounts, real identity documents, external messaging automation, real KYC, payment collection, public rollout, paid model fallback and elaborate network-retry UI. Implementation starts with Phase 0 only.

## Further Notes

Local handoff for Anushka and Ananya. Anushka controls commits and pushes, and Ananya coordinates shared tags after integrated gates pass. Device, provider, rights and source verification require evidence before the team makes demo claims.
