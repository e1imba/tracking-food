import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { AUTH_TEST_COOKIE, AUTH_TEST_ORIGIN, AUTH_TEST_SECRET } from "../auth-test-env";

async function signIn(context: BrowserContext, subject: string) {
  const value = await encode({ secret: AUTH_TEST_SECRET, salt: AUTH_TEST_COOKIE, token: { sub: subject } });
  await context.addCookies([{ name: AUTH_TEST_COOKIE, value, url: AUTH_TEST_ORIGIN }]);
}

async function openMenu(page: Page) {
  const menu = page.getByRole("button", { name: "Otvori meni" });
  if (await menu.isVisible()) await menu.click();
  return page.getByRole("navigation", { name: "Glavna navigacija" });
}

test("opens the private plan from the menu and preserves multiline text across sessions", async ({ page, context, isMobile }, testInfo) => {
  await page.goto("/diet");
  await expect(page).toHaveURL("/login");
  const subject = `synthetic-diet-${randomUUID()}`;
  await signIn(context, subject);
  await page.goto("/meals");
  await (await openMenu(page)).getByRole("link", { name: "Dijeta" }).click();
  await expect(page).toHaveURL("/diet");
  await expect((await openMenu(page)).getByRole("link", { name: "Dijeta" })).toHaveAttribute("aria-current", "page");
  if (isMobile) {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Otvori meni" })).toBeFocused();
  }

  const description = page.getByRole("textbox", { name: "Smernice ishrane" });
  const save = page.getByRole("button", { name: "Sačuvaj izmene" });
  await expect(description).toHaveValue("");
  await expect(save).toBeDisabled();
  await description.fill(" \nOvsene pahuljice ujutru.\nPovrće kuvano na pari za ručak. \n");
  await description.press("Tab");
  await expect(save).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Smernice ishrane su sačuvane.");
  await expect(save).toBeDisabled();
  await page.reload();
  await expect(description).toHaveValue("Ovsene pahuljice ujutru.\nPovrće kuvano na pari za ručak.");

  for (const width of isMobile ? [360, 390] : [768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await description.fill("Povrće kuvano na pari za ručak.\n" + "dugačaktekst".repeat(100));
    await expect(description).toBeInViewport();
    const dimensions = await page.evaluate(() => ({
      width: window.innerWidth, scrollWidth: document.documentElement.scrollWidth,
    }));
    expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width);
    await description.fill("Ovsene pahuljice ujutru.\nPovrće kuvano na pari za ručak.");
    if (process.env.CAPTURE_UI) await page.screenshot({ path: testInfo.outputPath(`diet-${width}.png`) });
  }

  if (isMobile) await page.setViewportSize({ width: 844, height: 390 });
  await openMenu(page);
  await page.getByRole("button", { name: "Odjavi se" }).click();
  await expect(page).toHaveURL("/login");
  await signIn(context, subject);
  await page.goto("/diet");
  await expect(description).toHaveValue("Ovsene pahuljice ujutru.\nPovrće kuvano na pari za ručak.");

  await description.fill(" \n  ");
  await save.click();
  await expect(page.getByRole("status")).toHaveText("Smernice ishrane su uklonjene.");
  await page.reload();
  await expect(description).toHaveValue("");
});

test("keeps the draft through a failed save and prevents a second pending submit", async ({ page, context, isMobile }) => {
  await signIn(context, `synthetic-diet-error-${randomUUID()}`);
  await page.goto("/diet");
  const description = page.getByRole("textbox", { name: "Smernice ishrane" });
  const save = page.getByRole("button", { name: "Sačuvaj izmene" });
  const draft = "Ručak\n<em>Sintetički običan tekst</em>";
  await description.fill(draft);

  let requests = 0;
  const failedSave = Promise.withResolvers<void>();
  await page.route("**/diet", async route => {
    if (route.request().method() !== "POST") return route.continue();
    requests++;
    await failedSave.promise;
    await route.abort();
  });
  try {
    await save.click();
    await expect(page.getByRole("status")).toHaveText("Čuvanje…");
    await expect(save).toBeDisabled();
    await expect(description).not.toBeEditable();
    await page.locator("form.diet-form").evaluate((form: HTMLFormElement) => form.requestSubmit());
  } finally {
    failedSave.resolve();
  }
  await expect(page.getByRole("main").getByRole("alert")).toHaveText("Izmene nisu sačuvane. Pokušajte ponovo.");
  expect(requests).toBe(1);
  await expect(description).toHaveValue(draft);
  await page.unroute("**/diet");

  const nav = await openMenu(page);
  page.once("dialog", dialog => {
    expect(dialog.message()).toBe("Odbaciti nesnimljene izmene?");
    return dialog.dismiss();
  });
  await nav.getByRole("link", { name: "Obroci" }).click();
  await expect(page).toHaveURL("/diet");
  if (isMobile) await page.keyboard.press("Escape");
  await expect(description).toHaveValue(draft);

  await save.click();
  await expect(page.getByRole("status")).toHaveText("Smernice ishrane su sačuvane.");
  await page.reload();
  await expect(description).toHaveValue(draft);
  await expect(page.locator("em")).toHaveCount(0);
});
