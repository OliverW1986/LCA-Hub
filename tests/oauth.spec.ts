import { expect, test } from "@playwright/test";

const app = "http://127.0.0.1:3112";

for (const [label, provider] of [["Google", "google"], ["Microsoft", "azure"]]) {
  test(`${label} sign-in navigates to the same-origin OAuth gateway on the first click`, async ({ page, context }) => {
    await page.goto(`${app}/login`);
    const redirect = page.waitForResponse((response) => new URL(response.url()).pathname === "/auth/start");
    await page.getByRole("button", { name: `Continue with ${label}` }).click();
    expect((await redirect).status()).toBe(303);
    await expect(page.getByRole("heading", { name: "OAuth gateway" })).toBeVisible();

    const destination = new URL(page.url());
    expect(destination.origin).toBe(app);
    expect(destination.pathname).toBe("/auth/v1/authorize");
    expect(destination.searchParams.get("provider")).toBe(provider);
    expect(destination.searchParams.get("redirect_to")).toBe(`${app}/auth/callback`);
    expect(destination.searchParams.get("code_challenge_method")).toBe("s256");
    expect(destination.searchParams.get("code_challenge")).toBeTruthy();
    if (provider === "azure") expect(destination.searchParams.get("scopes")).toBe("email");

    const cookie = (await context.cookies(app)).find(({ name }) => name.endsWith("-code-verifier"));
    expect(cookie?.httpOnly).toBe(true);
  });
}
