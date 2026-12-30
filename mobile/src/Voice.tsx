import { useState, useEffect } from "react";
import { Text, TextInput, View } from "react-native";
import * as Speech from "expo-speech";
import { File, Paths } from "expo-file-system";
import { Button, Card, Feedback, useLabel } from "./ui";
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
  const lang = t("mr", "en");
  const [text, edit] = useState("");
  const [textConsent, allowText] = useState(false);
  const [consent, allow] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [reply, respond] = useState("");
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
      fail(
        e instanceof Error && e.message === "STALE"
          ? t(
              "प्रोफाइल बदलले. पुन्हा लॉगिन करा.",
              "Profile changed. Sign in again.",
            )
          : t(
              "प्रक्रिया अयशस्वी. पुन्हा प्रयत्न करा.",
              "Request failed. Retry or sign in again.",
            ),
      );
      return false;
    } finally {
      wait(false);
    }
  }
  async function review() {
    const result = client
      ? await client.extract(text.trim(), profile.profile_revision)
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
    done(true);
  }
  async function replay() {
    try {
      const voice = (await Speech.getAvailableVoicesAsync()).find(
        (v) =>
          v.language.toLowerCase().startsWith(lang) &&
          v.identifier === process.env.EXPO_PUBLIC_VERIFIED_VOICE_ID,
      );
      if (!voice) throw Error();
      await Speech.stop();
      Speech.speak(reply, {
        voice: voice.identifier,
        language: voice.language,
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
        {client && !consent ? (
          <Button
            title={t(
              "रेकॉर्डिंग व क्लाउड प्रक्रियेस संमती आहे",
              "I consent to recording and cloud processing",
            )}
            onPress={() => allow(true)}
          />
        ) : (
          <>
            {!client && (
              <Text>
                {t(
                  "नमुना · फक्त रेकॉर्डिंग ऐकता येईल. मजकूर लिहा.",
                  "Offline preview only. Type or load the sample.",
                )}
              </Text>
            )}
            <Recorder
              disabled={busy}
              upload={
                client
                  ? (uri) =>
                      run(async () =>
                        change(await client.transcribe(uri, lang)),
                      )
                  : undefined
              }
            />
            {!client && (
              <Button
                light
                disabled={busy}
                title={t("सुनीताचा नमुना वापरा", "Load Sunita’s sample")}
                onPress={() => change(sample)}
              />
            )}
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
          <Button light title={t("ऐकून घ्या", "Listen")} onPress={replay} />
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
            disabled={busy || !keys.every((k) => confirmed[k] !== undefined)}
            title={t("प्रोफाइल जतन करा", "Save profile")}
            onPress={() => run(submit)}
          />
        </Card>
      )}
      <Feedback busy={busy} error={error} />
    </>
  );
}
