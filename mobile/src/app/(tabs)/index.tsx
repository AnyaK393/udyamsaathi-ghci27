import { useCallback, useEffect, useState } from "react";
import { Text, TextInput } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button, Page, Card, Feedback, useLabel, green } from "../../ui";
import { signIn } from "../../services/api";

import { Business } from "../../Business";
import { Voice } from "../../Voice";
import { keys, display } from "../../services/facts";
import { readTasks, type Task } from "../../services/business";
import { base, useFounder } from "../../Founder";
export default function Home() {
  const t = useLabel();
  const { profile, set, client, connect } = useFounder();
  const [business, openBusiness] = useState(false);
  const [password, change] = useState("");
  const [username, choose] = useState<"sunita" | "mentor_demo" | "supplier">("sunita");
  const [busy, wait] = useState(false);
  const [error, fail] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [recipientSummary, setRecipientSummary] = useState<{ name: string; trade: string; pending: number; accepted: number } | null>(null);
  useEffect(() => {
    let active = true;
    if (client?.role === "founder" && profile) client.tasks().then(data => { if (active) setTasks(readTasks(data)); }).catch(() => { if (active) fail(t("कृती मिळाल्या नाहीत.", "Could not load actions.")); });
    return () => { active = false; };
  }, [client, profile, t]);
  useFocusEffect(useCallback(() => {
    let active = true;
    if (client && client.role !== "founder") Promise.all([client.myNetworkProfile(), client.requests()]).then(([person, requests]) => {
      if (active) setRecipientSummary({ name: person.display_name || client.role, trade: person.trade || "", pending: requests.filter(row => row.status === "PENDING").length, accepted: requests.filter(row => row.status === "ACCEPTED").length });
    }).catch(() => { if (active) fail(t("विनंत्या मिळाल्या नाहीत.", "Could not load requests.")); });
    return () => { active = false; };
  }, [client, t]));
  async function run() {
    if (!base) return;
    wait(true);
    fail("");
    set(null);
    change("");
    try {
      if (client) {
        connect(null);
        setTasks([]);
        setRecipientSummary(null);
        await client.logout();
        return;
      }
      const session = await signIn(base, password, username);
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
      <Card title={client?.role === "mentor" ? t("मार्गदर्शक", "Mentor home") : client?.role === "supplier" ? t("पुरवठादार", "Supplier home") : t("सुनीता यांचा व्यवसाय", "Sunita’s business")}>
        {client && client.role !== "founder" && <Text>{t("नवीन विनंत्या आणि स्वीकारलेल्या ओळखी विनंत्या टॅबमध्ये पहा.", "Open Requests to review incoming and accepted introductions.")}</Text>}
        {recipientSummary && <Text>{recipientSummary.name} · {recipientSummary.trade}{"\n"}{t("नवीन विनंत्या", "Pending requests")}: {recipientSummary.pending} · {t("स्वीकारलेल्या ओळखी", "Accepted introductions")}: {recipientSummary.accepted}</Text>}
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
            <Text>{t("भूमिका निवडा", "Choose a role")}</Text>
            {([['sunita', t('संस्थापक', 'Founder')], ['mentor_demo', t('मार्गदर्शक', 'Mentor')], ['supplier', t('पुरवठादार', 'Supplier')]] as const).map(([id, label]) => <Button key={id} light={username !== id} title={label} onPress={() => choose(id)} />)}
            <Text>{t("डेमो पासवर्ड", "Demo password")}</Text>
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
              title={t("लॉगिन करा", "Sign in")}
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
      {!!tasks.length && <Card title={t("आता करण्याच्या कृती", "Your next actions")}>
        {tasks.map(task => <Button key={task.id} light={task.status === "completed"} title={(task.status === "completed" ? "☑ " : "☐ ") + task.title + " · " + task.timeframe} onPress={async () => {
          if (!client) return;
          try { await client.updateTask(task.id, task.status === "completed" ? "pending" : "completed"); setTasks(readTasks(await client.tasks())); }
          catch { fail(t("कृती जतन झाली नाही.", "Could not save action.")); }
        }} />)}
        <Button light title={t("योग्य लोक शोधा", "Find relevant people")} onPress={() => router.push("/network")} />
        <Button light title={t("भांडवल तपासा", "Review capital")} onPress={() => router.push("/capital")} />
        <Button light title={t("कागदपत्रे तपासा", "Review documents")} onPress={() => router.push("/documents")} />
      </Card>}
      {profile && <Voice client={client} profile={profile} save={set} />}
      {(!client || client.role === "founder") && <Button
        light
        title={t("ओळखी पहा", "Open Network")}
        onPress={() => router.push("/network")}
      />}
      {client && client.role !== "founder" && <Button title={t("विनंत्या पहा", "Open requests")} onPress={() => router.push("/network")} />}
    </Page>
  );
}
