import { ApplicationActions, MyApplications, useApplications } from "./Applications";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { CapitalGuide } from "./CapitalGuide";
import { CapitalPlan, FitReasons } from "./CapitalPlan";
import { useFounder } from "./Founder";
import { useCallback, useContext, useEffect, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Button, Card, colors, Language, Page, useLabel } from "./ui";
import type { SessionClient } from "./services/api";
import {
  filterSchemes,
  readCatalog,
  readAssessment,
  type Assessment,
  type CatalogScheme,
} from "./services/schemeCatalog";

export default function SchemeDirectory({
  client,
  openTools,
}: {
  client: SessionClient;
  openTools?: () => void;
}) {
  const t = useLabel();
  const { code } = useContext(Language);
  const [rows, setRows] = useState<CatalogScheme[]>();
  const [failed, setFailed] = useState(false);
  const [now] = useState(() => Date.now());
  const [attempt, retry] = useState(0);
  const [tab, setTab] = useState("you");
  const personal = tab === "you";
  const applications = useApplications(client);
  const { profile } = useFounder();
  const [assessment, setAssessment] = useState<Assessment>();
  const [guide, guideTo] = useState<{ row: CatalogScheme; data: Assessment; explainOnly: boolean }>();
  const [fitFailed, setFitFailed] = useState(false);
  const minimumRevision = profile?.profile_revision ?? 0;
  function refresh() {
    setAssessment(undefined);
    setFitFailed(false);
    setRows(undefined);
    retry((n) => n + 1);
  }
  useFocusEffect(
    useCallback(() => {
      if (!personal || !rows) return;
      let active = true;
      setAssessment(undefined);
      setFitFailed(false);
      client
        .capitalAssessment()
        .then((data) => readAssessment(data, rows, minimumRevision))
        .then((data) => {
          if (active) setAssessment(data);
        })
        .catch(() => {
          if (active) {
            setFitFailed(true);
            guideTo(undefined);
          }
        });
      return () => {
        active = false;
      };
    }, [client, personal, rows, minimumRevision]),
  );
  const params = useLocalSearchParams<{ scheme_id?: string }>();
  const paramScheme = typeof params.scheme_id === "string" && /^[A-Z0-9_]+$/.test(params.scheme_id) ? params.scheme_id : undefined;
  const [query, search] = useState("");
  const [benefit, setBenefit] = useState("");
  const [state, setState] = useState("");
  const [expandedState, setExpandedState] = useState<{ param: string | undefined; id: string }>({
    param: paramScheme,
    id: paramScheme ?? "",
  });
  const expanded = expandedState.param === paramScheme ? expandedState.id : (paramScheme ?? "");
  const expand = (id: string) => setExpandedState({ param: paramScheme, id });

  useEffect(() => {
    let active = true;
    client
      .browseSchemes()
      .then(readCatalog)
      .then((data) => {
        if (active) setRows(data);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [client, attempt]);

  const benefits = {
    loan: t("कर्ज", "Loan", "ऋण"),
    subsidy: t("अनुदान", "Subsidy", "सब्सिडी"),
    grant: t("अर्थसाहाय्य", "Grant", "अनुदान"),
  };
  const areas = {
    IN: t("देशव्यापी", "National", "राष्ट्रीय"),
    MH: t("महाराष्ट्र", "Maharashtra", "महाराष्ट्र"),
  };
  const found =
    personal && assessment && rows
      ? assessment.matches.map((m) => rows.find((row) => row.id === m.scheme_id)!)
      : filterSchemes(rows ?? [], query, benefit, state);
  const placeholder = t("योजना शोधा", "Search schemes", "योजनाएँ खोजें");

  function choices(labels: Record<string, string>, selected: string, select: (key: string) => void) {
    return (
      <View style={styles.row}>
        {Object.entries(labels).map(([key, label]) => (
          <Pressable
            key={key}
            accessibilityRole="button"
            accessibilityState={{ selected: key === selected }}
            onPress={() => select(key === selected ? "" : key)}
            style={[styles.chip, key === selected && { backgroundColor: colors.primary }]}
          >
            <Text style={{ color: key === selected ? colors.surface : colors.heading, fontWeight: "600" }}>
              {label}
            </Text>
          </Pressable>
        ))}
      </View>
    );
  }

  return (
    <Page>
      {guide && (
        <CapitalGuide
          client={client}
          row={guide.row}
          data={assessment ?? guide.data}
          loading={!assessment || assessment.profile_revision < minimumRevision}
          explainOnly={guide.explainOnly}
          close={() => {
            guideTo(undefined);
            refresh();
          }}
        />
      )}
      <Text style={styles.title}>
        {t("व्यवसायासाठी निधी", "Funding for your business", "व्यवसाय के लिए पूँजी")}
      </Text>
      {choices(
        {
          you: t("तुमच्यासाठी", "For you", "आपके लिए"),
          all: t("सर्व योजना", "All schemes", "सभी योजनाएँ"),
          tracking: t("माझे अर्ज", "My applications", "मेरे आवेदन"),
        },
        tab,
        (key) => {
          if (key) setTab(key);
        },
      )}
      {applications.failed && (
        <Card title={t("अर्ज लोड झाले नाहीत", "Could not load applications", "आवेदन लोड नहीं हुए")}>
          <Button light title={t("पुन्हा प्रयत्न करा", "Retry", "फिर कोशिश करें")} onPress={applications.reload} />
        </Card>
      )}
      {failed ? (
        <Card title={t("योजना मिळाल्या नाहीत", "Could not load schemes", "योजनाएँ लोड नहीं हुईं")}>
          <Button
            title={t("पुन्हा प्रयत्न करा", "Retry", "फिर कोशिश करें")}
            onPress={() => {
              setFailed(false);
              retry((n) => n + 1);
            }}
          />
        </Card>
      ) : !rows ? (
        <Text>{t("योजना लोड होत आहेत…", "Loading schemes…", "योजनाएँ लोड हो रही हैं…")}</Text>
      ) : tab === "tracking" ? (
        !applications.data && !applications.failed ? (
          <Text>{t("अर्ज लोड होत आहेत…", "Loading applications…", "आवेदन लोड हो रहे हैं…")}</Text>
        ) : (
          <MyApplications store={applications} rows={rows} browse={() => setTab("all")} />
        )
      ) : (
        <>
          {personal ? (
            fitFailed ? (
              <Card title={t("जुळणी मिळाली नाही", "Could not load recommendations", "सुझाव लोड नहीं हुए")}>
                <Button title={t("पुन्हा प्रयत्न करा", "Retry", "फिर कोशिश करें")} onPress={refresh} />
              </Card>
            ) : assessment ? (
              <>
                <CapitalPlan data={assessment} client={client} refresh={refresh} />
                <Text style={styles.caption}>
                  {t(
                    "प्राथमिक जुळणी · मंजुरीची हमी नाही",
                    "Preliminary matches · approval is not guaranteed",
                    "प्रारंभिक मेल · मंज़ूरी की गारंटी नहीं",
                  )}
                </Text>
              </>
            ) : (
              <Text>{t("जुळणी तपासत आहोत…", "Checking matches…", "मेल जाँच रहे हैं…")}</Text>
            )
          ) : (
            <View style={{ gap: 10 }}>
              <TextInput
                accessibilityLabel={placeholder}
                placeholder={placeholder}
                placeholderTextColor={colors.muted}
                value={query}
                onChangeText={search}
                style={styles.input}
                returnKeyType="search"
              />
              <Text style={styles.caption}>{t("लाभ प्रकार", "Benefit", "लाभ का प्रकार")}</Text>
              {choices(benefits, benefit, setBenefit)}
              <Text style={styles.caption}>{t("योजनेची व्याप्ती", "Scheme coverage", "योजना का क्षेत्र")}</Text>
              {choices(areas, state, setState)}
              <View style={[styles.row, { justifyContent: "space-between", alignItems: "center" }]}>
                <Text style={styles.caption}>
                  {t("योजना", "Schemes", "योजनाएँ")} · {found.length} / {rows.length}
                </Text>
                {!!(query || state || benefit) && (
                  <Button
                    light
                    title={t("फिल्टर हटवा", "Clear filters", "फ़िल्टर हटाएँ")}
                    onPress={() => {
                      search("");
                      setState("");
                      setBenefit("");
                      expand("");
                    }}
                  />
                )}
              </View>
            </View>
          )}
          {!personal && !found.length && (
            <Text>{t("योजना सापडल्या नाहीत.", "No schemes found.", "कोई योजना नहीं मिली।")}</Text>
          )}
          {(!personal || assessment) &&
            found.map((row) => {
              const fit = personal ? assessment?.matches.find((m) => m.scheme_id === row.id) : undefined;
              const open = expanded === row.id;
              const age = (now - Date.parse(row.verified_on)) / 86400000;
              return (
                <Card key={row.id} title={row.name[code]}>
                  <Text style={styles.caption}>
                    {benefits[row.benefit]} · {areas[row.state]}
                  </Text>
                  <Text style={{ color: colors.text, fontSize: 17, fontWeight: "600" }}>
                    {row.limit[code]}
                  </Text>
                  <Text>{row.audience[code]}</Text>
                  {fit ? (
                    <>
                      <FitReasons fit={fit} open={open} />
                      {assessment && (
                        <View style={{ gap: 8 }}>
                          {fit.status === "needs_info" && (
                            <Button
                              title={t("पात्रता तपासा", "Check eligibility", "पात्रता जाँचें")}
                              onPress={() => guideTo({ row, data: assessment, explainOnly: false })}
                            />
                          )}
                          <Button
                            light
                            title={t("कारण व उत्तरे", "Why? / Review answers", "कारण और उत्तर")}
                            onPress={() => guideTo({ row, data: assessment, explainOnly: true })}
                          />
                        </View>
                      )}
                    </>
                  ) : (
                    <Text style={styles.caption}>
                      {age > 180 || age < -1
                        ? t("माहिती पुन्हा तपासा", "Source needs rechecking", "जानकारी दोबारा जाँचें")
                        : t("पात्रता तपासलेली नाही", "Eligibility not assessed", "पात्रता नहीं जाँची गई")}
                    </Text>
                  )}
                  {open && (
                    <View style={{ gap: 10 }}>
                      <Text style={{ lineHeight: 23 }}>{row.details[code]}</Text>
                      <Text>
                        {t(
                          "कर्ज फेडावे लागते. व्याज, कागदपत्रे व अर्जाच्या अटी संस्थेकडे तपासा. मंजुरीची हमी नाही.",
                          "Loans must be repaid. Confirm interest, documents and application terms with the provider. Approval is not guaranteed.",
                          "ऋण चुकाना होगा। ब्याज, दस्तावेज़ और आवेदन की शर्तें संस्था से जाँचें। मंज़ूरी की गारंटी नहीं है।",
                        )}
                      </Text>
                      <Button
                        title={t("कागदपत्रांची तयारी करा", "Prepare Documents", "दस्तावेज़ तैयार करें")}
                        onPress={() =>
                          router.navigate({
                            pathname: "/documents",
                            params: { scheme_id: row.id, from: "capital" },
                          })
                        }
                      />
                    </View>
                  )}
                  <Pressable
                    accessibilityRole="link"
                    style={{ minHeight: 44, justifyContent: "center" }}
                    onPress={() =>
                      Linking.openURL(row.source).catch(() =>
                        Alert.alert(t("दुवा उघडला नाही", "Could not open source", "लिंक नहीं खुला")),
                      )
                    }
                  >
                    <Text style={{ color: colors.primary, textDecorationLine: "underline" }}>
                      {t("स्रोत", "Source", "स्रोत")} · {new URL(row.source).hostname} ↗
                    </Text>
                    <Text style={styles.caption}>
                      {t("तपासले", "Reviewed", "समीक्षा")} · {row.verified_on}
                    </Text>
                  </Pressable>
                  <Button
                    light
                    title={
                      open
                        ? t("तपशील लपवा", "Hide details", "विवरण छिपाएँ")
                        : t("तपशील पहा", "View details", "विवरण देखें")
                    }
                    onPress={() => expand(open ? "" : row.id)}
                  />
                  <ApplicationActions row={row} store={applications} details={open} />
                </Card>
              );
            })}
        </>
      )}
      {tab !== "tracking" && openTools && (
        <Button
          light
          title={t("चाचणी व विस्तार गणक", "Pilot and expansion calculators", "परीक्षण और विस्तार कैलकुलेटर")}
          onPress={openTools}
        />
      )}
    </Page>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: "800", color: colors.heading },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 16,
    borderRadius: 24,
    backgroundColor: colors.secondary,
  },
  input: {
    padding: 13,
    borderRadius: 12,
    borderColor: colors.border,
    borderWidth: 1,
    color: colors.text,
    backgroundColor: colors.surface,
    fontSize: 16,
  },
  caption: { color: colors.muted, fontWeight: "600" },
});
