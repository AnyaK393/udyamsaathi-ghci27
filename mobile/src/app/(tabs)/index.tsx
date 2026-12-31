import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { Button, Page, Card, Feedback, useLabel, green, colors } from "../../ui";
import { Onboarding } from "../../Onboarding";

import { Business } from "../../Business";
import { Voice } from "../../Voice";
import { keys, display } from "../../services/facts";
import { readTasks, type Task } from "../../services/business";
import { isPastRequest } from "../../services/network";
import { useFounder } from "../../Founder";
export default function Home() {
  const t = useLabel();
  const { profile, set, client, connect } = useFounder();
  const [business, openBusiness] = useState(false);
  const [error, fail] = useState("");
  const [tasks, setTasks] = useState<Task[]>([]);
  const [recipientSummary, setRecipientSummary] = useState<{
    name: string;
    trade: string;
    city: string;
    optedIn: boolean;
    hasDetails: boolean;
    pending: number;
    accepted: number;
    past: number;
  } | null>(null);
  useEffect(() => {
    let active = true;
    if (client?.role === "founder" && profile) client.tasks().then(data => { if (active) setTasks(readTasks(data)); }).catch(() => { if (active) fail(t("कृती मिळाल्या नाहीत.", "Could not load actions.", "कार्य नहीं मिल सके।")); });
    return () => { active = false; };
  }, [client, profile, t]);
  useFocusEffect(useCallback(() => {
    let active = true;
    const loadRecipient = () => {
      if (!client || client.role === "founder") return;
      Promise.all([client.myNetworkProfile(), client.requests()]).then(([person, requests]) => {
        if (active) {
          fail("");
          setRecipientSummary({
            name: person.display_name || client.full_name || client.role,
            trade: person.trade || "",
            city: person.city || "",
            optedIn: person.opted_in,
            hasDetails: !!person.details,
            pending: requests.filter(row => row.status === "PENDING").length,
            accepted: requests.filter(row => row.status === "ACCEPTED").length,
            past: requests.filter(row => isPastRequest(row.status)).length,
          });
        }
      }).catch(() => { if (active) fail(t("विनंत्या मिळाल्या नाहीत.", "Could not load requests.", "अनुरोध नहीं मिल सके।")); });
    };
    loadRecipient();
    const timer = client && client.role !== "founder" ? setInterval(loadRecipient, 15000) : null;
    return () => {
      active = false;
      if (timer) clearInterval(timer);
    };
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
  if (client.role !== "founder") {
    const roleLabel = client.role === "mentor"
      ? t("मार्गदर्शक", "Mentor", "मार्गदर्शक")
      : t("पुरवठादार", "Supplier", "आपूर्तिकर्ता");
    const setupNeeded = recipientSummary && !recipientSummary.hasDetails;
    const isHidden = recipientSummary && recipientSummary.hasDetails && !recipientSummary.optedIn;
    return (
      <Page>
        <Card title={recipientSummary?.name || client.full_name}>
          <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 16 }}>
            {[roleLabel, recipientSummary?.city].filter(Boolean).join(" · ")}
          </Text>
          {!!recipientSummary?.trade && <Text style={{ color: colors.text }}>{recipientSummary.trade}</Text>}
          {recipientSummary && (
            <Text style={{ fontWeight: "700", color: setupNeeded || isHidden ? colors.primary : "#11643B" }}>
              {setupNeeded
                ? t("प्रोफाइल अपूर्ण · यादीत दिसत नाही", "Profile incomplete · Not visible to founders", "प्रोफ़ाइल अधूरी · सूची में नहीं दिख रही")
                : isHidden
                  ? t("यादीतून लपवलेले", "Hidden from founder directory", "उद्यमी सूची से छिपी है")
                  : t("उद्योजकांच्या यादीत दिसत आहे", "Live in founder directory", "उद्यमी सूची में दिख रही है")}
            </Text>
          )}
          <Button light title={t("बाहेर पडा", "Sign out", "साइन आउट करें")} onPress={() => { void signOut(); }} />
        </Card>
        {recipientSummary && recipientSummary.pending > 0 && (
          <Card title={t("नवीन विनंती आली आहे!", "New request waiting!", "नया अनुरोध आया है!")}>
            <Text style={{ color: colors.heading, fontWeight: "600", fontSize: 16 }}>
              {t(
                `${recipientSummary.pending} उद्योजकाची विनंती तुमच्या उत्तराची वाट पाहत आहे. स्वीकारल्यावर तुम्ही WhatsApp वर बोलू शकता.`,
                `${recipientSummary.pending} founder request${recipientSummary.pending === 1 ? "" : "s"} waiting for your response. Once accepted, you can chat on WhatsApp.`,
                `${recipientSummary.pending} उद्यमी का अनुरोध आपके जवाब का इंतज़ार कर रहा है। स्वीकार करने के बाद आप WhatsApp पर बात कर सकते हैं।`,
              )}
            </Text>
            <Button title={t("आता विनंती पहा", "Review request now", "अभी अनुरोध देखें")} onPress={() => router.push("/network")} />
          </Card>
        )}
        {setupNeeded && (
          <Card title={t("सुरुवात करा", "Get started", "शुरुआत करें")}>
            <Text>
              {t(
                "उद्योजक तुम्हाला शोधून संपर्क साधू शकतील यासाठी आधी तुमचे प्रोफाइल तयार करा.",
                "Create your profile so founders can discover you and send connection requests.",
                "अपनी प्रोफ़ाइल बनाएँ ताकि उद्यमी आपको खोजकर संपर्क अनुरोध भेज सकें।",
              )}
            </Text>
            <Button title={t("प्रोफाइल तयार करा", "Create your profile", "प्रोफ़ाइल बनाएँ")} onPress={() => router.push("/capital")} />
          </Card>
        )}
        {isHidden && (
          <Card title={t("तुमचे प्रोफाइल लपवलेले आहे", "Your profile is hidden", "आपकी प्रोफ़ाइल छिपी है")}>
            <Text>
              {t(
                "नवीन विनंत्या मिळवण्यासाठी प्रोफाइल टॅबमध्ये यादीत दाखवा सुरू करा.",
                "Turn on visibility in the Profile tab to receive new founder requests.",
                "नए अनुरोध पाने के लिए प्रोफ़ाइल टैब में दृश्यता चालू करें।",
              )}
            </Text>
            <Button title={t("प्रोफाइल उघडा", "Open profile", "प्रोफ़ाइल खोलें")} onPress={() => router.push("/capital")} />
          </Card>
        )}
        {recipientSummary && (
          <Card title={t("विनंत्यांचा सारांश", "Requests summary", "अनुरोध सारांश")}>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
              <View>
                <Text style={{ fontSize: 24, fontWeight: "800", color: colors.primary }}>{recipientSummary.pending}</Text>
                <Text style={{ color: colors.muted }}>{t("प्रलंबित", "Pending", "लंबित")}</Text>
              </View>
              <View>
                <Text style={{ fontSize: 24, fontWeight: "800", color: "#11643B" }}>{recipientSummary.accepted}</Text>
                <Text style={{ color: colors.muted }}>{t("स्वीकारले", "Accepted", "स्वीकृत")}</Text>
              </View>
              <View>
                <Text style={{ fontSize: 24, fontWeight: "800", color: colors.heading }}>{recipientSummary.past}</Text>
                <Text style={{ color: colors.muted }}>{t("मागील / बंद", "Past", "पिछले")}</Text>
              </View>
            </View>
            <Button title={t("विनंत्या पहा", "Open requests", "अनुरोध खोलें")} onPress={() => router.push("/network")} />
            <Button light title={t("प्रोफाइल बदला", "Edit profile", "प्रोफ़ाइल बदलें")} onPress={() => router.push("/capital")} />
          </Card>
        )}
        <Feedback busy={false} error={error} />
      </Page>
    );
  }
  return (
    <Page>
      <Text style={{ color: green, fontWeight: "700" }}>
        {t("थेट चाचणी", "Live check", "लाइव परीक्षण")}
      </Text>
      <Card title={client.full_name}>
        <Text>{t("संस्थापक", "Founder", "संस्थापक")}</Text>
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
      <Button
        light
        title={t("ओळखी पहा", "Open Network", "संपर्क खोलें")}
        onPress={() => router.push("/network")}
      />
      <Feedback busy={false} error={error} />
    </Page>
  );
}
