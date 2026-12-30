import test from "node:test";
import assert from "node:assert/strict";
import {
  directoryProfiles,
  fixture,
  signIn,
  whatsappDraft,
  demoDirectory,
} from "../src/services/api.ts";

test("directory strips contact data and excludes implicit consent", () => {
  const p = {
    id: "opaque",
    role: "mentor",
    opted_in: true,
    email: "hidden",
    phone: "hidden",
    address: "hidden",
  };
  assert.deepEqual(
    directoryProfiles({
      mode: "live",
      profiles: [
        p,
        p,
        null,
        { ...p, id: "b", opted_in: "true" },
        { ...p, id: "c", opted_in: false },
        { ...p, id: "d", opted_in: undefined },
      ],
    }),
    [{ id: "opaque", role: "mentor" }],
  );
  assert.throws(
    () => directoryProfiles({ mode: "fixture", profiles: [p] }),
    /DIRECTORY/,
  );
  assert.deepEqual(
    demoDirectory.map((p) => p.role),
    ["supplier", "mentor"],
  );
});

test("WhatsApp requires explicit consent and acceptance and sets only text", () => {
  const message = "नमस्कार! &phone=hidden #?";
  for (const pair of [
    [false, false],
    [false, true],
    [true, false],
  ])
    assert.throws(() => whatsappDraft(message, ...pair), /CONSENT/);
  assert.equal(
    whatsappDraft(message, true, true),
    "whatsapp://send?text=" + encodeURIComponent(message),
  );
});

test("authenticated requests reject missing consent and mismatched approvals", async (t) => {
  const calls = [];
  const responses = [
    { status: "ready", synthetic_only: true },
    {
      mode: "live",
      role: "founder",
      token_type: "bearer",
      access_token: "demo",
    },
    { ...fixture, mode: "live" },
    { mode: "live", profiles: [{ id: "a", role: "supplier", opted_in: true }] },
    { mode: "live", status: "pending" },
    { mode: "live", status: "accepted", profile_id: "b" },
    { mode: "live", status: "accepted", profile_id: "a" },
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    return Response.json(responses.shift());
  });
  const client = await signIn("https://demo.invalid", "demo");
  const [profile] = await client.directory();
  await assert.rejects(
    client.requestIntroduction(profile.id, false),
    /CONSENT/,
  );
  assert.equal(calls.length, 4);
  assert.equal(await client.requestIntroduction(profile.id, true), "pending");
  assert.equal(calls[3][0], "https://demo.invalid/api/v1/network/directory");
  assert.equal(calls[4][0], "https://demo.invalid/api/v1/network/connect");
  assert.equal(calls[4][1].method, "POST");
  assert.deepEqual(JSON.parse(calls[4][1].body), {
    profile_id: "a",
    consent: true,
  });
  for (const [, init] of calls.slice(3))
    assert.equal(init.headers.Authorization, "Bearer demo");
  await assert.rejects(client.requestIntroduction("a", true), /INTRODUCTION/);
  assert.equal(await client.requestIntroduction("a", true), "accepted");
});
