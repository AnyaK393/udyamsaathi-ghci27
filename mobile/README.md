# UdyamSaathi mobile · recovery build

Current live Network endpoints are `/api/v1/network/profiles` and `/api/v1/network/requests`; the three demo login choices are founder, mentor and supplier. The older provisional contract notes below describe the pre-recovery implementation. See [the current runbook](../docs/v2-demo-runbook.md).

Use Node 24 LTS and npm. From mobile run `npm ci`, then `npm start -- --lan`.
On Android, use Expo Go compatible with SDK 58 and scan the QR on the same trusted Wi-Fi. Allow local network access. Marathi is the default. Switch to English in the header.

Without EXPO_PUBLIC_API_URL the sample card is explicitly offline. Capital uses fixed offline examples. Network simulates requests and acceptance in fixture mode. While signed out, under My Docs, test microphone and camera permission prompts, denial and retry through Android settings. Share the sample PDF to a local viewer and check उद्यमसाथी and ₹65. For signed-in scanning and authenticated packs see [Phase 4](../docs/phase4/README.md). Check TalkBack labels and large text.

## Paired test

Ask Anushka to seed and run her Phase 0 backend and share its restricted HTTPS origin. Check /health in the phone browser first. Expect ready and synthetic_only true. Use only a trusted endpoint without redirects. Keep the demo password private.

Create mobile/.env.local with one line, replacing the example with the actual origin without /api/v1.

    EXPO_PUBLIC_API_URL=https://example.invalid

Restart with `npm start -- --clear --lan`. Verify the origin and sign in as Sunita. Sign out to revoke the in-memory session. Confirm the provisional multipart, extraction and confirmation payloads in src/services/api.ts with Anushka before live testing. Use only consenting actors and synthetic scripts. Verify a Marathi voice in airplane mode on the demo phone before setting EXPO_PUBLIC_VERIFIED_VOICE_ID to its expo-speech identifier.

On Android, deny mic access and test typing. Grant permission, record, cancel, retry, stop and preview. Only upload with consent. Edit the transcript, review product, ₹20,000 savings and ₹50 per pack, correct a field and reconfirm before saving. Reload and sign in again to check revision and values. Check stale writes with a second session.

Without EXPO_PUBLIC_API_URL, use the sample button. Only the exact sample prefills facts. Other input uses manual review. Fixture saves use sunita-p1.json in app documents on device. Clear app data on the demo phone to remove fixture data. Offline recordings are preview-only.

Run `npm test`, `npx tsc --noEmit`, `npx expo lint` and `npx expo export --platform android`. Mock tests do not verify the phone or backend. No AI keys belong in mobile.

## Phase 2 business review

With no API URL, load Sunita’s sample, confirm product, savings and ₹50 price, then save. Open **Review costs and price** above the voice card. Load sample costs and volume. Preview ₹50, then try ₹65. Changes stay in the preview until confirmed. A field edit clears the old result.

- ₹50 should show a red ₹2 shortfall per pack, −₹600 per month and no break-even.
- ₹65 should show ₹13 per pack, 20% margin, ₹3,900 monthly contribution, ₹2,400 estimated operating surplus and 116 packs to break even.
- Confirm the ₹65 projection, check one action, switch tabs and return. Reload the app. Expect ₹65 on the profile. Reopen the review and preview the saved inputs to see the checked action.
- Edit any cost or change 300 to 301. Offline mode should refuse to display the sample result. Live mode needs the business engine for custom scenarios.

### Provisional API assumptions

Anushka needs to confirm payloads against contracts before live sign-off. Routes below are under /api/v1. All money is integer paise. See src/services/business.ts for fields, two fixed examples and result validation. No client-side economics formulas.

- POST /business/analyze takes {scenario, profile_revision}. Scenario keys are materials_paise, packaging_paise, labor_paise, other_variable_paise, price_paise, expected_units and fixed_cost_paise. All are required by this screen. Result follows the master spec financial card. Optional margin_percent and operating_surplus_paise display only when supplied. No break-even uses null.
- POST /founder/confirm sends those fields with expected_revision. The updated profile must include the confirmed values and a higher revision.
- POST /conversation/respond takes intent business_analysis, scenario and profile_revision. Returns live mode and text.
- GET /tasks returns live mode and up to three tasks with id, title, why, timeframe and status. PATCH /tasks/{id} takes status pending or completed. The screen reads tasks back after each update.

For live testing, sign out and sign back in after saving to check the server persisted profile and tasks. Test two devices editing the same revision. A stale confirmation should prompt a fresh sign-in.

