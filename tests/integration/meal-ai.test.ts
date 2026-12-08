import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, expect, it, vi } from "vitest";
import { readMealAiDiet, requestMealSuggestion } from "../../src/app/actions/meal-ai";
import { mealAiAvailability } from "../../src/features/meals/ai-service";
import { readDietDescription, readDietDescriptionForOwner } from "../../src/features/diet/service";
import { requireUser } from "../../src/lib/auth/require-user";
import { getDb } from "../../src/lib/db";
import { dietPlans, foods, mealSuggestionUsage, meals, users } from "../../src/lib/db/schema";

vi.mock("server-only", () => ({}));
vi.mock("../../src/lib/auth/require-user", () => ({ requireUser: vi.fn() }));
vi.mock("../../src/features/diet/service", { spy: true });

if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test")) {
  throw new Error("Set TEST_DATABASE_URL to a disposable database ending in _test");
}
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
const db = getDb();
const userIds: string[] = [];
const provider = vi.fn<typeof fetch>();

let owner: Awaited<ReturnType<typeof seed>>;
let other: Awaited<ReturnType<typeof seed>>;

async function seed(names: string[], description: string) {
  const subject = `synthetic-ai-${randomUUID()}`;
  const [{ id }] = await db.insert(users).values({ googleSub: subject }).returning({ id: users.id });
  userIds.push(id);
  const catalog = await db.insert(foods).values(names.map(name => ({
    userId: id, name, normalizedName: name.toLowerCase(),
  }))).returning({ id: foods.id, name: foods.name });
  await db.insert(dietPlans).values({ userId: id, description });
  return { id, subject, catalog };
}

function input(foodIds = [owner.catalog[0].id]) {
  return { foodIds, useDiet: false, guidance: "Slani ručak", mealType: "lunch", localTime: "2026-12-08T13:00" };
}

function response(text: string, finishReason = "STOP") {
  return Response.json({ candidates: [{ finishReason, content: { role: "model", parts: [{ text }] } }] });
}

function proposal(foodIds = [owner.catalog[0].id, owner.catalog[2].id]) {
  return {
    status: "suggestion", name: "Krompir sa jogurtom", foodIds,
    note: "Ispecite krompir sa malo bibera. Prelijte ga jogurtom.", message: null,
  };
}

function structured(result: object) {
  return response(JSON.stringify(result));
}

function sentBody(call = 0, model = "gemini-3.1-flash-lite") {
  const [url, init] = provider.mock.calls[call];
  expect(url.toString()).toBe(`https://generativelanguage.googleapis.com/v1/models/${model}:generateContent`);
  const body = JSON.parse(String(init?.body));
  return { body, input: JSON.parse(body.contents[0].parts[0].text) };
}

