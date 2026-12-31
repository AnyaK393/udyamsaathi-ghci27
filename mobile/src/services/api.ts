import type { PilotInput, PilotResult, Scheme } from "./capital";
export type NetworkProfile = {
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
  status?: "pending" | "accepted" | "declined";
};
export type Introduction = {
  intro_id: string;
  recipient_id: string;
  sender_id: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED" | "REVOKED" | "EXPIRED";
  can_handoff: boolean;
  other_profile?: NetworkProfile;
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

export function withRequestStatus(profiles: NetworkProfile[], requests: Introduction[]) {
  const active = requests.filter(row => row.status === "PENDING" || row.status === "ACCEPTED");
  const visible = [...profiles, ...active.filter(row => row.other_profile && !profiles.some(person => person.id === row.recipient_id)).map(row => row.other_profile!)];
  return visible.map(person => {
    const intro = active.find(row => row.recipient_id === person.id);
    return intro ? { ...person, intro_id: intro.intro_id, can_handoff: intro.can_handoff, status: intro.status === "ACCEPTED" ? "accepted" as const : "pending" as const } : person;
  });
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

export type DocumentKind = "aadhaar" | "pan" | "utility" | "quotation";
export type Scan = {
  scan_id: string;
  document_type: DocumentKind;
  confirmation_state: "proposed" | "confirmed";
  fields: Fields;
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
      pdf || path.endsWith("/scan") || path.endsWith("/transcribe") || path.endsWith("/conversation/turn") || path.endsWith("/conversation/assess") || path.endsWith("/conversation/roadmap") || path.endsWith("/voice/speak") ? 30000 : 12000,
    );
    try {
      const res = await fetch(base.replace(/\/+$/, "") + path, {
        ...init,
        signal: controller.signal,
      });
      if (!res.ok) {
        if (res.status === 409 && path !== "/api/v1/auth/signup") throw Error("STALE");
        let code = `HTTP_${res.status}`;
        try {
          const body: ApiError = await res.json();
          if (body?.error?.code) code = body.error.code;
        } catch {
          /* Keep HTTP status code when response is not JSON. */
        }
        throw Error(code);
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
      async directory() {
        return directoryProfiles(
          await request<{ mode: string; profiles: unknown[] }>(
            "/api/v1/network/profiles",
            { headers },
          ),
        );
      },
      async requestIntroduction(id: string, consent: boolean, role: "mentor" | "supplier" = "supplier") {
        if (consent !== true || !/^[a-zA-Z0-9_-]{1,80}$/.test(id))
          throw Error("CONSENT");
        const result = await post<Introduction & { mode: string }>("network/requests", {
          recipient_id: id,
          purpose: role === "mentor" ? "mentor_guidance" : "supply_inquiry",
          consent_to_share_contact_on_accept: true,
        });
        if (result.recipient_id !== id || !result.intro_id || !["PENDING", "ACCEPTED"].includes(result.status))
          throw Error("INTRODUCTION");
        return result;
      },
      async requests() {
        const result = await request<{ mode: string; requests: Introduction[] }>("/api/v1/network/requests", { headers });
        if (result.mode !== "live" || !Array.isArray(result.requests)) throw Error("REQUESTS");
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
      decide(id: string, decision: "ACCEPTED" | "DECLINED", consent: boolean) {
        if (decision === "ACCEPTED" && !consent) throw Error("CONSENT");
        return post<Introduction & { mode: string }>("network/requests/" + encodeURIComponent(id) + "/decision", {
          decision, consent_to_exchange_contact: consent,
        });
      },
      withdraw(id: string) {
        return post<Introduction & { mode: string }>("network/requests/" + encodeURIComponent(id) + "/withdraw", {});
      },
      async handoff(id: string) {
        const result = await request<{ mode: string; url: string }>("/api/v1/network/requests/" + encodeURIComponent(id) + "/whatsapp", { headers });
        if (result.mode !== "live" || !/^https:\/\/wa\.me\/[1-9]\d{7,14}\?text=/.test(result.url)) throw Error("HANDOFF");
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
          fields: result.proposed_fields,
        } satisfies Scan;
      },
      async confirmDocument(scan: Scan, fields: Fields) {
        const result = await post<{
          mode: string;
          scan_id: string;
          confirmation_state: string;
        }>("documents/" + encodeURIComponent(scan.scan_id) + "/confirm", {
          fields,
        });
        if (
          result.scan_id !== scan.scan_id ||
          result.confirmation_state !== "confirmed"
        )
          throw Error("SCAN");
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
