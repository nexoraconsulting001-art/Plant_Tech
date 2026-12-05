// A customer's credit (udhaar, Dec 2026) on their page: what they owe, Add payment, the opening balance (owner, only
// before anything else is in the ledger) and the history: credit bills (+), payments (-), cancelled or corrected bills
// taking their credit back. Server: backend/routers/ledger.py. A payment is sent with one Idempotency-Key per sheet,
// so a retry after no answer is recorded once.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";
import { useTranslation } from "react-i18next";

import { apiGet, apiPost } from "@/src/api";
import { useAuth } from "@/src/auth";
import { Sheet } from "@/src/components/sheet";
import { useToast } from "@/src/components/toast";
import { Button, Field, Icon, IconName, Segmented, T } from "@/src/components/ui";
import { formatCurrency, formatDate } from "@/src/format";
import { methodIcon, PAY_METHODS } from "@/src/payments";
import { colors, radius, spacing } from "@/src/theme";
import type { LedgerEntry } from "@/src/types";

type Page = { outstanding: number; entries: LedgerEntry[]; next: string | null; opening_editable: boolean };

const money = (v: string) => v.replace(/[^0-9.]/g, "");

export function creditChanged(qc: ReturnType<typeof useQueryClient>, id: string) {
  for (const key of [["customer-ledger", id], ["customer", id], ["customers"], ["customer-owes"], ["outstanding"], ["report"]]) {
    qc.invalidateQueries({ queryKey: key });
  }
}

export function CustomerCredit({ id, name }: { id: string; name: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { isOwner } = useAuth();
  const [sheet, setSheet] = useState<"" | "pay" | "opening">("");
  const q = useInfiniteQuery<Page>({
    queryKey: ["customer-ledger", id],
    queryFn: ({ pageParam }) => apiGet(`/customers/${id}/ledger${pageParam ? `?before=${encodeURIComponent(String(pageParam))}` : ""}`),
    initialPageParam: "",
    getNextPageParam: (last) => last.next ?? undefined,
  });
  const first = q.data?.pages[0];
  if (!first) return null; // an older server without credit, or still loading: nothing to show
  const owes = first.outstanding;
  const entries = q.data!.pages.flatMap((p) => p.entries);

  return (
    <View style={{ gap: spacing.md }} testID="customer-credit">
      <View style={{ gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1,
        borderColor: owes > 0.004 ? colors.amber : colors.line, backgroundColor: owes > 0.004 ? colors.amberTint : colors.page }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <Icon name="notebook-outline" size={26} color={owes > 0.004 ? colors.amberInk : colors.inkSoft} />
          <View style={{ flex: 1 }}>
            <T v="label" color={owes > 0.004 ? colors.amberInk : undefined}>
              {owes > 0.004 ? t("Owes") : owes < -0.004 ? t("Advance with the shop") : t("Credit")}
            </T>
            <T v="title" testID="customer-outstanding" color={owes > 0.004 ? colors.amberInk : undefined}>
              {Math.abs(owes) > 0.004 ? formatCurrency(Math.abs(owes)) : t("Nothing owed")}
            </T>
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          {owes > 0.004 && (
            <Button title={t("Add payment")} icon="cash-plus" size="md" style={{ flex: 1 }} onPress={() => setSheet("pay")} testID="credit-add-payment" />
          )}
          {isOwner && first.opening_editable && (
            <Button title={t("Opening balance")} icon="pencil-outline" variant="outline" size="md" style={{ flex: 1 }}
              onPress={() => setSheet("opening")} testID="credit-opening" />
          )}
        </View>
      </View>

      {entries.length > 0 && (
        <View style={{ gap: spacing.sm }} testID="credit-history">
          <T v="label" style={{ fontSize: 18 }}>{t("Credit history")}</T>
          {entries.map((e) => <Entry key={e.id} e={e} onBill={(bid) => router.push({ pathname: "/bill/[id]", params: { id: bid } })} />)}
          {q.hasNextPage && (
            <Button title={t("Show older")} variant="outline" size="md" loading={q.isFetchingNextPage} onPress={() => q.fetchNextPage()} />
          )}
        </View>
      )}

      {sheet === "pay" && <PaymentSheet id={id} name={name} owes={owes} onClose={() => setSheet("")} />}
      {sheet === "opening" && <OpeningSheet id={id} current={owes} onClose={() => setSheet("")} />}
    </View>
  );
}

function Entry({ e, onBill }: { e: LedgerEntry; onBill: (id: string) => void }) {
  const { t } = useTranslation();
  const label = e.type === "sale" ? t("Credit bill {{no}}", { no: e.bill?.invoice_number ?? "" })
    : e.type === "payment" ? t("Payment · {{method}}", { method: t(e.method ?? "Cash") })
      : e.type === "opening" ? t("Opening balance")
        : e.type === "cancel" ? t("Bill {{no}} cancelled", { no: e.bill?.invoice_number ?? "" })
          : t("Bill {{no}} corrected", { no: e.bill?.invoice_number ?? "" });
  const icon: IconName = e.type === "payment" ? methodIcon(e.method ?? "Cash") : e.type === "sale" ? "receipt" : e.type === "opening" ? "book-open-outline" : "history";
  const up = e.amount > 0;
  const row = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, minHeight: 64, borderRadius: radius.lg,
      borderWidth: 1, borderColor: colors.line }}>
      <Icon name={icon} size={22} color={colors.inkSoft} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="bold">{label}</T>
        <T v="small">{[formatDate(e.created_at), e.note ?? ""].filter(Boolean).join(" · ")}</T>
      </View>
      <View style={{ alignItems: "flex-end" }}>
        <T v="bold" color={up ? colors.amberInk : colors.greenDark} testID={`credit-entry-${e.type}`}>
          {`${up ? "+" : "−"} ${formatCurrency(Math.abs(e.amount))}`}
        </T>
        <T v="caption">{t("Balance {{amount}}", { amount: formatCurrency(e.balance) })}</T>
      </View>
    </View>
  );
  return e.bill ? <Pressable onPress={() => onBill(e.bill!.id)} accessibilityRole="button">{row}</Pressable> : row;
}

