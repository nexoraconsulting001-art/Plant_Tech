// An OTP sent by email. OtpField: the 6 digits, with "Send a new OTP" (after a short wait, so the first email has time
// to arrive). ConfirmEmail: the step that saves the owner's email address (sign up, and app/more/email.tsx).
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { useTranslation } from "react-i18next";

import { apiPost } from "@/src/api";
import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/toast";
import { Button, Field, T } from "@/src/components/ui";
import { colors } from "@/src/theme";

const RESEND_WAIT = 30; // seconds

export const looksLikeEmail = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v.trim());

export function EmailField({ value, onChangeText, hint, testID }: { value: string; onChangeText: (v: string) => void; hint?: string; testID?: string }) {
  const { t } = useTranslation();
  return (
    <Field label={t("Email")} value={value} onChangeText={onChangeText} hint={hint} testID={testID} keyboardType="email-address"
      autoCapitalize="none" autoCorrect={false} autoComplete="email" maxLength={254} />
  );
}

export function OtpField({ value, onChangeText, onResend, testID }: {
  value: string; onChangeText: (v: string) => void; onResend: () => Promise<void>; testID?: string;
}) {
  const { t } = useTranslation();
  const [wait, setWait] = useState(RESEND_WAIT);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function resend() {
    setBusy(true);
    await onResend();
    setBusy(false);
    setWait(RESEND_WAIT);
  }

  return (
    <View style={{ gap: 6 }}>
      <Field label={t("OTP from the email")} value={value} onChangeText={(v) => onChangeText(v.replace(/\D/g, "").slice(0, 6))}
        keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" inputStyle={{ letterSpacing: 6 }} testID={testID} />
      <Pressable onPress={resend} disabled={wait > 0 || busy} testID="otp-resend"
        style={{ alignSelf: "flex-end", minHeight: 44, justifyContent: "center" }}>
        <T v="label" color={wait > 0 || busy ? colors.muted : colors.green}>
          {wait > 0 ? t("Send a new OTP in {{n}} seconds", { n: wait }) : t("Send a new OTP")}
        </T>
      </Pressable>
    </View>
  );
}

// The OTP is already on its way to `email`. `password`: the server asks for it again with each new OTP.
export function ConfirmEmail({ email, password, onDone, onChangeEmail }: {
  email: string; password: string; onDone: () => void; onChangeEmail: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const { refresh } = useAuth();
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);

  async function resend() {
    try {
      await apiPost("/auth/email", { email, password });
      setOtp("");
      toast.show(t("New OTP sent"), "success");
    } catch (e: any) {
      toast.show(e.message, "error");
    }
  }

  async function confirm() {
    setBusy(true);
    try {
      await apiPost("/auth/email/confirm", { otp });
      await refresh();
      onDone();
    } catch (e: any) {
      toast.show(e.message, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <T v="body" color={colors.inkSoft}>
        {t("We sent a 6-digit OTP to {{email}}. If you do not see it, check your spam folder.", { email })}
      </T>
      <OtpField value={otp} onChangeText={setOtp} onResend={resend} testID="email-otp" />
      <Button title={t("Confirm email")} icon="email-check-outline" onPress={confirm} loading={busy} disabled={otp.length !== 6} testID="email-confirm" />
      <Pressable onPress={onChangeEmail} style={{ minHeight: 52, alignItems: "center", justifyContent: "center" }} testID="email-change">
        <T v="bold" color={colors.green}>{t("Use another email")}</T>
      </Pressable>
    </>
  );
}
