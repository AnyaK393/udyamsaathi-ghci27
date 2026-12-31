import { useCallback, useRef, useState } from "react";
import { Linking, Pressable, Text, TextInput, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { NetworkDirectory } from "../../NetworkDirectory";
import { useFounder } from "../../Founder";
import {
  Card,
  Page,
  Button,
  Feedback,
  green,
  useLabel,
  colors,
} from "../../ui";
import {
  connectionHistory,
  prepareWhatsApp,
  withRequestStatus,
  type Introduction,
  type NetworkProfile,
  type SessionClient,
} from "../../services/api";

function Notifications({
  client,
  seen,
  setSeen,
}: {
  client: SessionClient;
  seen: string[];
  setSeen: (ids: string[]) => void;
}) {
  const t = useLabel();
  const [events, setEvents] = useState<
    Awaited<ReturnType<SessionClient["notifications"]>>
  >([]);
  const [error, setError] = useState(false);
  const load = useCallback(
    () =>
      client
        .notifications()
        .then(setEvents)
        .then(() => setError(false))
        .catch(() => setError(true)),
    [client],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => {
        void load();
      }, 15000);
      return () => clearInterval(timer);
    }, [load]),
  );
  const unread = events.filter((event) => !seen.includes(event.id)).length;
  return (
    <Card
      title={
        t("घडामोडी", "Activity", "गतिविधि") +
        (unread ? ` · ${unread} ${t("नवीन", "new", "नई")}` : "")
      }
    >
      <Button
        light
        title={t("घडामोडी पुन्हा मिळवा", "Refresh activity", "गतिविधि ताज़ा करें")}
        onPress={() => {
          void load();
        }}
      />
      {error && (
        <Text accessibilityRole="alert">
          {t(
            "घडामोडी मिळाल्या नाहीत.",
            "Could not load activity.",
            "गतिविधि नहीं मिली।",
          )}
        </Text>
      )}
      {!events.length && !error && (
        <Text>
          {t(
            "अद्याप घडामोडी नाहीत.",
            "No activity yet.",
            "अभी कोई गतिविधि नहीं है।",
          )}
        </Text>
      )}
      {events
        .slice(-5)
        .reverse()
        .map((event) => (
          <Text key={event.id}>
            {event.event === "NEW_REQUEST"
              ? t(
                  "नवीन ओळखीची विनंती",
                  "New introduction request",
                  "नया परिचय अनुरोध",
                )
              : event.event === "ACCEPTED"
                ? t(
                    "ओळख स्वीकारली",
                    "Introduction accepted",
                    "परिचय स्वीकार किया",
                  )
                : event.event === "DECLINED"
                  ? t(
                      "ओळख नाकारली",
                      "Introduction declined",
                      "परिचय अस्वीकार किया",
                    )
                  : t(
                      "ओळखीची स्थिती बदलली",
                      "Introduction status changed",
                      "परिचय की स्थिति बदली",
                    )}
          </Text>
        ))}
      {unread > 0 && (
        <Button
          light
          title={t(
            "वाचलेले म्हणून चिन्हांकित करा",
            "Mark activity read",
            "पढ़ा हुआ चिह्नित करें",
          )}
          onPress={() => {
            const ids = [
              ...new Set([...seen, ...events.map((event) => event.id)]),
            ];
            setSeen(ids);
          }}
        />
      )}
    </Card>
  );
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

type Operation = {
  busy: boolean;
  run: (id: string, action: () => Promise<unknown>) => Promise<void>;
  errorFor: (id: string) => string;
};

