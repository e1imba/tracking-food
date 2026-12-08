import { randomUUID } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { encode } from "next-auth/jwt";
import { Client } from "pg";
import { AUTH_TEST_COOKIE, AUTH_TEST_ORIGIN, AUTH_TEST_SECRET } from "../auth-test-env";

const dstDay = "2026-10-25";
test.use({ locale: "sr-Latn-RS" });

const journalNow = "2026-10-25T16:30:00Z";

const rows = (page: Page) => page.locator(".mobile-history article:visible, .desktop-history tbody tr:visible");
const calendar = (page: Page) => page.getByLabel("Izaberi datum");
const range = (page: Page, label: string) => page.getByRole("group", { name: label });

async function seed(context: BrowserContext, subject = `synthetic-mobile-journal-${randomUUID()}`, capture = false) {
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  try {
    const { rows: [user] } = await db.query("INSERT INTO users (google_sub) VALUES ($1) ON CONFLICT (google_sub) DO UPDATE SET google_sub = EXCLUDED.google_sub RETURNING id", [subject]);
    const owner = user.id;
    await db.query(`INSERT INTO meals (user_id, name, meal_type, occurred_at, note) VALUES
      ($1, 'Čaj od nane', 'drink', '2026-10-25T01:30:00Z', 'Bez šećera'),
      ($1, 'Kolač od jabuke', 'sweet', '2026-10-25T00:30:00Z', 'Sa cimetom'),
      ($1, 'Ovsena kaša', 'breakfast', '2026-10-24T22:05:00Z', NULL),
      ($1, 'Stari unos', NULL, '2026-10-24T21:55:00Z', NULL)`, [owner]);
    await db.query(`INSERT INTO symptoms (user_id, name, started_at, ended_at, severity, note) VALUES
      ($1, 'Glavobolja', '2026-10-25T08:30:00Z', NULL, 4, 'Blaga nelagodnost'),
      ($1, 'Umor', '2026-10-24T22:05:00Z', '2026-10-25T03:00:00Z', 2, NULL),
      ($1, 'Mučnina', '2026-10-24T21:55:00Z', NULL, 3, NULL)`, [owner]);
    if (capture) {
      const { rows: foods } = await db.query(`INSERT INTO foods (user_id, name, normalized_name, base_score) VALUES
        ($1, 'Jabuka', 'jabuka', 4), ($1, 'Cimet', 'cimet', 3), ($1, 'Ovsene pahuljice', 'ovsene pahuljice', NULL)
        ON CONFLICT (user_id, normalized_name) DO UPDATE SET base_score = EXCLUDED.base_score RETURNING id, name`, [owner]);
      for (const food of foods) {
        await db.query(`INSERT INTO meal_foods (meal_id, food_id, user_id, food_name_snapshot)
          SELECT id, $2, $1, $3 FROM meals WHERE user_id = $1 AND name = 'Kolač od jabuke' ON CONFLICT DO NOTHING`, [owner, food.id, food.name]);
      }
      await db.query(`INSERT INTO meals (user_id, name, meal_type, occurred_at, note) VALUES
        ($1, 'Povrće sa pirinčem', 'lunch', '2026-10-25T11:30:00Z', 'Pečeno povrće'),
        ($1, 'Tost sa sirom', 'breakfast', '2026-10-25T06:10:00Z', NULL),
        ($1, 'Jogurt i kruška', 'snack', '2026-10-25T14:00:00Z', NULL),
        ($1, 'Supa od bundeve', 'dinner', '2026-10-25T15:30:00Z', 'Sa semenkama bundeve')`, [owner]);
      const apple = foods.find(food => food.name === "Jabuka")!;
      await db.query(`INSERT INTO meal_foods (meal_id, food_id, user_id, food_name_snapshot)
        SELECT id, $2, $1, $3 FROM meals WHERE user_id = $1 AND name = 'Jogurt i kruška'`, [owner, apple.id, apple.name]);
      await db.query(`INSERT INTO diet_plans (user_id, description) VALUES
        ($1, 'Uz ručak dodati porciju povrća.\nVodu piti redovno tokom dana.')
        ON CONFLICT (user_id) DO NOTHING`, [owner]);
    }
  } finally {
    await db.end();
  }
  await context.addCookies([{ name: AUTH_TEST_COOKIE, url: AUTH_TEST_ORIGIN, value: await encode({
    secret: AUTH_TEST_SECRET, salt: AUTH_TEST_COOKIE, token: { sub: subject, email: "dnevnik@example.test" },
  }) }]);
}

