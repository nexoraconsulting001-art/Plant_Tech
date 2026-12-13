// QUOTE: saved orders as quotes; ADMIN: App overview (docs/TEST-CATALOGUE.md)
import { expect, test } from "@playwright/test";

import { addItem, login, startOrderForNewCustomer, tag } from "./helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("QUOTE-01 an order left unpaid is kept and shows under open quotes on New order", async ({ page }) => {
  const name = `Quote Customer ${tag()}`;
  await startOrderForNewCustomer(page, name);
  await addItem(page, "Areca Palm");
  await page.goto("/");
  await page.getByTestId("home-new-order").click();
  await expect(page.getByTestId(`draft-${name}`)).toBeVisible();
});

test("ADMIN-01 an app admin opens App overview from More and sees the totals", async ({ page }) => {
  await page.goto("/more");
  await page.getByTestId("more-overview").click();
  await expect(page.getByTestId("ov-shops")).toBeVisible();
  await expect(page.getByTestId("ov-bills")).toBeVisible();
  await expect(page.getByTestId("ov-sales")).toBeVisible();
});
