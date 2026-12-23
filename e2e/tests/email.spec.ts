// EMAIL: an owner's email address and the forgotten password (docs/TEST-CATALOGUE.md). No email is sent: the test server's
// OTP is always the same (helpers.ts OTP).
import { expect, type Page, test } from "@playwright/test";

import { login, OTP, signUpNewOwner, tag, testPhone } from "./helpers";

const API = "http://localhost:8001/api";

test.use({ storageState: { cookies: [], origins: [] } });

/** An owner from before emails were asked for (as an older app signs up), with a finished shop. */
async function ownerWithoutEmail(page: Page) {
  const owner = { phone: testPhone(), password: `test-pass-${tag()}` };
  const r = await page.request.post(`${API}/auth/register`, { data: { name: "Old Owner", ...owner } });
  const { token } = await r.json();
  await page.request.put(`${API}/business`, { headers: { Authorization: `Bearer ${token}` },
    data: { name: "Old Nursery", address: "Sector 9", phone: owner.phone, onboarding_done: true } });
  return owner;
}

async function logOut(page: Page) {
  await page.goto("/more");
  await page.getByTestId("more-logout").click();
  await page.getByTestId("confirm-yes").click();
  await expect(page.getByTestId("welcome-login")).toBeVisible();
}

test("EMAIL-01 sign-up needs an email, and the wrong OTP is refused", async ({ page }) => {
  await page.goto("/signup");
  await page.getByTestId("signup-name").fill("New Owner");
  await page.getByTestId("signup-phone").fill(testPhone());
  await page.getByTestId("signup-password").fill("test-pass-1");
  await expect(page.getByTestId("signup-submit")).toBeDisabled();
  await page.getByTestId("signup-email").fill("wrong@example.com");
  await page.getByTestId("signup-submit").click();
  await page.getByTestId("email-otp").fill("000000");
  await page.getByTestId("email-confirm").click();
  await expect(page.getByTestId("app-toast")).toBeVisible();
  await page.getByTestId("email-change").click(); // a typing mistake in the address
  await page.getByTestId("signup-email").fill("right@example.com");
  await page.getByTestId("signup-email-send").click();
  await expect(page.getByText("right@example.com")).toBeVisible();
  await page.getByTestId("email-otp").fill(OTP);
  await page.getByTestId("email-confirm").click();
  await expect(page.getByTestId("setup-shop-name")).toBeVisible();
});

test("EMAIL-02 a forgotten password is reset with the OTP, and only the new password works", async ({ page }) => {
  const owner = await signUpNewOwner(page);
  await logOut(page);
  await page.goto("/login");
  await page.getByTestId("login-phone").fill(owner.phone);
  await page.getByTestId("login-forgot").click();
  await expect(page.getByTestId("forgot-phone")).toHaveValue(owner.phone);
  await page.getByTestId("forgot-send").click();
  await page.getByTestId("forgot-otp").fill(OTP);
  await page.getByTestId("forgot-new").fill("brand-new-pass");
  await page.getByTestId("forgot-again").fill("brand-new-pass");
  for (const type of ["text", "password"]) { // Show, then Hide: both fields
    await page.getByTestId("forgot-show").click();
    await expect(page.getByTestId("forgot-new")).toHaveJSProperty("type", type);
    await expect(page.getByTestId("forgot-again")).toHaveJSProperty("type", type);
  }
  await page.getByTestId("forgot-save").click();
  await expect(page.getByTestId("home-new-order")).toBeVisible();
  await logOut(page);
  await page.goto("/login");
  await page.getByTestId("login-phone").fill(owner.phone);
  await page.getByTestId("login-password").fill(owner.password);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("app-toast")).toBeVisible();
  await login(page, owner.phone, "brand-new-pass");
});

test("EMAIL-03 an owner without an email is asked on the home screen and adds it", async ({ page }) => {
  const owner = await ownerWithoutEmail(page);
  await page.goto("/login");
  await page.getByTestId("login-phone").fill(owner.phone);
  await page.getByTestId("login-password").fill(owner.password);
  await page.getByTestId("login-submit").click();
  await page.getByTestId("email-prompt-later").click();
  await expect(page.getByTestId("email-prompt")).toHaveCount(0);
  await page.goto("/"); // the app opened again
  await page.getByTestId("email-prompt-add").click();
  await page.getByTestId("email-address").fill("old.owner@example.com");
  await page.getByTestId("email-password").fill("not-the-password");
  await page.getByTestId("email-send").click();
  await expect(page.getByTestId("app-toast")).toBeVisible(); // refused, still logged in
  await page.getByTestId("email-password").fill(owner.password);
  await page.getByTestId("email-send").click();
  await page.getByTestId("email-otp").fill(OTP);
  await page.getByTestId("email-confirm").click();
  await expect(page.getByTestId("home-new-order")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("home-new-order")).toBeVisible();
  await expect(page.getByTestId("email-prompt")).toHaveCount(0);
});

test("EMAIL-04 the owner sees and changes the email in Shop details", async ({ page }) => {
  const owner = await signUpNewOwner(page);
  await page.goto("/more/shop");
  await expect(page.getByTestId("shop-email")).toContainText(owner.email);
  await page.getByTestId("shop-email").click();
  await page.getByTestId("email-address").fill("changed@example.com");
  await page.getByTestId("email-password").fill(owner.password);
  await page.getByTestId("email-send").click();
  await page.getByTestId("email-otp").fill(OTP);
  await page.getByTestId("email-confirm").click();
  await expect(page.getByTestId("shop-email")).toContainText("changed@example.com");
});
