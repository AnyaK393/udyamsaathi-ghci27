import test from "node:test";
import assert from "node:assert/strict";
import { signIn } from "../src/services/api.ts";
import { greetingMessage, trimHistory } from "../src/services/conversation.ts";

test("greetingMessage uses founder actual name across Marathi, Hindi, and English", () => {
  assert.match(greetingMessage("Anushka", "mr"), /Anushka/);
  assert.match(greetingMessage("Anushka", "hi"), /Anushka/);
  assert.match(greetingMessage("Anushka", "en"), /Anushka/);
  assert.match(greetingMessage("Anushka", "en"), /\?$/);
});

test("trimHistory bounds turns and drops empty messages", () => {
  const items = Array.from({ length: 25 }, (_, i) => ({
    id: `m-${i}`,
    role: i % 2 === 0 ? "user" : "assistant",
    content: i === 2 ? "   " : `msg ${i}`,
  }));
  const trimmed = trimHistory(items, 20);
  assert.equal(trimmed.length, 20);
  assert.equal(trimmed[0].content, "msg 5");
  assert.equal(trimmed.at(-1).content, "msg 24");
});

test("conversationTurn posts history and language and rejects non-live mode", async (t) => {
  const calls = [];
  const responses = [
    Response.json({ status: "ready", synthetic_only: true }),
    Response.json({ access_token: "tok", token_type: "bearer", role: "founder", full_name: "Anushka", language: "en", mode: "live" }),
    Response.json({ founder_id: "369c9d0e-7ca0-4def-bd1e-b2a45d437df2", profile_revision: 0, confirmed_fields: {}, mode: "live" }),
    Response.json({ mode: "live", reply: "Nice! Are you starting fresh or growing an existing shop?", language: "en", ready_for_summary: false }),
    Response.json({ error: { code: "CONVERSATION_QUOTA_EXCEEDED", message: "Quota", retryable: true }, request_id: "1" }, { status: 429 }),
  ];
  t.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push([String(url), init]);
    return responses.shift();
  });
  const client = await signIn("https://demo.invalid", "demo");
  const history = [{ role: "assistant", content: "Hi Anushka! What business?" }];
  const res = await client.conversationTurn("Tailoring", history, "en");
  assert.equal(res.ready_for_summary, false);
  assert.match(res.reply, /\?$/);
  const body = JSON.parse(calls[3][1].body);
  assert.deepEqual(body, {
    message: "Tailoring",
    history,
    language: "en",
    synthetic_acknowledged: true,
  });
  await assert.rejects(client.conversationTurn("More", history, "en"), /CONVERSATION_QUOTA_EXCEEDED/);
});

test("conversation and conversationMemory load persisted state", async (t) => {
  const memory = {
    signup: { display_name: "Anushka", city: "Pune", language: "mr" },
    fields: {},
    proposed_fields: { target_customers: "neighbors" },
    confirmed_fields: { business_type: "pickle" },
    unknown_fields: ["price_paise"],
    profile_revision: 1,
  };
  const responses = [
    Response.json({ status: "ready", synthetic_only: true }),
    Response.json({ access_token: "tok", token_type: "bearer", role: "founder", full_name: "Anushka", language: "mr", mode: "live" }),
    Response.json({ founder_id: "369c9d0e-7ca0-4def-bd1e-b2a45d437df2", profile_revision: 1, confirmed_fields: { business_type: "pickle" }, mode: "live" }),
    Response.json({ mode: "live", messages: [{ id: "1", role: "user", content: "Pickle", language: "mr", created_at: 1 }], memory, profile_revision: 1 }),
    Response.json({ mode: "live", memory }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  const client = await signIn("https://demo.invalid", "demo");
  const state = await client.conversation();
  assert.equal(state.messages.length, 1);
  assert.equal(state.profile_revision, 1);
  const mem = await client.conversationMemory();
  assert.equal(mem.confirmed_fields.business_type, "pickle");
  assert.equal(mem.proposed_fields.target_customers, "neighbors");
});

test("roadmap, generateRoadmap, and updateRoadmapAction persist and validate 3 actions", async (t) => {
  const sampleRoadmap = {
    profile_revision: 1,
    stale: false,
    language: "en",
    summary: "Strong margin potential once packaging is confirmed.",
    roadmap: [{ phase: "Month 1", title: "Pilot batch", goal: "Sell 50 packs locally" }],
    actions: [
      { id: "a1", title: "Call packaging supplier", why: "Lock unit cost", timeframe: "This week", route: "/network", status: "pending" },
      { id: "a2", title: "Test price with 5 neighbors", why: "Validate demand", timeframe: "3 days", route: null, status: "pending" },
      { id: "a3", title: "Check pilot cash plan", why: "Avoid cash crunch", timeframe: "This week", route: "/capital", status: "pending" },
    ],
    spoken_summary: "Strong margin potential.",
    updated_at: 100,
  };
  const updatedRoadmap = {
    ...sampleRoadmap,
    actions: sampleRoadmap.actions.map((a) => (a.id === "a1" ? { ...a, status: "completed" } : a)),
  };
  const responses = [
    Response.json({ status: "ready", synthetic_only: true }),
    Response.json({ access_token: "tok", token_type: "bearer", role: "founder", full_name: "Anushka", language: "en", mode: "live" }),
    Response.json({ founder_id: "369c9d0e-7ca0-4def-bd1e-b2a45d437df2", profile_revision: 1, confirmed_fields: {}, mode: "live" }),
    Response.json({ mode: "live", roadmap: null }),
    Response.json({ mode: "live", roadmap: sampleRoadmap }),
    Response.json({ mode: "live", roadmap: updatedRoadmap }),
    Response.json({ mode: "live", roadmap: { ...sampleRoadmap, actions: sampleRoadmap.actions.slice(0, 2) } }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  const client = await signIn("https://demo.invalid", "demo");
  assert.equal(await client.roadmap(), null);
  const created = await client.generateRoadmap("en");
  assert.equal(created.actions.length, 3);
  assert.equal(created.actions[0].route, "/network");
  assert.equal(created.actions[1].route, null);
  const toggled = await client.updateRoadmapAction("a1", "completed");
  assert.equal(toggled.actions[0].status, "completed");
  await assert.rejects(client.generateRoadmap("en"), /ROADMAP_PROVIDER_ERROR/);
});
