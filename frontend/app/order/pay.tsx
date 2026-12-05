// Payment: who is paying (the order's customer) and how. Cash and Card make the bill straight away;
// UPI first shows the shop's pay QR (when the shop has a UPI ID; the settings are fetched first if not loaded yet,
// so a quick tap never bills UPI without the QR).
// The stock of the order's products is checked again here. Not enough: the owner sees what each stock will go
// to and confirms before billing; an employee is asked to change the order or get the stock updated.
// Correcting a bill: what the old bill took counts as back in stock, and the bill made is the corrected one.
// Credit (Dec 2026): "Credit" puts the whole bill on the customer's credit (after a confirm); "Part payment" takes a
// paid-now amount and the chosen method bills that much, the rest on credit. What the customer already owes is shown
// (to those who may see customers' accounts).
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Redirect, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { apiGet } from "@/src/api";
import { useAuth } from "@/src/auth";
import { businessQuery, upiList, useBusiness } from "@/src/business";
import { isLoose, useCart } from "@/src/cart-context";
import { confirm, notice } from "@/src/confirm";
import { NetStatus } from "@/src/components/net-status";
import { CorrectionBanner, OrderCustomerBar } from "@/src/components/order-customer";
import { useToast } from "@/src/components/toast";
import { Button, Field, Header, Icon, Screen, T } from "@/src/components/ui";
import { formatCurrency, plural } from "@/src/format";
import { PaymentMethod, useCreateBill } from "@/src/order";
import { methodIcon, METHODS } from "@/src/payments";
import { askOwner, shortWarning } from "@/src/stock";
import { colors, radius, spacing } from "@/src/theme";
import type { Product } from "@/src/types";


