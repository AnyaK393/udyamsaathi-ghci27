import { useContext, useState, type ReactNode } from "react";
import { Text, TextInput, View } from "react-native";
import { Button, Card, Language, colors, useLabel } from "./ui";
import type { NetworkProfile } from "./services/api";
import {
  term,
  filterDirectory,
  filterOptions,
  localName,
  emptyCriteria,
  rankDirectory,
  removeFilter,
  values,
  type Section,
  type Filters,
  type FilterKey,
} from "./services/network";

function ProfileCard({
  person,
  children,
}: {
  person: NetworkProfile;
  children: ReactNode;
}) {
  const t = useLabel();
  const { code } = useContext(Language);
  const [open, toggle] = useState(false);
  const d = person.details;
  const mentor = person.role === "mentor";
  const role = mentor
    ? t("मार्गदर्शक", "Mentor", "मार्गदर्शक")
    : t("पुरवठादार", "Supplier", "आपूर्तिकर्ता");
  const name = person.display_name || role;
  const missing = t("माहिती उपलब्ध नाही", "Not listed", "जानकारी उपलब्ध नहीं");
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
  const unit = d?.unit ? term(d.unit, code) : "";
  const field = (label: string, value: string) => (
    <View style={{ gap: 3 }}>
      <Text style={{ color: colors.heading, fontWeight: "700" }}>{label}</Text>
      <Text style={{ fontSize: 16, color: colors.text }}>
        {value || missing}
      </Text>
    </View>
  );
  return (
    <Card title={name}>
      {code !== "en" && localName(person) && (
        <Text style={{ color: colors.heading, fontSize: 17 }}>
          {localName(person)}
        </Text>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Text
          accessible={false}
          style={{
            backgroundColor: colors.secondary,
            padding: 12,
            borderRadius: 24,
            color: colors.heading,
            fontWeight: "700",
          }}
        >
          {initials}
        </Text>
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
            <Text
              style={{
                fontSize: 12,
                fontWeight: "700",
                color: "#FFFFFF",
                backgroundColor: mentor ? colors.success : colors.accent,
                paddingHorizontal: 9,
                paddingVertical: 3,
                borderRadius: 999,
                overflow: "hidden",
              }}
            >
              {role}
            </Text>
            <Text style={{ fontWeight: "600", color: colors.muted }}>
              {term(person.city || missing, code)}
            </Text>
          </View>
          {person.demo && (
            <Text>
              {t(
                "काल्पनिक नमुना",
                "Fictional demo profile",
                "काल्पनिक डेमो प्रोफ़ाइल",
              )}
            </Text>
          )}
        </View>
      </View>
      <Text style={{ fontSize: 17, color: colors.text }}>
        {d?.specialty[code] || person.trade || missing}
      </Text>
      {d && !mentor && (
        <Text>
          {t("अंदाजे दर", "Indicative price", "अनुमानित कीमत")} · ₹{d.price}/{unit}{" "}
          · {t("किमान", "Minimum", "न्यूनतम")} {d.minimum} {unit}
        </Text>
      )}
      <Button
        light
        label={
          name +
          " · " +
          (open
            ? t("प्रोफाइल बंद करा", "Close profile", "प्रोफ़ाइल बंद करें")
            : t("प्रोफाइल पहा", "View profile", "प्रोफ़ाइल देखें"))
        }
        title={
          open
            ? t("प्रोफाइल बंद करा", "Close profile", "प्रोफ़ाइल बंद करें")
            : t("प्रोफाइल पहा", "View profile", "प्रोफ़ाइल देखें")
        }
        onPress={() => toggle(!open)}
      />
      {open && (
        <>
          {field(
            mentor
              ? t("उद्योग", "Industry", "उद्योग")
              : t("व्यवसायाचा प्रकार", "Business category", "व्यवसाय श्रेणी"),
            d
              ? values(person, "industry")
                  .map((v) => term(v, code))
                  .join(", ")
              : person.trade || missing,
          )}
          {field(
            t("भाषा", "Languages", "भाषाएँ"),
            values(person, "language")
              .map((l) => term(l, code))
              .join(", "),
          )}
          {d && mentor && (
            <>
              {d.background &&
                field(
                  t(
                    "व्यावसायिक पार्श्वभूमी",
                    "Professional background",
                    "व्यावसायिक पृष्ठभूमि",
                  ),
                  d.background[code],
                )}
              {field(
                t("अनुभव", "Experience", "अनुभव"),
                d.years + " " + t("वर्षे", "years", "वर्ष"),
              )}
              {field(
                t("मार्गदर्शन", "Mentoring format", "मार्गदर्शन का तरीका"),
                term(d.guidance!, code),
              )}
              {field(
                t("उपलब्धता", "Availability", "उपलब्धता"),
                term(d.availability!, code),
              )}
            </>
          )}
          {d && !mentor && (
            <>
              {field(
                t("वितरण", "Fulfilment", "वितरण"),
                term(d.delivery!, code),
              )}
              {d.small_order && (
                <Text>
                  {t(
                    "लहान ऑर्डर स्वीकारतात",
                    "Small orders available",
                    "छोटे ऑर्डर उपलब्ध",
                  )}
                </Text>
              )}
            </>
          )}
        </>
      )}
      {children}
    </Card>
  );
}

export function NetworkDirectory({
  rows,
  history,
  hasBusiness,
  actions,
}: {
  rows: NetworkProfile[];
  history: NetworkProfile[];
  hasBusiness: boolean;
  actions: (p: NetworkProfile) => ReactNode;
}) {
  const t = useLabel();
  const { code } = useContext(Language);
  const [section, select] = useState<Section>("all");
  const [{ query, filters }, setCriteria] = useState(emptyCriteria);
  const [expanded, expand] = useState<FilterKey | "small">();
  const [limit, setLimit] = useState(6);
  const sections: Record<Section, string> = {
    all: t("तुमच्यासाठी", "For You", "आपके लिए"),
    mentor: t("मार्गदर्शक", "Mentors", "मार्गदर्शक"),
    supplier: t("पुरवठादार", "Suppliers", "आपूर्तिकर्ता"),
    connections: t("माझ्या ओळखी", "My Connections", "मेरे संपर्क"),
  };
  const names: Record<FilterKey, string> = {
    product: t("उत्पादन किंवा सेवा", "Product or service", "उत्पाद या सेवा"),
    delivery: t("वितरण / स्वतः घेणे", "Delivery / pickup", "डिलीवरी / पिकअप"),
    category: t("उत्पादन प्रकार", "Product category", "उत्पाद श्रेणी"),
    industry: t("उद्योग", "Industry", "उद्योग"),
    language: t("भाषा", "Language", "भाषा"),
    city: t("शहर", "Location", "स्थान"),
    expertise: t("कौशल्य", "Expertise", "विशेषज्ञता"),
  };
  const keys: FilterKey[] =
    section === "mentor"
      ? ["industry", "expertise", "language", "city"]
      : section === "supplier"
        ? ["category", "product", "city", "language", "delivery"]
        : ["city"];
  const source = section === "connections" ? history : rows;
  const options =
    expanded && expanded !== "small"
      ? filterOptions(source, section, expanded)
      : [];
  const label = (key: FilterKey, v: string) =>
    key === "expertise" || key === "product"
      ? (rows.find((p) => p.details?.specialty.en === v)?.details?.specialty[
          code
        ] ?? v)
      : term(v, code);
  const matches = filterDirectory(source, section, query, filters);
  const filtered =
    section === "all" && hasBusiness ? rankDirectory(matches) : matches;
  const smallLabel = t("लहान ऑर्डर", "Small orders", "छोटे ऑर्डर");
  const active = (Object.keys(filters) as (keyof Filters)[]).filter(
    (k) => filters[k],
  );
  const hasCriteria = !!query.trim() || active.length > 0;
  function change(next: Filters) {
    setCriteria({ query, filters: next });
    expand(undefined);
    setLimit(6);
  }
  function reset() {
    setCriteria(emptyCriteria());
    expand(undefined);
    setLimit(6);
  }
  const heading = {
    fontSize: 16,
    fontWeight: "700" as const,
    color: colors.heading,
  };
  const wrap = {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 8,
  };
  const hint = t(
    "नाव, उत्पादन, कौशल्य किंवा शहर",
    "Name, product, expertise or city",
    "नाम, उत्पाद, विशेषज्ञता या शहर",
  );
  return (
    <>
      <Card title={sections[section]}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {(Object.keys(sections) as Section[]).map((k) => (
            <Button
              key={k}
              title={sections[k]}
              light={k !== section}
              onPress={() => {
                if (section === k) return;
                select(k);
                reset();
              }}
            />
          ))}
        </View>
        <Text style={heading}>{t("शोध", "Search", "खोज")}</Text>
        {rows.some(
          (p) => p.demo && !p.details && p.display_name?.startsWith("Demo "),
        ) && (
          <Text accessibilityRole="alert" style={{ color: colors.error }}>
            {t(
              "सर्व्हरवरील नमुना यादी जुनी आहे. यादी अद्ययावत करून पुन्हा मिळवा.",
              "The server is using an older demo directory. Update the Network seed and refresh.",
              "सर्वर पर पुरानी डेमो सूची है। सूची अपडेट करके फिर लोड करें।",
            )}
          </Text>
        )}
        <TextInput
          accessibilityLabel={hint}
          placeholder={hint}
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={(v) => {
            expand(undefined);
            setCriteria({ query: v, filters });
            setLimit(6);
          }}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          style={{
            minHeight: 52,
            padding: 10,
            fontSize: 16,
            borderWidth: 1,
            borderColor: colors.muted,
            borderRadius: 12,
            color: colors.text,
          }}
        />
        <Text style={heading}>{t("फिल्टर", "Filters", "फ़िल्टर")}</Text>
        <View style={wrap}>
          {keys.map((k) => (
            <Button
              key={k}
              light={expanded !== k}
              title={names[k]}
              onPress={() => expand(expanded === k ? undefined : k)}
            />
          ))}
          {section === "supplier" && (
            <Button
              light={expanded !== "small"}
              title={smallLabel}
              onPress={() => expand(expanded === "small" ? undefined : "small")}
            />
          )}
        </View>
        {expanded && (
          <View
            style={{
              padding: 12,
              borderWidth: 1,
              borderColor: colors.border,
              borderRadius: 14,
              gap: 10,
            }}
          >
            <Text style={heading}>
              {expanded === "small" ? smallLabel : names[expanded]}
            </Text>
            <View style={wrap}>
              <Button
                light={!!filters[expanded]}
                title={t("सर्व", "Any", "सभी")}
                onPress={() => change(removeFilter(filters, expanded))}
              />
              {expanded === "small" ? (
                <Button
                  light={!filters.small}
                  title={t(
                    "लहान ऑर्डर स्वीकारणारे",
                    "Accepts small orders",
                    "छोटे ऑर्डर स्वीकारते हैं",
                  )}
                  onPress={() => change({ ...filters, small: true })}
                />
              ) : (
                options.map((v) => (
                  <Button
                    key={v}
                    title={label(expanded, v)}
                    light={filters[expanded] !== v}
                    onPress={() => change({ ...filters, [expanded]: v })}
                  />
                ))
              )}
            </View>
            {expanded !== "small" && !options.length && (
              <Text>
                {t(
                  "या फिल्टरसाठी माहिती उपलब्ध नाही.",
                  "No values listed for this filter.",
                  "इस फ़िल्टर के लिए जानकारी उपलब्ध नहीं है।",
                )}
              </Text>
            )}
          </View>
        )}
        {active.length > 0 && (
          <View style={wrap}>
            {active.map((k) => {
              const chip =
                k === "small"
                  ? smallLabel
                  : names[k] + " · " + label(k, filters[k]!);
              return (
                <Button
                  key={k}
                  title={chip + "  ×"}
                  label={t("काढा", "Remove", "हटाएँ") + " " + chip}
                  onPress={() => change(removeFilter(filters, k))}
                />
              );
            })}
          </View>
        )}
        <Text style={heading} accessibilityLiveRegion="polite">
          {t("जुळणारी प्रोफाइल", "Matching profiles", "मेल खाती प्रोफ़ाइल") +
            " · " +
            filtered.length}
        </Text>
        {!filtered.length && (
          <Text>
            {section === "connections" && !hasCriteria
              ? t(
                  "अद्याप ओळखी नाहीत.",
                  "No connections yet.",
                  "अभी कोई संपर्क नहीं है।",
                )
              : hasCriteria
                ? t(
                    "एकही प्रोफाइल जुळले नाही. शोध बदला किंवा फिल्टर काढा.",
                    "No matches. Change your search or remove a filter.",
                    "कोई मेल नहीं मिला। खोज बदलें या फ़िल्टर हटाएँ।",
                  )
                : t(
                    "सध्या प्रोफाइल उपलब्ध नाहीत.",
                    "No profiles available yet.",
                    "अभी कोई प्रोफ़ाइल उपलब्ध नहीं है।",
                  )}
          </Text>
        )}
        {hasCriteria && (
          <Button
            light
            title={t("सर्व साफ करा", "Clear All", "सभी हटाएँ")}
            onPress={reset}
          />
        )}
      </Card>
      {filtered.slice(0, limit).map((p) => (
        <ProfileCard
          key={section === "connections" ? p.intro_id : p.id}
          person={p}
        >
          {actions(p)}
        </ProfileCard>
      ))}
      {filtered.length > limit && (
        <Button
          title={t("आणखी पहा", "Show more", "और देखें")}
          onPress={() => setLimit((n) => n + 6)}
        />
      )}
    </>
  );
}
