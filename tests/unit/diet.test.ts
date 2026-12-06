import { beforeEach, expect, it, vi } from "vitest";
import { revalidatePath } from "next/cache";
import { saveDiet } from "../../src/app/actions/diet";
import { dietDescriptionSchema } from "../../src/features/diet/schema";
import { saveDietDescription } from "../../src/features/diet/service";
import { requireUser } from "../../src/lib/auth/require-user";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../src/features/diet/service", () => ({ saveDietDescription: vi.fn() }));
vi.mock("../../src/lib/auth/require-user", () => ({ requireUser: vi.fn() }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireUser).mockResolvedValue({ id: "synthetic-sub" });
});

it("limits the raw description and keeps internal lines and HTML-like text literal", () => {
  expect(dietDescriptionSchema.parse("a".repeat(5000))).toHaveLength(5000);
  expect(dietDescriptionSchema.safeParse(" " + "a".repeat(5000)).success).toBe(false);
  expect(dietDescriptionSchema.parse(" \r\nRučak\r\n<br> na pari \n")).toBe("Ručak\n<br> na pari");
  expect(dietDescriptionSchema.parse(" \n\t")).toBe("");
});

it("requires a session before forwarding any input to the service", async () => {
  vi.mocked(requireUser).mockRejectedValue(new Error("redirect login"));
  await expect(saveDiet("Sintetičke smernice")).rejects.toThrow("redirect login");
  expect(saveDietDescription).not.toHaveBeenCalled();
});

it("rejects oversized descriptions and input carrying a claimed owner", async () => {
  await expect(saveDiet("a".repeat(5001))).resolves.toMatchObject({ ok: false });
  await expect(saveDiet({ description: "Test", userId: "another-owner" })).resolves.toMatchObject({ ok: false });
  expect(saveDietDescription).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
});

it("clears whitespace-only input and revalidates only when the plan changes", async () => {
  vi.mocked(saveDietDescription).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  await expect(saveDiet(" \t\n")).resolves.toEqual({ ok: true, message: "Smernice ishrane su uklonjene." });
  expect(saveDietDescription).toHaveBeenCalledWith("");
  await expect(saveDiet("Smernice")).resolves.toMatchObject({ ok: true });
  expect(revalidatePath).toHaveBeenCalledExactlyOnceWith("/diet");
});

it("reports a generic error without revalidation on storage failure", async () => {
  vi.mocked(saveDietDescription).mockRejectedValue(new Error("synthetic private text and SQL details"));
  await expect(saveDiet("Sintetičke smernice")).resolves.toEqual({
    ok: false,
    message: "Izmene nisu sačuvane. Pokušajte ponovo.",
  });
  expect(revalidatePath).not.toHaveBeenCalled();
});
