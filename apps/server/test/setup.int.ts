import { inject } from "vitest";

// Runs before each integration test file is imported, so `~/lib/env`
// validates and the app connects against the throwaway database.
// eslint-disable-next-line no-restricted-properties -- must run before env validation
process.env.DB_URL = inject("testDbUrl");
