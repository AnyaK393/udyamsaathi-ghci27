import { useEffect, useState } from "react";
import { Alert, Linking, Platform, Text, TextInput, View } from "react-native";
import DeviceChecks from "../../DeviceChecks";
import { useFounder } from "../../Founder";
import { Button, Page, Card, Feedback, green, useLabel } from "../../ui";
import type {
  DocumentKind,
  Scan,
  SessionClient,
  Fields,
  ChecklistItem,
} from "../../services/api";
import { display, parseField } from "../../services/facts";
import { capture, showPack } from "../../services/documentFiles";

export default function Documents() {
  const { client, profile } = useFounder();
  const t = useLabel();
  return (
    <Page>
      {client && profile?.mode === "live" && Platform.OS !== "web" ? (
        <Workspace
          key={profile.founder_id}
          client={client}
          revision={profile.profile_revision}
        />
      ) : (
        <>
          <Card title={t("माझी कागदपत्रे", "My documents")}>
            <Text>
              {t(
                "फोनवर थेट सर्व्हरशी जोडून लॉग इन करा.",
                "Sign in on a phone connected to the live demo server.",
              )}
            </Text>
          </Card>
          <DeviceChecks />
        </>
      )}
    </Page>
  );
}

function Workspace({
  client,
  revision,
}: {
  client: SessionClient;
  revision: number;
}) {
  const t = useLabel();
  const names = {
    aadhaar: t("आधार", "Aadhaar"),
    pan: t("पॅन", "PAN"),
    utility: t("वीज बिल", "Utility bill"),
    quotation: t("दरपत्रक", "Quotation"),
  };
  const kinds = Object.keys(names) as DocumentKind[];
  const [kind, select] = useState<DocumentKind>("aadhaar");
  const [rows, setRows] = useState<Scan[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [review, setReview] = useState<Scan>();
  const [value, edit] = useState("");
  const [detail, setDetail] = useState("");
  const [busy, wait] = useState(true);
  const [error, setError] = useState("");
  const failed = t(
    "नेटवर्क व लॉग इन तपासा. स्पष्ट नमुना वापरा.",
    "Check connection and login. Use a clear DEMO sample.",
  );
  const [loadFailed, setLoadFailed] = useState(false);
  useEffect(() => {
    let active = true;
    Promise.all([client.documents(), client.checklist()])
      .then(([data, items]) => {
        if (active) { setRows(data); setChecklist(items); }
      })
      .catch(() => {
        if (active) setLoadFailed(true);
      })
      .finally(() => {
        if (active) wait(false);
      });
    return () => {
      active = false;
    };
  }, [client]);
  async function run(action: () => Promise<void>) {
    wait(true);
    setLoadFailed(false);
    setError("");
    try {
      await action();
    } catch (e) {
      const code = e instanceof Error ? e.message : "";
      setError(
        code === "STALE"
          ? t(
              "माहिती बदलली. पुन्हा लॉग इन करा.",
              "Data changed. Sign in again to refresh.",
            )
          : code === "CAMERA"
            ? t("कॅमेरा परवानगी द्या.", "Enable camera permission in Settings.")
            : failed,
      );
    } finally {
      wait(false);
    }
  }
  function resume(row: Scan) {
    select(row.document_type);
    setReview(row);
    setError("");
    const f = row.fields;
    const digits = String(f.masked_reference).match(
      /^(?:XXXX XXXX (\d{4})|XXXXX(\d{4})X)$/,
    );
    edit(
      row.document_type === "quotation"
        ? display("amount_paise", f.amount_paise)
        : digits?.[1] || digits?.[2] || "",
    );
    setDetail(String(f.supplier_name ?? f.coarse_location ?? ""));
  }
  function pick(camera: boolean) {
    Alert.alert(
      names[kind],
      t(
        "फक्त कृत्रिम DEMO नमुना पाठवा. खरी कागदपत्रे वापरू नका.",
        "Upload a synthetic DEMO sample only. Never select real documents.",
      ),
      [
        { text: t("रद्द", "Cancel"), style: "cancel" },
        {
          text: t("नमुना वापरा", "Use demo sample"),
          onPress: () =>
            run(async () => {
              const row = await capture(client, kind, camera);
              if (row) {
                setRows((old) => [...old, row]);
                resume(row);
              }
            }),
        },
      ],
    );
  }
  const id = kind === "aadhaar" || kind === "pan";
  const quote = kind === "quotation";
  const digits = value.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406));
  const suffix = /^\d{4}$/.test(digits) ? digits : "____";
  const mask =
    kind === "aadhaar"
      ? "XXXX XXXX " + suffix
      : kind === "pan"
        ? "XXXXX" + suffix + "X"
        : quote
          ? "QUOTE DEMO"
          : "UTILITY DEMO";
  const amount = parseField("amount_paise", value);
  const valid = id
    ? suffix !== "____"
    : !/[\p{N}@]/u.test(detail) &&
      (!quote || (typeof amount === "number" && amount <= 10000000000));
  async function confirm() {
    if (!review || !valid) return;
    const fields: Fields = { masked_reference: mask };
    if (quote && amount !== null) fields.amount_paise = amount;
    if (!id && detail.trim())
      fields[quote ? "supplier_name" : "coarse_location"] = detail.trim();
    await client.confirmDocument(review, fields);
    setRows((old) =>
      old.map((r) =>
        r.scan_id === review.scan_id
          ? { ...review, confirmation_state: "confirmed", fields }
          : r,
      ),
    );
    setReview(undefined);
  }
  function input(label: string, numeric: boolean) {
    return (
      <View style={{ gap: 6 }}>
        <Text>{label}</Text>
        <TextInput
          accessibilityLabel={label}
          editable={!busy}
          value={numeric ? value : detail}
          onChangeText={numeric ? edit : setDetail}
          maxLength={numeric ? (id ? 4 : 12) : 100}
          keyboardType={
            numeric ? (id ? "number-pad" : "decimal-pad") : "default"
          }
          style={{
            borderWidth: 1,
            borderColor: green,
            borderRadius: 10,
            minHeight: 50,
            padding: 12,
            color: green,
            fontSize: 18,
          }}
        />
      </View>
    );
  }
  function pdf(open: boolean) {
    return run(async () => {
      const bytes = await client.readinessPack(revision);
      try {
        await showPack(bytes, open);
      } catch {
        setError(
          t(
            "PDF उघडता आला नाही. शेअर पर्याय तपासा.",
            "Cannot open PDF. Check viewer or sharing options.",
          ),
        );
      }
    });
  }
  return (
    <>
      {review ? (
        <Card title={names[kind] + " · " + t("तपासा", "Review")}>
          <Text>
            {t(
              "नमुना वाचून चुका दुरुस्त करा. पूर्ण ओळख क्रमांक देऊ नका.",
              "Compare with the sample and correct errors. Never enter a full ID.",
            )}
          </Text>
          <Text style={{ fontWeight: "700", fontSize: 20, color: green }}>
            {mask}
          </Text>
          {id && input(t("फक्त चार अंक", "Four visible digits only"), true)}
          {quote && input(t("रक्कम ₹", "Quote amount ₹"), true)}
          {!id &&
            input(
              quote
                ? t("पुरवठादार (ऐच्छिक)", "Supplier alias (optional)")
                : t("शहर (ऐच्छिक)", "City (optional)"),
              false,
            )}
          {!valid && (
            <Text>
              {t(
                "मूल्य तपासा. नावात अंक किंवा @ नको.",
                "Check the value. Names cannot contain digits or @.",
              )}
            </Text>
          )}
          <Button
            disabled={busy || !valid}
            title={t("तपासून पुष्टी करा", "Confirm reviewed fields")}
            onPress={() => run(confirm)}
          />
          <Button
            disabled={busy}
            light
            title={t("नंतर तपासा", "Review later")}
            onPress={() => setReview(undefined)}
          />
        </Card>
      ) : (
        <Card title={t("नमुना स्कॅन करा", "Scan a sample")}>
          <Text>
            {t(
              "फक्त कृत्रिम नमुने · स्थानिक OCR · अधिकृत KYC नाही",
              "Synthetic samples only · Local OCR · No official KYC",
            )}
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {kinds.map((k) => (
              <Button
                key={k}
                light={kind !== k}
                disabled={busy}
                title={names[k]}
                onPress={() => select(k)}
              />
            ))}
          </View>
          <Button
            disabled={busy}
            title={t("फोटो घ्या", "Take photo")}
            onPress={() => pick(true)}
          />
          <Button
            light
            disabled={busy}
            title={t("चित्र निवडा", "Choose image")}
            onPress={() => pick(false)}
          />
        </Card>
      )}
      <Feedback busy={busy} error={loadFailed ? failed : error} />
      <Card title={t("व्यवसायाची तयारी", "Business readiness checklist")}>
        {checklist.map(item => <View key={item.title} style={{ gap: 6 }}>
          <Text style={{ fontWeight: "700", color: green }}>{item.title}</Text>
          <Text>{item.why}</Text>
          <Button light title={t("अधिकृत दुवा उघडा", "Open official source")} onPress={() => Linking.openURL(item.url).catch(() => setError(t("दुवा उघडला नाही.", "Could not open source.")))} />
        </View>)}
      </Card>
      <Card title={t("नमुना तपासणी यादी", "Demo checklist")}>
        {kinds.map((k) => {
          const group = rows.filter((r) => r.document_type === k);
          return (
            <View key={k} style={{ gap: 6 }}>
              <Text style={{ fontWeight: "700", color: green }}>
                {names[k]}
              </Text>
              {!group.length && <Text>{t("स्कॅन बाकी", "No scan yet")}</Text>}
              {group.map((row, i) =>
                row.confirmation_state === "confirmed" ? (
                  <Text key={row.scan_id}>
                    {t("पुष्टी केली", "Confirmed")} · {row.fields.masked_reference}
                    {typeof row.fields.amount_paise === "number"
                      ? " · ₹" + row.fields.amount_paise / 100
                      : ""}
                  </Text>
                ) : (
                  <Button
                    key={row.scan_id}
                    disabled={busy || !!review}
                    light
                    title={t("तपासणी बाकी", "Review pending") + " #" + (i + 1)}
                    onPress={() => resume(row)}
                  />
                ),
              )}
            </View>
          );
        })}
        <Button
          light
          disabled={busy}
          title={t("यादी पुन्हा मिळवा", "Refresh list")}
          onPress={() => run(async () => { const [documents, items] = await Promise.all([client.documents(), client.checklist()]); setRows(documents); setChecklist(items); })}
        />
      </Card>
      <Card title={t("तयारी अहवाल", "Readiness pack")}>
        <Text>
          {t(
            "फक्त पुष्टी केलेली माहिती. शेअर करण्यापूर्वी मसुदा तपासा.",
            "Confirmed data only. Review the draft before sharing.",
          )}
        </Text>
        {Platform.OS === "android" && (
          <Button
            disabled={busy || !!review}
            title={t("PDF उघडा", "Open PDF")}
            onPress={() => pdf(true)}
          />
        )}
        <Button
          disabled={busy || !!review}
          title={t("PDF जतन / शेअर करा", "Save / share PDF")}
          onPress={() => pdf(false)}
        />
      </Card>
    </>
  );
}
