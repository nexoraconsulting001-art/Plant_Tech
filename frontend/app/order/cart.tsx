// The customer's quote (Dec 2026: the saved order is now called a quote): change how many, the price for this
// customer, discounts (rupees off an item's line, a percentage off the order; src/discount.ts), remove; "Share quote" sends it on WhatsApp or as a QUOTATION PDF; "Create order" goes to
// payment (credit too) and makes the bill, which empties the quote. Correcting a bill keeps "Order".
// A changed price shows the shop's price struck through; once billed nothing can be changed.
// More than the stock count: the owner may (a warning shows what the stock will go to), an employee may not.
// Correcting a bill: a banner says which; a bill from before every bill had a customer asks for one first.
import { useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/src/auth";
import { useBusiness } from "@/src/business";
import { choose } from "@/src/confirm";
import { CartItem, isLoose, useCart } from "@/src/cart-context";
import { NetStatus } from "@/src/components/net-status";
import { CorrectionBanner, DiscardOrder, OrderCustomerBar } from "@/src/components/order-customer";
import { useToast } from "@/src/components/toast";
import { BottomBar, Button, EmptyState, Header, Icon, MAX_FONT_SCALE, Screen, Stepper, T, Thumb, Toggle } from "@/src/components/ui";
import { discountTooBig, lineGross, lineTotal } from "@/src/discount";
import { formatCurrency, plural } from "@/src/format";
import { shareQuotePdf, shareQuoteWhatsApp } from "@/src/quote";
import { askOwner, shortWarning } from "@/src/stock";
import { colors, fonts, radius, spacing } from "@/src/theme";
import { MAX_QTY, measuredUnit, unitLabel, unitShort } from "@/src/units";

export default function OrderCart() {
  const { t } = useTranslation();
  const router = useRouter();
  const cart = useCart();
  const { isOwner } = useAuth();
  const back = () => (router.canGoBack() ? router.back() : router.replace("/order/scan"));
  const pickCustomer = () => router.push({ pathname: "/order/customer", params: { change: "1" } });
  const toast = useToast();
  const biz = useBusiness();
  const [sharing, setSharing] = useState(false);
  const title = cart.correcting ? t("Order") : t("Quote");

  // an item's discount must be less than the item's value before the order goes anywhere
  function discountsOk() {
    const bad = cart.badDiscount;
    if (bad) toast.show(t("The discount on {{name}} must be less than {{amount}}.", { name: bad.name, amount: formatCurrency(lineGross(bad)) }), "error");
    return !bad;
  }

  async function share() {
    if (!cart.customer || sharing || !discountsOk()) return;
    const how = await choose(t("Share quote"), t("Send {{name}} this quote on WhatsApp, or share it as a PDF.", { name: cart.customer.name }),
      t("WhatsApp"), t("PDF"));
    if (!how) return;
    const q = { customer: cart.customer, items: cart.items, discount: cart.discount, discountPercent: cart.discountPercent,
      itemsDiscount: cart.itemsDiscount, gstRemoved: cart.gstRemoved, total: cart.total };
    setSharing(true);
    try {
      if (how === "yes") await shareQuoteWhatsApp(q, biz.data?.name ?? "");
      else await shareQuotePdf(q);
    } catch (e: any) {
      toast.show(e.message, "error");
    } finally {
      setSharing(false);
    }
  }

  if (!cart.items.length) {
    return (
      <Screen bg={colors.surface}>
        <Header title={title} onBack={back} right={<DiscardOrder />} />
        {!!cart.correcting && <View style={{ padding: spacing.lg, paddingBottom: 0 }}><CorrectionBanner /></View>}
        <EmptyState icon="cart-outline" title={t("Nothing in this order yet")}
          action={<Button title={t("Add items")} icon="camera" onPress={() => router.replace("/order/scan")} />} />
      </Screen>
    );
  }

  return (
    <Screen bg={colors.surface}>
      <Header title={`${title} · ${plural(cart.count, "1 item", "{{n}} items")}`} onBack={back} right={<DiscardOrder />} />
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }} bottomOffset={24}>
        <NetStatus />
        <CorrectionBanner />
        <OrderCustomerBar />
        {!cart.customer && (
          <Button title={t("Choose the customer")} icon="account-plus" variant="dashed" size="md" onPress={pickCustomer} testID="cart-pick-customer" />
        )}
        {cart.items.map((it) => <Line key={it.product_id} it={it} />)}

        <Button title={t("Add more items")} icon="plus" variant="dashed" size="md" onPress={back} testID="cart-add-more" />

        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, marginTop: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <T v="bodyLarge">{t("Discount on the order")}</T>
            {cart.discount > 0 && !!cart.discountPercent && (
              <T v="small" testID="cart-discount-amount">- {formatCurrency(cart.discount)}</T>
            )}
          </View>
          <AmountBox value={cart.discountPercent ?? 0} suffix="%" max={100} label={t("Discount on the order, in percent")} testID="cart-discount"
            onChange={(v) => cart.setDiscountPercent(v)} />
        </View>
        {cart.discount > 0 && !cart.discountPercent && ( // given in rupees before percentages (an older quote or bill)
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
            <T v="small" style={{ flex: 1 }} testID="cart-discount-old">
              {t("This order already has {{amount}} off. A percentage replaces it.", { amount: formatCurrency(cart.discount) })}
            </T>
            <Pressable accessibilityRole="button" onPress={cart.removeDiscount} testID="cart-discount-remove" style={{ minHeight: 48, justifyContent: "center" }}>
              <T v="bold" color={colors.red}>{t("Remove")}</T>
            </Pressable>
          </View>
        )}
        {isOwner && cart.gstAvailable > 0.004 && (
          <View style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.xs, borderRadius: radius.lg, backgroundColor: colors.page }}>
            <Toggle title={t("Bill without GST")} subtitle={t("The total stays the same. No GST is shown on this bill.")}
              value={cart.gstRemoved} onChange={cart.setGstRemoved} testID="cart-no-gst" />
          </View>
        )}
      </KeyboardAwareScrollView>

      <BottomBar>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
          <View>
            <T v="label">{t("Total")}</T>
            {cart.gstIncluded > 0.004 && <T v="small">{t("Includes GST {{gst}}", { gst: formatCurrency(cart.gstIncluded) })}</T>}
            {cart.gstRemoved && <T v="small">{t("No GST on this bill")}</T>}
            {cart.discount + cart.itemsDiscount > 0.004 && (
              <T v="small" testID="cart-saved">{t("Discount {{amount}} in all", { amount: formatCurrency(cart.discount + cart.itemsDiscount) })}</T>
            )}
          </View>
          <T v="amount" testID="cart-total">{formatCurrency(cart.total)}</T>
        </View>
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          {!cart.correcting && !!cart.customer && (
            <Button title={t("Share quote")} icon="share-variant-outline" variant="outline" style={{ flex: 1 }} onPress={share} loading={sharing}
              testID="cart-share-quote" />
          )}
          <Button title={cart.correcting ? t("Take payment") : t("Create order")} icon="cash-register" style={{ flex: 1.3 }}
            onPress={() => { if (discountsOk()) (cart.customer ? router.push("/order/pay") : pickCustomer()); }} testID="cart-pay" />
        </View>
      </BottomBar>
    </Screen>
  );
}

