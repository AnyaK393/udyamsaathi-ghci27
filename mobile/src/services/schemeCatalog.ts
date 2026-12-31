type Local = Record<"mr" | "hi" | "en", string>;
export type CatalogScheme = {
  id: string;
  benefit: "loan" | "subsidy" | "grant";
  state: "IN" | "MH";
  verified_on: string;
  source: string;
  name: Local;
  limit: Local;
  audience: Local;
  details: Local;
};

export function readCatalog(data: { version: number; schemes: CatalogScheme[] }) {
  if (data.version !== 1 || !Array.isArray(data.schemes)) throw Error("CATALOG");
  const ids = new Set<string>();
  for (const row of data.schemes) {
    if (
      !/^[A-Z0-9_]+$/.test(row.id) ||
      ids.has(row.id) ||
      !["loan", "subsidy", "grant"].includes(row.benefit) ||
      !["MH", "IN"].includes(row.state) ||
      !/^https:\/\/(www\.pib\.gov\.in|lidcom\.maharashtra\.gov\.in)\//.test(row.source) ||
      !/^\d{4}-\d\d-\d\d$/.test(row.verified_on) ||
      !Number.isFinite(Date.parse(row.verified_on)) ||
      ![row.name, row.limit, row.audience, row.details].every((field) =>
        [field.en, field.hi, field.mr].every((value) => typeof value === "string" && value.trim()),
      )
    )
      throw Error("SCHEME");
    ids.add(row.id);
  }
  return data.schemes;
}

export function filterSchemes(rows: CatalogScheme[], query: string, benefit: string, state: string) {
  const search = query.trim().toLowerCase();
  return rows.filter(
    (row) =>
      (!benefit || benefit === row.benefit) &&
      (!state || state === row.state) &&
      [
        row.id.replaceAll("_", " "),
        ...Object.values(row.name),
        ...Object.values(row.limit),
        ...Object.values(row.audience),
      ].some((value) => value.toLowerCase().includes(search)),
  );
}

export type Plan = {
  funding_need_paise: number | null;
  own_contribution_paise: number | null;
  business_stage: "new" | "existing" | null;
  business_state: "MH" | "other" | null;
  capital_sector: "manufacturing" | "services" | "trade" | "allied" | "other" | null;
};
export type Fit = {
  scheme_id: string;
  status: "potential" | "needs_info" | "not_matched";
  band: string | null;
  checks: {
    rule: string;
    result: "pass" | "fail" | "unknown";
    evidence: string | number | null;
    source: string;
    verified_on: string;
  }[];
};
export type Assessment = {
  profile_revision: number;
  catalog_version: number;
  rule_version: string;
  plan: Plan;
  estimated_monthly_need_paise: number | null;
  fixed_costs_included: boolean;
  available_capital_paise: number | null;
  funding_gap_paise: number | null;
  conflicts: string[];
  matches: Fit[];
};

export function readAssessment(data: Assessment, rows: CatalogScheme[], minimumRevision = 0) {
  const amounts = [
    data.plan.funding_need_paise,
    data.plan.own_contribution_paise,
    data.estimated_monthly_need_paise,
    data.available_capital_paise,
    data.funding_gap_paise,
  ];
  if (
    data.catalog_version !== 1 ||
    !data.rule_version ||
    !Number.isSafeInteger(data.profile_revision) ||
    data.profile_revision < minimumRevision ||
    !amounts.every((n) => n === null || (Number.isSafeInteger(n) && n >= 0)) ||
    !Array.isArray(data.conflicts) ||
    data.matches.length !== rows.length ||
    new Set(data.matches.map((m) => m.scheme_id)).size !== rows.length
  )
    throw Error("ASSESSMENT");
  for (const fit of data.matches) {
    const row = rows.find((r) => r.id === fit.scheme_id);
    if (
      !row ||
      !fit.checks.length ||
      !fit.checks.every(
        (c) =>
          c.source === row.source &&
          c.verified_on === row.verified_on &&
          ["pass", "fail", "unknown"].includes(c.result),
      ) ||
      !["potential", "needs_info", "not_matched"].includes(fit.status)
    )
      throw Error("RULE");
  }
  return data;
}

export const sensitiveRules = new Set([
  "tarun_repaid",
  "adult",
  "family_slot",
  "credit_history_ok",
  "community_confirmed",
  "no_govt_family",
]);
export const planQuestions = [
  "business_stage",
  "business_state",
  "capital_sector",
  "funding_need_paise",
  "own_contribution_paise",
];
export function missingQuestions(data: Assessment, fit: Fit) {
  if (fit.status === "not_matched") return [];
  const questions = new Set<string>();
  for (const { rule, result } of fit.checks) {
    if (result !== "unknown" || rule === "review") continue;
    if (rule === "activity" || rule === "project_cost") {
      if (!data.plan.capital_sector) questions.add("capital_sector");
      if (rule === "project_cost" && data.plan.funding_need_paise === null) questions.add("funding_need_paise");
    } else if (rule === "mudra_limit") {
      if (data.funding_gap_paise === null) {
        if (data.plan.funding_need_paise === null && data.estimated_monthly_need_paise === null)
          questions.add("funding_need_paise");
        if (data.plan.own_contribution_paise === null && data.available_capital_paise === null)
          questions.add("own_contribution_paise");
      }
    } else
      questions.add(
        rule === "new_unit" ? "business_stage" : rule === "maharashtra" ? "business_state" : rule,
      );
  }
  return [...questions];
}
