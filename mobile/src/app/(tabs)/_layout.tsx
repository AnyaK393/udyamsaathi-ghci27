import { FounderProvider, useFounder } from "../../Founder";
import { Tabs } from "expo-router";
import { green, useLabel } from "../../ui";
export default function Layout() {
  return <FounderProvider><RoleTabs /></FounderProvider>;
}
function RoleTabs() {
  const t = useLabel();
  const { client } = useFounder();
  const recipient = client?.role === "mentor" || client?.role === "supplier";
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
          options={{ title: recipient ? t("मुख्य", "Home") : t("सहसंस्थापक", "Co-Founder") }}
        />
        <Tabs.Screen
          name="network"
          options={{ title: recipient ? t("विनंत्या", "Requests") : t("ओळखी", "Network") }}
        />
        <Tabs.Screen
          name="capital"
          options={{ title: recipient ? t("प्रोफाइल", "Profile") : t("भांडवल", "Capital") }}
        />
        <Tabs.Screen name="documents" options={{ title: t("कागदपत्रे", "My Docs"), href: recipient ? null : undefined }} />
      </Tabs>
  );
}
