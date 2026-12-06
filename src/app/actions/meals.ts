"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "../../lib/auth/require-user";
import { saveMeal, updateMeal } from "../../features/meals/service";

export async function createMeal(input: unknown): Promise<{ ok: boolean; message: string }> {
  return commitMeal(() => saveMeal(input));
}

export async function editMeal(input: unknown): Promise<{ ok: boolean; message: string }> {
  return commitMeal(() => updateMeal(input));
}

async function commitMeal(save: () => Promise<unknown>) {
  // Redirect outside catch so expired sessions return to login.
  await requireUser();
  try {
    await save();
  } catch {
    // Never expose database errors or journal contents to logs or the response.
    return { ok: false, message: "Obrok nije sačuvan. Proverite unos i pokušajte ponovo." };
  }
  revalidatePath("/meals");
  revalidatePath("/foods");
  return { ok: true, message: "Obrok je sačuvan." };
}
