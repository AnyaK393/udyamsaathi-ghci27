# UdyamSaathi mobile · Phase 1

Use Node 24 LTS and npm. From mobile run `npm ci`, then `npm start -- --lan`.
On Android, use Expo Go compatible with SDK 58 and scan the QR on the same trusted Wi-Fi. Allow local network access. Marathi is the default. Switch to English in the header.

Without EXPO_PUBLIC_API_URL the sample card is explicitly offline. Capital and Network are placeholders. Under My Docs, test microphone and camera permission prompts, denial and retry through Android settings. Share the sample PDF to a local viewer and check उद्यमसाथी and ₹65. No capture or automatic sending in My Docs. Check TalkBack labels and large text.

## Paired test

Ask Anushka to seed and run her Phase 0 backend and share its restricted HTTPS origin. Check /health in the phone browser first. Expect ready and synthetic_only true. Use only a trusted endpoint without redirects. Keep the demo password private.

Create mobile/.env.local with one line, replacing the example with the actual origin without /api/v1.

    EXPO_PUBLIC_API_URL=https://example.invalid

Restart with `npm start -- --clear --lan`. Verify the origin and sign in as Sunita. Sign out to revoke the in-memory session. Confirm the provisional multipart, extraction and confirmation payloads in src/services/api.ts with Anushka before live testing. Use only consenting actors and synthetic scripts. Verify a Marathi voice in airplane mode on the demo phone before setting EXPO_PUBLIC_VERIFIED_VOICE_ID to its expo-speech identifier.

On Android, deny mic access and test typing. Grant permission, record, cancel, retry, stop and preview. Only upload with consent. Edit the transcript, review product, ₹20,000 savings and ₹50 per pack, correct a field and reconfirm before saving. Reload and sign in again to check revision and values. Check stale writes with a second session.

Without EXPO_PUBLIC_API_URL, use the sample button. Only the exact sample prefills facts. Other input uses manual review. Fixture saves use sunita-p1.json in app documents on device. Clear app data on the demo phone to remove fixture data. Offline recordings are preview-only.

Run `npm test`, `npx tsc --noEmit`, `npx expo lint` and `npx expo export --platform android`. Mock tests do not verify the phone or backend. No AI keys belong in mobile.
