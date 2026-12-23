// App admin: how the app is used across every shop (GET /api/admin/overview). English only (owner, 6 Dec 2026).
import { useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { Redirect, useRouter } from "expo-router";

import { useAuth } from "@/src/auth";
import { count, DayChart, demoNote, lastBillText, Line, Section, shopName, shortDate, Tile, useOverview, type Period } from "@/src/components/admin-overview";
import { Badge, Button, ErrorView, Header, LoadingView, Row, Screen, Segmented, T } from "@/src/components/ui";
import { formatCurrency, formatTime } from "@/src/format";
import { colors, spacing } from "@/src/theme";

type Range = "today" | "week" | "month";

function compare(range: Range, p: Period): string {
  if (range === "month") return "last 30 days";
  const before = p.before ?? 0;
  const what = range === "today" ? "yesterday" : "last week";
  if (p.bills === before) return `Same as ${what}`;
  if (before === 0) return `${count(p.bills - before)} more than ${what}`;
  const pct = Math.round((Math.abs(p.bills - before) / before) * 100);
  return `${pct}% ${p.bills > before ? "more" : "fewer"} than ${what}`;
}

export default function AppOverview() {
  const { user } = useAuth();
  const router = useRouter();
  const [range, setRange] = useState<Range>("week");
  const q = useOverview(!!user?.is_admin);

  if (!user?.is_admin) return <Redirect href="/(tabs)/more" />;
  const o = q.data;
  const p = o?.periods[range];
  const busiest = (o?.shop_list ?? []).filter((s) => s.bills_7d > 0 && !s.demo).sort((a, b) => b.bills_7d - a.bills_7d).slice(0, 3);

  return (
    <Screen>
      <Header title="App overview" right={<View style={{ marginRight: 12 }}><Badge text="Admin" tone="amber" /></View>} />
      {q.isLoading ? <LoadingView /> : q.isError || !o || !p ? <ErrorView message={(q.error as Error)?.message ?? ""} onRetry={q.refetch} /> : (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing["2xl"] }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={q.refetch} colors={[colors.green]} />}>
          <T v="small">Updated {formatTime(new Date(q.dataUpdatedAt).toISOString())}. Pull down to refresh.{demoNote(o) ? ` ${demoNote(o)}` : ""}</T>

          <Segmented<Range> value={range} onChange={setRange}
            options={[{ value: "today", label: "Today" }, { value: "week", label: "This week" }, { value: "month", label: "30 days" }]} />

          <View style={{ gap: spacing.md }}>
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Tile label="Shops" value={count(o.shops.total)} note={`${count(o.shops.new_7d)} new this week`} testID="ov-shops" />
              <Tile label="Active shops" value={`${count(o.shops.active_7d)} of ${count(o.shops.total)}`} note="made a bill this week" testID="ov-active" />
            </View>
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Tile label="Bills" value={count(p.bills)} note={compare(range, p)} testID="ov-bills" />
              <Tile label="Sales, all shops" value={formatCurrency(Math.round(p.sales))}
                note={range === "today" ? "today" : range === "week" ? "this week" : "last 30 days"} dark testID="ov-sales" />
            </View>
            {o.bills_all !== undefined && (
              <View style={{ flexDirection: "row" }}>
                <Tile label="Bills, all time" value={count(o.bills_all)} note="every bill made so far, cancelled ones left out" testID="ov-bills-all" />
              </View>
            )}
          </View>

          <Section title="Bills per day" right={<T v="caption">last 30 days</T>}>
            <DayChart days={o.days} />
          </Section>

          <Section title="Orders">
            <Line label="Bills today" value={count(o.periods.today.bills)} />
            <Line label="Bills this week" value={count(o.periods.week.bills)} />
            <Line label="Bills, last 30 days" value={count(o.periods.month.bills)} />
            <Line label="Cancelled, last 30 days" value={count(o.periods.month.cancelled)} tone={o.periods.month.cancelled ? "red" : undefined} />
            <Line label="Open quotes" value={count(o.orders.open_quotes)} />
            <Line label="Supplier bills, last 30 days" value={count(o.orders.supplier_bills_30d)} last />
          </Section>

          {o.attention.length > 0 && (
            <Section title={`Needs a look (${o.attention.length})`} tone="amber">
              <View style={{ gap: spacing.sm }}>
                {o.attention.slice(0, 3).map((s) => (
                  <Row key={s.id} title={shopName(s)} chevron testID={`ov-attention-${s.id}`}
                    subtitle={s.reason === "no_bill_yet" ? `Joined ${shortDate(s.joined)}, no bill yet` : lastBillText(s)}
                    onPress={() => router.push({ pathname: "/more/overview-shop", params: { id: s.id } })} />
                ))}
              </View>
              {o.attention.length > 3 && (
                <Button title={`See all ${o.attention.length}`} variant="outline" size="md"
                  onPress={() => router.push({ pathname: "/more/overview-shops", params: { sort: "look" } })} />
              )}
            </Section>
          )}

          <Section title="Busiest shops this week">
            {busiest.length === 0 ? <T v="small">No bills this week yet.</T> : busiest.map((s, i) => (
              <Row key={s.id} title={`${i + 1}. ${shopName(s)}`} right={<T v="bold">{count(s.bills_7d)} bills</T>}
                onPress={() => router.push({ pathname: "/more/overview-shop", params: { id: s.id } })} />
            ))}
            <Button title={`See all ${count(o.shop_list.length)} shops`} variant="secondary" size="md" testID="ov-all-shops"
              onPress={() => router.push({ pathname: "/more/overview-shops", params: { sort: "bills" } })} />
          </Section>

          <Section title="People using the app">
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Tile label="Owners" value={count(o.users.owners)} />
              <Tile label="Staff" value={count(o.users.staff)} />
            </View>
            <Line label="AI photo scans this month" value={count(o.ai_scans_month)} last />
          </Section>

          <T v="small" style={{ textAlign: "center" }}>Counts and totals only. No customer names or phone numbers are shown here.</T>
        </ScrollView>
      )}
    </Screen>
  );
}
