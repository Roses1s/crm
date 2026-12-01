import { defineConfig } from "@playwright/test";

const isCi = Boolean(process.env.CI);
const designReferenceDirectory = process.env.DESIGN_REFERENCE_DIR;
const designReferenceBaseUrl = process.env.DESIGN_REFERENCE_URL ?? "http://127.0.0.1:5174";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  workers: 1,
  reporter: isCi
    ? [["github"], ["line"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : "list",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:5173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
  webServer: [
    {
      command: "uvicorn app.main:app --host 127.0.0.1 --port 8000",
      cwd: "../backend",
      url: "http://127.0.0.1:8000/health",
      reuseExistingServer: !isCi,
      timeout: 120_000,
    },
    {
      command: "npm run dev -- --mode e2e --host 127.0.0.1 --port 5173",
      url: "http://127.0.0.1:5173/login",
      reuseExistingServer: !isCi,
      timeout: 120_000,
    },
    ...(designReferenceDirectory
      ? [
          {
            command: "npm run dev -- --host 127.0.0.1 --port 5174",
            cwd: designReferenceDirectory,
            url: `${designReferenceBaseUrl}/crm`,
            reuseExistingServer: !isCi,
            timeout: 120_000,
          },
        ]
      : []),
  ],
});