function PaymentSheet({ id, name, owes, onClose }: { id: string; name: string; owes: number; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const [key] = useState(() => Crypto.randomUUID()); // one payment per sheet, even if sent twice
  const [amount, setAmount] = useState(String(Math.round(owes * 100) / 100));
  const [method, setMethod] = useState<(typeof PAY_METHODS)[number]>("Cash");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const n = Number(amount);
  const tooMuch = n > owes + 0.004;
  const ok = amount !== "" && Number.isFinite(n) && n > 0 && !tooMuch;

  async function save() {
    setBusy(true);
    try {
      const r: { outstanding: number } = await apiPost(`/customers/${id}/payments`, { amount: n, method, note: note.trim() },
        { headers: { "Idempotency-Key": key } });
      creditChanged(qc, id);
      toast.show(r.outstanding > 0.004 ? t("Payment saved. {{name}} owes {{amount}}", { name, amount: formatCurrency(r.outstanding) })
        : t("Payment saved. {{name}} owes nothing now", { name }), "success");
      onClose();
    } catch (e: any) {
      toast.show(e.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible onClose={onClose} title={t("Add payment")} testID="payment-sheet"
      footer={<Button title={t("Save payment")} icon="check" onPress={save} loading={busy} disabled={!ok} testID="payment-save" />}>
      <T v="small">{t("{{name}} owes {{amount}}", { name, amount: formatCurrency(owes) })}</T>
      <Field label={t("Amount received ₹")} value={amount} onChangeText={(v) => setAmount(money(v))} keyboardType="decimal-pad"
        inputStyle={{ fontSize: 24 }} testID="payment-amount"
        error={tooMuch ? t("More than {{name}} owes", { name }) : undefined} />
      <Segmented value={method} onChange={setMethod} options={PAY_METHODS.map((m) => ({ value: m, label: t(m) }))} />
      <Field label={t("Note (optional)")} value={note} onChangeText={setNote} maxLength={200} testID="payment-note" />
    </Sheet>
  );
}

function OpeningSheet({ id, current, onClose }: { id: string; current: number; onClose: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const [amount, setAmount] = useState(current > 0 ? String(current) : "");
  const [busy, setBusy] = useState(false);
  const n = Number(amount || 0);
  const ok = Number.isFinite(n) && n >= 0;

  async function save() {
    setBusy(true);
    try {
      await apiPost(`/customers/${id}/opening-balance`, { amount: n });
      creditChanged(qc, id);
      toast.show(t("Opening balance saved"), "success");
      onClose();
    } catch (e: any) {
      toast.show(e.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet visible onClose={onClose} title={t("Opening balance")} testID="opening-sheet"
      footer={<Button title={t("Save")} icon="check" onPress={save} loading={busy} disabled={!ok} testID="opening-save" />}>
      <T v="small">{t("What this customer owed before you started using the app. It can be changed until the first credit bill or payment.")}</T>
      <Field label={t("Amount owed ₹")} value={amount} onChangeText={(v) => setAmount(money(v))} keyboardType="decimal-pad"
        placeholder="0" inputStyle={{ fontSize: 24 }} testID="opening-amount" />
    </Sheet>
  );
}
