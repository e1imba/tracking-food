import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "../../lib/db";
import { foods, users } from "../../lib/db/schema";
import { normalizeFoodName } from "../meals/schema";

type Database = ReturnType<typeof getDb>;

// Serialize multi-food writes for the same owner before taking any food row locks.
export async function lockFoodCatalog(db: Pick<Database, "select">, userId: string) {
  await db.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("no key update");
}

export async function upsertCatalogFoods(db: Pick<Database, "insert" | "select">, userId: string, names: string[]) {
  if (!names.length) return [];
  const byName = new Map(names.map(name => [normalizeFoodName(name), name]));
  const columns = { id: foods.id, name: foods.name, normalizedName: foods.normalizedName };
  const additions = await db.insert(foods).values([...byName].map(([normalizedName, name]) => ({ userId, name, normalizedName })))
    .onConflictDoNothing({ target: [foods.userId, foods.normalizedName] }).returning(columns);
  const addedNames = new Set(additions.map(food => food.normalizedName));
  const conflicts = [...byName.keys()].filter(name => !addedNames.has(name));
  if (!conflicts.length) return additions;
  // Read the committed conflicting rows without rewriting their catalog data.
  const existing = await db.select(columns).from(foods)
    .where(and(eq(foods.userId, userId), inArray(foods.normalizedName, conflicts)));
  if (existing.length !== conflicts.length) throw new Error("Invalid food selection");
  return [...additions, ...existing];
}
