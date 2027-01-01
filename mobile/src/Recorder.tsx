import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Text, View } from "react-native";
import { useFocusEffect } from "expo-router";
import { File } from "expo-file-system";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
  useAudioRecorderState,
  type RecordingStatus,
} from "expo-audio";
import {
  MAX_RECORDING_SECONDS,
  extractErrorMessage,
  formatDuration,
  validateRecordingFile,
  type RecordingClip,
} from "./services/recording";
import { Button, colors, useLabel } from "./ui";

const RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
};

function discardFile(uri: string | null | undefined) {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    /* Cache file may already be deleted. */
  }
}

function readStopBundle(result: unknown): { url?: string | null; durationMillis?: number } {
  if (!result || typeof result !== "object") return {};
  const record = result as Record<string, unknown>;
  return {
    url: typeof record.url === "string" ? record.url : null,
    durationMillis: typeof record.durationMillis === "number" ? record.durationMillis : undefined,
  };
}

export function Recorder({
  upload,
  disabled,
  onLocalAction,
}: {
  upload?: (uri: string, bytes: Uint8Array) => Promise<boolean>;
  disabled: boolean;
  onLocalAction?: () => void;
}) {
  const t = useLabel();
  const [error, fail] = useState("");
  const [pending, setPending] = useState(false);
  const [clip, setClip] = useState<RecordingClip | null>(null);
  const activeRef = useRef(false);
  const cancellingRef = useRef(false);
  const sessionRef = useRef(0);
  const finalizedSessionRef = useRef(-1);
  const lastDurationRef = useRef(0);
  const currentUriRef = useRef<string | null>(null);
  const loadedUriRef = useRef<string | null>(null);
  const focusedRef = useRef(false);
  const uploadRef = useRef(upload);
  const autoAttemptedUriRef = useRef<string | null>(null);
  const [transcribing, setTranscribing] = useState(false);

  useEffect(() => {
    uploadRef.current = upload;
  }, [upload]);

  const player = useAudioPlayer(null);
  const playerStatus = useAudioPlayerStatus(player);

  const restorePlaybackMode = useCallback(async () => {
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
    } catch {
      /* Audio mode fallback is handled when preview starts. */
    }
  }, []);

  const clearClip = useCallback((notifyLocalAction: boolean) => {
    if (notifyLocalAction) {
      onLocalAction?.();
      fail("");
    }
    try {
      player.pause();
      player.replace(null);
    } catch {
      /* Player may already be idle. */
    }
    loadedUriRef.current = null;
    autoAttemptedUriRef.current = null;
    discardFile(currentUriRef.current);
    currentUriRef.current = null;
    lastDurationRef.current = 0;
    setClip(null);
  }, [onLocalAction, player]);

  const clear = useCallback(() => clearClip(true), [clearClip]);

  const runUpload = useCallback(
    async (uri: string) => {
      const uploader = uploadRef.current;
      if (!uploader) return;
      try {
        player.pause();
      } catch {
        /* Player may already be idle. */
      }
      setTranscribing(true);
      try {
        const bytes = await new File(uri).bytes();
        const ok = await uploader(uri, bytes);
        if (ok && currentUriRef.current === uri) {
          // Clear silently so auto-playing TTS from the AI reply is not stopped.
          clearClip(false);
        }
      } catch (err) {
        fail(
          extractErrorMessage(
            err,
            t("ऑडिओ फाईल वाचता आली नाही.", "Could not read recorded audio file."),
          ),
        );
      } finally {
        setTranscribing(false);
      }
    },
    [clearClip, player, t],
  );

  const finalizeClip = useCallback(
    async (
      uri: string | null | undefined,
      durationMillis: number | undefined,
      sessionId: number,
    ) => {
      if (sessionId !== sessionRef.current || finalizedSessionRef.current === sessionId) return;
      finalizedSessionRef.current = sessionId;
      activeRef.current = false;
      await restorePlaybackMode();
      if (!focusedRef.current || cancellingRef.current) {
        discardFile(uri);
        return;
      }
      try {
        const info = uri ? new File(uri) : null;
        const measuredDuration =
          typeof durationMillis === "number" && durationMillis > 0
            ? durationMillis
            : lastDurationRef.current;
        const validated = validateRecordingFile(
          uri,
          Boolean(info?.exists),
          info?.size,
          measuredDuration,
        );
        discardFile(currentUriRef.current !== validated.uri ? currentUriRef.current : null);
        currentUriRef.current = validated.uri;
        loadedUriRef.current = null;
        setClip(validated);
        fail("");
        if (uploadRef.current && autoAttemptedUriRef.current !== validated.uri) {
          autoAttemptedUriRef.current = validated.uri;
          void runUpload(validated.uri);
        }
      } catch (err) {
        discardFile(uri);
        currentUriRef.current = null;
        loadedUriRef.current = null;
        setClip(null);
        fail(extractErrorMessage(err, t("ध्वनी जतन करता आला नाही.", "Could not save the recording.")));
      }
    },
    [restorePlaybackMode, runUpload, t],
  );

  const handleRecordingStatus = useCallback(
    (status: RecordingStatus) => {
      if (!status.isFinished && !status.hasError) return;
      const sessionId = sessionRef.current;
      if (cancellingRef.current || !activeRef.current) {
        if (finalizedSessionRef.current !== sessionId) {
          discardFile(status.url);
        }
        return;
      }
      if (status.hasError) {
        finalizedSessionRef.current = sessionId;
        activeRef.current = false;
        void restorePlaybackMode();
        discardFile(status.url);
        currentUriRef.current = null;
        setClip(null);
        fail(
          status.error?.trim() ||
            t("रेकॉर्डिंगमध्ये अडचण आली.", "Recording failed on this device."),
        );
        return;
      }
      if (status.url) {
        void finalizeClip(status.url, lastDurationRef.current, sessionId);
      }
    },
    [finalizeClip, restorePlaybackMode, t],
  );

  const recorder = useAudioRecorder(RECORDING_OPTIONS, handleRecordingStatus);
  const state = useAudioRecorderState(recorder, 250);
  useEffect(() => {
    if (state.isRecording && state.durationMillis > lastDurationRef.current) {
      lastDurationRef.current = state.durationMillis;
    }
  }, [state.isRecording, state.durationMillis]);



  useFocusEffect(
    useCallback(() => {
      focusedRef.current = true;
      return () => {
        focusedRef.current = false;
        cancellingRef.current = true;
        if (activeRef.current) {
          activeRef.current = false;
          void recorder.stop().catch(() => {});
        }
        try {
          player.pause();
        } catch {
          /* Screen is unmounting. */
        }
        loadedUriRef.current = null;
        discardFile(currentUriRef.current);
        currentUriRef.current = null;
        setClip(null);
      };
    }, [recorder, player]),
  );

  async function record() {
    onLocalAction?.();
    fail("");
    setPending(true);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        fail(
          permission.canAskAgain
            ? t(
                "रेकॉर्डिंगसाठी माइकची परवानगी द्या.",
                "Microphone permission is required to record.",
              )
            : t(
                "सेटिंग्जमध्ये माइकला परवानगी द्या किंवा खाली लिहा.",
                "Microphone permission denied. Enable it in Settings or type below.",
              ),
        );
        return;
      }
      if (!focusedRef.current) return;

      // Release any previous clip or idle player before taking the mic.
      try {
        player.pause();
        player.replace(null);
      } catch {
        /* Safe to ignore when player has no source. */
      }
      loadedUriRef.current = null;
      discardFile(currentUriRef.current);
      currentUriRef.current = null;
      setClip(null);

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      // Reset stale native recorder state if a previous session didn't finish cleanly.
      try {
        await recorder.prepareToRecordAsync();
      } catch (prepareError) {
        const msg = extractErrorMessage(prepareError, "");
        if (/already\s*prepared/i.test(msg)) {
          await recorder.stop().catch(() => {});
          await recorder.prepareToRecordAsync();
        } else {
          throw prepareError;
        }
      }

      if (!focusedRef.current) {
        await recorder.stop().catch(() => {});
        return;
      }
      const nextSession = sessionRef.current + 1;
      sessionRef.current = nextSession;
      finalizedSessionRef.current = -1;
      lastDurationRef.current = 0;
      cancellingRef.current = false;
      activeRef.current = true;
      recorder.record({ forDuration: MAX_RECORDING_SECONDS });
    } catch (err) {
      activeRef.current = false;
      await restorePlaybackMode();
      fail(
        extractErrorMessage(
          err,
          t("माइक सुरू करता आला नाही.", "Could not start microphone recording."),
        ),
      );
    } finally {
      setPending(false);
    }
  }

  async function stop(cancel: boolean) {
    onLocalAction?.();
    fail("");
    setPending(true);
    const sessionId = sessionRef.current;
    cancellingRef.current = cancel;
    try {
      const measuredBeforeStop = Math.max(lastDurationRef.current, state.durationMillis);
      const result = await recorder.stop();
      const stopped = readStopBundle(result);
      const uri = stopped.url || recorder.uri;
      const durationMillis =
        typeof stopped.durationMillis === "number" && stopped.durationMillis > 0
          ? stopped.durationMillis
          : measuredBeforeStop;
      if (cancel) {
        finalizedSessionRef.current = sessionId;
        activeRef.current = false;
        await restorePlaybackMode();
        discardFile(uri);
        if (recorder.uri && recorder.uri !== uri) discardFile(recorder.uri);
        currentUriRef.current = null;
        loadedUriRef.current = null;
        lastDurationRef.current = 0;
        setClip(null);
      } else {
        await finalizeClip(uri, durationMillis, sessionId);
      }
    } catch (err) {
      activeRef.current = false;
      await restorePlaybackMode();
      if (cancel) {
        discardFile(recorder.uri);
        setClip(null);
      }
      fail(
        extractErrorMessage(
          err,
          t("रेकॉर्डिंग थांबवता आले नाही.", "Could not stop recording."),
        ),
      );
    } finally {
      setPending(false);
    }
  }

  async function preview() {
    if (!clip) return;
    onLocalAction?.();
    fail("");
    try {
      if (playerStatus.playing) {
        player.pause();
        return;
      }
      const file = new File(clip.uri);
      if (!file.exists) {
        loadedUriRef.current = null;
        currentUriRef.current = null;
        setClip(null);
        fail(t("रेकॉर्ड केलेली फाईल सापडली नाही.", "Recorded audio file is missing. Record again."));
        return;
      }
      await restorePlaybackMode();
      if (loadedUriRef.current !== clip.uri) {
        player.replace(clip.uri);
        loadedUriRef.current = clip.uri;
      } else {
        await player.seekTo(0);
      }
      player.play();
    } catch (err) {
      fail(
        extractErrorMessage(
          err,
          t("रेकॉर्डिंग ऐकता आले नाही.", "Could not play the recorded audio."),
        ),
      );
    }
  }

  if (Platform.OS === "web")
    return (
      <Text>{t("रेकॉर्डिंगसाठी फोन वापरा.", "Use a phone for recording.")}</Text>
    );

  const activeError = error || playerStatus.error || "";
  const shownDuration =
    clip && clip.durationMillis > 0
      ? formatDuration(clip.durationMillis)
      : playerStatus.duration > 0
        ? formatDuration(playerStatus.duration * 1000)
        : "0:00";

  return (
    <>
      {clip ? (
        <>
          <Text>
            {transcribing
              ? t("लिप्यंतरण सुरू आहे...", "Transcribing...", "लिप्यंतरण चल रहा है...")
              : `${t("रेकॉर्ड झाले", "Recorded", "रिकॉर्ड हुआ")} · ${shownDuration}`}
          </Text>
          <Button
            light
            disabled={transcribing}
            title={
              playerStatus.playing
                ? t("ऐकणे थांबवा", "Stop preview", "सुनना रोकें")
                : t("रेकॉर्डिंग ऐका", "Preview recording", "रिकॉर्डिंग सुनें")
            }
            onPress={() => {
              void preview();
            }}
          />
          {upload && (
            <Button
              disabled={disabled || transcribing}
              title={
                transcribing
                  ? t("लिप्यंतरण सुरू आहे...", "Transcribing...", "लिप्यंतरण चल रहा है...")
                  : t("पुन्हा लिप्यंतरण करा", "Retry transcription", "फिर से लिप्यंतरण करें")
              }
              onPress={() => {
                void runUpload(clip.uri);
              }}
            />
          )}
          <Button
            light
            disabled={disabled || transcribing}
            title={t("रेकॉर्डिंग हटवा", "Discard recording", "रिकॉर्डिंग हटाएँ")}
            onPress={clear}
          />
        </>
      ) : state.isRecording ? (
        <>
          <Text>
            {t("रेकॉर्डिंग सुरू", "Recording")} ·{" "}
            {Math.floor(state.durationMillis / 1000)} / {MAX_RECORDING_SECONDS} s
          </Text>
          <Button
            disabled={pending}
            title={t("थांबा", "Stop")}
            onPress={() => {
              void stop(false);
            }}
          />
          <Button
            light
            disabled={pending}
            title={t("रद्द करा", "Cancel")}
            onPress={() => {
              void stop(true);
            }}
          />
        </>
      ) : (
        <View
          style={{
            borderRadius: 18,
            padding: 3,
            borderWidth: 1.5,
            borderColor: colors.accent,
            shadowColor: colors.heading,
            shadowOffset: { width: 0, height: 3 },
            shadowOpacity: 0.14,
            shadowRadius: 6,
            elevation: 3,
          }}
        >
          <Button
            disabled={pending || disabled}
            title={t("बोलण्यासाठी दाबा", "Tap to speak")}
            onPress={() => {
              void record();
            }}
          />
        </View>
      )}
      {!!activeError && <Text accessibilityRole="alert">{activeError}</Text>}
    </>
  );
}
