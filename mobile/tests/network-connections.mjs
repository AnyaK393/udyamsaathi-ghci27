import test from "node:test";
import assert from "node:assert/strict";
import {
  ApiRequestError,
  connectionHistory,
  formatErrorTag,
  withRequestStatus,
  signIn,
  fixture,
} from "../src/services/api.ts";
import {
  filterOptions,
  filterDirectory,
  hasPrivateContactInfo,
  isPastRequest,
  matchesInboxFilter,
} from "../src/services/network.ts";

const supplier = {
  id: "boxes",
  role: "supplier",
  city: "Nashik",
  details: { industry: "packaging", small_order: true },
};
const mentor = {
  id: "coach",
  role: "mentor",
  city: "Kolhapur",
  details: { industry: "beauty" },
};
const profiles = [supplier, mentor];

test("supplier options come from supplier fields, including small-order availability", () => {
  assert.deepEqual(filterOptions(profiles, "supplier", "category"), [
    "packaging",
  ]);
  assert.deepEqual(filterOptions(profiles, "supplier", "city"), ["Nashik"]);
  assert.deepEqual(filterOptions(profiles, "mentor", "industry"), ["beauty"]);
  assert.deepEqual(
    filterDirectory(profiles, "supplier", "", {
      small: true,
      city: "नाशिक",
      category: "पैकेजिंग",
    }),
    [supplier],
  );
});

test("history retains closed requests; only pending and accepted lock new requests", () => {
  const rows = ["CANCELLED", "DECLINED", "REVOKED", "EXPIRED", "ACCEPTED"].map(
    (status, i) => ({ recipient_id: "boxes", intro_id: String(i), status }),
  );
  const history = connectionHistory(profiles, rows);
  assert.deepEqual(
    history.map((r) => r.status),
    ["withdrawn", "declined", "disconnected", "expired", "accepted"],
  );
  assert.equal(
    filterDirectory(history, "connections", "", { city: "Nashik" }).length,
    5,
  );
  assert.deepEqual(withRequestStatus(profiles, rows.slice(0, 4)), profiles);
  assert.equal(withRequestStatus(profiles, rows)[0].status, "accepted");
  assert.deepEqual(
    connectionHistory(
      [],
      [{ recipient_id: "boxes", other_profile: mentor, status: "PENDING" }],
    ),
    [],
  );
});

test("client submits reviewed text and binds removal to the state that was displayed", async (t) => {
  const calls = [];
  const sent = {
    mode: "live",
    intro_id: "i",
    recipient_id: "boxes",
    status: "PENDING",
    message: "लहान ऑर्डर",
  };
  const responses = [
    { status: "ready", synthetic_only: true },
    {
      role: "founder",
      mode: "live",
      token_type: "bearer",
      access_token: "test",
    },
    { ...fixture, mode: "live" },
    sent,
    { mode: "live", requests: [{ ...sent, direction: "outgoing" }] },
    { ...sent, status: "CANCELLED" },
    { ...sent, status: "REVOKED" },
    { mode: "live", requests: [{ ...sent, direction: "incoming" }] },
    Response.json({ error: { code: "UNAUTHENTICATED" } }, { status: 401 }),
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    const data = responses.shift();
    return data instanceof Response ? data : Response.json(data);
  });
  const client = await signIn("https://demo.invalid", "demo");
  await client.requestIntroduction("boxes", true, "supplier", "  लहान ऑर्डर ");
  assert.deepEqual(JSON.parse(calls[3][1].body), {
    recipient_id: "boxes",
    purpose: "supply_inquiry",
    consent_to_share_contact_on_accept: true,
    message: "लहान ऑर्डर",
  });
  assert.equal((await client.requests())[0].message, sent.message);
  await client.withdraw("i", "PENDING");
  await client.withdraw("i", "ACCEPTED");
  assert.match(calls[5][0], /withdraw\?expected_status=PENDING$/);
  assert.match(calls[6][0], /withdraw\?expected_status=ACCEPTED$/);
  await assert.rejects(client.requests(), /REQUESTS/);
  await assert.rejects(client.requests(), /UNAUTHENTICATED/);
});

test("mentor edits are visible in searches for every supported industry", () => {
  const item = {
    ...mentor,
    details: { ...mentor.details, industries: ["beauty", "retail"] },
  };
  assert.deepEqual(filterOptions([item], "mentor", "industry"), [
    "beauty",
    "retail",
  ]);
  assert.deepEqual(
    filterDirectory([item], "mentor", "खुदरा", { industry: "retail" }),
    [item],
  );
  assert.deepEqual(
    filterDirectory([item], "mentor", "", { industry: "food" }),
    [],
  );
});

import { prepareWhatsApp } from "../src/services/api.ts";

