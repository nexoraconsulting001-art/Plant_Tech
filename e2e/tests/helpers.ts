// Shared steps for the screen tests. Selectors are the app's testIDs (data-testid on the web build).
import { expect, type Page } from "@playwright/test";

export const DEMO_PHONE = "9000000009"; // backend/tests/devserver.py: the demo owner of "Green House", an app admin
export const DEMO_PASSWORD = process.env.DEV_DEMO_PASSWORD || "local-demo";

/** A short tag that keeps names unique between tests and runs on one test server. */
export function tag(): string {
  return `${Date.now()}`.slice(-6);
}

/** A made-up 10-digit mobile number (starts with 9, never a real customer: the test server is local). */
export function testPhone(): string {
  return `9${Math.floor(100000000 + Math.random() * 899999999)}`;
}

export async function login(page: Page, phone = DEMO_PHONE, password = DEMO_PASSWORD) {
  await page.goto("/login");
  await page.getByTestId("login-phone").fill(phone);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("home-new-order")).toBeVisible();
}

/** Home > New order > a new customer: ends on the add-items screen. */
export async function startOrderForNewCustomer(page: Page, name: string, phone = testPhone()) {
  await page.getByTestId("home-new-order").click();
  await page.getByTestId("customer-add").click();
  await page.getByTestId("customer-new-name").fill(name);
  await page.getByTestId("customer-new-phone").fill(phone);
  await page.getByTestId("customer-new-save").click();
  await expect(page.getByTestId("scan-search-open")).toBeVisible();
}

/** On the add-items screen: search a product by name and add one to the order; ends on the order (cart). */
export async function addItem(page: Page, product: string) {
  await page.getByTestId("scan-search-open").click();
  await page.getByTestId("scan-search").fill(product);
  await page.getByTestId(`scan-result-${product}`).click();
  await expect(page.getByTestId("found-name")).toHaveText(product);
  await page.getByTestId("found-add").click();
  await expect(page.getByTestId(`cart-line-${product}`)).toBeVisible();
}

/** The amount shown in an element, as a number ("₹1,298.50" -> 1298.5). */
export async function amount(page: Page, testId: string): Promise<number> {
  const text = (await page.getByTestId(testId).innerText()).replace(/[^0-9.]/g, "");
  return Number(text);
}
