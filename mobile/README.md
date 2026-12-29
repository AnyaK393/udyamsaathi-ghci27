# UdyamSaathi mobile · Phase 0

Use Node 24 LTS and npm. From mobile run `npm ci`, then `npm start -- --lan`.
On Android, use Expo Go compatible with SDK 58 and scan the QR on the same trusted Wi-Fi. Allow local network access. Marathi is the default. Switch to English in the header.

Without EXPO_PUBLIC_API_URL the sample card is explicitly offline. Capital and Network are placeholders. Under My Docs, test microphone and camera permission prompts, denial and retry through Android settings. Share the sample PDF to a local viewer and check उद्यमसाथी and ₹65. No recording, capture or automatic sending. Check TalkBack labels and large text.

## Paired test

Ask Anushka to seed and run her Phase 0 backend and share its restricted HTTPS origin. Check /health in the phone browser first. Expect ready and synthetic_only true. Use only a trusted endpoint without redirects. Keep the demo password private.

Create mobile/.env.local with one line, replacing the example with the actual origin without /api/v1.

    EXPO_PUBLIC_API_URL=https://example.invalid

Restart with `npm start -- --clear --lan`. Verify the displayed address. Enter Sunita’s seeded password on the phone. Tap “Sign in and check profile”. The app checks /health, posts to /api/v1/auth/login as sunita, reads /api/v1/founder with the bearer token, then deletes /api/v1/auth/session. This diagnostic keeps the session in memory only. A failed logout also fails the test. Expect live synthetic data, revision 0 and no confirmed fields. Never count a fixture as a pass. Stop the tunnel after testing. Remove the URL and restart to return to fixtures.

Run `npm test`, `npx tsc --noEmit`, `npx expo lint` and `npx expo export --platform android`. Mock tests do not verify the phone or backend. No AI keys belong in mobile.
