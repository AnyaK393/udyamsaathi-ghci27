import assert from "node:assert/strict";
import test from "node:test";
import { signIn } from "../src/services/api.ts";
import { launchPortal, portalFor, readTracker, statuses } from "../src/services/applications.ts";

const now = Date.parse("2027-01-02");
const official = "https://www.jansamarth.in/home";
const data = { mode: "live", reviewed_on: "2027-01-01", portals: { PMMY: official }, applications: [] };
const saved = {
  scheme_id: "PMMY",
  status: "saved",
  revision: 1,
  created_at: now,
  updated_at: now,
  opened_at: null,
};

test("portal handoff allows only the exact reviewed URL for this scheme", async () => {
  const calls = [];
  const open = (...args) => {
    calls.push(args);
    return Promise.resolve(true);
  };
  for (const bad of [
    "http://www.jansamarth.in/home",
    official + "?otp=123",
    official + "#data",
    "https://www.jansamarth.in@evil.test/home",
    "https://www.jansamarth.in.evil.test/home",
    "https://www.jansamarth.in:443/home",
    "https://www.jansamarth.in/%68ome",
    "https://www.jansamarth.in/home/../other",
    "javascript:alert(1)",
    "file:///home",
    "https://pmegp.msme.gov.in/",
    official + "\n",
    null,
  ]) {
    await assert.rejects(launchPortal({ ...data, portals: { PMMY: bad } }, "PMMY", open, now), /UNVERIFIED/);
  }
  await assert.rejects(launchPortal(data, "PMMY", open, Date.parse("2028-01-01")), /UNVERIFIED/);
  assert.equal(portalFor(data, "MH_LIDCOM", now), null);
  assert.equal(calls.length, 0);
  await launchPortal(data, "PMMY", open, now);
  assert.deepEqual(calls, [[official]]);
  await assert.rejects(
    launchPortal(data, "PMMY", async () => false, now),
    /OPEN_FAILED/,
  );
  await assert.rejects(
    launchPortal(
      data,
      "PMMY",
      async () => {
        throw Error("offline");
      },
      now,
    ),
    /offline/,
  );
});

test("tracker validates all statuses, dates, revisions and uniqueness", () => {
  for (const status of statuses) readTracker({ ...data, applications: [{ ...saved, status }] });
  for (const patch of [
    { status: "verified" },
    { revision: 0 },
    { updated_at: now - 1 },
    { opened_at: now + 1 },
  ]) {
    assert.throws(() => readTracker({ ...data, applications: [{ ...saved, ...patch }] }));
  }
  assert.throws(() => readTracker({ ...data, applications: [saved, saved] }));
});

test("session changes and restart reload from server without sharing accounts", async (t) => {
  const rows = new Map();
  const sessions = new Map();
  let id = 0;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const path = new URL(url).pathname;
    if (path === "/health") return Response.json({ status: "ready", synthetic_only: true });
    if (path === "/api/v1/auth/login") {
      const token = "session" + ++id;
      sessions.set("Bearer " + token, JSON.parse(init.body).username);
      return Response.json({ access_token: token, token_type: "bearer", role: "founder", mode: "live" });
    }
    const auth = init.headers.Authorization,
      owner = sessions.get(auth);
    if (!owner) return new Response(null, { status: 401 });
    if (path === "/api/v1/founder")
      return Response.json({ founder_id: owner, profile_revision: 0, confirmed_fields: {}, mode: "live" });
    if (path === "/api/v1/auth/session") {
      sessions.delete(auth);
      return new Response(null, { status: 204 });
    }
    assert.equal(path, "/api/v1/capital/applications");
    if (init.method === "POST") {
      assert.deepEqual(JSON.parse(init.body), {
        scheme_id: "PMMY",
        status: "saved",
        expected_revision: 0,
        handoff: false,
      });
      rows.set(owner, [saved]);
    }
    return Response.json({ ...data, applications: rows.get(owner) ?? [] });
  });
  const login = (name) => signIn("https://demo.invalid", "demo", name);
  const a = await login("foundera");
  assert.deepEqual((await a.updateApplication("PMMY", "saved", 0)).applications, [saved]);
  await a.logout();
  await assert.rejects(a.applications(), { status: 401 });
  await assert.rejects(a.updateApplication("PMMY", "approved", 1), { status: 401 });
  const b = await login("founderb");
  assert.deepEqual((await b.applications()).applications, []);
  await b.logout();
  const restarted = await login("foundera");
  assert.deepEqual((await restarted.applications()).applications, [saved]);
});
