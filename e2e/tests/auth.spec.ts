// AUTH: sign up, shop setup, log in, log out (docs/TEST-CATALOGUE.md). These start logged out.
import { expect, test } from "@playwright/test";

import { DEMO_PHONE, login, signUpNewOwner } from "./helpers";

test.use({ storageState: { cookies: [], origins: [] } });

test("AUTH-01 a new owner signs up, sets up the shop and reaches the home screen", async ({ page }) => {
  await signUpNewOwner(page);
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
  await signUpNewOwner(page); // its own owner: logging out never touches the demo owner's saved session
  await page.goto("/more");
  await page.getByTestId("more-logout").click();
  await page.getByTestId("confirm-yes").click(); // "Log out?"
  await expect(page.getByTestId("welcome-login")).toBeVisible();
});
