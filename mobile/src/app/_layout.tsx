import { Stack } from "expo-router";
import { useState } from "react";
import { Language } from "../ui";
export default function Root() {
  const [en, set] = useState(false);
  return (
    <Language.Provider value={{ en, toggle: () => set(!en) }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="network" />
      </Stack>
    </Language.Provider>
  );
}
