import { useCallback, useContext, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useFounder } from "../../Founder";
import { BusinessReportCard } from "../../BusinessReportCard";
import { DocumentScanner } from "../../DocumentScanner";
import { GuidanceSection } from "../../GuidanceSection";
import { Button, Page, Card, colors, Language, useLabel } from "../../ui";
import { formatErrorTag, type SessionClient } from "../../services/api";
import { readCatalog, type CatalogScheme } from "../../services/schemeCatalog";
import { documentStatuses, readReadiness, type DocumentStatus, type Readiness } from "../../services/documentChecklist";

export default function Documents() {
  const { client, profile } = useFounder();
  const params = useLocalSearchParams<{ scheme_id?: string; from?: string }>();
  const initialScheme = typeof params.scheme_id === "string" && /^[A-Z0-9_]+$/.test(params.scheme_id) ? params.scheme_id : null;
  const t = useLabel();
  return <Page>
    {client?.role === "founder" && profile?.mode === "live" ?
      <Workspace key={profile.founder_id} client={client} revision={profile.profile_revision}
        initialScheme={initialScheme} fromCapital={params.from === "capital"} /> :
      <Card title={t("माझी कागदपत्रे", "My Docs", "मेरे दस्तावेज़")}>
        <Text>{t("तुमच्या संस्थापक खात्यात लॉग इन करा.", "Sign in to your founder account.", "अपने संस्थापक खाते में लॉग इन करें।")}</Text>
      </Card>}
  </Page>;
}

function Workspace({ client, revision, initialScheme = null, fromCapital = false }: {
  client: SessionClient;
  revision: number;
  initialScheme?: string | null;
  fromCapital?: boolean;
}) {
  const t = useLabel(), { code } = useContext(Language);
  const [schemes, setSchemes] = useState<CatalogScheme[]>([]);
  const [selection, setSelection] = useState<{ param: string | null; id: string | null }>({
    param: initialScheme,
    id: initialScheme,
  });
  const scheme = selection.param === initialScheme ? selection.id : initialScheme;
  const select = (next: string | null) => setSelection({ param: initialScheme, id: next });
  const [choosing, choose] = useState(false);
  const [section, setSection] = useState<"all" | "checklist" | "report" | "scan" | "guide">("all");
  const [scanVersion, bumpScanVersion] = useState(0);
  const [busy, wait] = useState(true), [failed, fail] = useState(false), [retry, refresh] = useState(0);
  useFocusEffect(useCallback(() => {
    let active = true;
    wait(true); fail(false);
    client.browseSchemes().then(readCatalog).then(rows => { if (active) setSchemes(rows); })
      .catch(() => { if (active) fail(true); })
      .finally(() => { if (active) wait(false); });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Explicit retry reloads the catalog on focus.
  }, [client, retry]));
  const general = t("सामान्य तयारी", "General preparation", "सामान्य तैयारी");
  return <>
    <Card title={t("माझी कागदपत्रे", "My Docs", "मेरे दस्तावेज़")}>
      <View style={{ backgroundColor: colors.secondary, borderLeftWidth: 3, borderLeftColor: colors.accent, borderRadius: 10, padding: 10 }}>
        <Text style={{ color: colors.text, fontSize: 14 }}>{t("तयारीची स्वतः नोंद करा. ही पडताळणी किंवा कर्ज मंजुरी नाही.", "Track your preparation. This is not verification or lender acceptance.", "अपनी तैयारी दर्ज करें। यह सत्यापन या ऋण की स्वीकृति नहीं है।")}</Text>
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        {([
          ["all", t("सर्व", "All", "सभी")],
          ["checklist", t("यादी", "Checklist", "सूची")],
          ["report", t("अहवाल", "Report", "रिपोर्ट")],
          ["scan", t("स्कॅन", "Scan", "स्कैन")],
          ["guide", t("मार्गदर्शन", "Guidance", "मार्गदर्शन")],
        ] as const).map(([key, label]) => (
          <Button
            key={key}
            light={section !== key}
            title={label}
            onPress={() => setSection(key)}
          />
        ))}
      </View>
      <Button light title={t("योजना निवडा", "Select a scheme", "योजना चुनें")} onPress={() => choose(!choosing)} />
      {choosing && <>
      <Button light={scheme !== null} title={general} onPress={() => { select(null); choose(false); }} />
      {busy ? <ActivityIndicator accessibilityLabel={t("योजना लोड होत आहेत", "Loading schemes", "योजनाएँ लोड हो रही हैं")} /> : failed ? <>
        <Text accessibilityRole="alert">{t("योजना लोड झाल्या नाहीत.", "Could not load schemes.", "योजनाएँ लोड नहीं हुईं।")}</Text>
        <Button title={t("पुन्हा प्रयत्न करा", "Retry", "फिर कोशिश करें")} onPress={() => refresh(n => n + 1)} />
      </> : schemes.length ? schemes.map(row =>
        <Button key={row.id} light={scheme !== row.id} title={row.name[code]} onPress={() => { select(row.id); choose(false); }} />
      ) : <Text>{t("सध्या योजना उपलब्ध नाहीत. सामान्य यादी वापरा.", "No schemes available. Use the general checklist.", "अभी योजनाएँ उपलब्ध नहीं हैं। सामान्य सूची इस्तेमाल करें।")}</Text>}
      </>}
      {fromCapital && initialScheme && (
        <Button
          light
          title={t("भांडवल योजनेकडे परत", "Back to Capital scheme", "पूँजी योजना पर लौटें")}
          onPress={() => router.navigate({ pathname: "/capital", params: { scheme_id: initialScheme } })}
        />
      )}
      <Button light title={t("भांडवल विभाग उघडा", "Open Capital", "पूँजी विभाग खोलें")} onPress={() => router.navigate("/capital")} />
    </Card>
    {(section === "all" || section === "checklist") && (
      <Checklist key={scheme ?? "general"} client={client} scheme={scheme} revision={revision} scanVersion={scanVersion}
        title={schemes.find(row => row.id === scheme)?.name[code] ?? general} />
    )}
    {(section === "all" || section === "report") && (
      <BusinessReportCard client={client} revision={revision} onReportChanged={() => bumpScanVersion(n => n + 1)} />
    )}
    {(section === "all" || section === "scan") && (
      <DocumentScanner client={client} onRecordsChanged={() => bumpScanVersion(n => n + 1)} />
    )}
    {(section === "all" || section === "guide") && (
      <GuidanceSection client={client} revision={revision} scanVersion={scanVersion} />
    )}
  </>;
}

