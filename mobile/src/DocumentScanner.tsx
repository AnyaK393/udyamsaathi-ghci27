import { useEffect, useRef, useState } from "react";
import { Alert, Image, Platform, Text, TextInput, View } from "react-native";
import { Button, Card, colors, Feedback, useLabel } from "./ui";
import { formatErrorTag, type Scan, type SessionClient } from "./services/api";
import {
  pickDocumentImage,
  removeCopy,
  uploadDocumentImage,
  type PreviewImage,
} from "./services/documentFiles";
import {
  buildIdentityPayload,
  draftFromScan,
  scanErrorKey,
  type IdentityDraft,
  type IdentityKind,
} from "./services/documentReview";

const identityKinds: IdentityKind[] = ["aadhaar", "pan"];
const emptyDraft: IdentityDraft = { last4: "", name: "", date_of_birth: "", address: "" };

const inputStyle = {
  minHeight: 48,
  borderWidth: 1,
  borderColor: colors.border,
  backgroundColor: "#FFFFFF",
  borderRadius: 12,
  paddingHorizontal: 12,
  paddingVertical: 10,
  fontSize: 16,
  color: colors.text,
};

export function DocumentScanner({
  client,
  onRecordsChanged,
}: {
  client: SessionClient;
  onRecordsChanged: () => void;
}) {
  const t = useLabel();
  const [kind, setKind] = useState<IdentityKind>("aadhaar");
  const [preview, setPreview] = useState<PreviewImage | null>(null);
  const [records, setRecords] = useState<Scan[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [review, setReview] = useState<Scan | null>(null);
  const [draft, setDraft] = useState<IdentityDraft>(emptyDraft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const previewRef = useRef<PreviewImage | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    previewRef.current = preview;
  }, [preview]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (previewRef.current?.uri) removeCopy(previewRef.current.uri);
    };
  }, []);

  useEffect(() => {
    let active = true;
    client.documents()
      .then((rows) => {
        if (active) {
          setRecords(rows.filter((row) => row.document_type === "aadhaar" || row.document_type === "pan"));
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            t(
              "जतन केलेल्या नोंदी लोड झाल्या नाहीत.",
              "Could not load saved document records.",
              "सहेजे गए दस्तावेज़ रिकॉर्ड लोड नहीं हुए।",
            ) + ` (${formatErrorTag(err)})`,
          );
        }
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Load saved records when the session client changes.
  }, [client]);

  const kindLabel = (value: IdentityKind) =>
    value === "aadhaar"
      ? t("आधार", "Aadhaar", "आधार")
      : t("पॅन", "PAN", "पैन");

  const fieldLabel = (field: string) => {
    switch (field) {
      case "name":
        return t("नाव", "Name", "नाम");
      case "date_of_birth":
        return t("जन्म तारीख", "Date of birth", "जन्म तिथि");
      case "address":
        return t("पत्ता", "Address", "पता");
      case "masked_reference":
        return t("शेवटचे ४ अंक", "Last 4 digits", "आखिरी 4 अंक");
      default:
        return field;
    }
  };

  function friendlyError(err: unknown) {
    const key = scanErrorKey(err);
    const base =
      key === "CAMERA"
        ? t("कॅमेरा परवानगी सेटिंग्जमध्ये सुरू करा.", "Enable camera permission in Settings.", "सेटिंग्स में कैमरा अनुमति चालू करें।")
        : key === "GALLERY"
          ? t("गॅलरी परवानगी सेटिंग्जमध्ये सुरू करा.", "Enable photo library permission in Settings.", "सेटिंग्स में फ़ोटो लाइब्रेरी अनुमति चालू करें।")
          : key === "UNREADABLE_IMAGE"
            ? t("चित्र अस्पष्ट आहे. चांगल्या प्रकाशात पुन्हा स्पष्ट फोटो घ्या.", "Image is blurry or unreadable. Retake a clear photo in good light.", "छवि धुंधली या अपठनीय है। अच्छी रोशनी में साफ़ फ़ोटो दोबारा लें।")
            : key === "WRONG_DOCUMENT_TYPE"
              ? t("निवडलेला कागदपत्र प्रकार आणि चित्र जुळत नाही. योग्य प्रकार निवडा किंवा दुसरे चित्र घ्या.", "Selected document type does not match this image. Choose the right type or retake.", "चुना गया दस्तावेज़ प्रकार इस छवि से मेल नहीं खाता। सही प्रकार चुनें या दोबारा फ़ोटो लें।")
              : key === "UNMARKED_SAMPLE"
                ? t("फक्त DEMO, SAMPLE, SYNTHETIC किंवा SPECIMEN लिहिलेला काल्पनिक नमुना वापरा.", "Use a fictional specimen clearly marked DEMO, SAMPLE, SYNTHETIC, or SPECIMEN.", "केवल DEMO, SAMPLE, SYNTHETIC या SPECIMEN लिखा काल्पनिक नमूना उपयोग करें।")
                : key === "OCR_TIMEOUT"
                  ? t("स्कॅनला खूप वेळ लागला. चित्र क्रॉप करून पुन्हा प्रयत्न करा.", "Scan timed out. Retry with a clearer cropped image.", "स्कैन का समय समाप्त हुआ। साफ़ क्रॉप की गई छवि के साथ दोबारा कोशिश करें।")
                  : key === "OCR_UNAVAILABLE"
                    ? t("OCR सेवा सध्या उपलब्ध नाही. पुन्हा प्रयत्न करा.", "OCR service is currently unavailable. Please retry.", "OCR सेवा अभी उपलब्ध नहीं है। कृपया दोबारा कोशिश करें।")
                    : key === "UPLOAD_TOO_LARGE"
                      ? t("चित्र खूप मोठे आहे (५ MB पेक्षा लहान वापरा).", "Image is too large (use under 5 MB).", "छवि बहुत बड़ी है (5 MB से छोटी चुनें)।")
                      : key === "INVALID_UPLOAD"
                        ? t("फक्त वैध JPEG किंवा PNG नमुना वापरा.", "Use a valid JPEG or PNG specimen image.", "केवल मान्य JPEG या PNG नमूना छवि चुनें।")
                        : key === "STALE"
                          ? t("नोंद बदलली आहे. यादी पुन्हा लोड करा.", "Record changed. Reload and try again.", "रिकॉर्ड बदल गया है। सूची फिर लोड करें।")
                          : t("स्कॅन पूर्ण झाले नाही. नेटवर्क तपासून पुन्हा प्रयत्न करा.", "Could not complete scan. Check connection and retry.", "स्कैन पूरा नहीं हुआ। नेटवर्क जाँचकर दोबारा कोशिश करें।");
    return key === "GENERIC" ? `${base} (${formatErrorTag(err)})` : base;
  }

  function clearPreview() {
    if (preview?.uri) removeCopy(preview.uri);
    setPreview(null);
  }

  function selectKind(next: IdentityKind) {
    if (next !== kind) {
      clearPreview();
      setKind(next);
      setError("");
    }
  }

  function openReview(scan: Scan) {
    setKind(scan.document_type === "pan" ? "pan" : "aadhaar");
    setReview(scan);
    setDraft(draftFromScan(scan));
    setError("");
  }

  async function chooseImage(camera: boolean) {
    setError("");
    setBusy(true);
    try {
      clearPreview();
      const picked = await pickDocumentImage(camera);
      if (mountedRef.current && picked) {
        setPreview(picked);
      } else if (picked) {
        removeCopy(picked.uri);
      }
    } catch (err) {
      if (mountedRef.current) setError(friendlyError(err));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function runScan() {
    if (!preview) return;
    const uri = preview.uri;
    setPreview(null);
    setError("");
    setBusy(true);
    try {
      const scan = await uploadDocumentImage(client, kind, uri);
      if (!mountedRef.current) return;
      setRecords((old) => [scan, ...old.filter((row) => row.scan_id !== scan.scan_id)]);
      openReview(scan);
      onRecordsChanged();
    } catch (err) {
      if (mountedRef.current) setError(friendlyError(err));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function confirmReview() {
    if (!review) return;
    const reviewKind: IdentityKind = review.document_type === "pan" ? "pan" : "aadhaar";
    const built = buildIdentityPayload(reviewKind, draft);
    if (!built.ok) {
      const message =
        built.error === "LAST4"
          ? t("फक्त शेवटचे ४ अंक भरा (पूर्ण नंबर नाही).", "Enter only the last 4 digits (never the full number).", "केवल आखिरी 4 अंक भरें (पूरा नंबर नहीं)।")
          : built.error === "NAME"
            ? t("नावात अंक, @ किंवा पूर्ण ओळख क्रमांक नको.", "Name cannot contain digits, @, or ID numbers.", "नाम में अंक, @ या पहचान नंबर नहीं होने चाहिए।")
            : built.error === "DOB"
              ? t("जन्म तारीख DD/MM/YYYY किंवा फक्त YYYY अशी भरा.", "Use DD/MM/YYYY or YYYY for date of birth.", "जन्म तिथि DD/MM/YYYY या केवल YYYY प्रारूप में भरें।")
              : built.error === "SENSITIVE"
                ? t("पत्त्यामध्ये पूर्ण आधार, पॅन, फोन किंवा ईमेल टाकू नका.", "Do not put full Aadhaar, PAN, phone, or email in address.", "पते में पूरा आधार, पैन, फ़ोन या ईमेल न लिखें।")
                : t("पत्ता २५० अक्षरांपेक्षा लहान असावा.", "Address must be 250 characters or fewer.", "पता 250 अक्षरों से कम होना चाहिए।");
      setError(message);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const updated = await client.confirmDocument(review, built.fields);
      if (!mountedRef.current) return;
      setRecords((old) => old.map((row) => (row.scan_id === updated.scan_id ? updated : row)));
      setReview(null);
      setDraft(emptyDraft);
      onRecordsChanged();
    } catch (err) {
      if (mountedRef.current) setError(friendlyError(err));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  async function deleteRecord(scanId: string, closeReview = false) {
    setBusy(true);
    setError("");
    try {
      await client.deleteDocument(scanId);
      if (!mountedRef.current) return;
      setRecords((old) => old.filter((row) => row.scan_id !== scanId));
      if (closeReview || review?.scan_id === scanId) {
        setReview(null);
        setDraft(emptyDraft);
      }
      onRecordsChanged();
    } catch (err) {
      if (mountedRef.current) setError(friendlyError(err));
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  }

  function confirmDelete(scan: Scan) {
    Alert.alert(
      t("नोंद हटवायची का?", "Delete document record?", "दस्तावेज़ रिकॉर्ड हटाएँ?"),
      t(
        "ही जतन केलेली नोंद हटवली जाईल आणि तयारीची यादी पुन्हा मोजली जाईल.",
        "This removes the saved record and recalculates checklist readiness.",
        "यह सहेजा गया रिकॉर्ड हट जाएगा और तैयारी सूची फिर से गिनी जाएगी।",
      ),
      [
        { text: t("रद्द करा", "Cancel", "रद्द करें"), style: "cancel" },
        {
          text: t("हटवा", "Delete", "हटाएँ"),
          style: "destructive",
          onPress: () => deleteRecord(scan.scan_id),
        },
      ],
    );
  }

  const reviewKind: IdentityKind = review?.document_type === "pan" ? "pan" : "aadhaar";
  const maskedPreview = draft.last4.trim().replace(/\D/g, "").slice(0, 4);

  return (
    <>
      {review ? (
        <Card title={t("तपशील तपासा", "Review extracted details", "निकाले गए विवरण जाँचें")}>
          <Text style={{ fontWeight: "700", color: colors.heading }}>
            {kindLabel(reviewKind)}
          </Text>
          <Text>
            {t(
              "OCR पुष्टी ही शासकीय ओळख पडताळणी नाही. यामुळे तुमचे संस्थापक प्रोफाईल आपोआप बदलत नाही.",
              "Confirming OCR details is not government identity verification and does not overwrite your founder profile.",
              "OCR पुष्टि सरकारी पहचान सत्यापन नहीं है और इससे आपका संस्थापक प्रोफ़ाइल अपने-आप नहीं बदलता।",
            )}
          </Text>
          {review.warnings?.includes("NO_FIELDS_EXTRACTED") && (
            <Text accessibilityRole="alert" style={{ color: colors.error }}>
              {t(
                "या चित्रातून कोणताही तपशील वाचता आला नाही. स्वतः भरा किंवा स्पष्ट फोटो पुन्हा स्कॅन करा.",
                "No fields could be read reliably from this image. Enter details manually or retake a clearer photo.",
                "इस छवि से कोई विवरण स्पष्ट नहीं पढ़ा जा सका। खुद भरें या साफ़ फ़ोटो दोबारा स्कैन करें।",
              )}
            </Text>
          )}
          {review.warnings?.includes("PARTIAL_EXTRACTION") && !!review.missing_fields?.length && (
            <Text style={{ color: colors.muted }}>
              {t("वाचता न आलेली माहिती: ", "Could not read: ", "जो विवरण पढ़ा नहीं जा सका: ")}
              {review.missing_fields.map(fieldLabel).join(", ")}
            </Text>
          )}
          <View style={{ gap: 6 }}>
            <Text>{fieldLabel("name")}</Text>
            <TextInput
              accessibilityLabel={fieldLabel("name")}
              value={draft.name}
              onChangeText={(name) => setDraft((prev) => ({ ...prev, name }))}
              placeholder={t("नाही वाचले — स्वतः भरा", "Optional — enter if readable", "पढ़ा नहीं गया — खुद भरें")}
              style={inputStyle}
            />
          </View>
          <View style={{ gap: 6 }}>
            <Text>{fieldLabel("date_of_birth")} (DD/MM/YYYY {t("किंवा", "or", "या")} YYYY)</Text>
            <TextInput
              accessibilityLabel={fieldLabel("date_of_birth")}
              value={draft.date_of_birth}
              onChangeText={(date_of_birth) => setDraft((prev) => ({ ...prev, date_of_birth }))}
              placeholder="DD/MM/YYYY"
              style={inputStyle}
            />
          </View>
          {reviewKind === "aadhaar" && (
            <View style={{ gap: 6 }}>
              <Text>{fieldLabel("address")}</Text>
              <TextInput
                accessibilityLabel={fieldLabel("address")}
                value={draft.address}
                onChangeText={(address) => setDraft((prev) => ({ ...prev, address }))}
                placeholder={t("पूर्ण ओळख क्रमांक टाकू नका", "Do not enter full ID numbers", "पूरा पहचान नंबर न लिखें")}
                multiline
                style={[inputStyle, { minHeight: 76, textAlignVertical: "top" }]}
              />
            </View>
          )}
          <View style={{ gap: 6 }}>
            <Text>
              {fieldLabel("masked_reference")} (
              {reviewKind === "aadhaar"
                ? `XXXX XXXX ${maskedPreview.padEnd(4, "_")}`
                : `XXXXX${maskedPreview.padEnd(4, "_")}X`}
              )
            </Text>
            <TextInput
              accessibilityLabel={fieldLabel("masked_reference")}
              value={draft.last4}
              onChangeText={(last4) => setDraft((prev) => ({ ...prev, last4 }))}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="1234"
              style={inputStyle}
            />
          </View>
          <Feedback busy={busy} error={error} />
          <Button
            disabled={busy}
            title={t("तपासून पुष्टी करा", "Confirm reviewed details", "जाँचकर पुष्टि करें")}
            onPress={confirmReview}
          />
          <Button
            light
            disabled={busy}
            title={t("हटवा व पुन्हा स्कॅन करा", "Discard & scan again", "हटाएँ और फिर स्कैन करें")}
            onPress={() => deleteRecord(review.scan_id, true)}
          />
          <Button
            light
            disabled={busy}
            title={t("नंतर तपासा", "Review later", "बाद में जाँचें")}
            onPress={() => {
              setReview(null);
              setError("");
            }}
          />
        </Card>
      ) : (
        <Card title={t("कागदपत्र स्कॅन करा", "Scan Document", "दस्तावेज़ स्कैन करें")}>
          <View style={{ backgroundColor: colors.secondary, borderLeftWidth: 3, borderLeftColor: colors.accent, borderRadius: 10, padding: 10 }}>
            <Text style={{ color: colors.text, fontSize: 13.5 }}>
              {t(
                "फक्त DEMO / SPECIMEN काल्पनिक नमुने वापरा. मूळ चित्र स्कॅननंतर तात्काळ हटवले जाते आणि फक्त मास्क केलेला नंबर जतन होतो.",
                "Use fictional DEMO / SPECIMEN samples only. Original images are deleted after processing and only masked ID numbers are stored.",
                "केवल DEMO / SPECIMEN काल्पनिक नमूने उपयोग करें। मूल छवि प्रोसेसिंग के बाद हटा दी जाती है और केवल मास्क किया नंबर सहेजा जाता है।",
              )}
            </Text>
          </View>
          {Platform.OS === "web" ? (
            <Text>
              {t(
                "कॅमेरा व गॅलरी स्कॅन फोनवर उपलब्ध आहे.",
                "Camera and gallery scanning are available on the mobile app.",
                "कैमरा और गैलरी स्कैन मोबाइल ऐप पर उपलब्ध है।",
              )}
            </Text>
          ) : (
            <>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {identityKinds.map((option) => (
                  <Button
                    key={option}
                    light={kind !== option}
                    disabled={busy}
                    title={kindLabel(option)}
                    onPress={() => selectKind(option)}
                  />
                ))}
              </View>
              {preview ? (
                <View style={{ gap: 12 }}>
                  <Image
                    source={{ uri: preview.uri }}
                    accessibilityLabel={t("निवडलेले चित्र पूर्वावलोकन", "Selected image preview", "चुनी गई छवि का पूर्वावलोकन")}
                    resizeMode="contain"
                    style={{
                      width: "100%",
                      height: 220,
                      borderRadius: 12,
                      backgroundColor: colors.secondary,
                      borderWidth: 1,
                      borderColor: colors.border,
                    }}
                  />
                  <Button
                    disabled={busy}
                    title={t("स्कॅन करा", "Scan document", "दस्तावेज़ स्कैन करें")}
                    onPress={runScan}
                  />
                  <Button
                    light
                    disabled={busy}
                    title={t("पुन्हा घ्या / रद्द करा", "Retake / Cancel", "दोबारा लें / रद्द करें")}
                    onPress={() => {
                      clearPreview();
                      setError("");
                    }}
                  />
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  <Button
                    disabled={busy}
                    title={t("फोटो घ्या", "Take photo", "फ़ोटो लें")}
                    onPress={() => chooseImage(true)}
                  />
                  <Button
                    light
                    disabled={busy}
                    title={t("गॅलरीतून निवडा", "Choose from gallery", "गैलरी से चुनें")}
                    onPress={() => chooseImage(false)}
                  />
                </View>
              )}
              <Feedback busy={busy} error={error} />
            </>
          )}
        </Card>
      )}

      <Card title={t("जतन केलेल्या ओळख नोंदी", "Saved identity records", "सहेजे गए पहचान रिकॉर्ड")}>
        {loadingList ? (
          <Text>{t("नोंदी लोड होत आहेत…", "Loading records…", "रिकॉर्ड लोड हो रहे हैं…")}</Text>
        ) : !records.length ? (
          <View style={{ alignItems: "center", gap: 6, paddingVertical: 8 }}>
            <Image
              source={require("../assets/ankur-sprout.png")}
              accessible={false}
              resizeMode="contain"
              style={{ width: 40, height: 40, opacity: 0.78 }}
            />
            <Text style={{ color: colors.muted }}>{t("अजून कोणताही स्कॅन नाही.", "No scanned records yet.", "अभी कोई स्कैन रिकॉर्ड नहीं है।")}</Text>
          </View>
        ) : (
          records.map((row) => {
            const docKind: IdentityKind = row.document_type === "pan" ? "pan" : "aadhaar";
            const fields = row.fields ?? {};
            return (
              <View
                key={row.scan_id}
                style={{
                  gap: 6,
                  paddingVertical: 12,
                  borderTopWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <Text style={{ fontSize: 17, fontWeight: "700", color: colors.heading }}>
                  {kindLabel(docKind)} ·{" "}
                  {row.confirmation_state === "confirmed"
                    ? t("पुष्टी झाली (पडताळणी नाही)", "Confirmed (not verified)", "पुष्टि हुई (सत्यापन नहीं)")
                    : t("तपासणी बाकी", "Needs review", "समीक्षा बाकी")}
                </Text>
                {!!(fields.masked_reference ?? row.masked_reference) && (
                  <Text>{String(fields.masked_reference ?? row.masked_reference)}</Text>
                )}
                {typeof fields.name === "string" && !!fields.name && (
                  <Text>{fieldLabel("name")}: {fields.name}</Text>
                )}
                {typeof fields.date_of_birth === "string" && !!fields.date_of_birth && (
                  <Text>{fieldLabel("date_of_birth")}: {fields.date_of_birth}</Text>
                )}
                {typeof fields.address === "string" && !!fields.address && (
                  <Text>{fieldLabel("address")}: {fields.address}</Text>
                )}
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
                  {row.confirmation_state !== "confirmed" && (
                    <Button
                      light
                      disabled={busy || !!review}
                      title={t("तपासा", "Review", "जाँचें")}
                      onPress={() => openReview(row)}
                    />
                  )}
                  <Button
                    light
                    disabled={busy}
                    title={t("हटवा", "Delete", "हटाएँ")}
                    onPress={() => confirmDelete(row)}
                  />
                </View>
              </View>
            );
          })
        )}
      </Card>
    </>
  );
}
