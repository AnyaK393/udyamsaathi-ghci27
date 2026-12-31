import { useCallback, useRef, useState } from "react";
import { Linking, Pressable, Text, TextInput, View } from "react-native";
import { router, useFocusEffect } from "expo-router";
import { NetworkDirectory } from "../../NetworkDirectory";
import { useFounder } from "../../Founder";
import {
  hasPrivateContactInfo,
  isPastRequest,
  matchesInboxFilter,
  type InboxFilter,
} from "../../services/network";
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
  formatErrorTag,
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
  requests,
  onNewActivity,
}: {
  client: SessionClient;
  seen: string[];
  setSeen: (ids: string[]) => void;
  requests: Introduction[];
  onNewActivity: () => void;
}) {
  const t = useLabel();
  const [events, setEvents] = useState<
    Awaited<ReturnType<SessionClient["notifications"]>>
  >([]);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const knownIds = useRef<Set<string> | null>(null);
  const load = useCallback(
    () =>
      client
        .notifications()
        .then((next) => {
          const prev = knownIds.current;
          const nextIds = new Set(next.map((event) => event.id));
          if (prev !== null && next.some((event) => !prev.has(event.id))) {
            onNewActivity();
          }
          knownIds.current = nextIds;
          setEvents(next);
          setError(false);
        })
        .catch(() => setError(true)),
    [client, onNewActivity],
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
  function eventText(event: { intro_id: string; event: string }) {
    const name = requests.find((r) => r.intro_id === event.intro_id)
      ?.other_profile?.display_name;
    switch (event.event) {
      case "NEW_REQUEST":
        return name
          ? t(
              `${name} यांची नवीन विनंती`,
              `New request from ${name}`,
              `${name} का नया अनुरोध`,
            )
          : t(
              "नवीन ओळखीची विनंती",
              "New introduction request",
              "नया परिचय अनुरोध",
            );
      case "ACCEPTED":
        return name
          ? t(
              `${name} यांनी ओळख स्वीकारली`,
              `Accepted by ${name}`,
              `${name} ने स्वीकार किया`,
            )
          : t("ओळख स्वीकारली", "Introduction accepted", "परिचय स्वीकार किया");
      case "DECLINED":
        return name
          ? t(
              `${name} यांनी ओळख नाकारली`,
              `Declined by ${name}`,
              `${name} ने अस्वीकार किया`,
            )
          : t("ओळख नाकारली", "Introduction declined", "परिचय अस्वीकार किया");
      case "CANCELLED":
        return name
          ? t(
              `${name} यांनी विनंती मागे घेतली`,
              `Request withdrawn by ${name}`,
              `${name} ने अनुरोध वापस लिया`,
            )
          : t("विनंती मागे घेतली", "Request withdrawn", "अनुरोध वापस लिया");
      case "REVOKED":
        return name
          ? t(
              `${name} यांच्याशी संपर्क बंद झाला`,
              `Disconnected with ${name}`,
              `${name} से संपर्क समाप्त हुआ`,
            )
          : t("संपर्क बंद झाला", "Connection ended", "संपर्क समाप्त हुआ");
      default:
        return t(
          "ओळखीची स्थिती बदलली",
          "Introduction status changed",
          "परिचय की स्थिति बदली",
        );
    }
  }
  return (
    <Card
      title={
        t("घडामोडी", "Activity", "गतिविधि") +
        (unread ? ` · ${unread} ${t("नवीन", "new", "नई")}` : "")
      }
    >
      {unread > 0 && !open && (
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.primary, fontWeight: "700" }}
        >
          {eventText(events[events.length - 1])}
        </Text>
      )}
      <Button
        light
        title={
          open
            ? t("घडामोडी लपवा", "Hide activity", "गतिविधि छिपाएँ")
            : t("घडामोडी पहा", "Show activity", "गतिविधि देखें")
        }
        onPress={() => setOpen((v) => !v)}
      />
      {open && (
        <>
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
              <Text key={event.id}>{eventText(event)}</Text>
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
        </>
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
  return (code: string, tag = "") => {
    const suffix = tag ? ` (${tag})` : "";
    switch (code) {
      case "":
        return "";
      case "UNAUTHENTICATED":
        return t(
          "सत्र संपले. पुन्हा लॉग इन करा.",
          "Session expired. Sign in again.",
          "सत्र समाप्त हुआ। फिर लॉग इन करें।",
        ) + suffix;
      case "RATE_LIMITED":
        return t(
          "२४ तासांत पाच विनंत्यांची मर्यादा आहे.",
          "Limit reached. You can send five requests in 24 hours.",
          "24 घंटे में पाँच अनुरोधों की सीमा है।",
        ) + suffix;
      case "PRIVATE_INFO_NOT_ALLOWED":
        return t(
          "संदेशातून फोन, ईमेल, लिंक व ओळख क्रमांक काढा.",
          "Remove contact details, links and ID numbers from the message.",
          "संदेश से संपर्क जानकारी, लिंक और पहचान संख्या हटाएँ।",
        ) + suffix;
      case "INVALID_INPUT":
        return t(
          "विनंती पाठवता आली नाही. तपशील तपासून पुन्हा प्रयत्न करा.",
          "Could not send this request. Check the fields and try again.",
          "अनुरोध नहीं भेजा जा सका। जानकारी जाँचकर फिर प्रयास करें।",
        ) + suffix;
      case "STALE":
      case "FORBIDDEN":
      case "NOT_FOUND":
        return t(
          "स्थिती बदलली आहे. यादी पुन्हा मिळवा.",
          "Access or status changed. Refresh the list.",
          "स्थिति या अनुमति बदल गई है। सूची ताज़ा करें।",
        ) + suffix;
      default:
        return t(
          "जोडणी तपासा व पुन्हा प्रयत्न करा.",
          "Check your connection and retry.",
          "कनेक्शन जाँचें और फिर प्रयास करें।",
        ) + suffix;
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
  const [localError, setLocalError] = useState("");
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
          setLocalError("");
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
        onPress={() => {
          if (message.trim() && hasPrivateContactInfo(message)) {
            setLocalError(
              t(
                "संदेशातून फोन, ईमेल, लिंक व ओळख क्रमांक काढा.",
                "Remove contact details, links and ID numbers from the message.",
                "संदेश से संपर्क जानकारी, लिंक और पहचान संख्या हटाएँ।",
              ),
            );
            return;
          }
          setLocalError("");
          void operation.run(person.id, () =>
            client.requestIntroduction(
              person.id,
              consent,
              person.role,
              message,
            ),
          );
        }}
      />
      <Button
        light
        disabled={operation.busy}
        title={t("रद्द करा", "Cancel", "रद्द करें")}
        onPress={() => {
          check(false);
          edit("");
          setLocalError("");
          setOpen(false);
        }}
      />
      <Feedback busy={false} error={localError || operation.errorFor(person.id)} />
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
  const otherName = row.other_profile?.display_name?.trim();
  const [draft, edit] = useState(() =>
    otherName
      ? t(
          `नमस्कार ${otherName}! आपली ओळख उद्यमसाथीवर झाली.`,
          `Hello ${otherName}, we connected through UdyamSaathi.`,
          `नमस्ते ${otherName}! हमारा परिचय उद्यमसाथी पर हुआ।`,
        )
      : t(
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
        const match = url.match(/^whatsapp:\/\/send\?phone=([1-9][0-9]{7,14})(?:&text=(.*))?$/);
        if (!match) {
          show("app");
          return;
        }
        const webUrl = `https://wa.me/${match[1]}${match[2] ? `?text=${match[2]}` : ""}`;
        try {
          await Linking.openURL(webUrl);
        } catch {
          show("app");
        }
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
  const statusColor =
    row.status === "ACCEPTED"
      ? "#11643B"
      : row.status === "PENDING"
        ? colors.primary
        : colors.muted;
  const { intro_id: id, other_profile: founder } = row;
  function act(action: () => Promise<unknown>) {
    void operation.run(id, action);
  }
  return (
    <View style={{ gap: 10 }}>
      <Text
        accessibilityLiveRegion="polite"
        style={{ color: statusColor, fontWeight: "700", fontSize: 16 }}
      >
        {status[row.status]}
      </Text>
      {incoming && !!(founder?.trade || founder?.city) && (
        <Text style={{ color: colors.heading, fontWeight: "600" }}>
          {[founder?.trade, founder?.city].filter(Boolean).join(" · ")}
        </Text>
      )}
      {!!row.created_at && (
        <Text style={{ color: colors.muted, fontSize: 14 }}>
          {t("विनंतीची तारीख", "Requested", "अनुरोध की तारीख")} ·{" "}
          {new Date(row.created_at * 1000).toLocaleString(
            t("mr-IN", "en-IN", "hi-IN"),
          )}
        </Text>
      )}
      {!!row.message && (
        <Text
          selectable
          style={{
            color: colors.text,
            fontSize: 16,
            backgroundColor: colors.background,
            padding: 12,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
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
  hasDetails: boolean;
  requests: Introduction[];
};
function NetworkAccount({ client }: { client: SessionClient }) {
  const t = useLabel();
  const errorText = useNetworkError();
  const [data, setData] = useState<Snapshot>();
  const [seen, setSeen] = useState<string[]>([]);
  const { profile, connect, set } = useFounder();
  const [failure, setFailure] = useState({ id: "", code: "", tag: "" });
  const [busy, wait] = useState(false);
  const generation = useRef(0);
  const locked = useRef(false);
  const founder = client.role === "founder";
  const [inbox, selectInbox] = useState<InboxFilter>("ALL");
  const allRequests = data?.requests ?? [];
  const pendingRows = allRequests.filter((row) => row.status === "PENDING");
  const acceptedRows = allRequests.filter((row) => row.status === "ACCEPTED");
  const pastRows = allRequests.filter((row) => isPastRequest(row.status));
  const incoming = allRequests.filter((row) =>
    matchesInboxFilter(row.status, inbox),
  );
  const inboxLabels: Record<InboxFilter, string> = {
    PENDING: t("प्रलंबित", "Pending", "लंबित"),
    ACCEPTED: t("स्वीकारले", "Accepted", "स्वीकृत"),
    RESPONDED: t("मागील", "Past", "पिछले"),
    ALL: t("सर्व", "All", "सभी"),
  };
  const inboxEmpty: Record<InboxFilter, string> = {
    PENDING: t(
      "सध्या कोणतीही प्रलंबित विनंती नाही.",
      "No pending requests right now.",
      "अभी कोई लंबित अनुरोध नहीं है।",
    ),
    ACCEPTED: t(
      "अद्याप कोणतीही ओळख स्वीकारलेली नाही.",
      "No accepted connections yet.",
      "अभी कोई स्वीकृत संपर्क नहीं है।",
    ),
    RESPONDED: t(
      "अद्याप कोणतीही मागील / बंद विनंती नाही.",
      "No declined or past requests yet.",
      "अभी कोई अस्वीकृत या पुराना अनुरोध नहीं है।",
    ),
    ALL: t("अजून विनंत्या नाहीत.", "No requests yet.", "अभी कोई अनुरोध नहीं है।"),
  };
  const run = useCallback(
    async (id = "", action?: () => Promise<unknown>) => {
      if (locked.current) return;
      locked.current = true;
      const epoch = ++generation.current;
      wait(true);
      setFailure({ id: "", code: "", tag: "" });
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
            ? client
                .browseNetwork()
                .then((d) => ({ ...d, hasDetails: true }))
            : client
                .myNetworkProfile()
                .then((p) => ({
                  profiles: [] as NetworkProfile[],
                  enabled: p.opted_in,
                  hasDetails: !!p.details,
                })),
        ]);
        if (epoch === generation.current) setData({ ...directory, requests });
      } catch (error) {
        if (epoch !== generation.current) return;
        const code = error instanceof Error ? error.message : "NETWORK";
        const tag = formatErrorTag(error);
        const clear =
          submitted ||
          !id ||
          code === "UNAUTHENTICATED" ||
          code === "STALE" ||
          code === "FORBIDDEN";
        if (clear) setData(undefined);
        setFailure({ id: clear ? "" : id, code, tag });
      } finally {
        if (epoch === generation.current) {
          locked.current = false;
          wait(false);
        }
      }
    },
    [client, founder],
  );
  const silentRefresh = useCallback(() => {
    if (locked.current) return;
    const epoch = generation.current;
    Promise.all([
      client.requests(),
      founder
        ? client.browseNetwork().then((d) => ({ ...d, hasDetails: true }))
        : client.myNetworkProfile().then((p) => ({
            profiles: [] as NetworkProfile[],
            enabled: p.opted_in,
            hasDetails: !!p.details,
          })),
    ])
      .then(([requests, directory]) => {
        if (epoch === generation.current && !locked.current) {
          setData({ ...directory, requests });
        }
      })
      .catch(() => {
        /* Keep current view on background refresh errors. */
      });
  }, [client, founder]);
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
    errorFor: (id) => (failure.id === id ? errorText(failure.code, failure.tag) : ""),
  };
  const profiles = data ? withRequestStatus(data.profiles, data.requests) : [];
  const history = data ? connectionHistory(data.profiles, data.requests) : [];
  function renderRequestCard(row: Introduction) {
    return (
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
    );
  }
  function renderGroup(label: string, rows: Introduction[]) {
    if (!rows.length) return null;
    return (
      <View key={label} style={{ gap: 14 }}>
        <Text
          accessibilityRole="header"
          style={{
            fontSize: 18,
            fontWeight: "700",
            color: colors.heading,
            paddingHorizontal: 4,
          }}
        >
          {label} · {rows.length}
        </Text>
        {rows.map(renderRequestCard)}
      </View>
    );
  }
  return (
    <Page>
      <Card
        title={
          founder
            ? t("व्यवसाय ओळखी", "Network", "व्यापार संपर्क")
            : t("आलेल्या विनंत्या", "Incoming Requests", "प्राप्त अनुरोध")
        }
      >
        <Text style={{ color: colors.muted }}>
          {t(
            "संपर्क तपशील शेअर करण्यासाठी दोघांची संमती आवश्यक आहे.",
            "Both people must consent before sharing contact details.",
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
        {!founder && data && pendingRows.length > 0 && (
          <View
            accessibilityLiveRegion="polite"
            style={{
              backgroundColor: colors.secondary,
              padding: 12,
              borderRadius: 12,
              borderWidth: 1,
              borderColor: colors.primary,
            }}
          >
            <Text style={{ color: colors.heading, fontWeight: "700", fontSize: 16 }}>
              {t(
                `${pendingRows.length} नवीन विनंती तुमच्या उत्तराची वाट पाहत आहे.`,
                `${pendingRows.length} pending request${pendingRows.length === 1 ? "" : "s"} waiting for your response.`,
                `${pendingRows.length} लंबित अनुरोध आपके जवाब का इंतज़ार कर रहे हैं।`,
              )}
            </Text>
          </View>
        )}
        {!founder && data && !data.hasDetails && (
          <View style={{ gap: 8 }}>
            <Text style={{ color: colors.primary, fontWeight: "600" }}>
              {t(
                "उद्योजकांना दिसण्यासाठी आधी तुमचे प्रोफाइल पूर्ण करा.",
                "Complete your profile so founders can find you and send requests.",
                "उद्यमियों को दिखने के लिए पहले अपनी प्रोफ़ाइल पूरी करें।",
              )}
            </Text>
            <Button
              title={t("प्रोफाइल पूर्ण करा", "Complete profile", "प्रोफ़ाइल पूरी करें")}
              onPress={() => router.push("/capital")}
            />
          </View>
        )}
        {!founder && data && data.hasDetails && !data.enabled && (
          <View style={{ gap: 8 }}>
            <Text style={{ color: colors.primary, fontWeight: "600" }}>
              {t(
                "तुमचे प्रोफाइल सध्या यादीतून लपवलेले आहे.",
                "Your profile is currently hidden from founders.",
                "आपकी प्रोफ़ाइल अभी उद्यमियों से छिपी है।",
              )}
            </Text>
            <Button
              light
              title={t("प्रोफाइल सेटिंग्ज उघडा", "Open profile settings", "प्रोफ़ाइल सेटिंग्स खोलें")}
              onPress={() => router.push("/capital")}
            />
          </View>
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
          error={failure.id === "" ? errorText(failure.code, failure.tag) : ""}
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
            {(["ALL", "PENDING", "ACCEPTED", "RESPONDED"] as const).map(
              (key) => (
                <Button
                  key={key}
                  disabled={busy}
                  light={inbox !== key}
                  title={
                    inboxLabels[key] +
                    " · " +
                    allRequests.filter((row) =>
                      matchesInboxFilter(row.status, key),
                    ).length
                  }
                  onPress={() => selectInbox(key)}
                />
              ),
            )}
          </View>
        )}
        {!founder && data && !incoming.length && (
          <Text>{inboxEmpty[inbox]}</Text>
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
        (inbox === "ALL" ? (
          <>
            {renderGroup(
              t("तुमच्या उत्तराची प्रतीक्षा (प्रलंबित)", "Needs response (Pending)", "जवाब की प्रतीक्षा (लंबित)"),
              pendingRows,
            )}
            {renderGroup(
              t("स्वीकारलेल्या ओळखी", "Active connections (Accepted)", "स्वीकृत संपर्क"),
              acceptedRows,
            )}
            {renderGroup(
              t("मागील / बंद विनंत्या", "Already responded & past", "पुराने / बंद अनुरोध"),
              pastRows,
            )}
          </>
        ) : (
          incoming.map(renderRequestCard)
        ))}
      {data && (
        <Notifications
          client={client}
          seen={seen}
          setSeen={setSeen}
          requests={allRequests}
          onNewActivity={silentRefresh}
        />
      )}
    </Page>
  );
}

export default function Network() {
  const { client } = useFounder();
  return client ? (
    <NetworkAccount key={client.username} client={client} />
  ) : null;
}
