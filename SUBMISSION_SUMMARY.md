# Ankur (अंकुर) — GHCI 27 Final Submission Summary (DEP-06)

> **Status:** All code, Docker, Railway config, EAS APK config, static landing page, and automated regression checks are **complete and frozen**. External cloud deployments and standalone-APK physical-device tests are **pending your manual execution** (listed at the bottom — no URLs or device passes have been fabricated).

---

## 1. Deployment URLs *(fill in after completing manual steps)*
1. **Public demo landing page URL:** `[PENDING: deploy demo-site/ to GitHub Pages or Vercel]`
2. **Direct Android APK download URL:** `[PENDING: output of eas build --platform android --profile preview]`
3. **Hosted backend URL:** `[PENDING: Railway generated https://<name>.up.railway.app]`
4. **Source repository:** `https://github.com/AnyaK393/udyamsaathi-ghci27`

---

## 2. Reviewer Access Instructions
- **Preferred (isolated):** Open **Ankur** → choose **मराठी / हिन्दी / English** → choose **Founder** (or **Mentor / Supplier**) → tap **Sign Up** to create a fresh isolated account (zero demo data shared across users).
- **Seeded demo accounts** *(created idempotently on an empty DB volume; never overwrite existing accounts on restart)*:
  - Founder: `sunita` / `demo123` *(pickle/food business demo)*
  - Supplier: `supplier` / `demo123`
  - Mentor: `mentor_demo` / `demo123`
  - *(Do **not** upload real Aadhaar/PAN documents — use clearly marked fictional `DEMO`/`SPECIMEN` images only.)*

---

## 3. Three-Minute Founder Demo Sequence
1. **Launch & Language (15s):** Open standalone **Ankur** app (launcher icon + ivory splash + `ankur अंकुर` launch banner) → select **मराठी**, **हिन्दी**, or **English**.
2. **Co-Founder (40s):** Speak or type a micro-business idea → confirm extracted numbers → run deterministic **Business Assessment** (unit contribution vs. net profit) → generate **Roadmap** (3 milestones + 3 actions) → play response via **Sarvam TTS**.
3. **Network (25s):** Filter **Mentors** (olive pill) or **Suppliers** (ochre pill) by category/city → show consent-based introduction request and WhatsApp handoff gate (requires mutual acceptance).
4. **Capital → My Docs (30s):** Inspect preliminary matches (e.g. **PM MUDRA** / **PMEGP**) with official source links → tap **View details** → **Prepare Documents** → opens exact scheme checklist.
5. **My Docs — OCR, Report & Guidance (60s):**
   - **Scan:** Upload fictional `DEMO`/`SPECIMEN` PAN → real Tesseract OCR → edit/confirm **masked** reference (`XXXXX####X`) → checklist recalculates.
   - **Report:** Generate & open real **A4 English Business Report PDF** (9 sections, funding gap, disclaimer, zero identity numbers).
   - **Guidance:** Open **Udyam Registration** → inspect prefilled vs. missing items → play **Marathi** full instructions via **Sarvam TTS** (Stop / Replay) → open unofficial reference sheet PDF & official portal link (`udyamregistration.gov.in`).
6. **Return & Close (10s):** Tap **Back to Capital scheme** and note persistence across restarts and zero local computer dependency.

---

## 4. Actual Automated Test & Build Results
- **Backend focused regression suite** (`test_deployment.py`, `test_foundation.py`, `test_document_ocr.py`, `test_business_report.py`, `test_guidance.py`): **26 passed** (1 existing Starlette/httpx deprecation warning).
- **Full backend suite (DOC-05):** **160 / 160 passed** (159 in initial run + OpenAPI contract test after regenerating `contracts/openapi.json`).
- **Local container E2E (Podman `ankur-backend:dep01`, 419 MB, DEP-01):** **PASS** — `/health`, auth, Co-Founder, Network (40 directory profiles), Capital (6 schemes), Checklist, real Tesseract OCR (`eng`, `hin`, `mar`), WeasyPrint Business Report PDF (53 KB), Guidance Sheet PDF with Noto Devanagari fonts (34 KB), zero `.env` in image, persistence across container restart.
- **Mobile tests (`npm --prefix mobile test`):** **84 / 84 passed** (includes secret/ngrok/localhost source scan & HTTPS enforcement).
- **TypeScript (`tsc -p mobile/tsconfig.json --noEmit`):** **PASS**.
- **Expo config (`expo config --type public`):** **PASS** — SDK `58.0.0`, `name: Ankur`, `package: com.ankur.udyamsaathi`, permissions verified to include `CAMERA`, `INTERNET`, **`RECORD_AUDIO`**, `MODIFY_AUDIO_SETTINGS`.
- **Android Expo bundle (`expo export --platform android`):** **PASS** — 1,218 modules, 3.1 MB Hermes `.hbc`, all 4 Ankur assets bundled, zero `GEMINI_API_KEY` / `SARVAM_API_KEY` / `GROQ_API_KEY` / `AIza…` secrets in bundle.
- **Demo landing page (`demo-site/`):** **PASS** — JS syntax, asset paths, empty-link hiding, and `https://`-only link validation.
- **Git secret audit:** **PASS** — zero `.env`, `.local/`, `*.sqlite3*`, or password files tracked in Git.
- **Physical-device tests on standalone APK & hosted Railway URL:** **Pending your confirmation** (not claimed as passed).

