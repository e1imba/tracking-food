import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";

vi.mock("server-only", () => ({}));
vi.mock("../../src/lib/auth/require-user", () => ({ requireUser: vi.fn() }));
import { requireUser } from "../../src/lib/auth/require-user";
import { getDb } from "../../src/lib/db";
import { foods, mealFoods, meals, users } from "../../src/lib/db/schema";
import { readJournal, saveMeal, updateMeal } from "../../src/features/meals/service";

// Refuse implicit fallback to any configured application/production database.
if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test")) {
  throw new Error("Set TEST_DATABASE_URL to a disposable database ending in _test");
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const db = getDb();
const subjectA = `synthetic-a-${randomUUID()}`;
const subjectB = `synthetic-b-${randomUUID()}`;
function as(subject: string) {
  vi.mocked(requireUser).mockResolvedValue({ id: subject, email: "synthetic@example.test" });
}
const input = { mealType: "lunch", name: "Test obrok", occurredAt: "2026-10-25T02:30:00+02:00", foodIds: [], newFoods: [] };

beforeAll(async () => {
  as(subjectA);
  // Both reads start before the first persistent user exists.
  await Promise.all([readJournal(), readJournal()]);
  expect(await db.select().from(users).where(eq(users.googleSub, subjectA))).toHaveLength(1);
});
afterAll(async () => {
  for (const subject of [subjectA, subjectB]) {
    const [user] = await db.select().from(users).where(eq(users.googleSub, subject));
    if (!user) continue;
    await db.delete(meals).where(eq(meals.userId, user.id));
    await db.delete(foods).where(eq(foods.userId, user.id));
    await db.delete(users).where(eq(users.id, user.id));
  }
  await db.$client.end();
});

it("persists name-only meals, nullable notes, exact instants and descending history", async () => {
  as(subjectA);
  await saveMeal({ ...input, note: "   " });
  await saveMeal({ ...input, name: "Noviji", note: "  Sintetička\nnapomena <script>  ", occurredAt: "2026-10-26T08:30:00Z" });
  const { history, catalog } = await readJournal();
  expect(catalog).toEqual([]);
  expect(history.map((m) => m.name)).toEqual(["Noviji", "Test obrok"]);
  expect(history[0].note).toBe("Sintetička\nnapomena <script>");
  expect(history[1]).toMatchObject({ note: null, foods: [], occurredAt: "2026-10-25T00:30:00.000Z" });
});

it("normalizes per-owner catalog, reuses foods and preserves name snapshots", async () => {
  as(subjectA);
  await saveMeal({ ...input, newFoods: ["  Pirinač  ", "PIRINAČ", "Paradajz"] });
  let journal = await readJournal();
  expect(journal.catalog).toHaveLength(2);
  const rice = journal.catalog.find((f) => f.name.toLowerCase() === "pirinač")!;
  await saveMeal({ ...input, foodIds: [rice.id, rice.id], newFoods: ["pirinač"] });
  await db.update(foods).set({ name: "Promenjen naziv" }).where(eq(foods.id, rice.id));
  journal = await readJournal();
  expect(journal.catalog).toHaveLength(2);
  expect(journal.history.filter((m) => m.foods.includes(rice.name))).toHaveLength(2);
});

it("isolates two identities even with the same email and rejects foreign food IDs", async () => {
  as(subjectA);
  const foreign = (await readJournal()).catalog[0];
  as(subjectB);
  expect(await readJournal()).toEqual({ catalog: [], history: [], rulesByFood: {} });
  await expect(saveMeal({ ...input, foodIds: [foreign.id], newFoods: ["Ne sačuvaj"] })).rejects.toThrow();
  expect(await readJournal()).toEqual({ catalog: [], history: [], rulesByFood: {} });
  await saveMeal({ ...input, name: "Samo B", newFoods: [foreign.name] });
  const journalB = await readJournal();
  expect(journalB.history).toHaveLength(1);
  expect(journalB.catalog[0].id).not.toBe(foreign.id);
  as(subjectA);
  expect((await readJournal()).history.some((m) => m.name === "Samo B")).toBe(false);
  // The DB also forbids bypassing the service's owner check.
  const [userB] = await db.select().from(users).where(eq(users.googleSub, subjectB));
  await expect(db.insert(mealFoods).values({ mealId: journalB.history[0].id, userId: userB.id, foodId: foreign.id, foodNameSnapshot: "Invalid" })).rejects.toThrow();
});

