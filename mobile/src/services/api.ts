import type { PilotInput, PilotResult, Scheme } from "./capital";
export type NetworkProfile = {
  id: string;
  role: "supplier" | "mentor";
  status?: "pending" | "accepted" | "declined";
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
    const { id, role, opted_in, status } = item as Record<string, unknown>;
    if (
      opted_in !== true ||
      typeof id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,80}$/.test(id) ||
      seen.has(id) ||
      (role !== "supplier" && role !== "mentor")
    )
      continue;
    seen.add(id);
    if (status === "pending" || status === "accepted" || status === "declined")
      profiles.push({ id, role, status });
    else profiles.push({ id, role });
  }
  return profiles;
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

export async function signIn(base: string, password: string) {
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
      pdf || path.endsWith("/scan") ? 30000 : 12000,
    );
    try {
      const res = await fetch(base.replace(/\/+$/, "") + path, {
        ...init,
        signal: controller.signal,
      });
      if (!res.ok) {
        if (res.status === 409) throw Error("STALE");
        const body: ApiError = await res.json();
        throw Error(body.error.code);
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
      return res.status === 204 ? (undefined as T) : await res.json();
    } finally {
      clearTimeout(timer);
    }
  }
  const health = await request<Health>("/health");
  if (health.status !== "ready" || health.synthetic_only !== true)
    throw Error("HEALTH");
  const session = await request<Session>("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "sunita", password }),
  });
  if (
    !session.access_token ||
    session.token_type !== "bearer" ||
    session.mode !== "live" ||
    session.role !== "founder"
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
    const profile = validate(
      await request<Profile>("/api/v1/founder", { headers }),
    );
    return {
      profile,
      logout,
      async directory() {
        return directoryProfiles(
          await request<{ mode: string; profiles: unknown[] }>(
            "/api/v1/network/directory",
            { headers },
          ),
        );
      },
      async requestIntroduction(id: string, consent: boolean) {
        if (consent !== true || !/^[a-zA-Z0-9_-]{1,80}$/.test(id))
          throw Error("CONSENT");
        const result = await post<{
          mode: string;
          status: string;
          profile_id?: string;
        }>("network/connect", { profile_id: id, consent: true });
        if (
          (result.profile_id !== undefined && result.profile_id !== id) ||
          (result.status !== "pending" &&
            result.status !== "accepted" &&
            result.status !== "declined")
        )
          throw Error("INTRODUCTION");
        return result.status;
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
      async transcribe(uri: string, language: string) {
        const form = new FormData();
        form.append("audio", {
          uri,
          name: "idea.m4a",
          type: "audio/mp4",
        } as unknown as Blob);
        form.append("language", language);
        form.append("demo_acknowledged", "true");
        const result = await post<{ mode: string; transcript: string }>(
          "voice/transcribe",
          form,
          true,
        );
        if (typeof result.transcript !== "string" || !result.transcript.trim())
          throw Error("TRANSCRIPT");
        return result.mode === "fixture"
          ? "नमुना · " + result.transcript
          : result.transcript;
      },
      async extract(text: string, profile_revision: number) {
        const result = await post<{
          mode: string;
          proposed_patch: Fields;
          response_text: string;
        }>("conversation/extract", { text, profile_revision }, true);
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
    await logout();
    throw error;
  }
}
export type SessionClient = Awaited<ReturnType<typeof signIn>>;
export type Fields = Record<string, string | number>;
export async function checkFounder(base: string, password: string) {
  const client = await signIn(base, password);
  await client.logout();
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
