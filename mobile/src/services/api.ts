import type { PilotInput, PilotResult, Scheme } from "./capital";
import type { Listing } from "./network";
export type NetworkProfile = {
  details?: Listing;
  matched?: boolean;
  demo?: boolean;
  id: string;
  role: "supplier" | "mentor";
  display_name?: string;
  trade?: string;
  city?: string;
  language?: string;
  opted_in?: boolean;
  can_handoff?: boolean;
  intro_id?: string;
  match_reason?: string;
  status?: "pending" | "accepted" | "declined" | "withdrawn" | "disconnected" | "expired";
};
export type Introduction = {
  intro_id: string;
  recipient_id: string;
  sender_id: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "REVOKED" | "EXPIRED";
  can_handoff: boolean;
  handoff_mode?: "live" | "simulated" | null;
  other_profile?: Pick<NetworkProfile,"id"|"display_name"|"trade"|"city"> & {role:"founder"|"mentor"|"supplier"};
  message?: string | null;
  created_at?: number;
  direction?: "incoming" | "outgoing";
};

export const demoDirectory: NetworkProfile[] = [
  { id: "demo-packaging", role: "supplier" },
  { id: "demo-business", role: "mentor" },
];

export function directoryProfiles(data: { mode: string; profiles: unknown[] }) {
  if (data.mode !== "live" || !Array.isArray(data.profiles))
    throw Error("DIRECTORY");
  const profiles: NetworkProfile[] = [];
  const seen = new Set<string>();
  for (const item of data.profiles) {
    if (!item || typeof item !== "object") continue;
    const { id, role, opted_in, status, display_name, trade, city, language, match_reason } = item as Record<string, unknown>;
    if (
      (opted_in !== undefined && opted_in !== true) ||
      typeof id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(id) ||
      seen.has(id) ||
      (role !== "supplier" && role !== "mentor")
    )
      continue;
    seen.add(id);
    const profile: NetworkProfile = { id, role };
    const { details, demo } = item as Record<string,unknown>;
    if (demo === true) profile.demo = true;
    if (details && typeof details === "object") {
      const d = details as Listing;
      if (!Array.isArray(d.languages) || !d.languages.every(l => typeof l === "string") ||
          typeof d.industry !== "string" || !d.specialty ||
          ![d.specialty.mr,d.specialty.hi,d.specialty.en].every(v => typeof v === "string") ||
          (role === "mentor" ? !Number.isInteger(d.years) || typeof d.guidance !== "string" || typeof d.availability !== "string"
            : !Number.isFinite(d.price) || !Number.isInteger(d.minimum) || typeof d.delivery !== "string" || typeof d.unit !== "string" || typeof d.small_order !== "boolean"))
        throw Error("DIRECTORY");
      profile.details = d;
    }
    if (typeof display_name === "string") profile.display_name = display_name;
    if (typeof trade === "string") profile.trade = trade;
    if (typeof city === "string") profile.city = city;
    if (typeof language === "string") profile.language = language;
    if (typeof match_reason === "string") profile.match_reason = match_reason;
    if (status === "pending" || status === "accepted" || status === "declined") profile.status = status;
    profiles.push(profile);
  }
  return profiles;
}

export const connectionStates = {
  PENDING:"pending", ACCEPTED:"accepted", DECLINED:"declined",
  CANCELLED:"withdrawn", REVOKED:"disconnected", EXPIRED:"expired",
} as const;

export function connectionHistory(profiles: NetworkProfile[], requests: Introduction[]) {
  const history: NetworkProfile[] = [];
  for (const row of requests) {
    const person = profiles.find(p=>p.id===row.recipient_id) ?? row.other_profile;
    if (!person || person.role==="founder" || person.id!==row.recipient_id) continue;
    history.push({...person,role:person.role,intro_id:row.intro_id,can_handoff:row.can_handoff,
      status:connectionStates[row.status]});
  }
  return history;
}

export function withRequestStatus(profiles: NetworkProfile[], requests: Introduction[]) {
  const active=connectionHistory(profiles,requests.filter(r=>r.status==="PENDING"||r.status==="ACCEPTED"));
  const byId=new Map(profiles.map(p=>[p.id,p]));
  for(const item of active)byId.set(item.id,item);
  return [...byId.values()];
}

