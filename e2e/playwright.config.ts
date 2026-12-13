// Screen tests (docs/TEST-CATALOGUE.md). Needs, already running:
//   - the local test server: backend/tests/devserver.py on port 8001 (a fresh database, the demo shop "Green House",
//     owner 9000000009 with the password in DEV_DEMO_PASSWORD, a fake Claude)
//   - the web build: `npx expo export -p web` in frontend/ with EXPO_PUBLIC_BACKEND_URL=http://localhost:8001;
//     this config serves it on port 8082 itself
// Never point these at QA or production: they make bills and customers and log in.
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1, // one shared test server: tests run one after another
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ["list"],
    ["junit", { outputFile: "results/screens.xml" }],
    ["html", { outputFolder: "report", open: "never" }],
  ],
  use: {
    baseURL: "http://localhost:8082",
    ...devices["Pixel 7"], // a phone-sized screen, as the shops use it
    locale: "en-IN",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  projects: [
    // the demo owner logs in once (owner.setup.ts); the tests reuse that session (auth.spec.ts starts logged out)
    { name: "setup", testMatch: /owner\.setup\.ts/ },
    { name: "app", testMatch: /\.spec\.ts$/, dependencies: ["setup"], use: { storageState: "results/.auth/owner.json" } },
  ],
  webServer: {
    command: "node serve.mjs ../frontend/dist 8082",
    url: "http://localhost:8082",
    reuseExistingServer: !process.env.CI,
  },
});
