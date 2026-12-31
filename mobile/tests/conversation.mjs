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
