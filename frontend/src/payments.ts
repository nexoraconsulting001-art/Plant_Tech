// How a bill is paid. Credit (udhaar, Dec 2026): the whole bill on the customer's credit; Cash / UPI / Card with a
// "paid now" amount below the total puts the rest on credit (part payment). Server: backend/routers/ledger.py.
import type { IconName } from "@/src/components/ui";

export type Method = "Cash" | "UPI" | "Card" | "Credit";
export const METHODS: Method[] = ["Cash", "UPI", "Card", "Credit"];
export const PAY_METHODS: Exclude<Method, "Credit">[] = ["Cash", "UPI", "Card"]; // what a customer pays money with

export function methodIcon(m: Method | string): IconName {
  return m === "Cash" ? "cash" : m === "UPI" ? "qrcode" : m === "Card" ? "credit-card-outline" : "notebook-outline";
}

// A bill's split: what was paid now and what went on credit (bills paid in full have no credit_amount).
export function billSplit(inv: { grand_total: number; payment_method: string; paid_amount?: number; credit_amount?: number }) {
  const credit = inv.credit_amount ?? 0;
  return { credit, paid: credit ? inv.paid_amount ?? 0 : inv.grand_total };
}
