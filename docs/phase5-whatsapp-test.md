# Test the Phase 5 WhatsApp handoff

Use two team-controlled WhatsApp accounts: Sunita's number in `DEMO_FOUNDER_E164` and the supplier's number in `DEMO_SUPPLIER_E164` inside `backend/.env`. Include `+91` before each 10-digit number. Keep `.env` uncommitted. Run `python -m app.seed` from `backend/` once; keep the existing `sunita` and `supplier` demo passwords. Before repeating this test, withdraw any earlier accepted request between these two accounts so the new request starts pending. Start the backend as described in `backend/README.md`.

## API check on the backend laptop

Run from `backend/`. These commands show statuses and IDs without printing either phone number. `jq` is required.

```bash
read -rs -p 'Sunita password: ' SUNITA_PASSWORD; echo
read -rs -p 'Supplier password: ' SUPPLIER_PASSWORD; echo
BASE=http://127.0.0.1:8000
SUN_TOKEN=$(curl -fsS "$BASE/api/v1/auth/login" -H 'Content-Type: application/json' -d "$(jq -nc --arg password "$SUNITA_PASSWORD" '{username:"sunita",password:$password}')" | jq -r .access_token)
SUP_TOKEN=$(curl -fsS "$BASE/api/v1/auth/login" -H 'Content-Type: application/json' -d "$(jq -nc --arg password "$SUPPLIER_PASSWORD" '{username:"supplier",password:$password}')" | jq -r .access_token)
SUP_ID=$(curl -fsS "$BASE/api/v1/network/profiles" -H "Authorization: Bearer $SUN_TOKEN" | jq -r '.profiles[] | select(.display_name=="Demo Packaging Supplier") | .id')
INTRO_ID=$(curl -fsS "$BASE/api/v1/network/requests" -H "Authorization: Bearer $SUN_TOKEN" -H 'Content-Type: application/json' -d "$(jq -nc --arg id "$SUP_ID" '{recipient_id:$id,purpose:"packaging_quote",consent_to_share_contact_on_accept:true}')" | jq -r .intro_id)
echo "Pending link HTTP: $(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/network/requests/$INTRO_ID/whatsapp" -H "Authorization: Bearer $SUN_TOKEN")"
curl -fsS "$BASE/api/v1/notifications" -H "Authorization: Bearer $SUP_TOKEN" | jq --arg id "$INTRO_ID" '.notifications[] | select(.intro_id==$id) | {event,intro_id}'
curl -fsS -X POST "$BASE/api/v1/network/requests/$INTRO_ID/decision" -H "Authorization: Bearer $SUP_TOKEN" -H 'Content-Type: application/json' -d '{"decision":"ACCEPTED","consent_to_exchange_contact":true}' | jq '{status,can_handoff}'
curl -fsS "$BASE/api/v1/network/requests/$INTRO_ID/whatsapp" -H "Authorization: Bearer $SUN_TOKEN" | jq -e '.url | startswith("https://wa.me/")'
curl -fsS -X POST "$BASE/api/v1/network/requests/$INTRO_ID/withdraw" -H "Authorization: Bearer $SUN_TOKEN" | jq '{status,can_handoff}'
echo "Revoked link HTTP: $(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/network/requests/$INTRO_ID/whatsapp" -H "Authorization: Bearer $SUP_TOKEN")"
```

Expected: pending link **403**; supplier receives `NEW_REQUEST`; acceptance returns `ACCEPTED` and `can_handoff: true`; the URL check prints `true`; withdrawal returns `REVOKED`; revoked link **403**. If `can_handoff` is false after acceptance, check that both `.env` values include `+91` and that both accounts remain opted in. For a fresh test after revocation, send a new request.

## Two-phone check after Ananya connects the Network UI

1. Sign in as Sunita on one controlled phone and `supplier` on the other through your private HTTPS backend. Both phones need WhatsApp for the actual chat check.
2. Sunita requests **Demo Packaging Supplier**. Before acceptance, neither phone should show an enabled Chat on WhatsApp action. Supplier refreshes Network and sees the request without either number.
3. Supplier reads the contact-sharing notice and accepts. Both phones should now show the action. Tap it on each phone; WhatsApp should open the other team's chat with a neutral draft message. **Do not press Send** unless both people want to send it.
4. Withdraw in the app, refresh both screens, and confirm a new handoff is denied. An already opened external chat or copied number cannot be recalled.

The current mobile app still needs Ananya's Phase 5 supplier login and Network UI work; the API check above can be done first. Never paste tokens, passwords, full links, or phone numbers into a bug report.
