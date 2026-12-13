// Logs the demo owner in once and keeps the session for the other tests: logging in before every test trips the
// app's own login rate limit (as a shop's real phone would after many tries).
import { test as setup } from "@playwright/test";

import { login, OWNER_STATE } from "./helpers";

setup("log the demo owner in once", async ({ page }) => {
  await login(page);
  await page.context().storageState({ path: OWNER_STATE });
});
