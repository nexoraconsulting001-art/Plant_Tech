// Owner: More (reports, suppliers and bills, employees, shop details with categories). Worker: Me (what the owner
// lets them do). Everyone: Settings (notifications, WhatsApp app, password or PIN, Delete account), Language, Log out,
// and small links to the privacy policy and terms (from GET /api/config or the build, src/app-config.ts).
// Kept short on purpose (owner, 23 Dec 2026): a new option goes inside one of these before it becomes a row here.
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { apiGet } from "@/src/api";
import { useLegalLinks } from "@/src/app-config";
import { Permission, useAuth } from "@/src/auth";
import { BrandMark } from "@/src/components/brand";
import { confirm } from "@/src/confirm";
import { LanguageSheet, useLanguage } from "@/src/components/language";
import { MenuIcon } from "@/src/components/menu-icon";
import { Icon, Row, Screen, T } from "@/src/components/ui";
import { formatPhone, plural } from "@/src/format";
import { colors, radius, spacing, touch } from "@/src/theme";
import { resetTo } from "@/src/nav";

function LegalLink({ title, onPress, testID }: { title: string; onPress: () => void; testID: string }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} testID={testID}
      style={{ minHeight: touch.min, paddingHorizontal: spacing.md, justifyContent: "center" }}>
      <T v="small" style={{ textDecorationLine: "underline" }}>{title}</T>
    </Pressable>
  );
}

export default function More() {
  const { t } = useTranslation();
  const router = useRouter();
  const { user, isOwner, can, logout } = useAuth();
  const language = useLanguage();
  const [choosing, setChoosing] = useState(false);
  const legal = useLegalLinks();
  const open = (url: string) => WebBrowser.openBrowserAsync(url).catch(() => {});
  const staff = useQuery<any[]>({ queryKey: ["staff"], queryFn: () => apiGet("/staff"), enabled: isOwner });
  const shop = user?.business?.name ?? "";

  async function out() {
    if (await confirm(t("Log out?"), t("You will need your phone number and password to log in again."), t("Log out"))) {
      await logout();
      resetTo(router, "/welcome");
    }
  }

  const PERMS: { p: Permission; label: string }[] = [
    { p: "sell", label: t("Make bills") }, { p: "stock", label: t("Add stock") },
    { p: "customers", label: t("Customers") }, { p: "reports", label: t("Sales reports") },
  ];

  return (
    <Screen edgeBottom={false}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing["2xl"] }}>
        <T v="title" style={{ marginBottom: spacing.xs }}>{isOwner ? t("More") : t("Me")}</T>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface,
          borderWidth: 1, borderColor: colors.line }}>
          <View style={{ width: 60, height: 60, borderRadius: 30, backgroundColor: colors.green, alignItems: "center", justifyContent: "center" }}>
            <T v="title" color={colors.white}>{(user?.name || "?").charAt(0).toUpperCase()}</T>
          </View>
          <View style={{ flex: 1 }}>
            <T v="bodyLarge">{user?.name}</T>
            <T v="small">{isOwner ? t("Owner · {{shop}}", { shop }) : t("Employee at {{shop}}", { shop })}</T>
            {!!user?.phone && <T v="small">{formatPhone(user.phone)}</T>}
          </View>
        </View>

        {isOwner ? (
          <>
            <Row title={t("Sales reports")} subtitle={t("Daily, weekly and monthly sales")} left={<MenuIcon name="chart-bar" />} chevron
              onPress={() => router.push("/more/reports")} testID="more-reports" />
            <Row title={t("Suppliers and bills")} subtitle={t("Supplier bills and contacts")} chevron testID="more-suppliers"
              left={<MenuIcon name="truck-outline" tint={colors.blueTint} color={colors.blue} />} onPress={() => router.push("/more/suppliers")} />
            <Row title={t("Employees")} left={<MenuIcon name="account-multiple" />} chevron testID="more-staff"
              subtitle={staff.data ? [plural(staff.data.length, "1 employee", "{{n}} employees"), t("Sales by employee")].join(" · ") : t("Sales by employee and login access")}
              onPress={() => router.push("/more/staff")} />
            <Row title={t("Shop details")} subtitle={t("Name, address, UPI, GST, categories")} left={<MenuIcon name="store" />} chevron
              onPress={() => router.push("/more/shop")} testID="more-shop" />
            {user?.is_admin && (
              // English only: admins read it, shops never see it (owner, 6 Dec 2026)
              <Row title="Admin tools" subtitle="App overview and shared pictures" chevron testID="more-admin"
                left={<MenuIcon name="shield-account-outline" tint={colors.amberTint} color={colors.amber} />} onPress={() => router.push("/more/admin")} />
            )}
          </>
        ) : (
          <View style={{ gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line }}>
            <T v="label">{t("You can")}</T>
            {PERMS.map(({ p, label }) => (
              <View key={p} style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                <Icon name={can(p) ? "check-circle" : "close-circle-outline"} size={26} color={can(p) ? colors.green : colors.muted} />
                <T v="bold" color={can(p) ? colors.ink : colors.muted}>{label}</T>
              </View>
            ))}
            <T v="small" style={{ marginTop: spacing.xs }}>{t("Forgot your PIN? Please ask the shop owner to set a new one.")}</T>
          </View>
        )}
        {!isOwner && can("reports") && (
          <Row title={t("Sales reports")} left={<MenuIcon name="chart-bar" />} chevron onPress={() => router.push("/more/reports")} testID="more-reports" />
        )}

        <Row title={t("Settings")} subtitle={isOwner ? t("Notifications, password, account") : t("PIN and account")}
          left={<MenuIcon name="cog-outline" tint={colors.page} color={colors.inkSoft} />} chevron onPress={() => router.push("/more/settings")} testID="more-settings" />
        <Row title={t("Language")} subtitle={language.label} left={<MenuIcon name="translate" tint={colors.page} color={colors.inkSoft} />}
          chevron onPress={() => setChoosing(true)} testID="more-language" />
        <Row title={t("Log out")} left={<MenuIcon name="logout" tint={colors.redTint} color={colors.red} />} onPress={out} testID="more-logout" />

        <View style={{ alignItems: "center", gap: 2, marginTop: spacing.lg }}>
          <BrandMark size={36} />
          <T v="bold" color={colors.greenDark}>हरा हिसाब · Hara Hisaab</T>
          <T v="caption">{t("Version {{v}}", { v: Constants.expoConfig?.version ?? "" })}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center" }}>
            {!!legal.privacy && <LegalLink title={t("Privacy policy")} onPress={() => open(legal.privacy)} testID="more-privacy" />}
            {!!legal.terms && <LegalLink title={t("Terms of use")} onPress={() => open(legal.terms)} testID="more-terms" />}
          </View>
        </View>
      </ScrollView>
      <LanguageSheet visible={choosing} onClose={() => setChoosing(false)} />
    </Screen>
  );
}
