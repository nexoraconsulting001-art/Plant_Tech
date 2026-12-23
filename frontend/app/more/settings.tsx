// More → Settings (everyone): notifications (owner only), which WhatsApp opens (Android), change password or PIN,
// and Delete account. Language and Log out stay on More itself, one tap away.
import { useState } from "react";
import { ScrollView } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "@/src/auth";
import { MenuIcon } from "@/src/components/menu-icon";
import { Header, Row, Screen } from "@/src/components/ui";
import { useWhatsAppChoice, WhatsAppSheet } from "@/src/components/whatsapp-sheet";
import { colors, spacing } from "@/src/theme";
import { canChooseWhatsApp } from "@/src/whatsapp";

export default function Settings() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, isOwner } = useAuth();
  const wa = useWhatsAppChoice();
  const [choosingWa, setChoosingWa] = useState(false);

  return (
    <Screen>
      <Header title={t("Settings")} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing["2xl"] }}>
        {isOwner && (
          <Row title={t("Notifications")} subtitle={t("Low stock and the daily sales summary")} left={<MenuIcon name="bell-outline" />} chevron
            onPress={() => router.push("/more/notifications")} testID="settings-notifications" />
        )}
        {canChooseWhatsApp && (
          <Row title={t("WhatsApp app")} subtitle={wa.label} left={<MenuIcon name="whatsapp" />} chevron
            onPress={() => setChoosingWa(true)} testID="settings-whatsapp" />
        )}
        <Row title={user?.has_password ? (isOwner ? t("Change password") : t("Change PIN")) : t("Set a password")}
          left={<MenuIcon name="lock-reset" />} chevron onPress={() => router.push("/more/password")} testID="settings-password" />
        <Row title={t("Delete account")} subtitle={isOwner ? t("Close the shop and delete its data") : t("Delete your login")}
          left={<MenuIcon name="account-remove-outline" tint={colors.redTint} color={colors.red} />} chevron
          onPress={() => router.push("/account/delete")} testID="settings-delete-account" />
      </ScrollView>
      <WhatsAppSheet visible={choosingWa} onClose={() => setChoosingWa(false)} choice={wa.choice} onPick={wa.set} />
    </Screen>
  );
}
