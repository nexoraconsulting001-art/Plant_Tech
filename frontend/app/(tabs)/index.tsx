// Home: the shop (its logo, or ours when it has none), New order, and today's numbers. Saved orders are not
// shown here: a customer's saved items come back when they are picked in New order.
// The owner sees the whole shop's day; a worker sees their own sales.
// The owner also sees "Sold below stock": products whose stock went below zero, to count and correct, and
// "Low stock": products at or below their low-stock alert level, plus how many are out of stock.
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { apiGet } from "@/src/api";
import { useAuth } from "@/src/auth";
import { useCart } from "@/src/cart-context";
import { EmailPrompt } from "@/src/components/email-prompt";
import { OrderRow, OrderSummary } from "@/src/components/order-row";
import { Badge, Card, EmptyState, ErrorView, Icon, Screen, SectionTitle, T, Thumb } from "@/src/components/ui";
import { BrandIcon } from "@/src/components/brand";
import { formatCurrency, formatQtyUnit } from "@/src/format";
import { useRefreshOnFocus } from "@/src/hooks/useRefreshOnFocus";
import { Method, methodIcon, METHODS } from "@/src/payments";
import { colors, radius, spacing } from "@/src/theme";

type Below = { id: string; name: string; stock: number; unit: string };
type Low = Below & { min_stock: number };
type Today = {
  scope: "shop" | "mine"; sales: number; orders: number; by_method: Partial<Record<Method, number>>; recent: OrderSummary[];
  below_zero?: Below[]; below_zero_count?: number; // owner only
  low_stock?: Low[]; low_stock_count?: number; out_of_stock_count?: number; // owner only (servers before this: missing)
};

export default function Home() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, isOwner, can } = useAuth();
  const cart = useCart();
  const today = useQuery<Today>({ queryKey: ["today"], queryFn: () => apiGet("/dashboard/today"), enabled: can("sell") });
  useRefreshOnFocus(today.refetch);
  const d = today.data;
  const shop = user?.business?.name || t("Your shop");

  function startOrder() {
    cart.startNew(); // the order on screen (if any) stays saved for its customer
    router.push("/order/customer");
  }

  return (
    <Screen edgeBottom={false}>
      <EmailPrompt />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing["2xl"] }}
        refreshControl={<RefreshControl refreshing={today.isRefetching} onRefresh={today.refetch} tintColor={colors.green} />}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, paddingTop: spacing.xs }}>
          {user?.business?.logo_path ? <Thumb path={user.business.logo_path} size={56} icon="store" tint={colors.surface} contain />
            : <BrandIcon size={56} />}
          <View style={{ flex: 1 }}>
            {!isOwner && <T v="label">{shop}</T>}
            <T v="title">{isOwner ? shop : t("Hello, {{name}}", { name: user?.name ?? "" })}</T>
          </View>
          {isOwner ? (
            <Pressable accessibilityLabel={t("Account")} onPress={() => router.push("/(tabs)/more")}
              style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.greenTint, alignItems: "center", justifyContent: "center" }}>
              <T v="number" color={colors.greenDark}>{(user?.name || "?").charAt(0).toUpperCase()}</T>
            </Pressable>
          ) : <Badge text={t("Employee")} tone="blue" />}
        </View>

        {can("sell") ? (
          <Pressable testID="home-new-order" accessibilityRole="button" onPress={startOrder}
            style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: spacing.lg, paddingVertical: spacing.lg, paddingHorizontal: spacing.lg, minHeight: 100,
              borderRadius: radius.xl, backgroundColor: pressed ? colors.greenDark : colors.green })}>
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.white, alignItems: "center", justifyContent: "center" }}>
              <Icon name="cart-plus" size={30} color={colors.green} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="title" color={colors.white}>{t("New order")}</T>
              <T v="label" color={colors.greenOnDark}>{t("Choose the customer, then add items")}</T>
            </View>
            <Icon name="chevron-right" size={28} color={colors.white} />
          </Pressable>
        ) : (
          <Card>
            <EmptyState icon="lock" title={t("Billing is not enabled for your login")} subtitle={t("Please ask the shop owner to enable it.")} />
          </Card>
        )}

        {can("sell") && today.isError && <ErrorView message={(today.error as Error).message} onRetry={today.refetch} />}

        {d && d.scope === "shop" && (
          <Card style={{ gap: spacing.md }} testID="home-today">
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <T v="label">{t("Today's sales")}</T>
              <T v="bold" color={colors.inkSoft}>{d.orders === 1 ? t("1 order") : t("{{n}} orders", { n: d.orders })}</T>
            </View>
            <T v="amount" testID="home-sales">{formatCurrency(d.sales)}</T>
            {/* One row per payment type: full amounts at any screen width, nothing cut off. */}
            <View style={{ borderRadius: radius.md, backgroundColor: colors.page, paddingHorizontal: spacing.lg }}>
              {METHODS.filter((m) => m !== "Credit" || (d.by_method.Credit ?? 0) > 0.004).map((m, i) => (
                <View key={m} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48,
                  borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
                  <Icon name={methodIcon(m)} size={22} color={colors.inkSoft} />
                  <T v="bold" style={{ flex: 1 }}>{t(m)}</T>
                  <T v="number" style={{ fontSize: 20 }}>{formatCurrency(d.by_method[m] ?? 0)}</T>
                </View>
              ))}
            </View>
          </Card>
        )}

        {d && d.scope === "mine" && (
          <Card style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }} testID="home-today">
            <View style={{ flex: 1 }}>
              <T v="label">{t("Your sales today")}</T>
              <T v="amount" testID="home-sales">{formatCurrency(d.sales)}</T>
            </View>
            <View style={{ alignItems: "center", padding: spacing.md, minWidth: 84, borderRadius: radius.md, backgroundColor: colors.page }}>
              <T v="title">{d.orders}</T>
              <T v="label">{d.orders === 1 ? t("order") : t("orders")}</T>
            </View>
          </Card>
        )}

        {isOwner && !!d?.below_zero?.length && <BelowZero items={d.below_zero} count={d.below_zero_count ?? d.below_zero.length} />}

        {isOwner && !!(d?.low_stock_count || d?.out_of_stock_count) && (
          <LowStock items={d.low_stock ?? []} count={d.low_stock_count ?? 0} out={d.out_of_stock_count ?? 0} />
        )}

        {d && (
          <View style={{ gap: spacing.sm }}>
            <SectionTitle right={d.recent.length ? (
              <Pressable onPress={() => router.push("/(tabs)/orders")} style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: spacing.sm }}>
                <T v="bold" color={colors.green}>{t("See all")}</T>
              </Pressable>
            ) : undefined}>
              {d.scope === "shop" ? t("Today's orders") : t("Your orders today")}
            </SectionTitle>
            {d.recent.length ? d.recent.slice(0, 5).map((o) => <OrderRow key={o.id} o={o} showBy={d.scope === "shop"} />)
              : <T v="small">{t("No orders yet today. Tap New order to create the first bill.")}</T>}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