---

## 5. Known Limitations
- **Android-only APK:** iOS judges cannot sideload `.apk` — share a 90s screen-recorded demo video alongside the APK link on `demo-site/`.
- **Single-replica SQLite:** Railway volume must keep `numReplicas: 1` (WAL mode).
- **In-memory rate limiter:** Resets on container restart (`AI_RATE_LIMIT_PER_HOUR=60`, `VOICE_RATE_LIMIT_PER_HOUR=60`, `OCR_RATE_LIMIT_PER_HOUR=30` per authenticated user).
- **Local `mobile/.env.local`:** Still holds the dev origin until you update it; EAS preview APK reads `EXPO_PUBLIC_API_URL` from `mobile/eas.json` (which must be updated with your live Railway URL before building).
- **Synthetic demo only:** OCR requires `DEMO`/`SAMPLE`/`SYNTHETIC`/`SPECIMEN`/`DUMMY`/`नमुना`/`नमूना` markers; no DigiLocker, OTP filing, government submission, or bank integration.
- **No paid API/plan changes:** `ALLOW_PAID_API` must remain `false` (Gemini & Sarvam work normally on free tiers via env vars).
- **Existing harmless warnings:** 1 `StarletteDeprecationWarning` in backend pytest; pre-existing ESLint warnings in legacy `mobile/tests/{api,network*,recording}.mjs`.

---

## 6. Hosting Costs & Service Dependencies
- **Railway (Backend + SQLite Volume):**
  - *Free Trial / Free Plan:* **$0** ($5 credit; 512 MB RAM / 0.5 GB volume; sleeps after ~5–10 min idle — mobile client now waits up to 45s on `/health` to handle wake-up).
  - *Hobby Plan (recommended for judging):* **$5/month base** (includes $5 credit; ~$3–$8/mo typical low-traffic usage at $10/GB-mo RAM, $20/vCPU-mo active CPU, $0.15/GB-mo volume, $0.05/GB egress; no sleep).
- **Expo EAS Build (APK):** **$0** free tier (queue ~5–20 min per build).
- **GitHub Pages / Vercel (Landing Page):** **$0** free static hosting.
- **External AI APIs (non-sensitive payloads only, server-side keys):**
  - Google **Gemini** (`gemini-3.5-flash-lite`) — conversation, assessment explanation, roadmap, optional report narrative (deterministic fallback when unavailable/quota hit).
  - **Sarvam AI** (`saaras:v4` STT, `bulbul:v3` TTS) — voice input & audio playback (text fallback when unavailable/quota hit).
- **Zero local computer required** once Railway + EAS APK + `demo-site/` are deployed.

---

## 7. Exact Manual Execution Order (Do Once to Go Live)
1. **Commit & push everything prepared in DEP-02..DEP-06:**
   ```bash
   git add backend/railway.json backend/scripts/verify_deployment.py mobile/app.json mobile/eas.json mobile/.env.example mobile/src/services/api.ts mobile/src/services/authCopy.ts mobile/tests/config.mjs demo-site/ SUBMISSION_SUMMARY.md
   git commit -m "Complete DEP-02..DEP-06 deployment prep, EAS APK config, and demo landing page"
   git push origin main
   ```
2. **Deploy backend on Railway** (`Root Directory: backend`, Volume mounted at `/data`, `SQLITE_DB_PATH=/data/demo.sqlite3`, required flags `APP_ENV=demo`, `DEMO_SYNTHETIC_ONLY=true`, `ALLOW_REAL_ID_UPLOADS=false`, `ALLOW_PAID_API=false`, secrets `GEMINI_API_KEY`, `SARVAM_API_KEY`, optional `DEMO_*_E164`, **Generate Domain**). *Add `RAILWAY_RUN_UID=0` if `/data` shows permission denied.*
3. **Verify live backend + restart persistence:**
   ```bash
   cd backend
   .venv/bin/python scripts/verify_deployment.py https://<your-railway-domain> --test-ai
   # Click Restart in Railway, wait for healthy, then:
   .venv/bin/python scripts/verify_deployment.py https://<your-railway-domain> --check-persistence
   ```
4. **Build standalone Android APK:**
   - Put `https://<your-railway-domain>` into `mobile/eas.json` (`build.preview.env.EXPO_PUBLIC_API_URL`) and commit/push (or set in EAS env vars).
   - Run:
     ```bash
     npm install -g eas-cli
     eas login
     cd mobile
     eas build --platform android --profile preview
     ```
5. **Update `demo-site/config.js` & publish landing page:**
   - Paste real `apkUrl`, `backendHealthUrl` (`https://<domain>/health`), optional `demoVideoUrl`, and optional fictional specimen paths (`panSpecimenUrl`, `aadhaarSpecimenUrl` — drop files into `demo-site/assets/`).
   - Push and deploy `demo-site/` on **GitHub Pages** or **Vercel** (Root Directory: `demo-site`, no build command).
6. **Final phone smoke test on the installed APK** (without Expo Go/Metro/laptop): icon & splash, signup, Co-Founder voice/Gemini/Sarvam, Network, Capital → Prepare Documents, fictional specimen OCR, Business Report PDF open/share, Udyam Marathi TTS, Back to Capital scheme, restart persistence, and account isolation.
