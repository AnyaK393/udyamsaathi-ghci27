import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  readCatalog,
  filterSchemes,
  readAssessment,
  missingQuestions,
  sensitiveRules,
} from "../src/services/schemeCatalog.ts";

const data = JSON.parse(readFileSync(new URL("../../backend/knowledge/schemes.json", import.meta.url)));
const rows = readCatalog(data);
test("catalog filters intersect independently of multilingual search", () => {
  const ids = (q = "", benefit = "", state = "") => filterSchemes(rows, q, benefit, state).map((r) => r.id);
  assert.deepEqual(ids(" MUDRA "), ["PMMY", "WEAVER_MUDRA"]);
  assert.deepEqual(ids("मुद्रा", "loan", "IN"), ["PMMY"]);
  assert.deepEqual(ids("mudra", "subsidy"), ["WEAVER_MUDRA"]);
  assert.deepEqual(ids("mudra", "subsidy", "MH"), []);
  assert.deepEqual(ids("", "subsidy", "MH"), ["MH_LIDCOM"]);
  assert.deepEqual(ids("", "grant"), []);
  assert.equal(ids().length, rows.length);
});
test("reject unsafe or incomplete directory entries", () => {
  for (const patch of [
    { source: "https://www.pib.gov.in.evil.example/" },
    { source: "http://www.pib.gov.in/" },
    { name: { en: "Only" } },
    { verified_on: "" },
  ])
    assert.throws(() => readCatalog({ ...data, schemes: [{ ...rows[0], ...patch }] }));
});

test("only accept current, sourced results tied to this catalog", () => {
  const assessment = {
    profile_revision: 2,
    catalog_version: 1,
    rule_version: "1",
    conflicts: [],
    plan: { funding_need_paise: 3000000, own_contribution_paise: 1000000 },
    estimated_monthly_need_paise: null,
    available_capital_paise: null,
    funding_gap_paise: 2000000,
    matches: rows.map((row) => ({
      scheme_id: row.id,
      status: "needs_info",
      checks: [{ rule: "review", result: "unknown", source: row.source, verified_on: row.verified_on }],
    })),
  };
  assert.equal(readAssessment(assessment, rows, 2).funding_gap_paise, 2000000);
  assert.throws(() => readAssessment(assessment, rows, 3));
  for (const patch of [
    { catalog_version: 2 },
    { funding_gap_paise: -1 },
    { matches: [] },
    { matches: rows.map(() => assessment.matches[0]) },
  ])
    assert.throws(() => readAssessment({ ...assessment, ...patch }, rows));
  assessment.matches[0].checks[0].source = "https://invalid.example/";
  assert.throws(() => readAssessment(assessment, rows));
});

test("guided questions only ask for missing applicable facts", () => {
  const data = {
    plan: { funding_need_paise: null, own_contribution_paise: null },
    estimated_monthly_need_paise: null,
    available_capital_paise: 10000,
    funding_gap_paise: null,
  };
  const fit = {
    status: "needs_info",
    checks: ["activity", "mudra_limit", "review"].map((rule) => ({ rule, result: "unknown" })),
  };
  assert.deepEqual(missingQuestions(data, fit), ["capital_sector", "funding_need_paise"]);
  data.plan.capital_sector = "services";
  data.estimated_monthly_need_paise = 12000;
  assert.deepEqual(missingQuestions(data, fit), []);
  fit.checks = [
    { rule: "street_vendor", result: "pass" },
    { rule: "vendor_proof", result: "unknown" },
  ];
  assert.deepEqual(missingQuestions(data, fit), ["vendor_proof"]);
  assert.deepEqual(missingQuestions(data, { ...fit, status: "not_matched" }), []);
  assert.ok(sensitiveRules.has("community_confirmed"));
  data.plan.funding_need_paise = 0;
  assert.deepEqual(missingQuestions(data, { checks: [{ rule: "project_cost", result: "unknown" }] }), []);
});
