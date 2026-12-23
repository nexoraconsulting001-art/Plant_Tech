// A new owner: name, phone, email and password, then the OTP sent to that email, then the shop setup. The account exists
// before the OTP step: an owner who leaves it there, or whose email could not be sent, is asked again on the home screen.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { apiPost } from "@/src/api";
import { useEmailOtp } from "@/src/app-config";
import { useAuth } from "@/src/auth";
import { useToast } from "@/src/components/toast";
import { BrandMark } from "@/src/components/brand";
import { ConfirmEmail, EmailField, looksLikeEmail } from "@/src/components/email-otp";
import { Button, Field, Header, PhoneField, Screen, T } from "@/src/components/ui";
import { normalizePhone } from "@/src/format";
import { colors, spacing } from "@/src/theme";
import { resetTo } from "@/src/nav";

export default function Signup() {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const { register } = useAuth();
  const [name, setName] = useState("");
  const emailOtp = useEmailOtp();
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"details" | "email" | "otp">("details"); // "email": another address, after a typing mistake
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = name.trim() && normalizePhone(phone) && password.length >= 8 && (!emailOtp || looksLikeEmail(email));
  const setup = () => resetTo(router, "/setup/shop");

  async function submit() {
    setBusy(true);
    try {
      await register(name.trim(), phone, password);
    } catch (e: any) {
      toast.show(e.message, "error");
      setBusy(false);
      return;
    }
    if (emailOtp) await sendOtp(setup);
    else setup();
    setBusy(false);
  }

  async function sendOtp(failed?: () => void) {
    try {
      await apiPost("/auth/email", { email, password });
      setStep("otp");
    } catch (e: any) {
      toast.show(e.message, "error");
      failed?.();
    }
  }

  if (step !== "details") {
    return (
      <Screen bg={colors.surface}>
        <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg }} bottomOffset={24}>
          <T v="heading">{t("Confirm your email")}</T>
          {step === "otp" ? (
            <ConfirmEmail email={email.trim()} password={password} onDone={setup} onChangeEmail={() => setStep("email")} />
          ) : (
            <>
              <EmailField value={email} onChangeText={setEmail} testID="signup-email" />
              <Button title={t("Send OTP")} icon="email-outline" loading={busy} disabled={!looksLikeEmail(email)} testID="signup-email-send"
                onPress={async () => { setBusy(true); await sendOtp(); setBusy(false); }} />
            </>
          )}
        </KeyboardAwareScrollView>
      </Screen>
    );
  }

  return (
    <Screen bg={colors.surface}>
      <Header right={<View style={{ marginRight: 14 }}><BrandMark size={40} /></View>} />
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.xl, paddingTop: spacing.xs, gap: spacing.lg }} bottomOffset={24}>
        <View style={{ gap: spacing.xs }}>
          <T v="heading">{t("Create your account")}</T>
          <T v="body" color={colors.inkSoft}>{t("You are the owner. You can add employees later.")}</T>
        </View>
        <Field label={t("Your name")} value={name} onChangeText={setName} autoCapitalize="words" testID="signup-name" />
        <PhoneField label={t("Phone number")} value={phone} onChangeText={setPhone} testID="signup-phone" />
        {emailOtp && (
          <EmailField value={email} onChangeText={setEmail} testID="signup-email" hint={t("We send an OTP here now, and again if you forget your password")} />
        )}
        <Field label={t("Create a password")} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none"
          hint={t("At least 8 characters")} testID="signup-password" />
        <Button title={t("Create account")} icon="arrow-right" onPress={submit} loading={busy} disabled={!ok} testID="signup-submit" />
        <Pressable onPress={() => router.replace("/login")} style={{ minHeight: 52, alignItems: "center", justifyContent: "center" }}>
          <T v="bold" color={colors.green}>{t("I already have an account")}</T>
        </Pressable>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
