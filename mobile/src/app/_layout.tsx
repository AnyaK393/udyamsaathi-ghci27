import { Stack } from "expo-router";
import { useState } from "react";
import { File, Paths } from "expo-file-system";
import { Language, type LanguageCode } from "../ui";
function savedLanguage(): LanguageCode {
  try { const code = new File(Paths.document, "language.txt").textSync(); if (code === "mr" || code === "hi" || code === "en") return code; } catch { /* First run or web. */ }
  return "mr";
}
export default function Root() {
  const [code, set] = useState<LanguageCode>(savedLanguage);
  function setCode(next: LanguageCode) {
    set(next);
    try { new File(Paths.document, "language.txt").write(next); } catch { /* Language remains available for this session. */ }
  }
  return (
    <Language.Provider value={{ code, setCode }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
      </Stack>
    </Language.Provider>
  );
}
