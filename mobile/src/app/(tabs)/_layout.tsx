import { FounderProvider, useFounder } from "../../Founder";
import { Redirect, Tabs, usePathname } from "expo-router";
import { green, useLabel } from "../../ui";
export default function Layout() {
  return <FounderProvider><RoleTabs /></FounderProvider>;
}
function RoleTabs() {
  const t = useLabel();
  const { client } = useFounder();
  const path = usePathname();
  const recipient = client?.role === "mentor" || client?.role === "supplier";
  if (!client && path !== "/") return <Redirect href="/" />;
  return (
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: green,
          tabBarInactiveTintColor: "#494e4a",
          tabBarIconStyle: { display: "none" },
          tabBarLabelStyle: { fontSize: 14, fontWeight: "600", marginTop: 10 },
          tabBarStyle: { minHeight: 62 },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: recipient ? t("मुख्य", "Home", "मुख्य") : t("सहसंस्थापक", "Co-Founder", "सह-संस्थापक") }}
        />
        <Tabs.Screen
          name="network"
          options={{ title: recipient ? t("विनंत्या", "Requests", "अनुरोध") : t("ओळखी", "Network", "संपर्क"), href: client ? undefined : null }}
        />
        <Tabs.Screen
          name="capital"
          options={{ title: recipient ? t("प्रोफाइल", "Profile", "प्रोफ़ाइल") : t("भांडवल", "Capital", "पूँजी"), href: client ? undefined : null }}
        />
        <Tabs.Screen name="documents" options={{ title: t("कागदपत्रे", "My Docs", "मेरे दस्तावेज़"), href: client && !recipient ? undefined : null }} />
      </Tabs>
  );
}
