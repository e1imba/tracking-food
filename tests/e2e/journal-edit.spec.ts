import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { Client } from "pg";
import { AUTH_TEST_COOKIE, AUTH_TEST_ORIGIN, AUTH_TEST_SECRET } from "../auth-test-env";

const repeatedInstant = "2026-10-25T01:30:45.123456Z";

async function seedJournal(context: BrowserContext, seed: (db: Client, ownerId: string) => Promise<void>) {
  const subject = `synthetic-edit-${randomUUID()}`;
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  try {
    const { rows: [owner] } = await db.query<{ id: string }>("INSERT INTO users (google_sub) VALUES ($1) RETURNING id", [subject]);
    await seed(db, owner.id);
  } finally {
    await db.end();
  }
  await context.addCookies([{ name: AUTH_TEST_COOKIE, url: AUTH_TEST_ORIGIN, value: await encode({
    secret: AUTH_TEST_SECRET, salt: AUTH_TEST_COOKIE, token: { sub: subject },
  }) }]);
}

function visibleRows(page: Page) {
  return page.locator(".mobile-history article:visible, .desktop-history tbody tr:visible");
}

test("edits a legacy meal in place, recalculates its score and leaves other meals alone", async ({ page, context, isMobile }, testInfo) => {
  await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 844 });
  await seedJournal(context, async (db, owner) => {
    const { rows: [meal] } = await db.query<{ id: string }>(
      "INSERT INTO meals (user_id, name, occurred_at, note) VALUES ($1, 'Stari obrok', $2, 'Stara napomena') RETURNING id",
      [owner, repeatedInstant],
    );
    await db.query("INSERT INTO meals (user_id, name, occurred_at, note) VALUES ($1, 'Drugi obrok', '2026-11-02T10:00:00Z', 'Ostaje')", [owner]);
    const { rows: scoredFoods } = await db.query<{ id: string; name: string }>(
      `INSERT INTO foods (user_id, name, normalized_name, base_score, time_ranges) VALUES
       ($1, 'Pirinač', 'pirinač', 2, '[{"startHour":17,"endHour":20,"score":5}]'),
       ($1, 'Supa', 'supa', 4, '[]') RETURNING id, name`, [owner],
    );
    for (const food of scoredFoods) await db.query(
      "INSERT INTO meal_foods (meal_id, food_id, user_id, food_name_snapshot) VALUES ($1, $2, $3, $4)",
      [meal.id, food.id, owner, food.name],
    );
  });

  await page.goto("/meals");
  await page.getByRole("button", { name: "Svi datumi" }).click();
  const rows = visibleRows(page);
  const edit = page.getByRole("button", { name: "Izmeni obrok „Stari obrok“" });
  await expect(rows.last()).toContainText("3/5");
  await edit.click();
  const dialog = page.getByRole("dialog", { name: "Izmeni obrok" });
  const name = dialog.getByRole("combobox", { name: "Naziv obroka" });
  const type = dialog.getByLabel("Tip obroka");
  const time = dialog.getByLabel("Datum i vreme", { exact: true });
  const note = dialog.getByLabel("Napomena (opciono)");
  const save = dialog.getByRole("button", { name: "Sačuvaj obrok" });
  await expect(isMobile ? dialog.getByRole("heading") : name).toBeFocused();
  await expect(name).toHaveValue("Stari obrok");
  await expect(type).toHaveValue("");
  await expect(time).toHaveValue("2026-10-25T02:30");
  await expect(note).toHaveValue("Stara napomena");
  await expect(dialog.getByRole("button", { name: "Ukloni Pirinač" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Ukloni Supa" })).toBeVisible();
  await note.fill("Ispravljena napomena");
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("Obrok je sačuvan.");
  await expect(rows.last().locator("time")).toHaveAttribute("datetime", "2026-10-25T01:30:45.123Z");
  await expect(edit).toBeFocused();

  await edit.click();
  await expect(type).toHaveValue("");
  await time.fill("2026-11-03T18:30");
  await expect(type).toHaveValue("");
  await type.selectOption("snack");
  await time.fill("2026-11-04T18:30");
  await expect(type).toHaveValue("snack");
  await name.fill("Ispravljen obrok");
  await dialog.getByRole("button", { name: "Ukloni Supa" }).click();
  await dialog.getByLabel("Pretraži ili dodaj namirnicu").fill("Jabuka");
  await dialog.getByRole("button", { name: "Dodaj namirnicu" }).click();
  if (process.env.CAPTURE_UI) await page.screenshot({ path: testInfo.outputPath("meal-edit.png") });
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Izmeni obrok „Ispravljen obrok“" })).toBeFocused();
  await expect(rows.first()).toContainText("Ispravljen obrok");
  await expect(rows.first()).toContainText("5/5 · 1/2 ocenjenih");
  await expect(rows.first()).toContainText("Užina");
  await expect(rows.first()).toContainText("Jabuka");
  await expect(rows.first()).not.toContainText("Supa");
  await expect(rows.last()).toContainText("Drugi obrok");
  await expect(rows.last()).toContainText("Ostaje");
  await page.reload();
  await page.getByRole("button", { name: "Svi datumi" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first().locator("time")).toHaveAttribute("datetime", "2026-11-04T17:30:00.000Z");
  await expect(rows.first()).toContainText("Ispravljena napomena");
  await page.goto("/foods");
  await expect(page.getByText("Jabuka", { exact: true })).toBeVisible();
  await expect(page.getByText("Supa", { exact: true })).toBeVisible();
});

test("edits a symptom with discard confirmation, validation and retry after failure", async ({ page, context, isMobile }, testInfo) => {
  await page.setViewportSize({ width: isMobile ? 360 : 1440, height: 844 });
  await seedJournal(context, async (db, owner) => {
    await db.query(`INSERT INTO symptoms (user_id, name, started_at, severity, note) VALUES
      ($1, 'Stari simptom', $2, 7, 'Stara napomena'), ($1, 'Drugi simptom', '2026-11-02T10:00:00Z', NULL, 'Ostaje')`,
    [owner, repeatedInstant]);
  });
  await page.goto("/symptoms");
  await page.getByRole("button", { name: "Svi datumi" }).click();
  const rows = visibleRows(page);
  const edit = page.getByRole("button", { name: "Izmeni simptom „Stari simptom“" });
  const dialog = page.getByRole("dialog", { name: "Izmeni simptom" });
  const name = dialog.getByLabel("Naziv simptoma");
  const time = dialog.getByLabel("Datum i vreme početka", { exact: true });
  const severity = dialog.getByLabel("Jačina (opciono)");
  const note = dialog.getByLabel("Napomena (opciono)");
  const save = dialog.getByRole("button", { name: "Sačuvaj simptom" });
  await edit.click();
  await expect(isMobile ? dialog.getByRole("heading") : name).toBeFocused();
  await expect(name).toHaveValue("Stari simptom");
  await expect(time).toHaveValue("2026-10-25T02:30");
  await expect(severity).toHaveValue("7");
  await expect(note).toHaveValue("Stara napomena");
  await name.fill("Odbačeni nacrt");
  page.once("dialog", confirmation => confirmation.accept());
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  await edit.click();
  await expect(name).toHaveValue("Stari simptom");
  await name.fill(" ");
  await save.click();
  await expect(dialog.getByRole("alert")).toHaveText("Unesite naziv (do 200 znakova).");

  await name.fill("Ispravljen simptom");
  await time.fill("2026-11-04T18:30");
  await severity.fill("9");
  await note.fill("Ispravljena napomena");
  await page.route("**/symptoms", route => route.request().method() === "POST" ? route.abort() : route.continue());
  await save.click();
  await expect(dialog.getByRole("status")).toContainText("Simptom nije sačuvan");
  await expect(name).toHaveValue("Ispravljen simptom");
  await expect(time).toHaveValue("2026-11-04T18:30");
  await expect(note).toHaveValue("Ispravljena napomena");
  await expect(severity).toHaveValue("9");
  await page.unroute("**/symptoms");
  if (process.env.CAPTURE_UI) await page.screenshot({ path: testInfo.outputPath("symptom-edit.png") });
  await save.click();
  await expect(dialog).toHaveCount(0);
  await expect(rows.first()).toContainText("Ispravljen simptom");
  await expect(rows.first()).toContainText("9/10");
  await expect(rows.last()).toContainText("Drugi simptom");
  await expect(rows.last()).toContainText("Ostaje");
  await page.reload();
  await page.getByRole("button", { name: "Svi datumi" }).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText("Ispravljena napomena");
  await expect(rows.first().locator("time")).toHaveAttribute("datetime", "2026-11-04T17:30:00.000Z");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(isMobile ? 360 : 1440);
});
