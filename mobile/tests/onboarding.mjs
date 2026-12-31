import test from "node:test";
import assert from "node:assert/strict";
import { authCopy } from "../src/services/authCopy.ts";
import { signIn, signUp } from "../src/services/api.ts";

test("duplicate signup keeps the username error instead of reporting a stale profile", async t => {
  t.mock.method(globalThis, "fetch", async url => url.endsWith("/health")
    ? Response.json({ status: "ready", synthetic_only: true })
    : Response.json({ error: { code: "USERNAME_TAKEN" } }, { status: 409 }));
  await assert.rejects(signUp("https://demo.invalid", { full_name: "Test Supplier", username: "supplier", password: "password123", city: "Pune", role: "supplier", language: "en" }), /USERNAME_TAKEN/);
});

test("onboarding and errors have complete Marathi, Hindi and English copy", () => {
  const keys = Object.keys(authCopy.en).sort();
  for (const code of ["mr", "hi", "en"])
    assert.deepEqual(Object.keys(authCopy[code]).sort(), keys);
  for (const key of ["chooseLanguage", "continue", "roleTitle", "founderDesc", "mentorDesc", "supplierDesc", "signIn", "signUp", "username", "city", "invalidCredentials", "connectionError"])
    assert.match(authCopy.hi[key], /[\u0900-\u097f]/);
});

test("signup creates a separate authenticated founder profile", async t => {
  const calls = [];
  const responses = [
    { status: "ready", synthetic_only: true },
    { mode: "live", role: "founder", full_name: "Anaya Test", language: "hi", token_type: "bearer", access_token: "anaya-token" },
    { mode: "live", founder_id: "anaya-id", profile_revision: 0, confirmed_fields: {} },
    new Response(null, { status: 204 }),
    { status: "ready", synthetic_only: true },
    { mode: "live", role: "founder", full_name: "Sunita (demo)", language: "mr", token_type: "bearer", access_token: "sunita-token" },
    { mode: "live", founder_id: "sunita-id", profile_revision: 1, confirmed_fields: { product: "papad" } },
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    const body = responses.shift();
    return body instanceof Response ? body : Response.json(body);
  });
  const account = await signUp("https://demo.invalid", { full_name: "Anaya Test", username: "anaya", password: "longpassword123", city: "Pune", role: "founder", language: "hi" });
  assert.equal(account.full_name, "Anaya Test");
  assert.deepEqual(account.profile.confirmed_fields, {});
  assert.equal(account.profile.founder_id, "anaya-id");
  assert.equal(calls[1][0], "https://demo.invalid/api/v1/auth/signup");
  assert.equal(JSON.parse(calls[1][1].body).language, "hi");
  await account.logout();
  const sunita = await signIn("https://demo.invalid", "demo123", "sunita", "founder");
  assert.equal(sunita.profile.founder_id, "sunita-id");
  assert.equal(sunita.full_name, "Sunita (demo)");
  assert.equal(calls[6][1].headers.Authorization, "Bearer sunita-token");
});

test("wrong role revokes the new session and connection failure stays visible", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([url, init]);
    return calls.length === 3 ? new Response(null, { status: 204 })
      : Response.json(calls.length === 1 ? { status: "ready", synthetic_only: true }
        : { mode: "live", role: "founder", full_name: "Sunita", token_type: "bearer", access_token: "token" });
  });
  await assert.rejects(signIn("https://demo.invalid", "demo123", "sunita", "mentor"), /ROLE_MISMATCH/);
  assert.equal(calls[2][0], "https://demo.invalid/api/v1/auth/session");
});

test("network failures do not fabricate a signed-in account", async t => {
  t.mock.method(globalThis, "fetch", async () => { throw new TypeError("offline"); });
  await assert.rejects(signIn("https://demo.invalid", "demo123", "sunita"), /offline/);
});
