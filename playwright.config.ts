import { defineConfig, devices } from "@playwright/test";

const command = process.env.LCA_TEST_SERVER_COMMAND ?? "npm run start";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.spec.ts",
  use: {baseURL:"http://127.0.0.1:3111"},
  webServer: [
    {command,url:"http://127.0.0.1:3111/login",env:{CHAPTER_PREVIEW:"1",SUPABASE_URL:"",SUPABASE_KEY:"",PORT:"3111"},timeout:60000},
    {
      command,
      url: "http://127.0.0.1:3114/login",
      env: {
        PORT: "3114",
        APP_ORIGIN: "http://127.0.0.1:3112",
        SUPABASE_URL: "http://127.0.0.1:3113",
        SUPABASE_AUTH_PUBLIC_URL: "http://127.0.0.1:3112",
        SUPABASE_KEY: "test-public-key",
        CHAPTER_PREVIEW: "0",
      },
      timeout: 60000,
    },
    {command: "node tests/oauth-gateway.mjs", url: "http://127.0.0.1:3112/login", timeout: 60000},
  ],
  projects: [
    {name:"desktop",use:{...devices["Desktop Chrome"]}},
    {name:"mobile",use:{...devices["Pixel 7"]}},
  ],
});
