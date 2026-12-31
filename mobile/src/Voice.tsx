import { useState, useEffect, useContext, useRef, useCallback } from "react";
import { Platform, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import {
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
} from "expo-audio";
import { File, Paths } from "expo-file-system";
import { Button, Card, Feedback, Language, colors, useLabel } from "./ui";
import { Recorder } from "./Recorder";
import {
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
}: {
  client: SessionClient | null;
  profile: Profile;
  save: (p: Profile) => void;
}) {
  const t = useLabel();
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

  const sendMessage = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!client || !cleaned || sendingRef.current) return false;
      sendingRef.current = true;
      setBusy(true);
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
        return true;
      } catch (e) {
        setMessages((prev) => prev.filter((m) => m.id !== userId));
        setText(cleaned);
        fail(formatError(e));
        return false;
      } finally {
        sendingRef.current = false;
        setBusy(false);
      }
    },
    [client, formatError, lang, stopPlayback],
  );

  const handleVoiceUpload = useCallback(
    async (uri: string, bytes: Uint8Array) => {
      if (!client || !consent || sendingRef.current) return false;
      stopPlayback();
      setBusy(true);
      fail("");
      let transcript = "";
      try {
        transcript = await client.transcribe(uri, lang, bytes);
      } catch (e) {
        setBusy(false);
        fail(formatError(e));
        return false;
      }
      setBusy(false);
      await sendMessage(transcript);
      return true;
    },
    [client, consent, formatError, lang, sendMessage, stopPlayback],
  );

  const handleLocalAudioAction = useCallback(() => {
    stopPlayback();
    fail("");
  }, [stopPlayback]);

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

      <View style={{ gap: 10 }}>
        {thread.map((turn) => {
          const isUser = turn.role === "user";
          return (
            <View
              key={turn.id}
              style={{
                alignSelf: isUser ? "flex-end" : "flex-start",
                maxWidth: "92%",
                backgroundColor: isUser ? colors.secondary : colors.background,
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 14,
                padding: 12,
                gap: 4,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.heading }}>
                {isUser
                  ? client?.full_name || t("तुम्ही", "You", "आप")
                  : t("उद्यमसाथी", "UdyamSaathi", "उद्यमसाथी")}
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

      <Feedback busy={busy} error={error} />
    </Card>
  );
}
