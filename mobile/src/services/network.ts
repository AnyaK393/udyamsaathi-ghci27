import type { NetworkProfile } from "./api";
export type Locale = "mr" | "en" | "hi";
export type Listing = {
  specialty: Record<Locale, string>;
  industry: string;
  industries?: string[];
  background?: Record<Locale, string>;
  languages: string[];
  years?: number;
  guidance?: string;
  availability?: string;
  price?: number;
  minimum?: number;
  delivery?: string;
  unit?: string;
  small_order?: boolean;
};
export type Section = "all" | "mentor" | "supplier" | "connections";
export type FilterKey =
  | "product"
  | "delivery"
  | "category"
  | "industry"
  | "city"
  | "language"
  | "expertise";
export type Filters = Partial<Record<FilterKey, string>> & { small?: boolean };
const labels: Record<string, [string, string, string]> = {
  food: ["Food", "खाद्यपदार्थ", "खाद्य उत्पाद"],
  packaging: ["Packaging", "पॅकेजिंग", "पैकेजिंग"],
  clothing: ["Clothing", "कपडे", "कपड़े"],
  farm: ["Dairy & agriculture", "दुग्धव्यवसाय व शेती", "डेयरी और खेती"],
  beauty: [
    "Beauty & personal care",
    "सौंदर्य व वैयक्तिक निगा",
    "सौंदर्य और व्यक्तिगत देखभाल",
  ],
  services: ["Local services", "स्थानिक सेवा", "स्थानीय सेवाएँ"],
  retail: ["Retail", "किरकोळ विक्री", "खुदरा बिक्री"],
  craft: ["Handicrafts", "हस्तकला", "हस्तशिल्प"],
  logistics: ["Logistics", "वाहतूक", "परिवहन"],
  business: ["Business services", "व्यवसाय सेवा", "व्यापार सेवाएँ"],
  mr: ["Marathi", "मराठी", "मराठी"],
  hi: ["Hindi", "हिंदी", "हिन्दी"],
  en: ["English", "इंग्रजी", "अंग्रेज़ी"],
  gu: ["Gujarati", "गुजराती", "गुजराती"],
  kn: ["Kannada", "कन्नड", "कन्नड़"],
  pickup: ["Pickup", "स्वतः घेऊन जा", "खुद लें"],
  delivery: ["Delivery", "घरपोच", "डिलीवरी"],
  both: ["Delivery or pickup", "घरपोच किंवा स्वतः घेऊन जा", "डिलीवरी या खुद लें"],
  remote: ["Online", "ऑनलाइन", "ऑनलाइन"],
  voice: ["Voice call", "फोनवर मार्गदर्शन", "फ़ोन पर मार्गदर्शन"],
  whatsapp: ["WhatsApp", "WhatsApp", "WhatsApp"],
  weekends: ["Weekends", "शनिवार व रविवार", "शनिवार और रविवार"],
  weekdays: ["Monday–Friday", "सोमवार ते शुक्रवार", "सोमवार से शुक्रवार"],
  evenings: ["Evenings", "संध्याकाळी", "शाम को"],
  piece: ["piece", "नग", "नग"],
  kg: ["kg", "किलो", "किलो"],
  litre: ["litre", "लिटर", "लीटर"],
  parcel: ["parcel", "पार्सल", "पार्सल"],
  metre: ["metre", "मीटर", "मीटर"],
  set: ["set", "संच", "सेट"],
  session: ["session", "सत्र", "सत्र"],
};
const locations: typeof labels = {
  Pune: ["Pune", "पुणे", "पुणे"],
  Mumbai: ["Mumbai", "मुंबई", "मुंबई"],
  Nashik: ["Nashik", "नाशिक", "नासिक"],
  Kolhapur: ["Kolhapur", "कोल्हापूर", "कोल्हापुर"],
  Nagpur: ["Nagpur", "नागपूर", "नागपुर"],
  Satara: ["Satara", "सातारा", "सतारा"],
  Solapur: ["Solapur", "सोलापूर", "सोलापुर"],
  Thane: ["Thane", "ठाणे", "ठाणे"],
  Belagavi: ["Belagavi", "बेळगाव", "बेलगावी"],
  Surat: ["Surat", "सुरत", "सूरत"],
  Ratnagiri: ["Ratnagiri", "रत्नागिरी", "रत्नागिरी"],
};
const words = { ...labels, ...locations };

