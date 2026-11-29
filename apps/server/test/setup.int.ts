import { inject } from "vitest";

// Runs before each integration test file is imported, so `~/lib/env`
// validates and the app connects against the throwaway database.
process.env.DB_URL = inject("testDbUrl");
