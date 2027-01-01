import { useContext, useEffect, useState } from "react";
import { Platform, Text, View } from "react-native";
import { Button, Card, colors, Feedback, Language, useLabel } from "./ui";
import {
  formatErrorTag,
  type BusinessReportSummary,
  type SessionClient,
} from "./services/api";
import { showPack } from "./services/documentFiles";

function rupees(paise: number | null | undefined): string | null {
  if (typeof paise !== "number") return null;
  return "₹" + (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function BusinessReportCard({
  client,
  revision,
  onReportChanged,
}: {
  client: SessionClient;
  revision: number;
  onReportChanged: () => void;
}) {
  const t = useLabel();
  const { code } = useContext(Language);
  const [report, setReport] = useState<BusinessReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    client
      .businessReport()
      .then((next) => {
        if (active) setReport(next);
      })
      .catch((err) => {
        if (active) {
          setError(
            t(
              "व्यवसाय अहवालाची स्थिती लोड झाली नाही.",
              "Could not load business report status.",
              "बिज़नेस रिपोर्ट की स्थिति लोड नहीं हुई।",
            ) + ` (${formatErrorTag(err)})`,
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Refresh persistent report status when client or profile revision changes.
  }, [client, revision]);

  async function generate() {
    setBusy(true);
    setError("");
    try {
      const next = await client.generateBusinessReport();
      setReport(next);
      setShowPreview(true);
      onReportChanged();
    } catch (err) {
      setError(
        t(
          "व्यवसाय अहवाल तयार झाला नाही. पुन्हा प्रयत्न करा.",
          "Could not generate business report. Please retry.",
          "बिज़नेस रिपोर्ट तैयार नहीं हुई। कृपया फिर कोशिश करें।",
        ) + ` (${formatErrorTag(err)})`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function openOrShare(open: boolean) {
    if (!report) return;
    setBusy(true);
    setError("");
    try {
      const bytes = await client.downloadBusinessReport(report.report_id);
      await showPack(bytes, open, "udyamsaathi-business-report");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "STALE") {
        setError(
          t(
            "माहिती बदलली आहे. कृपया अहवाल पुन्हा तयार करा.",
            "Founder data changed. Please regenerate the report first.",
            "जानकारी बदल गई है। कृपया रिपोर्ट दोबारा तैयार करें।",
          ),
        );
      } else if (msg === "SHARE") {
        setError(
          t(
            "या डिव्हाइसवर शेअरिंग उपलब्ध नाही.",
            "Sharing is not available on this device.",
            "इस डिवाइस पर शेयरिंग उपलब्ध नहीं है।",
          ),
        );
      } else {
        setError(
          t(
            "PDF उघडता किंवा डाउनलोड करता आला नाही.",
            "Could not open or download the PDF.",
            "PDF खोला या डाउनलोड नहीं किया जा सका।",
          ) + ` (${formatErrorTag(err)})`,
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const explanation = report?.explanations?.[code] || report?.explanations?.en || "";
  const preview = report?.preview ?? {};
  const missingCount = typeof preview.missing_count === "number" ? preview.missing_count : 0;

  return (
    <Card title={t("व्यवसाय प्रकल्प अहवाल", "Business Report", "बिज़नेस प्रोजेक्ट रिपोर्ट")}>
      <View style={{ backgroundColor: colors.secondary, borderLeftWidth: 3, borderLeftColor: colors.accent, borderRadius: 10, padding: 10 }}>
        <Text style={{ color: colors.text, fontSize: 13.5 }}>
          {t(
            "AI-सहाय्यित इंग्रजी A4 PDF मसुदा (तपासणीसाठी). हे प्रमाणित आर्थिक विवरणपत्र किंवा बँक मंजुरीची हमी नाही. यात ओळख क्रमांक नसतात.",
            "AI-assisted English A4 PDF draft for founder review. Not a certified financial statement or guaranteed bank-approved document. No identity numbers are included.",
            "समीक्षा के लिए AI-सहायता प्राप्त अंग्रेज़ी A4 PDF ड्राफ़्ट। यह प्रमाणित वित्तीय विवरण या बैंक स्वीकृति की गारंटी नहीं है। इसमें पहचान नंबर शामिल नहीं होते।",
          )}
        </Text>
      </View>

      {loading ? (
        <Text>{t("अहवाल स्थिती लोड होत आहे…", "Loading report status…", "रिपोर्ट स्थिति लोड हो रही है…")}</Text>
      ) : (
        <>
          {report ? (
            <View style={{ gap: 10 }}>
              <Text style={{ fontWeight: "700", color: report.stale ? colors.error : colors.success }}>
                {report.stale
                  ? t(
                      "जुना अहवाल — माहिती बदलली आहे, पुन्हा तयार करा",
                      "Outdated — founder data changed, regenerate",
                      "पुराना ड्राफ़्ट — जानकारी बदल गई है, दोबारा बनाएँ",
                    )
                  : t(
                      "अहवाल तयार आहे",
                      "Report ready",
                      "रिपोर्ट तैयार है",
                    )}{" "}
                · Rev {report.profile_revision}
              </Text>
              <Text style={{ color: colors.muted, fontSize: 13 }}>
                {new Date(report.created_at * 1000).toLocaleString()} ·{" "}
                {report.explanation_mode === "live"
                  ? t("AI-संरचित मसुदा", "AI-structured draft", "AI-संरचित ड्राफ़्ट")
                  : t("निश्चित गणिती सारांश", "Deterministic summary", "निश्चित गणितीय सारांश")}
              </Text>
              {!!explanation && <Text>{explanation}</Text>}

              <Button
                light
                disabled={busy}
                title={
                  showPreview
                    ? t("पूर्वावलोकन लपवा", "Hide preview", "पूर्वावलोकन छिपाएँ")
                    : t("अहवाल पूर्वावलोकन", "Preview report", "रिपोर्ट पूर्वावलोकन")
                }
                onPress={() => setShowPreview((v) => !v)}
              />

              {showPreview && (
                <View
                  style={{
                    gap: 6,
                    padding: 12,
                    borderRadius: 12,
                    backgroundColor: colors.secondary,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Text style={{ fontWeight: "700", color: colors.heading }}>
                    {preview.business_type
                      ? `${preview.founder_name ?? ""} · ${preview.business_type}`
                      : (preview.founder_name ?? "")}
                  </Text>
                  {!!preview.executive_overview && <Text>{preview.executive_overview}</Text>}
                  <Text>
                    {t("युनिट योगदान (आंशिक): ", "Unit contribution (partial): ", "यूनिट योगदान (आंशिक): ")}
                    {rupees(preview.unit_contribution_paise) ?? t("बाकी", "Missing", "बाकी")}
                  </Text>
                  <Text>
                    {t("प्रकल्प खर्च / गरज: ", "Funding need: ", "परियोजना लागत / ज़रूरत: ")}
                    {rupees(preview.funding_need_paise) ?? t("बाकी", "Missing", "बाकी")}
                  </Text>
                  <Text>
                    {t("स्वतःचे भांडवल: ", "Own contribution: ", "अपना योगदान: ")}
                    {rupees(preview.own_contribution_paise) ?? t("बाकी", "Missing", "बाकी")}
                  </Text>
                  <Text>
                    {t("निधी तूट: ", "Funding gap: ", "पूँजी अंतर: ")}
                    {rupees(preview.funding_gap_paise) ?? t("बाकी", "Missing", "बाकी")}
                  </Text>
                  {!!preview.potential_schemes?.length && (
                    <Text>
                      {t("प्राथमिक योजना जुळण्या: ", "Potential scheme matches: ", "प्रारंभिक योजना मिलान: ")}
                      {preview.potential_schemes.join(", ")}
                    </Text>
                  )}
                  <Text style={{ color: colors.muted }}>
                    {t("अपूर्ण नोंदी: ", "Missing fields: ", "अधूरी जानकारी: ")}
                    {missingCount}
                  </Text>
                </View>
              )}

              {Platform.OS === "web" ? (
                <Text>
                  {t(
                    "PDF डाउनलोड व शेअर फोनवर उपलब्ध आहे.",
                    "PDF preview, download, and sharing are available on the mobile app.",
                    "PDF डाउनलोड और शेयर मोबाइल ऐप पर उपलब्ध हैं।",
                  )}
                </Text>
              ) : (
                <>
                  {Platform.OS === "android" && (
                    <Button
                      disabled={busy || report.stale}
                      title={t("PDF उघडा", "Open PDF", "PDF खोलें")}
                      onPress={() => openOrShare(true)}
                    />
                  )}
                  <Button
                    light
                    disabled={busy || report.stale}
                    title={t("PDF डाउनलोड / शेअर करा", "Download / Share PDF", "PDF डाउनलोड / शेयर करें")}
                    onPress={() => openOrShare(false)}
                  />
                </>
              )}
            </View>
          ) : (
            <Text style={{ color: colors.muted }}>
              {t(
                "अजून कोणताही व्यवसाय अहवाल तयार केलेला नाही.",
                "No business report generated yet.",
                "अभी कोई बिज़नेस रिपोर्ट नहीं बनाई गई है।",
              )}
            </Text>
          )}

          <Feedback busy={busy} error={error} />
          <Button
            light={!!report && !report.stale}
            disabled={busy}
            title={
              report
                ? t("अहवाल पुन्हा तयार करा", "Regenerate report", "रिपोर्ट दोबारा बनाएँ")
                : t("व्यवसाय अहवाल तयार करा", "Generate Business Report", "बिज़नेस रिपोर्ट बनाएँ")
            }
            onPress={generate}
          />
        </>
      )}
    </Card>
  );
}
