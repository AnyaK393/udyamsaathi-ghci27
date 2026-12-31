import { useState, useEffect, useContext } from "react";
import { Text, TextInput, View } from "react-native";
import * as Speech from "expo-speech";
import { File, Paths } from "expo-file-system";
import { Button, Card, Feedback, Language, useLabel } from "./ui";
import { Recorder } from "./Recorder";
import {
  type SessionClient,
  type Profile,
  type Fields,
  fixture,
} from "./services/api";
import { keys, sample, parseField, display } from "./services/facts";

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
const input = {
  borderWidth: 1,
  borderRadius: 10,
  padding: 12,
  minHeight: 50,
  fontSize: 17,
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
  const lang = useContext(Language).code;
  const [text, edit] = useState("");
  const [textConsent, allowText] = useState(false);
  const [consent, allow] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [reply, respond] = useState("");
  const [questions, setQuestions] = useState<string[]>([]);
  const [answer, setAnswer] = useState("");
  const [slow, setSlow] = useState(false);
  const [draft, set] = useState<Record<string, string>>({});
  const [confirmed, approve] = useState<Fields>({});
  const [saved, done] = useState(false);
  useEffect(
    () => () => {
      void Speech.stop();
    },
    [],
  );
  function change(value: string) {
    edit(value);
    respond("");
    setQuestions([]);
    approve({});
    fail("");
    done(false);
    void Speech.stop();
  }
  async function run(action: () => Promise<void>) {
    wait(true);
    fail("");
    try {
      await action();
      return true;
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      const isTimeout = e instanceof Error && e.name === "AbortError";
      fail(
        code === "STT_NOT_CONFIGURED"
          ? t("सर्व्हरवर Sarvam की जोडलेली नाही.", "Sarvam STT is not configured on the backend.", "सर्वर पर Sarvam कुंजी कॉन्फ़िगर नहीं है।")
          : code === "STT_AUTH_ERROR"
          ? t("Sarvam ऑथेंटिकेशन अयशस्वी. सर्व्हर की तपासा.", "Sarvam authentication failed. Check the backend API key.", "Sarvam प्रमाणीकरण विफल रहा। सर्वर कुंजी जाँचें।")
          : code === "STT_INVALID_AUDIO" || code === "INVALID_INPUT"
          ? t("हा आवाज स्पष्ट नाही किंवा अयोग्य आहे. ३० सेकंदांपर्यंत पुन्हा बोला.", "Audio could not be transcribed. Record a clear clip (max 30 seconds).", "ऑडियो स्पष्ट नहीं है या अमान्य है। 30 सेकंड तक फिर से रिकॉर्ड करें।")
          : code === "UPLOAD_TOO_LARGE"
          ? t("रेकॉर्डिंग खूप मोठे आहे (कमाल ५ MB).", "Recording is too large (5 MB max).", "रिकॉर्डिंग बहुत बड़ी है (अधिकतम 5 MB)।")
          : code === "STT_QUOTA_EXCEEDED"
          ? t("Sarvam मर्यादा किंवा क्रेडिट संपले आहेत. थोड्या वेळाने पुन्हा प्रयत्न करा.", "Sarvam rate limit or quota reached. Retry shortly.", "Sarvam सीमा या क्रेडिट समाप्त हो गए हैं। थोड़ी देर बाद प्रयास करें।")
          : code === "STT_NETWORK_ERROR" || isTimeout
          ? t("Sarvam सेवेशी संपर्क झाला नाही. नेटवर्क तपासा आणि पुन्हा प्रयत्न करा.", "Could not reach transcription service. Check network and retry.", "ट्रांसक्रिप्शन सेवा से संपर्क नहीं हो सका। नेटवर्क जाँचें और फिर प्रयास करें।")
          : code === "STT_PROVIDER_ERROR" || code === "MODE" || code === "TRANSCRIPT" || code === "TRANSCRIPTION_UNAVAILABLE"
          ? t("लिप्यंतरण अयशस्वी झाले. पुन्हा प्रयत्न करा किंवा खाली लिहा.", "Transcription failed. Retry or type below.", "लिप्यंतरण विफल रहा। फिर प्रयास करें या नीचे लिखें।")
          : code === "UNAUTHENTICATED"
          ? t("सत्र संपले आहे. पुन्हा लॉगिन करा.", "Session expired. Sign in again.", "सत्र समाप्त हो गया है। फिर से साइन इन करें।")
          : code === "STALE"
          ? t("प्रोफाइल बदलले. पुन्हा लॉगिन करा.", "Profile changed. Sign in again.", "प्रोफ़ाइल बदल गई है। फिर से साइन इन करें।")
          : code
          ? `${t("प्रक्रिया अयशस्वी. पुन्हा प्रयत्न करा.", "Request failed. Retry or sign in again.", "अनुरोध विफल रहा। फिर प्रयास करें या साइन इन करें।")} (${code})`
          : t("प्रक्रिया अयशस्वी. पुन्हा प्रयत्न करा.", "Request failed. Retry or sign in again.", "अनुरोध विफल रहा। फिर प्रयास करें या साइन इन करें।"),
      );
      return false;
    } finally {
      wait(false);
    }
  }
  async function review(source = text) {
    const result = client
      ? await client.extract(source.trim(), profile.profile_revision, lang)
      : {
          proposed_patch:
            text.trim() === sample
              ? {
                  product: "पापड",
                  available_capital_paise: 2000000,
                  price_paise: 5000,
                }
              : {},
          response_text: t(
            "नमुना · उत्पादन, बचत आणि किंमत तपासा किंवा भरा.",
            "Fixture · Check or enter product, savings and price.",
          ),
        };
    set(
      Object.fromEntries(
        keys.map((k) => [k, display(k, result.proposed_patch[k])]),
      ),
    );
    approve({});
    respond(result.response_text);
    setQuestions("questions" in result && Array.isArray(result.questions) ? result.questions : []);
    done(false);
  }
  async function submit() {
    const next = client
      ? await client.confirm(confirmed, profile.profile_revision)
      : {
          ...profile,
          profile_revision: profile.profile_revision + 1,
          confirmed_fields: { ...profile.confirmed_fields, ...confirmed },
        };
    if (!client) storeFixture(next);
    save(next);
    change("");
    setAnswer("");
    done(true);
  }
  async function replay() {
    try {
      const voices = await Speech.getAvailableVoicesAsync();
      const voice = voices.find(v => v.identifier === process.env.EXPO_PUBLIC_VERIFIED_VOICE_ID && v.language.toLowerCase().startsWith(lang))
        ?? voices.find(v => v.language.toLowerCase().startsWith(lang));
      if (!voice) throw Error();
      await Speech.stop();
      Speech.speak(reply, {
        voice: voice.identifier,
        language: voice.language,
        rate: slow ? 0.75 : 1,
        onError: () => fail(t("आवाज उपलब्ध नाही.", "Speech unavailable.")),
      });
    } catch {
      fail(
        t(
          "तपासलेला ऑफलाइन आवाज उपलब्ध नाही. मजकूर वाचा.",
          "No verified offline voice. Read the text above.",
        ),
      );
    }
  }
  const labels = [
    t("उत्पादन", "Product"),
    t("बचत (₹)", "Savings (₹)"),
    t("प्रति पाकीट किंमत (₹)", "Price per pack (₹)"),
  ];
  return (
    <>
      <Card title={t("तुमची कल्पना सांगा", "Tell me your idea")}>
        <Text>
          {t(
            "फक्त काल्पनिक माहिती वापरा. ओळख किंवा संपर्क माहिती देऊ नका.",
            "Use fictional data only. Omit identity and contact details.",
          )}
        </Text>
        <Recorder
          disabled={busy}
          onLocalAction={() => fail("")}
          upload={
            client && consent
              ? (uri, bytes) =>
                  run(async () =>
                    change(await client.transcribe(uri, lang, bytes)),
                  )
              : undefined
          }
        />
        {client && !consent && (
          <Button
            title={t(
              "रेकॉर्डिंग व क्लाउड प्रक्रियेस संमती आहे",
              "I consent to recording and cloud processing",
            )}
            onPress={() => allow(true)}
          />
        )}
        {!client && (
          <>
            <Text>
              {t(
                "नमुना · फक्त रेकॉर्डिंग ऐकता येईल. मजकूर लिहा.",
                "Offline preview only. Type or load the sample.",
              )}
            </Text>
            <Button
              light
              disabled={busy}
              title={t("सुनीताचा नमुना वापरा", "Load Sunita’s sample")}
              onPress={() => change(sample)}
            />
          </>
        )}
        <Text>{t("मजकूर लिहा किंवा दुरुस्त करा", "Type or edit transcript")}</Text>
        <TextInput
          multiline
          accessibilityLabel={t("कल्पना", "Idea")}
          editable={!busy}
          value={text}
          onChangeText={change}
          style={[input, { minHeight: 100, textAlignVertical: "top" }]}
        />
        {client && !consent && !textConsent ? (
          <Button
            disabled={busy || !text.trim()}
            title={t(
              "फक्त मजकुरावर क्लाउड प्रक्रिया करण्यास संमती द्या",
              "Allow cloud processing of typed text only",
            )}
            onPress={() => allowText(true)}
          />
        ) : (
          <Button
            disabled={busy || !text.trim()}
            title={t("माहिती तपासा", "Review facts")}
            onPress={() => run(review)}
          />
        )}
        {saved && (
          <Text accessibilityLiveRegion="polite">
            {t("माहिती जतन झाली", "Profile saved")} · {profile.profile_revision}
          </Text>
        )}
      </Card>
      {!!reply && (
        <Card title={t("प्रस्तावित माहिती", "Proposed facts")}>
          <Text>{reply}</Text>
          {questions.map((question, i) => <Text key={i}>{i + 1}. {question}</Text>)}
          {!!questions.length && <>
            <TextInput multiline accessibilityLabel={t("अधिक माहिती", "Answer a follow-up question")} placeholder={t("उत्तर लिहा", "Type your answer")} value={answer} onChangeText={setAnswer} style={[input, { minHeight: 70 }]} />
            <Button light disabled={busy || !answer.trim()} title={t("उत्तर जोडा आणि पुन्हा तपासा", "Add answer and review again")} onPress={() => {
              const combined = text.trim() + " " + answer.trim();
              edit(combined); setAnswer("");
              void run(() => review(combined));
            }} />
          </>}
          <Button light title={t("ऐकून घ्या", "Listen")} onPress={replay} />
          <Button light title={t("आवाज थांबवा", "Stop speech")} onPress={() => { void Speech.stop(); }} />
          <Button light title={slow ? t("सामान्य वेग", "Normal speed") : t("हळू आवाज", "Slower speech")} onPress={() => setSlow(!slow)} />
          {keys.map((k, i) => {
            const value = parseField(k, draft[k]);
            const accepted = confirmed[k] !== undefined;
            return (
              <View key={k} style={{ gap: 8 }}>
                <Text>{labels[i]}</Text>
                <TextInput
                  style={input}
                  accessibilityLabel={labels[i]}
                  editable={!busy}
                  keyboardType={i ? "decimal-pad" : "default"}
                  value={draft[k]}
                  onChangeText={(v) => {
                    set({ ...draft, [k]: v });
                    const next = { ...confirmed };
                    delete next[k];
                    approve(next);
                  }}
                />
                <Button
                  light
                  label={
                    labels[i] +
                    " · " +
                    (accepted
                      ? t("पुष्टी झाली", "Confirmed")
                      : t("पुष्टी करा", "Confirm"))
                  }
                  disabled={busy || accepted || value === null}
                  title={
                    accepted
                      ? t("पुष्टी झाली", "Confirmed")
                      : t("पुष्टी करा", "Confirm")
                  }
                  onPress={() =>
                    value !== null && approve({ ...confirmed, [k]: value })
                  }
                />
              </View>
            );
          })}
          <Button
            disabled={busy || !Object.keys(confirmed).length}
            title={t("प्रोफाइल जतन करा", "Save profile")}
            onPress={() => run(submit)}
          />
        </Card>
      )}
      <Feedback busy={busy} error={error} />
    </>
  );
}