// Products sold without enough stock: their count is now below zero. Tap one to add stock or correct it.
function BelowZero({ items, count }: { items: Below[]; count: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const shown = items.slice(0, 5);
  return (
    <Card style={{ gap: spacing.sm, borderColor: colors.redLine }} testID="home-below-zero">
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <Icon name="alert-circle-outline" size={22} color={colors.red} />
        <T v="bold" style={{ flex: 1 }}>{t("Sold below stock")}</T>
        {count > shown.length && (
          <Pressable onPress={() => router.push({ pathname: "/(tabs)/products", params: { stock: "below", at: String(Date.now()) } })} hitSlop={8}
            style={{ minHeight: 44, justifyContent: "center" }} testID="home-below-zero-all">
            <T v="bold" color={colors.green}>{t("See all {{n}}", { n: count })}</T>
          </Pressable>
        )}
      </View>
      <T v="small">{t("These were sold without enough stock. Count them and update the stock.")}</T>
      <View style={{ borderRadius: radius.md, backgroundColor: colors.page, paddingHorizontal: spacing.lg }}>
        {shown.map((p, i) => (
          <Pressable key={p.id} testID={`home-below-${p.name}`} onPress={() => router.push({ pathname: "/products/[id]", params: { id: p.id } })}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
            <T v="bold" style={{ flex: 1 }}>{p.name}</T>
            <T v="number" color={colors.red}>{formatQtyUnit(p.stock, p.unit)}</T>
            <Icon name="chevron-right" size={22} color={colors.muted} />
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

// Products at or below their low-stock alert level (the Products tab's Low filter), lowest first, and how many
// are out of stock (its Out filter). The owner also gets these as phone notifications (More → Settings → Notifications).
function LowStock({ items, count, out }: { items: Low[]; count: number; out: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const shown = items.slice(0, 5);
  const openFilter = (stock: "low" | "out") => router.push({ pathname: "/(tabs)/products", params: { stock, at: String(Date.now()) } });
  return (
    <Card style={{ gap: spacing.sm }} testID="home-low-stock">
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <Icon name="package-variant" size={22} color={colors.amber} />
        <T v="bold" style={{ flex: 1 }}>{t("Low stock")}</T>
        {count > shown.length && (
          <Pressable onPress={() => openFilter("low")} hitSlop={8} style={{ minHeight: 44, justifyContent: "center" }} testID="home-low-all">
            <T v="bold" color={colors.green}>{t("See all {{n}}", { n: count })}</T>
          </Pressable>
        )}
      </View>
      {!!shown.length && (
        <View style={{ borderRadius: radius.md, backgroundColor: colors.page, paddingHorizontal: spacing.lg }}>
          {shown.map((p, i) => (
            <Pressable key={p.id} testID={`home-low-${p.name}`} onPress={() => router.push({ pathname: "/products/[id]", params: { id: p.id } })}
              style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48, borderTopWidth: i ? 1 : 0, borderTopColor: colors.line }}>
              <T v="bold" style={{ flex: 1 }}>{p.name}</T>
              <T v="number" color={colors.amber}>{formatQtyUnit(p.stock, p.unit)}</T>
              <Icon name="chevron-right" size={22} color={colors.muted} />
            </Pressable>
          ))}
        </View>
      )}
      {out > 0 && (
        <Pressable onPress={() => openFilter("out")} testID="home-out-of-stock"
          style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 48 }}>
          <Icon name="close-circle-outline" size={22} color={colors.red} />
          <T v="bold" style={{ flex: 1 }}>{out === 1 ? t("1 product is out of stock") : t("{{n}} products are out of stock", { n: out })}</T>
          <Icon name="chevron-right" size={22} color={colors.muted} />
        </Pressable>
      )}
    </Card>
  );
}
