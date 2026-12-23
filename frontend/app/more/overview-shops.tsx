// App admin: every shop with its bills and sales, sorted by bills (demo shops last), by how long it has been quiet, or newest first.
import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, View } from "react-native";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";

import { useAuth } from "@/src/auth";
import { count, demoNote, lastBillText, shopName, shortDate, useOverview, type ShopRow } from "@/src/components/admin-overview";
import { Chip, EmptyState, ErrorView, Header, LoadingView, Screen, SearchBox, T } from "@/src/components/ui";
import { formatCurrency } from "@/src/format";
import { colors, fonts, radius, spacing } from "@/src/theme";

type Sort = "bills" | "look" | "newest";

const quiet = (s: ShopRow) => (s.days_quiet === null ? 100_000 : s.days_quiet);
const SORTS: Record<Sort, (a: ShopRow, b: ShopRow) => number> = {
  bills: (a, b) => Number(a.demo) - Number(b.demo) || b.bills_30d - a.bills_30d || b.bills_7d - a.bills_7d,
  look: (a, b) => quiet(b) - quiet(a),
  newest: (a, b) => b.joined.localeCompare(a.joined),
};

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <T v="number" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 20, lineHeight: 26 }}>{value}</T>
      <T v="caption">{label}</T>
    </View>
  );
}

function ShopCard({ s, onPress }: { s: ShopRow; onPress: () => void }) {
  const active = s.days_quiet !== null && s.days_quiet < 7;
  return (
    <Pressable onPress={onPress} testID={`ov-shop-${s.id}`} accessibilityRole="button"
      style={({ pressed }) => ({ gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface,
        borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.85 : 1 })}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing.sm }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="bold">{shopName(s)}</T>
          <T v="small">Joined {shortDate(s.joined)}{s.demo ? ", demo shop" : ""}{s.closing ? ", being deleted" : ""}</T>
        </View>
        <View style={{ paddingHorizontal: spacing.md, paddingVertical: 3, borderRadius: 999, borderWidth: active ? 0 : 1,
          backgroundColor: active ? colors.greenTint : colors.amberTint, borderColor: "#F1D9A8" }}>
          <T v="caption" color={active ? colors.greenDark : colors.amberInk} style={{ fontFamily: fonts.bold }}>
            {s.days_quiet !== null && s.days_quiet >= 7 ? `Quiet ${s.days_quiet} days` : lastBillText(s)}
          </T>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: spacing.sm, borderTopWidth: 1, borderColor: colors.line, paddingTop: spacing.sm }}>
        <Stat value={count(s.bills_7d)} label="bills, 7 days" />
        <Stat value={count(s.bills_30d)} label="bills, 30 days" />
        <Stat value={formatCurrency(Math.round(s.sales_30d))} label="sales, 30 days" />
      </View>
    </Pressable>
  );
}

export default function OverviewShops() {
  const { user } = useAuth();
  const router = useRouter();
  const params = useLocalSearchParams<{ sort?: string }>();
  const [sort, setSort] = useState<Sort>(params.sort === "look" || params.sort === "newest" ? params.sort : "bills");
  const [search, setSearch] = useState("");
  const q = useOverview(!!user?.is_admin);

  const shown = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (q.data?.shop_list ?? []).filter((x) => !s || shopName(x).toLowerCase().includes(s)).sort(SORTS[sort]);
  }, [q.data, search, sort]);

  if (!user?.is_admin) return <Redirect href="/(tabs)/more" />;
  const o = q.data;

  return (
    <Screen>
      <Header title="All shops" />
      {q.isLoading ? <LoadingView /> : q.isError || !o ? <ErrorView message={(q.error as Error)?.message ?? ""} onRetry={q.refetch} /> : (
        <FlatList
          data={shown}
          keyExtractor={(s) => s.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing["2xl"] }}
          ListHeaderComponent={
            <View style={{ gap: spacing.md }}>
              <T v="small">{count(o.shops.total)} shops, {count(o.shops.active_7d)} made a bill this week{demoNote(o) ? `. ${demoNote(o)}` : ""}</T>
              <SearchBox value={search} onChangeText={setSearch} placeholder="Search shop name" testID="ov-search" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
                <Chip label="Most bills" active={sort === "bills"} onPress={() => setSort("bills")} testID="ov-sort-bills" />
                <Chip label="Needs a look" active={sort === "look"} tone="amber" onPress={() => setSort("look")} testID="ov-sort-look" />
                <Chip label="Newest" active={sort === "newest"} onPress={() => setSort("newest")} testID="ov-sort-newest" />
              </ScrollView>
            </View>
          }
          ListEmptyComponent={<EmptyState icon="store-search-outline" title="No shop by that name" />}
          renderItem={({ item }) => (
            <ShopCard s={item} onPress={() => router.push({ pathname: "/more/overview-shop", params: { id: item.id } })} />
          )}
        />
      )}
    </Screen>
  );
}