export default function OrderPay() {
  const { t } = useTranslation();
  const router = useRouter();
  const cart = useCart();
  // Opened with no customer (a reload, an old link): pick one first. Not when the order is cleared while open (Discard).
  const [openedWithout] = useState(() => !cart.customer);
  const bill = useCreateBill();
  const { isOwner, can } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const biz = useBusiness();
  const [checking, setChecking] = useState(false); // reading the shop's UPI IDs before opening the QR
  const [part, setPart] = useState(false); // part payment: paid now below the total, the rest on credit
  const [paidText, setPaidText] = useState("");
  const owes = useQuery<{ outstanding: number }>({ queryKey: ["customer-owes", cart.customer?.id],
    queryFn: () => apiGet(`/customers/${cart.customer!.id}/ledger?limit=1`), enabled: !!cart.customer && can("customers"), staleTime: 0 });
  const before = owes.data?.outstanding ?? 0;
  const paidNow = part && paidText !== "" ? Number(paidText) : undefined;
  const partOk = !part || (paidNow != null && Number.isFinite(paidNow) && paidNow >= 0 && paidNow < cart.total - 0.004);
  const onCredit = paidNow != null && partOk ? Math.round((cart.total - paidNow) * 100) / 100 : 0;
  // how much of each product this order takes, against its stock right now
  const want = new Map<string, number>();
  for (const i of cart.items) if (!isLoose(i.product_id)) want.set(i.product_id, (want.get(i.product_id) ?? 0) + i.quantity);
  const ids = [...want.keys()].sort().join(",");
  const fresh = useQuery<Product[]>({ queryKey: ["products", "stock", ids], queryFn: () => apiGet(`/products?ids=${ids}`), enabled: !!ids,
    staleTime: 0 }); // always the latest count
  const stockOf = (p: Product) => p.stock + cart.returning(p.id); // a correction gives the old bill's quantity back first
  const short = (fresh.data ?? []).filter((p) => (want.get(p.id) ?? 0) > stockOf(p) + 1e-9)
    .map((p) => (isOwner ? shortWarning(p.name, stockOf(p), want.get(p.id)!, p.unit) : askOwner(p.name, stockOf(p), p.unit)));

  if (openedWithout) return <Redirect href={cart.correcting ? { pathname: "/order/customer", params: { change: "1" } } : "/order/customer"} />;

  async function pay(m: PaymentMethod) {
    if (m !== "Credit" && !partOk) {
      toast.show(t("Paid now must be less than the bill total."), "error");
      return;
    }
    if (m === "Credit" && !(await confirm(t("Put on credit?"), t("{{amount}} goes on {{name}}'s credit.", {
      amount: formatCurrency(cart.total), name: cart.customer?.name ?? "" }), t("Put on credit")))) return;
    if (short.length && !isOwner) {
      await notice(t("Not enough stock"), short.join("\n"));
      return;
    }
    if (short.length && !(await confirm(t("Sell below stock?"), `${short.join("\n")}\n\n${t("Bill anyway? The stock will go below zero.")}`,
      t("Bill anyway")))) return;
    if (m === "UPI") {
      let b = biz.data;
      if (!b) {
        setChecking(true);
        try {
          b = await qc.fetchQuery(businessQuery);
        } catch (e: any) {
          toast.show(e.message, "error");
          return;
        } finally {
          setChecking(false);
        }
      }
      if (upiList(b).length) {
        router.push({ pathname: "/order/upi", params: { ...(short.length ? { short: "1" } : {}), ...(paidNow != null ? { paid: String(paidNow) } : {}) } });
        return;
      }
    }
    bill.create(m, short.length > 0, undefined, m === "Credit" ? undefined : paidNow);
  }

  return (
    <Screen bg={colors.surface}>
      <Header title={t("Payment")} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}>
        <NetStatus />
        <CorrectionBanner />
        <View style={{ alignItems: "center", padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.greenTint }}>
          <T v="label" color={colors.greenDark}>{t("Customer pays")}</T>
          <T v="amount" style={{ fontSize: 52, lineHeight: 58 }} testID="pay-total">{formatCurrency(cart.total)}</T>
          <T v="small" color={colors.greenDark}>
            {[plural(cart.count, "1 item", "{{n}} items"),
              cart.gstIncluded > 0.004 ? t("includes GST {{gst}}", { gst: formatCurrency(cart.gstIncluded) })
                : cart.gstRemoved ? t("no GST on this bill") : ""].filter(Boolean).join(" · ")}
          </T>
          {cart.correcting?.paid != null && (
            <T v="small" color={colors.greenDark} testID="pay-difference" style={{ marginTop: spacing.sm, textAlign: "center", fontWeight: "700" }}>
              {[t("Already paid {{amount}} on {{number}}", { amount: formatCurrency(cart.correcting.paid), number: cart.correcting.number }),
                cart.correcting.paid - cart.total > 0.004 ? t("Give back {{amount}}", { amount: formatCurrency(cart.correcting.paid - cart.total) })
                  : cart.total - cart.correcting.paid > 0.004 ? t("Collect {{amount}} more", { amount: formatCurrency(cart.total - cart.correcting.paid) })
                    : t("Nothing to give back or collect")].join(" · ")}
            </T>
          )}
        </View>

        <View style={{ gap: spacing.sm }}>
          <T v="label">{t("Customer")}</T>
          <OrderCustomerBar />
          {Math.abs(before) > 0.004 && (
            <T v="small" color={before > 0 ? colors.amberInk : colors.greenDark} testID="pay-owes">
              {before > 0 ? t("Owes {{amount}} from before", { amount: formatCurrency(before) })
                : t("Advance {{amount}} with the shop", { amount: formatCurrency(-before) })}
            </T>
          )}
        </View>

        {short.length > 0 && (
          <View testID="pay-short" style={{ gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1,
            borderColor: isOwner ? colors.amber : colors.redLine, backgroundColor: isOwner ? colors.amberTint : colors.redTint }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <Icon name="alert-circle-outline" size={22} color={isOwner ? colors.amberInk : colors.red} />
              <T v="bold" color={isOwner ? colors.amberInk : colors.red} style={{ flex: 1 }}>
                {isOwner ? t("Selling more than the stock count") : t("Not enough stock")}
              </T>
            </View>
            {short.map((s) => <T key={s} v="small" color={isOwner ? colors.amberInk : colors.red}>{s}</T>)}
            {!isOwner && <Button title={t("Change the order")} icon="pencil-outline" variant="outline" size="md" onPress={() => router.back()} testID="pay-change-order" />}
          </View>
        )}

        <View style={{ gap: spacing.md }}>
          <T v="label">{t("How is the customer paying?")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
            {METHODS.filter((m) => !part || m !== "Credit").map((m) => (
              <Pressable key={m} testID={`pay-${m}`} disabled={bill.busy || checking || !cart.customer} onPress={() => pay(m)}
                style={({ pressed }) => ({ flexGrow: 1, flexBasis: part ? "28%" : "44%", alignItems: "center", justifyContent: "center", gap: 6,
                  minHeight: 96, borderRadius: radius.lg, borderWidth: 2, borderColor: m === "Credit" ? colors.amber : colors.green,
                  backgroundColor: pressed ? colors.greenTint : colors.surface, opacity: bill.busy || checking ? 0.5 : 1 })}>
                <Icon name={methodIcon(m)} size={36} color={m === "Credit" ? colors.amberInk : colors.green} />
                <T v="bodyLarge" color={m === "Credit" ? colors.amberInk : colors.greenDark}>{t(m)}</T>
              </Pressable>
            ))}
          </View>
          {part ? (
            <View style={{ gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line }}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <T v="bold" style={{ flex: 1 }}>{t("Part payment")}</T>
                <Pressable onPress={() => { setPart(false); setPaidText(""); }} hitSlop={8} testID="pay-full">
                  <T v="bold" color={colors.green}>{t("Pay in full")}</T>
                </Pressable>
              </View>
              <Field label={t("Paid now ₹")} value={paidText} onChangeText={(v) => setPaidText(v.replace(/[^0-9.]/g, ""))} keyboardType="decimal-pad"
                placeholder="0" testID="pay-paid-now"
                error={paidText !== "" && !partOk ? t("Paid now must be less than the bill total.") : undefined}
                hint={onCredit > 0 ? t("On credit: {{amount}}", { amount: formatCurrency(onCredit) }) : undefined} />
              {onCredit > 0 && can("customers") && (
                <T v="small" testID="pay-after">{t("After this bill {{name}} owes {{amount}}", { name: cart.customer?.name ?? "",
                  amount: formatCurrency(before + onCredit) })}</T>
              )}
              <T v="small">{t("Then choose how the paid part is paid.")}</T>
            </View>
          ) : (
            <Pressable onPress={() => setPart(true)} testID="pay-part" accessibilityRole="button"
              style={{ alignSelf: "center", paddingVertical: spacing.sm, paddingHorizontal: spacing.md }}>
              <T v="bold" color={colors.green}>{t("Part payment, rest on credit")}</T>
            </Pressable>
          )}
          <T v="small" style={{ textAlign: "center" }}>
            {bill.busy ? t("Creating the bill") : cart.correcting ? t("Select the payment method. The corrected bill is created immediately.")
              : t("Select the payment method. The bill is created immediately.")}
          </T>
        </View>
      </ScrollView>
    </Screen>
  );
}
