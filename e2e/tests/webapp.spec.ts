// WEBAPP: the web build can be added to an iPhone's Home Screen and opens full screen (docs/TEST-CATALOGUE.md).
// Checks the page's tags and that the manifest and icons it names are served; no login needed.
import { expect, test } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

test("WEBAPP-01 the page carries the Home Screen name, icon, manifest and full-screen tags", async ({ page }) => {
  await page.goto("/");
  const head = page.locator("head");
  await expect(head.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute("content", "yes");
  await expect(head.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute("content", "Hara Hisaab");
  await expect(head.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
  await expect(head.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(head.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/icons/apple-touch-icon.png");
  await expect(page).toHaveTitle("Hara Hisaab");
});

test("WEBAPP-02 the manifest opens the app full screen and its icons are served", async ({ request }) => {
  const res = await request.get("/manifest.webmanifest");
  expect(res.ok()).toBeTruthy();
  const manifest = await res.json();
  expect(manifest).toMatchObject({ name: "Hara Hisaab", start_url: "/", display: "standalone" });
  const icons: { src: string; sizes: string }[] = manifest.icons;
  expect(icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
  for (const src of [...icons.map((i) => i.src), "/icons/apple-touch-icon.png"]) {
    const icon = await request.get(src);
    expect(icon.ok(), src).toBeTruthy();
    expect(icon.headers()["content-type"], src).toBe("image/png");
  }
});
