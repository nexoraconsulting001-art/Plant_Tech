// MENU: the short More menu and what sits behind each option (docs/TEST-CATALOGUE.md)
import { expect, test, type Page } from "@playwright/test";

import { login, signUpNewOwner, tag, testPhone } from "./helpers";

const rows = (page: Page) => page.locator('[data-testid^="more-"]');
const ids = (page: Page) => rows(page).evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
// no policy links unless a test asks for them, whatever the server or the build is set up with
const legal = (page: Page, links: object) =>
  page.route("**/api/config", async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, json: { ...(await res.json()), ...links } });
  });

test("MENU-02 Suppliers and bills opens the supplier list with Add supplier bill on top", async ({ page }) => {
  await page.goto("/more");
  await page.getByTestId("more-suppliers").click();
  await expect(page.getByTestId("suppliers-search")).toBeVisible();
  await expect(page.getByTestId("suppliers-add")).toBeVisible();
  await page.getByTestId("suppliers-add-bill").click();
  await expect(page.getByTestId("sb-gallery")).toBeVisible();
});

test("MENU-03 Settings holds notifications, change password and Delete account", async ({ page }) => {
  await page.goto("/more");
  for (const [row, url] of [["notifications", /\/more\/notifications$/], ["password", /\/more\/password$/], ["delete-account", /\/account\/delete$/]] as const) {
    await page.getByTestId("more-settings").click();
    await page.getByTestId(`settings-${row}`).click();
    await expect(page).toHaveURL(url);
    await page.goto("/more");
  }
});

test("MENU-04 Categories open from Shop details", async ({ page }) => {
  await page.goto("/more");
  await page.getByTestId("more-shop").click();
  await page.getByTestId("shop-categories").click();
  await expect(page.getByTestId("cat-add")).toBeVisible();
});

test("MENU-06 Privacy policy and Terms of use are links at the bottom of More", async ({ page }) => {
  await legal(page, { privacy_url: "https://example.com/privacy", terms_url: "https://example.com/terms" });
  await page.goto("/more");
  await expect(page.getByTestId("more-privacy")).toBeVisible();
  await expect(page.getByTestId("more-terms")).toBeVisible();
});

test.describe("with their own logins", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("MENU-01 a shop owner's More menu has seven options and no admin row", async ({ page }) => {
    await signUpNewOwner(page);
    await page.getByTestId("tab-more").click();
    await expect(page.getByTestId("more-logout")).toBeVisible();
    expect((await ids(page)).filter((x) => x !== "more-privacy" && x !== "more-terms")).toEqual(
      ["more-reports", "more-suppliers", "more-staff", "more-shop", "more-settings", "more-language", "more-logout"]);
  });

  test("MENU-05 an employee's menu has only what they can use", async ({ page }) => {
    await signUpNewOwner(page);
    const staff = [{ phone: testPhone(), reports: false }, { phone: testPhone(), reports: true }];
    for (const s of staff) {
      await page.goto("/more/staff-edit");
      await page.getByTestId("staff-name").fill(`Worker ${tag()}`);
      await page.getByTestId("staff-phone").fill(s.phone);
      await page.getByTestId("staff-pin").fill("482913");
      if (s.reports) await page.getByTestId("staff-perm-reports").click();
      await page.getByTestId("staff-save").click();
      await expect(page.getByTestId("app-toast")).toBeVisible(); // saved
    }
    for (const s of staff) {
      await page.evaluate(() => localStorage.clear());
      await login(page, s.phone, "482913");
      await page.getByTestId("tab-more").click();
      await expect(page.getByTestId("more-logout")).toBeVisible();
      expect((await ids(page)).filter((x) => x !== "more-privacy" && x !== "more-terms")).toEqual(
        [...(s.reports ? ["more-reports"] : []), "more-settings", "more-language", "more-logout"]);
      await page.getByTestId("more-settings").click();
      await expect(page.getByTestId("settings-password")).toBeVisible();
      await expect(page.getByTestId("settings-delete-account")).toBeVisible();
      await expect(page.getByTestId("settings-notifications")).toHaveCount(0);
    }
  });
});
