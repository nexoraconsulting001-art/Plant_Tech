// App overview (app admins only): the pieces its two screens share. English only, by the owner's choice
// (6 Dec 2026): admins read it, shops never see it, so these texts are not in hi.json.
import { Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";

import { apiGet } from "@/src/api";
import { MAX_FONT_SCALE, T } from "@/src/components/ui";
import { colors, fonts, radius, spacing } from "@/src/theme";

export type Day = { date: string; bills: number; sales: number };
export type Period = { bills: number; sales: number; cancelled: number; before?: number };
export type ShopRow = {
  id: string; name: string; joined: string; demo: boolean; closing: boolean; last_bill_day: string | null;
  days_quiet: number | null; bills_7d: number; bills_30d: number; sales_30d: number; reason?: "quiet" | "no_bill_yet";
};
export type Overview = {
  today: string;
  shops: { total: number; new_7d: number; active_7d: number };
  users: { owners: number; staff: number };
  periods: { today: Period; week: Period; month: Period };
  days: Day[];
  orders: { open_quotes: number; supplier_bills_30d: number };
  ai_scans_month: number;
  attention: ShopRow[];
  shop_list: ShopRow[];
};
export type ShopDetail = {
  id: string; name: string; joined: string; demo: boolean; closing: boolean;
  owner: { name: string; phone: string }; last_bill_at: string | null; days_quiet: number | null;
  bills_7d: number; bills_30d: number; bills_all: number; sales_30d: number; cancelled_30d: number; days: Day[];
  counts: { products: number; customers: number; staff: number; open_quotes: number; supplier_bills_30d: number; ai_scans_month: number };
};

export function useOverview(enabled: boolean) {
  return useQuery<Overview>({ queryKey: ["admin-overview"], queryFn: () => apiGet("/admin/overview"), enabled, staleTime: 60_000 });
}

export function useShopDetail(id: string, enabled: boolean) {
  return useQuery<ShopDetail>({ queryKey: ["admin-shop", id], queryFn: () => apiGet(`/admin/shops/${encodeURIComponent(id)}`), enabled: enabled && !!id });
}

// "2026-12-06" -> "6 Dec"
export function shortDate(key: string | null | undefined): string {
  if (!key) return "";
  return new Date(`${key.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", { timeZone: "UTC", day: "numeric", month: "short" });
}

export function shopName(s: { name: string }): string {
  return s.name.trim() || "Shop not named yet";
}

export function lastBillText(s: { days_quiet: number | null }): string {
  if (s.days_quiet === null) return "No bill yet";
  if (s.days_quiet === 0) return "Billed today";
  if (s.days_quiet === 1) return "Billed yesterday";
  return `No bill for ${s.days_quiet} days`;
}

// "+919811122334" -> "98111 22334"
export function phoneText(phone: string): string {
  const d = phone.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, "");
  return d.length === 10 ? `${d.slice(0, 5)} ${d.slice(5)}` : phone;
}

export function count(n: number): string {
  return n.toLocaleString("en-IN");
}

export function Tile({ label, value, note, dark, testID }: { label: string; value: string; note?: string; dark?: boolean; testID?: string }) {
  return (
    <View testID={testID} style={{ flex: 1, minWidth: 0, gap: 2, padding: spacing.lg, borderRadius: radius.lg,
      backgroundColor: dark ? colors.green : colors.surface, borderWidth: dark ? 0 : 1, borderColor: colors.line }}>
      <T v="label" color={dark ? colors.greenOnDark : colors.inkSoft} numberOfLines={1}>{label}</T>
      <Text maxFontSizeMultiplier={MAX_FONT_SCALE} numberOfLines={1} adjustsFontSizeToFit
        style={{ fontFamily: fonts.display, fontSize: 32, lineHeight: 40, color: dark ? colors.white : colors.ink }}>{value}</Text>
      {!!note && <T v="caption" color={dark ? colors.greenOnDark : colors.muted} style={{ fontSize: 14 }}>{note}</T>}
    </View>
  );
}

export function Section({ title, children, right, tone }: { title: string; children: React.ReactNode; right?: React.ReactNode; tone?: "amber" }) {
  return (
    <View style={{ gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1,
      backgroundColor: tone === "amber" ? colors.amberTint : colors.surface, borderColor: tone === "amber" ? "#F1D9A8" : colors.line }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: spacing.sm }}>
        <T v="number" color={tone === "amber" ? colors.amberInk : colors.ink} style={{ fontSize: 20, flexShrink: 1 }}>{title}</T>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Line({ label, value, last, tone }: { label: string; value: string; last?: boolean; tone?: "red" }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.md, paddingVertical: spacing.md,
      borderBottomWidth: last ? 0 : 1, borderColor: colors.line }}>
      <T v="body" style={{ flexShrink: 1 }}>{label}</T>
      <T v="bold" color={tone === "red" ? colors.red : colors.ink}>{value}</T>
    </View>
  );
}

// Bills per day: one bar a day, today's in dark green. The busiest day reaches the top.
export function BillsChart({ days, height = 120 }: { days: Day[]; height?: number }) {
  const max = Math.max(1, ...days.map((d) => d.bills));
  const busiest = days.reduce<Day | null>((b, d) => (d.bills > (b?.bills ?? 0) ? d : b), null);
  const mid = days[Math.floor(days.length / 2)];
  return (
    <View style={{ gap: spacing.sm }}>
      <View accessible accessibilityLabel={`Bills per day, ${days.length} days, busiest ${busiest?.bills ?? 0}`}
        style={{ flexDirection: "row", alignItems: "flex-end", gap: 3, height, borderBottomWidth: 1, borderColor: colors.lineStrong, paddingBottom: 2 }}>
        {days.map((d, i) => (
          <View key={d.date} style={{ flex: 1, height: d.bills ? Math.max(3, Math.round((d.bills / max) * (height - 8))) : 0,
            borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: i === days.length - 1 ? colors.green : "#9FC7AE" }} />
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <T v="caption">{shortDate(days[0]?.date)}</T>
        <T v="caption">{shortDate(mid?.date)}</T>
        <T v="caption">Today</T>
      </View>
      {busiest ? <T v="small">Busiest day: <T v="small" color={colors.ink} style={{ fontFamily: fonts.bold }}>{count(busiest.bills)} bills</T>, {shortDate(busiest.date)}</T>
        : <T v="small">No bills in these days.</T>}
    </View>
  );
}
