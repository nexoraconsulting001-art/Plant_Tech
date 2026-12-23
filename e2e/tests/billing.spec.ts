// BILL: making bills (docs/TEST-CATALOGUE.md). The demo shop "Green House" sells Money Plant (pcs).
import { expect, test } from "@playwright/test";

import { addItem, amount, home, startOrderForNewCustomer, tag } from "./helpers";

test.beforeEach(async ({ page }) => {
  await home(page);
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

test("BILL-05 an item's rupee discount, then the order's percentage, on the order and the bill", async ({ page }) => {
  await startOrderForNewCustomer(page, `Discount Customer ${tag()}`);
  await addItem(page, "Money Plant");
  await page.getByTestId("cart-qty-Money Plant-value").fill("2");
  await page.getByTestId("cart-qty-Money Plant-value").blur();
  const full = await amount(page, "cart-total");
  await page.getByTestId("cart-line-discount-Money Plant").fill("50");
  expect(await amount(page, "cart-amount-Money Plant")).toBe(full - 50);
  await page.getByTestId("cart-discount").pressSequentially("12.5");
  await expect(page.getByTestId("cart-discount")).toHaveValue("12.5");
  const total = await amount(page, "cart-total");
  expect(total).toBeCloseTo((full - 50) * 0.875, 1);
  await page.getByTestId("cart-pay").click();
  await page.getByTestId("pay-Cash").click();
  await expect(page.getByTestId("bill-paid")).toBeVisible();
  expect(await amount(page, "bill-total")).toBe(total);
  await expect(page.getByTestId("bill-discount-Money Plant")).toContainText("₹50");
  await expect(page.getByText("Discount 12.5%")).toBeVisible();
});

test("BILL-06 an item keeps its discount until the item is no longer worth more, then says so", async ({ page }) => {
  await startOrderForNewCustomer(page, `Changed Customer ${tag()}`);
  await addItem(page, "Money Plant");
  const one = await amount(page, "cart-total");
  const qty = page.getByTestId("cart-qty-Money Plant-value");
  const off = page.getByTestId("cart-line-discount-Money Plant");
  const cleared = page.getByTestId("cart-discount-cleared-Money Plant");
  const big = one + 5; // more than one piece, less than two
  await qty.fill("4");
  await qty.blur();
  await off.fill(String(big));
  expect(await amount(page, "cart-total")).toBe(4 * one - big);
  await qty.fill("");
  await qty.pressSequentially("12"); // "1" on the way doesn't count
  await qty.blur();
  expect(await amount(page, "cart-total")).toBe(12 * one - big);
  await qty.fill("2");
  await qty.blur();
  expect(await amount(page, "cart-total")).toBe(2 * one - big);
  await expect(cleared).toHaveCount(0);
  await page.getByTestId("cart-qty-Money Plant-minus").click();
  expect(await amount(page, "cart-total")).toBe(one);
  await expect(off).toHaveValue("");
  await expect(cleared).toContainText(`₹${big}`);

  // a new price typed key by key passes through small numbers too: the discount is checked when the box is left
  await off.fill("5");
  const price = page.getByTestId("cart-price-Money Plant");
  await price.fill("");
  await price.pressSequentially("20");
  await price.blur();
  expect(await amount(page, "cart-total")).toBe(15);
  await expect(off).toHaveValue("5");
  await price.fill("4");
  await price.blur();
  expect(await amount(page, "cart-total")).toBe(4);
  await expect(off).toHaveValue("");
});

test("BILL-07 a discount as big as the item is refused before payment", async ({ page }) => {
  await startOrderForNewCustomer(page, `Too Much ${tag()}`);
  await addItem(page, "Money Plant");
  const one = await amount(page, "cart-total");
  const off = page.getByTestId("cart-line-discount-Money Plant");
  await off.fill(String(one));
  await expect(page.getByTestId("cart-discount-error-Money Plant")).toBeVisible();
  expect(await amount(page, "cart-total")).toBe(one);
  await page.getByTestId("cart-pay").click();
  await expect(page.getByTestId("pay-total")).toHaveCount(0);
  await off.fill("5");
  await page.getByTestId("cart-pay").click();
  expect(await amount(page, "pay-total")).toBe(one - 5);
});
