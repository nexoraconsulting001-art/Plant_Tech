// AUTH: sign up, shop setup, log in (docs/TEST-CATALOGUE.md)
import { expect, test } from "@playwright/test";

import { DEMO_PHONE, login, tag, testPhone } from "./helpers";

test("AUTH-01 a new owner signs up, sets up the shop and reaches the home screen", async ({ page }) => {
  const t = tag();
  await page.goto("/welcome");
  await page.getByTestId("welcome-signup").click();
  await page.getByTestId("signup-name").fill(`Test Owner ${t}`);
  await page.getByTestId("signup-phone").fill(testPhone());
  await page.getByTestId("signup-password").fill(`test-pass-${t}`);
  await page.getByTestId("signup-submit").click();

  await page.getByTestId("setup-shop-name").fill(`Test Nursery ${t}`);
  await page.getByTestId("setup-next-1").click();
  await page.getByTestId("setup-address").fill("Sector 21, Gurugram");
  await page.getByTestId("setup-next-2").click();
  await page.getByTestId("setup-next-3").click(); // bills and payments: the defaults
  await page.getByTestId("setup-next-4").click(); // categories: the suggested ones
  await expect(page.getByTestId("setup-start")).toBeEnabled();
  await page.getByTestId("setup-start").click();
  await expect(page.getByTestId("home-new-order")).toBeVisible();
});

test("AUTH-02 the owner logs in with phone and password", async ({ page }) => {
  await login(page);
  await expect(page.getByTestId("home-today").first()).toBeVisible();
});

test("AUTH-03 a wrong password is refused and the owner stays on the login screen", async ({ page }) => {
  await page.goto("/login");
  await page.getByTestId("login-phone").fill(DEMO_PHONE);
  await page.getByTestId("login-password").fill("not-the-password");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("app-toast")).toBeVisible();
  await expect(page.getByTestId("login-submit")).toBeVisible();
  await expect(page.getByTestId("home-new-order")).toHaveCount(0);
});

test("AUTH-04 the owner logs out from More and lands on the welcome screen", async ({ page }) => {
  await login(page);
  await page.goto("/more");
  await page.getByTestId("more-logout").click();
  await page.getByTestId("confirm-yes").click(); // "Log out?"
  await expect(page.getByTestId("welcome-login")).toBeVisible();
});
