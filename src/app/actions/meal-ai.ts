"use server";

import { previewAiDiet, suggestMeal } from "../../features/meals/ai-service";
import { requireUser } from "../../lib/auth/require-user";

export async function readMealAiDiet() {
  const user = await requireUser();
  try {
    return await previewAiDiet(user.id);
  } catch {
    return { ok: false as const, message: "Plan ishrane nije učitan. Pokušajte ponovo." };
  }
}

export async function requestMealSuggestion(input: unknown) {
  const user = await requireUser();
  try {
    return await suggestMeal(user.id, input);
  } catch {
    return { ok: false as const, message: "AI predlog trenutno nije dostupan. Pokušajte ponovo." };
  }
}
