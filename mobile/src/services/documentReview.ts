import type { Fields, Scan } from "./api";

export type IdentityKind = "aadhaar" | "pan";
export type IdentityDraft = {
  last4: string;
  name: string;
  date_of_birth: string;
  address: string;
};

export type IdentityValidationError =
  | "LAST4"
  | "NAME"
  | "DOB"
  | "ADDRESS"
  | "SENSITIVE";

const FULL_AADHAAR_RE = /(?<!\d)(?:\d[ -]?){12}(?!\d)/;
const FULL_PAN_RE = /\b[A-Z]{5}\d{4}[A-Z]\b/i;

function normalizeDate(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^\d{4}$/.test(trimmed)) {
    const year = Number(trimmed);
    return year >= 1900 && year <= 2100 ? trimmed : null;
  }
  const dmy = trimmed.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  const ymd = trimmed.match(/^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/);
  let day = 0;
  let month = 0;
  let year = 0;
  if (dmy) {
    day = Number(dmy[1]);
    month = Number(dmy[2]);
    year = Number(dmy[3]);
  } else if (ymd) {
    year = Number(ymd[1]);
    month = Number(ymd[2]);
    day = Number(ymd[3]);
  } else {
    return null;
  }
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

export function extractLast4(maskedRef: unknown): string {
  if (typeof maskedRef !== "string") return "";
  const match = maskedRef.match(/^(?:XXXX XXXX (\d{4})|XXXXX(\d{4})X)$/);
  return match?.[1] || match?.[2] || "";
}

export function draftFromScan(scan: Scan): IdentityDraft {
  const f = scan.fields ?? {};
  return {
    last4: extractLast4(f.masked_reference ?? scan.masked_reference),
    name: typeof f.name === "string" ? f.name : "",
    date_of_birth: typeof f.date_of_birth === "string" ? f.date_of_birth : "",
    address: typeof f.address === "string" ? f.address : "",
  };
}

export function buildIdentityPayload(
  kind: IdentityKind,
  draft: IdentityDraft,
): { ok: true; fields: Fields } | { ok: false; error: IdentityValidationError } {
  const rawRef = draft.last4.trim();
  const maskedDigits = rawRef.match(/^(?:XXXX XXXX (\d{4})|XXXXX(\d{4})X)$/);
  const last4 = maskedDigits?.[1] || maskedDigits?.[2] || rawRef.replace(/\D/g, "");
  if (!/^\d{4}$/.test(last4) || rawRef.replace(/\D/g, "").length > 4) {
    return { ok: false, error: "LAST4" };
  }
  const fields: Fields = {
    masked_reference: kind === "aadhaar" ? `XXXX XXXX ${last4}` : `XXXXX${last4}X`,
  };

  const name = draft.name.trim();
  if (name) {
    if (name.includes("@") || FULL_PAN_RE.test(name) || FULL_AADHAAR_RE.test(name) || /\d/.test(name)) {
      return { ok: false, error: "NAME" };
    }
    if (name.length > 100) return { ok: false, error: "NAME" };
    fields.name = name;
  }

  const dobRaw = draft.date_of_birth.trim();
  if (dobRaw) {
    const dob = normalizeDate(dobRaw);
    if (!dob) return { ok: false, error: "DOB" };
    fields.date_of_birth = dob;
  }

  if (kind === "aadhaar") {
    const address = draft.address.trim();
    if (address) {
      if (
        address.includes("@") ||
        FULL_AADHAAR_RE.test(address) ||
        FULL_PAN_RE.test(address) ||
        /\d{10,}/.test(address)
      ) {
        return { ok: false, error: "SENSITIVE" };
      }
      if (address.length > 250) return { ok: false, error: "ADDRESS" };
      fields.address = address;
    }
  }

  return { ok: true, fields };
}

export type ScanErrorKey =
  | "CAMERA"
  | "GALLERY"
  | "UNREADABLE_IMAGE"
  | "WRONG_DOCUMENT_TYPE"
  | "UNMARKED_SAMPLE"
  | "OCR_TIMEOUT"
  | "OCR_UNAVAILABLE"
  | "UPLOAD_TOO_LARGE"
  | "INVALID_UPLOAD"
  | "STALE"
  | "GENERIC";

export function scanErrorKey(error: unknown): ScanErrorKey {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") {
    switch (error.code) {
      case "UNREADABLE_IMAGE":
      case "WRONG_DOCUMENT_TYPE":
      case "UNMARKED_SAMPLE":
      case "OCR_TIMEOUT":
      case "OCR_UNAVAILABLE":
      case "UPLOAD_TOO_LARGE":
      case "INVALID_UPLOAD":
      case "STALE":
        return error.code;
      default:
        return "GENERIC";
    }
  }
  const msg = error instanceof Error ? error.message : "";
  if (msg === "CAMERA" || msg === "GALLERY" || msg === "STALE") return msg;
  return "GENERIC";
}
