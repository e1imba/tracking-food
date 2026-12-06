import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, expect, it, vi } from "vitest";
import { readDietDescription, saveDietDescription } from "../../src/features/diet/service";
import { requireUser } from "../../src/lib/auth/require-user";
import { getDb } from "../../src/lib/db";
import { dietPlans, users } from "../../src/lib/db/schema";

vi.mock("server-only", () => ({}));
vi.mock("../../src/lib/auth/require-user", () => ({ requireUser: vi.fn() }));

if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test")) {
  throw new Error("Set TEST_DATABASE_URL to a disposable database ending in _test");
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const db = getDb();
const subjects = new Set<string>();

function signIn(subject = randomUUID()) {
  subjects.add(subject);
  vi.mocked(requireUser).mockResolvedValue({ id: subject, email: "synthetic@example.test" });
  return subject;
}

async function ownerPlan(subject: string) {
  return db.select({ plan: dietPlans }).from(dietPlans).innerJoin(users, eq(dietPlans.userId, users.id))
    .where(eq(users.googleSub, subject));
}

afterAll(async () => {
  for (const subject of subjects) {
    const [owner] = await db.select({ id: users.id }).from(users).where(eq(users.googleSub, subject));
    if (!owner) continue;
    await db.delete(dietPlans).where(eq(dietPlans.userId, owner.id));
    await db.delete(users).where(eq(users.id, owner.id));
  }
  await db.$client.end();
});

it("creates, updates and clears only the verified owner's plan", async () => {
  const first = signIn();
  expect(await readDietDescription()).toBe("");
  expect(await saveDietDescription("")).toBe(false);
  expect(await ownerPlan(first)).toEqual([]);
  expect(await saveDietDescription("Povrće\nKuvano na pari")).toBe(true);
  const [{ plan: original }] = await ownerPlan(first);

  const second = signIn();
  expect(await readDietDescription()).toBe("");
  expect(await saveDietDescription("Drugi plan")).toBe(true);
  const otherPlan = await ownerPlan(second);

  signIn(first);
  const previousUpdate = new Date("2000-01-01T00:00:00Z");
  await db.update(dietPlans).set({ updatedAt: previousUpdate }).where(eq(dietPlans.id, original.id));
  expect(await saveDietDescription("Povrće\nKuvano na pari")).toBe(false);
  expect(await ownerPlan(first)).toEqual([{ plan: { ...original, updatedAt: previousUpdate } }]);

  expect(await saveDietDescription("Ručak\nPečeno povrće")).toBe(true);
  const [{ plan: updated }] = await ownerPlan(first);
  expect(updated).toMatchObject({ id: original.id, createdAt: original.createdAt, description: "Ručak\nPečeno povrće" });
  expect(updated.updatedAt.getTime()).toBeGreaterThan(previousUpdate.getTime());
  expect(await saveDietDescription("")).toBe(true);
  expect(await ownerPlan(first)).toEqual([]);
  expect(await ownerPlan(second)).toEqual(otherPlan);
  signIn(second);
  expect(await readDietDescription()).toBe("Drugi plan");
});

it("atomically keeps one row when initial saves race", async () => {
  const subject = signIn();
  const descriptions = ["Prvi sintetički opis", "Drugi sintetički opis"];
  expect(await Promise.all(descriptions.map(saveDietDescription))).toEqual([true, true]);
  const rows = await ownerPlan(subject);
  expect(rows).toHaveLength(1);
  expect(descriptions).toContain(rows[0].plan.description);
});
