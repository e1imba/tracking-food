import { z } from "zod";
import { journalNoteSchema, nameSchema } from "../meals/schema";

const severitySchema = z.number().int().min(1).max(10).nullable();
const symptomDetailsSchema = z.object({
  name: nameSchema,
  startedAt: z.iso.datetime({ offset: true }),
  severity: severitySchema,
  note: journalNoteSchema,
});
export const symptomInputSchema = symptomDetailsSchema.extend({
  severity: severitySchema.optional().transform(value => value ?? null),
  note: journalNoteSchema.optional().transform(value => value ?? null),
});
export const symptomUpdateSchema = symptomDetailsSchema.partial().extend({ id: z.uuid() });
export const symptomFormSchema = z.object({
  name: nameSchema,
  localTime: z.string().min(1),
  severity: z.string().refine(value => value === "" || /^(?:[1-9]|10)$/.test(value)),
  note: z.string().max(5000),
});
export type SymptomFormValues = z.infer<typeof symptomFormSchema>;

export type SymptomRecord = { id: string; name: string; severity: number | null; note: string | null; startedAt: string; endedAt: string | null };
