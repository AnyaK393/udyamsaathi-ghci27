import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { Button, Card, colors, Feedback, Language, useLabel } from "./ui";
import {
  formatErrorTag,
  type GuideId,
  type GuideItem,
  type SessionClient,
} from "./services/api";
import { showPack } from "./services/documentFiles";
import { formatTtsError, ttsCacheKey } from "./services/tts";

function deleteQuietly(uri: string) {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    /* Best-effort cache cleanup */
  }
}

export function GuidanceSection({
  client,
  revision,
  scanVersion = 0,
}: {
  client: SessionClient;
  revision: number;
  scanVersion?: number;
}) {
  const t = useLabel();
  const { code } = useContext(Language);
  const [guides, setGuides] = useState<GuideItem[]>([]);
  const [selectedId, setSelectedId] = useState<GuideId>("udyam");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const [error, setError] = useState("");
  const [ttsErrorState, setTtsErrorState] = useState<{ scope: string; message: string } | null>(null);
  const ttsScope = `${selectedId}:${code}`;
  const ttsError = ttsErrorState?.scope === ttsScope ? ttsErrorState.message : "";
  const [retry, setRetry] = useState(0);

  const player = useAudioPlayer(null);
  const playerStatus = useAudioPlayerStatus(player);
  const playSeqRef = useRef(0);
  const cachedRef = useRef<{ key: string; uri: string } | null>(null);
  const loadedUriRef = useRef<string | null>(null);

  const stopAudio = useCallback(() => {
    playSeqRef.current += 1;
    setTtsLoading(false);
    try {
      player.pause();
    } catch {
      /* Idle player */
    }
  }, [player]);

  useEffect(() => {
    return () => {
      playSeqRef.current += 1;
      try {
        player.pause();
      } catch {
        /* Idle player */
      }
      if (cachedRef.current?.uri) deleteQuietly(cachedRef.current.uri);
    };
  }, [player]);

  useEffect(() => {
    let active = true;
    client
      .guidance()
      .then((rows) => {
        if (active) {
          setGuides(rows);
          setError("");
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            t(
              "मार्गदर्शन माहिती लोड झाली नाही.",
              "Could not load registration guidance.",
              "मार्गदर्शन जानकारी लोड नहीं हुई।",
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Refresh prefilled data after profile/document/report updates or retry.
  }, [client, revision, scanVersion, retry]);

  // Stop playback when language or selected workflow changes so stale audio never continues.
  useEffect(() => {
    playSeqRef.current += 1;
    try {
      player.pause();
    } catch {
      /* Idle player */
    }
  }, [code, selectedId, player]);

  const activeGuide = guides.find((g) => g.id === selectedId) ?? guides[0] ?? null;
  const activeScript = activeGuide?.spoken_text?.[code] ?? "";
  const isPlaying = playerStatus?.playing === true;

  async function toggleStep(guide: GuideItem, stepId: string) {
    setBusy(true);
    setError("");
    const current = guide.progress.completed_steps;
    const nextSteps = current.includes(stepId)
      ? current.filter((id) => id !== stepId)
      : [...current, stepId];
    try {
      const updated = await client.saveGuidanceProgress(guide.id, nextSteps);
      setGuides((old) => old.map((row) => (row.id === updated.id ? updated : row)));
    } catch (err) {
      setError(
        t(
          "प्रगती जतन झाली नाही. पुन्हा प्रयत्न करा.",
          "Could not save guidance progress. Please retry.",
          "प्रगति सहेजी नहीं गई। कृपया फिर कोशिश करें।",
        ) + ` (${formatErrorTag(err)})`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function listen(replay = false) {
    if (!activeScript || Platform.OS === "web") return;
    const cacheKey = ttsCacheKey(activeScript, code);
    const seq = playSeqRef.current + 1;
    playSeqRef.current = seq;
    setTtsErrorState(null);
    try {
      try {
        player.pause();
      } catch {
        /* Idle player */
      }
      let targetUri =
        cachedRef.current?.key === cacheKey ? cachedRef.current.uri : null;
      if (targetUri && !new File(targetUri).exists) {
        targetUri = null;
        cachedRef.current = null;
      }
      if (!targetUri) {
        setTtsLoading(true);
        const bytes = await client.speak(activeScript, code, 1.0);
        if (seq !== playSeqRef.current) return;
        const file = new File(Paths.cache, `guidance-tts-${cacheKey}.mp3`);
        file.write(bytes);
        if (cachedRef.current && cachedRef.current.uri !== file.uri) {
          deleteQuietly(cachedRef.current.uri);
        }
        cachedRef.current = { key: cacheKey, uri: file.uri };
        targetUri = file.uri;
      }
      if (seq !== playSeqRef.current) return;
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
      if (loadedUriRef.current !== targetUri) {
        player.replace(targetUri);
        loadedUriRef.current = targetUri;
      } else if (replay || !playerStatus?.playing) {
        await player.seekTo(0);
      }
      player.play();
    } catch (err) {
      if (seq !== playSeqRef.current) return;
      const errCode =
        err && typeof err === "object" && "code" in err && typeof err.code === "string"
          ? err.code
          : err && typeof err === "object" && "message" in err && typeof err.message === "string"
            ? err.message
            : "";
      const isTimeout = err && typeof err === "object" && "name" in err && err.name === "AbortError";
      setTtsErrorState({ scope: ttsScope, message: formatTtsError(errCode, Boolean(isTimeout), t) });
    } finally {
      if (seq === playSeqRef.current) setTtsLoading(false);
    }
  }

  async function openSheet(guide: GuideItem, open: boolean) {
    setBusy(true);
    setError("");
    try {
      const bytes = await client.downloadGuidanceSheet(guide.id);
      await showPack(bytes, open, `udyamsaathi-${guide.id}-reference`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      setError(
        msg === "SHARE"
          ? t("या डिव्हाइसवर शेअरिंग उपलब्ध नाही.", "Sharing is not available on this device.", "इस डिवाइस पर शेयरिंग उपलब्ध नहीं है।")
          : t("संदर्भ पत्रक डाउनलोड झाले नाही.", "Could not download the reference sheet.", "संदर्भ पत्रक डाउनलोड नहीं हुआ।") +
              ` (${formatErrorTag(err)})`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function openOfficial(url: string) {
    if (!url.startsWith("https://")) {
      setError(t("असुरक्षित दुवा रोखला.", "Blocked unsafe portal link.", "असुरक्षित लिंक रोका गया।"));
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      setError(t("अधिकृत पोर्टल उघडता आले नाही.", "Could not open the official portal.", "अधिकृत पोर्टल खोला नहीं जा सका।"));
    }
  }

  return (
    <Card title={t("नोंदणी व बँक मार्गदर्शन", "Registration & Account Guidance", "पंजीकरण और बैंक मार्गदर्शन")}>
      <View style={{ backgroundColor: colors.secondary, borderLeftWidth: 3, borderLeftColor: colors.accent, borderRadius: 10, padding: 10 }}>
        <Text style={{ color: colors.text, fontSize: 13.5 }}>
          {t(
            "फक्त अधिकृत पोर्टलची मार्गदर्शन मदत. येथून कोणताही सरकारी अर्ज किंवा बँक प्रक्रिया थेट पाठवली जात नाही.",
            "Official-source preparation guidance only. No government filing, OTP, or bank submission happens inside this app.",
            "केवल आधिकारिक स्रोतों पर आधारित तैयारी मार्गदर्शन। इस ऐप से कोई सरकारी आवेदन, OTP या बैंक प्रक्रिया नहीं होती।",
          )}
        </Text>
      </View>

      {loading ? (
        <Text>{t("मार्गदर्शन लोड होत आहे…", "Loading guidance…", "मार्गदर्शन लोड हो रहा है…")}</Text>
      ) : !activeGuide ? (
        <>
          <Feedback busy={false} error={error} />
          <Button
            title={t("पुन्हा प्रयत्न करा", "Retry", "फिर कोशिश करें")}
            onPress={() => setRetry((n) => n + 1)}
          />
        </>
      ) : (
        <>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {guides.map((g) => (
              <Button
                key={g.id}
                light={g.id !== activeGuide.id}
                disabled={busy}
                title={`${g.title[code]} (${g.progress.completed_count}/${g.progress.total_steps})`}
                onPress={() => {
                  stopAudio();
                  setTtsErrorState(null);
                  setSelectedId(g.id);
                }}
              />
            ))}
          </View>

          <View style={{ gap: 10, paddingTop: 8, borderTopWidth: 1, borderColor: colors.border }}>
            <Text style={{ fontSize: 19, fontWeight: "700", color: colors.heading }}>
              {activeGuide.title[code]}
            </Text>
            <Text style={{ color: colors.muted, fontSize: 13 }}>
              {t("प्रगती: ", "Progress: ", "प्रगति: ")}
              {activeGuide.progress.completed_count} / {activeGuide.progress.total_steps} ·{" "}
              {activeGuide.progress.status === "ready"
                ? t("तयार", "Ready", "तैयार")
                : activeGuide.progress.status === "in_progress"
                  ? t("सुरू आहे", "In progress", "जारी है")
                  : t("सुरू केलेले नाही", "Not started", "शुरू नहीं हुआ")}{" "}
              · {t("तपासले: ", "Checked: ", "जाँचा गया: ")}
              {activeGuide.checked_on}
            </Text>

            <Text>{activeGuide.summary[code]}</Text>

            <View
              style={{
                padding: 12,
                borderRadius: 12,
                backgroundColor: colors.secondary,
                gap: 4,
              }}
            >
              <Text style={{ fontWeight: "700", color: colors.heading }}>
                {t("तुमच्यासाठी लागू स्थिती", "Applicability to your business", "आपके व्यवसाय के लिए लागू स्थिति")}
              </Text>
              <Text>{activeGuide.applicability[code]}</Text>
              <Text style={{ fontSize: 13, color: colors.muted }}>{activeGuide.fee_note[code]}</Text>
            </View>

            {/* Voice controls reusing Sarvam TTS */}
            <View style={{ gap: 8 }}>
              <Text style={{ fontWeight: "700", color: colors.heading }}>
                {t("पूर्ण सूचना ऐका (Sarvam)", "Listen to full instructions (Sarvam)", "पूरे निर्देश सुनें (Sarvam)")}
              </Text>
              {Platform.OS === "web" ? (
                <Text style={{ color: colors.muted }}>
                  {t("आवाज प्लेबॅक फोनवर उपलब्ध आहे.", "Audio playback is available on the mobile app.", "ऑडियो प्लेबैक मोबाइल ऐप पर उपलब्ध है।")}
                </Text>
              ) : (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <Button
                    disabled={ttsLoading}
                    title={
                      ttsLoading
                        ? t("आवाज तयार होत आहे…", "Loading audio…", "आवाज़ बन रही है…")
                        : t("ऐका", "Listen", "सुनें")
                    }
                    onPress={() => listen(false)}
                  />
                  {(isPlaying || ttsLoading) && (
                    <Button
                      light
                      title={t("थांबवा", "Stop", "रोकें")}
                      onPress={stopAudio}
                    />
                  )}
                  <Button
                    light
                    disabled={ttsLoading}
                    title={t("पुन्हा ऐका", "Replay", "दोबारा सुनें")}
                    onPress={() => listen(true)}
                  />
                </View>
              )}
              {!!ttsError && (
                <Text accessibilityRole="alert" style={{ color: colors.error }}>
                  {ttsError}
                </Text>
              )}
            </View>

            <View style={{ gap: 4 }}>
              <Text style={{ fontWeight: "700", color: colors.heading }}>
                {t("प्रोफाईलमधून आधीच उपलब्ध", "Already available from your profile", "आपके प्रोफ़ाइल से उपलब्ध")}
              </Text>
              {activeGuide.available_info.length ? (
                activeGuide.available_info.map((item, idx) => (
                  <Text key={idx}>• {item[code]}</Text>
                ))
              ) : (
                <Text style={{ color: colors.muted }}>
                  {t("अजून माहिती उपलब्ध नाही.", "No prefilled info yet.", "अभी कोई पूर्व-भरी जानकारी नहीं है।")}
                </Text>
              )}
            </View>

            <View style={{ gap: 4 }}>
              <Text style={{ fontWeight: "700", color: colors.heading }}>
                {t("बाकी असलेली माहिती", "Missing information", "बाकी जानकारी")}
              </Text>
              {activeGuide.missing_info.map((item, idx) => (
                <Text key={idx}>• {item[code]}</Text>
              ))}
            </View>

            <View style={{ gap: 4 }}>
              <Text style={{ fontWeight: "700", color: colors.heading }}>
                {t("आवश्यक माहिती व कागदपत्रे", "Required documents & information", "आवश्यक दस्तावेज़ और जानकारी")}
              </Text>
              {activeGuide.requirements.map((item, idx) => (
                <Text key={idx}>• {item[code]}</Text>
              ))}
            </View>

            <View style={{ gap: 8 }}>
              <Text style={{ fontWeight: "700", color: colors.heading }}>
                {t("टप्प्याटप्प्याने सूचना", "Step-by-step instructions", "चरण-दर-चरण निर्देश")}
              </Text>
              {activeGuide.steps.map((step, idx) => {
                const done = activeGuide.progress.completed_steps.includes(step.id);
                return (
                  <View
                    key={step.id}
                    style={{
                      gap: 6,
                      paddingVertical: 8,
                      borderTopWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <Text style={{ fontWeight: done ? "700" : "400", color: done ? colors.success : colors.text }}>
                      {done ? "✓ " : `${idx + 1}. `}
                      {step.text[code]}
                    </Text>
                    <Button
                      light={!done}
                      disabled={busy}
                      label={`${step.text[code]}: ${done ? "Done" : "Mark done"}`}
                      title={
                        done
                          ? t("पूर्ण झाले (पूर्ववत करा)", "Done (Undo)", "पूरा हुआ (पूर्ववत करें)")
                          : t("पूर्ण म्हणून खूण करा", "Mark step done", "चरण पूरा चिह्नित करें")
                      }
                      onPress={() => toggleStep(activeGuide, step.id)}
                    />
                  </View>
                );
              })}
            </View>

            <View style={{ gap: 8, paddingTop: 6 }}>
              <Text style={{ fontSize: 13, color: colors.muted }}>
                {t(
                  "संदर्भ पत्रक हे फक्त अनधिकृत तयारी दस्तऐवज आहे — सरकारी प्रमाणपत्र किंवा अर्ज नाही.",
                  "The reference sheet is an unofficial preparation aid — not a government certificate or submitted application.",
                  "संदर्भ पत्रक केवल अनौपचारिक तैयारी दस्तावेज़ है — सरकारी प्रमाणपत्र या जमा आवेदन नहीं।",
                )}
              </Text>
              {Platform.OS === "android" && (
                <Button
                  disabled={busy}
                  title={t("संदर्भ पत्रक PDF उघडा", "Open reference sheet PDF", "संदर्भ पत्रक PDF खोलें")}
                  onPress={() => openSheet(activeGuide, true)}
                />
              )}
              {Platform.OS !== "web" && (
                <Button
                  light
                  disabled={busy}
                  title={t("संदर्भ पत्रक डाउनलोड / शेअर करा", "Download / Share reference sheet", "संदर्भ पत्रक डाउनलोड / शेयर करें")}
                  onPress={() => openSheet(activeGuide, false)}
                />
              )}
              <Button
                light
                disabled={busy}
                title={activeGuide.source_label[code]}
                onPress={() => openOfficial(activeGuide.source_url)}
              />
            </View>
          </View>

          <Feedback busy={busy} error={error} />
        </>
      )}
    </Card>
  );
}
