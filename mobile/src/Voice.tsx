import { useState, useEffect, useContext, useRef, useCallback } from "react";
import { Platform, Text, TextInput, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { File, Paths } from "expo-file-system";
import { Button, Card, Feedback, Language, colors, useLabel } from "./ui";
import { Recorder } from "./Recorder";
import {
  type BusinessAssessment,
  type RoadmapAction,
  type RoadmapData,
  type SessionClient,
  type Profile,
  fixture,
} from "./services/api";
import {
  greetingMessage,
  trimHistory,
  type ConversationMessage,
} from "./services/conversation";
import { formatTtsError, ttsCacheKey } from "./services/tts";

function storage() {
  return new File(Paths.document, "sunita-p1.json");
}
export function storeFixture(profile: Profile) {
  storage().write(JSON.stringify(profile));
}
export function loadFixture(): Profile {
  try {
    const p = JSON.parse(storage().textSync());
    if (
      p.mode === "fixture" &&
      p.founder_id === fixture.founder_id &&
      Number.isSafeInteger(p.profile_revision) &&
      p.confirmed_fields
    )
      return p;
  } catch {
    /* First run */
  }
  return fixture;
}

function prefsFile() {
  return new File(Paths.document, "tts-prefs.json");
}
function loadMutedPref(): boolean {
  try {
    const raw = JSON.parse(prefsFile().textSync());
    return raw?.muted === true;
  } catch {
    return false;
  }
}
function saveMutedPref(muted: boolean) {
  try {
    prefsFile().write(JSON.stringify({ muted }));
  } catch {
    /* Non-fatal if storage is unavailable (e.g. web preview). */
  }
}
function deleteFileQuietly(uri: string | null) {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    /* Cache file may already be gone. */
  }
}

const inputStyle = {
  borderWidth: 1,
  borderColor: colors.border,
  backgroundColor: colors.surface,
  color: colors.text,
  borderRadius: 12,
  padding: 12,
  minHeight: 54,
  fontSize: 16,
};

