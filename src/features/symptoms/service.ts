import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { requireOwner } from "../../lib/auth/require-owner";
import { getDb } from "../../lib/db";
import { symptoms } from "../../lib/db/schema";
import { symptomInputSchema, symptomUpdateSchema } from "./schema";

export async function readSymptoms() {
  const userId = await requireOwner();
  const rows = await getDb().select({ id: symptoms.id, name: symptoms.name,
    startedAt: symptoms.startedAt, endedAt: symptoms.endedAt, severity: symptoms.severity, note: symptoms.note,
  }).from(symptoms).where(eq(symptoms.userId, userId))
    .orderBy(desc(symptoms.startedAt), desc(symptoms.createdAt), desc(symptoms.id));
  return rows.map(row => ({ ...row, startedAt: row.startedAt.toISOString(), endedAt: row.endedAt?.toISOString() ?? null }));
}

export async function saveSymptom(input: unknown) {
  const userId = await requireOwner();
  const data = symptomInputSchema.parse(input);
  const [symptom] = await getDb().insert(symptoms).values({
    userId, name: data.name, startedAt: new Date(data.startedAt),
    severity: data.severity, note: data.note,
  }).returning({ id: symptoms.id });
  return symptom.id;
}

export async function updateSymptom(input: unknown) {
  const userId = await requireOwner();
  const { id, startedAt, ...details } = symptomUpdateSchema.parse(input);
  const db = getDb();
  const match = and(eq(symptoms.id, id), eq(symptoms.userId, userId));
  const [symptom] = startedAt !== undefined || Object.values(details).some(value => value !== undefined)
    ? await db.update(symptoms).set({ ...details, startedAt: startedAt === undefined ? undefined : new Date(startedAt), updatedAt: new Date() })
      .where(match).returning({ id: symptoms.id })
    : await db.select({ id: symptoms.id }).from(symptoms).where(match);
  if (!symptom) throw new Error("Invalid symptom selection");
}
