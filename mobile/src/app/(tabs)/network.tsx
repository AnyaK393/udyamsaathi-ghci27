import { useCallback, useRef, useState } from "react";
import { Linking, Pressable, Text, View } from "react-native";
import { Tabs, useFocusEffect } from "expo-router";
import { useFounder } from "../../Founder";
import { Card, Page, green, useLabel } from "../../ui";
import {
  demoDirectory,
  whatsappDraft,
  type NetworkProfile,
  type SessionClient,
} from "../../services/api";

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
    "new" | "pending" | "accepted" | "declined"
  >(person.status ?? "new");
  const [busy, wait] = useState(false);
  const [failed, fail] = useState(false);
  const locked = useRef(false);
  const supplier = person.role === "supplier";
  const alias =
    (supplier ? t("पुरवठादार", "Supplier") : t("मार्गदर्शक", "Mentor")) +
    " · " +
    String(number).padStart(2, "0");
  const draft = supplier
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
      if (approved)
        await Linking.openURL(whatsappDraft(draft, consent, approved));
      else
        setStatus(
          client
            ? await client.requestIntroduction(person.id, consent)
            : "accepted",
        );
    } catch {
      fail(true);
    } finally {
      locked.current = false;
      wait(false);
    }
  }
  return (
    <Card title={alias}>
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
              <Text>
                {t(
                  "WhatsApp मध्ये तुम्ही प्राप्तकर्ता निवडा. संदेश आपोआप पाठवला जाणार नाही.",
                  "Choose a recipient in WhatsApp. Nothing sends automatically.",
                )}
              </Text>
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
            disabled={!consent || busy}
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
    </Card>
  );
}

export default function Network() {
  const t = useLabel();
  const [retry, reload] = useState(0);
  return (
    <>
      <Tabs.Screen options={{ title: t("ओळखी", "Network") }} />
      <Directory key={retry} refresh={() => reload((n) => n + 1)} />
    </>
  );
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
        client
          .directory()
          .then((data) => {
            if (active) show(data);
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
