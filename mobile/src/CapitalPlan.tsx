import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { useFounder } from "./Founder";
import { Button, Card, colors, useLabel } from "./ui";
import { display, parseField } from "./services/facts";
import type { Assessment, Fit, Plan } from "./services/schemeCatalog";
import type { SessionClient } from "./services/api";

function money(n: number | null) {
  return n === null ? "—" : "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export function CapitalPlan({
  data,
  client,
  refresh,
}: {
  data: Assessment;
  client: SessionClient;
  refresh: () => void;
}) {
  const t = useLabel();
  const { set } = useFounder();
  const p = data.plan;
  const [editing, edit] = useState(false);
  const [stale, setStale] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [need, setNeed] = useState(display("funding_need_paise", p.funding_need_paise));
  const [own, setOwn] = useState(display("own_contribution_paise", p.own_contribution_paise));
  const [draft, change] = useState(p);
  const needLabel = t("एकूण निधी गरज", "Total funding need", "कुल पूँजी की ज़रूरत");
  const ownLabel = t("स्वतःचे योगदान", "Own contribution", "अपना योगदान");
  const stage = { new: t("नवीन", "New", "नया"), existing: t("चालू", "Existing", "मौजूदा") };
  const sector = {
    manufacturing: t("उत्पादन", "Manufacturing", "निर्माण"),
    services: t("सेवा", "Services", "सेवाएँ"),
    trade: t("व्यापार", "Trade", "व्यापार"),
    allied: t("शेतीपूरक", "Allied agriculture", "कृषि से जुड़ा"),
    other: t("इतर", "Other", "अन्य"),
  };
  const region = {
    MH: t("महाराष्ट्र", "Maharashtra", "महाराष्ट्र"),
    other: t("इतर राज्य", "Other state", "अन्य राज्य"),
  };
  function group(
    key: "business_stage" | "business_state" | "capital_sector",
    title: string,
    options: Record<string, string>,
  ) {
    return (
      <View style={{ gap: 6 }}>
        <Text>{title}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {Object.entries(options).map(([value, label]) => (
            <Button
              key={value}
              title={label}
              disabled={busy}
              light={draft[key] !== value}
              onPress={() =>
                change({
                  ...draft,
                  [key]:
                    draft[key] === value && (key !== "business_stage" || !p.business_stage)
                      ? null
                      : value,
                })
              }
            />
          ))}
        </View>
      </View>
    );
  }
  async function save() {
    const total = need.trim() ? parseField("funding_need_paise", need) : null;
    const contribution = own.trim() ? parseField("own_contribution_paise", own) : null;
    if (
      (need.trim() && typeof total !== "number") ||
      (own.trim() && typeof contribution !== "number") ||
      Number(total) > 1e10 ||
      Number(contribution) > 1e10
    )
      return fail(t("योग्य रक्कम भरा.", "Enter valid rupee amounts.", "सही राशि भरें।"));
    const patch: Partial<Plan> = {
      ...draft,
      funding_need_paise: typeof total === "number" ? total : null,
      own_contribution_paise: typeof contribution === "number" ? contribution : null,
    };
    if (!patch.business_stage) delete patch.business_stage;
    wait(true);
    try {
      const next = await client.saveCapitalPlan(patch, data.profile_revision);
      set((current) =>
        current?.founder_id === next.founder_id && current.profile_revision < next.profile_revision
          ? next
          : current,
      );
      edit(false);
      refresh();
    } catch (e) {
      if (e instanceof Error && "status" in e && e.status === 409) {
        setStale(true);
        fail(
          t(
            "माहिती बदलली आहे. पुन्हा लोड करा.",
            "Profile changed. Reload before editing.",
            "जानकारी बदली है। फिर लोड करें।",
          ),
        );
      } else
        fail(t("जतन झाले नाही. पुन्हा प्रयत्न करा.", "Could not save. Retry.", "सेव नहीं हुआ। फिर कोशिश करें।"));
    } finally {
      wait(false);
    }
  }
  return (
    <Card title={t("निधी नियोजन", "Funding plan", "पूँजी योजना")}>
      {editing ? (
        <>
          {(
            [
              [needLabel, need, setNeed],
              [ownLabel, own, setOwn],
            ] as const
          ).map(([label, value, update]) => (
            <View key={label} style={{ gap: 6 }}>
              <Text>{label} ₹</Text>
              <TextInput
                value={value}
                onChangeText={update}
                accessibilityLabel={label}
                editable={!busy}
                keyboardType="decimal-pad"
                placeholder="—"
                style={{
                  borderWidth: 1,
                  borderColor: colors.border,
                  borderRadius: 12,
                  padding: 12,
                  fontSize: 17,
                  color: colors.text,
                }}
              />
            </View>
          ))}
          <Text>
            {t(
              "स्वतःचे योगदान वजा करण्यापूर्वीचा प्रकल्प खर्च भरा. रिकामे ठेवल्यास उपलब्ध सहसंस्थापक माहिती वापरली जाईल.",
              "Enter the total project cost before your contribution. Blank amounts use Co-Founder figures when available.",
              "अपना योगदान घटाने से पहले की परियोजना लागत भरें। खाली राशि के लिए उपलब्ध सह-संस्थापक जानकारी इस्तेमाल होगी।",
            )}
          </Text>
          {group("business_stage", t("व्यवसायाची स्थिती", "Business stage", "व्यवसाय की स्थिति"), stage)}
          {group("capital_sector", t("क्षेत्र", "Sector", "क्षेत्र"), sector)}
          {group("business_state", t("राज्य", "State", "राज्य"), region)}
          {!!error && <Text style={{ color: colors.error }}>{error}</Text>}
          <Button
            title={t("पुष्टी करून जतन करा", "Confirm and save", "पुष्टि करके सेव करें")}
            disabled={busy || stale}
            onPress={save}
          />
          <Button
            light
            title={stale ? t("पुन्हा लोड करा", "Reload", "फिर लोड करें") : t("रद्द करा", "Cancel", "रद्द करें")}
            disabled={busy}
            onPress={refresh}
          />
        </>
      ) : (
        <>
          <Text>
            {p.funding_need_paise === null && data.estimated_monthly_need_paise !== null
              ? t("मासिक गरजेचा अंदाज", "Estimated monthly need", "अनुमानित मासिक ज़रूरत")
              : needLabel}{" "}
            · {money(p.funding_need_paise ?? data.estimated_monthly_need_paise)}
          </Text>
          {p.funding_need_paise === null &&
            data.estimated_monthly_need_paise !== null &&
            !data.fixed_costs_included && (
              <Text>{t("स्थिर खर्च वगळून", "Excludes fixed costs", "स्थिर लागत शामिल नहीं")}</Text>
            )}
          <Text>
            {p.own_contribution_paise === null
              ? t("उपलब्ध भांडवल", "Available capital", "उपलब्ध पूँजी")
              : ownLabel}{" "}
            · {money(p.own_contribution_paise ?? data.available_capital_paise)}
          </Text>
          <Text style={{ fontSize: 21, fontWeight: "700", color: colors.heading }}>
            {t("निधीची तूट", "Funding gap", "पूँजी की कमी")} · {money(data.funding_gap_paise)}
          </Text>
          <Text>
            {data.conflicts.length
              ? t(
                  "माहिती जुळत नाही. नोंदी तपासा.",
                  "Conflicting facts excluded. Review your entries.",
                  "अलग-अलग जानकारी हटाई गई है। जाँचें।",
                )
              : data.funding_gap_paise === null
                ? t(
                    "गरज आणि योगदान भरा.",
                    "Enter need and contribution to see the gap.",
                    "ज़रूरत और योगदान भरें।",
                  )
                : data.funding_gap_paise === 0
                  ? t(
                      "खर्चासाठी पुरेसा निधी आहे.",
                      "These funds cover the stated need.",
                      "बताई गई ज़रूरत के लिए धन पर्याप्त है।",
                    )
                  : t(
                      "ही कर्जाची शिफारस नाही.",
                      "This gap is not a borrowing recommendation.",
                      "यह ऋण लेने की सलाह नहीं है।",
                    )}
          </Text>
          {(p.business_stage || p.capital_sector || p.business_state) && (
            <Text>
              {[
                p.business_stage && stage[p.business_stage],
                p.capital_sector && sector[p.capital_sector],
                p.business_state && region[p.business_state],
              ]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          )}
          <Button
            light
            title={t("योजना संपादित करा", "Edit plan", "योजना बदलें")}
            onPress={() => edit(true)}
          />
        </>
      )}
    </Card>
  );
}

export function FitReasons({ fit, open }: { fit: Fit; open: boolean }) {
  const t = useLabel();
  const labels: Record<string, string> = {
    review: t("स्रोत पुन्हा तपासा", "Source needs rechecking", "स्रोत दोबारा जाँचें"),
    activity: t("व्यवसाय क्षेत्र", "Business activity", "व्यवसाय क्षेत्र"),
    mudra_limit: t("तूट व मुद्रा मर्यादा", "Funding gap and MUDRA limit", "कमी और मुद्रा सीमा"),
    new_unit: t("फक्त नवीन उद्योग", "New units only", "केवल नए उद्यम"),
    project_cost: t(
      "क्षेत्र व प्रकल्प खर्च मर्यादा",
      "Sector and project cost cap",
      "क्षेत्र और परियोजना लागत सीमा",
    ),
    maharashtra: t("महाराष्ट्रातील व्यवसाय", "Business in Maharashtra", "महाराष्ट्र में व्यवसाय"),
    street_vendor: t("फेरीवाला", "Street vendor", "पथ विक्रेता"),
    vendor_proof: t(
      "विक्री प्रमाणपत्र किंवा शिफारस",
      "Vending certificate or recommendation",
      "विक्रय प्रमाणपत्र या सिफारिश",
    ),
    handloom_weaver: t("हातमाग विणकर", "Handloom weaver", "हथकरघा बुनकर"),
    community_confirmed: t("समुदायाचे निकष", "Community criteria", "समुदाय की शर्तें"),
    adult: t("वय 18 किंवा अधिक", "Age 18 or older", "उम्र 18 या अधिक"),
    traditional_artisan: t("मान्य पारंपरिक व्यवसाय", "Recognised traditional trade", "मान्य पारंपरिक व्यवसाय"),
    self_employed: t("स्वयंरोजगार", "Self-employment", "स्वरोज़गार"),
    family_slot: t("कुटुंबातून एक लाभार्थी", "One beneficiary per family", "परिवार में एक लाभार्थी"),
    no_govt_family: t("सरकारी सेवेचे निर्बंध", "Government service restrictions", "सरकारी सेवा प्रतिबंध"),
    credit_history_ok: t("पूर्वीच्या कर्जाच्या अटी", "Prior credit conditions", "पिछले ऋण की शर्तें"),
    tarun_repaid: t("तरुण कर्जाची परतफेड", "Prior Tarun repayment", "तरुण ऋण की चुकौती"),
  };
  const states = {
    potential: t("संभाव्य जुळणी", "Potential match", "संभावित मेल"),
    needs_info: t("अधिक माहिती हवी", "Needs information", "अधिक जानकारी चाहिए"),
    not_matched: t("जुळत नाही", "Not matched", "मेल नहीं खाता"),
  };
  const results = {
    pass: t("जुळते", "Fits", "मेल"),
    fail: t("जुळत नाही", "Does not fit", "मेल नहीं"),
    unknown: t("तपासा", "Check", "जाँचें"),
  };
  const checks = open
    ? fit.checks
    : [
        fit.checks.find((c) => c.result === "fail") ??
          fit.checks.find((c) => c.result === "unknown") ??
          fit.checks[0],
      ];
  const bands: Record<string, string> = {
    SHISHU: t("शिशु", "Shishu", "शिशु"),
    KISHORE: t("किशोर", "Kishor", "किशोर"),
    TARUN: t("तरुण", "Tarun", "तरुण"),
    TARUN_PLUS: t("तरुण प्लस", "Tarun Plus", "तरुण प्लस"),
  };
  const statusColor =
    fit.status === "potential"
      ? colors.success
      : fit.status === "needs_info"
        ? colors.accent
        : colors.muted;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
        <Text
          style={{
            fontSize: 12.5,
            fontWeight: "700",
            color: "#FFFFFF",
            backgroundColor: statusColor,
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: 999,
            overflow: "hidden",
          }}
        >
          {states[fit.status]}
        </Text>
        {fit.band && (
          <Text style={{ fontWeight: "700", color: colors.heading }}>
            {bands[fit.band]}
          </Text>
        )}
      </View>
      {fit.scheme_id === "PMEGP_NEW" &&
        fit.checks.some((c) => c.rule === "new_unit" && c.result === "fail") && (
          <Text>
            {t(
              "चालू व्यवसायाच्या विस्तारासाठी वेगळ्या अटी आहेत. त्या तपासलेल्या नाहीत.",
              "Expansion has separate criteria and has not been assessed.",
              "विस्तार की शर्तें अलग हैं। उनका आकलन नहीं हुआ है।",
            )}
          </Text>
        )}
      {checks.map((c) => (
        <Text key={c.rule}>
          {results[c.result]} · {labels[c.rule] ?? t("स्रोत", "Source", "स्रोत")}
          {typeof c.evidence === "number" && ["mudra_limit", "project_cost"].includes(c.rule)
            ? " · " + money(c.evidence)
            : ""}
        </Text>
      ))}
    </View>
  );
}