it("rolls back new foods and the meal when the final link insert fails", async () => {
  as(subjectA);
  const id = await saveMeal({ ...input, newFoods: ["Zadržana namirnica"] });
  const before = await readJournal();
  // Fail after catalog insertion and the meal write, on this synthetic owner only.
  const [user] = await db.select().from(users).where(eq(users.googleSub, subjectA));
  await db.execute(sql.raw(`CREATE FUNCTION test_reject_meal_link() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.user_id = '${user.id}'::uuid THEN RAISE EXCEPTION 'synthetic failure'; END IF; RETURN NEW; END $$`));
  await db.execute(sql`CREATE TRIGGER test_reject_meal_link BEFORE INSERT ON meal_foods FOR EACH ROW EXECUTE FUNCTION test_reject_meal_link()`);
  try {
    await expect(saveMeal({ ...input, newFoods: ["Rollback namirnica"] })).rejects.toThrow();
    await expect(updateMeal({ id, name: "Rollback naziv",
      foodSelection: { foodIds: [], newFoods: ["Rollback namirnica"] } })).rejects.toThrow();
    expect(await readJournal()).toEqual(before);
    expect(await db.select().from(foods).where(and(eq(foods.userId, user.id), eq(foods.normalizedName, "rollback namirnica")))).toEqual([]);
  } finally {
    await db.execute(sql`DROP TRIGGER test_reject_meal_link ON meal_foods`);
    await db.execute(sql`DROP FUNCTION test_reject_meal_link()`);
  }
});

it("concurrent catalog additions resolve to one owner and one food", async () => {
  as(subjectB);
  await Promise.all([saveMeal({ ...input, newFoods: ["Concurrent food"] }), saveMeal({ ...input, newFoods: ["Concurrent food"] })]);
  expect((await db.select().from(users).where(eq(users.googleSub, subjectB)))).toHaveLength(1);
  expect((await readJournal()).catalog.filter((f) => f.name === "Concurrent food")).toHaveLength(1);
});

it("fails closed before reading or writing without a session", async () => {
  vi.mocked(requireUser).mockRejectedValue(new Error("redirect login"));
  await expect(readJournal()).rejects.toThrow("redirect login");
  await expect(saveMeal(input)).rejects.toThrow("redirect login");
  await expect(updateMeal({ id: randomUUID(), name: "Izmena" })).rejects.toThrow("redirect login");
});

it("edits one owned meal, keeps retained snapshots and avoids rewriting history or the catalog", async () => {
  as(subjectA);
  const id = await saveMeal({ ...input, newFoods: ["Stari naziv za izmenu", "Uklonjena namirnica"] });
  const otherId = await saveMeal({ ...input, newFoods: ["Stari naziv za izmenu"] });
  const before = await readJournal();
  const retained = before.catalog.find(food => food.name === "Stari naziv za izmenu")!;
  await db.update(foods).set({ name: "Novi naziv u katalogu", baseScore: 4 }).where(eq(foods.id, retained.id));
  const [beforeFood] = await db.select().from(foods).where(eq(foods.id, retained.id));
  await updateMeal({ id, name: "Izmenjeni obrok", mealType: "snack", note: "  Nova napomena ",
    occurredAt: "2026-12-02T19:30:00Z", foodSelection: { foodIds: [retained.id], newFoods: ["STARI NAZIV ZA IZMENU", "Nova namirnica"] } });
  const after = await readJournal();
  expect(after.history[0]).toMatchObject({ id, name: "Izmenjeni obrok", mealType: "snack", note: "Nova napomena",
    occurredAt: "2026-12-02T19:30:00.000Z", foods: ["Nova namirnica", retained.name] });
  expect(after.history.find(meal => meal.id === otherId)).toEqual(before.history.find(meal => meal.id === otherId));
  expect(after.catalog).toContainEqual(expect.objectContaining({ name: "Uklonjena namirnica" }));
  expect(await db.select().from(foods).where(eq(foods.id, retained.id))).toEqual([beforeFood]);

  as(subjectB);
  const foreign = (await readJournal()).catalog[0];
  const foodSelection = { foodIds: [foreign.id], newFoods: ["Nedozvoljena namirnica"] };
  await expect(updateMeal({ id, name: "Tuđi obrok", foodSelection })).rejects.toThrow();
  await expect(updateMeal({ id, name: "Tuđi obrok" })).rejects.toThrow();
  await expect(updateMeal({ id: randomUUID(), name: "Nedostaje" })).rejects.toThrow();
  as(subjectA);
  await expect(updateMeal({ id, foodSelection })).rejects.toThrow();
  await expect(updateMeal({ id, mealType: null })).rejects.toThrow();
  expect(await readJournal()).toEqual(after);
});

