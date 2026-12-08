import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { Client } from "pg";
import { AUTH_TEST_COOKIE, AUTH_TEST_ORIGIN, AUTH_TEST_SECRET } from "../auth-test-env";

const subject = process.env.TEST_AI_GOOGLE_SUB!;

async function signIn(context: BrowserContext, sub: string) {
  const value = await encode({ secret: AUTH_TEST_SECRET, salt: AUTH_TEST_COOKIE, token: { sub } });
  await context.addCookies([{ name: AUTH_TEST_COOKIE, value, url: AUTH_TEST_ORIGIN }]);
}

test.beforeAll(async () => {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await client.connect();
  try {
    const { rows: [owner] } = await client.query(
      "INSERT INTO users (google_sub) VALUES ($1) ON CONFLICT (google_sub) DO UPDATE SET google_sub = EXCLUDED.google_sub RETURNING id",
      [subject],
    );
    for (const name of ["Jogurt", "Čokoladno mleko", "Krompir", "Biber"]) {
      await client.query("INSERT INTO foods (user_id, name, normalized_name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
        [owner.id, name, name.toLowerCase()]);
    }
    await client.query("INSERT INTO diet_plans (user_id, description) VALUES ($1, $2) ON CONFLICT DO NOTHING",
      [owner.id, "Sintetički plan\nPovrće za ručak."]);
  } finally {
    await client.end();
  }
});