function useNetworkError() {
  const t = useLabel();
  return (code: string) => {
    switch (code) {
      case "":
        return "";
      case "UNAUTHENTICATED":
        return t(
          "सत्र संपले. पुन्हा लॉग इन करा.",
          "Session expired. Sign in again.",
          "सत्र समाप्त हुआ। फिर लॉग इन करें।",
        );
      case "RATE_LIMITED":
        return t(
          "२४ तासांत पाच विनंत्यांची मर्यादा आहे.",
          "Limit reached. You can send five requests in 24 hours.",
          "24 घंटे में पाँच अनुरोधों की सीमा है।",
        );
      case "INVALID_INPUT":
        return t(
          "संदेशातून फोन, ईमेल व ओळख क्रमांक काढा.",
          "Remove contact details, links and ID numbers from the message.",
          "संदेश से संपर्क जानकारी, लिंक और पहचान संख्या हटाएँ।",
        );
      case "STALE":
      case "FORBIDDEN":
      case "NOT_FOUND":
        return t(
          "स्थिती बदलली आहे. यादी पुन्हा मिळवा.",
          "Access or status changed. Refresh the list.",
          "स्थिति या अनुमति बदल गई है। सूची ताज़ा करें।",
        );
      default:
        return t(
          "जोडणी तपासा व पुन्हा प्रयत्न करा.",
          "Check your connection and retry.",
          "कनेक्शन जाँचें और फिर प्रयास करें।",
        );
    }
  };
}

function RequestForm({
  person,
  operation,
}: {
  person: NetworkProfile;
  operation: Operation;
}) {
  const t = useLabel();
  const [open, setOpen] = useState(false);
  const [message, edit] = useState("");
  const [consent, check] = useState(false);
  const { client } = useFounder();
  if (!client) return null;
  if (!open)
    return (
      <Button
        title={t("ओळखीची विनंती करा", "Request Connection", "संपर्क का अनुरोध करें")}
        disabled={operation.busy}
        onPress={() => setOpen(true)}
      />
    );
  const label = t(
    "परिचय संदेश (ऐच्छिक)",
    "Introduction (optional)",
    "परिचय संदेश (वैकल्पिक)",
  );
  return (
    <View style={{ gap: 12 }}>
      <Text>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        multiline
        maxLength={300}
        value={message}
        editable={!operation.busy}
        onChangeText={(v) => {
          edit(v);
          check(false);
        }}
        style={{
          minHeight: 96,
          padding: 12,
          borderWidth: 1,
          borderRadius: 12,
          borderColor: colors.muted,
          color: colors.text,
          fontSize: 16,
          textAlignVertical: "top",
        }}
      />
      <Text>
        {message.length}/300 ·{" "}
        {t(
          "संपर्क, ओळख व आर्थिक तपशील लिहू नका.",
          "Leave out contact, identity and financial details.",
          "संपर्क, पहचान और वित्तीय जानकारी न लिखें।",
        )}
      </Text>
      <Control
        checked={consent}
        disabled={operation.busy}
        onPress={() => check(!consent)}
        label={t(
          "माझे नाव, व्यवसाय, शहर आणि संदेश पाठवण्यास व स्वीकृतीनंतर संपर्क शेअर करण्यास मी सहमत आहे.",
          "I agree to share my name, business, city and message, and exchange contact details only after acceptance.",
          "मैं नाम, व्यवसाय, शहर और संदेश साझा करने और स्वीकृति के बाद ही संपर्क साझा करने के लिए सहमत हूँ।",
        )}
      />
      <Button
        disabled={operation.busy || !consent}
        title={t("विनंती पाठवा", "Send request", "अनुरोध भेजें")}
        onPress={() =>
          operation.run(person.id, () =>
            client.requestIntroduction(
              person.id,
              consent,
              person.role,
              message,
            ),
          )
        }
      />
      <Button
        light
        disabled={operation.busy}
        title={t("रद्द करा", "Cancel", "रद्द करें")}
        onPress={() => {
          check(false);
          edit("");
          setOpen(false);
        }}
      />
      <Feedback busy={false} error={operation.errorFor(person.id)} />
    </View>
  );
}

