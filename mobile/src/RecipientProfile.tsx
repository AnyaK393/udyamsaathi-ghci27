import { useState, useContext, useEffect } from "react";
import { Alert, Text, TextInput, View } from "react-native";
import { Button, Page, Card, Feedback, useLabel, Language, colors } from "./ui";
import type { SessionClient } from "./services/api";
import { term, type Locale } from "./services/network";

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
function defaults(p: Person) {
  const d = p.details;
  return {
    display_name: p.display_name ?? "",
    city: p.city ?? "",
    trade: p.trade ?? "",
    languages: d?.languages ?? [p.language || "mr"],
    industries: d?.industries ?? (d?.industry ? [d.industry] : []),
    specialty: d?.specialty ?? { en: "", hi: "", mr: "" },
    background: d?.background ?? { en: "", hi: "", mr: "" },
    years: String(d?.years ?? ""),
    guidance: d?.guidance ?? "",
    availability: d?.availability ?? "",
    price: String(d?.price ?? ""),
    minimum: String(d?.minimum ?? ""),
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
        <>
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
        </>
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
  const [draft, set] = useState(() => defaults(person));
  const [busy, wait] = useState(false);
  const [notice, notify] = useState("");
  const mentor = person.role === "mentor";
  function change(patch: Partial<typeof draft>) {
    notify("");
    set((old) => ({ ...old, ...patch }));
  }
  function input(
    label: string,
    value: string,
    onChangeText: (s: string) => void,
    number = false,
    long = false,
  ) {
    return (
      <View style={{ gap: 6 }}>
        <Text style={{ fontWeight: "600", color: colors.heading }}>
          {label}
        </Text>
        <TextInput
          value={value}
          editable={!busy}
          accessibilityLabel={label}
          onChangeText={onChangeText}
          keyboardType={number ? "decimal-pad" : "default"}
          multiline={long}
          maxLength={long ? 180 : 80}
          style={{
            padding: 12,
            minHeight: long ? 78 : 50,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 12,
            fontSize: 16,
            color: colors.text,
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
        <Text style={{ fontWeight: "600", color: colors.heading }}>
          {label}
        </Text>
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
  function textGroup(key: "specialty" | "background", label: string) {
    return translations.map((lang) => (
      <View key={lang}>
        {input(
          label + " · " + term(lang, code),
          draft[key][lang],
          (value) => change({ [key]: { ...draft[key], [lang]: value } }),
          false,
          true,
        )}
      </View>
    ));
  }
  const num = (s: string) =>
    s.trim().replace(/[०-९]/g, (v) => String(v.charCodeAt(0) - 2406));
  async function save() {
    const {
      display_name,
      city,
      trade,
      languages,
      industries,
      specialty,
      background,
      years,
      guidance,
      availability,
      price,
      minimum,
      unit,
      delivery,
      small_order,
    } = draft;
    if (
      !languages.length ||
      !industries.length ||
      !Object.keys(localizedFields(specialty)).length ||
      (mentor
        ? !/^\d+$/.test(num(years)) ||
          !guidance ||
          !availability ||
          !Object.keys(localizedFields(background)).length
        : !/^\d+(\.\d{1,2})?$/.test(num(price)) ||
          !/^\d+$/.test(num(minimum)) ||
          !unit ||
          !delivery)
    ) {
      notify("INVALID_INPUT");
      return;
    }
    const fields = mentor
      ? {
          industries,
          years: Number(num(years)),
          guidance,
          availability,
          background: localizedFields(background),
        }
      : {
          industry: industries[0],
          price: Number(num(price)),
          minimum: Number(num(minimum)),
          unit,
          delivery,
          small_order,
        };
    wait(true);
    notify("");
    try {
      const person = await client.saveNetworkProfile({
        role: client.role,
        display_name,
        city,
        trade,
        languages,
        specialty: localizedFields(specialty),
        ...fields,
      });
      update(person);
      set(defaults(person));
      notify("saved");
    } catch (e) {
      notify(e instanceof Error ? e.message : "NETWORK");
    } finally {
      wait(false);
    }
  }
  async function visibility() {
    wait(true);
    notify("");
    try {
      await client.setOptIn(!person.opted_in);
      update({ ...person, opted_in: !person.opted_in });
      notify("visibility");
    } catch (e) {
      notify(e instanceof Error ? e.message : "NETWORK");
    } finally {
      wait(false);
    }
  }
  const pause = t("ओळखी थांबवा", "Pause introductions", "परिचय रोकें");
  return (
    <>
      <Card
        title={
          mentor
            ? t("मार्गदर्शक प्रोफाइल", "Mentor profile", "मार्गदर्शक प्रोफ़ाइल")
            : t("व्यवसाय प्रोफाइल", "Business profile", "व्यावसायिक प्रोफ़ाइल")
        }
      >
        <Text>
          {person.opted_in
            ? t("यादीत दिसत आहे", "Visible in the directory", "सूची में दिख रहा है")
            : t(
                "यादीत दिसत नाही",
                "Hidden from the directory",
                "सूची में नहीं दिख रहा है",
              )}
        </Text>
        <Button
          light
          disabled={busy}
          title={
            person.opted_in
              ? pause
              : t("ओळखी सुरू करा", "Enable introductions", "परिचय शुरू करें")
          }
          onPress={() => {
            if (!person.opted_in) {
              void visibility();
              return;
            }
            Alert.alert(
              pause,
              t(
                "सर्व विनंत्या व चालू संपर्क बंद होतील.",
                "This closes all pending requests and disconnects existing connections.",
                "सभी लंबित अनुरोध और मौजूदा संपर्क समाप्त हो जाएँगे।",
              ),
              [
                { text: t("रद्द", "Cancel", "रद्द करें"), style: "cancel" },
                {
                  text: pause,
                  style: "destructive",
                  onPress: () => void visibility(),
                },
              ],
            );
          }}
        />
        <Text>
          {t(
            "फक्त सार्वजनिक व्यवसाय माहिती भरा. फोन किंवा ईमेल नको.",
            "Use public business details only. Omit phone numbers and email.",
            "केवल सार्वजनिक व्यावसायिक जानकारी भरें। फोन और ईमेल न लिखें।",
          )}
        </Text>
        {input(
          mentor
            ? t("नाव", "Name", "नाम")
            : t("व्यवसायाचे नाव", "Business name", "व्यवसाय का नाम"),
          draft.display_name,
          (v) => change({ display_name: v }),
        )}
        {input(t("शहर", "City", "शहर"), draft.city, (v) => change({ city: v }))}
        {input(t("व्यवसाय", "Trade", "व्यवसाय"), draft.trade, (v) =>
          change({ trade: v }),
        )}
        {choices(
          t("भाषा", "Languages", "भाषाएँ"),
          languages,
          draft.languages,
          (v) => change({ languages: toggle(draft.languages, v) }),
        )}
        {choices(
          mentor
            ? t("उद्योग", "Supported industries", "समर्थित उद्योग")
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
            ? t("मार्गदर्शन", "Mentorship", "मार्गदर्शन")
            : t("उत्पादने व सेवा", "Products and services", "उत्पाद और सेवाएँ")
        }
      >
        <Text>
          {t(
            "प्रत्येक वर्णन किमान एका भाषेत भरा. इतर भाषांसाठी रिकाम्या जागी तोच मजकूर दिसेल.",
            "Enter each description in at least one language. Blank translations use the supplied text.",
            "हर विवरण कम से कम एक भाषा में भरें। खाली अनुवाद में वही विवरण दिखेगा।",
          )}
        </Text>
        {textGroup(
          "specialty",
          mentor
            ? t("कौशल्य", "Expertise", "विशेषज्ञता")
            : t("उत्पादने व सेवा", "Products and services", "उत्पाद और सेवाएँ"),
        )}
        {mentor ? (
          <>
            {textGroup(
              "background",
              t(
                "व्यावसायिक पार्श्वभूमी",
                "Professional background",
                "व्यावसायिक पृष्ठभूमि",
              ),
            )}
            {input(
              t("अनुभव (वर्षे)", "Years of experience", "अनुभव (वर्ष)"),
              draft.years,
              (v) => change({ years: v }),
              true,
            )}
            {choices(
              t("मार्गदर्शन", "Format", "माध्यम"),
              ["voice", "whatsapp"],
              [draft.guidance],
              (v) => change({ guidance: v }),
            )}
            {choices(
              t("उपलब्धता", "Availability", "उपलब्धता"),
              ["weekdays", "weekends", "evenings"],
              [draft.availability],
              (v) => change({ availability: v }),
            )}
          </>
        ) : (
          <>
            {input(
              t("अंदाजे दर ₹", "Indicative price ₹", "अनुमानित मूल्य ₹"),
              draft.price,
              (v) => change({ price: v }),
              true,
            )}
            {choices(
              t("एकक", "Unit", "इकाई"),
              ["piece", "kg", "litre", "parcel", "metre", "set", "session"],
              [draft.unit],
              (v) => change({ unit: v }),
            )}
            {input(
              t("किमान ऑर्डर", "Minimum order", "न्यूनतम ऑर्डर"),
              draft.minimum,
              (v) => change({ minimum: v }),
              true,
            )}
            {choices(
              t("वितरण", "Fulfilment", "वितरण"),
              ["delivery", "pickup", "both", "remote"],
              [draft.delivery],
              (v) => change({ delivery: v }),
            )}
            <Button
              light={!draft.small_order}
              disabled={busy}
              title={
                (draft.small_order ? "✓ " : "") +
                t(
                  "लहान ऑर्डर स्वीकारतो",
                  "Accept small orders",
                  "छोटे ऑर्डर स्वीकार करें",
                )
              }
              onPress={() => change({ small_order: !draft.small_order })}
            />
          </>
        )}
        <Button
          disabled={busy}
          title={t("प्रोफाइल जतन करा", "Save profile", "प्रोफ़ाइल सहेजें")}
          onPress={save}
        />
        <Button
          disabled={busy}
          light
          title={t("बदल रद्द करा", "Discard edits", "बदलाव हटाएँ")}
          onPress={() => change(defaults(person))}
        />
        {notice === "saved" || notice === "visibility" ? (
          <Text accessibilityLiveRegion="polite">
            {t("बदल जतन केले.", "Changes saved.", "बदलाव सहेजे गए।")}
          </Text>
        ) : (
          <Feedback
            busy={busy}
            error={
              !notice
                ? ""
                : notice === "INVALID_INPUT"
                  ? t(
                      "सर्व तपशील, निवडी व आकडे तपासा.",
                      "Check required fields, selections and numbers. Remove private contact details.",
                      "सभी विवरण, चयन और संख्याएँ जाँचें। निजी संपर्क हटाएँ।",
                    )
                  : notice === "UNAUTHENTICATED"
                    ? t("पुन्हा लॉग इन करा.", "Sign in again.", "फिर लॉग इन करें।")
                    : t(
                        "जतन झाले नाही. पुन्हा प्रयत्न करा.",
                        "Could not save. Retry.",
                        "सहेजा नहीं गया। फिर प्रयास करें।",
                      )
            }
          />
        )}
      </Card>
    </>
  );
}
