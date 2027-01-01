# 🌱 Ankur (अंकुर)

### Speak your idea. Build your business.

**A vernacular, voice-first AI co-founder for India's underserved entrepreneurs.**

*(Formerly prototyped as UdyamSaathi — internal package/API identifiers retain `udyamsaathi` for compatibility.)*

[![Live Demo Site](https://img.shields.io/badge/Live%20Demo%20Site-Open-914A36?style=for-the-badge)](https://anyak393.github.io/udyamsaathi-ghci27/)
[![Download Android APK](https://img.shields.io/badge/Android%20APK-Download-66754C?style=for-the-badge)](https://expo.dev/artifacts/eas/kW_8nTlCW2bFJ2RavIqfmaSMcec46y7l_dPVeerBegc.apk)
[![Backend Status](https://img.shields.io/badge/Hosted%20API-Live-C68B52?style=for-the-badge)](https://udyamsaathi-ghci27-production.up.railway.app/health)

![Languages](https://img.shields.io/badge/Languages-Marathi%20%7C%20Hindi%20%7C%20English-green)
![Mobile](https://img.shields.io/badge/Mobile-React%20Native%20%7C%20Expo%2058-black)
![Backend](https://img.shields.io/badge/Backend-FastAPI%20%7C%20SQLite-blue)
![AI](https://img.shields.io/badge/AI-Gemini%20%7C%20Sarvam%20AI-purple)

Built for **GHCI 27 — Founder's Edge: GenAI for Equitable Entrepreneurship**

*Human-Centered AI: Solving for Scale, Solving for All.*

---

## Try Ankur (No Setup Required)

| Resource | Link | Notes |
|---|---|---|
| **Public Demo Site** | [anyak393.github.io/udyamsaathi-ghci27](https://anyak393.github.io/udyamsaathi-ghci27/) | Single shareable judge page: install guide, fictional OCR specimens, and demo journey |
| **Standalone Android APK** | [Download APK (EAS Build)](https://expo.dev/artifacts/eas/kW_8nTlCW2bFJ2RavIqfmaSMcec46y7l_dPVeerBegc.apk) | Install directly on Android — no Expo Go, Metro, or laptop required *(EAS artifact link expires `2027-01-15`)* |
| **Hosted Backend API** | [Health Check](https://udyamsaathi-ghci27-production.up.railway.app/health) | FastAPI container on Railway with persistent SQLite volume *(first request after idle may take ~30s)* |

### Reviewer Access
- **Preferred (isolated):** Open **Ankur** → choose **मराठी / हिन्दी / English** → pick **Founder**, **Mentor**, or **Supplier** → tap **Sign Up** for a fresh isolated account.
- **Seeded demo accounts:**
  - Founder: `sunita` / `demo123` *(pickle/food business journey)*
  - Supplier: `supplier` / `demo123`
  - Mentor: `mentor_demo` / `demo123`
- **Privacy reminder:** Use only the clearly marked fictional `DEMO` / `SPECIMEN` Aadhaar and PAN images provided on the [demo site](https://anyak393.github.io/udyamsaathi-ghci27/) — never upload real identity cards.

---

## Overview

Ankur is a mobile-first, multilingual AI entrepreneurial assistant designed to bridge the gap between having a business idea and becoming business-ready.

Millions of aspiring entrepreneurs in India — especially women and founders in rural and semi-urban communities — possess valuable skills but face barriers around language, financial literacy, formal capital, documentation, and trusted networks.

### Speak → Structure → Act

- **Speak:** Describe your business idea naturally by voice or text in Marathi, Hindi, or English.
- **Structure:** Turn conversations into confirmed founder memory, deterministic unit economics, and a personalized action roadmap.
- **Act:** Match with government schemes, scan supporting documents locally, generate an A4 Business Report PDF, follow registration guidance, and connect with mentors or suppliers through mutual consent.

---

## What's Inside (4 Integrated Tabs)

### 1. Co-Founder (Voice-First AI)
- Voice and text conversation in **Marathi, Hindi, and English** via **Sarvam AI** (`saaras:v4` STT, `bulbul:v3` TTS) and **Google Gemini** (`gemini-3.5-flash-lite`).
- Persistent, founder-confirmed business memory.
- Deterministic **Business Assessment** (unit contribution margin, monthly profit/loss, break-even) powered by Python `Decimal` — never hallucinated by the LLM.
- Grounded **Roadmap** with 3 milestones and 3 immediate actions, plus spoken playback.

### 2. Network (Mutual-Consent Introductions)
- Discover **Mentors** and **Suppliers** with strict category, city, and language filters.
- Send introduction requests with explicit consent.
- Recipient **Accept / Decline** workflow.
- **WhatsApp deep-link handoff** unlocked only after mutual consent.

### 3. Capital (Scheme Discovery & Eligibility)
- Personalized government scheme matching (**PM MUDRA**, **PMEGP**, **PM Vishwakarma**, **Stand-Up India**, etc.) with official portal links.
- Deterministic rule-based preliminary eligibility assessment.
- One-tap **Prepare Documents** handoff that passes the selected scheme directly into **My Docs**.

### 4. My Docs (OCR, Business Report & Registration Guidance)
- **Scheme-Specific Checklist:** Persistent readiness tracking linked to the selected Capital scheme, with **Back to Capital scheme** navigation.
- **Local Aadhaar / PAN OCR:** Camera capture or gallery upload processed locally via **Tesseract** (`eng`, `hin`, `mar`). Original images are deleted after extraction, only masked references are saved, and sensitive identity fields are never sent to Gemini.
- **A4 Business Report PDF:** 9-section English project report generated with **Jinja2 + WeasyPrint** using real founder and financial data, clearly labelled as an AI-assisted draft (with preview, download, native sharing, and localized explanation).
- **Registration Guidance:** Step-by-step guidance for **Udyam Registration**, **Maharashtra Shop Act**, and **Business Current Account Opening**, with prefilled vs. missing details, downloadable unofficial reference sheets, official links, and full-text **Sarvam TTS** playback.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Mobile App | React Native, Expo SDK 58, TypeScript, Expo Router |
| Backend API | Python 3.12, FastAPI, Pydantic, SQLite (WAL) |
| Generative AI | Google Gemini (`gemini-3.5-flash-lite`) |
| Speech-to-Text | Sarvam AI (`saaras:v4`) |
| Text-to-Speech | Sarvam AI (`bulbul:v3`) |
| Local OCR | Tesseract (`eng`, `hin`, `mar`), `pytesseract`, Pillow |
| Deterministic Logic | Python `Decimal` financial engine & Python rule engine |
| PDF Generation | Jinja2, WeasyPrint, Noto Sans/Serif Devanagari fonts |
| Networking Handoff | Consent-gated WhatsApp deep links |
| Deployment | Docker (Railway HTTPS + persistent volume), Expo EAS Build (APK), GitHub Pages |

---

## System Architecture

```mermaid
flowchart TD
    A["Ankur Mobile App (Expo / Android APK)"] --> B["FastAPI Backend (Railway HTTPS)"]

    B --> C["Sarvam AI STT / TTS"]
    B --> D["Local Tesseract OCR (eng / hin / mar)"]
    B --> E["Consent-Gated Network"]

    C --> F["Gemini AI Orchestrator"]
    F --> G["Deterministic Financial Engine"]
    F --> H["Scheme Rule Engine"]

    G --> I["Founder Memory (SQLite Volume)"]
    H --> I
    F --> I
    D -->|"Masked refs only (image deleted)"| I

    I --> J["WeasyPrint A4 PDF & Reference Sheets"]
    I --> B
    J --> A
    E -->|"Mutual consent"| K["WhatsApp Deep Link"]
```

---

## Knowledge and Official Sources

- [Ministry of MSME](https://msme.gov.in/)
- [Udyam Registration](https://udyamregistration.gov.in/)
- [MUDRA](https://www.mudra.org.in/)
- [PMEGP](https://www.kviconline.gov.in/pmegpeportal/)
- [PM Vishwakarma](https://pmvishwakarma.gov.in/)
- [Stand-Up India](https://www.standupmitra.in/)
- [FSSAI FoSCoS](https://foscos.fssai.gov.in/)
- [Maharashtra Aaple Sarkar](https://aaplesarkar.mahaonline.gov.in/)

---

## Privacy, Security & Responsible AI

- **Local-only OCR:** Identity images are processed locally with Tesseract and deleted after extraction; full Aadhaar/PAN numbers are never stored, logged, or sent to Gemini.
- **Synthetic demo guardrails:** OCR accepts clearly marked fictional `DEMO` / `SPECIMEN` images only.
- **Human-in-the-loop:** Extracted fields require founder review and confirmation; founder data is isolated per authenticated account.
- **No hallucinations in math:** Financials use Python `Decimal` and scheme checks use deterministic rules; missing facts are shown honestly.
- **Transparent labels:** Generated PDFs and reference sheets are explicitly labelled as AI-assisted drafts / unofficial preparation sheets — not certified statements, government certificates, or guaranteed loan approvals.
- **Server-side keys & limits:** API keys never leave the backend, and authenticated per-user rate limits protect public demo quotas.

---

## Project Structure

```text
udyamsaathi-ghci27/
├── backend/              # FastAPI app, Dockerfile, railway.json, OCR, PDF, AI, tests
├── mobile/               # Expo 58 React Native app, eas.json, Ankur branding, tests
├── demo-site/            # Static GHCI 27 landing page (deployed to GitHub Pages)
├── contracts/            # Shared OpenAPI contract & examples
├── docs/                 # Project docs & runbooks
├── .github/workflows/    # GitHub Pages deployment workflow
├── ANKUR_PROJECT_GUIDE.md
├── SUBMISSION_SUMMARY.md
└── README.md
```

---

## Running Locally (Optional)

### Backend
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.lock
cp .env.example .env      # fill in GEMINI_API_KEY and SARVAM_API_KEY
python -m app.start       # initializes DB, seeds idempotently, starts Uvicorn
```
*(Requires system `tesseract` with `eng`/`hin`/`mar` packs and WeasyPrint dependencies, or build directly with `backend/Dockerfile`.)*

Required environment variables (never commit `.env`):
`APP_ENV=demo`, `DEMO_SYNTHETIC_ONLY=true`, `ALLOW_REAL_ID_UPLOADS=false`, `ALLOW_PAID_API=false`, `SQLITE_DB_PATH`, `GEMINI_API_KEY`, `SARVAM_API_KEY`.

### Mobile
```bash
cd mobile
npm install
cp .env.example .env.local   # set EXPO_PUBLIC_API_URL to your HTTPS backend origin
npx expo start
```

### Verification Commands
```bash
# Backend tests
cd backend && .venv/bin/python -m pytest -q

# Mobile tests & TypeScript
cd mobile && npm test && npx tsc --noEmit
```

---

## Team

| Member | Role |
|---|---|
| **Ananya** | Mobile Product, Frontend & Integration Lead |
| **Anushka** | Backend, GenAI & System Architecture Lead |

Developed collaboratively for **GHCI 27**.

---

## Prototype Notice

This repository is a hackathon prototype and is **not** intended for production financial, legal, banking, or government identity verification use.

---

### Because every founder deserves a co-founder.

**Speak. Structure. Act.**
