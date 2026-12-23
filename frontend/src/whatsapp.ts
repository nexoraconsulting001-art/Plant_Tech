// Opening WhatsApp (owner, Dec 2026: "I want WhatsApp Business to open"): each phone chooses WhatsApp, WhatsApp
// Business or Ask each time (More > Settings > WhatsApp app; kept on this phone). On Android the chosen app is opened by its
// package (the native module of expo-intent-launcher, in app builds after 1.2.0, called directly so this file also
// runs on builds without it); if that app isn't installed, or on a build without the module, iPhone or the web, the
// wa.me link opens as before (the phone's default).
import { Linking, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo-modules-core";

import { choose } from "@/src/confirm";
import { storage } from "@/src/utils/storage";
import i18n from "i18next";

export type WhatsAppChoice = "whatsapp" | "business" | "ask";
const KEY = "hh.whatsapp_app";
const PACKAGE = { whatsapp: "com.whatsapp", business: "com.whatsapp.w4b" } as const;

// Only Android can pick the app; the module is in app builds made after it was added.
const launcher = Platform.OS === "android"
  ? requireOptionalNativeModule<{ startActivity: (action: string, params: object) => Promise<unknown> }>("ExpoIntentLauncher") : null;
export const canChooseWhatsApp = !!launcher?.startActivity;

let saved: WhatsAppChoice | null = null;

export async function getWhatsAppChoice(): Promise<WhatsAppChoice> {
  if (!saved) saved = ((await storage.getItem<string>(KEY, "whatsapp")) as WhatsAppChoice) || "whatsapp";
  return saved;
}

export async function setWhatsAppChoice(c: WhatsAppChoice) {
  saved = c;
  await storage.setItem(KEY, c);
}

// "https://wa.me/<digits>?text=…" in the chosen WhatsApp. Resolves once it has been handed over.
export async function openWhatsApp(digits: string, text?: string) {
  const url = `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
  if (!launcher?.startActivity) return Linking.openURL(url);
  let pick = await getWhatsAppChoice();
  if (pick === "ask") {
    const a = await choose(i18n.t("Open in"), i18n.t("Which WhatsApp should open?"), i18n.t("WhatsApp"), i18n.t("WhatsApp Business"));
    if (!a) return;
    pick = a === "yes" ? "whatsapp" : "business";
  }
  try {
    await launcher.startActivity("android.intent.action.VIEW", { data: url, packageName: PACKAGE[pick] });
  } catch {
    await Linking.openURL(url); // that app is not on this phone: the default one
  }
}