## Phase 3 Capital
With EXPO_PUBLIC_API_URL unset, open Capital and tap Show cash needs. Expect ₹3,250 collected, ₹1,950 remaining variable cash and ₹950 shortfall after ₹1,000 savings. Change quantity to 101. Results must clear and recalculation must request the preset. Reset and retry. Check that the independent ₹1,80,000 credit example shows a potential Kishore match and historical PMEGP, both UNVERIFIED with no verification date. Open the official references with internet access.

For live testing use the paired setup above with Phase 3 routes. Confirm price and savings on Co-Founder. Verify Capital shows those values and lets you copy the confirmed price. Test edits and server failures. Live failures must never show offline cards. Sign out and check Capital requires login.

Phase 0 supplied response examples only. Confirm the provisional request keys in services/capital.ts (PilotInput plus profile_revision) and services/api.ts (loan_amount_paise plus profile_revision) with Anushka. The live scheme response can be a single card or a schemes array with top-level mode live. Both cards require the backend to return both schemes. Missing verification dates display UNVERIFIED.

## Phase 6 rehearsal

Use Node 24, npm ci and an SDK 58 Expo Go device. For the isolated offline drill unset EXPO_PUBLIC_API_URL and run `npx expo start --offline --lan --clear` on trusted Wi-Fi. Keep LAN enabled when disconnecting WAN. Check the fixture label before presenting. The saved fixture belongs to that installation. Re-enter the sample and confirm the starting price before a repeat run. Avoid clearing shared Expo Go storage.

For a live rehearsal follow [the paired setup and PDF checks](../docs/phase4/README.md). Prepare the three supporting scans, permissions, Marathi fonts, PDF viewer and a second screen showing the synthetic PAN. Use a synthetic founder account. Never put passwords, real contacts or identity files in a recording. Keep notification previews hidden. WhatsApp requires an installed app and an explicit final tap. Exit the preview before showing any real contacts.

### Presenter cues

| Full | Short | Action and narration |
|---|---|---|
| 0:00–0:25 | 0:00–0:15 | Introduce fictional Sunita, a papad maker with ₹20,000. Show whether this run uses live services or offline samples. |
| 0:25–1:20 | 0:15–0:55 | Speak Marathi or type the idea. In fixture mode load Sunita’s sample. Review product, savings and price individually, save and open costs. Explain ₹50 minus ₹52 loses ₹2 per pack. Confirm ₹65 for ₹13 contribution. |
| 1:20–2:05 | 0:55–1:25 | Capital → Show cash needs. For 100 orders the 50% advance brings ₹3,250, leaving ₹1,950 variable cash before savings. The separate ₹1.8 lakh example only matches a potential Kishore band. Check availability separately. |
| 2:05–3:25 | 1:25–2:15 | My Docs → PAN → scan DEMO sample → review four digits → confirm. Show ₹65, masked references and registration checklist in a fresh PDF. Short version uses a previously confirmed scan. Offline use only a clearly labelled sample PDF or recorded live segment. |
| 3:25–4:05 | 2:15–2:45 | Network → supplier → tick consent → request. Label simulated acceptance aloud when offline. Review the draft, tick separate consent and stop before sending. |
| 4:05–4:30 | 2:45–3:00 | Return to Co-Founder. Show three next actions and switch language. Summarize what Sunita confirmed and what remains an estimate. |

### Release checks

- Run `npx tsc --noEmit && npm run lint && npm test && npx expo export --platform android`. Use Python 3.11 for the paired backend tests.
- On a small phone at large font size, check all four tabs, keyboard dismissal, scrolling, TalkBack focus, field-specific confirmation labels, busy states and errors in both languages. Deny microphone access and verify typing still works. Typed text requires processing consent before online extraction.
- Test cancellation, stale profiles, sign-out and reconnect. Verify one profile’s checkbox never enables another. Pending and declined requests must keep WhatsApp locked. Missing WhatsApp should show a recoverable message.
- Live Network now uses the backend's `/api/v1/network/profiles`, `/api/v1/network/requests`, decision, withdraw and authorized WhatsApp endpoints. Repeat the two-account phone check after starting the private HTTPS tunnel. Fixture acceptance remains explicitly labeled as simulated.
- Record both lengths on a paired phone after merge. Label each offline segment “Fixture · Internet limited”. Verify video playback and private data before release. Emulator footage cannot verify physical permissions, second-account acceptance or an internet-off LAN drill.

[32-second Android fixture backup](demo/offline-fixture.mp4) · Silent emulator capture with a held calculator result. No live scan, recipient or message delivery.
