import { useCallback, useRef, useState } from "react";
import { Platform, Text } from "react-native";
import { useFocusEffect } from "expo-router";
import { File } from "expo-file-system";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioPlayer,
  useAudioRecorderState,
} from "expo-audio";
import { Button, useLabel } from "./ui";

function discard(uri: string | null) {
  if (uri)
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      /* Cache may already be cleared. */
    }
}

export function Recorder({
  upload,
  disabled,
}: {
  upload?: (uri: string) => Promise<boolean>;
  disabled: boolean;
}) {
  const t = useLabel();
  const [error, fail] = useState("");
  const [pending, setPending] = useState(false);
  const [clip, setClip] = useState<string | null>(null);
  const active = useRef(false);
  const current = useRef<string | null>(null);
  const focused = useRef(false);
  const player = useAudioPlayer();
  const recorder = useAudioRecorder(
    { ...RecordingPresets.HIGH_QUALITY, numberOfChannels: 1 },
    (status) => {
      if (!status.isFinished && !status.hasError) return;
      const uri = status.url;
      void setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      if (!active.current || status.hasError || !uri) {
        discard(uri);
        if (active.current)
          fail(
            t("ध्वनी मिळाला नाही. लिहून पहा.", "Recording failed. Try typing."),
          );
        active.current = false;
        return;
      }
      active.current = false;
      try {
        const size = new File(uri).size;
        if (!size || size > 5000000) throw Error();
        current.current = uri;
        setClip(uri);
      } catch {
        discard(uri);
        fail(t("छोटे रेकॉर्डिंग करा.", "Try a shorter recording (5 MB max)."));
      }
    },
  );
  const state = useAudioRecorderState(recorder);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        if (active.current) {
          active.current = false;
          void recorder.stop().catch(() => {});
        }
        player.pause();
        discard(current.current);
        current.current = null;
        setClip(null);
      };
    }, [recorder, player]),
  );
  function clear() {
    player.pause();
    player.replace(null);
    discard(current.current);
    current.current = null;
    setClip(null);
  }
  async function record() {
    fail("");
    setPending(true);
    try {
      if (!(await requestRecordingPermissionsAsync()).granted) {
        fail(
          t(
            "सेटिंग्जमध्ये माइकला परवानगी द्या किंवा लिहा.",
            "Allow microphone in Settings or type below.",
          ),
        );
        return;
      }
      if (!focused.current) return;
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorder.prepareToRecordAsync();
      if (!focused.current) {
        await recorder.stop();
        return;
      }
      active.current = true;
      recorder.record({ forDuration: 60 });
    } catch {
      active.current = false;
      await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
      fail(
        t("माइक उपलब्ध नाही. लिहून पहा.", "Microphone unavailable. Try typing."),
      );
    } finally {
      setPending(false);
    }
  }
  async function stop(cancel: boolean) {
    if (cancel) active.current = false;
    setPending(true);
    try {
      await recorder.stop();
      if (cancel) discard(recorder.uri);
    } catch {
      fail(t("रेकॉर्डिंग थांबवता आले नाही.", "Could not stop recording."));
    } finally {
      setPending(false);
    }
  }
  if (Platform.OS === "web")
    return (
      <Text>{t("रेकॉर्डिंगसाठी फोन वापरा.", "Use a phone for recording.")}</Text>
    );
  return (
    <>
      {clip ? (
        <>
          <Button
            light
            title={t("रेकॉर्डिंग ऐका", "Preview recording")}
            onPress={() => {
              player.replace(clip);
              player.play();
            }}
          />
          {upload && (
            <Button
              disabled={disabled}
              title={t("क्लाउडवर पाठवा", "Upload for transcription")}
              onPress={async () => {
                player.pause();
                if (await upload(clip)) clear();
              }}
            />
          )}
          <Button
            light
            disabled={disabled}
            title={t("रेकॉर्डिंग हटवा", "Discard recording")}
            onPress={clear}
          />
        </>
      ) : state.isRecording ? (
        <>
          <Text>
            {t("रेकॉर्डिंग सुरू", "Recording")} ·{" "}
            {Math.floor(state.durationMillis / 1000)} / 60 s
          </Text>
          <Button
            disabled={pending}
            title={t("थांबा", "Stop")}
            onPress={() => stop(false)}
          />
          <Button
            light
            disabled={pending}
            title={t("रद्द करा", "Cancel")}
            onPress={() => stop(true)}
          />
        </>
      ) : (
        <Button
          disabled={pending || disabled}
          title={t("बोलण्यासाठी दाबा", "Tap to speak")}
          onPress={record}
        />
      )}
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
    </>
  );
}
