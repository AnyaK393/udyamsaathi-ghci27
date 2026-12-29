import { useState } from "react";
import { Text, TextInput } from "react-native";
import { router } from "expo-router";
import { Button, Page, Card, Feedback, useLabel, green } from "../../ui";
import { checkFounder, fixture, type Profile } from "../../services/api";

const base = process.env.EXPO_PUBLIC_API_URL?.trim();
export default function Home() {
  const t = useLabel();
  const [profile, set] = useState<Profile | null>(base ? null : fixture);
  const [password, change] = useState("");
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  async function run() {
    if (!base) return;
    wait(true);
    fail("");
    set(null);
    change("");
    try {
      set(await checkFounder(base, password));
    } catch (e) {
      fail(e instanceof Error ? e.message : "NETWORK");
    } finally {
      wait(false);
    }
  }
  return (
    <Page>
      <Text style={{ color: green, fontWeight: "700" }}>
        {base
          ? t("थेट चाचणी · काल्पनिक माहिती", "Live check · synthetic data")
          : t("नमुना · सर्व्हरशी जोडलेले नाही", "Fixture · offline sample")}
      </Text>
      <Card title={t("सुनीता यांचा व्यवसाय", "Sunita’s business")}>
        {profile && (
          <>
            <Text>
              {profile.mode === "live"
                ? t(
                    "सर्व्हर तयार · लॉगिन यशस्वी · सत्र बंद",
                    "Health ready · signed in · signed out",
                  )
                : t("नमुना प्रोफाइल", "Sample profile")}
            </Text>
            <Text style={{ fontSize: 18 }}>
              {t("आवृत्ती", "Revision")} {profile.profile_revision}
            </Text>
            {Object.keys(profile.confirmed_fields).length === 0 ? (
              <Text>
                {t(
                  "अद्याप कोणतीही माहिती निश्चित केलेली नाही.",
                  "No confirmed fields yet.",
                )}
              </Text>
            ) : (
              Object.entries(profile.confirmed_fields).map(([key, v]) => (
                <Text key={key}>
                  {key}: {String(v)}
                </Text>
              ))
            )}
          </>
        )}
        {base && (
          <>
            <Text>{base}</Text>
            <Text>{t("सुनीताचा डेमो पासवर्ड", "Sunita’s demo password")}</Text>
            <TextInput
              accessibilityLabel={t("पासवर्ड", "Password")}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              editable={!busy}
              value={password}
              onChangeText={change}
              style={{
                minHeight: 52,
                borderWidth: 1,
                borderRadius: 12,
                padding: 12,
                fontSize: 17,
                color: green,
              }}
            />
            <Button
              disabled={busy || !password}
              title={t("लॉगिन करून प्रोफाइल तपासा", "Sign in and check profile")}
              onPress={run}
            />
            <Feedback
              busy={busy}
              error={
                !error
                  ? ""
                  : error === "UNAUTHENTICATED"
                    ? t("पासवर्ड तपासा.", "Check the demo password.")
                    : t(
                        "चाचणी अयशस्वी. HTTPS पत्ता आणि नेटवर्क तपासा.",
                        "Check failed. Verify HTTPS address and network.",
                      )
              }
            />
          </>
        )}
      </Card>
      <Button
        light
        title={t("ओळखी पहा", "Open Network")}
        onPress={() => router.push("/network")}
      />
    </Page>
  );
}
