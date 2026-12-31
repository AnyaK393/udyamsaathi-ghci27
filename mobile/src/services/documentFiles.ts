import * as Picker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import { startActivityAsync } from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import type { DocumentKind, SessionClient } from "./api";

function removeCopy(uri: string) {
  if (
    uri.startsWith(Paths.cache.uri + "/") ||
    (Paths.cache.uri.endsWith("/") && uri.startsWith(Paths.cache.uri))
  ) {
    const copy = new File(uri);
    if (copy.exists) copy.delete();
  }
}

export async function capture(
  client: SessionClient,
  kind: DocumentKind,
  camera: boolean,
) {
  if (camera && !(await Picker.requestCameraPermissionsAsync()).granted)
    throw Error("CAMERA");
  const pick = camera
    ? Picker.launchCameraAsync
    : Picker.launchImageLibraryAsync;
  const result = await pick({ mediaTypes: ["images"] });
  if (result.canceled) return;
  const { uri, width, height } = result.assets[0];
  let jpeg;
  try {
    const resize = width > height ? { width: 1800 } : { height: 1800 };
    jpeg = await manipulateAsync(
      uri,
      Math.max(width, height) > 1800 ? [{ resize }] : [],
      { compress: 0.85, format: SaveFormat.JPEG },
    );
    return await client.scan(kind, {
      uri: jpeg.uri,
      name: "demo.jpg",
      type: "image/jpeg",
    } as unknown as Blob);
  } finally {
    if (jpeg) removeCopy(jpeg.uri);
    removeCopy(uri);
  }
}

export async function showPack(bytes: Uint8Array, open: boolean) {
  const file = new File(Paths.cache, "readiness-" + Date.now() + ".pdf");
  let openedExternally = false;
  try {
    file.create();
    file.write(bytes);
    if (open && Platform.OS === "android") {
      await startActivityAsync("android.intent.action.VIEW", {
        data: await getContentUriAsync(file.uri),
        type: "application/pdf",
        flags: 1,
      });
      openedExternally = true;
    } else {
      if (!(await Sharing.isAvailableAsync())) throw Error("SHARE");
      await Sharing.shareAsync(file.uri, {
        mimeType: "application/pdf",
        UTI: "com.adobe.pdf",
      });
    }
  } finally {
    // shortcut: Android keeps this masked PDF in OS cache, add retention cleanup before production.
    if (!openedExternally && file.exists) file.delete();
  }
}
