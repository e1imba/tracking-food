import { z } from "zod";
import { MEAL_TYPES, type MealType } from "./meal-types";

export const mealTypeSchema = z.enum(Object.keys(MEAL_TYPES) as [MealType, ...MealType[]]);

export const nameSchema = z.string().trim().min(1).max(200);
export const journalNoteSchema = z.string().max(5000).transform(value => value.trim() || null);
export function normalizeFoodName(name: string) {
  return name.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}
const mealDetailsSchema = z.object({
  name: nameSchema,
  mealType: mealTypeSchema,
  note: journalNoteSchema,
  occurredAt: z.iso.datetime({ offset: true }),
});
const foodSelectionFields = {
  foodIds: z.array(z.uuid()).max(100),
  newFoods: z.array(nameSchema).max(100),
};
const withinFoodLimit = (value: { foodIds: string[]; newFoods: string[] }) =>
  value.foodIds.length + value.newFoods.length <= 100;
const foodSelectionSchema = z.object(foodSelectionFields).refine(withinFoodLimit);
export const mealInputSchema = mealDetailsSchema.extend({
  ...foodSelectionFields,
  note: journalNoteSchema.optional().transform(value => value ?? null),
}).refine(withinFoodLimit);
export const mealUpdateSchema = mealDetailsSchema.partial().extend({
  id: z.uuid(),
  foodSelection: foodSelectionSchema.optional(),
});

export const mealFormSchema = z.object({
  name: nameSchema,
  mealType: mealTypeSchema.or(z.literal("")),
  note: z.string().max(5000),
  localTime: z.string().min(1),
});
export type MealFormValues = z.infer<typeof mealFormSchema>;

export function localDateTime(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function localTimeToInstant(value: string) {
  const date = new Date(value);
  // Reject invalid calendar dates and nonexistent local times during a DST jump.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value) || !Number.isFinite(date.getTime()) || localDateTime(date) !== value) {
    throw new Error("Proverite datum i vreme (uključujući promenu računanja vremena).");
  }
  return date.toISOString();
}
