// BILL: making bills (docs/TEST-CATALOGUE.md). The demo shop "Green House" sells Money Plant (pcs).
import { expect, test } from "@playwright/test";

import { addItem, amount, login, startOrderForNewCustomer, tag } from "./helpers";

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("BILL-01 a cash bill for a new customer is saved and shows as paid", async ({ page }) => {
  const name = `Cash Customer ${tag()}`;
  await startOrderForNewCustomer(page, name);
  await addItem(page, "Money Plant");
  const total = await amount(page, "cart-total");
  expect(total).toBeGreaterThan(0);
  await page.getByTestId("cart-pay").click();
  expect(await amount(page, "pay-total")).toBe(total);
  await page.getByTestId("pay-Cash").click();
  await expect(page.getByTestId("bill-paid")).toBeVisible();
  expect(await amount(page, "bill-total")).toBe(total);
  await expect(page.getByTestId("bill-credit")).toHaveCount(0);
});

test("BILL-02 a decimal quantity (1.5) is kept on the order and the bill", async ({ page }) => {
  await startOrderForNewCustomer(page, `Decimal Customer ${tag()}`);
  await addItem(page, "Money Plant");
  const one = await amount(page, "cart-total");
  const qty = page.getByTestId("cart-qty-Money Plant-value");
  await qty.fill("1.5");
  await qty.blur();
  await expect(qty).toHaveValue("1.5");
  const oneAndHalf = await amount(page, "cart-total");
  expect(oneAndHalf).toBeCloseTo(one * 1.5, 2);
  await page.getByTestId("cart-pay").click();
  await page.getByTestId("pay-Cash").click();
  await expect(page.getByTestId("bill-paid")).toBeVisible();
  expect(await amount(page, "bill-total")).toBeCloseTo(oneAndHalf, 2);
});

test("BILL-03 a bill with two items adds both to the total", async ({ page }) => {
  await startOrderForNewCustomer(page, `Two Items ${tag()}`);
  await addItem(page, "Money Plant");
  const first = await amount(page, "cart-total");
  await page.getByTestId("cart-add-more").click();
  await addItem(page, "Snake Plant");
  const both = await amount(page, "cart-total");
  expect(both).toBeGreaterThan(first);
  await page.getByTestId("cart-pay").click();
  await page.getByTestId("pay-Cash").click();
  await expect(page.getByTestId("bill-paid")).toBeVisible();
  expect(await amount(page, "bill-total")).toBe(both);
});

test("BILL-04 a saved bill appears in the Orders list", async ({ page }) => {
  const name = `Listed Customer ${tag()}`;
  await startOrderForNewCustomer(page, name);
  await addItem(page, "Money Plant");
  await page.getByTestId("cart-pay").click();
  await page.getByTestId("pay-Cash").click();
  await expect(page.getByTestId("bill-paid")).toBeVisible();
  await page.goto("/orders");
  await page.getByTestId("orders-search").fill(name);
  await expect(page.getByText(name).first()).toBeVisible();
});
