// CREDIT: bills on credit (udhaar) and part payments (docs/TEST-CATALOGUE.md)
import { expect, test } from "@playwright/test";

import { addItem, amount, login, startOrderForNewCustomer, tag } from "./helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("CREDIT-01 a bill put fully on credit shows the whole amount on credit", async ({ page }) => {
  await startOrderForNewCustomer(page, `Credit Customer ${tag()}`);
  await addItem(page, "Money Plant");
  const total = await amount(page, "cart-total");
  await page.getByTestId("cart-pay").click();
  await page.getByTestId("pay-Credit").click();
  await page.getByTestId("confirm-yes").click(); // "Put on credit?"
  await expect(page.getByTestId("bill-credit")).toBeVisible();
  await expect(page.getByTestId("bill-credit")).toContainText(String(Math.round(total)));
});

test("CREDIT-02 a part payment keeps the rest on credit", async ({ page }) => {
  await startOrderForNewCustomer(page, `Part Paid ${tag()}`);
  await addItem(page, "Snake Plant");
  const total = await amount(page, "cart-total");
  await page.getByTestId("cart-pay").click();
  await page.getByTestId("pay-part").click();
  await page.getByTestId("pay-paid-now").fill("100");
  await expect(page.getByTestId("pay-after")).toBeVisible();
  await page.getByTestId("pay-Cash").click();
  await expect(page.getByTestId("bill-credit")).toBeVisible();
  const rest = Math.round((total - 100) * 100) / 100;
  await expect(page.getByTestId("bill-credit")).toContainText(String(Math.round(rest)));
});