function Line({ it }: { it: CartItem }) {
  const { t } = useTranslation();
  const cart = useCart();
  const toast = useToast();
  const { isOwner } = useAuth();
  const loose = isLoose(it.product_id);
  const shop = it.list_price ?? it.price;
  const changed = !loose && Math.abs(it.price - shop) > 0.004;
  const off = it.discount ?? 0;
  const gross = lineGross(it);
  const tooBig = discountTooBig(it);
  const measured = measuredUnit(it.unit);
  const stock = !loose && it.stock != null ? it.stock : null; // when it was added; the Pay screen checks again
  const short = stock != null && it.quantity > stock + 1e-9;
  const max = stock == null || isOwner ? MAX_QTY : Math.max(stock, 0);
  return (
    <View testID={`cart-line-${it.name}`} style={{ gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Thumb path={it.image_path} size={56} icon={loose ? "tag-outline" : "sprout"} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="bold">{it.name}</T>
          {loose && <T v="small">{t("not from stock")}</T>}
        </View>
        <View style={{ alignItems: "flex-end" }}>
          {off > 0 && !tooBig && <T v="small" style={{ textDecorationLine: "line-through" }}>{formatCurrency(gross)}</T>}
          <T v="number" testID={`cart-amount-${it.name}`}>{formatCurrency(lineTotal(it))}</T>
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <View style={{ flex: 1 }}>
          <T v="label">{measured ? t("Price per {{unit}}", { unit: unitShort(it.unit) }) : t("Price each")}</T>
          {changed && (
            <T v="small" testID={`cart-shop-price-${it.name}`}>
              {t("Shop price")} <T v="small" style={{ textDecorationLine: "line-through" }}>{formatCurrency(shop)}</T>
            </T>
          )}
        </View>
        <PriceBox price={it.price} onChange={(v) => cart.setPrice(it.product_id, v)} onDone={() => cart.typed(it.product_id)} name={it.name} changed={changed} />
      </View>
      <View style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <T v="label">{t("Discount ₹")}</T>
            <T v="small">{t("off this item's total")}</T>
          </View>
          <AmountBox value={off} prefix="₹" error={tooBig} label={t("Discount on {{name}}, in rupees", { name: it.name })}
            testID={`cart-line-discount-${it.name}`} onChange={(v) => cart.setLineDiscount(it.product_id, v)} />
        </View>
        {tooBig && (
          <T v="small" color={colors.red} testID={`cart-discount-error-${it.name}`}>
            {t("The discount must be less than {{amount}}.", { amount: formatCurrency(gross) })}
          </T>
        )}
        {!!it.discount_was && (
          <T v="small" color={colors.amberInk} testID={`cart-discount-cleared-${it.name}`}>
            {t("The {{amount}} discount was removed: it must be less than the item's total. Add it again if needed.",
              { amount: formatCurrency(it.discount_was) })}
          </T>
        )}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable accessibilityLabel={t("Remove")} onPress={() => cart.removeItem(it.product_id)} testID={`cart-remove-${it.name}`}
          style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 48, paddingRight: spacing.md }}>
          <Icon name="trash-can-outline" size={24} color={colors.red} />
          <T v="bold" color={colors.red}>{t("Remove")}</T>
        </Pressable>
        <Stepper value={it.quantity} min={0} max={max} unit={unitLabel(it.unit)}
          onChange={(q, typing) => cart.setQuantity(it.product_id, q, typing)} onTyped={() => cart.typed(it.product_id)} testID={`cart-qty-${it.name}`}
          onLimit={stock != null && !isOwner ? () => toast.show(askOwner(it.name, stock, it.unit), "error") : undefined} />
      </View>
      {stock != null && short && (
        <View testID={`cart-short-${it.name}`} style={{ flexDirection: "row", gap: spacing.sm, padding: spacing.md, borderRadius: radius.md,
          backgroundColor: isOwner ? colors.amberTint : colors.redTint }}>
          <Icon name="alert-circle-outline" size={20} color={isOwner ? colors.amberInk : colors.red} />
          <T v="small" color={isOwner ? colors.amberInk : colors.red} style={{ flex: 1 }}>
            {isOwner ? shortWarning(it.name, stock, it.quantity, it.unit) : askOwner(it.name, stock, it.unit)}
          </T>
        </View>
      )}
    </View>
  );
}

