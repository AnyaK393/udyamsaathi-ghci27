# Phase 5 handoff for Ananya

Backend branch: `phase5`. Run `python -m app.seed` after updating the backend to add the synthetic directory. Existing Sunita/supplier passwords remain unchanged; the seed prints credentials for new demo accounts. The original `supplier` account is the controlled recipient for the two-device flow. Never commit phone numbers. The backend reads `DEMO_FOUNDER_E164` and `DEMO_SUPPLIER_E164` from `backend/.env` when provided privately.

All routes use bearer auth and return `mode:"live"`. No list, request, or notification response contains phone/email.

- `GET /api/v1/network/profiles` (founder): returns `{profiles:[{id,display_name,role,trade,city,pin,language,tag,demo:true}]}`. There are eight local supplier/mentor demo matches. Show them as synthetic.
- `PATCH /api/v1/network/me` with `{opted_in:true|false}` changes current listing/handoff consent. Opt-out revokes accepted introductions and closes pending ones; opting in again does not restore old links.
- `POST /api/v1/network/requests` (founder): `{recipient_id, purpose:"packaging_quote"|"supply_inquiry"|"mentor_guidance", consent_to_share_contact_on_accept:true}`. Returns a `PENDING` request. Repeat send returns the same pending request. Recipient gets a DB notification.
- `GET /api/v1/notifications`: `{notifications:[{id,intro_id,event,created_at}]}`. Poll while Network is visible or refresh manually.
- `GET /api/v1/network/requests`: `{requests:[...]}` for either account. Each request has `intro_id`, `other_profile` (public demo card), `purpose`, `status`, `can_handoff`, consent/version timestamps and a disclosure notice after acceptance.
- `POST /api/v1/network/requests/{intro_id}/decision` (recipient): `{decision:"ACCEPTED",consent_to_exchange_contact:true}` or `{decision:"DECLINED"}`. Only the recipient can decide. The consent explanation must say both numbers become available to the other party after accepting.
- `POST /api/v1/network/requests/{intro_id}/withdraw` (either party): cancels pending or revokes accepted request. Already disclosed external contact cannot be recalled.
- `GET /api/v1/network/requests/{intro_id}/whatsapp`: fetch only when `can_handoff` is true and the user taps the green button. Returns `{url:"https://wa.me/...",already_disclosed_warning}`. Open with `Linking.openURL`; never auto-send. A missing controlled number, opt-out, decline, expiry, cancellation or revocation denies a new link.

The current mobile API login hardcodes Sunita and rejects supplier role. The Phase 5 UI must add a supplier-session path to rehearse incoming requests on the second controlled device. A seed account is not a verified real-world partner. Do not claim WhatsApp chat works until both team-controlled numbers and physical devices are checked.