beforeEach(async () => {
  vi.clearAllMocks();
  provider.mockReset();
  owner = await seed(["Jogurt", "Čokoladno mleko", "Krompir", "Crni biber"], "Sintetički plan: bez dodatog šećera.");
  other = await seed(["Tuđa sintetička namirnica"], "Tuđi sintetički plan");
  vi.mocked(requireUser).mockResolvedValue({ id: owner.subject });
  vi.stubEnv("AI_MEALS_PILOT_GOOGLE_SUB", owner.subject);
  vi.stubEnv("AI_MEALS_GEMINI_MODE", "synthetic");
  vi.stubEnv("GEMINI_API_KEY", "synthetic-gemini-key");
  vi.stubEnv("GEMINI_MODEL", "");
  vi.stubEnv("GOOGLE_GEMINI_BASE_URL", "https://generativelanguage.googleapis.com");
  vi.stubGlobal("fetch", provider);
  provider.mockImplementation(async () => structured(proposal()));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(async () => {
  for (const userId of userIds) {
    await db.delete(mealSuggestionUsage).where(eq(mealSuggestionUsage.userId, userId));
    await db.delete(dietPlans).where(eq(dietPlans.userId, userId));
    await db.delete(foods).where(eq(foods.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  }
  await db.$client.end();
});

it("checks session, pilot access and the full selection before spending quota or calling Gemini", async () => {
  vi.mocked(requireUser).mockRejectedValueOnce(new Error("redirect login"));
  await expect(requestMealSuggestion(input())).rejects.toThrow("redirect login");
  vi.mocked(requireUser).mockResolvedValueOnce({ id: other.subject });
  expect(await requestMealSuggestion(input([other.catalog[0].id]))).toMatchObject({ ok: false });
  vi.mocked(requireUser).mockResolvedValueOnce({ id: other.subject });
  expect(await readMealAiDiet()).toMatchObject({ ok: false });
  for (const selection of [[], [randomUUID()], [owner.catalog[0].id, other.catalog[0].id],
    Array(21).fill(owner.catalog[0].id)]) {
    expect(await requestMealSuggestion(input(selection))).toMatchObject({ ok: false });
  }
  expect(await requestMealSuggestion({ ...input(), localTime: "2026-02-31T13:00" })).toMatchObject({ ok: false });
  for (const [variable, value] of [["GEMINI_API_KEY", ""], ["AI_MEALS_GEMINI_MODE", ""],
    ["AI_MEALS_GEMINI_MODE", "typo"]]) {
    vi.stubEnv(variable, value);
    expect(mealAiAvailability(owner.subject)).toBeNull();
    expect(await requestMealSuggestion(input())).toMatchObject({ ok: false });
    vi.stubEnv("GEMINI_API_KEY", "synthetic-gemini-key");
  }
  expect(provider).not.toHaveBeenCalled();
  expect(await db.select().from(mealSuggestionUsage).where(eq(mealSuggestionUsage.userId, owner.id))).toEqual([]);
});

it("sends the owner's eligible catalog and selected spices without reading an unrequested plan or saving a meal", async () => {
  const result = await requestMealSuggestion(input([owner.catalog[0].id, owner.catalog[1].id, owner.catalog[3].id]));
  expect(result).toEqual({ ok: true, suggestion: {
    name: "Krompir sa jogurtom", foods: [owner.catalog[0], owner.catalog[2]], note: proposal().note,
  } });
  expect(readDietDescriptionForOwner).not.toHaveBeenCalled();
  expect(provider).toHaveBeenCalledTimes(1);
  const { body, input: context } = sentBody();
  expect(body.generationConfig).toMatchObject({
    maxOutputTokens: 600, responseMimeType: "application/json",
    responseJsonSchema: { type: "object", additionalProperties: false },
  });
  expect(context).toEqual({
    tipObroka: "Ručak", lokalnoVreme: "2026-12-08T13:00",
    izabraniId: [owner.catalog[0].id, owner.catalog[1].id], izabraniZacini: ["Crni biber"],
    katalog: expect.arrayContaining(owner.catalog.slice(0, 3)), smernica: "Slani ručak",
  });
  expect(context.katalog).toHaveLength(3);
  expect(body.systemInstruction.parts[0].text).toContain("svaki glavni sastojak");
  expect(body.systemInstruction.parts[0].text).toContain("2–3 kratke");
  if (result.ok) expect(result.suggestion.note).not.toMatch(/čokoladno mleko|piletin|brašno/iu);
  expect(await db.select().from(meals).where(eq(meals.userId, owner.id))).toEqual([]);
});

it("requires the previewed version for a plan and works without an existing plan", async () => {
  const preview = await readMealAiDiet();
  expect(preview).toMatchObject({ ok: true, plan: { description: "Sintetički plan: bez dodatog šećera." } });
  if (!preview.ok || !preview.plan) throw new Error("Missing synthetic preview");
  const consent = { ...input(), useDiet: true, dietVersion: preview.plan.version };
  expect(await requestMealSuggestion(consent)).toMatchObject({ ok: true });
  expect(sentBody().input).toHaveProperty("planIshrane", preview.plan.description);
  expect(readDietDescriptionForOwner).toHaveBeenCalledWith(owner.id);
  await db.update(dietPlans).set({ description: "Novi sintetički plan" }).where(eq(dietPlans.userId, owner.id));
  expect(await requestMealSuggestion(consent)).toMatchObject({ ok: false, dietChanged: true });
  expect(provider).toHaveBeenCalledTimes(1);
  await db.delete(dietPlans).where(eq(dietPlans.userId, owner.id));
  expect(await readMealAiDiet()).toEqual({ ok: true, plan: null });
  expect(await requestMealSuggestion({ ...input(), useDiet: true })).toMatchObject({ ok: true });
  expect(sentBody(1).input).not.toHaveProperty("planIshrane");
});

it("reads or sends a real plan only when the paid environment explicitly enables it and the user consents", async () => {
  vi.stubEnv("AI_MEALS_GEMINI_MODE", "paid");
  vi.stubEnv("GEMINI_MODEL", "gemini-custom-test-model");
  expect(mealAiAvailability(owner.subject)).toEqual({ dietEnabled: false });
  expect(await readMealAiDiet()).toEqual({ ok: true, plan: null });
  expect(readDietDescription).not.toHaveBeenCalled();
  const forcedConsent = { ...input(), useDiet: true, dietVersion: "a".repeat(64) };
  expect(await requestMealSuggestion(forcedConsent)).toMatchObject({ ok: true });
  expect(readDietDescriptionForOwner).not.toHaveBeenCalled();
  expect(sentBody(0, "gemini-custom-test-model").input).not.toHaveProperty("planIshrane");

  vi.stubEnv("AI_MEALS_GEMINI_MODE", "paid-with-diet");
  expect(mealAiAvailability(owner.subject)).toEqual({ dietEnabled: true });
  expect(await requestMealSuggestion(forcedConsent)).toMatchObject({ ok: false, dietChanged: true });
  expect(provider).toHaveBeenCalledTimes(1);
  const preview = await readMealAiDiet();
  if (!preview.ok || !preview.plan) throw new Error("Missing synthetic preview");
  expect(await requestMealSuggestion({ ...forcedConsent, dietVersion: preview.plan.version })).toMatchObject({ ok: true });
  expect(sentBody(1, "gemini-custom-test-model").input).toHaveProperty("planIshrane", preview.plan.description);
});

it("handles clarification, refusal, invalid output and service failure without exposing upstream errors", async () => {
  const clarification = { status: "clarification", name: null, foodIds: [], note: null, message: "Da li je jogurt dozvoljen?" };
  const refusal = { ...clarification, status: "no_suggestion", message: "Nema smislenog slanog obroka uz ta ograničenja." };
  for (const reply of [clarification, refusal]) {
    provider.mockResolvedValueOnce(structured(reply));
    expect(await requestMealSuggestion(input())).toEqual({ ok: false, message: reply.message });
  }
  provider.mockResolvedValueOnce(Response.json({ promptFeedback: { blockReason: "SAFETY", blockReasonMessage: "synthetic internal refusal" } }));
  expect(await requestMealSuggestion(input())).toMatchObject({ ok: false, message: expect.stringContaining("nije mogao") });
  for (const reply of [structured(proposal([other.catalog[0].id])), structured(proposal([randomUUID()])),
    structured(proposal([owner.catalog[3].id])),
    structured({ status: "suggestion" }), structured({ ...proposal(), note: "Ispecite krompir." }),
    response("{", "MAX_TOKENS"),
    Response.json({ error: { message: "synthetic private upstream details" } }, { status: 503 })]) {
    provider.mockResolvedValueOnce(reply);
    expect(await requestMealSuggestion(input())).toEqual({ ok: false, message: "AI predlog trenutno nije dostupan. Pokušajte ponovo." });
  }
  expect(provider).toHaveBeenCalledTimes(10);
});

it("handles Gemini 429 and a blocked candidate without retrying either request", async () => {
  provider.mockResolvedValueOnce(Response.json({ error: { code: 429, status: "RESOURCE_EXHAUSTED", message: "private" } }, { status: 429 }));
  expect(await requestMealSuggestion(input())).toMatchObject({ ok: false, message: expect.stringContaining("Gemini limit") });
  expect(provider).toHaveBeenCalledTimes(1);
  provider.mockResolvedValueOnce(response("", "SAFETY"));
  expect(await requestMealSuggestion(input())).toMatchObject({ ok: false, message: expect.stringContaining("nije mogao") });
  expect(provider).toHaveBeenCalledTimes(2);
});

it("aborts the provider after the configured deadline and counts the attempt", async () => {
  const timeout = AbortSignal.timeout.bind(AbortSignal);
  const deadline = vi.spyOn(AbortSignal, "timeout").mockImplementationOnce(() => timeout(1));
  provider.mockImplementationOnce(async (_url, init) => {
    const signal = init?.signal;
    return new Promise((_resolve, reject) => {
      if (signal?.aborted) reject(signal.reason);
      else signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });
  expect(await requestMealSuggestion(input())).toMatchObject({ ok: false, message: expect.stringContaining("Isteklo") });
  expect(deadline).toHaveBeenCalledWith(10_000);
  expect((await db.select().from(mealSuggestionUsage).where(eq(mealSuggestionUsage.userId, owner.id)))[0].requestCount).toBe(1);
});

it("atomically limits simultaneous requests, isolates owners and resets on the next UTC day", async () => {
  const results = await Promise.all(Array.from({ length: 14 }, () => requestMealSuggestion(input())));
  expect(results.filter(result => result.ok)).toHaveLength(10);
  expect(results.filter(result => !result.ok)).toHaveLength(4);
  expect(provider).toHaveBeenCalledTimes(10);
  expect((await db.select().from(mealSuggestionUsage).where(eq(mealSuggestionUsage.userId, owner.id)))[0].requestCount).toBe(10);
  await db.update(mealSuggestionUsage).set({ usageDay: "2000-01-01" }).where(eq(mealSuggestionUsage.userId, owner.id));
  expect(await requestMealSuggestion(input())).toMatchObject({ ok: true });
  expect((await db.select().from(mealSuggestionUsage).where(eq(mealSuggestionUsage.userId, owner.id)))[0].requestCount).toBe(1);
  vi.stubEnv("AI_MEALS_PILOT_GOOGLE_SUB", other.subject);
  vi.mocked(requireUser).mockResolvedValue({ id: other.subject });
  provider.mockResolvedValueOnce(structured(proposal([other.catalog[0].id])));
  expect(await requestMealSuggestion(input([other.catalog[0].id]))).toMatchObject({ ok: true });
  expect((await db.select().from(mealSuggestionUsage).where(eq(mealSuggestionUsage.userId, other.id)))[0].requestCount).toBe(1);
});

it.each([["drink", "Piće"], ["sweet", "Slatko"]])("sends %s as the selected pilot meal type", async (mealType, label) => {
  expect(await requestMealSuggestion({ ...input(), mealType })).toMatchObject({ ok: true });
  expect(sentBody().input).toHaveProperty("tipObroka", label);
});
