export const statuses = ["saved", "preparing", "opened_portal", "submitted", "approved", "rejected"] as const;
export type Status = (typeof statuses)[number];
export type Progress = {
  scheme_id: string;
  status: Status;
  revision: number;
  created_at: number;
  updated_at: number;
  opened_at: number | null;
};
export type Tracker = {
  mode: "live";
  portals: Record<string, string>;
  reviewed_on: string;
  applications: Progress[];
};

// Pin whole URLs independently of server data. Never append profile or session data.
const destinations = new Map([
  ["PMMY", "https://www.jansamarth.in/home"],
  ["WEAVER_MUDRA", "https://www.jansamarth.in/home"],
  ["PMEGP_NEW", "https://pmegp.msme.gov.in/"],
  ["PM_SVANIDHI", "https://pmsvanidhi.mohua.gov.in/"],
  ["PM_VISHWAKARMA", "https://pmvishwakarma.gov.in/"],
]);

export function portalFor(data: Tracker, scheme: string, now: number) {
  const exact = destinations.get(scheme);
  const age = now - Date.parse(data.reviewed_on + "T00:00:00+05:30");
  return exact && data.portals[scheme] === exact && age >= 0 && age < 181 * 86400000 ? exact : null;
}

export async function launchPortal(
  data: Tracker,
  scheme: string,
  open: (url: string) => Promise<unknown>,
  now = Date.now(),
) {
  const url = portalFor(data, scheme, now);
  if (!url) throw Error("UNVERIFIED_PORTAL");
  if ((await open(url)) === false) throw Error("OPEN_FAILED");
}

export function readTracker(data: Tracker) {
  if (
    data.mode !== "live" ||
    !Array.isArray(data.applications) ||
    !data.portals ||
    typeof data.portals !== "object" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(data.reviewed_on)
  )
    throw Error("TRACKER");
  const ids = new Set<string>();
  for (const row of data.applications) {
    if (
      typeof row.scheme_id !== "string" ||
      !/^[A-Z0-9_]+$/.test(row.scheme_id) ||
      ids.has(row.scheme_id) ||
      !statuses.includes(row.status) ||
      !Number.isSafeInteger(row.revision) ||
      row.revision < 1 ||
      ![row.created_at, row.updated_at, row.opened_at ?? row.updated_at].every(
        (n) => Number.isSafeInteger(n) && n > 0 && n <= 8640000000000000,
      ) ||
      row.created_at > row.updated_at ||
      (row.opened_at !== null && (row.opened_at < row.created_at || row.opened_at > row.updated_at))
    )
      throw Error("PROGRESS");
    ids.add(row.scheme_id);
  }
  return data;
}
