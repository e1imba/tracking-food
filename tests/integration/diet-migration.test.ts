import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client } from "pg";
import { expect, it } from "vitest";

if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith("_test")) {
  throw new Error("Set TEST_DATABASE_URL to a disposable database ending in _test");
}

it("adds a private plan table without changing existing journal data", async () => {
  const client = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  const schema = `migration_${randomUUID().replaceAll("-", "")}`;
  await client.connect();
  async function applyMigration(file: string) {
    await client.query(readFileSync(`drizzle/${file}.sql`, "utf8").replaceAll('"public".', `"${schema}".`));
  }

  try {
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET LOCAL search_path TO "${schema}"`);
    for (const file of ["0000_simple_earthquake", "0001_magical_marvex", "0002_tidy_lester", "0003_food_catalog"]) {
      await applyMigration(file);
    }
    const { rows: [owner] } = await client.query<{ id: string }>(
      "INSERT INTO users (google_sub) VALUES ('synthetic-diet-migration') RETURNING id",
    );
    await client.query("INSERT INTO meals (user_id, name, occurred_at) VALUES ($1, 'Sintetički obrok', now())", [owner.id]);
    const before = await client.query("SELECT * FROM meals");

    await applyMigration("0004_diet_plans");
    expect((await client.query("SELECT * FROM meals")).rows).toEqual(before.rows);
    expect((await client.query("SELECT * FROM diet_plans")).rows).toEqual([]);
    const { rows: [plan] } = await client.query(
      "INSERT INTO diet_plans (user_id, description) VALUES ($1, 'Sintetički opis') RETURNING *", [owner.id],
    );
    expect(plan).toMatchObject({ id: expect.any(String), user_id: owner.id,
      description: "Sintetički opis", created_at: expect.any(Date), updated_at: expect.any(Date) });
    await client.query("SAVEPOINT constraints");
    await expect(client.query("INSERT INTO diet_plans (user_id, description) VALUES ($1, 'Duplikat')", [owner.id]))
      .rejects.toMatchObject({ code: "23505" });
    await client.query("ROLLBACK TO SAVEPOINT constraints");
    await expect(client.query("INSERT INTO diet_plans (user_id, description) VALUES ($1, 'Bez vlasnika')", [randomUUID()]))
      .rejects.toMatchObject({ code: "23503" });
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
});
