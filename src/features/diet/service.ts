import "server-only";
import { eq, ne, sql } from "drizzle-orm";
import { requireOwner } from "../../lib/auth/require-owner";
import { getDb } from "../../lib/db";
import { dietPlans } from "../../lib/db/schema";

export async function readDietDescription() {
  return readDietDescriptionForOwner(await requireOwner());
}

export async function readDietDescriptionForOwner(userId: string) {
  const [plan] = await getDb().select({ description: dietPlans.description })
    .from(dietPlans).where(eq(dietPlans.userId, userId));
  return plan?.description ?? "";
}

export async function saveDietDescription(description: string) {
  const userId = await requireOwner();
  const db = getDb();
  if (!description) {
    const deleted = await db.delete(dietPlans).where(eq(dietPlans.userId, userId))
      .returning({ id: dietPlans.id });
    return deleted.length > 0;
  }

  const saved = await db.insert(dietPlans).values({ userId, description }).onConflictDoUpdate({
    target: dietPlans.userId,
    set: { description, updatedAt: sql`now()` },
    setWhere: ne(dietPlans.description, description),
  }).returning({ id: dietPlans.id });
  return saved.length > 0;
}