// Transliteration of fictional display names only. Identity always comes from the API.
const demoNames = new Map<string, string>([
  ["Meera Kadam", "मीरा कदम"],
  ["Vidya More", "विद्या मोरे"],
  ["Rupa Kale", "रूपा काळे"],
  ["Nikhil Jadhav", "निखिल जाधव"],
  ["Swara Joshi", "स्वरा जोशी"],
  ["Arun Mane", "अरुण माने"],
  ["Naina Pawar", "नैना पवार"],
  ["Sagar Bhosale", "सागर भोसले"],
  ["Ira Desai", "इरा देसाई"],
  ["Neha Rane", "नेहा राणे"],
  ["Parag Patil", "पराग पाटील"],
  ["Asha Jain", "आशा जैन"],
  ["Tanvi Shah", "तन्वी शाह"],
  ["Anita Mali", "अनिता माळी"],
  ["Radha Sawant", "राधा सावंत"],
  ["Mogra Packs", "मोगरा पॅक्स"],
  ["Kaveri Mills", "कावेरी मिल्स"],
  ["Disha Dispatch", "दिशा डिस्पॅच"],
  ["Usha Kitchen Works", "उषा किचन वर्क्स"],
  ["Nira Jars", "नीरा जार्स"],
  ["Kiran Prints", "किरण प्रिंट्स"],
  ["Rang Cotton", "रंग कॉटन"],
  ["Sakhi Sewing", "सखी सिव्हिंग"],
  ["Volt Spares", "व्होल्ट स्पेअर्स"],
  ["Tej Tools", "तेज टूल्स"],
  ["Patra Paper", "पत्र पेपर"],
  ["Sahyadri Spice", "सह्याद्री स्पाइस"],
  ["Kokan Orchard", "कोकण ऑर्चर्ड"],
  ["Shivar Dairy", "शिवार डेअरी"],
  ["Sui Threads", "सुई थ्रेड्स"],
  ["Petal Supplies", "पेटल सप्लाइज"],
  ["Tulsi Care", "तुळशी केअर"],
  ["Venu Craft", "वेणू क्राफ्ट"],
  ["Tara Bags", "तारा बॅग्स"],
  ["Sangam Cartons", "संगम कार्टन्स"],
  ["Pul Express", "पूल एक्सप्रेस"],
  ["Lekha Desk", "लेखा डेस्क"],
  ["Chitra Studio", "चित्रा स्टुडिओ"],
  ["Nava Service", "नवा सर्व्हिस"],
  ["Neel Fabrics", "नील फॅब्रिक्स"],
]);

export function localName(p: NetworkProfile) {
  return p.demo && p.display_name
    ? demoNames.get(p.display_name.trim())
    : undefined;
}

function normalize(value: string) {
  return value.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
}

const aliases = new Map<string, string>();
for (const [key, translations] of Object.entries(words)) {
  for (const value of [key, ...translations])
    aliases.set(normalize(value), key);
}
aliases.set("nasik", "Nashik");

function canonical(value: string) {
  const clean = normalize(value);
  return aliases.get(clean) ?? clean;
}

export function term(value: string, code: Locale) {
  const key = canonical(value);
  return Object.hasOwn(words, key)
    ? words[key][code === "en" ? 0 : code === "mr" ? 1 : 2]
    : value.trim();
}

export function values(p: NetworkProfile, key: FilterKey): string[] {
  const d = p.details;
  switch (key) {
    case "city":
      return p.city?.trim() ? [canonical(p.city)] : [];
    case "language":
      return (d?.languages ?? (p.language ? [p.language] : []))
        .map(canonical)
        .filter(Boolean);
    case "product":
      return p.role === "supplier" && d?.specialty.en ? [d.specialty.en] : [];
    case "delivery":
      if (p.role !== "supplier" || !d?.delivery) return [];
      return d.delivery === "both" ? ["delivery", "pickup"] : [d.delivery];
    case "expertise":
      return p.role === "mentor" && d?.specialty.en ? [d.specialty.en] : [];
    // The listing API stores the supplier product category in industry.
    case "category":
      return p.role === "supplier" && d?.industry
        ? [canonical(d.industry)]
        : [];
    case "industry":
      return d?.industries?.map(canonical) ?? (d?.industry ? [canonical(d.industry)] : []);
  }
}

export function emptyCriteria(): { query: string; filters: Filters } {
  return { query: "", filters: {} };
}

export function removeFilter(filters: Filters, key: keyof Filters) {
  const next = { ...filters };
  delete next[key];
  return next;
}

function matchesFilters(p: NetworkProfile, filters: Filters) {
  if (
    filters.small &&
    (p.role !== "supplier" || p.details?.small_order !== true)
  )
    return false;
  for (const key of [
    "city",
    "industry",
    "category",
    "product",
    "delivery",
    "language",
    "expertise",
  ] as const) {
    const selected = filters[key];
    if (!selected?.trim()) continue;
    if (key === "expertise" || key === "product") {
      if (
        p.role !== (key === "expertise" ? "mentor" : "supplier") ||
        !Object.values(p.details?.specialty ?? {}).some(
          (v) => normalize(v) === normalize(selected),
        )
      )
        return false;
    } else if (!values(p, key).includes(canonical(selected))) return false;
  }
  return true;
}

