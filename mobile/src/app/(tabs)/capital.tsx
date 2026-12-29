import { Text } from "react-native";
import { Page, Card, useLabel } from "../../ui";
export default function Capital() {
  const t = useLabel();
  return (
    <Page>
      <Card title={t("भांडवल", "Capital")}>
        <Text>
          {t(
            "बचत आणि खर्चाची पुष्टी केल्यावर इथे भांडवलाचा अंदाज दिसेल.",
            "Your funding estimate will appear here after you confirm savings and costs.",
          )}
        </Text>
      </Card>
    </Page>
  );
}
