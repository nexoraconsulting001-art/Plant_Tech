// Who owes money (credit, Dec 2026): customers with an outstanding balance, most first, and the total. Opened from
// Customers and from Sales reports. GET /api/customers/outstanding.
import { FlatList, Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { apiGet } from "@/src/api";
import { EmptyState, ErrorView, Header, LoadingView, Screen, T } from "@/src/components/ui";
import { formatCurrency, formatPhone, plural } from "@/src/format";
import { useRefreshOnFocus } from "@/src/hooks/useRefreshOnFocus";
import { colors, radius, spacing } from "@/src/theme";

type Row = { id: string; name: string; phone: string; outstanding: number };

export default function Outstanding() {
  const { t } = useTranslation();
  const router = useRouter();
  const q = useQuery<{ total: number; count: number; customers: Row[] }>({ queryKey: ["outstanding"], queryFn: () => apiGet("/customers/outstanding") });
  useRefreshOnFocus(q.refetch);
  const d = q.data;
  return (
    <Screen bg={colors.surface}>
      <Header title={t("Who owes money")} />
      {!d ? (q.isError ? <ErrorView message={(q.error as Error).message} onRetry={q.refetch} /> : <LoadingView />) : (
        <FlatList
          data={d.customers}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
          ListHeaderComponent={
            <View style={{ padding: spacing.lg, marginBottom: spacing.sm, borderRadius: radius.lg, backgroundColor: colors.amberTint, gap: 2 }}>
              <T v="label" color={colors.amberInk}>{t("Total owed")}</T>
              <T v="amount" color={colors.amberInk} testID="outstanding-total">{formatCurrency(d.total)}</T>
              <T v="small" color={colors.amberInk}>{plural(d.count, "1 customer", "{{n}} customers")}</T>
            </View>
          }
          ListEmptyComponent={<EmptyState icon="notebook-check-outline" title={t("Nobody owes money")} />}
          renderItem={({ item: c }) => (
            <Pressable testID={`outstanding-${c.name}`} onPress={() => router.push({ pathname: "/customers/[id]", params: { id: c.id } })}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, minHeight: 68,
                borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.85 : 1 })}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T v="bold">{c.name}</T>
                <T v="small">{formatPhone(c.phone)}</T>
              </View>
              <T v="number" color={colors.amberInk}>{formatCurrency(c.outstanding)}</T>
            </Pressable>
          )}
        />
      )}
    </Screen>
  );
}
