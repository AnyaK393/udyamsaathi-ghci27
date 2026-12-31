import test from "node:test";
import assert from "node:assert/strict";
import { signIn } from "../src/services/api.ts";
import { formatTtsError, ttsCacheKey } from "../src/services/tts.ts";

test("ttsCacheKey is stable per language and text and differentiates languages", () => {
  assert.equal(ttsCacheKey("Hello", "en"), ttsCacheKey(" Hello ", "en"));
  assert.notEqual(ttsCacheKey("Hello", "en"), ttsCacheKey("Hello", "mr"));
  assert.notEqual(ttsCacheKey("Hello", "en"), ttsCacheKey("World", "en"));
});

test("formatTtsError returns distinct localized messages", () => {
  const t = (_mr, en) => en;
  assert.match(formatTtsError("TTS_NOT_CONFIGURED", false, t), /not configured/);
  assert.match(formatTtsError("TTS_AUTH_ERROR", false, t), /authentication/);
  assert.match(formatTtsError("TTS_QUOTA_EXCEEDED", false, t), /quota/);
  assert.match(formatTtsError("TTS_NETWORK_ERROR", false, t), /speech service/);
  assert.match(formatTtsError("", true, t), /speech service/);
  assert.match(formatTtsError("TTS_INVALID_INPUT", false, t), /synthesize/);
});

test("speak fetches audio/mpeg bytes and rejects invalid content-type or provider errors", async (t) => {
  const mp3 = new Uint8Array([0xff, 0xf3, 0xc0, 0xc4, 0x01]);
  const responses = [
    Response.json({ status: "ready", synthetic_only: true }),
    Response.json({ access_token: "tok", token_type: "bearer", role: "founder", full_name: "Anushka", language: "mr", mode: "live" }),
    Response.json({ founder_id: "369c9d0e-7ca0-4def-bd1e-b2a45d437df2", profile_revision: 0, confirmed_fields: {}, mode: "live" }),
    new Response(mp3, { status: 200, headers: { "Content-Type": "audio/mpeg" } }),
    new Response("not audio", { status: 200, headers: { "Content-Type": "text/plain" } }),
    Response.json({ error: { code: "TTS_QUOTA_EXCEEDED", message: "Quota", retryable: true }, request_id: "1" }, { status: 429 }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  const client = await signIn("https://demo.invalid", "demo");
  const bytes = await client.speak("नमस्कार!", "mr", 1.0);
  assert.deepEqual(bytes, mp3);
  await assert.rejects(client.speak("bad", "mr"), /AUDIO/);
  await assert.rejects(client.speak("quota", "mr"), /TTS_QUOTA_EXCEEDED/);
});