export function whatsappDraft(
  message: string,
  consent: boolean,
  approved: boolean,
) {
  if (consent !== true || approved !== true || !message.trim())
    throw Error("CONSENT");
  return "whatsapp://send?text=" + encodeURIComponent(message);
}

export async function prepareWhatsApp(
  row: Introduction, draft: string, consent: boolean,
  authorize: (id:string)=>Promise<string|null>,
) {
  if(!consent || row.status!=="ACCEPTED" || !row.intro_id) throw Error("CONSENT");
  const simulated=row.handoff_mode==="simulated";
  if(!simulated && !row.can_handoff)throw Error("CONSENT");
  const url=await authorize(row.intro_id);
  if(simulated && url===null)return null;
  const number=url?.match(/^https:\/\/wa\.me\/([1-9][0-9]{7,14})\?text=[^#&\s]*$/)?.[1];
  if(simulated || !number)throw Error("HANDOFF");
  const text=draft.trim();
  return "whatsapp://send?phone="+number+(text?"&text="+encodeURIComponent(text):"");
}

export type DocumentKind = "aadhaar" | "pan" | "utility" | "quotation";
export type Scan = {
  scan_id: string;
  document_type: DocumentKind;
  confirmation_state: "proposed" | "confirmed";
  masked_reference?: string | null;
  missing_fields?: string[];
  warnings?: string[];
  fields: Fields;
};
export type BusinessReportSummary = {
  report_id: string;
  profile_revision: number;
  current_revision: number;
  stale: boolean;
  created_at: number;
  explanation_mode: "live" | "deterministic";
  explanations: Record<"mr" | "hi" | "en", string>;
  preview: {
    founder_name?: string;
    city?: string;
    business_type?: string | null;
    business_stage?: string | null;
    executive_overview?: string;
    unit_contribution_paise?: number | null;
    margin_percent?: number | null;
    break_even_units?: number | null;
    funding_need_paise?: number | null;
    own_contribution_paise?: number | null;
    funding_gap_paise?: number | null;
    fixed_costs_included?: boolean;
    potential_schemes?: string[];
    missing_count?: number;
    missing_items?: string[];
  };
  download_path: string;
};

export type GuideId = "udyam" | "shop_act" | "current_account";
export type GuideItem = {
  id: GuideId;
  title: Record<"mr" | "hi" | "en", string>;
  summary: Record<"mr" | "hi" | "en", string>;
  applicability: Record<"mr" | "hi" | "en", string>;
  fee_note: Record<"mr" | "hi" | "en", string>;
  source_url: string;
  source_label: Record<"mr" | "hi" | "en", string>;
  checked_on: string;
  requirements: Record<"mr" | "hi" | "en", string>[];
  available_info: Record<"mr" | "hi" | "en", string>[];
  missing_info: Record<"mr" | "hi" | "en", string>[];
  steps: { id: string; text: Record<"mr" | "hi" | "en", string> }[];
  spoken_text: Record<"mr" | "hi" | "en", string>;
  progress: {
    completed_steps: string[];
    completed_count: number;
    total_steps: number;
    status: "not_started" | "in_progress" | "ready";
    updated_at: number | null;
  };
  sheet_download_path: string;
};

export type ChecklistItem = { title: string; why: string; url: string };
export type FounderMemorySnapshot = {
  signup: { display_name: string; city: string; language: "mr" | "hi" | "en" };
  fields: Record<string, { value: unknown; status: "unknown" | "proposed" | "confirmed"; provenance: string | null; updated_at: number | null }>;
  proposed_fields: Record<string, string | number>;
  confirmed_fields: Record<string, string | number>;
  unknown_fields: string[];
  profile_revision: number;
};

export type StoredMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  language: "mr" | "hi" | "en";
  created_at: number;
};

export type BusinessAssessment = {
  mode: "live";
  profile_revision: number;
  status: "incomplete" | "loss_making" | "break_even" | "profitable";
  business_type: string | null;
  business_stage: string | null;
  unit_economics: {
    price_paise: number | null;
    unit_variable_cost_paise: number | null;
    unit_contribution_paise: number | null;
    margin_percent: number | null;
    monthly_contribution_paise: number | null;
    fixed_cost_paise: number | null;
    operating_surplus_paise: number | null;
    break_even_units: number | null;
  };
  capital: {
    available_capital_paise: number | null;
    estimated_monthly_need_paise: number | null;
    funding_gap_paise: number | null;
    fixed_costs_included: boolean;
    status: "unknown" | "gap" | "covered";
  };
  demand: {
    existing_customers: string | null;
    target_customers: string | null;
    sales_channels: string | null;
  };
  capacity: {
    expected_units: number | null;
    equipment: string | null;
    workspace: string | null;
    team_size: number | null;
    experience: string | null;
  };
  support_matches: { id: string; display_name: string; role: string; trade: string; city: string; illustrative: boolean }[];
  illustrative_data_notice: string;
  missing_fields: string[];
  pending_confirmation?: Record<string, number>;
  missing_questions: string[];
  explanation: string;
  explanation_mode: "live" | "deterministic";
  seasonal_opportunities: string | null;
};

export type RoadmapMilestone = {
  phase: string;
  title: string;
  goal: string;
};

export type RoadmapAction = {
  id: string;
  title: string;
  why: string;
  timeframe: string;
  route: "/network" | "/capital" | "/documents" | null;
  status: "pending" | "completed";
};

export type RoadmapData = {
  profile_revision: number;
  stale: boolean;
  language: "mr" | "hi" | "en";
  summary: string;
  roadmap: RoadmapMilestone[];
  actions: RoadmapAction[];
  spoken_summary: string;
  updated_at: number;
};

export type Profile = {
  fixture_tasks?: string[];
  founder_id: string;
  profile_revision: number;
  confirmed_fields: Record<string, unknown>;
  mode: "live" | "fixture";
};
type Session = {
  access_token: string;
  token_type: string;
  role: string;
  full_name: string;
  language: "mr" | "hi" | "en";
  mode: string;
};
type Health = { status: string; synthetic_only: boolean };
type ApiError = {
  error: { code: string; message: string; retryable: boolean };
  request_id: string;
};

export class ApiRequestError extends Error {
  status: number;
  code: string;
  detail: string;
  constructor(code: string, status: number, detail = "") {
    super(code);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export function formatErrorTag(error: unknown): string {
  if (error instanceof ApiRequestError) {
    const parts = [error.status ? `HTTP ${error.status}` : "", error.code].filter(Boolean);
    return error.detail ? `${parts.join(" · ")}: ${error.detail}` : parts.join(" · ");
  }
  if (error instanceof Error && error.message) return error.message;
  return "NETWORK";
}

export const fixture: Profile = {
  founder_id: "369c9d0e-7ca0-4def-bd1e-b2a45d437df2",
  profile_revision: 0,
  confirmed_fields: {},
  mode: "fixture",
};

export type AccountRole = "founder" | "mentor" | "supplier";
export type SignUpInput = { full_name: string; username: string; password: string; city: string; role: AccountRole; language: "mr" | "hi" | "en" };
async function authenticate(base: string, path: "login" | "signup", credentials: { username: string; password: string } | SignUpInput, expectedRole?: AccountRole) {
  const url = new URL(base);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error("HTTPS");
  async function request<T>(
    path: string,
    init?: RequestInit,
    pdf = false,
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      path === "/health" || pdf || path.endsWith("/scan") || path.endsWith("/documents/report") || path.endsWith("/transcribe") || path.endsWith("/conversation/turn") || path.endsWith("/conversation/assess") || path.endsWith("/conversation/roadmap") || path.endsWith("/voice/speak") ? 45000 : 15000,
    );
    try {
      const res = await fetch(base.replace(/\/+$/, "") + path, {
        ...init,
        signal: controller.signal,
      });
      if (!res.ok) {
        let code = `HTTP_${res.status}`;
        let detail = "";
        try {
          const text = await res.text();
          if (text) {
            try {
              const body: ApiError = JSON.parse(text);
              if (body?.error?.code) code = body.error.code;
              if (body?.error?.message) detail = body.error.message;
            } catch {
              detail = text.replace(/\s+/g, " ").trim().slice(0, 120);
            }
          }
        } catch {
          /* Keep HTTP status code when response body cannot be read. */
        }
        if (res.status === 409 && path !== "/api/v1/auth/signup") {
          throw new ApiRequestError("STALE", res.status, detail);
        }
        throw new ApiRequestError(code, res.status, detail);
      }
      if (pdf) {
        if (
          res.headers.get("content-type")?.split(";")[0] !== "application/pdf"
        )
          throw Error("PDF");
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-")
          throw Error("PDF");
        return bytes as T;
      }
      if (path === "/api/v1/voice/speak") {
        if (res.headers.get("content-type")?.split(";")[0] !== "audio/mpeg")
          throw Error("AUDIO");
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (!bytes.length) throw Error("AUDIO");
        return bytes as T;
      }
      return res.status === 204 ? (undefined as T) : await res.json();
    } finally {
      clearTimeout(timer);
    }
  }
  const health = await request<Health>("/health");
  if (health.status !== "ready" || health.synthetic_only !== true)
    throw Error("HEALTH");
  const session = await request<Session>("/api/v1/auth/" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  if (
    !session.access_token ||
    session.token_type !== "bearer" ||
    session.mode !== "live" ||
    !["founder", "mentor", "supplier"].includes(session.role)
  )
    throw Error("SESSION");
  const headers = { Authorization: "Bearer " + session.access_token };
  const logout = () =>
    request<void>("/api/v1/auth/session", { method: "DELETE", headers });
  async function post<T extends { mode: string }>(
    path: string,
    data: object,
    allowFixture = false,
  ): Promise<T> {
    const form = data instanceof FormData;
    const result = await request<T>("/api/v1/" + path, {
      method: "POST",
      headers: form
        ? headers
        : { ...headers, "Content-Type": "application/json" },
      body: form ? data : JSON.stringify(data),
    });
    if (result.mode !== "live" && !(allowFixture && result.mode === "fixture"))
      throw Error("MODE");
    return result;
  }
  try {
    if (expectedRole && session.role !== expectedRole) throw Error("ROLE_MISMATCH");
    const profile = session.role === "founder" ? validate(
      await request<Profile>("/api/v1/founder", { headers }),
    ) : null;
    return {
      profile,
      username: credentials.username.trim().toLowerCase(),
      full_name: session.full_name || credentials.username,
      role: session.role as "founder" | "mentor" | "supplier",
      logout,
      explainFit(scheme_id: string, expected_revision: number, language: "mr"|"hi"|"en") {
        return request<{text: string; provider: "gemini"|"local"}>("/api/v1/capital/explain", {
          method: "POST", headers: {...headers, "Content-Type":"application/json"},
          body: JSON.stringify({scheme_id, expected_revision, language}),
        });
      },
      async answerFit(scheme_id: string, rule: string, answer: boolean|null, consent: boolean, expected_revision: number) {
        const next = validate(await post<Profile>("capital/answer", {scheme_id, rule, answer, consent, confirmed:true, expected_revision}));
        if (next.founder_id !== profile?.founder_id || next.profile_revision !== expected_revision + 1)
          throw Error("PROFILE");
        return next;
      },
      applications() {
        return request<import("./applications").Tracker>("/api/v1/capital/applications", { headers });
      },
      updateApplication(scheme_id: string, status: import("./applications").Status, expected_revision: number, handoff = false) {
        return post<import("./applications").Tracker>("capital/applications", { scheme_id, status, expected_revision, handoff });
      },
      capitalAssessment() {
        return request<import("./schemeCatalog").Assessment>("/api/v1/capital/assessment", { headers });
      },
      async saveCapitalPlan(plan: Partial<import("./schemeCatalog").Plan>, expected_revision: number) {
        const next = validate(await post<Profile>("capital/plan", { ...plan, expected_revision }));
        if (next.founder_id !== profile?.founder_id || next.profile_revision !== expected_revision + 1)
          throw Error("PROFILE");
        return next;
      },
      browseSchemes() {
        return request<{version: number; schemes: import("./schemeCatalog").CatalogScheme[]}>(
          "/api/v1/schemes", { headers });
      },
      async browseNetwork() {
        const result = await request<{mode:string;profiles:unknown[];directory?:unknown[];introductions_enabled?:boolean}>(
          "/api/v1/network/profiles", {headers});
        const matches = new Set(directoryProfiles(result).map(p=>p.id));
        const profiles = directoryProfiles({mode:result.mode,profiles:result.directory ?? result.profiles});
        return {profiles:profiles.map(p=>({...p,matched:matches.has(p.id)})),enabled:result.introductions_enabled !== false};
      },
      async directory() {
        return directoryProfiles(
          await request<{ mode: string; profiles: unknown[] }>(
            "/api/v1/network/profiles",
            { headers },
          ),
        );
      },
      async requestIntroduction(id: string, consent: boolean, role: "mentor" | "supplier" = "supplier", message = "") {
        if (consent !== true || !/^[a-zA-Z0-9_-]{1,80}$/.test(id))
          throw Error("CONSENT");
        const result = await post<Introduction & { mode: string }>("network/requests", {
          recipient_id: id,
          purpose: role === "mentor" ? "mentor_guidance" : "supply_inquiry",
          consent_to_share_contact_on_accept: true,
          ...(message.trim() ? {message:message.trim()} : {}),
        });
        if (result.recipient_id !== id || !result.intro_id || !["PENDING", "ACCEPTED"].includes(result.status))
          throw Error("INTRODUCTION");
        return result;
      },
      async requests() {
        const result = await request<{ mode: string; requests: Introduction[] }>("/api/v1/network/requests", { headers });
        if (result.mode !== "live" || !Array.isArray(result.requests) ||
            result.requests.some(r=>!r.intro_id || !Object.hasOwn(connectionStates,r.status) ||
              (r.direction && r.direction!==(session.role==="founder"?"outgoing":"incoming"))))
          throw Error("REQUESTS");
        return result.requests;
      },
      async notifications() {
        const result = await request<{ mode: string; notifications: { id: string; intro_id: string; event: string }[] }>("/api/v1/notifications", { headers });
        if (result.mode !== "live" || !Array.isArray(result.notifications)) throw Error("NOTIFICATIONS");
        return result.notifications;
      },
      async myNetworkProfile() {
        const result = await request<NetworkProfile & { mode: string; opted_in: boolean }>("/api/v1/network/me", { headers });
        if (result.mode !== "live" || typeof result.opted_in !== "boolean") throw Error("PROFILE");
        return result;
      },
      async saveNetworkProfile(data: object) {
        const result = await request<NetworkProfile & {mode:string; opted_in:boolean}>("/api/v1/network/me", {
          method:"PUT",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify(data),
        });
        if(result.mode!=="live" || result.role!==session.role || !result.details || typeof result.opted_in!=="boolean")throw Error("PROFILE");
        return result;
      },
      decide(id: string, decision: "ACCEPTED" | "DECLINED", consent: boolean) {
        if (decision === "ACCEPTED" && !consent) throw Error("CONSENT");
        return post<Introduction & { mode: string }>("network/requests/" + encodeURIComponent(id) + "/decision", {
          decision, consent_to_exchange_contact: consent,
        });
      },
      withdraw(id: string, expected?: "PENDING"|"ACCEPTED") {
        return post<Introduction & { mode: string }>("network/requests/" + encodeURIComponent(id) + "/withdraw" + (expected ? "?expected_status="+expected : ""), {});
      },
      async handoff(id: string) {
        const result = await request<{mode:string;intro_id?:string;handoff_mode?:string;url?:string}>(
          "/api/v1/network/requests/" + encodeURIComponent(id) + "/whatsapp", {headers});
        if(result.mode!=="live" || (result.intro_id!==undefined && result.intro_id!==id)) throw Error("HANDOFF");
        if(result.handoff_mode==="simulated" && result.intro_id===id && !result.url) return null;
        if((result.handoff_mode!==undefined && result.handoff_mode!=="live") ||
            !result.url || !/^https:\/\/wa\.me\/[1-9][0-9]{7,14}\?text=[^#&\s]*$/.test(result.url))
          throw Error("HANDOFF");
        return result.url;
      },
      async setOptIn(opted_in: boolean) {
        const result = await request<{ mode: string; opted_in: boolean }>("/api/v1/network/me", {
          method: "PATCH", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ opted_in }),
        });
        if (result.mode !== "live" || result.opted_in !== opted_in) throw Error("OPT_IN");
      },
      async documents() {
        const data = await request<{ mode: string; documents: Scan[] }>(
          "/api/v1/documents",
          { headers },
        );
        if (data.mode !== "live" || !Array.isArray(data.documents))
          throw Error("MODE");
        return data.documents;
      },
      async checklist() {
        const data = await request<{ mode: string; items: ChecklistItem[] }>("/api/v1/documents/checklist", { headers });
        if (data.mode !== "live" || !Array.isArray(data.items)) throw Error("CHECKLIST");
        return data.items;
      },
      documentReadiness(schemeId: string | null) {
        return request<import("./documentChecklist").Readiness>(
          "/api/v1/documents/readiness" + (schemeId === null ? "" : "?scheme_id=" + encodeURIComponent(schemeId)), { headers });
      },
      updateDocumentReadiness(scheme_id: string | null, document_id: string, status: import("./documentChecklist").DocumentStatus) {
        return post<import("./documentChecklist").Readiness>("documents/readiness", { scheme_id, document_id, status });
      },
      async scan(kind: DocumentKind, image: Blob) {
        const form = new FormData();
        form.append("document_type", kind);
        form.append("demo_acknowledged", "true");
        form.append("image", image);
        const result = await post<{
          mode: string;
          scan_id: string;
          document_type: DocumentKind;
          proposed_fields: Fields;
          masked_reference?: string | null;
          missing_fields?: string[];
          warnings?: string[];
          confirmation_state: string;
        }>("documents/scan", form);
        if (
          result.document_type !== kind ||
          result.confirmation_state !== "proposed" ||
          !result.scan_id
        )
          throw Error("SCAN");
        return {
          scan_id: result.scan_id,
          document_type: kind,
          confirmation_state: "proposed",
          masked_reference: result.masked_reference ?? null,
          missing_fields: Array.isArray(result.missing_fields) ? result.missing_fields : [],
          warnings: Array.isArray(result.warnings) ? result.warnings : [],
          fields: result.proposed_fields ?? {},
        } satisfies Scan;
      },
      async confirmDocument(scan: Scan, fields: Fields) {
        const result = await post<{
          mode: string;
          scan_id: string;
          confirmation_state: string;
          masked_reference?: string | null;
          fields?: Fields;
        }>("documents/" + encodeURIComponent(scan.scan_id) + "/confirm", {
          fields,
        });
        if (
          result.scan_id !== scan.scan_id ||
          result.confirmation_state !== "confirmed"
        )
          throw Error("SCAN");
        return {
          ...scan,
          confirmation_state: "confirmed",
          masked_reference: result.masked_reference ?? null,
          fields: result.fields ?? fields,
        } satisfies Scan;
      },
      async deleteDocument(scanId: string) {
        if (!scanId) throw Error("SCAN");
        await request<void>("/api/v1/documents/" + encodeURIComponent(scanId), {
          method: "DELETE",
          headers,
        });
      },
      async businessReport() {
        const data = await request<{ mode: string; report: BusinessReportSummary | null }>(
          "/api/v1/documents/report",
          { headers },
        );
        if (data.mode !== "live") throw Error("MODE");
        return data.report;
      },
      async generateBusinessReport() {
        const data = await post<{ mode: string; report: BusinessReportSummary | null }>(
          "documents/report",
          {},
        );
        if (!data.report || !data.report.report_id) throw Error("REPORT");
        return data.report;
      },
      downloadBusinessReport(reportId: string) {
        if (!reportId) throw Error("REPORT");
        return request<Uint8Array>(
          "/api/v1/documents/report/" + encodeURIComponent(reportId) + "/download",
          { headers },
          true,
        );
      },
      async guidance() {
        const data = await request<{ mode: string; guides: GuideItem[] }>(
          "/api/v1/documents/guidance",
          { headers },
        );
        if (data.mode !== "live" || !Array.isArray(data.guides)) throw Error("GUIDANCE");
        return data.guides;
      },
      async saveGuidanceProgress(guideId: GuideId, completed_steps: string[]) {
        const data = await post<{ mode: string; guide: GuideItem }>(
          "documents/guidance/" + encodeURIComponent(guideId) + "/progress",
          { completed_steps },
        );
        if (!data.guide || data.guide.id !== guideId) throw Error("GUIDANCE");
        return data.guide;
      },
      downloadGuidanceSheet(guideId: GuideId) {
        return request<Uint8Array>(
          "/api/v1/documents/guidance/" + encodeURIComponent(guideId) + "/sheet",
          { headers },
          true,
        );
      },
      async readinessPack(revision: number) {
        const pack = await post<{
          mode: string;
          pack_id: string;
          profile_revision: number;
        }>("documents/packs", {});
        if (pack.profile_revision !== revision) throw Error("STALE");
        return request<Uint8Array>(
          "/api/v1/documents/packs/" +
            encodeURIComponent(pack.pack_id) +
            "/download",
          { headers },
          true,
        );
      },
      pilot(input: PilotInput, profile_revision: number) {
        return post<PilotResult>("business/pilot", {
          ...input,
          profile_revision,
        });
      },
      matchSchemes(loan_amount_paise: number, profile_revision: number) {
        return post<
          (Scheme & { mode: "live" }) | { mode: "live"; schemes: Scheme[] }
        >("schemes/match", { loan_amount_paise, profile_revision });
      },
      analyze(scenario: Fields, profile_revision: number) {
        return post("business/analyze", { scenario, profile_revision });
      },
      respond(scenario: Fields, profile_revision: number) {
        return post<{ mode: string; text: string }>("conversation/respond", {
          intent: "business_analysis",
          scenario,
          profile_revision,
        });
      },
      tasks() {
        return request<unknown>("/api/v1/tasks", { headers });
      },
      updateTask(id: string, status: "pending" | "completed") {
        if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw Error("TASK");
        return request<unknown>("/api/v1/tasks/" + id, {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
      },
      async transcribe(uri: string, language: string, audioBytes?: Uint8Array) {
        const ext = uri.split("?")[0].split(".").pop()?.toLowerCase() ?? "m4a";
        const audioTypes: Record<string, string> = {
          m4a: "audio/mp4",
          mp4: "audio/mp4",
          aac: "audio/aac",
          mp3: "audio/mpeg",
          wav: "audio/wav",
          webm: "audio/webm",
          ogg: "audio/ogg",
        };
        const safeExt = audioTypes[ext] ? ext : "m4a";
        const form = new FormData();
        // Expo SDK 58 fetch rejects legacy { uri, name, type } objects; pass a Blob/bytes-backed part.
        const audioPart = audioBytes
          ? {
              name: `idea.${safeExt}`,
              type: audioTypes[safeExt],
              bytes: async () => audioBytes,
            }
          : new Blob([], { type: audioTypes[safeExt] });
        form.append("audio", audioPart as unknown as Blob);
        form.append("language", language);
        form.append("demo_acknowledged", "true");
        const result = await post<{ mode: string; transcript: string }>(
          "voice/transcribe",
          form,
        );
        if (typeof result.transcript !== "string" || !result.transcript.trim())
          throw Error("TRANSCRIPT");
        return result.transcript;
      },
      async speak(text: string, language: "mr" | "hi" | "en", pace = 1.0) {
        return request<Uint8Array>("/api/v1/voice/speak", {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ text, language, pace }),
        });
      },
      async conversation() {
        const result = await request<{
          mode: "live";
          messages: StoredMessage[];
          memory: FounderMemorySnapshot;
          profile_revision: number;
        }>("/api/v1/conversation", { headers });
        if (result.mode !== "live" || !Array.isArray(result.messages))
          throw Error("MODE");
        return result;
      },
      async conversationMemory() {
        const result = await request<{
          mode: "live";
          memory: FounderMemorySnapshot;
        }>("/api/v1/conversation/memory", { headers });
        if (result.mode !== "live" || !result.memory) throw Error("MODE");
        return result.memory;
      },
      async assessBusiness(language: "mr" | "hi" | "en" = "mr") {
        const result = await post<BusinessAssessment>("conversation/assess", { language });
        if (!result.unit_economics || !result.status) throw Error("ASSESSMENT");
        return result;
      },
      async roadmap() {
        const result = await request<{
          mode: "live";
          roadmap: RoadmapData | null;
        }>("/api/v1/conversation/roadmap", { headers });
        if (result.mode !== "live") throw Error("MODE");
        return result.roadmap;
      },
      async generateRoadmap(language: "mr" | "hi" | "en" = "mr") {
        const result = await post<{
          mode: "live";
          roadmap: RoadmapData | null;
        }>("conversation/roadmap", { language });
        if (!result.roadmap || !Array.isArray(result.roadmap.actions) || result.roadmap.actions.length !== 3)
          throw Error("ROADMAP_PROVIDER_ERROR");
        return result.roadmap;
      },
      async updateRoadmapAction(actionId: string, status: "pending" | "completed") {
        if (!/^[a-zA-Z0-9_-]+$/.test(actionId)) throw Error("INVALID_INPUT");
        const result = await request<{
          mode: "live";
          roadmap: RoadmapData | null;
        }>("/api/v1/conversation/roadmap/actions/" + encodeURIComponent(actionId), {
          method: "PATCH",
          headers: { ...headers, "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
        if (result.mode !== "live" || !result.roadmap) throw Error("ROADMAP_PROVIDER_ERROR");
        return result.roadmap;
      },
      async conversationTurn(
        message: string,
        history: { role: "user" | "assistant"; content: string }[],
        language: "mr" | "hi" | "en" = "mr",
      ) {
        const result = await post<{
          mode: "live";
          reply: string;
          language: "mr" | "hi" | "en";
          ready_for_summary: boolean;
          memory?: FounderMemorySnapshot;
          profile_revision?: number;
          assessment?: BusinessAssessment | null;
        }>("conversation/turn", {
          message,
          history,
          language,
          synthetic_acknowledged: true,
        });
        if (typeof result.reply !== "string" || !result.reply.trim())
          throw Error("CONVERSATION_PROVIDER_ERROR");
        return result;
      },
      async extract(text: string, profile_revision: number, language: "mr" | "hi" | "en" = "mr") {
        const result = await post<{
          mode: string;
          proposed_patch: Fields;
          response_text: string;
          questions?: string[];
        }>("conversation/extract", { text, profile_revision, language, synthetic_acknowledged: true }, true);
        const patch = result.proposed_patch;
        if (
          !patch ||
          typeof patch !== "object" ||
          Array.isArray(patch) ||
          typeof result.response_text !== "string" ||
          !result.response_text.trim()
        )
          throw Error("PATCH");
        return result;
      },
      async confirm(fields: Fields, expected_revision: number) {
        if (!profile) throw Error("FORBIDDEN");
        const next = validate(
          await post<Profile>("founder/confirm", { fields, expected_revision }),
        );
        if (
          next.founder_id !== profile.founder_id ||
          next.profile_revision <= expected_revision ||
          Object.entries(fields).some(
            ([k, v]) => next.confirmed_fields[k] !== v,
          )
        )
          throw Error("PROFILE");
        return next;
      },
    };
  } catch (error) {
    try { await logout(); } catch { /* Preserve the original authentication error. */ }
    throw error;
  }
}
export function signIn(base: string, password: string, username = "sunita", expectedRole?: AccountRole) {
  return authenticate(base, "login", { username, password }, expectedRole);
}
export function signUp(base: string, input: SignUpInput) {
  return authenticate(base, "signup", input, input.role);
}
export type SessionClient = Awaited<ReturnType<typeof signIn>>;
export type Fields = Record<string, string | number>;
export async function checkFounder(base: string, password: string) {
  const client = await signIn(base, password);
  await client.logout();
  if (!client.profile) throw Error("PROFILE");
  return client.profile;
}
function validate(p: Profile) {
  if (
    p.mode !== "live" ||
    !p.founder_id ||
    !Number.isSafeInteger(p.profile_revision) ||
    p.profile_revision < 0 ||
    !p.confirmed_fields ||
    typeof p.confirmed_fields !== "object" ||
    Array.isArray(p.confirmed_fields)
  )
    throw Error("PROFILE");
  return p;
}
