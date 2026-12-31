import { useEffect, useState } from "react";
import { Text, TextInput, Linking, View } from "react-native";
import { Page, Card, Button, Feedback, useLabel, green } from "../../ui";
import { useFounder } from "../../Founder";
import type { Profile, SessionClient } from "../../services/api";
import { parseField, display } from "../../services/facts";
import {
  pilotExample,
  fixturePilot,
  checkPilot,
  schemeExamples,
  creditExample,
  checkSchemes,
  sources,
  type Scheme,
  type PilotResult,
  type PilotInput,
} from "../../services/capital";

const labels = {
  qty: ["निश्चित पाकिटे", "Confirmed packets"],
  price_paise: ["प्रति पाकीट किंमत ₹", "Price per packet ₹"],
  advance_percent: ["मिळालेली आगाऊ रक्कम (%)", "Advance collected (%)"],
  unit_variable_cost_paise: [
    "प्रति पाकीट चल खर्च ₹",
    "Variable cost per packet ₹",
  ],
  upfront_expenses_paise: ["इतर सुरुवातीचा खर्च ₹", "Other upfront expenses ₹"],
  allocated_savings_paise: ["चाचणीसाठी बचत ₹", "Savings allocated to pilot ₹"],
} as const;
const keys = Object.keys(labels) as (keyof PilotInput)[];
const money = (n: number) =>
  "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