test("reviews and edits an AI draft before saving, with separate manual entry", async ({ page, context, isMobile }, testInfo) => {
  await signIn(context, subject);
  await page.goto("/meals");
  const ai = page.getByRole("button", { name: "AI predlog obroka" });
  const manual = page.getByRole("button", { name: "Dodaj obrok" });
  await expect(ai).toBeVisible();
  await expect(manual).toBeVisible();
  await ai.click();
  const modal = page.getByRole("dialog", { name: "AI predlog obroka" });
  const search = modal.getByRole("combobox", { name: "Pretraži katalog namirnica" });
  await expect(isMobile ? modal.getByRole("heading") : search).toBeFocused();
  const generate = modal.getByRole("button", { name: "Predloži obrok" });
  await expect(generate).toBeDisabled();

  for (const name of ["Jogurt", "Čokoladno mleko", "Biber"]) {
    await search.fill(name);
    await search.press("ArrowDown");
    await search.press("Enter");
    await expect(modal.getByRole("button", { name: `Ukloni ${name}` })).toBeVisible();
  }
  const dietChoice = modal.getByRole("checkbox", { name: "Pošalji ovaj plan Google-u uz predlog" });
  await expect(dietChoice).toHaveCount(0);
  await modal.getByRole("button", { name: "Prikaži plan ishrane" }).click();
  await expect(modal.getByText("Povrće za ručak.", { exact: false })).toBeVisible();
  await expect(dietChoice).not.toBeChecked();
  await dietChoice.check();
  const guidance = modal.getByRole("textbox", { name: "AI smernica (opciono)" });
  await guidance.fill("Samo čokoladno mleko za slani ručak");
  await generate.click();
  await expect(modal.getByText("Da li je dozvoljen krompir?")).toBeVisible();
  await expect(guidance).toHaveValue("Samo čokoladno mleko za slani ručak");
  await expect(modal.getByRole("button", { name: "Ukloni Čokoladno mleko" })).toBeVisible();

  await guidance.fill("Sintetički Gemini limit");
  await generate.click();
  await expect(modal.getByText("Dostignut je Gemini limit zahteva. Pokušajte kasnije.")).toBeVisible();
  await expect(guidance).toHaveValue("Sintetički Gemini limit");

  await guidance.fill("Slani ručak");
  await modal.getByLabel("Tip obroka").selectOption("drink");
  for (const width of isMobile ? [360, 390] : [768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const overflowing = await modal.evaluate(element => element.scrollWidth > element.clientWidth);
    expect(overflowing).toBe(false);
    if (process.env.CAPTURE_UI_ISSUE31) await page.screenshot({ path: testInfo.outputPath(`ai-plan-${width}.png`) });
  }
  await generate.click();
  const name = modal.getByRole("combobox", { name: "Naziv obroka" });
  const note = modal.getByRole("textbox", { name: "Napomena (opciono)" });
  await expect(name).toHaveValue("Krompir sa jogurtom");
  await expect(note).toHaveValue("Ispecite krompir sa malo bibera. Prelijte ga jogurtom.");
  await expect(guidance).toHaveCount(0);
  await expect(modal.getByRole("button", { name: "Ukloni Krompir" })).toBeVisible();
  await expect(modal.getByRole("button", { name: "Ukloni Čokoladno mleko" })).toHaveCount(0);
  await expect(modal.getByRole("button", { name: "Ukloni Biber" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Izmeni obrok „Krompir sa jogurtom“", includeHidden: true })).toHaveCount(0);
  await modal.evaluate(element => element.querySelector(".form-scroll")!.scrollTop = 0);
  if (process.env.CAPTURE_UI_ISSUE31) await page.screenshot({ path: testInfo.outputPath("ai-review.png") });

  const finalName = `Ručak iz nacrta ${randomUUID().slice(0, 8)}`;
  await name.fill(finalName);
  await expect(modal.getByLabel("Tip obroka")).toHaveValue("drink");
  await modal.getByLabel("Tip obroka").selectOption("sweet");
  await modal.getByLabel("Datum i vreme").fill("2026-12-08T19:05");
  await modal.getByRole("button", { name: "Ukloni Jogurt" }).click();
  await note.fill("Izmenjena priprema krompira.");
  await modal.getByRole("button", { name: "Sačuvaj obrok" }).click();
  await expect(modal).toBeHidden();
  await expect(ai).toBeFocused();
  const savedMeal = page.getByRole("button", { name: `Izmeni obrok „${finalName}“` });
  await expect(savedMeal).toBeVisible();
  const savedEntry = page.getByRole(isMobile ? "article" : "row").filter({ has: savedMeal });
  await expect(savedEntry.getByText("Izmenjena priprema krompira.", { exact: true })).toBeVisible();
  await expect(savedEntry.getByText("Krompir", { exact: true })).toBeVisible();
  await expect(savedEntry.getByText("Slatko", { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Svi datumi" }).click();
  await expect(savedMeal).toBeVisible();

  await ai.click();
  await expect(guidance).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(ai).toBeFocused();
  await manual.click();
  const manualModal = page.getByRole("dialog", { name: "Novi obrok" });
  await expect(manualModal.getByRole("combobox", { name: "Naziv obroka" })).toBeVisible();
  await expect(manualModal.getByRole("button", { name: "Predloži obrok" })).toHaveCount(0);
});

test("drops an in-flight response after an edit and keeps the pilot button private", async ({ page, context }) => {
  await signIn(context, `synthetic-other-${randomUUID()}`);
  await page.goto("/meals");
  const ai = page.getByRole("button", { name: "AI predlog obroka" });
  await expect(ai).toHaveCount(0);
  await signIn(context, subject);
  await page.reload();
  await ai.click();
  const modal = page.getByRole("dialog");
  const search = modal.getByRole("combobox", { name: "Pretraži katalog namirnica" });
  await search.fill("Jogurt");
  await search.press("ArrowDown");
  await search.press("Enter");
  const generate = modal.getByRole("button", { name: "Predloži obrok" });
  const guidance = modal.getByRole("textbox", { name: "AI smernica (opciono)" });
  await guidance.fill("Pre izmene");

  let requests = 0;
  const release = Promise.withResolvers<void>();
  await page.route("**/meals", async route => {
    if (route.request().method() !== "POST") return route.continue();
    requests++;
    await release.promise;
    await route.continue();
  });
  try {
    await generate.click();
    const pending = modal.getByRole("button", { name: "Pripremam predlog…" });
    await expect(pending).toBeDisabled();
    await pending.evaluate((button: HTMLButtonElement) => button.click());
    await expect.poll(() => requests).toBe(1);
    await guidance.fill("Posle izmene");
  } finally {
    release.resolve();
  }
  await expect(modal.getByRole("status", { name: "" }).filter({ hasText: "Unos je izmenjen" })).toBeVisible();
  await expect(guidance).toHaveValue("Posle izmene");
  await expect(modal.getByRole("button", { name: "Ukloni Jogurt" })).toBeVisible();
  await expect(modal.getByRole("combobox", { name: "Naziv obroka" })).toHaveCount(0);
  expect(requests).toBe(1);
});
