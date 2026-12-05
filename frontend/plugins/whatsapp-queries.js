// Android 11+ shows an app only the other apps it declares: WhatsApp and WhatsApp Business are declared here, so
// src/whatsapp.ts can open the one this phone chose (More > WhatsApp app). Part of the app build (native).
const { withAndroidManifest } = require("expo/config-plugins");

const PACKAGES = ["com.whatsapp", "com.whatsapp.w4b"];

module.exports = function withWhatsAppQueries(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    const queries = (manifest.queries ??= [{}]);
    const q = queries[0];
    q.package = q.package ?? [];
    for (const name of PACKAGES) {
      if (!q.package.some((p) => p.$?.["android:name"] === name)) q.package.push({ $: { "android:name": name } });
    }
    return c;
  });
};