function Checklist({ client, scheme, revision, scanVersion = 0, title }: { client: SessionClient; scheme: string | null; revision: number; scanVersion?: number; title: string }) {
  const t = useLabel(), { code } = useContext(Language);
  const [data, setData] = useState<Readiness>();
  const [busy, wait] = useState(true), [saving, saveBusy] = useState(false);
  const [failed, fail] = useState(false), [errorTag, setErrorTag] = useState(""), [retry, refresh] = useState(0);
  const generation = useRef(0), locked = useRef(false);
  useFocusEffect(useCallback(() => {
    const current = ++generation.current;
    wait(true); fail(false); setErrorTag(""); setData(undefined); saveBusy(false); locked.current = false;
    client.documentReadiness(scheme).then(next => readReadiness(next, scheme)).then(next => { if (current === generation.current) setData(next); })
      .catch(err => { if (current === generation.current) { fail(true); setErrorTag(formatErrorTag(err)); } })
      .finally(() => { if (current === generation.current) wait(false); });
    return () => { generation.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Retry, profile and scan changes must refresh readiness.
  }, [client, scheme, revision, scanVersion, retry]));
  async function update(id: string, status: DocumentStatus) {
    if (locked.current) return;
    locked.current = true; saveBusy(true); fail(false); setErrorTag("");
    const current = generation.current;
    try {
      const next = readReadiness(await client.updateDocumentReadiness(scheme, id, status), scheme);
      if (current === generation.current) setData(next);
    } catch (err) {
      if (current === generation.current) { fail(true); setErrorTag(formatErrorTag(err)); }
    } finally {
      if (current === generation.current) { locked.current = false; saveBusy(false); }
    }
  }
  const statuses: Record<DocumentStatus, string> = {
    missing: t("बाकी", "Missing", "बाकी"),
    needs_review: t("तपासणी आवश्यक", "Needs Review", "समीक्षा आवश्यक"),
    prepared: t("तयार", "Prepared", "तैयार"),
  };
  const requirements = {
    required: t("आवश्यक", "Required", "आवश्यक"),
    conditional: t("अटींनुसार लागू", "Conditional", "शर्त के अनुसार लागू"),
    unknown: t("अट निश्चित नाही — संस्थेकडे तपासा", "Requirement unknown — confirm with provider", "शर्त अज्ञात — संस्था से पूछें"),
  };
  return <Card title={title}>
    {busy && <><ActivityIndicator /><Text>{t("यादी लोड होत आहे…", "Loading checklist…", "सूची लोड हो रही है…")}</Text></>}
    {failed && <>
      <Text accessibilityRole="alert" style={{ color: colors.error }}>{t("जतन किंवा लोड झाल्याची खात्री नाही. नेटवर्क व लॉग इन तपासा आणि पुन्हा लोड करा.", "Could not confirm loading or saving. Check connection and sign-in, then reload.", "लोड या सेव होने की पुष्टि नहीं हुई। नेटवर्क और लॉग इन जाँचें, फिर लोड करें।")}{errorTag ? ` (${errorTag})` : ""}</Text>
      <Button title={t("पुन्हा लोड करा", "Reload checklist", "सूची फिर लोड करें")} onPress={() => refresh(n => n + 1)} />
    </>}
    {data && !busy && <>
      <Text accessibilityLiveRegion="polite" style={{ fontSize: 22, fontWeight: "700", color: colors.heading }}>
        {data.prepared} / {data.total} · {statuses.prepared}
      </Text>
      {!!data.total && <View accessibilityRole="progressbar" accessibilityLabel={statuses.prepared}
        accessibilityValue={{ min: 0, max: data.total, now: data.prepared }}
        style={{ height: 10, borderRadius: 5, backgroundColor: colors.secondary }}>
        <View style={{ height: 10, borderRadius: 5, backgroundColor: data.prepared === data.total ? colors.success : colors.primary, width: `${100 * data.prepared / data.total}%` }} />
      </View>}
      <Text>{t("ही दाखवलेल्या यादीची तयारी आहे; पूर्ण अधिकृत यादी नाही. अटींनुसार व अनिश्चित नोंदीही मोजल्या आहेत.", "Progress covers the listed items, including conditional and unknown requirements. This is not a complete official list.", "प्रगति में सूची की सभी मदें, सशर्त और अज्ञात आवश्यकताएँ भी शामिल हैं। यह पूरी आधिकारिक सूची नहीं है।")}</Text>
      {!data.total && <Text>{t("या योजनेची कागदपत्र यादी उपलब्ध नाही. संबंधित संस्थेकडे तपासा.", "No document requirements listed for this scheme. Check with the provider.", "इस योजना की दस्तावेज़ सूची उपलब्ध नहीं है। संस्था से पूछें।")}</Text>}
      {saving && <Text accessibilityLiveRegion="polite">{t("जतन होत आहे…", "Saving…", "सेव हो रहा है…")}</Text>}
      {data.items.map(item => <View key={item.id} style={{ gap: 10, paddingVertical: 14, borderTopWidth: 1, borderColor: colors.border }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: colors.heading }}>{item.title[code]}</Text>
        <Text>{requirements[item.requirement]}</Text>
        <Text>{item.note[code]}</Text>
        <Text>{statuses[item.status]} · {item.source === "confirmed_record"
          ? t("पूर्वी पुष्टी केलेली नोंद; ओळख पडताळणी नाही", "Previously confirmed record; not identity verification", "पहले पुष्टि किया रिकॉर्ड; पहचान सत्यापन नहीं")
          : item.source === "unconfirmed_record" ? t("पुष्टी बाकी असलेली नोंद", "Unconfirmed record", "अपुष्ट रिकॉर्ड")
          : t("तुम्ही नोंदवलेली तयारी", "Self-reported preparation", "आपके द्वारा दर्ज तैयारी")}</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {documentStatuses.map(status => <Button key={status} title={statuses[status]} label={`${item.title[code]}: ${statuses[status]}`}
            light={item.status !== status} disabled={saving || failed || item.status === status} onPress={() => update(item.id, status)} />)}
        </View>
      </View>)}
    </>}
  </Card>;
}