test("NET-04 only accepted, explicitly reviewed requests reach the authorization endpoint", async () => {
  const row = {
    status: "ACCEPTED",
    intro_id: "owned",
    can_handoff: true,
    handoff_mode: "live",
  };
  let calls = 0;
  const authorize = async (id) => {
    assert.equal(id, "owned");
    calls++;
    return "https://wa.me/15550100001?text=Hello";
  };
  for (const status of [
    "PENDING",
    "DECLINED",
    "EXPIRED",
    "CANCELLED",
    "REVOKED",
  ])
    await assert.rejects(
      prepareWhatsApp({ ...row, status }, "", true, authorize),
      /CONSENT/,
    );
  await assert.rejects(prepareWhatsApp(row, "", false, authorize), /CONSENT/);
  assert.equal(calls, 0);
  const text = "नमस्कार! &phone=other #";
  assert.equal(
    await prepareWhatsApp(row, text, true, authorize),
    "whatsapp://send?phone=15550100001&text=" + encodeURIComponent(text),
  );
  assert.equal(
    await prepareWhatsApp(row, "", true, authorize),
    "whatsapp://send?phone=15550100001",
  );
  assert.equal(calls, 2);
  await assert.rejects(
    prepareWhatsApp(row, text, true, async () => {
      throw Error("FORBIDDEN");
    }),
    /FORBIDDEN/,
  );
  for (const url of [
    "https://wa.me.evil/15550100001?text=Hello",
    "https://wa.me/15550100001?text=x&phone=other",
    null,
  ])
    await assert.rejects(
      prepareWhatsApp(row, text, true, async () => url),
      /HANDOFF/,
    );
});

test("NET-04 simulation never returns an external link even if configuration changes", async () => {
  const row = {
    status: "ACCEPTED",
    intro_id: "owned",
    can_handoff: false,
    handoff_mode: "simulated",
  };
  assert.equal(
    await prepareWhatsApp(row, "Hello", true, async () => null),
    null,
  );
  await assert.rejects(
    prepareWhatsApp(
      row,
      "Hello",
      true,
      async () => "https://wa.me/15550100001?text=Hello",
    ),
    /HANDOFF/,
  );
});

test("NET-03 saves as the logged-in supplier and NET-04 rejects mismatched introduction IDs", async (t) => {
  const calls = [];
  const responses = [
    { status: "ready", synthetic_only: true },
    {
      mode: "live",
      role: "supplier",
      token_type: "bearer",
      access_token: "test",
    },
    { ...supplier, mode: "live", opted_in: true },
    {
      mode: "live",
      intro_id: "other",
      handoff_mode: "live",
      url: "https://wa.me/15550100001?text=Hello",
    },
    { mode: "live", intro_id: "i", handoff_mode: "simulated" },
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    return Response.json(responses.shift());
  });
  const client = await signIn(
    "https://demo.invalid",
    "demo",
    "demo_boxes",
    "supplier",
  );
  const edit = { role: "supplier", display_name: "Test Boxes" };
  await client.saveNetworkProfile(edit);
  assert.equal(calls[2][0], "https://demo.invalid/api/v1/network/me");
  assert.equal(calls[2][1].method, "PUT");
  assert.deepEqual(JSON.parse(calls[2][1].body), edit);
  await assert.rejects(client.handoff("i"), /HANDOFF/);
  assert.equal(await client.handoff("i"), null);
});

test("inbox filters separate pending, accepted, and already-responded/past requests", () => {
  const statuses = ["PENDING", "ACCEPTED", "DECLINED", "CANCELLED", "REVOKED", "EXPIRED"];
  assert.deepEqual(
    statuses.filter((s) => isPastRequest(s)),
    ["DECLINED", "CANCELLED", "REVOKED", "EXPIRED"],
  );
  assert.deepEqual(
    statuses.filter((s) => matchesInboxFilter(s, "PENDING")),
    ["PENDING"],
  );
  assert.deepEqual(
    statuses.filter((s) => matchesInboxFilter(s, "ACCEPTED")),
    ["ACCEPTED"],
  );
  assert.deepEqual(
    statuses.filter((s) => matchesInboxFilter(s, "RESPONDED")),
    ["DECLINED", "CANCELLED", "REVOKED", "EXPIRED"],
  );
  assert.equal(statuses.filter((s) => matchesInboxFilter(s, "ALL")).length, 6);
});

test("message validator allows normal requests and blocks real phone, email, URL, domain and ID patterns", () => {
  for (const ok of [
    "Need 50 food pouches for homemade papad.",
    "Need 50 pouches.In stock?",
    "Hello, looking for guidance on pricing.",
    "Need 50 pouches (250g) for Rs 100 - 150.",
    "Order: 50 pouches, 200 jars, 10 kg flour.",
    "Delivery by 2026-12-31.",
    "Budget around 1000 - 2000 rupees.",
    "Looking for 50 pouches @ Rs 3 each.",
    "Need help with my pan shop.",
  ]) {
    assert.equal(hasPrivateContactInfo(ok), false, ok);
  }
  for (const blocked of [
    "Call 9876543210",
    "Call ९८७६५ ४३२१०",
    "Reach me at +91 98765 43210",
    "Call 123-4567",
    "Email test@example.com",
    "Visit https://example.com",
    "Check www.myshop.in",
    "wa.me/919876543210",
    "Visit example.com",
    "Check myshop.in",
    "PAN ABCDE1234F",
    "1234 5678 9012",
  ]) {
    assert.equal(hasPrivateContactInfo(blocked), true, blocked);
  }
});

test("ApiRequestError preserves HTTP status and detail for diagnostics", () => {
  const err = new ApiRequestError("INVALID_INPUT", 422, "Check fields: price");
  assert.equal(err.message, "INVALID_INPUT");
  assert.equal(err.status, 422);
  assert.equal(err.detail, "Check fields: price");
  assert.equal(formatErrorTag(err), "HTTP 422 · INVALID_INPUT: Check fields: price");
});