function WhatsAppPreview({
  row,
  client,
  disabled,
}: {
  row: Introduction;
  client: SessionClient;
  disabled: boolean;
}) {
  const t = useLabel();
  const [open, setOpen] = useState(false);
  const [draft, edit] = useState(() =>
    t(
      "नमस्कार! आपली ओळख उद्यमसाथीवर झाली.",
      "Hello, we connected through UdyamSaathi.",
      "नमस्ते! हमारा परिचय उद्यमसाथी पर हुआ।",
    ),
  );
  const [consent, check] = useState(false);
  const [busy, wait] = useState(false);
  const [result, show] = useState("");
  const active = useRef(false);
  const locked = useRef(false);
  useFocusEffect(
    useCallback(() => {
      active.current = true;
      return () => {
        active.current = false;
      };
    }, []),
  );
  const simulated = row.handoff_mode === "simulated";
  const label = simulated
    ? t(
        "WhatsApp चॅट · नमुना",
        "Chat on WhatsApp · Simulation",
        "WhatsApp चैट · डेमो",
      )
    : t("WhatsApp वर चॅट करा", "Chat on WhatsApp", "WhatsApp पर चैट करें");
  async function confirm() {
    if (locked.current || disabled || !consent) return;
    locked.current = true;
    wait(true);
    show("");
    try {
      const url = await prepareWhatsApp(row, draft, consent, client.handoff);
      if (!active.current) return;
      if (url === null) {
        show("simulated");
        return;
      }
      try {
        await Linking.openURL(url);
      } catch {
        show("app");
      }
    } catch (e) {
      show(
        e instanceof Error && e.message === "UNAUTHENTICATED"
          ? "expired"
          : "access",
      );
    } finally {
      locked.current = false;
      if (active.current) {
        check(false);
        wait(false);
      }
    }
  }
  return (
    <View style={{ gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: disabled || busy, expanded: open }}
        disabled={disabled || busy}
        onPress={() => {
          setOpen(!open);
          show("");
          check(false);
        }}
        style={{
          minHeight: 52,
          justifyContent: "center",
          padding: 12,
          borderRadius: 14,
          backgroundColor: "#11643B",
        }}
      >
        <Text
          style={{
            color: "white",
            fontWeight: "700",
            textAlign: "center",
            fontSize: 16,
          }}
        >
          {label}
        </Text>
      </Pressable>
      {open && (
        <>
          <Text>
            {simulated
              ? t(
                  "फक्त नमुना. WhatsApp उघडणार नाही व संदेश पाठवला जाणार नाही.",
                  "Simulation only. No phone number, app launch or message delivery.",
                  "केवल डेमो। कोई नंबर नहीं, WhatsApp नहीं खुलेगा और संदेश नहीं जाएगा।",
                )
              : t(
                  "WhatsApp मध्ये तपासा आणि स्वतः पाठवा.",
                  "Review the draft in WhatsApp. You choose whether to send.",
                  "WhatsApp में मसौदा जाँचें। भेजना आपका निर्णय है।",
                )}
          </Text>
          <Text>{t("ऐच्छिक संदेश", "Optional message", "वैकल्पिक संदेश")}</Text>
          <TextInput
            multiline
            maxLength={300}
            accessibilityLabel={t(
              "WhatsApp मसुदा",
              "WhatsApp draft",
              "WhatsApp मसौदा",
            )}
            value={draft}
            editable={!busy && !disabled}
            onChangeText={(v) => {
              edit(v);
              check(false);
              show("");
            }}
            style={{
              fontSize: 16,
              color: colors.text,
              minHeight: 84,
              padding: 12,
              borderWidth: 1,
              borderRadius: 12,
              borderColor: colors.muted,
            }}
          />
          <Control
            checked={consent}
            disabled={disabled || busy}
            onPress={() => check(!consent)}
            label={
              simulated
                ? t(
                    "मी नमुना तपासला आहे",
                    "I reviewed this simulation",
                    "मैंने डेमो जाँच लिया है",
                  )
                : t(
                    "WhatsApp उघडण्यास सहमत आहे",
                    "I consent to opening WhatsApp",
                    "मैं WhatsApp खोलने के लिए सहमत हूँ",
                  )
            }
          />
          <Button
            disabled={!consent || busy || disabled}
            onPress={confirm}
            title={
              simulated
                ? t("नमुना तपासा", "Confirm simulation", "डेमो की पुष्टि करें")
                : t(
                    "पुष्टी करा व WhatsApp उघडा",
                    "Confirm and open WhatsApp",
                    "पुष्टि करें और WhatsApp खोलें",
                  )
            }
          />
          {result === "simulated" && (
            <Text accessibilityLiveRegion="polite">
              {t(
                "नमुना पूर्ण. कोणताही संदेश पाठवलेला नाही.",
                "Simulation complete. Nothing was sent.",
                "डेमो पूरा। कोई संदेश नहीं भेजा गया।",
              )}
            </Text>
          )}
          <Feedback
            busy={busy}
            error={
              result === "app"
                ? t(
                    "WhatsApp उघडले नाही. ते इन्स्टॉल आहे का तपासा.",
                    "Could not open WhatsApp. Check that it is installed.",
                    "WhatsApp नहीं खुला। जाँचें कि यह इंस्टॉल है।",
                  )
                : result === "expired"
                  ? t("पुन्हा लॉग इन करा.", "Sign in again.", "फिर लॉग इन करें।")
                  : result === "access"
                    ? t(
                        "परवानगी तपासता आली नाही. यादी पुन्हा मिळवा.",
                        "Could not confirm access. Refresh your connections.",
                        "अनुमति की पुष्टि नहीं हुई। सूची फिर लोड करें।",
                      )
                    : ""
            }
          />
        </>
      )}
    </View>
  );
}

