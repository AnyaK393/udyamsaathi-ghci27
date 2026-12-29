import { createContext, useContext, useState, type ReactNode } from "react";
import type { Profile, SessionClient } from "./services/api";
import { loadFixture } from "./Voice";
export const base = process.env.EXPO_PUBLIC_API_URL?.trim();
function useSessionState() {
  const [profile, set] = useState<Profile | null>(() =>
    base ? null : loadFixture(),
  );
  const [client, connect] = useState<SessionClient | null>(null);
  return { profile, set, client, connect };
}
const Founder = createContext<ReturnType<typeof useSessionState> | null>(null);
export function FounderProvider({ children }: { children: ReactNode }) {
  const value = useSessionState();
  return <Founder.Provider value={value}>{children}</Founder.Provider>;
}
export function useFounder() {
  const state = useContext(Founder);
  if (!state) throw Error("FOUNDER_CONTEXT");
  return state;
}
