import { useCallback, useRef, useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { File, Paths } from "expo-file-system";
import { useFounder } from "../../Founder";
import { Card, Page, Button, Feedback, green, useLabel } from "../../ui";
import {
  demoDirectory,
  withRequestStatus,
  whatsappDraft,
  type NetworkProfile,
  type SessionClient,
} from "../../services/api";

function Notifications({ client }: { client: SessionClient }) {
  const t = useLabel();
  const file = new File(Paths.document, `notifications-${client.username}.json`);
  const [seen, setSeen] = useState<string[]>(() => {
    try { const saved = JSON.parse(file.textSync()); return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : []; }
    catch { return []; }
  });
  const [events, setEvents] = useState<Awaited<ReturnType<SessionClient["notifications"]>>>([]);
  const [error, setError] = useState(false);
  const load = useCallback(() => client.notifications().then(setEvents).then(() => setError(false)).catch(() => setError(true)), [client]);
  useFocusEffect(useCallback(() => {
    void load();
    const timer = setInterval(() => { void load(); }, 15000);
    return () => clearInterval(timer);
  }, [load]));
  const unread = events.filter(event => !seen.includes(event.id)).length;
  return <Card title={t("घडामोडी", "Activity") + (unread ? ` · ${unread} ${t("नवीन", "new")}` : "")}>
    <Button light title={t("घडामोडी पुन्हा मिळवा", "Refresh activity")} onPress={() => { void load(); }} />
    {error && <Text accessibilityRole="alert">{t("घडामोडी मिळाल्या नाहीत.", "Could not load activity.")}</Text>}
    {!events.length && !error && <Text>{t("अद्याप घडामोडी नाहीत.", "No activity yet.")}</Text>}
    {events.slice(-5).reverse().map(event => <Text key={event.id}>{event.event === "NEW_REQUEST" ? t("नवीन ओळखीची विनंती", "New introduction request") : event.event === "ACCEPTED" ? t("ओळख स्वीकारली", "Introduction accepted") : event.event === "DECLINED" ? t("ओळख नाकारली", "Introduction declined") : t("ओळखीची स्थिती बदलली", "Introduction status changed")}</Text>)}
    {unread > 0 && <Button light title={t("वाचलेले म्हणून चिन्हांकित करा", "Mark activity read")} onPress={() => {
      const ids = [...new Set([...seen, ...events.map(event => event.id)])];
      setSeen(ids);
      try { file.write(JSON.stringify(ids)); } catch { /* In-memory state still works. */ }
    }} />}
  </Card>;
}

function Control({
  label,
  onPress,
  disabled = false,
  checked,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  checked?: boolean;
}) {
  const checkbox = checked !== undefined;
  return (
    <Pressable
      accessibilityRole={checkbox ? "checkbox" : "button"}
      accessibilityState={{ disabled, checked }}
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 52,
        padding: 12,
        borderRadius: 12,
        backgroundColor: checkbox ? "#edf5ef" : disabled ? "#596762" : green,
        opacity: pressed ? 0.7 : 1,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
      })}
    >
      {checkbox && (
        <Text
          style={{
            fontSize: 20,
            color: green,
            borderWidth: 2,
            borderColor: green,
            width: 26,
            height: 26,
            textAlign: "center",
            lineHeight: 22,
          }}
        >
          {checked ? "✓" : ""}
        </Text>
      )}
      <Text
        style={{
          flex: 1,
          fontWeight: "600",
          fontSize: 16,
          color: checkbox ? green : "white",
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Introduction({
  person,
  number,
  client,
}: {
  person: NetworkProfile;
  number: number;
  client: SessionClient | null;
}) {
  const t = useLabel();
  const [consent, check] = useState(false);
  const [status, setStatus] = useState<
    "new" | "pending" | "accepted" | "declined" | "withdrawn"
  >(person.status ?? "new");
  const [introId, setIntroId] = useState(person.intro_id);
  const [canHandoff, setCanHandoff] = useState(person.can_handoff === true);
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  const locked = useRef(false);
  const supplier = person.role === "supplier";
  const alias =
    (supplier ? t("पुरवठादार", "Supplier") : t("मार्गदर्शक", "Mentor")) +
    " · " +
    String(number).padStart(2, "0");
  const draft = client ? "Hello, we connected through UdyamSaathi." : supplier
    ? t(
        "नमस्कार! उद्यमसाथीवरून संपर्क करत आहे. लहान ऑर्डरसाठी पॅकिंगचे दर कळवाल का?",
        "Hello from UdyamSaathi! Could you share packaging rates for a small order?",
      )
    : t(
        "नमस्कार! उद्यमसाथीवरून संपर्क करत आहे. पहिल्या विक्रीसाठी मार्गदर्शन कराल का?",
        "Hello from UdyamSaathi! Could you advise me on planning my first sale?",
      );
  const approved = status === "accepted";
  async function act() {
    if (!consent || locked.current || (!approved && status !== "new")) return;
    locked.current = true;
    wait(true);
    fail(false);
    check(false);
    try {
      if (approved) {
        await Linking.openURL(client && introId ? await client.handoff(introId) : whatsappDraft(draft, consent, approved));
      } else if (client) {
        const intro = await client.requestIntroduction(person.id, consent, person.role);
        setIntroId(intro.intro_id);
        setCanHandoff(intro.can_handoff);
        setStatus(intro.status === "ACCEPTED" ? "accepted" : "pending");
      } else setStatus("accepted");
    } catch {
      fail(true);
    } finally {
      locked.current = false;
      wait(false);
    }
  }
  return (
    <Card title={person.display_name || alias}>
      {!!person.trade && <Text>{person.trade} · {person.city} · {person.language}</Text>}
      {!!person.match_reason && <Text>{person.match_reason}</Text>}
      <Text>
        {t(
          "स्वेच्छेने सहभागी · संपर्क तपशील लपवले आहेत",
          "Opted in · Contact details hidden",
        )}
      </Text>
      {status === "pending" ? (
        <Text accessibilityLiveRegion="polite">
          {t(
            "विनंती पाठवली. संमतीची प्रतीक्षा आहे.",
            "Request sent. Awaiting approval.",
          )}
        </Text>
      ) : status === "declined" ? (
        <Text>{t("विनंती नाकारली.", "Request declined.")}</Text>
      ) : status === "withdrawn" ? (
        <Text>{t("ओळख मागे घेतली.", "Introduction withdrawn.")}</Text>
      ) : (
        <>
          {approved && (
            <View
              style={{
                backgroundColor: "#f7f5ee",
                borderRadius: 12,
                padding: 16,
                gap: 10,
              }}
            >
              <Text style={{ fontWeight: "700", color: green }}>
                {client
                  ? t("विनंती स्वीकारली", "Request accepted")
                  : t("नमुना स्वीकृती", "Simulated acceptance")}
              </Text>
              <Text style={{ fontWeight: "700" }}>
                {t("WhatsApp मसुदा", "WhatsApp draft")}
              </Text>
              <Text selectable>{draft}</Text>
              <Text>{client
                ? t("WhatsApp मध्ये संदेश तपासा. तो आपोआप पाठवला जाणार नाही.", "Review the message in WhatsApp. Nothing sends automatically.")
                : t("WhatsApp मध्ये तुम्ही प्राप्तकर्ता निवडा. संदेश आपोआप पाठवला जाणार नाही.", "Choose a recipient in WhatsApp. Nothing sends automatically.")}</Text>
              {client && !canHandoff && <Text>{t("नियंत्रित संपर्क क्रमांक उपलब्ध झाल्यावरच WhatsApp उघडेल.", "WhatsApp unlocks when both controlled contact numbers are available.")}</Text>}
            </View>
          )}
          <Control
            checked={consent}
            disabled={busy}
            onPress={() => check(!consent)}
            label={
              approved
                ? t(
                    "हा मसुदा WhatsApp मध्ये उघडण्यास मी सहमत आहे.",
                    "I consent to opening this draft in WhatsApp.",
                  )
                : client
                  ? t(
                      "या व्यक्तीला ओळखीची विनंती पाठवण्यास मी सहमत आहे.",
                      "I consent to sending this introduction request.",
                    )
                  : t(
                      "ही नमुना विनंती करून पाहण्यास मी सहमत आहे.",
                      "I consent to simulating this request.",
                    )
            }
          />
          <Control
            disabled={!consent || busy || (approved && !!client && !canHandoff)}
            onPress={act}
            label={
              busy
                ? t("कृपया थांबा…", "Please wait…")
                : approved
                  ? t("पुष्टी करा आणि WhatsApp उघडा", "Confirm and open WhatsApp")
                  : client
                    ? t("ओळखीची विनंती करा", "Request introduction")
                    : t("नमुना विनंती करा", "Simulate request")
            }
          />
          {failed && (
            <Text accessibilityRole="alert">
              {approved
                ? t(
                    "WhatsApp उघडले नाही. अ‍ॅप तपासा.",
                    "Could not open WhatsApp. Check that it is installed.",
                  )
                : t(
                    "विनंतीची खात्री झाली नाही. जोडणी तपासा.",
                    "Request unconfirmed. Check your connection.",
                  )}
            </Text>
          )}
        </>
      )}
      {client && introId && (status === "pending" || status === "accepted") && <Button light title={t("विनंती मागे घ्या", "Withdraw introduction")} onPress={async () => {
        try { await client.withdraw(introId); setStatus("withdrawn"); } catch { fail(true); }
      }} />}
    </Card>
  );
}

export default function Network() {
  const [retry, reload] = useState(0);
  const { client } = useFounder();
  return client && client.role !== "founder" ? <RecipientRequests key={retry} client={client} refresh={() => reload((n) => n + 1)} /> : <Directory key={retry} refresh={() => reload((n) => n + 1)} />;
}

function RecipientRequests({ client, refresh }: { client: SessionClient; refresh: () => void }) {
  const t = useLabel();
  const [rows, setRows] = useState<Awaited<ReturnType<SessionClient["requests"]>>>([]);
  const [consent, setConsent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useFocusEffect(useCallback(() => {
    let active = true;
    client.requests().then(data => { if (active) setRows(data); }).catch(() => { if (active) setError(t("विनंत्या मिळाल्या नाहीत.", "Could not load requests.")); });
    return () => { active = false; };
  }, [client, t]));
  async function act(action: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await action(); refresh(); }
    catch { setError(t("कृती अयशस्वी. पुन्हा प्रयत्न करा.", "Action failed. Retry.")); }
    finally { setBusy(false); }
  }
  return <Page>
    <Notifications client={client} />
    <Card title={t("ओळखीच्या विनंत्या", "Introduction requests")}>
      <Text>{t("स्वीकारल्यावर दोघांचे संपर्क तपशील एकमेकांना मिळू शकतात.", "Accepting lets both parties access each other's contact details.")}</Text>
      <Button light title={t("पुन्हा मिळवा", "Refresh")} onPress={refresh} />
      {!rows.length && <Text>{t("सध्या विनंत्या नाहीत.", "No requests yet.")}</Text>}
    </Card>
    {rows.map(row => <Card key={row.intro_id} title={row.other_profile?.display_name || t("संस्थापक", "Founder")}>
      <Text>{row.other_profile?.trade} · {row.status}</Text>
      {row.status === "PENDING" && <>
        <Control checked={consent === row.intro_id} label={t("संपर्क शेअर करण्यास संमती", "I consent to contact exchange")} onPress={() => setConsent(consent === row.intro_id ? null : row.intro_id)} />
        <Button disabled={busy || consent !== row.intro_id} title={t("स्वीकारा", "Accept")} onPress={() => act(() => client.decide(row.intro_id, "ACCEPTED", true))} />
        <Button light disabled={busy} title={t("नकार द्या", "Decline")} onPress={() => act(() => client.decide(row.intro_id, "DECLINED", false))} />
      </>}
      {row.status === "ACCEPTED" && <>
        {row.can_handoff && <Button title={t("WhatsApp उघडा", "Open WhatsApp")} onPress={() => act(async () => Linking.openURL(await client.handoff(row.intro_id)))} />}
        {!row.can_handoff && <Text>{t("WhatsApp दुवा अजून उपलब्ध नाही. दोघांची संमती आणि नियंत्रित क्रमांक तपासा.", "WhatsApp is unavailable. Check both opt-ins and controlled numbers.")}</Text>}
        <Button light title={t("ओळख मागे घ्या", "Revoke introduction")} onPress={() => act(() => client.withdraw(row.intro_id))} />
      </>}
    </Card>)}
    <Feedback busy={busy} error={error} />
  </Page>;
}

function Directory({ refresh }: { refresh: () => void }) {
  const t = useLabel();
  const { client, profile } = useFounder();
  const demo = !client && profile?.mode === "fixture";
  const [rows, show] = useState<NetworkProfile[]>();
  const [failed, fail] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      show(undefined);
      fail(false);
      if (client)
        Promise.all([client.directory(), client.requests()])
          .then(([data, requests]) => {
            if (active) show(withRequestStatus(data, requests));
          })
          .catch(() => {
            if (active) fail(true);
          });
      else if (demo) show(demoDirectory);
      return () => {
        active = false;
        show(undefined);
      };
    }, [client, demo]),
  );
  return (
    <Page>
      {client && <Notifications client={client} />}
      <Card title={t("व्यवसाय ओळखी", "Network")}>
        <Text>
          {demo
            ? t(
                "ऑफलाइन नमुना · काल्पनिक प्रोफाइल. विनंती पाठवली जात नाही. WhatsApp मात्र खरे अ‍ॅप उघडते.",
                "Offline demo · Synthetic profiles. Requests are simulated. WhatsApp opens the real app.",
              )
            : client
              ? t(
                  "ओळखीसाठी दोघांची संमती आवश्यक आहे.",
                  "Both people must agree to an introduction.",
                )
              : t("यादीसाठी लॉग इन करा.", "Sign in to browse the directory.")}
        </Text>
        {client && rows && (
          <Control
            label={t("यादी पुन्हा मिळवा", "Refresh directory")}
            onPress={refresh}
          />
        )}
        {failed ? (
          <Control
            label={t(
              "यादी मिळाली नाही. पुन्हा प्रयत्न करा",
              "Directory unavailable. Retry",
            )}
            onPress={refresh}
          />
        ) : !rows && client ? (
          <Text>{t("यादी आणत आहे…", "Loading directory…")}</Text>
        ) : rows?.length === 0 ? (
          <Text>
            {t("सध्या कोणी सहभागी नाही.", "No opted-in profiles yet.")}
          </Text>
        ) : null}
      </Card>
      {rows?.map((person, i) => (
        <Introduction
          key={person.id}
          person={person}
          number={i + 1}
          client={client}
        />
      ))}
    </Page>
  );
}