function Connection({
  row,
  client,
  operation,
}: {
  row: Introduction;
  client: SessionClient;
  operation: Operation;
}) {
  const t = useLabel();
  const [consent, check] = useState(false);
  const incoming = client.role !== "founder";
  const status: Record<Introduction["status"], string> = {
    PENDING: t("प्रलंबित", "Pending", "लंबित"),
    ACCEPTED: t("स्वीकारले", "Accepted", "स्वीकृत"),
    DECLINED: t("नाकारले", "Declined", "अस्वीकृत"),
    CANCELLED: t("मागे घेतली", "Withdrawn", "वापस लिया"),
    REVOKED: t("संपर्क तोडला", "Disconnected", "संपर्क समाप्त"),
    EXPIRED: t("मुदत संपली", "Expired", "समय समाप्त"),
  };
  const { intro_id: id, other_profile: founder } = row;
  function act(action: () => Promise<unknown>) {
    void operation.run(id, action);
  }
  return (
    <View style={{ gap: 12 }}>
      <Text
        accessibilityLiveRegion="polite"
        style={{ color: colors.heading, fontWeight: "700", fontSize: 17 }}
      >
        {incoming
          ? t("आलेली विनंती", "Incoming", "प्राप्त")
          : t("पाठवलेली विनंती", "Outgoing", "भेजा गया")}{" "}
        · {status[row.status]}
      </Text>
      {incoming && !!(founder?.trade || founder?.city) && (
        <Text>
          {[founder?.trade, founder?.city].filter(Boolean).join(" · ")}
        </Text>
      )}
      {!!row.created_at && (
        <Text>
          {t("विनंतीची तारीख", "Requested", "अनुरोध की तारीख")} ·{" "}
          {new Date(row.created_at * 1000).toLocaleString(
            t("mr-IN", "en-IN", "hi-IN"),
          )}
        </Text>
      )}
      {!!row.message && (
        <Text selectable style={{ color: colors.text, fontSize: 16 }}>
          {row.message}
        </Text>
      )}
      {row.status === "PENDING" &&
        (incoming ? (
          <>
            <Control
              checked={consent}
              disabled={operation.busy}
              label={t(
                "संपर्क तपशील शेअर करण्यास सहमत आहे",
                "I consent to exchanging contact details",
                "मैं संपर्क साझा करने के लिए सहमत हूँ",
              )}
              onPress={() => check(!consent)}
            />
            <Button
              disabled={operation.busy || !consent}
              title={t("स्वीकारा", "Accept", "स्वीकार करें")}
              onPress={() => act(() => client.decide(id, "ACCEPTED", consent))}
            />
            <Button
              light
              disabled={operation.busy}
              title={t("नकार द्या", "Decline", "अस्वीकार करें")}
              onPress={() => act(() => client.decide(id, "DECLINED", false))}
            />
          </>
        ) : (
          <Button
            light
            disabled={operation.busy}
            title={t("विनंती मागे घ्या", "Withdraw request", "अनुरोध वापस लें")}
            onPress={() => act(() => client.withdraw(id, "PENDING"))}
          />
        ))}
      {row.status === "ACCEPTED" && (
        <>
          {(row.can_handoff || row.handoff_mode === "simulated") && (
            <WhatsAppPreview
              key={id + row.handoff_mode}
              row={row}
              client={client}
              disabled={operation.busy}
            />
          )}
          <Button
            light
            disabled={operation.busy}
            title={t("संपर्क तोडा", "Disconnect", "संपर्क समाप्त करें")}
            onPress={() => act(() => client.withdraw(id, "ACCEPTED"))}
          />
        </>
      )}
      <Feedback busy={false} error={operation.errorFor(id)} />
    </View>
  );
}

