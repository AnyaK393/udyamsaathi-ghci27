import { FounderProvider } from "../../Founder";
import { Tabs } from "expo-router";
import { green, useLabel } from "../../ui";
export default function Layout() {
  const t = useLabel();
  return (
    <FounderProvider>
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
          options={{ title: t("सहसंस्थापक", "Co-Founder") }}
        />
        <Tabs.Screen
          name="capital"
          options={{ title: t("भांडवल", "Capital") }}
        />
        <Tabs.Screen
          name="documents"
          options={{ title: t("कागदपत्रे", "My Docs") }}
        />
        <Tabs.Screen name="network" options={{ title: t("ओळखी", "Network") }} />
      </Tabs>
    </FounderProvider>
  );
}