it("keeps legacy type and the second repeated-hour instant at PostgreSQL precision", async () => {
  as(subjectA);
  const [user] = await db.select().from(users).where(eq(users.googleSub, subjectA));
  const occurredAt = "2026-10-25T01:30:45.123456Z";
  const [meal] = await db.insert(meals).values({ userId: user.id, name: "Stari obrok", note: "Zadrži",
    occurredAt: sql`${occurredAt}::timestamptz` }).returning({ id: meals.id });
  await updateMeal({ id: meal.id, name: "Ispravljen stari obrok", mealType: undefined, occurredAt: undefined, note: undefined });
  const [saved] = await db.select({ type: meals.mealType, name: meals.name, note: meals.note,
    sameInstant: sql<boolean>`${meals.occurredAt} = ${occurredAt}::timestamptz` }).from(meals).where(eq(meals.id, meal.id));
  expect(saved).toEqual({ type: null, name: "Ispravljen stari obrok", note: "Zadrži", sameInstant: true });
});

it("rejects invalid or missing new meal types without writes; DB allows legacy null only", async () => {
  as(subjectA);
  const before = await readJournal();
  for (const mealType of [null, undefined, "custom"]) {
    await expect(saveMeal({ ...input, mealType })).rejects.toThrow();
  }
  expect(await readJournal()).toEqual(before);
  const [user] = await db.select().from(users).where(eq(users.googleSub, subjectA));
  await expect(db.execute(sql`INSERT INTO meals (user_id, name, occurred_at, meal_type) VALUES (${user.id}, 'Invalid synthetic', now(), 'custom')`)).rejects.toThrow();
  const [legacy] = await db.insert(meals).values({ userId: user.id, name: "Legacy synthetic", occurredAt: new Date() }).returning();
  expect((await readJournal()).history.find(m => m.id === legacy.id)?.mealType).toBeNull();
});

it("suggests the latest eaten full name with owned food IDs and stable timestamp ties", async () => {
  const { latestMealSuggestions } = await import("../../src/features/meals/suggestions");
  as(subjectA);
  const latest = await saveMeal({ ...input, name: "Sendvič", occurredAt: "2026-11-15T12:00:00Z", newFoods: ["Kečap"] });
  // Entered later, eaten earlier: it must not win.
  await saveMeal({ ...input, name: "  ＳENDVIČ ", occurredAt: "2026-11-14T12:00:00Z", newFoods: ["Pavlaka"] });
  const empty = await saveMeal({ ...input, name: "Sendvič bez namirnica", occurredAt: "2026-11-15T12:00:00Z" });
  let journal = await readJournal();
  const suggestion = latestMealSuggestions(journal.history).find(m => m.name === "Sendvič")!;
  expect(suggestion.id).toBe(latest);
  expect(suggestion.foodIds).toEqual([journal.catalog.find(f => f.name === "Kečap")!.id]);
  expect(latestMealSuggestions(journal.history).find(m => m.id === empty)?.foodIds).toEqual([]);
  const before = journal.history.find(m => m.id === latest);
  await saveMeal({ ...input, name: suggestion.name, foodIds: suggestion.foodIds, occurredAt: "2026-11-16T12:00:00Z", mealType: "snack" });
  journal = await readJournal();
  expect(journal.history.find(m => m.id === latest)).toEqual(before);
  expect(journal.history.find(m => m.occurredAt === "2026-11-16T12:00:00.000Z")?.mealType).toBe("snack");
  const tieA = await saveMeal({ ...input, name: "Tie", occurredAt: "2026-11-17T12:00:00Z", newFoods: ["Kečap"] });
  const tieB = await saveMeal({ ...input, name: "Tie", occurredAt: "2026-11-17T12:00:00Z" });
  await db.update(meals).set({ createdAt: new Date("2026-11-18T00:00:00Z") }).where(eq(meals.id, tieA));
  await db.update(meals).set({ createdAt: new Date("2026-11-17T23:00:00Z") }).where(eq(meals.id, tieB));
  expect(latestMealSuggestions((await readJournal()).history).find(m => m.name === "Tie")?.id).toBe(tieA);
  await db.update(meals).set({ createdAt: new Date("2026-11-18T00:00:00Z") }).where(eq(meals.id, tieB));
  expect(latestMealSuggestions((await readJournal()).history).find(m => m.name === "Tie")?.id).toBe([tieA, tieB].sort().reverse()[0]);
  as(subjectB);
  expect(latestMealSuggestions((await readJournal()).history).some(m => m.name === "Sendvič")).toBe(false);
});
