"use server";

import { revalidatePath } from "next/cache";
import { dietDescriptionSchema } from "../../features/diet/schema";
import { saveDietDescription } from "../../features/diet/service";
import { requireUser } from "../../lib/auth/require-user";

export async function saveDiet(input: unknown): Promise<{ ok: boolean; message: string }> {
  await requireUser();
  const description = dietDescriptionSchema.safeParse(input);
  if (!description.success) {
    return { ok: false, message: "Smernice ishrane mogu imati do 5000 znakova." };
  }

  let changed: boolean;
  try {
    changed = await saveDietDescription(description.data);
  } catch {
    return { ok: false, message: "Izmene nisu sačuvane. Pokušajte ponovo." };
  }
  if (changed) revalidatePath("/diet");
  return { ok: true, message: description.data ? "Smernice ishrane su sačuvane." : "Smernice ishrane su uklonjene." };
}
