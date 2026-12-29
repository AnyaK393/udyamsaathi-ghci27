export type Profile = {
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

export async function checkFounder(base: string, password: string) {
  const url = new URL(base);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw Error("HTTPS");
  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const res = await fetch(base.replace(/\/+$/, "") + path, {
        ...init,
        signal: controller.signal,
      });
      if (!res.ok) {
        const body: ApiError = await res.json();
        throw Error(body.error.code);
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
  // One-shot diagnostic. Never persist a demo session on a shared phone.
  try {
    const p = await request<Profile>("/api/v1/founder", { headers });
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
  } finally {
    await request("/api/v1/auth/session", { method: "DELETE", headers });
  }
}
