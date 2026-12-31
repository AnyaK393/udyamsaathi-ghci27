import { useState, useContext, useEffect } from "react";
import { Alert, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { Button, Page, Card, Feedback, useLabel, Language, colors } from "./ui";
import { formatErrorTag, type SessionClient } from "./services/api";
import { hasPrivateContactInfo, term, type Locale } from "./services/network";

type Person = Awaited<ReturnType<SessionClient["myNetworkProfile"]>>;
const industries = [
  "food",
  "packaging",
  "clothing",
  "farm",
  "beauty",
  "services",
  "retail",
  "craft",
  "logistics",
  "business",
];
const languages = ["mr", "hi", "en", "gu", "kn"];
const translations: Locale[] = ["mr", "hi", "en"];

type Draft = {
  display_name: string;
  city: string;
  trade: string;
  languages: string[];
  industries: string[];
  specialty: Record<Locale, string>;
  background: Record<Locale, string>;
  years: string;
  guidance: string;
  availability: string;
  price: string;
  minimum: string;
  unit: string;
  delivery: string;
  small_order: boolean;
};

function defaults(p: Person): Draft {
  const d = p.details;
  return {
    display_name: p.display_name ?? "",
    city: p.city ?? "",
    trade: p.trade ?? "",
    languages: d?.languages ?? [p.language || "mr"],
    industries: d?.industries ?? (d?.industry ? [d.industry] : []),
    specialty: d?.specialty
      ? { en: d.specialty.en ?? "", hi: d.specialty.hi ?? "", mr: d.specialty.mr ?? "" }
      : { en: "", hi: "", mr: "" },
    background: d?.background
      ? { en: d.background.en ?? "", hi: d.background.hi ?? "", mr: d.background.mr ?? "" }
      : { en: "", hi: "", mr: "" },
    years: d?.years != null ? String(d.years) : "",
    guidance: d?.guidance ?? "",
    availability: d?.availability ?? "",
    price: d?.price != null ? String(d.price) : "",
    minimum: d?.minimum != null ? String(d.minimum) : "",
    unit: d?.unit ?? "",
    delivery: d?.delivery ?? "",
    small_order: d?.small_order ?? false,
  };
}

function toggle(list: string[], v: string) {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

function localizedFields(data: Record<Locale, string>) {
  return Object.fromEntries(
    translations.filter((l) => data[l].trim()).map((l) => [l, data[l].trim()]),
  );
}

export default function RecipientProfile({
  client,
}: {
  client: SessionClient;
}) {
  const t = useLabel();
  const [person, setPerson] = useState<Person>();
  const [retry, reload] = useState(0);
  const [failed, fail] = useState("");
  useEffect(() => {
    let active = true;
    client
      .myNetworkProfile()
      .then((p) => {
        if (active) setPerson(p);
      })
      .catch((e) => {
        if (active) fail(e.message || "NETWORK");
      });
    return () => {
      active = false;
    };
  }, [client, retry]);
  return (
    <Page>
      {person ? (
        <Editor client={client} person={person} update={setPerson} />
      ) : (
        <Card title={t("प्रोफाइल", "Profile", "प्रोफ़ाइल")}>
          <Feedback
            busy={!failed}
            error={
              !failed
                ? ""
                : failed === "UNAUTHENTICATED"
                  ? t("पुन्हा लॉग इन करा.", "Sign in again.", "फिर लॉग इन करें।")
                  : t(
                      "प्रोफाइल मिळाले नाही.",
                      "Could not load profile.",
                      "प्रोफ़ाइल नहीं मिली।",
                    )
            }
          />
          {!!failed && (
            <Button
              title={t("पुन्हा प्रयत्न करा", "Retry", "फिर प्रयास करें")}
              onPress={() => {
                fail("");
                reload((r) => r + 1);
              }}
            />
          )}
        </Card>
      )}
    </Page>
  );
}

function Editor({
  client,
  person,
  update,
}: {
  client: SessionClient;
  person: Person;
  update: (p: Person) => void;
}) {
  const t = useLabel();
  const { code } = useContext(Language);
  const [draft, set] = useState<Draft>(() => defaults(person));
  const [busy, wait] = useState(false);
  const [notice, notify] = useState<{ kind: "" | "saved" | "live" | "paused" | "error"; text: string }>({
    kind: "",
    text: "",
  });
  const [showTranslations, setShowTranslations] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const mentor = person.role === "mentor";
  const isComplete = !!person.details;
  const isDirty = JSON.stringify(draft) !== JSON.stringify(defaults(person));

  function change(patch: Partial<Draft>) {
    notify({ kind: "", text: "" });
    set((old) => ({ ...old, ...patch }));
  }

  function changeText(key: "specialty" | "background", lang: Locale, value: string, syncAll: boolean) {
    notify({ kind: "", text: "" });
    set((old) => {
      const current = old[key];
      const values = translations.map((l) => current[l]);
      const allSameOrEmpty = values.every((v) => !v || v === current[lang]);
      const next =
        syncAll && allSameOrEmpty
          ? { mr: value, hi: value, en: value }
          : { ...current, [lang]: value };
      return { ...old, [key]: next };
    });
  }

  function input(
    label: string,
    value: string,
    onChangeText: (s: string) => void,
    options?: { number?: boolean; long?: boolean; placeholder?: string },
  ) {
    return (
      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: "600", color: colors.heading }}>{label}</Text>
        <TextInput
          value={value}
          editable={!busy}
          accessibilityLabel={label}
          placeholder={options?.placeholder}
          placeholderTextColor={colors.muted}
          onChangeText={onChangeText}
          keyboardType={options?.number ? "decimal-pad" : "default"}
          multiline={options?.long}
          maxLength={options?.long ? 180 : 80}
          style={{
            padding: 12,
            minHeight: options?.long ? 82 : 50,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            fontSize: 16,
            color: colors.text,
            backgroundColor: "#fff",
            textAlignVertical: options?.long ? "top" : "center",
          }}
        />
      </View>
    );
  }

  function choices(
    label: string,
    options: string[],
    selected: string[],
    choose: (s: string) => void,
  ) {
    return (
      <View style={{ gap: 8 }}>
        <Text style={{ fontWeight: "600", color: colors.heading }}>{label}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {options.map((v) => (
            <Button
              key={v}
              disabled={busy}
              light={!selected.includes(v)}
              title={(selected.includes(v) ? "✓ " : "") + term(v, code)}
              onPress={() => choose(v)}
            />
          ))}
        </View>
      </View>
    );
  }

  function descriptionField(key: "specialty" | "background", label: string, placeholder: string) {
    const primary = draft[key][code] || draft[key].en || draft[key].mr || draft[key].hi;
    if (!showTranslations) {
      return input(
        label,
        primary,
        (value) => changeText(key, code, value, true),
        { long: true, placeholder },
      );
    }
    return (
      <View style={{ gap: 10 }}>
        {translations.map((lang) => (
          <View key={lang}>
            {input(
              label + " · " + term(lang, code),
              draft[key][lang],
              (value) => changeText(key, lang, value, false),
              { long: true, placeholder },
            )}
          </View>
        ))}
      </View>
    );
  }

  const num = (s: string) =>
    s.trim().replace(/[०-९]/g, (v) => String(v.charCodeAt(0) - 2406));

  function validate(): string {
    const name = draft.display_name.trim();
    const city = draft.city.trim();
    const trade = draft.trade.trim();
    if (name.length < 2)
      return mentor
        ? t("किमान २ अक्षरांचे नाव लिहा.", "Enter a name (at least 2 characters).", "कम से कम 2 अक्षरों का नाम लिखें।")
        : t("किमान २ अक्षरांचे व्यवसायाचे नाव लिहा.", "Enter a business name (at least 2 characters).", "कम से कम 2 अक्षरों का व्यवसाय नाम लिखें।");
    if (city.length < 2)
      return t("शहराचे नाव लिहा.", "Enter your city (at least 2 characters).", "अपने शहर का नाम लिखें।");
    if (trade.length < 2)
      return t("काम किंवा व्यवसायाचा प्रकार लिहा.", "Enter your trade or focus (at least 2 characters).", "अपना काम या व्यवसाय प्रकार लिखें।");
    if (!draft.languages.length)
      return t("किमान एक भाषा निवडा.", "Select at least one language.", "कम से कम एक भाषा चुनें।");
    if (!draft.industries.length)
      return mentor
        ? t("किमान एक उद्योग निवडा.", "Select at least one industry.", "कम से कम एक उद्योग चुनें।")
        : t("उत्पादन प्रकार निवडा.", "Select a product category.", "उत्पाद श्रेणी चुनें।");
    const spec = localizedFields(draft.specialty);
    if (!Object.keys(spec).length)
      return mentor
        ? t("तुमचे कौशल्य किंवा मार्गदर्शन लिहा.", "Describe your expertise.", "अपनी विशेषज्ञता लिखें।")
        : t("तुमची उत्पादने किंवा सेवा लिहा.", "Describe your products or services.", "अपने उत्पाद या सेवाएँ लिखें।");
    const allTexts = [name, city, trade, ...Object.values(spec)];
    if (mentor) {
      const bg = localizedFields(draft.background);
      if (!Object.keys(bg).length)
        return t("व्यावसायिक पार्श्वभूमी लिहा.", "Describe your professional background.", "अपनी व्यावसायिक पृष्ठभूमि लिखें।");
      allTexts.push(...Object.values(bg));
      const yearsStr = num(draft.years);
      if (!/^\d+$/.test(yearsStr) || Number(yearsStr) > 80)
        return t("अनुभव ० ते ८० वर्षांमधील पूर्णांक लिहा.", "Enter years of experience (0–80).", "अनुभव 0 से 80 वर्ष के बीच लिखें।");
      if (!draft.guidance)
        return t("मार्गदर्शनाचा प्रकार निवडा.", "Select a mentoring format.", "मार्गदर्शन का माध्यम चुनें।");
      if (!draft.availability)
        return t("उपलब्धता निवडा.", "Select your availability.", "अपनी उपलब्धता चुनें।");
    } else {
      const priceStr = num(draft.price);
      if (!/^\d+(\.\d{1,2})?$/.test(priceStr) || Number(priceStr) <= 0)
        return t("० पेक्षा जास्त अंदाजे दर लिहा.", "Enter an indicative price above 0.", "0 से अधिक अनुमानित मूल्य लिखें।");
      if (!draft.unit)
        return t("किमतीचे एकक निवडा.", "Select a pricing unit.", "इकाई चुनें।");
      const minStr = num(draft.minimum);
      if (!/^\d+$/.test(minStr) || Number(minStr) < 1)
        return t("किमान ऑर्डर १ किंवा त्याहून जास्त लिहा.", "Enter a minimum order of at least 1.", "न्यूनतम ऑर्डर कम से कम 1 लिखें।");
      if (!draft.delivery)
        return t("वितरण पर्याय निवडा.", "Select a delivery/pickup option.", "वितरण विकल्प चुनें।");
    }
    if (allTexts.some(hasPrivateContactInfo))
      return t(
        "सार्वजनिक प्रोफाइलमधून फोन नंबर, ईमेल किंवा लिंक काढा.",
        "Remove phone numbers, emails or links from your public profile.",
        "सार्वजनिक प्रोफ़ाइल से फोन नंबर, ईमेल या लिंक हटाएँ।",
      );
    return "";
  }

  async function save(enableAfter = false) {
    const validationError = validate();
    if (validationError) {
      notify({ kind: "error", text: validationError });
      return;
    }
    const fields = mentor
      ? {
          industries: draft.industries,
          years: Number(num(draft.years)),
          guidance: draft.guidance,
          availability: draft.availability,
          background: localizedFields(draft.background),
        }
      : {
          industry: draft.industries[0],
          price: Number(num(draft.price)),
          minimum: Number(num(draft.minimum)),
          unit: draft.unit,
          delivery: draft.delivery,
          small_order: draft.small_order,
        };
    wait(true);
    notify({ kind: "", text: "" });
    try {
      let saved = await client.saveNetworkProfile({
        role: client.role,
        display_name: draft.display_name.trim(),
        city: draft.city.trim(),
        trade: draft.trade.trim(),
        languages: draft.languages,
        specialty: localizedFields(draft.specialty),
        ...fields,
      });
      update(saved);
      set(defaults(saved));
      if (enableAfter && !saved.opted_in) {
        await client.setOptIn(true);
        saved = { ...saved, opted_in: true };
        update(saved);
        notify({
          kind: "live",
          text: t(
            "प्रोफाइल जतन झाले आणि आता उद्योजकांना दिसत आहे.",
            "Profile saved and now visible to founders.",
            "प्रोफ़ाइल सहेजी गई और अब उद्यमियों को दिख रही है।",
          ),
        });
      } else {
        notify({
          kind: "saved",
          text: t("प्रोफाइल जतन केले.", "Profile saved.", "प्रोफ़ाइल सहेजी गई।"),
        });
      }
    } catch (e) {
      const codeName = e instanceof Error ? e.message : "NETWORK";
      const tag = formatErrorTag(e);
      notify({
        kind: "error",
        text:
          codeName === "UNAUTHENTICATED"
            ? `${t("पुन्हा लॉग इन करा.", "Sign in again.", "फिर लॉग इन करें।")} (${tag})`
            : codeName === "PRIVATE_INFO_NOT_ALLOWED"
              ? `${t(
                  "सार्वजनिक प्रोफाइलमधून फोन नंबर, ईमेल किंवा लिंक काढा.",
                  "Remove phone numbers, emails or links from your public profile.",
                  "सार्वजनिक प्रोफ़ाइल से फोन नंबर, ईमेल या लिंक हटाएँ।",
                )} (${tag})`
              : codeName === "INVALID_INPUT"
                ? `${t(
                    "तपशील तपासा.",
                    "Check your entries.",
                    "जानकारी जाँचें।",
                  )} (${tag})`
                : `${t(
                    "जतन झाले नाही. पुन्हा प्रयत्न करा.",
                    "Could not save. Check connection and retry.",
                    "सहेजा नहीं गया। कनेक्शन जाँचें और फिर प्रयास करें।",
                  )} (${tag})`,
      });
    } finally {
      wait(false);
    }
  }

  async function toggleVisibility(next: boolean) {
    wait(true);
    notify({ kind: "", text: "" });
    try {
      await client.setOptIn(next);
      update({ ...person, opted_in: next });
      notify({
        kind: next ? "live" : "paused",
        text: next
          ? t(
              "तुमचे प्रोफाइल आता उद्योजकांना दिसत आहे.",
              "Your profile is now visible to founders.",
              "आपकी प्रोफ़ाइल अब उद्यमियों को दिख रही है।",
            )
          : t(
              "तुमचे प्रोफाइल यादीतून लपवले आहे.",
              "Your profile is now hidden from founders.",
              "आपकी प्रोफ़ाइल सूची से छिपा दी गई है।",
            ),
      });
    } catch (e) {
      const codeName = e instanceof Error ? e.message : "NETWORK";
      const tag = formatErrorTag(e);
      notify({
        kind: "error",
        text:
          codeName === "UNAUTHENTICATED"
            ? `${t("पुन्हा लॉग इन करा.", "Sign in again.", "फिर लॉग इन करें।")} (${tag})`
            : `${t(
                "स्थिती बदलली नाही. पुन्हा प्रयत्न करा.",
                "Could not update visibility. Retry.",
                "स्थिति नहीं बदली। फिर प्रयास करें।",
              )} (${tag})`,
      });
    } finally {
      wait(false);
    }
  }

  const pauseLabel = t("यादीतून लपवा", "Pause visibility", "सूची से छिपाएँ");
  const statusColor = !isComplete
    ? colors.primary
    : person.opted_in
      ? "#11643B"
      : colors.muted;
  const statusText = !isComplete
    ? t(
        "प्रोफाइल अपूर्ण · यादीत दिसत नाही",
        "Profile incomplete · Hidden from founders",
        "प्रोफ़ाइल अधूरी · उद्यमियों से छिपी है",
      )
    : person.opted_in
      ? t(
          "उद्योजकांच्या यादीत दिसत आहे",
          "Live in founder directory",
          "उद्यमी सूची में दिख रही है",
        )
      : t(
          "लपवलेले · उद्योजकांना दिसत नाही",
          "Hidden from founder directory",
          "उद्यमी सूची से छिपी है",
        );
  const previewSpecialty =
    draft.specialty[code].trim() ||
    draft.specialty.en.trim() ||
    draft.specialty.mr.trim() ||
    draft.specialty.hi.trim() ||
    draft.trade.trim();

  return (
    <>
      <Card
        title={
          mentor
            ? t("मार्गदर्शक प्रोफाइल", "Mentor profile", "मार्गदर्शक प्रोफ़ाइल")
            : t("व्यवसाय प्रोफाइल", "Supplier profile", "आपूर्तिकर्ता प्रोफ़ाइल")
        }
      >
        <Text style={{ color: statusColor, fontWeight: "700", fontSize: 16 }}>
          {statusText}
        </Text>
        {!isComplete ? (
          <Text>
            {t(
              "खालील तपशील भरून जतन करा, म्हणजे उद्योजक तुम्हाला शोधून विनंती पाठवू शकतील.",
              "Fill in your details below and save so founders can discover you and send requests.",
              "नीचे जानकारी भरकर सहेजें, ताकि उद्यमी आपको खोजकर अनुरोध भेज सकें।",
            )}
          </Text>
        ) : (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Button
              light
              disabled={busy}
              title={
                person.opted_in
                  ? pauseLabel
                  : t("यादीत दाखवा", "Show in directory", "सूची में दिखाएँ")
              }
              onPress={() => {
                if (!person.opted_in) {
                  void toggleVisibility(true);
                  return;
                }
                Alert.alert(
                  pauseLabel,
                  t(
                    "यामुळे सर्व प्रलंबित विनंत्या व चालू संपर्क बंद होतील.",
                    "This closes all pending requests and disconnects active connections.",
                    "इससे सभी लंबित अनुरोध और सक्रिय संपर्क बंद हो जाएँगे।",
                  ),
                  [
                    { text: t("रद्द", "Cancel", "रद्द करें"), style: "cancel" },
                    {
                      text: pauseLabel,
                      style: "destructive",
                      onPress: () => void toggleVisibility(false),
                    },
                  ],
                );
              }}
            />
            <Button
              light
              title={
                showPreview
                  ? t("पूर्वावलोकन बंद", "Hide preview", "पूर्वावलोकन बंद")
                  : t("पूर्वावलोकन पहा", "Preview card", "पूर्वावलोकन देखें")
              }
              onPress={() => setShowPreview((v) => !v)}
            />
          </View>
        )}
        {showPreview && (
          <View
            style={{
              padding: 14,
              borderRadius: 14,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.background,
              gap: 6,
            }}
          >
            <Text style={{ fontWeight: "700", color: colors.heading, fontSize: 17 }}>
              {draft.display_name.trim() || t("तुमचे नाव", "Your name", "आपका नाम")}
            </Text>
            <Text style={{ color: colors.primary, fontWeight: "600" }}>
              {(mentor
                ? t("मार्गदर्शक", "Mentor", "मार्गदर्शक")
                : t("पुरवठादार", "Supplier", "आपूर्तिकर्ता")) +
                " · " +
                term(draft.city.trim() || t("शहर", "City", "शहर"), code)}
            </Text>
            {!!previewSpecialty && <Text>{previewSpecialty}</Text>}
            {!mentor && !!draft.price && !!draft.unit && (
              <Text>
                ₹{draft.price}/{term(draft.unit, code)} ·{" "}
                {t("किमान", "Min", "न्यूनतम")} {draft.minimum || "—"} {term(draft.unit, code)}
              </Text>
            )}
            {mentor && !!draft.years && !!draft.guidance && (
              <Text>
                {draft.years} {t("वर्षे", "yrs", "वर्ष")} · {term(draft.guidance, code)}
                {draft.availability ? " · " + term(draft.availability, code) : ""}
              </Text>
            )}
          </View>
        )}
      </Card>

      <Card
        title={t("मूलभूत माहिती", "Basic details", "बुनियादी जानकारी")}
      >
        <Text style={{ color: colors.muted }}>
          {t(
            "फक्त सार्वजनिक माहिती भरा. फोन नंबर, ईमेल किंवा लिंक लिहू नका.",
            "Public business details only. Do not include phone numbers, email or links.",
            "केवल सार्वजनिक जानकारी भरें। फोन नंबर, ईमेल या लिंक न लिखें।",
          )}
        </Text>
        {input(
          mentor
            ? t("तुमचे नाव", "Your name", "आपका नाम")
            : t("व्यवसायाचे नाव", "Business name", "व्यवसाय का नाम"),
          draft.display_name,
          (v) => change({ display_name: v }),
          { placeholder: mentor ? "e.g. Meera Kadam" : "e.g. Mogra Packs" },
        )}
        {input(
          t("शहर", "City", "शहर"),
          draft.city,
          (v) => change({ city: v }),
          { placeholder: "e.g. Pune, Nashik" },
        )}
        {input(
          mentor
            ? t("तुमचे क्षेत्र / कौशल्य शीर्षक", "Role / focus area", "क्षेत्र / विशेषज्ञता")
            : t("मुख्य व्यवसाय", "Main trade", "मुख्य व्यवसाय"),
          draft.trade,
          (v) => change({ trade: v }),
          {
            placeholder: mentor
              ? "e.g. food business, tailoring"
              : "e.g. packaging, spices, fabric",
          },
        )}
        {choices(
          t("भाषा", "Languages spoken", "भाषाएँ"),
          languages,
          draft.languages,
          (v) => change({ languages: toggle(draft.languages, v) }),
        )}
        {choices(
          mentor
            ? t("कोणत्या उद्योगांना मार्गदर्शन करता?", "Industries you support", "समर्थित उद्योग")
            : t("उत्पादन प्रकार", "Product category", "उत्पाद श्रेणी"),
          industries,
          draft.industries,
          (v) =>
            change({ industries: mentor ? toggle(draft.industries, v) : [v] }),
        )}
      </Card>

      <Card
        title={
          mentor
            ? t("मार्गदर्शनाची माहिती", "Mentorship details", "मार्गदर्शन जानकारी")
            : t("उत्पादने, दर व वितरण", "Products, pricing & delivery", "उत्पाद, कीमत और वितरण")
        }
      >
        {descriptionField(
          "specialty",
          mentor
            ? t("कोणती मदत देऊ शकता?", "Expertise & how you help", "विशेषज्ञता और सहायता")
            : t("उत्पादने व सेवा", "Products and services", "उत्पाद और सेवाएँ"),
          mentor
            ? "e.g. Pickle packaging, pricing and first orders"
            : "e.g. Food-grade pouches and pickle jars",
        )}
        {mentor ? (
          <>
            {descriptionField(
              "background",
              t("व्यावसायिक पार्श्वभूमी", "Professional background", "व्यावसायिक पृष्ठभूमि"),
              "e.g. Runs a home food unit in Pune",
            )}
            {input(
              t("अनुभव (वर्षे)", "Years of experience", "अनुभव (वर्ष)"),
              draft.years,
              (v) => change({ years: v }),
              { number: true, placeholder: "e.g. 5" },
            )}
            {choices(
              t("मार्गदर्शनाचा प्रकार", "Mentoring format", "मार्गदर्शन माध्यम"),
              ["voice", "whatsapp"],
              draft.guidance ? [draft.guidance] : [],
              (v) => change({ guidance: v }),
            )}
            {choices(
              t("उपलब्धता", "Availability", "उपलब्धता"),
              ["weekdays", "weekends", "evenings"],
              draft.availability ? [draft.availability] : [],
              (v) => change({ availability: v }),
            )}
          </>
        ) : (
          <>
            {input(
              t("अंदाजे दर ₹", "Indicative price ₹", "अनुमानित मूल्य ₹"),
              draft.price,
              (v) => change({ price: v }),
              { number: true, placeholder: "e.g. 25" },
            )}
            {choices(
              t("एकक", "Unit", "इकाई"),
              ["piece", "kg", "litre", "parcel", "metre", "set", "session"],
              draft.unit ? [draft.unit] : [],
              (v) => change({ unit: v }),
            )}
            {input(
              t("किमान ऑर्डर", "Minimum order quantity", "न्यूनतम ऑर्डर"),
              draft.minimum,
              (v) => change({ minimum: v }),
              { number: true, placeholder: "e.g. 10" },
            )}
            {choices(
              t("वितरण पर्याय", "Delivery / pickup", "डिलीवरी / पिकअप"),
              ["delivery", "pickup", "both", "remote"],
              draft.delivery ? [draft.delivery] : [],
              (v) => change({ delivery: v }),
            )}
            <Button
              light={!draft.small_order}
              disabled={busy}
              title={
                (draft.small_order ? "✓ " : "") +
                t(
                  "लहान ऑर्डर स्वीकारतो",
                  "Accepts small orders",
                  "छोटे ऑर्डर स्वीकारते हैं",
                )
              }
              onPress={() => change({ small_order: !draft.small_order })}
            />
          </>
        )}
        <Button
          light
          disabled={busy}
          title={
            showTranslations
              ? t("फक्त सध्याची भाषा दाखवा", "Hide extra languages", "अतिरिक्त भाषाएँ छिपाएँ")
              : t("इतर भाषांमध्ये लिहा (ऐच्छिक)", "Edit other languages (optional)", "अन्य भाषाओं में लिखें (वैकल्पिक)")
          }
          onPress={() => setShowTranslations((v) => !v)}
        />
      </Card>

      <Card title={t("जतन करा", "Save", "सहेजें")}>
        {!person.opted_in ? (
          <>
            <Button
              disabled={busy}
              title={t(
                "जतन करा व यादीत दाखवा",
                "Save & show in directory",
                "सहेजें और सूची में दिखाएँ",
              )}
              onPress={() => {
                void save(true);
              }}
            />
            <Button
              light
              disabled={busy}
              title={t("फक्त जतन करा (लपवून ठेवा)", "Save draft (stay hidden)", "ड्राफ्ट सहेजें (छिपा रखें)")}
              onPress={() => {
                void save(false);
              }}
            />
          </>
        ) : (
          <Button
            disabled={busy}
            title={t("बदल जतन करा", "Save changes", "बदलाव सहेजें")}
            onPress={() => {
              void save(false);
            }}
          />
        )}
        {isDirty && (
          <Button
            disabled={busy}
            light
            title={t("बदल रद्द करा", "Discard edits", "बदलाव हटाएँ")}
            onPress={() => change(defaults(person))}
          />
        )}
        {notice.kind === "saved" || notice.kind === "live" || notice.kind === "paused" ? (
          <View style={{ gap: 8 }}>
            <Text accessibilityLiveRegion="polite" style={{ color: "#11643B", fontWeight: "700", fontSize: 16 }}>
              {notice.text}
            </Text>
            {notice.kind === "live" && (
              <Button
                light
                title={t("आलेल्या विनंत्या पहा", "Go to Requests", "अनुरोध देखें")}
                onPress={() => router.push("/network")}
              />
            )}
          </View>
        ) : (
          <Feedback busy={busy} error={notice.kind === "error" ? notice.text : ""} />
        )}
      </Card>
    </>
  );
}
