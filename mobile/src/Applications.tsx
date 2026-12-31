import { useCallback, useContext, useRef, useState } from "react";
import { Linking, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { Button, Card, colors, Language, useLabel } from "./ui";
import type { SessionClient } from "./services/api";
import type { CatalogScheme } from "./services/schemeCatalog";
import {
  launchPortal,
  portalFor,
  readTracker,
  statuses,
  type Status,
  type Tracker,
} from "./services/applications";

export function useApplications(client: SessionClient) {
  const [data, setData] = useState<Tracker>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0);
  const request = useRef(0);
  const writing = useRef(false);
  const reload = useCallback(async () => {
    if (writing.current) return;
    const id = ++request.current;
    setFailed(false);
    try {
      const fresh = readTracker(await client.applications());
      if (id === request.current) {
        setData(fresh);
        setCheckedAt(Date.now());
      }
    } catch {
      if (id === request.current) setFailed(true);
    }
  }, [client]);
  useFocusEffect(
    useCallback(() => {
      void reload();
      return () => {
        request.current++;
      };
    }, [reload]),
  );

  async function update(scheme: string, status: Status, revision: number, handoff: boolean) {
    if (writing.current) return false;
    writing.current = true;
    request.current++;
    setBusy(true);
    try {
      const next = readTracker(await client.updateApplication(scheme, status, revision, handoff));
      const item = next.applications.find((r) => r.scheme_id === scheme);
      if (!item || item.revision !== revision + 1) throw Error("PROGRESS");
      setData(next);
      setCheckedAt(Date.now());
      setFailed(false);
      return true;
    } catch {
      return false;
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }
  return { data, busy, failed, reload, update, checkedAt };
}
type Store = ReturnType<typeof useApplications>;

export function ApplicationNotice() {
  const t = useLabel();
  return (
    <Text style={{ color: colors.heading, fontWeight: "600" }}>
      {t(
        "स्थिती तुम्ही नोंदवता. सरकारी पोर्टलशी थेट समक्रमण नाही.",
        "You report these statuses. No live government sync.",
        "स्थिति आप दर्ज करते हैं। सरकारी पोर्टल से लाइव सिंक नहीं होता।",
      )}
    </Text>
  );
}

export function ApplicationActions({
  row,
  store,
  tracking = false,
  details = false,
}: {
  row: CatalogScheme;
  store: Store;
  tracking?: boolean;
  details?: boolean;
}) {
  const t = useLabel(),
    { code } = useContext(Language);
  const [panel, select] = useState<"edit" | "portal" | null>(null);
  const [draft, pick] = useState<Status>("saved");
  const [error, fail] = useState("");
  const [opening, setOpening] = useState(false);
  const lock = useRef(false);
  const { data, failed, busy, checkedAt } = store;
  if (!data || failed) return null;
  const saved = data.applications.find((item) => item.scheme_id === row.id);
  const url = portalFor(data, row.id, checkedAt);
  const disabled = busy || opening;
  const labels: Record<Status, string> = {
    saved: t("जतन केले", "Saved", "सहेजा गया"),
    preparing: t("तयारी सुरू", "Preparing", "तैयारी जारी"),
    opened_portal: t("पोर्टल उघडले", "Opened portal", "पोर्टल खोला"),
    submitted: t("अर्ज केला", "Submitted", "आवेदन जमा किया"),
    approved: t("मंजूर", "Approved", "स्वीकृत"),
    rejected: t("नामंजूर", "Rejected", "अस्वीकृत"),
  };
  const date = (n: number) =>
    new Date(n).toLocaleString(code + "-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  const cancel = t("रद्द करा", "Cancel", "रद्द करें");
  async function commit(status: Status, launch = false) {
    if (lock.current || !data) return;
    lock.current = true;
    fail("");
    setOpening(true);
    try {
      if (launch) await launchPortal(data, row.id, (url) => Linking.openURL(url));
      const ok = await store.update(row.id, status, saved?.revision ?? 0, launch);
      if (!ok) {
        fail(
          launch
            ? t(
                "पोर्टल उघडले पण स्थिती जतन झाली नाही.",
                "Portal opened, but progress was not saved.",
                "पोर्टल खुला लेकिन स्थिति सहेजी नहीं गई।",
              )
            : t(
                "बदल जतन झाला नाही. पुन्हा लोड करा.",
                "Change not saved. Reload and try again.",
                "बदलाव सहेजा नहीं गया। फिर लोड करें।",
              ),
        );
      }
    } catch {
      fail(
        t(
          "पोर्टल उघडले नाही. स्थिती बदलली नाही.",
          "Could not open the portal. Progress unchanged.",
          "पोर्टल नहीं खुला। स्थिति नहीं बदली।",
        ),
      );
    } finally {
      select(null);
      lock.current = false;
      setOpening(false);
    }
  }
  return (
    <View style={{ gap: 10 }}>
      {saved ? (
        <>
          <Text style={{ fontWeight: "700", color: colors.heading }}>
            {t("तुमची नोंद", "Your record", "आपका रिकॉर्ड")} · {labels[saved.status]}
          </Text>
          {tracking && (
            <>
              <Text>
                {t("जतन केले", "Saved", "सहेजा गया")} · {date(saved.created_at)}
              </Text>
              {saved.opened_at !== null && (
                <Text>
                  {labels.opened_portal} · {date(saved.opened_at)}
                </Text>
              )}
              <Text>
                {t("शेवटचा बदल", "Last updated", "आखिरी बदलाव")} · {date(saved.updated_at)}
              </Text>
              {!panel && (
                <Button
                  light
                  disabled={disabled}
                  title={t("स्थिती बदला", "Update status", "स्थिति बदलें")}
                  onPress={() => {
                    pick(saved.status);
                    select("edit");
                  }}
                />
              )}
            </>
          )}
        </>
      ) : (
        !panel && (
          <Button
            disabled={disabled}
            title={t("योजना जतन करा", "Save scheme", "योजना सहेजें")}
            onPress={() => commit("saved")}
          />
        )
      )}
      {panel === "edit" && saved && (
        <>
          <ApplicationNotice />
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {statuses
              .filter((s) => s !== "opened_portal" || !!url)
              .map((s) => (
                <Button
                  key={s}
                  disabled={disabled}
                  light={draft !== s}
                  title={labels[s]}
                  onPress={() => pick(s)}
                />
              ))}
          </View>
          <Button
            disabled={disabled || draft === saved.status}
            title={t("स्थिती जतन करा", "Save status", "स्थिति सहेजें")}
            onPress={() => commit(draft)}
          />
        </>
      )}
      {(tracking || details) &&
        !panel &&
        (url ? (
          <Button
            light
            disabled={disabled}
            title={t("अधिकृत पोर्टलवर जा", "Open official portal", "आधिकारिक पोर्टल खोलें") + " ↗"}
            onPress={() => select("portal")}
          />
        ) : (
          <Text>
            {row.id === "MH_LIDCOM"
              ? t(
                  "अर्जासाठी जिल्हा लिडकॉम कार्यालयाशी संपर्क साधा.",
                  "Contact the district LIDCOM office to apply.",
                  "आवेदन के लिए ज़िला लिडकॉम कार्यालय से संपर्क करें।",
                )
              : t(
                  "अर्जाची लिंक पडताळणे बाकी आहे.",
                  "Application link needs verification.",
                  "आवेदन लिंक का सत्यापन बाकी है।",
                )}
          </Text>
        ))}
      {panel === "portal" && url && (
        <>
          <Text selectable style={{ fontWeight: "700", color: colors.heading }}>
            {url}
          </Text>
          <Text>
            {t(
              "बाहेरील संकेतस्थळ उघडेल. अॅप कोणतीही वैयक्तिक माहिती किंवा कागदपत्रे पाठवणार नाही. अर्ज आपोआप जमा होणार नाही.",
              "This opens an external site. The app sends no personal information or documents and does not submit an application.",
              "बाहरी वेबसाइट खुलेगी। ऐप निजी जानकारी या दस्तावेज़ नहीं भेजता और आवेदन जमा नहीं करता।",
            )}
          </Text>
          {row.id === "PM_VISHWAKARMA" && (
            <Text>
              {t(
                "नोंदणीसाठी सेवा केंद्राशी संपर्क करा.",
                "Registration requires a Common Service Centre.",
                "पंजीकरण के लिए जन सेवा केंद्र से संपर्क करें।",
              )}
            </Text>
          )}
          <Text>
            {t(
              "पोर्टल उघडल्याची नोंद माझ्या अर्जांमध्ये होईल.",
              "The visit will be recorded in My applications.",
              "पोर्टल खोलने की जानकारी मेरे आवेदन में दर्ज होगी।",
            )}
          </Text>
          <Button
            disabled={disabled}
            title={t("ब्राउझरमध्ये उघडा", "Continue to browser", "ब्राउज़र में खोलें")}
            onPress={() => commit("opened_portal", true)}
          />
        </>
      )}
      {panel && <Button light disabled={disabled} title={cancel} onPress={() => select(null)} />}
      {!!error && (
        <>
          <Text accessibilityRole="alert" style={{ color: colors.error }}>
            {error}
          </Text>
          <Button
            light
            title={t("पुन्हा लोड करा", "Reload", "फिर लोड करें")}
            onPress={() => {
              fail("");
              void store.reload();
            }}
          />
        </>
      )}
    </View>
  );
}

export function MyApplications({
  store,
  rows,
  browse,
}: {
  store: Store;
  rows: CatalogScheme[];
  browse: () => void;
}) {
  const { code } = useContext(Language),
    t = useLabel();
  if (!store.data || store.failed) return null;
  const items = store.data.applications;
  return (
    <>
      <ApplicationNotice />
      {!items.length && (
        <Card title={t("अजून अर्ज नाहीत", "No applications yet", "अभी कोई आवेदन नहीं")}>
          <Button light title={t("योजना पहा", "Browse schemes", "योजनाएँ देखें")} onPress={browse} />
        </Card>
      )}
      {items.map((item) => {
        const row = rows.find((s) => s.id === item.scheme_id);
        return row ? (
          <Card key={row.id} title={row.name[code]}>
            <Text>{row.limit[code]}</Text>
            <ApplicationActions tracking row={row} store={store} />
          </Card>
        ) : null;
      })}
    </>
  );
}
