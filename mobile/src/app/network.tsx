import { Text } from "react-native";
import { router } from "expo-router";
import { Page, Card, Button, useLabel } from "../ui";
export default function Network() {
  const t = useLabel();
  return (
    <Page>
      <Button
        light
        title={t("मागे", "Back")}
        onPress={() => router.replace("/")}
      />
      <Card title={t("ओळखी", "Network")}>
        <Text>
          {t(
            "पुरवठादार आणि मार्गदर्शकांची यादी अद्याप उपलब्ध नाही.",
            "Supplier and mentor introductions are not available yet.",
          )}
        </Text>
      </Card>
    </Page>
  );
}
