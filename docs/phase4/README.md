# Phase 4 · My Docs

Use synthetic samples only. This checks extraction and human review. It does not authenticate identity, submit applications or grant approval.

## Run

Use Node 24, npm, Expo Go for SDK 58 or a rebuilt development client, and a phone with a PDF viewer. Backend needs Python (project target 3.11), Pango, a Marathi font with ₹ support, and Tesseract with eng and mar. On macOS run `brew install pango tesseract tesseract-lang` and set `export DYLD_FALLBACK_LIBRARY_PATH="$(brew --prefix)/lib"` in the backend shell. Check `tesseract --list-langs` and `fc-list :lang=mr`. Install Noto Sans Devanagari if needed.

From repo root in terminal 1, use a separate rehearsal database. Save Sunita's password locally on first seed. Re-seeding preserves existing data.

```sh
cd backend
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.lock
export DEMO_DB_NAME=phase4.sqlite3
python -m app.seed
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Use the team's private HTTPS proxy to this server. In terminal 2 replace the example with its origin. Keep credentials out of Expo variables.

```sh
cd mobile
npm ci
EXPO_PUBLIC_API_URL=https://your-private-host.example npm start -- --lan --clear
```

Scan Expo QR on trusted Wi-Fi. Sign in as Sunita under Co-Founder. Without the API URL only device checks and the sample PDF are available in My Docs.

## Demo checklist

- Confirm Papad and ₹65 per packet in Co-Founder. Confirm the business scenario with ₹25 materials, ₹8 packaging, ₹10 labour, ₹9 other variable costs, 300 packets and ₹1,500 fixed costs. An unsaved preview does not change the PDF.
- Previously scanned samples — before presenting, copy these PNGs to the phone and import each once via My Docs → select type → Choose image → Use demo sample. Confirm [Aadhaar](aadhaar.png) with 9012, [utility](utility.png) with optional Pune and [quotation](quotation.png) with ₹10,000. The server needs an unmasked number for automatic Aadhaar extraction. Keep the sample masked and manually enter only the visible four digits.
- Live sample — show [PAN](pan.png) on another screen. Select PAN → Take photo → Use demo sample. Frame the DEMO marker and all text. Expect XXXXX1234X. Correct only the four digits if needed. Try Review later, refresh, resume and confirm. Reopening My Docs should show saved confirmations. Each rescan creates a separate record.
- Android → Open PDF. On iOS use Save / share PDF to preview or save to Files. Check the review label, ₹65.00, ₹13 contribution, assumptions, masked references, quotation, registration checklist and Marathi text. Each action generates a fresh authenticated pack. Saved or shared copies remain outside the app.
- Change and confirm price to ₹50. Regenerate and check ₹50.00. Restore ₹65 for the demo. Verify camera denial, picker cancellation, missing DEMO marker rejection, disconnected API and pending scans excluded from confirmed rows. Check both languages.
- Only the selected type and available extracted fields are reviewed. The backend checks the demo marker, not whether the image matches the chosen type. Supplier and city are manual. The current PDF service supplies masked references and quote totals, not city, supplier, individual costs or capital results.

## Automated checks

From mobile run `npm test`, `npx tsc --noEmit`, `npm run lint` and `npx expo export --platform android --platform ios`. In the activated backend shell run `python -m pytest -q`. Phone checks above exercise native permissions, camera, file handoff and sharing.
