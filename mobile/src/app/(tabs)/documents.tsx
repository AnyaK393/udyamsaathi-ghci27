import { Camera } from "expo-camera";
import { requestRecordingPermissionsAsync } from "expo-audio";
import { printToFileAsync } from "expo-print";
import { isAvailableAsync, shareAsync } from "expo-sharing";
import { useState } from "react";
import { Text } from "react-native";
import { Button, Page, Card, Feedback, useLabel } from "../../ui";
export default function Documents() {
  const t = useLabel();
  const [busy, wait] = useState(false);
  const [result, set] = useState("");
  async function check(kind: "mic" | "camera" | "pdf") {
    wait(true);
    set("");
    try {
      if (kind === "pdf") {
        if (!(await isAvailableAsync())) throw Error();
        const { uri } = await printToFileAsync({
          html: '<!doctype html><meta charset="utf-8"><h1>उद्यमसाथी</h1><p>Sample PDF · ₹65</p>',
        });
        await shareAsync(uri, { mimeType: "application/pdf" });
        set(t("नमुना PDF तयार झाला.", "Sample PDF created."));
      } else {
        const permission = await (kind === "mic"
          ? requestRecordingPermissionsAsync()
          : Camera.requestCameraPermissionsAsync());
        set(
          permission.granted
            ? t("परवानगी मिळाली.", "Permission granted.")
            : t(
                "परवानगी नाही. फोनच्या सेटिंग्ज तपासा.",
                "Permission denied. Check phone settings.",
              ),
        );
      }
    } catch {
      set(t("चाचणी अयशस्वी झाली.", "Device check failed."));
    } finally {
      wait(false);
    }
  }
  return (
    <Page>
      <Card title={t("फोन तपासा", "Device checks")}>
        <Text>
          {t(
            "फक्त परवानग्या तपासा. आवाज किंवा फोटो घेतले जाणार नाहीत.",
            "Permission checks only. No recording or photos.",
          )}
        </Text>
        <Button
          light
          disabled={busy}
          title={t("मायक्रोफोन", "Microphone")}
          onPress={() => check("mic")}
        />
        <Button
          light
          disabled={busy}
          title={t("कॅमेरा", "Camera")}
          onPress={() => check("camera")}
        />
        <Button
          disabled={busy}
          title={t("नमुना PDF शेअर करा", "Share sample PDF")}
          onPress={() => check("pdf")}
        />
        <Feedback busy={busy} error="" />
        <Text accessibilityLiveRegion="polite">{result}</Text>
      </Card>
    </Page>
  );
}
