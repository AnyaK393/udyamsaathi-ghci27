import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export type LanguageCode = "mr" | "hi" | "en";
export const Language = createContext({ code: "mr" as LanguageCode, setCode: (_code: LanguageCode) => {} });
export function useLabel() {
  const { code } = useContext(Language);
  return useCallback(
    (mr: string, english: string, hindi?: string) => (code === "hi" ? hindi ?? english : code === "en" ? english : mr),
    [code],
  );
}

export const colors = {
  background: "#F6F0E4",
  surface: "#FFFCF7",
  secondary: "#EBDAC6",
  primary: "#914A36",
  heading: "#693326",
  text: "#35261E",
  muted: "#6F5A4A",
  border: "#DEC8AE",
  accent: "#C68B52",
  success: "#66754C",
  error: "#A33232",
};
export const green = colors.primary;

const ankurIcon = require("../assets/ankur-icon.png");
const ankurDivider = require("../assets/ankur-divider.png");

export function BrandDivider() {
  return (
    <Image
      source={ankurDivider}
      accessible={false}
      resizeMode="contain"
      style={{
        width: "100%",
        height: 15,
        opacity: 0.72,
        alignSelf: "center",
      }}
    />
  );
}

function LanguagePills() {
  const { code, setCode } = useContext(Language);
  const items: readonly [LanguageCode, string, string][] = [
    ["mr", "मराठी", "मराठी"],
    ["hi", "हिन्दी", "हिन्दी"],
    ["en", "EN", "English"],
  ];
  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        flexDirection: "row",
        backgroundColor: colors.secondary,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 999,
        padding: 3,
        gap: 2,
      }}
    >
      {items.map(([language, shortLabel, fullLabel]) => {
        const active = code === language;
        return (
          <Pressable
            key={language}
            accessibilityRole="radio"
            accessibilityLabel={fullLabel}
            accessibilityState={{ selected: active }}
            onPress={() => setCode(language)}
            style={{
              minHeight: 34,
              paddingHorizontal: 11,
              borderRadius: 999,
              justifyContent: "center",
              backgroundColor: active ? colors.primary : "transparent",
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: "700",
                color: active ? "#FFFFFF" : colors.heading,
              }}
            >
              {shortLabel}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Page({ children, showHeader = true }: { children: ReactNode; showHeader?: boolean }) {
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
        {showHeader && (
          <View style={{ gap: 8 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Image
                  source={ankurIcon}
                  accessible={false}
                  resizeMode="contain"
                  style={{ width: 32, height: 32 }}
                />
                <View>
                  <Text style={{ fontSize: 19, fontWeight: "800", color: colors.heading, lineHeight: 21 }}>
                    Ankur
                  </Text>
                  <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.primary, lineHeight: 14 }}>
                    अंकुर
                  </Text>
                </View>
              </View>
              <LanguagePills />
            </View>
            <BrandDivider />
          </View>
        )}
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
        backgroundColor: light ? colors.secondary : colors.primary,
        borderWidth: light ? 1 : 0,
        borderColor: light ? colors.border : "transparent",
        opacity: disabled || pressed ? 0.6 : 1,
        minWidth: 48,
        minHeight: 48,
        paddingVertical: 12,
        paddingHorizontal: 14,
        borderRadius: 14,
        justifyContent: "center",
      })}
    >
      <Text
        style={{
          fontSize: 16,
          fontWeight: "700",
          color: light ? colors.heading : "#FFFFFF",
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
        gap: 13,
        borderRadius: 20,
        shadowColor: colors.heading,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 6,
        elevation: 2,
      }}
    >
      <View style={{ gap: 6 }}>
        <Text
          accessibilityRole="header"
          style={{ fontSize: 21, fontWeight: "700", color: colors.heading }}
        >
          {title}
        </Text>
        <View style={{ width: 34, height: 2.5, borderRadius: 2, backgroundColor: colors.accent, opacity: 0.85 }} />
      </View>
      {children}
    </View>
  );
}

export function Feedback({ busy, error }: { busy: boolean; error: string }) {
  const t = useLabel();
  if (busy)
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <ActivityIndicator color={colors.primary} accessible={false} />
        <Text
          accessibilityLiveRegion="polite"
          style={{ color: colors.primary, fontSize: 16 }}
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
      <Text style={{ color: colors.text }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={draft}
        onChangeText={set}
        style={{
          minHeight: 50,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: "#FFFFFF",
          color: colors.text,
          padding: 12,
          borderRadius: 12,
        }}
      />
      <Button
        title={t("पुष्टी करा", "Confirm")}
        disabled={!draft.trim()}
        onPress={() => onConfirm(draft.trim())}
      />
    </View>
  );
}
