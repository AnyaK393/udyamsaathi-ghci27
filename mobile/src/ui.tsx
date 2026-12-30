import { createContext, useContext, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export const Language = createContext({ en: false, toggle: () => {} });
export function useLabel() {
  const { en } = useContext(Language);
  return (mr: string, english: string) => (en ? english : mr);
}
export const green = "#075648";
export function Page({ children }: { children: ReactNode }) {
  const { en, toggle } = useContext(Language);
  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={{ flex: 1, backgroundColor: "#f7f5ee" }}
    >
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 48 }}
      >
        <View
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
          <Button light title={en ? "मराठी" : "English"} onPress={toggle} />
        </View>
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
        backgroundColor: light ? "#dcece4" : green,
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
        backgroundColor: "white",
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
          {t("कृपया थांबा…", "Please wait…")}
        </Text>
      </View>
    );
  return error ? (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ color: "#972e20", fontSize: 16 }}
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
