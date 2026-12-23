// More → Admin tools (app administrators only): App overview and Shared pictures.
// English only: admins read it, shops never see it (owner, 6 Dec 2026).
import { ScrollView } from "react-native";
import { Redirect, useRouter } from "expo-router";

import { useAuth } from "@/src/auth";
import { MenuIcon } from "@/src/components/menu-icon";
import { Header, Row, Screen } from "@/src/components/ui";
import { colors, spacing } from "@/src/theme";

export default function AdminTools() {
  const router = useRouter();
  const { user } = useAuth();
  if (!user?.is_admin) return <Redirect href="/(tabs)/more" />;
  return (
    <Screen>
      <Header title="Admin tools" />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}>
        <Row title="App overview" subtitle="Shops, bills and sales across the app" chevron testID="admin-overview"
          left={<MenuIcon name="chart-bar" />} onPress={() => router.push("/more/overview")} />
        <Row title="Shared pictures" subtitle="Plant pictures shared by all shops" chevron testID="admin-library"
          left={<MenuIcon name="image-multiple" tint={colors.amberTint} color={colors.amber} />} onPress={() => router.push("/more/library")} />
      </ScrollView>
    </Screen>
  );
}
