import { useContext, useState } from "react";
import { Image, Pressable, Text, TextInput, View } from "react-native";
import { File, Paths } from "expo-file-system";
import { base } from "./Founder";
import { signIn, signUp, type AccountRole, type SessionClient } from "./services/api";
import { authCopy } from "./services/authCopy";
import { BrandDivider, Button, colors, Feedback, Language, Page } from "./ui";

const ankurBanner = require("../assets/ankur-banner.png");
const ankurIcon = require("../assets/ankur-icon.png");

function savedRole(): AccountRole | null {
  try {
    const role = new File(Paths.document, "onboarding-role.txt").textSync();
    return role === "founder" || role === "mentor" || role === "supplier" ? role : null;
  } catch { return null; }
}

function BrandHeader() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 }}>
      <Image source={ankurIcon} accessible={false} resizeMode="contain" style={{ width: 38, height: 38 }} />
      <View>
        <Text style={{ color: colors.heading, fontSize: 21, fontWeight: "800", lineHeight: 23 }}>Ankur</Text>
        <Text style={{ color: colors.primary, fontSize: 13, fontWeight: "700", lineHeight: 16 }}>अंकुर</Text>
      </View>
    </View>
  );
}

function Field({ label, value, change, password = false, username = false }: {
  label: string; value: string; change: (value: string) => void; password?: boolean; username?: boolean;
}) {
  return <View style={{ gap: 7 }}>
    <Text style={{ color: colors.text, fontSize: 16, fontWeight: "600" }}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={change}
      secureTextEntry={password} autoCapitalize={password || username ? "none" : "sentences"}
      autoCorrect={false} editable
      style={{ minHeight: 54, borderColor: colors.border, borderWidth: 1,
        borderRadius: 12, backgroundColor: colors.surface, paddingHorizontal: 14,
        color: colors.text, fontSize: 17 }} />
  </View>;
}

export function Onboarding({ onAuthenticated }: { onAuthenticated: (client: SessionClient) => void }) {
  const { code, setCode } = useContext(Language);
  const copy = authCopy[code];
  const [role, setRole] = useState<AccountRole | null>(savedRole);
  const [stage, setStage] = useState<"language" | "role" | "auth">(() => savedRole() ? "auth" : "language");
  const [mode, setMode] = useState<"choice" | "signin" | "signup">("choice");
  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function selectRole(next: AccountRole) {
    setRole(next);
    try { new File(Paths.document, "onboarding-role.txt").write(next); } catch { /* This session still works. */ }
    setUsername(""); setPassword(""); setMode("choice"); setError(""); setStage("auth");
  }
  async function submit() {
    if (!role || !base || busy) { setError(copy.connectionError); return; }
    setBusy(true); setError("");
    try {
      const account = mode === "signup"
        ? await signUp(base, { full_name: name.trim(), username: username.trim(), password,
            city: city.trim(), role, language: code })
        : await signIn(base, password, username.trim(), role);
      onAuthenticated(account);
    } catch (cause) {
      const kind = cause instanceof Error ? cause.message : "";
      setError(kind === "UNAUTHENTICATED" ? copy.invalidCredentials
        : kind === "USERNAME_TAKEN" ? copy.usernameTaken
        : kind === "INVALID_INPUT" ? copy.invalidInput
        : kind === "ROLE_MISMATCH" ? copy.roleMismatch : copy.connectionError);
    } finally { setBusy(false); }
  }
  return <Page showHeader={false}>
    {stage === "language" ? <>
      <View style={{ alignItems: "center", gap: 10, marginTop: 22, marginBottom: 8 }}>
        <Image
          source={ankurBanner}
          accessibilityLabel="Ankur अंकुर"
          resizeMode="contain"
          style={{ width: 250, height: 103 }}
        />
        <Text style={{ color: colors.muted, fontSize: 16, textAlign: "center" }}>{copy.tagline}</Text>
      </View>
      <BrandDivider />
      <Text accessibilityRole="header" style={{ color: colors.heading, fontSize: 22, fontWeight: "700" }}>{copy.chooseLanguage}</Text>
      {([ ["mr", "मराठी"], ["hi", "हिन्दी"], ["en", "English"] ] as const).map(([language, label]) =>
        <Pressable key={language} accessibilityRole="radio" accessibilityState={{ selected: code === language }}
          onPress={() => setCode(language)} style={{ minHeight: 56, borderWidth: 1,
            borderColor: code === language ? colors.primary : colors.border,
            borderRadius: 14, backgroundColor: code === language ? colors.secondary : colors.surface,
            paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: code === language ? "700" : "500" }}>{label}</Text>
          <Text style={{ color: colors.primary, fontSize: 20 }}>{code === language ? "◉" : "○"}</Text>
        </Pressable>)}
      <Button title={copy.continue} onPress={() => setStage("role")} />
    </> : stage === "role" ? <>
      <BrandHeader />
      <BrandDivider />
      <Text accessibilityRole="header" style={{ color: colors.heading, fontSize: 24, fontWeight: "700" }}>{copy.roleTitle}</Text>
      <Text style={{ color: colors.muted, fontSize: 16 }}>{copy.roleIntro}</Text>
      {(["founder", "mentor", "supplier"] as const).map(next => <Pressable key={next}
        accessibilityRole="button" accessibilityLabel={`${copy[next]}. ${copy[`${next}Desc`]}`}
        onPress={() => selectRole(next)} style={{ minHeight: 86, borderWidth: 1,
          borderColor: colors.border, borderRadius: 16, backgroundColor: colors.surface,
          padding: 16, justifyContent: "center", gap: 5,
          shadowColor: colors.heading, shadowOffset: { width: 0, height: 2 },
          shadowOpacity: 0.05, shadowRadius: 5, elevation: 1 }}>
        <Text style={{ color: colors.heading, fontSize: 19, fontWeight: "700" }}>{copy[next]}</Text>
        <Text style={{ color: colors.muted, fontSize: 15 }}>{copy[`${next}Desc`]}</Text>
      </Pressable>)}
      <Button light title={copy.changeLanguage} onPress={() => setStage("language")} />
    </> : <>
      <BrandHeader />
      <BrandDivider />
      <Text accessibilityRole="header" style={{ color: colors.heading, fontSize: 24, fontWeight: "700" }}>{copy.accountTitle}</Text>
      <Text style={{ color: colors.muted, fontSize: 17 }}>{role ? copy[role] : ""}</Text>
      {mode === "choice" ? <>
        <Button title={copy.signIn} onPress={() => { setMode("signin"); setError(""); }} />
        <Button light title={copy.signUp} onPress={() => { setMode("signup"); setError(""); }} />
      </> : <>
        {mode === "signup" && <Field label={copy.fullName} value={name} change={setName} />}
        <Field label={copy.username} value={username} change={setUsername} username />
        <Field label={copy.password} value={password} change={setPassword} password />
        {mode === "signup" && <Field label={copy.city} value={city} change={setCity} />}
        <Button title={mode === "signup" ? copy.signUp : copy.signIn}
          disabled={busy || !username.trim() || !password || (mode === "signup" && (!name.trim() || !city.trim()))}
          onPress={() => { void submit(); }} />
        <Button light title={copy.back} onPress={() => { setMode("choice"); setPassword(""); setError(""); }} />
      </>}
      <Feedback busy={busy} error={error} />
      <Button light title={copy.changeRole} onPress={() => { setStage("role"); setMode("choice"); setPassword(""); setError(""); }} />
      <Button light title={copy.changeLanguage} onPress={() => { setStage("language"); setMode("choice"); setPassword(""); setError(""); }} />
    </>}
  </Page>;
}
