import test from "node:test";
import assert from "node:assert/strict";
import {
  emptyCriteria,
  filterDirectory,
  rankDirectory,
  removeFilter,
} from "../src/services/network.ts";

const mentor = {
  id: "m1",
  role: "mentor",
  city: " Nashik ",
  display_name: "Rupa Kale",
  details: {
    industry: " Clothing ",
    languages: ["mr", "hi"],
    specialty: { en: "Blouse patterns", mr: "ब्लाउजचे नमुने", hi: "ब्लाउज के पैटर्न" },
  },
};
const supplier = {
  id: "s1",
  role: "supplier",
  city: "नाशिक",
  display_name: "Sangam Cartons",
  details: {
    industry: "पैकेजिंग",
    small_order: true,
    specialty: { en: "Shipping boxes", mr: "पुठ्ठ्याचे बॉक्स", hi: "गत्ते के डिब्बे" },
  },
};
const rows = [
  mentor,
  {
    ...mentor,
    id: "m2",
    city: "नासिक",
    details: { ...mentor.details, languages: ["en"] },
  },
  {
    ...mentor,
    id: "m3",
    city: "NASHIK",
    details: { ...mentor.details, industry: "retail" },
  },
  {
    ...mentor,
    id: "m4",
    city: "Nashik",
    details: { ...mentor.details, specialty: { en: "Sales" } },
  },
  {
    ...mentor,
    id: "m5",
    city: "Nashik",
    trade: "clothing",
    details: undefined,
  },
  {
    ...mentor,
    id: "pune",
    city: "Pune",
    display_name: "Nashik Sales",
    matched: true,
    details: { ...mentor.details, background: { en: "Trained in Nashik" } },
  },
  supplier,
  {
    ...supplier,
    id: "s2",
    details: { ...supplier.details, small_order: false },
  },
  { ...supplier, id: "s3", details: { ...supplier.details, industry: "food" } },
];

test("Nashik uses the actual city, never Pune mentions or ranked padding", () => {
  for (const city of [" Nashik  ", "NASHIK", "नाशिक", "नासिक"]) {
    for (const result of [
      filterDirectory(rows, "mentor", "", { city }),
      filterDirectory(rows, "mentor", city, {}),
    ]) {
      assert.deepEqual(
        rankDirectory(result).map((p) => p.id),
        ["m1", "m2", "m3", "m4", "m5"],
      );
      assert.ok(
        result.every((p) =>
          ["nashik", "नाशिक", "नासिक"].includes(p.city.trim().toLowerCase()),
        ),
      );
    }
  }
  assert.deepEqual(
    filterDirectory(rows, "all", "Nashik", { city: "Pune" }),
    [],
  );
});

test("all mentor criteria AND partial mixed-case search must match", () => {
  const filters = {
    city: "नासिक",
    industry: "कपडे",
    language: " Hindi ",
    expertise: "blouse   PATTERNS",
  };
  for (const q of ["   rUp   kAL  ", "ब्लाउजचे", "पैटर्न", "cloTh", "नाशिक KAL"]) {
    const found = filterDirectory(rows, "mentor", q, filters);
    assert.deepEqual(found, [mentor]);
  }
  assert.deepEqual(filterDirectory(rows, "mentor", "missing", filters), []);
  assert.deepEqual(
    filterDirectory(rows, "mentor", "", {
      ...filters,
      expertise: "ब्लाउज के पैटर्न",
    }),
    [mentor],
  );
  assert.deepEqual(
    filterDirectory([rows[4]], "mentor", "", { industry: "clothing" }),
    [],
  );
  assert.deepEqual(
    filterDirectory([rows[4]], "mentor", "", { expertise: "clothing" }),
    [],
  );
});

test("supplier category, location, small orders and product search intersect", () => {
  for (const category of [" पॅकेजिंग ", " PACKAGING ", "पैकेजिंग"]) {
    const found = filterDirectory(rows, "supplier", "Ship बॉक्स", {
      category,
      city: "Nashik",
      small: true,
    });
    assert.deepEqual(found, [supplier]);
    assert.ok(
      found.every(
        (p) =>
          p.details.small_order === true &&
          p.details.industry === "पैकेजिंग" &&
          p.city === "नाशिक",
      ),
    );
  }
});

test("removing one chip preserves others, clearing or switching sections resets criteria", () => {
  const filters = { category: "packaging", city: "Nashik", small: true };
  const remaining = removeFilter(filters, "small");
  assert.deepEqual(remaining, { category: "packaging", city: "Nashik" });
  assert.equal(filterDirectory(rows, "supplier", "", remaining).length, 2);
  const reset = emptyCriteria();
  assert.deepEqual(reset, { query: "", filters: {} });
  for (const role of ["supplier", "mentor"]) {
    assert.deepEqual(
      filterDirectory(rows, role, reset.query, reset.filters),
      rows.filter((p) => p.role === role),
    );
  }
});

test("realistic demo names match partial, compact, Marathi and mixed searches", () => {
  const food = {
    ...mentor,
    display_name: "Vidya More",
    demo: true,
    city: "Pune",
    trade: "food advice",
  };
  for (const query of [
    "vid",
    "  VIDYA   more ",
    "vidyamore",
    "विद्या मोरे",
    "More पुणे",
    "mentor vidya",
  ]) {
    assert.deepEqual(filterDirectory([food, mentor], "mentor", query, {}), [
      food,
    ]);
  }
  assert.deepEqual(
    filterDirectory([food], "mentor", "Vidya", { city: "Nashik" }),
    [],
  );
  assert.deepEqual(filterDirectory([food], "supplier", "Vidya", {}), []);
});

test("supplier product, language and delivery are combined with category and location", () => {
  const pack = {
    ...supplier,
    demo: true,
    display_name: "Sangam Cartons",
    details: { ...supplier.details, languages: ["hi", "mr"], delivery: "both" },
  };
  const options = {
    product: "Shipping boxes",
    category: "packaging",
    language: "Hindi",
    delivery: "pickup",
    city: "Nashik",
    small: true,
  };
  assert.deepEqual(filterDirectory([pack], "supplier", "संगम", options), [pack]);
  assert.deepEqual(
    filterDirectory([pack], "supplier", "Sang", {
      ...options,
      delivery: "delivery",
    }),
    [pack],
  );
  for (const bad of [
    { product: "Jars" },
    { language: "English" },
    { delivery: "remote" },
    { city: "Pune" },
    { category: "food" },
  ]) {
    assert.deepEqual(
      filterDirectory([pack], "supplier", "Sang", { ...options, ...bad }),
      [],
    );
  }
});