type Snapshot = {
  profiles: NetworkProfile[];
  enabled: boolean;
  requests: Introduction[];
};
function NetworkAccount({ client }: { client: SessionClient }) {
  const t = useLabel();
  const errorText = useNetworkError();
  const [data, setData] = useState<Snapshot>();
  const [seen, setSeen] = useState<string[]>([]);
  const { profile, connect, set } = useFounder();
  const [failure, setFailure] = useState({ id: "", code: "" });
  const [busy, wait] = useState(false);
  const generation = useRef(0);
  const locked = useRef(false);
  const founder = client.role === "founder";
  const [inbox, selectInbox] = useState<"ALL" | "PENDING" | "ACCEPTED">("ALL");
  const incoming = (data?.requests ?? []).filter(
    (row) => inbox === "ALL" || row.status === inbox,
  );
  const inboxLabels = {
    ALL: t("सर्व", "All", "सभी"),
    PENDING: t("प्रलंबित", "Pending", "लंबित"),
    ACCEPTED: t("स्वीकारले", "Accepted", "स्वीकृत"),
  };
  const run = useCallback(
    async (id = "", action?: () => Promise<unknown>) => {
      if (locked.current) return;
      locked.current = true;
      const epoch = ++generation.current;
      wait(true);
      setFailure({ id: "", code: "" });
      let submitted = false;
      try {
        if (action) {
          await action();
          submitted = true;
        }
        if (epoch !== generation.current) return;
        const [requests, directory] = await Promise.all([
          client.requests(),
          founder
            ? client.browseNetwork()
            : Promise.resolve({ profiles: [], enabled: true }),
        ]);
        if (epoch === generation.current) setData({ ...directory, requests });
      } catch (error) {
        if (epoch !== generation.current) return;
        const code = error instanceof Error ? error.message : "NETWORK";
        const clear =
          submitted ||
          !id ||
          code === "UNAUTHENTICATED" ||
          code === "STALE" ||
          code === "FORBIDDEN";
        if (clear) setData(undefined);
        setFailure({ id: clear ? "" : id, code });
      } finally {
        if (epoch === generation.current) {
          locked.current = false;
          wait(false);
        }
      }
    },
    [client, founder],
  );
  useFocusEffect(
    useCallback(() => {
      void run();
      return () => {
        generation.current++;
        locked.current = false;
        setData(undefined);
      };
    }, [run]),
  );
  const operation: Operation = {
    busy,
    run,
    errorFor: (id) => (failure.id === id ? errorText(failure.code) : ""),
  };
  const profiles = data ? withRequestStatus(data.profiles, data.requests) : [];
  const history = data ? connectionHistory(data.profiles, data.requests) : [];
  return (
    <Page>
      <Card
        title={
          founder
            ? t("व्यवसाय ओळखी", "Network", "व्यापार संपर्क")
            : t("माझ्या ओळखी", "My Connections", "मेरे संपर्क")
        }
      >
        <Text>
          {t(
            "संपर्क तपशील शेअर करण्यासाठी दोघांची संमती आवश्यक आहे.",
            "Both people must consent to share contact details.",
            "संपर्क साझा करने के लिए दोनों की सहमति ज़रूरी है।",
          )}
        </Text>
        {founder && data && !data.enabled && (
          <Button
            disabled={busy}
            title={t("ओळखी सुरू करा", "Enable introductions", "परिचय चालू करें")}
            onPress={() => run("", () => client.setOptIn(true))}
          />
        )}
        <Button
          light
          disabled={busy}
          title={
            failure.code
              ? t("पुन्हा मिळवा", "Refresh and retry", "फिर से लोड करें")
              : t("पुन्हा मिळवा", "Refresh", "ताज़ा करें")
          }
          onPress={() => run()}
        />
        <Feedback
          busy={busy}
          error={failure.id === "" ? errorText(failure.code) : ""}
        />
        {failure.code === "UNAUTHENTICATED" && (
          <Button
            title={t("पुन्हा लॉग इन करा", "Sign in again", "फिर लॉग इन करें")}
            onPress={() => {
              set(null);
              connect(null);
            }}
          />
        )}
        {!founder && data && (
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
            {(["ALL", "PENDING", "ACCEPTED"] as const).map((key) => (
              <Button
                key={key}
                disabled={busy}
                light={inbox !== key}
                title={
                  inboxLabels[key] +
                  " · " +
                  data.requests.filter(
                    (row) => key === "ALL" || row.status === key,
                  ).length
                }
                onPress={() => selectInbox(key)}
              />
            ))}
          </View>
        )}
        {!founder && data && !incoming.length && (
          <Text>
            {t("अजून विनंत्या नाहीत.", "No requests yet.", "अभी कोई अनुरोध नहीं है।")}
          </Text>
        )}
      </Card>
      {data && founder && (
        <NetworkDirectory
          rows={profiles}
          history={history}
          hasBusiness={
            !!(
              profile?.confirmed_fields.business_type ||
              profile?.confirmed_fields.product
            )
          }
          actions={(person) => {
            const row = person.intro_id
              ? data.requests.find((r) => r.intro_id === person.intro_id)
              : undefined;
            if (row)
              return (
                <Connection
                  key={row.intro_id + row.status}
                  row={row}
                  client={client}
                  operation={operation}
                />
              );
            return data.enabled ? (
              <RequestForm person={person} operation={operation} />
            ) : (
              <Text>
                {t(
                  "विनंतीसाठी ओळखी सुरू करा.",
                  "Enable introductions to request a connection.",
                  "अनुरोध के लिए परिचय चालू करें।",
                )}
              </Text>
            );
          }}
        />
      )}
      {data &&
        !founder &&
        incoming.map((row) => (
          <Card
            key={row.intro_id}
            title={
              row.other_profile?.display_name ||
              t("संस्थापक", "Founder", "संस्थापक")
            }
          >
            <Connection
              key={row.status}
              row={row}
              client={client}
              operation={operation}
            />
          </Card>
        ))}
      {data && <Notifications client={client} seen={seen} setSeen={setSeen} />}
    </Page>
  );
}

export default function Network() {
  const { client } = useFounder();
  return client ? (
    <NetworkAccount key={client.username} client={client} />
  ) : null;
}
