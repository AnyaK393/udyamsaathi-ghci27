
# 🌱 UdyamSaathi

### Speak your idea. Build your business.

**A vernacular, voice-first AI co-founder for India's underserved entrepreneurs.**

> **Current recovery build:** The FastAPI and Expo code now share the Network contract, and founder, supplier and mentor demo roles can sign in. Financial calculations, synthetic local OCR and PDF creation are implemented. Live transcription and Gemini extraction require the configured providers; native recording, camera, PDF viewing and WhatsApp handoff still need a connected phone and a running private HTTPS tunnel. See [current limitations](docs/v2-known-limitations.md) and the [demo runbook](docs/v2-demo-runbook.md). The feature lists below describe the product direction, not a claim that every item has passed device testing.

![Status](https://img.shields.io/badge/Status-Prototype%20Development-orange)
![Python](https://img.shields.io/badge/Python-FastAPI-blue)
![React Native](https://img.shields.io/badge/React%20Native-Expo-black)
![GenAI](https://img.shields.io/badge/Powered%20by-GenAI-purple)
![Languages](https://img.shields.io/badge/Languages-Marathi%20%7C%20Hindi%20%7C%20English-green)

Built for **GHCI 27 — Founder's Edge: GenAI for Equitable Entrepreneurship**

*Human-Centered AI: Solving for Scale, Solving for All.*

---

## Overview

UdyamSaathi is a mobile-first, multilingual AI-powered entrepreneurial assistant designed to bridge the gap between having a business idea and successfully starting a business.

Millions of aspiring entrepreneurs in India possess valuable skills but lack access to business mentorship, financial literacy, formal capital, digital tools and documentation assistance.

UdyamSaathi aims to make these resources accessible through something familiar and intuitive — a conversation in one's own language.

Our approach is built around three simple principles:

### Speak → Structure → Act

- **Speak:** Express business ideas, challenges and ambitions through natural voice conversations.
- **Structure:** Convert conversations into actionable business insights, financial calculations and personalized recommendations.
- **Act:** Discover funding opportunities, prepare essential documents and connect with relevant business partners.

---

## Problem Statement

First-time entrepreneurs, particularly women and individuals from rural and semi-urban communities, face several barriers:

- Limited access to affordable business mentorship.
- Language and digital literacy barriers.
- Difficulty understanding pricing, profitability and business viability.
- Limited awareness of government schemes and alternative funding opportunities.
- Complex documentation and registration procedures.
- Lack of trusted supplier and mentor networks.

Existing solutions often address these problems independently, requiring users to navigate multiple platforms, understand technical terminology and complete complicated forms.

UdyamSaathi brings these capabilities together into one accessible entrepreneurial journey.

---

## Proposed Solution

UdyamSaathi acts as a personalized AI co-founder that understands a founder's business context, remembers confirmed information and guides them from ideation to business readiness.

The platform combines generative AI, multilingual speech processing, deterministic financial calculations, retrieval-augmented generation and privacy-aware document processing.

Unlike a conventional chatbot, UdyamSaathi focuses on generating actionable outcomes rather than simply providing information.

---

## Product scope

### 1. Vernacular AI Co-Founder

- Voice-first interaction in Marathi, Hindi and English.
- Natural language understanding of business ideas.
- Persistent, structured founder memory.
- Business viability and unit economics analysis.
- Pricing, contribution margin and break-even calculations.
- Personalized recommendations.
- Three actionable next steps.
- Spoken AI responses.

### 2. Intelligent Capital Discovery

- Personalized government scheme matching.
- Deterministic eligibility assessment.
- Official-source-backed explanations using RAG.
- Scheme availability and verification timestamps.
- Low-capital business launch strategies.
- Pre-order and customer advance calculators.
- Transparent funding recommendations without guaranteeing approval.

### 3. Intelligent Documentation

- Aadhaar, PAN, utility bill and equipment quotation scanning.
- Local OCR for sensitive identity documents.
- Identification number masking and data minimization.
- Human confirmation of extracted information.
- Personalized registration and KYC readiness checklists.
- AI-assisted Detailed Project Report (DPR) generation.
- Downloadable Founder Readiness Pack.
- Native document sharing through WhatsApp.

### 4. Consensual Business Networking

- Discover relevant suppliers and mentors.
- Match based on business category, location and language.
- Send connection requests.
- Receive acceptance or rejection notifications.
- Exchange contact details only after mutual consent.
- Continue conversations through WhatsApp.

The platform facilitates introductions without requiring an internal messaging system.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Mobile Application | React Native, Expo |
| Frontend Language | TypeScript |
| Navigation | Expo Router |
| Backend | Python, FastAPI |
| Database | SQLite, SQLAlchemy |
| Generative AI | Google Gemini Flash |
| Speech-to-Text | Groq Whisper Large V3 Turbo |
| Text-to-Speech | Edge TTS |
| Multilingual Embeddings | multilingual-e5-small |
| Vector Database | ChromaDB |
| Knowledge Retrieval | Retrieval-Augmented Generation |
| Local OCR | Tesseract, pytesseract |
| Image Processing | Pillow |
| Financial Calculations | Python Decimal |
| Scheme Matching | Python Rule Engine |
| Data Validation | Pydantic |
| PDF Generation | Jinja2, WeasyPrint |
| External Communication | WhatsApp Deep Links |
| Version Control | Git, GitHub |

Model identifiers, dependency versions and provider configurations are maintained separately and must be verified before deployment.

---

## System Architecture

```mermaid
flowchart TD
    A[React Native Mobile App] --> B[FastAPI Backend]

    B --> C[Speech Processing]
    B --> D[Document Processing]
    B --> E[Business Networking]

    C --> F[Whisper ASR]
    F --> G[Gemini AI Orchestrator]

    G --> H[Financial Calculation Engine]
    G --> I[Scheme Rule Engine]
    G --> J[Multilingual RAG]

    J --> K[ChromaDB]
    K --> L[Official Knowledge Sources]

    D --> M[Local OCR]
    M --> N[PII Masking and Validation]

    H --> O[Founder Memory]
    I --> O
    G --> O
    N --> O

    O --> P[SQLite Database]
    O --> Q[DPR PDF Generator]
    O --> R[Vernacular TTS]

    Q --> A
    R --> A

    E --> S[Mutual Consent]
    S --> T[WhatsApp Connection]
```

The architecture follows a modular, API-first approach, enabling future integration with WhatsApp bots, NGOs, self-help groups and incubation platforms.

---

## AI and ML Components

| Model / Component | Purpose |
|---|---|
| Gemini Flash | Reasoning, structured extraction and personalized guidance |
| Whisper Large V3 Turbo | Multilingual speech recognition |
| multilingual-e5-small | Cross-lingual semantic retrieval |
| Edge TTS | Vernacular speech synthesis |
| Tesseract OCR | Local document text extraction |
| Python Rule Engine | Explainable scheme eligibility assessment |
| Python Decimal Engine | Reliable financial calculations |

Generative AI is used for understanding, reasoning and communication, while deterministic systems handle financial calculations and eligibility rules.

This separation reduces hallucinations and improves reliability.

---

## Knowledge and Data Sources

UdyamSaathi uses a curated knowledge base sourced from official government portals and verified scheme documentation.

- [Ministry of MSME](https://msme.gov.in/)
- [Udyam Registration](https://udyamregistration.gov.in/)
- [MUDRA](https://www.mudra.org.in/)
- [PMEGP](https://www.kviconline.gov.in/pmegpeportal/)
- [PM Vishwakarma](https://pmvishwakarma.gov.in/)
- [Stand-Up India](https://www.standupmitra.in/)
- [FSSAI FoSCoS](https://foscos.fssai.gov.in/)
- [Maharashtra Aaple Sarkar](https://aaplesarkar.mahaonline.gov.in/)

Knowledge records include source references, verification timestamps and applicable eligibility conditions.

Scheme availability is assessed separately from preliminary eligibility. Unverified or unavailable schemes are explicitly identified.

---

## Privacy, Security and Responsible AI

UdyamSaathi follows a privacy-conscious, human-centered design approach.

The prototype is designed around the following safeguards:

- Sensitive identity documents are processed locally rather than through external generative AI APIs.
- Aadhaar and PAN identifiers are masked before persistence.
- Raw identity documents are not retained in application logs or permanent storage.
- Only synthetic or redacted documents are used during prototype demonstrations.
- Extracted information requires user confirmation.
- Financial calculations are performed deterministically.
- Government scheme recommendations reference official sources.
- Contact information is shared only after mutual consent.
- API credentials remain on the backend.
- AI-generated documents are clearly identified as drafts.

UdyamSaathi does not replace banks, chartered accountants, government authorities or official identity verification services.

---

## Accessibility and Inclusion

The application is designed to reduce barriers associated with language, literacy, income and ability.

- Voice-first navigation.
- Multilingual interaction.
- Spoken explanations and instructions.
- Text alternatives to voice input.
- Screen-reader-compatible interface.
- Large touch targets.
- High-contrast visual components.
- Minimal and intuitive navigation.
- Lightweight mobile architecture.

---

## Project Structure

```text
udyamsaathi-ghci27/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── db.py
│   │   ├── schemas.py
│   │   ├── security.py
│   │   ├── seed.py
│   │   ├── voice.py
│   │   ├── business.py
│   │   ├── capital.py
│   │   ├── documents.py
│   │   └── network.py
│   ├── knowledge/
│   ├── tests/
│   ├── .env.example
│   ├── requirements.in
│   ├── requirements.lock
│   └── README.md
├── mobile/
│   ├── src/
│   │   ├── app/
│   │   └── services/
│   ├── assets/
│   ├── tests/
│   └── package.json
├── contracts/
│   ├── openapi.json
│   └── phase-examples.json
├── docs/
│   ├── evaluation.csv
│   ├── rights_register.csv
│   ├── phase6-backend-checks.md
│   └── submission-handoff.md
├── .gitignore
└── README.md
```

---

## Getting Started

### Prerequisites

- Node.js
- Python 3.11+
- Git
- Expo Go or a compatible Android emulator
- Tesseract OCR (`eng`, `mar`, `hin`) and WeasyPrint system dependencies
- Optional: Gemini API key, Groq API key, and two team-controlled WhatsApp test numbers (backend-only `.env`)

### Clone the Repository

```bash
git clone https://github.com/AnyaK393/udyamsaathi-ghci27.git
cd udyamsaathi-ghci27
```

### Backend Setup

```bash
cd backend
python3.11 -m venv .venv
```

Activate the virtual environment.

**macOS / Linux**

```bash
source .venv/bin/activate
```

**Windows**

```bash
.venv\Scripts\activate
```

Install dependencies:

```bash
python -m pip install -r requirements.lock
```

Optionally copy `backend/.env.example` to `backend/.env` for live provider or WhatsApp handoff checks (defaults work offline with labeled fixtures):

```env
APP_ENV=demo
DEMO_SYNTHETIC_ONLY=true
ALLOW_REAL_ID_UPLOADS=false
ALLOW_PAID_API=false
DEMO_DB_NAME=demo.sqlite3
GROQ_API_KEY=
GEMINI_API_KEY=
DEMO_FOUNDER_E164=
DEMO_SUPPLIER_E164=
DEMO_MENTOR_E164=
```

Seed the synthetic demo database (`sunita`, `mentor_demo` and `supplier` use `demo123`):

```bash
python -m app.seed
```

Start the backend:

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Run backend tests:

```bash
python -m pytest -q
```

FastAPI documentation:

```text
http://127.0.0.1:8000/docs
```

### Mobile Application Setup

Open a separate terminal:

```bash
cd mobile
npm install
EXPO_PUBLIC_API_URL=https://<your-private-https-backend> npx expo start
```

Omit `EXPO_PUBLIC_API_URL` to run the offline fixture preview. For physical-device live testing, start FastAPI and a private HTTPS ngrok tunnel, set `EXPO_PUBLIC_API_URL` to that tunnel's origin, restart Expo, and confirm `<origin>/health` returns `ready` before signing in. A saved ngrok origin may return 404 after the tunnel restarts. The mobile client enforces HTTPS. Run mobile checks with `npm test`, `npx tsc --noEmit`, `npm run lint` and `npx expo export --platform android`.

Recovery documents: [audit](docs/v2-recovery-audit.md) · [implementation](docs/v2-implementation-plan.md) · [design](docs/v2-design-system.md) · [flows](docs/v2-user-flows.md) · [AI](docs/v2-ai-architecture.md) · [demo](docs/v2-demo-runbook.md).

Never commit `.env` files, phone numbers, demo passwords, or API credentials to GitHub.

---

## Demo Scenario

Meet Sunita, an aspiring entrepreneur from rural Maharashtra who wants to start a homemade papad business with ₹20,000 in savings.

Through UdyamSaathi, she can:

1. Explain her business idea in Marathi.
2. Identify pricing mistakes and understand production costs.
3. Receive a personalized business action plan.
4. Discover relevant funding and low-capital alternatives.
5. Scan supporting documents securely.
6. Generate a Founder Readiness Pack.
7. Connect with a supplier through mutual consent and WhatsApp.

The demonstration illustrates how a simple voice conversation can become a structured entrepreneurial journey.

---

## Development Roadmap

| Phase | Deliverable |
|---|---|
| Phase 0 | Repository setup and shared API contracts |
| Phase 1 | Voice AI pipeline and founder memory |
| Phase 2 | Business viability and action planning |
| Phase 3 | Capital discovery and multilingual RAG |
| Phase 4 | Secure OCR and DPR generation |
| Phase 5 | Consensual networking and WhatsApp |
| Phase 6 | Integration, evaluation and demo preparation |

Detailed implementation instructions, acceptance criteria and rollback checkpoints are maintained in the project documentation.

---

## Future Scope

- Conversational WhatsApp AI bot.
- Scam detection and fraud awareness.
- Expanded mentor and supplier networks.
- Shared raw-material purchasing pools.
- AI-generated digital storefronts.
- DigiLocker and authorized e-KYC integration.
- Additional regional languages.
- Offline-first AI capabilities.
- Integration with NGOs, SHGs and incubation centres.
- PostgreSQL and pgvector-based production infrastructure.

---

## Expected Impact

UdyamSaathi aims to:

- Reduce barriers to entrepreneurship.
- Improve financial and business literacy.
- Increase awareness of formal funding opportunities.
- Reduce documentation complexity.
- Enable informed business decisions.
- Strengthen women's economic participation.
- Make entrepreneurial assistance accessible regardless of language or digital literacy.

---

## Team

| Member | Role |
|---|---|
| **Ananya** | Mobile Product, Frontend & Integration Lead |
| **Anushka** | Backend, GenAI & System Architecture Lead |

Developed collaboratively for GHCI 27.

---

## Project Status

🚧 **Currently under active prototype development.**

This repository contains a hackathon prototype and is not intended for production financial, legal or identity verification use.

Features described in this README represent the intended prototype scope and development roadmap.

---

## Licensing

Third-party libraries, AI models, APIs and datasets remain subject to their respective licenses and provider terms.

Project licensing and third-party usage disclosures will be finalized before public distribution.

---

## Our Vision

Entrepreneurship should not be limited by language, literacy, geography or access to professional guidance.

UdyamSaathi aims to make intelligent entrepreneurial assistance accessible to everyone.

### Because every founder deserves a co-founder.

**Speak. Structure. Act.**

Made with ❤️ for an inclusive entrepreneurial future.
