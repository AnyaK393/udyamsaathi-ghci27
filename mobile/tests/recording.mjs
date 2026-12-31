import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_RECORDING_BYTES,
  extractErrorMessage,
  formatDuration,
  validateRecordingFile,
} from "../src/services/recording.ts";

test("formatDuration formats milliseconds as m:ss", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(4200), "0:04");
  assert.equal(formatDuration(59800), "1:00");
  assert.equal(formatDuration(-500), "0:00");
});

test("validateRecordingFile accepts valid non-empty clips and preserves URI and duration", () => {
  const clip = validateRecordingFile("file:///cache/Audio/rec-1.m4a", true, 48200, 3450.6);
  assert.deepEqual(clip, {
    uri: "file:///cache/Audio/rec-1.m4a",
    durationMillis: 3451,
    sizeBytes: 48200,
  });
});

test("validateRecordingFile rejects missing, empty, or oversized clips with exact causes", () => {
  assert.throws(() => validateRecordingFile(null, true, 1000, 1000), /No recording file URI/);
  assert.throws(() => validateRecordingFile("file:///x.m4a", false, 1000, 1000), /not saved/);
  assert.throws(() => validateRecordingFile("file:///x.m4a", true, 0, 1000), /empty \(0 bytes\)/);
  assert.throws(
    () => validateRecordingFile("file:///x.m4a", true, MAX_RECORDING_BYTES + 1, 1000),
    /5 MB limit/,
  );
});

test("extractErrorMessage returns real error cause instead of generic auth text", () => {
  assert.equal(extractErrorMessage(new Error("AudioFocus denied"), "fallback"), "AudioFocus denied");
  assert.equal(extractErrorMessage("MediaRecorder stop failed", "fallback"), "MediaRecorder stop failed");
  assert.equal(extractErrorMessage(null, "fallback"), "fallback");
});

import { signIn } from "../src/services/api.ts";

test("transcribe rejects fixture responses and surfaces distinct STT error codes", async (t) => {
  const responses = [
    Response.json({ status: "ready", synthetic_only: true }),
    Response.json({ access_token: "tok", token_type: "bearer", role: "founder", full_name: "Test", language: "mr", mode: "live" }),
    Response.json({ founder_id: "369c9d0e-7ca0-4def-bd1e-b2a45d437df2", profile_revision: 0, confirmed_fields: {}, mode: "live" }),
    Response.json({ mode: "live", transcript: "मला पापड विकायचे आहेत.", language: "mr", needs_review: true }),
    Response.json({ mode: "fixture", transcript: "fake", language: "mr", needs_review: true }),
    Response.json({ error: { code: "STT_QUOTA_EXCEEDED", message: "Quota", retryable: true }, request_id: "1" }, { status: 429 }),
  ];
  t.mock.method(globalThis, "fetch", async () => responses.shift());
  const client = await signIn("https://demo.invalid", "demo");
  assert.equal(await client.transcribe("file:///cache/rec.m4a", "mr", new Uint8Array([1, 2, 3])), "मला पापड विकायचे आहेत.");
  await assert.rejects(client.transcribe("file:///cache/rec.m4a", "mr", new Uint8Array([1, 2, 3])), /MODE/);
  await assert.rejects(client.transcribe("file:///cache/rec.m4a", "mr", new Uint8Array([1, 2, 3])), /STT_QUOTA_EXCEEDED/);
});