function searchableFields(p: NetworkProfile) {
  const localized = [
    ...values(p, "city"),
    ...values(p, "industry"),
    ...values(p, "language"),
    ...values(p, "delivery"),
  ];
  return [
    p.display_name,
    ...(p.role === "mentor"
      ? ["mentor", "मार्गदर्शक"]
      : ["supplier", "पुरवठादार", "आपूर्तिकर्ता"]),
    localName(p),
    p.trade,
    ...Object.values(p.details?.specialty ?? {}),
    ...Object.values(p.details?.background ?? {}),
    ...[p.details?.availability, p.details?.guidance].flatMap((key) =>
      key && Object.hasOwn(words, key) ? words[key] : [],
    ),
    ...localized.flatMap((key) =>
      Object.hasOwn(words, key) ? words[key] : [key],
    ),
  ].map((value) => normalize(value ?? ""));
}

export function filterDirectory(
  rows: NetworkProfile[],
  section: Section,
  query: string,
  filters: Filters,
) {
  const tokens = normalize(query).split(" ").filter(Boolean);
  const compactName = tokens.join("");
  // A complete city name targets the profile location even if another listing
  // mentions that city in its biography. Incomplete words remain partial searches.
  const cities = new Set([
    ...Object.keys(locations),
    ...rows.flatMap((p) => values(p, "city")),
  ]);
  const locationTokens = tokens.filter((token) => cities.has(canonical(token)));
  const terms = tokens.filter((token) => !cities.has(canonical(token)));
  return rows.filter((p) => {
    if (
      section === "connections"
        ? !p.status
        : section !== "all" && section !== p.role
    )
      return false;
    if (!matchesFilters(p, filters)) return false;
    if (
      !locationTokens.every((token) =>
        values(p, "city").includes(canonical(token)),
      )
    )
      return false;
    if (!terms.length) return true;
    const fields = searchableFields(p);
    // Allow a full name typed without spaces, including copied names with extra spaces.
    if (
      !locationTokens.length &&
      [p.display_name, localName(p)].some(
        (v) => v && normalize(v).replace(/\s/g, "").includes(compactName),
      )
    )
      return true;
    return terms.every((token) =>
      fields.some((field) => field.includes(token)),
    );
  });
}

export function rankDirectory(matches: NetworkProfile[]) {
  return [...matches].sort((a, b) => Number(!!b.matched) - Number(!!a.matched));
}

export function filterOptions(
  rows: NetworkProfile[],
  section: Section,
  key: FilterKey,
) {
  const scoped = rows.filter(
    (p) =>
      section === "all" ||
      (section === "connections" ? !!p.status : p.role === section),
  );
  return [...new Set(scoped.flatMap((p) => values(p, key)))].sort();
}

export type InboxFilter = "PENDING" | "ACCEPTED" | "RESPONDED" | "ALL";

export function isPastRequest(status: string) {
  return (
    status === "DECLINED" ||
    status === "CANCELLED" ||
    status === "REVOKED" ||
    status === "EXPIRED"
  );
}

export function matchesInboxFilter(status: string, filter: InboxFilter) {
  if (filter === "ALL") return true;
  if (filter === "RESPONDED") return isPastRequest(status);
  return status === filter;
}

const EMAIL_RE = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i;
const URL_RE = /(?:https?:\/\/\S+|\bwww\.\S+|\bwa\.me(?:\/\S*)?|\bt\.me\/\S+)/i;
const DOMAIN_RE =
  /(?<![\w@])(?:[a-z0-9-]+\.)+(?:[cC][oO][mM]|[nN][eE][tT]|[oO][rR][gG]|co\.in|in|io|me|info|biz|app|dev|shop|store|online|site|link|xyz|ly)(?:\/\S*)?\b/;
const ID_RE =
  /\b[A-Z]{5}\d{4}[A-Z]\b|\b[\d०-९]{4}[\s-][\d०-९]{4}[\s-][\d०-९]{4}\b|\b[\d०-९]{12}\b|\b(?:aadhaar|aadhar|pan\s+number|phone\s+number|contact\s+number|mobile\s+number)\b|आधार\s*(?:नंबर|क्रमांक|कार्ड|संख्या|number|card)|फोन नंबर|मोबाईल नंबर/i;
const PHONE_CANDIDATE_RE =
  /(?:\+[\s-]*)?[\d०-९](?:[\d०-९().]|-(?!\s)|\s+(?!-))*[\d०-९]/g;
const DATE_RE =
  /^(?:[\d०-९]{4}-[\d०-९]{2}-[\d०-९]{2}|[\d०-९]{2}-[\d०-९]{2}-[\d०-९]{4})$/;

export function hasPrivateContactInfo(value: string): boolean {
  if (
    EMAIL_RE.test(value) ||
    URL_RE.test(value) ||
    DOMAIN_RE.test(value) ||
    ID_RE.test(value)
  ) {
    return true;
  }
  const matches = value.match(PHONE_CANDIDATE_RE);
  if (!matches) return false;
  for (const raw of matches) {
    const candidate = raw.trim();
    if (DATE_RE.test(candidate)) continue;
    if ((candidate.match(/[\d०-९]/g) ?? []).length >= 7) return true;
  }
  return false;
}
