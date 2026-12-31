# Test Network profiles and WhatsApp handoff

## Safe simulation

Use the existing founder login and the fictional mentor `demo_beauty_coach` or supplier `demo_boxes`. Both use `demo123` on a fresh demo seed. Select the correct role at login. Edit the profile, save and enable introductions. Refresh the founder directory and check the updated fields. Send a request and accept it from the recipient’s Requests tab. On either side open **Chat on WhatsApp · Simulation**, edit the draft and confirm. No external app should open. Disconnect, refresh and verify that the action disappears.

## Controlled live test


Use two team-controlled WhatsApp accounts: Sunita's number in `DEMO_FOUNDER_E164` and the supplier's number in `DEMO_SUPPLIER_E164` inside `backend/.env`. Include `+91` before each 10-digit number. Keep `.env` uncommitted. For an existing demo database use `python -m app.seed --network-only` from `backend/`; keep the existing `sunita` and `supplier` demo passwords. Before repeating this test, withdraw any earlier accepted request between these two accounts so the new request starts pending. Start the backend as described in `backend/README.md`.

## API check on the backend laptop

Run from `backend/`. These commands show statuses and IDs without printing either phone number. `jq` is required.

```bash
read -rs -p 'Sunita password: ' SUNITA_PASSWORD; echo
read -rs -p 'Supplier password: ' SUPPLIER_PASSWORD; echo
BASE=http://127.0.0.1:8000
SUN_TOKEN=$(curl -fsS "$BASE/api/v1/auth/login" -H 'Content-Type: application/json' -d "$(jq -nc --arg password "$SUNITA_PASSWORD" '{username:"sunita",password:$password}')" | jq -r .access_token)
SUP_TOKEN=$(curl -fsS "$BASE/api/v1/auth/login" -H 'Content-Type: application/json' -d "$(jq -nc --arg password "$SUPPLIER_PASSWORD" '{username:"supplier",password:$password}')" | jq -r .access_token)
SUP_ID=$(curl -fsS "$BASE/api/v1/network/profiles" -H "Authorization: Bearer $SUN_TOKEN" | jq -r '.directory[] | select(.display_name=="Mogra Packs") | .id')
INTRO_ID=$(curl -fsS "$BASE/api/v1/network/requests" -H "Authorization: Bearer $SUN_TOKEN" -H 'Content-Type: application/json' -d "$(jq -nc --arg id "$SUP_ID" '{recipient_id:$id,purpose:"packaging_quote",consent_to_share_contact_on_accept:true}')" | jq -r .intro_id)
echo "Pending link HTTP: $(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/network/requests/$INTRO_ID/whatsapp" -H "Authorization: Bearer $SUN_TOKEN")"
curl -fsS "$BASE/api/v1/notifications" -H "Authorization: Bearer $SUP_TOKEN" | jq --arg id "$INTRO_ID" '.notifications[] | select(.intro_id==$id) | {event,intro_id}'
curl -fsS -X POST "$BASE/api/v1/network/requests/$INTRO_ID/decision" -H "Authorization: Bearer $SUP_TOKEN" -H 'Content-Type: application/json' -d '{"decision":"ACCEPTED","consent_to_exchange_contact":true}' | jq '{status,can_handoff}'
curl -fsS "$BASE/api/v1/network/requests/$INTRO_ID/whatsapp" -H "Authorization: Bearer $SUN_TOKEN" | jq -e '.url | startswith("https://wa.me/")'
curl -fsS -X POST "$BASE/api/v1/network/requests/$INTRO_ID/withdraw" -H "Authorization: Bearer $SUN_TOKEN" | jq '{status,can_handoff}'
echo "Revoked link HTTP: $(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/v1/network/requests/$INTRO_ID/whatsapp" -H "Authorization: Bearer $SUP_TOKEN")"
```

Expected: pending link **403**; supplier receives `NEW_REQUEST`; acceptance returns `ACCEPTED` and `can_handoff: true`; the URL check prints `true`; withdrawal returns `REVOKED`; revoked link **403**. If `can_handoff` is false after acceptance, check that both `.env` values include `+91` and that both accounts remain opted in. For a fresh test after revocation, send a new request.

## Two-phone check

1. Use your private HTTPS backend. Sign in as `sunita` and `supplier` on two controlled phones with WhatsApp installed. To test a mentor, use `mentor_demo` with `DEMO_MENTOR_E164` instead of the supplier. Configure distinct approved numbers only.
2. Request **Mogra Packs** or the current saved business name. Confirm neither user has a chat action while pending. From Requests, review consent and accept.
3. Refresh both screens. Open **Chat on WhatsApp**, edit or clear the optional message, tick consent and confirm. Check the recipient and draft in WhatsApp. Exit without sending. Missing or invalid configuration should show simulation. If the app is missing, expect an installation hint.
4. Disconnect and refresh both screens. A new handoff must be denied. An external chat already opened or a copied number cannot be recalled.

Keep tokens, passwords, full links and phone numbers out of bug reports.
