"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "../../lib/auth/require-user";
import { saveSymptom, updateSymptom } from "../../features/symptoms/service";

export async function createSymptom(input: unknown): Promise<{ ok: boolean; message: string }> {
  return commitSymptom(() => saveSymptom(input));
}

export async function editSymptom(input: unknown): Promise<{ ok: boolean; message: string }> {
  return commitSymptom(() => updateSymptom(input));
}

async function commitSymptom(save: () => Promise<unknown>) {
  // Redirect outside catch so expired sessions return to login.
  await requireUser();
  try {
    await save();
  } catch {
    // Never expose database errors or journal contents to logs or the response.
    return { ok: false, message: "Simptom nije sačuvan. Proverite unos i pokušajte ponovo." };
  }
  revalidatePath("/symptoms");
  return { ok: true, message: "Simptom je sačuvan." };
}
