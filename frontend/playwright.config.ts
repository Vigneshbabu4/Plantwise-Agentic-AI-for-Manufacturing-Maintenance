import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "e2e",
  use: { baseURL: "http://127.0.0.1:5174", channel: "msedge", headless: true },
  timeout: 100000,
  webServer: [
    {
      command: "python -m uvicorn backend.app.main:app --port 8011",
      cwd: "..",
      env: {
        PLANTWISE_DATA_DB: "database/browser-month-" + Date.now() + ".db",
        SEMANTIC: "0",
        USE_OLLAMA: "0",
        USE_GEMINI: "0",
        HOSTED_MODEL: "",
        WORKFLOW_DB: "database/browser-test.db",
        PYTHONUTF8: "1",
      },
      url: "http://127.0.0.1:8011/api/plants",
      timeout: 120000,
    },
    {
      command: "npm.cmd run dev -- --port 5174 --mode test",
      url: "http://127.0.0.1:5174",
    },
  ],
});