function defaults(f: Profile["confirmed_fields"]) {
  const costs = ["materials_paise", "packaging_paise", "labor_paise", "other_variable_paise"];
  const unitCost = costs.every(k => typeof f[k] === "number") ? costs.reduce((sum, k) => sum + Number(f[k]), 0) : pilotExample.unit_variable_cost_paise;
  const values = { ...pilotExample,
    qty: typeof f.expected_units === "number" ? f.expected_units : pilotExample.qty,
    price_paise: typeof f.price_paise === "number" ? f.price_paise : pilotExample.price_paise,
    unit_variable_cost_paise: unitCost,
    allocated_savings_paise: typeof f.available_capital_paise === "number" ? Math.min(pilotExample.allocated_savings_paise, f.available_capital_paise) : pilotExample.allocated_savings_paise,
  };
  return Object.fromEntries(
    keys.map((k) => [
      k,
      k.endsWith("_paise")
        ? display(k, values[k])
        : String(values[k]),
    ]),
  );
}
export default function Capital() {
  const { profile, client } = useFounder();
  const t = useLabel();
  if (client && client.role !== "founder") return <RecipientProfile client={client} />;
  if (!profile || (!client && profile.mode === "live"))
    return (
      <Page>
        <Card title={t("भांडवल", "Capital")}>
          <Text>
            {t("सहसंस्थापक टॅबमध्ये लॉग इन करा.", "Sign in on the Co-Founder tab.")}
          </Text>
        </Card>
      </Page>
    );
  return (
    <Scenarios
      key={profile.founder_id + ":" + profile.profile_revision}
      profile={profile}
      client={client}
    />
  );
}
function RecipientProfile({ client }: { client: SessionClient }) {
  const t = useLabel();
  const [person, setPerson] = useState<Awaited<ReturnType<SessionClient["myNetworkProfile"]>> | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { let active = true; client.myNetworkProfile().then(p => { if (active) setPerson(p); }).catch(() => { if (active) setError(t("प्रोफाइल मिळाले नाही.", "Could not load profile.")); }); return () => { active = false; }; }, [client, t]);
  return <Page><Card title={t("माझे प्रोफाइल", "My profile")}>
    {person && <><Text>{person.display_name} · {person.role}</Text><Text>{person.trade} · {person.city} · {person.language}</Text>
      <Text>{person.opted_in ? t("ओळखींसाठी उपलब्ध", "Available for introductions") : t("ओळखी थांबवल्या", "Introductions paused")}</Text>
      <Button disabled={busy} title={person.opted_in ? t("ओळखी थांबवा", "Pause introductions") : t("ओळखी सुरू करा", "Enable introductions")} onPress={async () => {
        setBusy(true); setError("");
        try { await client.setOptIn(!person.opted_in); setPerson({ ...person, opted_in: !person.opted_in }); }
        catch { setError(t("बदल जतन झाला नाही.", "Could not save change.")); }
        finally { setBusy(false); }
      }} />
    </>}
    <Feedback busy={busy} error={error} />
  </Card></Page>;
}
function Scenarios({
  profile,
  client,
}: {
  profile: Profile;
  client: SessionClient | null;
}) {
  const t = useLabel();
  const { confirmed_fields: f, profile_revision: revision } = profile;
  const [draft, set] = useState(() => defaults(f));
  const [credit, edit] = useState(() => display("loan_amount_paise", Math.max(0, 20_000_000 - Number(f.available_capital_paise ?? 2_000_000))));
  const [pilot, show] = useState<PilotResult>();
  const [cards, list] = useState<Scheme[]>(client ? [] : schemeExamples);
  const [busy, wait] = useState("");
  const [error, fail] = useState("");
  const invalid = t(
    "योग्य आकडे भरा. टक्केवारी ० ते १०० दरम्यान हवी.",
    "Enter valid amounts, whole packets and a whole percentage from 0 to 100.",
  );
  const problem = client
    ? t(
        "उत्तर मिळाले नाही. पुन्हा प्रयत्न करा.",
        "Could not verify the server response. Retry.",
      )
    : t("ऑफलाइन फक्त नमुना उपलब्ध आहे.", "Only the example is available offline.");
  async function calculate() {
    show(undefined);
    fail("");
    const input = {} as PilotInput;
    for (const k of keys) {
      const raw = draft[k];
      const n =
        k === "advance_percent" && /^[0०]+$/.test(raw.trim())
          ? 0
          : parseField(
              k === "qty" || k === "advance_percent" ? "expected_units" : k,
              raw,
            );
      if (typeof n !== "number" || (k === "advance_percent" && n > 100))
        return fail("invalid");
      input[k] = n;
    }
    wait("pilot");
    try {
      show(
        client
          ? checkPilot(await client.pilot(input, revision), input)
          : fixturePilot(input),
      );
    } catch {
      fail("pilot");
    } finally {
      wait("");
    }
  }
  async function match() {
    list([]);
    fail("");
    if (/^[0०]+$/.test(credit.trim())) return fail("none");
    const amount = parseField("price_paise", credit);
    if (typeof amount !== "number") return fail("credit");
    wait("scheme");
    try {
      if (client)
        list(checkSchemes(await client.matchSchemes(amount, revision), amount));
      else if (amount === creditExample) list(schemeExamples);
      else fail("scheme");
    } catch {
      fail("scheme");
    } finally {
      wait("");
    }
  }
  const price = display("price_paise", f.price_paise);
  const savings = display("available_capital_paise", f.available_capital_paise);
  const idea = String(f.product || f.business_type || "").toLowerCase();
  const pilotTip = /tailor|sewing|शिवण|सिलाई/.test(idea)
    ? t("आधी दुरुस्तीच्या छोट्या ऑर्डर बुक करा; कापड ऑर्डरप्रमाणे घ्या.", "Book a few alterations first; buy fabric for confirmed orders.")
    : /repair|mobile|दुरुस्त|मरम्मत/.test(idea)
      ? t("पहिली दुरुस्ती तपासून मगच सुटे भाग मागवा.", "Diagnose one confirmed repair before ordering parts.")
      : t("लहान नमुना तुकडी बनवा आणि पुष्टी झालेल्या ऑर्डरवरच खर्च करा.", "Make a small trial batch and spend against confirmed orders.");
  function field(title: string, value: string, change: (v: string) => void) {
    return (
      <View style={{ gap: 5 }}>
        <Text>{title}</Text>
        <TextInput
          accessibilityLabel={title}
          editable={!busy}
          keyboardType="decimal-pad"
          value={value}
          onChangeText={change}
          style={{
            fontSize: 18,
            borderWidth: 1,
            borderColor: green,
            borderRadius: 10,
            padding: 12,
            minHeight: 50,
          }}
        />
      </View>
    );
  }
  return (
    <Page>
      <Text style={{ color: green, fontWeight: "700" }}>
        {client
          ? t("थेट गणना · काल्पनिक माहिती", "Live API · synthetic data")
          : t(
              "ऑफलाइन नमुना · फक्त दिलेले आकडे",
              "Offline example · preset values only",
            )}
      </Text>
      <Card title={t("कर्जाशिवाय चाचणी", "Pilot without borrowing")}>
        <Text>{t("व्यवसाय", "Business")} · {String(f.product || f.business_type || "—")}</Text>
        <Text>{pilotTip}</Text>
        <Text>
          {display("product", f.product)}{" "}
          {t("पुष्टी केलेली बचत", "Confirmed savings")}{" "}
          {savings ? "₹" + savings : "—"} · {t("किंमत", "Price")}{" "}
          {price ? "₹" + price : "—"}
        </Text>
        <Text>
          {t(
            "हे उदाहरण आहे. फक्त निश्चित ऑर्डर आणि मिळालेले पैसे धरा. वितरण, परतावा व नियमांची जबाबदारी तुमची आहे.",
            "Example assumptions. Count only confirmed orders and money received. Plan for delivery, refunds and compliance.",
          )}
        </Text>
        {client && price && (
          <Button
            light
            disabled={!!busy}
            title={t("पुष्टी केलेली किंमत वापरा", "Use confirmed price")}
            onPress={() => {
              set({ ...draft, price_paise: price });
              show(undefined);
              fail("");
            }}
          />
        )}
        {keys.map((k) => (
          <View key={k}>
            {field(t(labels[k][0], labels[k][1]), draft[k], (v) => {
              set({ ...draft, [k]: v });
              show(undefined);
              fail("");
            })}
          </View>
        ))}
        <Button
          disabled={!!busy}
          title={t("रोख गरज पहा", "Show cash needs")}
          onPress={calculate}
        />
        {!client && (
          <Button
            light
            title={t("मूळ नमुना", "Reset pilot example")}
            onPress={() => {
              set(defaults(f));
              show(undefined);
              fail("");
            }}
          />
        )}
        <Feedback
          busy={busy === "pilot"}
          error={
            error === "invalid" ? invalid : error === "pilot" ? problem : ""
          }
        />
        {pilot && (
          <View
            accessibilityLiveRegion="polite"
            style={{
              gap: 10,
              backgroundColor: "#e6f4ec",
              padding: 14,
              borderRadius: 12,
            }}
          >
            <Text>
              {t("आगाऊ मिळाले", "Advance collected")} ·{" "}
              {money(pilot.advance_paise)}
            </Text>
            <Text style={{ color: green, fontSize: 20, fontWeight: "700" }}>
              {t("चल खर्चासाठी अजून हवे", "Remaining variable cash")} ·{" "}
              {money(pilot.variable_cash_gap_paise)}
            </Text>
            <Text>
              {t("वाटप केलेली बचत", "Allocated savings")} ·{" "}
              {money(pilot.allocated_savings_paise)}
            </Text>
            <Text>
              {t("बचतीनंतर तूट", "Shortfall after savings")} ·{" "}
              {money(pilot.remaining_gap_paise)}
            </Text>
          </View>
        )}
      </Card>
      <Card title={t("भविष्यातील विस्तार", "Future expansion")}>
        <Text>{t("उदाहरण एकूण गरज ₹2,00,000 मधून पुष्टी केलेली बचत वजा करून प्रारंभिक कर्ज गरज दाखवली आहे. रक्कम बदला.", "Initial credit need subtracts confirmed savings from an illustrative ₹2,00,000 setup. Edit the amount for your own plan.")}</Text>
        <Text>
          {t(
            "आधी चाचणी करा. हा स्वतंत्र अंदाज आहे. बचत दोनदा मोजू नका. कर्ज मंजुरीची हमी नाही.",
            "Validate the pilot first. This separate scenario does not reuse pilot funds. Do not count savings twice. Loan approval is never guaranteed.",
          )}
        </Text>
        <Text>
          {t(
            "उदाहरण · उपकरणे ₹1,00,000 + इतर खर्च ₹1,00,000 · स्वतःचे ₹20,000 · कर्ज ₹1,80,000",
            "Example · equipment ₹1,00,000 + setup ₹1,00,000 · own funds ₹20,000 · credit ₹1,80,000",
          )}
        </Text>
        {field(t("अपेक्षित कर्ज ₹", "Credit needed ₹"), credit, (v) => {
          edit(v);
          list([]);
          fail("");
        })}
        <Button
          disabled={!!busy}
          title={t("योजना तपासा", "Check schemes")}
          onPress={match}
        />
        {!client && (
          <Button
            light
            title={t("विस्ताराचा मूळ नमुना", "Reset expansion example")}
            onPress={() => {
              edit(display("loan_amount_paise", creditExample));
              list(schemeExamples);
              fail("");
            }}
          />
        )}
        <Feedback
          busy={busy === "scheme"}
          error={
            error === "credit"
              ? t("कर्जाची रक्कम भरा", "Enter a positive credit amount")
              : error === "none"
                ? t("या उदाहरणात कर्जाची गरज नाही.", "No credit is needed in this example.")
              : error === "scheme"
                ? problem
                : ""
          }
        />
      </Card>
      {cards.map((s) => (
        <SchemeCard key={s.scheme_id} s={s} />
      ))}
    </Page>
  );
}
function SchemeCard({ s }: { s: Scheme }) {
  const t = useLabel();
  const [failed, setFailed] = useState(false);
  const notes: Record<string, string> = {
    AMOUNT_IN_KISHORE_BAND: t(
      "कर्जाची रक्कम किशोर गटात येते",
      "Credit falls in the Kishore amount band",
    ),
    HISTORICAL_CYCLE: t(
      "२०२१–२२ ते २०२५–२६ या जुन्या कालावधीची माहिती",
      "Historical cycle 2021–22 to 2025–26",
    ),
    "lender-specific criteria": t("बँकेच्या अटी", "Lender-specific criteria"),
    "current availability": t(
      "अर्ज सध्या स्वीकारले जातात का",
      "Current application availability",
    ),
  };
  const describe = (v: string) => notes[v] ?? v.replaceAll("_", " ");
  const status = {
    MATCH: t("संभाव्य जुळणी", "Potential match"),
    NO_MATCH: t("जुळत नाही", "No match"),
    NEEDS_INFO: t("अधिक माहिती हवी", "Needs information"),
    NOT_SUPPORTED: t("तपासणी उपलब्ध नाही", "Unsupported"),
  }[s.eligibility];
  return (
    <Card
      title={
        s.scheme_id === "PMMY_KISHORE"
          ? t("मुद्रा · किशोर", "MUDRA · Kishore")
          : describe(s.scheme_id)
      }
    >
      {s.retrieval_mode === "reviewed_card_fallback" && (
        <Text>{t("तपासलेल्या स्रोत कार्डावर आधारित", "Reviewed source card fallback")}</Text>
      )}
      <Text style={{ color: green, fontWeight: "700" }}>
        {status} · {t("उपलब्धता", "Availability")} {s.availability}
      </Text>
      {s.scheme_id === "PMEGP" && (
        <Text>
          {t(
            "जुनी माहिती. अनुदान किंवा आगाऊ रोख गृहीत धरू नका.",
            "Historical guidance only. Do not assume an active grant or upfront cash.",
          )}
        </Text>
      )}
      <Text>
        {t("कारण", "Why")} ·{" "}
        {s.reason_codes?.map(describe).join(", ") ||
          t("कारण दिलेले नाही", "Reason unavailable")}
      </Text>
      <Text>
        {t("बाकी तपासणी", "Missing checks")} ·{" "}
        {s.missing_checks.map(describe).join(", ") || "—"}
      </Text>
      <Text>
        {t("शेवटची पडताळणी", "Last verified")} ·{" "}
        {s.last_verified_at ?? t("पडताळणी नाही", "Never verified")}
      </Text>
      {s.source_ids.map((id) => (
        <Button
          key={id}
          light
          title={t("अधिकृत स्रोत", "Official source") + " · " + sources[id][0]}
          onPress={() => {
            setFailed(false);
            Linking.openURL(sources[id][1]).catch(() => setFailed(true));
          }}
        />
      ))}
      {failed && (
        <Text accessibilityRole="alert">
          {t("दुवा उघडला नाही", "Could not open link")}
        </Text>
      )}
    </Card>
  );
}
