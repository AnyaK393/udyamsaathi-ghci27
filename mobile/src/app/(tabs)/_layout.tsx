import { FounderProvider, useFounder } from "../../Founder";
import { Redirect, Tabs, usePathname } from "expo-router";
import { Text, View, type ColorValue } from "react-native";
import { colors, useLabel } from "../../ui";

function TabIcon({ name, color }: { name: "index" | "network" | "capital" | "documents"; color: ColorValue }) {
  if (name === "index") {
    return (
      <View accessible={false} style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center" }}>
        <View style={{ width: 9, height: 13, borderWidth: 1.8, borderColor: color, borderRadius: 5 }} />
        <View style={{ width: 14, height: 5, borderBottomWidth: 1.8, borderLeftWidth: 1.8, borderRightWidth: 1.8, borderColor: color, borderBottomLeftRadius: 7, borderBottomRightRadius: 7, marginTop: -3 }} />
        <View style={{ width: 1.8, height: 3, backgroundColor: color }} />
      </View>
    );
  }
  if (name === "network") {
    return (
      <View accessible={false} style={{ width: 24, height: 22, flexDirection: "row", alignItems: "flex-end", justifyContent: "center" }}>
        <View style={{ alignItems: "center", marginRight: -3 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, borderWidth: 1.7, borderColor: color }} />
          <View style={{ width: 11, height: 6, borderTopLeftRadius: 6, borderTopRightRadius: 6, borderWidth: 1.7, borderBottomWidth: 0, borderColor: color, marginTop: 1 }} />
        </View>
        <View style={{ alignItems: "center" }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, borderWidth: 1.5, borderColor: color }} />
          <View style={{ width: 9, height: 5, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderWidth: 1.5, borderBottomWidth: 0, borderColor: color, marginTop: 1 }} />
        </View>
      </View>
    );
  }
  if (name === "capital") {
    return (
      <View accessible={false} style={{ width: 22, height: 22, alignItems: "center", justifyContent: "center", borderRadius: 11, borderWidth: 1.7, borderColor: color }}>
        <Text style={{ fontSize: 12, fontWeight: "800", color, lineHeight: 14 }}>₹</Text>
      </View>
    );
  }
  return (
    <View accessible={false} style={{ width: 18, height: 21, borderWidth: 1.7, borderColor: color, borderRadius: 3, padding: 3, justifyContent: "space-evenly" }}>
      <View style={{ height: 1.6, backgroundColor: color, borderRadius: 1 }} />
      <View style={{ height: 1.6, backgroundColor: color, borderRadius: 1 }} />
      <View style={{ height: 1.6, width: "65%", backgroundColor: color, borderRadius: 1 }} />
    </View>
  );
}

export default function Layout() {
  return (
    <FounderProvider>
      <RoleTabs />
    </FounderProvider>
  );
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
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontSize: 12, fontWeight: "700", marginBottom: 4 },
        tabBarStyle: {
          minHeight: 66,
          paddingTop: 6,
          paddingBottom: 6,
          backgroundColor: colors.surface,
          borderTopWidth: 1,
          borderTopColor: colors.border,
          elevation: 6,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: recipient ? t("मुख्य", "Home", "मुख्य") : t("सहसंस्थापक", "Co-Founder", "सह-संस्थापक"),
          tabBarIcon: ({ color }) => <TabIcon name="index" color={color} />,
        }}
      />
      <Tabs.Screen
        name="network"
        options={{
          title: recipient ? t("विनंत्या", "Requests", "अनुरोध") : t("ओळखी", "Network", "संपर्क"),
          href: client ? undefined : null,
          tabBarIcon: ({ color }) => <TabIcon name="network" color={color} />,
        }}
      />
      <Tabs.Screen
        name="capital"
        options={{
          title: recipient ? t("प्रोफाइल", "Profile", "प्रोफ़ाइल") : t("भांडवल", "Capital", "पूँजी"),
          href: client ? undefined : null,
          tabBarIcon: ({ color }) => <TabIcon name="capital" color={color} />,
        }}
      />
      <Tabs.Screen
        name="documents"
        options={{
          title: t("कागदपत्रे", "My Docs", "मेरे दस्तावेज़"),
          href: client && !recipient ? undefined : null,
          tabBarIcon: ({ color }) => <TabIcon name="documents" color={color} />,
        }}
      />
    </Tabs>
  );
}
