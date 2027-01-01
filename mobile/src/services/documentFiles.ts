import * as Picker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { File, Paths } from "expo-file-system";
import { getContentUriAsync } from "expo-file-system/legacy";
import { startActivityAsync } from "expo-intent-launcher";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import type { DocumentKind, SessionClient } from "./api";

export type PreviewImage = { uri: string; width: number; height: number };

export function removeCopy(uri: string) {
  if (!uri) return;
  const cacheBase = Paths.cache.uri;
  if (
    uri.startsWith(cacheBase + "/") ||
    (cacheBase.endsWith("/") && uri.startsWith(cacheBase))
  ) {
    const copy = new File(uri);
    if (copy.exists) copy.delete();
  }
}

export async function pickDocumentImage(camera: boolean): Promise<PreviewImage | null> {
  if (camera) {
    if (!(await Picker.requestCameraPermissionsAsync()).granted) {
      throw Error("CAMERA");
    }
  } else {
    const mediaPermission = await Picker.requestMediaLibraryPermissionsAsync();
    if (!mediaPermission.granted) {
      throw Error("GALLERY");
    }
  }
  const pick = camera ? Picker.launchCameraAsync : Picker.launchImageLibraryAsync;
  const result = await pick({ mediaTypes: ["images"], quality: 0.9 });
  if (result.canceled || !result.assets?.[0]?.uri) return null;
  const { uri, width, height } = result.assets[0];
  try {
    const resize = width > height ? { width: 1800 } : { height: 1800 };
    const jpeg = await manipulateAsync(
      uri,
      Math.max(width, height) > 1800 ? [{ resize }] : [],
      { compress: 0.85, format: SaveFormat.JPEG },
    );
    return { uri: jpeg.uri, width: jpeg.width, height: jpeg.height };
  } finally {
    removeCopy(uri);
  }
}

export async function uploadDocumentImage(
  client: SessionClient,
  kind: DocumentKind,
  uri: string,
) {
  try {
    // Expo SDK 58 fetch rejects legacy { uri, name, type } FormData parts; pass a bytes-backed part.
    const bytes = await new File(uri).bytes();
    const part = {
      name: "specimen.jpg",
      type: "image/jpeg",
      bytes: async () => bytes,
    };
    return await client.scan(kind, part as unknown as Blob);
  } finally {
    removeCopy(uri);
  }
}

export async function capture(
  client: SessionClient,
  kind: DocumentKind,
  camera: boolean,
) {
  const preview = await pickDocumentImage(camera);
  if (!preview) return;
  return uploadDocumentImage(client, kind, preview.uri);
}

export async function showPack(bytes: Uint8Array, open: boolean, prefix = "readiness") {
  const file = new File(Paths.cache, prefix + "-" + Date.now() + ".pdf");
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
