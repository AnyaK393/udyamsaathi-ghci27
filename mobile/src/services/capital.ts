// Phase 0 proposed_for_mobile_review + master spec demo. No local finance rules.
export const pilotExample = {
  qty: 100,
  price_paise: 6500,
  advance_percent: 50,
  unit_variable_cost_paise: 5200,
  upfront_expenses_paise: 0,
  allocated_savings_paise: 100000,
};
export type PilotInput = typeof pilotExample;
export type PilotResult = {
  mode: "live" | "fixture";
  advance_paise: number;
  variable_cash_gap_paise: number;
  allocated_savings_paise: number;
  remaining_gap_paise: number;
};
export function fixturePilot(input: PilotInput): PilotResult {
  if (
    Object.keys(pilotExample).some(
      (k) =>
        input[k as keyof PilotInput] !== pilotExample[k as keyof PilotInput],
    )
  )
    throw Error("SAMPLE");
  return {
    mode: "fixture",
    advance_paise: 325000,
    variable_cash_gap_paise: 195000,
    allocated_savings_paise: 100000,
    remaining_gap_paise: 95000,
  };
}
export function checkPilot(r: PilotResult, input: PilotInput) {
  if (
    r.mode !== "live" ||
    r.allocated_savings_paise !== input.allocated_savings_paise ||
    ![r.advance_paise, r.variable_cash_gap_paise, r.remaining_gap_paise].every(
      (n) => Number.isSafeInteger(n) && n >= 0,
    )
  )
    throw Error("PILOT");
  return r;
}
export const creditExample = 18000000;
export const sources = {
  G1: [
    "DFS · PMMY",
    "https://financialservices.gov.in/pradhan-mantri-mudra-yojana-pmmy",
  ],
  G2: [
    "MSME · 2025–26",
    "https://www.msme.gov.in/static/uploads/2026/05/1bfda06b460e72543530b40817573495.pdf#page=89",
  ],
  G3: ["KVIC · PMEGP", "https://www.kviconline.gov.in/pmegpeportal/"],
};
export type Scheme = {
  mode?: "fixture" | "live";
  scheme_id: string;
  eligibility: "MATCH" | "NO_MATCH" | "NEEDS_INFO" | "NOT_SUPPORTED";
  availability: "UNVERIFIED" | "PAUSED" | "OPEN";
  last_verified_at: string | null;
  source_ids: (keyof typeof sources)[];
  reason_codes?: string[];
  missing_checks: string[];
  rule_version: string;
  retrieval_mode?: "reviewed_card_fallback" | "local_vector";
  loan_amount_paise?: number;
};
export const schemeExamples: Scheme[] = [
  {
    mode: "fixture",
    scheme_id: "PMMY_KISHORE",
    eligibility: "MATCH",
    availability: "UNVERIFIED",
    source_ids: ["G1"],
    last_verified_at: null,
    rule_version: "draft",
    loan_amount_paise: creditExample,
    reason_codes: ["AMOUNT_IN_KISHORE_BAND"],
    missing_checks: ["lender-specific criteria", "current availability"],
  },
  {
    mode: "fixture",
    scheme_id: "PMEGP",
    eligibility: "NEEDS_INFO",
    availability: "UNVERIFIED",
    source_ids: ["G2", "G3"],
    last_verified_at: null,
    rule_version: "draft",
    reason_codes: ["HISTORICAL_CYCLE"],
    missing_checks: ["current availability"],
  },
];
export function checkSchemes(
  response: Scheme | { mode: "live"; schemes: Scheme[] },
  amount: number,
) {
  const rows = "schemes" in response ? response.schemes : [response];
  const strings = (a: unknown): a is string[] =>
    Array.isArray(a) && a.every((x) => typeof x === "string" && x.trim());
  if (
    response.mode !== "live" ||
    !Array.isArray(rows) ||
    !rows.length ||
    rows.some(
      (s) =>
        !s ||
        s.mode === "fixture" ||
        typeof s.scheme_id !== "string" ||
        !s.scheme_id ||
        (s.loan_amount_paise !== undefined && s.loan_amount_paise !== amount) ||
        !["MATCH", "NO_MATCH", "NEEDS_INFO", "NOT_SUPPORTED"].includes(
          s.eligibility,
        ) ||
        !["OPEN", "PAUSED", "UNVERIFIED"].includes(s.availability) ||
        !strings(s.missing_checks) ||
        (s.reason_codes !== undefined && !strings(s.reason_codes)) ||
        !strings(s.source_ids) ||
        !s.source_ids.length ||
        s.source_ids.some((id) => !Object.hasOwn(sources, id)) ||
        (s.last_verified_at != null && typeof s.last_verified_at !== "string"),
    )
  )
    throw Error("SCHEME");
  return rows.map((s) => {
    const date = s.last_verified_at;
    const valid =
      date &&
      Number.isFinite(Date.parse(date)) &&
      Date.parse(date) <= Date.now();
    return valid
      ? s
      : { ...s, last_verified_at: null, availability: "UNVERIFIED" as const };
  });
}
