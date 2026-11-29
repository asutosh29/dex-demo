import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import type { TestProject } from "vitest/node";

const DEFAULT_ADMIN_URL =
  "postgres://postgres:postgres@localhost:5432/postgres";
const migrationsFolder = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../src/db/drizzle",
);

declare module "vitest" {
  export interface ProvidedContext {
    testDbUrl: string;
  }
}

/**
 * Creates a uniquely named throwaway database, applies the real migrations
 * with Drizzle's migrator and drops it when the run ends (pass or fail).
 * The admin connection is only used for CREATE/DROP DATABASE.
 */
export default async function setup(project: TestProject) {
  // Test-only override (e.g. CI); not part of the app's validated env.
  // eslint-disable-next-line no-restricted-properties
  const adminUrl = process.env.TEST_DATABASE_ADMIN_URL ?? DEFAULT_ADMIN_URL;
  const dbName = `dex_test_${Date.now()}_${randomBytes(4).toString("hex")}`;
  const testDbUrl = new URL(adminUrl);
  testDbUrl.pathname = `/${dbName}`;

  const admin = postgres(adminUrl, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE "${dbName}"`);

  const dropDatabase = async () => {
    await admin.unsafe(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await admin.end();
  };

  try {
    const client = postgres(testDbUrl.toString(), {
      max: 1,
      onnotice: () => {},
    });
    try {
      await migrate(drizzle({ client }), { migrationsFolder });
    } finally {
      await client.end();
    }
  } catch (error) {
    await dropDatabase();
    throw error;
  }

  project.provide("testDbUrl", testDbUrl.toString());

  return dropDatabase;
}