export function Voice({
  client,
  profile,
  save,
}: {
  client: SessionClient | null;
  profile: Profile;
  save: (p: Profile) => void;
}) {
  const t = useLabel();
  const router = useRouter();
  const lang = useContext(Language).code;
  const [text, setText] = useState("");
  const [consent, allow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [speakingLoading, setSpeakingLoading] = useState(false);
  const [error, fail] = useState("");
  const [ttsError, setTtsError] = useState("");
  const [slow, setSlow] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => loadMutedPref());
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [memorySummary, setMemorySummary] = useState<{ confirmed: number; proposed: number }>({
    confirmed: Object.keys(profile.confirmed_fields || {}).length,
    proposed: 0,
  });
  const [assessment, setAssessment] = useState<BusinessAssessment | null>(null);
  const [roadmap, setRoadmap] = useState<RoadmapData | null>(null);
  const historyLoadedForRef = useRef<string | null>(null);

  const sendingRef = useRef(false);
  const messagesRef = useRef<ConversationMessage[]>([]);
  const nextIdRef = useRef(1);
  const playSeqRef = useRef(0);
  const lastAutoSpokenIdRef = useRef<string | null>(null);
  const cachedAudioRef = useRef<{ key: string; uri: string } | null>(null);
  const loadedUriRef = useRef<string | null>(null);
  const slowRef = useRef(slow);

  const player = useAudioPlayer(null);
  const playerStatus = useAudioPlayerStatus(player);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Restore persisted conversation & structured memory for this authenticated founder.
  useEffect(() => {
    const founderId = profile.founder_id;
    if (!client || client.role !== "founder") {
      historyLoadedForRef.current = null;
      return;
    }
    if (historyLoadedForRef.current === founderId) return;
    let active = true;
    lastAutoSpokenIdRef.current = null;
    client
      .conversation()
      .then((state) => {
        if (!active) return;
        const restored: ConversationMessage[] = state.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
        }));
        const lastAssistant = [...restored].reverse().find((m) => m.role === "assistant");
        if (lastAssistant) {
          // Do not auto-play old resumed turns on app open.
          lastAutoSpokenIdRef.current = lastAssistant.id;
        }
        setMessages(restored);
        setMemorySummary({
          confirmed: Object.keys(state.memory.confirmed_fields).length,
          proposed: Object.keys(state.memory.proposed_fields).length,
        });
        historyLoadedForRef.current = founderId;
      })
      .catch(() => {
        if (active) historyLoadedForRef.current = founderId;
      });
    client
      .roadmap()
      .then((saved) => {
        if (active) setRoadmap(saved);
      })
      .catch(() => {
        /* Non-fatal if no roadmap exists yet or network blips on resume. */
      });
    return () => {
      active = false;
    };
  }, [client, profile.founder_id]);

  useEffect(() => {
    slowRef.current = slow;
    try {
      player.setPlaybackRate(slow ? 0.8 : 1.0);
    } catch {
      /* Ignore when player has no loaded clip yet. */
    }
  }, [player, slow]);

  const stopPlayback = useCallback(() => {
    playSeqRef.current += 1;
    setSpeakingLoading(false);
    try {
      player.pause();
    } catch {
      /* Player may already be idle. */
    }
  }, [player]);

  useFocusEffect(
    useCallback(() => {
      return () => {
        stopPlayback();
        deleteFileQuietly(cachedAudioRef.current?.uri ?? null);
        cachedAudioRef.current = null;
        loadedUriRef.current = null;
      };
    }, [stopPlayback]),
  );

  const openingGreeting = greetingMessage(client?.full_name, lang);
  const thread: ConversationMessage[] = [
    { id: "greeting", role: "assistant", content: openingGreeting },
    ...messages,
  ];
  const latestAssistant = [...thread].reverse().find((m) => m.role === "assistant");
  const latestReply = latestAssistant?.content ?? openingGreeting;

  const formatError = useCallback(
    (e: unknown) => {
      const code = e instanceof Error ? e.message : "";
      const isTimeout = e instanceof Error && e.name === "AbortError";
      if (code === "STT_NOT_CONFIGURED")
        return t("सर्व्हरवर Sarvam की जोडलेली नाही.", "Sarvam STT is not configured on the backend.", "सर्वर पर Sarvam कुंजी कॉन्फ़िगर नहीं है।");
      if (code === "STT_AUTH_ERROR")
        return t("Sarvam ऑथेंटिकेशन अयशस्वी. सर्व्हर की तपासा.", "Sarvam authentication failed. Check the backend API key.", "Sarvam प्रमाणीकरण विफल रहा। सर्वर कुंजी जाँचें।");
      if (code === "STT_INVALID_AUDIO" || code === "INVALID_INPUT")
        return t("हा आवाज स्पष्ट नाही किंवा माहिती अयोग्य आहे. पुन्हा प्रयत्न करा.", "Could not process that input. Try again clearly.", "यह इनपुट संसाधित नहीं हो सका। स्पष्ट रूप से फिर प्रयास करें।");
      if (code === "UPLOAD_TOO_LARGE")
        return t("रेकॉर्डिंग खूप मोठे आहे (कमाल ५ MB).", "Recording is too large (5 MB max).", "रिकॉर्डिंग बहुत बड़ी है (अधिकतम 5 MB)।");
      if (code === "STT_QUOTA_EXCEEDED")
        return t("Sarvam मर्यादा किंवा क्रेडिट संपले आहेत. थोड्या वेळाने पुन्हा प्रयत्न करा.", "Sarvam rate limit or quota reached. Retry shortly.", "Sarvam सीमा या क्रेडिट समाप्त हो गए हैं। थोड़ी देर बाद प्रयास करें।");
      if (code === "STT_NETWORK_ERROR" || isTimeout)
        return t("सेवेशी संपर्क झाला नाही. नेटवर्क तपासा आणि पुन्हा प्रयत्न करा.", "Could not reach the service. Check network and retry.", "सेवा से संपर्क नहीं हो सका। नेटवर्क जाँचें और फिर प्रयास करें।");
      if (code === "CONVERSATION_NOT_CONFIGURED")
        return t("सर्व्हरवर Gemini की जोडलेली नाही.", "Gemini is not configured on the backend.", "सर्वर पर Gemini कुंजी कॉन्फ़िगर नहीं है।");
      if (code === "CONVERSATION_AUTH_ERROR")
        return t("Gemini ऑथेंटिकेशन अयशस्वी. सर्व्हर की तपासा.", "Gemini authentication failed. Check the backend API key.", "Gemini प्रमाणीकरण विफल रहा। सर्वर कुंजी जाँचें।");
      if (code === "CONVERSATION_QUOTA_EXCEEDED")
        return t("Gemini मर्यादा संपली आहे. थोड्या वेळाने पुन्हा प्रयत्न करा.", "Gemini rate limit or quota reached. Retry shortly.", "Gemini सीमा समाप्त हो गई है। थोड़ी देर बाद प्रयास करें।");
      if (code === "CONVERSATION_NETWORK_ERROR")
        return t("Gemini सेवेशी संपर्क झाला नाही. पुन्हा प्रयत्न करा.", "Could not reach Gemini. Check connection and retry.", "Gemini सेवा से संपर्क नहीं हो सका। फिर प्रयास करें।");
      if (code === "CONVERSATION_PROVIDER_ERROR")
        return t("सध्या उत्तर तयार करता आले नाही. पुन्हा प्रयत्न करा.", "Could not generate a reply right now. Please retry.", "अभी उत्तर तैयार नहीं हो सका। फिर प्रयास करें।");
      if (code === "ROADMAP_NOT_CONFIGURED")
        return t("सर्व्हरवर Gemini की जोडलेली नाही.", "Gemini roadmap generator is not configured on the backend.", "सर्वर पर Gemini कुंजी कॉन्फ़िगर नहीं है।");
      if (code === "ROADMAP_AUTH_ERROR")
        return t("Gemini ऑथेंटिकेशन अयशस्वी. सर्व्हर की तपासा.", "Gemini authentication failed. Check the backend API key.", "Gemini प्रमाणीकरण विफल रहा। सर्वर कुंजी जाँचें।");
      if (code === "ROADMAP_QUOTA_EXCEEDED")
        return t("Gemini मर्यादा संपली आहे. थोड्या वेळाने पुन्हा प्रयत्न करा.", "Gemini quota reached. Retry shortly.", "Gemini सीमा समाप्त हो गई है। थोड़ी देर बाद प्रयास करें।");
      if (code === "ROADMAP_NETWORK_ERROR")
        return t("Gemini सेवेशी संपर्क झाला नाही. पुन्हा प्रयत्न करा.", "Could not reach Gemini. Check connection and retry.", "Gemini सेवा से संपर्क नहीं हो सका। फिर प्रयास करें।");
      if (code === "ROADMAP_PROVIDER_ERROR")
        return t("आत्ता रोडमॅप तयार करता आला नाही. पुन्हा प्रयत्न करा.", "Could not generate roadmap right now. Please retry.", "अभी रोडमैप तैयार नहीं हो सका। फिर प्रयास करें।");
      if (code === "UNAUTHENTICATED")
        return t("सत्र संपले आहे. पुन्हा लॉगिन करा.", "Session expired. Sign in again.", "सत्र समाप्त हो गया है। फिर से साइन इन करें।");
      if (code === "MODE" || code === "TRANSCRIPT" || code === "STT_PROVIDER_ERROR" || code === "TRANSCRIPTION_UNAVAILABLE")
        return t("लिप्यंतरण अयशस्वी झाले. पुन्हा प्रयत्न करा किंवा खाली लिहा.", "Transcription failed. Retry or type below.", "लिप्यंतरण विफल रहा। फिर प्रयास करें या नीचे लिखें।");
      return code
        ? `${t("प्रक्रिया अयशस्वी. पुन्हा प्रयत्न करा.", "Request failed. Retry or sign in again.", "अनुरोध विफल रहा। फिर प्रयास करें या साइन इन करें।")} (${code})`
        : t("प्रक्रिया अयशस्वी. पुन्हा प्रयत्न करा.", "Request failed. Retry or sign in again.", "अनुरोध विफल रहा। फिर प्रयास करें या साइन इन करें।");
    },
    [t],
  );

  const playReply = useCallback(
    async (content: string) => {
      if (!client || Platform.OS === "web") return;
      const key = ttsCacheKey(content, lang);
      const seq = playSeqRef.current + 1;
      playSeqRef.current = seq;
      setTtsError("");

      try {
        player.pause();
      } catch {
        /* Idle player */
      }

      try {
        let targetUri =
          cachedAudioRef.current?.key === key ? cachedAudioRef.current.uri : null;
        if (targetUri && !new File(targetUri).exists) {
          targetUri = null;
          cachedAudioRef.current = null;
        }
        if (!targetUri) {
          setSpeakingLoading(true);
          const bytes = await client.speak(content, lang, 1.0);
          if (seq !== playSeqRef.current) return;
          const file = new File(Paths.cache, `tts-${key}.mp3`);
          file.write(bytes);
          if (cachedAudioRef.current && cachedAudioRef.current.uri !== file.uri) {
            deleteFileQuietly(cachedAudioRef.current.uri);
          }
          cachedAudioRef.current = { key, uri: file.uri };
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
        } else {
          await player.seekTo(0);
        }
        player.setPlaybackRate(slowRef.current ? 0.8 : 1.0);
        player.play();
      } catch (e) {
        if (seq !== playSeqRef.current) return;
        const code = e instanceof Error ? e.message : "";
        const isTimeout = e instanceof Error && e.name === "AbortError";
        setTtsError(formatTtsError(code, isTimeout, t));
      } finally {
        if (seq === playSeqRef.current) {
          setSpeakingLoading(false);
        }
      }
    },
    [client, lang, player, t],
  );

  // Automatically play each new AI reply once when unmuted and cloud consent is enabled.
  useEffect(() => {
    if (!client || !consent || muted || !latestAssistant) return;
    if (latestAssistant.id === "greeting") return;
    if (lastAutoSpokenIdRef.current === latestAssistant.id) return;
    lastAutoSpokenIdRef.current = latestAssistant.id;
    void playReply(latestAssistant.content);
  }, [client, consent, latestAssistant, muted, playReply]);

  const toggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      saveMutedPref(next);
      if (next) stopPlayback();
      return next;
    });
  }, [stopPlayback]);

  const sendTurnLocked = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!client || !cleaned) return false;
      fail("");
      setTtsError("");
      stopPlayback();

      const priorHistory = trimHistory([
        { id: "greeting", role: "assistant", content: greetingMessage(client.full_name, lang) },
        ...messagesRef.current,
      ]);
      const userId = `u-${nextIdRef.current++}`;
      const userTurn: ConversationMessage = { id: userId, role: "user", content: cleaned };
      setMessages((prev) => [...prev, userTurn]);
      setText("");

      try {
        const result = await client.conversationTurn(cleaned, priorHistory, lang);
        const replyTurn: ConversationMessage = {
          id: `a-${nextIdRef.current++}`,
          role: "assistant",
          content: result.reply,
        };
        setMessages((prev) => [...prev, replyTurn]);
        if (result.memory) {
          setMemorySummary({
            confirmed: Object.keys(result.memory.confirmed_fields).length,
            proposed: Object.keys(result.memory.proposed_fields).length,
          });
          if (
            typeof result.profile_revision === "number" &&
            result.profile_revision !== profile.profile_revision
          ) {
            save({
              ...profile,
              profile_revision: result.profile_revision,
              confirmed_fields: result.memory.confirmed_fields,
            });
            setRoadmap((prev) =>
              prev && prev.profile_revision !== result.profile_revision
                ? { ...prev, stale: true }
                : prev,
            );
          }
        }
        if (result.assessment) {
          setAssessment(result.assessment);
        }
        return true;
      } catch (e) {
        setMessages((prev) => prev.filter((m) => m.id !== userId));
        setText(cleaned);
        fail(formatError(e));
        return false;
      }
    },
    [client, formatError, lang, profile, save, stopPlayback],
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!client || !cleaned || sendingRef.current) return false;
      sendingRef.current = true;
      setBusy(true);
      try {
        return await sendTurnLocked(cleaned);
      } finally {
        sendingRef.current = false;
        setBusy(false);
      }
    },
    [client, sendTurnLocked],
  );

  const handleVoiceUpload = useCallback(
    async (uri: string, bytes: Uint8Array) => {
      if (!client || !consent || sendingRef.current) return false;
      // Hold one continuous lock across transcription + Gemini turn to prevent duplicate requests.
      sendingRef.current = true;
      stopPlayback();
      setBusy(true);
      fail("");
      try {
        const transcript = await client.transcribe(uri, lang, bytes);
        await sendTurnLocked(transcript);
        return true;
      } catch (e) {
        fail(formatError(e));
        return false;
      } finally {
        sendingRef.current = false;
        setBusy(false);
      }
    },
    [client, consent, formatError, lang, sendTurnLocked, stopPlayback],
  );

  const handleLocalAudioAction = useCallback(() => {
    stopPlayback();
    fail("");
  }, [stopPlayback]);

  const runAssessment = useCallback(async () => {
    if (!client || sendingRef.current) return;
    sendingRef.current = true;
    setBusy(true);
    fail("");
    try {
      setAssessment(await client.assessBusiness(lang));
    } catch (e) {
      fail(formatError(e));
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  }, [client, formatError, lang]);

  const runRoadmap = useCallback(async () => {
    if (!client || !consent || sendingRef.current) return;
    sendingRef.current = true;
    setBusy(true);
    fail("");
    stopPlayback();
    try {
      const next = await client.generateRoadmap(lang);
      setRoadmap(next);
      if (!muted && next.spoken_summary) {
        void playReply(next.spoken_summary);
      }
    } catch (e) {
      fail(formatError(e));
    } finally {
      sendingRef.current = false;
      setBusy(false);
    }
  }, [client, consent, formatError, lang, muted, playReply, stopPlayback]);

  const toggleRoadmapAction = useCallback(
    async (action: RoadmapAction) => {
      if (!client || sendingRef.current) return;
      const nextStatus = action.status === "completed" ? "pending" : "completed";
      sendingRef.current = true;
      setBusy(true);
      fail("");
      try {
        setRoadmap(await client.updateRoadmapAction(action.id, nextStatus));
      } catch (e) {
        fail(formatError(e));
      } finally {
        sendingRef.current = false;
        setBusy(false);
      }
    },
    [client, formatError],
  );

  const routeLabel = (route: RoadmapAction["route"]) => {
    if (route === "/network") return t("नेटवर्क उघडा", "Open Network", "नेटवर्क खोलें");
    if (route === "/capital") return t("भांडवल उघडा", "Open Capital", "पूँजी खोलें");
    if (route === "/documents") return t("कागदपत्रे उघडा", "Open My Docs", "कागज़ात खोलें");
    return null;
  };

  const formatRupees = (paise: number | null) =>
    typeof paise === "number" ? `₹${(paise / 100).toFixed(2)}` : t("निश्चित नाही", "Not confirmed", "पुष्ट नहीं");

  const activeTtsError = ttsError || playerStatus.error || "";

  return (
    <Card title={t("तुमचा सहसंस्थापक", "Your Co-Founder", "आपका सह-संस्थापक")}>
      <Text style={{ color: colors.muted, fontSize: 13 }}>
        {t(
          "फक्त काल्पनिक माहिती वापरा. ओळख किंवा संपर्क माहिती देऊ नका.",
          "Use fictional data only. Omit identity and contact details.",
          "केवल काल्पनिक जानकारी उपयोग करें। पहचान या संपर्क विवरण न दें।",
        )}
      </Text>
      {(memorySummary.confirmed > 0 || memorySummary.proposed > 0) && (
        <Text style={{ color: colors.muted, fontSize: 12 }}>
          {t(
            `जतन माहिती: ${memorySummary.confirmed} पुष्ट · ${memorySummary.proposed} पुष्टी बाकी`,
            `Saved memory: ${memorySummary.confirmed} confirmed · ${memorySummary.proposed} to confirm`,
            `सहेजी गई जानकारी: ${memorySummary.confirmed} पुष्ट · ${memorySummary.proposed} पुष्टि बाकी`,
          )}
        </Text>
      )}

      <View style={{ gap: 10 }}>
        {thread.map((turn) => {
          const isUser = turn.role === "user";
          return (
            <View
              key={turn.id}
              style={{
                alignSelf: isUser ? "flex-end" : "flex-start",
                maxWidth: "90%",
                backgroundColor: isUser ? colors.secondary : colors.surface,
                borderWidth: 1,
                borderColor: isUser ? colors.accent : colors.border,
                borderRadius: 16,
                borderBottomRightRadius: isUser ? 4 : 16,
                borderBottomLeftRadius: isUser ? 16 : 4,
                padding: 13,
                gap: 4,
                shadowColor: colors.heading,
                shadowOffset: { width: 0, height: 1 },
                shadowOpacity: 0.04,
                shadowRadius: 3,
                elevation: 1,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.heading }}>
                {isUser
                  ? client?.full_name || t("तुम्ही", "You", "आप")
                  : t("अंकुर", "Ankur", "अंकुर")}
              </Text>
              <Text style={{ fontSize: 16, lineHeight: 23, color: colors.text }}>
                {turn.content}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        <Button
          light
          disabled={speakingLoading || !client || !consent}
          title={
            speakingLoading
              ? t("आवाज तयार होत आहे…", "Loading audio…", "आवाज़ तैयार हो रही है…")
              : t("पुन्हा ऐका", "Replay", "फिर सुनें")
          }
          onPress={() => {
            void playReply(latestReply);
          }}
        />
        <Button
          light
          disabled={!playerStatus.playing && !speakingLoading}
          title={t("थांबवा", "Stop speech", "आवाज़ रोकें")}
          onPress={stopPlayback}
        />
        <Button
          light
          title={
            muted
              ? t("आवाज सुरू करा", "Unmute", "आवाज़ चालू करें")
              : t("म्यूट करा", "Mute", "म्यूट करें")
          }
          onPress={toggleMute}
        />
        <Button
          light
          title={slow ? t("सामान्य वेग", "Normal speed", "सामान्य गति") : t("हळू आवाज", "Slower", "धीमी गति")}
          onPress={() => setSlow(!slow)}
        />
      </View>

      {!!activeTtsError && (
        <Text accessibilityRole="alert" style={{ color: colors.error, fontSize: 14 }}>
          {activeTtsError}
        </Text>
      )}

      <Recorder
        disabled={busy}
        onLocalAction={handleLocalAudioAction}
        upload={client && consent ? handleVoiceUpload : undefined}
      />

      {client && !consent && (
        <Button
          title={t(
            "आवाज व क्लाउड संभाषणास संमती आहे",
            "Allow voice and cloud conversation",
            "आवाज़ और क्लाउड बातचीत की अनुमति दें",
          )}
          onPress={() => allow(true)}
        />
      )}

      <TextInput
        multiline
        accessibilityLabel={t("तुमचा संदेश", "Your message", "आपका संदेश")}
        placeholder={t("तुमचा व्यवसाय किंवा उत्तर लिहा…", "Share your business idea or reply…", "अपना व्यवसाय विचार या उत्तर लिखें…")}
        placeholderTextColor={colors.muted}
        editable={!busy}
        value={text}
        onChangeText={setText}
        style={[inputStyle, { minHeight: 72, textAlignVertical: "top" }]}
      />

      <Button
        disabled={busy || !text.trim() || !client || !consent}
        title={t("पाठवा", "Send", "भेजें")}
        onPress={() => {
          void sendMessage(text);
        }}
      />

      {client && (
        <Button
          light
          disabled={busy}
          title={t("व्यवसाय तपासणी पहा", "Check business summary", "व्यवसाय जाँच देखें")}
          onPress={() => {
            void runAssessment();
          }}
        />
      )}

      {client && consent && (
        <Button
          light
          disabled={busy}
          title={
            roadmap
              ? t("रोडमॅप व ३ पावले पुन्हा तयार करा", "Refresh roadmap & 3 actions", "रोडमैप और 3 कदम अपडेट करें")
              : t("रोडमॅप व ३ तात्काळ पावले तयार करा", "Generate roadmap & 3 actions", "रोडमैप और 3 कदम बनाएँ")
          }
          onPress={() => {
            void runRoadmap();
          }}
        />
      )}

      {assessment && (
        <View
          style={{
            backgroundColor: colors.background,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 14,
            padding: 12,
            gap: 6,
          }}
        >
          <Text style={{ fontSize: 15, fontWeight: "700", color: assessment.status === "loss_making" ? colors.error : colors.heading }}>
            {assessment.status === "profitable"
              ? t("सकारात्मक युनिट गणित (अंदाज)", "Positive unit economics (estimate)", "सकारात्मक यूनिट गणित (अनुमान)")
              : assessment.status === "loss_making"
              ? t("प्रति युनिट तोटा — किंमत/खर्च तपासा", "Loss per unit — review price or cost", "प्रति यूनिट हानि — कीमत/लागत जाँचें")
              : assessment.status === "break_even"
              ? t("ब्रेक-इव्हन पातळी", "Break-even level", "ब्रेक-इवन स्तर")
              : t("प्राथमिक तपासणी (अधिक माहिती हवी)", "Preliminary check (more info needed)", "प्रारंभिक जाँच (और जानकारी चाहिए)")}
          </Text>
          <Text style={{ fontSize: 15, color: colors.text }}>{assessment.explanation}</Text>
          <Text style={{ fontSize: 13, color: colors.muted }}>
            {t("किंमत", "Price", "कीमत")}: {formatRupees(assessment.unit_economics.price_paise)} ·{" "}
            {t("खर्च", "Unit cost", "लागत")}: {formatRupees(assessment.unit_economics.unit_variable_cost_paise)} ·{" "}
            {t("योगदान", "Contribution", "योगदान")}: {formatRupees(assessment.unit_economics.unit_contribution_paise)}
            {assessment.unit_economics.margin_percent != null ? ` (${assessment.unit_economics.margin_percent}%)` : ""}
          </Text>
          {assessment.unit_economics.break_even_units != null && (
            <Text style={{ fontSize: 13, color: colors.muted }}>
              {t("ब्रेक-इव्हन", "Break-even", "ब्रेक-इवन")}: {assessment.unit_economics.break_even_units}{" "}
              {t("युनिट्स/महिना", "units/month", "यूनिट/माह")}
            </Text>
          )}
          <Text style={{ fontSize: 13, color: colors.muted }}>
            {t("भांडवल", "Capital", "पूँजी")}: {formatRupees(assessment.capital.available_capital_paise)} ·{" "}
            {t("अंदाजित तूट", "Funding gap", "पूँजी अंतर")}: {formatRupees(assessment.capital.funding_gap_paise)}
          </Text>
          {!!assessment.seasonal_opportunities && (
            <Text style={{ fontSize: 13, color: colors.text }}>
              {t("हंगामी संधी", "Seasonal note", "मौसमी अवसर")}: {assessment.seasonal_opportunities}
            </Text>
          )}
          {!!assessment.support_matches.length && (
            <Text style={{ fontSize: 12, color: colors.muted }}>
              {t("नमुना (काल्पनिक) पुरवठादार/मार्गदर्शक", "Illustrative demo matches", "उदाहरण (काल्पनिक) संपर्क")}:{" "}
              {assessment.support_matches.map((m) => `${m.display_name} (${m.role})`).join(", ")}
            </Text>
          )}
          {!!assessment.pending_confirmation && Object.keys(assessment.pending_confirmation).length > 0 && (
            <Text style={{ fontSize: 13, color: colors.heading }}>
              {t("पुष्टीसाठी प्रलंबित", "Awaiting confirmation", "पुष्टि के लिए लंबित")}:{" "}
              {Object.entries(assessment.pending_confirmation)
                .map(([k, v]) => {
                  const label =
                    k === "materials_paise" ? t("साहित्य", "Materials", "सामग्री")
                    : k === "packaging_paise" ? t("पॅकिंग", "Packaging", "पैकिंग")
                    : k === "labor_paise" ? t("मजुरी", "Labor", "मजदूरी")
                    : k === "other_variable_paise" ? t("इतर खर्च", "Other", "अन्य")
                    : k === "fixed_cost_paise" ? t("स्थिर खर्च", "Fixed", "स्थिर")
                    : k === "price_paise" ? t("किंमत", "Price", "कीमत")
                    : k === "available_capital_paise" ? t("भांडवल", "Capital", "पूँजी")
                    : k === "expected_units" ? t("युनिट्स/महिना", "Units/mo", "यूनिट/माह")
                    : k;
                  return k.endsWith("_paise") ? `${label} ₹${(v / 100).toFixed(0)}` : `${label} ${v}`;
                })
                .join(" · ")}
            </Text>
          )}
          {!!assessment.missing_questions.length && (
            <Text style={{ fontSize: 13, color: colors.heading }}>
              {t("पुढील प्रश्न", "To calculate fully", "पूरी गणना के लिए")}: {assessment.missing_questions[0]}
            </Text>
          )}
        </View>
      )}

      {roadmap && (
        <View
          style={{
            backgroundColor: colors.background,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 14,
            padding: 12,
            gap: 10,
          }}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <Text style={{ fontSize: 15, fontWeight: "700", color: colors.heading, flex: 1 }}>
              {t("व्यवसाय रोडमॅप व पुढची ३ पावले", "Business Roadmap & Next 3 Actions", "व्यवसाय रोडमैप और अगले 3 कदम")}
            </Text>
            {client && consent && (
              <Button
                light
                disabled={speakingLoading}
                title={t("ऐका", "Listen", "सुनें")}
                onPress={() => {
                  void playReply(roadmap.spoken_summary);
                }}
              />
            )}
          </View>

          {roadmap.stale && (
            <Text style={{ fontSize: 12, color: colors.heading }}>
              {t(
                "तुमची व्यवसाय माहिती बदलली आहे — नवीन रोडमॅप तयार करा.",
                "Your profile changed since this roadmap was created — refresh to update.",
                "आपकी जानकारी बदल गई है — अपडेट करने के लिए रोडमैप दोबारा बनाएँ।",
              )}
            </Text>
          )}

          <Text style={{ fontSize: 15, lineHeight: 22, color: colors.text }}>{roadmap.summary}</Text>

          <View style={{ gap: 6 }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.heading }}>
              {t("पुढील टप्पे", "Roadmap", "आगे के चरण")}
            </Text>
            {roadmap.roadmap.map((step, idx) => (
              <View
                key={`${step.phase}-${idx}`}
                style={{
                  borderLeftWidth: 3,
                  borderLeftColor: colors.primary,
                  paddingLeft: 10,
                  gap: 2,
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: "700", color: colors.heading }}>
                  {step.phase}: {step.title}
                </Text>
                <Text style={{ fontSize: 13, color: colors.muted }}>{step.goal}</Text>
              </View>
            ))}
          </View>

          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: "700", color: colors.heading }}>
              {t("आत्ताची ३ तात्काळ पावले", "3 Immediate Actions", "अभी के 3 तुरंत कदम")}
            </Text>
            {roadmap.actions.map((action, idx) => {
              const done = action.status === "completed";
              const openLabel = routeLabel(action.route);
              return (
                <View
                  key={action.id}
                  style={{
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.border,
                    borderRadius: 12,
                    padding: 10,
                    gap: 4,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 14,
                      fontWeight: "700",
                      color: done ? colors.muted : colors.heading,
                      textDecorationLine: done ? "line-through" : "none",
                    }}
                  >
                    {idx + 1}. {action.title}
                  </Text>
                  <Text style={{ fontSize: 13, color: colors.text }}>{action.why}</Text>
                  <Text style={{ fontSize: 12, color: colors.muted }}>
                    {t("कालावधी", "Timeframe", "समयसीमा")}: {action.timeframe}
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                    <Button
                      light
                      disabled={busy}
                      title={
                        done
                          ? t("☑ पूर्ण झाले", "☑ Done", "☑ पूरा हुआ")
                          : t("☐ पूर्ण म्हणून चिन्हांकित करा", "☐ Mark done", "☐ पूरा चिह्नित करें")
                      }
                      onPress={() => {
                        void toggleRoadmapAction(action);
                      }}
                    />
                    {action.route && openLabel && (
                      <Button
                        light
                        title={openLabel}
                        onPress={() => {
                          router.push(action.route!);
                        }}
                      />
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </View>
      )}

      <Feedback busy={busy} error={error} />
    </Card>
  );
}
