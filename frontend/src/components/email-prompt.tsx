// Asks an owner without a saved email address to add one, so a forgotten password can be reset (the server decides who:
// `email_prompt`). "Later" closes it until the app is opened again.
import { useState } from "react";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/src/auth";
import { Sheet } from "@/src/components/sheet";
import { Button, T } from "@/src/components/ui";

let later = ""; // the owner who closed it since the app was opened

export function EmailPrompt() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user } = useAuth();
  const [, closed] = useState(false);
  const close = () => {
    later = user?.id ?? "";
    closed(true);
  };
  return (
    <Sheet visible={!!user?.email_prompt && later !== user.id} onClose={close} title={t("Add your email")} testID="email-prompt"
      footer={(
        <>
          <Button title={t("Add email")} icon="email-outline" testID="email-prompt-add" onPress={() => { close(); router.push("/more/email"); }} />
          <Button title={t("Later")} variant="outline" onPress={close} testID="email-prompt-later" />
        </>
      )}>
      <T v="body">{t("If you forget your password, we send an OTP to this email so you can set a new one. You still log in with your phone number and password.")}</T>
    </Sheet>
  );
}
