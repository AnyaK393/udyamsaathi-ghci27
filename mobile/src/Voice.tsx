import { useState, useEffect, useContext, useRef, useCallback } from "react";
import { Text, TextInput, View } from "react-native";
import * as Speech from "expo-speech";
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
  const [error, fail] = useState("");
  const [slow, setSlow] = useState(false);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const sendingRef = useRef(false);
  const messagesRef = useRef<ConversationMessage[]>([]);
  const nextIdRef = useRef(1);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(
    () => () => {
      void Speech.stop();
    },
    [],
  );

  const openingGreeting = greetingMessage(client?.full_name, lang);
  const thread: ConversationMessage[] = [
    { id: "greeting", role: "assistant", content: openingGreeting },
    ...messages,
  ];
  const latestReply = [...thread].reverse().find((m) => m.role === "assistant")?.content ?? openingGreeting;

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

  const sendMessage = useCallback(
    async (rawText: string) => {
      const cleaned = rawText.trim();
      if (!client || !cleaned || sendingRef.current) return false;
      sendingRef.current = true;
      setBusy(true);
      fail("");
      void Speech.stop();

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
        // Restore the unsent text so the founder can retry without retyping.
        setMessages((prev) => prev.filter((m) => m.id !== userId));
        setText(cleaned);
        fail(formatError(e));
        return false;
      } finally {
        sendingRef.current = false;
        setBusy(false);
      }
    },
    [client, formatError, lang],
  );

  const handleVoiceUpload = useCallback(
    async (uri: string, bytes: Uint8Array) => {
      if (!client || !consent || sendingRef.current) return false;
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
      // Automatically submit the Sarvam transcript to the same Gemini conversation engine.
      await sendMessage(transcript);
      // Return true once transcription succeeded so the temp audio file is cleared.
      return true;
    },
    [client, consent, formatError, lang, sendMessage],
  );

  async function replay(content: string) {
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      const voice =
        voices.find(
          (v) =>
            v.identifier === process.env.EXPO_PUBLIC_VERIFIED_VOICE_ID &&
            v.language.toLowerCase().startsWith(lang),
        ) ?? voices.find((v) => v.language.toLowerCase().startsWith(lang));
      if (!voice) throw Error();
      await Speech.stop();
      Speech.speak(content, {
        voice: voice.identifier,
        language: voice.language,
        rate: slow ? 0.75 : 1,
        onError: () => fail(t("आवाज उपलब्ध नाही.", "Speech unavailable.", "आवाज़ उपलब्ध नहीं है।")),
      });
    } catch {
      fail(
        t(
          "तपासलेला ऑफलाइन आवाज उपलब्ध नाही. मजकूर वाचा.",
          "No verified offline voice. Read the text above.",
          "सत्यापित ऑफ़लाइन आवाज़ उपलब्ध नहीं है। ऊपर लिखा संदेश पढ़ें।",
        ),
      );
    }
  }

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
        <Button light title={t("ऐकून घ्या", "Listen", "सुनें")} onPress={() => { void replay(latestReply); }} />
        <Button light title={t("थांबवा", "Stop speech", "आवाज़ रोकें")} onPress={() => { void Speech.stop(); }} />
        <Button
          light
          title={slow ? t("सामान्य वेग", "Normal speed", "सामान्य गति") : t("हळू आवाज", "Slower", "धीमी गति")}
          onPress={() => setSlow(!slow)}
        />
      </View>

      <Recorder
        disabled={busy}
        onLocalAction={() => fail("")}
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
