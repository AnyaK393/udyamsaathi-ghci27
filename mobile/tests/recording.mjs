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
