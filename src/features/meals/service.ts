import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { requireOwner } from "../../lib/auth/require-owner";
import { getDb } from "../../lib/db";
import { foodGroups, foods, mealFoods, meals } from "../../lib/db/schema";
import type { MealRecord } from "./meal-types";
import { mealInputSchema, mealUpdateSchema } from "./schema";
import { lockFoodCatalog, upsertCatalogFoods } from "../foods/catalog-db";
import type { ScoringRules } from "../foods/scoring";

export async function readJournal() {
  const userId = await requireOwner();
  const db = getDb();
  const rows = await db.select({
    id: meals.id, name: meals.name, mealType: meals.mealType, note: meals.note, occurredAt: meals.occurredAt,
    food: mealFoods.foodNameSnapshot, foodId: mealFoods.foodId,
  }).from(meals).leftJoin(mealFoods, and(eq(mealFoods.mealId, meals.id), eq(mealFoods.userId, userId)))
    .where(eq(meals.userId, userId)).orderBy(desc(meals.occurredAt), desc(meals.createdAt), desc(meals.id), asc(mealFoods.foodNameSnapshot));
  const history: MealRecord[] = [];
  for (const row of rows) {
    let meal = history[history.length - 1];
    if (meal?.id !== row.id) {
      meal = { id: row.id, name: row.name, mealType: row.mealType, note: row.note, occurredAt: row.occurredAt.toISOString(), foods: [], foodIds: [] };
      history.push(meal);
    }
    if (row.food !== null && row.foodId !== null) { meal.foods.push(row.food); meal.foodIds.push(row.foodId); }
  }
  // Read rules after the links so even concurrently added catalog entries can be resolved.
  const catalogRows = await db.select({
    id: foods.id, name: foods.name, baseScore: foods.baseScore, timeRanges: foods.timeRanges,
    groupScore: foodGroups.baseScore, groupRanges: foodGroups.timeRanges,
  }).from(foods).leftJoin(foodGroups, and(eq(foods.groupId, foodGroups.id), eq(foodGroups.userId, userId)))
    .where(eq(foods.userId, userId)).orderBy(asc(foods.name));
  const rulesByFood: Record<string, ScoringRules> = {};
  const linkedIds = new Set(history.flatMap(meal => meal.foodIds));
  for (const food of catalogRows) {
    const baseScore = food.groupScore ?? food.baseScore;
    const timeRanges = food.groupRanges ?? food.timeRanges;
    if (linkedIds.has(food.id) && (baseScore !== null || timeRanges.length)) {
      rulesByFood[food.id] = { baseScore, timeRanges };
    }
  }
  return { catalog: catalogRows.map(({ id, name }) => ({ id, name })), history, rulesByFood };
}

type MealDb = Pick<ReturnType<typeof getDb>, "select" | "insert">;

async function resolveFoods(db: MealDb, userId: string, ids: string[], newFoods: string[]) {
  const owned = ids.length ? await db.select({ id: foods.id, name: foods.name }).from(foods)
    .where(and(eq(foods.userId, userId), inArray(foods.id, ids))) : [];
  if (owned.length !== ids.length) throw new Error("Invalid food selection");
  const added = await upsertCatalogFoods(db, userId, newFoods);
  return [...new Map([...owned, ...added].map(food => [food.id, food])).values()];
}

function linkFoods(db: MealDb, userId: string, mealId: string, selected: { id: string; name: string }[]) {
  return db.insert(mealFoods).values(selected.map(food => ({ userId, mealId, foodId: food.id, foodNameSnapshot: food.name })));
}

export async function saveMeal(input: unknown) {
  const userId = await requireOwner();
  const data = mealInputSchema.parse(input);
  return getDb().transaction(async tx => {
    const ids = [...new Set(data.foodIds)];
    // The foreign key on mealFoods also takes locks on existing catalog rows.
    if (ids.length || data.newFoods.length) await lockFoodCatalog(tx, userId);
    const selected = await resolveFoods(tx, userId, ids, data.newFoods);
    const [meal] = await tx.insert(meals).values({ userId, name: data.name, mealType: data.mealType, note: data.note, occurredAt: new Date(data.occurredAt) })
      .returning({ id: meals.id });
    if (selected.length) await linkFoods(tx, userId, meal.id, selected);
    return meal.id;
  });
}

export async function updateMeal(input: unknown) {
  const userId = await requireOwner();
  const { id, foodSelection, occurredAt, ...details } = mealUpdateSchema.parse(input);
  const match = and(eq(meals.id, id), eq(meals.userId, userId));
  const values = { ...details, occurredAt: occurredAt === undefined ? undefined : new Date(occurredAt), updatedAt: new Date() };
  const hasDetails = occurredAt !== undefined || Object.values(details).some(value => value !== undefined);

  // Scalar edits need neither the catalog lock nor a read of meal_foods.
  const db = getDb();
  if (!foodSelection) {
    const [meal] = hasDetails ? await db.update(meals).set(values).where(match).returning({ id: meals.id })
      : await db.select({ id: meals.id }).from(meals).where(match);
    if (!meal) throw new Error("Invalid meal selection");
    return;
  }

  await db.transaction(async tx => {
    await lockFoodCatalog(tx, userId);
    const [meal] = await tx.select({ id: meals.id }).from(meals).where(match).for("no key update");
    if (!meal) throw new Error("Invalid meal selection");

    const linkMatch = and(eq(mealFoods.mealId, id), eq(mealFoods.userId, userId));
    const links = await tx.select({ id: mealFoods.foodId }).from(mealFoods).where(linkMatch);
    const existing = new Set(links.map(link => link.id));
    const desired = new Set(foodSelection.foodIds);
    const selected = await resolveFoods(tx, userId, [...desired].filter(foodId => !existing.has(foodId)), foodSelection.newFoods);
    for (const food of selected) desired.add(food.id);

    const removed = [...existing].filter(foodId => !desired.has(foodId));
    const added = selected.filter(food => !existing.has(food.id));
    if (hasDetails || removed.length || added.length) await tx.update(meals).set(values).where(match);
    // Keep retained links intact, including their historical names.
    if (removed.length) await tx.delete(mealFoods).where(and(linkMatch, inArray(mealFoods.foodId, removed)));
    if (added.length) await linkFoods(tx, userId, id, added);
  });
}
