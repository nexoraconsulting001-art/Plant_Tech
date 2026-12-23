// Owner: add or change the email address used to reset a forgotten password (from Shop details, or the home screen's
// request). Confirmed with the password, then with the OTP sent to the new address.
import { useState } from "react";
import { Redirect, useRouter } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";

import { apiPost } from "@/src/api";
import { useAuth } from "@/src/auth";
import { ConfirmEmail, EmailField, looksLikeEmail } from "@/src/components/email-otp";
import { useToast } from "@/src/components/toast";
import { Button, Field, Header, Screen, T } from "@/src/components/ui";
import { colors, spacing } from "@/src/theme";

export default function OwnerEmail() {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const { ready, user, isOwner } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      await apiPost("/auth/email", { email, password });
      setSent(true);
    } catch (e: any) {
      toast.show(e.message, "error");
    } finally {
      setBusy(false);
    }
  }

  function done() {
    toast.show(t("Email saved"), "success");
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  if (ready && !isOwner) return <Redirect href="/" />;
  return (
    <Screen bg={colors.surface}>
      <Header title={user?.email ? t("Change email") : t("Add your email")} />
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} bottomOffset={24}>
        {sent ? (
          <ConfirmEmail email={email.trim()} password={password} onDone={done} onChangeEmail={() => setSent(false)} />
        ) : (
          <>
            <T v="body">{t("If you forget your password, we send an OTP to this email so you can set a new one. You still log in with your phone number and password.")}</T>
            {!!user?.email && <T v="small">{t("Saved now: {{email}}", { email: user.email })}</T>}
            <EmailField value={email} onChangeText={setEmail} testID="email-address"
              hint={t("Use your own email, not an employee's: it can open your shop.")} />
            <Field label={t("Your {{word}}", { word: t("password") })} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none"
              hint={t("To confirm that this is your shop")} testID="email-password" />
            <Button title={t("Send OTP")} icon="email-outline" onPress={send} loading={busy} disabled={!looksLikeEmail(email) || !password} testID="email-send" />
          </>
        )}
      </KeyboardAwareScrollView>
    </Screen>
  );
}