// "₹ [600]": the price for this order only; the product keeps its own price.
function PriceBox({ price, onChange, onDone, name, changed }: { price: number; onChange: (v: number) => void; onDone: () => void; name: string; changed: boolean }) {
  const { t } = useTranslation();
  const [text, setText] = useState(String(price));
  return (
    <View style={{ flexDirection: "row", alignItems: "center", width: 140, minHeight: 52, borderWidth: 2, borderRadius: radius.md,
      borderColor: changed ? colors.amber : colors.lineStrong, backgroundColor: colors.surface, paddingLeft: spacing.md }}>
      <T v="bold" style={{ fontSize: 20 }}>₹</T>
      <TextInput value={text} keyboardType="decimal-pad" selectTextOnFocus maxFontSizeMultiplier={MAX_FONT_SCALE}
        accessibilityLabel={t("Price each")} testID={`cart-price-${name}`}
        onChangeText={(v) => {
          const clean = v.replace(/[^0-9.]/g, "");
          setText(clean);
          if (clean !== "" && Number.isFinite(Number(clean))) onChange(Number(clean));
        }}
        onBlur={() => { setText(String(price)); onDone(); }}
        style={{ flex: 1, minWidth: 0, width: 0, minHeight: 48, paddingHorizontal: spacing.sm, paddingRight: spacing.md, textAlign: "right", fontFamily: fonts.semibold, fontSize: 20, color: colors.ink }} />
    </View>
  );
}

// "₹ [50]" or "[10] %": a discount, empty when there is none. At most 2 decimals; more than `max` can't be typed.
function AmountBox({ value, onChange, label, testID, prefix, suffix, error, max }: {
  value: number; onChange: (v: number) => void; label: string; testID: string; prefix?: string; suffix?: string; error?: boolean; max?: number;
}) {
  const [text, setText] = useState(value ? String(value) : "");
  // cleared or replaced from outside (the line can't carry it any more); while typing "12." the text stays as typed
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    if ((Number(text) || 0) !== value) setText(value ? String(value) : "");
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "center", width: 140, minHeight: 52, borderWidth: 2, borderRadius: radius.md,
      borderColor: error ? colors.red : value ? colors.amber : colors.lineStrong, backgroundColor: colors.surface, paddingHorizontal: spacing.md }}>
      {!!prefix && <T v="bold" style={{ fontSize: 20 }}>{prefix}</T>}
      <TextInput value={text} keyboardType="decimal-pad" selectTextOnFocus maxFontSizeMultiplier={MAX_FONT_SCALE} placeholder="0"
        placeholderTextColor={colors.muted} accessibilityLabel={label} testID={testID}
        onChangeText={(v) => {
          const clean = v.replace(/[^0-9.]/g, "");
          if (!/^\d*\.?\d{0,2}$/.test(clean) || (max != null && Number(clean) > max)) return;
          setText(clean);
          onChange(Number(clean) || 0);
        }}
        onBlur={() => setText(value ? String(value) : "")}
        style={{ flex: 1, minWidth: 0, width: 0, minHeight: 48, paddingHorizontal: spacing.sm, textAlign: "right", fontFamily: fonts.semibold, fontSize: 20, color: colors.ink }} />
      {!!suffix && <T v="bold" style={{ fontSize: 20 }}>{suffix}</T>}
    </View>
  );
}
