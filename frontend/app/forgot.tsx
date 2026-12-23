// Owner forgot the password: phone number, then the OTP sent to the saved email address and a new password. The server
// answers the same for every number, so the text says "if": it never tells who has an account.
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useTranslation } from "react-i18next";

import { apiPost } from "@/src/api";
import { useAuth } from "@/src/auth";
import { BrandMark } from "@/src/components/brand";
import { OtpField } from "@/src/components/email-otp";
import { useToast } from "@/src/components/toast";
import { Button, Field, Header, PhoneField, Screen, T } from "@/src/components/ui";
import { normalizePhone } from "@/src/format";
import { resetTo } from "@/src/nav";
import { colors, spacing } from "@/src/theme";

export default function ForgotPassword() {
  const { t } = useTranslation();
  const router = useRouter();
  const toast = useToast();
  const { setSession } = useAuth();
  const params = useLocalSearchParams<{ phone?: string }>();
  const [phone, setPhone] = useState(params.phone ?? "");
  const [sent, setSent] = useState(false);
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [show, setShow] = useState(false); // both password fields
  const [busy, setBusy] = useState(false);

  async function send() {
    try {
      await apiPost("/auth/forgot", { phone });
      setOtp("");
      setSent(true);
    } catch (e: any) {
      toast.show(e.message, "error");
    }
  }

  async function run(job: () => Promise<void>) {
    setBusy(true);
    await job();
    setBusy(false);
  }

  async function save() {
    try {
      await setSession(await apiPost("/auth/reset", { phone, otp, new_password: password }));
      toast.show(t("Password changed. You have been logged out on your other phones."), "success");
      resetTo(router, "/");
    } catch (e: any) {
      toast.show(e.message, "error");
    }
  }

  return (
    <Screen bg={colors.surface}>
      <Header right={<View style={{ marginRight: 14 }}><BrandMark size={40} /></View>} />
      <KeyboardAwareScrollView contentContainerStyle={{ padding: spacing.xl, paddingTop: spacing.xs, gap: spacing.lg }} bottomOffset={24}>
        <View style={{ gap: spacing.xs }}>
          <T v="heading">{t("Forgot password")}</T>
          <T v="body" color={colors.inkSoft}>
            {sent ? t("If +91 {{phone}} belongs to a shop owner with a saved email, we sent a 6-digit OTP to that email. Check your spam folder too.", { phone })
              : t("For shop owners. We send an OTP to the email saved with your shop.")}
          </T>
        </View>
        {sent ? (
          <>
            <OtpField value={otp} onChangeText={setOtp} onResend={send} testID="forgot-otp" />
            <Field label={t("New {{word}}", { word: t("password") })} value={password} onChangeText={setPassword} secureTextEntry={!show} autoCapitalize="none"
              hint={t("At least 8 characters")} testID="forgot-new" />
            <View style={{ gap: 6 }}>
              <Field label={t("New {{word}} again", { word: t("password") })} value={again} onChangeText={setAgain} secureTextEntry={!show} autoCapitalize="none"
                error={again && again !== password ? t("These do not match") : undefined} testID="forgot-again" />
              <Pressable onPress={() => setShow(!show)} testID="forgot-show" style={{ alignSelf: "flex-end", minHeight: 44, justifyContent: "center" }}>
                <T v="label" color={colors.green}>{show ? t("Hide passwords") : t("Show passwords")}</T>
              </Pressable>
            </View>
            <Button title={t("Save and log in")} icon="lock-check" onPress={() => run(save)} loading={busy}
              disabled={otp.length !== 6 || password.length < 8 || password !== again} testID="forgot-save" />
            <Pressable onPress={() => setSent(false)} style={{ minHeight: 52, alignItems: "center", justifyContent: "center" }}>
              <T v="bold" color={colors.green}>{t("Use another phone number")}</T>
            </Pressable>
          </>
        ) : (
          <>
            <PhoneField label={t("Phone number")} value={phone} onChangeText={setPhone} testID="forgot-phone" />
            <Button title={t("Send OTP")} icon="email-outline" onPress={() => run(send)} loading={busy} disabled={!normalizePhone(phone)} testID="forgot-send" />
          </>
        )}
        <View style={{ padding: spacing.lg, borderRadius: 14, backgroundColor: colors.page, gap: 6 }}>
          <T v="small" style={{ color: colors.inkSoft }}>
            {t("Employees: please ask the shop owner to set a new PIN. Owners with no saved email: please contact support.")}
          </T>
        </View>
      </KeyboardAwareScrollView>
    </Screen>
  );
}
