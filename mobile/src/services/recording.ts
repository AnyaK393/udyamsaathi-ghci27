export const MAX_RECORDING_BYTES = 5_000_000;
export const MAX_RECORDING_SECONDS = 60;

export type RecordingClip = {
  uri: string;
  durationMillis: number;
  sizeBytes: number;
};

export function formatDuration(durationMillis: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMillis / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message.trim();
  if (typeof error === "string" && error.trim()) return error.trim();
  return fallback;
}

export function validateRecordingFile(
  uri: string | null | undefined,
  exists: boolean,
  sizeBytes: number | null | undefined,
  durationMillis: number | null | undefined,
): RecordingClip {
  if (!uri || !uri.trim()) {
    throw Error("No recording file URI was returned by the recorder.");
  }
  if (!exists) {
    throw Error("Recorded audio file was not saved on the device.");
  }
  if (typeof sizeBytes !== "number" || !Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw Error("Recorded audio file is empty (0 bytes).");
  }
  if (sizeBytes > MAX_RECORDING_BYTES) {
    throw Error(`Recording exceeds the 5 MB limit (${Math.round(sizeBytes / 1024)} KB).`);
  }
  const safeDuration =
    typeof durationMillis === "number" && Number.isFinite(durationMillis) && durationMillis > 0
      ? Math.round(durationMillis)
      : 0;
  return { uri, durationMillis: safeDuration, sizeBytes };
}