test("week browsing preserves the list, local dates combine with types and saves explain hidden entries", async ({ page, context }) => {
  await seed(context);
  await page.clock.setFixedTime(new Date(journalNow));
  await page.goto("/meals");
  const filter = page.getByLabel("Tip u istoriji");
  await expect(calendar(page)).toHaveValue(dstDay);
  await expect(rows(page)).toHaveCount(3);
  await expect(rows(page).first()).toContainText("Čaj od nane");
  await expect(rows(page).nth(1)).toContainText("Kolač od jabuke");
  let reads = 0;
  page.on("request", request => {
    if (new URL(request.url()).pathname === "/meals" && request.method() === "GET") reads++;
  });
  await page.getByRole("button", { name: "Prethodna nedelja" }).click();
  await expect(rows(page)).toHaveCount(3);
  await expect(range(page, "Datumi dnevnika").locator(".date-tile[aria-pressed=true]")).toHaveCount(0);
  await page.getByRole("button", { name: "Sledeća nedelja" }).click();
  await expect(range(page, "Datumi dnevnika").locator(".date-tile[aria-pressed=true]")).toContainText("25");
  await filter.selectOption("drink");
  await expect(rows(page)).toHaveCount(1);
  await calendar(page).fill("2026-10-24");
  await expect(page.getByRole("heading", { name: "Nema obroka za ovaj izbor" })).toBeVisible();
  await filter.selectOption("legacy");
  await expect(rows(page)).toContainText("Stari unos");
  await page.getByRole("button", { name: "Svi datumi" }).click();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Resetuj filtere" }).click();
  await expect(rows(page)).toHaveCount(4);
  expect(reads).toBe(0);

  await calendar(page).fill("2026-10-24");
  await filter.selectOption("drink");
  await page.getByRole("button", { name: "Dodaj obrok", exact: true }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByLabel("Datum i vreme", { exact: true })).toHaveValue("2026-10-25T17:30");
  await form.getByLabel("Naziv obroka").fill("Pečena jabuka");
  await form.getByLabel("Tip obroka").selectOption("sweet");
  await form.getByRole("button", { name: "Sačuvaj obrok" }).click();
  await expect(page.getByRole("status")).toContainText("Aktivni filter skriva sačuvani unos.");
  await expect(calendar(page)).toHaveValue(dstDay);
  await expect(filter).toHaveValue("drink");
  await page.getByRole("button", { name: "Resetuj filtere" }).click();
  await expect(rows(page).first()).toContainText("Pečena jabuka");
  await page.getByRole("button", { name: "Izmeni obrok „Pečena jabuka“" }).click();
  await form.getByLabel("Tip obroka").selectOption("drink");
  await form.getByRole("button", { name: "Sačuvaj obrok" }).click();
  await expect(rows(page).first()).toContainText("Piće");
  await expect(calendar(page)).toHaveValue(dstDay);
});

test("symptom name and existing end status combine with date across midnight", async ({ page, context }) => {
  await seed(context);
  await page.clock.install({ time: new Date("2026-10-24T21:59:57Z") });
  await page.clock.pauseAt(new Date("2026-10-24T21:59:59Z"));
  await page.goto("/symptoms");
  await expect(calendar(page)).toHaveValue("2026-10-24");
  await expect(rows(page)).toContainText("Mučnina");
  await page.clock.fastForward(1200);
  await page.clock.resume();
  await expect(calendar(page)).toHaveValue(dstDay);
  await expect(rows(page)).toHaveCount(2);
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("ended");
  await expect(rows(page)).toContainText("Umor");
  const search = page.getByRole("searchbox", { name: "Pretraži simptome" });
  await search.fill("Glav");
  await expect(page.getByRole("heading", { name: "Nema simptoma za ovaj izbor" })).toBeVisible();
  await page.getByRole("combobox", { name: "Status", exact: true }).selectOption("active");
  await expect(rows(page)).toContainText("Glavobolja");
  await page.getByRole("button", { name: "Resetuj filtere" }).click();
  await expect(rows(page)).toHaveCount(2);
});

test("theme follows the OS initially and survives reload, app navigation and reopening", async ({ page, context, isMobile }) => {
  await seed(context);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/meals");
  const root = page.locator("html");
  const theme = page.getByRole("combobox", { name: "Tema" });
  const profile = page.getByRole("button", { name: "Profil" });
  await expect(root).toHaveCSS("color-scheme", "light dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(16, 19, 27)");
  if (isMobile) await profile.click();
  await theme.selectOption("light");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(243, 245, 249)");
  await page.reload({ waitUntil: "commit" });
  await expect(root).toHaveAttribute("data-theme", "light");
  const nav = page.getByRole("navigation", { name: "Glavna navigacija" });
  await nav.getByRole("link", { name: "Dijeta" }).click();
  await expect(nav.getByRole("link", { name: "Dijeta" })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".quick-add")).toHaveCount(0);
  const reopened = await context.newPage();
  await reopened.goto("/diet");
  await expect(reopened.locator("html")).toHaveAttribute("data-theme", "light");
  await reopened.close();
  if (isMobile) await profile.click();
  await expect(theme).toHaveValue("light");
  await theme.selectOption("system");
  await expect(root).not.toHaveAttribute("data-theme");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(16, 19, 27)");
  await page.emulateMedia({ colorScheme: "light" });
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(243, 245, 249)");
});

