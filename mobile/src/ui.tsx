import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export type LanguageCode = "mr" | "hi" | "en";
export const Language = createContext({ code: "mr" as LanguageCode, setCode: (_code: LanguageCode) => {} });
export function useLabel() {
  const { code } = useContext(Language);
  return useCallback((mr: string, english: string, hindi?: string) => code === "hi" ? hindi ?? english : code === "en" ? english : mr, [code]);
}
export const colors = { background: "#FAF6ED", surface: "#FFFCF6", secondary: "#EFE3CF", primary: "#914C3B", heading: "#713D32", text: "#352B25", muted: "#756354", border: "#E2D3BE", error: "#A33232" };
export const green = colors.primary;
export function Page({ children, showHeader = true }: { children: ReactNode; showHeader?: boolean }) {
  const { code, setCode } = useContext(Language);
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 48 }}
      >
        {showHeader && <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
          }}
        >
          <Text style={{ fontSize: 21, fontWeight: "800", color: green }}>
            UdyamSaathi
          </Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            {([['mr','मराठी'],['hi','हिन्दी'],['en','English']] as const).map(([language, label]) => <Button key={language} light={code !== language} title={label} onPress={() => setCode(language)} />)}
          </View>
        </View>}
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}
export function Button({
  title,
  onPress,
  label,
  light = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  label?: string;
  light?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: light ? colors.secondary : green,
        opacity: disabled || pressed ? 0.55 : 1,
        minWidth: 50,
        minHeight: 50,
        padding: 13,
        borderRadius: 14,
        justifyContent: "center",
      })}
    >
      <Text
        style={{
          fontSize: 16,
          fontWeight: "700",
          color: light ? green : "white",
          textAlign: "center",
        }}
      >
        {title}
      </Text>
    </Pressable>
  );
}
export function Card({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        padding: 18,
        gap: 14,
        borderRadius: 20,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ fontSize: 23, fontWeight: "700", color: green }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
export function Feedback({ busy, error }: { busy: boolean; error: string }) {
  const t = useLabel();
  if (busy)
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <ActivityIndicator color={green} accessible={false} />
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: green, fontSize: 16 }}
        >
          {t("कृपया थांबा…", "Please wait…", "कृपया प्रतीक्षा करें…")}
        </Text>
      </View>
    );
  return error ? (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ color: colors.error, fontSize: 16 }}
    >
      {error}
    </Text>
  ) : null;
}
export function ConfirmField({
  label,
  value,
  onConfirm,
}: {
  label: string;
  value: string;
  onConfirm: (next: string) => void;
}) {
  const [draft, set] = useState(value);
  const t = useLabel();
  return (
    <View style={{ gap: 8 }}>
      <Text>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={draft}
        onChangeText={set}
        style={{ minHeight: 50, borderWidth: 1, padding: 12, borderRadius: 10 }}
      />
      <Button
        title={t("पुष्टी करा", "Confirm")}
        disabled={!draft.trim()}
        onPress={() => onConfirm(draft.trim())}
      />
    </View>
  );
}
