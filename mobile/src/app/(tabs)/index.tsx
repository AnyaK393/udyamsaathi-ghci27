import { useState } from "react";
import { Text, TextInput } from "react-native";
import { router } from "expo-router";
import { Button, Page, Card, Feedback, useLabel, green } from "../../ui";
import { signIn, type SessionClient, type Profile } from "../../services/api";

import { Business } from "../../Business";
import { Voice, loadFixture } from "../../Voice";
import { keys, display } from "../../services/facts";
const base = process.env.EXPO_PUBLIC_API_URL?.trim();
export default function Home() {
  const t = useLabel();
  const [profile, set] = useState<Profile | null>(() =>
    base ? null : loadFixture(),
  );
  const [client, connect] = useState<SessionClient | null>(null);
  const [business, openBusiness] = useState(false);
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
      if (client) {
        connect(null);
        await client.logout();
        return;
      }
      const session = await signIn(base, password);
      connect(session);
      set(session.profile);
    } catch (e) {
      fail(e instanceof Error ? e.message : "NETWORK");
    } finally {
      wait(false);
    }
  }
  if (business && profile)
    return (
      <Business
        profile={profile}
        client={client}
        save={set}
        back={() => openBusiness(false)}
      />
    );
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
                ? t("सर्व्हर तयार · लॉगिन यशस्वी", "Health ready · signed in")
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
              keys.map((key, i) => {
                const value = display(key, profile.confirmed_fields[key]);
                return (
                  value && (
                    <Text key={key}>
                      {
                        [
                          t("उत्पादन", "Product"),
                          t("बचत", "Savings"),
                          t("किंमत", "Price"),
                        ][i]
                      }{" "}
                      · {i ? "₹" : ""}
                      {value}
                    </Text>
                  )
                );
              })
            )}
          </>
        )}
        {client && (
          <Button light title={t("बाहेर पडा", "Sign out")} onPress={run} />
        )}
        {base && !client && (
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
      {profile && profile.confirmed_fields.price_paise != null && (
        <Button
          title={t("खर्च आणि किंमत तपासा", "Review costs and price")}
          onPress={() => openBusiness(true)}
        />
      )}
      {profile && <Voice client={client} profile={profile} save={set} />}
      <Button
        light
        title={t("ओळखी पहा", "Open Network")}
        onPress={() => router.push("/network")}
      />
    </Page>
  );
}