test("light and dark fit the target viewports and respect a higher contrast preference", async ({ page, context }) => {
  await seed(context);
  await page.clock.setFixedTime(new Date(journalNow));
  await page.goto("/meals");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    for (const [width, height] of [[360, 844], [390, 844], [768, 900], [1440, 900], [844, 390]]) {
      await page.setViewportSize({ width, height });
      const navigation = page.getByRole("navigation", { name: "Glavna navigacija" });
      await expect(navigation.getByRole("link")).toHaveCount(4);
      for (const link of await navigation.getByRole("link").all()) {
        const box = (await link.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await page.getByRole("button", { name: "Dodaj obrok", exact: true }).click();
      const modal = page.getByRole("dialog");
      await expect(modal.getByRole("button", { name: "Sačuvaj obrok" })).toBeInViewport();
      expect(await modal.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(width);
      await page.keyboard.press("Escape");
      await expect(modal).toHaveCount(0);
    }
  }
  const glass = page.locator(".glass:visible");
  await expect(glass).toHaveCSS("backdrop-filter", "blur(18px) saturate(1.15)");
  await page.emulateMedia({ contrast: "more" });
  await expect(glass).toHaveCSS("backdrop-filter", "none");
});

test("floating actions and form controls clear emulated safe areas", async ({ page, context }) => {
  await seed(context);
  await page.setViewportSize({ width: 390, height: 844 });
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 28, bottom: 34, left: 12, right: 12 } });
  await page.goto("/meals");
  const add = page.getByRole("button", { name: "Dodaj obrok", exact: true });
  for (const surface of [add, page.locator(".mobile-navigation")]) {
    const box = (await surface.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(844 - 34 - 12);
  }
  await add.click();
  const close = page.getByRole("button", { name: "Zatvori unos" });
  const save = page.getByRole("button", { name: "Sačuvaj obrok" });
  expect((await close.boundingBox())!.y).toBeGreaterThanOrEqual(28);
  expect((await save.boundingBox())!.y).toBeGreaterThanOrEqual(28);
  const pane = page.locator(".entry-dialog .form-scroll");
  await expect(pane).toHaveCSS("padding-bottom", "34px");
});

test("captures the rendered issue 33 screens with synthetic data", async ({ page, context, browser }, testInfo) => {
  test.skip(!process.env.CAPTURE_UI_ISSUE33 || testInfo.project.name !== "desktop-chromium", "Optional visual evidence");
  await seed(context, process.env.TEST_AI_GOOGLE_SUB, true);
  await page.clock.setFixedTime(new Date(journalNow));
  const capture = (name: string) => page.screenshot({ path: `docs/screenshots/issue-33/${name}.png` });
  for (const [layout, width] of [["mobile", 390], ["desktop", 1440]] as const) {
    await page.setViewportSize({ width, height: 880 });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await page.goto("/meals");
      await expect(rows(page).filter({ hasText: "Supa od bundeve" })).toBeVisible();
      await capture(`${layout}-meals-${colorScheme}`);
      await page.getByRole("button", { name: "Dodaj obrok", exact: true }).click();
      const modal = page.getByRole("dialog");
      await modal.getByLabel("Naziv obroka").fill("Domaći doručak");
      await modal.getByLabel("Tip obroka").selectOption("breakfast");
      const foods = modal.getByRole("combobox", { name: "Pretraži ili dodaj namirnicu" });
      await foods.fill("Ovsene");
      await foods.press("ArrowDown");
      await foods.press("Enter");
      await modal.getByLabel("Napomena (opciono)").fill("Sa jabukom i cimetom");
      await modal.locator("h2").focus();
      await modal.locator(".form-scroll").evaluate(element => { element.scrollTop = 0; });
      await capture(`${layout}-form-${colorScheme}`);
    }
  }
  await page.setViewportSize({ width: 390, height: 720 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/meals");
  await expect(rows(page)).not.toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 100));
  await capture("mobile-glass-scroll");
  for (const [path, title] of [["symptoms", "Simptomi"], ["foods", "Namirnice"], ["diet", "Dijeta"]]) {
    await page.goto(`/${path}`);
    await expect(page.getByRole("heading", { name: title, level: 1 })).toBeVisible();
    await capture(`mobile-${path}`);
  }
  const guest = await browser.newPage({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
  await guest.goto(AUTH_TEST_ORIGIN + "/login");
  await guest.screenshot({ path: "docs/screenshots/issue-33/mobile-login.png" });
  await guest.close();
});
