import { useCallback, useEffect, useState } from "react";
import { Text } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button, Page, Card, Feedback, useLabel, green } from "../../ui";
import { Onboarding } from "../../Onboarding";

import { Business } from "../../Business";
import { Voice } from "../../Voice";
import { keys, display } from "../../services/facts";
import { readTasks, type Task } from "../../services/business";
import { useFounder } from "../../Founder";
export default function Home() {
  const t = useLabel();
  const { profile, set, client, connect } = useFounder();
  const [business, openBusiness] = useState(false);
  const [error, fail] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [recipientSummary, setRecipientSummary] = useState<{ name: string; trade: string; pending: number; accepted: number } | null>(null);
  useEffect(() => {
    let active = true;
    if (client?.role === "founder" && profile) client.tasks().then(data => { if (active) setTasks(readTasks(data)); }).catch(() => { if (active) fail(t("कृती मिळाल्या नाहीत.", "Could not load actions.", "कार्य नहीं मिल सके।")); });
    return () => { active = false; };
  }, [client, profile, t]);
  useFocusEffect(useCallback(() => {
    let active = true;
    if (client && client.role !== "founder") Promise.all([client.myNetworkProfile(), client.requests()]).then(([person, requests]) => {
      if (active) setRecipientSummary({ name: person.display_name || client.role, trade: person.trade || "", pending: requests.filter(row => row.status === "PENDING").length, accepted: requests.filter(row => row.status === "ACCEPTED").length });
    }).catch(() => { if (active) fail(t("विनंत्या मिळाल्या नाहीत.", "Could not load requests.", "अनुरोध नहीं मिल सके।")); });
    return () => { active = false; };
  }, [client, t]));
  async function signOut() {
    set(null);
    connect(null);
    setTasks([]);
    setRecipientSummary(null);
    openBusiness(false);
    fail("");
    try { await client?.logout(); } catch { /* Local account data is already cleared. */ }
  }
  if (!client) return <Onboarding onAuthenticated={session => {
    set(session.profile); connect(session); setTasks([]); setRecipientSummary(null); fail("");
  }} />;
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
        {t("थेट चाचणी", "Live check", "लाइव परीक्षण")}
      </Text>
      <Card title={recipientSummary?.name || client.full_name}>
        <Text>{client.role === "mentor" ? t("मार्गदर्शक", "Mentor", "मार्गदर्शक") : client.role === "supplier" ? t("पुरवठादार", "Supplier", "आपूर्तिकर्ता") : t("संस्थापक", "Founder", "संस्थापक")}</Text>
        {client.role !== "founder" && <Text>{t("नवीन विनंत्या आणि स्वीकारलेल्या ओळखी विनंत्या टॅबमध्ये पहा.", "Open Requests to review incoming and accepted introductions.", "नए अनुरोध और स्वीकृत संपर्क देखने के लिए अनुरोध खोलें।")}</Text>}
        {recipientSummary && <Text>{recipientSummary.trade}{"\n"}{t("नवीन विनंत्या", "Pending requests", "लंबित अनुरोध")}: {recipientSummary.pending} · {t("स्वीकारलेल्या ओळखी", "Accepted introductions", "स्वीकृत संपर्क")}: {recipientSummary.accepted}</Text>}
        {profile && (
          <>
            <Text>
              {profile.mode === "live"
                ? t("सर्व्हर तयार · लॉगिन यशस्वी", "Health ready · signed in", "सर्वर तैयार · साइन इन सफल")
                : t("नमुना प्रोफाइल", "Sample profile", "नमूना प्रोफ़ाइल")}
            </Text>
            <Text style={{ fontSize: 18 }}>
              {t("आवृत्ती", "Revision", "संस्करण")} {profile.profile_revision}
            </Text>
            {Object.keys(profile.confirmed_fields).length === 0 ? (
              <Text>
                {t(
                  "अद्याप कोणतीही माहिती निश्चित केलेली नाही.",
                  "No confirmed fields yet.",
                  "अभी कोई जानकारी पुष्ट नहीं हुई है।",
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
                          t("उत्पादन", "Product", "उत्पाद"),
                          t("बचत", "Savings", "बचत"),
                          t("किंमत", "Price", "कीमत"),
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
        <Button light title={t("बाहेर पडा", "Sign out", "साइन आउट करें")} onPress={() => { void signOut(); }} />
      </Card>
      {profile && profile.confirmed_fields.price_paise != null && (
        <Button
          title={t("खर्च आणि किंमत तपासा", "Review costs and price", "लागत और कीमत जाँचें")}
          onPress={() => openBusiness(true)}
        />
      )}
      {!!tasks.length && <Card title={t("आता करण्याच्या कृती", "Your next actions", "अगले कार्य")}>
        {tasks.map(task => <Button key={task.id} light={task.status === "completed"} title={(task.status === "completed" ? "☑ " : "☐ ") + task.title + " · " + task.timeframe} onPress={async () => {
          if (!client) return;
          try { await client.updateTask(task.id, task.status === "completed" ? "pending" : "completed"); setTasks(readTasks(await client.tasks())); }
          catch { fail(t("कृती जतन झाली नाही.", "Could not save action.", "कार्य सहेजा नहीं जा सका।")); }
        }} />)}
        <Button light title={t("योग्य लोक शोधा", "Find relevant people", "संबंधित लोगों को खोजें")} onPress={() => router.push("/network")} />
        <Button light title={t("भांडवल तपासा", "Review capital", "पूँजी देखें")} onPress={() => router.push("/capital")} />
        <Button light title={t("कागदपत्रे तपासा", "Review documents", "दस्तावेज़ देखें")} onPress={() => router.push("/documents")} />
      </Card>}
      {profile && <Voice client={client} profile={profile} save={set} />}
      {(!client || client.role === "founder") && <Button
        light
        title={t("ओळखी पहा", "Open Network", "संपर्क खोलें")}
        onPress={() => router.push("/network")}
      />}
      {client.role !== "founder" && <Button light title={t("प्रोफाइल बदला", "Edit profile", "प्रोफ़ाइल बदलें")} onPress={() => router.push("/capital")} />}
      {client.role !== "founder" && <Button title={t("विनंत्या पहा", "Open requests", "अनुरोध खोलें")} onPress={() => router.push("/network")} />}
      <Feedback busy={false} error={error} />
    </Page>
  );
}
