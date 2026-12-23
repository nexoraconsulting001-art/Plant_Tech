// QUOTE: saved orders as quotes; ADMIN: App overview (docs/TEST-CATALOGUE.md)
import { expect, test } from "@playwright/test";

import { addItem, amount, home, startOrderForNewCustomer, tag } from "./helpers";

test.beforeEach(async ({ page }) => {
  await home(page);
});

test("QUOTE-01 an order left unpaid is kept and shows under open quotes on New order", async ({ page }) => {
  const name = `Quote Customer ${tag()}`;
  await startOrderForNewCustomer(page, name);
  await addItem(page, "Areca Palm");
  await page.goto("/");
  await page.getByTestId("home-new-order").click();
  await expect(page.getByTestId(`draft-${name}`)).toBeVisible();
});

test("QUOTE-02 a quote keeps its item discount and its percentage", async ({ page }) => {
  const name = `Discount Quote ${tag()}`;
  await startOrderForNewCustomer(page, name);
  await addItem(page, "Areca Palm");
  await page.getByTestId("cart-line-discount-Areca Palm").fill("20");
  await page.getByTestId("cart-discount").fill("10");
  const total = await amount(page, "cart-total");
  await page.waitForResponse((r) => r.url().includes("/orders/cart") && r.request().method() === "PUT" && r.ok()
    && r.request().postDataJSON().discount_percent === 10);
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes("hh.order")).forEach((k) => localStorage.removeItem(k)));
  await page.goto("/");
  await page.getByTestId("home-new-order").click();
  await page.getByTestId(`draft-${name}`).click();
  await expect(page.getByTestId("cart-line-discount-Areca Palm")).toHaveValue("20");
  await expect(page.getByTestId("cart-discount")).toHaveValue("10");
  expect(await amount(page, "cart-total")).toBe(total);
});

test("ADMIN-01 an app admin opens App overview from More > Admin tools and sees the totals", async ({ page }) => {
  await page.goto("/more");
  await page.getByTestId("more-admin").click();
  await page.getByTestId("admin-overview").click();
  await expect(page.getByTestId("ov-shops")).toBeVisible();
  await expect(page.getByTestId("ov-bills")).toBeVisible();
  await expect(page.getByTestId("ov-sales")).toBeVisible();
});

test("ADMIN-02 the demo shop is in no total, only in the shop list", async ({ page }) => {
  await page.goto("/more");
  await page.getByTestId("more-admin").click();
  await page.getByTestId("admin-overview").click();
  await expect(page.getByText("The demo shop is not counted.")).toBeVisible();
  // the demo shop's month of made-up bills would be hundreds; other tests bill in the demo shop only
  await page.getByTestId("seg-month").click();
  await expect(page.getByTestId("ov-sales")).toContainText("₹0");
  await expect(page.getByTestId("ov-bills-all")).toContainText(/all time0every/);
  await page.getByTestId("ov-all-shops").click();
  await page.getByTestId("ov-search").fill("Green House");
  await expect(page.getByText(/, demo shop$/)).toBeVisible();
});

test("ADMIN-03 a shop's page shows its order value for each day", async ({ page }) => {
  await page.goto("/more");
  await page.getByTestId("more-admin").click();
  await page.getByTestId("admin-overview").click();
  await page.getByTestId("ov-all-shops").click();
  await page.getByTestId("ov-search").fill("Green House");
  await page.locator('[data-testid^="ov-shop-"]').first().click();
  await expect(page.getByText("Sales per day")).toBeVisible();
  const days = page.locator('[data-testid^="ov-day-"]');
  await expect(days).toHaveCount(7);
  await expect(days.first()).toContainText("Today");
  await expect(days.nth(1)).toContainText(/[1-9]\d* bills?₹[1-9]/);
  await page.getByTestId("ov-days-all").click();
  await expect(days).toHaveCount(30);
});
