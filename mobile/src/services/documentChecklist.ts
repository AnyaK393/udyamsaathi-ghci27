export const documentStatuses = ["missing", "needs_review", "prepared"] as const;
export type DocumentStatus = (typeof documentStatuses)[number];
type Local = Record<"en" | "hi" | "mr", string>;
export type Readiness = {
  mode: "live";
  scheme_id: string | null;
  prepared: number;
  total: number;
  items: {
    id: string;
    title: Local;
    note: Local;
    requirement: "required" | "conditional" | "unknown";
    status: DocumentStatus;
    source: "none" | "self_reported" | "confirmed_record" | "unconfirmed_record";
  }[];
};

export function readReadiness(data: Readiness, schemeId: string | null) {
  if (data?.mode !== "live" || data.scheme_id !== schemeId || !Array.isArray(data.items) ||
      data.total !== data.items.length || new Set(data.items.map(item => item.id)).size !== data.total ||
      data.prepared !== data.items.filter(item => item.status === "prepared").length ||
      !data.items.every(item => /^[a-z_]+$/.test(item.id) && documentStatuses.includes(item.status) &&
        ["required", "conditional", "unknown"].includes(item.requirement) &&
        ["none", "self_reported", "confirmed_record", "unconfirmed_record"].includes(item.source) &&
        [item.title, item.note].every(text => text && [text.en, text.hi, text.mr].every(value => typeof value === "string" && value.trim()))))
    throw Error("CHECKLIST");
  return data;
}
