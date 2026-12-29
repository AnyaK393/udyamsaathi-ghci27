import type { Profile, Fields } from "./api";

export const inputs = {
  materials_paise: ["साहित्य", "Materials"],
  packaging_paise: ["पॅकिंग", "Packaging"],
  labor_paise: ["मजुरी", "Labour"],
  other_variable_paise: ["वाहतूक, नासाडी व इतर", "Transport, wastage and other"],
  price_paise: ["विक्री किंमत", "Selling price"],
  expected_units: ["महिन्याला अपेक्षित पाकिटे", "Projected packs per month"],
  fixed_cost_paise: ["मासिक स्थिर खर्च", "Monthly fixed costs"],
} as const;

export const example = {
  materials_paise: 2500,
  packaging_paise: 800,
  labor_paise: 1000,
  other_variable_paise: 900,
  expected_units: 300,
  fixed_cost_paise: 150000,
};

export type Estimate = {
  price_paise: number;
  unit_variable_cost_paise: number;
  unit_contribution_paise: number;
  monthly_contribution_paise: number;
  fixed_cost_paise: number;
  break_even_units: number | null;
  margin_percent?: number;
  operating_surplus_paise?: number;
  assumption: string;
  warnings: string[];
};

export function sampleEstimate(fields: Fields): Estimate {
  const price = fields.price_paise;
  if (
    ![5000, 6500].includes(Number(price)) ||
    typeof price !== "number" ||
    Object.entries(example).some(([key, value]) => fields[key] !== value)
  )
    throw Error("SAMPLE");
  return {
    price_paise: price,
    unit_variable_cost_paise: 5200,
    fixed_cost_paise: 150000,
    assumption: "",
    warnings: [],
    ...(price === 5000
      ? {
          unit_contribution_paise: -200,
          monthly_contribution_paise: -60000,
          break_even_units: null,
        }
      : {
          unit_contribution_paise: 1300,
          monthly_contribution_paise: 390000,
          break_even_units: 116,
          margin_percent: 20,
          operating_surplus_paise: 240000,
        }),
  };
}

export function readEstimate(
  data: unknown,
  fields: Fields,
  revision: number,
): Estimate {
  const r = data as Estimate & {
    mode: string;
    currency: string;
    profile_revision: number;
  };
  if (
    r?.mode !== "live" ||
    r.currency !== "INR" ||
    r.profile_revision !== revision ||
    r.price_paise !== fields.price_paise ||
    r.fixed_cost_paise !== fields.fixed_cost_paise ||
    !Number.isSafeInteger(r.unit_variable_cost_paise) ||
    r.unit_variable_cost_paise < 0 ||
    !Number.isSafeInteger(r.unit_contribution_paise) ||
    !Number.isSafeInteger(r.monthly_contribution_paise) ||
    (r.unit_contribution_paise <= 0
      ? r.break_even_units !== null
      : r.break_even_units === null ||
        !Number.isSafeInteger(r.break_even_units) ||
        r.break_even_units < 0) ||
    (r.margin_percent != null && !Number.isFinite(r.margin_percent)) ||
    (r.operating_surplus_paise != null &&
      !Number.isSafeInteger(r.operating_surplus_paise)) ||
    typeof r.assumption !== "string" ||
    !Array.isArray(r.warnings) ||
    r.warnings.some((w) => typeof w !== "string")
  )
    throw Error("ESTIMATE");
  return r;
}

export type Task = {
  id: string;
  title: string;
  why: string;
  timeframe: string;
  status: "pending" | "completed";
};
export function readTasks(data: unknown): Task[] {
  const result = data as { mode: string; tasks: Task[] };
  if (
    result?.mode !== "live" ||
    !Array.isArray(result.tasks) ||
    result.tasks.length > 3 ||
    new Set(result.tasks.map((t) => t.id)).size !== result.tasks.length ||
    result.tasks.some(
      (t) =>
        ![t.id, t.title, t.why, t.timeframe].every(
          (v) => typeof v === "string" && v.trim(),
        ) || !["pending", "completed"].includes(t.status),
    )
  )
    throw Error("TASKS");
  return result.tasks;
}

export function reviseFixture(
  profile: Profile,
  fields: Fields,
  ids = profile.fixture_tasks,
): Profile {
  if (profile.mode !== "fixture") throw Error("MODE");
  return {
    ...profile,
    profile_revision: profile.profile_revision + 1,
    confirmed_fields: { ...profile.confirmed_fields, ...fields },
    fixture_tasks: ids,
  };
}
