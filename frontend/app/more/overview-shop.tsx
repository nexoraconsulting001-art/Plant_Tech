// App admin: one shop's bills, sales and setup, with its owner's name and phone to call (owner, 6 Dec 2026).
import { Linking, RefreshControl, ScrollView, View } from "react-native";
import { Redirect, useLocalSearchParams } from "expo-router";

import { useAuth } from "@/src/auth";
import { count, DailySales, DayChart, Line, phoneText, Section, shopName, shortDate, Tile, useShopDetail } from "@/src/components/admin-overview";
import { Button, ErrorView, Header, LoadingView, Screen, T } from "@/src/components/ui";
import { formatCurrency, formatTime } from "@/src/format";
import { colors, radius, spacing } from "@/src/theme";

function lastBill(at: string | null, daysQuiet: number | null): string {
  if (!at || daysQuiet === null) return "No bill yet";
  if (daysQuiet === 0) return `Last bill today at ${formatTime(at)}`;
  if (daysQuiet === 1) return `Last bill yesterday at ${formatTime(at)}`;
  return `Last bill ${daysQuiet} days ago, ${shortDate(at)}`;
}

export default function OverviewShop() {
  const { user } = useAuth();
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const q = useShopDetail(id, !!user?.is_admin);

  if (!user?.is_admin) return <Redirect href="/(tabs)/more" />;
  const s = q.data;
  const active = s?.days_quiet !== null && s?.days_quiet !== undefined && s.days_quiet < 7;

  return (
    <Screen>
      <Header title={s ? shopName(s) : "Shop"} />
      {q.isLoading ? <LoadingView /> : q.isError || !s ? <ErrorView message={(q.error as Error)?.message ?? ""} onRetry={q.refetch} /> : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing["2xl"] }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} colors={[colors.green]} />}>
          <T v="small">Joined {shortDate(s.joined)}{s.demo ? ", demo shop" : ""}{s.closing ? ", being deleted" : ""}</T>

          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg,
            backgroundColor: active ? colors.greenTint : colors.amberTint, borderWidth: active ? 0 : 1, borderColor: "#F1D9A8" }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: active ? colors.green : colors.amber }} />
            <View style={{ flex: 1 }}>
              <T v="bold" color={active ? colors.greenDark : colors.amberInk}>{active ? "Active" : "Needs a look"}</T>
              <T v="small" color={colors.inkSoft}>{lastBill(s.last_bill_at, s.days_quiet)}</T>
            </View>
          </View>

          <View style={{ gap: spacing.md }}>
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Tile label="Bills, 7 days" value={count(s.bills_7d)} />
              <Tile label="Bills, 30 days" value={count(s.bills_30d)} />
            </View>
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Tile label="Sales, 30 days" value={formatCurrency(Math.round(s.sales_30d))} dark />
              <Tile label="Bills, all time" value={count(s.bills_all)} />
            </View>
          </View>

          <Section title="Sales per day" right={<T v="caption">last 30 days</T>}>
            <DayChart days={s.days} by="sales" height={90} />
            <DailySales days={s.days} />
          </Section>

          <Section title="Bills per day" right={<T v="caption">last 30 days</T>}>
            <DayChart days={s.days} height={90} />
          </Section>

          <Section title="How far they have set up">
            <Line label="Products" value={count(s.counts.products)} />
            <Line label="Customers" value={count(s.counts.customers)} />
            <Line label="Staff" value={count(s.counts.staff)} />
            <Line label="Open quotes" value={count(s.counts.open_quotes)} />
            <Line label="Supplier bills, last 30 days" value={count(s.counts.supplier_bills_30d)} />
            <Line label="Cancelled bills, last 30 days" value={count(s.cancelled_30d)} tone={s.cancelled_30d ? "red" : undefined} />
            <Line label="AI photo scans this month" value={count(s.counts.ai_scans_month)} last />
          </Section>

          <Section title="Shop owner">
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T v="bold">{s.owner.name || "No name given"}</T>
                {!!s.owner.phone && <T v="body" color={colors.inkSoft} selectable>{phoneText(s.owner.phone)}</T>}
              </View>
              {!!s.owner.phone && (
                <Button title="Call" icon="phone" size="md" testID="ov-call" onPress={() => Linking.openURL(`tel:${s.owner.phone}`)} />
              )}
            </View>
          </Section>
        </ScrollView>
      )}
    </Screen>
  );
}
