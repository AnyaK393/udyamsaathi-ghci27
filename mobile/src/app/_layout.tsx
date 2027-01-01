import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { Animated, Image, StyleSheet, View } from "react-native";
import { File, Paths } from "expo-file-system";
import { colors, Language, type LanguageCode } from "../ui";

const ankurBanner = require("../../assets/ankur-banner.png");
const ankurDivider = require("../../assets/ankur-divider.png");

function savedLanguage(): LanguageCode {
  try {
    const code = new File(Paths.document, "language.txt").textSync();
    if (code === "mr" || code === "hi" || code === "en") return code;
  } catch {
    /* First run or web. */
  }
  return "mr";
}

function LaunchScreen({ onDone }: { onDone: () => void }) {
  const [opacity] = useState(() => new Animated.Value(1));
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const hold = setTimeout(() => {
      setFading(true);
      Animated.timing(opacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) onDone();
      });
    }, 900);
    return () => {
      clearTimeout(hold);
      opacity.stopAnimation();
    };
  }, [onDone, opacity]);

  return (
    <Animated.View
      accessible
      accessibilityLabel="Ankur अंकुर"
      pointerEvents={fading ? "none" : "auto"}
      style={[
        StyleSheet.absoluteFill,
        {
          backgroundColor: colors.background,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 32,
          gap: 14,
          opacity,
          zIndex: 100,
        },
      ]}
    >
      <Image
        source={ankurBanner}
        resizeMode="contain"
        style={{ width: 280, height: 116 }}
      />
      <Image
        source={ankurDivider}
        accessible={false}
        resizeMode="contain"
        style={{ width: 230, height: 14, opacity: 0.85 }}
      />
    </Animated.View>
  );
}

export default function Root() {
  const [code, set] = useState<LanguageCode>(savedLanguage);
  const [showLaunch, setShowLaunch] = useState(true);
  function setCode(next: LanguageCode) {
    set(next);
    try {
      new File(Paths.document, "language.txt").write(next);
    } catch {
      /* Language remains available for this session. */
    }
  }
  return (
    <Language.Provider value={{ code, setCode }}>
      <StatusBar style="dark" />
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
        </Stack>
        {showLaunch && <LaunchScreen onDone={() => setShowLaunch(false)} />}
      </View>
    </Language.Provider>
  );
}
