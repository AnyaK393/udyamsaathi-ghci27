# UdyamSaathi mobile · Phase 4

Use Node 24 LTS and npm. From mobile run `npm ci`, then `npm start -- --lan`.
On Android, use Expo Go compatible with SDK 58 and scan the QR on the same trusted Wi-Fi. Allow local network access. Marathi is the default. Switch to English in the header.

Without EXPO_PUBLIC_API_URL the sample card is explicitly offline. Capital uses fixed offline examples. Network remains a placeholder. While signed out, under My Docs, test microphone and camera permission prompts, denial and retry through Android settings. Share the sample PDF to a local viewer and check उद्यमसाथी and ₹65. For signed-in scanning and authenticated packs see [Phase 4](../docs/phase4/README.md). Check TalkBack labels and large text.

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
