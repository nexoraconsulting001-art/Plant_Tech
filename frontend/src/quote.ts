// Sharing a customer's quote (Dec 2026): as WhatsApp text (items, prices, total, valid 7 days) or as a QUOTATION PDF
// that the server lays out like the bill (POST /orders/cart/quote.html, from what is on the phone now, so a quote not
// saved yet is shared as it is). Customers get it in English, like the bill. A quote takes no stock.
import { Platform } from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { File, Paths } from "expo-file-system";
import i18n from "i18next";

import { postText } from "@/src/api";
import { isLoose, type CartItem, type OrderCustomer } from "@/src/cart-context";
import { lineTotal } from "@/src/discount";
import { formatCurrency, formatQty } from "@/src/format";
import { unitLabel } from "@/src/units";
import { openWhatsApp } from "@/src/whatsapp";

export const QUOTE_VALID_DAYS = 7; // as printed by the server (routers/carts.py)

type Quote = { customer: OrderCustomer; items: CartItem[]; discount: number; discountPercent: number | null; itemsDiscount: number; gstRemoved: boolean; total: number };

export function quoteText(q: Quote, shop: string): string {
  const en = i18n.getFixedT("en");
  const lines = q.items.map((i) => {
    const unit = unitLabel(i.unit);
    return `• ${i.name} × ${formatQty(i.quantity)}${unit ? ` ${unit}` : ""}: ${formatCurrency(lineTotal(i))}${i.discount ? ` (${en("{{amount}} off", { amount: formatCurrency(i.discount) })})` : ""}`;
  });
  return [
    en("Namaste {{name}}! Quotation from {{shop}}:", { name: q.customer.name, shop }),
    ...lines,
    ...(q.discount > 0 ? [q.discountPercent
      ? en("Discount {{percent}}%: {{amount}}", { percent: formatQty(q.discountPercent), amount: formatCurrency(q.discount) })
      : en("Discount: {{amount}}", { amount: formatCurrency(q.discount) })] : []),
    en("Total: {{amount}}", { amount: formatCurrency(q.total) }),
    ...(q.itemsDiscount > 0 || q.discountPercent ? [en("You save {{amount}}", { amount: formatCurrency(q.discount + q.itemsDiscount) })] : []),
    en("Valid for {{n}} days.", { n: QUOTE_VALID_DAYS }),
  ].join("\n");
}

export async function shareQuoteWhatsApp(q: Quote, shop: string) {
  const digits = q.customer.phone.replace(/\D/g, "");
  await openWhatsApp(digits, quoteText(q, shop));
}

export async function shareQuotePdf(q: Quote) {
  const html = await postText("/orders/cart/quote.html", {
    customer_id: q.customer.id, discount: q.discount, discount_percent: q.discountPercent, gst_removed: q.gstRemoved,
    items: q.items.map((i) => ({ product_id: i.product_id, name: i.name, quantity: i.quantity, price: i.price, unit: i.unit ?? null, discount: i.discount ?? 0,
      ...(isLoose(i.product_id) ? {} : { gst_percent: i.gst_percent ?? 0 }) })),
  });
  if (Platform.OS === "web") { // a computer's browser: the page opens, with the browser's own print to PDF
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    window.open(url, "_blank", "noopener");
    return;
  }
  const { uri } = await Print.printToFileAsync({ html, width: 420, height: 595 }); // A5, like the bill
  const named = new File(Paths.cache, `Quotation ${q.customer.name.replace(/[^\w -]/g, "").trim() || "quote"}.pdf`);
  let file = new File(uri);
  try {
    if (named.exists) named.delete();
    await file.copy(named);
    file = named;
  } catch {
    // keep the printed file's own name
  }
  await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: q.customer.name });
}
